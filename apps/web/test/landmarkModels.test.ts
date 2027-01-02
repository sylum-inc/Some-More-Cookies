/**
 * The models of the named things: that every one of them is there, that it
 * stands on the ground it stands on, and that somebody at the trailhead can
 * walk to the front of it and, where there is something to stand on, onto it.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { LOCOMOTION, Rng, STEP_UP_M, TUB, WALL, deckHeight, footing, onLine, standsInTheRock, terrainHeight, type WalkableWorld } from '@somemore/sim';
import { createDriftGeometry, terrainGridFor } from '../src/render/geometry.js';
import { Made, type Flat, type Spot } from '../src/render/landmarkMaker.js';
import { CELLS, LANDMARK_SHEET, paintLandmarks } from '../src/render/landmarkSheet.js';
import { STAKES } from '../src/render/landmarkModels.js';
import { landmarksDrifts, landmarksInTheWay, landmarksKeepClear, landmarksUnderfoot, outOf, standLandmarks, type StandingLandmark } from '../src/scene/landmarks.js';
import { groundBeside } from '../src/scene/Line.js';
import { LINE } from '../src/scene/line.js';
import { TRAIL_BEARING, TREE_LANDMARKS } from '../src/scene/wood.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

function stand(id: string, seed: string, planOnly = false, leftHere: readonly { readonly secretId: string }[] = []): StandingLandmark[] {
  const { world, landmarks } = camp(id, seed);
  return standLandmarks({
    environmentId: id,
    seed: world.seed,
    radius: world.radius,
    basin: world.basin,
    ground: (x, z) => terrainHeight(x, z, world.seed, world.amplitude, world.basin),
    landmarks,
    leftHere,
    planOnly,
  });
}

/** All the solid parts that one is drawn in: what stands, what hangs on it, what is in it, and what goes round on top of it, with the bars that are only drawn from close to. */
function parts({ made }: StandingLandmark): readonly Made[] {
  const { swings, inside, bars, mill } = made;
  const turns = mill ? [mill.head, mill.wheel, mill.rod] : [];
  return [made, swings?.made, inside, bars, ...turns, ...turns.map((one) => one.bars)].filter((one): one is Made => one !== null && one !== undefined);
}

/** What is drawn of it, and what there is of the floor in it, which is drawn with the floor. */
const triangles = (one: StandingLandmark): number =>
  parts(one).reduce((sum, part) => sum + part.finish().getAttribute('position').count / 3, 0) +
  one.made.drifts.reduce((sum, { heap }) => sum + (heap.length - 1) * (heap[0]!.length - 1) * 2, 0);

/** Every corner of that, in its own metres. */
function corners({ made }: StandingLandmark): (readonly [number, number, number])[] {
  const at = made.finish().getAttribute('position');
  return [...Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)] as const), ...made.drifts.flatMap(({ heap }) => heap.flat())];
}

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

/** All there is of this is something to look at, so it is made with those (`found/`), and is in `finds.test.ts`. */
const IS_A_FIND = new Set(['portage_sign']);
/** Two trees, and what is made of them is the inside of one: that is in `hollow.test.ts`. */
const IS_IN_A_TREE = new Set(['the_two_cedars']);

describe.each(EVERY_CAMP)('the models at %s, seed "%s"', (id, seed) => {
  const standing = stand(id, seed);
  const { world, landmarks } = camp(id, seed);

  it('makes everything the catalogue names that does not grow and is not in the sky', () => {
    const wanted = getEnvironment(id)!.scene.landmarks.filter((one) => one.kind !== 'sky' && (!TREE_LANDMARKS.has(one.id) || IS_IN_A_TREE.has(one.id)));
    expect(standing.filter((one) => !isTheLine(one.id)).map((one) => one.id)).toEqual(wanted.map((one) => one.id));
    expect(standing.filter((one) => isTheLine(one.id)).map((one) => one.id)).toEqual(id === 'copperline_halt' ? [BY_THE_PLATFORM, ...FURTHER_OUT] : []);
    for (const one of standing) {
      if (IS_A_FIND.has(one.id) || IS_IN_A_TREE.has(one.id)) expect(one.made.finds, one.id).toHaveLength(1);
      else expect(triangles(one), one.id).toBeGreaterThan(10);
    }
  });

  it('stands each of them on the ground, and in front of whoever has come to look at it', () => {
    // "Twenty metres out, one gunwale above water."
    // And wherever there is always water enough to be read off it.
    const farOff = new Set(['sunken_boat', 'gauge_board', BY_THE_PLATFORM, ...FURTHER_OUT]);
    // And this, which has a test of its own, is fastened to trees.
    const onBirches = new Set(['canoe_rest']);
    const level = (x: number, z: number): number => terrainHeight(x, z, world.seed, world.amplitude, world.basin);
    // Out along the line it was levelled, by whoever laid the line.
    const ground = (name: string, x: number, z: number): number => {
      if (!FURTHER_OUT.includes(name)) return level(x, z);
      const { along, aside } = onLine(LINE, x, z);
      return groundBeside(level, along, aside);
    };
    for (const one of standing.filter((it) => !IS_A_FIND.has(it.id) && !IS_IN_A_TREE.has(it.id))) {
      let clearance = Infinity;
      let nearest = Infinity;
      for (const [across, up, out] of corners(one)) {
        const [x, z] = outOf(one, [across, out]);
        clearance = Math.min(clearance, one.y + up - ground(one.id, x, z));
        nearest = Math.min(nearest, Math.hypot(across, out));
      }
      if (!onBirches.has(one.id)) expect(clearance, `${one.id} hangs in the air`).toBeLessThan(0.04);
      if (!farOff.has(one.id)) expect(nearest, `${one.id} is nowhere near its own front`).toBeLessThan(1.7);
    }
  });

  it('has something under the feet of whatever sits on it', () => {
    const down = new THREE.Raycaster();
    for (const one of standing) {
      const dry = one.made.perches.filter(({ wet }) => !wet);
      if (dry.length === 0) continue;
      const solid = new THREE.Mesh(one.made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const wires = Array.from({ length: one.made.wires.length / 2 }, (_, i) => new THREE.Line3(new THREE.Vector3(...one.made.wires[i * 2]!), new THREE.Vector3(...one.made.wires[i * 2 + 1]!)));
      for (const { at } of dry) {
        const here = new THREE.Vector3(...at);
        // Two feet are further apart than two boards are.
        const under = [[0, 0], [0.02, 0], [-0.02, 0], [0, 0.02], [0, -0.02]].flatMap(([x, z]) => {
          down.set(new THREE.Vector3(at[0] + x!, at[1] + 0.3, at[2] + z!), new THREE.Vector3(0, -1, 0));
          return down.intersectObject(solid).map(({ distance }) => Math.abs(distance - 0.3));
        });
        const off = Math.min(...under, ...wires.map((wire) => wire.closestPointToPoint(here, true, new THREE.Vector3()).distanceTo(here)));
        expect(off, `${one.id}, at ${at.map((m) => m.toFixed(2)).join(', ')}`).toBeLessThan(0.03);
      }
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
        // The highest of a heap that is not in under what it has blown up against.
        const clear = (x: number, z: number): boolean => world.obstacles.every((thing) => Math.hypot(x - thing.x, z - thing.z) > thing.radius + LOCOMOTION.bodyRadius);
        const top = deck.heap ? Math.max(...deck.heap.flat().filter(([x, , z]) => clear(x, z)).map(([, y]) => y)) : deck.y;
        expect(
          got(deck.x, deck.z, Math.max(0.45, deck.halfWide, deck.heap ? deck.halfLong : 0)).some((y) => Math.abs(y - top) < 0.12),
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

describe('what they are painted with', () => {
  /** How big a dot of it is on each triangle, metres, whichever way that is more. */
  const dots = (made: Made): number[] => {
    const geometry = made.finish();
    const [at, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')] as [THREE.BufferAttribute, THREE.BufferAttribute];
    return Array.from({ length: at.count / 3 }, (_, t) => {
      const corner = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(at, t * 3 + i);
      const texel = (i: number): THREE.Vector2 => new THREE.Vector2().fromBufferAttribute(uv, t * 3 + i).multiplyScalar(LANDMARK_SHEET);
      const [a, ua] = [corner(0), texel(0)];
      const [ab, ac, ub, uc] = [corner(1).sub(a), corner(2).sub(a), texel(1).sub(ua), texel(2).sub(ua)];
      const det = ub.x * uc.y - uc.x * ub.y;
      const across = ab.clone().multiplyScalar(uc.y).addScaledVector(ac, -ub.y).divideScalar(det);
      const up = ac.multiplyScalar(ub.x).addScaledVector(ab, -uc.x).divideScalar(det);
      return Math.max(across.length(), up.length());
    });
  };
  const plain = (): Made => new Made({ ground: () => 0, rng: new Rng('plain') } as unknown as Spot);

  it('has no bigger dots on a boulder than on a stone in your hand', () => {
    // On the ground they are three centimetres. On the largest of these they were seventeen.
    for (const size of [0.3, 0.8, 1.6, 3.2]) {
      for (const flat of [false, true]) {
        const made = plain();
        made.rock(0, 0, [size, size * 0.6, size * 0.9], { flat });
        const all = dots(made).sort((a, b) => a - b);
        expect(all[Math.floor(all.length * 0.9)]!, `${size} m, ${flat ? 'flat' : 'round'}`).toBeLessThan(0.08);
      }
    }
  });

  it('has no bigger ones on bare rock that somebody can walk about on', () => {
    const made = plain();
    const rows = Array.from({ length: 6 }, (_, j) => Array.from({ length: 6 }, (__, k): [number, number, number] => [k * 0.9, Math.sin(j + k) * 0.2, j * 1.1]));
    made.bare(rows, CELLS.slabTop);
    expect(Math.max(...dots(made))).toBeLessThan(0.05);
    for (const id of ['the_point', 'the_quartz_seam']) {
      const all = dots(stand('loonwater_narrows', 'hollow').find((one) => one.id === id)!.made).sort((a, b) => a - b);
      expect(all[Math.floor(all.length * 0.9)]!, id).toBeLessThan(0.075);
    }
  });

  it('has cracks in it that are lines, and not rows of stitches', () => {
    const { paint } = paintLandmarks();
    for (const name of ['stone', 'slabTop', 'wetRock'] as const) {
      const cell = CELLS[name];
      const light = (x: number, y: number): number => {
        // The first row of the bytes is the bottom one.
        const o = ((LANDMARK_SHEET - 1 - (cell.y + y)) * LANDMARK_SHEET + cell.x + ((x + cell.w) % cell.w)) * 4;
        return paint[o]! + paint[o + 1]! + paint[o + 2]!;
      };
      const all = Array.from({ length: cell.w * cell.h }, (_, i) => light(i % cell.w, Math.floor(i / cell.w))).sort((a, b) => a - b);
      const dark = all[Math.floor(all.length * 0.05)]!;
      let [crack, alone] = [0, 0];
      for (let y = 1; y < cell.h - 1; y++) {
        for (let x = 0; x < cell.w; x++) {
          if (light(x, y) > dark) continue;
          crack += 1;
          const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => light(x + dx!, y + dy!) <= dark * 1.35);
          if (!beside) alone += 1;
        }
      }
      expect(alone / crack, name).toBeLessThan(0.12);
    }
  });
});

describe('what of them is the floor', () => {
  const drifts = (id: string, seed: string) => landmarksDrifts(stand(id, seed));

  it('is the sand against the big log, the ash dunes, the moor over the peat and the last of the snow', () => {
    const found = EVERY_CAMP.filter(([, seed]) => seed === SEEDS[0]).flatMap(([id, seed]) => drifts(id, seed).map((one) => [one.id, one.of, one.alone]));
    expect(found.sort()).toEqual([
      ['ash_dunes', 'blown', true],
      ['peat_cutting', 'ground', false],
      ['snow_patches', 'snow', false],
      ['the_big_log', 'ground', false],
    ]);
  });

  it.each(SEEDS)('goes into the ground at its edges, and stands up out of it in the middle (%s)', (seed) => {
    for (const [id, tall] of [['longlight_shore', 0.3], ['ashfall_barrens', 0.6]] as const) {
      const { world } = camp(id, seed);
      const over = ([x, y, z]: readonly [number, number, number]): number => y - terrainHeight(x, z, world.seed, world.amplitude, world.basin);
      for (const { heaps } of drifts(id, seed)) {
        for (const rows of heaps) {
          const up = rows.map((row) => row.map(over));
          expect(Math.max(...up.flat()), id).toBeGreaterThan(tall);
          // The side away from a log is the one with an edge. Against the log it goes in under that.
          for (const row of up) expect(row[row.length - 1]!, `${id}: it has an edge that can be seen`).toBeLessThan(0.02);
          for (const end of [up[0]!, up[up.length - 1]!]) expect(Math.max(...end), `${id}: it stops, and does not run out`).toBeLessThan(0.3);
        }
      }
    }
  });

  it.each(SEEDS)('is walked on as it is drawn, with nobody up to their knees in it (%s)', (seed) => {
    for (const id of ['longlight_shore', 'ashfall_barrens', 'foxglove_fells']) {
      const { world } = camp(id, seed);
      for (const { id: of, heaps } of drifts(id, seed)) {
        const drawn = new THREE.Mesh(createDriftGeometry(heaps, terrainGridFor(world.seed, world.radius, world.basin)), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        drawn.updateMatrixWorld();
        const box = new THREE.Box3().setFromObject(drawn);
        let over = 0;
        for (let x = box.min.x; x < box.max.x; x += 0.37) {
          for (let z = box.min.z; z < box.max.z; z += 0.37) {
            const top = new THREE.Raycaster(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)).intersectObject(drawn)[0]?.point.y ?? -Infinity;
            const ground = terrainHeight(x, z, world.seed, world.amplitude, world.basin);
            if (top > ground + 0.1) over += 1;
            expect(footing(world, x, z), `${of}, at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(Math.max(top, ground) - 0.01);
          }
        }
        expect(over, of).toBeGreaterThan(30);
      }
    }
  });

  it('has the same picture on it as the ground it lies on, in the same place', () => {
    const { world } = camp('longlight_shore', 'hollow');
    const grid = terrainGridFor(world.seed, world.radius, world.basin);
    const geometry = createDriftGeometry(drifts('longlight_shore', 'hollow').flatMap(({ heaps }) => heaps), grid);
    const [at, uv, normal] = [geometry.getAttribute('position'), geometry.getAttribute('uv'), geometry.getAttribute('normal')];
    for (let i = 0; i < at.count; i++) {
      expect(uv.getX(i)).toBeCloseTo(at.getX(i) / grid.size + 0.5, 5);
      expect(uv.getY(i)).toBeCloseTo(0.5 - at.getZ(i) / grid.size, 5);
      expect(normal.getY(i), 'it is inside out').toBeGreaterThan(0);
    }
  });
});

describe('what the catalogue counts out', () => {
  const one = (id: string, name: string) => stand(id, 'hollow').find((it) => it.id === name)!.made;

  it('has as many as it says', () => {
    expect(STAKES).toBe(31);
    expect(one('ashfall_barrens', 'stake_line').stops).toHaveLength(31);
    // Seven of them, and the slab that the sixth points at.
    expect(one('lantern_mesa', 'cairn_line').stops).toHaveLength(8);
  });

  it('steams, holds water, hangs and swings where it says it does', () => {
    expect(one('ashfall_barrens', 'steam_vents').steam.length).toBeGreaterThan(2);
    expect(one('ashfall_barrens', 'the_tub').steam.length).toBeGreaterThan(0);
    // What is in the tub goes up and down, so it is not part of the tub.
    expect(one('ashfall_barrens', 'the_tub').pools).toHaveLength(0);
    for (const [id, name] of [['sweetgrass_coulee', 'fence_line'], ['copperline_halt', 'signal_gantry']] as const) expect(one(id, name).wires.length, name).toBeGreaterThan(10);
    expect(one('foxglove_fells', 'the_gate').swings).not.toBeNull();
  });

  it('has the ground stop what comes out of a vent, and nothing else that steams', () => {
    for (const { id } of ENVIRONMENTS) for (const { id: name, made } of stand(id, 'hollow')) for (const { vent } of made.steam) expect(vent, `${id} ${name}`).toBe(name === 'steam_vents');
  });

  it.each(SEEDS)('has a thin new vent by the tub afterwards, for good, and only afterwards (%s)', (seed) => {
    const tub = (leftHere: readonly { readonly secretId: string }[]) => stand('ashfall_barrens', seed, false, leftHere).find(({ id }) => id === 'the_tub')!.made;
    const [before, after] = [tub([]), tub([{ secretId: 'ab_the_ground_breathes' }])];
    expect(tub([{ secretId: 'ab_ravens_shelf' }]).steam).toEqual(before.steam);
    expect(after.steam).toHaveLength(before.steam.length + 1);
    // Beside the box and in front of it, on ground that nobody puts their foot into the tub from, and not under the tarp.
    const { at: [x, y, z], much } = after.steam.find(({ at }) => !before.steam.some((was) => was.at[0] === at[0] && was.at[2] === at[2]))!;
    expect(Math.abs(x)).toBeGreaterThan(TUB.wideM / 2 + 0.1);
    expect(z).toBeGreaterThan(-TUB.behindM + TUB.deepM / 2);
    expect(y).toBeLessThan(0.3);
    expect(much).toBeLessThan(0.5);
    // Everything else about the tub is as it was.
    expect(after.stops).toEqual(before.stops);
    expect(after.finds.map(({ id }) => id)).toEqual(before.finds.map(({ id }) => id));
  });
});

describe.each(SEEDS)('the pothole at Lantern Mesa, seed "%s"', (seed) => {
  const { world, landmarks } = camp('lantern_mesa', seed);
  const ground = (x: number, z: number): number => terrainHeight(x, z, world.seed, world.amplitude, world.basin);
  /** As it is with that much water about, and how high the rock is over its own front at a place in its own metres. */
  function after(waterLevel: number): { readonly one: StandingLandmark; readonly water: number | null; readonly top: (x: number, z: number) => number } {
    const one = standLandmarks({ environmentId: 'lantern_mesa', seed: world.seed, radius: world.radius, basin: world.basin, ground, landmarks: landmarks.map((each) => ({ ...each, waterLevel })), leftHere: [] }).find(({ id }) => id === 'pothole')!;
    const rock = new THREE.Mesh(one.made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    rock.updateMatrixWorld();
    const [x, z] = one.made.pools[0] ? [one.made.pools[0].at[0], one.made.pools[0].at[2]] : MIDDLE;
    return {
      one,
      water: one.made.pools[0]?.at[1] ?? null,
      top: (dx, dz) => new THREE.Raycaster(new THREE.Vector3(x + dx, 5, z + dz), new THREE.Vector3(0, -1, 0)).intersectObject(rock)[0]!.point.y,
    };
  }
  const MIDDLE = ((): Flat => {
    const [x, , z] = stand('lantern_mesa', seed).find(({ id }) => id === 'pothole')!.made.finds.find(({ id }) => id === 'lm_pothole_sky')!.at;
    return [x, z];
  })();
  const round = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * Math.PI * 2), Math.sin((i / 24) * Math.PI * 2)] as const);

  it('is dry, or has a dish of water in it, or is full, by how much there has been', () => {
    expect(standsInTheRock(0.1)).toBeNull();
    expect(after(0.1).water).toBeNull();
    const levels = [0.25, 0.45, 0.7, 1].map((much) => after(much).water!);
    const lip = Math.min(...round.map(([x, z]) => after(0.1).top(x * 0.66, z * 0.66)));
    const bottom = after(0.1).top(0, 0);
    // Deeper by a hand's breadth or more, and never over the edge of it.
    expect(levels[0]! - bottom).toBeGreaterThan(0.03);
    expect(levels[1]!).toBeGreaterThan(levels[0]! + 0.04);
    expect(levels[2]!).toBeGreaterThan(levels[1]! + 0.04);
    expect(levels[3]!).toBe(levels[2]!);
    expect(lip - levels[3]!).toBeGreaterThan(0.03);
  });

  it('holds it: the rock is higher than the water all the way round, and goes down under it in the middle', () => {
    for (const much of [0.25, 0.7]) {
      const { one, water, top } = after(much);
      const [pool] = one.made.pools;
      for (const [x, z] of round) {
        // The water is drawn as a square, and its corners are inside the rock.
        expect(top(x * 0.69, z * 0.69), `at ${much}`).toBeGreaterThan(water! + 0.03);
        expect(top(x * 0.4, z * 0.4), `at ${much}`).toBeLessThan(water! - 0.02);
      }
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) expect(top(x * pool!.wide, z * pool!.deep), 'a corner of the water sticks out').toBeGreaterThan(water! + 0.01);
    }
  });

  it('has a bottom of its own, over the desert and not under it', () => {
    // It was under it, and there was red sand in the water.
    const { one, top } = after(0.1);
    for (const r of [0, 0.25, 0.48]) for (const [x, z] of round) expect(top(x * r, z * r) + one.y).toBeGreaterThan(ground(...(outOf(one, [MIDDLE[0] + x * r, MIDDLE[1] + z * r]) as [number, number])) + 0.005);
  });
});
