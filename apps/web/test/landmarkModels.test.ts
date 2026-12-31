/**
 * The models of the named things: that every one of them is there, that it
 * stands on the ground it stands on, and that somebody at the trailhead can
 * walk to the front of it and, where there is something to stand on, onto it.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import { LOCOMOTION, Rng, STEP_UP_M, WALL, deckHeight, footing, onLine, terrainHeight, type WalkableWorld } from '@somemore/sim';
import { Made, type Flat, type Spot } from '../src/render/landmarkMaker.js';
import { STAKES } from '../src/render/landmarkModels.js';
import { landmarksInTheWay, landmarksKeepClear, landmarksUnderfoot, outOf, standLandmarks, type StandingLandmark } from '../src/scene/landmarks.js';
import { groundBeside } from '../src/scene/Line.js';
import { LINE } from '../src/scene/line.js';
import { TRAIL_BEARING, TREE_LANDMARKS } from '../src/scene/wood.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

function stand(id: string, seed: string, planOnly = false): StandingLandmark[] {
  const { world, landmarks } = camp(id, seed);
  return standLandmarks({
    environmentId: id,
    seed: world.seed,
    radius: world.radius,
    basin: world.basin,
    ground: (x, z) => terrainHeight(x, z, world.seed, world.amplitude, world.basin),
    landmarks,
    planOnly,
  });
}

const triangles = ({ made }: StandingLandmark): number =>
  [made, ...(made.swings ? [made.swings.made] : [])].reduce((sum, one) => sum + one.finish().getAttribute('position').count / 3, 0);

/** The line at Copperline, which nobody has given a name: as much of it as is by the platform, and what there is of it further out than anybody can see from there. */
const BY_THE_PLATFORM = 'the-line';
const FURTHER_OUT = ['the-line-out', 'the-line-back', 'the-gantry'];
const isTheLine = (id: string): boolean => id === BY_THE_PLATFORM || FURTHER_OUT.includes(id);

/** Everywhere somebody who starts at the trailhead can get to, and how high they are standing there. */
function walkEverywhere(world: WalkableWorld): (x: number, z: number, within: number) => number[] {
  const step = 0.3;
  const half = Math.ceil(world.radius / step);
  const wide = half * 2 + 1;
  const shut = new Uint8Array(wide * wide);
  for (const { x, z, radius, soft } of world.obstacles) {
    if (soft) continue;
    const reach = radius + LOCOMOTION.bodyRadius;
    for (let i = Math.floor((x - reach) / step); i <= Math.ceil((x + reach) / step); i++) {
      for (let j = Math.floor((z - reach) / step); j <= Math.ceil((z + reach) / step); j++) {
        if (Math.abs(i) <= half && Math.abs(j) <= half && Math.hypot(i * step - x, j * step - z) < reach) shut[(i + half) * wide + j + half] = 1;
      }
    }
  }
  const feet = new Float32Array(wide * wide).fill(-Infinity);
  const out = world.radius - 1.4;
  const start: [number, number] = [Math.round((Math.cos(TRAIL_BEARING) * out) / step), Math.round((Math.sin(TRAIL_BEARING) * out) / step)];
  feet[(start[0] + half) * wide + start[1] + half] = footing(world, start[0] * step, start[1] * step);
  const queue = [start];
  for (let at = queue.pop(); at; at = queue.pop()) {
    const from = feet[(at[0] + half) * wide + at[1] + half]!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [i, j] = [at[0] + di, at[1] + dj];
      const [x, z] = [i * step, j * step];
      if (Math.hypot(x, z) > world.radius - LOCOMOTION.bodyRadius) continue;
      const cell = (i + half) * wide + j + half;
      if (shut[cell]) continue;
      const tops = (world.decks ?? []).map((deck) => deckHeight(deck, x, z)).filter((top) => top !== null);
      if (tops.some((top) => top - from > STEP_UP_M)) continue;
      const y = footing(world, x, z, from);
      if (y <= feet[cell]! + 0.05) continue;
      feet[cell] = y;
      queue.push([i, j]);
    }
  }
  return (x, z, within) => {
    const found: number[] = [];
    const reach = Math.ceil(within / step);
    const [ci, cj] = [Math.round(x / step), Math.round(z / step)];
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        if (Math.abs(i) > half || Math.abs(j) > half || Math.hypot(i * step - x, j * step - z) > within) continue;
        const y = feet[(i + half) * wide + j + half]!;
        if (y > -Infinity) found.push(y);
      }
    }
    return found;
  };
}

describe.each(EVERY_CAMP)('the models at %s, seed "%s"', (id, seed) => {
  const standing = stand(id, seed);
  const { world, landmarks } = camp(id, seed);

  it('makes everything the catalogue names that does not grow and is not in the sky', () => {
    const wanted = getEnvironment(id)!.scene.landmarks.filter((one) => one.kind !== 'sky' && !TREE_LANDMARKS.has(one.id));
    expect(standing.filter((one) => !isTheLine(one.id)).map((one) => one.id)).toEqual(wanted.map((one) => one.id));
    expect(standing.filter((one) => isTheLine(one.id)).map((one) => one.id)).toEqual(id === 'copperline_halt' ? [BY_THE_PLATFORM, ...FURTHER_OUT] : []);
    for (const one of standing) expect(triangles(one), one.id).toBeGreaterThan(10);
  });

  it('stands each of them on the ground, and in front of whoever has come to look at it', () => {
    // "Twenty metres out, one gunwale above water."
    const farOff = new Set(['sunken_boat', BY_THE_PLATFORM, ...FURTHER_OUT]);
    // And these two, which have a test of their own, are fastened to trees.
    const onBirches = new Set(['portage_sign', 'canoe_rest']);
    const level = (x: number, z: number): number => terrainHeight(x, z, world.seed, world.amplitude, world.basin);
    // Out along the line it was levelled, by whoever laid the line.
    const ground = (name: string, x: number, z: number): number => {
      if (!FURTHER_OUT.includes(name)) return level(x, z);
      const { along, aside } = onLine(LINE, x, z);
      return groundBeside(level, along, aside);
    };
    for (const one of standing) {
      const at = one.made.finish().getAttribute('position') as THREE.BufferAttribute;
      let clearance = Infinity;
      let nearest = Infinity;
      for (let i = 0; i < at.count; i++) {
        const [x, z] = outOf(one, [at.getX(i), at.getZ(i)]);
        clearance = Math.min(clearance, one.y + at.getY(i) - ground(one.id, x, z));
        nearest = Math.min(nearest, Math.hypot(at.getX(i), at.getZ(i)));
      }
      if (!onBirches.has(one.id)) expect(clearance, `${one.id} hangs in the air`).toBeLessThan(0.04);
      if (!farOff.has(one.id)) expect(nearest, `${one.id} is nowhere near its own front`).toBeLessThan(1.7);
    }
  });

  it('costs what was set aside for it', () => {
    const costs = (all: readonly StandingLandmark[]): number => all.reduce((sum, one) => sum + triangles(one), 0);
    expect(costs(standing.filter((one) => !FURTHER_OUT.includes(one.id)))).toBeLessThan(3800);
    // And each of the rest as much again, out where there is nothing else to draw.
    for (const one of standing.filter((it) => FURTHER_OUT.includes(it.id))) expect(costs([one]), one.id).toBeLessThan(3800);
  });

  it('is in the way of the same things whether or not it is drawn', () => {
    const plan = stand(id, seed, true);
    expect(landmarksInTheWay(plan)).toEqual(landmarksInTheWay(standing));
    expect(landmarksKeepClear(plan)).toEqual(landmarksKeepClear(standing));
    expect(landmarksUnderfoot(plan)).toEqual(landmarksUnderfoot(standing));
    expect(world.decks ?? []).toEqual(landmarksUnderfoot(standing));
  });

  it('can all be walked to, and onto', () => {
    const got = walkEverywhere(world);
    // A tree is where it is and has a trunk there, and so does a hole in the ground. Two metres off is near enough to see one.
    const itself = (name: string): boolean => TREE_LANDMARKS.has(name) || name === 'steam_vents';
    for (const one of landmarks) expect(got(one.x, one.z, itself(one.id) ? 1.9 : 0.5).length, `no way to ${one.id}`).toBeGreaterThan(0);
    for (const one of standing) {
      for (const deck of landmarksUnderfoot([one])) {
        if (Math.hypot(deck.x, deck.z) > world.radius - 0.6) continue;
        expect(
          got(deck.x, deck.z, Math.max(0.45, deck.halfWide)).some((y) => Math.abs(y - deck.y) < 0.12),
          `no way up onto ${one.id} at ${deck.x.toFixed(1)}, ${deck.z.toFixed(1)}`,
        ).toBe(true);
      }
    }
  });
});

it('nails the portage sign to a birch, and lashes the canoe rest between two', () => {
  for (const seed of SEEDS) {
    const { landmarks, wood } = camp('loonwater_narrows', seed);
    const birches = (name: string, within: number): number => {
      const at = landmarks.find((one) => one.id === name)!;
      return wood!.trees.filter((tree) => tree.species === 'paper_birch' && Math.hypot(tree.x - at.x, tree.z - at.z) < within).length;
    };
    expect(birches('portage_sign', 0.2), seed).toBe(1);
    expect(birches('canoe_rest', 1.3), seed).toBe(2);
  }
});

describe('a wall laid dry', () => {
  /** One to be asked about: where it goes, by how much of the way along it is and how far out from the middle of it, and how high it is there. */
  interface Laid {
    readonly made: Made;
    readonly on: (t: number, out?: number) => Flat;
    readonly high: (t: number) => number;
  }
  const meshes = new Map<Made, THREE.Mesh>();
  const meshOf = (made: Made): THREE.Mesh => {
    if (!meshes.has(made)) meshes.set(made, new THREE.Mesh(made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    return meshes.get(made)!;
  };
  /** How far in from outside there is some of it, so high over the ground. */
  const from = ({ made, on }: Laid, t: number, up: number): number | undefined => {
    const [[x, z], [ox, oz]] = [on(t), on(t, 2)];
    const eye = new THREE.Vector3(ox, made.spot.ground(x, z) + up, oz);
    return new THREE.Raycaster(eye, new THREE.Vector3(x - ox, 0, z - oz).normalize(), 0, 2.2).intersectObject(meshOf(made))[0]?.distance;
  };
  /** The top of it, and the most there is of nothing at all with some of it over that. They lean on one another, so it is a hand's breadth of it that is asked about. */
  const upIt = (wall: Laid, t: number, hand: number): { top: number; air: number } => {
    let [top, air] = [0, 0];
    for (let up = 0.04; up < 1.5; up += 0.04) {
      if ([0, -hand, hand].every((aside) => from(wall, t + aside, up) === undefined)) continue;
      air = Math.max(air, up - top);
      top = up;
    }
    return { top, air };
  };

  // Round from the east of the middle of it to the west, by way of the south, and up hill and down.
  const [r, round] = [3, 2.9];
  const on = (t: number, out = 0): Flat => [(r + out) * Math.cos(t * round), (r + out) * Math.sin(t * round)];
  const high = (t: number): number => 1 - 0.5 * Math.max(0, 1 - ((t - 0.6) / 0.15) ** 2);
  const made = new Made({ ground: (x: number, z: number) => 0.22 * Math.sin(x * 0.9) + 0.1 * z, rng: new Rng('laid') } as unknown as Spot);
  made.wall(Array.from({ length: 9 }, (_, i) => on(i / 8)), high, 0.5);
  const wall: Laid = { made, on, high };

  it('goes where its line goes, and no further', () => {
    const at = made.finish().getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [x, z] = [at.getX(i), at.getZ(i)];
      expect(Math.abs(Math.hypot(x, z) - r), `a corner of it at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(0.42);
      const t = Math.atan2(z, x) / round;
      expect(t).toBeGreaterThan(-0.04);
      expect(t).toBeLessThan(1.04);
    }
    for (const { x, z } of made.stops) expect(Math.abs(Math.hypot(x, z) - r)).toBeLessThan(0.1);
  });

  it('is as high as it is asked to be, with nothing of the row along the top of it in the air', () => {
    for (let t = 0.03; t < 0.97; t += 0.01) {
      const where = `${t.toFixed(2)} of the way along, where it is ${high(t).toFixed(2)} high`;
      const { top, air } = upIt(wall, t, 0.012);
      // The last of a row leans out over where the row has gone from.
      const ends = [-0.04, 0.04].some((aside) => high(t + aside) > 0.86 !== high(t) > 0.86);
      if (!ends) expect(air, `something in the air ${where}`).toBeLessThan(0.1);
      expect(top, where).toBeGreaterThan(high(t) - 0.09);
      expect(top, where).toBeLessThan(high(t) + 0.34);
      // Where it has come down that row was the first of it to go.
      if (high(t) < 0.8) expect(top, `and there is still some of the top of it ${where}`).toBeLessThan(high(t) + 0.09);
    }
  });

  it('is one wall from one end of it to the other, with no step in it', () => {
    const face = (t: number): number => from(wall, t, 0.3)!;
    for (let t = 0.03; t < 0.96; t += 0.005) expect(Math.abs(face(t + 0.005) - face(t)), t.toFixed(3)).toBeLessThan(0.03);
  });

  it('goes all the way round the fold, and is as high there as the one it is listened to at', () => {
    for (const seed of SEEDS) {
      const { made: fold } = stand('foxglove_fells', seed).find(({ id }) => id === 'the_fold')!;
      // From one side of the way in to the other.
      const circle = (t: number, out = 0): Flat => [(4.45 + out) * Math.sin(0.3 + t * 5.68), -4.75 + (4.45 + out) * Math.cos(0.3 + t * 5.68)];
      for (let t = 0; t <= 1; t += 0.02) {
        const { top, air } = upIt({ made: fold, on: circle, high: () => WALL.high }, t, 0.004);
        expect(air, `${seed}: in the air, ${t.toFixed(2)} of the way round`).toBeLessThan(0.15);
        expect(top, `${seed}: ${t.toFixed(2)} of the way round`).toBeGreaterThan(t < 0.2 ? WALL.high + 0.05 : WALL.high - 0.25);
      }
    }
  });
});

describe('what the catalogue counts out', () => {
  const one = (id: string, name: string) => stand(id, 'hollow').find((it) => it.id === name)!.made;

  it('has as many as it says', () => {
    expect(STAKES).toBe(31);
    expect(one('ashfall_barrens', 'stake_line').stops).toHaveLength(31);
    expect(one('lantern_mesa', 'cairn_line').stops).toHaveLength(7);
  });

  it('steams, holds water, hangs and swings where it says it does', () => {
    expect(one('ashfall_barrens', 'steam_vents').steam.length).toBeGreaterThan(2);
    expect(one('ashfall_barrens', 'the_tub').steam.length).toBeGreaterThan(0);
    expect(one('lantern_mesa', 'pothole').pools).toHaveLength(1);
    // What is in the tub goes up and down, so it is not part of the tub.
    expect(one('ashfall_barrens', 'the_tub').pools).toHaveLength(0);
    for (const [id, name] of [['sweetgrass_coulee', 'fence_line'], ['copperline_halt', 'signal_gantry']] as const) expect(one(id, name).wires.length, name).toBeGreaterThan(10);
    expect(one('foxglove_fells', 'the_gate').swings).not.toBeNull();
  });
});
