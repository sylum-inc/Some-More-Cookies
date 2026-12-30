/**
 * What lives in a rock pool, and what it does about a light and a finger.
 *
 * Three hollows in a shelf of rock that the sea is over for some of every night.
 * The anemones are open. A light coming over them shuts them, one after another
 * across the pool, and they open again when it has gone; and if it stays quite
 * still they get used to it and open anyway. A finger shuts them quicker. The
 * fish go to the other side. In the third pool there is a hermit crab in a
 * bottle cap, and it is there every time because that is where it lives.
 *
 * Everything is in the shelf's own frame, which is a landmark's: its front at
 * nothing and facing +Z, and +X to the right of whoever is looking at it. Its
 * heights are the world's, because what decides how high it stands is the sea
 * and not whatever sand is in front of it. The model of the shelf is built round
 * the same three hollows (`render/tidepools.ts`), so the two cannot disagree
 * about where the water is.
 */

import { TAU, angleDelta, clamp, clamp01, lerp } from './math.js';
import type { Rng } from './rng.js';
import { vec3, type Vec3 } from './types.js';

/** The middle of each hollow and how far it is across, from left to right. */
export const ROCK_POOLS = [
  { x: -1.98, z: -3.8, radiusM: 0.42 },
  { x: 0, z: -3.92, radiusM: 0.5 },
  { x: 2.02, z: -3.78, radiusM: 0.46 },
] as const;

/** How high the top of the rock is, the water in it, and the middle of the bed. The sea is at -0.16. */
export const SHELF = { topM: 0.28, waterM: 0.245, bedM: 0.01 } as const;

/** How high the bed is, this far out from the middle of a hollow as a share of the way to its edge. */
export const bedAt = (out: number): number => SHELF.bedM + (SHELF.topM - SHELF.bedM) * clamp01(out) ** 3.4;

/** The sea is over them when there is more water than this. */
const LOW_WATER = 0.62;
export const isLowWater = (level: number | null): boolean => level === null || level < LOW_WATER;

export interface Anemone {
  /** From the middle of its pool, in the shelf's frame, and how high it is stuck on. */
  readonly x: number;
  readonly z: number;
  readonly up: number;
  /** How far across it is with everything out, metres. */
  readonly sizeM: number;
  /** 0 the big green ones, 1 rose, 2 the small ones in a crowd. */
  readonly kind: 0 | 1 | 2;
  /** Its own, 0..1: no two of them do it together. */
  readonly own: number;
  /** 1 is everything out, 0 is a lump. */
  open: number;
  /** How much longer it stays shut. */
  shutS: number;
  /** How long the light has been on it, and how long it has been off it. */
  litS: number;
  darkS: number;
}

export interface PoolFish {
  x: number;
  z: number;
  facing: number;
  toX: number;
  toZ: number;
  /** How long until it thinks of somewhere else. */
  restS: number;
  /** 0 on the bottom, 1 going as fast as it goes. */
  going: number;
}

export interface HermitCrab {
  x: number;
  z: number;
  facing: number;
  toX: number;
  toZ: number;
  waitS: number;
  /** How far it has walked, which is where its legs are. */
  walkedM: number;
  /** 1 is all of it in, and the bottle cap flat on the bottom. */
  tucked: number;
  hidesS: number;
  /** How long somebody has been looking at it. */
  seenS: number;
}

export interface RockPool {
  /** Where the middle of it is in the world. */
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
  /** Which of `ROCK_POOLS` it is. The first of these is the first you come to. */
  readonly hollow: number;
  readonly anemones: readonly Anemone[];
  readonly fish: readonly PoolFish[];
  readonly crab: HermitCrab | null;
}

export type TidepoolEvent =
  /** A fingertip has gone in, or come out. */
  | { readonly kind: 'dipped' | 'lifted'; readonly at: number; readonly pool: number }
  /** One of the anemones. A light does it to all of them, one after another. */
  | { readonly kind: 'shut'; readonly at: number; readonly pool: number; readonly by: 'light' | 'finger' }
  | { readonly kind: 'crab'; readonly at: number; readonly did: 'went in' | 'came out' | 'was met' }
  | { readonly kind: 'darted'; readonly at: number };

export interface TidepoolState {
  /** Whether the sea is off them tonight. It does not change while anybody is here. */
  readonly low: boolean;
  /** Nearest the fire first. None, with the sea over them. */
  readonly pools: readonly RockPool[];
  /** How the shelf is turned, to get from the world into its frame. */
  readonly rotation: number;
  /** Which one somebody is kneeling over. */
  over: number | null;
  /** The end of a finger, in the frame and from the middle of that pool. */
  finger: { x: number; z: number } | null;
  elapsed: number;
  events: TidepoolEvent[];
}

/** Into the world, from a landmark's own frame. */
export function outOfFrame(front: { readonly x: number; readonly z: number; readonly rotation: number }, x: number, z: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(front.rotation), Math.sin(front.rotation)];
  return { x: front.x + x * sin + z * cos, z: front.z - x * cos + z * sin };
}

/** And a direction or a difference back again. */
function intoFrame(rotation: number, dx: number, dz: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  return { x: dx * sin - dz * cos, z: dx * cos + dz * sin };
}

const MANY = [6, 9, 7] as const;
const FISH = [1, 2, 0] as const;

/** What has settled in one of them. It belongs to the place and not to the night. */
function settle(radiusM: number, many: number, rng: Rng): Anemone[] {
  const settled: Anemone[] = [];
  for (let i = 0; i < many; i++) {
    const kind = i === 0 ? 0 : i % 4 === 3 ? 1 : i % 2 === 1 ? 2 : 0;
    const sizeM = kind === 2 ? rng.range(0.055, 0.075) : kind === 1 ? rng.range(0.09, 0.12) : rng.range(0.12, 0.17);
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = rng.range(0, TAU);
      // Round the foot of the wall, and nothing right in the middle: that is where things walk.
      const out = rng.range(kind === 2 ? 0.45 : 0.55, 0.86);
      const [x, z] = [Math.sin(angle) * out * radiusM, Math.cos(angle) * out * radiusM];
      if (settled.some((other) => Math.hypot(other.x - x, other.z - z) < (other.sizeM + sizeM) * 0.46)) continue;
      settled.push({ x, z, up: bedAt(out), sizeM, kind, own: rng.next(), open: 1, shutS: 0, litS: 0, darkS: 0 });
      break;
    }
  }
  return settled;
}

/**
 * Somewhere down there to be, and not underneath anybody: it is an anemone that
 * eats a crab. From somewhere, and it is not past anybody on the way either.
 */
function onTheBed(radiusM: number, anemones: readonly Anemone[], rng: Rng, reach: number, from?: { readonly x: number; readonly z: number }): { x: number; z: number } {
  let best = { x: 0, z: 0 };
  let most = -Infinity;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [angle, out] = [rng.range(0, TAU), Math.sqrt(rng.next()) * reach * radiusM];
    const at = { x: Math.sin(angle) * out, z: Math.cos(angle) * out };
    const [dx, dz] = from ? [at.x - from.x, at.z - from.z] : [0, 0];
    const far = dx * dx + dz * dz;
    const room = Math.min(...anemones.map((one) => {
      const back = far > 0 ? clamp01(((at.x - one.x) * dx + (at.z - one.z) * dz) / far) : 0;
      return Math.hypot(at.x - dx * back - one.x, at.z - dz * back - one.z) - one.sizeM * 0.5;
    }));
    if (room > most) [best, most] = [at, room];
    if (room > CLEAR_M) break;
  }
  return best;
}

export function createTidepools(
  front: { readonly x: number; readonly z: number; readonly rotation: number },
  low: boolean,
  /** The campsite's, and tonight's. */
  rngs: { readonly place: Rng; readonly night: Rng },
): TidepoolState {
  const { place, night } = rngs;
  const settled = ROCK_POOLS.map(({ x, z, radiusM }, hollow) => ({ hollow, radiusM, anemones: settle(radiusM, MANY[hollow]!, place), ...outOfFrame(front, x, z) }));
  // The third is the third you come to, whichever way along the beach that is.
  settled.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  return {
    low,
    rotation: front.rotation,
    pools: !low ? [] : settled.map(({ hollow, radiusM, anemones, x, z }, i): RockPool => {
      const fish = Array.from({ length: FISH[i]! }, (): PoolFish => {
        const at = onTheBed(radiusM, anemones, night, 0.6);
        return { ...at, toX: at.x, toZ: at.z, facing: night.range(0, TAU), restS: night.range(3, 14), going: 0 };
      });
      const home = onTheBed(radiusM, anemones, night, 0.45);
      const crab: HermitCrab | null = i !== 2 ? null : { ...home, toX: home.x, toZ: home.z, facing: night.range(0, TAU), waitS: 1, walkedM: 0, tucked: 0, hidesS: 0, seenS: 0 };
      return { x, z, radiusM, hollow, anemones, fish, crab };
    }),
    over: null,
    finger: null,
    elapsed: 0,
    events: [],
  };
}

/** Kneeling down to one of them, or getting up. */
export function lookInto(state: TidepoolState, pool: number | null): void {
  if (pool === state.over || (pool !== null && !state.pools[pool])) return;
  takeFingerOut(state);
  state.over = pool;
}

function takeFingerOut(state: TidepoolState): void {
  if (state.finger) state.events.push({ kind: 'lifted', at: state.elapsed, pool: state.over! });
  state.finger = null;
}

/** A fingertip in the water there, in the world, or out of it. False if that is not in the pool. */
export function putFingerIn(state: TidepoolState, at: { readonly x: number; readonly z: number } | null): boolean {
  const pool = state.over === null ? undefined : state.pools[state.over];
  if (!at || !pool) {
    takeFingerOut(state);
    return at === null;
  }
  const { x, z } = intoFrame(state.rotation, at.x - pool.x, at.z - pool.z);
  const out = Math.hypot(x, z) / (pool.radiusM * 0.93);
  // Slid off the edge, it goes round the edge. Put down on the rock, it is on the rock.
  if (state.finger === null && out > 1.08) return false;
  const k = out > 1 ? 1 / out : 1;
  if (state.finger) Object.assign(state.finger, { x: x * k, z: z * k });
  else {
    state.finger = { x: x * k, z: z * k };
    state.events.push({ kind: 'dipped', at: state.elapsed, pool: state.over! });
  }
  return true;
}

/** Lit by more than this it notices. */
const NOTICES = 0.12;
/** How quickly they shut for a light and for a finger, and open, each as a share of it a second. */
const SHUTS = { light: 2.1, finger: 5.5 } as const;
const OPENS = 0.24;
/** A light that keeps still this long is only the light, seconds, and so much more for some of them. */
const USED_TO_IT_S = 8;
/** How near a finger has to come to a crab, and to a fish. */
const CRAB_MINDS_M = 0.085;
const FISH_MINDS_M = 0.15;
const CRAB_MS = 0.018;
const FISH_MS = 0.85;

/** The room something that walks about wants round itself, and how many places it thinks of. */
const CLEAR_M = 0.045;
const TRIES = 8;

/** How much of a light there is on somewhere in the world, 0..1. */
export type LightOn = (at: Vec3) => number;

const lookedAt = vec3(0, 0, 0);

export function stepTidepools(state: TidepoolState, light: LightOn, dt: number, rng: Rng): void {
  state.elapsed += dt;
  const [cos, sin] = [Math.cos(state.rotation), Math.sin(state.rotation)];
  for (let i = 0; i < state.pools.length; i++) {
    const pool = state.pools[i]!;
    const finger = state.over === i ? state.finger : null;
    const lit = (x: number, z: number, up: number): boolean => {
      lookedAt.x = pool.x + x * sin + z * cos;
      lookedAt.y = up;
      lookedAt.z = pool.z - x * cos + z * sin;
      return light(lookedAt) > NOTICES;
    };

    for (const one of pool.anemones) {
      const felt = finger !== null && Math.hypot(finger.x - one.x, finger.z - one.z) < one.sizeM * 0.55;
      if (lit(one.x, one.z, one.up)) {
        one.litS += dt;
        one.darkS = 0;
      } else {
        one.darkS += dt;
        if (one.darkS > 3) one.litS = 0;
      }
      const minds = one.darkS === 0 && one.litS < USED_TO_IT_S + one.own * 6;
      if ((felt || minds) && one.shutS <= 0 && one.open > 0.9) state.events.push({ kind: 'shut', at: state.elapsed, pool: i, by: felt ? 'finger' : 'light' });
      if (felt) one.shutS = Math.max(one.shutS, 4 + one.own * 5);
      else if (minds) one.shutS = Math.max(one.shutS, 1.6 + one.own * 3.4);
      one.shutS = Math.max(0, one.shutS - dt);
      one.open = one.shutS > 0 ? Math.max(0, one.open - dt * (felt ? SHUTS.finger : SHUTS.light)) : Math.min(1, one.open + dt * OPENS * lerp(0.7, 1.3, one.own));
    }

    for (const fish of pool.fish) {
      const minds = finger !== null && Math.hypot(finger.x - fish.x, finger.z - fish.z) < FISH_MINDS_M;
      fish.restS -= dt;
      if (minds && fish.going < 0.2) {
        // The far side of whatever that was.
        const from = Math.atan2(fish.x - finger.x, fish.z - finger.z) + rng.range(-0.7, 0.7);
        Object.assign(fish, { toX: Math.sin(from) * pool.radiusM * 0.62, toZ: Math.cos(from) * pool.radiusM * 0.62, going: 1, restS: rng.range(6, 18) });
        state.events.push({ kind: 'darted', at: state.elapsed });
      } else if (fish.restS <= 0) {
        const to = onTheBed(pool.radiusM, pool.anemones, rng, 0.62);
        Object.assign(fish, { toX: to.x, toZ: to.z, going: 0.35, restS: rng.range(7, 22) });
      }
      const [dx, dz] = [fish.toX - fish.x, fish.toZ - fish.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.006) {
        fish.going = Math.max(0, fish.going - dt * 4);
        continue;
      }
      const goes = Math.min(far, FISH_MS * Math.max(0.2, fish.going) * dt);
      fish.x += (dx / far) * goes;
      fish.z += (dz / far) * goes;
      fish.facing += angleDelta(fish.facing, Math.atan2(dx, dz)) * Math.min(1, dt * 18);
    }

    const { crab } = pool;
    if (crab) stepCrab(state, pool, crab, finger, dt, rng);
  }
}

function stepCrab(state: TidepoolState, pool: RockPool, crab: HermitCrab, finger: { x: number; z: number } | null, dt: number, rng: Rng): void {
  if (state.over !== null && state.pools[state.over] === pool) {
    const before = crab.seenS;
    crab.seenS += dt;
    if (before < 1.2 && crab.seenS >= 1.2) state.events.push({ kind: 'crab', at: state.elapsed, did: 'was met' });
  }
  if (finger && Math.hypot(finger.x - crab.x, finger.z - crab.z) < CRAB_MINDS_M) {
    if (crab.hidesS <= 0) state.events.push({ kind: 'crab', at: state.elapsed, did: 'went in' });
    crab.hidesS = Math.max(crab.hidesS, rng.range(3.5, 6.5));
  }
  const hid = crab.hidesS > 0;
  crab.hidesS = Math.max(0, crab.hidesS - dt);
  // In at once, and out a bit at a time.
  crab.tucked = clamp01(crab.tucked + dt * (hid ? 9 : -0.7));
  if (hid) {
    if (crab.hidesS === 0) state.events.push({ kind: 'crab', at: state.elapsed, did: 'came out' });
    return;
  }
  if (crab.tucked > 0.05) return;

  if (crab.waitS > 0) {
    crab.waitS -= dt;
    if (crab.waitS <= 0) {
      const to = onTheBed(pool.radiusM, pool.anemones, rng, 0.5, crab);
      Object.assign(crab, { toX: to.x, toZ: to.z });
    }
    return;
  }
  const [dx, dz] = [crab.toX - crab.x, crab.toZ - crab.z];
  const far = Math.hypot(dx, dz);
  if (far < 0.004) {
    crab.waitS = rng.range(1.5, 6);
    return;
  }
  const turn = angleDelta(crab.facing, Math.atan2(dx, dz));
  crab.facing += clamp(turn, -1.6 * dt, 1.6 * dt);
  // It does not go sideways. It is not that sort of crab.
  if (Math.abs(turn) > 0.5) return;
  const goes = Math.min(far, CRAB_MS * dt);
  crab.x += (dx / far) * goes;
  crab.z += (dz / far) * goes;
  crab.walkedM += goes;
}

export function drainTidepoolEvents(state: TidepoolState): TidepoolEvent[] {
  if (state.events.length === 0) return [];
  const { events } = state;
  state.events = [];
  return events;
}
