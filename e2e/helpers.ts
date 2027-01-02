import type { Page } from '@playwright/test';

export const SHOTS = 'artifacts/screenshots';

/**
 * The window handle the client exposes, typed by the client.
 *
 * `apps/web/src/testHandle.ts` declares `window.__someMore` and this suite
 * reads it through that declaration, so the specs and the app cannot drift
 * apart silently the way they had (IMPLEMENTATION_PLAN S15: a copy of this
 * type lived here with a store of `Record<string, unknown>`, a `three` with
 * no renderer and no `walkable`, and nothing compared the two). The PWA
 * controller's `window.__someMorePwa` comes in the same way.
 */
import type { SomeMoreHandle } from '../apps/web/src/testHandle.js';
import type {} from '../apps/web/src/pwa/register.js';

export type { SomeMoreHandle };

/**
 * Invokes one of the ritual actions the interface itself calls.
 * These are the real simulation entry points, not stubs.
 */
export function act(page: Page, name: string, ...args: unknown[]): Promise<unknown> {
  return page.evaluate(
    ([n, a]) =>
      (window.__someMore!.actions[n as string] as (...args: unknown[]) => unknown)(...(a as unknown[])),
    [name, args] as const,
  );
}

/**
 * Puts them beside something there is to reach, looking at it, where there is
 * the most room to stand. Everything round about has had its say by then, so
 * that it is this that is offered. False if there is no such thing.
 */
export function standBeside(page: Page, id: string, offM = 0.75): Promise<boolean> {
  return page.evaluate(
    ([id, offM]) => {
      const { store, player, walkable } = window.__someMore!;
      const it = walkable!.interactables.find((one) => one.id === id);
      if (!it) return false;
      for (const landmark of store.state.ritual.landmarks) landmark.introduced = true;
      const room = ({ x, z }: { x: number; z: number }): number => Math.min(...walkable!.obstacles.map((one) => Math.hypot(one.x - x, one.z - z) - one.radius));
      const round = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12).map((way) => ({ x: it.x + Math.cos(way) * offM, z: it.z + Math.sin(way) * offM }));
      const at = round.reduce((best, one) => (room(one) > room(best) ? one : best));
      Object.assign(player!.position, at);
      Object.assign(player!, { facing: Math.atan2(it.z - at.z, it.x - at.x), pitch: -0.7, moveTarget: null });
      return true;
    },
    [id, offM] as const,
  );
}

/** A compact readout of the world, used for assertions and for logging. */
export function readWorld(page: Page): Promise<{
  stage: string;
  flame: number;
  ember: number;
  brown: number;
  char: number;
  machineStage: string;
  frost: number;
  sandwichClass: string | null;
  sandwichCaption: string | null;
  eaten: number;
}> {
  return page.evaluate(() => {
    const anyR = window.__someMore!.store.state.ritual as unknown as {
      stage: string;
      fire: { flame: number; emberMass: number };
      marshmallow: { patches: { brown: number; char: number }[] };
      machine: { stage: string; frost: number };
      onTray: { class: string; caption: string } | null;
      sandwich: { class: string; caption: string } | null;
      bite: { eaten: number };
    };
    // The one there is: on the tray until it is taken, and then in the hand.
    const smore = anyR.onTray ?? anyR.sandwich;
    const patches = anyR.marshmallow.patches;
    const mean = (pick: (p: { brown: number; char: number }) => number) =>
      patches.reduce((total, p) => total + pick(p), 0) / patches.length;
    return {
      stage: anyR.stage,
      flame: Number(anyR.fire.flame.toFixed(3)),
      ember: Number(anyR.fire.emberMass.toFixed(3)),
      brown: Number(mean((p) => p.brown).toFixed(3)),
      char: Number(mean((p) => p.char).toFixed(3)),
      machineStage: anyR.machine.stage,
      frost: Number(anyR.machine.frost.toFixed(3)),
      sandwichClass: smore?.class ?? null,
      sandwichCaption: smore?.caption ?? null,
      eaten: Number(anyR.bite.eaten.toFixed(3)),
    };
  });
}

/** Two real nights, for suites whose answer depends on the moon. */
export const MOONLESS = '2026-09-12T21:00:00Z';
export const FULL_MOON = '2026-09-28T21:00:00Z';
/** And one that is already dark by the time somebody has walked in, wherever it is they have walked in to. */
export const LONG_NIGHT = '2026-12-21T22:30:00Z';

/**
 * Starts the page's clock on a given date, and lets it run from there.
 *
 * The sky is computed from the real date on purpose, so tonight's moon is
 * tonight's moon. That also means a suite measuring brightness was measuring
 * the calendar: `night` was green in CI under a 1% moon and red under a 98%
 * one with no change to the renderer in between. Call before `goto`.
 */
export async function pinNight(page: Page, iso: string): Promise<void> {
  await page.addInitScript((start) => {
    const Real = Date;
    const offset = start - Real.now();
    class Pinned extends Real {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(Real.now() + offset);
        else super(...(args as [number]));
      }
      static override now(): number {
        return Real.now() + offset;
      }
    }
    window.Date = Pinned as DateConstructor;
  }, Date.parse(iso));
}

/** Holds the sky at one weather kind, with every scalar that kind implies. */
export async function holdWeather(
  page: Page,
  kind: string,
  scalars: { precipitation: number; fog: number; cloudCover: number; windSpeed: number },
): Promise<void> {
  await page.evaluate(
    ([k, values]) => {
      const { store } = window.__someMore!;
      Object.assign(store.state.ritual.weather, values, {
        kind: k,
        nextKind: k,
        transition: 1,
        secondsUntilTransition: 1_000_000,
      });
    },
    [kind, scalars] as const,
  );
}

/** Polls a predicate in the page. Simulation timing is not wall-clock exact. */
export async function waitForWorld(
  page: Page,
  predicate: string,
  label: string,
  timeoutMs = 180_000,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const ok = await page.evaluate((source) => {
      const ritual = window.__someMore!.store.state.ritual as unknown as Record<string, unknown>;
      // eslint-disable-next-line no-new-func
      return Boolean(new Function('r', `return ${source};`)(ritual));
    }, predicate);
    if (ok) return;
    await page.waitForTimeout(250);
  }
  throw new Error(`Timed out waiting for ${label} (${predicate})`);
}

/** Captures a stage screenshot into the artifacts directory. */
export async function capture(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * Advances the simulation by a number of seconds through the real model,
 * then lets a frame render so the screenshot shows the new state.
 */
export async function advanceSeconds(page: Page, seconds: number): Promise<void> {
  await act(page, 'advanceSeconds', seconds);
  await page.waitForTimeout(500);
}

/**
 * Somebody has sat still for as long as that one takes, and nothing else is
 * about to happen. What brings each of them on is for the unit tests: this is
 * for what somebody sees of it. What is on the radio waits for that station and
 * for nothing else, and is left to: nobody is quiet with a radio on.
 */
export async function bringOn(page: Page, secretId: string): Promise<void> {
  await page.evaluate((id) => {
    const { discovery } = window.__someMore!.store.state.ritual as unknown as { discovery: { secrets: { secret: { id: string; onAir?: unknown } }[] } };
    for (const one of discovery.secrets) {
      if (one.secret.id !== id) Object.assign(one, { discovered: true });
      else Object.assign(one, { requiredSeconds: 1, secret: { ...one.secret, rarity: 1 } }, one.secret.onAir ? {} : { conditions: [{ kind: 'quiet', seconds: 1 }] });
    }
  }, secretId);
}

/** Fast-forwards in small slices until a condition holds. */
export async function advanceUntil(
  page: Page,
  predicate: string,
  label: string,
  maxSeconds = 600,
): Promise<void> {
  for (let advanced = 0; advanced < maxSeconds; advanced += 3) {
    const ok = await page.evaluate((source) => {
      const ritual = window.__someMore!.store.state.ritual as unknown as Record<string, unknown>;
      // eslint-disable-next-line no-new-func
      return Boolean(new Function('r', `return ${source};`)(ritual));
    }, predicate);
    if (ok) {
      await page.waitForTimeout(300);
      return;
    }
    await act(page, 'advanceSeconds', 3);
  }
  /*
   * Say what it *did* reach.
   *
   * A timeout that reports only the predicate it wanted sends whoever reads it
   * off guessing, and the fire has a dozen numbers any one of which could be
   * the reason. This is the cheapest possible improvement to every future
   * failure in this file.
   */
  const reached = await page.evaluate(() => {
    const r = window.__someMore!.store.state.ritual as unknown as {
      stage: string;
      fire: { flame: number; emberMass: number; emberTemp: number; ashCover: number; oxygen: number; logs: { grade: string; mass: number }[] };
    };
    return {
      stage: r.stage,
      flame: Number(r.fire.flame.toFixed(3)),
      emberMass: Number(r.fire.emberMass.toFixed(3)),
      emberTemp: Math.round(r.fire.emberTemp),
      ashCover: Number(r.fire.ashCover.toFixed(2)),
      oxygen: Number(r.fire.oxygen.toFixed(2)),
      fuel: r.fire.logs.map((l) => `${l.grade}:${l.mass.toFixed(2)}`),
    };
  });
  throw new Error(
    `Fast-forwarded ${maxSeconds}s without reaching ${label} (${predicate}). Reached ${JSON.stringify(reached)}`,
  );
}

/** Runs the SM-01 through its full ritual, one control at a time. */
export async function runMachine(page: Page, onStage?: (name: string) => Promise<void>): Promise<void> {
  await advanceUntil(page, 'r.machine.door > 0.9', 'door open');
  await act(page, 'machine', { type: 'load' });
  await act(page, 'machine', { type: 'close-door' });
  await advanceUntil(page, "r.machine.stage === 'door-closed'", 'door closed');
  await act(page, 'machine', { type: 'engage-latch' });
  await act(page, 'machine', { type: 'set-program', program: 'standard' });
  await act(page, 'machine', { type: 'confirm' });
  await onStage?.('armed');
  await act(page, 'machine', { type: 'pull-lever' });

  // The run itself is fast-forwarded through the real model. Under a software
  // renderer the fixed-timestep clamp lets simulated time fall behind
  // wall-clock, so waiting in real time would be measuring the renderer, not
  // the machine. Each stage is still rendered and screenshotted at the state
  // the model actually reaches.
  await advanceUntil(page, "r.machine.stage === 'processing'", 'processing');
  await advanceSeconds(page, 6);
  await onStage?.('processing');
  await advanceUntil(page, "r.machine.stage === 'freezing'", 'freezing');
  await advanceSeconds(page, 9);
  await onStage?.('freezing');
  await advanceUntil(page, "r.machine.stage === 'complete'", 'complete');
  await onStage?.('complete');
  await act(page, 'machine', { type: 'release-latch' });
  await act(page, 'machine', { type: 'open-door' });
  await waitForWorld(page, "r.stage === 'reveal'", 'reveal');
}

/* -------------------------------------------------------------------------- */
/* Reading the layout rather than the text                                    */
/* -------------------------------------------------------------------------- */

/**
 * The heads-up channels, by test id.
 *
 * Every one of these is absolutely positioned by percentage, which is a fine
 * way to lay out a HUD and a bad way to find out that two of them overlap:
 * both elements are present, both have the right text, every assertion about
 * them passes, and one is sitting on top of the other. That is exactly how the
 * notice came to cover the reach prompt — 19% against 18%, on a button five
 * percent tall — and it was found by opening a screenshot rather than by any
 * test in the suite.
 */
export const HUD_CHANNELS = [
  'guidance',
  'notice',
  'reach',
  'subtitle',
  'doing',
  'heat',
  'survey',
  'corner-controls',
  'company',
  'photo-control',
  'leave-control',
  'stick',
] as const;

export interface HudBox {
  id: string;
  box: { x: number; y: number; width: number; height: number };
}

/**
 * Every HUD channel currently visible, with its box.
 *
 * Off-screen elements are skipped, and that is not a technicality: the
 * machine's state caption is positioned outside the viewport on purpose so a
 * screen reader has a second channel without a caption appearing over the
 * panel it describes. It reports a box at y = -1, and comparing it against
 * anything is meaningless.
 */
export async function hudBoxes(page: Page): Promise<HudBox[]> {
  // All of them at once. Asked for one after another they are ten different
  // moments, and a line that is up for four seconds can be in none of them.
  return page.evaluate((ids) => {
    const found: HudBox[] = [];
    for (const id of ids) {
      const channel = document.querySelector(`[data-testid="${id}"]`);
      const box = channel?.getBoundingClientRect();
      // One dot of it is what there is only for somebody who is having it read to them.
      if (!box || box.width <= 2 || box.height <= 2) continue;
      const onScreen = box.right > 0 && box.bottom > 0 && box.left < window.innerWidth && box.top < window.innerHeight;
      if (onScreen) found.push({ id, box: { x: box.x, y: box.y, width: box.width, height: box.height } });
    }
    return found;
  }, HUD_CHANNELS);
}

/** The plates a campsite says things on. Only ever one of them is up. */
export const VOICES: readonly string[] = ['guidance', 'notice', 'subtitle', 'doing', 'survey'];

/** Which of those are up at this moment. */
export const speaking = async (page: Page): Promise<string[]> => (await hudBoxes(page)).map(({ id }) => id).filter((id) => VOICES.includes(id));

/** What is wrong with the buttons at a selector: which of them are too small for a finger, not all in the picture, or have something over any of them. */
export async function outOfReach(page: Page, buttons: string): Promise<{ wrong: string[]; many: number }> {
  return page.evaluate((buttons) => {
    const all = [...document.querySelectorAll(buttons)].filter((one) => one.getBoundingClientRect().width > 2);
    const wrong = all.flatMap((button) => {
      const { left, top, right, bottom } = button.getBoundingClientRect();
      const name = button.getAttribute('aria-label') ?? 'a button';
      if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return [`"${name}" is off the picture`];
      if (Math.min(right - left, bottom - top) < 43.5) return [`"${name}" is ${Math.round(right - left)} by ${Math.round(bottom - top)}`];
      // All of it, and not only the middle.
      const covered = [[0.5, 0.5], [0.06, 0.1], [0.94, 0.1], [0.06, 0.9], [0.94, 0.9]].some(([x, y]) => !button.contains(document.elementFromPoint(left + (right - left) * x!, top + (bottom - top) * y!)));
      return covered ? [`"${name}" is under something`] : [];
    });
    return { wrong, many: all.length };
  }, buttons);
}

/** What is wrong with where something is: how much of it is cut away by what it is in or by the edge of the page, and which of the things at a selector it lies over, whether or not it lets a press through to them. */
export async function inTheWay(page: Page, testId: string, others: string): Promise<string[]> {
  return page.evaluate(([testId, others]) => {
    const one = document.querySelector(`[data-testid="${testId}"]`);
    const box = one?.getBoundingClientRect();
    if (!box || box.width <= 2) return [`no ${testId}`];
    let shown = { left: Math.max(0, box.left), top: Math.max(0, box.top), right: Math.min(innerWidth, box.right), bottom: Math.min(innerHeight, box.bottom) };
    for (let up = one!.parentElement; up; up = up.parentElement) {
      if (getComputedStyle(up).overflowY === 'visible') continue;
      const edge = up.getBoundingClientRect();
      shown = { left: Math.max(shown.left, edge.left), top: Math.max(shown.top, edge.top), right: Math.min(shown.right, edge.right), bottom: Math.min(shown.bottom, edge.bottom) };
    }
    const [wide, high] = [box.width - Math.max(0, shown.right - shown.left), box.height - Math.max(0, shown.bottom - shown.top)].map(Math.round) as [number, number];
    const over = [...document.querySelectorAll(others)].filter((other) => {
      const { left, top, right, bottom, width } = other.getBoundingClientRect();
      return width > 2 && Math.min(right, shown.right) - Math.max(left, shown.left) > 1 && Math.min(bottom, shown.bottom) - Math.max(top, shown.top) > 1;
    });
    return [
      ...(wide > 1 || high > 1 ? [`${testId}: ${wide} by ${high} of ${Math.round(box.width)} by ${Math.round(box.height)} cut away`] : []),
      ...over.map((other) => `${testId} over "${other.getAttribute('aria-label') ?? (other as HTMLElement).dataset['testid'] ?? 'something'}"`),
    ];
  }, [testId, others] as const);
}

/** Every pair of visible channels that shares pixels. */
export function hudCollisions(boxes: readonly HudBox[]): string[] {
  const hit = (a: HudBox['box'], b: HudBox['box']): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const collisions: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i] as HudBox;
      const b = boxes[j] as HudBox;
      if (hit(a.box, b.box)) {
        collisions.push(
          `${a.id} (${Math.round(a.box.x)},${Math.round(a.box.y)} ${Math.round(a.box.width)}x${Math.round(a.box.height)}) ` +
            `over ${b.id} (${Math.round(b.box.x)},${Math.round(b.box.y)} ${Math.round(b.box.width)}x${Math.round(b.box.height)})`,
        );
      }
    }
  }
  return collisions;
}
