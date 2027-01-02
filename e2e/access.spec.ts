import { expect, test } from '@playwright/test';
import { act, advanceUntil, capture, hudBoxes, hudCollisions, outOfReach, readWorld, runMachine, standBeside, waitForWorld } from './helpers.js';
import { openWorld, waitForCameraStill } from './stages.js';

/**
 * §12, driven rather than read.
 *
 * Every other suite here reaches the world through `window.__someMore.actions`
 * — the same functions the interface calls, which is exactly the right way to
 * test the *simulation* and exactly the wrong way to find out whether anybody
 * can reach it. Assembly and the SM-01 had been green in `acceptance` and
 * `visual` since they were built, and neither had a keyboard path at all: the
 * assembly stage is a pointer drag, and the machine's controls are meshes
 * inside a canvas. A test that calls `holdComponent()` cannot see that, in the
 * same way that a test that builds its own `Rng` could not see defect #11.
 *
 * So the rule for this file: **once the ritual reaches a stage under audit,
 * nothing but `page.keyboard` may touch it.** Fast-forwarding the model is
 * still allowed — waiting out fifty seconds of refrigeration is measuring
 * SwiftShader, not accessibility.
 */

const CAMP = '/?camp=camp-access&env=pine_hollow';

async function boot(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(CAMP);
  await page.waitForFunction(() => Boolean(window.__someMore?.three));
  await page.waitForTimeout(1200);
}

/** The parts of the world this suite asserts on. */
function readAssembly(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const r = window.__someMore!.store.state.ritual as unknown as {
      stage: string;
      assembly: {
        heldKind: string | null;
        heldOffset: { x: number; z: number };
        heldRotation: number;
        components: { kind: string; offset: { x: number; z: number }; rotation: number; placed: boolean }[];
      };
      machine: { stage: string; door: number; latch: number; program: string; frost: number };
      onTray: { class: string } | null;
      sandwich: { class: string } | null;
    };
    return {
      stage: r.stage,
      heldKind: r.assembly.heldKind,
      heldOffset: { x: Number(r.assembly.heldOffset.x.toFixed(4)), z: Number(r.assembly.heldOffset.z.toFixed(4)) },
      heldRotation: Number(r.assembly.heldRotation.toFixed(4)),
      placed: r.assembly.components.filter((c) => c.placed).length,
      offsets: r.assembly.components
        .filter((c) => c.placed)
        .map((c) => Number(Math.hypot(c.offset.x, c.offset.z).toFixed(4))),
      machineStage: r.machine.stage,
      machineDoor: Number(r.machine.door.toFixed(3)),
      program: r.machine.program,
      sandwichClass: (r.onTray ?? r.sandwich)?.class ?? null,
    };
  });
}

test.describe('the ritual, on the keyboard alone', () => {
  test('a person who cannot use a pointer can still make a sandwich', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await boot(page);

    // Arriving and roasting already had keyboard paths; they are driven here
    // too, because "the keyboard path exists" has to be true of the whole walk
    // and not of the two stages somebody remembered.
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);

    await act(page, 'rake');
    await advanceUntil(page, 'r.fire.flame < 0.2 && r.fire.emberMass > 0.2', 'ember bed', 900);
    await act(page, 'beginRoasting');
    await waitForWorld(page, "r.stage === 'roasting'", 'roasting');

    // Roast it on the arrow keys, turning as you go, the way the settings
    // screen says you can.
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('ArrowUp');
      for (let turn = 0; turn < 4; turn += 1) await page.keyboard.press('ArrowRight');
      await act(page, 'advanceSeconds', 8);
    }
    /*
     * Both halves of the drag, asserted separately.
     *
     * `rotation` is the one that can be pinned exactly: since `applyRoastPose`
     * runs on the press rather than on the next frame, thirty-two ArrowRight
     * presses are thirty-two quarter-turns whatever the renderer is doing.
     * Browning is a consequence of where the marshmallow ended up in the heat
     * and stays a floor rather than a figure.
     */
    const roasted = await readWorld(page);
    const turned = await page.evaluate(
      () => (window.__someMore!.store.state.ritual as unknown as { roastInput: { rotation: number } }).roastInput.rotation,
    );
    expect(turned, 'the arrow keys did not turn the marshmallow').toBeGreaterThan(6);
    expect(roasted.brown, 'the arrow keys did not move the marshmallow into the heat').toBeGreaterThan(0.15);

    await act(page, 'finishRoasting');
    await waitForWorld(page, "r.stage === 'assembling'", 'assembling');

    // --- Assembly, keyboard only -----------------------------------------
    // Four components. Each one is picked up, shifted somewhere deliberate,
    // turned, and set down — which is the whole of §4.3 and is not a "Build"
    // button (§1.3).
    const nudges: readonly (readonly [string, number])[] = [
      ['ArrowRight', 2],
      ['ArrowUp', 3],
      ['ArrowLeft', 2],
      ['ArrowDown', 1],
    ];
    for (let piece = 0; piece < 4; piece += 1) {
      await page.keyboard.press('Enter');
      const held = await readAssembly(page);
      expect(held.heldKind, `piece ${piece} did not come off the plate`).not.toBeNull();

      const [key, times] = nudges[piece]!;
      for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
      await page.keyboard.press(piece % 2 === 0 ? ']' : '[');
      const moved = await readAssembly(page);
      expect(Math.hypot(moved.heldOffset.x, moved.heldOffset.z)).toBeGreaterThan(0);
      expect(Math.abs(moved.heldRotation)).toBeGreaterThan(0);

      await page.keyboard.press('Enter');
      await page.waitForTimeout(250);
      expect((await readAssembly(page)).placed).toBe(piece + 1);
    }
    await capture(page, 'a11y-01-assembled-on-the-keyboard');

    // Placement genuinely mattered: the stack is not four pieces stacked
    // perfectly on top of each other, it is handmade.
    const stacked = await readAssembly(page);
    expect(Math.max(...stacked.offsets)).toBeGreaterThan(0);

    await advanceUntil(page, "r.stage === 'machine'", 'machine');
    await advanceUntil(page, 'r.machine.door > 0.9', 'door open');

    // --- The SM-01, keyboard only ----------------------------------------
    // One key per control. Twelve stages, still twelve stages.
    await page.keyboard.press('l');
    await page.keyboard.press('d');
    await advanceUntil(page, "r.machine.stage === 'door-closed'", 'door closed');
    await page.keyboard.press('x');
    await page.keyboard.press('3');
    expect((await readAssembly(page)).program).toBe('deep-freeze');
    await page.keyboard.press('2');
    expect((await readAssembly(page)).program).toBe('standard');
    await page.keyboard.press('Enter');
    await capture(page, 'a11y-02-machine-armed-on-the-keyboard');
    await page.keyboard.press('p');

    await advanceUntil(page, "r.machine.stage === 'processing'", 'processing');
    await advanceUntil(page, "r.machine.stage === 'freezing'", 'freezing');
    await advanceUntil(page, "r.machine.stage === 'complete'", 'complete');
    await page.keyboard.press('x');
    await page.keyboard.press('d');
    await waitForWorld(page, "r.stage === 'reveal'", 'reveal');

    // Taking it off the tray is already a real button, so it is reached the
    // way a keyboard reaches a button.
    await page.getByRole('button', { name: 'Take it' }).focus();
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'eating'", 'eating');
    await capture(page, 'a11y-03-reveal-on-the-keyboard');

    const finished = await readAssembly(page);
    expect(finished.sandwichClass).not.toBeNull();
    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('turning your head without a pointer', () => {
  /*
   * `player.facing` moves in exactly two ways: a pointer look delta, and
   * walking toward a tapped point. Both are pointer input. So a keyboard
   * player could cross the campsite and never change which way they were
   * facing — and everything §5.2 offers is aimed: the sky, the torch, the
   * water you fish in, the animal at the treeline.
   */
  test('the arrow keys look, and WASD does not', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    /*
     * And then wait for the picture to be moving again.
     *
     * This test used to hold each key for a fixed number of milliseconds and
     * failed intermittently for most of the branch's life -- once in a
     * 46-minute full run, once in a project run, one in twelve in isolation --
     * with the heading frozen to four decimal places. The event trail was
     * clean every time: no blur, no focus change, every keydown landing on the
     * body unprevented and reaching the handler. What was missing was frames.
     * Counted during the 700 ms hold, the page drew between none and five of
     * them, with single gaps of up to 2.5 seconds, in the seconds after the
     * arrival: under SwiftShader that is when the materials the at-fire scene
     * shows for the first time are being compiled. A look key is a *rate*
     * that the frame loop integrates, so a key held across zero frames turns
     * nobody. Every run that drew one frame or fewer froze; every run that
     * drew two or more moved.
     *
     * So the hold is measured in frames the page actually drew, not in wall
     * time, and the test waits for the camera to be still -- which it can
     * only report once frames are flowing -- before it starts. What it asserts
     * is unchanged: a held key turns the player, and letting go stops it.
     */
    await waitForCameraStill(page);

    const pose = () =>
      page.evaluate(() => {
        const p = window.__someMore!.player!;
        return { facing: Number(p.facing.toFixed(4)), pitch: Number(p.pitch.toFixed(4)) };
      });

    /** Wait for the page to draw this many frames, however long that takes. */
    const frames = (count: number): Promise<void> =>
      page.evaluate(
        (n) =>
          new Promise<void>((resolve) => {
            let left = n;
            const tick = (): void => {
              left -= 1;
              if (left <= 0) resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
        count,
      );

    /** Hold a key across a number of drawn frames. */
    const hold = async (key: string, count: number): Promise<void> => {
      await page.keyboard.down(key);
      await frames(count);
      await page.keyboard.up(key);
    };

    const before = await pose();

    await hold('ArrowRight', 12);
    const turned = await pose();
    expect(turned.facing, 'holding a look key did not turn the player').not.toBeCloseTo(before.facing, 2);

    // And it stops when the key does, rather than turning forever.
    await frames(12);
    expect((await pose()).facing).toBeCloseTo(turned.facing, 4);

    await hold('ArrowUp', 10);
    const raised = await pose();
    expect(raised.pitch, 'holding a look key did not raise the view').toBeGreaterThan(turned.pitch);

    // Walking is still walking: WASD moves without steering.
    const walkFrom = await pose();
    await hold('w', 10);
    expect((await pose()).facing).toBeCloseTo(walkFrom.facing, 4);
  });
});

/**
 * Somebody who has asked for less to move (§12).
 *
 * The bob of the walk went long ago, and the sway and the shake. What was left
 * was most of it: they were run in along the trail at twice everybody else's
 * pace, and then picked up, turned and set down in front of each thing after
 * the last. They blink now. So every picture is looked at here, and wherever
 * the camera has gone from one to the next by itself, both of them are black.
 */
test.describe('with less to move', () => {
  type Page = import('@playwright/test').Page;
  /** From now on: where the camera is in every picture, and how far shut their eyes are. */
  async function film(page: Page): Promise<void> {
    await page.evaluate(() => {
      const kept: number[][] = [];
      Object.assign(window, { __film: kept });
      const { camera } = window.__someMore!.three as unknown as {
        camera: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number }; fov: number };
      };
      const look = (): void => {
        const { position: p, quaternion: q, fov } = camera;
        const shut = Number(document.documentElement.style.getPropertyValue('--motion-blink')) || 0;
        kept.push([p.x, p.y, p.z, q.x, q.y, q.z, q.w, fov, shut]);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  }
  /** How far it has gone since last asked: in metres and degrees while they could see it, in the dark, and how often they blinked. */
  async function went(page: Page): Promise<{ metres: number; degrees: number; dark: number; blinks: number }> {
    const kept = await page.evaluate(() => {
      const { __film } = window as unknown as { __film: number[][] };
      return [...__film.splice(0, __film.length - 1), ...__film];
    });
    const gone = { metres: 0, degrees: 0, dark: 0, blinks: 0 };
    kept.slice(1).forEach((now, i) => {
      const was = kept[i]!;
      const metres = Math.hypot(now[0]! - was[0]!, now[1]! - was[1]!, now[2]! - was[2]!);
      const same = Math.abs(now[3]! * was[3]! + now[4]! * was[4]! + now[5]! * was[5]! + now[6]! * was[6]!);
      const degrees = (Math.acos(Math.min(1, same)) * 360) / Math.PI;
      if (now[8] === 1 && was[8] !== 1) gone.blinks += 1;
      if (now[8] === 1 && was[8] === 1) gone.dark += metres;
      else {
        gone.metres += metres;
        gone.degrees += degrees + Math.abs(now[7]! - was[7]!);
      }
    });
    return gone;
  }
  /** Once they have blinked, and can see again. */
  async function blinked(page: Page): Promise<Awaited<ReturnType<typeof went>>> {
    await page.waitForFunction(() => (window as unknown as { __film: number[][] }).__film.some((one) => one[8] === 1), undefined, { timeout: 20_000 });
    await waitForCameraStill(page);
    return went(page);
  }

  test('nobody is carried or turned while they can see it, from the trail to the last bite', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await film(page);
    const steps: Record<string, Awaited<ReturnType<typeof went>>> = {};

    // In along the trail, which everybody else walks: three places to stand and look, one after another.
    await page.locator('canvas').click({ position: { x: 512, y: 380 } });
    await waitForWorld(page, "r.stage === 'at-fire'", 'by the fire', 30_000);
    steps['in along the trail'] = await blinked(page);
    expect(steps['in along the trail'].blinks).toBe(3);
    expect(steps['in along the trail'].dark, 'and that is the whole length of it').toBeGreaterThan(6);

    await act(page, 'rake');
    await advanceUntil(page, 'r.fire.flame < 0.2 && r.fire.emberMass > 0.45 && r.fire.emberTemp > 540', 'a bed', 900);
    await went(page);
    await act(page, 'beginRoasting');
    steps['down to the coals'] = await blinked(page);
    await act(page, 'finishRoasting');
    steps['over to the stump'] = await blinked(page);
    for (let i = 0; i < 4; i += 1) {
      await act(page, 'holdComponent');
      await act(page, 'placeComponent');
      await page.waitForTimeout(150);
    }
    steps['over to the machine'] = await blinked(page);

    await runMachine(page);
    steps['up to what is in it'] = await blinked(page);
    await act(page, 'advanceSeconds', 2);
    await act(page, 'takeSandwich');
    steps['and round with it'] = await blinked(page);

    // eslint-disable-next-line no-console
    for (const [step, { metres, degrees, dark, blinks }] of Object.entries(steps)) console.log(`  ${step}: ${metres.toFixed(3)} m and ${degrees.toFixed(1)} degrees seen, ${dark.toFixed(2)} m not, ${blinks} blinks`);
    for (const [step, { metres, degrees, dark, blinks }] of Object.entries(steps)) {
      expect(metres, `${step}, they were carried`).toBeLessThan(0.05);
      expect(degrees, `${step}, they were turned`).toBeLessThan(2);
      expect(dark, `${step}, they went nowhere`).toBeGreaterThan(0.3);
      if (step !== 'in along the trail') expect(blinks, `${step}, they blinked once`).toBe(1);
    }

    // What they do themselves they see all of.
    await went(page);
    await page.keyboard.down('s');
    await page.waitForTimeout(900);
    await page.keyboard.up('s');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(600);
    await page.keyboard.up('ArrowRight');
    await waitForCameraStill(page);
    const own = await went(page);
    expect(own.blinks).toBe(0);
    expect(own.metres).toBeGreaterThan(0.3);
    expect(own.degrees).toBeGreaterThan(15);
  });

  test('getting into the soaking box and lying back in it are a blink each, and so is getting out', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWorld(page, 'camp-night', 'ashfall_barrens');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'by the fire', 40_000);
    await waitForCameraStill(page);
    await page.evaluate(() => {
      const { player, store } = window.__someMore!;
      const { x, z, rotation } = store.state.ritual.soak!;
      // In front of the water, and looking across it at the box.
      Object.assign(player!.position, { x: x + Math.cos(rotation) * 0.7, z: z + Math.sin(rotation) * 0.7 });
      Object.assign(player!, { facing: rotation + Math.PI, pitch: -0.4, moveTarget: null });
    });
    await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Look at the soaking box', { timeout: 15_000 });
    await page.keyboard.press('e');
    await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Get in', { timeout: 15_000 });
    await waitForCameraStill(page);
    await film(page);
    await page.waitForTimeout(300);

    for (const [key, does] of [['e', 'getting in'], ['c', 'lying back'], ['c', 'sitting up'], ['e', 'getting out']] as const) {
      await page.keyboard.press(key);
      const { metres, degrees, blinks } = await blinked(page);
      expect(metres, `${does}, they were carried`).toBeLessThan(0.05);
      expect(degrees, `${does}, they were turned`).toBeLessThan(2);
      expect(blinks, does).toBe(1);
      if (does === 'getting in') expect(await page.evaluate(() => window.__someMore!.player!.seated)).toBe(true);
    }
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.climb)).toBeNull();
  });
});

test.describe('one key does one thing', () => {
  const at = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const { position, facing } = window.__someMore!.player!;
      return { x: position.x, z: position.z, facing };
    });

  test('C lies you back, C again gets you up, and then you can walk', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    // Or the walk in ends after they have been moved, and puts them back.
    await waitForCameraStill(page);
    // Anywhere but the log, which has a "Stand up" of its own.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.moveTarget = null;
      player.position.x = 3.2;
      player.position.z = -2.4;
    });
    const seated = () => page.evaluate(() => window.__someMore!.player!.seated);
    await page.keyboard.press('c');
    await expect.poll(seated).toBe(true);
    await page.keyboard.press('c');
    await expect.poll(seated).toBe(false);
    const from = await at(page);
    await page.keyboard.down('w');
    await expect
      .poll(async () => Math.hypot((await at(page)).x - from.x, (await at(page)).z - from.z), { timeout: 20_000 })
      .toBeGreaterThan(0.4);
    await page.keyboard.up('w');
  });

  test('Enter on a button presses the button, once, and leaves the world alone', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    // Or the walk in ends after they have been moved, and puts them back.
    await waitForCameraStill(page);
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.moveTarget = null;
      player.position.x = -1.7;
      player.position.z = 1.9;
      player.facing = Math.atan2(-0.57, 0.46);
    });
    const prompt = page.getByTestId('reach');
    await expect(prompt).toHaveAttribute('aria-label', /torch/i, { timeout: 20_000 });
    const torch = () =>
      page.evaluate(() => {
        const { held, on } = window.__someMore!.store.state.ritual.torch;
        return { held, on };
      });
    await page.keyboard.press('Tab');
    await prompt.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await torch()).held).toBe(true);
    await page.waitForTimeout(300);
    // It comes on in the hand. The second act of the same press switched it off.
    expect(await torch()).toEqual({ held: true, on: true });
  });

  test('moving a cracker with the arrows does not turn your head', async ({ page }) => {
    await boot(page);
    for (const step of ['arrive', 'beginRoasting', 'finishRoasting']) await act(page, step);
    await waitForWorld(page, "r.stage === 'assembling'", 'the stump');
    await waitForCameraStill(page);
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await readAssembly(page)).heldKind).not.toBeNull();
    const [before, was] = [await at(page), await readAssembly(page)];
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight', { delay: 60 });
    await page.waitForTimeout(400);
    expect((await readAssembly(page)).heldOffset).not.toEqual(was.heldOffset);
    expect((await at(page)).facing).toBeCloseTo(before.facing, 3);
  });

  /*
   * The world moving without anybody touching it, which nothing told the
   * screen about: a float that went under was "The line is out." until some
   * other remark came along. Set in the simulation, the way a fish does it.
   */
  test('the screen says so when a float goes under by itself', async ({ page }) => {
    await boot(page);
    await act(page, 'arrive');
    await waitForCameraStill(page);
    // By the water: the rod is put back for anybody who wanders off with it.
    await page.evaluate(() => {
      const { store, player } = window.__someMore!;
      const { bearing, distanceM } = store.state.ritual.water!.shore;
      player!.position.x = Math.cos(bearing) * (distanceM - 1);
      player!.position.z = Math.sin(bearing) * (distanceM - 1);
      player!.moveTarget = null;
    });
    const phase = (to: 'soaking' | 'nibble') =>
      page.evaluate((next) => {
        const { fishing } = window.__someMore!.store.state.ritual;
        fishing.phase = next;
        fishing.nibbleSeconds = 60;
      }, to);
    // Up where it can be read, and not only in the page for whoever has it read to them.
    const onScreen = async (words: RegExp): Promise<boolean> => {
      const line = page.getByTestId('guidance').filter({ hasText: words });
      return (await line.count()) > 0 && ((await line.boundingBox())?.width ?? 0) > 40;
    };
    await phase('soaking');
    await expect.poll(() => onScreen(/watch the float/i), { timeout: 2_000 }).toBe(true);
    await phase('nibble');
    await expect.poll(() => onScreen(/strike/i), { timeout: 2_000 }).toBe(true);
  });
});

/**
 * A page may be heard once somebody has pressed something. Playwright looks into
 * one in a way that counts as that, so in every other suite it could be from the
 * start, and nobody noticed who it was that could not hear it: whoever had only
 * the keys, all evening, and on a phone everybody until they pressed a second
 * time, which is after the way in. So here not a thing is asked of the page
 * before it is pressed: it says for itself when it can be, and when it is heard.
 */
test.describe('the sound', () => {
  for (const how of ['a key', 'a mouse', 'a finger'] as const) {
    test(`is there from the first press of ${how}`, async ({ browser }) => {
      const context = await browser.newContext(how === 'a finger' ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
      const page = await context.newPage();
      await page.addInitScript(() => {
        const Real = window.AudioContext;
        const made: AudioContext[] = [];
        window.AudioContext = class extends Real {
          constructor(...options: ConstructorParameters<typeof AudioContext>) {
            super(...options);
            made.push(this);
          }
        };
        const says = (what: string, until: () => boolean): void => {
          const timer = setInterval(() => {
            if (!until()) return;
            clearInterval(timer);
            // eslint-disable-next-line no-console
            console.log(what);
          }, 100);
        };
        says('there is a campsite', () => Boolean(window.__someMore?.three));
        says('and it can be heard', () => made.some(({ state, currentTime }) => state === 'running' && currentTime > 0.2));
      });
      const said = (what: string, timeout: number) => page.waitForEvent('console', { predicate: (line) => line.text() === what, timeout });
      const isThere = said('there is a campsite', 60_000);
      await page.goto(CAMP);
      await isThere;
      await page.waitForTimeout(1500);

      const isHeard = said('and it can be heard', 20_000);
      if (how === 'a key') await page.keyboard.press('Enter');
      else if (how === 'a mouse') await page.mouse.click(500, 300);
      else await page.touchscreen.tap(195, 420);
      await isHeard;
      // And that was on the way in.
      const { stage, audioReady } = await page.evaluate(() => window.__someMore!.store.state);
      expect({ stage, audioReady }).toEqual({ stage: 'arriving', audioReady: true });
      await context.close();
    });
  }
});

test.describe('what a screen reader is given', () => {
  test('subtitles are announced, not merely drawn', async ({ page }) => {
    await boot(page);
    // The subtitle region is the text channel for anything audible (§12). It
    // is a live region or it reaches nobody who is not watching that corner.
    await page.evaluate(() => window.__someMore!.store.setSubtitle('[a relay clicks twice]'));
    const subtitle = page.getByTestId('subtitle');
    await expect(subtitle).toHaveAttribute('role', 'status');
    await expect(subtitle).toHaveAttribute('aria-live', 'polite');
    await expect(subtitle).toContainText('relay');

    // The guidance line changes without any focus moving, so it needs the
    // same treatment.
    await expect(page.getByTestId('guidance')).toHaveAttribute('aria-live', 'polite');
  });

  test('every overlay names itself and can be shut from the keyboard', async ({ page }) => {
    await boot(page);
    for (const [button, name] of [
      ['Settings', 'Settings'],
      ['Passport', 'Campfire Passport'],
    ] as const) {
      await page.getByRole('button', { name: button }).click();
      await expect(page.getByRole('dialog', { name })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name })).toHaveCount(0);
    }
  });
});

test.describe('the assists a player can actually reach', () => {
  /*
   * Both of these were implemented, persisted and honoured by the input layer,
   * and had no control anywhere — the only way to switch them on was to write
   * them into `localStorage`, which is what the offline suite was doing. An
   * assist nobody can find is not an assist.
   */
  test('simplified gestures and the joystick are on the settings screen', async ({ page }) => {
    await boot(page);
    await page.getByRole('button', { name: 'Settings' }).click();

    const simplified = page.getByRole('checkbox', { name: /Simplified gestures/ });
    const joystick = page.getByRole('checkbox', { name: /Walk with a joystick/ });
    await expect(simplified).toBeVisible();
    await expect(joystick).toBeVisible();

    await simplified.check();
    await joystick.check();
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('some-more/settings/v1') ?? '{}'),
    );
    expect(stored.accessibility.simplifiedGestures).toBe(true);
    expect(stored.accessibility.virtualJoystick).toBe(true);

    // Simplified gestures means the fire is tended by controls rather than by
    // reaching for it, wherever the player happens to be standing. The first
    // click was also the start of the walk in, which takes as long as it takes.
    await page.keyboard.press('Escape');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 60_000);
    await expect(page.getByRole('button', { name: 'Add wood' })).toBeVisible();
  });

  /*
   * A slider reads out its value, not where its knob happens to sit.
   *
   * The default formatter showed `(value - min) / (max - min)`, which is the
   * position on the track — identical to the value for a dial running 0..1, so
   * five of the seven sliders looked right and hid the two that did not. At its
   * own default the panel said **"Text size 16%"**, which is not a text size
   * and is an alarming thing to show somebody who opened this screen because
   * the type was too small; fire brightness read "57%" with the fire at exactly
   * the brightness its author chose.
   */
  test('a slider says what it is set to, not where its knob is', async ({ page }) => {
    await boot(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });

    // Both of these run over a range that does not start at zero, which is the
    // whole reason they were wrong and the 0..1 dials were not.
    for (const label of ['Text size', 'Fire brightness']) {
      const row = dialog.locator('label').filter({ hasText: label }).first();
      await expect(row, `${label} is not on the settings screen`).toBeVisible();
      await expect(row, `${label} does not read as its own default`).toContainText('100%');
    }

    // And a 0..1 dial is unchanged by that: at full it still reads full.
    const dither = dialog.locator('label').filter({ hasText: 'Dithering' }).first();
    await expect(dither).toContainText('100%');
  });

  test('the keys are written down somewhere a player can read them', async ({ page }) => {
    await boot(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    // The keys are pictures of keys. What a reader is given is each one's name.
    for (const [what, keys] of [
      ['SM-01: load, door, latch', ['L', 'D', 'X']],
      ['Build: take it, set it down', ['Enter', 'Space']],
      ['Walk', ['W', 'A', 'S', 'D']],
      ['Look', ['left arrow', 'right arrow', 'up arrow', 'down arrow']],
    ] as const) {
      const row = dialog.getByRole('listitem').filter({ hasText: what });
      await expect(row, `${what} is not written down`).toHaveCount(1);
      for (const key of keys) await expect(row, `${what} does not say which key`).toContainText(key);
    }
  });
});

/*
 * Audit A4. Every overlay named itself and closed on Escape, and not one of
 * them moved focus — nothing in `apps/web/src` called `.focus()` at all. So
 * somebody opening the Passport on a keyboard was not taken to it, and could
 * Tab straight back out into the campsite behind a panel covering the screen.
 * `Scan` and `Terminal` are the sharp cases: a code entry form and a checkout.
 */
/*
 * Audit A5, the half that was left open: the product narrated every *change*
 * and had no way to answer "what is here". A campsite you can only learn about
 * by bumping into things is not a place you can be in.
 */
test.describe('asking what is around you', () => {
  test('answers in prose, in both channels, and differently from somewhere else', async ({
    page,
  }) => {
    await boot(page);
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);

    // Never volunteered. A world that describes itself unprompted is one
    // nobody is standing in.
    await expect(page.getByTestId('survey')).toHaveCount(0);

    await page.keyboard.press('q');
    const survey = page.getByTestId('survey');
    await expect(survey).toHaveCount(1);
    // Asked for, so interrupting whatever else is being read is correct.
    await expect(survey).toHaveAttribute('aria-live', 'assertive');

    const here = (await survey.textContent()) ?? '';
    expect(here.length, 'the survey said nothing').toBeGreaterThan(40);
    // Prose, not a data dump: no raw ids, no metres.
    expect(here, 'an identifier leaked into the survey').not.toMatch(/water-edge|log-seat/);
    expect(here, 'a survey should not read out metres').not.toMatch(/\d+(\.\d+)? ?m\b/);
    expect(here).toMatch(/fire/i);

    // Put it away, walk, and ask again: it is about where you are now.
    await page.keyboard.press('q');
    await expect(survey).toHaveCount(0);
    await page.keyboard.down('w');
    await page.waitForTimeout(2200);
    await page.keyboard.up('w');
    await page.keyboard.press('q');
    await expect(survey).toHaveCount(1);
    const there = (await survey.textContent()) ?? '';
    expect(there, 'the survey is the same wherever you stand').not.toBe(here);
  });

  /*
   * It was a page of prose, two hundred words of it and longer than the window.
   * To somebody who can see, it is a short list now: an arrow, a name and how
   * many paces. An arrow that points where a thing was before they turned their
   * head points at nothing.
   */
  test('is a short list to whoever can see it, and its arrows turn with them', async ({ page }) => {
    await boot(page);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    await waitForCameraStill(page);
    await page.keyboard.press('q');
    await expect(page.getByTestId('survey')).toHaveCount(1);
    const ways = () => page.evaluate(() => window.__someMore!.store.state.ways.map(({ id, name, eighth, paces }) => ({ id, name, eighth, paces })));
    const all = await ways();
    expect(all.length, 'more than anybody reads').toBeLessThanOrEqual(8);
    for (const { name } of all) expect(name.length, name).toBeLessThanOrEqual(34);
    // What has feet of its own goes by itself, and has no number of paces to it.
    const before = all.filter(({ paces }) => paces !== null);
    expect(before.length, 'and there is something here').toBeGreaterThanOrEqual(3);

    // A quarter of the way round, near enough. What was ahead is off to the left of them.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.facing += Math.PI / 2;
    });
    await expect
      .poll(async () => {
        const now = new Map((await ways()).map(({ id, eighth }) => [id, eighth]));
        return before.filter(({ id, eighth }) => now.get(id) === (eighth + 6) % 8).length;
      }, { message: 'arrows that have gone a quarter of the way round', timeout: 10_000 })
      .toBe(before.length);
    // And nobody has it all read out to them again for having looked over their shoulder.
    await expect(page.getByTestId('survey')).toHaveAttribute('aria-live', 'assertive');
  });
});

test.describe('an overlay is a place you are taken to', () => {
  for (const [button, name] of [
    ['Passport', 'Campfire Passport'],
    ['Settings', 'Settings'],
  ] as const) {
    test(`${name} takes focus, keeps it, and gives it back`, async ({ page }) => {
      await boot(page);
      const opener = page.getByRole('button', { name: button });
      await opener.focus();
      await page.keyboard.press('Enter');

      const dialog = page.getByRole('dialog', { name });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');

      const inside = () =>
        dialog.evaluate((el) => el.contains(document.activeElement) && document.activeElement !== document.body);
      expect(await inside(), 'focus was not moved into the dialog').toBe(true);

      // Round the whole cycle and back — more presses than the panel has
      // controls, so a trap that only holds for one lap would fail here.
      for (let i = 0; i < 40; i += 1) await page.keyboard.press('Tab');
      expect(await inside(), 'Tab escaped the dialog').toBe(true);

      // Backwards too, which is the half that is usually forgotten.
      for (let i = 0; i < 8; i += 1) await page.keyboard.press('Shift+Tab');
      expect(await inside(), 'Shift+Tab escaped the dialog').toBe(true);

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      expect(
        await opener.evaluate((el) => el === document.activeElement),
        'focus was not returned to the control that opened it',
      ).toBe(true);
    });
  }
});

/*
 * Audit A5. §3.2 makes the SM-01's colour semantic — amber working, blue
 * transforming, pulsing amber a fault — and `indicatorColor()` was the only
 * place that lived. `displayText()` is drawn as a texture *inside the canvas*,
 * so it was never a second channel. §12: no information through one channel.
 */
test.describe('the machine says what it is doing', () => {
  test('narrates its own state in words, and names its colour', async ({ page }) => {
    await boot(page);
    const said = page.getByTestId('machine-state');

    /*
     * Before anything is loaded.
     *
     * This used to accept either wording with an alternation, because the door
     * is still animating at boot and the narration follows it. That made the
     * assertion unable to notice if the two ever swapped — the same shape of
     * hole as defect #48. Reading the door first removes the ambiguity instead
     * of tolerating it: whichever side of 0.5 it is on, exactly one sentence is
     * correct, and this insists on that one.
     */
    const doorOpen = await page.evaluate(
      () => window.__someMore!.store.state.ritual.machine.door > 0.5,
    );
    await expect(said).toHaveText(
      doorOpen ? /machine is open and empty/i : /machine is ready/i,
    );

    // Drive it to the two stages whose only other channel is a colour.
    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      a['arrive']!();
      a['beginRoasting']!();
      a['finishRoasting']!();
    });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'assembling', null, {
      timeout: 30_000,
    });
    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      for (let i = 0; i < 4; i += 1) {
        a['holdComponent']!();
        a['placeComponent']!();
      }
    });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'machine', null, {
      timeout: 30_000,
    });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.machine.door > 0.9, null, {
      timeout: 30_000,
    });

    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      a['machine']!({ type: 'load' });
      a['machine']!({ type: 'close-door' });
    });
    await page.waitForFunction(
      () => window.__someMore!.store.state.ritual.machine.stage === 'door-closed',
      null,
      { timeout: 30_000 },
    );
    await expect(said).toHaveText(/not yet latched/i);

    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      a['machine']!({ type: 'engage-latch' });
      a['machine']!({ type: 'set-program', program: 'standard' });
      a['machine']!({ type: 'confirm' });
      a['machine']!({ type: 'pull-lever' });
    });
    await page.waitForFunction(
      () => window.__someMore!.store.state.ritual.machine.stage === 'processing',
      null,
      { timeout: 30_000 },
    );
    // Amber, said out loud rather than only shown.
    await expect(said).toHaveText(/amber/i);

    // Fast-forwarded through the real model rather than waited out. In chunks,
    // because how long the amber stretch runs is the program's business and
    // this test is about what the machine *says*, not how long it takes.
    for (let i = 0; i < 40; i += 1) {
      const stage = await page.evaluate(() => {
        window.__someMore!.actions['advanceSeconds']!(5);
        return window.__someMore!.store.state.ritual.machine.stage;
      });
      if (stage === 'freezing') break;
    }
    await page.waitForFunction(
      () => window.__someMore!.store.state.ritual.machine.stage === 'freezing',
      null,
      { timeout: 30_000 },
    );
    await expect(said).toHaveText(/blue/i);

    // And what there is to watch for the rest of a minute, which whoever can see it is not told.
    const seen = page.getByTestId('seen');
    await expect(seen).toContainText('frost grows over the window in ferns, grey-blue');
    expect((await seen.boundingBox())!.width, 'it is written over the picture').toBeLessThan(4);
  });

  test('the canvas is not an anonymous rectangle', async ({ page }) => {
    await boot(page);
    const label = await page.evaluate(() => document.querySelector('canvas')?.getAttribute('aria-label'));
    expect(label, 'the largest element on the page has no accessible name').toBeTruthy();
    expect(label).toMatch(/campsite/i);
  });
});

/**
 * Two things on the screen at once are two things you can read.
 *
 * The HUD's channels are all absolutely positioned by percentage from the
 * bottom, which is a fine way to lay out a heads-up display and a bad way to
 * find out that two of them overlap: every element is present, every element
 * has the right text, every assertion about them passes, and one is sitting on
 * top of the other.
 *
 * That is exactly what happened. The reach prompt sat at 18% and the notice at
 * 19%, one percent apart on a button five percent tall, so walking up to a
 * fuel patch — which fires the notice that introduces the wood at the same
 * moment the "Gather tinder" prompt appears — put the sentence about the place
 * squarely over the control for taking any of it. It was found by opening the
 * screenshot.
 *
 * So: read the boxes, not the text.
 */
test.describe('the heads-up display does not cover itself', () => {
  test('no two channels share the same pixels while you are out for firewood', async ({ page }) => {
    await page.goto('/?camp=camp-hud&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });

    /*
     * Stand at a fuel patch and take a piece: something is said about the wood,
     * and the prompt for the next one is still there under it.
     *
     * By pressing the prompt. This used to take the wood through the harness,
     * which says nothing about it, and passed for as long as some remark from
     * the walk in happened to be up still. The walk in has to be let go of as
     * well, or it carries them back to the fire.
     */
    const patch = await page.evaluate(() => window.__someMore!.store.state.ritual.gathering.patches[0]?.id ?? '');
    expect(await standBeside(page, patch), 'this campsite has no firewood to walk to').toBe(true);
    const prompt = page.getByTestId('reach');
    await expect(prompt).toHaveAttribute('aria-label', /^Gather/, { timeout: 20_000 });
    await prompt.click();
    let onScreen: Awaited<ReturnType<typeof hudBoxes>> = [];
    // The two that used to collide had both better be here, or this proves
    // nothing at all.
    await expect
      .poll(async () => (onScreen = await hudBoxes(page)).map((c) => c.id), { timeout: 15_000, intervals: [100] })
      .toEqual(expect.arrayContaining(['notice', 'reach']));
    // eslint-disable-next-line no-console
    console.log(`  on screen: ${onScreen.map((c) => `${c.id}@${Math.round(c.box.y)}`).join(', ')}`);
    expect(hudCollisions(onScreen)).toEqual([]);
  });

  /*
   * On a small phone, with the text up. "Settings" was most of the way off the
   * edge of it for whoever had the names on the buttons, and whatever was in
   * reach went up under the corners for as long as anything was being said.
   */
  for (const [highContrast, how] of [
    [false, 'larger text'],
    [true, 'larger text and high contrast'],
  ] as const) {
    test(`every button can be pressed on a small phone with ${how}, whatever is being said`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await page.goto('/?camp=camp-hud&env=pine_hollow');
      await page.waitForFunction(() => Boolean(window.__someMore?.three));
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
      await page.evaluate((highContrast) => {
        const { store, player } = window.__someMore!;
        store.updateAccessibility({ textScale: 1.6, highContrast });
        Object.assign(player!.position, { x: -1.9, z: 1.7 });
        Object.assign(player!, { facing: Math.atan2(-1.7, 1.9), moveTarget: null });
      }, highContrast);
      await expect(page.getByTestId('reach')).toHaveCount(1, { timeout: 15_000 });
      await page.evaluate(() => {
        const { store } = window.__someMore!;
        store.setNotice('A shallow bowl. The ground rises gently on three sides, which is why the smoke pools and why it is so quiet.');
        store.setSubtitle('[an owl, a long way off]');
      });
      await expect(page.getByTestId('notice')).toHaveCount(1);
      await expect(page.getByTestId('subtitle')).toHaveCount(1);

      const found = await outOfReach(page, '[data-testid="corner-controls"] button, .sm-hud-acts button');
      expect(found.wrong).toEqual([]);
      expect(found.many, 'the corners, the camera, and what is in reach').toBeGreaterThanOrEqual(4);
      expect(hudCollisions(await hudBoxes(page))).toEqual([]);
    });
  }
});

/*
 * A page that is longer than the window.
 *
 * The pages are drawn, and a real scroller lies over the drawing. The two were
 * each right by themselves — every button existed, had a name and could be
 * pressed by a script — while the last row of every long page could not be
 * brought into the picture by a person with a wheel, a finger or a key. So
 * this uses a wheel and keys, and asks where things ended up.
 */
test.describe('a page that is longer than the window', () => {
  for (const [width, height] of [[1280, 720], [844, 390]] as const) {
    test(`can be read to its last button at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await boot(page);
      for (const overlay of ['settings', 'passport'] as const) {
        await page.evaluate((name) => window.__someMore!.store.setOverlay(name), overlay);
        const sheet = page.locator('[role="dialog"] [role="group"][tabindex="0"]');
        await expect(sheet).toBeVisible();
        const at = () => sheet.evaluate((node) => node.scrollTop);
        await sheet.focus();

        // One press gets somewhere, and so does the next one.
        for (let last = 0, presses = 0; presses < 2; presses++) {
          await page.keyboard.press('ArrowDown');
          await expect.poll(at, { message: `${overlay} went back to where it was` }).toBeGreaterThan(last);
          await page.waitForTimeout(250);
          const now = await at();
          expect(now, `${overlay} went back to where it was`).toBeGreaterThan(last);
          last = now;
        }

        const box = (await sheet.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 20_000);
        const over = () =>
          sheet.evaluate((node) => {
            const controls = node.querySelectorAll('button, input, textarea');
            const last = controls[controls.length - 1]!.getBoundingClientRect();
            return Math.round(last.bottom - node.getBoundingClientRect().bottom);
          });
        // Gets there, however long this machine takes over it, and stays there.
        const below = `the last control of ${overlay} is this far below the page`;
        await expect.poll(over, { message: below }).toBeLessThanOrEqual(0);
        await page.waitForTimeout(250);
        expect(await over(), below).toBeLessThanOrEqual(0);
        await page.evaluate(() => window.__someMore!.store.setOverlay('none'));
      }
    });
  }

  test('does not move under a button that is down', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__someMore!.store.setOverlay('settings'));
    const sheet = page.locator('[role="dialog"] [role="group"][tabindex="0"]');
    const box = page.getByRole('checkbox', { name: /Reduced motion/ });
    const { x, y, width, height } = (await box.boundingBox())!;
    const at = (): Promise<number> => sheet.evaluate((node) => node.scrollTop);
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    // The last of a flick of the wheel, arriving after the press.
    const put = await sheet.evaluate((node) => (node.scrollTop += 3));
    await page.waitForTimeout(400);
    expect(await at(), 'the page slid out from under the pointer').toBe(put);
    await page.mouse.up();
    await expect(box).toBeChecked();
    // And comes to rest on a line of its own once it has been let go.
    await expect.poll(at).not.toBe(put);
  });

  test('does not let go of a row it has scrolled past since it was pressed', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__someMore!.store.setOverlay('settings'));
    const sheet = page.locator('[role="dialog"] [role="group"][tabindex="0"]');
    const box = page.getByRole('checkbox', { name: /Walk with a joystick/ });
    await box.scrollIntoViewIfNeeded();
    await expect(box).toHaveCSS('pointer-events', 'auto');
    // At rest first. It comes to rest a moment after it has been moved, and one
    // that did so between here and the press took the row out of the picture:
    // it was right not to be ticked. Two pictures and it has heard that it was
    // moved, and what it does about that is done sooner than this looks again.
    await sheet.evaluate(async (node) => {
      const picture = (): Promise<unknown> => new Promise((drawn) => requestAnimationFrame(drawn));
      for (let at = -1; at !== node.scrollTop; ) {
        at = node.scrollTop;
        await picture();
        await picture();
        await new Promise((rested) => setTimeout(rested, 200));
      }
    });
    // On a slow machine the page hears that it has been scrolled a while after
    // it has. The row ends up in the last of the window, where there is no
    // room to draw it, and it is pressed before the page has found that out.
    await sheet.evaluate((node) => {
      const late = (event: Event): void => event.stopImmediatePropagation();
      window.addEventListener('scroll', late, true);
      node.addEventListener('told', () => {
        window.removeEventListener('scroll', late, true);
        node.dispatchEvent(new Event('scroll'));
      });
    });
    await box.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    const { x, y, width, height } = (await box.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await sheet.evaluate((node) => node.dispatchEvent(new Event('told')));
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect(box).toBeChecked();
    await expect(box, 'it can still be pressed where it is not drawn').toHaveCSS('pointer-events', 'none');
  });

  test('keeps the text size in the picture while it is being turned up', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__someMore!.store.setOverlay('settings'));
    const sheet = page.locator('[role="dialog"] [role="group"][tabindex="0"]');
    const slider = page.getByRole('slider', { name: /Text size/ });
    await slider.focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(250);
    const [mark, view] = [(await slider.boundingBox())!, (await sheet.boundingBox())!];
    expect(mark.y).toBeGreaterThanOrEqual(view.y - 1);
    expect(mark.y + mark.height).toBeLessThanOrEqual(view.y + view.height + 1);
  });
});

test.describe('reading a code with the camera', () => {
  /** A camera that is a painted canvas, and says yes when it is told to. */
  async function pretendCamera(page: import('@playwright/test').Page): Promise<void> {
    await page.addInitScript(() => {
      const world = window as unknown as Record<string, unknown>;
      world['BarcodeDetector'] = class {
        static getSupportedFormats = async () => ['qr_code'];
        detect = async () => [];
      };
      const canvas = document.createElement('canvas');
      canvas.getContext('2d');
      const stream = canvas.captureStream(5);
      world['__camera'] = () => stream.getTracks()[0]!.readyState;
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: () => new Promise((resolve) => (world['__allow'] = () => resolve(stream))) },
      });
    });
  }
  const camera = (page: import('@playwright/test').Page): Promise<string> =>
    page.evaluate(() => (window as unknown as { __camera: () => string }).__camera());
  const allow = (page: import('@playwright/test').Page): Promise<void> =>
    page.evaluate(() => (window as unknown as { __allow: () => void }).__allow());

  test('puts the picture on the page, and lets go of the camera on Stop', async ({ page }) => {
    await pretendCamera(page);
    await boot(page);
    await page.evaluate(() => window.__someMore!.store.setOverlay('scan'));
    await page.getByRole('button', { name: 'Use the camera' }).click();
    await expect(page.locator('[role="dialog"] video')).toBeVisible();
    await allow(page);
    await page.getByRole('button', { name: 'Stop the camera' }).click();
    await expect(page.locator('[role="dialog"] video')).toHaveCount(0);
    await expect.poll(() => camera(page)).toBe('ended');
  });

  test('does not leave the camera on when the answer comes after the page is shut', async ({ page }) => {
    await pretendCamera(page);
    await boot(page);
    await page.evaluate(() => window.__someMore!.store.setOverlay('scan'));
    await page.getByRole('button', { name: 'Use the camera' }).click();
    await expect(page.locator('[role="dialog"] video')).toBeVisible();
    await page.evaluate(() => window.__someMore!.store.setOverlay('none'));
    expect(await camera(page)).toBe('live');
    await allow(page);
    await expect.poll(() => camera(page)).toBe('ended');
  });
});
