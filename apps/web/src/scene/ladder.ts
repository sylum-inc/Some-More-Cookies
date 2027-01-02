/**
 * Up a ladder a rung at a time, and down it again before they are anywhere else.
 *
 * There is one of them, on the windmill at Sweetgrass Coulee, and it is climbed
 * for what is bolted to the tower at the top of it: see `PlacedFind.rungs`. As on
 * a rail, their feet are not going where they are pointed, so this says where
 * they are and the step puts them there (`MoveIntent.carried`).
 */

import { clamp, lerp, moveToward, smoothstep, type MoveIntent, type Vec3 } from '@somemore/sim';
import type { Rungs } from '../render/landmarkMaker.js';

/** Somebody on one. */
export interface OnLadder {
  /** What is at the top of it. */
  readonly id: string;
  readonly rungs: Rungs<Vec3>;
  /** Where they were standing when they took hold of it, and so where they step off. */
  readonly from: Readonly<Vec3>;
  /** How many rungs up it they are, and how much of the next. */
  up: number;
}

/** How long each takes, seconds. */
export const RUNG_S = 0.4;
/** And how far that has them over to the side their weight is on, metres. */
const SWAYS_M = 0.022;

/** So much longer on it, going up or coming down. */
export function stepLadder(on: OnLadder, goesUp: boolean, dt: number): void {
  on.up = moveToward(on.up, goesUp ? on.rungs.many : 0, dt / RUNG_S);
}

/** Where their feet are on that rung of it, the lowest being none, and as far past the last of them as you like. */
function onRung({ low, top, many }: Rungs<Vec3>, rung: number): Vec3 {
  const share = rung / (many - 1);
  return { x: lerp(low.x, top.x, share), y: lerp(low.y, top.y, share), z: lerp(low.z, top.z, share) };
}

/** Which way they are facing with it in front of them. It lies back, and that is which way that is. */
export const facingIt = ({ low, top }: Rungs<Vec3>): number => Math.atan2(top.z - low.z, top.x - low.x);

/** Where that has their feet. Each rung is a step of its own, and they have both feet on it before the next. */
export function feetOn({ rungs, from, up }: OnLadder): NonNullable<MoveIntent['carried']> {
  const place = (rung: number): Readonly<Vec3> => (rung === 0 ? from : onRung(rungs, rung - 1));
  const under = Math.min(rungs.many - 1, Math.floor(up));
  const [a, b, t] = [place(under), place(under + 1), smoothstep(0, 1, up - under)];
  const [way, aside] = [facingIt(rungs), SWAYS_M * Math.sin(up * Math.PI)];
  return { x: lerp(a.x, b.x, t) - Math.sin(way) * aside, y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) + Math.cos(way) * aside, foot: (up / 2) % 1 };
}

/** From the foot of it, the lower of their two hands is on this rung, and the other is on the next. */
const HANDS_FROM = 4;
/** And it is where it is going well before the foot is. */
const REACHES = 0.62;

/**
 * Which rung that hand of theirs is on with so much of it behind them, the lowest
 * being none, and how far off it, 0 to 1, if it is on its way from one to another.
 * Each goes two at a time, and it is always the lower one that goes.
 */
export function handOn(up: number, side: 'right' | 'left'): { readonly rung: number; readonly off: number } {
  const rung = Math.floor(up);
  const low = HANDS_FROM + rung;
  if ((rung % 2 === 0) !== (side === 'right')) return { rung: low + 1, off: 0 };
  const k = smoothstep(0, REACHES, up - rung);
  return { rung: low + 2 * k, off: Math.sin(k * Math.PI) };
}

/** And where that is: the middle of the rung itself. */
export function rungAt(rungs: Rungs<Vec3>, rung: number): Vec3 {
  const [{ x, y, z }, way] = [onRung(rungs, rung), facingIt(rungs)];
  return { x: x + Math.cos(way) * rungs.off, y, z: z + Math.sin(way) * rungs.off };
}

/** Which rung the last foot of theirs to come down came down on, from 1, or 0 for the ground. */
export const footOn = (on: OnLadder | null): number => Math.max(0, Math.ceil((on?.up ?? 0) - 1e-6));

/** How near to the middle of it somebody at a shared fire has to be to be on it, metres. */
const ON_IT_M = 0.45;
const OFF_THE_GROUND_M = 0.06;

/** Which of these they are on, if they are as high up one of them as they say, for where the ground there is. */
export const ladderAt = (ladders: readonly Rungs<Vec3>[], { x, y, z }: Readonly<Vec3>, ground: number): Rungs<Vec3> | null =>
  ladders.find(({ low, top }) => y > ground + OFF_THE_GROUND_M && Math.hypot((low.x + top.x) / 2 - x, (low.z + top.z) / 2 - z) < ON_IT_M) ?? null;

/** How many rungs of it somebody has climbed whose feet are that high. */
export const rungsUp = ({ low, top, many }: Rungs<Vec3>, y: number): number => clamp(1 + ((y - low.y) / (top.y - low.y)) * (many - 1), 0, many);

/** Where both of their hands and both of their feet are on it with so many behind them, as somebody else sees it: right, and then left. */
export function seenOn(rungs: Rungs<Vec3>, up: number): { readonly hands: readonly [Vec3, Vec3]; readonly feet: readonly [Vec3, Vec3] } {
  const way = facingIt(rungs);
  const place = (rung: number, aside: number, back: number): Vec3 => {
    const { x, y, z } = rungAt(rungs, rung);
    return { x: x - Math.sin(way) * aside - Math.cos(way) * back, y, z: z + Math.cos(way) * aside - Math.sin(way) * back };
  };
  const hand = (side: 'right' | 'left', aside: number): Vec3 => {
    const { rung, off } = handOn(up, side);
    return place(rung - 1, aside, off * 0.06);
  };
  // A foot goes with the hand on the other side of them, and the second one after it.
  const under = Math.floor(up);
  const foot = (side: 'right' | 'left', aside: number): Vec3 => {
    const first = (under % 2 === 0) === (side === 'left');
    const k = first ? smoothstep(0, 0.6, up - under) : smoothstep(0.4, 1, up - under);
    return place(under - 1 + k, aside, Math.sin(k * Math.PI) * 0.09);
  };
  return { hands: [hand('right', 0.1), hand('left', -0.1)], feet: [foot('right', 0.09), foot('left', -0.09)] };
}
