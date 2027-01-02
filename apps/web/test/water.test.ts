/**
 * Whether there is any water in the creek, and what it does when you look at it.
 *
 * Four campsites have a creek and for most of this project's life none of them
 * did. The channel was cut to a fifth of its depth and its bed stood above its
 * own surface, so the water was under the ground: drawn, lit, reflecting, and
 * never seen by anybody. Nothing failed. So these ask about the ground and the
 * water in the same breath, at every campsite, and not about either alone.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { bankDistance, creekWander, terrainHeight, type WaterKind } from '@somemore/sim';
import { createSpeciesGeometries } from '../src/render/flora.js';
import { SPECIES_SPEC, goesAlong } from '../src/render/floraSpecies.js';
import { WATER, WATER_GLSL, holdsStars, murkOf, showsBeside, steepness, stirBasin } from '../src/render/water.js';
import { WOOD_MAP, paintWoodMap } from '../src/render/woodMap.js';
import { basinOf } from '../src/scene/Landmarks.js';
import { OPEN_WATER_M, layWater, planWater } from '../src/scene/Shore.js';
import { SEEDS, camp, groundOf, models } from './camp.js';

/** Every campsite with water, three visits each. */
const WET = ENVIRONMENTS.flatMap((e) => (e.scene.water ? SEEDS.map((seed) => [e.id, seed] as const) : []));
const waterOf = (id: string, seed: string) => camp(id, seed).ritual.water!;
/** As wide as it is tonight: it is not the same after rain. */
const widthOf = (id: string, seed: string): number => waterOf(id, seed).spec.widthM;
const CREEKS = WET.filter(([id, seed]) => widthOf(id, seed) < 8);
const LAKES = WET.filter(([id, seed]) => widthOf(id, seed) >= 8);

/** A point by how far along the bank it is and how far out from the edge. */
function by(id: string, seed: string, along: number, out: number): [number, number] {
  const { bearing, distanceM } = waterOf(id, seed).shore;
  const far = distanceM + out;
  return [Math.cos(bearing) * far - Math.sin(bearing) * along, Math.sin(bearing) * far + Math.cos(bearing) * along];
}

describe('there is water in it', () => {
  it('has some campsites to ask about', () => {
    expect(CREEKS.length).toBeGreaterThanOrEqual(12);
    expect(LAKES.length).toBeGreaterThanOrEqual(15);
  });

  it.each(CREEKS)('%s (%s): you can see down into the creek anywhere along it', (id, seed) => {
    const ground = groundOf(id, seed);
    const { surfaceY } = waterOf(id, seed).shore;
    const width = widthOf(id, seed);
    for (let along = -28; along <= 28; along += 1) {
      // Straight across, from well back on one side to well back on the other.
      let deepest = 0;
      let wetM = 0;
      for (let out = -3; out < width + 3; out += 0.1) {
        const under = surfaceY - ground(...by(id, seed, along, out));
        deepest = Math.max(deepest, under);
        if (under > 0) wetM += 0.1;
      }
      expect(deepest, `${along} m along`).toBeGreaterThan(0.2);
      expect(wetM, `${along} m along, across`).toBeGreaterThan(Math.min(width, 2) * 0.7);
      expect(wetM, `${along} m along, across`).toBeLessThan(width + 1.45);
    }
  });

  it.each(CREEKS)('%s (%s): and it has two banks', (id, seed) => {
    const { basin } = camp(id, seed).world;
    const ground = groundOf(id, seed);
    const { surfaceY } = waterOf(id, seed).shore;
    for (let along = -28; along <= 28; along += 1) {
      for (const out of [-1.4, widthOf(id, seed) + 1.4]) {
        const at = by(id, seed, along, out + creekWander(along));
        expect(bankDistance(basin!, ...at), `${along} m along`).toBeGreaterThan(1);
        expect(ground(...at) - surfaceY, `${along} m along, ${out} m out`).toBeGreaterThan(0.04);
      }
    }
  });

  it.each(LAKES)('%s (%s): the lake begins where the shore is, and gets deeper if it is one that does', (id, seed) => {
    const ground = groundOf(id, seed);
    const deepens = camp(id, seed).world.basin!.deepensM !== undefined;
    const { surfaceY } = waterOf(id, seed).shore;
    for (let along = -20; along <= 20; along += 2) {
      expect(ground(...by(id, seed, along, -1.6)) - surfaceY, `${along} m along, on the beach`).toBeGreaterThan(0);
      let last = -Infinity;
      for (const out of [3.5, 4.5, 6, 12]) {
        const under = surfaceY - ground(...by(id, seed, along, out));
        expect(under, `${along} m along, ${out} m out`).toBeGreaterThan(0.05);
        expect(under, `${along} m along, ${out} m out`).toBeGreaterThan(last + (deepens ? 0.05 : -1e-6));
        last = under;
      }
    }
  });

  it.each(CREEKS)('%s (%s): the surface ends inside its banks, and not on top of them', (id, seed) => {
    const { basin } = camp(id, seed).world;
    const ground = groundOf(id, seed);
    const { shore, spec } = waterOf(id, seed);
    const plan = planWater(spec.widthM, shore.distanceM, 'mid');
    const at = (along: number, out: number): [number, number] => by(id, seed, -along, plan.centreM + out - shore.distanceM);
    const surface = layWater(plan, (along, out) => shore.surfaceY - ground(...at(along, out)), (along) => creekWander(-along));
    const position = surface.getAttribute('position');
    const bed = surface.getAttribute('aBed');
    const across = plan.alongs.length;
    let wet = 0;
    for (let i = 0; i < position.count; i++) {
      const row = Math.floor(i / across);
      const back = bankDistance(basin!, ...at(position.getX(i), position.getZ(i)));
      if (Math.abs(position.getX(i)) > 26) continue;
      if (row === 0 || row === plan.acrossSegments) expect(bed.getX(i), `vertex ${i}, ${back.toFixed(2)} m back`).toBeLessThan(0);
      if (bed.getX(i) > 0.15) wet += 1;
    }
    expect(wet).toBeGreaterThan(across);
  });

  it('goes out as far as the far shore', () => {
    const plan = planWater(700, 9.5, 'low');
    expect(plan.centreM + plan.acrosses.at(-1)!).toBe(OPEN_WATER_M);
    expect(plan.alongs.at(-1)).toBe(OPEN_WATER_M);
    expect(plan.alongs[0]).toBe(-OPEN_WATER_M);
    // Which has to be past the last of the ground, or there is a gap of bed.
    expect(OPEN_WATER_M).toBeGreaterThan(150);
  });
});

describe('what it does with light', () => {
  const lit = (sun: number, sky: number) => {
    const light = (g: number) => ({ value: { g } }) as never;
    return showsBeside({ uLandSun: light(sun), uLandSunWay: { value: { y: 0.8 } } as never, uLandAbove: light(sky) });
  };

  it('puts the fire on the water at night and not at noon', () => {
    expect(lit(0, 0.004)).toBeGreaterThan(0.9);
    expect(lit(2.2, 0.6)).toBeLessThan(0.06);
    expect(lit(0, 0.12)).toBeLessThan(lit(0, 0.02));
  });

  it('shows the bed through clear water and nothing at all through black water', () => {
    /** What gets back up from this deep, looking down at it. */
    const through = (clarity: number, metres: number): number => Math.exp(-metres * murkOf(clarity) * 1.8);
    expect(through(0.85, 0.35), 'the creek at Pine Hollow').toBeGreaterThan(0.7);
    expect(through(0.97, 0.6), 'the tarn').toBeGreaterThan(0.6);
    expect(through(0.05, 0.35), 'the bottoms').toBeLessThan(0.01);
    expect(through(0.15, 0.35), 'silt').toBeLessThan(0.02);
    // "A mirror with a floor."
    expect(through(0.5, 0.1), 'the salt').toBeGreaterThan(0.6);
  });

  it('is a mirror on a still night and is not in a wind', () => {
    const still = steepness({ chop: 0, currentMs: 0 });
    expect(still).toBeLessThan(0.01);
    expect(still).toBeGreaterThan(0);
    expect(steepness({ chop: 0.4, currentMs: 0 })).toBeGreaterThan(still * 10);
    expect(steepness({ chop: 0, currentMs: 0.9 })).toBeGreaterThan(still * 3);
  });

  it('draws the creek round the same bends that the simulation cut', () => {
    // The shader is told the bends as text, so read them back and go round them.
    const [, wander] = /uShore\.w > 0\.0 \? (.+?) : 0\.0;/.exec(WATER_GLSL)!;
    const drawn = new Function('down', 'sin', `return ${wander};`) as (down: number, sin: (v: number) => number) => number;
    for (let along = -40; along <= 40; along += 1.7) expect(drawn(along, Math.sin)).toBeCloseTo(creekWander(along), 3);
  });
});

describe('the wood, for the water to look up', () => {
  const step = (WOOD_MAP.halfM * 2) / WOOD_MAP.size;
  const square = (v: number): number => Math.floor((v + WOOD_MAP.halfM) / step);

  it.each([
    ['cicada_bottoms', 'hollow'],
    ['pine_hollow', 'camp-night'],
    ['loonwater_narrows', 'hollow'],
  ])('%s (%s): has every tree in it, where it stands and as tall as it is', (id, seed) => {
    const { wood, world } = camp(id, seed);
    const map = paintWoodMap(wood ?? undefined, world.seed, groundOf(id, seed));
    let asked = 0;
    for (const tree of wood!.trees) {
      if (Math.max(Math.abs(tree.x), Math.abs(tree.z)) > WOOD_MAP.halfM - 1) continue;
      const o = (square(tree.z) * WOOD_MAP.size + square(tree.x)) * 4;
      const top = (map[o]! / 255) * 63 - 3;
      const height = SPECIES_SPEC[tree.species].nominalM * tree.scale;
      expect(top - tree.y, `${tree.species} at ${tree.x.toFixed(1)}, ${tree.z.toFixed(1)}`).toBeGreaterThan(height * 0.55);
      asked += 1;
    }
    expect(asked).toBeGreaterThan(12);
  });

  it.each(SEEDS)('has the bowed pine going the way that it goes, and nothing on the other side of it: %s', (seed) => {
    const { wood, world } = camp('ashfall_barrens', seed);
    const bowed = wood!.trees.find(goesAlong)!;
    const lone = paintWoodMap({ ...wood!, trees: [bowed] }, world.seed, () => 0);
    const none = paintWoodMap(undefined, world.seed, () => 0);
    // Everything that it has put there, from its foot, in its own frame.
    const painted: { along: number; aside: number }[] = [];
    for (let row = 0; row < WOOD_MAP.size; row++) {
      for (let column = 0; column < WOOD_MAP.size; column++) {
        const o = (row * WOOD_MAP.size + column) * 4;
        if (lone[o] === none[o]) continue;
        const [x, z] = [(column + 0.5) * step - WOOD_MAP.halfM - bowed.x, (row + 0.5) * step - WOOD_MAP.halfM - bowed.z];
        const [cos, sin] = [Math.cos(bowed.rotation), Math.sin(bowed.rotation)];
        painted.push({ along: x * cos - z * sin, aside: x * sin + z * cos });
      }
    }
    expect(painted.length).toBeGreaterThan(20);
    const [geometry] = createSpeciesGeometries(bowed.species, world.seed).slice(bowed.variant);
    geometry!.computeBoundingBox();
    const { min, max } = geometry!.boundingBox!;
    // As far as it goes each way, to within a square and a half, and it does not go the same way both ways.
    const slack = step * 1.5;
    expect(Math.max(...painted.map(({ along }) => along))).toBeCloseTo(max.x * bowed.scale, -Math.log10(slack * 2));
    expect(Math.min(...painted.map(({ along }) => along))).toBeCloseTo(min.x * bowed.scale, -Math.log10(slack * 2));
    expect(Math.abs(max.x + min.x) * bowed.scale, 'or this is a test of nothing').toBeGreaterThan(1.5);
    for (const { aside } of painted) {
      expect(aside).toBeLessThan(max.z * bowed.scale + slack);
      expect(aside).toBeGreaterThan(min.z * bowed.scale - slack);
    }
  });

  it('has nothing in it where there is nothing', () => {
    const { world, wood } = camp('loonwater_narrows', 'hollow');
    const map = paintWoodMap(wood ?? undefined, world.seed, groundOf('loonwater_narrows', 'hollow'));
    // The fire, which no tree hangs over at this campsite.
    const o = (square(0) * WOOD_MAP.size + square(0)) * 4;
    expect(map[o]).toBe(0);
    expect(map[o + 1]).toBe(255);
  });
});

describe('a hole in the rock, where there is no lake', () => {
  // "Kneel over it and there are stars underneath you."
  it.each(['camp-night', 'a third place'])('is where the pothole at the mesa is, and has the stars in it: %s', (seed) => {
    const standing = models('lantern_mesa', seed);
    const pothole = standing.find(({ id }) => id === 'pothole')!;
    const basin = basinOf(standing)!;
    expect(Math.hypot(basin.x - pothole.x, basin.z - pothole.z)).toBeLessThan(1.6);
    expect(basin.radiusM).toBeGreaterThan(0.5);

    const over = { x: basin.x + 1.1, z: basin.z };
    stirBasin(basin, { windSpeed: 1.5, rain: 0, seconds: 0 });
    expect(holdsStars(null, over)).toBe(1);
    expect(holdsStars(null, { x: basin.x + 30, z: basin.z }), 'from right across the mesa').toBe(0);
    // It is lower than the wind is, and it takes a good deal of it.
    stirBasin(basin, { windSpeed: 5, rain: 0, seconds: 0 });
    expect(holdsStars(null, over)).toBeGreaterThan(0.9);
    stirBasin(basin, { windSpeed: 14, rain: 0, seconds: 0 });
    expect(holdsStars(null, over)).toBeLessThan(0.1);
  });

  it('is nothing at a campsite that has neither, and on a visit when it is dry', () => {
    expect(basinOf(models('copperline_halt', 'hollow'))).toBeNull();
    expect(basinOf(models('lantern_mesa', 'hollow'))).toBeNull();
    stirBasin(null, { windSpeed: 0, rain: 0, seconds: 0 });
    expect(WATER.uBasin.value.z).toBe(0);
    expect(holdsStars(null, { x: 0, z: 0 })).toBe(0);
  });
});
