/**
 * A blade of grass between two thumbs.
 *
 * "It takes several tries to get a note, and once you can, you can do it every
 * time, forever." So it is a thing there is a knack to. A press picks one and a
 * hold is their breath. Too slack and it flaps, too tight and it hisses, and in
 * between there is a place no wider than a hair where it is a note.
 *
 * Nobody is kept from it. The place gets wider with every try, whatever came of
 * the last one, so somebody who does nothing but blow has it by the sixth.
 * Somebody who listens has it by the third, and nobody has it before that: the
 * first two times it speaks it is so loud that they let it slip.
 *
 * It is the sound of something small being eaten. A cow a long way off has an
 * opinion about it, and a coyote will walk half a mile to have a look.
 */

import { approach, clamp01, smoothstep } from './math.js';
import type { Rng } from './rng.js';

/** What a breath came to. */
export type Blown = 'flapped' | 'hissed' | 'shook' | 'squawked' | 'sounded';

export type WhistleEvent =
  | { readonly kind: 'picked'; readonly at: number }
  /** It has begun to speak. How high it is meanwhile is in the state. */
  | { readonly kind: 'spoke'; readonly at: number }
  /** They have run out of breath, or stopped, and this is what it came to. */
  | { readonly kind: 'blew'; readonly at: number; readonly came: Blown; readonly tight: number }
  /** They can do it, and it is not a thing that anybody forgets. */
  | { readonly kind: 'learned'; readonly at: number }
  | { readonly kind: 'dropped'; readonly at: number }
  /** The cow, and where she is. */
  | { readonly kind: 'answered'; readonly at: number; readonly bearing: number }
  /** Whoever has come to see what that was has got to where they can see it. */
  | { readonly kind: 'came'; readonly at: number; readonly bearing: number };

/** What there is out there to hear it. */
export interface WhistleConditions {
  /** Both hands, and nothing else in them. */
  free: boolean;
  /** How fast they are walking, m/s. */
  speed: number;
  /** Whether there is somebody out there who would come and look, and has not. */
  mightCome: boolean;
  /** Which way it is to where they have come to and are looking from, or null for nobody. */
  looking: number | null;
  /** 0..1 how much else there is to hear. */
  noise: number;
}

export interface WhistleState {
  /** Whether they have the knack of it. */
  can: boolean;
  /** How many times they have tried, up to when they had it. */
  tries: number;
  /** Seconds since there was any use made of the blade that is between their thumbs, or null with nothing there. */
  idleS: number | null;
  /** Seconds before it is up where it can be blown on. */
  readyS: number;
  /** Whether they are blowing, or will be as soon as it is up there. */
  held: boolean;
  /** Seconds of this breath that have gone, or null between one and the next. */
  blownS: number | null;
  /** 0..1 how hard. */
  breath: number;
  /** 0..1 how tight it is, how tight it is being pulled, and how tight that was when they took hold of it. */
  tight: number;
  pulledTo: number;
  heldAt: number;
  /** Which way a key is pulling it. */
  push: number;
  /** 0..1 how much it shakes, and how much of a note there is in that. */
  shakes: number;
  speaks: number;
  /** Seconds that it has spoken for without a break, and what else has come of this breath. */
  spokenS: number;
  slipped: boolean;
  most: number;
  /** 0..1 how recently it was loud. */
  loud: number;
  answer: { inS: number; readonly bearing: number } | null;
  answers: number;
  /** Seconds before the cow has anything more to say. */
  againS: number;
  /** Seconds of it that whoever is out there has listened to. */
  drawn: number;
  /** Whether they have been told that somebody came. */
  met: boolean;
  elapsed: number;
  events: WhistleEvent[];
}

/** To pull one up and get it between both thumbs. */
export const PICK_S = 0.55;
/** Nobody has more breath than this. */
export const PUFF_S = 5;
/** How tight there is a note at, for somebody who has yet to find that out. */
export const JUST_RIGHT = 0.64;
/** How far from that it may be, the first time they try, and the next, and the next. After that it may be anything. */
const NEARLY: readonly number[] = [0.045, 0.07, 0.11, 0.17, 0.26, 0.4];
/** How long it speaks before it has slipped, the first time that it does and the second. */
const SLIPS_AFTER_S: readonly number[] = [0.2, 0.42];
/** And how long it has to for them to have the knack of it. */
export const HAS_IT_S = 0.6;
/** Shorter than this and it was not a try. It was a puff at it. */
const A_TRY_S = 0.3;
/** How much of its tightness goes when it slips. */
const SLIPS_BY = 0.24;
/** How fast a key pulls it, in all there is of it a second. */
const PULLS = 0.42;
/** How long somebody goes on holding one up that they are not blowing on. */
export const HOLDS_S = 9;
/** And how fast they are going when they have something else on their mind. */
const WALKS_OFF_MS = 0.5;
/** Seconds of it before somebody a long way off has made up their mind. */
const DRAWN_S = 4;

export function createWhistle(can = false): WhistleState {
  return {
    can,
    tries: 0,
    idleS: null,
    readyS: 0,
    held: false,
    blownS: null,
    breath: 0,
    tight: 0.3,
    pulledTo: 0.3,
    heldAt: 0.3,
    push: 0,
    shakes: 0,
    speaks: 0,
    spokenS: 0,
    slipped: false,
    most: 0,
    loud: 0,
    answer: null,
    answers: 0,
    againS: 0,
    drawn: 0,
    met: false,
    elapsed: 0,
    events: [],
  };
}

/** How high it is when it is pulled this tight, hertz. */
export const noteOf = (tight: number): number => 470 * 2 ** (clamp01(tight) * 1.55);

/** How far from right it may be and speak, for somebody who has tried it this often. */
export const nearEnough = ({ can, tries }: Pick<WhistleState, 'can' | 'tries'>): number => (can ? Infinity : (NEARLY[tries] ?? Infinity));

/** Picks one, or blows on the one there is. */
export function blowOn(whistle: WhistleState): boolean {
  if (whistle.held) return false;
  if (whistle.idleS === null) {
    whistle.idleS = 0;
    whistle.readyS = PICK_S;
    whistle.events.push({ kind: 'picked', at: whistle.elapsed });
  }
  whistle.held = true;
  whistle.heldAt = whistle.pulledTo;
  return true;
}

/** This much of the whole of it tighter than when they took hold of it, or slacker. */
export function pullBlade(whistle: WhistleState, by: number): void {
  if (whistle.held) whistle.pulledTo = clamp01(whistle.heldAt + by);
}

/** And for a key, which only knows which way. */
export function pushBlade(whistle: WhistleState, push: number): void {
  whistle.push = Math.sign(push);
}

export function stopBlowing(whistle: WhistleState): void {
  whistle.held = false;
}

export function stepWhistle(whistle: WhistleState, now: WhistleConditions, dt: number, rng: Rng): void {
  whistle.elapsed += dt;
  whistle.againS = Math.max(0, whistle.againS - dt);
  whistle.loud = whistle.speaks > 0.5 ? 1 : approach(whistle.loud, 0, 0.4, dt);
  // It thinks better of it, if that was all there was going to be.
  whistle.drawn = Math.max(0, whistle.drawn - dt / 40);

  const { idleS } = whistle;
  if (idleS !== null) {
    whistle.readyS = Math.max(0, whistle.readyS - dt);
    whistle.idleS = whistle.held || whistle.breath > 0.05 ? 0 : idleS + dt;
    if (!now.free || (!whistle.held && (idleS > HOLDS_S || (now.speed > WALKS_OFF_MS && idleS > 0.4)))) letItGo(whistle);
  }

  const blows = whistle.idleS !== null && whistle.held && whistle.readyS === 0 && (whistle.blownS ?? 0) < PUFF_S;
  if (blows && whistle.blownS === null) Object.assign(whistle, { blownS: 0, spokenS: 0, slipped: false, most: 0 });
  whistle.pulledTo = clamp01(whistle.pulledTo + whistle.push * PULLS * dt);
  whistle.tight = approach(whistle.tight, whistle.pulledTo, 14, dt);
  whistle.breath = approach(whistle.breath, blows ? 1 : 0, blows ? 9 : 16, dt);
  sound(whistle, dt);
  if (whistle.blownS !== null) {
    whistle.blownS += dt;
    // Out of breath, with the button still down, is out of breath.
    if (!blows && (!whistle.held || whistle.breath < 0.05)) endBreath(whistle, now, rng);
  }

  if (whistle.answer && (whistle.answer.inS -= dt) <= 0) {
    whistle.events.push({ kind: 'answered', at: whistle.elapsed, bearing: whistle.answer.bearing });
    whistle.answer = null;
  }
  // They look up when they have stopped, and not before.
  if (now.looking === null) whistle.met = false;
  else if (!whistle.met && whistle.blownS === null) {
    whistle.met = true;
    whistle.events.push({ kind: 'came', at: whistle.elapsed, bearing: now.looking });
  }
}

/** What it is doing between their thumbs at this moment. */
function sound(whistle: WhistleState, dt: number): void {
  const off = Math.abs(whistle.tight - JUST_RIGHT);
  const near = nearEnough(whistle);
  whistle.shakes = whistle.breath * (off <= near ? 1 : 1 - 0.8 * smoothstep(near, near + 0.3, off));
  whistle.most = Math.max(whistle.most, whistle.shakes);
  const speaks = whistle.blownS !== null && whistle.breath > 0.55 && off <= near && !whistle.slipped;
  if (speaks && whistle.spokenS === 0) whistle.events.push({ kind: 'spoke', at: whistle.elapsed });
  // A reed is on or it is off.
  whistle.speaks = approach(whistle.speaks, speaks ? 1 : 0, 38, dt);
  if (!speaks) return;
  whistle.spokenS += dt;
  if (whistle.can) return;
  const slips = SLIPS_AFTER_S[whistle.tries];
  if (slips !== undefined) {
    if (whistle.spokenS < slips) return;
    // It has made them jump.
    whistle.slipped = true;
    whistle.heldAt -= SLIPS_BY;
    whistle.pulledTo = clamp01(whistle.pulledTo - SLIPS_BY);
  } else if (whistle.spokenS >= HAS_IT_S) {
    whistle.can = true;
    whistle.events.push({ kind: 'learned', at: whistle.elapsed });
  }
}

function endBreath(whistle: WhistleState, now: WhistleConditions, rng: Rng): void {
  const { blownS, spokenS, tight, most } = whistle;
  whistle.blownS = null;
  whistle.held = false;
  if (blownS! < A_TRY_S) return;
  const came: Blown = spokenS > 0 ? (whistle.can ? 'sounded' : 'squawked') : most > 0.62 ? 'shook' : tight < JUST_RIGHT ? 'flapped' : 'hissed';
  if (!whistle.can) whistle.tries += 1;
  whistle.events.push({ kind: 'blew', at: whistle.elapsed, came, tight });

  const [roll, inS, bearing] = [rng.next(), rng.range(1.3, 2.4), rng.range(0, Math.PI * 2)];
  if (came !== 'sounded' || spokenS < HAS_IT_S || now.noise > 0.5) return;
  if (now.mightCome) whistle.drawn += spokenS;
  // The first is always answered. After that it is as she feels.
  if (whistle.againS > 0 || (whistle.answers > 0 && roll > 0.4)) return;
  whistle.answer = { inS, bearing };
  whistle.answers += 1;
  whistle.againS = 24;
}

/** Whether whoever is out there has heard enough of it, and if so they are on their way. */
export function hasDrawn(whistle: WhistleState): boolean {
  if (whistle.drawn < DRAWN_S) return false;
  whistle.drawn = 0;
  return true;
}

function letItGo(whistle: WhistleState): void {
  Object.assign(whistle, { idleS: null, held: false, push: 0 });
  whistle.events.push({ kind: 'dropped', at: whistle.elapsed });
}

export function drainWhistleEvents(whistle: WhistleState): WhistleEvent[] {
  const { events } = whistle;
  if (events.length > 0) whistle.events = [];
  return events;
}
