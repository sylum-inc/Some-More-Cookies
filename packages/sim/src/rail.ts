/**
 * Walking a rail.
 *
 * "Balance on a rail and see how far you get. The record is kept in your head
 * and nowhere else." So how far it was is said once, as they come off, and
 * then nobody has it but them: it is in no trace and on no Passport.
 *
 * Somebody on a rail is a broom stood on a palm. Going along, they go over,
 * slowly at first, and sooner the faster they are going. What they have to put
 * against that is their weight, one way or the other. Standing still, it comes
 * right by itself.
 *
 * So nobody is kept from it. With one key that goes on and nothing else, they
 * can go a little way, and stop, and go a little way, for all four hundred
 * metres. What is hard is not to stop. And there is a knack to that, which is
 * the one there is on a real one: look where it goes, and not at your feet.
 */

import { approach, clamp, clamp01, lerp, smoothstep } from './math.js';
import type { Rng } from './rng.js';

/** To the left of the middle of the line, for somebody looking out along it, or to the right. And back along it, or out. */
export type Side = -1 | 1;

export type RailEvent =
  | { readonly kind: 'up'; readonly at: number }
  /** A foot put down in front of the other, and whether it was where one rail stops and the next begins. */
  | { readonly kind: 'step'; readonly at: number; readonly joint: boolean }
  /** They have begun to go over, and which way that is for them. */
  | { readonly kind: 'wobbled'; readonly at: number; readonly way: Side }
  /** And have come back from it. */
  | { readonly kind: 'steadied'; readonly at: number }
  /** Down in the ballast, and how far that was. `fell` is that they did not mean to. */
  | { readonly kind: 'off'; readonly at: number; readonly farM: number; readonly fell: boolean }
  /** As far as it goes, on it or beside it. */
  | { readonly kind: 'reached'; readonly at: number; readonly end: Side };

/** What there is for somebody to put up with, up there. */
export interface RailConditions {
  /** Both hands, and nothing in them that wants two. */
  free: boolean;
  /** Which way they are looking, radians round from out along the line. */
  round: number;
  /** And how far up or down. */
  pitch: number;
  /** How hard it is blowing across the line, m/s, towards the right of somebody looking out along it. */
  across: number;
}

/** A line of rails, as a place to be: which way it runs, how far off the fire it passes, how far apart they are, and how far it goes each way from there. */
export interface RailLine {
  readonly bearing: number;
  readonly offsetM: number;
  readonly gaugeM: number;
  readonly halfM: number;
  /** How far short of each end of it is there, back and then out, where that is further than it would be. What is at one may be something to look up at. */
  readonly thereM?: readonly [back: number, out: number];
}

export interface RailState {
  readonly line: RailLine;
  /** Which of the two they are on, or null with both feet on the ground. */
  on: Side | null;
  /** 0..1 how far up on to it they are, and whether that is on the way down again. */
  up: number;
  coming: boolean;
  /** How far beside it they were when they stepped up, or will be when they are down. To the right is more than nothing. */
  asideM: number;
  /** How far out along the line they are, metres, from level with the fire, and how fast that is growing. */
  along: number;
  speed: number;
  /** Which way along it is on. It is the way that they are facing. */
  way: Side;
  /** -1..1 how far over they are, to the right of the line, and how fast that is growing. At either end of it they are off. */
  lean: number;
  tips: number;
  /** -1..1 where their weight is. */
  weight: number;
  /** What they are trying to do about it: on or back, and which way to put their weight. As it is for them. */
  readonly wants: { on: number; weight: number };
  /** 0..1 how sure of themselves they are, which is how fast they go. */
  nerve: number;
  /** Metres to the next step. */
  stepM: number;
  /** Where they got up, and the furthest they have been from there. */
  from: number;
  farM: number;
  /** Whether they have begun to go over and have not come back from it. */
  going: boolean;
  /** How many times they have been up there tonight, and how many joints they have been over, this time. */
  times: number;
  joints: number;
  /** Which of the two ends they have been to. */
  readonly reached: Set<Side>;
  elapsed: number;
  events: RailEvent[];
}

/**
 * Thirty-nine feet, which is as long as a rail was made, because it went on a
 * forty-foot wagon. Where one stops and the next begins, a hundred years of
 * wheels have hammered both ends down and the plates that hold them are loose:
 * it dips under a foot, and it clanks. On the left they come half way along
 * the ones on the right.
 */
export const RAIL_M = 11.89;
export const jointsBefore = (on: Side, along: number): number => Math.floor(along / RAIL_M + (on < 0 ? 0.5 : 0));

/** How far it is between one foot and the next, on something no wider than a foot. */
const STRIDE_M = 0.52;
/** How fast they go, to begin with and with nothing left to be afraid of, m/s. */
const SLOWEST_MS = 0.56;
const FASTEST_MS = 1.2;
/** Seconds to step up there, or down. */
const UP_S = 0.5;
const DOWN_S = 0.32;
/** How near one of them they have to be to step up on it, metres. */
const BESIDE_M = 0.85;
/** How far from a rail they are when they have stepped off it, metres. */
const LANDS_M = 0.34;
/** Further over than this they are going, and back under this they are not. */
const WOBBLES = 0.5;
const STEADY = 0.2;
/** What one foot in front of the other does to them, and what a joint does. */
const KICK = 0.2;
const DIP = 1;
/** What all of their weight, one way, does about it. */
const HOLDS = 2.5;
/** How near either end is there. */
const THERE_M = 9;
/** Further down than this is their feet, and further round is something else, radians. Neither is where to look. */
const FEET = -0.52;
const ASIDE = 0.55;

export function createRail(line: RailLine): RailState {
  return {
    line,
    on: null,
    up: 0,
    coming: false,
    asideM: 0,
    along: 0,
    speed: 0,
    way: 1,
    lean: 0,
    tips: 0,
    weight: 0,
    wants: { on: 0, weight: 0 },
    nerve: 0,
    stepM: STRIDE_M,
    from: 0,
    farM: 0,
    going: false,
    times: 0,
    joints: 0,
    reached: new Set(),
    elapsed: 0,
    events: [],
  };
}

/** Where a place is, as the line has it: how far out along it, and how far to the right of the middle of it. */
export function onLine({ bearing, offsetM }: Pick<RailLine, 'bearing' | 'offsetM'>, x: number, z: number): { along: number; aside: number } {
  const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
  return { along: x * cos + z * sin, aside: z * cos - x * sin - offsetM };
}

/** And back again. */
export function offLine({ bearing, offsetM }: Pick<RailLine, 'bearing' | 'offsetM'>, along: number, aside: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
  return { x: cos * along - sin * (offsetM + aside), z: sin * along + cos * (offsetM + aside) };
}

/** Which of the two is within a step of there, if one is. */
export function railBeside({ gaugeM, halfM, ...line }: RailLine, x: number, z: number): { on: Side; along: number; asideM: number } | null {
  const { along, aside } = onLine(line, x, z);
  const on: Side = aside < 0 ? -1 : 1;
  const asideM = aside - (on * gaugeM) / 2;
  return Math.abs(asideM) <= BESIDE_M && Math.abs(along) <= halfM ? { on, along, asideM } : null;
}

/** Where somebody's feet are who is on one, or stepping up there or down. How much of the way up, 0..1, and how far through a step. */
export function feetOnRail({ line, on, along, asideM, up, stepM }: RailState): { x: number; z: number; up: number; foot: number } {
  const much = smoothstep(0, 1, up);
  return { ...offLine(line, along, ((on ?? 1) * line.gaugeM) / 2 + asideM * (1 - much)), up: much, foot: clamp01(1 - stepM / STRIDE_M) };
}

/** Up on to one of them, from however far beside it they are. */
export function stepOnto(rail: RailState, on: Side, along: number, asideM: number): boolean {
  if (rail.on !== null) return false;
  const at = clamp(along, -rail.line.halfM, rail.line.halfM);
  Object.assign(rail, { on, asideM, along: at, from: at, farM: 0, up: 0, coming: false, speed: 0, lean: 0, tips: 0, weight: 0, nerve: 0, stepM: STRIDE_M, going: false, times: rail.times + 1, joints: 0 });
  wantOnRail(rail, 0, 0);
  rail.events.push({ kind: 'up', at: rail.elapsed });
  return true;
}

/** And off it again, on whichever side they were nearer to coming off. */
export function stepOff(rail: RailState, fell = false): void {
  if (!isUp(rail)) return;
  rail.asideM = (rail.lean < 0 ? -1 : 1) * LANDS_M;
  rail.coming = true;
  wantOnRail(rail, 0, 0);
  rail.events.push({ kind: 'off', at: rail.elapsed, farM: rail.farM, fell });
}

/** Whether they are up there, and not on the way down. */
export const isUp = (rail: RailState | null): boolean => rail !== null && rail.on !== null && !rail.coming;

/** On, or back, and which way to put their weight: to their own right is more than nothing. */
export function wantOnRail(rail: RailState, on: number, weight: number): void {
  rail.wants.on = clamp(on, -1, 1);
  rail.wants.weight = clamp(weight, -1, 1);
}

export function stepRail(rail: RailState, now: RailConditions, dt: number, rng: Rng): void {
  rail.elapsed += dt;
  if (rail.on === null) return;
  if (rail.coming) {
    rail.up = Math.max(0, rail.up - dt / DOWN_S);
    rail.speed = approach(rail.speed, 0, 12, dt);
    rail.lean = approach(rail.lean, 0, 5, dt);
    if (rail.up === 0) {
      rail.on = null;
      rail.lean = rail.speed = 0;
    }
    return;
  }
  if (!now.free) {
    stepOff(rail);
    return;
  }
  rail.up = Math.min(1, rail.up + dt / UP_S);

  // On is the way they are looking. Side on to it, it is the way it was.
  const facing = Math.cos(now.round);
  if (Math.abs(facing) > 0.2) rail.way = facing > 0 ? 1 : -1;
  const { way, wants, line } = rail;
  const looks = looksWhereItGoes(now, way);

  // --- Along it ----------------------------------------------------------
  const best = lerp(SLOWEST_MS, FASTEST_MS, rail.nerve);
  const wanted = rail.up < 1 ? 0 : wants.on * way * best * (wants.on < 0 ? 0.5 : 1);
  rail.speed = approach(rail.speed, wanted, Math.abs(wanted) > Math.abs(rail.speed) ? 3 : 6, dt);
  const to = rail.along + rail.speed * dt;
  rail.along = clamp(to, -line.halfM, line.halfM);
  // There is no more of it.
  if (rail.along !== to) rail.speed = 0;
  rail.farM = Math.max(rail.farM, Math.abs(rail.along - rail.from));
  const pace = clamp01(Math.abs(rail.speed) / FASTEST_MS);
  const over = Math.abs(rail.lean);
  // It comes with going along, and it goes a good deal quicker than it comes.
  rail.nerve = clamp01(rail.nerve + (pace < 0.2 ? -dt / 3 : over > WOBBLES ? -dt / 1.2 : over < 0.35 ? dt / 16 : 0));

  // --- Over it -----------------------------------------------------------
  /*
   * How much it runs away from them. Less than nothing is a body that puts
   * itself right, which is one that is standing still. More than nothing is a
   * broom on a palm.
   */
  const runs = lerp(-1.3, 0.6, smoothstep(0.02, 0.45, pace)) + 0.6 * smoothstep(0.5, 1, pace) + 0.8 * pace * (1 - looks);
  const drags = lerp(2.3, 1.6, smoothstep(0, 0.5, pace));
  rail.weight = approach(rail.weight, wants.weight * way, 11, dt);
  // It leans on them the whole time, and every so often it shoves.
  const wind = now.across * 0.022 + rng.normal(0, 1) * Math.min(9, Math.abs(now.across)) * 0.05;
  rail.stepM -= Math.abs(rail.speed) * dt;
  if (rail.stepM <= 0) {
    rail.stepM += STRIDE_M;
    const joint = jointsBefore(rail.on, rail.along) !== jointsBefore(rail.on, rail.along - Math.sign(rail.speed) * STRIDE_M);
    if (joint) rail.joints += 1;
    const which = rng.normal(0, 1);
    rail.tips += (which * KICK * (1 + 0.7 * (1 - looks)) + (joint ? Math.sign(which) * DIP : 0)) * (0.25 + 0.75 * pace);
    rail.events.push({ kind: 'step', at: rail.elapsed, joint });
  }
  rail.tips += (runs * rail.lean - drags * rail.tips + HOLDS * rail.weight + wind) * dt;
  rail.lean += rail.tips * dt;

  const far = Math.abs(rail.lean);
  if (!rail.going && far > WOBBLES) {
    rail.going = true;
    rail.events.push({ kind: 'wobbled', at: rail.elapsed, way: rail.lean * way > 0 ? 1 : -1 });
  } else if (rail.going && far < STEADY) {
    rail.going = false;
    rail.events.push({ kind: 'steadied', at: rail.elapsed });
  }
  if (far >= 1) {
    rail.lean = Math.sign(rail.lean);
    stepOff(rail, true);
  }
}

/** 0..1 how much of their mind is on where it goes, and not on their feet or the stars. */
function looksWhereItGoes({ round, pitch }: RailConditions, way: Side): number {
  const off = Math.acos(clamp(Math.cos(round) * way, -1, 1));
  return (1 - smoothstep(ASIDE * 0.6, ASIDE * 1.6, off)) * smoothstep(FEET - 0.2, FEET + 0.12, pitch);
}

/** Whether they have got to where it stops, however they came, and which end that is. Once for each. */
export function comeTo(rail: RailState, x: number, z: number): void {
  const { along, aside } = onLine(rail.line, x, z);
  const end: Side = along < 0 ? -1 : 1;
  const { halfM, thereM = [THERE_M, THERE_M] } = rail.line;
  if (Math.abs(along) < halfM - thereM[end < 0 ? 0 : 1] || Math.abs(aside) > THERE_M || rail.reached.has(end)) return;
  rail.reached.add(end);
  rail.events.push({ kind: 'reached', at: rail.elapsed, end });
}

export function drainRailEvents(rail: RailState): RailEvent[] {
  const { events } = rail;
  if (events.length > 0) rail.events = [];
  return events;
}
