/**
 * An ear to the wall of the fold at Foxglove Fells.
 *
 * Where their head is with an ear to one of the gaps in it, which way they are
 * looking then, and what is said about what there is to hear.
 */

import {
  alongWall,
  besideWall,
  clamp01,
  FOLD,
  fromWall,
  intoFrame,
  outOfFrame,
  RUNS_ON,
  standsAt,
  vec3,
  WALL,
  type ListeningEvent,
  type ListeningState,
  type PlacedLandmark,
  type PlayerState,
  type RitualState,
  type Vec3,
} from '@somemore/sim';
import type { OnTheWall } from '../render/listening.js';
import { LISTENING_FOV } from './framing.js';
import { seen, type Said } from './said.js';

/** The fold, at the one campsite where that is something to listen to. */
export const foldAt = ({ listening, landmarks, options }: Pick<RitualState, 'listening' | 'landmarks' | 'options'>): PlacedLandmark | null =>
  listening ? (landmarks.find(({ id }) => id === options.world.listening!.at) ?? null) : null;

/**
 * Their eyes, from the gap that they have an ear to: further along, out from
 * the stones, and up. It is there in front of them. And how far their head is
 * turned in towards the stones.
 *
 * On a wide picture, and on an upright one. There is so little to the side of
 * the middle of that that they are further back for it, or there would only
 * ever be the one stone in it.
 */
const EYES = [
  { back: 0.24, out: 0.19, over: 0.03, turned: 0.36 },
  { back: 0.35, out: 0.24, over: 0.03, turned: 0.64 },
] as const;
const eyesFor = (aspect: number): (typeof EYES)[number] => EYES[aspect < 1 ? 1 : 0];
/** How far over their head is. */
export const HEAD_TILT = 0.2;
/** And down. */
const LOOKS_DOWN = 0.06;

/** Anywhere on the face of it or out from that, given how high the ground is anywhere. */
export const onTheFace = (fold: PlacedLandmark, groundAt: (x: number, z: number) => number): OnTheWall => {
  return (along, up, out) => {
    const foot = besideWall(fold, along, 0);
    const { x, z } = besideWall(fold, along, out);
    return [x, groundAt(foot.x, foot.z) + up, z];
  };
};

/** Where their head is. */
export function headAtWall({ ear }: ListeningState, fold: PlacedLandmark, groundAt: (x: number, z: number) => number, aspect: number, into: Vec3 = vec3()): Vec3 {
  const { along, up } = ear!;
  const { back, out, over } = eyesFor(aspect);
  const foot = besideWall(fold, along, 0);
  return Object.assign(into, besideWall(fold, along + back, out), { y: groundAt(foot.x, foot.z) + up + over });
}

/** Which way they are facing from there. */
export const facingAlong = ({ ear }: ListeningState, fold: PlacedLandmark, aspect: number): number => alongWall(fold, ear!.along + eyesFor(aspect).back) + eyesFor(aspect).turned;

/** What they turn to look at. */
export function lookAlong(state: ListeningState, fold: PlacedLandmark, groundAt: (x: number, z: number) => number, aspect: number): [number, number, number] {
  const eye = headAtWall(state, fold, groundAt, aspect);
  const facing = facingAlong(state, fold, aspect);
  const far = 6;
  return [eye.x + Math.cos(facing) * far, eye.y - Math.tan(LOOKS_DOWN) * far, eye.z + Math.sin(facing) * far];
}

/** Where nothing grows, and nothing has been left lying: people have been along here before. */
export const troddenBeside = (fold: PlacedLandmark): { x: number; z: number; radius: number }[] => [
  ...[-0.1, 0.7, 1.5, 2.3, 3.1].map((along) => ({ ...besideWall(fold, along, 0.32), radius: 0.62 })),
  // And the way in, by what goes in and out of there every night of the year.
  { ...outOfFrame(fold, 0, 0.6), radius: 1.05 },
];

const awayFrom = (fold: PlacedLandmark, { ear }: ListeningState, { position }: Pick<PlayerState, 'position'>): number => {
  const at = standsAt(fold, ear!.along);
  return Math.hypot(at.x - position.x, at.z - position.z);
};
/** 0..1 how nearly they are there. */
export const upToWall = (state: ListeningState, fold: PlacedLandmark, player: Pick<PlayerState, 'position'>): number => clamp01((1.1 - awayFrom(fold, state, player)) / 0.7);

/** Near enough to that much of it for it to be stones and not a wall. */
const STONES_FROM_M = 3.4;
export function besideTheStones(fold: PlacedLandmark, { position }: Pick<PlayerState, 'position'>): boolean {
  const { along, out } = fromWall(fold, position);
  return out > -0.2 && Math.hypot(out, along - Math.max(-1, Math.min(WALL.long + 1, along))) < STONES_FROM_M;
}

/* --- By finger ------------------------------------------------------------- */

/** The stones that go along with a finger are the ones about this far off: nearer ones go by faster than it does. */
const WITH_THE_FINGER_M = 0.9;
/** Let go of while it is still going, it goes on for as far as it would have gone in this long. A finger that stopped first has stopped. */
const GOES_ON_S = 0.4;
const STOPPED_S = 0.12;

/** How far along the wall, and up it, that many pixels of a drag take them. What is under a finger is pulled along by it. */
export function pulledBy(dx: number, dy: number, tall: number, aspect: number): { along: number; up: number } {
  const metres = (2 * WITH_THE_FINGER_M * Math.tan((LISTENING_FOV[aspect < 1 ? 1 : 0] * Math.PI) / 360)) / tall;
  return { along: -dx * metres, up: dy * metres };
}

/** What a finger that has hold of the stones is doing: how fast it was taking them along when it was last heard from, metres a second. */
export interface Pull {
  along: number;
  up: number;
  at: number;
}

/** It has taken them that much further, at so many seconds. */
export function pullsOn(pull: Pull, by: { readonly along: number; readonly up: number }, at: number): void {
  const s = Math.max(at - pull.at, 0.004);
  // The last few of them together. One by itself is as rough as the clock that it is timed by.
  const much = 1 - Math.exp(-s / 0.05);
  pull.along += (by.along / s - pull.along) * much;
  pull.up += (by.up / s - pull.up) * much;
  pull.at = at;
}

/** How much further it goes once it is let go of, or null if it had stopped. */
export function goesOn(pull: Pull, at: number): { along: number; up: number } | null {
  return at - pull.at < STOPPED_S ? { along: pull.along * GOES_ON_S, up: pull.up * GOES_ON_S } : null;
}

/**
 * Which of the stones is there, along a line from their eye: how far along the
 * wall and how far up it, or null for a line that does not come to any.
 */
export function stoneAt(fold: PlacedLandmark, from: Vec3, along: Vec3, groundAt: (x: number, z: number) => number): { along: number; up: number } | null {
  // Round the middle of the fold, which is what the wall goes round.
  const [a, d] = [intoFrame(fold.rotation, from.x - fold.x, from.z - fold.z), intoFrame(fold.rotation, along.x, along.z)];
  const [px, pz] = [a.x, a.z - FOLD.middle];
  const flat = d.x * d.x + d.z * d.z;
  if (flat < 1e-9) return null;
  const toward = (px * d.x + pz * d.z) / flat;
  const inside = toward * toward - (px * px + pz * pz - FOLD.face * FOLD.face) / flat;
  if (inside < 0) return null;
  const far = -toward - Math.sqrt(inside);
  if (far < 0) return null;
  const [x, y, z] = [from.x + along.x * far, from.y + along.y * far, from.z + along.z * far];
  const at = fromWall(fold, { x, z }).along;
  const up = y - groundAt(x, z);
  return at > -RUNS_ON + 0.5 && at < WALL.long + RUNS_ON && up > 0 && up < WALL.high + 0.34 ? { along: at, up } : null;
}

/* --- What is said ----------------------------------------------------------- */

/** Which of them there is a wall to listen to at, or null. */
export const wallId = ({ options }: Pick<RitualState, 'options'>): string | null => options.world.listening?.at ?? null;

/** What to do with it, a thing at a time, and then nothing: they are listening. Null for somebody who is not. */
export function hintAtWall({ listening, listeningEvents }: RitualState, keys: boolean): string | null {
  if (!listening?.ear) return null;
  const went = new Set(listeningEvents.map((event) => (event.kind === 'heard' ? event.gap : event.kind === 'found' ? 'it' : null)));
  went.delete(null);
  if (went.size < 2) return keys ? '{arrows} along the wall, or up' : '{drag} along the wall, or up';
  if (!listeningEvents.some(({ kind }) => kind === 'stopped')) return keys ? '{hold H} a finger over the gap' : '{hold} a finger over the gap';
  return '';
}

/** What a note as high as that is like, up to so many hertz. */
const LIKE: readonly (readonly [hz: number, like: string])[] = [
  [140, 'low, like breath over a jug'],
  [225, 'a low hum'],
  [370, 'a hum, as high as a voice'],
  [590, 'high, and thin'],
  [Infinity, 'higher than that, and hardly there'],
];
const likeNote = (hz: number): number => LIKE.findIndex(([most]) => hz < most);
/** Less than this of a semitone apart, and nobody could tell them apart. */
const SAME_NOTE = 0.5;
/** And with less of it than this there is nothing to hear. */
const TOO_FAINT = 0.12;

/** Which way it is that something else is coming from. They have the rest of the wall in front of them. */
function whereabouts({ along, up }: { readonly along: number; readonly up: number }): string {
  if (Math.abs(up) > Math.abs(along) * 1.2) return up > 0 ? 'further up' : 'lower down';
  return along < 0 ? 'further along' : 'back the way you came';
}

/** What was last said, for what is said next to be about that. */
export interface SaidOfWall {
  hz: number;
}

export function saidOfWall(event: ListeningEvent, { wall, finds }: ListeningState, last: SaidOfWall): Said | null {
  switch (event.kind) {
    case 'leant':
      last.hz = 0;
      return seen('you put your ear to the wall');
    case 'stood':
      return seen('you straighten up');
    case 'heard': {
      const { hz } = wall.gaps[event.gap]!;
      const [now, before, apart] = [likeNote(hz), likeNote(last.hz), 12 * Math.log2(hz / Math.max(1, last.hz))];
      const heard = event.loud > TOO_FAINT;
      const note = !heard
        ? 'nothing out of this one. It wants more wind'
        : last.hz === 0 || now !== before
          ? LIKE[now]![1]
          : Math.abs(apart) < SAME_NOTE
            ? 'the same note'
            : apart > 0
              ? 'a little higher'
              : 'a little lower';
      if (heard) last.hz = hz;
      // Until they have been to see which it is.
      return event.past && finds === 0 ? `${note}. And a whistle, ${whereabouts(event.past)}` : note;
    }
    case 'found':
      last.hz = 0;
      return event.first ? 'this one whistles' : 'there it is';
    case 'stopped':
      if (event.loud < TOO_FAINT) return 'still nothing';
      return event.gap === wall.whistler ? 'it goes up, and up, and stops' : 'it goes up, and stops';
    case 'answered':
      return event.second ? 'and another, from much further off' : 'out on the moor, a curlew answers';
  }
}
