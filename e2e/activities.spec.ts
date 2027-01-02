import { getEnvironment } from '@somemore/content';
import { outOfFrame, residentsOf } from '@somemore/sim';
import { expect, test, type Page } from '@playwright/test';

import { BEGINS } from '../apps/web/src/scene/register.js';
import { TRAIL_BEARING } from '../apps/web/src/scene/wood.js';
import { comesAgain, ofThatNote, putAnEarTo, takenDown, type Heard } from './ear.js';
import { LONG_NIGHT, act, advanceSeconds, capture, holdWeather, pinNight, standBeside, waitForWorld } from './helpers.js';
import { openWorld, waitForCameraStill } from './stages.js';
import { besideTheFold } from './fold.js';
import { onTheLine, onTheRail, walkIt, type Balancer } from './line.js';
import { besideTheTin, lightOnThePaper } from './tin.js';

/**
 * The things there are to do at a campsite besides make a s'more (spec §5.2).
 *
 * This drives the real simulation through the real client, the same way
 * `ritual.spec.ts` does, and screenshots every activity so somebody can look at
 * it. That last part is the point: the repo's own bar is "do not declare a
 * feature complete because it compiles", and the defects this project has
 * actually shipped — an unlit sandwich, a whiteout reveal — were all invisible
 * to a green suite and obvious in a picture.
 *
 * `advanceSeconds` is used wherever the model has to get somewhere: the fixed
 * timestep deliberately lets simulated time fall behind wall-clock under a
 * software renderer, so waiting in real time measures SwiftShader rather than
 * the world. It runs the real `stepRitual` at the real timestep.
 */

/** Loonwater: a lake you can skip a stone on and fish in. */
const LAKE = '/?camp=camp-activities&env=loonwater_narrows';
/** Lantern Mesa: no water at all, which has to be an ordinary campsite. */
const DRY = '/?camp=camp-dry&env=lantern_mesa';

/** Reads the parts of the world these activities live in. */
function readActivities(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const r = window.__someMore!.store.state.ritual as unknown as {
      water: { chop: number; glass: number; spec: { label: string }; ripples: unknown[] } | null;
      skipping: { phase: string; skips: number; held: unknown; distanceM: number };
      torch: { held: boolean; on: boolean; sweep: number; rangeM: number; focus: number };
      fishing: { phase: string; soakSeconds: number; casts: number };
      stargazing: { posture: string; binoculars: boolean; recognised: string[]; meteors: unknown[] };
      seat: { seated: boolean; settled: number };
      wildlife: { stillnessSeconds: number; calm: number; cues: Record<string, number> };
      traces: { id: string; disposition: string }[];
    };
    return {
      hasWater: r.water !== null,
      chop: r.water ? Number(r.water.chop.toFixed(3)) : null,
      skipPhase: r.skipping.phase,
      skips: r.skipping.skips,
      holdingStone: r.skipping.held !== null,
      torch: { ...r.torch, sweep: Number(r.torch.sweep.toFixed(3)) },
      fishing: r.fishing.phase,
      casts: r.fishing.casts,
      reclined: r.stargazing.posture === 'reclined',
      binoculars: r.stargazing.binoculars,
      recognised: r.stargazing.recognised.length,
      meteors: r.stargazing.meteors.length,
      seated: r.seat.seated,
      settled: Number(r.seat.settled.toFixed(3)),
      stillness: Number(r.wildlife.stillnessSeconds.toFixed(1)),
      flashlightCue: Number((r.wildlife.cues['flashlight'] ?? 0).toFixed(3)),
      skipTraces: r.traces.filter((t) => t.id.startsWith('skip:')).length,
    };
  });
}

/** Stands the player somewhere and points them at the water. */
async function standAtTheWater(page: import('@playwright/test').Page): Promise<void> {
  // The world hears that somebody has arrived a picture after they have, and
  // puts them by the fire. Moved in between, they were at the fire with the rod
  // put away, on a machine quick enough to do it.
  await waitForCameraStill(page);
  await page.evaluate(() => {
    const handle = window.__someMore!;
    const player = handle.player!;
    const water = (handle.store.state.ritual as unknown as {
      water: { shore: { bearing: number; distanceM: number } };
    }).water;
    const bearing = water.shore.bearing;
    player.position.x = Math.cos(bearing) * (water.shore.distanceM - 0.9);
    player.position.z = Math.sin(bearing) * (water.shore.distanceM - 0.9);
    player.facing = bearing;
    player.pitch = -0.12;
    player.moveTarget = null;
  });
  await page.waitForTimeout(400);
}

test.describe('the torch', () => {
  test('is picked up off the log, lights what it is aimed at, and is what the wildlife feel', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(1200);

    // Nothing until it is picked up. A torch on a log is a torch on a log.
    let world = await readActivities(page);
    expect(world.torch.held).toBe(false);
    expect(world.flashlightCue).toBe(0);
    await capture(page, 'act-01-before-torch');

    // Walk up to it and reach for it — the diegetic route, not a menu.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      // Standing over the log and looking down at it, which is what somebody
      // reaching for a torch is actually doing.
      player.position.x = -1.2;
      player.position.z = 0.5;
      player.facing = Math.PI / 2;
      player.pitch = -0.8;
      player.moveTarget = null;
    });
    await page.waitForTimeout(700);
    await expect(page.getByRole('button', { name: 'Take the torch' })).toBeVisible();
    await capture(page, 'act-02-torch-in-reach');
    await page.getByRole('button', { name: 'Take the torch' }).click();
    await page.waitForTimeout(600);

    world = await readActivities(page);
    expect(world.torch.held).toBe(true);
    expect(world.torch.on).toBe(true);

    // Point it out at the trees and let a frame or two render.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.facing = 2.4;
      player.pitch = -0.05;
    });
    await advanceSeconds(page, 1);
    await page.waitForTimeout(600);
    await capture(page, 'act-03-torch-beam');

    // A lit torch is always something the animals notice.
    world = await readActivities(page);
    expect(world.flashlightCue).toBeGreaterThan(0);
    const heldStill = world.flashlightCue;

    /*
     * Rake it across the treeline: the same torch, far more intrusive. This is
     * the trade — finding something with it and scaring it off with it.
     *
     * Driven over *real frames* rather than through `advanceSeconds`. The
     * fast-forward hook runs `stepRitual` directly, so it deliberately skips
     * the per-frame client writes — where the player is looking, and therefore
     * where the beam is pointing. Fast-forwarding a sweep would measure a
     * torch nobody was moving. The turn rate is taken from the real clock so
     * the software renderer's frame rate cannot change the answer.
     */
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const player = window.__someMore!.player!;
          const started = performance.now();
          let last = started;
          const tick = (): void => {
            const now = performance.now();
            player.facing += 2.6 * ((now - last) / 1000);
            last = now;
            if (now - started > 900) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    const swept = await readActivities(page);
    expect(swept.flashlightCue).toBeGreaterThan(heldStill);
    expect(swept.torch.sweep).toBeGreaterThan(0.5);
    await capture(page, 'act-04-torch-swept');

    // Focusing it trades width for reach.
    await act(page, 'focusTorch', 1);
    await page.waitForTimeout(300);
    expect((await readActivities(page)).torch.rangeM).toBeGreaterThan(15);
    await capture(page, 'act-05-torch-focused');

    // And switching it off ends it, however much anyone waves it about.
    await act(page, 'toggleTorch', false);
    await advanceSeconds(page, 2);
    expect((await readActivities(page)).flashlightCue).toBe(0);

    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('has a keyboard path, like everything else', async ({ page }) => {
    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(900);

    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    expect((await readActivities(page)).torch.held).toBe(true);

    await page.keyboard.press('g');
    await page.waitForTimeout(300);
    expect((await readActivities(page)).torch.focus).toBeGreaterThan(0.5);

    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    expect((await readActivities(page)).torch.on).toBe(false);
  });
});

test.describe('skipping stones', () => {
  test('is reached by walking to the water, and the throw is a real throw', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(1200);

    expect((await readActivities(page)).hasWater).toBe(true);

    await standAtTheWater(page);
    await capture(page, 'act-06-at-the-water');

    // The world offers the stones because you are standing on them.
    await expect(page.getByRole('button', { name: /Pick up a stone|The water/ })).toBeVisible();
    await page.getByRole('button', { name: /Pick up a stone/ }).click();
    await page.waitForTimeout(400);
    expect((await readActivities(page)).holdingStone).toBe(true);
    // The interface says how it is sitting in your hand, in words.
    await expect(page.getByTestId('doing')).toHaveText(/(loose|back), .*(edge-on|open|flat), .*spin/);
    await capture(page, 'act-07-stone-in-hand');

    // Throw it flat and hard with a good wrist. The skips are not rolled:
    // they come out of the angle, the speed and the state of the water.
    await act(page, 'skipStone', 0.92, 0.06, 0.32, 0.9);
    await page.waitForTimeout(150);
    expect((await readActivities(page)).skipPhase).toBe('flying');
    await capture(page, 'act-08-stone-in-flight');

    await advanceSeconds(page, 6);
    const thrown = await readActivities(page);
    expect(['sunk', 'shore']).toContain(thrown.skipPhase);
    expect(thrown.skips).toBeGreaterThan(2);
    await capture(page, 'act-09-after-the-throw');

    // A good throw is a thing the world remembers, through the significance
    // model — never as a score, only as a trace with a disposition.
    expect(thrown.skipTraces).toBeGreaterThan(0);

    // A stone cocked back like a spade goes straight in, and that is fine.
    await act(page, 'takeStone');
    await act(page, 'skipStone', 0.92, 0.06, 1, 0.9);
    await advanceSeconds(page, 6);
    const ploughed = await readActivities(page);
    expect(ploughed.skips).toBe(0);
    expect(ploughed.skipPhase).toBe('sunk');

    /*
     * There is another in their hand after every throw, and nothing had them put
     * it down. So one stone was in their hand until they roasted something: with
     * the arrow keys on it, which turned nobody's head any more, and in the way of
     * calling out, of the grass, of the shadows. It goes back as they walk off.
     */
    expect(ploughed.holdingStone, 'the next one').toBe(true);
    const turnedBy = async (key: string): Promise<number> => {
      const facing = () => page.evaluate(() => window.__someMore!.player!.facing);
      const from = await facing();
      await page.keyboard.down(key);
      await page.waitForTimeout(700);
      await page.keyboard.up(key);
      return Math.abs((await facing()) - from);
    };
    expect(await turnedBy('ArrowLeft'), 'with a stone in hand the arrows are for that').toBeLessThan(0.001);
    await page.keyboard.down('s');
    await expect.poll(async () => (await readActivities(page)).holdingStone, { message: 'left at the water', timeout: 20_000 }).toBe(false);
    await page.keyboard.up('s');
    expect(await turnedBy('ArrowLeft'), 'and then they are for looking about').toBeGreaterThan(0.1);
    await act(page, 'takeStone');
    await page.keyboard.press('x');
    await expect.poll(async () => (await readActivities(page)).holdingStone, { message: 'or put down where they are', timeout: 10_000 }).toBe(false);

    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('has every hop said back, where there is a wall to do it', async ({ page }) => {
    const listen = await putAnEarTo(page);
    await openWorld(page, 'activities', 'meltwater_cirque');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.5 });
    await standAtTheWater(page);
    await page.keyboard.press('Shift');
    await listen(0.5);
    await act(page, 'takeStone');
    const heard = await listen(4.5, () => act(page, 'skipStone', 0.92, 0.06, 0.32, 0.9));
    expect((await readActivities(page)).skips).toBeGreaterThan(2);
    expect(comesAgain(heard)).toBeCloseTo(getEnvironment('meltwater_cirque')!.ambience.echoes![0]!.afterS, 1);
  });

  test('offers nothing to throw at a campsite with no water', async ({ page }) => {
    await page.goto(DRY);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(1000);

    const world = await readActivities(page);
    expect(world.hasWater).toBe(false);
    expect(world.holdingStone).toBe(false);
    // And the campsite is otherwise entirely ordinary.
    await capture(page, 'act-10-dry-campsite');
    await expect(page.getByRole('button', { name: /Pick up a stone/ })).toHaveCount(0);
  });
});

test.describe('sitting, stargazing and the rod', () => {
  test('sitting banks stillness far faster than standing about', async ({ page }) => {
    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(900);

    await advanceSeconds(page, 60);
    const standing = await readActivities(page);

    await act(page, 'sit');
    await advanceSeconds(page, 60);
    const seated = await readActivities(page);

    expect(seated.seated).toBe(true);
    expect(seated.settled).toBeGreaterThan(0.85);
    // Two minutes of standing still versus one of standing and one of sitting.
    expect(seated.stillness - standing.stillness).toBeGreaterThan(standing.stillness);
    await capture(page, 'act-11-sitting');
  });

  test('the sky is up there, and a constellation can be picked out of it', async ({ page }) => {
    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(900);

    // Lie back and look at whatever is actually clearest tonight. Nothing in
    // the world says where it is — the sky turns, so a fixed bearing would be
    // a coin flip, and the test has to find it the way a player would.
    await act(page, 'lieBack', true);
    const target = (await act(page, 'skyTargets')) as {
      id: string;
      label: string;
      azimuth: number;
      altitude: number;
      clarity: number;
      up: boolean;
      known: boolean;
    }[];
    const clearest = target
      .filter((candidate) => candidate.up)
      .sort((a, b) => b.clarity - a.clarity || b.altitude - a.altitude)[0];
    expect(clearest, 'something should be above the horizon').toBeDefined();
    // It is not named until it has been held in view.
    expect(clearest!.known).toBe(false);

    /*
     * `lookAtSky` turns the head, and the head is what the model reads: the
     * frame loop derives the aim from the player's facing and pitch on every
     * step, so an aim written past the body lasted exactly one frame, and
     * whether anything was recognised depended on where the body happened to
     * be looking and on what the real clock said. The hold runs on the
     * model's own clock rather than the renderer's.
     */
    const readGaze = () =>
      page.evaluate(() => {
        const sky = (window.__someMore!.store.state.ritual as unknown as {
          stargazing: {
            azimuth: number;
            altitude: number;
            holdingId: string | null;
            holdSeconds: number;
            steadiness: number;
          };
        }).stargazing;
        return {
          azimuth: Number(sky.azimuth.toFixed(3)),
          altitude: Number(sky.altitude.toFixed(3)),
          holding: sky.holdingId,
          heldSeconds: Number(sky.holdSeconds.toFixed(2)),
          steadiness: Number(sky.steadiness.toFixed(2)),
        };
      });
    const aimed = `${clearest!.id} (azimuth ${clearest!.azimuth.toFixed(3)}, altitude ${clearest!.altitude.toFixed(3)}, clarity ${clearest!.clarity.toFixed(2)})`;

    await act(page, 'lookAtSky', clearest!.azimuth, clearest!.altitude);
    // Let frames run before the hold, deliberately. A frame later the model
    // must still be looking where the head is — the assertion the old test
    // could not make, because it aimed the model and hoped no frame ran.
    await page.waitForTimeout(500);
    const aim = await readGaze();
    const gap = Math.acos(
      Math.max(
        -1,
        Math.min(
          1,
          Math.sin(aim.altitude) * Math.sin(clearest!.altitude) +
            Math.cos(aim.altitude) * Math.cos(clearest!.altitude) * Math.cos(aim.azimuth - clearest!.azimuth),
        ),
      ),
    );
    expect(gap, `a frame after looking at ${aimed} the model was aimed at ${JSON.stringify(aim)}`).toBeLessThan(0.15);

    await advanceSeconds(page, 10);
    await page.waitForTimeout(600);
    await capture(page, 'act-12-lying-back');

    const found = await readActivities(page);
    expect(found.reclined).toBe(true);
    expect(
      found.recognised,
      `nothing was recognised. Aimed at ${aimed}; the model saw ${JSON.stringify(await readGaze())}`,
    ).toBeGreaterThan(0);

    // Binoculars narrow the field and are drawn as a real optical frame.
    await act(page, 'binoculars', true);
    await page.waitForTimeout(500);
    expect((await readActivities(page)).binoculars).toBe(true);
    await expect(page.getByTestId('binoculars')).toBeVisible();
    await capture(page, 'act-13-binoculars');
  });

  test('the rod goes in the water and mostly nothing happens, which is the point', async ({ page }) => {
    await page.goto(LAKE);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(900);
    await standAtTheWater(page);

    await act(page, 'takeRod');
    await act(page, 'cast', 0.7);
    await advanceSeconds(page, 30);
    await page.waitForTimeout(500);

    const world = await readActivities(page);
    expect(world.casts).toBe(1);
    // Thirty seconds in, the overwhelmingly likely state is still "soaking".
    expect(['soaking', 'nibble', 'playing']).toContain(world.fishing);
    await capture(page, 'act-14-fishing');
  });

  for (const by of ['the key', 'the button'] as const) {
    test(`what takes the float is brought in by holding ${by}, and not by holding on`, async ({ page }) => {
      /*
       * Nothing ever called the part of the simulation that plays a fish. The
       * strike worked, the line stayed out for the rest of the night, and
       * every suite was green, since this one cast and went no further.
       */
      await openWorld(page, 'activities', 'loonwater_narrows');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await standAtTheWater(page);
      await act(page, 'takeRod');
      await act(page, 'cast', 0.35);
      await advanceSeconds(page, 3);

      // The quietest thing in the lake, and it is interested. When is not what is being asked.
      const water = getEnvironment('loonwater_narrows')!.scene.water!;
      const [kind] = [...residentsOf(water)].filter((fish) => !fish.unseen).sort((a, b) => a.fight - b.fight);
      await page.evaluate((interested) => {
        const { fishing } = window.__someMore!.store.state.ritual as unknown as { fishing: Record<string, unknown> };
        Object.assign(fishing, { phase: 'nibble', interested, nibbleSeconds: 600 });
      }, kind);

      const reach = page.getByTestId('reach');
      await expect(reach).toHaveAttribute('aria-label', 'Strike');
      const box = (await reach.boundingBox())!;
      const press = async (): Promise<void> => {
        if (by === 'the key') return page.keyboard.down('r');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
      };
      const letGo = (): Promise<void> => (by === 'the key' ? page.keyboard.up('r') : page.mouse.up());
      const line = (): Promise<{ phase: string; tension: number; effort: number }> =>
        page.evaluate(() => {
          const { fishing } = window.__someMore!.store.state.ritual as unknown as { fishing: { phase: string; effort: number; hooked: { tension: number } | null } };
          return { phase: fishing.phase, tension: fishing.hooked?.tension ?? 0, effort: fishing.effort };
        });

      await press();
      await letGo();
      await waitForWorld(page, "r.fishing.phase === 'playing'", 'something on the line', 10_000);
      await expect(reach).toHaveAttribute('aria-label', 'Hold to wind it in');

      // Holding on pulls, and letting go stops pulling.
      await press();
      await waitForWorld(page, 'r.fishing.effort > 0.5', 'the reel going round', 15_000);
      await letGo();
      await waitForWorld(page, "r.fishing.effort < 0.2 || r.fishing.phase !== 'playing'", 'the line running', 15_000);

      // And then the way anybody does it: wind until it is singing, and let it run.
      let holding = false;
      const until = Date.now() + 120_000;
      let at = await line();
      while (at.phase === 'playing' && Date.now() < until) {
        const wanted: boolean = holding ? at.tension < 0.8 : at.tension < 0.45;
        if (wanted !== holding) {
          await (wanted ? press() : letGo());
          holding = wanted;
        }
        await page.waitForTimeout(80);
        at = await line();
      }
      if (holding) await letGo();
      expect(at.phase).toBe('landed');
      await expect(reach).toHaveAttribute('aria-label', 'Put it back');
      // Nothing to say is no box, and not an empty one.
      await expect(page.getByTestId('guidance')).toHaveText('');
      expect((await page.getByTestId('guidance').boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
      await page.waitForTimeout(900);
      await capture(page, `act-15-landed-by-${by.replace('the ', '')}`);
      await reach.click();
      await waitForWorld(page, "r.fishing.phase === 'ready'", 'the fish back in the lake', 10_000);
    });
  }
});

test.describe('the camp radio', () => {
  const besideIt = async (page: Page, campsite: string): Promise<void> => {
    await openWorld(page, 'camp-activities', campsite);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.05, cloudCover: 0.05, windSpeed: 1 });
    await standBeside(page, 'radio', 0.9);
    await waitForCameraStill(page);
  };
  const comesIn = (page: Page) =>
    page.evaluate(() => {
      const { on, band, dial, volume, reception } = window.__someMore!.store.state.ritual.radio;
      return { on, band, dial, volume, id: reception.stationId, clarity: reception.clarity };
    });
  /** As somebody does it: on until there is someone, and then a moment to hear who that is. */
  const turnUntil = async (page: Page, key: string, id: string, most: number): Promise<number> => {
    for (let pressed = 1; pressed <= most; pressed++) {
      await page.keyboard.press(key);
      if ((await comesIn(page)).id !== id) continue;
      await expect.poll(async () => (await comesIn(page)).clarity, { message: `${id} is to be made out` }).toBeGreaterThan(0.4);
      return pressed;
    }
    throw new Error(`${id} was never there, in ${most} presses of ${key}: ${JSON.stringify(await comesIn(page))}`);
  };

  test('is switched on, tuned and left by keys, and what is said meanwhile is not under it', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await besideIt(page, 'copperline_halt');

    const set = page.getByTestId('radio');
    const hears = () => comesIn(page);
    // Until somebody puts a hand on it there is nothing of it over the campsite.
    await expect(set).toHaveCount(0);
    await page.keyboard.press('e');
    await expect(set).toBeVisible();
    expect((await hears()).on).toBe(true);
    await expect(page.getByTestId('radio-scale'), 'the keys are on the dial').toBeFocused();
    await expect(page.getByTestId('guidance')).toHaveText(/left and right turn the dial, E leave it$/);

    await page.keyboard.press('Home');
    await turnUntil(page, 'ArrowRight', 'kgrs_945', 60);
    await expect(page.getByTestId('radio-scale')).toHaveAttribute('aria-valuetext', /^94\.5 megahertz, Automated country/);
    await capture(page, 'act-radio-keys');

    // The bands are keys of its own, and every one of them can be got about on.
    for (const [band, from, towards, id] of [
      ['am', 'Home', 'ArrowRight', 'the_halt_carrier'],
      ['am', 'End', 'ArrowLeft', 'dispatch_1608'],
      ['shortwave', 'Home', 'ArrowRight', 'sw_9330'],
    ] as const) {
      await page.getByTestId(`radio-${band}`).focus();
      await page.keyboard.press('Enter');
      expect(await hears()).toMatchObject({ on: true, band });
      await page.keyboard.press(from);
      await turnUntil(page, towards, id, 160);
    }

    // What the campsite has to say while they are at it is over the set, all of it, and not behind it.
    await page.evaluate(() => window.__someMore!.store.setNotice('The lamp post has a hook on it, and nothing on the hook.'));
    const notice = page.getByTestId('notice');
    await expect(notice).toBeVisible();
    await page.waitForTimeout(400);
    const [said, face] = [(await notice.boundingBox())!, (await page.locator('[data-testid="radio"] canvas').boundingBox())!];
    expect(said.y + said.height).toBeLessThanOrEqual(face.y);
    expect(said.y).toBeGreaterThan(0);
    await capture(page, 'act-radio-told');

    // Louder, and off, and on again.
    const { volume } = await hears();
    await page.keyboard.press('+');
    expect((await hears()).volume).toBeGreaterThan(volume);
    await page.getByTestId('radio-scale').focus();
    await page.keyboard.press(' ');
    expect((await hears()).on).toBe(false);
    await page.keyboard.press(' ');
    expect((await hears()).on).toBe(true);

    // Any other key is somebody going on to something else. It plays on.
    await page.keyboard.press('w');
    await expect(set).toHaveCount(0);
    expect((await hears()).on).toBe(true);

    // Taken along it can be worked on the way, until somebody wants both their hands for something else.
    const along = page.getByTestId('act-radio');
    await standBeside(page, 'radio', 0.9);
    await page.keyboard.press('e');
    await expect(set).toBeVisible();
    await page.keyboard.press('n');
    await expect(set).toHaveCount(0);
    await expect(along).toHaveAccessibleName('The radio');
    await page.keyboard.press('n');
    await expect(set).toBeVisible();
    await expect(page.getByTestId('guidance')).toHaveText(/left and right turn the dial, WASD walk, E put it down$/);
    await act(page, 'beginRoasting');
    await expect(set).toHaveCount(0);
    await expect(along).toHaveCount(0);
    expect((await hears()).on).toBe(true);
    expect(errors).toEqual([]);
  });

  // "A three-letter identifier in Morse, forever, from an airfield ninety kilometres away. Weirdly companionable."
  test('has on it who its file says is there: three letters in Morse, and they can be read', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const listen = await putAnEarTo(page);
    await besideIt(page, 'meltwater_cirque');
    await page.keyboard.press('e');
    await expect(page.getByTestId('radio')).toBeVisible();
    await page.keyboard.press('End');
    await turnUntil(page, 'ArrowLeft', 'kicy_1122', 40);
    await expect(page.getByTestId('subtitle')).toContainText('three letters in Morse');

    // Once round is under ten seconds, so there is at least one of them that is heard from its beginning to its end.
    const on = await listen(18);
    expect(new Set(takenDown(on, 1020, 0.15))).toEqual(new Set(['KCY']));

    // And it is the set that they are heard from.
    await page.keyboard.press(' ');
    expect((await comesIn(page)).on).toBe(false);
    await page.waitForTimeout(600);
    const loudest = (heard: Heard): number => Math.max(...ofThatNote(heard, 1020, 0.05, 0.1));
    expect(loudest(await listen(4))).toBeLessThan(loudest(on) / 6);
    expect(errors).toEqual([]);
  });
});

test.describe('calling out', () => {
  test('is a key as well: pressed it is a clap, and held it is a voice that the arrows push up', async ({ page }) => {
    const listen = await putAnEarTo(page);
    await openWorld(page, 'activities', 'loonwater_narrows');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await standAtTheWater(page);
    await expect(page.getByTestId('act-call')).toBeVisible({ timeout: 15_000 });
    const looking = (): Promise<number[]> => page.evaluate(() => [window.__someMore!.player!.facing, window.__someMore!.player!.pitch]);
    const from = await looking();
    // The sound begins with the first key of all, and takes as long over that as it takes to hold a note.
    await page.keyboard.press('Shift');
    await listen(0.5);

    await page.keyboard.press('h');
    await waitForWorld(page, "r.callingEvents.some((e) => e.kind === 'returned' && e.clap)", 'a clap, back', 40_000);
    // And that is not only what the rules say: it is in the air, once more, as long after as the far island is away.
    const heard = await listen(4, () => page.keyboard.press('h'));
    expect(comesAgain(heard)).toBeCloseTo(getEnvironment('loonwater_narrows')!.ambience.echoes![0]!.afterS, 1);
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.calling.heldS > 0.6', 'a note going out', 20_000);
    await page.keyboard.down('ArrowUp');
    await waitForWorld(page, 'r.calling.bend > 0.9', 'the break in it', 20_000);
    await page.keyboard.up('ArrowUp');
    await waitForWorld(page, 'r.calling.bend < 0.4 || r.calling.heldS === null', 'it coming down again', 20_000);
    await page.keyboard.up('h');
    await waitForWorld(page, "r.callingEvents.some((e) => e.kind === 'sung' && e.likeness > 0.4)", 'something like a loon', 15_000);
    // It is the note that went up, and not their head.
    const now = await looking();
    expect(Math.abs(now[1]! - from[1]!)).toBeLessThan(0.02);
    expect(Math.abs(now[0]! - from[0]!)).toBeLessThan(0.02);
    // And then they do look again.
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await looking())[1]!, { timeout: 15_000 }).toBeGreaterThan(from[1]! + 0.05);
    await page.keyboard.up('ArrowUp');
  });
});

test.describe('the rock pools', () => {
  test('are got down to with a key, and felt about in with the arrows', async ({ page }) => {
    // This campsite's tide is out. On the one the rest of these are at, the sea is over them.
    await openWorld(page, 'hands', 'longlight_shore');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await page.evaluate(() => {
      const { player, store } = window.__someMore!;
      const { pools, rotation } = store.state.ritual.tidepools!;
      const { x, z, radiusM } = pools[2]!;
      const [cos, sin, off] = [Math.cos(rotation), Math.sin(rotation), radiusM + 0.5];
      Object.assign(player!.position, { x: x + cos * off, z: z + sin * off });
      Object.assign(player!, { facing: rotation + Math.PI, pitch: -0.8, moveTarget: null });
    });
    const reach = page.getByTestId('reach');
    await expect(reach).toHaveAttribute('aria-label', 'Get down to the pool', { timeout: 15_000 });
    await expect(page.getByTestId('act-dip'), 'not from up here').toHaveCount(0);
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.tidepools.over === 2', 'down beside it', 15_000);
    await expect(reach).toHaveAttribute('aria-label', 'Straighten up');
    await expect(page.getByTestId('guidance')).toContainText('hold H put a finger in');
    await waitForWorld(page, "r.tidepoolEvents.some((e) => e.kind === 'crab' && e.did === 'was met')", 'a crab in a bottle cap', 15_000);
    await waitForCameraStill(page);
    await capture(page, 'act-16-rock-pool');

    await page.keyboard.down('h');
    await waitForWorld(page, 'r.tidepools.finger !== null', 'a finger in it', 15_000);
    const at = (): Promise<{ x: number; z: number }> => page.evaluate(() => ({ ...window.__someMore!.store.state.ritual.tidepools!.finger! }));
    const from = await at();
    await page.keyboard.down('ArrowLeft');
    await expect.poll(async () => { const now = await at(); return Math.hypot(now.x - from.x, now.z - from.z); }, { timeout: 15_000 }).toBeGreaterThan(0.06);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('h');
    await waitForWorld(page, 'r.tidepools.finger === null', 'the finger out', 10_000);
    // Told once, and it was not a clap.
    await expect(page.getByTestId('guidance')).toHaveText('');
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.callingEvents.length)).toBe(0);

    // Held in by the button it goes where they are looking, and to the edge of it if that is past the edge.
    await page.evaluate(() => { window.__someMore!.player!.facing += 0.9; });
    const box = (await page.getByTestId('act-dip').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await waitForWorld(page, 'r.tidepools.finger !== null', 'a finger in it, by the button', 15_000);
    await page.mouse.up();
    await waitForWorld(page, 'r.tidepools.finger === null', 'and out', 10_000);
    // Walking off is getting up.
    await page.keyboard.down('s');
    await waitForWorld(page, 'r.tidepools.over === null', 'up, and away from it', 15_000);
    await page.keyboard.up('s');
  });
});

test.describe('the hot tub', () => {
  test('is felt, got into, emptied and got out of again, all by keys', async ({ page }) => {
    await openWorld(page, 'camp-night', 'ashfall_barrens');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    // Beside it with their back to it, and it as hot as it should be.
    const stood = await page.evaluate(() => {
      const { player, store } = window.__someMore!;
      const soak = store.state.ritual.soak!;
      soak.waterC = 39.6;
      const at = { x: soak.x + Math.cos(soak.rotation) * 0.7, z: soak.z + Math.sin(soak.rotation) * 0.7 };
      Object.assign(player!.position, at);
      Object.assign(player!, { facing: soak.rotation, pitch: -0.1, moveTarget: null });
      return at;
    });
    const did = (kind: string): string => `r.soakEvents.some((e) => e.kind === '${kind}')`;
    const reach = page.getByTestId('reach');
    await expect(reach).toHaveAttribute('aria-label', 'Look at the soaking box', { timeout: 15_000 });
    await page.keyboard.press('e');
    await expect(reach).toHaveAttribute('aria-label', 'Get in', { timeout: 15_000 });
    await expect(page.getByTestId('guidance')).toContainText('hold H feel how hot it is');

    // A key does it whichever way they are facing, and then they look round at what it did.
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.soak.hand !== null', 'a hand in it', 15_000);
    await waitForWorld(page, "r.soakEvents.some((e) => e.kind === 'felt' && e.as === 'right')", 'how hot it is', 15_000);
    await expect(page.getByTestId('subtitle')).toContainText('just right', { timeout: 10_000 });
    await waitForCameraStill(page);
    const turned = await page.evaluate(() => {
      const { player, store } = window.__someMore!;
      const { hand, x, z, rotation } = store.state.ritual.soak!;
      const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
      const at = { x: x + hand!.x * sin + (hand!.z - 0.75) * cos, z: z - hand!.x * cos + (hand!.z - 0.75) * sin };
      return Math.cos(Math.atan2(at.z - player!.position.z, at.x - player!.position.x) - player!.facing);
    });
    expect(turned, 'whether they are looking at it').toBeGreaterThan(0.8);
    expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('tub-hand')?.visible)).toBe(true);
    await capture(page, 'act-17-tub-hand');
    await page.keyboard.up('h');
    await waitForWorld(page, 'r.soak.hand === null', 'the hand out', 10_000);

    await page.keyboard.press('e');
    await waitForWorld(page, did('got in'), 'sitting in it', 20_000);
    await expect(reach).toHaveAttribute('aria-label', 'Get out');
    await expect(page.getByTestId('guidance')).toContainText('C lie back');
    await waitForCameraStill(page);
    await capture(page, 'act-18-tub');
    // Whatever they press to walk, they are in a box.
    const sat = await page.evaluate(() => ({ ...window.__someMore!.player!.position }));
    await page.keyboard.down('w');
    await page.waitForTimeout(700);
    await page.keyboard.up('w');
    expect(await page.evaluate(() => ({ ...window.__someMore!.player!.position }))).toEqual(sat);

    await page.keyboard.press('p');
    await expect(page.getByTestId('act-plug')).toHaveAttribute('aria-label', 'Put the plug back', { timeout: 10_000 });
    await waitForWorld(page, 'r.soak.level < 0.8', 'it going down', 20_000);
    await page.keyboard.press('p');
    await waitForWorld(page, 'r.soak.plugged', 'the plug back in', 10_000);
    const low = await page.evaluate(() => window.__someMore!.store.state.ritual.soak!.level);
    await waitForWorld(page, `r.soak.level > ${low + 0.02}`, 'it filling up again', 20_000);

    // Under the sky, which is where this one's note says to watch it from.
    await page.keyboard.press('c');
    await expect.poll(() => page.evaluate(() => -window.__someMore!.three!.camera.matrixWorld.elements[9]!), { timeout: 15_000 }).toBeGreaterThan(0.3);
    expect(await page.evaluate(() => window.__someMore!.player!.climb !== null), 'and still in it').toBe(true);

    await page.keyboard.press('e');
    await waitForWorld(page, did('got out'), 'getting out of it', 20_000);
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.climb), { timeout: 15_000 }).toBeNull();
    await expect(reach).toHaveAttribute('aria-label', 'Get in', { timeout: 15_000 });
    const out = await page.evaluate(() => ({ x: window.__someMore!.player!.position.x, z: window.__someMore!.player!.position.z, seated: window.__someMore!.player!.seated }));
    expect(Math.hypot(out.x - stood.x, out.z - stood.z), 'where they got in from').toBeLessThan(0.6);
    expect(out.seated).toBe(false);
  });
});

test.describe('the moth sheet', () => {
  test('is hung and lit by keys, and within ten minutes it has moths, a lacewing, and a beetle that will not leave', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'pine_hollow');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await waitForCameraStill(page);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
    await page.keyboard.press('f');
    await waitForWorld(page, 'r.torch.held && r.torch.on', 'the torch in their hand', 10_000);
    const front = await page.evaluate(() => {
      const { x, z, rotation } = window.__someMore!.store.state.ritual.mothSheet!;
      return { x, z, rotation };
    });
    const stand = outOfFrame(front, 0.1, 0.9);
    await page.evaluate(({ x, z, facing }) => {
      const { player } = window.__someMore!;
      Object.assign(player!.position, { x, z });
      Object.assign(player!, { facing, pitch: -0.2, moveTarget: null });
    }, { ...stand, facing: front.rotation + Math.PI });

    const reach = page.getByTestId('reach');
    const guidance = page.getByTestId('guidance');
    const subtitle = page.getByTestId('subtitle');
    await expect(reach).toHaveAttribute('aria-label', 'Look at the clothesline', { timeout: 15_000 });
    await page.keyboard.press('e');
    await expect(reach).toHaveAttribute('aria-label', 'Hang the sheet', { timeout: 15_000 });
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.mothSheet.up', 'it being hung', 10_000);
    await expect(subtitle).toContainText('it smells of cedar', { timeout: 10_000 });
    await expect(reach).toHaveAttribute('aria-label', 'Stand the torch behind it', { timeout: 15_000 });
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.mothSheet.lit && !r.torch.held', 'a light behind it', 10_000);
    await expect(guidance).toContainText('Give it a few minutes', { timeout: 10_000 });
    await expect(page.getByTestId('act-dip'), 'not from back here').toHaveCount(0);

    // "Within ten minutes it has moths, a lacewing, and one beetle that will not leave."
    await advanceSeconds(page, 600);
    const here = (): Promise<string[]> =>
      page.evaluate(() => window.__someMore!.store.state.ritual.mothSheet!.visitors.filter(({ doing }) => doing !== 'away' && doing !== 'leaving').map(({ kind }) => kind));
    expect(await here()).toEqual(expect.arrayContaining(['carpet', 'dagger', 'underwing', 'pandora', 'lacewing', 'beetle']));
    await capture(page, 'act-19-moth-sheet');

    await expect(reach).toHaveAttribute('aria-label', 'Look closely at it');
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.mothSheet.close', 'their nose to it', 15_000);
    await expect(reach).toHaveAttribute('aria-label', 'Step back');
    await expect(guidance).toContainText('hold H put a finger to one', { timeout: 10_000 });
    await waitForCameraStill(page);
    await capture(page, 'act-20-moth-sheet-close');

    await page.keyboard.down('h');
    await waitForWorld(page, 'r.mothSheet.finger !== null', 'a finger to it', 15_000);
    // Whoever they leant in to look at may have walked on by now, and then the arrows go after somebody.
    const nearest = (): Promise<{ x: number; up: number } | null> =>
      page.evaluate(() => {
        const { mothSheet, mothSheetEvents } = window.__someMore!.store.state.ritual;
        if (mothSheetEvents.some(({ kind }) => kind === 'touched')) return null;
        const { finger, visitors } = mothSheet!;
        const [to] = visitors
          .filter(({ doing }) => doing === 'sitting' || doing === 'walking')
          .map((one) => ({ x: one.x - finger!.x, up: one.up - finger!.up }))
          .sort((a, b) => Math.hypot(a.x, a.up) - Math.hypot(b.x, b.up));
        return to ?? { x: 0, up: 0 };
      });
    await expect
      .poll(
        async () => {
          const to = await nearest();
          if (to && Math.hypot(to.x, to.up) > 0.02) {
            const key = Math.abs(to.x) > Math.abs(to.up) ? (to.x > 0 ? 'ArrowRight' : 'ArrowLeft') : to.up > 0 ? 'ArrowUp' : 'ArrowDown';
            await page.keyboard.press(key, { delay: 40 });
          }
          return to;
        },
        { message: 'somebody minding a finger', timeout: 30_000 },
      )
      .toBeNull();
    const at = (): Promise<{ x: number; up: number }> => page.evaluate(() => ({ ...window.__someMore!.store.state.ritual.mothSheet!.finger! }));
    const from = await at();
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await at()).up, { timeout: 15_000 }).toBeGreaterThan(from.up + 0.05);
    await page.keyboard.up('ArrowUp');
    expect(await page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('sheet-hand')?.visible)).toBe(true);
    await page.keyboard.up('h');
    await waitForWorld(page, 'r.mothSheet.finger === null', 'the finger away from it', 15_000);
    // Told once, and it was not a clap.
    await expect(guidance).toHaveText('');
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.callingEvents.length)).toBe(0);

    await page.keyboard.press('e');
    await waitForWorld(page, '!r.mothSheet.close', 'back from it', 15_000);
    await waitForCameraStill(page);

    // The light is theirs to take away again, and then there is the one of them.
    await page.keyboard.press('f');
    await waitForWorld(page, 'r.torch.held && !r.mothSheet.lit', 'the torch in their hand again', 10_000);
    await advanceSeconds(page, 240);
    expect(await here()).toEqual(['beetle']);
    await expect(reach, 'and it can all be done again').toHaveAttribute('aria-label', 'Stand the torch behind it', { timeout: 15_000 });
  });
});

test.describe('shadow puppets', () => {
  /** How light the picture is over two places on the rock: so far out from the fire, and so far to the right for each metre of that. */
  const lightOn = (page: Page, ...places: (readonly [out: number, right: number])[]): Promise<number[]> =>
    page.evaluate((places) => {
      const { store, three } = window.__someMore!;
      const { gl, scene, camera } = three!;
      const { toward } = store.state.ritual.shadowPlay!;
      const { position: rock } = (scene.getObjectByName('thrown-shadow') as unknown as { geometry: { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } } }).geometry.attributes;
      /** How high the rock is there: as high as the nearest corner of it. */
      const upAt = (x: number, z: number): number => {
        let [nearest, up] = [Infinity, 0];
        for (let i = 0; i < rock.count; i++) {
          const off = Math.hypot(rock.getX(i) - x, rock.getZ(i) - z);
          if (off < nearest) [nearest, up] = [off, rock.getY(i)];
        }
        return up;
      };
      gl.render(scene, camera);
      const context = gl.getContext();
      const [wide, tall] = [context.drawingBufferWidth, context.drawingBufferHeight];
      return places.map(([out, right]) => {
        const [x, z] = [Math.cos(toward) * out - Math.sin(toward) * out * right, Math.sin(toward) * out + Math.cos(toward) * out * right];
        const at = camera.position.clone().set(x, upAt(x, z), z).project(camera);
        const seen = new Uint8Array(9 * 9 * 4);
        context.readPixels(Math.round(((at.x + 1) / 2) * wide) - 4, Math.round(((at.y + 1) / 2) * tall) - 4, 9, 9, context.RGBA, context.UNSIGNED_BYTE, seen);
        let sum = 0;
        for (let i = 0; i < seen.length; i += 4) sum += seen[i]! + seen[i + 1]! + seen[i + 2]!;
        return sum / (81 * 3);
      });
    }, places);

  test('are made by keys, in front of the fire, and the real ones answer', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'lantern_mesa');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
    await waitForCameraStill(page);
    const guidance = page.getByTestId('guidance');
    const subtitle = page.getByTestId('subtitle');
    const reach = page.getByTestId('reach');
    // Told once they have been a few steps there and back, and so know how to do that.
    for (const key of ['d', 'a']) {
      await page.keyboard.down(key);
      await page.waitForTimeout(1400);
      await page.keyboard.up(key);
    }
    await expect(guidance).toContainText('H put a hand up to the fire', { timeout: 15_000 });
    // With a torch on behind it there would be nothing else to see.
    await page.keyboard.press('f');
    await waitForWorld(page, 'r.torch.held && r.torch.on', 'the torch in their hand', 10_000);

    await page.keyboard.press('h');
    await waitForWorld(page, "r.shadowPlay.being === 'hand' && !r.torch.on", 'a hand up, and the torch out', 10_000);
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.moveTarget), { message: 'sitting down to it', timeout: 30_000 }).toBeNull();
    await waitForCameraStill(page);
    await expect(reach).toHaveAttribute('aria-label', 'Get up');
    await expect(guidance).toContainText('H make another');
    const looking = (): Promise<number> =>
      page.evaluate(() => {
        const { player, store } = window.__someMore!;
        return Math.cos(player!.facing - store.state.ritual.shadowPlay!.toward);
      });
    expect(await looking(), 'with their back to the fire').toBeGreaterThan(0.99);
    expect(await page.evaluate(() => ['puppet-hands', 'thrown-shadow'].map((name) => window.__someMore!.three!.scene.getObjectByName(name)?.visible))).toEqual([true, true]);
    // The palm of it is three metres out, and there is firelight to either side.
    await expect
      .poll(async () => {
        const [palm, beside] = await lightOn(page, [3, 0], [3, -0.45]);
        return palm! / beside!;
      }, { message: 'a shadow on the rock', timeout: 15_000 })
      .toBeLessThan(0.45);
    await capture(page, 'act-21-shadow-hand');

    await page.keyboard.press('h');
    await waitForWorld(page, "r.shadowPlay.being === 'coyote'", 'a coyote', 10_000);
    await expect(page.getByTestId('seen')).toContainText('a coyote', { timeout: 10_000 });
    await expect(guidance).toContainText('hold H bring it to life');
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.shadowPlay.worked > 0.9 && r.shadowPlay.heldS > 1', 'its mouth open', 15_000);
    await capture(page, 'act-22-shadow-coyote');
    await page.keyboard.up('h');
    await waitForWorld(page, "r.shadowPlayEvents.some((one) => one.kind === 'answered')", 'the real ones', 20_000);
    await expect(subtitle).toContainText('Then there are six', { timeout: 10_000 });
    await expect(guidance, 'and that is all anybody has to be told').toHaveText('');

    // The arrows take it along with them, and their head stays where it is.
    await page.keyboard.down('ArrowRight');
    await waitForWorld(page, 'r.shadowPlay.across > 0.05', 'it going to the right', 15_000);
    await page.keyboard.up('ArrowRight');
    const at = await page.evaluate(() => window.__someMore!.store.state.ritual.shadowPlay!.across);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.shadowPlay!.across), 'and no further').toBeCloseTo(at, 1);
    expect(await looking()).toBeGreaterThan(0.99);

    await page.keyboard.press('h');
    await waitForWorld(page, "r.shadowPlay.being === 'hare'", 'a hare', 10_000);
    await page.keyboard.press('h');
    await waitForWorld(page, "r.shadowPlay.being === 'bird'", 'a bird', 10_000);
    await page.keyboard.down('h');
    await waitForWorld(page, "r.shadowPlayEvents.some((one) => one.kind === 'hid')", 'somebody small thinking better of it', 15_000);
    await page.keyboard.up('h');
    await expect(subtitle).toContainText('drums its feet', { timeout: 10_000 });
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.callingEvents.length), 'and none of that was a clap').toBe(0);

    await page.keyboard.press('e');
    await waitForWorld(page, 'r.shadowPlay.being === null', 'their hands down', 10_000);
    await expect(page.getByTestId('seen')).toContainText('you put your hands down', { timeout: 10_000 });
    await expect(reach).not.toHaveAttribute('aria-label', 'Get up');
    await expect
      .poll(() => page.evaluate(() => ['puppet-hands', 'thrown-shadow'].map((name) => window.__someMore!.three!.scene.getObjectByName(name)?.visible)), { timeout: 15_000 })
      .toEqual([false, false]);
    // They can walk off, which is what those keys are for.
    const from = await page.evaluate(() => ({ ...window.__someMore!.player!.position }));
    await page.keyboard.down('w');
    await expect.poll(() => page.evaluate(({ x, z }) => Math.hypot(window.__someMore!.player!.position.x - x, window.__someMore!.player!.position.z - z), from), { timeout: 15_000 }).toBeGreaterThan(0.5);
    await page.keyboard.up('w');
  });

  test('are not to be had by day', async ({ page }) => {
    await openWorld(page, 'camp-night', 'lantern_mesa');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await expect(page.getByTestId('act-shadow')).toHaveCount(1, { timeout: 15_000 });
    await page.keyboard.press('h');
    await waitForWorld(page, "r.shadowPlay.being === 'hand'", 'a hand up', 10_000);
    await page.evaluate((noon) => {
      Object.assign(window.__someMore!.store.state.ritual.stargazing, { epochMs: noon, elapsed: 0, secondsUntilSkyRefresh: 0 });
    }, Date.parse('2026-12-21T16:52:30Z'));
    await waitForWorld(page, 'r.shadowPlay.being === null', 'nothing to see it by', 15_000);
    await expect(page.getByTestId('subtitle')).toContainText('not the light left', { timeout: 10_000 });
    await expect(page.getByTestId('act-shadow')).toHaveCount(0, { timeout: 15_000 });
    await page.keyboard.press('h');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.shadowPlay!.being)).toBeNull();
  });
});

test.describe('the register tin', () => {
  test('is read back to 1957 by keys, signed, and as they left it the next time', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'meltwater_cirque');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 });
    const guidance = page.getByTestId('guidance');
    const seen = page.getByTestId('seen');
    const notice = page.getByTestId('notice');
    const reach = page.getByTestId('reach');
    const book = page.getByTestId('open-book');
    const register = () =>
      page.evaluate(() => {
        const { register } = window.__someMore!.store.state.ritual;
        return { page: register!.page, of: register!.entries.length, marks: register!.entries.flatMap((one) => (one.from === 'you' ? [[...one.marks].join()] : [])) };
      });
    const isOut = (): Promise<boolean | undefined> => page.evaluate(() => window.__someMore!.three!.scene.getObjectByName('open-register')?.visible);

    // What it is, and then it is something to do.
    await besideTheTin(page);
    await expect(reach).toHaveAttribute('aria-label', 'Look at the cache under the capstone', { timeout: 15_000 });
    await page.keyboard.press('e');
    await expect(notice).toContainText('There is a pencil in it, and a book to sign.', { timeout: 10_000 });
    await expect(reach).toHaveAttribute('aria-label', 'Take out the book', { timeout: 10_000 });
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.register.page !== null', 'the book out', 10_000);
    // The book is in front of them, so that it came out is only said to somebody who cannot see it.
    await expect(seen).toContainText('the lid comes off with a squeak', { timeout: 10_000 });
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.moveTarget), { message: 'sitting down with it', timeout: 30_000 }).toBeNull();
    await expect.poll(isOut, { message: 'in the picture', timeout: 15_000 }).toBe(true);
    await waitForCameraStill(page);
    await expect(reach).toHaveAttribute('aria-label', 'Put it back in the tin');
    await expect(guidance).toContainText('A D turn the pages');
    const [paper] = await lightOnThePaper(page, [[54, 90]]);
    expect(paper, 'there is firelight on it, and it is paper').toBeGreaterThan(90);
    await capture(page, 'act-23-register');

    // Back through all of it. Those keys walk, everywhere else.
    const sat = await page.evaluate(() => ({ ...window.__someMore!.player!.position }));
    await page.keyboard.press('a');
    await expect(book).toContainText('Something went, high up', { timeout: 10_000 });
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('a');
      // Long enough to see what is on it.
      await page.waitForTimeout(350);
    }
    await expect(book).toContainText('1957. Five of us and one rope', { timeout: 10_000 });
    const { x, z } = await page.evaluate(() => window.__someMore!.player!.position);
    expect(Math.hypot(x - sat.x, z - sat.z), 'and they have not gone anywhere').toBeLessThan(0.05);
    // Somebody has been drawing the same thing in it for fifty-seven years.
    await waitForWorld(page, "r.discoveryEvents.some((one) => one.kind === 'discovered' && one.secretId === 'mc_register_tin')", 'who that is', 15_000);
    await expect(notice).toContainText('Every few years, just initials and a drawing of the headwall.', { timeout: 10_000 });
    expect(await notice.textContent(), 'a line at a time').not.toContain('better');
    await expect(notice).toContainText('It gets a little better each time.', { timeout: 15_000 });

    // And the last of it is a clean one.
    await page.keyboard.press('h');
    await expect(book).toContainText('A clean page', { timeout: 10_000 });
    await expect(guidance).toContainText('hold H draw');
    const [facing, { of }] = [await page.evaluate(() => window.__someMore!.player!.facing), await register()];
    await page.keyboard.down('h');
    await page.keyboard.down('ArrowRight');
    await waitForWorld(page, 'r.register.pencil && r.register.pencil.x > 50', 'a line across it', 15_000);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('h');
    await expect(seen).toContainText('you put down the day, and the sky', { timeout: 10_000 });
    expect(await page.evaluate(() => window.__someMore!.player!.facing), 'and their head is where it was').toBeCloseTo(facing, 3);
    expect((await register()).of).toBe(of + 1);
    await expect(guidance, 'and that is all anybody has to be told').toHaveText('');
    await expect(book).toContainText('In your own hand');
    await expect
      .poll(async () => {
        const [on, over] = await lightOnThePaper(page, [[30, BEGINS[1]], [30, BEGINS[1] - 7]]);
        return over! - on!;
      }, { message: 'a pencil line', timeout: 15_000 })
      .toBeGreaterThan(40);
    await capture(page, 'act-24-register-signed');

    // Back where it was, and nobody else is to know.
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.register.page === null', 'the book in the tin', 10_000);
    await expect(seen).toContainText('you put it back', { timeout: 10_000 });
    await expect.poll(isOut, { timeout: 15_000 }).toBe(false);
    await page.keyboard.down('w');
    await expect.poll(() => page.evaluate(({ x, z }) => Math.hypot(window.__someMore!.player!.position.x - x, window.__someMore!.player!.position.z - z), sat), { timeout: 15_000 }).toBeGreaterThan(0.5);
    await page.keyboard.up('w');

    const { marks } = await register();
    expect(marks).toHaveLength(1);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    expect((await register()).marks, 'and it is in there still').toEqual(marks);
  });
});

test.describe('the wall of the fold', () => {
  test('is gone along by keys, with an ear to it, until one of them whistles', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'foxglove_fells');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 3 });
    const guidance = page.getByTestId('guidance');
    const subtitle = page.getByTestId('subtitle');
    const reach = page.getByTestId('reach');
    const wall = () =>
      page.evaluate(() => {
        const { ear, gap, covered, wall } = window.__someMore!.store.state.ritual.listening!;
        const { camera, scene } = window.__someMore!.three!;
        const { along, up } = wall.gaps[wall.whistler]!;
        return { ear: ear && { ...ear }, gap, covered, whistler: { gap: wall.whistler, along, up }, eye: camera.position.toArray(), tilt: camera.rotation.z, hand: scene.getObjectByName('listening-hand')?.visible };
      });

    // What it is, from beside it as well as from the way in, and then it is something to do.
    await besideTheFold(page);
    await expect(reach).toHaveAttribute('aria-label', 'Look at the sheepfold', { timeout: 15_000 });
    await page.keyboard.press('e');
    await expect(page.getByTestId('notice')).toContainText('There is a date over the gap', { timeout: 10_000 });
    await expect(reach).toHaveAttribute('aria-label', 'Put your ear to the wall', { timeout: 10_000 });
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.listening.ear !== null', 'an ear to it', 10_000);
    await expect(page.getByTestId('seen')).toContainText('you put your ear to the wall', { timeout: 10_000 });
    await expect(reach).toHaveAttribute('aria-label', 'Straighten up');
    await expect(guidance).toContainText('arrows along the wall, or up');
    await waitForWorld(page, 'r.listening.there && r.listeningEvents.some((one) => one.kind === "heard")', 'right up to it, and something to hear', 30_000);
    await expect(subtitle).toContainText(/hum|high|low/, { timeout: 10_000 });
    await waitForCameraStill(page);
    const [begin, stood] = [await wall(), await page.evaluate(() => ({ ...window.__someMore!.player!.position }))];
    await capture(page, 'act-25-listening');

    // Along it. Everywhere else those turn their head.
    await page.keyboard.down('ArrowLeft');
    await waitForWorld(page, 'r.listening.ear.along < 1.45', 'most of the way along it', 20_000);
    await page.keyboard.up('ArrowLeft');
    await expect(guidance).toContainText('hold H a finger over the gap', { timeout: 10_000 });
    await expect(subtitle).toContainText('And a whistle, further along', { timeout: 10_000 });
    const { x, z } = await page.evaluate(() => window.__someMore!.player!.position);
    expect(Math.hypot(x - stood.x, z - stood.z), 'and their feet went with it').toBeGreaterThan(0.6);
    const on = await wall();
    expect(Math.hypot(on.eye[0]! - begin.eye[0]!, on.eye[2]! - begin.eye[2]!)).toBeGreaterThan(0.6);

    // And to that one, by ear as it were: along, and then up or down, until it is the nearest of them.
    await expect(async () => {
      const { ear, whistler, gap } = await wall();
      if (gap !== whistler.gap) {
        const [along, up] = [whistler.along - ear!.along, whistler.up - ear!.up];
        const key = Math.abs(along) > 0.06 ? (along < 0 ? 'ArrowLeft' : 'ArrowRight') : up > 0 ? 'ArrowUp' : 'ArrowDown';
        await page.keyboard.down(key);
        await page.waitForTimeout(Math.min(900, Math.max(60, (Math.abs(key === 'ArrowUp' || key === 'ArrowDown' ? up / 0.28 : along / 0.4) - 0.05) * 1000)));
        await page.keyboard.up(key);
      }
      expect((await wall()).gap).toBe(whistler.gap);
    }).toPass({ timeout: 40_000, intervals: [100] });
    await waitForWorld(page, "r.listeningEvents.some((one) => one.kind === 'found')", 'the one that whistles', 15_000);
    await expect(subtitle).toContainText('this one whistles', { timeout: 10_000 });
    await waitForWorld(page, "r.traces.some(({ id }) => id === 'whistles-at:the_fold')", 'something to have done', 5_000);

    // A finger over it is a call, and there is something out there that knows it.
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.listening.covered === 1', 'a finger right over it', 10_000);
    await expect(subtitle).toContainText('it goes up, and up, and stops', { timeout: 10_000 });
    expect((await wall()).hand, 'and it is there to be seen').toBe(true);
    await capture(page, 'act-26-whistling');
    await page.keyboard.up('h');
    await expect(guidance, 'and that is all anybody has to be told').toHaveText('');
    await expect(subtitle).toContainText('out on the moor, a curlew answers', { timeout: 15_000 });
    await expect(subtitle).toContainText('and another, from much further off', { timeout: 15_000 });
    await expect.poll(async () => (await wall()).hand, { timeout: 15_000 }).toBe(false);

    // Walking off is straightening up.
    await page.keyboard.down('s');
    await waitForWorld(page, 'r.listening.ear === null', 'on their feet again', 10_000);
    await page.keyboard.up('s');
    await expect(reach).toHaveAttribute('aria-label', 'Put your ear to the wall', { timeout: 15_000 });
    await expect.poll(async () => Math.abs((await wall()).eye[1]! - stood.y), { message: 'their eyes are where eyes are', timeout: 15_000 }).toBeGreaterThan(1.3);
  });
});

test.describe('a blade of grass', () => {
  test('is picked, blown on and pulled tighter by keys until there is a note in it, and somebody comes to see what that was', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'sweetgrass_coulee');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 1 });
    const guidance = page.getByTestId('guidance');
    const subtitle = page.getByTestId('subtitle');
    const button = page.getByTestId('act-whistle');
    await expect(button, 'it is all trodden down by the fire').toHaveCount(0);
    await page.evaluate((late) => {
      const { player, store } = window.__someMore!;
      Object.assign(player!.position, { x: 5, z: 2 });
      Object.assign(player!, { facing: 0.4, pitch: -0.1, moveTarget: null });
      // The small hours, which is when there is anybody about to hear it.
      Object.assign(store.state.ritual.stargazing, { epochMs: late, elapsed: 0, secondsUntilSkyRefresh: 0 });
    }, Date.parse('2026-12-22T04:52:30Z'));
    await waitForWorld(page, "r.window === 'deep-night'", 'the small hours', 15_000);
    const grass = () =>
      page.evaluate(() => {
        const { player, three, store } = window.__someMore!;
        const { can, tries, tight, idleS } = store.state.ritual.whistle!;
        return { can, tries, tight, idleS, hands: three!.scene.getObjectByName('whistling-hands')?.visible, facing: player!.facing, pitch: player!.pitch };
      });

    await expect(button).toHaveAttribute('aria-label', 'Pick a blade of grass', { timeout: 15_000 });
    await expect(guidance).toContainText('pick a blade of grass');
    const before = await grass();
    expect(before.hands).toBe(false);
    await page.keyboard.press('h');
    await waitForWorld(page, 'r.whistle.idleS !== null', 'one between their thumbs', 10_000);
    await expect(page.getByTestId('seen')).toContainText('you pick a broad one', { timeout: 10_000 });
    await expect(button).toHaveAttribute('aria-label', 'Blow on it');
    // And how, by the key that they have shown they would rather.
    await expect(guidance).toContainText('hold H blow on it');
    await expect.poll(async () => (await grass()).hands, { timeout: 10_000 }).toBe(true);

    // As it comes, it is nowhere near tight enough, and it says so.
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.whistle.blownS > 0.8', 'a breath of it', 15_000);
    await expect(guidance).toContainText(/up tighter.*down slacker/);
    await page.keyboard.up('h');
    await expect(subtitle).toContainText('it flaps. Too slack', { timeout: 10_000 });

    // Tighter, or slacker if that was too much, and another go at it. Nobody needs more than six.
    for (let go = 0; go < 7 && !(await grass()).can; go++) {
      const { tries } = await grass();
      await page.keyboard.down('h');
      await waitForWorld(page, 'r.whistle.blownS !== null || r.whistle.can', 'a breath', 15_000);
      const off = 0.64 - (await grass()).tight;
      if (Math.abs(off) > 0.05) {
        const key = off > 0 ? 'ArrowUp' : 'ArrowDown';
        await page.keyboard.down(key);
        await page.waitForTimeout((Math.abs(off) / 0.42) * 1000);
        await page.keyboard.up(key);
      }
      await waitForWorld(page, `r.whistle.can || r.whistle.slipped || r.whistle.blownS === null || r.whistle.blownS > 2.4`, 'something coming of it', 20_000);
      await page.keyboard.up('h');
      await waitForWorld(page, `r.whistle.can || r.whistle.tries > ${tries}`, 'the end of that breath', 15_000);
    }
    await waitForWorld(page, "r.whistleEvents.some((one) => one.kind === 'learned')", 'the knack of it', 5_000);
    expect((await grass()).tries, 'nobody has it before the third').toBeGreaterThanOrEqual(2);
    await expect(subtitle).toContainText(/there it is|a cow answers/, { timeout: 10_000 });
    await expect(guidance, 'and there is nothing more to be told about it').toHaveText('', { timeout: 10_000 });
    await waitForWorld(page, "r.traces.some(({ id }) => id === 'learned:grass-whistle')", 'something to have done', 5_000);
    // It is the blade that those pulled, and not their head.
    const now = await grass();
    expect(Math.abs(now.pitch - before.pitch)).toBeLessThan(0.02);
    expect(Math.abs(now.facing - before.facing)).toBeLessThan(0.02);

    // Every time, from then on. A cow has something to say about that, and there is somebody else who has not said anything.
    const blow = async (): Promise<void> => {
      await page.keyboard.down('h');
      await waitForWorld(page, 'r.whistle.spokenS > 2.2', 'a good long one', 20_000);
      await page.keyboard.up('h');
      await waitForWorld(page, 'r.whistle.blownS === null', 'the end of it', 10_000);
    };
    await page.keyboard.down('h');
    await waitForWorld(page, 'r.whistle.spokenS > 0.8', 'a note', 15_000);
    await capture(page, 'act-27-whistling');
    await page.keyboard.up('h');
    await waitForWorld(page, "r.whistleEvents.some((one) => one.kind === 'answered')", 'the cow', 20_000);
    for (let i = 0; i < 5 && !(await page.evaluate(() => window.__someMore!.store.state.ritual.wildlife.animals.some(({ species }) => species.id === 'coyote'))); i++) await blow();
    await waitForWorld(page, "r.whistleEvents.some((one) => one.kind === 'came')", 'two eyes', 60_000);
    await expect(subtitle).toContainText('past the firelight, two eyes', { timeout: 10_000 });
    const coyote = await page.evaluate(() => {
      const { player, store } = window.__someMore!;
      const { position } = store.state.ritual.wildlife.animals.find(({ species }) => species.id === 'coyote')!;
      return { off: Math.hypot(position.x - player!.position.x, position.z - player!.position.z), round: Math.atan2(position.z - player!.position.z, position.x - player!.position.x) - player!.facing };
    });
    expect(coyote.off, 'it never comes near').toBeGreaterThan(34);
    expect(Math.abs(coyote.round), 'and there is no need to look round for it').toBeLessThan(0.6);
    await capture(page, 'act-28-two-eyes');

    // Forever, it says.
    await expect.poll(async () => (await grass()).hands, { message: 'their hands go down by themselves', timeout: 40_000 }).toBe(false);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    expect((await grass()).can).toBe(true);
  });
});

test.describe('a rail to balance on', () => {
  test('is got up on and gone along by keys for as far as they can, and there is somewhere at either end of it to have got to', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'copperline_halt');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await holdWeather(page, 'clear', { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 1 });
    await waitForCameraStill(page);
    const guidance = page.getByTestId('guidance');
    const subtitle = page.getByTestId('subtitle');
    const notice = page.getByTestId('notice');
    const reach = page.getByTestId('reach');
    const keys: Balancer = {
      on: (going) => (going ? page.keyboard.down('w') : Promise.all(['w', 'a', 'd'].map((key) => page.keyboard.up(key))).then(() => undefined)),
      weight: async (way) => {
        if (way >= 0) await page.keyboard.up('a');
        if (way <= 0) await page.keyboard.up('d');
        if (way !== 0) await page.keyboard.down(way > 0 ? 'd' : 'a');
      },
    };
    const player = () => page.evaluate(() => {
      const { position: { x, y, z }, facing, pitch, seated, speed } = window.__someMore!.player!;
      return { x, y, z, facing, pitch, seated, speed };
    });

    // Up on it, which is a foot higher, and looking along it.
    // Just past the end of the platform, which is as high as a rail is.
    await onTheLine(page, 27, 1.15, 'out');
    await expect(reach).toHaveAttribute('aria-label', 'Step up on the rail', { timeout: 15_000 });
    await waitForCameraStill(page);
    const beside = await player();
    expect((await onTheRail(page)).arms).toBe(false);
    await page.keyboard.press('e');
    await waitForWorld(page, 'r.rail.on !== null && r.rail.up === 1', 'both feet on it', 15_000);
    await expect(reach).toHaveAttribute('aria-label', 'Step off');
    await expect(guidance).toContainText('W walk on, A D lean, stop steady');
    await expect.poll(async () => (await onTheRail(page)).arms, { message: 'both arms out', timeout: 10_000 }).toBe(true);
    await expect(notice).toContainText('See how far you get along it.', { timeout: 10_000 });
    expect((await player()).y - beside.y).toBeGreaterThan(0.12);
    // Looking about up there turns their head. It takes them nowhere.
    const stood = await player();
    await page.keyboard.press('ArrowRight', { delay: 250 });
    await page.waitForTimeout(300);
    const looked = await player();
    expect(looked.facing).toBeGreaterThan(stood.facing + 0.05);
    expect(Math.hypot(looked.x - stood.x, looked.z - stood.z)).toBeLessThan(0.02);

    // A rail and a bit, however many goes that is. Anybody can.
    const RAIL = 11.89;
    let far = 0;
    for (let go = 0; go < 8 && far < RAIL * 1.15; go++) {
      if (!(await onTheRail(page)).up) {
        await waitForWorld(page, 'r.rail.on === null', 'down off it', 15_000);
        await onTheLine(page, 27, 1.15, 'out');
        await expect(reach).toHaveAttribute('aria-label', 'Step up on the rail', { timeout: 15_000 });
        await page.keyboard.press('e');
        await waitForWorld(page, 'r.rail.on !== null && r.rail.up === 1', 'up on it again', 15_000);
      }
      far = (await walkIt(page, keys, RAIL * 1.15)).farM;
      if (go === 0) await capture(page, 'act-29-on-a-rail');
    }
    expect(far, 'metres of it').toBeGreaterThan(RAIL);
    expect((await onTheRail(page)).joints, 'and one of them was a joint').toBeGreaterThan(0);

    // All they do now is go on, and that is only ever going to end one way.
    await page.keyboard.down('w');
    await waitForWorld(page, "r.rail.on === null && r.railEvents.some((one) => one.kind === 'off' && one.fell)", 'off it', 60_000);
    await page.keyboard.up('w');
    await expect(page.getByTestId('seen')).toContainText('both feet in the gravel', { timeout: 10_000 });
    await expect(notice).toContainText(/ rail/, { timeout: 10_000 });
    expect(await notice.textContent(), 'how far is nobody’s but theirs, and is in rails').not.toMatch(/\d|metre/);
    await waitForWorld(page, "r.traces.some(({ id }) => id === 'walked-a-rail')", 'something to have done', 5_000);
    await expect.poll(async () => (await onTheRail(page)).arms, { timeout: 10_000 }).toBe(false);

    // Out at the far end, on foot, there is the gantry. And the way home is one key.
    await onTheLine(page, 379, 0.2, 'out', 0.45);
    await page.keyboard.down('w');
    await waitForWorld(page, "r.railEvents.some((one) => one.kind === 'reached')", 'the end of it', 30_000);
    await page.keyboard.up('w');
    await expect(notice).toContainText('The gantry, from underneath.', { timeout: 15_000 });
    await expect(guidance).toContainText('B back to the fire', { timeout: 10_000 });
    await waitForCameraStill(page);
    await capture(page, 'act-30-the-gantry');
    const out = await player();
    await page.keyboard.press('b');
    await expect.poll(async () => (await player()).speed, { message: 'striding out', timeout: 20_000 }).toBeGreaterThan(1.8);
    await expect.poll(async () => { const { x, z } = await player(); return Math.hypot(out.x, out.z) - Math.hypot(x, z); }, { message: 'metres nearer to it', timeout: 40_000 }).toBeGreaterThan(5);
    // It is a long way, and any key is enough to have had enough of it.
    // Down and up again between one picture and the next, as it is for anybody whose pictures take their time.
    await page.evaluate(() => {
      for (const kind of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(kind, { key: 's', bubbles: true }));
    });
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.moveTarget)).toBeNull();

    // The other way there is a chair, and it is for sitting in.
    await onTheLine(page, -399.3, 0.1, 'back');
    await expect(notice).toContainText('The rails stop. No buffer, and no sign.', { timeout: 15_000 });
    await expect(reach).toHaveAttribute('aria-label', 'Sit down', { timeout: 10_000 });
    await page.keyboard.press('e');
    await expect.poll(async () => (await player()).seated, { timeout: 10_000 }).toBe(true);
    await expect(reach).toHaveAttribute('aria-label', 'Stand up');
    await waitForCameraStill(page);
    await capture(page, 'act-31-the-chair');
    await page.keyboard.press('c');
    await waitForWorld(page, "r.stargazing.posture === 'reclined'", 'head back', 10_000);
    await expect(notice, 'there is no platform out here to be lying on').not.toContainText('platform');
    // However they are, setting off gets them up.
    const sat = await player();
    await page.keyboard.down('w');
    await waitForWorld(page, "r.stargazing.posture !== 'reclined' && !r.seat.seated", 'on their feet', 10_000);
    await page.waitForTimeout(700);
    await page.keyboard.up('w');
    const up = await player();
    expect(up.seated).toBe(false);
    expect(Math.hypot(up.x - sat.x, up.z - sat.z)).toBeGreaterThan(0.1);
    await waitForWorld(page, "['line:out', 'line:back'].every((id) => r.traces.some((one) => one.id === id))", 'both ends of it', 5_000);
  });

  test('is not to be had at a campsite with no line, and somebody sitting by any fire gets up by setting off', async ({ page }) => {
    // The keys that walk did nothing for anybody who was sitting down, and the line of help went on saying that they walk.
    await openWorld(page, 'camp-night', 'pine_hollow');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await waitForCameraStill(page);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.rail)).toBeNull();
    const where = () => page.evaluate(() => ({ seated: window.__someMore!.player!.seated, lies: window.__someMore!.store.state.ritual.stargazing.posture, x: window.__someMore!.player!.position.x, z: window.__someMore!.player!.position.z }));
    for (const lying of [false, true]) {
      if (lying) await page.keyboard.press('c');
      else await act(page, 'sit');
      await expect.poll(async () => (await where()).seated, { timeout: 15_000 }).toBe(true);
      expect((await where()).lies === 'reclined').toBe(lying);
      const from = await where();
      await page.keyboard.down('s');
      await expect.poll(async () => { const { x, z } = await where(); return Math.hypot(x - from.x, z - from.z); }, { message: 'metres from where they sat', timeout: 20_000 }).toBeGreaterThan(0.4);
      await page.keyboard.up('s');
      const now = await where();
      expect(now.seated).toBe(false);
      expect(now.lies).not.toBe('reclined');
    }
  });
});

test.describe('the woods answer', () => {
  test('a heap of wood goes down as it is carried off', async ({ page }) => {
    // It stayed as it was, to the last stick, however much of it you had in your arms.
    await openWorld(page, 'activities', 'pine_hollow');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await waitForCameraStill(page);
    // The last of them, which has none of the others lying beside it.
    const patch = await page.evaluate(() => {
      const { patches } = window.__someMore!.store.state.ritual.gathering;
      return patches.filter(({ grade }) => grade === 'kindling').at(-1)!.id;
    });
    expect(await standBeside(page, patch)).toBe(true);
    // A lot of wood is one thing to draw, with every piece of it in that.
    const lying = (): Promise<number> =>
      page.evaluate((id) => {
        const lot = window.__someMore!.three!.scene.getObjectByName(id) as unknown as { geometry: { getAttribute(name: string): { count: number } } } | undefined;
        return lot?.geometry.getAttribute('position').count ?? 0;
      }, patch);
    const before = await lying();
    expect(before, 'corners in the lot before any of it is taken').toBeGreaterThan(0);
    const reach = page.getByTestId('reach');
    await expect(reach).toHaveAttribute('aria-label', 'Gather kindling');
    for (let i = 0; i < 3; i++) {
      await reach.click();
      await page.waitForTimeout(350);
    }
    await expect.poll(lying).toBeLessThan(before);
  });

  test('rain comes down on whoever is standing in it, and not only on the fire', async ({ page }) => {
    // It fell in a box about the pit. At the trailhead it was a curtain behind you.
    await openWorld(page, 'activities', 'pine_hollow');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await waitForCameraStill(page);
    await holdWeather(page, 'rain', { precipitation: 0.9, fog: 0.3, cloudCover: 1, windSpeed: 1 });
    const out = await page.evaluate((bearing) => {
      const player = window.__someMore!.player!;
      const { landmarks } = window.__someMore!.store.state.ritual as unknown as { landmarks: { x: number; z: number }[] };
      const far = Math.max(24, ...landmarks.map(({ x, z }) => Math.hypot(x, z)));
      player.position.x = Math.cos(bearing) * far;
      player.position.z = Math.sin(bearing) * far;
      player.facing = bearing;
      player.moveTarget = null;
      return far;
    }, TRAIL_BEARING);
    await page.waitForTimeout(3000);
    const falling = await page.evaluate((bearing) => {
      const { scene, camera } = window.__someMore!.three!;
      const rain = scene.getObjectByName('precipitation-rain') as unknown as { visible: boolean; geometry: { attributes: { position: { array: Float32Array } } } };
      const { array } = rain.geometry.attributes.position;
      let near = 0;
      let ahead = 0;
      for (let i = 0; i < array.length; i += 6) {
        const [dx, dz] = [array[i]! - camera.position.x, array[i + 2]! - camera.position.z];
        if (Math.hypot(dx, dz) > 13) continue;
        near += 1;
        if (dx * Math.cos(bearing) + dz * Math.sin(bearing) > 0) ahead += 1;
      }
      return { shown: rain.visible, near: near / (array.length / 6), ahead: ahead / Math.max(1, near) };
    }, TRAIL_BEARING);
    expect(out).toBeGreaterThan(20);
    expect(falling.shown).toBe(true);
    expect(falling.near, 'how much of the rain is anywhere near them').toBeGreaterThan(0.6);
    expect(falling.ahead, 'how much of that is in front of them').toBeGreaterThan(0.35);
  });
});
