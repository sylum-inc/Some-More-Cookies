/**
 * Where the low things grow.
 *
 * Read against the catalogue's own sentences, which is the point of the file:
 * "in rings", "in a perfectly straight line", "holds the trail edge",
 * "nothing at all past twenty metres". All of it was once scattered over a
 * disc by a single rule, and it looked plausible enough that three art reviews
 * complained about the shape of a fern before anybody noticed that every
 * campsite had been planted identically.
 */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import { bankDistance } from '@somemore/sim';
import { BRUSH_SPEC, KIT_BRUSH } from '../src/render/brush.js';
import type { BrushKind } from '../src/render/brushAtlas.js';
import { isWater } from '../src/scene/layout.js';
import { earthOver, into, type StandingLandmark } from '../src/scene/landmarks.js';
import { MOSS_RINGS, TRACK, TRODDEN_M, ventsOf, type Plant } from '../src/scene/undergrowth.js';
import { TRAIL_BEARING, isPlantedAsWood } from '../src/scene/wood.js';
import { EVERY_CAMP, SEEDS, camp, growUndergrowth, groundOf, models, standing, undergrowth } from './camp.js';

const plants = (id: string, seed: string, kind: BrushKind): readonly Plant[] =>
  undergrowth(id, seed).find((planting) => planting.kind === kind)?.plants ?? [];

/** Along the path in from the fire, and to the side of the middle of it. */
const path = (p: { x: number; z: number }): [number, number] => [
  p.x * Math.cos(TRAIL_BEARING) + p.z * Math.sin(TRAIL_BEARING),
  Math.abs(-p.x * Math.sin(TRAIL_BEARING) + p.z * Math.cos(TRAIL_BEARING)),
];

/** Metres from the water's edge, positive on land. */
const bank = (id: string, seed: string) => {
  const { basin } = camp(id, seed).world;
  return (p: { x: number; z: number }): number => (basin ? bankDistance(basin, p.x, p.z) : Infinity);
};

/**
 * How many times thicker it grows where `inside` says than everywhere else.
 *
 * Against the ground it could have grown on, sampled, rather than against the
 * whole disc: a strip that is mostly path and water has few plants in it
 * however much they like it there.
 */
function thicker(id: string, seed: string, kind: BrushKind, inside: (p: { x: number; z: number }) => boolean): number {
  const { world } = camp(id, seed);
  const ground = groundOf(id, seed);
  let within = 0;
  let without = 0;
  for (let x = -world.radius; x <= world.radius; x += 0.5) {
    for (let z = -world.radius; z <= world.radius; z += 0.5) {
      const p = { x, z };
      const out = Math.hypot(x, z);
      const [along, aside] = path(p);
      if (out > world.radius || out < 6 || (along > 0 && aside < 1.6) || isWater(world.basin, x, z, ground(x, z))) continue;
      if (inside(p)) within++;
      else without++;
    }
  }
  const grown = plants(id, seed, kind).filter((p) => Math.hypot(p.x, p.z) > 6 && Math.hypot(p.x, p.z) <= world.radius);
  const near = grown.filter(inside).length;
  return near / within / Math.max(1e-9, (grown.length - near) / without);
}

/**
 * The index of dispersion: how uneven the counts are, square by square.
 *
 * One for anything thrown down at random, whatever its density. Patches with
 * bare ground between them come out well above it, and ground that is covered
 * comes out below, because covering is more even than chance.
 *
 * The squares are sized to hold about four plants each. Counting something
 * sparse on a fine lattice gives noughts and ones, which is about one whether
 * it grows in patches or not.
 */
function dispersion(id: string, seed: string, kind: BrushKind, reach = camp(id, seed).world.radius): number {
  const items = plants(id, seed, kind).filter((p) => Math.hypot(p.x, p.z) < reach);
  const cell = Math.min(4.5, Math.sqrt((4 * Math.PI * reach * reach) / items.length));
  const ashore = bank(id, seed);
  const { fuel, world } = camp(id, seed);
  const stood = [...world.obstacles, ...fuel.map(({ x, z }) => ({ x, z, radius: 0.9 }))].filter(({ radius }) => radius > cell / 4);
  const counts = new Map<string, number>();
  for (const p of items) {
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const cells: number[] = [];
  const half = Math.ceil(reach / cell);
  for (let i = -half; i < half; i++) {
    for (let j = -half; j < half; j++) {
      const at = { x: (i + 0.5) * cell, z: (j + 0.5) * cell };
      const [along, aside] = path(at);
      // Squares that are part clearing, part path or part river say nothing. Nor does one that is a good part cedar, or a heap of wood.
      if (stood.some(({ x, z, radius }) => Math.hypot(x - at.x, z - at.z) < radius + cell / 2)) continue;
      if (Math.hypot(at.x, at.z) < 6.5 + cell || Math.hypot(at.x, at.z) > reach - cell || (along > 0 && aside < 2.5 + cell) || ashore(at) < 3 + cell) continue;
      cells.push(counts.get(`${i},${j}`) ?? 0);
    }
  }
  expect(cells.length).toBeGreaterThan(20);
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
  return cells.reduce((a, b) => a + (b - mean) ** 2, 0) / cells.length / mean;
}

/** Whether a point is over the boards or the concrete of a landmark: the flat of it, whichever way it runs. */
const onBoards = (one: StandingLandmark, p: { x: number; z: number }): boolean => {
  const [x, z] = into(one, p);
  return one.made.treads.some(({ from, to, wide }) => {
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const long = Math.hypot(dx, dz);
    const along = ((x - from[0]) * dx + (z - from[2]) * dz) / long;
    const aside = ((z - from[2]) * dx - (x - from[0]) * dz) / long;
    return along > 0 && along < long && Math.abs(aside) < wide / 2;
  });
};

describe('the undergrowth a campsite is described as having', () => {
  it('is the same on every visit', () => {
    expect(growUndergrowth('pine_hollow', 'x')).toEqual(growUndergrowth('pine_hollow', 'x'));
  });

  it.each(EVERY_CAMP)('%s (%s) grows everything its file lists', (id, seed) => {
    for (const kit of getEnvironment(id)!.scene.vegetation) {
      if (isPlantedAsWood(kit.kitId)) continue;
      expect(KIT_BRUSH[kit.kitId], `${kit.kitId} is described and has no shape`).toBeDefined();
      const grown = plants(id, seed, KIT_BRUSH[kit.kitId]!);
      expect(grown.length, `${kit.label} was described and never planted`).toBeGreaterThan(8);
      for (const plant of grown) {
        const height = plant.scale * BRUSH_SPEC[KIT_BRUSH[kit.kitId]!].nominalM;
        expect(height).toBeGreaterThanOrEqual(kit.heightRange.min * 0.999);
        expect(height).toBeLessThanOrEqual(kit.heightRange.max * 1.001);
      }
    }
  });

  it.each(EVERY_CAMP)('%s (%s) grows nothing in the clearing, on the path, or through anything', (id, seed) => {
    const { keepOut, world } = camp(id, seed);
    const built = models(id, seed);
    const ground = earthOver(built, groundOf(id, seed));
    const trunks = standing(id, seed);
    // Gathered up and asserted on once: there are four thousand of them.
    const wrong = new Set<string>();
    for (const { kind, plants: grown } of undergrowth(id, seed)) {
      for (const p of grown) {
        if (Math.hypot(p.x, p.z) < TRODDEN_M) wrong.add(`${kind} in the clearing`);
        const [along, aside] = path(p);
        if (along > 0 && aside < 0.95) wrong.add(`${kind} on the path`);
        if (keepOut.some((thing) => Math.hypot(thing.x - p.x, thing.z - p.z) < thing.radius)) wrong.add(`${kind} through something you can reach`);
        if (trunks.some((tree) => Math.hypot(tree.x - p.x, tree.z - p.z) < tree.trunk)) wrong.add(`${kind} inside a trunk`);
        if (built.some((one) => onBoards(one, p))) wrong.add(`${kind} up through what you stand on`);
        const floor = ground(p.x, p.z);
        // What floats is on the water, and nothing else is under it.
        if (isWater(world.basin, p.x, p.z, floor)) {
          if (kind !== 'duckweed') wrong.add(`${kind} under water`);
          else if (p.y < -0.16) wrong.add('duckweed under water');
        } else if (kind === 'duckweed') wrong.add('duckweed on dry land');
        else if (Math.abs(p.y - floor) > 0.03) wrong.add(`${kind} off the ground`);
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it.each([['foxglove_fells', 'peat_cutting', 0.5, 75], ['ashfall_barrens', 'ash_dunes', 0.25, 6]] as const)('grows on the earth at %s that is in the %s, and not under it', (id, landmark, up, atLeast) => {
    let grown = 0;
    for (const seed of SEEDS) {
      const heap = models(id, seed).filter((one) => one.id === landmark);
      expect(heap).toHaveLength(1);
      const bare = groundOf(id, seed);
      const over = earthOver(heap, bare);
      const on = undergrowth(id, seed).flatMap((planting) => planting.plants).filter((p) => over(p.x, p.z) - bare(p.x, p.z) > up);
      for (const p of on) expect(Math.abs(p.y - over(p.x, p.z))).toBeLessThan(0.03);
      grown += on.length;
    }
    // Hardly anything grows in ash, and on one night in ten none of that is on the dunes.
    expect(grown).toBeGreaterThan(atLeast);
  });

  it('grows in a hollow that is lower than the lake and nowhere near it', () => {
    /*
     * The land dips below the waterline in places no water reaches. Those were
     * left bare of everything, and duckweed was floating in them.
     */
    let hollows = 0;
    for (const [id, seed] of EVERY_CAMP) {
      const { world } = camp(id, seed);
      if (!world.basin) continue;
      const ground = groundOf(id, seed);
      for (const { kind, plants: grown } of undergrowth(id, seed)) {
        if (kind !== 'duckweed') hollows += grown.filter((p) => ground(p.x, p.z) < -0.16 && bankDistance(world.basin!, p.x, p.z) > 3).length;
      }
    }
    expect(hollows).toBeGreaterThan(50);
  });

  it('grows three ages of a thing rather than one', () => {
    const kit = getEnvironment('foxglove_fells')!.scene.vegetation.find((k) => k.kitId === 'kit_heather')!;
    const { min, max } = kit.heightRange;
    const at = plants('foxglove_fells', 'hollow', 'heather').map((p) => (p.scale * BRUSH_SPEC.heather.nominalM - min) / (max - min));
    const share = (from: number, to: number): number => at.filter((t) => t >= from - 1e-9 && t <= to + 1e-9).length / at.length;
    expect(share(0, 0.2)).toBeGreaterThan(0.2);
    expect(share(0.36, 0.6)).toBeGreaterThan(0.4);
    expect(share(0.84, 1)).toBeGreaterThan(0.1);
    // And nothing between them, which is what makes them ages and not a spread.
    expect(share(0.21, 0.35)).toBe(0);
    expect(share(0.61, 0.83)).toBe(0);
  });
});

describe('each kind grows the way its own sentence says', () => {
  it.each(SEEDS)('moss "only in the warm ground around the vents, in rings" (%s)', (seed) => {
    const { landmarks, world } = camp('ashfall_barrens', seed);
    const vents = ventsOf({ landmarks, seed: world.seed, radius: world.radius });
    expect(vents).toHaveLength(3);
    const moss = plants('ashfall_barrens', seed, 'thermal_moss');
    const from = moss.map((p) => Math.min(...vents.map((v) => Math.hypot(v.x - p.x, v.z - p.z))));
    for (const d of from) expect(MOSS_RINGS.some(([ring]) => Math.abs(d - ring) < 0.131), `${d.toFixed(2)} m from a vent`).toBe(true);
    // The middle of a vent is hot and bare, and so is the ash between one
    // ring and the next, even with the widest mat in the catalogue on each.
    expect(Math.min(...from)).toBeGreaterThan(1);
    const widest = (0.46 / 2) * Math.max(...moss.map((p) => p.scale));
    for (let k = 1; k < MOSS_RINGS.length; k++) expect(MOSS_RINGS[k]![0] - MOSS_RINGS[k - 1]![0] - 0.26 - widest * 2).toBeGreaterThan(-0.05);
    // Each of the three has some.
    for (const v of vents) expect(moss.filter((p) => Math.hypot(v.x - p.x, v.z - p.z) < 4).length).toBeGreaterThan(5);
  });

  it.each(SEEDS)('weeds "in a perfectly straight line" (%s)', (seed) => {
    const c = Math.cos(TRACK.bearing);
    const s = Math.sin(TRACK.bearing);
    const weeds = plants('copperline_halt', seed, 'track_weed');
    const between = weeds.filter((p) => {
      const across = -p.x * s + p.z * c - TRACK.offsetM;
      expect([0, -0.42, 0.42, -1.05, 1.05].some((row) => Math.abs(across - row) < 0.071), `${across.toFixed(2)} m across`).toBe(true);
      // None of them is growing out of the top of a rail.
      expect(Math.abs(Math.abs(across) - TRACK.gaugeM / 2)).toBeGreaterThan(0.2);
      return Math.abs(across) < 0.1;
    });
    // The middle row runs end to end: that is the line you see.
    const along = between.map((p) => p.x * c + p.z * s).sort((a, b) => a - b);
    expect(along.at(-1)! - along[0]!).toBeGreaterThan(50);
  });

  it.each(SEEDS)('devil’s club "along the wet seep", bracken "thickest along the creek path" (%s)', (seed) => {
    const seep = bank('cedar_switchback', seed);
    expect(thicker('cedar_switchback', seed, 'devils_club', (p) => seep(p) < 3)).toBeGreaterThan(3);
    const creek = bank('pine_hollow', seed);
    expect(thicker('pine_hollow', seed, 'bracken', (p) => creek(p) < 3.5)).toBeGreaterThan(1.6);
  });

  it('salal "holds the trail edge", and salt grass the edge of the causeway', () => {
    for (const seed of SEEDS) {
      const edge = (p: { x: number; z: number }): boolean => path(p)[0] > 4.5 && path(p)[1] < 4.2;
      expect(thicker('longlight_shore', seed, 'salal', edge)).toBeGreaterThan(2.5);
      expect(thicker('mirror_flats', seed, 'salt_grass', edge)).toBeGreaterThan(2.5);
    }
  });

  it('heather and shortgrass and fern run "wall to wall", with no hole in any of them', () => {
    for (const [id, kind] of [['foxglove_fells', 'heather'], ['sweetgrass_coulee', 'shortgrass'], ['cedar_switchback', 'swordfern']] as const) {
      for (const seed of SEEDS) {
        const spread = dispersion(id, seed, kind);
        expect(spread, `${kind} (${seed}) ${spread.toFixed(2)}`).toBeLessThan(1);
      }
    }
  });

  it('and what grows in patches grows in patches', () => {
    for (const [id, kind] of [
      ['ashfall_barrens', 'lupine'],
      ['loonwater_narrows', 'lichen'],
      ['foxglove_fells', 'cotton_grass'],
      ['foxglove_fells', 'rust_bracken'],
      ['lantern_mesa', 'crust'],
      ['copperline_halt', 'rabbitbrush'],
      ['longlight_shore', 'dune_grass'],
      ['cicada_bottoms', 'palmetto'],
    ] as const) {
      for (const seed of SEEDS) {
        const spread = dispersion(id, seed, kind);
        expect(spread, `${kind} (${seed}) ${spread.toFixed(2)}`).toBeGreaterThan(1.8);
      }
    }
  });

  it('desert scrub keeps its distance from its neighbours', () => {
    for (const seed of SEEDS) {
      const scrub = plants('lantern_mesa', seed, 'blackbrush');
      const near = scrub.map((a) => Math.min(...scrub.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))).sort((a, b) => a - b);
      // Thrown down at random at this density, one in ten would be under a metre.
      expect(near[Math.floor(near.length * 0.1)]).toBeGreaterThan(1.2);
    }
  });

  it('pickleweed stops at twenty metres', () => {
    for (const seed of SEEDS) {
      for (const p of plants('mirror_flats', seed, 'pickleweed')) expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(20);
    }
  });

  it('foxgloves stand "along the wall base"', () => {
    for (const seed of SEEDS) {
      const { landmarks } = camp('foxglove_fells', seed);
      const walls = landmarks.filter((l) => l.id === 'the_fold' || l.id === 'the_gate');
      expect(walls.length).toBeGreaterThan(0);
      const beside = plants('foxglove_fells', seed, 'foxglove').filter((p) => walls.some((w) => Math.hypot(w.x - p.x, w.z - p.z) < 2.5));
      expect(beside.length).toBeGreaterThan(3);
    }
  });

  it('krummholz is all flagged the same way', () => {
    for (const seed of SEEDS) {
      const turns = plants('meltwater_cirque', seed, 'krummholz').map((p) => p.rotation);
      expect(Math.max(...turns) - Math.min(...turns)).toBeLessThan(0.61);
    }
  });
});
