/**
 * Getting into the box at Ashfall, and a hand in it from beside: where a body
 * goes, where a head goes, what is behind a place on the glass, and what is
 * said about any of it.
 */

import {
  LOCOMOTION,
  TUB,
  canGetIn,
  clamp,
  fromTheTub,
  inTheTub,
  intoFrame,
  vec3,
  warmthOf,
  waterAt,
  type PlayerState,
  type RitualState,
  type SoakEvent,
  type SoakState,
  type Vec3,
  type Warmth,
} from '@somemore/sim';
import { seen, type Said } from './said.js';

/** What the box is called among the things there are to reach for, at the one campsite that has one. */
export const tubId = (ritual: Pick<RitualState, 'soak' | 'options'>): string | null => (ritual.soak ? ritual.options.world.soak!.at : null);

/** Near enough to it to have a hand in it, or on the chain, or a leg over the side. */
export const BESIDE_IT_M = 1.3;
/** And as near as they go to it, to do any of that. */
const STANDS_OFF_M = 0.5;
/** How far off a shoulder a hand goes, sitting in it and leaning into it. */
const REACH_M = { within: 0.78, beside: 1.02 };

export const sitsIn = (ritual: Pick<RitualState, 'soak' | 'options'>, player: PlayerState): boolean => player.climb !== null && player.climb.seat === tubId(ritual);

/** Whether there is anything they can do to it from where they are. */
export const canReachTub = (soak: SoakState, player: PlayerState): boolean =>
  player.climb ? !player.climb.out && player.seated : fromTheTub(soak, player.position) < BESIDE_IT_M;

/** The middle of the long side of it that is to the fire, which is where it is got into from. */
export const frontOfTub = (soak: SoakState): { x: number; z: number } => inTheTub(soak, 0, TUB.deepM / 2);

/** Where they are, in its own frame, and the nearest of the outside of it to that. */
function outsideOf(soak: SoakState, { position }: PlayerState): { x: number; z: number; ex: number; ez: number; far: number } {
  const middle = inTheTub(soak, 0, 0);
  const { x, z } = intoFrame(soak.rotation, position.x - middle.x, position.z - middle.z);
  const [ex, ez] = [clamp(x, -TUB.wideM / 2, TUB.wideM / 2), clamp(z, -TUB.deepM / 2, TUB.deepM / 2)];
  return { x, z, ex, ez, far: Math.hypot(ex - x, ez - z) || 1 };
}

/** Where somebody goes who wants something of it: up to that side, at whichever part of it is nearest them. */
export const besideTub = (soak: SoakState, player: PlayerState): { x: number; z: number } =>
  inTheTub(soak, clamp(outsideOf(soak, player).x, -0.5, 0.5), TUB.deepM / 2 + STANDS_OFF_M);

/** And where they lean on it from, whichever side of it they are on. */
export function upToTub(soak: SoakState, player: PlayerState): { x: number; z: number } {
  const { x, z, ex, ez, far } = outsideOf(soak, player);
  return inTheTub(soak, ex + ((x - ex) / far) * STANDS_OFF_M, ez + ((z - ez) / far) * STANDS_OFF_M);
}

/** Where they have to be standing for their eyes to be where they are sitting. `groundY` is the ground at the front of it. */
export function seatInTub(soak: SoakState, groundY: number): Vec3 {
  const { x, z } = inTheTub(soak, TUB.seat.x, TUB.seat.z);
  return vec3(x, groundY + TUB.seat.eyeM - LOCOMOTION.eyeHeight * LOCOMOTION.seatedStance, z);
}

/** Where there is room in it: with their back to the back of it, and across from that, on either side of those feet. */
const PLACES = [
  { x: TUB.seat.x, z: TUB.seat.z, across: false },
  { x: -0.42, z: 0.37, across: true },
  { x: 0.58, z: 0.37, across: true },
] as const;
/** The nth of those, and which way somebody who has sat down in it faces. */
export function placeInTub(soak: SoakState, n: number): { x: number; z: number; facing: number; across: boolean } {
  const { x, z, across } = PLACES[Math.min(n, PLACES.length - 1)]!;
  const [at, ahead] = [inTheTub(soak, x, z), inTheTub(soak, x, z + (across ? -1 : 1))];
  return { ...at, facing: Math.atan2(ahead.z - at.z, ahead.x - at.x), across };
}

/** How much higher their feet are on the way over the side of it, which is the only way in. */
export function overTheSide(soak: SoakState, x: number, z: number): number {
  const middle = inTheTub(soak, 0, 0);
  const at = intoFrame(soak.rotation, x - middle.x, z - middle.z);
  const past = at.z - TUB.deepM / 2;
  return Math.abs(at.x) > TUB.wideM / 2 ? 0 : TUB.highM * clamp(1 - Math.abs(past) / (past > 0 ? 0.42 : 0.19), 0, 1);
}

/** Where the head goes to put a hand in from beside it: over the edge a little, and down. */
export function headOverTub(player: PlayerState, soak: SoakState): Vec3 {
  // To whichever part of the edge is nearest, and as far past where they stand as a waist bends.
  const { x, z, ex, ez, far } = outsideOf(soak, player);
  const on = inTheTub(soak, x + ((ex - x) / far) * LEANS_M.out, z + ((ez - z) / far) * LEANS_M.out);
  return vec3(on.x, player.position.y + LOCOMOTION.eyeHeight - LEANS_M.down, on.z);
}
const LEANS_M = { out: 0.3, down: 0.3 };

/**
 * Where on the top of the water somebody is looking along this line, as far as
 * an arm goes. Null for somewhere that is not the water, unless nobody aimed:
 * then it is the nearest place to that.
 */
export function seenInTub(soak: SoakState, player: PlayerState, groundY: number, from: Vec3, along: Vec3, aimed = true): { x: number; z: number } | null {
  const down = (groundY + waterAt(soak.level) - from.y) / along.y;
  const met = along.y < -0.04 && down > 0;
  if (!met && aimed) return null;
  const flat = Math.hypot(along.x, along.z) || 1;
  // Looking out over it, it is in front of them.
  const far = met ? down * flat : 0.55;
  const at = { x: from.x + (along.x / flat) * far, z: from.z + (along.z / flat) * far };
  const [dx, dz] = [at.x - player.position.x, at.z - player.position.z];
  const k = Math.min(1, REACH_M[player.climb ? 'within' : 'beside'] / Math.max(1e-6, Math.hypot(dx, dz)));
  return { x: player.position.x + dx * k, z: player.position.z + dz * k };
}

/** From there, going that way, how far it is to the side of the box, or null from outside it. */
export function toTheSide(soak: SoakState, x: number, z: number, ax: number, az: number): number | null {
  const middle = inTheTub(soak, 0, 0);
  const at = intoFrame(soak.rotation, x - middle.x, z - middle.z);
  const way = intoFrame(soak.rotation, ax, az);
  const [w, d] = [TUB.wideM / 2, TUB.deepM / 2];
  if (Math.abs(at.x) > w || Math.abs(at.z) > d) return null;
  const out = (from: number, by: number, half: number): number => (Math.abs(by) < 1e-6 ? Infinity : ((by > 0 ? half : -half) - from) / by);
  return Math.min(out(at.x, way.x, w), out(at.z, way.z, d));
}

/** From there in the water, how far it is to the nearest of the boards. */
export function roomInTub(soak: SoakState, x: number, z: number): number {
  const middle = inTheTub(soak, 0, 0);
  const at = intoFrame(soak.rotation, x - middle.x, z - middle.z);
  return Math.max(0.03, Math.min(TUB.wideM / 2 - Math.abs(at.x), TUB.deepM / 2 - Math.abs(at.z)) - TUB.sideM);
}

/** What a hand finds, from beside it. */
const FEELS: Readonly<Record<Warmth | 'empty', string>> = {
  'too hot': 'too hot to keep a hand in',
  hot: 'hot, and only just bearable',
  right: 'just right',
  warm: 'warm, and it could be warmer',
  lukewarm: 'no warmer than your hand',
  empty: 'wet boards',
};

const SITS: Readonly<Record<Warmth, Said>> = {
  'too hot': '',
  hot: 'you go in by inches',
  right: seen('you sit down in it up to the shoulders'),
  warm: seen('you sit down in it up to the shoulders'),
  lukewarm: 'not very warm, and too cold to get out of again',
};

const TURNS: Readonly<Record<Warmth, string>> = {
  'too hot': '',
  hot: 'it is getting hotter',
  right: 'and now it is just right',
  warm: 'it is getting warmer',
  lukewarm: 'it is going cold',
};

/** Why not, for somebody who would like to get in. Null for nothing in the way of it. */
export function whyNotGetIn({ level, waterC }: Pick<SoakState, 'level' | 'waterC'>): string | null {
  if (canGetIn({ level, waterC })) return null;
  return warmthOf(waterC) === 'too hot' && level > 0.5 ? 'too hot to get into. A few minutes, or new water' : 'there is not enough in it yet';
}

/** What is said about something that has happened to it, if anything is. The rest can be seen or heard. */
export function saidOfSoak(event: SoakEvent, soak: SoakState): Said | null {
  switch (event.kind) {
    case 'felt':
      return FEELS[event.as];
    case 'got in':
      return SITS[warmthOf(soak.waterC)];
    case 'got out':
      return seen('you stand up out of it, and the cold is waiting');
    case 'unplugged':
      return seen('the plug comes up on its chain');
    case 'plugged':
      return seen('the plug goes back in');
    case 'bared':
      return seen('it goes down past your knees, and the cold comes in');
    case 'empty':
      return seen('the last of it goes');
    case 'full':
      return seen('full, and going over the end again');
    // Nobody knows that who is not in it.
    case 'turned':
      return soak.within ? TURNS[event.to] : null;
    case 'soaked':
      return 'your fingers have gone soft';
    default:
      return null;
  }
}
