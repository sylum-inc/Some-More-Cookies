/**
 * An ear to a drystone wall, with the wind going through it.
 *
 * There is no mortar in one. There is a gap between any stone and the next, and
 * the air that goes through makes the note that a gap that size makes: low at
 * the foot, where the big stones are, and higher the further up it is. A light
 * wind has only the breath for the wide ones. A gale gets the tight ones going
 * along the top, and drowns the rest.
 *
 * One of them whistles. It does in any wind, and it is in the same place every
 * time. A finger over it bends it upwards until it stops, and there is something
 * out on the moor that has a call like that.
 */

import { intoFrame, outOfFrame } from './landmarks.js';
import { clamp, clamp01, lerp, smoothstep } from './math.js';
import type { Rng } from './rng.js';

/** As much of the wall as there is to listen to: metres along it, and how far up the last course goes. */
export const WALL = { long: 2.9, high: 1.08 } as const;
/** And as much more of it as is laid at each end, for somebody who is looking along it. */
export const RUNS_ON = 1.7;
/** Where an ear can be. Lower than that is grass, and higher is the row on edge along the top. */
export const EAR = { from: 0.1, to: 2.6, low: 0.28, high: 1 } as const;
/** And where it goes first: at this end, as high as it is anyway, with the rest of the wall in front of it. */
export const LEANS_AT = { along: 2.35, up: 0.84 } as const;

/**
 * Where that much of it is, on a round fold with a gap in the front.
 *
 * Its wall goes about a place behind its front: how far behind, how far from
 * there to the outside of it, and how far round from the front this stretch
 * begins. Whoever is at the far end of it with the stones on their right is
 * looking straight at the fire.
 */
export const FOLD = { middle: -4.75, face: 4.77, begins: 0.47 } as const;

interface Front {
  readonly x: number;
  readonly z: number;
  readonly rotation: number;
}

/** So far along it, and so far out from the face of it. */
export function besideWall(fold: Front, along: number, out: number): { x: number; z: number } {
  const [round, from] = [FOLD.begins + along / FOLD.face, FOLD.face + out];
  return outOfFrame(fold, from * Math.sin(round), FOLD.middle + from * Math.cos(round));
}

/** And how far along it and out from it somewhere is. */
export function fromWall(fold: Front, { x, z }: { readonly x: number; readonly z: number }): { along: number; out: number } {
  const at = intoFrame(fold.rotation, x - fold.x, z - fold.z);
  const behind = at.z - FOLD.middle;
  return { along: (Math.atan2(at.x, behind) - FOLD.begins) * FOLD.face, out: Math.hypot(at.x, behind) - FOLD.face };
}

/** Which way they are facing there, with it on their right. */
export const alongWall = (fold: Front, along: number): number => fold.rotation - (FOLD.begins + along / FOLD.face) + Math.PI / 2;

/** With an ear to one of them, their feet are this much further along, and this far out. */
const FEET = { back: 0.22, out: 0.36 } as const;
export const standsAt = (fold: Front, along: number): { x: number; z: number } => besideWall(fold, along + FEET.back, FEET.out);

export interface LaidStone {
  /** The middle of its face, along the wall and up it, and how big that is. */
  readonly along: number;
  readonly up: number;
  readonly wide: number;
  readonly high: number;
}

/** What there is between two of them. */
export interface WallGap {
  readonly along: number;
  readonly up: number;
  readonly wide: number;
  readonly high: number;
  /** What it makes, with nothing over it. */
  readonly hz: number;
}

export interface DrystoneWall {
  readonly stones: readonly LaidStone[];
  readonly gaps: readonly WallGap[];
  /** Which of those is the one that whistles. */
  readonly whistler: number;
}

/** How high each course is, from the foot: whatever there was the most of in the heap that day. */
const COURSES = [0.24, 0.15, 0.2, 0.12, 0.13, 0.08, 0.1, 0.06] as const;
/** How long the stones are at the foot of it, and at the top. */
const LONG = [[0.26, 0.62], [0.15, 0.4]] as const;
/** What the widest of them at the foot makes, and how many semitones further up each course is than the one under it. */
const LOWEST_HZ = 98;
const A_COURSE = 4.6;
/** Nobody tuned it. But of all the notes there are these five go together in any order, and that is how somebody remembers it. */
const SCALE = [0, 3, 5, 7, 10] as const;
/** The one that whistles, and how far along it can be: not where anybody begins. */
const WHISTLES_HZ = [1340, 1470] as const;
const WHISTLES_AT = { from: 0.55, to: 1.25, course: 5 } as const;

/** Lays it, and it is the same wall every time it is the same campsite. */
export function layWall(rng: Rng): DrystoneWall {
  const stones: LaidStone[] = [];
  const gaps: WallGap[] = [];
  let under: readonly number[] = [];
  let up = 0;
  let whistler = -1;
  COURSES.forEach((high, course) => {
    const t = course / (COURSES.length - 1);
    const [least, most] = [lerp(LONG[0][0], LONG[1][0], t), lerp(LONG[0][1], LONG[1][1], t)];
    const ends: number[] = [];
    let from = -RUNS_ON - rng.range(0, most);
    let last = -1;
    while (from < WALL.long + RUNS_ON) {
      // One on two and two on one: a gap over a gap is where a wall comes down.
      let wide = rng.range(least, most);
      for (let tries = 0; tries < 8 && under.some((end) => Math.abs(end - (from + wide)) < 0.06); tries++) wide = rng.range(least, most);
      const to = from + wide;
      const degree = noteFor(course, last, rng);
      last = degree;
      const hz = LOWEST_HZ * 2 ** ((degree + rng.range(-0.16, 0.16)) / 12);
      const gap = clamp(0.027 * (LOWEST_HZ / hz) ** 0.55, 0.007, 0.03);
      stones.push({ along: from + (wide - gap) / 2, up: up + high / 2, wide: wide - gap, high });
      gaps.push({ along: to - gap / 2, up: up + high / 2, wide: gap, high, hz });
      if (course === WHISTLES_AT.course && whistler < 0 && to > WHISTLES_AT.from) whistler = gaps.length - 1;
      ends.push(to);
      from = to;
    }
    under = ends;
    up += high;
  });
  // No bigger than any of the others up there. It is only that this one goes the whole way through.
  gaps[whistler] = { ...gaps[whistler]!, hz: rng.range(...WHISTLES_HZ) };
  return { stones, gaps, whistler };
}

/** Semitones up from the lowest, for one in that course, and never the same as the one before it. */
function noteFor(course: number, last: number, rng: Rng): number {
  const about = course * A_COURSE;
  const near: number[] = [];
  for (let octave = 0; octave < 5; octave++) {
    for (const step of SCALE) if (Math.abs(octave * 12 + step - about) < 5.5 && octave * 12 + step !== last) near.push(octave * 12 + step);
  }
  return near[rng.int(0, near.length - 1)] ?? 0;
}

/* --- What there is to hear of it ------------------------------------------ */

/** Metres from one of them that it is still the one there is, and that the whistler can be made out from. */
const CLOSE_M = 0.105;
const MADE_OUT_M = 0.55;

/** With as much of it as that, somebody could say where it is coming from. */
const HEARD_PAST = 0.03;

/** 0..1 how much of what comes through one of them gets to an ear there. */
export function closeness(wall: DrystoneWall, gap: number, ear: { readonly along: number; readonly up: number }): number {
  const { along, up } = wall.gaps[gap]!;
  const off = Math.hypot(along - ear.along, up - ear.up);
  const close = Math.exp(-((off / CLOSE_M) ** 2));
  return gap === wall.whistler ? Math.max(close, 0.3 * Math.exp(-((off / MADE_OUT_M) ** 2))) : close;
}

/** 0..1 how well one of them speaks in a wind of so many metres a second. */
export function speaks(wall: DrystoneWall, gap: number, windMs: number): number {
  if (gap === wall.whistler) return lerp(0.45, 1, smoothstep(0.3, 5, windMs));
  const octaves = Math.log2(wall.gaps[gap]!.hz / LOWEST_HZ);
  // A wide one wants hardly any, and is lost in a great deal of it.
  const wants = lerp(0.15, 3.4, clamp01(octaves / 3));
  return smoothstep(wants * 0.35, wants * 1.5 + 0.5, windMs) * lerp(1, 0.45, smoothstep(5, 13, windMs) * (1 - clamp01(octaves / 3)));
}

/** What it makes with that much of it covered. It goes up, like blowing over a bottle that is being filled. */
export const bentTo = ({ hz }: WallGap, covered: number): number => hz * (1 + 0.55 * clamp01(covered) ** 1.4);
/** And how much of it there is left. */
export const leftOf = (covered: number): number => 1 - smoothstep(0.8, 0.98, covered);

/* --- Somebody with an ear to it -------------------------------------------- */

export type ListeningEvent =
  | { readonly kind: 'leant' | 'stood'; readonly at: number }
  /** Their ear has come to rest at another of them. */
  | {
      readonly kind: 'heard';
      readonly at: number;
      readonly gap: number;
      readonly loud: number;
      /** Which way the whistle is, metres along the wall and up it, if it can be made out from there. */
      readonly past: { readonly along: number; readonly up: number } | null;
    }
  /** And that one is the whistler. */
  | { readonly kind: 'found'; readonly at: number; readonly first: boolean }
  /** There is a finger right over it, and nothing, and that is how much there was. */
  | { readonly kind: 'stopped'; readonly at: number; readonly gap: number; readonly loud: number }
  /** Something has called back, from that bearing and that far off. The second is another of them, further away. */
  | { readonly kind: 'answered'; readonly at: number; readonly bearing: number; readonly farM: number; readonly second: boolean };

export interface ListeningState {
  readonly wall: DrystoneWall;
  /** Where on it their ear is, or null for somebody standing up. */
  ear: { along: number; up: number } | null;
  /**
   * Which way a key is taking it, -1 to 1, and which way it was last taken, by
   * anything. And where it is on its way to by itself, metres a second, if there
   * is anywhere.
   */
  readonly push: { along: number; up: number };
  readonly heading: { along: number; up: number };
  to: { readonly along: number; readonly up: number; readonly pace: number } | null;
  /** Which of them it is at, the nearest one. */
  gap: number;
  /** Whether there is a finger out, and 0..1 how much of that one it is over. */
  finger: boolean;
  covered: number;
  /** What the wind is doing at the wall, metres a second, and whether they have got to it. */
  windMs: number;
  there: boolean;
  /** Seconds since anybody moved it, seconds it has been at that one, and which of them was the last to be said anything about. */
  aloneS: number;
  restS: number;
  said: number | null;
  /** How many times tonight they have come upon the one that whistles. */
  finds: number;
  /** Who is about to call back, soonest first, and how long before anybody would again. */
  readonly answers: { inS: number; bearing: number; farM: number; second: boolean }[];
  againS: number;
  elapsed: number;
  events: ListeningEvent[];
}

export interface ListeningConditions {
  /** Whether they have not gone off somewhere else, and whether they have got there. */
  near: boolean;
  there: boolean;
  windMs: number;
}

/** How fast a key takes them along it and up it, metres a second, and how fast they go to where they have pointed. */
const BY_KEY = { along: 0.4, up: 0.28 } as const;
const TO_THERE = 0.7;
/**
 * Left where it is for this long, how fast it finds its own way to one of them,
 * as the middle of a stone has nothing to say. That is the nearest to somewhere
 * a little further on than they took it: however short a way that was, they
 * were not going back.
 */
const LEFT_ALONE_S = 0.6;
const SETTLES = 0.22;
const FURTHER_ON_M = 0.12;
/** The way they are going is the way they have gone for about this far. */
const TURNS_M = 0.05;
/** An ear that has been at the one it is staying at for this long is listening to it. */
const RESTS_S = 0.2;
/** Seconds to put a finger right over one, and to take it off again. */
const COVERS_S = 1.1;
const LETS_GO_S = 0.35;
/** A whistle that has gone up by this much of the way is a call, and how long after it is answered. */
const CALLS = 0.5;
const ANSWERS_S = [1.4, 2.6] as const;
const SECOND_S = [2.6, 4] as const;
const AGAIN_S = 24;
/** How far away they are. Nobody has ever seen one. */
const FAR_M = [45, 80] as const;

export function createListening(wall: DrystoneWall): ListeningState {
  return {
    wall,
    ear: null,
    push: { along: 0, up: 0 },
    heading: { along: 0, up: 0 },
    to: null,
    gap: 0,
    finger: false,
    covered: 0,
    windMs: 0,
    there: false,
    aloneS: 0,
    restS: 0,
    said: null,
    finds: 0,
    answers: [],
    againS: 0,
    elapsed: 0,
    events: [],
  };
}

export function putEarTo(state: ListeningState): boolean {
  if (state.ear) return false;
  // Back at the one they have found, if they have been at it tonight.
  state.ear = state.finds > 0 ? { ...pick(state.wall.gaps[state.wall.whistler]!) } : { ...LEANS_AT };
  Object.assign(state, { finger: false, covered: 0, aloneS: 0, restS: 0, said: null, to: null });
  Object.assign(state.heading, { along: 0, up: 0 });
  pushEar(state, 0, 0);
  state.gap = nearest(state.wall, state.ear);
  state.events.push({ kind: 'leant', at: state.elapsed });
  return true;
}

export function takeEarFrom(state: ListeningState): void {
  if (!state.ear) return;
  Object.assign(state, { ear: null, finger: false, to: null });
  pushEar(state, 0, 0);
  state.events.push({ kind: 'stood', at: state.elapsed });
}

/** Along with a finger, by so many metres. With one over a gap it stays at that. */
export function moveEar(state: ListeningState, along: number, up: number): void {
  const { ear, heading } = state;
  if (!ear || state.finger) return;
  Object.assign(ear, onTheStones(ear.along + along, ear.up + up));
  Object.assign(state, { to: null, aloneS: 0 });
  const far = Math.hypot(along, up);
  if (far === 0) return;
  const kept = Math.exp(-far / TURNS_M);
  heading.along = lerp(along / far, heading.along, kept);
  heading.up = lerp(up / far, heading.up, kept);
}

/** Over to somewhere they have pointed at, or as near to it as an ear can get. */
export function listenThere(state: ListeningState, along: number, up: number): void {
  if (!state.ear || state.finger) return;
  state.to = { ...onTheStones(along, up), pace: TO_THERE };
  // And from the middle of a stone it is on to a gap, as if it had been left there.
  state.aloneS = 0;
  Object.assign(state.heading, { along: 0, up: 0 });
}

const onTheStones = (along: number, up: number): { along: number; up: number } => ({ along: clamp(along, EAR.from, EAR.to), up: clamp(up, EAR.low, EAR.high) });
const withinReach = ({ along, up }: WallGap): { along: number; up: number } => onTheStones(along, up);

/** Or with a key, for as long as that is down. */
export function pushEar({ push }: ListeningState, along: number, up: number): void {
  push.along = clamp(along, -1, 1);
  push.up = clamp(up, -1, 1);
}

/** A finger over the one they are at, or off it. */
export function coverGap(state: ListeningState, over: boolean): void {
  state.finger = over && state.ear !== null;
  // And an ear right up to that one, wherever else it was going.
  if (state.finger) state.to = { ...withinReach(state.wall.gaps[state.gap]!), pace: SETTLES };
}

export function stepListening(state: ListeningState, { near, there, windMs }: ListeningConditions, dt: number, rng: Rng): void {
  state.elapsed += dt;
  state.windMs = windMs;
  state.there = there;
  state.againS = Math.max(0, state.againS - dt);
  if (state.ear && !near) takeEarFrom(state);
  const was = state.covered;
  state.covered = clamp01(state.covered + dt * (state.finger ? 1 / COVERS_S : -1 / LETS_GO_S));
  hearBack(state, dt);

  const { ear, push, heading, wall } = state;
  if (!ear) return;
  if (!state.finger && (push.along !== 0 || push.up !== 0)) moveEar(state, push.along * BY_KEY.along * dt, push.up * BY_KEY.up * dt);
  else if (state.to) {
    if (goTo(ear, state.to, state.to.pace * dt)) state.to = null;
  } else if (!state.finger) {
    const alone = state.aloneS >= LEFT_ALONE_S;
    state.aloneS += dt;
    if (!alone && state.aloneS >= LEFT_ALONE_S) {
      state.to = { ...withinReach(wall.gaps[nextTo(wall, ear, heading)]!), pace: SETTLES };
    }
  }
  const gap = nearest(wall, ear);
  const stays = state.to ? nearest(wall, state.to) === gap : state.aloneS >= LEFT_ALONE_S;
  state.restS = gap === state.gap && there && stays ? state.restS + dt : 0;
  if (gap !== state.gap) Object.assign(state, { gap, covered: 0 });
  const at = state.elapsed;
  if (state.restS >= RESTS_S && state.said !== gap && closeness(wall, gap, ear) > 0.25) {
    state.said = gap;
    if (gap === wall.whistler) state.events.push({ kind: 'found', at, first: ++state.finds === 1 });
    else {
      const whistle = wall.gaps[wall.whistler]!;
      const past = closeness(wall, wall.whistler, ear) > HEARD_PAST ? { along: whistle.along - ear.along, up: whistle.up - ear.up } : null;
      state.events.push({ kind: 'heard', at, gap, loud: speaks(wall, gap, windMs), past });
    }
  }
  if (was < 1 && state.covered === 1) state.events.push({ kind: 'stopped', at, gap, loud: speaks(wall, gap, windMs) });
  if (gap === wall.whistler && was < CALLS && state.covered >= CALLS && state.againS <= 0) {
    // One of them, and then another that has heard that one.
    state.againS = AGAIN_S;
    const bearing = rng.range(0, Math.PI * 2);
    const farM = rng.range(...FAR_M);
    const inS = rng.range(...ANSWERS_S);
    state.answers.push({ inS, bearing, farM, second: false });
    state.answers.push({ inS: inS + rng.range(...SECOND_S), bearing: bearing + rng.range(1.2, 2.6), farM: farM * 2, second: true });
  }
}

/** So far towards it, and whether that is all the way. */
function goTo(ear: { along: number; up: number }, to: { readonly along: number; readonly up: number }, far: number): boolean {
  const [along, up] = [to.along - ear.along, to.up - ear.up];
  const share = Math.min(1, far / Math.max(Math.hypot(along, up), 1e-6));
  ear.along += along * share;
  ear.up += up * share;
  return share === 1;
}

function hearBack(state: ListeningState, dt: number): void {
  for (const answer of state.answers) answer.inS -= dt;
  while (state.answers[0] && state.answers[0].inS <= 0) {
    const { bearing, farM, second } = state.answers.shift()!;
    state.events.push({ kind: 'answered', at: state.elapsed, bearing, farM, second });
  }
}

const pick = ({ along, up }: { readonly along: number; readonly up: number }): { along: number; up: number } => ({ along, up });

type OnTheWall = { readonly along: number; readonly up: number };

/** Which of them that is. */
const nearest = (wall: DrystoneWall, { along, up }: OnTheWall): number => least(wall, (gap) => Math.hypot(gap.along - along, gap.up - up));

/** How much further off one of them is for being out to the side of the way they were going, or back the way they came. */
const OUT_OF_THE_WAY = 2.6;

/** And which is the next, for an ear that was taken that way. Along a course is along that one. */
const nextTo = (wall: DrystoneWall, ear: OnTheWall, to: OnTheWall): number =>
  least(wall, ({ along, up }) => {
    const [a, u] = [along - ear.along, up - ear.up];
    const [aside, behind] = [a * to.up - u * to.along, Math.min(0, a * to.along + u * to.up)];
    return Math.hypot(a - to.along * FURTHER_ON_M, u - to.up * FURTHER_ON_M, OUT_OF_THE_WAY * aside, OUT_OF_THE_WAY * behind);
  });

function least({ gaps }: DrystoneWall, off: (gap: WallGap) => number): number {
  let [best, by] = [0, Infinity];
  gaps.forEach((gap, i) => {
    const far = off(gap);
    if (far < by) [best, by] = [i, far];
  });
  return best;
}

export function drainListeningEvents(state: ListeningState): ListeningEvent[] {
  const { events } = state;
  state.events = [];
  return events;
}
