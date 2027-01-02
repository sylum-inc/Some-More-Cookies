/**
 * A hand held up to a fire, and what that is forty feet away.
 *
 * Somebody sits down with the fire behind them and puts a hand up, and there is
 * a hand as long as the campsite lying across the rock. A press makes it a
 * coyote, and then a hare, and then with both hands a bird. Held, the mouth
 * opens, the ears go back, the wings beat. Lifted, it runs out towards the edge
 * of things. Nobody is good or bad at any of it.
 *
 * There are real ones out there. A coyote that is made to sing and then let
 * stop is answered by several, from a long way off. And when a bird that size
 * goes over, whatever was making a noise in the grass thinks better of it.
 */

import { approach, clamp } from './math.js';
import type { Rng } from './rng.js';

export type Puppet = 'hand' | 'coyote' | 'hare' | 'bird';
/** In the order that hands go through them. */
export const PUPPETS: readonly Puppet[] = ['hand', 'coyote', 'hare', 'bird'];

/**
 * How far they can be taken from where they went up. For a hand a metre from
 * the light these are metres, and further from it they are more.
 */
export const HELD_WITHIN = { across: 0.3, down: 0.1, up: 0.12 } as const;
/** And how fast a key takes them there, the same a second. */
const BY_KEY = { across: 0.24, up: 0.11 } as const;

/** Let go of sooner than this and it was a press, which is a different animal. */
export const PRESS_S = 0.24;
/** How fast each of them does what it does. A mouth is quicker than ears. */
const WORKS: Readonly<Record<Puppet, number>> = { hand: 9, coyote: 13, hare: 7, bird: 12 };
/** Of wings, a second. */
export const BEATS = 1.5;

/** A mouth open for this long has been singing. How long after it shuts they are answered, and how soon they could be again. */
const SANG_S = 0.8;
const ANSWERED_S = [1.3, 2.4] as const;
/** How long all of them go on for. */
export const CHORUS_S = 9;
const AGAIN_S = 45;
/** This long in the air, and there is nobody about. How long until there is. */
const FLOWN_S = 1.2;
const HIDES_S = 40;

export type ShadowPlayEvent =
  | { readonly kind: 'up' | 'down'; readonly at: number }
  /** They have come down by themselves, because there is nothing to see it by. */
  | { readonly kind: 'dark'; readonly at: number }
  | { readonly kind: 'became'; readonly at: number; readonly who: Puppet; readonly first: boolean }
  /** Let go of, after being held for that long. */
  | { readonly kind: 'worked'; readonly at: number; readonly who: Puppet; readonly forS: number }
  /** The real ones, from over there. */
  | { readonly kind: 'answered'; readonly at: number; readonly first: boolean }
  /** Something small, in the grass, about the size of that bird. */
  | { readonly kind: 'hid'; readonly at: number };

export interface ShadowPlayState {
  /** Which way from the fire all of it is thrown, in radians. */
  readonly toward: number;
  /** What their hands are being, or null for nothing at all. */
  being: Puppet | null;
  /** Where they are, from where they went up: to the right, and higher. See `HELD_WITHIN`. */
  across: number;
  up: number;
  /** And which way a key is taking them, -1 to 1. */
  readonly push: { across: number; up: number };
  /** 0..1 how far the mouth is open, the fingers are shut, the ears are back or the wings are down. */
  worked: number;
  /** Seconds that whatever does that has been held, or null if it is not. */
  heldS: number | null;
  /** Everything they have been tonight. */
  readonly made: Puppet[];
  answer: { inS: number } | null;
  /** How many times tonight anybody has. */
  answers: number;
  /** Seconds before anybody will again, and before there is anybody else to frighten. */
  againS: number;
  hidingS: number;
  /** Seconds left of somebody else's go. */
  listeningS: number;
  /** 0..1 how far everything else has gone quiet. */
  hush: number;
  elapsed: number;
  events: ShadowPlayEvent[];
}

/** What there is to do it by. */
export interface ShadowPlayConditions {
  /** Whether there is a light to make one with, and dark to see it in, and they are still sitting there. */
  lit: boolean;
  near: boolean;
  /** Whether it is an evening that a coyote would be out singing in. */
  fair: boolean;
}

export function createShadowPlay(toward: number): ShadowPlayState {
  return {
    toward,
    being: null,
    across: 0,
    up: 0,
    push: { across: 0, up: 0 },
    worked: 0,
    heldS: null,
    made: [],
    answer: null,
    answers: 0,
    againS: 0,
    hidingS: 0,
    listeningS: 0,
    hush: 0,
    elapsed: 0,
    events: [],
  };
}

/** The first of them is only a hand. */
export function raiseHands(play: ShadowPlayState): boolean {
  if (play.being !== null) return false;
  Object.assign(play, { across: 0, up: 0, worked: 0, heldS: null });
  pushHands(play, 0, 0);
  play.events.push({ kind: 'up', at: play.elapsed });
  become(play, 'hand');
  return true;
}

export function lowerHands(play: ShadowPlayState, kind: 'down' | 'dark' = 'down'): void {
  if (play.being === null) return;
  Object.assign(play, { being: null, heldS: null });
  pushHands(play, 0, 0);
  play.events.push({ kind, at: play.elapsed });
}

function become(play: ShadowPlayState, who: Puppet): void {
  const first = !play.made.includes(who);
  if (first) play.made.push(who);
  play.being = who;
  play.events.push({ kind: 'became', at: play.elapsed, who, first });
}

/** Takes them along with a finger. */
export function moveHands(play: ShadowPlayState, across: number, up: number): void {
  if (play.being === null) return;
  play.across = clamp(play.across + across, -HELD_WITHIN.across, HELD_WITHIN.across);
  play.up = clamp(play.up + up, -HELD_WITHIN.down, HELD_WITHIN.up);
}

/** Or with a key, for as long as that is down. -1 to 1 each way. */
export function pushHands(play: ShadowPlayState, across: number, up: number): void {
  play.push.across = clamp(across, -1, 1);
  play.push.up = clamp(up, -1, 1);
}

/** Takes hold of the jaw, or whatever this one has. */
export function workHands(play: ShadowPlayState): void {
  if (play.being !== null && play.heldS === null) play.heldS = 0;
}

/** And lets go of it. If that was only a press, they are the next one along; and if it was not meant, it was nothing at all. */
export function stopWorking(play: ShadowPlayState, meant = true): void {
  const { being, heldS } = play;
  play.heldS = null;
  if (being === null || heldS === null || !meant) return;
  if (heldS < PRESS_S) {
    become(play, PUPPETS[(PUPPETS.indexOf(being) + 1) % PUPPETS.length]!);
    return;
  }
  play.events.push({ kind: 'worked', at: play.elapsed, who: being, forS: heldS });
  if (being === 'coyote' && heldS >= SANG_S && play.againS <= 0) play.answer ??= { inS: Infinity };
}

export function stepShadowPlay(play: ShadowPlayState, { lit, near, fair }: ShadowPlayConditions, dt: number, rng: Rng): void {
  play.elapsed += dt;
  play.againS = Math.max(0, play.againS - dt);
  play.hidingS = Math.max(0, play.hidingS - dt);
  play.listeningS = Math.max(0, play.listeningS - dt);
  if (play.being !== null && !(lit && near)) lowerHands(play, lit ? 'down' : 'dark');

  const { being, push } = play;
  if (being !== null && (push.across !== 0 || push.up !== 0)) moveHands(play, push.across * BY_KEY.across * dt, push.up * BY_KEY.up * dt);
  if (play.heldS !== null) play.heldS += dt;
  const heldS = play.heldS ?? 0;
  const going = being !== null && heldS >= PRESS_S / 2;
  const beat = 0.5 - 0.5 * Math.cos((heldS - PRESS_S / 2) * BEATS * Math.PI * 2);
  play.worked = approach(play.worked, going ? (being === 'bird' ? beat : 1) : 0, WORKS[being ?? 'hand'], dt);

  if (play.answer) {
    // Whoever it is has only just heard, and is a ridge or two away.
    if (play.answer.inS === Infinity) play.answer = fair ? { inS: rng.range(ANSWERED_S[0], ANSWERED_S[1]) } : null;
    else if ((play.answer.inS -= dt) <= 0) {
      play.answer = null;
      play.answers += 1;
      play.againS = AGAIN_S;
      play.listeningS = CHORUS_S;
      play.events.push({ kind: 'answered', at: play.elapsed, first: play.answers === 1 });
    }
  }
  const over = being === 'bird' && heldS >= FLOWN_S;
  if (over && play.hidingS <= 0) play.events.push({ kind: 'hid', at: play.elapsed });
  if (over) play.hidingS = HIDES_S;
  // At once, and one cricket goes first, a good while after there is nothing up there.
  const quiet = play.listeningS > 0 || play.hidingS > HIDES_S - 12 ? 1 : 0;
  play.hush = approach(play.hush, quiet, quiet > play.hush ? 5 : 0.2, dt);
}

export function drainShadowPlayEvents(play: ShadowPlayState): ShadowPlayEvent[] {
  const { events } = play;
  if (events.length > 0) play.events = [];
  return events;
}
