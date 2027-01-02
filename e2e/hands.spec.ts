/**
 * A s'more, from the stump to somebody's mouth, with nothing but a mouse, and
 * again with nothing but a finger.
 *
 * Every other suite gets through this part by calling the model: it holds a
 * piece, places it, loads the machine and pulls the lever through
 * `__someMore.actions`. So all of them were green while nothing on the stump
 * could be picked up by hand, while the keys that start the machine were
 * behind its door, and while pressing its panel walked you round the back of
 * it. The one thing none of them asked was whether a person could do it.
 *
 * So: the bridge gets the evening as far as a roasted marshmallow and passes
 * the time while the machine runs, and everything between is a real press on
 * the page, on something that is on the screen with nothing over it.
 */

import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { CARRIED_UP, stackTop } from '../apps/web/src/scene/bench.js';
import { LAYOUT, benchToWorld, machineToWorld } from '../apps/web/src/scene/layout.js';
import { ROOM, SHEET, outOfFrame, placeOnDial } from '@somemore/sim';
import { LONG_NIGHT, act, advanceSeconds, advanceUntil, bringOn, capture, holdWeather, outOfReach, pinNight, runMachine, standBeside, waitForWorld } from './helpers.js';
import { openWorld, waitForCameraStill } from './stages.js';
import { besideTheFold, onTheStones } from './fold.js';
import { onTheLine, onTheRail, onTheTop, walkIt } from './line.js';
import { besideTheTin, lightOnThePaper, onThePaper } from './tin.js';

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** A hand with one thing it can do: press somewhere, move, and let go. */
interface Hand {
  down(at: Spot): Promise<void>;
  move(to: Spot): Promise<void>;
  up(): Promise<void>;
  /**
   * Down and up again, and so many milliseconds between them by their own
   * account of it: on a machine with something else to do the second is sent a
   * good deal later than that, and would be the end of holding it. Neither is
   * waited for before the other is sent, because the page answers once to a picture.
   */
  quickly(at: Spot, ms?: number): Promise<void>;
}

function mouse(page: Page): Hand {
  let session: CDPSession | null = null;
  return {
    down: async ({ x, y }) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    move: ({ x, y }) => page.mouse.move(x, y),
    up: () => page.mouse.up(),
    quickly: async ({ x, y }, ms = 0) => {
      await page.mouse.move(x, y);
      const own = (session ??= await page.context().newCDPSession(page));
      const button = (type: 'mousePressed' | 'mouseReleased', timestamp: number) =>
        own.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, timestamp });
      const at = Date.now() / 1000;
      const down = button('mousePressed', at);
      if (ms > 0) await page.waitForTimeout(ms);
      await Promise.all([down, button('mouseReleased', at + ms / 1000)]);
    },
  };
}

/** Real touches, through the browser. Playwright's own can only tap. */
async function finger(page: Page): Promise<Hand> {
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Spot[], timestamp?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints, ...(timestamp === undefined ? {} : { timestamp }) }).then(() => undefined);
  return {
    down: (at) => touch('touchStart', [at]),
    move: (to) => touch('touchMove', [to]),
    up: () => touch('touchEnd', []),
    quickly: async (at, ms = 0) => {
      const from = Date.now() / 1000;
      const down = touch('touchStart', [at], from);
      if (ms > 0) await page.waitForTimeout(ms);
      await Promise.all([down, touch('touchEnd', [], from + ms / 1000)]);
    },
  };
}

async function drag(page: Page, hand: Hand, from: Spot, to: Spot): Promise<void> {
  await hand.down(from);
  for (let i = 1; i <= 8; i++) {
    await hand.move({ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    await page.waitForTimeout(30);
  }
}

const tap = (_page: Page, hand: Hand, at: Spot): Promise<void> => hand.quickly(at, 60);

/**
 * Where a place in the world is on the page, and that it can be got at there:
 * on the screen, with none of the interface on top of it.
 */
async function onPage(page: Page, what: string, place: readonly [number, number, number] | string): Promise<Spot> {
  const found = await page.evaluate((place) => {
    const { camera, scene, gl } = window.__someMore!.three!;
    const at = camera.position.clone();
    if (typeof place !== 'string') {
      at.set(place[0], place[1], place[2]);
    } else {
      const thing = scene.getObjectByName(place);
      if (!thing) return { missing: true as const };
      // The middle of everything there is of it.
      let count = 0;
      const middle = at.clone().set(0, 0, 0);
      thing.updateWorldMatrix(true, true);
      thing.traverse((part) => {
        const geometry = (part as unknown as { geometry?: { computeBoundingBox(): void; boundingBox: { getCenter(v: typeof at): void } } }).geometry;
        if (!geometry) return;
        geometry.computeBoundingBox();
        geometry.boundingBox.getCenter(at);
        middle.add(part.localToWorld(at));
        count++;
      });
      at.copy(middle).multiplyScalar(1 / Math.max(1, count));
    }
    at.project(camera);
    const { left, top, width, height } = gl.domElement.getBoundingClientRect();
    const x = left + ((at.x + 1) / 2) * width;
    const y = top + ((1 - at.y) / 2) * height;
    const under = document.elementFromPoint(x, y);
    return {
      missing: false as const,
      x,
      y,
      over: under === gl.domElement ? null : (under?.closest('[data-testid]')?.getAttribute('data-testid') ?? under?.tagName ?? 'nothing at all'),
    };
  }, place);
  expect(found.missing, `there is no ${what}`).toBe(false);
  if (found.missing) throw new Error(what);
  expect(found.over, `${what} is at (${Math.round(found.x)}, ${Math.round(found.y)}), and what is there is`).toBeNull();
  return { x: found.x, y: found.y };
}

interface Now {
  readonly stage: string;
  readonly held: string | null;
  readonly down: readonly { readonly kind: string; readonly off: number }[];
  readonly machine: string;
  readonly program: string;
  readonly door: number;
  readonly bites: number;
  readonly standing: Spot;
}

function now(page: Page): Promise<Now> {
  return page.evaluate(() => {
    const { ritual } = window.__someMore!.store.state;
    const { x, z } = window.__someMore!.player!.position;
    return {
      stage: ritual.stage,
      held: ritual.assembly.heldKind,
      down: ritual.assembly.components.map(({ kind, offset }) => ({ kind, off: Math.hypot(offset.x, offset.z) })),
      machine: ritual.machine.stage,
      program: ritual.machine.program,
      door: ritual.machine.door,
      bites: ritual.bite.bites,
      standing: { x, y: z },
    };
  });
}

/** Everybody has got to where they were going and is looking at it. */
async function arrived(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__someMore!.player!.moveTarget === null, null, { timeout: 30_000 });
  await waitForCameraStill(page);
}

const PEOPLE = [
  { with: 'a mouse', viewport: { width: 1280, height: 720 }, touch: false },
  { with: 'a finger', viewport: { width: 390, height: 844 }, touch: true },
] as const;

for (const person of PEOPLE) {
  test.describe(`with nothing but ${person.with}`, () => {
    test.use({ viewport: person.viewport, hasTouch: person.touch, isMobile: person.touch });

    test('somebody can build one, freeze it, lift it out and take a bite', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await openWorld(page, 'hands', 'pine_hollow', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      /** A finger is under what it is holding, so it aims that much lower. */
      const under = person.touch ? 48 : 0;
      const press = async (what: string, name: string): Promise<void> => tap(page, hand, await onPage(page, what, name));

      await act(page, 'arrive');
      await act(page, 'beginRoasting');
      await act(page, 'advanceSeconds', 20);
      await act(page, 'finishRoasting');
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'assembling');
      await page.waitForTimeout(400);
      await arrived(page);

      /* The stump --------------------------------------------------------- */
      const stump = (right: number, up: number, near: number) => onPage(page, 'the stump', benchToWorld([right, up, near]));
      /** The top of what is there, and what is over it when a piece is carried over it. */
      const top = async (): Promise<number> =>
        stackTop({ components: await page.evaluate(() => window.__someMore!.store.state.ritual.assembly.components) });
      const over = async (right: number, near: number): Promise<Spot> => {
        const { x, y } = await stump(right, (await top()) + CARRIED_UP, near);
        return { x, y: y + under };
      };
      const packet = await stump(-0.14, 0.01, 0.05);

      await drag(page, hand, packet, await over(0.004, 0.002));
      expect((await now(page)).held, 'dragged off the packet').toBe('graham-bottom');
      await hand.up();
      expect((await now(page)).down.map(({ kind }) => kind)).toEqual(['graham-bottom']);

      // Let go of over the edge of the stump, it is still in the hand.
      const aside = await over(0.02, 0.17);
      await drag(page, hand, packet, aside);
      await hand.up();
      expect(await now(page), 'let go of off the plate').toMatchObject({ held: 'chocolate', stage: 'assembling' });
      await drag(page, hand, aside, await over(-0.006, 0.004));
      await hand.up();
      expect((await now(page)).down.length).toBe(2);

      // Some people cannot drag. One tap to have it, and one where it goes.
      await tap(page, hand, packet);
      expect(await now(page)).toMatchObject({ held: 'marshmallow' });
      await tap(page, hand, person.touch ? await stump(0.002, await top(), 0.004) : await over(0.002, 0.004));
      expect((await now(page)).down.length).toBe(3);

      await drag(page, hand, packet, await over(0.004, 0.002));
      await hand.up();
      const built = await now(page);
      expect(built.down.map(({ kind }) => kind)).toEqual(['graham-bottom', 'chocolate', 'marshmallow', 'graham-top']);
      for (const { kind, off } of built.down) expect(off, kind).toBeLessThan(0.015);
      expect(built.stage).toBe('machine');

      /* The machine ------------------------------------------------------- */
      // A look at it, and then their own feet take them over there.
      await page.waitForTimeout(1500);
      await arrived(page);
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.machine.door > 0.95);
      const { standing } = await now(page);

      if (person.touch) {
        // By the prompt, which did nothing when you got there with a s'more.
        await page.getByTestId('reach').tap();
      } else {
        await press('the tray', 'tray');
      }
      await expect.poll(async () => (await now(page)).machine, { message: 'put in' }).toBe('loaded');
      await page.waitForTimeout(500);

      await press('the door', 'door');
      await expect.poll(async () => (await now(page)).machine, { message: 'shut' }).toBe('door-closed');
      await press('the latch', 'target-latch');
      await expect.poll(async () => (await now(page)).machine, { message: 'latched' }).toBe('latched');
      await press('the soft set key', 'target-soft-set');
      await expect.poll(async () => (await now(page)).program, { message: 'which program' }).toBe('soft-set');
      await press('the button that says go', 'target-confirm');
      await expect.poll(async () => (await now(page)).machine, { message: 'armed' }).toBe('armed');
      await press('the lever', 'target-lever');
      await expect.poll(async () => (await now(page)).machine, { message: 'running' }).toBe('processing');

      // Working it is not a reason to have walked anywhere.
      const after = (await now(page)).standing;
      expect(Math.hypot(after.x - standing.x, after.y - standing.y)).toBeLessThan(0.05);

      await advanceUntil(page, "r.machine.stage === 'complete'", 'frozen');
      await press('the latch', 'target-latch');
      await expect.poll(async () => (await now(page)).machine, { message: 'let go' }).toBe('unlatched');

      /* The reveal -------------------------------------------------------- */
      // Where it is in the picture, every frame from when the door is open.
      await page.evaluate(() => {
        const { scene, camera } = window.__someMore!.three!;
        const track: { x: number; y: number }[] = [];
        (window as unknown as { __track: typeof track }).__track = track;
        const look = (): void => {
          const { stage } = window.__someMore!.store.state.ritual;
          if (stage === 'eating') return;
          const smore = scene.getObjectByName('sandwich');
          if (stage === 'reveal' && smore) {
            const at = smore.getWorldPosition(camera.position.clone());
            at.y += 0.02;
            at.project(camera);
            track.push({ x: at.x, y: at.y });
          }
          requestAnimationFrame(look);
        };
        look();
      });
      await press('the door', 'door');
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'reveal', null, { timeout: 30_000 });
      await arrived(page);
      await page.waitForTimeout(600);
      const track = await page.evaluate(() => (window as unknown as { __track: { x: number; y: number }[] }).__track);
      expect(track.length).toBeGreaterThan(5);
      for (const [frame, { x, y }] of track.entries()) {
        expect(Math.max(Math.abs(x), Math.abs(y)), `the s'more on frame ${frame} of ${track.length}, from the middle`).toBeLessThan(0.75);
      }
      // And in the middle, once they have stopped. It used to be a fifth of the
      // way over to one side on a phone, because the head stopped turning first.
      const last = track[track.length - 1]!;
      expect(Math.abs(last.x), 'how far to one side it ends up').toBeLessThan(0.1);
      expect(Math.abs(last.y)).toBeLessThan(0.35);

      const smore = await onPage(page, 'the s’more', 'sandwich');
      await drag(page, hand, smore, { x: smore.x + 6, y: smore.y - 90 });
      await hand.up();
      expect((await now(page)).stage, 'lifted off the tray').toBe('eating');

      await arrived(page);
      await page.waitForTimeout(700);
      /*
       * Three, one after another, from where they are standing. A press on it
       * used to be a press on the ground behind it too, so the first bite sent
       * them off into the trees and the ones after that were aimed at a s'more
       * swinging about in the hand of somebody walking.
       */
      const feet = () => page.evaluate(() => ({ ...window.__someMore!.player!.position }));
      const from = await feet();
      for (const [taken, held] of [[1, 60], [2, 60], [3, 900]] as const) {
        await hand.down(await onPage(page, 'the s’more in their hand', 'sandwich'));
        await page.waitForTimeout(held);
        await hand.up();
        await expect.poll(async () => (await now(page)).bites, { message: `bite ${taken}` }).toBe(taken);
        await page.waitForTimeout(1500);
      }
      const to = await feet();
      expect(Math.hypot(to.x - from.x, to.z - from.z), 'how far eating it took them, in metres').toBeLessThan(0.05);
      expect(errors).toEqual([]);
    });

    /*
     * A press on the machine from the other side of the fire is the way over to
     * it. It was that, and a hand on its door as well: it opened by itself, and
     * there was a finished s'more in it that nobody had made.
     */
    test('somebody with nothing for the machine can walk over, look inside it and shut it', async ({ page }) => {
      await openWorld(page, 'hands', 'pine_hollow', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      const front = machineToWorld([-0.1, 0.62, 0.3]);
      await page.evaluate(([x, , z]) => {
        const { player } = window.__someMore!;
        Object.assign(player!.position, { x: 0.6, z: 1.9 });
        player!.facing = Math.atan2(z - 1.9, x - 0.6);
        player!.pitch = -0.12;
      }, front);
      await waitForCameraStill(page);
      const inside = () =>
        page.evaluate(() => {
          const { store, three } = window.__someMore!;
          const { ritual } = store.state;
          return {
            stage: ritual.stage,
            machine: ritual.machine.stage,
            open: Math.round(ritual.machine.door),
            made: ritual.onTray ?? ritual.sandwich,
            // Something on the tray, or a light on it to say that there might be.
            tray: ['target-mouth', 'sandwich'].filter((name) => three!.scene.getObjectByName(name)),
          };
        });
      const nothing = { stage: 'at-fire', machine: 'idle', made: null, tray: [] };
      /**
       * By hand with a mouse. On a phone it swings right out of the picture, and
       * there it is the button, once that has said all it has to say about it.
       */
      const door = async (open: number): Promise<void> => {
        if (!person.touch) return tap(page, hand, await onPage(page, 'the door', 'door'));
        for (let press = 0; press < 6 && (await inside()).open !== open; press += 1) {
          await page.getByTestId('reach').tap();
          await page.waitForTimeout(1500);
        }
      };

      await tap(page, hand, await onPage(page, 'the machine, across the fire', front));
      await arrived(page);
      await act(page, 'advanceSeconds', 5);
      expect(await inside(), 'walked over to').toEqual({ ...nothing, open: 0 });
      const { standing } = await now(page);
      expect(Math.hypot(standing.x - LAYOUT.machine[0], standing.y - LAYOUT.machine[2]), 'how far from it they are').toBeLessThan(1.6);

      // They look down at it, which is a thing that a hand can do too, and is not what is being asked.
      await page.evaluate(() => void (window.__someMore!.player!.pitch = -0.62));
      await waitForCameraStill(page);
      await door(1);
      await expect.poll(async () => (await inside()).open, { message: 'opened' }).toBe(1);
      await act(page, 'advanceSeconds', 20);
      await page.waitForTimeout(300);
      expect(await inside(), 'looked into').toEqual({ ...nothing, open: 1 });

      await door(0);
      await expect.poll(async () => (await inside()).open, { message: 'shut' }).toBe(0);
      await act(page, 'advanceSeconds', 20);
      expect(await inside(), 'and it stays shut').toEqual({ ...nothing, open: 0 });
    });

    test('a call goes out for as long as it is held, breaks as it is slid, and comes back', async ({ page }) => {
      await openWorld(page, 'hands', 'loonwater_narrows');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await waitForCameraStill(page);
      const button = page.getByTestId('act-call');
      await expect(button, 'there is nothing to call out to from the fire').toHaveCount(0);
      await page.evaluate(() => {
        const { player, walkable } = window.__someMore!;
        const { bearing, distanceM } = walkable!.basin!;
        Object.assign(player!.position, { x: Math.cos(bearing) * (distanceM - 0.9), z: Math.sin(bearing) * (distanceM - 0.9) });
        Object.assign(player!, { facing: bearing, pitch: -0.05, moveTarget: null });
      });
      await expect(button).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('notice')).toContainText('Cup your hands');
      const hand = person.touch ? await finger(page) : mouse(page);
      const at = async (): Promise<Spot> => {
        const box = (await button.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const heard = (kind: string, more = ''): string => `r.callingEvents.some((e) => e.kind === '${kind}'${more})`;

      // Pressed and let go of, it is a clap, and never a note.
      await hand.quickly(await at());
      await waitForWorld(page, heard('clap'), 'a pair of hands', 15_000);
      await expect(page.getByTestId('subtitle')).toContainText('off the island', { timeout: 40_000 });
      expect(await page.evaluate(() => (window.__someMore!.store.state.ritual as unknown as { callingEvents: { kind: string }[] }).callingEvents.map(({ kind }) => kind))).not.toContain('note');
      // The words that said so go again, and take nothing with them: a thumb is about to come down there.
      const there = await at();
      await expect(page.getByTestId('subtitle')).toHaveCount(0, { timeout: 20_000 });
      expect(await at(), 'where the button is, once the words have gone').toEqual(there);

      // Held, it is a voice, and there are two hands to be seen that it is coming out of.
      const from = await at();
      await hand.down(from);
      await waitForWorld(page, 'r.calling.heldS > 0.7', 'a note going out', 20_000);
      expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('calling-hands')?.visible)).toBe(true);
      // Up, off the button altogether, and still held. And the button has not gone from under it.
      for (let up = 15; up <= 90; up += 15) await hand.move({ x: from.x, y: from.y - up });
      await waitForWorld(page, 'r.calling.bend > 0.9', 'the break in it', 20_000);
      const now = await at();
      expect(Math.hypot(now.x - from.x, now.y - from.y)).toBeLessThan(2);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-calling`);
      await hand.move({ x: from.x, y: from.y - 5 });
      await waitForWorld(page, 'r.calling.bend < 0.4 || r.calling.heldS === null', 'it coming down again', 20_000);
      await hand.up();
      await waitForWorld(page, heard('sung', ' && e.likeness > 0.4'), 'something like a loon', 15_000);
      await waitForWorld(page, 'r.calling.heldS === null', 'nothing more coming out', 10_000);
      await waitForWorld(page, heard('returned', ' && !e.clap'), 'their own voice, back', 40_000);
      await expect.poll(() => page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('calling-hands')?.visible), { timeout: 15_000 }).toBe(false);
    });

    test('a blade of grass is blown on for as long as it is held, and pulled as tight as it is slid', async ({ page }) => {
      await openWorld(page, 'hands', 'sweetgrass_coulee');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await waitForCameraStill(page);
      const button = page.getByTestId('act-whistle');
      const subtitle = page.getByTestId('subtitle');
      await expect(button, 'there is none by the fire').toHaveCount(0);
      const stood = await page.evaluate(() => {
        const { player } = window.__someMore!;
        Object.assign(player!.position, { x: 5, z: 2 });
        Object.assign(player!, { facing: 0.4, pitch: -0.1, moveTarget: null });
        return { x: 5, z: 2 };
      });
      await expect(button).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('guidance')).toContainText('tap pick a blade of grass');
      const hand = person.touch ? await finger(page) : mouse(page);
      const at = async (): Promise<Spot> => {
        const box = (await button.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const shown = () => page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('whistling-hands')?.visible);

      // Pressed and let go of, there is one between their thumbs, and nobody has blown on it.
      await hand.quickly(await at());
      await waitForWorld(page, 'r.whistle.idleS !== null && r.whistle.readyS === 0', 'one between their thumbs', 15_000);
      await expect(page.getByTestId('seen')).toContainText('you pick a broad one', { timeout: 10_000 });
      await expect.poll(shown, { timeout: 10_000 }).toBe(true);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.whistle!.tries)).toBe(0);

      // Held, it is a breath. Up, it is tighter, and down again it is not. The button has not gone from under it.
      let from = await at();
      await hand.down(from);
      await waitForWorld(page, 'r.whistle.breath > 0.8', 'a breath of it', 20_000);
      await expect(page.getByTestId('guidance')).toContainText('slide up tighter');
      for (let up = 20; up <= 80; up += 20) await hand.move({ x: from.x, y: from.y - up });
      await waitForWorld(page, 'r.whistle.pulledTo > 0.85 || r.whistle.blownS === null', 'it pulled tight', 15_000);
      const now = await at();
      expect(Math.hypot(now.x - from.x, now.y - from.y)).toBeLessThan(2);
      await hand.move({ x: from.x, y: from.y + 20 });
      await waitForWorld(page, 'r.whistle.pulledTo < 0.2 || r.whistle.blownS === null', 'and slack again', 15_000);
      await hand.up();
      await waitForWorld(page, "r.whistle.tries === 1 && r.whistleEvents.some((one) => one.kind === 'blew')", 'the end of that breath', 15_000);

      // About half way up is where the note is, and the first few times that they find it they jump.
      for (let go = 0; go < 7 && !(await page.evaluate(() => window.__someMore!.store.state.ritual.whistle!.can)); go++) {
        const { pulledTo, tries } = await page.evaluate(() => {
          const { pulledTo, tries } = window.__someMore!.store.state.ritual.whistle!;
          return { pulledTo, tries };
        });
        from = await at();
        await hand.down(from);
        await hand.move({ x: from.x, y: from.y - (0.64 - pulledTo) * 130 });
        await waitForWorld(page, 'r.whistle.can || r.whistle.slipped || r.whistle.blownS > 2.4', 'something coming of it', 20_000);
        if (go === 0) await capture(page, `hands-${person.with.replace(/^an? /, '')}-whistle`);
        await hand.up();
        await waitForWorld(page, `r.whistle.can || r.whistle.tries > ${tries}`, 'the end of that breath', 15_000);
      }
      await waitForWorld(page, "r.whistleEvents.some((one) => one.kind === 'learned')", 'the knack of it', 5_000);
      await expect(subtitle).toContainText(/there it is|a cow answers/, { timeout: 10_000 });

      // They put it down when there is nothing more they want with it, and none of that has taken them anywhere.
      await expect.poll(shown, { timeout: 40_000 }).toBe(false);
      const ended = await page.evaluate(() => ({ ...window.__someMore!.player!.position }));
      expect(Math.hypot(ended.x - stood.x, ended.z - stood.z)).toBeLessThan(0.05);
    });

    test('a finger in a rock pool goes where it is put, and one of them holds on to it', async ({ page }) => {
      await openWorld(page, 'hands', 'longlight_shore');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await waitForCameraStill(page);
      const hand = person.touch ? await finger(page) : mouse(page);
      // On the rock, a pace short of the first of them.
      const pool = await page.evaluate(() => {
        const { player, store } = window.__someMore!;
        const { pools, rotation } = store.state.ritual.tidepools!;
        const { x, z, radiusM } = pools[0]!;
        const [cos, sin, off] = [Math.cos(rotation), Math.sin(rotation), radiusM + 1.35];
        Object.assign(player!.position, { x: x + cos * off, z: z + sin * off });
        Object.assign(player!, { facing: rotation + Math.PI, pitch: -0.6, moveTarget: null });
        return { x, z };
      });
      await arrived(page);
      // The first press is over to it, as it is with anything else, and the next is down.
      const standing = (await now(page)).standing;
      await tap(page, hand, await onPage(page, 'the water in the first pool', [pool.x, 0.245, pool.z]));
      await expect.poll(async () => { const at = (await now(page)).standing; return Math.hypot(at.x - standing.x, at.y - standing.y); }, { timeout: 15_000 }).toBeGreaterThan(0.3);
      await arrived(page);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.tidepools!.over)).toBeNull();
      await tap(page, hand, await onPage(page, 'the water in the first pool', [pool.x, 0.245, pool.z]));
      await waitForWorld(page, 'r.tidepools.over === 0', 'down beside it', 20_000);
      await arrived(page);
      await expect(page.getByTestId('guidance')).toContainText('Touch the water');

      // Whichever of the anemones has nothing of the interface over it.
      const [on, off] = await page.evaluate(() => {
        const { store, three } = window.__someMore!;
        const { pools, rotation } = store.state.ritual.tidepools!;
        const { x, z, anemones } = pools[0]!;
        const { left, top, width, height } = three!.gl.domElement.getBoundingClientRect();
        const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
        const seen = anemones.map((one) => {
          const at = three!.camera.position.clone().set(x + one.x * sin + one.z * cos, one.up + 0.025, z - one.x * cos + one.z * sin).project(three!.camera);
          return { x: left + ((at.x + 1) / 2) * width, y: top + ((1 - at.y) / 2) * height, sizeM: one.sizeM };
        });
        const clear = seen.filter((at) => document.elementFromPoint(at.x, at.y) === three!.gl.domElement).sort((a, b) => b.sizeM - a.sizeM);
        return [clear[0]!, { x: left + width / 2, y: top + height * 0.45 }];
      });
      const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
      const from = await looking();
      await hand.down(on);
      await waitForWorld(page, "r.tidepoolEvents.some((e) => e.kind === 'shut' && e.by === 'finger')", 'one of them shutting on it', 20_000);
      await expect(page.getByTestId('subtitle')).toContainText(/finger|other side/, { timeout: 10_000 });
      expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('pool-hand')?.visible)).toBe(true);
      await page.waitForTimeout(500);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-pool`);

      // Moved, it is the finger that goes and not their head.
      const finger0 = await page.evaluate(() => ({ ...window.__someMore!.store.state.ritual.tidepools!.finger! }));
      for (let i = 1; i <= 6; i++) await hand.move({ x: on.x + ((off.x - on.x) * i) / 6, y: on.y + ((off.y - on.y) * i) / 6 });
      await expect
        .poll(() => page.evaluate((was) => { const now = window.__someMore!.store.state.ritual.tidepools!.finger; return now ? Math.hypot(now.x - was.x, now.z - was.z) : -1; }, finger0), { timeout: 15_000 })
        .toBeGreaterThan(0.05);
      expect(await looking()).toEqual(from);
      await hand.up();
      await waitForWorld(page, 'r.tidepools.finger === null && r.tidepools.over === 0', 'the finger out, and them still down there', 10_000);
      await expect.poll(() => page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('pool-hand')?.visible), { timeout: 15_000 }).toBe(false);

      const reach = page.getByTestId('reach');
      await expect(reach).toHaveAttribute('aria-label', 'Straighten up');
      const box = (await reach.boundingBox())!;
      await tap(page, hand, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await waitForWorld(page, 'r.tidepools.over === null', 'on their feet again', 15_000);
    });

    test('a hand goes in the tub where it is put, and so do they', async ({ page }) => {
      await openWorld(page, 'camp-night', 'ashfall_barrens');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await waitForCameraStill(page);
      const hand = person.touch ? await finger(page) : mouse(page);
      const at = await page.evaluate(() => {
        const { player, store } = window.__someMore!;
        const soak = store.state.ritual.soak!;
        soak.waterC = 39.6;
        const { x, z, rotation } = soak;
        // Off to one side of it, with the box itself in the way of a straight line to the front.
        const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
        Object.assign(player!.position, { x: x + cos * 0.6 + sin * 3.2, z: z + sin * 0.6 - cos * 3.2 });
        Object.assign(player!, { facing: Math.atan2(cos * 3.2 - sin * 1.35, -sin * 3.2 - cos * 1.35), pitch: -0.25, moveTarget: null });
        return { x: x - cos * 0.75, z: z - sin * 0.75, sin, cos };
      });
      await arrived(page);
      /** So far right of the middle of the water, and nearer them, where nothing is over it. */
      const water = async (): Promise<Spot> => {
        for (const [right, front] of [[0, 0], [0, 0.2], [-0.25, 0.1], [-0.4, 0.2], [0.25, 0.1], [-0.25, -0.2]] as const) {
          const found = await page.evaluate(
            ([x, y, z]) => {
              const { camera, gl } = window.__someMore!.three!;
              const to = camera.position.clone().set(x, y, z).project(camera);
              const { left, top, width, height } = gl.domElement.getBoundingClientRect();
              const spot = { x: left + ((to.x + 1) / 2) * width, y: top + ((1 - to.y) / 2) * height };
              return document.elementFromPoint(spot.x, spot.y) === gl.domElement ? spot : null;
            },
            [at.x + right * at.sin + front * at.cos, 0.585, at.z - right * at.cos + front * at.sin] as const,
          );
          if (found) return found;
        }
        throw new Error('there is none of the water that has nothing over it');
      };

      // From over there it is the way over to it, round to the front, and by the time they are there they are looking at it.
      await tap(page, hand, await water());
      await expect.poll(async () => { const { standing } = await now(page); return Math.hypot(standing.x - at.x, standing.y - at.z); }, { timeout: 20_000 }).toBeLessThan(1.35);
      await arrived(page);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.soakEvents.length), 'and nothing was done to it from over there').toBe(0);

      // A touch is long enough to find out.
      await hand.quickly(await water());
      await waitForWorld(page, "r.soakEvents.some((e) => e.kind === 'felt' && e.as === 'right')", 'how hot it is', 15_000);
      await expect(page.getByTestId('subtitle')).toContainText('just right', { timeout: 10_000 });
      await waitForWorld(page, 'r.soak.hand === null', 'the hand out by itself', 15_000);
      // The words go, and the buttons over them stay where a thumb is on its way to.
      const where = (): Promise<{ x: number; y: number } | null> => page.getByTestId('reach').boundingBox();
      const there = await where();
      await expect(page.getByTestId('subtitle')).toHaveCount(0, { timeout: 15_000 });
      expect(await where()).toEqual(there);

      // The chain is something to pull, and the button is the same thing.
      const plug = page.getByTestId('act-plug');
      const press = async (testId: string): Promise<void> => {
        const box = (await page.getByTestId(testId).boundingBox())!;
        await tap(page, hand, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      };
      await press('act-plug');
      await waitForWorld(page, '!r.soak.plugged', 'the plug out', 15_000);
      await expect(plug).toHaveAttribute('aria-label', 'Put the plug back');
      await press('act-plug');
      await waitForWorld(page, 'r.soak.plugged', 'and back in', 15_000);

      const reach = page.getByTestId('reach');
      await press('reach');
      await expect(reach).toHaveAttribute('aria-label', 'Get in', { timeout: 15_000 });
      await press('reach');
      await waitForWorld(page, "r.soakEvents.some((e) => e.kind === 'got in')", 'sitting in it', 20_000);
      await expect(reach).toHaveAttribute('aria-label', 'Get out', { timeout: 15_000 });
      await waitForCameraStill(page);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-tub`);

      // In it, a hand held in the water goes where the finger goes, and their head stays where it is.
      const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
      const from = await looking();
      const on = await water();
      await hand.down(on);
      await waitForWorld(page, 'r.soak.hand !== null', 'a hand in it', 15_000);
      for (let i = 1; i <= 8; i++) {
        await hand.move({ x: on.x + (i % 2 === 0 ? 0 : 60), y: on.y });
        await page.waitForTimeout(60);
      }
      await waitForWorld(page, "r.soakEvents.some((e) => e.kind === 'swept')", 'the water moving', 15_000);
      expect(await looking()).toEqual(from);
      await hand.up();
      await waitForWorld(page, 'r.soak.hand === null', 'the hand out of it', 15_000);

      await press('reach');
      await waitForWorld(page, "r.soakEvents.some((e) => e.kind === 'got out')", 'out of it', 20_000);
      await expect.poll(() => page.evaluate(() => window.__someMore!.player!.climb), { timeout: 15_000 }).toBeNull();
    });

    test('the sheet is hung, lit and looked at by pressing it, and one of the moths gets on their finger', async ({ page }) => {
      await pinNight(page, LONG_NIGHT);
      await openWorld(page, 'camp-night', 'pine_hollow');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await waitForCameraStill(page);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
      const hand = person.touch ? await finger(page) : mouse(page);
      const press = async (testId: string): Promise<void> => {
        const box = (await page.getByTestId(testId).boundingBox({ timeout: 15_000 }))!;
        await tap(page, hand, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      };
      await page.evaluate(([x, , z]) => {
        const { player } = window.__someMore!;
        const nearer = 1 - 1 / Math.hypot(x, z);
        Object.assign(player!.position, { x: x * nearer, z: z * nearer });
        Object.assign(player!, { facing: Math.atan2(z, x), pitch: -0.8, moveTarget: null });
      }, LAYOUT.torch);
      await arrived(page);
      await tap(page, hand, await onPage(page, 'the torch', 'torch-on-the-log'));
      await waitForWorld(page, 'r.torch.held && r.torch.on', 'the torch in their hand', 10_000);

      const front = await page.evaluate(() => {
        const { player, store, three } = window.__someMore!;
        const { x, z, rotation } = store.state.ritual.mothSheet!;
        Object.assign(player!.position, { x: x + Math.cos(rotation) * 3.4, z: z + Math.sin(rotation) * 3.4 });
        Object.assign(player!, { facing: rotation + Math.PI, pitch: -0.15, moveTarget: null });
        return { x, z, rotation, groundY: three!.scene.getObjectByName('moth-sheet')!.parent!.position.y };
      });
      /** Somewhere on the cloth: how far along it, and how far up. */
      const on = (x: number, up: number): [number, number, number] => {
        const at = outOfFrame(front, x, SHEET.z);
        return [at.x, front.groundY + up, at.z];
      };
      await arrived(page);
      // From over there a press on it, where it is folded over the end of the line, is the way over to it.
      const standing = (await now(page)).standing;
      await tap(page, hand, await onPage(page, 'the folded sheet', on(-0.7, 1.6)));
      await expect.poll(async () => { const at = (await now(page)).standing; return Math.hypot(at.x - standing.x, at.y - standing.y); }, { timeout: 15_000 }).toBeGreaterThan(0.8);
      await arrived(page);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.mothSheet!.up), 'and nothing was done to it from over there').toBe(false);

      const reach = page.getByTestId('reach');
      await expect(reach).toHaveAttribute('aria-label', 'Look at the clothesline', { timeout: 15_000 });
      await press('reach');
      await expect(reach).toHaveAttribute('aria-label', 'Hang the sheet', { timeout: 15_000 });
      await tap(page, hand, await onPage(page, 'the folded sheet', on(-0.7, 1.6)));
      await waitForWorld(page, 'r.mothSheet.hung === 1', 'it hung', 15_000);
      await arrived(page);
      await tap(page, hand, await onPage(page, 'the cloth', on(0, 1.4)));
      await waitForWorld(page, 'r.mothSheet.lit', 'a light behind it', 15_000);
      await advanceSeconds(page, 600);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-moth-sheet`);
      const leanIn = async (): Promise<void> => {
        // Each of the large ones is somewhere else for a few seconds a minute, and about one time in three hundred they all are.
        await waitForWorld(page, "r.mothSheet.visitors.some(({ kind, doing }) => (kind === 'pandora' || kind === 'polyphemus') && doing === 'sitting')", 'one of the large ones to settle', 30_000);
        await tap(page, hand, await onPage(page, 'the cloth', on(0, 1.4)));
        await waitForWorld(page, 'r.mothSheet.close', 'their nose to it', 15_000);
        await arrived(page);
      };
      await leanIn();
      await expect(page.getByTestId('guidance')).toContainText('Hold a finger to one of them', { timeout: 10_000 });
      // What they have leant in to is in the middle of the picture, and on a telephone there was a button over that, which was the one for touching it.
      const over = await page.evaluate(() => [-24, 0, 24].flatMap((x) => [-24, 0, 24].map((y) => document.elementFromPoint(innerWidth / 2 + x, innerHeight / 2 + y)?.closest('[data-testid], canvas')?.getAttribute('data-testid') ?? null)));
      expect(over.filter(Boolean), 'what is over the middle of the picture').toEqual([]);

      // One of the two kinds that get on, which is what they have leant in to look at: whichever of them is nearest to the middle of the picture, if it is in it and not behind a button.
      const moth = (): Promise<{ x: number; up: number } | null> =>
        page.evaluate(({ x, z, rotation, groundY, clothZ }) => {
          const { store, three } = window.__someMore!;
          const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
          const canvas = three!.gl.domElement;
          const { left, top, width, height } = canvas.getBoundingClientRect();
          const off = (one: { x: number; up: number }): number => {
            const at = three!.camera.position.clone().set(x + one.x * sin + clothZ * cos, groundY + one.up, z - one.x * cos + clothZ * sin).project(three!.camera);
            const free = document.elementFromPoint(left + ((at.x + 1) / 2) * width, top + ((1 - at.y) / 2) * height) === canvas;
            return free ? Math.hypot(at.x, at.y) : Infinity;
          };
          const [one] = store.state.ritual.mothSheet!.visitors.filter((visitor) => (visitor.kind === 'pandora' || visitor.kind === 'polyphemus') && visitor.doing === 'sitting' && off(visitor) < 0.7).sort((a, b) => off(a) - off(b));
          return one ? { x: one.x, up: one.up } : null;
        }, { ...front, clothZ: SHEET.z });
      // About one time in fifteen it has gone on to somewhere else by the time they are there. Then they stand back, and look again.
      for (let again = 0; !(await moth()); again += 1) {
        expect(again, 'whichever they look at is gone when they get there').toBeLessThan(6);
        await press('reach');
        await waitForWorld(page, '!r.mothSheet.close', 'back from it to look again', 15_000);
        await arrived(page);
        await leanIn();
      }
      const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
      const from = await looking();
      const held = "r.mothSheet.visitors.some((one) => one.doing === 'on the hand')";
      const it = (await moth())!;
      const spot = await onPage(page, 'the moth', on(it.x, it.up));
      await hand.down(spot);
      await waitForWorld(page, held, 'it walking up on to their finger', 25_000);
      await expect(page.getByTestId('seen')).toContainText('your finger', { timeout: 10_000 });
      expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('sheet-hand')?.visible)).toBe(true);
      await page.waitForTimeout(500);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-moth`);

      // Moved, the finger goes, with it on the end, and their head does not.
      const at = (): Promise<{ x: number; up: number } | null> => page.evaluate(() => { const { finger } = window.__someMore!.store.state.ritual.mothSheet!; return finger && { x: finger.x, up: finger.up }; });
      const was = (await at())!;
      for (let i = 1; i <= 6; i++) await hand.move({ x: spot.x - i * 6, y: spot.y - i * 9 });
      await expect.poll(async () => { const is = await at(); return is ? Math.hypot(is.x - was.x, is.up - was.up) : -1; }, { timeout: 15_000 }).toBeGreaterThan(0.02);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.mothSheet!.visitors.some(({ doing }) => doing === 'on the hand'))).toBe(true);
      expect(await looking()).toEqual(from);
      await hand.up();
      await waitForWorld(page, 'r.mothSheet.finger === null && r.mothSheet.close', 'the finger away, and them still there', 10_000);
      await waitForWorld(page, `!${held}`, 'it going back to where the light is', 10_000);

      // A tap is as good as holding it: it lasts until something has been done about it.
      await hand.quickly(await onPage(page, 'the cloth', on(it.x, it.up)));
      await waitForWorld(page, 'r.mothSheet.finger !== null', 'a finger to it', 10_000);
      await waitForWorld(page, 'r.mothSheet.finger === null', 'and away again by itself', 25_000);

      await press('reach');
      await waitForWorld(page, '!r.mothSheet.close', 'back from it', 15_000);
      await arrived(page);
      await press('act-torch-back');
      await waitForWorld(page, 'r.torch.held && !r.mothSheet.lit', 'the torch in their hand again', 10_000);
    });

    test('a hand is put up to the fire, and is one animal after another by pressing it', async ({ page }) => {
      await pinNight(page, LONG_NIGHT);
      await openWorld(page, 'camp-night', 'lantern_mesa');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
      await arrived(page);
      const hand = person.touch ? await finger(page) : mouse(page);
      const middleOf = async (testId: string): Promise<Spot> => {
        const box = (await page.getByTestId(testId).boundingBox({ timeout: 15_000 }))!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const being = (): Promise<string | null> => page.evaluate(() => window.__someMore!.store.state.ritual.shadowPlay!.being);
      const guidance = page.getByTestId('guidance');

      await expect(page.getByTestId('act-shadow')).toHaveAttribute('aria-label', 'Put a hand up to the fire', { timeout: 15_000 });
      await tap(page, hand, await middleOf('act-shadow'));
      await waitForWorld(page, 'r.shadowPlay.being !== null', 'a hand up', 10_000);
      // What there is under that finger by the time it comes off is another button, and it was not meant for that one.
      await page.waitForTimeout(500);
      expect(await being(), 'and still up').toBe('hand');
      await arrived(page);
      await expect(guidance).toContainText('tap make another', { timeout: 10_000 });
      await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Get up');

      /** Somewhere on the rock with no button over it. */
      const view = page.viewportSize()!;
      const rock: Spot = { x: view.width * 0.42, y: view.height * 0.5 };
      await tap(page, hand, rock);
      await waitForWorld(page, "r.shadowPlay.being === 'coyote'", 'a coyote', 10_000);
      await hand.down(rock);
      await waitForWorld(page, 'r.shadowPlay.worked > 0.9 && r.shadowPlay.heldS > 1', 'its mouth open', 15_000);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-shadow`);
      await hand.up();
      await waitForWorld(page, "r.shadowPlayEvents.some((one) => one.kind === 'answered')", 'the real ones', 20_000);

      // Slid, it goes along with the finger, and does not turn into anything, and neither do they turn round.
      const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
      const from = await looking();
      await drag(page, hand, rock, { x: rock.x + view.width * 0.2, y: rock.y - view.height * 0.06 });
      await hand.up();
      const { across, up } = await page.evaluate(() => ({ ...window.__someMore!.store.state.ritual.shadowPlay! }));
      expect(across).toBeGreaterThan(0.03);
      expect(up).toBeGreaterThan(0.02);
      expect(await being()).toBe('coyote');
      expect(await looking()).toEqual(from);

      // The button is as good as the rock is, for a press and for holding it.
      await tap(page, hand, await middleOf('act-shadow'));
      await waitForWorld(page, "r.shadowPlay.being === 'hare'", 'a hare', 10_000);
      await hand.down(await middleOf('act-shadow'));
      await waitForWorld(page, 'r.shadowPlay.worked > 0.9', 'its ears back', 15_000);
      await hand.up();
      await waitForWorld(page, 'r.shadowPlay.heldS === null && r.shadowPlay.worked < 0.1', 'and up again', 15_000);
      expect(await being()).toBe('hare');

      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.shadowPlay.being === null', 'their hands down', 10_000);
      await expect(page.getByTestId('act-shadow')).toHaveAttribute('aria-label', 'Put a hand up to the fire', { timeout: 15_000 });
    });

    test('the pages of the register are turned by pressing them, and what is drawn on the last one is where it was drawn', async ({ page }) => {
      await pinNight(page, LONG_NIGHT);
      await openWorld(page, 'camp-night', 'meltwater_cirque');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
      const hand = person.touch ? await finger(page) : mouse(page);
      const middleOf = async (testId: string): Promise<Spot> => {
        const box = (await page.getByTestId(testId).boundingBox({ timeout: 15_000 }))!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const register = () =>
        page.evaluate(() => {
          const { page: at, entries, pencil, marked } = window.__someMore!.store.state.ritual.register!;
          return { page: at, last: entries.length - (marked > 0 ? 1 : 0), entries: entries.length, down: pencil?.down ?? false, marked };
        });
      const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
      const reach = page.getByTestId('reach');

      await besideTheTin(page);
      await expect(reach).toHaveAttribute('aria-label', 'Look at the cache under the capstone', { timeout: 15_000 });
      await tap(page, hand, await middleOf('reach'));
      await expect(reach).toHaveAttribute('aria-label', 'Take out the book', { timeout: 10_000 });
      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.register.page !== null', 'the book out', 10_000);
      await arrived(page);
      await expect.poll(() => page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('open-register')?.visible), { timeout: 15_000 }).toBe(true);
      // Somebody with a small picture has one page of it at a time.
      const across = await page.evaluate(() => window.__someMore!.store.state.ritual.register!.across);
      expect(across).toBe(person.touch ? 1 : 2);
      const { last } = await register();

      // Backwards by the page itself: pressed, on the left of the two of them, or drawn across like a page is.
      const [low, high] = await onThePaper(page, [[12, ROOM.tall - 14], [ROOM.wide - 12, ROOM.tall - 14]]);
      const other: Spot = { x: low!.x - (high!.x - low!.x), y: low!.y };
      if (across === 2) await tap(page, hand, other);
      else {
        await drag(page, hand, low!, high!);
        await hand.up();
      }
      await expect.poll(async () => (await register()).page, { message: 'the page before', timeout: 10_000 }).toBeLessThan(last);
      // And by the button, until there is one of the drawings.
      for (let i = 0; i < 4; i++) {
        await tap(page, hand, await middleOf('act-page-back'));
        await page.waitForTimeout(200);
      }
      const back = (await register()).page!;
      expect(back).toBeLessThan(last - 3);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-register-back`);
      for (let i = 0; i < 12 && (await register()).page !== last; i++) {
        await tap(page, hand, await middleOf('act-page-on'));
        await page.waitForTimeout(200);
      }
      expect((await register()).page, 'as far as the clean one').toBe(last);
      await page.waitForTimeout(700);

      // A line across it, where the pencil went and nowhere else, with their head kept still.
      const from = await looking();
      const line = [[24, 40], [80, 66]] as const;
      const [begin, end] = await onThePaper(page, line);
      const before = await lightOnThePaper(page, [[52, 53], [52, 80]]);
      await drag(page, hand, begin!, end!);
      expect((await register()).down, 'a pencil on the paper').toBe(true);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-register-drawing`);
      await hand.up();
      await waitForWorld(page, '!r.register.pencil.down', 'and up off it', 10_000);
      expect(await looking()).toEqual(from);
      const { entries, page: at } = await register();
      expect({ entries, at }).toEqual({ entries: last + 1, at: last });
      const marks = await page.evaluate(
        ([wide, [[x0, y0], [x1, y1]]]) => {
          const mine = window.__someMore!.store.state.ritual.register!.entries.at(-1)!;
          if (mine.from !== 'you') throw new Error('that is not theirs');
          const off: number[] = [];
          for (let i = 0; i < mine.marks.length * 8; i++) {
            if (((mine.marks[i >> 3]! >> (i & 7)) & 1) === 0) continue;
            const [x, y] = [i % wide, Math.floor(i / wide)];
            // How far from the line that was drawn.
            off.push(Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0));
          }
          return { many: off.length, furthest: Math.max(...off) };
        },
        [ROOM.wide, line] as const,
      );
      expect(marks.many).toBeGreaterThan(40);
      expect(marks.furthest, 'dots').toBeLessThan(2.5);
      await expect
        .poll(async () => {
          const [on] = await lightOnThePaper(page, [[52, 53]]);
          return before[0]! - on!;
        }, { message: 'to be seen on the paper', timeout: 15_000 })
        .toBeGreaterThan(before[0]! * 0.25);

      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.register.page === null', 'the book in the tin', 10_000);
      await expect(reach).toHaveAttribute('aria-label', 'Take out the book', { timeout: 15_000 });
    });

    test('the stones of the fold go along with whoever has hold of them, and one that is kept still is over the gap', async ({ page }) => {
      await pinNight(page, LONG_NIGHT);
      await openWorld(page, 'camp-night', 'foxglove_fells');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 3 });
      const hand = person.touch ? await finger(page) : mouse(page);
      const middleOf = async (testId: string): Promise<Spot> => {
        const box = (await page.getByTestId(testId).boundingBox({ timeout: 15_000 }))!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const wall = () =>
        page.evaluate(() => {
          const { ear, gap, covered, to, wall } = window.__someMore!.store.state.ritual.listening!;
          return { ear: { ...ear! }, gap, covered, going: to !== null, gaps: wall.gaps.map(({ along, up }) => ({ along, up })) };
        });
      const settled = (): Promise<void> => waitForWorld(page, 'r.listening.to === null && r.listening.aloneS > 0.7', 'at rest at one of them', 15_000);
      const reach = page.getByTestId('reach');

      await besideTheFold(page);
      await expect(reach).toHaveAttribute('aria-label', 'Look at the sheepfold', { timeout: 15_000 });
      await tap(page, hand, await middleOf('reach'));
      await expect(reach).toHaveAttribute('aria-label', 'Put your ear to the wall', { timeout: 10_000 });
      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.listening.ear !== null && r.listening.there', 'right up to it', 30_000);
      await arrived(page);
      await settled();
      await waitForCameraStill(page);

      // Pulled along by as much as it was pulled, and up by nothing.
      const from = await wall();
      const { width, height } = page.viewportSize()!;
      const begin: Spot = { x: width * 0.3, y: height * 0.42 };
      const pull = width * 0.4;
      await hand.down(begin);
      for (let i = 1; i <= 8; i++) await hand.move({ x: begin.x + (pull * i) / 8, y: begin.y });
      // Stopped, before it is let go of, or it goes on.
      await page.waitForTimeout(250);
      const { along, up } = (await wall()).ear;
      expect(from.ear.along - along, 'metres further along it').toBeGreaterThan(person.touch ? 0.12 : 0.35);
      expect(Math.abs(up - from.ear.up)).toBeLessThan(0.03);
      expect((await wall()).covered, 'and no finger over anything').toBe(0);
      await hand.up();
      await settled();
      expect((await wall()).ear.along, 'on to the next of them, and not back').toBeLessThan(from.ear.along - 0.1);

      // One of the stones, further along, by touching it.
      await waitForCameraStill(page);
      const { ear, gaps } = await wall();
      const [near, far] = person.touch ? [0.13, 0.28] : [0.3, 0.55];
      const next = gaps.filter((gap) => ear.along - gap.along > near! && ear.along - gap.along < far! && Math.abs(gap.up - ear.up) < 0.2)[0]!;
      const [stone] = await onTheStones(page, [[next.along, next.up]]);
      expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, stone!), 'nothing of the interface over it').toBe('CANVAS');
      await hand.quickly(stone!);
      await expect.poll(async () => (await wall()).ear.along, { message: 'an ear to that one', timeout: 15_000 }).toBeLessThan(ear.along - near! * 0.8);
      await settled();

      // Kept still, it is over the gap that they are at. And slid away again, it has hold of the stones.
      await waitForCameraStill(page);
      const { gap } = await wall();
      await hand.down(begin);
      await waitForWorld(page, 'r.listening.covered === 1', 'a finger right over it', 15_000);
      expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('listening-hand')?.visible)).toBe(true);
      await capture(page, `hands-${person.with.replace(/^an? /, '')}-listening`);
      await hand.move({ x: begin.x + 5, y: begin.y });
      await page.waitForTimeout(150);
      expect(await wall(), 'nobody’s is ever quite still').toMatchObject({ gap, covered: 1 });
      for (let i = 1; i <= 6; i++) await hand.move({ x: begin.x + (pull * i) / 6, y: begin.y });
      await waitForWorld(page, 'r.listening.covered === 0', 'the finger off it', 15_000);
      expect((await wall()).ear.along).toBeLessThan(gaps[gap]!.along + 0.02);
      await hand.up();

      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.listening.ear === null', 'on their feet again', 10_000);
      await expect(reach).toHaveAttribute('aria-label', 'Put your ear to the wall', { timeout: 15_000 });
    });

    test('a rail is got up on by pressing it, and walked along for as long as a button is held, and leant on as it is slid', async ({ page }) => {
      await pinNight(page, LONG_NIGHT);
      await openWorld(page, 'camp-night', 'copperline_halt');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 1 });
      await waitForCameraStill(page);
      const hand = person.touch ? await finger(page) : mouse(page);
      const middleOf = async (testId: string): Promise<Spot> => {
        const box = (await page.getByTestId(testId).boundingBox({ timeout: 15_000 }))!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const reach = page.getByTestId('reach');
      const walkOn = page.getByTestId('act-rail');
      const where = () => page.evaluate(() => { const { position: { x, z }, facing, moveTarget, speed } = window.__someMore!.player!; return { x, z, facing, going: moveTarget !== null, speed }; });

      // By pressing the rail itself, which is right there by their feet.
      await onTheLine(page, 27, 1.15, 'out', -0.55);
      await expect(reach).toHaveAttribute('aria-label', 'Step up on the rail', { timeout: 15_000 });
      await waitForCameraStill(page);
      await expect(walkOn, 'there is nothing to walk on along yet').toHaveCount(0);
      await hand.quickly(await onTheTop(page, 28.4, 1));
      await waitForWorld(page, 'r.rail.on === 1 && r.rail.up === 1', 'both feet on it', 15_000);
      await expect(page.getByTestId('guidance')).toContainText('hold walk on, slide lean, let go steady');
      await expect(walkOn).toHaveAttribute('aria-label', 'Walk on');
      // And off it by the button, and up again by that.
      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.rail.on === null', 'off it', 15_000);
      await expect(reach).toHaveAttribute('aria-label', 'Step up on the rail', { timeout: 15_000 });
      await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.rail.on !== null && r.rail.up === 1', 'up on it again', 15_000);
      await expect(page.getByTestId('guidance')).toContainText('Look where it goes, and not at your feet.', { timeout: 10_000 });

      // Held straight after that, it is held. One button losing the hand to another was the end of the hold, for anybody with a mouse.
      await waitForCameraStill(page);
      let from = await middleOf('act-rail');
      await hand.down(from);
      await waitForWorld(page, 'r.rail.speed > 0.35 || r.rail.speed < -0.35', 'going', 15_000);
      expect((await onTheRail(page)).wants).toEqual({ on: 1, weight: 0 });
      await hand.move({ x: from.x + 30, y: from.y });
      await expect.poll(async () => (await onTheRail(page)).wants.weight, { message: 'half their weight, to the right', timeout: 10_000 }).toBeCloseTo(0.5, 1);
      await hand.move({ x: from.x - 90, y: from.y });
      await expect.poll(async () => (await onTheRail(page)).wants.weight, { message: 'and all of it to the left', timeout: 10_000 }).toBe(-1);
      const now = await middleOf('act-rail');
      expect(Math.hypot(now.x - from.x, now.y - from.y), 'the button is where it was').toBeLessThan(2);
      await hand.up();
      await expect.poll(async () => (await onTheRail(page)).wants, { message: 'let go of', timeout: 10_000 }).toEqual({ on: 0, weight: 0 });

      // A good way along it, by nothing but that.
      let far = 0;
      for (let go = 0; go < 8 && far < 7; go++) {
        if (!(await onTheRail(page)).up) {
          await waitForWorld(page, 'r.rail.on === null', 'down off it', 15_000);
          await onTheLine(page, 27, 1.15, 'out');
          await expect(reach).toHaveAttribute('aria-label', 'Step up on the rail', { timeout: 15_000 });
          await tap(page, hand, await middleOf('reach'));
          await waitForWorld(page, 'r.rail.on !== null && r.rail.up === 1', 'up on it again', 15_000);
          await waitForCameraStill(page);
        }
        from = await middleOf('act-rail');
        let [going, way] = [false, 0];
        far = (
          await walkIt(
            page,
            {
              on: async (on) => {
                if (on) await hand.down(from);
                else if (going) await hand.up();
                [going, way] = [on, 0];
              },
              weight: async (to) => {
                if (going && to !== way) await hand.move({ x: from.x + to * 45, y: from.y });
                way = to;
              },
            },
            7,
          )
        ).farM;
        if (go === 0) await capture(page, `hands-${person.with.replace(/^an? /, '')}-rail`);
      }
      expect(far, 'metres of it').toBeGreaterThanOrEqual(7);

      // From a long way out there is a button that is the way home, and pressing the ground is still pressing the ground.
      if ((await onTheRail(page)).up) await tap(page, hand, await middleOf('reach'));
      await waitForWorld(page, 'r.rail.on === null', 'off it', 15_000);
      await onTheLine(page, 150, 0.2, 'out');
      const home = page.getByTestId('act-walk-back');
      await expect(home).toHaveAttribute('aria-label', 'Walk back to the fire', { timeout: 15_000 });
      await waitForCameraStill(page);
      await hand.quickly(await middleOf('act-walk-back'));
      await expect.poll(async () => (await where()).speed, { message: 'striding out', timeout: 20_000 }).toBeGreaterThan(1.8);
      expect((await where()).going).toBe(true);
      await onTheLine(page, 40, 0.2, 'back');
      await expect(home, 'nobody needs that from here').toHaveCount(0, { timeout: 15_000 });
    });

    test('the radio is tuned to somebody on every band it has, and a look round does not let go of it', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await openWorld(page, 'hands', 'copperline_halt', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.05, cloudCover: 0.05, windSpeed: 1 });
      await standBeside(page, 'radio', 0.9);
      await arrived(page);

      // Pressed where it stands, it is on, and there is a hand on it.
      const set = page.getByTestId('radio');
      await tap(page, hand, await onPage(page, 'the radio', 'radio'));
      await expect(set).toBeVisible();
      const hears = () =>
        page.evaluate(() => {
          const { player, store } = window.__someMore!;
          const { radio } = store.state.ritual;
          const { on, band, dial, volume, reception } = radio;
          return { on, band, dial, volume, id: reception.stationId, clarity: reception.clarity, plan: radio.bands[band], facing: player!.facing };
        });
      expect((await hears()).on).toBe(true);
      await page.waitForTimeout(400);
      await capture(page, `hands-radio-${person.touch ? 'finger' : 'mouse'}`);

      const middle = async (what: string): Promise<Spot> => {
        const box = (await page.getByTestId(what).boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      /** Where on the scale somebody is. It is printed on it, if they come in at all well. */
      const mark = async (dial: number): Promise<Spot> => {
        const glass = (await page.getByTestId('radio-scale').boundingBox())!;
        return { x: glass.x + placeOnDial((await hears()).plan, dial) * glass.width, y: glass.y + glass.height * 0.7 };
      };
      const comesIn = async (id: string): Promise<void> => {
        await expect.poll(async () => (await hears()).id, { message: `${id} comes in` }).toBe(id);
        await expect.poll(async () => (await hears()).clarity, { message: `${id} is to be made out` }).toBeGreaterThan(0.4);
      };

      // Pressed on, the needle is there.
      await tap(page, hand, await mark(107.3));
      await comesIn('kchl_1073');
      await expect(page.getByTestId('subtitle'), 'and it says who that is').toContainText('KCHL');
      const [plate, face] = [(await page.getByTestId('subtitle').boundingBox())!, (await set.boundingBox())!];
      expect(plate.y + plate.height, 'over the set, and not under it').toBeLessThanOrEqual(face.y + 12);
      await capture(page, `hands-radio-${person.touch ? 'finger' : 'mouse'}-told`);

      // Run along, the needle goes with them. Nobody could be had on this band at all.
      await tap(page, hand, await middle('radio-am'));
      expect((await hears()).band).toBe('am');
      await drag(page, hand, await mark(700), await mark(1608));
      await hand.up();
      await comesIn('dispatch_1608');

      // And the knob, a little at a time, until the needle is on the mark. Nor on this one.
      await tap(page, hand, await middle('radio-shortwave'));
      const knob = await middle('radio-tuning');
      const off = async (): Promise<number> => {
        const { dial, plan } = await hears();
        return (placeOnDial(plan, 9330) - placeOnDial(plan, dial)) * 160;
      };
      await hand.down(knob);
      let at = knob.x;
      for (let i = 0; i < 400 && Math.abs(await off()) > 1; i++) {
        // As somebody does it: a good deal at a time until they are nearly there.
        const left = await off();
        at += Math.sign(left) * (Math.abs(left) > 12 ? 14 : 3);
        await hand.move({ x: at, y: knob.y });
      }
      await hand.up();
      await comesIn('sw_9330');

      // How loud it is, and off, and on again where it was.
      const loud = (await hears()).volume;
      await drag(page, hand, await middle('radio-volume'), { ...(await middle('radio-volume')), x: (await middle('radio-volume')).x + 30 });
      await hand.up();
      expect((await hears()).volume).toBeGreaterThan(loud + 0.1);
      await tap(page, hand, await middle('radio-off'));
      expect((await hears()).on).toBe(false);
      await expect(set).toBeVisible();
      await tap(page, hand, await middle('radio-shortwave'));
      expect(await hears()).toMatchObject({ on: true, band: 'shortwave' });
      if (person.touch) expect(await outOfReach(page, '[data-testid="radio"] button')).toEqual({ wrong: [], many: 4 });

      // The campsite is all there above it. Looking about in that is not letting go.
      const facing = (await hears()).facing;
      const sky = { x: person.viewport.width / 2, y: person.viewport.height * 0.3 };
      await drag(page, hand, sky, { x: sky.x - 120, y: sky.y });
      await hand.up();
      await page.waitForTimeout(400);
      expect(Math.abs((await hears()).facing - facing), 'they have looked round').toBeGreaterThan(0.2);
      await expect(set).toBeVisible();

      // Pressing it is, and that does not pick it up again.
      await standBeside(page, 'radio', 0.9);
      await arrived(page);
      await tap(page, hand, await onPage(page, 'the radio', 'radio'));
      await expect(set).toBeHidden();
      await page.waitForTimeout(500);
      await expect(set).toBeHidden();
      // It goes on playing. The next time it is pressed there is a hand on it again.
      expect((await hears()).on).toBe(true);
      await tap(page, hand, await onPage(page, 'the radio', 'radio'));
      await expect(set).toBeVisible();
      await page.getByTestId('reach').click();
      await expect(set).toBeHidden();
      expect(errors).toEqual([]);
    });

    /*
     * "Reception is a place you walk to rather than a thing you tune for." It
     * could be walked to, and the radio stayed on the log.
     */
    test('the radio is taken along to where somebody comes in on it, and put down there', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await openWorld(page, 'hands', 'cedar_switchback', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await holdWeather(page, 'clear', { precipitation: 0, fog: 0.05, cloudCover: 0.05, windSpeed: 1 });
      await standBeside(page, 'radio', 0.9);
      await arrived(page);

      const [set, along, reach] = ['radio', 'act-radio', 'reach'].map((id) => page.getByTestId(id)) as [Locator, Locator, Locator];
      const press = async (what: Locator): Promise<void> => {
        const box = (await what.boundingBox())!;
        await tap(page, hand, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      };
      const hears = () =>
        page.evaluate(() => {
          const { store, player, three } = window.__someMore!;
          const { on, dial, stands, reception } = store.state.ritual.radio;
          const { x, y, z } = player!.position;
          return { on, dial, stands, id: reception.stationId, clarity: reception.clarity, feet: { x, y, z }, drawn: Boolean(three!.scene.getObjectByName('radio')) };
        });

      // At the top of the scale, by the fire, there is nobody.
      await tap(page, hand, await onPage(page, 'the radio', 'radio'));
      await expect(set).toBeVisible();
      await press(page.getByTestId('radio-am'));
      const glass = (await page.getByTestId('radio-scale').boundingBox())!;
      const at = (along: number): Spot => ({ x: glass.x + glass.width * along, y: glass.y + glass.height * 0.7 });
      await drag(page, hand, at(0.6), at(0.999));
      await hand.up();
      await expect.poll(async () => (await hears()).dial, { message: 'the very top of it' }).toBeGreaterThan(1700);
      await page.waitForTimeout(1200);
      expect(await hears()).toMatchObject({ id: null, drawn: true });

      // Up it comes, and there is none on the log any more.
      await expect(along).toHaveAccessibleName('Take the radio along');
      await press(along);
      await expect(set).toBeHidden();
      await expect.poll(async () => await hears()).toMatchObject({ on: true, stands: null, drawn: false });

      // A few steps short of the bridge, and on over it with a hand on the dial.
      const bridge = await page.evaluate(() => {
        const { store, player } = window.__someMore!;
        const { x, z, rotation } = store.state.ritual.landmarks.find(({ id }) => id === 'plank_bridge')!;
        // It faces them, and goes on over the water behind its own front.
        const out = (metres: number): { x: number; z: number } => ({ x: x - Math.cos(rotation) * metres, z: z - Math.sin(rotation) * metres });
        Object.assign(player!.position, out(-1.6));
        Object.assign(player!, { facing: rotation + Math.PI, pitch: -0.5, moveTarget: null });
        return { near: out(0.4), middle: out(3.2) };
      });
      await arrived(page);
      if (person.touch) await press(along);
      else await page.keyboard.press('n');
      await expect(set).toBeVisible();
      await expect(reach).toHaveAccessibleName('Put the radio down');
      const ground = await page.evaluate(({ x, z }) => {
        return window.__someMore!.walkable!.decks!.find((one) => Math.hypot(one.x - x, one.z - z) < 4)!.y;
      }, bridge.middle);
      // Said as it comes in, and that is on the way there.
      const said = expect(page.getByTestId('subtitle')).toContainText('four notes, over and over', { timeout: 60_000 });
      await tap(page, hand, await onPage(page, 'the planks', [bridge.near.x, ground, bridge.near.z]));
      await arrived(page);
      await expect(set, 'walking is not letting go of what is in their hand').toBeVisible();
      await tap(page, hand, await onPage(page, 'the middle of the bridge', [bridge.middle.x, ground, bridge.middle.z]));
      await arrived(page);
      const there = await hears();
      expect(Math.hypot(there.feet.x - bridge.middle.x, there.feet.z - bridge.middle.z), 'how far they are from the middle of it').toBeLessThan(0.6);

      // "A four-note music-box figure with this creek audible behind it."
      await said;
      await expect.poll(async () => (await hears()).clarity, { message: 'somebody comes in, as well as they ever do' }).toBeGreaterThan(0.5);
      expect((await hears()).id).toBe('the_slot_signal');
      await bringOn(page, 'cs_bridge_signal');
      await expect(page.getByTestId('notice')).toContainText('Four notes of a music box, with this creek behind them.');
      await capture(page, `hands-radio-${person.touch ? 'finger' : 'mouse'}-on-the-bridge`);

      // Down on the planks with it, at their feet and the right way up.
      await press(reach);
      await expect(set).toBeHidden();
      const put = await hears();
      expect(put).toMatchObject({ on: true, drawn: true });
      expect(Math.hypot(put.stands!.x - put.feet.x, put.stands!.z - put.feet.z), 'how far off it stands').toBeLessThan(0.9);
      expect(put.stands!.y, 'on the planks').toBeCloseTo(put.feet.y, 1);
      await arrived(page);
      await capture(page, `hands-radio-${person.touch ? 'finger' : 'mouse'}-put-down`);

      // And there it is the same radio that it was on the log.
      await tap(page, hand, await onPage(page, 'the radio on the bridge', 'radio'));
      await expect(set).toBeVisible();
      await expect(reach).toHaveAccessibleName('Leave the radio');
      await press(along);
      await expect.poll(async () => (await hears()).stands).toBeNull();
      expect(errors).toEqual([]);
    });

    test('a tap is as long as the finger was down, and not as long as the picture took', async ({ page }) => {
      await openWorld(page, 'hands', 'pine_hollow', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'at-fire');
      await arrived(page);
      // Something slow, with a great deal to do just as they press.
      await page.evaluate(() => {
        const busy = (): void => {
          const until = performance.now() + 700;
          while (performance.now() < until);
        };
        window.addEventListener('pointerdown', busy, { once: true });
      });
      const from = (await now(page)).standing;
      const { x, y } = await page.evaluate(() => {
        const { position: { x, z }, facing } = window.__someMore!.player!;
        return { x: x + Math.cos(facing + 0.9) * 2.2, y: z + Math.sin(facing + 0.9) * 2.2 };
      });
      await page.evaluate((round) => { window.__someMore!.player!.facing += round; }, 0.9);
      await arrived(page);
      await tap(page, hand, await onPage(page, 'the ground', [x, 0, y]));
      await expect.poll(async () => { const to = (await now(page)).standing; return Math.hypot(to.x - from.x, to.y - from.y); }, { message: 'walked, metres', timeout: 15_000 }).toBeGreaterThan(1);
    });

    /*
     * A browser says that a finger came up, and only then that it was a click,
     * and there can be a picture or two between them. They had set off by then,
     * and the click was aimed from wherever they had got to: what they had
     * pressed, if it was as thin as the torch is, was not there any more.
     */
    test('what is pressed is what was under it, and nobody goes anywhere until it has been, however many pictures that takes', async ({ page }) => {
      await openWorld(page, 'camp-night', 'pine_hollow');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await page.evaluate(([x, , z]) => {
        const { player } = window.__someMore!;
        const nearer = 1 - 1 / Math.hypot(x, z);
        Object.assign(player!.position, { x: x * nearer, z: z * nearer });
        Object.assign(player!, { facing: Math.atan2(z, x), pitch: -0.8, moveTarget: null });
      }, LAYOUT.torch);
      await arrived(page);
      const stood = (await now(page)).standing;
      const spot = await onPage(page, 'the torch', 'torch-on-the-log');
      const went = await page.evaluate(async ({ x, y, touch }) => {
        const { player, three } = window.__someMore!;
        const canvas = three!.gl.domElement;
        const how = { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, pointerType: touch ? 'touch' : 'mouse' };
        const from = { ...player!.position };
        const looking = three!.camera.quaternion.clone();
        canvas.dispatchEvent(new PointerEvent('pointerdown', { ...how, buttons: 1 }));
        canvas.dispatchEvent(new PointerEvent('pointerup', { ...how, buttons: 0 }));
        // Three pictures, and they are looking round for all of them.
        for (let i = 0; i < 3; i++) {
          player!.facing += 0.1;
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        const done = { walked: Math.hypot(player!.position.x - from.x, player!.position.z - from.z), turned: three!.camera.quaternion.angleTo(looking) };
        canvas.dispatchEvent(new PointerEvent('click', { ...how, buttons: 0 }));
        return done;
      }, { ...spot, touch: person.touch });
      expect(went.turned, 'how far round they had looked by then').toBeGreaterThan(0.12);
      expect(went.walked, 'and how far they had gone').toBeLessThan(0.01);
      await waitForWorld(page, 'r.torch.held && r.torch.on', 'the torch in their hand', 10_000);
      await arrived(page);
      const { x, y } = (await now(page)).standing;
      expect(Math.hypot(x - stood.x, y - stood.y), 'and they are standing where they stood').toBeLessThan(0.05);
    });

    test('a thing within reach is touched from where they stand, and one that is not is walked to', async ({ page }) => {
      await openWorld(page, 'hands', 'pine_hollow', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'at-fire');
      await arrived(page);

      /** Stands them that far off it, looking at it, and presses it. How far that took them, and how far off it they are now. */
      const pressedFrom = async (metres: number, id: string, name = id): Promise<{ walked: number; off: number }> => {
        const thing = await page.evaluate(
          ({ id, metres }) => {
            const { player, walkable } = window.__someMore as unknown as {
              player: { position: { x: number; z: number }; facing: number; pitch: number; moveTarget: null };
              walkable: { interactables: { id: string; x: number; z: number }[] };
            };
            const { x, z } = walkable.interactables.find((thing) => thing.id === id)!;
            const nearer = 1 - metres / Math.hypot(x, z);
            player.position.x = x * nearer;
            player.position.z = z * nearer;
            player.facing = Math.atan2(z, x);
            player.pitch = -Math.atan2(1.1, metres);
            player.moveTarget = null;
            return { x, z };
          },
          { id, metres },
        );
        await page.waitForTimeout(500);
        await arrived(page);
        const from = (await now(page)).standing;
        await tap(page, hand, await onPage(page, id, name));
        await page.waitForTimeout(500);
        await arrived(page);
        const to = (await now(page)).standing;
        return { walked: Math.hypot(to.x - from.x, to.y - from.y), off: Math.hypot(to.x - thing.x, to.y - thing.z) };
      };

      expect((await pressedFrom(1, 'torch', 'torch-on-the-log')).walked, 'picking the torch up').toBeLessThan(0.05);
      expect(await page.evaluate(() => window.__someMore!.store.state.ritual.torch.held), 'the torch is in their hand').toBe(true);
      expect((await pressedFrom(1.2, 'bear_box')).walked, 'trying the bear box').toBeLessThan(0.05);
      const { walked, off } = await pressedFrom(4, 'bear_box');
      expect(walked, 'over to the bear box from by the fire').toBeGreaterThan(1.5);
      expect(off, 'and as far as it').toBeLessThan(1.5);
    });

    test('being taken over to the next thing does not undo a look round of their own', async ({ page }) => {
      await openWorld(page, 'hands', 'pine_hollow', 'low');
      const hand = person.touch ? await finger(page) : mouse(page);
      await act(page, 'arrive');
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'at-fire');
      await arrived(page);
      await act(page, 'beginRoasting');
      await act(page, 'finishRoasting');
      await arrived(page);
      for (let i = 0; i < 4; i++) {
        await act(page, 'holdComponent');
        await act(page, 'placeComponent');
      }

      // They are walked over to the machine, with their head turned to it on the way. And there is something over there.
      /** Which way they are facing two pictures from now, if they are still on the way there. */
      const going = (): Promise<number | null> =>
        page.evaluate(
          () =>
            new Promise((say) => {
              const { player } = window.__someMore!;
              requestAnimationFrame(() => requestAnimationFrame(() => say(player!.moveTarget === null ? null : player!.facing)));
            }),
        );
      await expect.poll(going, { timeout: 15_000, intervals: [20] }).not.toBeNull();
      const { width, height } = page.viewportSize()!;
      const spot = { x: width * 0.42, y: height * 0.24 };
      await hand.down(spot);
      await hand.move({ x: spot.x + width * 0.1, y: spot.y });
      await hand.move({ x: spot.x + width * 0.22, y: spot.y });
      const looked = await going();
      expect(looked, 'they were there before they had looked round').not.toBeNull();
      await hand.up();

      await arrived(page);
      await page.waitForTimeout(600);
      // They have gone where they were being taken. And they are still looking at it.
      expect(await page.evaluate(() => window.__someMore!.player!.facing)).toBeCloseTo(looked!, 2);
      const { x, z } = await page.evaluate(() => window.__someMore!.player!.position);
      expect(Math.hypot(x - LAYOUT.machine[0], z - LAYOUT.machine[2])).toBeLessThan(2.4);
    });
  });
}

/*
 * The eight sides of it can be tabbed to, and nobody sees so until they do.
 * What nobody could see either was that they had a band to themselves the whole
 * width of the picture. On a phone held sideways that was in front of the s'more,
 * and touching it did nothing. Upright it stood the buttons half-way up.
 */
test.describe('with a phone turned about in the other hand', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('a finished one is bitten where it is touched, whichever way up it is held', async ({ page }) => {
    await openWorld(page, 'hands', 'pine_hollow', 'low');
    const hand = await finger(page);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await arrived(page);
    await act(page, 'beginRoasting');
    await act(page, 'finishRoasting');
    await advanceUntil(page, "r.stage === 'assembling'", 'at the stump');
    for (let i = 0; i < 4; i++) {
      await act(page, 'holdComponent');
      await act(page, 'placeComponent');
    }
    await runMachine(page);
    await act(page, 'takeSandwich');
    await waitForWorld(page, "r.stage === 'eating'", 'in their hand', 15_000);

    // What there is to say about it can be read: all of it, and not a slit of it.
    await page.evaluate(() => window.__someMore!.store.setControls('pointer'));
    const guidance = page.getByTestId('guidance');
    await expect(guidance).toHaveText('tap take a bite');
    await expect.poll(async () => (await guidance.boundingBox())?.width ?? 0, { message: 'where it can be read', timeout: 10_000 }).toBeGreaterThan(60);
    const cut = await page.evaluate(() => {
      const [plate, room] = ['[data-testid="guidance"]', '.sm-hud-words'].map((one) => document.querySelector(one)!.getBoundingClientRect());
      return Math.max(room!.top - plate!.top, plate!.bottom - room!.bottom);
    });
    expect(cut, 'how much of the line has no room').toBeLessThanOrEqual(0.5);
    await capture(page, 'hands-eating-sideways');

    for (const [taken, viewport] of [{ width: 844, height: 390 }, { width: 667, height: 375 }, { width: 390, height: 844 }].entries()) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(400);
      await arrived(page);
      await tap(page, hand, await onPage(page, 'the s’more in their hand', 'sandwich'));
      await expect.poll(async () => (await now(page)).bites, { message: `a bite, on ${viewport.width} by ${viewport.height}` }).toBe(taken + 1);
      await page.waitForTimeout(900);
    }
    const photo = (await page.getByRole('button', { name: 'Photo' }).boundingBox())!;
    expect(photo.y, 'and the buttons are down where their thumb is').toBeGreaterThan(844 * 0.55);
    await capture(page, 'hands-eating-upright');

    // Whoever is having the page read to them finds what is under their finger, so nothing is over the buttons before that either.
    const over = await page.evaluate(() => {
      const boxes = (all: string) => [...document.querySelectorAll(all)].map((one) => one.getBoundingClientRect());
      const acts = boxes('.sm-hud-acts button');
      return boxes('.sm-hud-bite button').filter((a) => acts.some((b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top)).length;
    });
    expect(over, 'how many of the eight are over a button').toBe(0);

    // Tabbed to, they are there to be seen, and in nothing's way and nothing in theirs.
    await page.getByRole('button', { name: 'Bite from side 1' }).focus();
    await page.waitForTimeout(200);
    expect(await outOfReach(page, '.sm-hud-bite button')).toEqual({ wrong: [], many: 8 });
    expect((await outOfReach(page, '.sm-hud-acts button')).wrong).toEqual([]);
    await capture(page, 'hands-eating-ring');
  });
});
