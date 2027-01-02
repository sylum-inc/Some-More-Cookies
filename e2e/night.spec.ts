/**
 * Can you see anything?
 *
 * Measuring the running product found the campsite unnavigable once the fire
 * burned down to coals: mean frame luminance around 3/255 and roughly one
 * pixel in a thousand above the visible floor, with the entire lower half of
 * the frame — the ground you walk on — at pure black.
 *
 * The cause was not the light levels on their own. The PS1 pipeline quantises
 * colour to 5 bits per channel (ADR-0003), so anything below about 8/255
 * snaps to zero: a night lit to 3/255 does not render as a very dark night,
 * it renders as nothing at all. The night now sits above that floor, lit by
 * the real moon for the date, and this test is what stops it sliding back
 * under.
 *
 * It deliberately asserts a *band*, not a minimum. A campsite at midnight
 * that reads as brightly as one at dusk has lost the thing the whole product
 * is about, so being too bright fails too.
 */

import { expect, test } from '@playwright/test';
import { farStorm, stormWay } from '@somemore/sim';
import { openHeld } from './heldClock.js';
import { openWorld, waitForCameraStill } from './stages.js';
import { FULL_MOON, LONG_NIGHT, MOONLESS, act, advanceSeconds, advanceUntil, bringOn, capture, holdWeather, pinNight, standBeside, waitForWorld } from './helpers.js';

/** Mean luminance and the fraction of pixels above the quantisation floor. */
async function measure(page: import('@playwright/test').Page): Promise<{
  mean: number;
  litFraction: number;
  groundMean: number;
}> {
  return page.evaluate(() => {
    const three = window.__someMore?.three as
      | { gl: { domElement: HTMLCanvasElement; render: (s: unknown, c: unknown) => void }; scene: unknown; camera: unknown }
      | undefined;
    if (!three) throw new Error('no renderer');
    // A WebGL drawing buffer is cleared once composited, so the frame has to
    // be re-rendered synchronously before it can be read.
    three.gl.render(three.scene, three.camera);
    const off = document.createElement('canvas');
    off.width = 160;
    off.height = 100;
    const ctx = off.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(three.gl.domElement, 0, 0, off.width, off.height);
    const data = ctx.getImageData(0, 0, off.width, off.height).data;

    let sum = 0;
    let lit = 0;
    let groundSum = 0;
    let groundCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      const pixel = i / 4;
      const y = Math.floor(pixel / off.width);
      const l = 0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
      sum += l;
      if (l > 8) lit++;
      // The band just below the horizon: the ground you would be walking on,
      // rather than the very near foreground that is always in shadow.
      if (y > off.height * 0.5 && y < off.height * 0.8) {
        groundSum += l;
        groundCount++;
      }
    }
    const n = data.length / 4;
    return {
      mean: sum / n,
      litFraction: lit / n,
      groundMean: groundSum / Math.max(1, groundCount),
    };
  });
}

const CLEAR = { precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6 };

test.describe('the night is dark and legible', () => {
  /*
   * Both ends of the month, because they fail in opposite directions: with no
   * moon the danger is a black screen, and under a full one it is a night the
   * fire makes no difference to.
   */
  for (const [moon, date] of [
    ['no moon', MOONLESS],
    ['a full moon', FULL_MOON],
  ] as const) {
    test(`the ground is visible under ${moon} once the fire is out`, async ({ page }) => {
      await pinNight(page, date);
      await page.goto('/?camp=camp-night&env=pine_hollow');
      await page.waitForFunction(() => Boolean(window.__someMore?.three));
      await page.waitForTimeout(1500);

      // Walked in the way a player walks in: the arrival is a real animation
      // that moves the camera, so skipping it would measure the wrong frame.
      await page.mouse.click(512, 420);
      await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
      await holdWeather(page, 'clear', CLEAR);
      // On a busy machine the first second after the arrival can be two frames
      // long, and a fire that has not been drawn yet lights nothing.
      await waitForCameraStill(page);
      await page.waitForTimeout(1500);

      const flame = await page.evaluate(() => window.__someMore!.store.state.ritual.fire.flame);
      const lit = await measure(page);
      await page.screenshot({ path: `artifacts/screenshots/night-lit-${moon.replace(/ /g, '-')}.png` });
      // A burning fire is the brightest thing in the world, and by a long way.
      expect(lit.mean).toBeGreaterThan(5);

      // Burn it down to nothing. Twenty-five simulated minutes with no fuel is
      // well past coals.
      await advanceSeconds(page, 1500);
      await holdWeather(page, 'clear', CLEAR);
      await page.waitForTimeout(1500);
      const dark = await measure(page);
      // Kept deliberately: the numbers below say the night is legible, and this
      // is the frame a person can look at to check that they agree.
      await page.screenshot({ path: 'artifacts/screenshots/night-dark.png' });
      // eslint-disable-next-line no-console
      console.log(
        `  ${moon}: flame ${flame.toFixed(2)}, frame ${lit.mean.toFixed(1)} -> ${dark.mean.toFixed(1)}, ground ${lit.groundMean.toFixed(1)} -> ${dark.groundMean.toFixed(1)}`,
      );

      // The fire was the light: losing it must be a large, obvious loss. Asked
      // of the ground as well as the frame, since the sky is a third of the
      // frame and no fire lights it.
      expect(dark.mean).toBeLessThan(lit.mean);
      expect(dark.groundMean).toBeLessThan(lit.groundMean * 0.85);

      // But the world must not vanish. The ground you walk on has to survive
      // 5-bit quantisation, or exploring at night is exploring a black screen.
      expect(dark.groundMean).toBeGreaterThan(6);
      expect(dark.litFraction).toBeGreaterThan(0.08);

      // And it must still be night. A moonlit wood that reads as daylight is a
      // different product.
      expect(dark.mean).toBeLessThan(30);
    });
  }

  /**
   * The same question, asked where the fire is not.
   *
   * The test above measures the frame from beside the pit, where a burning
   * fire — or, once it is out, a bed of coals — is still doing most of the
   * lighting. It passed while a player who walked out to the treeline for
   * firewood was looking at four to seven out of 255: under the eight that
   * five-bit quantisation can represent at all, which is to say a black
   * rectangle. Going out for wood is now something the game asks people to
   * do, so the far side of the clearing has to be somewhere you can be.
   *
   * The player is placed rather than walked, deliberately: what is being
   * measured is the renderer, the walk is tested elsewhere, and putting the
   * camera exactly where the defect was is the point.
   */
  /*
   * It was a grey sheet. A lamp low over wet ground comes back off every dot of
   * it by as much, and there was more of that than there was of the floor, so on
   * the side the moon is on there was no floor: the lightest of it was 1.4 times
   * the darkest, where in the dry it is more than three.
   */
  test('in the rain the floor shines where the moon is, and is still the floor', async ({ page }) => {
    await pinNight(page, LONG_NIGHT);
    await openWorld(page, 'camp-night', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire', 40_000);
    await waitForCameraStill(page);

    /** The darkest and the lightest tenth of the floor that has the moon in it, under cloud either way. */
    const under = async (kind: 'overcast' | 'rain', precipitation: number): Promise<{ dark: number; light: number }> => {
      await holdWeather(page, kind, { precipitation, fog: 0.1, cloudCover: 0.95, windSpeed: 1.2 });
      await page.waitForTimeout(1500);
      // Over the litter, and as far down as the moon is up: where a lamp is, in anything wet.
      await page.evaluate(() => {
        const { player, three } = window.__someMore!;
        let moon = { x: 0, y: 0, z: 0 };
        three!.scene.traverse((object) => {
          const light = object as unknown as { isDirectionalLight?: boolean; intensity: number; position: typeof moon };
          if (light.isDirectionalLight && light.intensity > 0) moon = light.position;
        });
        Object.assign(player!.position, { x: 4, z: -2 });
        Object.assign(player!, { facing: Math.atan2(moon.z, moon.x), pitch: -Math.atan2(moon.y, Math.hypot(moon.x, moon.z)), moveTarget: null });
      });
      await waitForCameraStill(page);
      const read = await page.evaluate(() => {
        const { gl, scene, camera } = window.__someMore!.three! as unknown as {
          gl: { domElement: HTMLCanvasElement; render(scene: unknown, camera: unknown): void };
          scene: { getObjectByName(name: string): { visible: boolean } };
          camera: unknown;
        };
        // What is in the air is not the floor.
        const rain = scene.getObjectByName('precipitation-rain');
        const falling = rain.visible;
        rain.visible = false;
        gl.render(scene, camera);
        const { width, height } = gl.domElement;
        const copy = document.createElement('canvas');
        Object.assign(copy, { width, height });
        const ctx = copy.getContext('2d')!;
        ctx.drawImage(gl.domElement, 0, 0);
        rain.visible = falling;
        const { data } = ctx.getImageData(Math.round(width * 0.35), Math.round(height * 0.35), Math.round(width * 0.3), Math.round(height * 0.3));
        const dots: number[] = [];
        for (let i = 0; i < data.length; i += 4) dots.push(0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!);
        dots.sort((a, b) => a - b);
        return { dark: dots[Math.floor(dots.length * 0.1)]!, light: dots[Math.floor(dots.length * 0.9)]! };
      });
      await page.screenshot({ path: `artifacts/screenshots/night-floor-${kind}.png` });
      return read;
    };
    const dry = await under('overcast', 0);
    const wet = await under('rain', 0.6);
    // eslint-disable-next-line no-console
    console.log(`  the floor under the moon: ${dry.dark.toFixed(1)} to ${dry.light.toFixed(1)} in the dry, ${wet.dark.toFixed(1)} to ${wet.light.toFixed(1)} in the wet`);
    expect(wet.light, 'it shines').toBeGreaterThan(dry.light * 1.2);
    expect(wet.light / wet.dark, 'and there is as much in it as there was').toBeGreaterThan((dry.light / dry.dark) * 0.9);
  });

  test('the far side of the clearing is a dark wood, not a black rectangle', async ({ page }) => {
    await pinNight(page, MOONLESS);
    await page.goto('/?camp=camp-night&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1500);
    await page.mouse.click(512, 420);
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    await page.waitForTimeout(1200);

    // Out to the treeline, looking away from camp, with the fire burned out.
    await advanceSeconds(page, 1500);
    await page.evaluate(() => {
      const p = window.__someMore!.player!;
      p.position.x = 9.5;
      p.position.z = 4.2;
      p.facing = Math.atan2(p.position.z, p.position.x);
      p.pitch = -0.18;
    });

    /*
     * In bad weather too, which is where it was actually broken.
     *
     * Cloud takes most of the moonlight floor away, so a clear night is the
     * easy case. It was also the only one measured: the ground out here read
     * 2.1 under overcast, 1.4 in rain and 1.3 in a storm, against the floor of
     * 6 below, for as long as this test had been passing.
     */
    const skies = [
      ['clear', CLEAR],
      ['overcast', { precipitation: 0, fog: 0.12, cloudCover: 0.92, windSpeed: 1.2 }],
      ['rain', { precipitation: 0.7, fog: 0.3, cloudCover: 1, windSpeed: 2.2 }],
      ['storm', { precipitation: 1, fog: 0.35, cloudCover: 1, windSpeed: 4.4 }],
      ['snow', { precipitation: 0.5, fog: 0.45, cloudCover: 0.95, windSpeed: 1.3 }],
    ] as const;
    for (const [kind, scalars] of skies) {
      await holdWeather(page, kind, scalars);
      await page.waitForTimeout(4000);
      let away = await measure(page);
      // A storm has lightning in it, a tenth of a second or so of every nine. A
      // look that lands on it is of the lightning. If it is never dark between
      // one and the next, that is still a failure.
      for (let look = 0; kind === 'storm' && away.mean >= 30 && look < 3; look++) {
        await page.waitForTimeout(700);
        away = await measure(page);
      }
      if (kind === 'clear') await page.screenshot({ path: 'artifacts/screenshots/night-treeline.png' });
      // eslint-disable-next-line no-console
      console.log(`  treeline, ${kind}: frame ${away.mean.toFixed(1)}, ground ${away.groundMean.toFixed(1)}`);

      // Above the floor the pipeline can actually represent, and enough of the
      // frame with it that the wood has shapes in it.
      expect(away.groundMean, kind).toBeGreaterThan(6);
      expect(away.mean, kind).toBeGreaterThan(6);
      expect(away.litFraction, kind).toBeGreaterThan(0.08);
      // Still night, and still darker than standing at a fire. Snow has a
      // ceiling of its own, set by looking at the frame at 50 and finding a
      // blue, legible night: a snowed wood under cloud really is a pale one.
      if (kind !== 'snow') expect(away.mean, kind).toBeLessThan(30);
      else expect(away.mean, kind).toBeLessThan(60);
    }
  });

  /**
   * The night going by, in pictures.
   *
   * A session carries a whole turn of the sky, so the moon genuinely crosses
   * and goes down and the cold genuinely arrives. This used to end "the one
   * thing that must never happen is the sun coming up over the campfire" — and
   * that was right while the world was always night. The sun comes up now, and
   * what protects the ritual is that the ritual is refused outside the dark
   * rather than that the sun is forbidden. The only honest way to check either
   * is still to look.
   */
  test('the sky moves through the night, and the night ends', async ({ page }) => {
    /*
     * An autumn night, because this samples at fixed minutes and nights are not
     * all one length. The last frame is taken 81 minutes in: well into the
     * morning in September, and still three minutes short of sunrise in
     * December, when the night runs twenty minutes longer. The night itself
     * always ends by the sun; `sunclock.test.ts` holds that for every month.
     */
    await pinNight(page, MOONLESS);
    await page.goto('/?camp=camp-arc&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1500);
    await page.mouse.click(512, 420);
    await waitForWorld(page, "r.stage === 'at-fire'", 'arrival', 40_000);
    await page.waitForTimeout(1200);

    const readSky = () =>
      page.evaluate(() => {
        const r = window.__someMore!.store.state.ritual as unknown as {
          window: string;
          weather: { temperatureC: number };
          stargazing: { sky: { moon: { altitude: number; azimuth: number } } };
        };
        return {
          window: r.window,
          tempC: r.weather.temperatureC,
          moonAltitude: r.stargazing.sky.moon.altitude,
          moonAzimuth: r.stargazing.sky.moon.azimuth,
        };
      });

    const shots: {
      window: string;
      tempC: number;
      moonAltitude: number;
      moonAzimuth: number;
      mean: number;
    }[] = [];
    for (let step = 0; step < 4; step++) {
      const sky = await readSky();
      const frame = await measure(page);
      shots.push({ ...sky, mean: frame.mean });
      await page.screenshot({ path: `artifacts/screenshots/night-arc-${step}-${sky.window}.png` });
      // Fourteen minutes: one whole part of the night.
      await advanceSeconds(page, 14 * 60);
      await page.waitForTimeout(900);
    }

    const windows = shots.map((s) => s.window);
    // eslint-disable-next-line no-console
    console.log(`  windows: ${windows.join(' → ')}`);
    // The night moved. It did not sit at one hour of one evening for an hour.
    expect(new Set(windows).size, `sat still at ${windows.join(',')}`).toBeGreaterThan(1);

    // It got colder doing it.
    expect(shots[shots.length - 1]!.tempC).toBeLessThan(shots[0]!.tempC - 2);

    /*
     * The moon is somewhere else than it was — measured across both angles.
     *
     * Altitude alone is not enough and was quietly tuned to one night: a moon
     * near the top or the bottom of its arc barely changes height for hours
     * while crossing the sky at fifteen degrees an hour. Now that the sky's
     * epoch is solved from the requested window rather than fixed, "one night"
     * is not a safe assumption.
     */
    const first = shots[0]!;
    const last = shots[shots.length - 1]!;
    const moonMoved =
      Math.abs(last.moonAltitude - first.moonAltitude) +
      Math.abs(last.moonAzimuth - first.moonAzimuth);
    expect(moonMoved, 'the sky stood still').toBeGreaterThan(0.3);

    /*
     * And the dark parts are dark.
     *
     * This used to be "at no point did it become daytime", applied to every
     * shot — which was safe only because the sky never changed: dusk and
     * midnight rendered as the same pixels. Dusk is genuinely brighter than
     * deep night now, so what is checked is the claim that was actually meant.
     */
    const deepNight = shots.filter((shot) => shot.window === 'deep-night');
    expect(deepNight.length, 'the run never reached deep night').toBeGreaterThan(0);
    for (const shot of deepNight) expect(shot.mean, 'the middle of the night was daylight').toBeLessThan(34);

    /*
     * And then it runs out.
     *
     * `windowAt` used to clamp at dawn, which was the end of the story: a
     * session left running sat in a permanent sunrise with every activity
     * available for ever. The clock is the sun now, so it keeps going — and
     * the thing that ends is the evening, not the session.
     */
    await advanceSeconds(page, 25 * 60);
    await page.waitForTimeout(900);
    const morning = await page.evaluate(() => {
      const store = window.__someMore!.store;
      return { over: store.state.ritual.nightOver, stage: store.state.ritual.stage };
    });
    expect(morning.over, 'the night never ended').toBe(true);
    await page.evaluate(() => window.__someMore!.actions['beginRoasting']!());
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(() => window.__someMore!.store.state.ritual.stage),
      'the ritual started again in the morning',
    ).toBe(morning.stage);
    // And it is visibly daytime, which is the half that used to be forbidden.
    const day = (await measure(page)).mean;
    const darkest = Math.min(...deepNight.map((shot) => shot.mean));
    expect(day, 'the sun came up and nothing changed').toBeGreaterThan(40);
    expect(day, 'the morning was no brighter than the night').toBeGreaterThan(darkest * 2);
    await page.screenshot({ path: 'artifacts/screenshots/night-arc-4-over.png' });
  });
});

/**
 * What the picture does when it is swung round, and what it is seen through.
 *
 * Asked of the pixels: the frame as it stands against the same frame without
 * it, in dots that came out different. Both only ever add light.
 */
test.describe('a picture that is swung round', () => {
  interface Swung {
    /** Dots with more light in them, and dots with less. */
    more: number;
    less: number;
  }

  const swung = (page: import('@playwright/test').Page, looking: { at: number; up: number; rate: number }): Promise<Swung> =>
    page.evaluate(
      ({ at, up, rate }) =>
        new Promise<Swung>((done) => {
          const { player, three } = window.__someMore!;
          const { gl, scene, camera } = three!;
          const context = gl.getContext();
          const { drawingBufferWidth: w, drawingBufferHeight: h } = context;
          const swing = scene.getObjectByName('swing')!;
          const frame = (visible: boolean): Uint8Array => {
            swing.visible = visible;
            gl.render(scene, camera);
            const pixels = new Uint8Array(w * h * 4);
            context.readPixels(0, 0, w, h, context.RGBA, context.UNSIGNED_BYTE, pixels);
            return pixels;
          };
          let last = performance.now();
          let turned = 0;
          player!.pitch = up;
          player!.facing = at - rate;
          const step = (now: number): void => {
            const dt = Math.min(0.12, (now - last) / 1000);
            last = now;
            turned += dt;
            player!.moveTarget = null;
            // Goes past it at an even pace a second in, on however few frames.
            player!.facing = at + rate * (turned - 1);
            if (turned < 1) return void requestAnimationFrame(step);
            requestAnimationFrame(() => {
              const has = swing.visible;
              const [on, off] = [frame(has), frame(false)];
              swing.visible = has;
              let [more, less] = [0, 0];
              for (let i = 0; i < on.length; i += 4) {
                const by = on[i]! + on[i + 1]! + on[i + 2]! - off[i]! - off[i + 1]! - off[i + 2]!;
                if (by > 0) more += 1;
                if (by < 0) less += 1;
              }
              done({ more, less });
            });
          };
          requestAnimationFrame(step);
        }),
      looking,
    );

  test('streaks as they turn, flares in the moon, and does neither for somebody who has asked for less', async ({ page }) => {
    await pinNight(page, FULL_MOON);
    await page.goto('/?camp=camp-swing&env=longlight_shore');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire');
    await waitForCameraStill(page);
    await holdWeather(page, 'clear', CLEAR);
    await page.evaluate(() => {
      const { position } = window.__someMore!.player!;
      [position.x, position.z] = [2.6, 0];
    });
    await page.waitForTimeout(1500);

    const moon = await page.evaluate(() => {
      let way: { x: number; y: number; z: number } | null = null;
      window.__someMore!.three!.scene.traverse((object) => {
        const { uniforms } = ((object as unknown as { material?: { uniforms?: Record<string, { value: typeof way }> } }).material ?? {});
        way ??= uniforms?.uMoonWay?.value ?? null;
      });
      const { x, y, z } = way!;
      return { at: Math.atan2(z, x), up: Math.asin(y) };
    });
    const fire = { at: Math.PI, up: -0.2 };
    const still = await swung(page, { ...fire, rate: 0 });
    const turning = await swung(page, { ...fire, rate: 2.4 });
    const under = await swung(page, { at: moon.at + 0.2, up: Math.min(1.2, moon.up - 0.15), rate: 0 });
    await page.evaluate(() => window.__someMore!.store.updateRender({ reducedMotion: true }));
    const asked = await swung(page, { ...fire, rate: 2.4 });
    const askedUnder = await swung(page, { at: moon.at + 0.2, up: Math.min(1.2, moon.up - 0.15), rate: 0 });
    console.log(`  dots with more light: still ${still.more}, turning ${turning.more}, under the moon ${under.more}; with less motion ${asked.more} and ${askedUnder.more}`);

    expect(still.more, 'standing still at the fire').toBe(0);
    expect(turning.more, 'turning past the fire').toBeGreaterThan(300);
    expect(under.more, 'looking near the moon').toBeGreaterThan(300);
    expect([still.less, turning.less, under.less], 'it took light away').toEqual([0, 0, 0]);
    expect([asked.more, askedUnder.more], 'with less motion asked for').toEqual([0, 0]);
  });

  /*
   * "The light on the point, sweeping. It reaches you before the fire does, and
   * for a second it is the only thing in the world." For a long time it was a
   * dot a long way off that got brighter and dimmer, and the camp never knew.
   */
  test('the light on the point comes round to the camp once in nine seconds, and stays where it is for somebody who has asked for less', async ({ page }) => {
    const time = await openHeld(page, { camp: 'camp-night', env: 'longlight_shore', quality: 'mid', at: MOONLESS });
    await act(page, 'arrive');
    await advanceSeconds(page, 1500);
    await holdWeather(page, 'clear', CLEAR);
    await page.evaluate(() => {
      // With their back to the sea, so that what is in front of them is the beach, and the trees behind it.
      const { player, store } = window.__someMore! as unknown as {
        player: { position: { x: number; z: number }; facing: number; pitch: number; moveTarget: unknown };
        store: { state: { ritual: { water: { shore: { bearing: number } } } } };
      };
      const { bearing } = store.state.ritual.water.shore;
      Object.assign(player.position, { x: Math.cos(bearing) * 3, z: Math.sin(bearing) * 3 });
      Object.assign(player, { facing: bearing + Math.PI, pitch: -0.1, moveTarget: null });
    });
    await time.pass(4000);
    /** How light it is in front of them, a quarter of a second at a time, for as long as it takes to go round. */
    const aTurn = async (): Promise<number[]> => {
      const light: number[] = [];
      for (let quarter = 0; quarter < 36; quarter += 1) {
        await time.pass(250);
        light.push((await measure(page)).groundMean);
      }
      return light;
    };
    const turning = await aTurn();
    await capture(page, 'night-the-light-on-the-point');
    await page.evaluate(() => window.__someMore!.store.updateRender({ reducedMotion: true }));
    await time.pass(1000);
    const still = await aTurn();
    const dark = (all: readonly number[]): number => [...all].sort((a, b) => a - b)[18]!;
    const on = turning.map((light) => light > dark(turning) * 1.05);
    console.log(`  in front of them, a turn of it: ${turning.map((light) => light.toFixed(1)).join(' ')}; and with less motion ${Math.min(...still).toFixed(1)} to ${Math.max(...still).toFixed(1)}`);

    expect(on.filter((now, i) => now && !on[(i + 35) % 36]), 'times it came round').toHaveLength(1);
    expect(on.filter(Boolean).length, 'quarters of a second it was on them').toBeLessThan(5);
    expect(Math.max(...turning)).toBeGreaterThan(dark(turning) * 1.12);
    expect(Math.max(...still) / Math.min(...still), 'with less motion asked for').toBeLessThan(1.03);
  });

  /** How much greener than it is red or blue, on average, over a band of the picture: 0 is the top of it and 1 is the bottom. */
  const greenness = (page: import('@playwright/test').Page, from: number, to: number): Promise<number> =>
    page.evaluate(
      ([from, to]) => {
        const { gl, scene, camera } = window.__someMore!.three! as unknown as {
          gl: { domElement: HTMLCanvasElement; render: (s: unknown, c: unknown) => void };
          scene: unknown;
          camera: unknown;
        };
        gl.render(scene, camera);
        const { width, height } = gl.domElement;
        const flat = document.createElement('canvas');
        Object.assign(flat, { width, height });
        const context = flat.getContext('2d')!;
        context.drawImage(gl.domElement, 0, 0);
        const top = Math.floor(height * from!);
        const { data } = context.getImageData(0, top, width, Math.ceil(height * to!) - top);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += Math.max(0, data[i + 1]! - Math.max(data[i]!, data[i + 2]!));
        return sum / (data.length / 4);
      },
      [from, to],
    );

  test('an aurora is in the sky, and in the lake under it, and then it is not', async ({ page }) => {
    await pinNight(page, MOONLESS);
    await page.goto('/?camp=camp-night&env=loonwater_narrows');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire');
    await holdWeather(page, 'clear', CLEAR);
    await page.evaluate(() => {
      const { player, walkable } = window.__someMore! as unknown as {
        player: { position: { x: number; z: number }; facing: number; pitch: number };
        walkable: { basin: { bearing: number; distanceM: number } };
      };
      const { bearing, distanceM } = walkable.basin;
      const back = distanceM - 1.2;
      Object.assign(player.position, { x: Math.cos(bearing) * back, z: Math.sin(bearing) * back });
      Object.assign(player, { facing: bearing, pitch: -0.05 });
    });
    const during = (skyEvent: 'aurora' | 'none') =>
      page.evaluate((skyEvent) => {
        const { weather } = window.__someMore!.store.state.ritual;
        // Lately, so that it is there now, and for as long as this takes.
        Object.assign(weather, { darkness: 1, skyEvent, skyEventAge: 100, skyEventSeconds: 1e6 });
      }, skyEvent);

    await during('none');
    await page.waitForTimeout(700);
    const before = { sky: await greenness(page, 0, 0.3), lake: await greenness(page, 0.52, 0.72) };
    await during('aurora');
    await page.waitForTimeout(700);
    const under = { sky: await greenness(page, 0, 0.3), lake: await greenness(page, 0.52, 0.72) };
    await during('none');
    await page.waitForTimeout(700);
    const after = { sky: await greenness(page, 0, 0.3), lake: await greenness(page, 0.52, 0.72) };
    console.log(`  greener by: sky ${before.sky.toFixed(1)} -> ${under.sky.toFixed(1)} -> ${after.sky.toFixed(1)}, lake ${before.lake.toFixed(1)} -> ${under.lake.toFixed(1)} -> ${after.lake.toFixed(1)}`);

    // It swells and sinks, and this may have been the least of it: 8 and 3 in the middle.
    expect(under.sky, 'in the sky').toBeGreaterThan(before.sky + 2.5);
    expect(under.lake, 'in the lake').toBeGreaterThan(before.lake + 0.8);
    expect(after.sky).toBeLessThan(before.sky + 1);
    expect(after.lake).toBeLessThan(before.lake + 1);
  });
});

/*
 * "The light across the water goes out. Nothing else changes." It was said, to
 * somebody who had sat still for long enough, with the light still on. There were
 * eighteen of those. Now it goes out, and then it is said.
 */
test.describe('what takes place', () => {
  type Thing = {
    visible: boolean;
    intensity?: number;
    parent: Thing;
    children: Thing[];
    matrixWorld: { elements: number[] };
    geometry: { getAttribute: (name: string) => Record<'getX' | 'getY' | 'getZ', (i: number) => number> };
  };
  type Seen = {
    three: {
      gl: { domElement: HTMLCanvasElement; render: (scene: unknown, camera: unknown) => void };
      scene: { getObjectByName: (name: string) => Thing };
      camera: unknown;
    };
    player: { position: { x: number; z: number }; facing: number; pitch: number; moveTarget: unknown };
  };
  /** How many dots of the picture are that much redder for there being such a thing in it. Or less red than that, for something that may be darker than what is behind it. */
  const dotsOf = (page: import('@playwright/test').Page, name: string, least: number, darker = false): Promise<number> =>
    page.evaluate(([name, least, darker]) => {
      const { gl, scene, camera } = (window.__someMore as unknown as Seen).three;
      const far = scene.getObjectByName(name);
      const { width, height } = gl.domElement;
      const flat = document.createElement('canvas');
      Object.assign(flat, { width, height });
      const context = flat.getContext('2d', { willReadFrequently: true })!;
      const shown = far.visible;
      // The same picture with and without.
      const [on, off] = [shown, false].map((visible) => {
        far.visible = visible;
        gl.render(scene, camera);
        context.drawImage(gl.domElement, 0, 0);
        return context.getImageData(0, 0, width, height).data;
      });
      far.visible = shown;
      let dots = 0;
      for (let i = 0; i < on!.length; i += 4) {
        const by = on![i]! - off![i]!;
        if ((darker ? Math.abs(by) : by) > least) dots += 1;
      }
      return dots;
    }, [name, least, darker] as const);
  /** And for a light a long way off. */
  const dotsFarOff = (page: import('@playwright/test').Page): Promise<number> => dotsOf(page, 'far-lights', 60);
  /** There, and looking at that, or so far round from it. */
  const lookingFrom = async (page: import('@playwright/test').Page, [x, z]: readonly [number, number], at: readonly [number, number, number], by = 0): Promise<void> => {
    await page.evaluate(([x, z, at, by]) => {
      const { player } = window.__someMore as unknown as Seen;
      const [dx, dz] = [at[0] - x, at[2] - z];
      Object.assign(player.position, { x, z });
      Object.assign(player, { facing: Math.atan2(dz, dx) + by, pitch: by === 0 ? Math.atan2(at[1] - 1.58, Math.hypot(dx, dz)) : 0, moveTarget: null });
    }, [x, z, at, by] as const);
    await page.waitForTimeout(600);
  };
  /** By the fire, and so far round from where the first of them is, or is going to be. */
  const turnedFromIt = async (page: import('@playwright/test').Page, by: number): Promise<void> => {
    await page.evaluate((by) => {
      const { three, player } = window.__someMore as unknown as Seen;
      const corners = three.scene.getObjectByName('far-lights').geometry.getAttribute('position');
      const [x, y, z] = (['getX', 'getY', 'getZ'] as const).map((of) => [0, 1, 2, 3].reduce((sum, i) => sum + corners[of](i), 0));
      Object.assign(player.position, { x: 1.2, z: 2.2 });
      Object.assign(player, { facing: Math.atan2(z!, x!) + by, pitch: by === 0 ? Math.atan2(y!, Math.hypot(x!, z!)) : 0, moveTarget: null });
    }, by);
    await page.waitForTimeout(600);
  };
  /** Goes up to it for the first time tonight, and looks at it. */
  const goUpTo = async (page: import('@playwright/test').Page, landmark: string): Promise<void> => {
    await standBeside(page, landmark);
    await page.evaluate((landmark) => (window.__someMore!.store.state.ritual.landmarks.find(({ id }) => id === landmark)!.introduced = false), landmark);
    await expect(page.getByTestId('reach')).toHaveAccessibleName(/^Look at/);
    await page.getByTestId('reach').click();
  };
  const byTheFire = async (page: import('@playwright/test').Page, campsite: string): Promise<void> => {
    await pinNight(page, MOONLESS);
    await openWorld(page, 'camp-night', campsite);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire');
    await holdWeather(page, 'clear', CLEAR);
  };

  /** And on another evening, with everything that they had with them on this one. */
  const comeBackOnAnother = async (page: import('@playwright/test').Page): Promise<void> => {
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1500);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire again');
    await holdWeather(page, 'clear', CLEAR);
  };

  test('a light goes out while somebody is looking at it, and then they are told', async ({ page }) => {
    await byTheFire(page, 'cicada_bottoms');
    const notice = page.getByTestId('notice');
    await turnedFromIt(page, Math.PI);
    await bringOn(page, 'cb_the_far_light_goes_out');
    await waitForWorld(page, 'r.discovery.happenings.length > 0', 'it to be about to');
    // It does not go out for nobody.
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.discovery.happenings[0]!.waits)).toBe(true);

    await turnedFromIt(page, 0);
    expect(await dotsFarOff(page), 'dots of it, to begin with').toBeGreaterThan(0);
    await waitForWorld(page, 'r.discovery.happenings[0].seconds > 0.2', 'it to go out');
    expect(await dotsFarOff(page), 'dots of it once it is out').toBe(0);
    await capture(page, 'night-the-far-light-is-out');
    await expect(notice).toContainText('The light across the water goes out.');

    // "It comes back on about twenty minutes later."
    await advanceSeconds(page, 118);
    await waitForWorld(page, 'r.discovery.happenings.length === 0', 'it to be over');
    await page.waitForTimeout(400);
    expect(await dotsFarOff(page), 'dots of it afterwards').toBeGreaterThan(0);
  });

  test('everything that comes out of the ground stops at once, and is told about when it has come back', async ({ page }) => {
    await byTheFire(page, 'ashfall_barrens');
    const vent = await page.evaluate(() => window.__someMore!.store.state.ritual.landmarks.find(({ id }) => id === 'steam_vents')!);
    await lookingFrom(page, [vent.x * 0.5, vent.z * 0.5], [vent.x, 1.1, vent.z]);
    const steam = (): Promise<number> => dotsOf(page, 'landmarks-steam', 5);
    const before = await steam();
    expect(before, 'dots of steam, to begin with').toBeGreaterThan(300);

    await bringOn(page, 'ab_the_ground_breathes');
    await expect(page.getByTestId('subtitle')).toContainText('[the hiss stops]');
    await expect(page.getByTestId('seen')).toContainText('The steam has gone from over all three vents');
    // What was in the air already goes on up, and there is nothing after it.
    await advanceSeconds(page, 30);
    expect(await steam(), 'dots of it with nothing coming out').toBe(0);
    await capture(page, 'night-nothing-comes-out-of-the-ground');

    await advanceSeconds(page, 56);
    await waitForWorld(page, 'r.discovery.happenings[0].seconds > 92.6', 'it to have come back');
    await expect(page.getByTestId('notice')).toContainText('The hiss stops, and you can hear the fire from here.');
    await page.waitForTimeout(2500);
    expect(await steam(), 'dots of it afterwards').toBeGreaterThan(before * 0.4);
  });

  test('a lantern is hung from the lamp post while nobody is looking, and it is there on the evening after', async ({ page }) => {
    await byTheFire(page, 'copperline_halt');
    const lantern = (): Promise<{ there: boolean; lit: boolean; at: [number, number, number] }> =>
      page.evaluate(() => {
        const { scene } = (window.__someMore as unknown as Seen).three;
        const [tin, lamp] = [scene.getObjectByName('post-lantern'), scene.getObjectByName('post-lamp')];
        const [x, y, z] = tin.matrixWorld.elements.slice(12, 15) as [number, number, number];
        return { there: tin.parent.visible, lit: lamp.children.some(({ intensity }) => (intensity ?? 0) > 0), at: [x, y - 0.3, z] };
      });
    const { at, ...atFirst } = await lantern();
    expect(atFirst).toEqual({ there: false, lit: false });

    // Not in front of them, however long they look.
    await lookingFrom(page, [1.9, 0.6], at);
    await bringOn(page, 'ch_the_lamp_lights');
    await waitForWorld(page, 'r.discovery.happenings.length > 0', 'it to be about to');
    await advanceSeconds(page, 90);
    expect(await lantern()).toMatchObject({ there: false, lit: false });
    expect(await dotsFarOff(page)).toBe(0);

    // They look round at something.
    await lookingFrom(page, [1.9, 0.6], at, Math.PI);
    await waitForWorld(page, '!r.discovery.happenings[0].waits', 'somebody to have hung it there');
    await expect(page.getByTestId('seen')).toContainText('There is a light on the lamp post, behind you');
    await lookingFrom(page, [1.9, 0.6], at);
    expect(await lantern()).toMatchObject({ there: true, lit: true });
    expect(await dotsFarOff(page)).toBeGreaterThan(5);
    await expect(page.getByTestId('notice')).toContainText('A hurricane lantern, hung on the bracket, burning steadily.');
    await capture(page, 'night-the-lamp-is-lit');

    // "The lantern stays on the bracket afterwards, unlit, and the glass is clean on every visit."
    await comeBackOnAnother(page);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.options.visitIndex)).toBe(2);
    expect(await lantern()).toMatchObject({ there: true, lit: false });
    await goUpTo(page, 'lamp_post');
    await expect(page.getByTestId('notice')).toContainText('A hurricane lantern.');
  });

  /** How light a piece of the picture is, 0..255, each of them that way from the eye and that far up, radians, and no more than a few degrees across. */
  const lightAt = (page: import('@playwright/test').Page, places: readonly (readonly [bearing: number, up: number])[]): Promise<number[]> =>
    page.evaluate((places) => {
      const { gl, scene, camera } = (window.__someMore as unknown as Seen).three;
      const { projectionMatrix, matrixWorldInverse } = camera as Record<'projectionMatrix' | 'matrixWorldInverse', { elements: number[] }>;
      const by = ({ elements: m }: { elements: number[] }, [x, y, z, w]: readonly number[]): number[] => [0, 1, 2, 3].map((i) => m[i]! * x! + m[i + 4]! * y! + m[i + 8]! * z! + m[i + 12]! * w!);
      const { width, height } = gl.domElement;
      const flat = document.createElement('canvas');
      Object.assign(flat, { width, height });
      const context = flat.getContext('2d', { willReadFrequently: true })!;
      gl.render(scene, camera);
      context.drawImage(gl.domElement, 0, 0);
      return places.map(([bearing, up]) => {
        // That way, and never mind how far.
        const [x, y, , w] = by(projectionMatrix, by(matrixWorldInverse, [Math.cos(bearing) * Math.cos(up), Math.sin(up), Math.sin(bearing) * Math.cos(up), 0]));
        const { data } = context.getImageData(Math.round((x! / w! / 2 + 0.5) * width) - 5, Math.round((0.5 - y! / w! / 2) * height) - 2, 11, 5);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
        return sum / (data.length / 4) / 3;
      });
    }, places);

  /*
   * For as long as there was a fog it was what distance faded to, and nothing else.
   * There were clouds in the sky over it with all their edges, and the cairn that
   * is built to be walked to in it could be seen from twice as far as that.
   */
  test('a fog comes down, and has the sky in it and all that is further off than a few metres, and is lit by the fire and the torch', async ({ page }) => {
    await byTheFire(page, 'foxglove_fells');
    const cairn = await page.evaluate(() => {
      const { x, z } = window.__someMore!.store.state.ritual.landmarks.find(({ id }) => id === 'the_cairn')!;
      return { x, z };
    });
    const out = Math.hypot(cairn.x, cairn.z);
    const way = Math.atan2(cairn.z, cairn.x);
    const from = (metres: number): readonly [number, number] => [cairn.x * (1 - metres / out), cairn.z * (1 - metres / out)];
    const upToIt = (metres: number): Promise<void> => lookingFrom(page, from(metres), [cairn.x, 1.3, cairn.z]);
    const ofIt = (): Promise<number> => dotsOf(page, 'the_cairn', 8, true);

    await upToIt(11);
    expect(await ofIt(), 'dots of the cairn on a clear evening, from eleven metres').toBeGreaterThan(250);
    await holdWeather(page, 'fog', { precipitation: 0.02, fog: 0.9, cloudCover: 0.7, windSpeed: 0.35 });
    await expect.poll(ofIt, { message: 'dots of it in the fog, from there' }).toBeLessThan(5);
    await upToIt(4);
    expect(await ofIt(), 'and from four').toBeGreaterThan(1500);
    await capture(page, 'night-the-cairn-in-the-fog');

    // Nothing to be seen overhead, with its back to the fire.
    await lookingFrom(page, from(10), [cairn.x, 1.58 + 10 * Math.tan(0.5), cairn.z]);
    const sky = await lightAt(page, [-0.5, -0.25, 0, 0.25, 0.5].flatMap((by) => [0.4, 0.5, 0.6].map((up) => [way + by, up] as const)));
    expect(Math.max(...sky) / Math.min(...sky), 'the lightest of what is overhead, by the darkest of it').toBeLessThan(1.25);

    // From as far off as that the fire is no more than a light in it.
    await lookingFrom(page, [Math.cos(0.9) * 12, Math.sin(0.9) * 12], [0, 1.5, 0]);
    const [toward, left, right] = await lightAt(page, [[0.9 + Math.PI, 0.04], [0.4 + Math.PI, 0.04], [1.4 + Math.PI, 0.04]]);
    expect(toward! / Math.max(left!, right!), 'how much lighter it is where the fire is').toBeGreaterThan(1.2);
    await capture(page, 'night-the-fire-in-the-fog');

    // "In fog the beam is a solid cone that ends."
    await lookingFrom(page, [Math.cos(0.9) * 8, Math.sin(0.9) * 8], [Math.cos(0.9) * 30, 1.58, Math.sin(0.9) * 30]);
    const beam = async (): Promise<number> => (await lightAt(page, [[0.9 - 0.22, -0.21]]))[0]!;
    const without = await beam();
    await page.keyboard.press('f');
    await expect.poll(async () => (await beam()) / without, { message: 'how much lighter it is in front of the torch' }).toBeGreaterThan(2);
    await capture(page, 'night-the-torch-in-the-fog');
    await page.keyboard.press('f');
    await expect.poll(async () => (await beam()) / without, { message: 'and when that is put out' }).toBeLessThan(1.1);
  });

  // "You walk up to the rise in thick fog and the waymark cairn is not on it. Ten metres further on, it is."
  test('the cairn is not where it always is, in a fog, and then there it is, and it is back before anybody can see that far', async ({ page }) => {
    await byTheFire(page, 'foxglove_fells');
    await comeBackOnAnother(page);
    const cairn = await page.evaluate(() => {
      const { x, z } = window.__someMore!.store.state.ritual.landmarks.find(({ id }) => id === 'the_cairn')!;
      return { x, z };
    });
    const out = Math.hypot(cairn.x, cairn.z);
    /** So many metres out from the fire on the way to it, looking on. */
    const along = async (metres: number, by = 0): Promise<void> => {
      const at = (far: number): readonly [number, number] => [(cairn.x * far) / out, (cairn.z * far) / out];
      const [x, z] = at(metres + 10);
      await lookingFrom(page, at(metres), [x, 1.58, z], by);
    };
    /** And on from there on foot, until that is so. */
    const walkOn = async (until: string): Promise<void> => {
      await page.keyboard.down('w');
      await page.waitForFunction(`(() => { const { store, player } = window.__someMore; const out = Math.hypot(player.position.x, player.position.z); return ${until}; })()`, null, { timeout: 60_000 });
      await page.keyboard.up('w');
      await page.waitForTimeout(400);
    };
    const ofIt = (): Promise<number> => dotsOf(page, 'the_cairn', 8, true);
    const HAS_IT = "r.discovery.happenings.some(({ secretId, waits }) => secretId === 'ff_the_fog_takes_the_cairn' && !waits)";
    const [reach, notice] = [page.getByTestId('reach'), page.getByTestId('notice')];

    await along(out - 6);
    expect(await ofIt(), 'dots of it on a clear evening, from six metres').toBeGreaterThan(1000);

    await along(3);
    // As thick as it gets up there.
    await page.evaluate(() => {
      const { weather } = window.__someMore!.store.state.ritual;
      weather.profile = { ...weather.profile, fogClosesToM: 6 };
    });
    await holdWeather(page, 'fog', { precipitation: 0.02, fog: 0.9, cloudCover: 0.7, windSpeed: 0.35 });
    await page.waitForTimeout(600);
    await advanceUntil(page, HAS_IT, 'the fog to have it', 400);
    // Nobody is told that anything has happened, because as far as they know nothing has.
    await along(out - 4);
    expect(await ofIt(), 'dots of it in the fog, from four metres short of where it is').toBeLessThan(5);
    await walkOn(`out > ${String(out + 0.6)}`);
    expect(await ofIt(), 'and from the very middle of that').toBeLessThan(5);
    await expect(reach).toHaveCount(0);
    await expect(notice.filter({ hasText: 'there it is' })).toHaveCount(0);

    await walkOn("store.state.ritual.discovery.happenings[0]?.told === true");
    await expect(notice).toContainText('Ten metres further on, there it is.');
    expect(await ofIt(), 'dots of it when they are told').toBeGreaterThan(400);
    await capture(page, 'night-ten-metres-further-on');
    await walkOn(`out > ${String(out + 9)}`);
    await expect(reach).toHaveAccessibleName('Look at the waymark cairn');

    // It does not go back while they are beside it, however well they can see.
    await holdWeather(page, 'clear', CLEAR);
    await page.waitForTimeout(3000);
    await expect(reach).toHaveAccessibleName('Look at the waymark cairn');
    await along(3, Math.PI);
    await waitForWorld(page, `!${HAS_IT}`, 'it to be back');
    await along(out - 6);
    expect(await ofIt(), 'dots of it where it always is').toBeGreaterThan(1000);
  });

  /** With a hand on the radio, and it has been tuned to somebody. */
  const tunedTo = async (page: import('@playwright/test').Page, station: string): Promise<void> => {
    await standBeside(page, 'radio', 0.9);
    await expect(page.getByTestId('reach')).toHaveAccessibleName('The radio');
    await page.keyboard.press('e');
    await expect(page.getByTestId('radio')).toBeVisible();
    await page.evaluate((station) => {
      const { radio } = window.__someMore!.store.state.ritual;
      const { band, dial } = radio.profile.stations.find(({ id }) => id === station)!;
      Object.assign(radio, { band, dial });
    }, station);
  };
  const comesIn = (page: import('@playwright/test').Page): Promise<{ id: string | null; clarity: number }> =>
    page.evaluate(() => {
      const { stationId: id, clarity } = window.__someMore!.store.state.ritual.radio.reception;
      return { id, clarity };
    });

  // "Broadcasts a dance band that has been dead for forty years. Gone the moment the fog lifts."
  test('a station is there while the fog is, and between two songs there is somebody in the room', async ({ page }) => {
    await byTheFire(page, 'foxglove_fells');
    const [subtitle, notice] = [page.getByTestId('subtitle'), page.getByTestId('notice')];
    await tunedTo(page, 'fog_station');
    await page.waitForTimeout(2000);
    expect((await comesIn(page)).clarity, 'how well it comes in on a clear evening').toBeLessThan(0.1);

    await holdWeather(page, 'fog', { precipitation: 0.02, fog: 0.9, cloudCover: 0.7, windSpeed: 0.35 });
    await expect(subtitle).toContainText('a dance band, on a worn record');
    await expect.poll(() => comesIn(page), { message: 'in the fog' }).toMatchObject({ id: 'fog_station' });
    expect((await comesIn(page)).clarity).toBeGreaterThan(0.4);

    // It is somewhere in a record, and nothing takes place until that has run out.
    await bringOn(page, 'ff_the_dance_band');
    await waitForWorld(page, 'r.discovery.happenings.length > 0', 'it to be about to');
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.discovery.happenings[0]!.waits)).toBe(true);
    await page.evaluate(() => {
      const on = window.__someMore!.store.state.ritual.radio.stations.find(({ spec }) => spec.id === 'fog_station')!;
      on.segmentElapsed = on.segment.durationSeconds - 3;
    });
    await expect(subtitle).toContainText('[a chair scrapes, and then four words]');
    await expect(notice).toContainText('somebody in the room scrapes a chair back');
    await capture(page, 'night-somebody-in-the-room');

    await holdWeather(page, 'clear', CLEAR);
    await expect.poll(async () => (await comesIn(page)).clarity, { message: 'and when it has lifted' }).toBeLessThan(0.1);
  });

  // "The carrier is carrying KCHL too, about four seconds late, from a room with someone in it. If you turn your radio off, the one in the carrier keeps playing."
  test('the radio that somebody left on in the hut is in the hum on theirs, and that one goes on when it is switched off', async ({ page }) => {
    await byTheFire(page, 'copperline_halt');
    const [reach, set] = [page.getByTestId('reach'), page.getByTestId('radio')];
    const otherOne = () => page.evaluate(() => window.__someMore!.store.state.ritual.otherSet!);
    expect(await otherOne()).toMatchObject({ on: true, station: 'kchl_1073' });
    await tunedTo(page, 'the_halt_carrier');
    await bringOn(page, 'ch_the_carrier_delay');
    await expect(page.getByTestId('subtitle')).toContainText('[a radio in the hum, four seconds late]');
    await expect(page.getByTestId('notice')).toContainText('The hum is playing KCHL too, four seconds late.');

    // Taken along, to see about that.
    await page.keyboard.press('n');
    await expect(set).toBeHidden();
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.radio.stands)).toBeNull();
    await standBeside(page, 'other-set', 0.7);
    await expect(reach).toHaveAccessibleName('Switch the other radio off');
    await page.waitForTimeout(800);
    await capture(page, 'night-the-radio-in-the-hut');
    // Its dial is a lamp, and the only thing in there that is as light as that.
    const lit = (): Promise<number> => dotsOf(page, 'other-set', 110);
    expect(await lit(), 'dots of its dial').toBeGreaterThan(100);
    await page.keyboard.press('e');
    await expect(reach).toHaveAccessibleName('Switch the other radio on');
    expect(await otherOne()).toMatchObject({ on: false });
    await expect.poll(lit, { message: 'and when it is off' }).toBeLessThan(5);
    // Theirs is as it was.
    expect(await comesIn(page)).toMatchObject({ id: 'the_halt_carrier' });
    await page.keyboard.press('e');
    expect(await otherOne()).toMatchObject({ on: true });
  });

  test('the middle snowfield lets go, and is another shape on every evening after', async ({ page }) => {
    await byTheFire(page, 'meltwater_cirque');
    const { bearing, distanceM } = await page.evaluate(() => window.__someMore!.store.state.ritual.water!.shore!);
    const way = bearing + 0.07;
    const wall = async (): Promise<{ field: number; gully: number; fan: number }> => {
      await lookingFrom(page, [Math.cos(bearing) * (distanceM - 2), Math.sin(bearing) * (distanceM - 2)], [Math.cos(way) * 400, 110, Math.sin(way) * 400]);
      const [field, gully, fan] = await lightAt(page, [[way - 0.02, 0.385], [way - 0.014, 0.27], [way - 0.014, 0.1]]);
      return { field: field!, gully: gully!, fan: fan! };
    };
    const changed = (is: Record<string, number>, was: Record<string, number>): number => Math.max(...Object.keys(is).map((what) => Math.abs(is[what]! / was[what]! - 1)));
    // The weather has only just been told to be like this, and the light takes a moment to come round to that.
    let before = await wall();
    await expect
      .poll(async () => {
        const was = before;
        before = await wall();
        return changed(before, was);
      })
      .toBeLessThan(0.004);
    // And then it is a wall, and looks the same for as long as nothing happens to it.
    await page.waitForTimeout(1500);
    expect(changed(await wall(), before)).toBeLessThan(0.02);

    await bringOn(page, 'mc_the_thaw');
    await expect(page.getByTestId('subtitle')).toContainText('[a long grinding, high on the headwall]');
    await expect(page.getByTestId('seen')).toContainText('Snow and dust coming down the headwall');
    await waitForWorld(page, 'r.discovery.happenings[0].seconds > 8', 'it to be on its way down');
    expect((await wall()).gully, 'the gully with the snow in it').toBeGreaterThan(before.gully * 1.07);
    await capture(page, 'night-the-snow-lets-go');
    await expect(page.getByTestId('notice')).toContainText('Something let go, high up.');

    await advanceSeconds(page, 50);
    await waitForWorld(page, 'r.discovery.happenings.length === 0', 'the last of the dust to settle');
    await page.waitForTimeout(600);
    const after = await wall();
    expect(after.field, 'where the snow was').toBeLessThan(before.field * 0.75);
    expect(after.fan, 'what is under it now').toBeGreaterThan(before.fan * 1.15);

    // "The debris fan is permanent, and the middle snowfield keeps its new shape on every future visit."
    await comeBackOnAnother(page);
    await page.waitForTimeout(600);
    const again = await wall();
    for (const what of ['field', 'fan'] as const) expect(Math.abs(again[what] / after[what] - 1), what).toBeLessThan(0.12);
    await goUpTo(page, 'snow_patches');
    await expect(page.getByTestId('notice')).toContainText('One night the middle one let go.');
  });

  /** How much of the ground in front of them is another colour than it was in the picture of it that was kept last. 0..1. */
  const groundMoved = (page: import('@playwright/test').Page, keep: boolean): Promise<number> =>
    page.evaluate((keep) => {
      const { gl, scene, camera } = (window.__someMore as unknown as Seen).three;
      const kept = window as unknown as { __kept?: Uint8ClampedArray };
      const { width, height } = gl.domElement;
      const flat = document.createElement('canvas');
      Object.assign(flat, { width, height });
      const context = flat.getContext('2d', { willReadFrequently: true })!;
      gl.render(scene, camera);
      context.drawImage(gl.domElement, 0, 0);
      const { data } = context.getImageData(0, Math.round(height * 0.66), width, Math.round(height * 0.3));
      const was = kept.__kept;
      if (keep || !was) kept.__kept = data;
      if (!was) return 0;
      let moved = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - was[i]!) + Math.abs(data[i + 1]! - was[i + 1]!) > 48) moved += 1;
      return moved / (data.length / 4);
    }, keep);

  test('a whole storm goes by, and lays the grass flat, and is told about once it is quiet', async ({ page }) => {
    await byTheFire(page, 'sweetgrass_coulee');
    // So that what has changed from one picture to the next is what the storm did.
    await page.evaluate(() => window.__someMore!.store.updateRender({ reducedMotion: true }));
    const from = stormWay(await page.evaluate(() => {
      const { weather, landmarks, water } = window.__someMore!.store.state.ritual;
      return JSON.parse(JSON.stringify({ weather: { profile: weather.profile }, landmarks: landmarks.map(({ id, x, z }) => ({ id, x, z })), water: water && { shore: water.shore } }));
    }));
    const [subtitle, notice] = [page.getByTestId('subtitle'), page.getByTestId('notice')];
    const { way, going } = farStorm(from, 145);
    const look = (): Promise<void> => lookingFrom(page, [-1.5, 0.9], [-1.5 + Math.cos(way) * 30, 5, 0.9 + Math.sin(way) * 30]);
    // Beside what the sky is there: it is forty minutes, and gets dark meanwhile.
    const tower = async (): Promise<number> => {
      const [there, beside] = await lightAt(page, [[way, 0.2], [way - going * 0.45, 0.2]]);
      return there! - beside!;
    };
    await look();
    const sky = await tower();

    await bringOn(page, 'sg_storm_that_misses');
    await expect(page.getByTestId('seen')).toContainText('A storm beyond the windmill, lit from inside');
    await advanceSeconds(page, 58);
    await expect(subtitle).toContainText('[thunder, a long way off]');
    await advanceSeconds(page, 78);
    await waitForWorld(page, 'r.discovery.happenings[0].seconds > 140', 'it to be as high as it gets');
    expect(Math.abs((await tower()) - sky), 'how much of it there is').toBeGreaterThan(4);
    await groundMoved(page, true);
    expect(await groundMoved(page, false), 'the grass with nothing blowing yet').toBeLessThan(0.05);
    await expect(subtitle).toContainText('[wind, and the fence hums higher]');
    await waitForWorld(page, 'r.discovery.happenings[0].seconds > 153', 'all of it to be lying down');
    expect(await groundMoved(page, false), 'the grass with that going over it').toBeGreaterThan(0.2);
    await capture(page, 'night-a-storm-goes-by');

    // It has stopped blowing altogether by the time that they are told what that was.
    await advanceSeconds(page, 14);
    await expect(notice).toContainText('A whole storm, being enormous somewhere else.');
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.weather.windSpeed)).toBeLessThan(0.5);
    await expect(notice).toContainText('Then it is quiet, and the crickets start again.');
    expect(await groundMoved(page, false), 'the grass once it has gone').toBeLessThan(0.1);

    await advanceSeconds(page, 60);
    await waitForWorld(page, 'r.discovery.happenings.length === 0', 'it to have gone');
    await page.waitForTimeout(600);
    expect(Math.abs((await tower()) - sky), 'what there is of it then').toBeLessThan(3);
  });

  // "Kneel over it and there are stars underneath you. A meteor crossing while you are looking down into it goes by under your hands."
  test('the sky is in the pothole for as long as it is clear, and one of them falls under whoever is looking into it', async ({ page }) => {
    await byTheFire(page, 'lantern_mesa');
    await page.evaluate(() => Object.assign(window.__someMore!.store.state.ritual.stargazing, { epochMs: Date.parse('2026-09-13T04:30:00Z'), elapsed: 0, secondsUntilSkyRefresh: 0 }));
    const reach = page.getByTestId('reach');
    const stars = (): Promise<number> => dotsOf(page, 'drowned-stars', 20);

    // There is nothing in it but cloud, and nothing is said of any stars.
    await holdWeather(page, 'overcast', { ...CLEAR, cloudCover: 0.97 });
    await standBeside(page, 'pothole');
    await expect(reach).toHaveAccessibleName('The pothole');

    await holdWeather(page, 'clear', CLEAR);
    await expect(reach).toHaveAccessibleName('Look closely at the sky in the pothole');
    await reach.click();
    await expect(reach).toHaveAccessibleName('Straighten up');
    await expect.poll(() => dotsOf(page, 'drowned-lines', 50), { message: 'dots of one that falls', timeout: 30_000, intervals: [30] }).toBeGreaterThan(8);
    await expect(page.getByTestId('notice')).toContainText('There are stars underneath you.');
    expect(await stars(), 'dots of stars, right under them').toBeGreaterThan(80);
    await capture(page, 'night-the-sky-in-the-pothole');

    // And they go when a cloud comes, and it is only a hole in the rock again when they get up from it.
    await holdWeather(page, 'overcast', { ...CLEAR, cloudCover: 0.97 });
    await expect.poll(stars, { message: 'dots of stars under a cloud' }).toBeLessThan(5);
    await reach.click();
    await waitForWorld(page, 'r.looking === null', 'them to be up again');
    await expect(reach).toHaveAccessibleName('The pothole');
  });

  // "It never takes anything of yours. It just seems to have decided this is a place where things get put."
  test('a fox that knows them brings something and puts it on the log, and it is there on the evening after', async ({ page }) => {
    await byTheFire(page, 'longlight_shore');
    const FIND = 'look:ls_fox_brings_something';
    const reach = page.getByTestId('reach');
    /** It is there, and is going to stay until it has something better to do. */
    const foxComes = (): Promise<string> =>
      page.evaluate(() => {
        const fox = window.__someMore!.actions.bringIn!('shore_fox') as { patienceSeconds: number; individual: { id: string } };
        fox.patienceSeconds = 1e6;
        return fox.individual.id;
      });
    const onTheLog = (): Promise<{ shown: boolean; many: number }> =>
      page.evaluate((find) => {
        const { three, store } = window.__someMore as unknown as Seen & { store: { state: { ritual: { gift: { there: number } } } } };
        return { shown: three.scene.getObjectByName(find).visible, many: store.state.ritual.gift.there };
      }, FIND);
    const comeBack = (): Promise<void> => comeBackOnAnother(page);

    // It has never seen them before. It comes and sits there, and nothing more comes of it than that it has.
    const fox = await foxComes();
    await advanceSeconds(page, 240);
    await standBeside(page, FIND);
    await page.waitForTimeout(600);
    expect(await onTheLog()).toEqual({ shown: false, many: 0 });
    await expect(page.getByRole('button', { name: 'what is on the log' })).toHaveCount(0);
    await page.evaluate((fox) => {
      const { store } = window.__someMore!;
      Object.assign(store.state.ritual.wildlife.familiarity.individuals, { [fox]: 0.3 });
      store.rememberCampsite();
    }, fox);

    await comeBack();
    expect(await foxComes(), 'the same one as before').toBe(fox);
    await advanceUntil(page, "r.wildlife.animals.some(({ way }) => way?.errand?.does === 'sitting')", 'it to have put that down and to be sitting beside it', 400);
    await expect(page.getByTestId('seen')).toContainText('puts something down on the big log');
    const [x, , z] = await page.evaluate((find) => {
      const { scene } = (window.__someMore as unknown as Seen).three;
      return scene.getObjectByName(find).matrixWorld.elements.slice(12, 15);
    }, FIND);
    // From as far off as it will have somebody.
    const off = Math.hypot(x!, z!);
    await lookingFrom(page, [x! * (1 - 4.2 / off), z! * (1 - 4.2 / off)], [x!, 1, z!]);
    await capture(page, 'night-the-fox-on-the-log');

    await standBeside(page, FIND);
    await expect(reach).toHaveAccessibleName('Look closely at what is on the log');
    await reach.click();
    await expect(page.getByTestId('notice')).toContainText('The fox put that there.');
    expect(await onTheLog()).toEqual({ shown: true, many: 1 });
    await capture(page, 'night-what-the-fox-put-there');

    await comeBack();
    await standBeside(page, FIND);
    await expect(reach).toHaveAccessibleName('Look closely at what is on the log');
    expect(await onTheLog()).toEqual({ shown: true, many: 1 });
  });

  test('somebody with their back to it is told which way to look, once, and what it was when they have seen it', async ({ page }) => {
    await byTheFire(page, 'loonwater_narrows');
    const notice = page.getByTestId('notice');
    await turnedFromIt(page, Math.PI);
    await bringOn(page, 'ln_the_island_light');
    await waitForWorld(page, 'r.discovery.happenings.length > 0 && !r.discovery.happenings[0].waits', 'it to begin');
    await expect(page.getByTestId('seen')).toContainText('A small orange light on the island, behind you');
    // It gets as far as burning well, and stays there.
    await advanceSeconds(page, 60);
    expect(await dotsFarOff(page), 'dots of it, behind them').toBe(0);
    await expect(notice).toContainText('Look behind you.');
    const said = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__someMore!.store.state.notice));
    expect(await said()).not.toContain('campfire');

    await turnedFromIt(page, 0);
    expect(await dotsFarOff(page), 'dots of it, in front of them').toBeGreaterThan(0);
    await capture(page, 'night-a-fire-on-the-island');
    await waitForWorld(page, 'r.discovery.happenings[0].seenS > 5', 'them to have seen it');
    await advanceSeconds(page, 85);
    await expect(notice).toContainText('It behaves exactly like a campfire, including going out.');
    await waitForWorld(page, 'r.discovery.happenings.length === 0', 'it to be over');
    await page.waitForTimeout(400);
    expect(await dotsFarOff(page), 'dots of it once it is out').toBe(0);
  });
});
