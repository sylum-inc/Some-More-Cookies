/**
 * One browser, and any campsite in it, held to an hour and a sky.
 *
 * Everything in the game can be looked at from a line of script: which
 * campsite, what time, what weather, where somebody is standing and which way
 * they face. `stand.mjs` and `whatis.mjs` are the two questions asked most
 * often; anything else is a dozen lines on top of this.
 */

import { existsSync, mkdirSync, readdirSync, statSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

import { artifactPath } from '../lib/io.mjs';

/**
 * Hours that show something, on the longest night of 2026.
 *
 * One night for every campsite, so that two pictures differ by what is in them.
 * Anything `Date.parse` reads does as well: `2026-06-21T18:30:00Z`.
 */
export const HOURS = {
  noon: Date.parse('2026-12-21T16:52:30Z'),
  dusk: Date.parse('2026-12-21T21:25:00Z'),
  night: Date.parse('2026-12-21T22:30:00Z'),
  late: Date.parse('2026-12-22T04:52:30Z'),
};

/** What there can be in the sky. Given in place of the weather, it is a clear night with that in it. */
const SKY_EVENTS = ['aurora', 'heat-lightning', 'moonbow', 'meteor-shower'];

/** Where pictures and builds go. Not committed. */
export const OUT = artifactPath('look');

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/** A build by name, as `build.mjs` left it, or a directory. */
export function siteAt(name) {
  const found = [join(OUT, name, 'dist'), resolve(name)].find((dir) => existsSync(join(dir, 'index.html')));
  if (found) return found;
  const built = existsSync(OUT) ? readdirSync(OUT).filter((entry) => existsSync(join(OUT, entry, 'dist', 'index.html'))) : [];
  throw new Error(`No build called "${name}". ${built.length ? `There is ${built.join(', ')}.` : 'There are none.'} npm run look:build -- ${name}`);
}

/** The browser this machine already has, if it has one. */
function chromiumPath() {
  const given = process.env['SOME_MORE_CHROMIUM'] ?? join(process.env['PLAYWRIGHT_BROWSERS_PATH'] ?? '', 'chromium');
  return existsSync(given) && statSync(given).isFile() ? { executablePath: given } : {};
}

export async function open(name) {
  const dist = siteAt(name);
  mkdirSync(OUT, { recursive: true });
  const server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? '/').split('?')[0]);
    const file = join(dist, path === '/' ? 'index.html' : path);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    ...chromiumPath(),
  });
  const errors = [];

  /** Somebody at a campsite, past the walk in, at that hour, with that weather staying as it is. */
  const visit = async (env, options = {}) => {
    const { camp = 'camp-night', hour = 'night', quality = 'mid', width = 852, height = 480, scale = 1, touch = false } = options;
    const { kind = 'clear', rain = 0, cover = rain > 0 ? 0.7 : 0.05, fog = 0.04, wind = 0.6 } = options;
    // Something to do in the page before there is anything else in it. And the way in, if it is to somebody's fire.
    const { before = null, link = null } = options;
    const event = SKY_EVENTS.includes(kind) ? kind : null;
    const at = HOURS[hour] ?? Date.parse(hour);
    if (!Number.isFinite(at)) throw new Error(`"${hour}" is not an hour. ${Object.keys(HOURS).join(', ')}, or a date.`);

    // With `touch`, on a phone: a finger for a pointer, and the pad that goes with one.
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${env}: ${error.message}`));
    if (before) await page.addInitScript(before);
    await page.addInitScript((start) => {
      const Real = Date;
      const ahead = start - Real.now();
      window.Date = class extends Real {
        constructor(...given) {
          if (given.length) super(...given);
          else super(Real.now() + ahead);
        }
        static now() {
          return Real.now() + ahead;
        }
      };
    }, at);
    await page.goto(`http://127.0.0.1:${server.address().port}/?${link ?? `camp=${camp}&env=${env}`}&quality=${quality}`);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    // A shared campsite is somebody else's, and until it has come over the wire this is another one.
    if (link) await page.waitForFunction(() => Boolean(window.__someMore.campfire?.joined && window.__someMore.campfire.timeline), null, { timeout: 90_000 });
    await page.evaluate(() => window.__someMore.actions.arrive());
    // Which is done on the next picture, and puts them by the fire. Anybody
    // stood somewhere else before that was found by the fire after all.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    // An id nobody knows is another campsite, and says nothing about it.
    const shown = await page.evaluate(() => window.__someMore.store.state.environmentId);
    if (shown !== env) throw new Error(`There is no campsite called ${env}: this is ${shown}.`);
    await page.evaluate(
      ({ at, weather }) => {
        const { store, three } = window.__someMore;
        const { stargazing, ...ritual } = store.state.ritual;
        const evening = stargazing.sky;
        Object.assign(ritual.weather, weather, { nextKind: weather.kind, transition: 1, secondsUntilTransition: 1e6 });
        Object.assign(stargazing, { epochMs: at, elapsed: 0, secondsUntilSkyRefresh: 0 });
        /*
         * The light goes from the evening to that hour over a second or two, and on a
         * busy machine over a good many. Asked for before it has got there, a noon
         * came out as anything down to a night.
         */
        return new Promise((done) => {
          let was = null;
          let still = 0;
          const look = () => {
            requestAnimationFrame(still < 3 ? look : () => done());
            if (stargazing.sky === evening) return;
            if (was === null) store.touch();
            const { r, g, b } = three.scene.background;
            const now = [r, g, b, performance.now() / 1000];
            // Slower than that and it is within a two hundred and fiftieth of where it is going.
            still = was && [0, 1, 2].every((i) => Math.abs(now[i] - was[i]) < 0.004 * (now[3] - was[3])) ? still + 1 : 0;
            was = now;
          };
          look();
        });
      },
      { at, weather: { kind: event ? 'clear' : kind, precipitation: rain, cloudCover: cover, fog, windSpeed: wind } },
    );
    if (event) {
      await page.evaluate((skyEvent) => {
        const { weather } = window.__someMore.store.state.ritual;
        Object.assign(weather, { skyEvent, skyEventAge: 100, skyEventSeconds: 1e6 });
      }, event);
    }

    /** Puts them there. `facing` 0 is east and a quarter turn (1.57) is south; `pitch` is up. */
    const stand = async (x, z, facing, pitch = 0) => {
      await page.evaluate(
        (to) => {
          const { player } = window.__someMore;
          player.position.x = to.x;
          player.position.z = to.z;
          // Down on to whatever there is there. From beside it, a bank or a platform is too high to step up on.
          player.position.y = 100;
          player.facing = to.facing;
          player.pitch = to.pitch;
          player.moveTarget = null;
        },
        { x, z, facing, pitch },
      );
      await page.waitForTimeout(1300);
    };
    /**
     * One of this campsite's animals. `id` has it two metres in front of them
     * and in no hurry. `id@6` lets it go to wherever it lives, and stands them
     * six metres from it, as near the fire's side as they can see it from.
     */
    const animal = async (wanted) => {
      const [id, off] = wanted.split('@');
      const roster = await page.evaluate(
        ({ id, off }) => {
          const { store, player, actions, walkable } = window.__someMore;
          const { wildlife } = store.state.ritual;
          wildlife.animals.length = 0;
          for (const individual of wildlife.individuals) individual.present = false;
          const it = actions.bringIn(id);
          if (!it) return wildlife.roster.map((species) => species.id);
          it.patienceSeconds = 1e6;
          const { position: p, way } = it;
          if (off === null) {
            // Taken from wherever it was going, and told that this is it.
            const facing = player.facing;
            Object.assign(p, { x: player.position.x + Math.cos(facing) * 2, z: player.position.z + Math.sin(facing) * 2 });
            p.y = player.position.y + (it.species.haunt.upM && it.aloft ? 1.2 : 0);
            Object.assign(way.post, p);
            way.stretches.length = 0;
            Object.assign(way, { fork: null, postFacing: null, wait: 0 });
            it.species = { ...it.species, haunt: { ...it.species.haunt, roamsM: 0, passes: false } };
            Object.assign(it, { phase: 'watching', facing: facing + 2.2, steep: 0 });
            return null;
          }
          const round = Math.atan2(-p.z, -p.x) + (Math.hypot(p.x, p.z) < off ? Math.PI : 0);
          const from = (near) => ({ x: p.x + Math.cos(near) * off, z: p.z + Math.sin(near) * off });
          // Nothing between, except whatever it is on.
          const sees = (near) => {
            const eye = from(near);
            return walkable.obstacles.every(({ x, z, radius }) => {
              if (Math.hypot(x - p.x, z - p.z) < radius + 0.35) return Math.hypot(x - eye.x, z - eye.z) > radius + 0.3;
              const along = Math.min(1, Math.max(0, ((x - eye.x) * (p.x - eye.x) + (z - eye.z) * (p.z - eye.z)) / off ** 2));
              return Math.hypot(eye.x + (p.x - eye.x) * along - x, eye.z + (p.z - eye.z) * along - z) > radius + 0.1;
            });
          };
          const tries = Array.from({ length: 16 }, (_, i) => round + Math.ceil(i / 2) * (i % 2 ? 0.4 : -0.4));
          const near = tries.find(sees) ?? round;
          Object.assign(player.position, from(near));
          player.moveTarget = null;
          player.facing = near + Math.PI;
          player.pitch = Math.atan2(p.y + 0.2 - (player.position.y + 1.6), off);
          return null;
        },
        { id, off: off === undefined ? null : Number(off) },
      );
      if (roster) throw new Error(`No ${id} at ${env}. There is ${roster.join(', ')}.`);
      await page.waitForTimeout(900);
      if (off === undefined) return;
      // Wherever it has got to by now, which for some of them is a good way.
      await page.evaluate((id) => {
        const { store, player } = window.__someMore;
        const p = store.state.ritual.wildlife.animals.find(({ species }) => species.id === id)?.position;
        if (!p) return;
        const [dx, dy, dz] = [p.x - player.position.x, p.y + 0.15 - (player.position.y + 1.6), p.z - player.position.z];
        Object.assign(player, { facing: Math.atan2(dz, dx), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
      }, id);
      await page.waitForTimeout(120);
    };
    /** The game's own picture: no scaling, no frame, no interface over it. A PNG. */
    const picture = async () => {
      // A far storm is dark for most of the time. This is one of the others.
      if (event === 'heat-lightning') {
        await page.waitForFunction(
          () => {
            const { weather } = window.__someMore.store.state.ritual;
            if (weather.skyNoise < 0.45) return false;
            const { elapsed } = weather;
            Object.defineProperty(weather, 'elapsed', { get: () => elapsed, set() {}, configurable: true, enumerable: true });
            return true;
          },
          null,
          { polling: 'raf', timeout: 40_000 },
        );
        await page.waitForTimeout(250);
      }
      const url = await page.evaluate(() => {
        const { gl, scene, camera } = window.__someMore.three;
        gl.render(scene, camera);
        return gl.domElement.toDataURL();
      });
      return Buffer.from(url.split(',')[1], 'base64');
    };
    return { page, context, stand, animal, picture };
  };

  const done = async () => {
    await browser.close();
    server.close();
    if (errors.length) console.log(`${errors.length} errors on the page, the first of them:\n  ${errors[0]}`);
  };
  return { browser, visit, done, errors };
}

/**
 * `env;hour;x,z,facing,pitch;kind;rain;animal`, of which only the first has to
 * be there. With nowhere given they are where the walk in leaves them, by the
 * fire.
 */
export function place(text) {
  const [env, hour, where, kind, rain, animal] = text.split(';');
  const at = where ? where.split(',').map(Number) : null;
  if (at && (at.length < 3 || at.some((n) => !Number.isFinite(n)))) throw new Error(`"${where}" is not x,z,facing,pitch.`);
  return { env, at, animal: animal || null, options: { hour: hour || 'night', kind: kind || 'clear', rain: Number(rain || 0) } };
}

/** Gives each of them to `work`, that many at a time. */
export async function each(list, atOnce, work) {
  const waiting = list.map((item, index) => [item, index]);
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await work(...next);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, worker));
}
