/**
 * The named things that make a campsite that campsite (spec §5.4).
 *
 * Every environment lists three or four landmarks and describes each one
 * exactly: site post 11 with its violet laminated card, an olive-drab bear box
 * dented on the top left, a dead pine caught in the crotch of a living one at
 * fifteen degrees, three flat stones across the narrow point with the middle
 * one wobbling. Until this existed none of them was anywhere. Twelve campsites
 * written as distinct places and rendered as one clearing with a machine in it.
 *
 * The catalogue says what they are, and where only as far as that is part of
 * what they are: a bridge is over the creek and a line of stakes goes back the
 * way you came. Where the creek is, is a property of the campsite the seed
 * built. So they are placed here, deterministically: by what the entry says
 * (`stands`), and otherwise by what kind of thing it is. Signage goes where you
 * would come in past it, built things at the edge of the firelight, natural
 * ones out at the treeline, water ones at the water. The same list decides
 * where they are drawn and where you can walk up to them, so what you see and
 * what you can touch cannot drift apart.
 */

import { creekWander } from './locomotion.js';
import { clamp, clamp01 } from './math.js';
import type { Rng } from './rng.js';

export type LandmarkKind = 'natural' | 'built' | 'abandoned' | 'signage' | 'water' | 'sky' | 'camp';

/**
 * Where one stands, where that is part of what it is. The catalogue's shape,
 * restated so the simulation does not import content.
 */
export interface LandmarkPlace {
  /**
   * What the distances are measured from.
   *
   * `trail`: out from the fire along the way in, or behind the fire if less
   * than nothing. `shore`: back from the edge of the water. `machine`: on past
   * it, from the fire. `beside`: out in front of the one named. The others are
   * a side of the fire, and somewhere near it with room: `across` is the far
   * side from the way in.
   */
  readonly from: 'trail' | 'shore' | 'machine' | 'beside' | 'across' | 'north' | 'west' | 'anywhere';
  readonly beside?: string;
  readonly outM: number;
  /**
   * To the right of that, looking out. Along the shore, more than nothing is
   * the side away from the way in.
   */
  readonly asideM?: number;
  /** Along the shore, more than nothing is north, whichever way that is from the way in. */
  readonly northward?: boolean;
  /** How far it reaches from its middle, and how far behind its front the middle is. */
  readonly roomM?: number;
  readonly behindM?: number;
  /** One of these to each side of it as well, as far out as that and as big, for a thing that is really two. */
  readonly wings?: { readonly asideM: number; readonly roomM: number };
  /** Nobody gets to it from here. This is where it is looked at from. */
  readonly afar?: true;
  /** It is to be seen from the fire in outline, so nothing with any height to it stands or grows in front of it, or right behind. */
  readonly outlined?: true;
  /** It goes on dead straight to either side of where it is, right across the campsite, so nothing else with a size to it stands on that line. */
  readonly runs?: true;
}

export interface LandmarkSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: LandmarkKind;
  readonly note: string;
  readonly stands?: LandmarkPlace;
  /** What is said of it instead, on a night when the sea is over it. Only of what the sea is ever over. */
  readonly covered?: string;
  /** And once something has happened here that can be seen on it, by what that was. */
  readonly since?: Readonly<Record<string, string>>;
}

export interface PlacedLandmark {
  readonly id: string;
  readonly label: string;
  readonly kind: LandmarkKind;
  /** What is said of it. That can change in the middle of a night: see `isChangedBy`. */
  note: string;
  readonly since?: Readonly<Record<string, string>>;
  /** The front of it, which is where you go to look. */
  readonly x: number;
  readonly z: number;
  /** The bearing its front faces. */
  readonly rotation: number;
  /** The ground it takes up, and whatever it takes up to each side of that. */
  readonly room: Occupied;
  readonly wings: readonly Occupied[];
  /** Seed for the shape, so two posts at two campsites are not one post. */
  readonly seed: number;
  /** Whether the player has walked up to this one tonight. */
  introduced: boolean;
  /** Whether the sea is over it tonight. */
  readonly covered: boolean;
  /** How high the water is tonight, 0 to 1, for something that says so. */
  readonly waterLevel?: number;
  /** Whether this is only where it is looked at from. */
  readonly afar: boolean;
  /** Whether it is to be seen from the fire with nothing in the way of it. */
  readonly outlined?: true;
}

/** How much water there has to be for there to be any in a hole in the rock, and how much is as much as it holds. "Dry, dish, or full mirror." */
const HOLDS = { some: 0.22, full: 0.7 } as const;

/** How high it stands in one, from a dish of it, 0, to the brim of it, 1. Or not at all. */
export const standsInTheRock = (level: number): number | null => (level < HOLDS.some ? null : clamp01((level - HOLDS.some) / (HOLDS.full - HOLDS.some)));

/** Whether there is dry ground here with this much room round it, metres. */
export type DryGround = (x: number, z: number, room: number) => boolean;

/** Somewhere a landmark must not be put: the fire, the machine, the table. */
export interface Occupied {
  readonly id?: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * How far out each kind of thing stands, as a fraction of the walkable radius.
 *
 * Not decoration: a sign you pass on the way in and a snag out at the treeline
 * are different distances because they are different things, and a campsite
 * where everything sits at the same radius reads as a menu.
 */
const DISTANCE: Record<LandmarkKind, number> = {
  signage: 0.46,
  built: 0.3,
  camp: 0.34,
  abandoned: 0.64,
  natural: 0.8,
  water: 0.7,
  sky: 0,
};

/** How much room each kind needs to itself. */
const CLEARANCE: Record<LandmarkKind, number> = {
  signage: 0.8,
  built: 1.2,
  camp: 1.2,
  abandoned: 1.4,
  natural: 1.8,
  water: 1.4,
  sky: 0,
};

/** Nothing goes nearer the fire than this, whatever its kind says. */
const FIRE_CLEARANCE = 2.3;

/** Room for whoever goes up to the front of one, where another reaches as far as that. */
const STANDS_M = 0.6;

export interface LandmarkOptions {
  landmarks: readonly LandmarkSpec[];
  /** Walkable radius of the campsite, metres. */
  radius: number;
  /** Bearing of the trail in, so signage is on the way in and not behind you. */
  trailBearing: number;
  /** Where the water is, if there is any. A creek has a width, and bends. */
  shore?: { bearing: number; distanceM: number; halfWidthM?: number };
  /** Things already standing at this campsite. */
  occupied?: readonly Occupied[];
  /** Where there is no water. Absent where there is none to be in. */
  dry?: DryGround;
  /** Whether the tide is in, for whatever it goes over. */
  highWater?: boolean;
  /** And how high it is, 0 to 1. */
  waterLevel?: number;
  rng: Rng;
}

/** Clear ground kept either side of the way in, and of the way down to the water. */
const WAY_M = 1;

/** How far this is off a line that starts at the fire. Off the far end of it, a long way. */
function offTheWay(x: number, z: number, bearing: number): number {
  const along = x * Math.cos(bearing) + z * Math.sin(bearing);
  return along > 0 ? Math.abs(z * Math.cos(bearing) - x * Math.sin(bearing)) : Infinity;
}

/** And this much room to either side of one that is to be seen in outline, radians round from the fire. */
const OUTLINE = 0.06;

/** Whether this would be between the fire and that, as seen from there. */
function inFrontOf(near: Occupied, far: Occupied): boolean {
  const [out, past] = [Math.hypot(near.x, near.z), Math.hypot(far.x, far.z)];
  const round = Math.atan2(near.z, near.x) - Math.atan2(far.z, far.x);
  const half = ({ radius }: Occupied, off: number): number => Math.asin(Math.min(1, radius / off));
  return out < past && Math.abs(Math.atan2(Math.sin(round), Math.cos(round))) < half(near, out) + half(far, past) + OUTLINE;
}

/** The ground something takes up when its front is here, facing the fire. */
function footprint(x: number, z: number, facing: number, radius: number, behind: number): Occupied {
  return { x: x - Math.cos(facing) * behind, z: z - Math.sin(facing) * behind, radius };
}

/** And to each side of that, for a thing that is really two. */
function wingsOf(stands: LandmarkPlace | undefined, front: { readonly x: number; readonly z: number; readonly rotation: number }): readonly Occupied[] {
  const wings = stands?.wings;
  return wings ? [1, -1].map((side) => ({ ...outOfFrame(front, side * wings.asideM, 0), radius: wings.roomM })) : [];
}

/**
 * Something has happened here, tonight or on an evening before this one, and it
 * can be seen on one of these. What was said of that one is not so any more, and
 * somebody who has been up to it has a reason to go again.
 */
export function isChangedBy(landmarks: readonly PlacedLandmark[], secretId: string): void {
  for (const landmark of landmarks) {
    const said = landmark.since?.[secretId];
    if (said !== undefined) Object.assign(landmark, { note: said, introduced: false });
  }
}

export function placeLandmarks(options: LandmarkOptions): PlacedLandmark[] {
  const { landmarks, radius, trailBearing, shore, rng } = options;
  const occupied = options.occupied ?? [];
  const placed: PlacedLandmark[] = [];
  /** And of what goes on right across the place: where it is, which way it faces, and half of how thick it is. */
  const lines: { readonly room: Occupied; readonly rotation: number }[] = [];

  const put = (spec: LandmarkSpec, x: number, z: number, rotation: number, room: Occupied): void => {
    placed.push({
      id: spec.id,
      label: spec.label,
      kind: spec.kind,
      note: options.highWater && spec.covered !== undefined ? spec.covered : spec.note,
      covered: options.highWater === true && spec.covered !== undefined,
      ...(spec.since ? { since: spec.since } : {}),
      ...(options.waterLevel === undefined ? {} : { waterLevel: options.waterLevel }),
      afar: spec.stands?.afar === true,
      ...(spec.stands?.outlined ? { outlined: true } : {}),
      x,
      z,
      rotation,
      room,
      wings: wingsOf(spec.stands, { x, z, rotation }),
      seed: Math.floor(rng.range(1, 100000)),
      introduced: false,
    });
    if (spec.stands?.runs) lines.push({ room, rotation });
  };
  const apart = (a: Occupied, b: Occupied, gap: number): boolean => Math.hypot(a.x - b.x, a.z - b.z) >= a.radius + b.radius + gap;
  const wants = landmarks.map((spec, index) => ({ spec, index, roomM: spec.stands?.roomM ?? CLEARANCE[spec.kind] }));
  /** Where one that is by another goes, once that other is down. */
  const beside = ({ stands }: LandmarkSpec, radius: number): { readonly x: number; readonly z: number; readonly rotation: number; readonly room: Occupied } | null => {
    const other = stands?.from === 'beside' ? placed.find(({ id }) => id === stands.beside) : undefined;
    if (!other) return null;
    // To the right of somebody looking at it is to the left of the way it faces.
    const { x, z } = outOfFrame(other, stands!.asideM ?? 0, stands!.outM);
    return { x, z, rotation: other.rotation, room: { x, z, radius } };
  };
  /** Whether nothing already claims this ground. */
  const isClear = (x: number, z: number, room: Occupied, wings: readonly Occupied[] = []): boolean =>
    Math.hypot(x, z) >= FIRE_CLEARANCE &&
    Math.hypot(room.x, room.z) >= FIRE_CLEARANCE + room.radius * 0.6 &&
    occupied.every((thing) => apart(thing, room, 0)) &&
    lines.every(({ room: on, rotation }) => Math.abs((x - on.x) * Math.cos(rotation) + (z - on.z) * Math.sin(rotation)) >= STANDS_M && Math.abs((room.x - on.x) * Math.cos(rotation) + (room.z - on.z) * Math.sin(rotation)) >= on.radius + room.radius) &&
    // Or is going to.
    wants.every(({ spec, roomM }) => { const there = beside(spec, roomM); return there === null || apart(there.room, room, 0); }) &&
    placed.every((other) => [other.room, ...other.wings].every((ground) => apart(ground, room, 0)) && wings.every((wing) => apart({ ...other, radius: STANDS_M }, wing, 0)) && !(other.outlined && inFrontOf(room, other.room)));

  /*
   * The ones that say exactly where, before the ones that only want room.
   *
   * A sign is where the trail is and a bridge is where the creek is. Nothing
   * else about the campsite moves them, so they go down first and the rest are
   * found somewhere round them, the biggest first.
   */
  const fixed = (spec: LandmarkSpec): boolean => ['trail', 'shore', 'machine'].includes(spec.stands?.from ?? '') && (spec.stands?.from !== 'shore' || shore !== undefined);
  const order = [
    ...wants.filter(({ spec }) => fixed(spec)),
    ...wants.filter(({ spec }) => spec.stands && spec.stands.from !== 'beside' && !fixed(spec)).sort((a, b) => b.roomM - a.roomM),
    ...wants.filter(({ spec }) => !spec.stands),
    ...wants.filter(({ spec }) => spec.stands?.from === 'beside'),
  ];

  for (const { spec, index, roomM } of order) {
    // Overhead things — an aurora, a flight path, a particular star — are
    // landmarks you look at, not landmarks you walk to.
    if (spec.kind === 'sky') continue;
    const { stands } = spec;
    const behind = stands?.behindM ?? 0;

    if (stands?.from === 'beside') {
      const there = beside(spec, roomM);
      if (there) put(spec, there.x, there.z, there.rotation, there.room);
      continue;
    }

    if (stands && fixed(spec)) {
      const machine = occupied.find(({ id }) => id === 'machine');
      const from =
        stands.from === 'trail' ? { x: 0, z: 0, bearing: trailBearing }
        : stands.from === 'shore' ? { x: Math.cos(shore!.bearing) * shore!.distanceM, z: Math.sin(shore!.bearing) * shore!.distanceM, bearing: shore!.bearing + Math.PI }
        : machine ? { x: machine.x, z: machine.z, bearing: Math.atan2(machine.z, machine.x) }
        : null;
      if (!from) continue;
      const [cos, sin] = [Math.cos(from.bearing), Math.sin(from.bearing)];
      const side = stands.from !== 'shore' ? 1 : stands.northward ? northSide(shore!.bearing) : shoreSide(shore!.bearing, trailBearing);
      const spot = (out: number, aside: number): { x: number; z: number; facing: number; room: Occupied } => {
        // Back from where the edge of it is just there, and not from the straight.
        const back = stands.from === 'shore' && shore!.halfWidthM !== undefined ? out - creekWander(-aside * side) : out;
        const x = from.x + cos * back - sin * aside * side;
        const z = from.z + sin * back + cos * aside * side;
        // A sign faces whoever is coming up the trail, and what is at the
        // water has its back to the water.
        const facing = stands.from === 'shore' ? from.bearing : spec.kind === 'signage' ? trailBearing : Math.atan2(-z, -x);
        return { x, z, facing, room: footprint(x, z, facing, roomM, behind) };
      };
      const aside = stands.asideM ?? 0;
      const tries = [0, 1.2, -1.2, 2.4, -2.4, 3.6].flatMap((more) => {
        const there = spot(stands.outM, aside + more * Math.sign(aside || 1));
        // The other way along would do for most things. It is not the north end.
        return stands.northward ? [there] : [there, spot(stands.outM, -aside - more * Math.sign(aside || 1))];
      });
      const found = stands.from === 'machine' ? tries[0] : (tries.find(({ x, z, room }) => isClear(x, z, room)) ?? tries[0]);
      put(spec, found!.x, found!.z, found!.facing, found!.room);
      continue;
    }

    const wantsWater = spec.kind === 'water' && shore !== undefined && !stands;
    const distance = wantsWater
      ? Math.max(2.6, shore.distanceM - 0.9)
      : clamp(stands ? Math.min(stands.outM, radius * 0.86) : radius * DISTANCE[spec.kind], 2.6, radius - 1.2);

    // A ring of candidate bearings, walked from the one this kind wants, so
    // placement is deterministic and a crowded campsite still finds room.
    const somewhere = trailBearing + Math.PI * 0.55 + index * 1.31 + rng.range(-0.25, 0.25);
    const preferred = wantsWater
      ? shore.bearing
      : stands?.from === 'across' ? trailBearing + Math.PI
      : stands?.from === 'north' ? -Math.PI / 2
      : stands?.from === 'west' ? Math.PI
      : spec.kind === 'signage' && !stands ? trailBearing
      : somewhere;

    const step = stands ? 0.17 : 0.42;
    for (let attempt = 0; attempt < (stands ? 74 : 24); attempt++) {
      // Alternate either side of the preferred bearing rather than sweeping
      // one way, so a thing that cannot go exactly where it wants ends up
      // beside it instead of on the far side of the campsite.
      const swing = Math.ceil(attempt / 2) * step * (attempt % 2 === 0 ? 1 : -1);
      const bearing = preferred + swing;
      const pull = attempt < (stands ? 37 : 12) ? 1 : 0.82;
      const x = Math.cos(bearing) * distance * pull;
      const z = Math.sin(bearing) * distance * pull;
      const facing = bearing + Math.PI;
      const room = footprint(x, z, facing, roomM, behind);
      if (!isClear(x, z, room, wingsOf(stands, { x, z, rotation: facing }))) continue;
      // A fence was as likely to be on the bed of the lake as in the wood.
      if (!wantsWater && options.dry?.(room.x, room.z, roomM) === false) continue;
      // And nothing with a size to it stands across the way in or the way down.
      if (stands && offTheWay(room.x, room.z, trailBearing) < roomM + WAY_M) continue;
      if (stands && shore && offTheWay(room.x, room.z, shore.bearing) < roomM + WAY_M) continue;
      // Signage faces whoever is arriving; everything else faces the fire,
      // because a camp is arranged around its fire.
      put(spec, x, z, spec.kind === 'signage' ? trailBearing : facing, room);
      break;
    }
  }

  const rank = new Map(landmarks.map(({ id }, i) => [id, i]));
  return placed.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}

/**
 * Which way along the shore takes you away from the way in: 1 if that is to the
 * right of somebody at the water with their back to it, and -1 if to the left.
 */
export function shoreSide(shoreBearing: number, trailBearing: number): 1 | -1 {
  return Math.sin(shoreBearing - trailBearing) >= 0 ? -1 : 1;
}

/** Which way along the shore is north, put the same way. North is −Z. */
const northSide = (shoreBearing: number): 1 | -1 => (Math.cos(shoreBearing) >= 0 ? 1 : -1);

/** Into the world, from a landmark's own frame. */
export function outOfFrame(front: { readonly x: number; readonly z: number; readonly rotation: number }, x: number, z: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(front.rotation), Math.sin(front.rotation)];
  return { x: front.x + x * sin + z * cos, z: front.z - x * cos + z * sin };
}

/** And a direction or a difference back again. */
export function intoFrame(rotation: number, dx: number, dz: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  return { x: dx * sin - dz * cos, z: dx * cos + dz * sin };
}

export function landmarkAt(landmarks: readonly PlacedLandmark[], id: string): PlacedLandmark | null {
  return landmarks.find((landmark) => landmark.id === id) ?? null;
}
