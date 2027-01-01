import { expect, test } from '@playwright/test';
import { act, advanceSeconds, advanceUntil, capture, readWorld, runMachine, waitForWorld } from './helpers.js';
import { waitForCameraStill } from './stages.js';

/**
 * The Priority 1 acceptance test.
 *
 * Drives the whole ritual through real pointer input and the real simulation,
 * asserting the product's own quality bar (spec §16.1) rather than
 * implementation details, and capturing a screenshot at every stage for human
 * inspection.
 */
test.describe('the ritual', () => {
  test('runs end to end and produces a sandwich worth eating', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text());
    });

    // --- Arrive ----------------------------------------------------------
    await page.goto('/?camp=camp-acceptance&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1500);
    await capture(page, '01-arrival');

    expect((await readWorld(page)).stage).toBe('arriving');
    // The opening image must have a fire in it.
    expect((await readWorld(page)).flame).toBeGreaterThan(0.4);

    await page.mouse.click(512, 420);
    // The walk in is a real animation, so this one is genuinely waited out.
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    await capture(page, '02-at-fire');

    // --- Tend the fire ---------------------------------------------------
    // Reached for directly now rather than pressed on a HUD control; the
    // dedicated exploration test below exercises the walk-up-and-touch path.
    await act(page, 'rake');
    await page.waitForTimeout(800);
    await capture(page, '03-fire-tended');

    // Let it burn down. The ember bed is the better roasting surface, and the
    // model has to actually reach one.
    //
    // Fast-forwarded rather than waited out: the fixed-timestep clamp lets
    // simulated time fall behind wall-clock on slow hardware by design, so
    // waiting in real time would be waiting on the software renderer, not on
    // the fire. `advanceSeconds` runs the real model at the real timestep.
    await advanceUntil(page, 'r.fire.flame < 0.2 && r.fire.emberMass > 0.2', 'ember bed', 900);
    await page.waitForTimeout(700);
    const coals = await readWorld(page);
    expect(coals.flame, 'the fire should burn down to coals').toBeLessThan(0.2);
    expect(coals.ember, 'and leave a substantial bed').toBeGreaterThan(0.3);
    await capture(page, '04-ember-bed');

    // --- Roast, with real drags -------------------------------------------
    // What the fire was actually like, because "the roast came out pale" is
    // unactionable and a bed temperature is a diagnosis.
    // eslint-disable-next-line no-console
    console.log(
      'roasting over: ' +
        JSON.stringify(
          await page.evaluate(() => {
            const r = window.__someMore!.store.state.ritual as unknown as {
              fire: { flame: number; emberMass: number; emberTemp: number; ashCover: number; windSpeed: number };
              weather: { kind: string; precipitation: number };
            };
            return {
              ember: Number(r.fire.emberMass.toFixed(2)),
              temp: Math.round(r.fire.emberTemp),
              flame: Number(r.fire.flame.toFixed(2)),
              ash: Number(r.fire.ashCover.toFixed(2)),
              wind: Number(r.fire.windSpeed.toFixed(2)),
              weather: r.weather.kind,
              rain: Number(r.weather.precipitation.toFixed(2)),
            };
          }),
        ),
    );
    await act(page, 'beginRoasting');
    await page.waitForTimeout(400);
    await capture(page, '05-roasting-start');

    const cx = 512;
    const cy = 520;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(cx, cy - i * 2.9);
      await page.waitForTimeout(20);
    }
    /*
     * Turned until it is golden, on the fire's clock rather than the wall's.
     *
     * This used to be seventy seconds by the wall clock, which on a software
     * renderer is forty-odd seconds of fire: the fixed-step clock deliberately
     * caps how far the simulation catches up per frame (`time.ts`), so a slow
     * machine roasts slower in real time and the marshmallow came off pale at
     * 0.297 against a 0.3 floor. That measured the renderer, not the roast.
     *
     * So the loop is closed on the thing the assertion is about: keep turning
     * over real pointer input until the mean browning is comfortably golden
     * (the sandwich grader calls it golden above 0.4), or until the marshmallow
     * has had 110 seconds of fire and still is not — which the floor below then
     * reports as the model regression it would be. The wall-clock cap only
     * exists so a wedged page fails inside the test timeout with a number
     * attached instead of a blank timeout.
     */
    const GOLDEN = 0.45;
    const FIRE_SECONDS = 110;
    const readRoastClock = () =>
      page.evaluate(() => {
        const r = window.__someMore!.store.state.ritual as unknown as {
          elapsed: number;
          marshmallow: { patches: { brown: number }[] };
        };
        const patches = r.marshmallow.patches;
        return {
          elapsed: r.elapsed,
          brown: patches.reduce((total, p) => total + p.brown, 0) / patches.length,
        };
      });
    const startedRoast = Date.now();
    const roastFrom = (await readRoastClock()).elapsed;
    let turn = 0;
    let fireSeconds = 0;
    let midCaptured = false;
    for (;;) {
      turn++;
      await page.mouse.move(cx + (turn % 2 ? 150 : -150), cy - 35);
      await page.waitForTimeout(240);
      if (turn === 90) {
        await capture(page, '06-roasting-mid');
        midCaptured = true;
      }
      if (turn % 4 !== 0) continue;
      const now = await readRoastClock();
      fireSeconds = now.elapsed - roastFrom;
      if (now.brown >= GOLDEN || fireSeconds >= FIRE_SECONDS) break;
      if (Date.now() - startedRoast > 300_000) break;
    }
    if (!midCaptured) await capture(page, '06-roasting-mid');
    await page.mouse.up();
    await capture(page, '07-roasting-done');

    const roasted = await readWorld(page);
    // eslint-disable-next-line no-console
    console.log(
      `roasted for ${fireSeconds.toFixed(1)}s of fire in ${((Date.now() - startedRoast) / 1000).toFixed(1)}s ` +
        `of wall clock (${turn} turns): brown ${roasted.brown}, char ${roasted.char}`,
    );
    // Turning it steadily over coals should land in the golden band without
    // ruining it. Asserted as a band on purpose: the floor says the fire can
    // brown a marshmallow at all inside 110 seconds, and the ceilings say that
    // getting it golden did not mean charring it on the way.
    expect(roasted.brown).toBeGreaterThan(0.3);
    expect(roasted.brown).toBeLessThan(0.85);
    expect(roasted.char).toBeLessThan(0.45);

    // --- Assemble ---------------------------------------------------------
    await act(page, 'finishRoasting');
    await advanceUntil(page, "r.stage === 'assembling'", 'assembling');
    const offsets: [number, number][] = [
      [0.004, 0.002],
      [-0.005, 0.003],
      [0.003, -0.004],
      [0.004, 0.002],
    ];
    for (let i = 0; i < offsets.length; i++) {
      await act(page, 'holdComponent');
      await act(page, 'moveComponent', offsets[i]![0], offsets[i]![1]);
      await page.waitForTimeout(220);
      if (i === 1) await capture(page, '08-assembling');
      await act(page, 'placeComponent');
      await page.waitForTimeout(180);
    }
    await capture(page, '09-assembled');
    await advanceUntil(page, "r.stage === 'machine'", 'machine');

    // --- The SM-01 --------------------------------------------------------
    await page.waitForTimeout(1200);
    await capture(page, '10-machine');
    await runMachine(page, async (name) => {
      const labels: Record<string, string> = {
        armed: '11-armed',
        processing: '12-processing-amber',
        freezing: '13-freezing-blue',
        complete: '14-complete-frost',
      };
      const label = labels[name];
      if (label) await capture(page, label);
    });

    // Amber gives way to blue, and frost only ever grows.
    const finished = await readWorld(page);
    expect(finished.frost).toBeGreaterThan(0.3);

    await page.waitForTimeout(2200);
    await capture(page, '15-reveal');
    expect(finished.sandwichClass).toBeTruthy();
    expect(finished.sandwichCaption).toBeTruthy();

    // --- Eat --------------------------------------------------------------
    await act(page, 'takeSandwich');
    await advanceUntil(page, "r.stage === 'eating'", 'eating');
    await page.waitForTimeout(6000);
    await capture(page, '16-sandwich-in-hand');

    /*
     * The first bite is taken by touching the sandwich, not by pressing a
     * button — because that is now the only way a thumb or a mouse can take
     * one, and until this session nothing had ever wired it.
     *
     * `Sandwich` had always carried a handler that works out which of its
     * eight sides a ray hit. Nothing passed it anywhere to send the answer
     * while the thing was in the player's hands, so the sole pointer path was
     * the HUD's ring of eight buttons — which two art reviews then read as
     * debris lying in the middle of the payoff shot. The ring is painted out
     * now and comes back only under keyboard focus, which makes this click the
     * load-bearing path and worth a test of its own rather than a mention.
     *
     * Aimed by projecting the sandwich's own world position rather than by
     * guessing at the middle of the screen: it is held off to one side, and a
     * test that clicks the centre would pass on an empty frame.
     */
    const aim = await page.evaluate(() => {
      const three = window.__someMore!.three!;
      const cam = three.camera as unknown as {
        matrixWorldInverse: { elements: number[] };
        projectionMatrix: { elements: number[] };
        updateMatrixWorld(force?: boolean): void;
      };
      cam.updateMatrixWorld(true);
      const scene = three.scene as unknown as { traverse(fn: (o: Record<string, unknown>) => void): void };
      let found: number[] | null = null;
      scene.traverse((o) => {
        if (found !== null || o['name'] !== 'sandwich' || o['visible'] !== true) return;
        const e = (o['matrixWorld'] as { elements: number[] }).elements;
        found = [e[12]!, e[13]!, e[14]!];
      });
      if (found === null) return null;
      const mul = (m: number[], v: number[]): number[] => [
        m[0]! * v[0]! + m[4]! * v[1]! + m[8]! * v[2]! + m[12]! * v[3]!,
        m[1]! * v[0]! + m[5]! * v[1]! + m[9]! * v[2]! + m[13]! * v[3]!,
        m[2]! * v[0]! + m[6]! * v[1]! + m[10]! * v[2]! + m[14]! * v[3]!,
        m[3]! * v[0]! + m[7]! * v[1]! + m[11]! * v[2]! + m[15]! * v[3]!,
      ];
      const p = found as number[];
      const clip = mul(cam.projectionMatrix.elements, mul(cam.matrixWorldInverse.elements, [p[0]!, p[1]!, p[2]!, 1]));
      const w = clip[3]! === 0 ? 1e-6 : clip[3]!;
      const canvas = document.querySelector('canvas')!.getBoundingClientRect();
      return {
        x: canvas.left + ((clip[0]! / w) * 0.5 + 0.5) * canvas.width,
        y: canvas.top + (0.5 - (clip[1]! / w) * 0.5) * canvas.height,
      };
    });
    expect(aim, 'the sandwich should be on screen while it is being eaten').not.toBeNull();
    const before = (await readWorld(page)).eaten;
    await page.mouse.click(aim!.x, aim!.y);
    await page.waitForTimeout(400);
    expect(
      (await readWorld(page)).eaten,
      'touching the sandwich should take a bite out of it',
    ).toBeGreaterThan(before);

    await act(page, 'bite', 1);
    await act(page, 'bite', 2);
    await page.waitForTimeout(800);
    await capture(page, '17-bitten');
    expect((await readWorld(page)).eaten).toBeGreaterThan(0);

    // --- Photo, Passport, terminal, settings ------------------------------
    await page.getByRole('button', { name: 'Photo' }).click();
    await page.waitForTimeout(1200);
    await capture(page, '18-passport');
    /*
     * The photo really was developed and saved.
     *
     * There is no `<img>` in the booklet any more: a photograph is
     * box-filtered and ordered-dithered onto the panel's own paper-to-ink ramp
     * and drawn into the pixel buffer (spec §6.2), so what the document carries
     * is the print's caption and the bytes are checked where they live.
     */
    await expect(page.getByRole('heading', { name: /^Photographs$/i })).toBeVisible();
    expect(
      await page.evaluate(
        () => (window.__someMore!.store.state.passport as unknown as { photos: unknown[] }).photos.length,
      ),
    ).toBe(1);
    await expect(page.getByRole('heading', { name: /Record of sandwiches/i })).toBeVisible();

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Make this real' }).click();
    await page.waitForTimeout(2400);
    await capture(page, '19-terminal');
    // Scoped to the terminal: the HUD affordance shares the same name, and
    // accessible-name matching is case-insensitive.
    const terminal = page.getByRole('dialog', { name: /order terminal/i });
    await expect(terminal.getByRole('button', { name: 'MAKE THIS REAL' })).toBeVisible();
    // The terminal prints the unit's serial (SM01-...) and the product, so
    // the order screen is provably about *this* sandwich from *this* machine.
    await expect(terminal).toContainText('SOME MORE');
    await expect(terminal).toContainText('ROASTED MARSHMALLOW ICE CREAM');
    await expect(terminal).toContainText(/SM01-\d{4}[A-Z]-\d{5}-[A-Z]/);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.waitForTimeout(500);
    await capture(page, '20-settings');
    // Role-scoped: the word also appears in the section's explanatory copy.
    await expect(page.getByRole('heading', { name: 'Assists' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Picture' })).toBeVisible();

    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('the title', () => {
  test('goes away for somebody who is there before the world is', async ({ page }) => {
    // The interface was told about a change of stage only by a world that saw it
    // happen. Arrive while that is still being built, and it never had.
    await page.addInitScript(() => {
      let handle: typeof window.__someMore;
      Object.defineProperty(window, '__someMore', {
        get: () => handle,
        set: (made: NonNullable<typeof handle>) => {
          handle = made;
          queueMicrotask(() => (made.actions['arrive'] as () => void)());
        },
      });
    });
    await page.goto('/?camp=camp-early&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await expect(page.getByTestId('arrival-beat')).toHaveCount(0);
    expect((await readWorld(page)).stage).toBe('at-fire');
  });
});

test.describe('commerce placement', () => {
  test('offers nothing to buy before the product reveal', async ({ page }) => {
    // Spec §11 and the substitution ban: no purchase surface exists before
    // the player has seen what they made.
    await page.goto('/?camp=camp-commerce&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await expect(page.getByRole('button', { name: 'Make this real' })).toHaveCount(0);

    await act(page, 'arrive');
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: 'Make this real' })).toHaveCount(0);

    await act(page, 'beginRoasting');
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: 'Make this real' })).toHaveCount(0);
  });
});

test.describe('accessibility', () => {
  test('settings reach the simulation and the renderer', async ({ page }) => {
    await page.goto('/?camp=camp-a11y&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.getByRole('button', { name: 'Settings' }).click();

    // Assists are applied to the live simulation, not just stored.
    await page.getByLabel(/Automatic turning/i).fill('1.2');
    await page.getByLabel(/Assembly snapping/i).fill('1');
    expect(
      await page.evaluate(() => {
        const r = window.__someMore!.store.state.ritual as unknown as {
          options: { autoRotate: number; assemblyAssist: number };
        };
        return [r.options.autoRotate, r.options.assemblyAssist];
      }),
    ).toEqual([1.2, 1]);

    // Picture controls double as accessibility controls.
    await page.getByLabel(/^Dithering/i).fill('0');
    await page.getByLabel(/Vertex wobble/i).fill('0');
    expect(
      await page.evaluate(() => {
        const s = window.__someMore!.store.state.render as unknown as { dither: number; jitter: number };
        return [s.dither, s.jitter];
      }),
    ).toEqual([0, 0]);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await capture(page, '21-accessibility-no-dither');

    // Settings survive a reload.
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    expect(
      await page.evaluate(() => (window.__someMore!.store.state.render as unknown as { dither: number }).dither),
    ).toBe(0);
  });

  test('the marshmallow can be roasted with the keyboard alone', async ({ page }) => {
    await page.goto('/?camp=camp-keys&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await page.waitForTimeout(300);

    const rotation = () =>
      page.evaluate(
        () =>
          (window.__someMore!.store.state.ritual as unknown as { roastInput: { rotation: number } })
            .roastInput.rotation,
      );

    // Before a key is touched the line teaches the gesture, because a pointer
    // is what most people arrive with.
    await expect(page.getByTestId('guidance')).toContainText('drag');

    const before = await rotation();
    // No waiting between presses, deliberately. Every press must reach the
    // marshmallow, not just the last one before a frame: the simulation steps
    // sixty times a second whatever the renderer manages, and this ran at
    // about 1.5 frames a second under SwiftShader while twenty-three of every
    // twenty-four presses were being dropped. See defect #25.
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    const after = await rotation();
    expect(after - before).toBeCloseTo(10 * 0.22, 5);

    // And having used a key, the line now names the keys. The non-gestural
    // path is worth little if nobody is told it is there (spec §12).
    await expect(page.getByTestId('guidance')).toContainText('left and right');
    await expect(page.getByTestId('guidance')).not.toContainText('drag');
  });
});


/*
 * Spec §1.3: no "Roast" button, no "Build" button. Two acts held out longest —
 * taking the marshmallow to the plate and taking the sandwich out — and both
 * were a control in the corner of the screen right up until they were not.
 *
 * This drives them by hand and asserts the button is not on screen while it
 * does, because "we replaced the button with a gesture" and "we added a gesture
 * next to the button" look identical from the simulation's side.
 */
test.describe('the last two acts are acts, not buttons', () => {
  /*
   * Both halves of the claim in one assertion, because either alone is wrong.
   *
   * `toBeHidden` is not it: the button is deliberately *in* the accessibility
   * tree — a gesture is not a control scheme (spec §12) — so it is a real,
   * named, focusable button that a screen reader or a Tab will find. What it
   * must not be is on the screen in front of somebody who has a thumb. That is
   * a question about its box, not about its visibility.
   */
  async function offScreenButOffered(
    page: import('@playwright/test').Page,
    name: RegExp,
  ): Promise<void> {
    const button = page.getByRole('button', { name });
    await expect(button, 'the button left the accessibility tree').toHaveCount(1);

    /*
     * Asked as "does a pointer at its own centre hit it", not "how big is its
     * box". The wrapper is clipped to a pixel; the button inside still reports
     * its full layout size, because `overflow: hidden` on a parent changes what
     * is painted and not what a child measures. Hit-testing follows painting,
     * so this is the question that matches the claim: it is reachable by a
     * screen reader and by Tab, and it is not there for a thumb.
     */
    const hit = await button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at === el || el.contains(at);
    });
    expect(hit, 'the button is still on screen where a pointer would find it').toBe(false);
  }

  test('the marshmallow comes off the fire because you pull it off', async ({ page }) => {
    await page.goto('/?camp=camp-pull&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await page.waitForTimeout(400);

    // Nothing offering to do it for you.
    await offScreenButOffered(page, /take it to the plate/i);
    // And how it comes off is said once it is worth taking off.
    await expect(page.getByTestId('guidance')).not.toContainText(/pull/i);
    await page.evaluate(() => window.__someMore!.store.state.ritual.marshmallow.patches.forEach((patch) => void (patch.brown = 0.6)));
    await expect(page.getByTestId('guidance')).toContainText(/pull right back/i);

    const box = page.viewportSize()!;
    await page.mouse.move(box.width / 2, box.height * 0.35);
    await page.mouse.down();
    // Drawing it back a little is cooling it, not finishing it.
    await page.mouse.move(box.width / 2, box.height * 0.55, { steps: 8 });
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(() => window.__someMore!.store.state.ritual.stage),
      'drawing it back to cool it ended the roast',
    ).toBe('roasting');

    // Pulling it right back off the coals does.
    await page.mouse.move(box.width / 2, box.height * 0.99, { steps: 20 });
    await page.waitForTimeout(400);
    await page.mouse.up();
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.stage)).toBe(
      'assembling',
    );
  });

  /*
   * One that is left on fire for long enough drops off. There was a bare stick
   * then, and the only thing that said how to go on from there was a button
   * nobody with a finger could see.
   */
  test('one that has dropped into the fire is followed by another, for pulling the stick back', async ({ page }) => {
    await page.goto('/?camp=camp-dropped&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await waitForWorld(page, "r.stage === 'roasting'", 'roasting');
    await page.evaluate(() => void Object.assign(window.__someMore!.store.state.ritual.marshmallow, { fallen: true }));
    const guidance = page.getByTestId('guidance');
    await expect(guidance).toContainText('It fell in. pull right back take another');
    await expect.poll(async () => (await guidance.boundingBox())?.width ?? 0, { message: 'where it can be read', timeout: 10_000 }).toBeGreaterThan(100);

    const box = page.viewportSize()!;
    await page.mouse.move(box.width / 2, box.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(box.width / 2, box.height * 0.99, { steps: 20 });
    await page.mouse.up();
    await waitForWorld(page, "r.stage === 'roasting' && !r.marshmallow.fallen", 'another one on the stick', 10_000);
    await expect(guidance).not.toContainText('It fell in');
  });

  test('the sandwich comes out because you lift it out', async ({ page }) => {
    await page.goto('/?camp=camp-lift&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await act(page, 'finishRoasting');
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
    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      a['machine']!({ type: 'engage-latch' });
      a['machine']!({ type: 'set-program', program: 'standard' });
      a['machine']!({ type: 'confirm' });
      a['machine']!({ type: 'pull-lever' });
    });
    for (let i = 0; i < 80; i += 1) {
      const stage = await page.evaluate(() => {
        window.__someMore!.actions['advanceSeconds']!(5);
        return window.__someMore!.store.state.ritual.machine.stage;
      });
      if (stage === 'complete') break;
    }
    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      a['machine']!({ type: 'release-latch' });
      a['machine']!({ type: 'open-door' });
    });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage === 'reveal', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(1200);

    await offScreenButOffered(page, /^take it$/i);
    await expect(page.getByTestId('guidance')).toHaveText('pull it out');

    /*
     * Found by looking, not computed: the reveal is a composed shot and the
     * sandwich sits just below the middle of it. A few candidates rather than
     * one, because a pixel-exact expectation here would be a test that fails
     * whenever the framing is improved.
     */
    const box = page.viewportSize()!;
    let taken = false;
    for (const dy of [0.44, 0.48, 0.52, 0.56]) {
      for (const dx of [0.46, 0.5, 0.54]) {
        const x = box.width * dx;
        const y = box.height * dy;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 70, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(250);
        if ((await page.evaluate(() => window.__someMore!.store.state.ritual.stage)) !== 'reveal') {
          taken = true;
          break;
        }
      }
      if (taken) break;
    }
    expect(taken, 'the sandwich could not be lifted off the tray by hand').toBe(true);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.stage)).toBe('eating');
  });

  /*
   * To somebody with keys they are buttons. Most people who walk with W, A, S
   * and D have a mouse in the other hand, and press a button with that. It was
   * gone before the press was over: a press said "a pointer, then", and to
   * somebody with a pointer these two are not shown.
   */
  test('with a hand on the keys they are buttons, and a mouse can press them', async ({ page }) => {
    await page.goto('/?camp=camp-lift&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await waitForWorld(page, "r.stage === 'roasting'", 'roasting');

    await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Take it to the plate' }).click({ timeout: 10_000 });
    await waitForWorld(page, "r.stage === 'assembling'", 'off the fire');
    await expect(page.getByTestId('guidance'), 'it took them for somebody with no keys').toContainText('Enter');

    await page.evaluate(() => {
      const { holdComponent, placeComponent } = window.__someMore!.actions;
      for (let i = 0; i < 4; i += 1) {
        holdComponent!();
        placeComponent!();
      }
    });
    await runMachine(page);
    await page.getByRole('button', { name: 'Take it', exact: true }).click({ timeout: 10_000 });
    await waitForWorld(page, "r.stage === 'eating'", 'off the tray');
  });
});

test.describe('a finished one, with nothing but the keys', () => {
  /*
   * "Take it out." "Bite from whichever side you like." And there was no key for
   * either of them: there was a button to be tabbed to, or eight.
   */
  test('one key takes it out and bites it, and it is the one it says', async ({ page }) => {
    await page.goto('/?camp=camp-lift&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await waitForWorld(page, "r.stage === 'roasting'", 'roasting');
    await page.keyboard.press('ArrowRight');
    await act(page, 'finishRoasting');
    await waitForWorld(page, "r.stage === 'assembling'", 'off the fire');
    for (let i = 0; i < 4; i += 1) {
      await act(page, 'holdComponent');
      await act(page, 'placeComponent');
    }
    await runMachine(page);
    const guidance = page.getByTestId('guidance');
    await expect(guidance).toHaveText('Enter take it out');
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'eating'", 'in their hand', 10_000);
    await expect(guidance).toHaveText('Enter take a bite');
    await page.keyboard.press('Enter');
    await waitForWorld(page, 'r.bite.bites === 1', 'a bite', 10_000);
    await expect(guidance, 'and then they know').toHaveText('');
    let bites = 1;
    while (bites < 16 && (await page.evaluate(() => window.__someMore!.store.state.ritual.stage)) === 'eating') {
      await page.keyboard.press('Enter');
      bites += 1;
      await waitForWorld(page, `r.bite.bites === ${String(bites)} || r.stage === 'after'`, `bite ${String(bites)}`, 10_000);
    }
    // eslint-disable-next-line no-console
    console.log(`  gone in ${String(bites)}`);
    await waitForWorld(page, "r.stage === 'after'", 'all of it', 10_000);
  });
});

/*
 * There was one in an evening. The second was roasted, built, carried over and
 * frozen like the first, and then the door opened on nothing, with that person at
 * the machine for the rest of the night.
 */
test('there is another one after it', async ({ page }) => {
  await page.goto('/?camp=camp-another&env=pine_hollow');
  await page.waitForFunction(() => Boolean(window.__someMore?.three));
  await act(page, 'arrive');
  const smore = () =>
    page.evaluate(() => {
      const { store, three } = window.__someMore!;
      const { stage, onTray, sandwich, bite } = store.state.ritual;
      let drawn = 0;
      three!.scene.traverse(({ name }) => {
        if (name === 'sandwich') drawn += 1;
      });
      return { stage, waiting: onTray?.id ?? null, had: sandwich?.id ?? null, bites: bite.bites, drawn };
    });

  const made: (string | null)[] = [];
  for (const which of ['the first', 'the second']) {
    await act(page, 'beginRoasting');
    await advanceSeconds(page, 3);
    await act(page, 'finishRoasting');
    await waitForWorld(page, "r.stage === 'assembling'", `building ${which}`, 30_000);
    for (let piece = 0; piece < 4; piece += 1) {
      await act(page, 'holdComponent');
      await act(page, 'placeComponent');
    }
    await runMachine(page);
    await page.waitForTimeout(600);

    const there = await smore();
    expect(there, `${which}, on the tray`).toMatchObject({ stage: 'reveal', had: made[made.length - 1] ?? null, drawn: 1 });
    expect(there.waiting, `${which}, on the tray`).not.toBeNull();
    made.push(there.waiting);

    // By the button that a key can get to, which is the one that says it is there.
    await page.getByRole('button', { name: /^take it$/i }).focus();
    await page.keyboard.press('Enter');
    await waitForWorld(page, "r.stage === 'eating'", `${which}, in hand`, 30_000);
    await page.waitForTimeout(600);
    expect(await smore(), `${which}, in hand`).toEqual({ stage: 'eating', waiting: null, had: there.waiting, bites: 0, drawn: 1 });
    for (let side = 0; side < 40 && (await smore()).stage === 'eating'; side += 1) await act(page, 'bite', side % 8);
    expect((await smore()).stage, `${which}, eaten`).toBe('after');
  }
  expect(new Set(made).size, 'two of them').toBe(2);
});

test.describe('exploration', () => {
  test('the campsite can actually be walked around and looked at', async ({ page }) => {
    // Until this existed the camera was on rails and the campsite was a set
    // of views rather than a place (spec §5.1).
    await page.goto('/?camp=camp-explore&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(1200);

    const read = () =>
      page.evaluate(() => {
        const p = window.__someMore!.player!;
        return {
          x: Number(p.position.x.toFixed(3)),
          z: Number(p.position.z.toFixed(3)),
          facing: Number(p.facing.toFixed(3)),
          still: p.stillnessSeconds,
          walked: p.distanceWalked,
        };
      });

    const start = await read();
    // Arrival puts the player at the fireside, not stranded on the trail.
    expect(Math.hypot(start.x, start.z)).toBeLessThan(4);

    // Drag to look.
    await page.mouse.move(512, 400);
    await page.mouse.down();
    for (let i = 1; i <= 18; i++) {
      await page.mouse.move(512 + i * 14, 400);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    const looked = await read();
    expect(looked.facing).not.toBe(start.facing);
    // Looking must not move you.
    expect(looked.x).toBeCloseTo(start.x, 1);
    expect(looked.z).toBeCloseTo(start.z, 1);
    await capture(page, '22-exploring-look');

    // Tap to walk.
    await page.mouse.click(512, 650);
    await page.waitForTimeout(3500);
    const walked = await read();
    expect(walked.walked).toBeGreaterThan(0.5);
    await capture(page, '23-exploring-walk');

    // Keyboard walk, as an alternate control scheme.
    const before = (await read()).walked;
    await page.keyboard.down('w');
    await page.waitForTimeout(1800);
    await page.keyboard.up('w');
    await page.waitForTimeout(300);
    expect((await read()).walked).toBeGreaterThan(before);

    // The campsite is bounded — you cannot wander off into nothing.
    const radius = await page.evaluate(() => window.__someMore!.walkable!.radius);
    for (let i = 0; i < 6; i++) {
      await page.keyboard.down('w');
      await page.waitForTimeout(1500);
      await page.keyboard.up('w');
    }
    const far = await read();
    expect(Math.hypot(far.x, far.z)).toBeLessThanOrEqual(radius + 0.01);
  });

  test('walking up to something offers it, and standing away does not', async ({ page }) => {
    await page.goto('/?camp=camp-reach&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(1200);

    // Put the player out in the open, away from everything.
    await page.evaluate(() => {
      const p = window.__someMore!.player!;
      p.position.x = 7;
      p.position.z = 7;
      p.moveTarget = null;
    });
    await page.waitForTimeout(600);
    await expect(page.getByRole('button', { name: /Take a log|Poke the coals|Take a marshmallow/ })).toHaveCount(0);

    // Now stand at the woodpile.
    await page.evaluate(() => {
      const p = window.__someMore!.player!;
      p.position.x = 1.75;
      p.position.z = -0.1;
      p.facing = -Math.PI / 2;
      p.moveTarget = null;
    });
    await page.waitForTimeout(700);
    const logs = await page.evaluate(() => (window.__someMore!.store.state.ritual as unknown as { fire: { logs: unknown[] } }).fire.logs.length);
    await page.getByRole('button', { name: 'Take a log' }).click();
    await page.waitForTimeout(400);
    expect(
      await page.evaluate(() => (window.__someMore!.store.state.ritual as unknown as { fire: { logs: unknown[] } }).fire.logs.length),
    ).toBe(logs + 1);
    await capture(page, '24-reach-woodpile');
  });
});

/*
 * The step a person could not perform.
 *
 * Loading the SM-01 had no pointer target at all: the door, the latch, the
 * three programmes, the confirm and the lever were all clickable meshes, and
 * putting the s'more in existed only as the `L` key. On a phone the ritual
 * stopped dead at "Put it in." with nothing to put it in with, and the first
 * person to play it said exactly that.
 *
 * It survived because every end-to-end test in this repository -- acceptance,
 * access, and `mobile.spec.ts`, whose entire subject is whether the ritual
 * fits in the hand -- loads the machine through `window.__someMore.actions`.
 * A suite that reaches around an interaction cannot tell you the interaction
 * is missing; it can only tell you the state machine behind it is sound.
 *
 * So this one refuses the bridge. It hits the canvas with a real click, at a
 * real coordinate, the way a thumb does.
 */
test.describe('the machine can be loaded by hand', () => {
  test('the s’more goes in because you put it on the tray, not because you pressed L', async ({ page }) => {
    await page.goto('/?camp=camp-load&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await act(page, 'finishRoasting');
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
    // Their own feet take them there, and a press on the ground in the meantime
    // is somebody changing their mind.
    await waitForCameraStill(page, 30_000);

    expect(
      await page.evaluate(() => window.__someMore!.store.state.ritual.machine.stage),
      'the machine should be waiting to be loaded',
    ).toBe('idle');

    // The tray sits inside the chamber mouth. Sweep the region the chamber
    // occupies rather than guessing one pixel: a coordinate-exact expectation
    // would fail the next time the framing is improved, which is the trap the
    // lift-out test already documented.
    const stageNow = () =>
      page.evaluate(() => window.__someMore!.store.state.ritual.machine.stage as string);

    const box = page.viewportSize()!;
    let loaded = false;
    for (const dy of [0.52, 0.56, 0.6, 0.64, 0.48]) {
      for (const dx of [0.5, 0.46, 0.54, 0.42, 0.58]) {
        await page.mouse.click(box.width * dx, box.height * dy);
        await page.waitForTimeout(160);
        const stage = await stageNow();
        if (stage === 'loaded') {
          loaded = true;
          break;
        }
        /*
         * The door is a large target sitting right beside the chamber and it
         * can be shut before anything is in it, so a sweep will find it. That
         * is not a failure of the thing under test -- the question is only
         * whether *some* pointer target loads the machine -- so put the door
         * back and carry on looking. Reopening goes through the bridge on
         * purpose: it is setup, not the interaction being examined.
         */
        if (stage.startsWith('door-clos')) {
          await act(page, 'machine', { type: 'open-door' });
          await page.waitForFunction(
            () => window.__someMore!.store.state.ritual.machine.door > 0.9,
            null,
            { timeout: 15_000 },
          );
        }
      }
      if (loaded) break;
    }

    expect(loaded, 'nothing in the chamber accepted the s’more by pointer').toBe(true);
    // And it is genuinely in, not merely a stage that ticked over: `loaded` is
    // the stage the machine reaches once the s'more is on the tray.
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.machine.stage)).toBe('loaded');
  });
});

/**
 * The other thing a s'more can be for.
 *
 * The ritual is the deepest system here and until this existed it terminated
 * in nothing: the object it produced had exactly one use, vanishing into the
 * player, and no other system ever touched it. The unit tests cover what the
 * wildlife model does with an offering. This covers the part only a browser
 * answers — whether a person can actually do it, with a control they can see,
 * and whether the world says so afterwards.
 */
test.describe('leaving the s’more out', () => {
  test('is offered with it in hand, sets it on the ground, and something takes it', async ({
    page,
  }) => {
    await page.goto('/?camp=offering-camp&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await act(page, 'beginRoasting');
    await act(page, 'finishRoasting');
    await waitForWorld(page, "r.stage === 'assembling'", 'assembling');
    await page.evaluate(() => {
      const a = window.__someMore!.actions;
      for (let i = 0; i < 4; i += 1) {
        a['holdComponent']!();
        a['placeComponent']!();
      }
    });
    await waitForWorld(page, "r.stage === 'machine'", 'machine');
    await runMachine(page);

    // Nothing to leave out while it is still on the tray: this is a thing you
    // do with a s'more in your hands.
    await expect(page.getByTestId('leave-control')).toHaveCount(0);
    await act(page, 'takeSandwich');
    await waitForWorld(page, "r.stage === 'eating'", 'eating');

    /*
     * Out where the ground rolls, with the fire behind them. It was drawn at
     * the height of the fire wherever they put it, which out here is some way
     * down inside the ground.
     */
    await waitForCameraStill(page);
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      Object.assign(player.position, { x: 6.9, z: 0 });
      player.facing = 0;
      player.pitch = -0.3;
      const heights: number[] = [];
      (window as unknown as { __heights: number[] }).__heights = heights;
      const look = (): void => {
        const put = window.__someMore!.three!.scene.getObjectByName('offering');
        if (put) heights.push((put.children[0] ?? put).getWorldPosition(put.position.clone()).y);
        if (heights.length < 60) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });

    const leave = page.getByRole('button', { name: 'Leave it out' });
    await expect(leave).toBeVisible();
    await leave.click();
    await page.waitForTimeout(300);

    const set = await page.evaluate(() => {
      const r = window.__someMore!.store.state.ritual;
      return { offering: r.offering, sandwich: r.sandwich !== null };
    });
    expect(set.offering, 'nothing was put on the ground').not.toBeNull();
    expect(set.sandwich, 'it was left out and still in hand').toBe(false);
    // And it cannot be left out twice.
    await expect(page.getByTestId('leave-control')).toHaveCount(0);

    /*
     * And it is really there, as the s'more that was made rather than as a
     * marker: the group is in the scene at the spot the simulation recorded.
     */
    const placed = await page.evaluate(() => {
      const found = window.__someMore!.three!.scene.getObjectByName('offering');
      return found ? { x: found.position.x, z: found.position.z } : null;
    });
    expect(placed, 'the s’more was set down and nothing was drawn there').not.toBeNull();
    expect(Math.hypot(placed!.x - set.offering!.x, placed!.z - set.offering!.z)).toBeLessThan(0.01);
    // Never on the coals, wherever the player was standing when they let go.
    expect(Math.hypot(placed!.x, placed!.z), 'it went in the fire').toBeGreaterThan(0.9);

    // On the ground there, as the ground is drawn, once it has been put down.
    await page.waitForFunction(() => {
      const heights = (window as unknown as { __heights: number[] }).__heights;
      return heights.length > 4 && Math.abs(heights.at(-1)! - heights.at(-3)!) < 1e-4;
    });
    const lies = await page.evaluate(() => {
      const { scene } = window.__someMore!.three!;
      const at = scene.getObjectByName('offering')!.position;
      const ground = scene.getObjectByName('ground-terrain') as unknown as {
        geometry: { index: { count: number; getX(i: number): number }; attributes: Record<string, unknown> };
        localToWorld(v: typeof at): typeof at;
      };
      const { index, attributes } = ground.geometry;
      const corner = (i: number): typeof at =>
        ground.localToWorld(at.clone().fromBufferAttribute(attributes['position'] as never, index.getX(i)));
      let under = NaN;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        const whole = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        const u = ((b.z - c.z) * (at.x - c.x) + (c.x - b.x) * (at.z - c.z)) / whole;
        const v = ((c.z - a.z) * (at.x - c.x) + (a.x - c.x) * (at.z - c.z)) / whole;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) under = u * a.y + v * b.y + (1 - u - v) * c.y;
      }
      return { above: at.y - under, under, heights: (window as unknown as { __heights: number[] }).__heights };
    });
    expect(Math.abs(lies.under), 'the ground is flat here, and this proves nothing').toBeGreaterThan(0.1);
    expect(lies.above, 'it is not on the ground').toBeGreaterThan(0);
    expect(lies.above, 'it is not on the ground').toBeLessThan(0.04);
    // Put down, and not simply there: it starts at about the height of a hand.
    expect(lies.heights[0]! - lies.under, 'it went from the hand to the ground in one frame').toBeGreaterThan(0.4);

    /*
     * Then turned to look at it, with the keys a player would use.
     *
     * Worth doing rather than screenshotting whatever the body happened to be
     * facing: the first version of this photographed the treeline, and the
     * thing being examined — a s'more lying in the duff, lit by a fire a metre
     * away — was behind the camera the whole time.
     */
    for (let turn = 0; turn < 30; turn++) {
      const off = await page.evaluate(
        ([x, z]) => {
          const player = window.__someMore!.player!;
          const wanted = Math.atan2((z as number) - player.position.z, (x as number) - player.position.x);
          let delta = wanted - player.facing;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          return delta;
        },
        [placed!.x, placed!.z] as const,
      );
      if (Math.abs(off) < 0.12) break;
      await page.keyboard.down(off > 0 ? 'ArrowRight' : 'ArrowLeft');
      await page.waitForTimeout(Math.min(400, Math.max(60, Math.abs(off) * 260)));
      await page.keyboard.up(off > 0 ? 'ArrowRight' : 'ArrowLeft');
      await page.waitForTimeout(90);
    }
    // And down, because that is where the ground is.
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(1400);
    await page.keyboard.up('ArrowDown');
    await page.waitForTimeout(400);
    await capture(page, 'offering-left');

    /*
     * Every line the world says, kept as it is said.
     *
     * Sampling the notice does not work, and the reason is worth writing down:
     * the world goes on talking — the weather, the fire, a car on the loop
     * road — so reading the channel a minute after the s'more went got the
     * rain, and reading it ten seconds after was the same mistake with better
     * odds. The channel is recorded rather than sampled.
     */
    await page.evaluate(() => {
      const store = window.__someMore!.store as unknown as {
        setNotice: (line: string | null) => void;
      };
      const said: string[] = [];
      (window as unknown as { __said: string[] }).__said = said;
      const original = store.setNotice.bind(store);
      store.setNotice = (line: string | null): void => {
        if (line !== null) said.push(line);
        original(line);
      };
    });

    /*
     * The evening, fast-forwarded through the same `stepRitual` the render loop
     * steps. Something coming for it is not instant and should not be: it has
     * to be drawn in, settle, and decide it is brave enough.
     */
    let gone = false;
    for (let slice = 0; slice < 40 && !gone; slice++) {
      gone = await page.evaluate(() => {
        window.__someMore!.actions['advanceSeconds']!(60);
        return window.__someMore!.store.state.ritual.offering === null;
      });
    }
    expect(gone, 'nothing came for it all night').toBe(true);

    /*
     * Then waited for rather than read straight away. The simulation records
     * what took it; the interface says so on its next frame, and this loop has
     * just run a whole evening between two of those. Reading immediately
     * passed most times and not all, which is the worst kind of test.
     *
     * Matched against the line the world composes rather than a copy kept
     * here — the same discipline the hearth test needed after its first
     * version passed on the campsite's description of its own ground.
     */
    const wanted = await page.evaluate(() =>
      window.__someMore!.describeOffering!({ label: 'a fox' }),
    );
    const tail = wanted.slice(wanted.indexOf(' took it'));
    await page.waitForFunction(
      (ending) => (window as unknown as { __said: string[] }).__said.some((line) => line.endsWith(ending)),
      tail,
      { timeout: 15_000 },
    );
    const said = (
      await page.evaluate(() => (window as unknown as { __said: string[] }).__said)
    ).find((line) => line.endsWith(tail))!;
    // eslint-disable-next-line no-console
    console.log(`  notice: ${JSON.stringify(said)}`);
    expect(said, 'the offering reported a number').not.toMatch(/\d/);
    expect(said.toLowerCase(), 'the world thanked the player').not.toMatch(/thank|reward|earn/);

    await capture(page, 'offering-taken');
  });
});
