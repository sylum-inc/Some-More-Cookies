/**
 * Sitting down with the fire behind them, to see what it makes of their hands.
 *
 * Where they go for it, where their head is when they are there, and what is
 * said. What their hands are being is the simulation's, and what that throws is
 * `render/puppets.ts`.
 */

import {
  angleDelta,
  clamp01,
  LOCOMOTION,
  smoothstep,
  vec3,
  whyNoShadows,
  type PlayerState,
  type Puppet,
  type RitualState,
  type ShadowPlayEvent,
  type ShadowPlayState,
  type Vec3,
} from '@somemore/sim';
import { SHADOW_FOV } from './framing.js';
import type { Hold } from './hold.js';

/** Just clear of the stones, on the side of the fire that it is all thrown from. */
const SEAT_M = 1.02;
/** How high their eyes are from there. The same as anybody who is down at a fire. */
const EYE_M = LOCOMOTION.eyeHeight * 0.55;
/** How far down they look, on a wide picture and on an upright one: the horizon is a quarter of the way down it, or a third. */
const LOOKS_DOWN = [0.245, 0.27] as const;
/** So far from it, and they are not sitting there any more. */
const LEFT_IT_M = 0.75;

export const seatFor = ({ toward }: ShadowPlayState): { x: number; z: number } => ({ x: Math.cos(toward) * SEAT_M, z: Math.sin(toward) * SEAT_M });

/**
 * The rock that it is all thrown across, which is bare rock and has nothing
 * growing on it. As wide at every distance as a shadow is by there.
 */
export const bareRockBefore = ({ toward }: ShadowPlayState): { x: number; z: number; radius: number }[] =>
  [2.6, 4.2, 6.4, 8.4].map((out) => ({ x: Math.cos(toward) * out, z: Math.sin(toward) * out, radius: 0.7 + out * 0.2 }));

const awayFrom = (play: ShadowPlayState, { position }: PlayerState): number => {
  const { x, z } = seatFor(play);
  return Math.hypot(x - position.x, z - position.z);
};

/** Where their head goes, given how high the ground is there. */
export function headBefore(play: ShadowPlayState, groundY: number, into: Vec3 = vec3()): Vec3 {
  const { x, z } = seatFor(play);
  return Object.assign(into, { x, y: groundY + EYE_M, z });
}

/** What they turn to look at from there, which is a long way off. */
export function lookBefore(play: ShadowPlayState, eyeY: number, aspect: number): [number, number, number] {
  const far = 12;
  return [Math.cos(play.toward) * far, eyeY - Math.tan(LOOKS_DOWN[aspect < 1 ? 1 : 0]) * (far - SEAT_M), Math.sin(play.toward) * far];
}

/** 0..1 how nearly they have sat down there and turned round. */
export function settledAt(play: ShadowPlayState, player: PlayerState): number {
  if (play.being === null) return 0;
  const turn = Math.abs(angleDelta(player.facing, play.toward));
  return (1 - smoothstep(0.35, 0.8, awayFrom(play, player))) * (1 - smoothstep(0.25, 0.7, turn));
}

/** Whether they have got up and gone, and not only not got there yet. */
export const hasLeftShadows = (play: ShadowPlayState, player: PlayerState): boolean => player.moveTarget === null && awayFrom(play, player) > LEFT_IT_M;

/** How far to either side of the middle there is of each of them, metres. One of them is two hands. */
const HALF_ACROSS: Readonly<Record<Puppet, number>> = { hand: 0.1, coyote: 0.14, hare: 0.11, bird: 0.18 };
/** How much of a wide picture is to the left of the buttons, from the middle of it. */
const CLEAR = 0.76;

/**
 * Where the hand itself is, from the eye.
 *
 * At the end of an arm, low and to one side, so that there is all of the ground
 * to see. An upright picture has no side, and there it is only low.
 */
export function heldBefore({ being, across, up }: ShadowPlayState, fov: number, aspect: number): Hold {
  // Lifted, it is held out as well, as anybody would.
  const reach = 0.6 + Math.max(0, up) * 0.9;
  const half = reach * Math.tan((fov * Math.PI) / 360);
  const across_ = HALF_ACROSS[being ?? 'hand'];
  const room = half * aspect - across_;
  return {
    reach,
    below: Math.min(0.2, half * 0.72) + (aspect < 1 ? 0.1 : 0) - up * 0.6,
    aside: Math.max(-room, Math.min(room, Math.max(0.01, half * aspect * CLEAR - across_) + across * 0.5)),
  };
}

/** How far that many pixels of a drag take them: as far as what is under the finger goes. */
export function draggedBy(px: number, tall: number, aspect: number): number {
  return (px / tall) * 2 * Math.tan((SHADOW_FOV[aspect < 1 ? 1 : 0] * Math.PI) / 360);
}

/** What to do with them, a thing at a time, and then nothing: they are looking. Null if it is not them that wants saying anything about. */
export function hintAtShadows(ritual: RitualState, keys: boolean, onFoot: boolean): string | null {
  const { shadowPlay: play, shadowPlayEvents } = ritual;
  if (!play) return null;
  if (play.being !== null) {
    if (play.made.length < 2) return keys ? 'H makes it something else. The arrows move it.' : 'Tap it to make it something else. Slide to move it.';
    if (!shadowPlayEvents.some(({ kind }) => kind === 'worked')) return keys ? 'Hold H, and it moves.' : 'Hold the button down, and it moves.';
    return '';
  }
  // They know how to walk by then, and nobody is told a second time.
  if (!onFoot || play.made.length > 0) return null;
  const why = whyNoShadows(ritual);
  if (why === 'flame') return 'With some flame on it, the fire would throw a shadow right across the rock.';
  if (why !== null) return null;
  return keys ? 'H puts a hand up to the fire, to see what it throws on the rock.' : 'Put a hand up to the fire, and see what it throws on the rock.';
}

const NAMED: Readonly<Record<Puppet, string>> = { hand: 'a hand, right across the rock', coyote: 'a coyote', hare: 'a hare', bird: 'both hands, and a bird' };

export function saidOfShadows(event: ShadowPlayEvent): string | null {
  switch (event.kind) {
    case 'became':
      return NAMED[event.who];
    case 'dark':
      return 'there is not the light left to make one with';
    case 'down':
      return 'you put your hands down';
    case 'answered':
      return 'ridges away, one of them takes it up. Then there are six';
    case 'hid':
      return 'something small drums its feet. The cricket has stopped';
    default:
      return null;
  }
}

/** 0..1 of the way up from out of sight, and what a hand on the way there is short of. */
export const risen = (up: number): number => 1 - (1 - clamp01(up)) ** 2;
