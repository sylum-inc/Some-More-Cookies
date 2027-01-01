import { describe, expect, it } from 'vitest';
import { WADES_M, WATER_Y, bankDistance, createPlayer, createWorld, stepPlayer, terrainHeight } from '../src/locomotion.js';
import {
  basinFor,
  canFish,
  canSkipStones,
  createWater,
  describeWater,
  disturbWater,
  fetchFactor,
  ripplePresence,
  shoreFor,
  stepWater,
  waveHeight,
  waveSlope,
  type WaterFeatureSpec,
} from '../src/water.js';
import { SIM_DT, vec3 } from '../src/types.js';

/**
 * These specs are the shape `EnvironmentManifest.scene.water` already has, and
 * they are copied from the catalogue rather than invented — Loonwater Narrows,
 * Meltwater Cirque, Cicada Bottoms and Ashfall Barrens really do differ on
 * `skippable` and `fishable`, which is the whole reason this module exists.
 */
const NARROWS: WaterFeatureSpec = {
  kind: 'lake',
  label: 'The narrows',
  widthM: 700,
  flow: 'lapping',
  clarity: 0.7,
  fishable: true,
  skippable: true,
  note: '',
};

const TARN: WaterFeatureSpec = {
  kind: 'tarn',
  label: 'The tarn',
  widthM: 90,
  flow: 'still',
  clarity: 0.97,
  fishable: false,
  skippable: true,
  note: '',
};

const BOTTOMS: WaterFeatureSpec = {
  kind: 'blackwater',
  label: 'The bottoms',
  widthM: 120,
  flow: 'still',
  clarity: 0.05,
  fishable: true,
  skippable: false,
  note: '',
};

const SEEP: WaterFeatureSpec = {
  kind: 'hot-spring',
  label: 'The seep and the box',
  widthM: 2.2,
  flow: 'seeping',
  clarity: 0.8,
  fishable: false,
  skippable: false,
  note: '',
};

const CALM = { precipitation: 0, windSpeed: 0, temperatureC: 12 };
const GALE = { precipitation: 0, windSpeed: 8, temperatureC: 12 };

function settle(spec: WaterFeatureSpec, weather = CALM, seconds = 120) {
  const water = createWater(spec, { campsiteSeed: 991, walkableRadiusM: 13 });
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) stepWater(water, SIM_DT, weather);
  return water;
}

describe('what content says about the water', () => {
  it('answers the skip and fish questions from the manifest, not from a guess', () => {
    // The tarn is too cold and too young for fish but perfect for stones; the
    // bottoms are the exact reverse. Nothing here second-guesses that.
    expect(canSkipStones(TARN)).toBe(true);
    expect(canFish(TARN)).toBe(false);
    expect(canSkipStones(BOTTOMS)).toBe(false);
    expect(canFish(BOTTOMS)).toBe(true);
  });

  it('treats a dry site as an ordinary, correct answer', () => {
    expect(canSkipStones(undefined)).toBe(false);
    expect(canFish(null)).toBe(false);
    expect(canSkipStones({ ...NARROWS, kind: 'none' })).toBe(false);
  });
});

describe('the surface', () => {
  it('needs fetch to build chop: a gale does far more to a lake than to a seep', () => {
    expect(fetchFactor(2.2)).toBeLessThan(0.02);
    expect(fetchFactor(700)).toBe(1);

    const lake = settle(NARROWS, GALE);
    const seep = settle(SEEP, GALE);
    expect(lake.chop).toBeGreaterThan(0.4);
    expect(seep.chop).toBeLessThan(0.1);
  });

  it('is a mirror on a still night and broken in a wind', () => {
    const still = settle(TARN, CALM);
    const blown = settle(NARROWS, GALE);
    expect(still.glass).toBeGreaterThan(0.95);
    expect(blown.glass).toBeLessThan(0.1);
    expect(describeWater(still)).toContain('dead flat');
    expect(describeWater(blown)).toContain('broken');

    // A 90 m tarn in the same gale is ruffled, not broken up: it has a
    // fourteenth of the lake's fetch, and the model says so.
    const smallWater = settle(TARN, GALE);
    expect(smallWater.chop).toBeGreaterThan(still.chop);
    expect(smallWater.chop).toBeLessThan(settle(NARROWS, GALE).chop * 0.5);
  });

  it('is flat where it is flat: no slope worth speaking of on glass', () => {
    const still = settle(TARN, CALM);
    const blown = settle(NARROWS, GALE);
    let stillWorst = 0;
    let blownWorst = 0;
    for (let i = 0; i < 200; i++) {
      const x = i * 0.13;
      stillWorst = Math.max(stillWorst, Math.abs(waveSlope(still, x, x * 0.7)));
      blownWorst = Math.max(blownWorst, Math.abs(waveSlope(blown, x, x * 0.7)));
    }
    expect(stillWorst).toBeLessThan(0.02);
    // Chop is a real perturbation on a bounce, not a cosmetic one.
    expect(blownWorst).toBeGreaterThan(0.15);
  });

  it('is analytic and rng-free: two independent surfaces agree exactly', () => {
    // This is what lets the skipping model be physics rather than a roll.
    const a = settle(NARROWS, GALE, 37);
    const b = settle(NARROWS, GALE, 37);
    expect(a.chop).toBe(b.chop);
    for (const [x, z] of [
      [0, 0],
      [3.2, -1.1],
      [17.5, 4.25],
    ] as const) {
      expect(waveHeight(a, x, z)).toBe(waveHeight(b, x, z));
      expect(waveSlope(a, x, z)).toBe(waveSlope(b, x, z));
    }
  });

  it('remembers a ring for a few seconds and then forgets it', () => {
    const water = settle(TARN, CALM, 1);
    disturbWater(water, 2, 3, 1);
    expect(water.ripples).toHaveLength(1);
    expect(ripplePresence(water.ripples[0]!)).toBeCloseTo(1, 5);
    for (let i = 0; i < Math.round(4 / SIM_DT); i++) stepWater(water, SIM_DT, CALM);
    expect(ripplePresence(water.ripples[0]!)).toBeLessThan(0.4);
    for (let i = 0; i < Math.round(4 / SIM_DT); i++) stepWater(water, SIM_DT, CALM);
    expect(water.ripples).toHaveLength(0);
  });

  it('holds a bounded number of rings however much is thrown at it', () => {
    const water = settle(TARN, CALM, 1);
    for (let i = 0; i < 200; i++) disturbWater(water, i, i, 1);
    expect(water.ripples.length).toBeLessThanOrEqual(12);
  });
});

describe('the shore', () => {
  it('is in the same place on every visit to the same campsite', () => {
    expect(shoreFor(4242, 13)).toEqual(shoreFor(4242, 13));
    expect(shoreFor(4242, 13).bearing).not.toBe(shoreFor(99, 13).bearing);
  });

  it('stays inside the walkable campsite', () => {
    for (const radius of [8, 13, 16]) {
      const shore = shoreFor(4242, radius);
      expect(shore.distanceM).toBeLessThan(radius);
      expect(shore.distanceM).toBeGreaterThan(3);
    }
  });

  /*
   * Out on the trail is out past the shore line, so at four campsites in ten
   * on open water the way in was along the bed of the lake.
   */
  it('leaves the way in dry, and only moves for that', () => {
    const trail = 0.69;
    let moved = 0;
    for (let seed = 0; seed < 400; seed++) {
      const [before, after] = [shoreFor(seed, 34), shoreFor(seed, 34, trail)];
      const basin = basinFor(NARROWS, after);
      for (let out = 1; out <= 33; out += 2) {
        expect(bankDistance(basin, Math.cos(trail) * out, Math.sin(trail) * out), `seed ${seed}, ${out} m out`).toBeGreaterThan(1.5);
      }
      if (after.bearing === before.bearing) continue;
      moved++;
      expect(bankDistance(basinFor(NARROWS, before), Math.cos(trail) * 34, Math.sin(trail) * 34)).toBeLessThan(2.7);
    }
    expect(moved).toBeGreaterThan(100);
    expect(moved).toBeLessThan(220);
  });
});

describe('how deep it is', () => {
  const shore = { bearing: 0.4, distanceM: 9, surfaceY: WATER_Y } as ReturnType<typeof shoreFor>;
  const of = (kind: WaterFeatureSpec['kind'], widthM: number) => basinFor({ ...NARROWS, kind, widthM }, shore);
  /** How much water there is so far out from where the ground starts going down to it. */
  const deep = (basin: ReturnType<typeof of>, out: number): number => WATER_Y - terrainHeight(Math.cos(0.4) * (9 + out), Math.sin(0.4) * (9 + out), 77, 0.7, basin);

  it('goes on getting deeper, in a lake, a river, a tarn and the sea', () => {
    for (const kind of ['lake', 'river', 'tarn', 'sea'] as const) {
      const basin = of(kind, 90);
      for (let out = 2; out < 20; out += 0.5) expect(deep(basin, out + 0.5), `${kind}, ${out} m out`).toBeGreaterThan(deep(basin, out));
      expect(deep(basin, 2.5), `${kind}, at the edge`).toBeLessThan(0.4);
      expect(deep(basin, 16), kind).toBeGreaterThan(2);
    }
  });

  it('is up to your knees and no more all over the bottoms, and up to your ankles on the salt', () => {
    for (let out = -2; out < 40; out += 0.5) {
      expect(deep(of('blackwater', 120), out)).toBeLessThan(0.47);
      expect(deep(of('ephemeral-sheet', 2000), out)).toBeLessThan(0.11);
    }
    // And there is some, as near in as there is anywhere.
    const edge = (basin: ReturnType<typeof of>): number => [...Array(80).keys()].map((i) => i * 0.05).find((out) => deep(basin, out) > 0)!;
    expect(edge(of('ephemeral-sheet', 2000))).toBeCloseTo(edge(of('lake', 700)), 0);
  });

  it('is gone into as far as the top of your legs, and then along', () => {
    for (const kind of ['lake', 'sea', 'tarn'] as const) {
      const basin = of(kind, 400);
      const world = createWorld({ seed: 77, radius: 34, basin });
      for (const heading of [0.4, 0.9, -0.3]) {
        const player = createPlayer(vec3(Math.cos(0.4) * 8, 0, Math.sin(0.4) * 8), heading);
        const ahead = { x: Math.cos(heading), z: Math.sin(heading) };
        for (let i = 0; i < 14 / SIM_DT; i++) stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
        const { x, y, z } = player.position;
        expect(WATER_Y - y, `${kind}, going ${heading}`).toBeLessThan(WADES_M + 0.05);
        expect(WATER_Y - y, `${kind}, going ${heading}`).toBeGreaterThan(WADES_M - 0.12);
        // Straight at it they stop there. Across it they go on along it.
        const along = Math.abs((x - Math.cos(0.4) * 8) * -Math.sin(0.4) + (z - Math.sin(0.4) * 8) * Math.cos(0.4));
        if (heading === 0.4) expect(along).toBeLessThan(0.01);
        else expect(along).toBeGreaterThan(5);
        expect(ahead.x * (x - Math.cos(0.4) * 8) + ahead.z * (z - Math.sin(0.4) * 8)).toBeGreaterThan(2);
      }
    }
  });
});
