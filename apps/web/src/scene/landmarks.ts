/**
 * Where each of the named things stands, and what that means to a model of it.
 *
 * A model is made in metres round its own front. This is what turns "up the
 * trail" and "back from the water" and "how high is the ground here" into
 * that, and what comes of it back into the campsite's own terms: what you walk
 * into, and what you can stand on.
 */

import {
  Rng,
  creekWander,
  mixSeeds,
  shoreSide,
  type Deck,
  type Obstacle,
  type PlacedLandmark,
  type WaterBasin,
} from '@somemore/sim';
import { Made, type Flat, type Spot } from '../render/landmarkMaker.js';
import { layTrack, makeLandmark } from '../render/landmarkModels.js';
import type { Point } from '../render/tubes.js';
import { LAYOUT } from './layout.js';
import { ventsOf } from './undergrowth.js';
import { TRAIL_BEARING } from './wood.js';

/** Which way a thing faces, and where its front is. Enough to hang a frame on. */
type Front = Pick<PlacedLandmark, 'x' | 'z' | 'rotation'>;

export interface LandmarkGround {
  readonly environmentId: string;
  readonly seed: number;
  readonly radius: number;
  readonly basin?: WaterBasin | undefined;
  /** The height of the ground, or of the ground as it is drawn. */
  readonly ground: (x: number, z: number) => number;
  /** What colour the ground is by day, 0xrrggbb. */
  readonly floor?: number | undefined;
  readonly landmarks: readonly PlacedLandmark[];
  /** Only what is in the way of what: for walking about in, not for looking at. */
  readonly planOnly?: boolean;
}

export interface StandingLandmark extends Front {
  readonly id: string;
  /** How high the ground is at its front. */
  readonly y: number;
  readonly made: Made;
}

const WATER_Y = -0.16;
/** The sheet's own sand, which is what a drift of the local ground is painted from. */
const SAND = [176, 166, 150] as const;

/** Out of a landmark's own frame, whose +Z is the way it faces. */
export function outOf({ x, z, rotation }: Front, [lx, lz]: Flat): Flat {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  return [x + lx * sin + lz * cos, z - lx * cos + lz * sin];
}

export function into({ x, z, rotation }: Front, at: { readonly x: number; readonly z: number }): Flat {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  const [dx, dz] = [at.x - x, at.z - z];
  return [dx * sin - dz * cos, dx * cos + dz * sin];
}

function spotOf(front: Front, seed: number, site: LandmarkGround): Spot {
  const { basin, ground } = site;
  const y = ground(front.x, front.z);
  const [tc, ts] = [Math.cos(TRAIL_BEARING), Math.sin(TRAIL_BEARING)];
  const linear = (value: number): number => (value / 255) ** 2.2;
  const floor = site.floor ?? 0x857a66;
  const [bc, bs] = basin ? [Math.cos(basin.bearing), Math.sin(basin.bearing)] : [1, 0];
  const from = front.z * bc - front.x * bs;
  const away = basin ? -shoreSide(basin.bearing, TRAIL_BEARING) : 1;
  const local = (x: number, z: number): Flat => into(front, { x, z });
  return {
    ground: (x, z) => ground(...outOf(front, [x, z])) - y,
    water: WATER_Y - y,
    wideM: basin?.halfWidthM === undefined ? 6 : basin.halfWidthM * 2,
    trail: (out, aside) => local(tc * out - ts * aside, ts * out + tc * aside),
    offTheWay: (x, z) => {
      const [wx, wz] = outOf(front, [x, z]);
      return wx * tc + wz * ts > 0 ? Math.abs(wz * tc - wx * ts) : Infinity;
    },
    shore: (back, along) => {
      const to = from + away * along;
      const out = (basin?.distanceM ?? 0) + (basin?.halfWidthM === undefined ? 0 : creekWander(to)) - back;
      return local(bc * out - bs * to, bs * out + bc * to);
    },
    machine: local(LAYOUT.machine[0], LAYOUT.machine[2]),
    north: ((): Flat => {
      const [ox, oz] = local(front.x, front.z - 1);
      return [ox, oz];
    })(),
    floor: [16, 8, 0].map((shift, i) => linear((floor >> shift) & 255) / linear(SAND[i]!)) as unknown as Point,
    vents: ventsOf(site).map((vent) => into(front, vent)),
    rng: new Rng(mixSeeds(site.seed, seed)),
    ...(site.planOnly ? { planOnly: true } : {}),
  };
}

/** Every named thing here that is made and not grown, and the line at Copperline. */
export function standLandmarks(site: LandmarkGround): StandingLandmark[] {
  const standing: StandingLandmark[] = [];
  for (const landmark of site.landmarks) {
    const made = makeLandmark(site.environmentId, landmark.id, spotOf(landmark, landmark.seed, site));
    if (made) standing.push({ id: landmark.id, x: landmark.x, z: landmark.z, rotation: landmark.rotation, y: site.ground(landmark.x, landmark.z), made });
  }
  if (site.environmentId === 'copperline_halt') {
    const front = { x: 0, z: 0, rotation: TRAIL_BEARING };
    const made = new Made(spotOf(front, 0x7ac, site));
    layTrack(made);
    standing.push({ ...front, id: 'the-line', y: site.ground(0, 0), made });
  }
  return standing;
}

/** What you walk into, in the campsite's terms. */
export function landmarksInTheWay(standing: readonly StandingLandmark[]): Obstacle[] {
  return standing.flatMap((one) =>
    one.made.stops.map((stop, i) => {
      const [x, z] = outOf(one, [stop.x, stop.z]);
      return { id: `${one.id}:${i}`, x, z, radius: stop.radius };
    }),
  );
}

/**
 * Where none of the wood, the rocks or the fallen trees may go: in anything you
 * walk into or stand on, and on the line, the bed of the wash and the like.
 */
export function landmarksKeepClear(standing: readonly StandingLandmark[]): { x: number; z: number; radius: number }[] {
  return standing.flatMap((one) => {
    const rounds = [...one.made.stops, ...one.made.clears];
    for (const { from, to, wide } of one.made.treads) {
      const long = Math.hypot(to[0] - from[0], to[2] - from[2]);
      const every = Math.max(1, Math.ceil(long / wide));
      for (let i = 0; i <= every; i++) rounds.push({ x: from[0] + ((to[0] - from[0]) * i) / every, z: from[2] + ((to[2] - from[2]) * i) / every, radius: wide / 2 });
    }
    return rounds.map((round) => {
      const [x, z] = outOf(one, [round.x, round.z]);
      return { x, z, radius: round.radius };
    });
  });
}

/** And what you can stand on. */
export function landmarksUnderfoot(standing: readonly StandingLandmark[]): Deck[] {
  return standing.flatMap((one) =>
    one.made.treads.map(({ from, to, wide, round }): Deck => {
      const [ax, az] = outOf(one, [from[0], from[2]]);
      const [bx, bz] = outOf(one, [to[0], to[2]]);
      const long = Math.hypot(bx - ax, bz - az);
      return {
        x: (ax + bx) / 2,
        z: (az + bz) / 2,
        bearing: Math.atan2(bz - az, bx - ax),
        halfLong: long / 2,
        halfWide: wide / 2,
        y: one.y + (from[1] + to[1]) / 2,
        ...(Math.abs(to[1] - from[1]) > 1e-6 ? { rise: (to[1] - from[1]) / long } : {}),
        ...(round === undefined ? {} : { round }),
      };
    }),
  );
}
