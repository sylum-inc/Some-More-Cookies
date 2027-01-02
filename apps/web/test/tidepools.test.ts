/**
 * The rock pools at Longlight, and getting down to one of them.
 *
 * The shore has said since it was written that there are three at low tide with
 * an anemone in each. These have somebody walk out to them, get down, and put a
 * finger where they are looking.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment, PLATE, rowsOf } from '@somemore/content';
import {
  LOCOMOTION,
  ROCK_POOLS,
  Rng,
  SHELF,
  SIM_DT,
  arrive,
  bankDistance,
  bedAt,
  createPlayer,
  createRitual,
  lookInto,
  outOfFrame,
  putFingerIn,
  setPresence,
  stepPlayer,
  stepRitual,
  vec3,
  type PlayerState,
  type RitualState,
  type RockPool,
  type TidepoolEvent,
} from '@somemore/sim';
import { CUT_BACK } from '../src/render/landmarkModels.js';
import { ARM_FROM_THE_FINGER, createPointingGeometry } from '../src/render/hand.js';
import { PoolView, makePools, poolSurface, restsAt } from '../src/render/tidepools.js';
import { Dipped } from '../src/render/underwater.js';
import { POOL_FOV, lensFor } from '../src/scene/framing.js';
import { besidePool, downAt, headOver, nearestIn, poolId, poolNamed, saidOfPool, seenInPool } from '../src/scene/pools.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, groundOf, inWords, models } from './camp.js';

const SHORE = 'longlight_shore';
const LOW = SEEDS.filter((seed) => camp(SHORE, seed).ritual.tidepools!.low);
const COVERED = SEEDS.filter((seed) => !LOW.includes(seed));
const shelfOf = (seed: string) => camp(SHORE, seed).landmarks.find(({ id }) => id === 'tide_pools')!;
const poolsOf = (seed: string): readonly RockPool[] => camp(SHORE, seed).ritual.tidepools!.pools;
const everyPool = LOW.flatMap((seed) => [0, 1, 2].map((i) => [seed, i] as const));

/** Somebody who has walked there from in front of the rock. */
function walkTo(seed: string, pool: RockPool): { player: PlayerState; seconds: number; wet: number } {
  const { world } = camp(SHORE, seed);
  const shelf = shelfOf(seed);
  const player = createPlayer(vec3(shelf.x * 0.9, 0, shelf.z * 0.9), 0);
  const to = besidePool(player, pool);
  let [seconds, wet] = [0, 0];
  player.moveTarget = vec3(to.x, 0, to.z);
  for (; seconds < 30 && player.moveTarget; seconds += SIM_DT) {
    stepPlayer(player, world, {}, SIM_DT);
    if (bankDistance(world.basin!, player.position.x, player.position.z) < 0 && player.position.y < 0) wet += SIM_DT;
  }
  return { player, seconds, wet };
}

/** Straight down it, at every place on the rock over somewhere. */
function rockOver(seed: string, x: number, z: number): number[] {
  const { made } = models(SHORE, seed).find(({ id }) => id === 'tide_pools')!;
  const position = made.finish().getAttribute('position');
  const found: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((k) => [position.getX(k), position.getY(k), position.getZ(k)] as const);
    const area = (b![0] - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (b![2] - a![2]);
    if (Math.abs(area) < 1e-9) continue;
    const v = ((x - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (z - a![2])) / area;
    const w = ((b![0] - a![0]) * (z - a![2]) - (x - a![0]) * (b![2] - a![2])) / area;
    if (v >= 0 && w >= 0 && v + w <= 1) found.push(a![1] + v * (b![1] - a![1]) + w * (c![1] - a![1]));
  }
  return found;
}

describe('the shelf', () => {
  it('has the sea over it on some nights and not on others', () => {
    expect(LOW.length).toBeGreaterThan(0);
    expect(COVERED.length).toBeGreaterThan(0);
    for (const seed of COVERED) expect(poolsOf(seed)).toEqual([]);
    for (const seed of LOW) expect(poolsOf(seed)).toHaveLength(ROCK_POOLS.length);
  });

  it.each(LOW)('has a hole in the rock where each pool is and nowhere near its edge, on %s', (seed) => {
    const rotation = 0;
    const y0 = SHELF.topM - Math.max(...ROCK_POOLS.map(({ x, z, radiusM }) => rockOver(seed, x, z - radiusM * CUT_BACK - 0.06).filter((y) => y < 1).sort((a, b) => b - a)[0]!));
    for (const { x, z, radiusM } of ROCK_POOLS) {
      for (let k = 0; k < 12; k++) {
        const inside = outOfFrame({ x, z, rotation }, Math.sin(k) * radiusM * 0.96, Math.cos(k) * radiusM * 0.96);
        expect(rockOver(seed, inside.x, inside.z).filter((y) => y + y0 > SHELF.bedM - 0.1), `over the water, ${k}`).toEqual([]);
        // And level with the crust round it as far as that goes.
        const beside = outOfFrame({ x, z, rotation }, Math.sin(k) * radiusM * CUT_BACK * 1.12, Math.cos(k) * radiusM * CUT_BACK * 1.12);
        const top = rockOver(seed, beside.x, beside.z).sort((a, b) => b - a)[0]!;
        expect(top + y0, `beside it, ${k}`).toBeGreaterThan(SHELF.topM - 0.05);
        expect(top + y0, `beside it, ${k}`).toBeLessThan(SHELF.topM + 0.03);
      }
    }
  });

  it.each(everyPool)('can be walked out to without getting wet: %s, pool %i', (seed, i) => {
    const pool = poolsOf(seed)[i]!;
    expect(groundOf(SHORE, seed)(pool.x, pool.z), 'clear of the sand').toBeLessThan(SHELF.bedM - 0.05);
    const { player, seconds, wet } = walkTo(seed, pool);
    expect(player.moveTarget).toBeNull();
    expect(seconds).toBeLessThan(9);
    expect(wet).toBe(0);
    expect(player.position.y, 'standing on the rock').toBeGreaterThan(SHELF.topM - 0.09);
    const near = Math.hypot(player.position.x - pool.x, player.position.z - pool.z) - pool.radiusM;
    expect(near, 'not in it').toBeGreaterThan(LOCOMOTION.bodyRadius - 0.01);
    expect(near).toBeLessThan(0.7);
  });

  it('can be reached for where there are pools, and is only looked at where there are not', () => {
    for (const seed of SEEDS) {
      const { world: { interactables }, ritual } = camp(SHORE, seed);
      expect(interactables.filter(({ id }) => id.startsWith('pool:')).map(({ id }) => id)).toEqual(ritual.tidepools!.pools.map((_, i) => poolId(i)));
      expect(interactables.some(({ id }) => id === 'tide_pools')).toBe(true);
    }
    expect(poolNamed(camp(SHORE, LOW[0]!).ritual, 'pool:2')).toBe(2);
    expect(poolNamed(camp(SHORE, LOW[0]!).ritual, 'pool:7')).toBeNull();
    expect(poolNamed(camp(SHORE, COVERED[0]!).ritual, 'pool:0')).toBeNull();
    expect(poolNamed(camp('pine_hollow', SEEDS[0]!).ritual, 'pool:0')).toBeNull();
  });

  it('is remarked on from the fire on a night when it is out', () => {
    const environment = getEnvironment(SHORE)!;
    const told = (seed: string): string[] => {
      const ritual = createRitual({ campsiteSeed: seed, environmentId: SHORE, weatherProfile: { ...environment.weather, weights: { clear: 1 }, skyEventChance: 0 }, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment) });
      arrive(ritual);
      const heard: string[] = [];
      for (let t = 0; t < 70; t += SIM_DT) {
        ritual.weather.windSpeed = 0.3;
        stepRitual(ritual);
        if (ritual.place.remark) heard.push(ritual.place.remark.id);
      }
      return heard;
    };
    expect(told(LOW[0]!)).toContain('tide');
    expect(told(COVERED[0]!)).not.toContain('tide');
  });
});

describe('getting down to one', () => {
  it.each(everyPool)('is at the edge of it, with their head over the water: %s, pool %i', (seed, i) => {
    const pool = poolsOf(seed)[i]!;
    const { player } = walkTo(seed, pool);
    const far = ({ x, z }: { x: number; z: number }): number => Math.hypot(x - pool.x, z - pool.z);
    expect(far(besidePool(player, pool)) - pool.radiusM).toBeCloseTo(LOCOMOTION.bodyRadius + 0.02, 6);
    const head = headOver(player, pool);
    expect(far(head)).toBeLessThan(far(player.position));
    expect(far(head), 'and not over the middle: they are looking across it').toBeGreaterThan(pool.radiusM);
    expect(head.y - SHELF.topM).toBeLessThan(0.8);
    expect(downAt(player, pool)).toBeGreaterThan(0.9);
    // The same side of it they came to.
    expect((head.x - pool.x) * (player.position.x - pool.x) + (head.z - pool.z) * (player.position.z - pool.z)).toBeGreaterThan(0);
  });

  it('is not done from across the rock', () => {
    const [pool] = poolsOf(LOW[0]!);
    const away = createPlayer(vec3(pool!.x + pool!.radiusM + 1.2, 0.28, pool!.z), 0);
    expect(downAt(away, pool!)).toBe(0);
  });

  it('shows the whole of one across a wide picture, and as much as there is room for on an upright one', () => {
    for (const aspect of [16 / 9, 4 / 3, 9 / 19.5]) {
      const lens = lensFor('at-fire', aspect, false, POOL_FOV);
      expect(lens).toBeLessThan(lensFor('at-fire', aspect, false));
      // At the middle of the water from where their head is: 0.7 along and 0.65 down.
      const across = 2 * Math.hypot(0.7, 0.655) * Math.tan((lens * Math.PI) / 360) * aspect;
      expect(across).toBeGreaterThan(aspect > 1 ? 0.95 : 0.5);
    }
    // Whatever they are looking into, it is not the marshmallow.
    expect(lensFor('roasting', 1.7, false, POOL_FOV)).toBe(lensFor('roasting', 1.7, false));
  });
});

describe('a finger where they are looking', () => {
  const pool = { x: 3, z: -2, radiusM: 0.5 } as RockPool;
  const head = vec3(3.7, 0.9, -2);
  const towards = (x: number, y: number, z: number) => {
    const [dx, dy, dz] = [x - head.x, y - head.y, z - head.z];
    const far = Math.hypot(dx, dy, dz);
    return vec3(dx / far, dy / far, dz / far);
  };

  it('goes to what is seen through the water, and not to the water over it', () => {
    for (const [x, z] of [[0, 0], [0.2, 0.1], [-0.3, -0.1], [-0.35, 0.2]] as const) {
      const up = bedAt(Math.hypot(x, z) / pool.radiusM) + 0.025;
      const seen = seenInPool(pool, head, towards(pool.x + x, up, pool.z + z))!;
      expect(Math.hypot(seen.x - pool.x - x, seen.z - pool.z - z)).toBeLessThan(0.01);
      expect(seen.y).toBeCloseTo(up, 2);
    }
  });

  it('is on the near side of the glass at every angle, and on nothing when they look up', () => {
    expect(seenInPool(pool, head, vec3(-1, 0, 0))).toBeNull();
    expect(seenInPool(pool, head, vec3(0, 1, 0))).toBeNull();
    // On the rock beyond it, where it is no longer the pool's business.
    const beyond = seenInPool(pool, head, towards(pool.x - 0.9, SHELF.topM, pool.z))!;
    expect(Math.hypot(beyond.x - pool.x, beyond.z - pool.z)).toBeGreaterThan(pool.radiusM);
  });

  it('goes in by a key wherever they are looking, because a key is not aimed', () => {
    expect(nearestIn(pool, null)).toEqual({ x: pool.x, z: pool.z });
    expect(nearestIn(pool, { x: pool.x + 0.1, z: pool.z })).toEqual({ x: pool.x + 0.1, z: pool.z });
    const edge = nearestIn(pool, { x: pool.x - 4, z: pool.z + 3 });
    expect(Math.hypot(edge.x - pool.x, edge.z - pool.z)).toBeCloseTo(pool.radiusM * 0.93, 6);
    expect(edge.x - pool.x).toBeLessThan(0);
  });

  it.each(everyPool)('comes to rest on whoever is there: %s, pool %i', (seed, i) => {
    const one = poolsOf(seed)[i]!;
    const [green] = one.anemones;
    const on = restsAt(one, green!.x, green!.z);
    expect(on).toBeGreaterThan(green!.up + green!.sizeM * 0.15);
    expect(on, 'and under the water').toBeLessThan(SHELF.waterM);
    for (let k = 0; k < 20; k++) {
      const [x, z] = [Math.sin(k) * one.radiusM * 0.045 * k, Math.cos(k) * one.radiusM * 0.045 * k];
      expect(restsAt(one, x, z)).toBeGreaterThan(bedAt(Math.hypot(x, z) / one.radiusM));
    }
  });

  it('is on the end of a hand, with a sleeve that has been pushed up out of it', () => {
    const position = createPointingGeometry().getAttribute('position');
    const [right, up, away] = ARM_FROM_THE_FINGER;
    expect(Math.hypot(right, up, away)).toBeCloseTo(1, 6);
    let lowest = Infinity;
    let furthest = 0;
    for (let i = 0; i < position.count; i++) {
      const at = [-position.getX(i), position.getY(i), position.getZ(i)] as const;
      if (Math.hypot(...at) < 0.02) lowest = Math.min(lowest, at[1]);
      furthest = Math.max(furthest, at[0] * right + at[1] * up + at[2] * away);
    }
    // The end of the finger is what is where the finger is.
    expect(lowest).toBeGreaterThan(-0.012);
    expect(lowest).toBeLessThan(0);
    expect(furthest, 'and there is enough arm to leave the picture').toBeGreaterThan(1);
  });

  it('is the colour of the water as far up as it is in, and its own again when it is out', () => {
    const hand = createPointingGeometry();
    const colours = (): number[] => [...hand.getAttribute('color').array];
    const own = colours();
    const dipped = new Dipped(hand);
    const deepM = SHELF.waterM - SHELF.bedM;
    // Straight up out of it, with the end of the finger on the bottom.
    const [right, up, away] = ARM_FROM_THE_FINGER;
    const stands = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-right, up, away), new THREE.Vector3(0, 1, 0))).setPosition(3, SHELF.bedM, -2);
    dipped.in(stands, SHELF.waterM, deepM);
    const wet = colours();
    const at = hand.getAttribute('position');
    const by = new THREE.Vector3();
    let [under, over] = [0, 0];
    for (let i = 0; i < at.count; i++) {
      const down = (SHELF.waterM - by.fromBufferAttribute(at, i).applyMatrix4(stands).y) / deepM;
      const left = [0, 1, 2].map((k) => (own[i * 3 + k]! > 0 ? wet[i * 3 + k]! / own[i * 3 + k]! : 1));
      if (down <= 0) {
        expect(left).toEqual([1, 1, 1]);
        over++;
        continue;
      }
      under++;
      // The red of it goes first, some of that at once, and more with every hand's breadth.
      expect(left[0]).toBeLessThan(0.86);
      expect(left[0]!).toBeCloseTo(1 - 0.4 * (0.4 + 0.6 * Math.min(1, down)), 4);
      expect(left[1]! - left[0]!).toBeGreaterThan(0.07);
    }
    expect(Math.min(under, over)).toBeGreaterThan(40);
    dipped.in(stands.setPosition(3, 2, -2), SHELF.waterM, deepM);
    expect(colours()).toEqual(own);
  });
});

describe('what is drawn in one', () => {
  it('is all of it inside the rock, and still when nobody is near', () => {
    const makings = makePools();
    for (const pool of poolsOf(LOW[0]!)) {
      const view = new PoolView(pool, makings, new Rng(4));
      const { geometry } = view;
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(pool.radiusM * CUT_BACK * 1.5 + 0.1);
      expect(min.y).toBeGreaterThan(-0.06);
      expect(max.y).toBeLessThan(SHELF.topM + 0.12);
      const at = (): number[] => [...geometry.getAttribute('position').array];
      const before = at();
      view.stir(1.5, true);
      expect(at()).not.toEqual(before);
      // The weed goes on, and nothing that lives there costs anything.
      view.stir(3, false);
      const without = at();
      view.stir(3.02, false);
      expect(at()).toEqual(without);
      const surface = poolSurface(pool.radiusM);
      surface.computeBoundingSphere();
      expect(surface.boundingSphere!.radius).toBeGreaterThan(pool.radiusM * 0.98);
      surface.dispose();
      geometry.dispose();
    }
  });
});

describe('what is said about it', () => {
  function evening(): RitualState {
    const environment = getEnvironment(SHORE)!;
    const ritual = createRitual({ campsiteSeed: LOW[0]!, environmentId: SHORE, weatherProfile: { ...environment.weather, weights: { clear: 1 }, skyEventChance: 0 }, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment) });
    arrive(ritual);
    return ritual;
  }
  const all: TidepoolEvent[] = [
    { kind: 'dipped', at: 0, pool: 0 },
    { kind: 'lifted', at: 0, pool: 0 },
    { kind: 'shut', at: 0, pool: 0, by: 'light' },
    { kind: 'shut', at: 0, pool: 0, by: 'finger' },
    { kind: 'darted', at: 0 },
    { kind: 'crab', at: 0, did: 'was met' },
    { kind: 'crab', at: 0, did: 'went in' },
    { kind: 'crab', at: 0, did: 'came out' },
  ];

  it('is a line at a time, in small letters, and the splash speaks for itself', () => {
    const ritual = evening();
    const [near] = ritual.tidepools!.pools;
    setPresence(ritual, { position: vec3(near!.x + 0.8, 0.28, near!.z) });
    const said = new Map<string, number>();
    const lines = all.map((event) => inWords(saidOfPool(event, ritual, said)));
    expect(lines[0]).toBeNull();
    for (const line of lines.slice(1)) {
      expect(line).toMatch(/^[a-z]/);
      expect(rowsOf(`[${line}]`), line!).toBeLessThanOrEqual(PLATE.rows);
      expect(line).not.toMatch(/[.!]$/);
    }
    expect(new Set(lines).size).toBe(lines.length);
    // All of them shut, and it is one remark.
    expect(all.map((event) => saidOfPool(event, ritual, said))).toEqual(all.map(() => null));
    const later = all.map((event) => inWords(saidOfPool({ ...event, at: 60 }, ritual, said)));
    expect(later.filter(Boolean)).toHaveLength(5);
    expect(later[1], 'the water is cold once').toBeNull();
    expect(later[2]).not.toBe(lines[2]);
  });

  it('is nothing, about a light on a pool they are nowhere near', () => {
    const ritual = evening();
    setPresence(ritual, { position: vec3(0, 0, 2) });
    expect(saidOfPool(all[2]!, ritual, new Map())).toBeNull();
  });

  it('meets the crab once a night', () => {
    const ritual = evening();
    const pools = ritual.tidepools!;
    const [x, z] = [pools.pools[2]!.x + 0.8, pools.pools[2]!.z];
    setPresence(ritual, { position: vec3(x, 0.28, z), eye: vec3(x - 0.2, 0.9, z) });
    for (let t = 0; t < 4; t += SIM_DT) {
      lookInto(pools, 2);
      stepRitual(ritual);
    }
    expect(ritual.tidepoolEvents.filter((event) => event.kind === 'crab' && event.did === 'was met')).toHaveLength(1);
    putFingerIn(pools, outOfFrame({ ...pools.pools[2]!, rotation: pools.rotation }, pools.pools[2]!.crab!.x, pools.pools[2]!.crab!.z));
    stepRitual(ritual);
    expect(ritual.tidepoolEvents.map(({ kind }) => kind)).toContain('dipped');
  });
});
