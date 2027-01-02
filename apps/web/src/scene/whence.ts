/**
 * Where everything is that is heard and not gone up to.
 *
 * A manifest says it in words: over the water, up the line, out past one of its own
 * landmarks, or it might be anywhere, and then the night has picked a way. This is
 * what those come to at this campsite. So the boat goes across from left to right,
 * the horn is not where the light is, and the creek is where the creek is.
 *
 * Three of them can be seen as well, and where they are is worked out here once for
 * both, so that nobody is ever looking one way and hearing it another.
 */

import { farStorm, hashToUnit, offLine, outOfFrame, sinceBegan, stormWay, type DistantSoundSpec, type FarStorm, type RitualState } from '@somemore/sim';
import type { Place, Whence } from '../audio/far.js';
import type { Perches } from '../audio/insects.js';
import type { WaterThere } from '../audio/water.js';
import { MILL, NEW_VENT } from '../render/measures.js';
import { benchToWorld, hashSeed, LANTERN_AT } from './layout.js';
import { GANTRY, LINE } from './line.js';
import { ventsOf } from './undergrowth.js';
import { TRAIL_BEARING } from './wood.js';

/** How far round from the water the porch is at Cicada Bottoms, and the island at Loonwater Narrows, and the lighthouse at Longlight Shore, and the middle one of the three snowfields at Meltwater Cirque, radians. They are drawn there. */
export const ROUND_FROM_THE_WATER = { porch: -0.16, island: 0.2, point: 1.064, middleSnow: 0.07 } as const;

/** Far enough off that walking about makes no difference to which way it is, metres. */
const OUT_THERE_M = 400;

const toward = (bearing: number, metres = OUT_THERE_M, up = 2): Place => [Math.cos(bearing) * metres, up, Math.sin(bearing) * metres];

/* --- What can be seen as well --------------------------------------------- */

/** How long a light that high takes to go over, how far behind it the sound of it is, and how long there is any of that, seconds. Ten kilometres is half a minute. */
export const PLANE = { overS: 160, behindS: 28, heardS: 150 } as const;
/** How long a truck ten kilometres off is in sight, how far round it gets in that, and how far round from the water the middle of it is, radians. */
export const TRUCK = { forS: 240, round: 0.7, aside: 0.5, awayM: 10_000 } as const;

/**
 * Which way it is to a light that far up, `through` its crossing from 0 to 1: up
 * from low on one side, over a little to one side of the top, and down. Not a
 * length of anything in particular.
 */
export function planeAt(bearing: number, through: number): Place {
  const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
  const [along, aside] = [4.2 * (1 - 2 * through), 0.55];
  return [cos * along - sin * aside, 1, sin * along + cos * aside];
}

/**
 * And to a truck, along the edge of everything. A highway stays where it is, across
 * the water, and what the night picks is which way along it this one is going.
 */
export const truckBearing = (water: number, bearing: number, through: number): number => water + TRUCK.aside + TRUCK.round * (through - 0.5) * (bearing < 0 ? -1 : 1);

/** The storm that goes by Sweetgrass Coulee. */
export const GOES_BY = 'sg_storm_that_misses';

/** And as far as it has got, if it is that night. */
export function stormNow(ritual: Pick<RitualState, 'discovery' | 'weather' | 'landmarks' | 'water'>): FarStorm | null {
  const since = sinceBegan(ritual.discovery, GOES_BY);
  return since === null ? null : farStorm(stormWay(ritual), since);
}

/* --- And what cannot ------------------------------------------------------ */

interface Here {
  /** The way the night has picked, and the way to the water, radians. */
  readonly bearing: number;
  readonly water: number;
  /** Where they are. */
  readonly x: number;
  readonly z: number;
}

/** So far from them, that way. */
const near = ({ x, z }: Here, bearing: number, metres: number, up: number): Place => [x + Math.cos(bearing) * metres, up, z + Math.sin(bearing) * metres];
const upTheLine = (metres: number, up = 0.3): Place => {
  const { x, z } = offLine(LINE, metres, 0);
  return [x, up, z];
};
const overhead = (here: Here, [x, y, z]: Place): Place => [here.x + x * 60, y * 60, here.z + z * 60];

/** The ones that go somewhere, or are nearer than out there, or are where something else is not. */
const ITS_OWN: Readonly<Record<string, (here: Here) => Whence>> = {
  // "Tyres on gravel, a door, then nothing. Never arrives."
  far_car: () => ({ at: toward(TRAIL_BEARING, 130), to: toward(TRAIL_BEARING, 90) }),
  // "From somewhere the light is not." The light is round to the right.
  foghorn: ({ water }) => ({ at: toward(water - 0.7) }),
  gull_argument: ({ water, bearing }) => ({ at: toward(water + 0.5 * Math.sin(bearing), 160, 12) }),
  // "Tracking left to right and never getting closer."
  boat_engine: ({ water }) => ({ at: toward(water - 0.8), to: toward(water + 0.8) }),
  // Wherever the light was that long ago, from before there is anything of it to hear.
  plane_high: (here) => ({ at: overhead(here, planeAt(here.bearing, -PLANE.behindS / PLANE.overS)), to: overhead(here, planeAt(here.bearing, PLANE.heardS / PLANE.overS)) }),
  freight_train: ({ bearing }) => ({ at: toward(bearing - 0.7), to: toward(bearing + 0.7) }),
  boat_motor: ({ water }) => ({ at: toward(water + 0.55), to: toward(water + 0.25) }),
  // From up there, and down to the talus.
  mc_the_thaw: ({ water }) => ({ at: toward(water + ROUND_FROM_THE_WATER.middleSnow, 160, 66), to: toward(water + ROUND_FROM_THE_WATER.middleSnow, 160, 20) }),
  distant_truck: ({ water, bearing }) => ({ at: toward(truckBearing(water, bearing, 0)), to: toward(truckBearing(water, bearing, 1)) }),
  heron_croak: (here) => ({ at: near(here, here.bearing, 9, 13), to: near(here, here.bearing + 2.6, 9, 13) }),
  // "From ten metres away in the fog."
  sheep_cough: (here) => ({ at: near(here, here.bearing, 10, 0.8) }),
  canopy_drop: (here) => ({ at: near(here, here.bearing, 6, 0.4) }),
  // "From a long way up the line and travelling toward you."
  rail_tick: () => ({ at: upTheLine(270), to: upTheLine(9) }),
  // Rain, arriving: from one side of the trees to the other.
  aspen_rush: (here) => ({ at: near(here, here.bearing, 22, 6), to: near(here, here.bearing + 2.7, 22, 6) }),
  beaver_slap: ({ water, bearing }) => ({ at: toward(water + 0.6 * Math.sin(bearing), 60, 0) }),
};

/** A landmark is somewhere to look at a thing from, and at some of them the thing is a good deal further on. */
const FURTHER_ON: Readonly<Record<string, (here: Here, landmark: number) => Place>> = {
  the_far_light: ({ water }) => toward(water + ROUND_FROM_THE_WATER.porch, 190),
  far_island: ({ water }) => toward(water + ROUND_FROM_THE_WATER.island, 330),
  signal_gantry: () => [GANTRY.x, GANTRY.y + 9, GANTRY.z],
};

/** And what makes the noise at the top of a tall one: how high up it that is, and how far behind the front of it. */
const UP_ON: Readonly<Record<string, { readonly up: number; readonly behind: number }>> = { windmill: { up: MILL.hub, behind: MILL.back } };

/** What is only the same way as one of them, and a very long way behind it: a storm. */
const BEHIND: ReadonlySet<string> = new Set(['far_thunder']);

/** Where one of those is heard from, and where it has got to by the end of it. */
export function whence({ id, from = 'anywhere' }: Pick<DistantSoundSpec, 'id' | 'from'>, ritual: RitualState): Whence {
  const { place, water, landmarks, weather, presence } = ritual;
  const { x, z } = presence.position;
  const here: Here = { bearing: place.bearing, water: water?.shore.bearing ?? place.bearing, x, z };
  const own = ITS_OWN[id];
  if (own) return own(here);
  if (id === 'storm_rolls') return { at: toward(stormNow(ritual)?.way ?? here.bearing) };
  switch (from) {
    case 'overhead':
      return { at: near(here, here.bearing, 4, 16) };
    case 'underfoot':
      return { at: near(here, here.bearing, 0.4, -1.4) };
    case 'the-water':
      return { at: toward(here.water + 0.3 * Math.sin(here.bearing)) };
    case 'the-trail':
      return { at: toward(TRAIL_BEARING) };
    case 'the-wind':
      return { at: toward(weather.line?.from ?? here.bearing) };
    case 'the-line':
      return { at: upTheLine(1500) };
  }
  // One that is only ever on the horizon is not among what there is to walk up to.
  const landmark = landmarks.find((one) => one.id === from);
  const way = landmark ? Math.atan2(landmark.z, landmark.x) : here.bearing;
  const further = FURTHER_ON[from];
  if (further) return { at: further(here, way) };
  if (!landmark || BEHIND.has(id)) return { at: toward(way) };
  const { up, behind } = UP_ON[from] ?? { up: 1, behind: 0 };
  const top = outOfFrame(landmark, 0, -behind);
  return { at: [top.x, up, top.z] };
}

/* --- What is always there ------------------------------------------------- */

/**
 * The water, for whatever makes the noise of it. `presence` is how much of what
 * there is to hear is that. Only one of the vents is one of the named things
 * that the rules know about: where the other two are is the picture's, and that
 * goes by what the campsite is called.
 */
export function waterHere({ water, landmarks, leftHere, variations }: RitualState, presence: number, campsiteSeed = ''): WaterThere | null {
  if (!water) return null;
  const { spec, shore } = water;
  const vents = landmarks.some(({ id }) => id === 'steam_vents') ? ventsOf({ landmarks, seed: hashSeed(campsiteSeed) }) : [];
  const tub = leftHere.some(({ secretId }) => secretId === 'ab_the_ground_breathes') ? landmarks.find(({ id }) => id === 'the_tub') : undefined;
  const crack = tub && outOfFrame(tub, NEW_VENT.aside, NEW_VENT.out);
  return {
    kind: spec.kind,
    flow: spec.flow,
    bearing: shore.bearing,
    distanceM: shore.distanceM,
    widthM: spec.widthM,
    presence,
    ...(spec.kind === 'creek' ? { high: variations.roleOr('water-level', 0.5) } : {}),
    ...(vents.length > 0 ? { vents: vents.map(({ x, z }) => [x, 0.1, z] as const) } : {}),
    ...(crack ? { newVent: [crack.x, 0.05, crack.z] as const } : {}),
  };
}

/** Where some of what sings is that is not just out there: at the lantern, and under the platform at Copperline Halt. */
export function perchesHere({ seed, landmarks }: RitualState): Perches {
  const [x, y, z] = benchToWorld(LANTERN_AT);
  const platform = landmarks.find(({ id }) => id === 'the_platform');
  return {
    turned: 2 * Math.PI * hashToUnit(seed, 0x51),
    lamp: [x, y + 0.12, z],
    ...(platform ? { platform: [platform.x, 0.15, platform.z] as const } : {}),
  };
}
