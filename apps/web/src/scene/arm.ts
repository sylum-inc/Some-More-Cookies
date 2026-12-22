/**
 * What the arm does with the s'more in its hand.
 *
 * Asking for a bite used to change the s'more where it hung. Now the hand
 * brings it up, the bite comes out of it there, and it goes back down with the
 * eaten side turned out of the fingers. When there is nothing left to hold the
 * hand goes away, instead of standing in the frame round a crumb.
 *
 * Presentation only: the bite is taken in `packages/sim` the moment it is
 * asked for, and this decides when it is seen.
 */

import { turnInFingers } from '../render/hand.js';

/** Seconds to the mouth, and until the hand is back where it was. */
const UP = 0.13;
const HELD = 0.19;
const DOWN = 0.62;
/** Seconds the hand takes to leave once it is empty. */
const LEAVE = 0.7;

export interface Arm {
  /** Bites the model has taken, as of the last step. */
  taken: number;
  /** And how many of them can be seen in the s'more. */
  drawn: number;
  /** Seconds since the last one was asked for. */
  since: number;
  /** Radians the s'more is turned in the fingers. */
  turn: number;
  /** 0 with the hand up, 1 with it gone. */
  lowered: number;
  /** Seconds it has been held, for the wrist that is never quite still. */
  held: number;
}

export function createArm(): Arm {
  return { taken: 0, drawn: 0, since: DOWN, turn: 0, lowered: 0, held: 0 };
}

export interface Bitten {
  readonly bites: number;
  readonly depths: readonly number[];
  readonly finished: boolean;
}

/** `still` is reduced motion: the same things happen, and nothing travels. */
export function stepArm(arm: Arm, bite: Bitten, still: boolean, dt: number): void {
  const step = Math.max(0, Math.min(0.1, dt));
  // A new s'more. The last one's bites are not in it.
  if (bite.bites < arm.taken) Object.assign(arm, createArm());
  if (bite.bites > arm.taken) {
    arm.taken = bite.bites;
    arm.since = 0;
  } else {
    arm.since += step;
  }
  arm.held += step;
  if (still) arm.since = DOWN;
  if (arm.since >= UP) arm.drawn = arm.taken;

  // Turned on the way back down, the short way round.
  if (arm.since >= HELD) {
    let left = turnInFingers(bite.depths) - arm.turn;
    left -= Math.round(left / (Math.PI * 2)) * Math.PI * 2;
    arm.turn += still ? left : left * (1 - Math.exp(-7 * step));
  }
  if (!bite.finished || arm.since < DOWN) return;
  arm.lowered = still ? 1 : Math.min(1, arm.lowered + step / LEAVE);
}

/** How close the s'more is to the mouth: 0 held out, 1 there. */
export function atMouth(arm: Arm): number {
  if (arm.since >= DOWN) return 0;
  const t = arm.since < UP ? arm.since / UP : 1 - Math.max(0, arm.since - HELD) / (DOWN - HELD);
  return t * t * (3 - 2 * t);
}

/** The wrist's own small movement, as (turn, roll) in radians. */
export function wristDrift(arm: Arm): readonly [number, number] {
  return [Math.sin(arm.held * 0.71 + 0.9) * 0.05, Math.sin(arm.held * 1.13) * 0.028];
}
