/**
 * A box of hot water beside a fire, and somebody in it.
 *
 * The pipe that fills it has never been turned off, so what goes in at one end
 * runs over the side at the other, and it stands out in the cold, so what comes
 * in at forty-one settles a little under forty. How hot it is when they get
 * here is different every night. Too hot to sit in, it can be waited for; or
 * the plug can be pulled and new water let in, which is quicker, and is what
 * somebody does who has done this before.
 *
 * Everything is in the box's own frame, which is a landmark's: its front at
 * nothing and facing +Z, and +X to the right of whoever is looking at it. The
 * model of it is built round these same numbers (`soakingBox`), so that the
 * water is where the sides are.
 */

import { clamp, clamp01, smoothstep } from './math.js';
import { intoFrame, outOfFrame } from './landmarks.js';

/** Metres. What is `x` and `z` is from the middle of it, and what is `up` is from the ground. */
export const TUB = {
  /** How far behind its front the middle of it is. */
  behindM: 0.75,
  wideM: 1.75,
  deepM: 1.15,
  highM: 0.66,
  sideM: 0.05,
  /** The boards in the bottom, and the water when there is no room for any more. */
  floorM: 0.05,
  fullM: 0.585,
  /** Where the pipe lets go of the water, and where the plug goes. */
  pipe: { x: -0.35, up: 0.74, z: -0.36 },
  drain: { x: 0.42, z: 0.36 },
  /** Where somebody's eyes are when they have sat down in it, with their back against the back and their head on the edge. */
  seat: { x: 0.2, z: -0.43, eyeM: 0.95 },
} as const;

/** How high the water stands, this full. */
export const waterAt = (level: number): number => TUB.floorM + (TUB.fullM - TUB.floorM) * level;

/** What it is at the pipe. */
export const PIPE_C = 41;
/** Seconds the pipe takes to fill it, and how fast a full one starts to go down the hole, as a share of it a second. */
const FILLS_IN_S = 70;
const DRAINS = 0.098;
/** Of what the pipe puts into a full one, how much stays. The rest goes straight over the side. */
const STAYS = 0.36;
/** What a full one loses to the air, as a share of the difference a second. */
const COOLS = 1 / 4800;
/** As near to none as it gets, with the pipe still running across the boards and down the hole. */
const EMPTY = 0.05;
/** With less than this in it, there is nothing there to sit in. */
const SHALLOW = 0.3;
/** Down round their knees. */
const KNEES = 0.5;

/** What it is like to a hand, coldest first. */
export type Warmth = 'lukewarm' | 'warm' | 'right' | 'hot' | 'too hot';

export function warmthOf(waterC: number): Warmth {
  if (waterC > 42) return 'too hot';
  if (waterC > 40.95) return 'hot';
  if (waterC >= 38.2) return 'right';
  return waterC >= 36.4 ? 'warm' : 'lukewarm';
}

export type SoakEvent =
  /** Somebody has sat down in it, or stood up out of it. */
  | { readonly kind: 'got in' | 'got out'; readonly at: number }
  | { readonly kind: 'unplugged' | 'plugged'; readonly at: number }
  /** The last of it has gone down the hole, or it is up to the top again. */
  | { readonly kind: 'empty' | 'full'; readonly at: number }
  /** It has gone down round the knees of whoever is in it. */
  | { readonly kind: 'bared'; readonly at: number }
  /** It is not what it was to a hand, for having stood there. */
  | { readonly kind: 'turned'; readonly at: number; readonly to: Warmth }
  /** What a hand found out from beside it, once it had been in long enough to say. */
  | { readonly kind: 'felt'; readonly at: number; readonly as: Warmth | 'empty' }
  | { readonly kind: 'dipped' | 'lifted'; readonly at: number }
  /** A hand through it. 0..1, how much water that was. */
  | { readonly kind: 'swept'; readonly at: number; readonly hard: number }
  /** Long enough in it, and it warm enough, to be worth remembering. */
  | { readonly kind: 'soaked'; readonly at: number };

export interface SoakState {
  /** Where the front of it is, and which way that faces. */
  readonly x: number;
  readonly z: number;
  readonly rotation: number;
  /** 0 the boards, 1 the brim. */
  level: number;
  waterC: number;
  /** The plug is in. Out, it hangs over the side on its chain. */
  plugged: boolean;
  /** Somebody is sitting in it, and for how long tonight. */
  within: boolean;
  soakedS: number;
  /** A hand in the water, from the middle of it, and how long it has been there. */
  hand: { x: number; z: number } | null;
  handS: number;
  /** It was too hot, and the hand has come out by itself. It does not go back until it is let go of and asked for again. */
  snatched: boolean;
  /** 0..1: how much the water is moving about, for whatever has been done to it. */
  stir: number;
  /** How far a hand has gone through it since it last made a noise. */
  swept: number;
  elapsed: number;
  events: SoakEvent[];
}

export function createSoak(front: { readonly x: number; readonly z: number; readonly rotation: number }, waterC = 39.5): SoakState {
  const { x, z, rotation } = front;
  return { x, z, rotation, level: 1, waterC, plugged: true, within: false, soakedS: 0, hand: null, handS: 0, snatched: false, stir: 0, swept: 0, elapsed: 0, events: [] };
}

/** Somewhere in the box, from the middle of it, in the world. */
export const inTheTub = (soak: Pick<SoakState, 'x' | 'z' | 'rotation'>, x: number, z: number): { x: number; z: number } => outOfFrame(soak, x, z - TUB.behindM);

/** How far it is to the side of it from here, metres. Nothing, for anybody in it. */
export function fromTheTub(soak: Pick<SoakState, 'x' | 'z' | 'rotation'>, at: { readonly x: number; readonly z: number }): number {
  const middle = inTheTub(soak, 0, 0);
  const { x, z } = intoFrame(soak.rotation, at.x - middle.x, at.z - middle.z);
  return Math.hypot(Math.max(0, Math.abs(x) - TUB.wideM / 2), Math.max(0, Math.abs(z) - TUB.deepM / 2));
}

/** Whether anybody would. */
export const canGetIn = ({ waterC, level }: Pick<SoakState, 'waterC' | 'level'>): boolean => level > SHALLOW && warmthOf(waterC) !== 'too hot';

/** Out if it is in, and in if it is out. */
export function pullPlug(soak: SoakState): void {
  soak.plugged = !soak.plugged;
  soak.stir = Math.max(soak.stir, 0.3);
  soak.events.push({ kind: soak.plugged ? 'plugged' : 'unplugged', at: soak.elapsed });
}

/** As near the sides as the middle of a hand goes. */
const HAND_M = 0.11;
/** How long a hand has to be in it to say. */
const FEELS_IN_S = 0.6;
/** How far it goes between one noise and the next. */
const SWEEP_M = 0.17;

/** A hand in the water there, in the world, or out of it. False if it will not go in. */
export function putHandIn(soak: SoakState, at: { readonly x: number; readonly z: number } | null): boolean {
  if (!at) {
    if (soak.hand) soak.events.push({ kind: 'lifted', at: soak.elapsed });
    soak.hand = null;
    soak.snatched = false;
    return true;
  }
  if (soak.snatched) return false;
  const middle = inTheTub(soak, 0, 0);
  const to = intoFrame(soak.rotation, at.x - middle.x, at.z - middle.z);
  // Off the edge of it, it goes along the edge.
  const x = clamp(to.x, HAND_M - TUB.wideM / 2, TUB.wideM / 2 - HAND_M);
  const z = clamp(to.z, HAND_M - TUB.deepM / 2, TUB.deepM / 2 - HAND_M);
  if (!soak.hand) {
    soak.hand = { x, z };
    soak.handS = 0;
    soak.stir = Math.max(soak.stir, 0.25);
    soak.events.push({ kind: 'dipped', at: soak.elapsed });
    return true;
  }
  const moved = Math.hypot(x - soak.hand.x, z - soak.hand.z);
  Object.assign(soak.hand, { x, z });
  soak.stir = Math.min(1, soak.stir + moved * 0.9);
  soak.swept += moved;
  return true;
}

export function stepSoak(soak: SoakState, { airC, within }: { readonly airC: number; readonly within: boolean }, dt: number): void {
  soak.elapsed += dt;
  const at = soak.elapsed;

  const [level, waterC] = [soak.level, soak.waterC];
  const comes = dt / FILLS_IN_S;
  const goes = soak.plugged ? 0 : DRAINS * Math.sqrt(level) * dt;
  const holds = level + comes - goes;
  soak.level = clamp01(holds);
  soak.waterC += ((PIPE_C - waterC) * comes * (holds > 1 ? STAYS : 1)) / Math.max(0.02, soak.level);
  // Shallow water has as much of a top to it as deep water has.
  soak.waterC += (airC - waterC) * COOLS * dt * Math.min(3, 1 / Math.max(0.02, soak.level));

  if (soak.level >= 1 && level < 1) soak.events.push({ kind: 'full', at });
  if (soak.level < EMPTY && level >= EMPTY) soak.events.push({ kind: 'empty', at });
  if (soak.level < KNEES && level >= KNEES && soak.within) soak.events.push({ kind: 'bared', at });
  const is = warmthOf(soak.waterC);
  if (is !== warmthOf(waterC) && soak.level > SHALLOW) soak.events.push({ kind: 'turned', at, to: is });

  if (within !== soak.within) {
    soak.within = within;
    soak.stir = Math.max(soak.stir, smoothstep(0, SHALLOW, soak.level));
    soak.events.push({ kind: within ? 'got in' : 'got out', at });
  }
  if (soak.within && soak.level > KNEES && is !== 'lukewarm') {
    const before = soak.soakedS;
    soak.soakedS += dt;
    if (before < WORTH_KEEPING_S && soak.soakedS >= WORTH_KEEPING_S) soak.events.push({ kind: 'soaked', at });
  }

  if (soak.hand) {
    const before = soak.handS;
    soak.handS += dt;
    if (before < FEELS_IN_S && soak.handS >= FEELS_IN_S && !soak.within) {
      soak.events.push({ kind: 'felt', at, as: soak.level < 0.1 ? 'empty' : is });
      if (is === 'too hot' && soak.level >= 0.1) {
        soak.hand = null;
        soak.snatched = true;
        soak.stir = Math.max(soak.stir, 0.6);
      }
    }
  }
  if (soak.swept > SWEEP_M) {
    soak.events.push({ kind: 'swept', at, hard: clamp01(soak.stir) * smoothstep(0, 0.2, soak.level) });
    soak.swept = 0;
  }
  // Water in a box goes on for a while, from one side to the other.
  soak.stir = Math.max(0, soak.stir - dt * (0.1 + 0.5 * soak.stir));
}

/** Seconds. A dip is not a soak. */
const WORTH_KEEPING_S = 45;

/** 0..1: how much there is coming off it, for what it is, how much of it there is, and how cold the night is. */
export const steamOff = ({ waterC, level }: Pick<SoakState, 'waterC' | 'level'>, airC: number): number =>
  clamp01((waterC - airC - 6) / 34) * (0.12 + 0.88 * smoothstep(0, 0.5, level));

export function drainSoakEvents(soak: SoakState): SoakEvent[] {
  if (soak.events.length === 0) return [];
  const { events } = soak;
  soak.events = [];
  return events;
}
