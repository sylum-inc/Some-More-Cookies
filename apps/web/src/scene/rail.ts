/**
 * Somebody up on a rail: where that has their feet, what their head does about
 * it, and what is said when they come off.
 *
 * What keeps them up there is `packages/sim/src/rail.ts`, the line itself is
 * `line.ts`, and `Rail.tsx` is their arms.
 */

import {
  RAIL_M, clamp, feetOnRail, footing, isUp, lerp, offLine, type MoveIntent, type PlayerState, type RailEvent, type RailState, type RitualState,
  type Vec3, type WalkableWorld,
} from '@somemore/sim';
import { BALLAST } from '../render/line.js';
import { CHAIR, LINE, bedAt, railTop, type Ground } from './line.js';

/** Where their feet are, with one of them on it. `level` is how high the ground was before there was a line. */
export function feetUp(rail: RailState, walkable: WalkableWorld, level: Ground): NonNullable<MoveIntent['carried']> {
  const { x, z, up, foot } = feetOnRail(rail);
  return { x, y: lerp(footing(walkable, x, z), railTop(level, rail.along), up), z, foot };
}

/** How far ahead somebody looks who has the knack of it. */
const AHEAD_M = 14;

/** Where to look, for somebody who has just stepped up: along it, whichever way they were more nearly facing. */
export function downTheLine({ along, on }: RailState, facing: number, level: Ground): [number, number, number] {
  const to = along + Math.sign(Math.cos(facing - LINE.bearing) || 1) * AHEAD_M;
  const { x, z } = offLine(LINE, to, ((on ?? 0) * LINE.gaugeM) / 2);
  return [x, railTop(level, to), z];
}

/** With nothing under one foot the top of them goes this far to that side before the rest does, metres, and tips this far, radians. */
const HEAD_GOES_M = 0.25;
const HEAD_TIPS = 0.17;
/** And their weight takes it this much of the way back. */
const WEIGHT_GOES_M = 0.05;

/** Where that puts their head: this far over in the world, and this much of a roll and a nod to somebody facing that way. */
export function headUp({ on, lean, weight, line }: RailState, facing: number): { x: number; z: number; roll: number; nod: number } | null {
  if (on === null || (lean === 0 && weight === 0)) return null;
  const aside = lean * HEAD_GOES_M + weight * WEIGHT_GOES_M;
  const round = facing - line.bearing;
  return { x: -Math.sin(line.bearing) * aside, z: Math.cos(line.bearing) * aside, roll: lean * HEAD_TIPS * Math.cos(round), nod: lean * HEAD_TIPS * Math.sin(round) };
}

/**
 * How far round their arms are, -1..1, with the right one down at one end of
 * that and the left one at the other. They go down on the side that is going
 * over, which is what arms do before anybody has told them to, and on the side
 * that they put their weight.
 */
export function armsRound({ lean, weight, line }: RailState, facing: number): number {
  return clamp((lean * 0.75 + weight * 0.5) * (Math.cos(facing - line.bearing) < 0 ? -1 : 1), -1, 1);
}

// --- The chair -------------------------------------------------------------

/** From nearer than this somebody who is sitting down is sitting down on that. */
const SITS_FROM_M = 2.4;
export const onTheChair = ({ seated, position }: PlayerState): boolean => seated && Math.hypot(position.x - CHAIR.x, position.z - CHAIR.z) < SITS_FROM_M;

/** How high somebody's eyes are over whatever it is that a kitchen chair is standing on. */
const SITTING_M = 1.24;
/** What that is standing on: the bank goes on when the rails do not, and further than anybody walks. */
export const underChair = (level: Ground): number => bedAt(level, -LINE.halfM) + BALLAST.topM;
export function headInChair(level: Ground): Vec3 {
  return { x: CHAIR.x, y: underChair(level) + SITTING_M, z: CHAIR.z };
}

/** And what it was put there to look at, which is the rest of it. */
export function theRestOfIt(level: Ground): [number, number, number] {
  const { x, z } = offLine(LINE, -LINE.halfM - 60, 0);
  return [x, headInChair(level).y + 4, z];
}

// --- What is said ----------------------------------------------------------

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy'];
const inWords = (n: number): string => ONES[n] ?? `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;

/**
 * How far that was, to somebody who has just come off.
 *
 * "The record is kept in your head and nowhere else." So this is said, the
 * once, and nobody writes it down. It is in rails, because those are what there
 * is to count out there, and nobody is ever told how many metres anything is.
 */
export function howFar(farM: number): string {
  if (farM < 1) return 'Straight off again.';
  const rails = farM / RAIL_M;
  const [whole, rest] = [Math.floor(rails), rails % 1];
  if (whole === 0) return rest < 0.4 ? 'Not half a rail.' : rest < 0.65 ? 'Half a rail.' : 'Most of a rail.';
  const [one, n] = [whole === 1, inWords(whole)];
  const said =
    rest < 0.2 ? (one ? 'one whole rail' : `${n} rails`)
    : rest < 0.4 ? (one ? 'a rail and a bit' : `${n} rails and a bit`)
    : rest < 0.65 ? (one ? 'a rail and a half' : `${n} and a half rails`)
    : one ? 'a rail, and most of another' : `${n} rails, and most of another`;
  return `${said[0]!.toUpperCase()}${said.slice(1)}.`;
}

/** How many joints anybody needs to be told about in one go. */
const JOINTS_TOLD = 2;

/** What there is to hear and feel up there, for anybody who cannot. Which way they are going is as it is for them. */
export function saidOfRail(event: RailEvent, { joints }: RailState): string | null {
  switch (event.kind) {
    case 'step':
      return event.joint && joints <= JOINTS_TOLD ? 'a joint clanks under you' : null;
    case 'wobbled':
      return `going over, to the ${event.way > 0 ? 'right' : 'left'}`;
    case 'steadied':
      return 'steady again';
    case 'off':
      return event.fell ? 'both feet in the gravel' : null;
    case 'up':
    case 'reached':
      return null;
  }
}

/** Further off the fire than this, and what is said about the campsite is not about where they are. */
const AWAY_M = 60;
export const isAway = ({ rail, presence: { position } }: RitualState): boolean => rail !== null && Math.hypot(position.x, position.z) > AWAY_M;

/** And there is a good deal of walking back. Out of the chair as well, but not from up on a rail, or from flat on their back: that is up first. */
export const isFarOut = (ritual: RitualState): boolean => isAway(ritual) && ritual.rail!.on === null && ritual.stargazing.posture !== 'reclined';

/**
 * What there is to do about it, or null for nothing.
 *
 * How, the first time up. The next time, what they were doing wrong, which is
 * what everybody does wrong. And then they are left to it.
 */
export function hintAtRail(ritual: RitualState, keys: boolean): string | null {
  const { rail } = ritual;
  if (!rail) return null;
  if (!isUp(rail)) return isFarOut(ritual) && keys ? 'B walks you back to the fire.' : null;
  if (rail.times === 2) return 'Look where it goes, and not at your feet. Stand still, and you steady.';
  if (rail.times > 2) return '';
  return keys ? 'W walks on. A and D are your weight. Stand still, and you steady.' : 'Hold to walk on, and slide to lean. Let go, and you steady.';
}
