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
import { Made, type Flat, type Round, type Spot } from '../render/landmarkMaker.js';
import { makeLandmark } from '../render/landmarkModels.js';
import { layFurther, layGantry, layGrove, layTrack } from '../render/line.js';
import type { Point } from '../render/tubes.js';
import { LAYOUT } from './layout.js';
import { GANTRY, HALT } from './line.js';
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
  /** And as it was, where some of it has been dug out since. */
  readonly level?: ((x: number, z: number) => number) | undefined;
  /** What colour the ground is by day, 0xrrggbb. */
  readonly floor?: number | undefined;
  readonly landmarks: readonly PlacedLandmark[];
  /** Every tree there is, for somewhere that can be looked back at from far enough off. */
  readonly trees?: readonly { readonly x: number; readonly y: number; readonly z: number; readonly tallM: number; readonly crownM: number; readonly tone: number }[] | undefined;
  /** Only what is in the way of what: for walking about in, not for looking at. */
  readonly planOnly?: boolean;
}

export interface StandingLandmark extends Front {
  readonly id: string;
  /** How high the ground is at its front. */
  readonly y: number;
  readonly made: Made;
  /**
   * Seen from further off than anything is drawn: from any further than this,
   * metres, it is brought in to here, and made that much smaller, which from
   * where somebody is standing is no change at all. Past `bars` there is
   * nothing to see of it but lines, and before `past` there is none of it,
   * because what it is a picture of is there.
   */
  readonly far?: { readonly from: number; readonly bars?: number; readonly past?: number };
  /** Laid in lengths of three and four metres, which is a long way from one corner of something to the next. */
  readonly long?: boolean;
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

function spotOf(front: Front & { readonly covered?: boolean }, seed: number, site: LandmarkGround): Spot {
  const { basin, ground, level } = site;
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
    ...(level ? { level: (x: number, z: number) => level(...outOf(front, [x, z])) - y } : {}),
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
    ...(front.covered ? { covered: true } : {}),
    ...(site.planOnly ? { planOnly: true } : {}),
  };
}

/** The line at Copperline, in the three pieces that it is laid in: by the platform, on out from there, and back the other way. */
const THE_LINE = [['the-line', layTrack], ['the-line-out', layFurther(1)], ['the-line-back', layFurther(-1)]] as const;

/** Every named thing here that is made and not grown, and the line at Copperline. */
export function standLandmarks(site: LandmarkGround): StandingLandmark[] {
  const standing: StandingLandmark[] = [];
  for (const landmark of site.landmarks) {
    const made = makeLandmark(site.environmentId, landmark.id, spotOf(landmark, landmark.seed, site));
    if (made) standing.push({ id: landmark.id, x: landmark.x, z: landmark.z, rotation: landmark.rotation, y: site.ground(landmark.x, landmark.z), made });
  }
  if (site.environmentId === HALT) {
    const front = { x: 0, z: 0, rotation: TRAIL_BEARING };
    for (const [id, lay] of THE_LINE) {
      const made = new Made(spotOf(front, 0x7ac, site));
      lay(made);
      standing.push({ ...front, id, y: site.ground(0, 0), made, long: true });
    }
    const made = new Made({ ...spotOf(GANTRY, 0x6a7, site), ground: () => 0 });
    layGantry(made);
    standing.push({ ...GANTRY, made, far: { from: 150, bars: 85 } });
    if (site.trees) {
      const grove = new Made(spotOf(front, 0x9e0, site));
      layGrove(site.trees.map(({ x, y, z, ...tree }) => ({ ...tree, at: into(front, { x, z }), foot: y - site.ground(0, 0) })))(grove);
      standing.push({ ...front, id: 'the-grove', y: site.ground(0, 0), made: grove, far: { from: 150, past: 190 } });
    }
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

const roundsOf = (standing: readonly StandingLandmark[], of: (made: Made) => readonly Round[]): Round[] =>
  standing.flatMap((one) =>
    of(one.made).map((round) => {
      const [x, z] = outOf(one, [round.x, round.z]);
      return { ...round, x, z };
    }),
  );

/** All of what you can stand on, in rounds: close enough together to have its edges in as well. */
const deckRounds = ({ treads }: Made): Round[] =>
  treads.flatMap(({ from, to, wide, earth }) => {
    const long = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const every = Math.max(1, Math.ceil((long * 2) / wide));
    return Array.from({ length: every + 1 }, (_, i) => ({
      x: from[0] + ((to[0] - from[0]) * i) / every,
      z: from[2] + ((to[2] - from[2]) * i) / every,
      radius: wide * 0.56,
      ...(earth ? { earth } : {}),
    }));
  });

/** All of what there is to walk into and to stand on. */
const landmarksFill = (standing: readonly StandingLandmark[]): Round[] => roundsOf(standing, (made) => [...made.stops, ...deckRounds(made)]);

/**
 * Where nothing at all may grow: in anything you walk into, and up through the
 * boards and the concrete. On the peat and the dunes it may, on top of them:
 * see `earthOver`.
 */
export function landmarksCover(standing: readonly StandingLandmark[]): Round[] {
  return landmarksFill(standing).filter((round) => !round.earth);
}

/** The ground, and over it whatever earth there is in the landmarks. */
export function earthOver(standing: readonly StandingLandmark[], ground: (x: number, z: number) => number): (x: number, z: number) => number {
  const heaps = standing
    .filter((one) => one.made.earthTop.length > 0)
    .map((one) => ({ one, top: one.made.earthTop, reach: Math.max(...one.made.earthTop.map(([x, , z]) => Math.hypot(x, z))) }));
  if (heaps.length === 0) return ground;
  return (x, z) => {
    let high = ground(x, z);
    for (const { one, top, reach } of heaps) {
      if (Math.hypot(x - one.x, z - one.z) > reach) continue;
      const [px, pz] = into(one, { x, z });
      for (let t = 0; t < top.length; t += 3) {
        const [a, b, c] = [top[t]!, top[t + 1]!, top[t + 2]!];
        const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (Math.abs(area) < 1e-6) continue;
        const v = ((px - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (pz - a[2])) / area;
        const w = ((b[0] - a[0]) * (pz - a[2]) - (px - a[0]) * (b[2] - a[2])) / area;
        if (v >= 0 && w >= 0 && v + w <= 1) high = Math.max(high, one.y + a[1] + (b[1] - a[1]) * v + (c[1] - a[1]) * w);
      }
    }
    return high;
  };
}

/**
 * Where none of the wood, the rocks or the fallen trees may go: any of that,
 * and on the line, the bed of the wash and the like.
 */
export function landmarksKeepClear(standing: readonly StandingLandmark[]): Round[] {
  return [...landmarksFill(standing), ...roundsOf(standing, (made) => made.clears)];
}

/** And what you can stand on. */
export function landmarksUnderfoot(standing: readonly StandingLandmark[]): Deck[] {
  return standing.flatMap((one) =>
    one.made.treads.map(({ from, to, wide, round, earth, boards }): Deck => {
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
        ...(earth ? { of: 'earth' as const } : boards ? { of: 'boards' as const } : {}),
      };
    }),
  );
}
