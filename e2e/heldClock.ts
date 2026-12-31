import type { Page } from '@playwright/test';
import { holdWeather } from './helpers.js';
import type { Time } from './stages.js';

/**
 * A clock that only goes when it is told to.
 *
 * The game draws a picture whenever the browser asks it for one, and moves on by
 * however long that has been. So no two runs of an evening were ever the same
 * evening: the flame had got to somewhere else, a cloud had come over, a moth was
 * on the other side of the lantern. Whatever compared two pictures had to forgive
 * all of that, and what it forgave was wide enough to lose a whole new floor in.
 *
 * With this, time is a number of pictures and not a number of seconds. The same
 * drive makes the same evening to the dot, on a quick machine and on a slow one.
 */

/** From one picture to the next, milliseconds. It is a slow phone's, and three steps of the simulation. */
const PICTURE_MS = 50;

/** Everything that has to have been still for the camera to count as having stopped. */
const STILL = { metres: 0.0005, look: 0.0005, degrees: 0.01, pictures: 3 } as const;

/** As much as the game will take in one go, milliseconds. For getting somewhere, when nobody is looking. */
const STRIDE_MS = 250;
/** Long enough for what eases in to have done so, and for what comes late to have come. */
const SETTLES_MS = 5000;

/**
 * Stops the page's clock at that moment. Before `goto`.
 *
 * And what the page asks chance for is the same each time as well: where each
 * drop falls, and which way a crumb goes. What the simulation asks it for always was.
 */
export async function holdTheClock(page: Page, iso: string): Promise<void> {
  await page.clock.install({ time: iso });
  await page.clock.pauseAt(iso);
  await page.addInitScript(() => {
    let last = 20260912;
    Math.random = () => (last = (last * 48271) % 2147483647) / 2147483647;
  });
}

/** Lets the time go by, a picture at a time. */
async function letGoBy(page: Page, ms: number, each = PICTURE_MS): Promise<void> {
  for (let gone = 0; gone < ms; gone += each) await page.clock.fastForward(each);
}

/** Time for `driveRitual`, for a page whose clock is held. */
export function heldTime(page: Page): Time {
  const pass = (ms: number): Promise<void> => letGoBy(page, ms);
  const looking = (): Promise<{ camera: number[]; walking: boolean }> =>
    page.evaluate(() => {
      const { three, player } = window.__someMore!;
      const { position: p, quaternion: q, fov = 0 } = three!.camera as unknown as {
        position: { x: number; y: number; z: number };
        quaternion: { x: number; y: number; z: number; w: number };
        fov?: number;
      };
      return { camera: [p.x, p.y, p.z, q.x, q.y, q.z, q.w, fov], walking: Boolean(player?.moveTarget) };
    });
  return {
    pass,
    untilStill: async () => {
      let before = (await looking()).camera;
      for (let still = 0, drawn = 0; still < STILL.pictures; drawn += 1) {
        if (drawn > 400) throw new Error(`The camera was still moving after ${(drawn * PICTURE_MS) / 1000} s.`);
        await pass(PICTURE_MS);
        const { camera, walking } = await looking();
        const moved = (from: number, to: number): number => Math.hypot(...camera.slice(from, to).map((v, i) => v - before[from + i]!));
        const stopped = moved(0, 3) < STILL.metres && moved(3, 7) < STILL.look && moved(7, 8) < STILL.degrees && !walking;
        still = stopped ? still + 1 : 0;
        before = camera;
      }
    },
  };
}

/**
 * How much of the picture is another one once a line of writing has come up, 0 to 1.
 *
 * None of it ought to be, with no time gone by. A line has the page drawn again, and
 * whatever is behind it has not changed. It used to: three of the lights were given
 * their strength by the page as well as by the frame, and the page knew nothing of
 * the day. Every line that came or went put the moon on at noon, and it was three
 * seconds before that was right again.
 */
export async function changedByALine(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const { store, three } = window.__someMore!;
    const { gl, scene, camera } = three!;
    // Not `setNotice`, which would have it go again by itself and what was up before it stay for longer.
    const writing = store as unknown as { state: { notice: string | null }; set: (to: { notice: string | null }) => void };
    const dots = (): Uint8Array => {
      gl.render(scene, camera);
      const context = gl.getContext();
      const [wide, high] = [context.drawingBufferWidth, context.drawingBufferHeight];
      const all = new Uint8Array(wide * high * 4);
      context.readPixels(0, 0, wide, high, context.RGBA, context.UNSIGNED_BYTE, all);
      return all;
    };
    // What the page is drawn again by goes on, whatever the clock says.
    const turn = (): Promise<void> =>
      new Promise((go) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => go();
        port2.postMessage(null);
      });
    const [line, was] = ['A line of writing.', writing.state.notice];
    const before = dots();
    writing.set({ notice: line });
    for (let turns = 0; document.querySelector('[data-testid="notice"]')?.textContent !== line; turns += 1) {
      if (turns > 5000) throw new Error('The line never came up.');
      await turn();
    }
    // The page comes first, and then what is on the canvas.
    for (let turns = 0; turns < 6; turns += 1) await turn();
    const after = dots();
    writing.set({ notice: was });
    let others = 0;
    for (let i = 0; i < before.length; i += 4) if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) others += 1;
    return others / (before.length / 4);
  });
}

/** Which campsite, and what else about it is settled beforehand. */
export interface Held {
  readonly camp: string;
  readonly env: string;
  readonly quality: 'low' | 'mid' | 'high';
  /** What the clock stands at when they get there. It is evening then, whatever it says: a visit begins in one. */
  readonly at: string;
  /** What hour of what day the sky is to be moved to, if not that evening. */
  readonly sky?: string;
}

/**
 * Opens a campsite on a night that has been held still: no weather coming over,
 * nobody visiting, and nothing a long way off.
 *
 * With the clock held each of those would come at the same moment every time. But
 * it would be a different moment as soon as anything about the game was changed,
 * and then every picture would be of other weather for a reason that has nothing
 * to do with the picture.
 */
export async function openHeld(page: Page, { camp, env, quality, at, sky }: Held): Promise<Time> {
  await holdTheClock(page, at);
  await page.goto(`/?camp=${camp}&env=${env}&quality=${quality}`);
  /*
   * Getting as far as a world takes a picture or two, and some of what it waits for in
   * between is real: a file, a font. So that comes first each time, and only then the
   * next picture, or a slow machine would be a picture further on than a quick one.
   */
  const there = async (): Promise<boolean> => {
    for (let asked = 0; asked < 15; asked += 1) {
      if (await page.evaluate(() => Boolean(window.__someMore?.three))) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  for (let drawn = 0; !(await there()); drawn += 1) {
    if (drawn > 20) throw new Error(`There was still no world at ${env} after ${drawn} pictures.`);
    await letGoBy(page, PICTURE_MS);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForLoadState('networkidle');
  await holdWeather(page, 'clear', { precipitation: 0, fog: 0.05, cloudCover: 0.1, windSpeed: 0.9 });
  await page.evaluate((hour) => {
    const { ritual } = window.__someMore!.store.state as unknown as {
      ritual: { wildlife: { config: { maxConcurrent: number } }; place: { untilDistant: number }; stargazing: object };
    };
    ritual.wildlife.config.maxConcurrent = 0;
    ritual.place.untilDistant = 1e9;
    if (hour !== null) Object.assign(ritual.stargazing, { epochMs: hour, elapsed: 0, secondsUntilSkyRefresh: 0 });
  }, sky === undefined ? null : Date.parse(sky));
  await letGoBy(page, SETTLES_MS, STRIDE_MS);
  return heldTime(page);
}
