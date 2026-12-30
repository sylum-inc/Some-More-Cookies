/**
 * Calling out, and what comes back.
 *
 * Three campsites are for this. On the narrows you cup your hands and try the
 * wail, and sometimes something four hundred metres off tries it back. In the
 * slot and down the wash there is only yourself, returned. All of it was
 * written and none of it could be done.
 *
 * A press is your hands and a hold is your voice. Up is higher, and the wail is
 * a low note that breaks upward: held long enough to be one, and pushed up
 * somewhere in the middle. How like that it was is worked out and never said.
 * What a bad one gets is what a good one gets when nobody is listening, which
 * is your own voice back off the island, and that is not failing at anything.
 */

import { approach, clamp01, lerp, smoothstep } from './math.js';
import type { Rng } from './rng.js';
import { vec3, type Vec3 } from './types.js';

/** One way a sound comes back here. The catalogue's shape, restated. */
export interface Echo {
  /** Seconds after it went. */
  readonly afterS: number;
  /** 0..1 how much of it is left. */
  readonly level: number;
  /** 0..1 how much of its top it has lost. */
  readonly darker: number;
  /** 0..1 how far it is from what went out. */
  readonly changed?: number;
  /** The landmark it comes back off, where there is one. */
  readonly off?: string;
  /** What somebody would say had come back, of a voice and of a pair of hands. */
  readonly voice?: string;
  readonly clap?: string;
}

/** Where the calling is done, and by whom it is answered. */
export interface CallingPlace {
  readonly activityId: string;
  /** A landmark here, or `water-edge`. */
  readonly at: string;
  readonly echoes: readonly Echo[];
  readonly answered?: {
    /** The animal that does. */
    readonly by: string;
    /** The far-off sound that asks to be answered, wherever you are when you hear it. */
    readonly asks: string;
    readonly far: string;
    readonly near: string;
  };
}

/** What a call goes out into. */
export interface CallingConditions {
  /** Whether it is an hour at which one of them says anything. */
  awake: boolean;
  /** Where one is, if there is one out there. */
  near: Vec3 | null;
  /** Where the others are, which is a long way down the lake. */
  far: Vec3;
  windSpeed: number;
  precipitation: number;
  /** 0..1 the radio, the machine, and anybody talking. */
  noise: number;
  /** 0..1 how high the fire is burning. */
  flame: number;
  /** Whether one of them might still be talked into coming close. */
  mightCome: boolean;
}

export type CallingEvent =
  | { readonly kind: 'clap'; readonly at: number }
  /** The voice has started. How high it is meanwhile is in the state. */
  | { readonly kind: 'note'; readonly at: number }
  | { readonly kind: 'sung'; readonly at: number; readonly seconds: number; readonly likeness: number }
  | { readonly kind: 'returned'; readonly at: number; readonly which: number; readonly clap: boolean }
  /** One of them has called, before anybody said anything to it. */
  | { readonly kind: 'asked'; readonly at: number; readonly from: Vec3 }
  | { readonly kind: 'answered'; readonly at: number; readonly near: boolean; readonly from: Vec3 };

export interface CallingState {
  readonly place: CallingPlace | null;
  /** Seconds the hands have been up to the mouth, or null if they are not. */
  heldS: number | null;
  letGo: boolean;
  /** 0..1 how high the note is, and how high it is being pushed. */
  bend: number;
  bendTo: number;
  /** The lowest and highest this one has been, and when it went up. */
  low: number;
  high: number;
  brokeAtS: number | null;
  readonly coming: { inS: number; readonly which: number; readonly clap: boolean }[];
  answer: { inS: number; readonly near: boolean; readonly from: Vec3 } | null;
  /** Seconds left of somebody else's go, and of nobody wanting to be the next to make a sound. */
  listeningS: number;
  /** 0..1 how far everything else has gone quiet. */
  hush: number;
  /** 0..1 how recently there was singing. */
  sang: number;
  /** Seconds before one of them will answer again. */
  againS: number;
  /** Seconds since one was last heard far off, or Infinity. */
  askedS: number;
  /** 0..1 how nearly one of them has made up its mind to come and see. */
  drawn: number;
  /** How many times tonight somebody has answered. */
  answers: number;
  elapsed: number;
  events: CallingEvent[];
}

/** Let go sooner than this and it was not a note. It was your hands. */
export const CLAP_S = 0.22;
/** Nobody has more breath than this. */
export const BREATH_S = 6;
/** How long after the far one has called you may still answer it, wherever you are. */
export const ASKED_S = 26;
/** How long an answer lasts, and how long nobody says anything after it. */
export const ANSWER_S = 3.4;
const SILENCE_S = 5;
/** How far down the lake the ones are that you cannot see. */
export const FAR_CALL_M = 400;

export function createCalling(place: CallingPlace | null = null): CallingState {
  return {
    place,
    heldS: null,
    letGo: false,
    bend: 0,
    bendTo: 0,
    low: 1,
    high: 0,
    brokeAtS: null,
    coming: [],
    answer: null,
    listeningS: 0,
    hush: 0,
    sang: 0,
    againS: 0,
    askedS: Infinity,
    drawn: 0,
    answers: 0,
    elapsed: 0,
    events: [],
  };
}

/** Hands up. Nothing comes out until it is known whether it is a clap. */
export function beginCall(calling: CallingState): boolean {
  if (!calling.place || calling.heldS !== null) return false;
  calling.heldS = 0;
  calling.letGo = false;
  calling.bend = 0;
  calling.bendTo = 0;
  calling.low = 1;
  calling.high = 0;
  calling.brokeAtS = null;
  return true;
}

/** Pushes the note up, or lets it down again. */
export function bendCall(calling: CallingState, to: number): void {
  if (calling.heldS !== null) calling.bendTo = clamp01(to);
}

export function endCall(calling: CallingState): void {
  if (calling.heldS !== null) calling.letGo = true;
}

/** Whether there is a voice coming out of it. */
export const sounding = (calling: CallingState): boolean => calling.heldS !== null && calling.heldS >= CLAP_S;

/**
 * How like the wail that was, 0..1.
 *
 * About as long as a loon's, and higher in the middle than where it began. A
 * flat one of the right length is a quarter of the way there, because on a
 * still enough night they will answer nearly anything.
 */
export function likenessOf(seconds: number, low: number, high: number, brokeAtS: number | null): number {
  const long = smoothstep(0.5, 1.2, seconds) * (1 - smoothstep(4, 6, seconds));
  const at = brokeAtS === null ? 0 : brokeAtS / Math.max(seconds, 1e-6);
  const broke = brokeAtS === null ? 0 : clamp01((high - low) / 0.6) * smoothstep(0.04, 0.16, at) * (1 - smoothstep(0.85, 1, at));
  return long * lerp(0.25, 1, broke);
}

/** One of them, a long way off, has just asked. */
export function askedFor(calling: CallingState, from: Vec3): void {
  calling.askedS = 0;
  calling.events.push({ kind: 'asked', at: calling.elapsed, from: vec3(from.x, from.y, from.z) });
}

export function stepCalling(calling: CallingState, now: CallingConditions, dt: number, rng: Rng): void {
  const { place } = calling;
  if (!place) return;
  calling.elapsed += dt;
  calling.askedS += dt;
  calling.againS = Math.max(0, calling.againS - dt);
  // It thinks better of it, over a quarter of an hour.
  calling.drawn = Math.max(0, calling.drawn - dt / 900);

  if (calling.heldS !== null) hold(calling, place, now, dt, rng);
  calling.sang = sounding(calling) ? 1 : approach(calling.sang, 0, 0.35, dt);

  for (const back of calling.coming) back.inS -= dt;
  for (let i = calling.coming.length - 1; i >= 0; i--) {
    const { inS, which, clap } = calling.coming[i]!;
    if (inS > 0) continue;
    calling.coming.splice(i, 1);
    calling.events.push({ kind: 'returned', at: calling.elapsed, which, clap });
  }

  calling.listeningS = Math.max(0, calling.listeningS - dt);
  if (calling.answer) {
    calling.answer.inS -= dt;
    if (calling.answer.inS <= 0) {
      const { near, from } = calling.answer;
      calling.answer = null;
      calling.answers += 1;
      calling.listeningS = ANSWER_S + SILENCE_S;
      calling.events.push({ kind: 'answered', at: calling.elapsed, near, from });
    }
  }
  // At once, and not at once again: one cricket goes first.
  const quiet = calling.listeningS > 0 ? 1 : 0;
  calling.hush = approach(calling.hush, quiet, quiet > calling.hush ? 2.4 : 0.16, dt);
}

function hold(calling: CallingState, place: CallingPlace, now: CallingConditions, dt: number, rng: Rng): void {
  const before = calling.heldS!;
  const heldS = before + dt;
  calling.heldS = heldS;
  calling.bend = approach(calling.bend, calling.bendTo, 13, dt);
  if (heldS >= CLAP_S && !(calling.letGo && before < CLAP_S)) {
    if (before < CLAP_S) {
      calling.events.push({ kind: 'note', at: calling.elapsed });
      sendOut(calling, place, false);
    }
    calling.low = Math.min(calling.low, calling.bend);
    calling.high = Math.max(calling.high, calling.bend);
    if (calling.brokeAtS === null && calling.bend - calling.low > 0.3) calling.brokeAtS = heldS - CLAP_S;
  }
  if (!calling.letGo && heldS < CLAP_S + BREATH_S) return;

  calling.heldS = null;
  calling.letGo = false;
  if (heldS < CLAP_S || before < CLAP_S) {
    calling.events.push({ kind: 'clap', at: calling.elapsed });
    sendOut(calling, place, true);
    return;
  }
  const seconds = heldS - CLAP_S;
  const likeness = likenessOf(seconds, calling.low, calling.high, calling.brokeAtS);
  calling.events.push({ kind: 'sung', at: calling.elapsed, seconds, likeness });
  if (place.answered) listenFor(calling, place, now, likeness, rng);
}

/** It has gone. It will be back. */
function sendOut(calling: CallingState, { echoes }: CallingPlace, clap: boolean): void {
  echoes.forEach(({ afterS }, which) => calling.coming.push({ inS: afterS, which, clap }));
}

/** Whether anybody out there is going to say anything to that. */
function listenFor(calling: CallingState, place: CallingPlace, now: CallingConditions, likeness: number, rng: Rng): void {
  const { awake, near, far, windSpeed, precipitation, noise, flame, mightCome } = now;
  const still = 1 - smoothstep(2.4, 6, windSpeed);
  const quiet = still * (1 - smoothstep(0.02, 0.3, precipitation)) * (1 - smoothstep(0.05, 0.5, noise));
  // They answer one of their own that has just called sooner than they answer you.
  const asked = calling.askedS < ASKED_S ? 0.25 : 0;
  const roll = rng.next();
  const after = rng.range(0.7, 1.9);
  if (!awake || calling.againS > 0 || roll >= clamp01(0.14 + likeness * 0.8 + asked) * quiet) return;

  // Not over the top of your own voice coming back.
  const inS = Math.max(0, ...place.echoes.map(({ afterS }) => afterS)) + after;
  const from = near ?? far;
  calling.answer = { inS, near: near !== null, from: vec3(from.x, from.y, from.z) };
  calling.againS = inS + ANSWER_S + 3;
  // Still air, a low fire, nobody talking, and a good one.
  if (mightCome && likeness > 0.6 && still > 0.7 && flame < 0.45 && noise < 0.08) calling.drawn = Math.min(1, calling.drawn + 0.36);
}

export function drainCallingEvents(calling: CallingState): CallingEvent[] {
  const { events } = calling;
  if (events.length > 0) calling.events = [];
  return events;
}
