import { expect, test } from '@playwright/test';

import { bankDistance, type WalkableWorld } from '@somemore/sim';
import { CELLS } from '../apps/web/src/render/landmarkSheet.js';
import { campFurniture } from '../apps/web/src/scene/layout.js';
import { TRAIL_BEARING } from '../apps/web/src/scene/wood.js';
import { decodePng } from './strip.js';
import { openHeld } from './heldClock.js';
import { MOONLESS, act, capture, holdWeather, waitForWorld } from './helpers.js';
import { openWorld, waitForCameraStill } from './stages.js';

/**
 * Whether the clearing floor is a place or a surface, measured.
 *
 * A panel of three art directors, grading independently and blind to each
 * other, each named the ground as the single highest-leverage change in the
 * build. It is over half the pixels of every campsite frame. Their complaint
 * was not that it has no texture — it has had a texture since the tile scale
 * was fixed — but that it has no *zones*: no scorched apron where the fire
 * has been burning, no worn lane where people walk, no untrodden litter
 * banked up where nobody does. One brown wash from the stones to the trees.
 *
 * The codebase disagreed. There is a worn-ring mat at about three metres, a
 * duff mat out to seven and a half, a canopy shade on the terrain past that,
 * and a trodden tile normalised to 1.7x the reference ground mean. All of it
 * computed. So the question is the one this project has had to ask fifteen
 * times: does any of it reach a pixel?
 *
 * This measures it the only way that answers: by standing on the ground at a
 * known radius from the fire, looking down at it, and reading what the
 * renderer actually drew. The profile it prints is the ground's value against
 * distance, which is exactly the thing an art director means by "zones".
 */

/** Eye height is about 1.6 m and the pitch floor is -0.85 rad, so the middle
 *  of the frame lands roughly this far in front of the feet. */
const LOOK_AHEAD = 1.45;

/** Where the samples are taken, in metres from the fire. Chosen to straddle
 *  the worn ring's nominal 3.1 m and the duff mat's 7.6 m outer edge. */
const RADII = [0.9, 1.3, 1.7, 2.3, 2.9, 3.5, 4.2, 5.0, 6.0, 7.0, 8.0, 9.5, 11.0, 13.0, 16.0] as const;

/**
 * Which way to walk out from the fire so that all there is to look at is floor.
 *
 * It was a number, 0.7, and then the stump was put there for good: the test
 * measured the plate on top of it and reported a pale zone in the ground.
 */
const SPOKE = ((): number => {
  const clear = (bearing: number): boolean =>
    campFurniture()
      .filter(({ x, z }) => Math.hypot(x, z) > 0.1)
      .every(({ x, z, radius }) => {
        const along = x * Math.cos(bearing) + z * Math.sin(bearing);
        const aside = Math.abs(z * Math.cos(bearing) - x * Math.sin(bearing));
        return along < 0 || aside > radius + 0.45;
      });
  for (let off = 0; off < Math.PI; off += 0.05) {
    for (const bearing of [0.7 + off, 0.7 - off]) if (clear(bearing)) return bearing;
  }
  throw new Error('there is something standing in every direction');
})();

test.describe('the clearing floor', () => {
  test('has zones a player can see, not one brown wash', async ({ page }) => {
    await openWorld(page, 'ground', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    /*
     * Measured at midday on purpose.
     *
     * The fire is a point light at the origin and its falloff is itself a
     * smooth radial gradient — measure this at night and the profile is the
     * inverse-square law with the ground's own structure buried in it. Under
     * a sun the light across the clearing is near enough uniform that what
     * varies with radius is the floor.
     */
    await page.evaluate(() => {
      const ritual = window.__someMore!.store.state.ritual as unknown as {
        stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
        weather: Record<string, unknown>;
      };
      const now = new Date(ritual.stargazing.epochMs);
      now.setUTCHours(17, 0, 0, 0);
      ritual.stargazing.epochMs = now.getTime();
      ritual.stargazing.elapsed = 0;
      ritual.stargazing.secondsUntilSkyRefresh = 0;
      const weather = ritual.weather;
      weather['kind'] = 'clear';
      weather['nextKind'] = 'clear';
      weather['transition'] = 1;
      weather['precipitation'] = 0;
      weather['fog'] = 0.04;
      weather['cloudCover'] = 0.05;
      weather['windSpeed'] = 0.6;
      weather['secondsUntilTransition'] = 100_000;
    });
    await page.waitForTimeout(2500);

    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    const box = {
      x: Math.round(size.width / 2 - 60),
      y: Math.round(size.height / 2 - 40),
      width: 120,
      height: 80,
    };

    const sampleAt = async (radius: number): Promise<{ mean: number; grain: number; actual: number }> => {
      await page.evaluate(
        ([r, ahead, bearing]) => {
          const player = window.__someMore!.player!;
          // The same spoke of the mat for every sample, and facing outward so
          // the fire itself is never in the crop.
          const stand = Math.max(0.1, (r as number) - (ahead as number));
          player.position.x = Math.cos(bearing) * stand;
          player.position.z = Math.sin(bearing) * stand;
          player.facing = bearing;
          player.pitch = -0.85;
        },
        [radius, LOOK_AHEAD, SPOKE] as const,
      );
      await page.waitForTimeout(420);
      /*
       * Where the crop actually lands, asked of the renderer.
       *
       * `LOOK_AHEAD` is an estimate from an eye height and a pitch, and a
       * profile plotted against an estimated radius is a profile of the
       * estimate. So the camera's own centre ray is intersected with the
       * ground plane and the real radius is reported next to the intended
       * one. If the two disagree, every reading below is about somewhere
       * else.
       */
      const actual = await page.evaluate(() => {
        const camera = window.__someMore!.three!.camera;
        const origin = camera.getWorldPosition(
          new (camera.position.constructor as new () => typeof camera.position)(),
        );
        const dir = camera.getWorldDirection(
          new (camera.position.constructor as new () => typeof camera.position)(),
        );
        if (dir.y >= -1e-4) return -1;
        const t = origin.y / -dir.y;
        const x = origin.x + dir.x * t;
        const z = origin.z + dir.z * t;
        return Math.sqrt(x * x + z * z);
      });
      const image = decodePng(await page.screenshot({ clip: box }));
      let total = 0;
      const values: number[] = [];
      for (let i = 0; i < image.width * image.height; i += 1) {
        const r = image.data[i * 3]!;
        const g = image.data[i * 3 + 1]!;
        const b = image.data[i * 3 + 2]!;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        values.push(lum);
        total += lum;
      }
      const mean = total / values.length;
      // Grain is the spread within the crop: a textured floor has some, a
      // flat fill has none. Measured after the 3x upscale, so it under-reads
      // the buffer's own grain by roughly a third; only the shape matters.
      const spread =
        Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
      return { mean, grain: spread, actual };
    };

    const profile: { radius: number; mean: number; grain: number; actual: number }[] = [];
    for (const radius of RADII) {
      profile.push({ radius, ...(await sampleAt(radius)) });
    }

    // eslint-disable-next-line no-console
    console.log(
      `\n  ground value against distance from the fire, at midday, going out at ${SPOKE.toFixed(2)}\n` +
        profile
          .map((p) => `    aimed ${p.radius.toFixed(1).padStart(4)} m  hit ${p.actual.toFixed(2).padStart(5)} m   value ${p.mean.toFixed(1).padStart(5)}   grain ${p.grain.toFixed(1).padStart(4)}`)
          .join('\n') +
        '\n',
    );

    /*
     * And the other axis, which the profile above is blind to.
     *
     * A radial profile cannot see a path, because a path is a difference
     * between bearings at the same radius. The worn ground used to be a ring
     * -- lobed by two harmonics, but a ring -- and a camp does not wear
     * evenly: people go to the machine, to the woodpile, and out the way they
     * came in. `LAYOUT` puts the machine at a bearing of 2.58 and the log at
     * 2.60, which is one run; the woodpile is at about -0.49, which is the
     * other.
     */
    const sweep: { bearing: number; mean: number }[] = [];
    for (let i = 0; i < 12; i += 1) {
      const bearing = (i / 12) * Math.PI * 2 - Math.PI;
      await page.evaluate(
        ([b, ahead]) => {
          const player = window.__someMore!.player!;
          const stand = Math.max(0.1, 4.2 - (ahead as number));
          player.position.x = Math.cos(b as number) * stand;
          player.position.z = Math.sin(b as number) * stand;
          player.facing = b as number;
          player.pitch = -0.85;
        },
        [bearing, LOOK_AHEAD] as const,
      );
      await page.waitForTimeout(420);
      const image = decodePng(await page.screenshot({ clip: box }));
      let total = 0;
      for (let px = 0; px < image.width * image.height; px += 1) {
        total +=
          0.299 * image.data[px * 3]! + 0.587 * image.data[px * 3 + 1]! + 0.114 * image.data[px * 3 + 2]!;
      }
      sweep.push({ bearing, mean: total / (image.width * image.height) });
    }

    // eslint-disable-next-line no-console
    console.log(
      '\n  ground value around the fire at 4.2 m\n' +
        sweep
          .map((p) => `    bearing ${p.bearing.toFixed(2).padStart(5)}   value ${p.mean.toFixed(1).padStart(5)}`)
          .join('\n') +
        '\n',
    );

    const around = sweep.map((p) => p.mean);
    const anisotropy = Math.max(...around) - Math.min(...around);

    /*
     * The law: the floor is not the same in every direction.
     *
     * A camp whose ground is radially symmetric is a diagram of a camp. This
     * is deliberately a floor with no ceiling — the lanes are allowed to get
     * as strong as an art director wants, and what must never come back is
     * the ring.
     */
    expect(
      anisotropy,
      `the clearing wears evenly in every direction, which no camp does: ${around.map((m) => m.toFixed(0)).join(', ')}`,
    ).toBeGreaterThan(6);

    /*
     * And it runs where the camp's things are, rather than anywhere. The
     * machine's bearing must be better trodden than the ground at right
     * angles to it, or the lane is pointing at nothing.
     */
    const at = (bearing: number): number => {
      let best = sweep[0]!;
      for (const point of sweep) {
        const d = Math.abs(Math.atan2(Math.sin(point.bearing - bearing), Math.cos(point.bearing - bearing)));
        const bd = Math.abs(Math.atan2(Math.sin(best.bearing - bearing), Math.cos(best.bearing - bearing)));
        if (d < bd) best = point;
      }
      return best.mean;
    };
    const machineBearing = Math.atan2(1.75, -2.75);
    expect(
      at(machineBearing),
      'the path to the machine is no more worn than the litter beside it',
    ).toBeGreaterThan(at(machineBearing + Math.PI / 2));

    /*
     * And a picture of the thing the numbers are about.
     *
     * A profile is the right instrument for "is there a ladder" and a useless
     * one for "does it look like anywhere". Both failure modes have happened
     * here, so the measurement leaves a frame behind as well as a table.
     */
    await page.evaluate((bearing) => {
      const player = window.__someMore!.player!;
      player.position.x = Math.cos(bearing) * 7.5;
      player.position.z = Math.sin(bearing) * 7.5;
      player.facing = Math.atan2(-player.position.z, -player.position.x);
      player.pitch = -0.3;
    }, SPOKE);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'artifacts/ground-profile.png' });

    const means = profile.map((p) => p.mean);
    const spread = Math.max(...means) - Math.min(...means);

    /*
     * The law, and why it is a range rather than a floor.
     *
     * Too little and the floor is the wash three critics described. Too much
     * and the zones read as two different materials with a seam between them,
     * which is the decal failure the worn ring has already had to be rescued
     * from once — a ring five times the albedo of the floor around it is not
     * a worn ring, it is a spotlight on the ground.
     *
     * These numbers are the measured baseline plus the change this is meant
     * to buy; if the ground is reworked again they should be re-measured and
     * re-argued, not nudged until the test passes.
     */
    expect(
      spread,
      `the clearing floor is one value from the stones to the trees: ${means.map((m) => m.toFixed(0)).join(', ')}`,
    ).toBeGreaterThan(14);
    expect(spread, 'the zones read as separate materials rather than as one floor').toBeLessThan(70);

    // And every sample has grain in it: a zone with no texture is a flat fill
    // with a different number on it, which is not what anybody asked for.
    for (const point of profile) {
      expect(point.grain, `no grain in the floor at ${point.radius} m`).toBeGreaterThan(3);
    }
  });

  /*
   * Whether the floor answers the sky.
   *
   * All three critics on the panel reported that the weather states are one
   * composition with a sky swap, and all three singled out snow: "the ground
   * is the same rust-brown dirt as `weather-clear.png`, with a handful of
   * white dots in the air", measured by one of them at RGB (39,23,16) against
   * overcast's (36,19,10). Snow is an accumulation medium. Its entire visual
   * job is to re-value the world -- the ground becomes the LIGHTEST thing in
   * frame and the silhouettes invert -- and a snow that only falls is
   * overcast with dandruff.
   *
   * `Campsite.paint` does write settling, wetness and chill into all three
   * ground materials, so this is the question this project has to ask of
   * every feature: by how much, once it reaches a pixel.
   */
  test('the floor answers the sky', async ({ page }) => {
    await openWorld(page, 'ground', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    await page.evaluate(() => {
      const ritual = window.__someMore!.store.state.ritual as unknown as {
        stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
      };
      const now = new Date(ritual.stargazing.epochMs);
      now.setUTCHours(17, 0, 0, 0);
      ritual.stargazing.epochMs = now.getTime();
      ritual.stargazing.elapsed = 0;
      ritual.stargazing.secondsUntilSkyRefresh = 0;
    });
    await page.waitForTimeout(2000);

    // Stood on the duff, off the worn ring and off the lanes, looking down.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      const bearing = 0.8;
      player.position.x = Math.cos(bearing) * 3.2;
      player.position.z = Math.sin(bearing) * 3.2;
      player.facing = bearing;
      player.pitch = -0.85;
    });

    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    const box = {
      x: Math.round(size.width / 2 - 60),
      y: Math.round(size.height / 2 - 40),
      width: 120,
      height: 80,
    };

    const CHARACTER: Record<string, Record<string, number>> = {
      clear: { precipitation: 0, fog: 0.04, cloud: 0.05, wind: 0.6 },
      rain: { precipitation: 0.7, fog: 0.3, cloud: 1, wind: 2.2 },
      snow: { precipitation: 0.5, fog: 0.45, cloud: 0.95, wind: 1.3 },
    };

    const floorUnder = async (kind: string): Promise<{ r: number; g: number; b: number; lum: number }> => {
      // Dry it out and melt it off first, so each sky is measured on its own.
      await page.evaluate(() => {
        const weather = window.__someMore!.store.state.ritual.weather as unknown as Record<string, unknown>;
        weather['kind'] = 'clear';
        weather['nextKind'] = 'clear';
        weather['transition'] = 1;
        weather['precipitation'] = 0;
        weather['fog'] = 0.04;
        weather['cloudCover'] = 0.05;
        weather['windSpeed'] = 0.6;
        weather['secondsUntilTransition'] = 100_000;
      });
      await page.waitForTimeout(14_000);
      await page.evaluate(
        ([k, c]) => {
          /*
           * Re-pin the hour for every sample, not once for the test.
           *
           * The simulation's clock keeps running, and the sky is recomputed
           * every twenty simulated seconds. Three samples that each wait nine
           * seconds for snow to lie are spread across half a minute, so the
           * first version of this measured a clear floor early in the
           * afternoon against a snowy one appreciably later in it -- and
           * reported that snow makes the ground darker, which is what a critic
           * had reported too, from a capture with the same flaw in it. The
           * material colour was going from ab907b to bcbcc1 the whole time.
           */
          const ritual = window.__someMore!.store.state.ritual as unknown as {
            stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
          };
          const noon = new Date(ritual.stargazing.epochMs);
          noon.setUTCHours(17, 0, 0, 0);
          ritual.stargazing.epochMs = noon.getTime();
          ritual.stargazing.elapsed = 0;
          ritual.stargazing.secondsUntilSkyRefresh = 0;
          const weather = window.__someMore!.store.state.ritual.weather as unknown as Record<string, unknown>;
          weather['kind'] = k;
          weather['nextKind'] = k;
          weather['transition'] = 1;
          weather['precipitation'] = c!['precipitation'];
          weather['fog'] = c!['fog'];
          weather['cloudCover'] = c!['cloud'];
          weather['windSpeed'] = c!['wind'];
          weather['secondsUntilTransition'] = 100_000;
        },
        [kind, CHARACTER[kind]!] as const,
      );
      /*
       * Long enough for snow to actually lie.
       *
       * `Campsite` eases lying snow toward its target rather than assigning it
       * -- deliberately, because snow arriving in one frame reads as a cut --
       * so a capture taken a second after setting the kind is a capture of the
       * weather before it. That mistake has been made twice in this repo's
       * harnesses already.
       */
      await page.waitForTimeout(12_000);
      // The wait is itself most of a simulated minute, so the hour is pinned
      // again on the way out and given a moment to take.
      await page.evaluate(() => {
        const ritual = window.__someMore!.store.state.ritual as unknown as {
          stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
        };
        const noon = new Date(ritual.stargazing.epochMs);
        noon.setUTCHours(17, 0, 0, 0);
        ritual.stargazing.epochMs = noon.getTime();
        ritual.stargazing.elapsed = 0;
        ritual.stargazing.secondsUntilSkyRefresh = 0;
      });
      await page.waitForTimeout(700);
      const image = decodePng(await page.screenshot({ clip: box }));
      let r = 0;
      let g = 0;
      let b = 0;
      const n = image.width * image.height;
      for (let i = 0; i < n; i += 1) {
        r += image.data[i * 3]!;
        g += image.data[i * 3 + 1]!;
        b += image.data[i * 3 + 2]!;
      }
      r /= n;
      g /= n;
      b /= n;
      return { r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b };
    };

    /*
     * Each sky measured from a dry, unsnowed floor, which the first version of
     * this did not do and was wrong because of it.
     *
     * Wetness is deliberately a floor rather than a scale -- an hour into a
     * drizzle the ground is wet whether or not it is raining at this instant
     * -- and lying snow eases away at 0.12 a second, slower than it arrives.
     * So three samples taken back to back measure the third weather on top of
     * the first two, and this test's first run duly reported that snow makes
     * the ground darker: it was reading a snowed floor that was still soaked
     * from the rain sample before it. A critic reported the same thing from a
     * capture with a related flaw, and the defect is in the harness both
     * times, not in the game.
     */
    const clear = await floorUnder('clear');
    const rain = await floorUnder('rain');
    const snow = await floorUnder('snow');

    const show = (name: string, v: { r: number; g: number; b: number; lum: number }): string =>
      `    ${name.padEnd(6)} rgb(${v.r.toFixed(0).padStart(3)},${v.g.toFixed(0).padStart(3)},${v.b.toFixed(0).padStart(3)})  value ${v.lum.toFixed(1).padStart(5)}  warmth ${(v.r - v.b).toFixed(1).padStart(5)}`;
    // eslint-disable-next-line no-console
    console.log(
      '\n  the clearing floor at 3.2 m, under three skies\n' +
        [show('clear', clear), show('rain', rain), show('snow', snow)].join('\n') +
        '\n',
    );

    /*
     * Rain darkens rather than brightens: wet duff goes near-black and the
     * light that comes back off it is the sky's, not the ground's. This one
     * holds.
     */
    expect(rain.lum, 'rain does not wet the ground').toBeLessThan(clear.lum);

    /*
     * And every weather cools the floor, which also holds: measured, warmth
     * -- how far red runs ahead of blue -- falls from 28.0 under a clear sky
     * to 11.4 in rain and 10.9 in snow. The chill reaches the screen.
     */
    expect(rain.r - rain.b, 'rain leaves the ground as warm as a clear day').toBeLessThan(
      (clear.r - clear.b) * 0.75,
    );
    expect(snow.r - snow.b, 'the snow on the ground is brown').toBeLessThan(
      (clear.r - clear.b) * 0.75,
    );

    // And snow lies: the brightest floor of the three, in its own test below.
    expect(snow.lum, 'snow falls on this campsite and none of it lands').toBeGreaterThan(clear.lum);
  });

  test('snow lies on the ground and lifts it', async ({ page }) => {
    /*
     * This was a `test.fail()` for three months, with the wrong cause written
     * on it: that an overcast sky took away more light than snow gave back.
     *
     * The floor was not reflecting snow at all. Ground colours are multiplied
     * by a tile whose mean is 0.034, so white paint came out at two and a half
     * per cent, and what the camera saw was mostly the fixed grey sheen every
     * standard material carries, which no paint can change. See `sheen` in
     * `render/ps1.ts` and `SNOW_ON_GROUND` in `scene/Campsite.tsx`.
     */

    await openWorld(page, 'ground', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    await waitForCameraStill(page);

    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    const box = {
      x: Math.round(size.width / 2 - 60),
      y: Math.round(size.height / 2 - 40),
      width: 120,
      height: 80,
    };
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      const bearing = 0.8;
      player.position.x = Math.cos(bearing) * 3.2;
      player.position.z = Math.sin(bearing) * 3.2;
      player.facing = bearing;
      player.pitch = -0.85;
    });

    const floorUnder = async (kind: string, character: Record<string, number>): Promise<number> => {
      await page.evaluate(
        ([k, c]) => {
          const ritual = window.__someMore!.store.state.ritual as unknown as {
            stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number };
          };
          const noon = new Date(ritual.stargazing.epochMs);
          noon.setUTCHours(17, 0, 0, 0);
          ritual.stargazing.epochMs = noon.getTime();
          ritual.stargazing.elapsed = 0;
          ritual.stargazing.secondsUntilSkyRefresh = 0;
          const weather = window.__someMore!.store.state.ritual.weather as unknown as Record<string, unknown>;
          weather['kind'] = k;
          weather['nextKind'] = k;
          weather['transition'] = 1;
          weather['precipitation'] = c!['precipitation'];
          weather['fog'] = c!['fog'];
          weather['cloudCover'] = c!['cloud'];
          weather['windSpeed'] = c!['wind'];
          weather['secondsUntilTransition'] = 100_000;
        },
        [kind, character] as const,
      );
      await page.waitForTimeout(12_000);
      const image = decodePng(await page.screenshot({ clip: box }));
      let total = 0;
      const n = image.width * image.height;
      for (let i = 0; i < n; i += 1) {
        total +=
          0.299 * image.data[i * 3]! + 0.587 * image.data[i * 3 + 1]! + 0.114 * image.data[i * 3 + 2]!;
      }
      return total / n;
    };

    const clear = await floorUnder('clear', { precipitation: 0, fog: 0.04, cloud: 0.05, wind: 0.6 });
    const snow = await floorUnder('snow', { precipitation: 0.5, fog: 0.45, cloud: 0.95, wind: 1.3 });
    // eslint-disable-next-line no-console
    console.log(`\n  clear floor ${clear.toFixed(1)}, snowed floor ${snow.toFixed(1)}\n`);

    expect(snow - clear, 'snow falls on this campsite and none of it lands').toBeGreaterThan(8);
  });

  test('snow lies on top of what stands out in it, and not on its sides', async ({ page }) => {
    /*
     * The ground went white and the bear box standing on it did not, nor the
     * log, nor the machine. What faces up is told from what does not in the
     * shader, so it is asked of the picture: the lid of the box, and its doors.
     */
    await openWorld(page, 'ground', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    await waitForCameraStill(page);

    const under = async (kind: string): Promise<{ lid: number; doors: number }> => {
      await holdWeather(page, kind, { precipitation: 0.8, fog: 0.05, cloudCover: 0.95, windSpeed: 0.6 });
      await page.evaluate(() => {
        const { store, player } = window.__someMore!;
        // At midday, when a colour can be told from another.
        const sky = store.state.ritual.stargazing;
        const noon = new Date(sky.epochMs);
        noon.setUTCHours(17, 0, 0, 0);
        Object.assign(sky, { epochMs: noon.getTime(), elapsed: 0, secondsUntilSkyRefresh: 0 });
        const box = store.state.ritual.landmarks.find(({ id }) => id === 'bear_box')!;
        player!.position.x = box.x + Math.cos(box.rotation) * 2.1;
        player!.position.z = box.z + Math.sin(box.rotation) * 2.1;
        player!.facing = box.rotation + Math.PI;
        player!.pitch = -0.32;
      });
      await page.waitForTimeout(9000);
      const seen = await page.evaluate(() => {
        interface Vec { x: number; y: number; z: number; set(x: number, y: number, z: number): Vec; clone(): Vec; project(c: unknown): Vec }
        const { gl, scene, camera } = window.__someMore!.three as unknown as {
          gl: { domElement: HTMLCanvasElement; render(s: unknown, c: unknown): void };
          scene: { getObjectByName(name: string): { matrixWorld: { elements: number[] }; geometry: { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } } } };
          camera: { position: Vec };
        };
        // How warm the paint is there, from every triangle of it big enough to
        // see: brown and rust and olive are, and snow under cloud is not.
        const { geometry, matrixWorld } = scene.getObjectByName('bear_box');
        const at = geometry.attributes.position;
        const m = matrixWorld.elements;
        const corner = (i: number) => {
          const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
          const along = (row: number) => m[row]! * x + m[row + 4]! * y + m[row + 8]! * z + m[row + 12]!;
          return [along(0), along(1), along(2)] as const;
        };
        const high = Math.max(...Array.from({ length: at.count }, (_, i) => corner(i)[1]));
        gl.render(scene, camera);
        const flat = document.createElement('canvas');
        [flat.width, flat.height] = [gl.domElement.width, gl.domElement.height];
        const context = flat.getContext('2d')!;
        context.drawImage(gl.domElement, 0, 0);
        const warmth: Record<'lid' | 'doors', number[]> = { lid: [], doors: [] };
        for (let i = 0; i + 2 < at.count; i += 3) {
          const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
          const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]] as const;
          const across = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!] as const;
          const size = Math.hypot(...across);
          if (size < 0.3) continue;
          const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3] as const;
          const toward = (camera.position.x - mid[0]) * across[0] + (camera.position.y - mid[1]) * across[1] + (camera.position.z - mid[2]) * across[2];
          const up = across[1] / size;
          const part = up > 0.9 && mid[1] > high - 0.15 ? 'lid' : Math.abs(up) < 0.1 && toward / size > 1 ? 'doors' : null;
          if (!part) continue;
          for (const [s, t] of [[1 / 3, 1 / 3], [0.5, 0.25], [0.25, 0.5], [0.2, 0.2], [0.6, 0.2], [0.2, 0.6]] as const) {
            const spot = camera.position.clone().set(a[0] + u[0]! * s + v[0]! * t, a[1] + u[1]! * s + v[1]! * t, a[2] + u[2]! * s + v[2]! * t).project(camera);
            const [r, , blue] = context.getImageData(Math.round((spot.x + 1) * 0.5 * flat.width), Math.round((1 - spot.y) * 0.5 * flat.height), 1, 1).data;
            warmth[part].push((r! - blue!) / Math.max(1, r! + blue!));
          }
        }
        const middle = (of: number[]) => [...of].sort((x, y) => x - y)[Math.floor(of.length / 2)] ?? NaN;
        return { lid: middle(warmth.lid), doors: middle(warmth.doors), looks: [warmth.lid.length, warmth.doors.length] };
      });
      await test.info().attach(`the box, ${kind}`, { body: await page.screenshot(), contentType: 'image/png' });
      // eslint-disable-next-line no-console
      console.log(`  ${kind}: the lid ${seen.lid.toFixed(3)}, the doors ${seen.doors.toFixed(3)} (${seen.looks.join(' and ')} looks)`);
      return seen;
    };

    const [overcast, snow] = [await under('overcast'), await under('snow')];
    // With none on it the lid read 0.07, and with some it reads -0.04.
    expect(snow.lid, 'the lid has no snow on it').toBeLessThan(overcast.lid - 0.05);
    expect(snow.doors, 'there is snow on the doors').toBeGreaterThan(0.02);
  });
});

test.describe('what is underfoot', () => {
  test('is drawn as sharply in the clearing as beyond it', async ({ page }) => {
    /*
     * The litter's scale was divided out twice, once in its geometry and once
     * on its texture, and either half of that was right. So this asks the two
     * of them together, for a texel of each of the three grounds.
     */
    await openWorld(page, 'ground', 'pine_hollow', 'mid');
    const sharpness = await page.evaluate(() => {
      interface Ground {
        name: string;
        geometry: { index: { getX(i: number): number } | null; attributes: Record<'position' | 'uv', { getX(i: number): number; getY(i: number): number; getZ(i: number): number }> };
        material: { map: { repeat: { x: number; y: number }; image: { width: number } } };
      }
      const found: Record<string, number> = {};
      window.__someMore!.three!.scene.traverse((object) => {
        const ground = object as unknown as Ground;
        if (!/^ground-(terrain|duff|worn)$/.test(ground.name)) return;
        const { index, attributes } = ground.geometry;
        const { repeat, image } = ground.material.map;
        const [a, b] = index ? [index.getX(0), index.getX(1)] : [0, 1];
        const { position: at, uv } = attributes;
        const long = Math.hypot(at.getX(a) - at.getX(b), at.getY(a) - at.getY(b), at.getZ(a) - at.getZ(b));
        found[ground.name] = (Math.hypot((uv.getX(a) - uv.getX(b)) * repeat.x, (uv.getY(a) - uv.getY(b)) * repeat.y) * image.width) / long;
      });
      return found;
    });
    expect(sharpness['ground-terrain'], 'texels to a metre').toBeGreaterThan(30);
    expect(sharpness['ground-duff']! / sharpness['ground-terrain']!).toBeCloseTo(1, 1);
    expect(sharpness['ground-worn']! / sharpness['ground-terrain']!, 'the trodden ground has a finer grain').toBeGreaterThan(2);
  });

  /*
   * "Every footprint stays perfect", said the ash at Ashfall, and there was not
   * one on it. So: the same piece of floor from the same place, before they have
   * walked over it and after, on an afternoon with the sun low.
   */
  test('has been walked on once they have walked on it', async ({ page }) => {
    const time = await openHeld(page, { camp: 'ground', env: 'ashfall_barrens', quality: 'mid', at: MOONLESS, sky: '2026-12-21T19:30:00Z' });
    await act(page, 'arrive');
    // Or they breathe, and the whole of the picture is a dot further up.
    await page.evaluate(() => window.__someMore!.store.updateRender({ reducedMotion: true }));
    await time.pass(500);
    // Somewhere with nothing in the way for as far as they are going, and none of it in the water.
    const { obstacles, decks = [], radius, basin } = (await page.evaluate(() => {
      const { obstacles: stops, decks: treads, radius: far, basin: water } = window.__someMore!.walkable!;
      return JSON.parse(JSON.stringify({ obstacles: stops, decks: treads, radius: far, basin: water }));
    })) as Pick<WalkableWorld, 'obstacles' | 'decks' | 'radius' | 'basin'>;
    const room = (x: number, z: number): number =>
      Math.min(
        radius - Math.hypot(x, z),
        basin ? bankDistance(basin, x, z) : Infinity,
        ...obstacles.map((one) => Math.hypot(one.x - x, one.z - z) - one.radius),
        ...decks.map((one) => Math.hypot(one.x - x, one.z - z) - Math.max(one.halfLong, one.halfWide)),
      );
    let from = { x: 0, z: 0, facing: 0, room: -Infinity };
    for (let turn = 0; turn < 64; turn += 1) {
      for (let out = 3; out < 9; out += 0.5) {
        for (let way = 0; way < 16; way += 1) {
          const [x, z, facing] = [Math.cos((turn / 64) * 2 * Math.PI) * out, Math.sin((turn / 64) * 2 * Math.PI) * out, (way / 16) * 2 * Math.PI];
          const least = Math.min(...[0, 1, 2, 3, 4, 5].map((m) => room(x + Math.cos(facing) * m, z + Math.sin(facing) * m)));
          if (least > from.room) from = { x, z, facing, room: least };
        }
      }
    }
    const stand = async (): Promise<void> => {
      await page.evaluate(({ x, z, facing }) => {
        const player = window.__someMore!.player!;
        Object.assign(player.position, { x, z });
        Object.assign(player, { facing, pitch: -0.5, moveTarget: null });
      }, from);
      await time.untilStill();
    };
    /** Every dot of what is in front of them, but for what goes to and fro in the wind and is never twice in one place. */
    const floor = (): Promise<{ wide: number; high: number; light: number[] }> =>
      page.evaluate(() => {
        const { gl, scene, camera } = window.__someMore!.three!;
        const sways: { visible: boolean }[] = [];
        scene.traverse((one) => {
          const { material } = one as unknown as { material?: { customProgramCacheKey?: () => string } };
          if (one.visible && material?.customProgramCacheKey?.() === 'ps1-flora') sways.push(one);
        });
        for (const one of sways) one.visible = false;
        gl.render(scene, camera);
        for (const one of sways) one.visible = true;
        const context = gl.getContext();
        const [wide, high] = [context.drawingBufferWidth, context.drawingBufferHeight];
        const dots = new Uint8Array(wide * high * 4);
        context.readPixels(0, 0, wide, high, context.RGBA, context.UNSIGNED_BYTE, dots);
        return { wide, high, light: Array.from({ length: wide * high }, (_, i) => 0.3 * dots[i * 4]! + 0.59 * dots[i * 4 + 1]! + 0.11 * dots[i * 4 + 2]!) };
      });
    await stand();
    const before = await floor();
    await page.keyboard.down('w');
    await time.pass(3500);
    await page.keyboard.up('w');
    await time.pass(1000);
    await stand();
    const after = await floor();
    await capture(page, 'ground-their-own-footprints');
    /** How much of a strip of the picture is darker by a good deal than it was, in hundredths. */
    const darker = (left: number, right: number): number => {
      let [count, many] = [0, 0];
      for (let y = 0; y < after.high * 0.7; y += 1) {
        for (let x = Math.round(after.wide * left); x < after.wide * right; x += 1) {
          many += 1;
          if (before.light[y * after.wide + x]! - after.light[y * after.wide + x]! > 20) count += 1;
        }
      }
      return (count / many) * 100;
    };
    const [beside, along] = [Math.max(darker(0, 0.35), darker(0.65, 1)), darker(0.42, 0.58)];
    console.log(`  trodden darker: ${along.toFixed(2)} in a hundred where they went, ${beside.toFixed(2)} to either side`);
    expect(along, 'where they walked').toBeGreaterThan(1);
    expect(beside, 'and nowhere else').toBeLessThan(along / 8);
  });

  test('is never what is next to it on the sheet', async ({ page }) => {
    /*
     * The warp in the textures divides by how far off a polygon's corners are.
     * With one behind you it divided by next to nothing, the picture ran off
     * its own place on the sheet, and standing on the platform at Copperline
     * you stood on brick, or on stripes.
     *
     * So: one slab of concrete, from sixteen metres behind you to sixteen in
     * front, which is as bad as that gets, on a sheet where concrete is grey
     * and everything else is red.
     */
    await openWorld(page, 'ground', 'copperline_halt', 'mid');
    await act(page, 'arrive');
    // Arrived first and moved after. The other way about, whoever arrives is put
    // by the fire a picture later, and this was a photograph of that.
    await waitForCameraStill(page);
    await page.evaluate((bearing) => {
      const player = window.__someMore!.player!;
      Object.assign(player.position, { x: 1.4 * Math.cos(bearing), z: 1.4 * Math.sin(bearing) });
      Object.assign(player, { facing: bearing, pitch: -0.75, moveTarget: null });
    }, TRAIL_BEARING);
    await waitForCameraStill(page);
    await page.evaluate(
      ({ concrete, bearing }) => {
        type Numbers = { array: Float32Array; itemSize: number };
        interface Thing {
          clone(): Thing;
          geometry: { constructor: new () => Thing['geometry']; attributes: Record<string, Numbers>; setAttribute(name: string, value: Numbers): void };
          material: { map: { image: { data: Uint8Array; width: number }; needsUpdate: boolean } };
          frustumCulled: boolean;
          position: { set(x: number, y: number, z: number): void };
          rotation: { set(x: number, y: number, z: number): void };
        }
        const someMore = window.__someMore!;
        const sky = (someMore.store.state.ritual as unknown as { stargazing: { epochMs: number; elapsed: number; secondsUntilSkyRefresh: number } }).stargazing;
        const noon = new Date(sky.epochMs);
        noon.setUTCHours(19, 0, 0, 0);
        Object.assign(sky, { epochMs: noon.getTime(), elapsed: 0, secondsUntilSkyRefresh: 0 });

        const scene = someMore.three!.scene as unknown as { getObjectByName(name: string): Thing; add(thing: Thing): void };
        const platform = scene.getObjectByName('the_platform');
        const { map } = platform.material;
        const { data, width } = map.image;
        for (let row = 0; row < width; row++) {
          for (let at = 0; at < width; at++) {
            const inside = at >= concrete.x && at < concrete.x + concrete.w && row >= concrete.y && row < concrete.y + concrete.h;
            // The first row in the picture is the last one in the texture.
            data.set(inside ? [150, 150, 150] : [255, 0, 0], ((width - 1 - row) * width + at) * 4);
          }
        }
        map.needsUpdate = true;

        const slab = platform.clone();
        const geometry = new platform.geometry.constructor();
        const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
        // Clear of the ground, which is not as flat as it is.
        const up = someMore.three!.camera.position.y - 1.1;
        const corners = [[-16, -4], [-16, 4], [16, 4], [-16, -4], [16, 4], [16, -4]] as const;
        const filled: Record<string, number[]> = {
          position: corners.flatMap(([along, aside]) => [cos * along - sin * aside, up, sin * along + cos * aside]),
          normal: corners.flatMap(() => [0, 1, 0]),
          uv: corners.flatMap(([along, aside]) => [(concrete.x + (aside > 0 ? concrete.w - 1 : 1)) / width, 1 - (concrete.y + (along > 0 ? concrete.h - 1 : 1)) / width]),
        };
        for (const [name, { constructor, itemSize }] of Object.entries(platform.geometry.attributes)) {
          const values = filled[name] ?? corners.flatMap(() => Array.from({ length: itemSize }, () => 1));
          geometry.setAttribute(name, new (constructor as unknown as new (values: Float32Array, size: number) => Numbers)(Float32Array.from(values), itemSize));
        }
        slab.geometry = geometry;
        slab.frustumCulled = false;
        slab.position.set(0, 0, 0);
        slab.rotation.set(0, 0, 0);
        scene.add(slab);
      },
      { concrete: CELLS.concrete, bearing: TRAIL_BEARING },
    );
    await page.waitForTimeout(700);
    const size = page.viewportSize()!;
    const clip = { x: Math.round(size.width * 0.36), y: Math.round(size.height * 0.3), width: Math.round(size.width * 0.28), height: Math.round(size.height * 0.64) };
    // Asked until it is so, since something may be going by. Brick was there for
    // as long as anybody stood on it.
    let picture: Buffer = Buffer.alloc(0);
    const share = async (): Promise<number> => {
      picture = await page.screenshot({ clip });
      const { width, height, data } = decodePng(picture);
      let concrete = 0;
      for (let i = 0; i < width * height; i += 1) if (data[i * 3 + 1]! > 90 && data[i * 3]! - data[i * 3 + 1]! < 40) concrete += 1;
      return concrete / (width * height);
    };
    try {
      await expect.poll(share, { message: 'how much of the concrete underfoot is concrete', timeout: 15_000 }).toBeGreaterThan(0.99);
    } finally {
      await test.info().attach('underfoot', { body: picture, contentType: 'image/png' });
    }
  });
});
