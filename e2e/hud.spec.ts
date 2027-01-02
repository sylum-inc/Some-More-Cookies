import { expect, test, type Page } from '@playwright/test';
import { epochForWindow, type ActivityWindow } from '@somemore/sim';

import { act, advanceUntil, speaking, VOICES, waitForWorld } from './helpers.js';
import { openWorld } from './stages.js';
import { decodePng } from './strip.js';

/**
 * Nothing on the screen outshines the fire.
 *
 * The heads-up display is drawn by the browser rather than the renderer, so no
 * light in the scene ever touched it, and measured across the contact sheet it
 * was the brightest thing on screen in nearly every frame: the reach plate's
 * marshmallow at luminance 241.1 against a fire of 237-246 on a clear night
 * and 209-218 in fog, rain, storm and snow. An art director on the panel said
 * it in one line — "the brightest, hottest thing in a game about a campfire
 * is an inventory chip" — and two others made the same complaint in other
 * words.
 *
 * `ui/hudKey.ts` now dims the chrome to a ceiling under the fire. This is the
 * measurement that holds it, in the three conditions that matter: a clear
 * night, where the HUD is supposed to be quietest; midday, where the fire is
 * weakest against the sky; and snow, which was the worst frame in the sheet.
 *
 * Flames, and then what they leave. Coals are what the evening is about and the
 * moment the marshmallow is offered, and for a long time the brightest of them
 * read 140 under a button that is allowed 170.
 *
 * Measured on the screen rather than asserted on the stylesheet, because the
 * stylesheet cannot tell you what a CSS filter actually does to a pixel —
 * whether `brightness()` multiplies sRGB or linear light is exactly the kind
 * of thing this project keeps discovering the hard way.
 */

/** Mirrors `HUD_CEILING` in `apps/web/src/ui/hudKey.ts`, plus rounding. */
const CEILING: Record<'day' | 'twilight' | 'night', number> = { day: 190, twilight: 182, night: 170 };
const TOLERANCE = 6;

/** Two steps of a five-bit channel: "a clear two steps below the fire's core". */
const FIRE_MARGIN = 16;

/** Every painted HUD surface: plates, buttons, the status cluster. */
const CHROME = [
  '[data-testid="status-cluster"]',
  '[data-testid="corner-controls"] button',
  '[data-testid="reach"]',
  '[data-testid="photo-control"]',
  '[data-testid="binoculars"]',
  '[data-testid="leave-control"]',
  '[data-testid="notice"]',
  '[data-testid="guidance"]',
  '[data-testid="subtitle"]',
  '[data-testid="heat"]',
].join(', ');

async function setHour(page: Page, hour: ActivityWindow): Promise<void> {
  const epoch = epochForWindow(Date.now(), 44, -73, hour);
  await page.evaluate((epochMs) => {
    const ritual = window.__someMore!.store.state.ritual as unknown as {
      stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
    };
    ritual.stargazing.epochMs = epochMs;
    ritual.stargazing.elapsed = 0;
    ritual.stargazing.secondsUntilSkyRefresh = 0;
  }, epoch);
  await page.waitForFunction((want) => window.__someMore!.store.state.ritual.window === want, hour, {
    timeout: 20_000,
  });
}

async function setWeather(page: Page, kind: string, c: Record<string, number>): Promise<void> {
  await page.evaluate(
    ([k, character]) => {
      const weather = window.__someMore!.store.state.ritual.weather as unknown as Record<string, unknown>;
      weather['kind'] = k;
      weather['nextKind'] = k;
      weather['transition'] = 1;
      weather['precipitation'] = character!['precipitation'];
      weather['fog'] = character!['fog'];
      weather['cloudCover'] = character!['cloud'];
      weather['windSpeed'] = character!['wind'];
      weather['secondsUntilTransition'] = 100_000;
    },
    [kind, c] as const,
  );
}

/** Stand where the ritual stands, looking at the fire. */
async function faceTheFire(page: Page): Promise<void> {
  await page.evaluate(() => {
    const player = window.__someMore!.player!;
    const bearing = 0.9;
    player.position.x = Math.cos(bearing) * 2.2;
    player.position.z = Math.sin(bearing) * 2.2;
    player.facing = Math.atan2(-player.position.z, -player.position.x);
    player.pitch = -0.2;
  });
}

interface Reading {
  hud: number;
  fire: number;
  plates: number;
}

/**
 * Wood on it, and all of it alight.
 *
 * The fire you arrive at has half a minute left in it. A machine quick enough
 * took all three readings before one of its two logs gave out, a slower one
 * took the last of them after, and they were readings of different fires.
 */
async function buildUpTheFire(page: Page): Promise<void> {
  await act(page, 'addLog', 'pine');
  await act(page, 'addLog', 'pine');
  await advanceUntil(page, 'r.fire.flame > 0.95 && r.fire.logs.some((l) => l.mass > 0.4 && l.ignition > 0.9)', 'a good fire');
}

/** How high over the pit to look: at the middle of the flames, or of the coals. */
const FLAMES = 0.45;
const COALS = 0.04;

/** Neither is ever still, so this is what they mostly look like. */
async function readFor(page: Page, pictures: number, height = FLAMES): Promise<Reading> {
  const all: Reading[] = [];
  for (let i = 0; i < pictures; i++) all.push(await read(page, height));
  const fires = all.map((r) => r.fire).sort((a, b) => a - b);
  return {
    hud: Math.max(...all.map((r) => r.hud)),
    fire: fires[fires.length >> 1]!,
    plates: Math.min(...all.map((r) => r.plates)),
  };
}

async function read(page: Page, height: number): Promise<Reading> {
  const measure = () =>
    page.evaluate(([selector, height]) => {
      const rects = [...document.querySelectorAll(selector)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 4 && r.height > 4)
        .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
      const camera = window.__someMore!.three!.camera;
      const flame = camera.position.clone().set(0, height, 0).project(camera);
      return { rects, flame: { x: flame.x, y: flame.y, z: flame.z } };
    }, [CHROME, height] as const);

  /*
   * Only what is there both before the picture and after it. A notice that had
   * gone by the time the picture was taken left its box behind, with a chrome
   * torch lying in the sun in it, and that was read as the interface's ink.
   */
  const layout = await measure();
  const png = await page.screenshot();
  const still = new Set((await measure()).rects.map((r) => JSON.stringify(r)));
  layout.rects = layout.rects.filter((r) => still.has(JSON.stringify(r)));
  const image = decodePng(png);
  const luma = (x: number, y: number): number => {
    const i = (y * image.width + x) * 3;
    return 0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!;
  };

  // Whole pixels of a plate only. One that began part of the way down a pixel
  // brought the row above it along, which is the world's.
  let hud = 0;
  for (const r of layout.rects) {
    for (let y = Math.max(0, Math.ceil(r.y)); y < Math.min(image.height, Math.floor(r.y + r.h)); y += 1) {
      for (let x = Math.max(0, Math.ceil(r.x)); x < Math.min(image.width, Math.floor(r.x + r.w)); x += 1) {
        hud = Math.max(hud, luma(x, y));
      }
    }
  }

  // The fire's peak, in a box round where the flame projects. The 99.5th
  // percentile rather than the maximum, so one spark does not stand in for
  // the flame.
  const cx = Math.round(((layout.flame.x + 1) / 2) * image.width);
  const cy = Math.round(((1 - layout.flame.y) / 2) * image.height);
  const values: number[] = [];
  for (let y = Math.max(0, cy - 110); y < Math.min(image.height, cy + 90); y += 1) {
    for (let x = Math.max(0, cx - 80); x < Math.min(image.width, cx + 80); x += 1) values.push(luma(x, y));
  }
  values.sort((a, b) => a - b);
  const fire = values[Math.floor(values.length * 0.995)] ?? 0;
  return { hud, fire, plates: layout.rects.length };
}

const CONDITIONS: { label: string; window: ActivityWindow; regime: keyof typeof CEILING; weather: string; c: Record<string, number> }[] = [
  { label: 'clear night', window: 'early-night', regime: 'night', weather: 'clear', c: { precipitation: 0, fog: 0.04, cloud: 0.05, wind: 0.6 } },
  { label: 'midday', window: 'midday', regime: 'day', weather: 'clear', c: { precipitation: 0, fog: 0.04, cloud: 0.05, wind: 0.6 } },
  { label: 'snow at dusk', window: 'dusk', regime: 'twilight', weather: 'snow', c: { precipitation: 0.5, fog: 0.45, cloud: 0.95, wind: 1.3 } },
];

test.describe('the heads-up display', () => {
  test('never outshines the fire', async ({ page }) => {
    await openWorld(page, 'hud', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    // A frame to look at as well as numbers to assert: the default at-fire
    // view is where the reach plate and its brackets are on screen.
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'artifacts/hud-at-fire.png' });
    await buildUpTheFire(page);

    const lines: string[] = [];
    for (const condition of CONDITIONS) {
      await setHour(page, condition.window);
      await setWeather(page, condition.weather, condition.c);
      await faceTheFire(page);
      await page.waitForTimeout(4000);
      const r = await readFor(page, 5);
      const flame = await page.evaluate(() => window.__someMore!.store.state.ritual.fire.flame);
      expect(flame, `${condition.label}: the fire this is measured against has gone down`).toBeGreaterThan(0.8);
      lines.push(
        `    ${condition.label.padEnd(13)} hud ${r.hud.toFixed(1).padStart(5)} (${r.plates} plates, ceiling ${CEILING[condition.regime]})   fire ${r.fire.toFixed(1).padStart(5)}   lead ${(r.fire - r.hud).toFixed(1).padStart(6)}`,
      );

      expect(r.plates, `${condition.label}: no HUD plates found to measure`).toBeGreaterThan(0);
      expect(r.hud, `${condition.label}: the HUD's brightest ink is over its ceiling`).toBeLessThanOrEqual(
        CEILING[condition.regime] + TOLERANCE,
      );
      expect(r.fire - r.hud, `${condition.label}: the HUD is within two steps of the fire, or brighter`).toBeGreaterThanOrEqual(
        FIRE_MARGIN,
      );
    }
    // eslint-disable-next-line no-console
    console.log(`\n  the HUD against the fire\n${lines.join('\n')}\n`);
  });

  test('never outshines the coals', async ({ page }) => {
    await openWorld(page, 'hud', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    const lines: string[] = [];
    for (const condition of CONDITIONS) {
      await setHour(page, condition.window);
      await setWeather(page, condition.weather, condition.c);
      await faceTheFire(page);
      // Left to itself, and nobody has raked it.
      await advanceUntil(page, 'r.fire.flame < 0.02', 'nothing but coals', 400);
      await page.waitForTimeout(2500);
      const r = await readFor(page, 5, COALS);
      const { flame, emberTemp } = await page.evaluate(() => window.__someMore!.store.state.ritual.fire);
      expect(flame, `${condition.label}: something has caught`).toBeLessThan(0.05);
      expect(emberTemp, `${condition.label}: nobody would roast over that`).toBeGreaterThan(480);
      lines.push(
        `    ${condition.label.padEnd(13)} hud ${r.hud.toFixed(1).padStart(5)} (${r.plates} plates)   coals ${r.fire.toFixed(1).padStart(5)} at ${emberTemp.toFixed(0)} degrees   lead ${(r.fire - r.hud).toFixed(1).padStart(6)}`,
      );
      expect(r.plates, `${condition.label}: no HUD plates found to measure`).toBeGreaterThan(0);
      expect.soft(r.fire - r.hud, `${condition.label}: the coals are duller than the interface`).toBeGreaterThanOrEqual(FIRE_MARGIN);
    }
    // eslint-disable-next-line no-console
    console.log(`\n  the HUD against the coals\n${lines.join('\n')}\n`);
  });

  test('comes up to full brightness for a player using it from the keyboard', async ({ page }) => {
    /*
     * "Recessive by default, brightening only on touch" -- and a keyboard
     * player must never have to find a focused control inside a dimmed panel.
     * So keyboard focus lifts the filter on the container that holds it, and
     * a pointer click does not leave it lifted afterwards (which is why the
     * rule keys on `:focus-visible` and not `:focus-within`).
     */
    await openWorld(page, 'hud', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    const filterOf = (): Promise<string> =>
      page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="corner-controls"]')!).filter);

    expect(await filterOf(), 'the corner controls are not dimmed at rest').toMatch(/brightness/);

    await page.getByRole('button', { name: /settings/i }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await filterOf(), 'keyboard focus did not bring the controls up').toBe('none');
  });
});

/**
 * One voice at a time.
 *
 * What to press, what the place has to say for itself, what there was to hear
 * and how it is going were four plates, and each was short enough. Over an
 * evening there were two of them up for a quarter of the time there were any,
 * and as many as four. Nobody reads the second while the first is still up.
 */
test.describe('what is said on the screen', () => {
  test('is said by one voice at a time, however much there is to say', async ({ page }) => {
    // Every picture there is, from the first one on.
    await page.addInitScript((voices) => {
      const said: Record<string, number> = {};
      Object.assign(window, { __said: said });
      const up = (id: string): boolean => {
        const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
        return box !== undefined && box.width > 2 && box.height > 2;
      };
      const look = (): void => {
        const now = voices.filter(up).join(' and ');
        if (now) said[now] = (said[now] ?? 0) + 1;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, VOICES);
    await openWorld(page, 'hud', 'loonwater_narrows', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    /** Something to read and something to hear, at the same moment as whatever else there is. */
    const together = (): Promise<void> =>
      page.evaluate(() => {
        const { store } = window.__someMore!;
        store.setNotice('Everybody ends up looking at it.');
        store.setSubtitle('[a loon, a long way off]');
      });
    const only = (voice: string, why: string) => expect.poll(() => speaking(page), { message: why, timeout: 10_000, intervals: [50] }).toEqual([voice]);

    await only('guidance', 'how to walk, to somebody who has not yet');
    await together();
    await only('notice', 'what there is to read goes before what there is to press');
    await only('subtitle', 'and what there was to hear waits for it, and is not lost');
    await only('guidance', 'and then they still have not walked');

    // A float that goes under is two seconds, and there is nothing that can wait for less.
    await page.evaluate(() => {
      const { store, player } = window.__someMore!;
      const { bearing, distanceM } = store.state.ritual.water!.shore;
      Object.assign(player!.position, { x: Math.cos(bearing) * (distanceM - 0.9), z: Math.sin(bearing) * (distanceM - 0.9) });
      Object.assign(player!, { facing: bearing, pitch: -0.12, moveTarget: null });
    });
    await act(page, 'takeRod');
    await act(page, 'cast', 0.6);
    await waitForWorld(page, "r.fishing.phase === 'soaking'", 'the line out', 15_000);
    await together();
    await only('notice', 'over the water as well');
    await page.evaluate(() => Object.assign(window.__someMore!.store.state.ritual.fishing, { phase: 'nibble', nibbleSeconds: 60 }));
    await only('guidance', 'what to do about it, at once, whatever was being said');
    await expect(page.getByTestId('guidance')).toContainText('Strike');
    await page.keyboard.press('x');
    await waitForWorld(page, "r.fishing.phase === 'stowed'", 'the rod put away', 10_000);

    // How it is going is for whoever has been told how it is done. The edge a stone is on is a hair's breadth from wrong.
    await act(page, 'takeStone');
    await only('guidance', 'how it is thrown');
    await expect.poll(() => speaking(page), { message: 'which they are told once, and then how it sits in their hand', timeout: 40_000 }).toEqual(['doing']);
    await page.keyboard.press('x');
    await expect.poll(() => speaking(page), { message: 'and no more about it once they have put it down', timeout: 10_000 }).not.toContain('doing');

    // On their back there is the sky, and anybody can see that.
    await act(page, 'lieBack', true);
    await together();
    await only('subtitle', 'and there are things to be heard under it');
    await expect.poll(() => speaking(page), { message: 'and then nothing at all', timeout: 60_000 }).toEqual([]);
    await act(page, 'lieBack', false);

    // And they have asked, so nothing else is said until they have put it away.
    await page.keyboard.press('q');
    await only('survey', 'what is around them');
    await together();
    await page.waitForTimeout(800);
    await only('survey', 'and still that');
    await page.keyboard.press('q');

    await act(page, 'beginRoasting');
    await waitForWorld(page, "r.stage === 'roasting'", 'roasting', 15_000);
    await together();
    await only('notice', 'over the coals');
    await only('subtitle', 'and after it');

    const said = await page.evaluate(() => (window as unknown as { __said: Record<string, number> }).__said);
    // eslint-disable-next-line no-console
    console.log(`  pictures with each of them up: ${JSON.stringify(said)}`);
    expect(Object.keys(said).filter((one) => one.includes(' and ')), 'two of them at once').toEqual([]);
    expect(Object.keys(said).sort(), 'every one of them was up, or this says nothing').toEqual([...VOICES].sort());
  });
});
