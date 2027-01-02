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
  WATER_Y,
  creekWander,
  deckHeight,
  inSpate,
  mixSeeds,
  shoreSide,
  type Deck,
  type Heap,
  type Indoors,
  type Obstacle,
  type PlacedLandmark,
  type WaterBasin,
} from '@somemore/sim';
import * as THREE from 'three';
import { drawnTerrainHeight, type TerrainGrid } from '../render/geometry.js';
import { Made, type DriftOf, type Flat, type Round, type Spot } from '../render/landmarkMaker.js';
import { makeLandmark } from '../render/landmarkModels.js';
import { layFurther, layGantry, layGrove, layTrack } from '../render/line.js';
import { LAYOUT } from './layout.js';
import { GANTRY, HALT, levelOf } from './line.js';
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
  readonly landmarks: readonly PlacedLandmark[];
  /** What was here once, for good, on an evening before this one. */
  readonly leftHere: readonly { readonly secretId: string }[];
  /** Every tree there is, for somewhere that can be looked back at from far enough off. */
  readonly trees?: readonly { readonly x: number; readonly y: number; readonly z: number; readonly tallM: number; readonly crownM: number; readonly tone: number }[] | undefined;
  /** Only what is in the way of what: for walking about in, not for looking at. */
  readonly planOnly?: boolean;
}

/** The ground as it is drawn, for them to stand on; and as it was, if some of it has been dug out. */
export const asDrawn = (grid: TerrainGrid): Pick<LandmarkGround, 'ground' | 'level'> => ({
  ground: (x, z) => drawnTerrainHeight(x, z, grid),
  ...(grid.dug ? { level: levelOf(grid) } : {}),
});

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


/** Out of a landmark's own frame, whose +Z is the way it faces. */
/** From what was built at its own front to where that is at this campsite. */
export const frameOf = ({ x, y, z, rotation }: StandingLandmark): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(Math.PI / 2 - rotation).setPosition(x, y, z);

export function outOf({ x, z, rotation }: Front, [lx, lz]: Flat): Flat {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  return [x + lx * sin + lz * cos, z - lx * cos + lz * sin];
}

export function into({ x, z, rotation }: Front, at: { readonly x: number; readonly z: number }): Flat {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  const [dx, dz] = [at.x - x, at.z - z];
  return [dx * sin - dz * cos, dx * cos + dz * sin];
}

function spotOf(front: Front & { readonly covered?: boolean; readonly waterLevel?: number }, seed: number, site: LandmarkGround): Spot {
  const { basin, ground, level } = site;
  const y = ground(front.x, front.z);
  const [tc, ts] = [Math.cos(TRAIL_BEARING), Math.sin(TRAIL_BEARING)];
  const [bc, bs] = basin ? [Math.cos(basin.bearing), Math.sin(basin.bearing)] : [1, 0];
  const from = front.z * bc - front.x * bs;
  const away = basin ? -shoreSide(basin.bearing, TRAIL_BEARING) : 1;
  const local = (x: number, z: number): Flat => into(front, { x, z });
  return {
    ground: (x, z) => ground(...outOf(front, [x, z])) - y,
    ...(level ? { level: (x: number, z: number) => level(...outOf(front, [x, z])) - y } : {}),
    water: WATER_Y - y,
    wideM: basin?.halfWidthM === undefined ? 6 : basin.halfWidthM * 2,
    widestM: basin?.halfWidthM === undefined ? 6 : inSpate(basin).halfWidthM! * 2,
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
    vents: ventsOf(site).map((vent) => into(front, vent)),
    rng: new Rng(mixSeeds(site.seed, seed)),
    ...(front.covered ? { covered: true } : {}),
    tonight: front.waterLevel ?? 0.5,
    left: (id) => site.leftHere.some(({ secretId }) => secretId === id),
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

/** What there is of the floor in any of them, in the campsite's terms. */
export interface Drift {
  readonly id: string;
  /** As the rest of the floor lies, or with the wind's ripples on it, or the snow there is left. */
  readonly of: DriftOf;
  /** Whether that is all there is of it, so that this is what somebody taps. */
  readonly alone: boolean;
  readonly heaps: readonly Heap[];
}

const heapsOf = (one: StandingLandmark, which: (drift: Made['drifts'][number]) => boolean = () => true): Heap[] =>
  one.made.drifts.filter(which).map(({ heap }) =>
    heap.map((row) =>
      row.map(([x, y, z]) => {
        const [ox, oz] = outOf(one, [x, z]);
        return [ox, one.y + y, oz] as const;
      }),
    ),
  );

/** One for each of them that has any, and one for each sort that it has. */
export function landmarksDrifts(standing: readonly StandingLandmark[]): Drift[] {
  return standing.flatMap((one) =>
    (['ground', 'blown', 'snow'] as const).flatMap((of) => {
      const heaps = heapsOf(one, (drift) => drift.of === of);
      return heaps.length > 0 ? [{ id: one.id, of, alone: one.made.empty, heaps }] : [];
    }),
  );
}

/** A heap is stood on wherever it is higher than the ground. */
function deckOf(heap: Heap, of: 'earth' | 'snow' = 'earth'): Deck {
  const all = heap.flat();
  const [west, east] = [Math.min(...all.map(([x]) => x)), Math.max(...all.map(([x]) => x))];
  const [north, south] = [Math.min(...all.map(([, , z]) => z)), Math.max(...all.map(([, , z]) => z))];
  return { x: (west + east) / 2, z: (north + south) / 2, bearing: 0, halfLong: (east - west) / 2, halfWide: (south - north) / 2, y: Math.max(...all.map(([, y]) => y)), heap, of };
}

/** What there is of them with a roof on. */
export function landmarksIndoors(standing: readonly StandingLandmark[]): Indoors[] {
  return standing.flatMap((one) =>
    one.made.rooms.map(({ at, across, wide, deep, top, of }) => {
      const [[x, z], [ax, az]] = [outOf(one, at), outOf(one, [at[0] + across[0], at[1] + across[1]])];
      return { x, z, bearing: Math.atan2(az - z, ax - x), halfWide: wide / 2, halfDeep: deep / 2, top: one.y + top, of };
    }),
  );
}

/** How high the water here once came, if there is anything that says so: as high up in the world as that. */
export function highWaterBy(standing: readonly StandingLandmark[]): number | null {
  const [one] = standing.filter(({ made }) => made.highWater !== null);
  return one ? one.y + one.made.highWater! : null;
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
  treads.flatMap(({ from, to, wide }) => {
    const long = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const every = Math.max(1, Math.ceil((long * 2) / wide));
    return Array.from({ length: every + 1 }, (_, i) => ({
      x: from[0] + ((to[0] - from[0]) * i) / every,
      z: from[2] + ((to[2] - from[2]) * i) / every,
      radius: wide * 0.56,
    }));
  });

/** And all of a heap that has been there for long enough to have something growing on it. */
const heapRounds = ({ drifts }: Made): Round[] =>
  drifts.filter(({ grown }) => grown).flatMap(({ heap }) =>
    heap.slice(1).flatMap((row, j) =>
      row.slice(1).map((c, k) => {
        const a = heap[j]![k]!;
        return { x: (a[0] + c[0]) / 2, z: (a[2] + c[2]) / 2, radius: Math.hypot(a[0] - c[0], a[2] - c[2]) / 2 };
      }),
    ),
  );

/** All of what there is to walk into and to stand on. */
const landmarksFill = (standing: readonly StandingLandmark[]): Round[] => roundsOf(standing, (made) => [...made.stops, ...deckRounds(made)]);

/**
 * Where nothing at all may grow: in anything you walk into, up through the
 * boards and the concrete, and where somebody comes and goes. On the peat and the
 * dunes it may, on top of them: see `earthOver`.
 */
export function landmarksCover(standing: readonly StandingLandmark[]): Round[] {
  return [...landmarksFill(standing).filter((round) => !round.grown), ...roundsOf(standing, ({ clears }) => clears.filter(({ bare }) => bare))];
}

/** The ground, and over it whatever there is of it in the landmarks that anything grows on. */
export function earthOver(standing: readonly StandingLandmark[], ground: (x: number, z: number) => number): (x: number, z: number) => number {
  const heaps = standing.flatMap((one) => heapsOf(one, ({ grown }) => grown)).map((heap) => deckOf(heap));
  if (heaps.length === 0) return ground;
  return (x, z) => heaps.reduce((high, heap) => Math.max(high, deckHeight(heap, x, z) ?? high), ground(x, z));
}

/**
 * Where none of the wood, the rocks or the fallen trees may go: any of that,
 * and on the line, the bed of the wash and the like.
 */
export function landmarksKeepClear(standing: readonly StandingLandmark[]): Round[] {
  return [...landmarksFill(standing), ...roundsOf(standing, (made) => [...made.clears, ...heapRounds(made)])];
}

/** And what you can stand on. */
export function landmarksUnderfoot(standing: readonly StandingLandmark[]): Deck[] {
  return standing.flatMap((one) => [
    ...one.made.treads.map(({ from, to, wide, round, boards, creaks }): Deck => {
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
        ...(boards ? { of: 'boards' as const } : {}),
        ...(creaks ? { creaks } : {}),
      };
    }),
    ...heapsOf(one, ({ of }) => of !== 'snow').map((heap) => deckOf(heap)),
    ...heapsOf(one, ({ of }) => of === 'snow').map((heap) => deckOf(heap, 'snow')),
  ]);
}
