/**
 * Where the other people at a fire are, and what they are up to there.
 *
 * What comes over the wire is where somebody's feet are, which way they are
 * looking and one word for what they are doing. That is enough to follow them by
 * and not enough to draw: somebody who has sat down is in the middle of the log
 * with the radio, somebody at the machine is two metres in front of it, and
 * three people who came by the same trail are in the same place. This is the
 * rest of it. Nothing here draws anything.
 */

import type { ArrivalPath, Posture, Presence } from '@somemore/protocol';
import { angleDelta, bankDistance, footing, isCalling, isReading, terrainHeight, type PlayerState, type RitualState, type Vec3, type WalkableWorld } from '@somemore/sim';
import type { RemotePlayer, Stand } from '../net/roster.js';
import type { Rungs } from '../render/landmarkMaker.js';
import { facingIt, ladderAt } from './ladder.js';
import { LAYOUT, machineToWorld } from './layout.js';
import { CHAIR } from './line.js';
import { poolNamed } from './pools.js';
import { onTheChair, underChair } from './rail.js';
import { overTheSide, placeInTub, sitsIn } from './soak.js';
import { TRAIL_BEARING } from './wood.js';

/* The way in --------------------------------------------------------------- */

/** How far off somebody is when they are first seen, and how near they come before they go to where there is room. */
const FIRST_SEEN_M = 17;
const COMES_TO_M = 2.9;
const PACE = 1.5;
const STEPS = 9;

/**
 * Down the trail, with a light, at a walk.
 *
 * The service makes one up for anybody who does not say. It knows nothing about
 * the campsite, so it brings each of them from a direction of their own, through
 * the trees and over the lake, at a run.
 */
export function downTheTrail(): ArrivalPath {
  const [cos, sin] = [Math.cos(TRAIL_BEARING), Math.sin(TRAIL_BEARING)];
  return {
    waypoints: Array.from({ length: STEPS }, (_, i) => {
      const out = FIRST_SEEN_M + ((COMES_TO_M - FIRST_SEEN_M) * i) / (STEPS - 1);
      const aside = Math.sin(out * 0.6) * 0.24;
      return { x: cos * out - sin * aside, y: 0, z: sin * out + cos * aside };
    }),
    durationMs: Math.round(((FIRST_SEEN_M - COMES_TO_M) / PACE) * 1000),
    style: 'trail',
    sound: 'footsteps',
    flashlight: true,
    silhouetteAtMs: 1_800,
  };
}

/* Room at the fire --------------------------------------------------------- */

/** How far from the fire somebody who has just come is stood, and how much room everybody has. */
const STANDS_OFF_M = 2.4;
const ELBOW_ROOM_M = 0.95;

type Flat = { readonly x: number; readonly z: number };
const apart = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);

const clear = (world: WalkableWorld, { x, z }: Flat): boolean =>
  !world.obstacles.some((thing) => Math.hypot(x - thing.x, z - thing.z) < thing.radius + 0.25) &&
  (world.basin === undefined || bankDistance(world.basin, x, z) > 0.3);

/**
 * The nearest place round the fire to where the trail comes in that nobody is
 * standing in. Everybody who joined used to be put down in the same one.
 */
export function roomAtTheFire(world: WalkableWorld, others: readonly Flat[], from = TRAIL_BEARING): { x: number; z: number } {
  const at = (bearing: number): { x: number; z: number } => ({ x: Math.cos(bearing) * STANDS_OFF_M, z: Math.sin(bearing) * STANDS_OFF_M });
  for (let i = 0; i < 32; i++) {
    const place = at(from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.2);
    if (clear(world, place) && others.every((other) => apart(place, other) >= ELBOW_ROOM_M)) return place;
  }
  return at(from);
}

/* What we say about ourselves ---------------------------------------------- */

/** What we are in the middle of. */
export function activityOf({ stage }: Pick<RitualState, 'stage'>): Presence['activity'] {
  switch (stage) {
    case 'roasting':
      return 'roasting';
    case 'assembling':
      return 'assembling';
    case 'machine':
    case 'reveal':
      return 'machine';
    case 'eating':
      return 'eating';
    default:
      return 'idle';
  }
}

/** How we are holding ourselves, as far as anybody across the fire could tell. */
export function postureOf(ritual: RitualState, player: PlayerState, inspecting: string | null = null): Posture {
  if (sitsIn(ritual, player)) return player.seated ? 'soaking' : 'standing';
  if (ritual.stargazing.posture === 'reclined') return 'lying';
  if (player.seated || isReading(ritual)) return 'seated';
  // Down beside a rock pool, or with an arm in the tub.
  if (poolNamed(ritual, inspecting) !== null || (ritual.soak?.hand && !player.climb)) return 'crouching';
  if (isCalling(ritual)) return 'calling';
  if (ritual.stargazing.binoculars) return 'peering';
  return 'standing';
}

/* Where each of them is ---------------------------------------------------- */

/** The log, which is a metre and nine tenths of one: which way it lies, how high the top of it is, and where on it there is room between the radio and the torch. */
const LOG = { x: LAYOUT.logSeat[0], z: LAYOUT.logSeat[2], along: [0.517, 0.856], top: 0.365, places: [0.05, 0.8, -0.78] } as const;
/** Somebody this near the middle of it who is sitting down is sitting on it. */
const ON_THE_LOG_M = 1.25;
/** And who is lying back is on the ground this far in front of it with their shoulders against it. */
const LEANS_ON_IT_M = 0.4;
/** How high the seat of a kitchen chair is, and the one in the tub. */
const CHAIR_SEAT_M = 0.46;
const TUB_SEAT_M = 0.12;

/** Down the length of somebody on their back: a head, their shoulders, their knees and their feet. */
const LENGTH = [-0.76, -0.35, 0.4, 0.88];
/** Which way somebody lies down there: with their feet to the fire, or as near to that as there is nothing in the way of. */
function liesTo(at: Flat, world: WalkableWorld): number {
  const fire = Math.atan2(-at.z, -at.x);
  for (let i = 0; i < 16; i++) {
    const facing = fire + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
    if (LENGTH.every((along) => clear(world, { x: at.x + Math.cos(facing) * along, z: at.z + Math.sin(facing) * along }))) return facing;
  }
  return fire;
}

/** Up to it, and not where the whole of it can be seen from. */
const AT_THE_MACHINE = machineToWorld([0.3, 0, 0.98]);
const MACHINE_HAND = machineToWorld([0.16, 1.02, 0.44]);
const MACHINE_FACING = Math.atan2(LAYOUT.machine[2] - AT_THE_MACHINE[2], LAYOUT.machine[0] - AT_THE_MACHINE[0]);
/** How far off something can be and still have somebody's hands on it. */
const WITHIN_REACH_M = 1.7;

export interface Whereabouts extends Stand {
  /** Which way they are sitting or standing, where that is not theirs to say. */
  readonly facing: number | null;
  readonly posture: Posture;
  /** How high what they are sitting on is, above nothing, or have their back against. */
  readonly seat: number;
  /** What they have their hands on. */
  readonly busyWith: Readonly<Vec3> | null;
  /** What they are up. */
  readonly ladder: Rungs<Vec3> | null;
  /**
   * They are across from where they think they are, so where they say they are
   * looking is the other way about. Everybody in the tub has their back to the
   * back of it, on their own screen, and is looking at whoever is opposite.
   */
  readonly across: boolean;
}

/** Square across it, and at the ends of it turned a little to the fire. */
const ACROSS_THE_LOG = Math.atan2(-LOG.along[0], LOG.along[1]);
const onTheLog = (along: number): Stand & { facing: number } => {
  const [x, z] = [LOG.x + LOG.along[0] * along, LOG.z + LOG.along[1] * along];
  return { x, z, facing: ACROSS_THE_LOG + angleDelta(ACROSS_THE_LOG, Math.atan2(-z, -x)) * 0.5 };
};
const againstTheLog = (along: number): Stand & { facing: number } => ({
  x: LOG.x + LOG.along[0] * along + Math.cos(ACROSS_THE_LOG) * LEANS_ON_IT_M,
  z: LOG.z + LOG.along[1] * along + Math.sin(ACROSS_THE_LOG) * LEANS_ON_IT_M,
  facing: ACROSS_THE_LOG,
});

/**
 * Where each of these is drawn, and in what way they are there.
 *
 * In the order they are given, and each of them round whoever has been given a
 * place already, so it is always the same one that gives way. `you` are where
 * you are, and `maker` is whose the one being made is, if the fire knows.
 */
export function whereabouts(people: readonly RemotePlayer[], ritual: RitualState, you: PlayerState, world: WalkableWorld, maker: string | null = null, ladders: readonly Rungs<Vec3>[] = []): Map<string, Whereabouts> {
  const places = new Map<string, Whereabouts>();
  const taken: Flat[] = [you.position];
  const logged: number[] = [];
  let soaking = sitsIn(ritual, you) ? 1 : 0;
  const near = ({ x, z }: Flat, thing: Flat, far: number): boolean => Math.hypot(x - thing.x, z - thing.z) < far;
  if (you.seated && near(you.position, LOG, ON_THE_LOG_M)) logged.push(alongLog(you.position));
  const level = (x: number, z: number): number => terrainHeight(x, z, world.seed, world.amplitude, world.basin);
  for (const person of people) {
    const { target, activity } = person;
    // Not everybody says how they are holding themselves, and nobody stands in the middle of a log.
    const said = person.posture ?? (person.phase === 'here' && near(target, LOG, 0.5) ? 'seated' : 'standing');
    const posture = said === 'soaking' && !ritual.soak ? 'seated' : said;
    const ground = level(target.x, target.z);
    let at: Whereabouts = { x: target.x, z: target.z, facing: null, posture, seat: ground, busyWith: null, ladder: null, across: false };
    const down = posture === 'seated' || posture === 'lying';
    const ladder = posture === 'standing' ? ladderAt(ladders, target, ground) : null;
    if (ladder) at = { ...at, ladder, facing: facingIt(ladder) };
    else if (down && near(target, LOG, ON_THE_LOG_M)) {
      const wants = alongLog(target);
      const free = LOG.places.filter((place) => !logged.some((other) => Math.abs(place - other) < 0.5)).sort((a, b) => Math.abs(a - wants) - Math.abs(b - wants));
      const along = free[0] ?? LOG.places[0];
      logged.push(along);
      at = { ...at, ...(posture === 'lying' ? againstTheLog(along) : onTheLog(along)), seat: LOG.top };
    } else if (down && ritual.rail && onTheChair({ ...you, seated: true, position: { ...target } })) {
      at = { ...at, posture: 'seated', x: CHAIR.x, z: CHAIR.z, seat: underChair(level) + CHAIR_SEAT_M };
    } else if (posture === 'soaking' && ritual.soak) at = { ...at, ...placeInTub(ritual.soak, soaking++), seat: ground + TUB_SEAT_M };
    else if (activity === 'machine') at = { ...at, x: AT_THE_MACHINE[0], z: AT_THE_MACHINE[2], facing: MACHINE_FACING, busyWith: { x: MACHINE_HAND[0], y: MACHINE_HAND[1], z: MACHINE_HAND[2] } };
    else if (activity === 'roasting' && (maker === null || maker === person.accountId) && near(target, ritual.marshmallow.position, WITHIN_REACH_M)) at = { ...at, busyWith: ritual.marshmallow.position };
    else if (activity === 'assembling' && near(target, { x: LAYOUT.assemblyTable[0], z: LAYOUT.assemblyTable[2] }, WITHIN_REACH_M)) {
      at = { ...at, busyWith: { x: LAYOUT.assemblyTable[0], y: LAYOUT.assemblyTable[1], z: LAYOUT.assemblyTable[2] } };
    }
    if (at.seat === ground && !ladder) {
      at = { ...at, ...besideThem(at, taken, world) };
      if (posture === 'lying') at = { ...at, facing: liesTo(at, world) };
    }
    taken.push(at);
    places.set(person.accountId, at);
  }
  return places;
}

/**
 * How high somebody's feet are there: on whatever you would be standing on, over
 * the side of the tub on their way into it, and at the far end of the line on
 * what the chair is on, which nobody walks as far as.
 */
export function underThem(world: WalkableWorld, { soak, rail }: Pick<RitualState, 'soak' | 'rail'>, x: number, z: number): number {
  if (rail && Math.hypot(x - CHAIR.x, z - CHAIR.z) < 1.8) return underChair((at, down) => terrainHeight(at, down, world.seed, world.amplitude, world.basin));
  return footing(world, x, z) + (soak ? overTheSide(soak, x, z) : 0);
}

const alongLog = ({ x, z }: Flat): number => (x - LOG.x) * LOG.along[0] + (z - LOG.z) * LOG.along[1];

/** A step to one side of whoever is there already, if there is anybody, and the shortest one that will do. */
function besideThem(at: Flat, taken: readonly Flat[], world: WalkableWorld): Stand {
  const crowded = (place: Flat): boolean => taken.some((other) => apart(place, other) < NEAR_ENOUGH_M);
  if (!crowded(at)) return { x: at.x, z: at.z };
  const away = Math.atan2(at.z, at.x);
  let best: Stand = { x: at.x, z: at.z };
  let least = Infinity;
  for (let i = 0; i < 16; i++) {
    const round = away + Math.PI / 2 + (i * Math.PI) / 8;
    for (const far of [0.4, 0.7, 1]) {
      const place = { x: at.x + Math.cos(round) * far, z: at.z + Math.sin(round) * far };
      if (far >= least || crowded(place) || !clear(world, place)) continue;
      [best, least] = [place, far];
    }
  }
  return best;
}
/** Any nearer than this and two people are in the same coat. */
const NEAR_ENOUGH_M = 0.62;

/* What they are looking at ------------------------------------------------- */

/** How near to where they say they are looking a thing has to be for it to be what they are looking at, radians. */
const NEAR_THE_EYE = 0.38;

/** Which of these somebody here is looking at, if they are looking this way. */
export function lookedAt(from: Readonly<Vec3>, facing: number, things: readonly Readonly<Vec3>[]): Readonly<Vec3> | null {
  let best: Readonly<Vec3> | null = null;
  let least = NEAR_THE_EYE;
  for (const thing of things) {
    if (Math.hypot(thing.x - from.x, thing.z - from.z) < 0.2) continue;
    const off = Math.abs(angleDelta(facing, Math.atan2(thing.z - from.z, thing.x - from.x)));
    if (off < least) [best, least] = [thing, off];
  }
  return best;
}
