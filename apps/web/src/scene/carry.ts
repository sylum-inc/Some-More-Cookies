/**
 * The finished s'more, from the plate to the player's hand to the tray.
 *
 * It used to go off the plate the moment the top cracker was on, be nowhere
 * for as long as the walk took, and turn up in the machine. Now there is a
 * breath to look at it, then it is in the player's hand, and then it goes in.
 */

import { asideFor, type Hold } from './hold.js';

/** Seconds spent looking at it before anybody thinks about the machine. */
export const LAST_LOOK_S = 1.1;

/** Seconds to pick it up, and to put it in. */
const TAKES = { plate: 0, hand: 0.52, tray: 0.34 } as const;
/** How far through picking it up the hand has got to it. */
const MET = 0.42;
/** Seconds for an empty hand to be gone. */
const LEAVES = 0.4;
/** Further than anybody's arm, twice over: it did not come from there. */
const TOO_FAR_M = 2.6;

export type Whereabouts = keyof typeof TAKES;

export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
}

export interface Carry {
  /** Where it is, or is on its way to. Null before it has been anywhere. */
  where: Whereabouts | null;
  /** 0 has just left, 1 is there. */
  along: number;
  from: Place;
  at: Place;
  /** How far down out of the picture the hand is: 0 holding it, 1 gone. */
  away: number;
}

export function createCarry(): Carry {
  const nowhere = (): Place => ({ x: 0, y: 0, z: 0, yaw: 0, size: 1 });
  return { where: null, along: 1, from: nowhere(), at: nowhere(), away: 1 };
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/**
 * One frame of it. `to` is where `where` is just now: a hand moves.
 *
 * `still` is reduced motion: it is in one place, and then it is in the next.
 */
export function stepCarry(carry: Carry, where: Whereabouts, to: Place, still: boolean, dt: number): void {
  const step = Math.max(0, Math.min(0.1, dt));
  if (where !== carry.where) {
    const known = carry.where !== null && Math.hypot(to.x - carry.at.x, to.z - carry.at.z) < TOO_FAR_M;
    Object.assign(carry.from, carry.at);
    carry.along = known && !still && TAKES[where] > 0 ? 0 : 1;
    carry.where = where;
  }
  if (carry.along < 1) carry.along = Math.min(1, carry.along + step / TAKES[where]);

  // Picked up, it waits for the hand. Put in, the hand is already there.
  const k = smooth(where === 'hand' ? (carry.along - 0.3) / 0.7 : carry.along);
  const { from, at } = carry;
  at.x = from.x + (to.x - from.x) * k;
  at.y = from.y + (to.y - from.y) * k + (where === 'tray' ? Math.sin(Math.PI * k) * 0.05 : 0);
  at.z = from.z + (to.z - from.z) * k;
  at.size = from.size + (to.size - from.size) * k;
  const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  at.yaw = from.yaw + turn * k;

  if (where === 'hand') carry.away = 1 - smooth(carry.along / MET);
  else carry.away = still ? 1 : Math.min(1, carry.away + step / LEAVES);
}

/** Where the hand is from where it holds it: up from below, on the right. */
export function handOff(carry: Carry): { right: number; down: number; back: number } {
  const k = carry.away;
  return { right: k * 0.14, down: k * k * 0.3, back: k * 0.1 };
}

/**
 * Low and to the right, where it is there without being in the way of the
 * machine. A phone held upright has no right, so it is lower instead, and
 * further off.
 */
export function carriedAt(fov: number, aspect: number): Hold {
  const upright = Math.max(0, Math.min(1, (1.15 - aspect) / 0.65));
  const reach = 0.34 + upright * 0.1;
  const tall = reach * Math.tan((fov * Math.PI) / 360);
  return {
    reach,
    below: tall * (0.72 + upright * 0.12),
    aside: Math.min(0.13, Math.max(asideFor(fov, aspect), tall * aspect - 0.11)),
  };
}

/**
 * How much of the head's tip the arm goes along with.
 *
 * All of it, looking down at a machine: held out level it came up in front of
 * the sign. Looking at the sky or at their own boots, a person's arm stays on.
 */
export function armPitch(head: number): number {
  return Math.max(-0.7, Math.min(0.15, head));
}
