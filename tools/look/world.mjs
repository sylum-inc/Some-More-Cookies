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
    const { camp = 'camp-night', hour = 'night', quality = 'mid', width = 852, height = 480, scale = 1 } = options;
    const { kind = 'clear', rain = 0, cover = rain > 0 ? 0.7 : 0.05, fog = 0.04, wind = 0.6 } = options;
    const at = HOURS[hour] ?? Date.parse(hour);
    if (!Number.isFinite(at)) throw new Error(`"${hour}" is not an hour. ${Object.keys(HOURS).join(', ')}, or a date.`);

    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${env}: ${error.message}`));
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
    await page.goto(`http://127.0.0.1:${server.address().port}/?camp=${camp}&env=${env}&quality=${quality}`);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.evaluate(() => window.__someMore.actions.arrive());
    // An id nobody knows is another campsite, and says nothing about it.
    const shown = await page.evaluate(() => window.__someMore.store.state.environmentId);
    if (shown !== env) throw new Error(`There is no campsite called ${env}: this is ${shown}.`);
    await page.evaluate(
      ({ at, weather }) => {
        const { store } = window.__someMore;
        const { ritual } = store.state;
        Object.assign(ritual.weather, weather, { nextKind: weather.kind, transition: 1, secondsUntilTransition: 1e6 });
        Object.assign(ritual.stargazing, { epochMs: at, elapsed: 0, secondsUntilSkyRefresh: 0 });
        store.touch();
      },
      { at, weather: { kind, precipitation: rain, cloudCover: cover, fog, windSpeed: wind } },
    );

    /** Puts them there. `facing` 0 is east and a quarter turn (1.57) is south; `pitch` is up. */
    const stand = async (x, z, facing, pitch = 0) => {
      await page.evaluate(
        (to) => {
          const { player } = window.__someMore;
          player.position.x = to.x;
          player.position.z = to.z;
          player.facing = to.facing;
          player.pitch = to.pitch;
          player.moveTarget = null;
        },
        { x, z, facing, pitch },
      );
      await page.waitForTimeout(1300);
    };
    /** One of this campsite's animals, two metres in front of them and in no hurry. */
    const animal = async (id) => {
      const roster = await page.evaluate((id) => {
        const { store, player } = window.__someMore;
        const { wildlife } = store.state.ritual;
        const species = wildlife.roster.find((it) => it.id === id);
        if (!species) return wildlife.roster.map((it) => it.id);
        const x = player.position.x + Math.cos(player.facing) * 2;
        const z = player.position.z + Math.sin(player.facing) * 2;
        const posed = { phase: 'watching', alarm: 0, interest: 0.7, drive: 0.4 };
        const it = {
          individual: { id: `look:${id}`, speciesId: id },
          species,
          position: { x, y: 0, z },
          distanceM: Math.hypot(x, z),
          bearing: Math.atan2(z, x),
          ...{ spooked: false, photographed: false, tookObject: false, targetObjectId: null },
          ...{ phaseSeconds: 0, presentSeconds: 5, patienceSeconds: 1e6 },
        };
        // The simulation would have it wander off, so it is put back every frame.
        const stay = () => {
          Object.assign(it, posed);
          Object.assign(it.position, { x, z });
          wildlife.animals.splice(0, Infinity, it);
          requestAnimationFrame(stay);
        };
        stay();
        return null;
      }, id);
      if (roster) throw new Error(`No ${id} at ${env}. There is ${roster.join(', ')}.`);
      await page.waitForTimeout(700);
    };
    /** The game's own picture: no scaling, no frame, no interface over it. A PNG. */
    const picture = async () => {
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
