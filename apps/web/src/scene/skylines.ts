/**
 * What is out there, past the campsite, at each of the twelve.
 *
 * Every environment's file describes its horizon: a bowl the ground rises out
 * of on three sides, a lake with an island on it that everybody looks at, a
 * butte that eats a bite out of the stars. This is those sentences as hills.
 * `render/skyline.ts` paints them.
 *
 * Distances are the ones written down. Sizes are honest too, apart from the
 * butte and the island, which are nearer than they should be, because a
 * landmark for the whole site has to be more than nine pixels wide.
 */

import { terrainHeight, type PlacedLandmark, type WaterBasin } from '@somemore/sim';
import { EYE, NO_LAND, betweenColumns, lumps, speck, type Change, type Country, type Rgb, type Standing, type StandingShape } from '../render/skyline.js';
import { GLASSES, onTheBracket } from './line.js';
import { IS_SNOW, fanAt, goingOn, leftOn, snowOn } from './thaw.js';
import { PLANE, ROUND_FROM_THE_WATER, TRUCK, planeAt, truckBearing } from './whence.js';
import { TRAIL_BEARING } from './wood.js';

/** Something out there that gives its own light. */
export interface FarLight {
  readonly id: string;
  /** Where it is, and how high up it. */
  readonly x: number;
  readonly z: number;
  readonly up: number;
  readonly colour: number;
  /** How big its glow is, radians. */
  readonly spread: number;
  /** A lighthouse goes round once in this many seconds. */
  readonly turnsEvery?: number;
  /** Somebody can walk to it, so it is where it is, and not only over that way. */
  readonly near?: true;
  /** Ours: as bright as the fire is, and only from further off than this, metres, which is where the fire itself is no longer drawn. */
  readonly fireFromM?: number;
  /** It is not there until it is heard of, and then it goes by: where it has got to so many seconds later, and nothing when it has gone. */
  readonly passes?: { readonly heard: string; readonly at: (seconds: number, bearing: number) => Passing | null };
  /** It goes on and off, this often, seconds. */
  readonly blinksEvery?: number;
  /** It is higher than the clouds are, if there are any. */
  readonly overCloud?: true;
  /** It is another light, in water that is flat enough to have it. */
  readonly inTheWater?: true;
  /** There is open water between here and there, which has it as well, and this much of it, 0..1. There is one of these at a campsite, or none. */
  readonly overWater?: number;
  /** What is painted nearer than it is stands in front of it: trees. */
  readonly amongTrees?: true;
  /** 0..1: how much it goes up and down, as a flame does. */
  readonly flickers?: number;
  /** It is as bright as the fire here is, or was a moment ago. */
  readonly asOurs?: true;
  /** It is too faint for anybody to notice who is not looking straight at it, or as far to one side of it as this, radians. Through the binoculars they do. */
  readonly noticedWithin?: number;
  /** It is not there until that happens, and then: where it has got to, so many seconds into it. Nothing when it has gone. */
  readonly happens?: { readonly secret: string; readonly at: (seconds: number, top: TopOfLand) => Passing | null };
  /** It is there all night but for when that happens: 0..1, how much there is of it so many seconds into that. */
  readonly outFor?: { readonly secret: string; readonly left: (seconds: number) => number };
}

/** How high the land comes up in that direction, as it is painted, radians over the level. */
type TopOfLand = (bearing: number) => number;

/** Something going by, now. */
export interface Passing {
  readonly x: number;
  readonly z: number;
  readonly up: number;
  /** 0..1: how much of it there is to see. */
  readonly much: number;
  readonly colour?: number;
}

export interface Skyline {
  /** What the bed of the creek is, by daylight, where there is a creek. */
  readonly bed?: number;
  readonly country: Country;
  /** The ground round the fire, in daylight. Each file has a sentence about it. */
  readonly floor: number;
  readonly lights: readonly FarLight[];
  /** How far you can see on a clear day before a hill is mostly air, metres. */
  readonly clearM: number;
  /** How deep the ground mist lies, metres, and how far you see into it. */
  readonly mistTop: number;
  readonly mistM: number;
  /** What will change it, and when: when that happens, if it has not already. */
  readonly changes?: Change & { readonly secret: string };
}

export interface SkylineOptions {
  readonly basin?: WaterBasin | undefined;
  readonly landmarks?: readonly PlacedLandmark[] | undefined;
  readonly seed: number;
  /** How high the ground is round the fire, as it is drawn, for a light that somebody can stand under. */
  readonly ground?: (x: number, z: number) => number;
  /** What has happened here on other nights, for what it has left. */
  readonly leftHere?: readonly { readonly secretId: string }[] | undefined;
}

/* --- Making hills --------------------------------------------------------- */

/** `Math.hypot` takes any number of numbers and is several times slower for it. */
const span = (x: number, z: number): number => Math.sqrt(x * x + z * z);
const rgb = (hex: number): Rgb => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/**
 * How much of something there is by this far out: the same curve, times whatever
 * the noise says, which is only asked where the answer matters. Asked everywhere
 * it was nine tenths of the time a strip took to paint.
 */
const from = (start: number, full: number, v: number, much: () => number): number =>
  v <= start ? 0 : ease(start, full, v) * much();
/** How far round from a bearing this is, either way, 0 to half a turn. */
const roundFrom = (x: number, z: number, bearing: number): number => {
  const off = Math.abs(Math.atan2(z, x) - bearing) % (2 * Math.PI);
  return off > Math.PI ? 2 * Math.PI - off : off;
};
/** Which side of one way another is, and how far round. They may be a whole turn apart. */
const turnBetween = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** Which side of it, too. */
const turnFrom = (x: number, z: number, bearing: number): number => turnBetween(bearing, Math.atan2(z, x));

/** Rolling ground, 0..1, in lumps this many metres across. */
function swell(x: number, z: number, across: number, seed: number, octaves = 3): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  let size = across;
  for (let i = 0; i < octaves; i++) {
    sum += lumps(x / size, z / size, seed + i * 101) * weight;
    total += weight;
    weight *= 0.5;
    size *= 0.46;
  }
  return sum / total;
}

/** Ground with edges on it: high where two slopes meet, 0..1. */
function crags(x: number, z: number, across: number, seed: number, octaves = 4): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  let size = across;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(2 * lumps(x / size, z / size, seed + i * 71) - 1);
    sum += n * n * weight;
    total += weight;
    weight *= 0.52;
    size *= 0.47;
  }
  return sum / total;
}

function mixInto(out: Rgb, a: Rgb, b: Rgb, t: number): void {
  for (let i = 0; i < 3; i++) out[i] = a[i]! + (b[i]! - a[i]!) * t;
}
const paint = (out: Rgb, colour: Rgb, light: number): void => {
  for (let i = 0; i < 3; i++) out[i] = colour[i]! * light;
};
/** The small change from one bit of ground to the next that stops it being a flat. */
const grain = (x: number, z: number, seed: number, size: number): number =>
  0.8 + 0.26 * lumps(x / size, z / size, seed) + 0.14 * speck(Math.floor((x * 3) / size), Math.floor((z * 3) / size), seed);

/* --- Making woods --------------------------------------------------------- */

interface Wood {
  readonly from: number;
  readonly to: number;
  readonly kinds: readonly { shape: StandingShape; colour: number; tall: readonly [number, number] }[];
  /** How close together, 1 being shoulder to shoulder. */
  readonly crowd: number;
  readonly grows: (x: number, z: number) => number;
  readonly seed: number;
}

/**
 * Trees out to a mile, as many as there are places in the picture for them.
 *
 * In rings, each a tenth further out than the last, spaced by how wide a tree
 * looks from the fire rather than by metres. Past `to` a wood is a colour.
 */
function plant(wood: Wood): Standing[] {
  const out: Standing[] = [];
  let ring = 0;
  for (let r = wood.from; r < wood.to; r *= 1.1, ring++) {
    const typical = (wood.kinds[0]!.tall[0] + wood.kinds[0]!.tall[1]) * 0.18;
    const count = Math.min(1100, Math.ceil((Math.PI * 2 * r * wood.crowd) / typical));
    for (let i = 0; i < count; i++) {
      const roll = (n: number): number => speck(ring * 4099 + i, n, wood.seed);
      const bearing = ((i + roll(1)) / count) * Math.PI * 2;
      const distance = r * (1 + 0.1 * roll(2));
      const x = Math.cos(bearing) * distance;
      const z = Math.sin(bearing) * distance;
      if (wood.grows(x, z) < roll(3)) continue;
      const kind = wood.kinds[Math.floor(roll(4) * wood.kinds.length)]!;
      const light = 0.8 + 0.4 * roll(6);
      const [red, green, blue] = rgb(kind.colour);
      out.push({
        x,
        z,
        tall: kind.tall[0] + (kind.tall[1] - kind.tall[0]) * roll(5),
        shape: kind.shape,
        colour: [red * light, green * light, blue * light],
        seed: ring * 8191 + i,
      });
    }
  }
  return out;
}

/* --- Water ---------------------------------------------------------------- */

/** Metres out past the shore, for water with a far side to it. */
const pastShore = (basin: WaterBasin, x: number, z: number): number =>
  x * Math.cos(basin.bearing) + z * Math.sin(basin.bearing) - basin.distanceM;
/** And along it. */
const alongShore = (basin: WaterBasin, x: number, z: number): number =>
  -x * Math.sin(basin.bearing) + z * Math.cos(basin.bearing);

const openWater = (basin: WaterBasin | undefined): WaterBasin | null =>
  basin && basin.halfWidthM === undefined ? basin : null;

const bearingOf = (options: SkylineOptions, id: string, otherwise: number): number => {
  const spot = options.landmarks?.find((landmark) => landmark.id === id);
  return spot ? Math.atan2(spot.z, spot.x) : otherwise;
};

const at = (bearing: number, distance: number): { x: number; z: number } => ({
  x: Math.cos(bearing) * distance,
  z: Math.sin(bearing) * distance,
});

/* --- What goes by --------------------------------------------------------- */

/** There and gone: it comes on over this much of the way at the one end, and goes off over as much at the other. */
const comesAndGoes = (through: number, over: number): number => ease(0, over, through) * (1 - ease(1 - over, 1, through));

/** "A tiny moving light and a sound that arrives long after it has passed." */
const PLANE_UP_M = 9500;
const plane: FarLight = {
  ...at(0, 1),
  id: 'plane',
  up: PLANE_UP_M,
  colour: 0xfff2dc,
  spread: 0.009,
  blinksEvery: 1.2,
  overCloud: true,
  passes: {
    heard: 'plane_high',
    at: (seconds, bearing) => {
      const through = seconds / PLANE.overS;
      if (through > 1) return null;
      const [x, up, z] = planeAt(bearing, through);
      return { x: x * PLANE_UP_M, up: up * PLANE_UP_M, z: z * PLANE_UP_M, much: comesAndGoes(through, 0.03) };
    },
  },
};

/** How far over the edge of everything it is, metres: a road across a lake bed is on a bank, and the air over one lifts it. */
const TRUCK_UP_M = 80;
/** The front of it, the side of it with its row of little lamps, and the back. */
const TRUCK_SHOWS = [
  { until: 0.44, colour: 0xffe6b8, much: 1.3 },
  { until: 0.56, colour: 0xffa850, much: 0.75 },
  { until: 1, colour: 0xff4a26, much: 1 },
] as const;

/** "Ten kilometres off, audible for four minutes, gone. You can see its lights the whole time." And in the mirror, as far under the edge of it. */
const truck = (water: number, inTheWater = false): FarLight => ({
  ...at(water + TRUCK.aside, TRUCK.awayM),
  id: inTheWater ? 'truck-in-the-water' : 'truck',
  up: EYE,
  colour: TRUCK_SHOWS[0].colour,
  spread: 0.018,
  ...(inTheWater ? { inTheWater: true } : {}),
  passes: {
    heard: 'distant_truck',
    at: (seconds, bearing) => {
      const through = seconds / TRUCK.forS;
      if (through > 1) return null;
      const { colour, much } = TRUCK_SHOWS.find(({ until }) => through <= until) ?? TRUCK_SHOWS[2];
      return { ...at(truckBearing(water, bearing, through), TRUCK.awayM), up: EYE + (inTheWater ? -TRUCK_UP_M : TRUCK_UP_M), much: much * comesAndGoes(through, 0.05), colour };
    },
  },
});

/* --- What happens once in a while ------------------------------------------ */

const between = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * "A single warm light moves slowly along the loop road above the site and does
 * not stop." So far round from the way in at the one end and at the other.
 *
 * From behind whoever is on the log, and it goes out of sight in front of them:
 * the crickets have stopped for the best part of a minute by the time that
 * there is anything to see. It is as quick as somebody running, and it does not
 * go up and down.
 */
const LANTERN = { overS: 100, from: 1.2, to: -1.75, awayM: 107, upM: 1.1 } as const;
const lantern = (height: Country['height']): FarLight => {
  const along = (through: number): { x: number; z: number; up: number } => {
    const { x, z } = at(TRAIL_BEARING + between(LANTERN.from, LANTERN.to, through), LANTERN.awayM + 11 * Math.sin(through * 7));
    return { x, z, up: height(x, z) + LANTERN.upM };
  };
  return {
    ...along(0),
    id: 'the-lantern',
    colour: 0xffb057,
    // It lights up what it goes by: without that it was one more spark off the fire.
    spread: 0.05,
    flickers: 0.12,
    amongTrees: true,
    happens: {
      secret: 'ph_lantern_on_the_road',
      at: (seconds) => {
        const through = seconds / LANTERN.overS;
        return through > 1 ? null : { ...along(through), much: comesAndGoes(through, 0.05) };
      },
    },
  };
};

/** "A small white light works its way along the ridgeline, stops for a while, and goes on." So far round from the tarn. */
const HEADLAMP = { from: -0.44, to: 0.36, walksS: 95, standsS: 25, awayM: 800 } as const;
const headlamp = (tarn: number): FarLight => ({
  ...at(tarn, HEADLAMP.awayM),
  id: 'the-headlamp',
  up: EYE,
  colour: 0xe8f0ff,
  spread: 0.0085,
  happens: {
    secret: 'mc_the_light_on_the_ridge',
    at: (seconds, top) => {
      const { from: one, to: other, walksS, standsS, awayM } = HEADLAMP;
      const walked = seconds - Math.min(standsS, Math.max(0, seconds - walksS));
      const through = walked / (2 * walksS);
      if (through > 1) return null;
      const bearing = tarn + between(one, other, through);
      // On somebody's head, and they are on the top of it.
      return { ...at(bearing, awayM), up: EYE + awayM * Math.tan(top(bearing) + 0.0022), much: comesAndGoes(through, 0.02) };
    },
  },
});

/**
 * "It behaves exactly like a campfire, including going out." Somebody puts a
 * match to it and it comes up, and after that it burns down: lower, and redder.
 */
const islandFire = (spot: { readonly x: number; readonly z: number; readonly up: number }): FarLight => ({
  ...spot,
  id: 'the-island-fire',
  colour: 0xff8f3e,
  // On the undersides of three spruce.
  spread: 0.027,
  flickers: 0.4,
  overWater: 0.6,
  happens: {
    secret: 'ln_the_island_light',
    at: (seconds) => {
      if (seconds > 124) return null;
      const down = ease(58, 118, seconds);
      const colour = [0xff8f3e, 0xff7a30, 0xf05a22, 0xc8401a][Math.min(3, Math.floor(down * 4))]!;
      return { ...spot, much: ease(0, 12, seconds) * (1 - 0.86 * down) * (1 - ease(119, 124, seconds)), colour };
    },
  },
});

/* --- The twelve ----------------------------------------------------------- */

type Site = (options: SkylineOptions) => Skyline;

/** What colour the ground is at each of them in the middle of the day: what the floor is given, and what splashes up whatever stands on it. */
export const FLOOR_BY_DAY = {
  pine_hollow: 0x5b4837,
  cedar_switchback: 0x4b4731,
  cicada_bottoms: 0x58523f,
  copperline_halt: 0x857a66,
  foxglove_fells: 0x4d4b38,
  lantern_mesa: 0x9c6245,
  longlight_shore: 0x8b8169,
  loonwater_narrows: 0x85776d,
  meltwater_cirque: 0x7d7e80,
  mirror_flats: 0xb3aeb5,
  sweetgrass_coulee: 0x97845a,
  ashfall_barrens: 0x403e3b,
} as const;
export const floorByDay = (environmentId: string | undefined): number | undefined => (FLOOR_BY_DAY as Readonly<Record<string, number>>)[environmentId ?? ''];

/** "The ground rises gently on three sides", and the creek goes out by the fourth. */
const pineHollow: Site = ({ basin, seed }) => {
  const out = (basin?.bearing ?? 0) + Math.PI / 2;
  const rim = (x: number, z: number): number => 0.1 + 0.9 * ease(0.2, 0.75, roundFrom(x, z, out));
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    return (
      from(48, 230, d, () => 44 * rim(x, z) * (0.65 + 0.7 * swell(x, z, 150, seed))) +
      from(300, 1500, d, () => 210 * (0.35 + 0.65 * rim(x, z)) * (0.4 + 0.9 * swell(x, z, 700, seed + 5)))
    );
  };
  const duff = rgb(0x4c3b2b);
  const fern = rgb(0x46552f);
  const wood = rgb(0x2c3a28);
  return {
    country: {
      height,
      surface: (x, z, _h, _steep, o) => {
        mixInto(o, duff, fern, ease(0.5, 0.68, swell(x, z, 13, seed + 21)) * 0.8);
        mixInto(o, o, wood, ease(70, 260, span(x, z)));
        paint(o, o, grain(x, z, seed, 5));
      },
      from: 46,
      to: 5000,
      standing: plant({
        from: 58, to: 1700, crowd: 0.8, seed: seed + 11,
        kinds: [
          { shape: 'pine', colour: 0x3c5237, tall: [20, 29] },
          { shape: 'pine', colour: 0x48603c, tall: [17, 25] },
          { shape: 'spruce', colour: 0x2f4733, tall: [13, 24] },
        ],
        grows: (x, z) => 0.55 + 0.5 * swell(x, z, 60, seed + 3),
      }),
    },
    floor: FLOOR_BY_DAY.pine_hollow,
    bed: 0x7a7060,
    lights: [lantern(height)],
    clearM: 4200,
    mistTop: 9,
    mistM: 240,
  };
};

/** A canyon: "above and below, the slope goes on out of sight." */
const cedarSwitchback: Site = ({ basin, seed }) => {
  const b = basin?.bearing ?? 1;
  const across = (x: number, z: number): number => x * Math.cos(b) + z * Math.sin(b);
  const height = (x: number, z: number): number => {
    const a = across(x, z) + 26 * (swell(x, z, 130, seed) - 0.5);
    const far = ease(24, 210, a) * 128;
    const near = ease(20, 230, -a) * 118;
    return (
      (far + near) * (0.75 + 0.5 * swell(x, z, 95, seed + 2)) +
      from(500, 2600, span(x, z), () => 340 * swell(x, z, 900, seed + 7))
    );
  };
  const moss = rgb(0x3b4a2c);
  const rock = rgb(0x5a5a50);
  return {
    country: {
      height,
      surface: (x, z, _h, steep, o) => {
        mixInto(o, moss, rock, ease(0.42, 0.62, steep));
        paint(o, o, grain(x, z, seed, 6));
      },
      from: 40,
      to: 6000,
      standing: plant({
        from: 105, to: 1500, crowd: 0.9, seed: seed + 21,
        kinds: [
          { shape: 'cedar', colour: 0x35502f, tall: [34, 52] },
          { shape: 'cedar', colour: 0x2b4430, tall: [30, 46] },
          { shape: 'spruce', colour: 0x2a3f2d, tall: [28, 44] },
        ],
        grows: () => 0.85,
      }),
    },
    floor: FLOOR_BY_DAY.cedar_switchback,
    bed: 0x5d6253,
    lights: [],
    clearM: 1500,
    mistTop: 46,
    mistM: 260,
  };
};

/** Level in every direction, and all of it standing in black water. */
const cicadaBottoms: Site = ({ basin, seed }) => {
  const water = openWater(basin);
  const bank = 128;
  const wet = (x: number, z: number): boolean =>
    water !== null && pastShore(water, x, z) > 0 && pastShore(water, x, z) < bank + 30 * (swell(x, z, 90, seed) - 0.5);
  // "A small yellow light, a long way off through the trunks. It has to be a porch."
  const porch = at((water?.bearing ?? 0.4) + ROUND_FROM_THE_WATER.porch, 190);
  return {
    country: {
      height: (x, z) => (wet(x, z) ? NO_LAND : 0.2 + 1.4 * swell(x, z, 60, seed)),
      surface: (x, z, _h, _steep, o) => paint(o, rgb(0x39402a), grain(x, z, seed, 5)),
      from: 44,
      to: 900,
      standing: plant({
        from: 80, to: 520, crowd: 0.55, seed: seed + 31,
        kinds: [
          { shape: 'cypress', colour: 0x4a5a3c, tall: [16, 25] },
          { shape: 'cypress', colour: 0x5b6648, tall: [14, 22] },
          { shape: 'broadleaf', colour: 0x3d5230, tall: [9, 15] },
        ],
        // A gap through them, where the porch is.
        grows: (x, z) => (wet(x, z) ? 0.05 : 0.9) * ease(0.008, 0.03, roundFrom(x, z, Math.atan2(porch.z, porch.x))),
      }),
    },
    floor: FLOOR_BY_DAY.cicada_bottoms,
    lights: [
      {
        id: 'the_far_light', ...porch, up: 3.4, colour: 0xffc766, spread: 0.012, overWater: 1,
        // "It comes back on about twenty minutes later." By the sky's clock, which is what minutes are here.
        outFor: { secret: 'cb_the_far_light_goes_out', left: (seconds) => (seconds < 116 ? 0 : 1) },
      },
    ],
    clearM: 1100,
    mistTop: 26,
    mistM: 170,
  };
};

/** "That metre is the only topography for kilometres." */
const copperlineHalt: Site = ({ seed, landmarks, ground = (x, z) => terrainHeight(x, z, seed, 0.7) }) => {
  const post = landmarks?.find(({ id }) => id === 'lamp_post');
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    return (
      0.5 * lumps(x / 70, z / 70, seed) +
      from(6000, 13000, d, () => 760 * swell(x, z, 6000, seed + 3) ** 2 * (0.5 + 0.7 * crags(x, z, 2600, seed + 4)))
    );
  };
  const scrub = rgb(0x8c7b52);
  const dust = rgb(0xa08560);
  const hills = rgb(0x86705c);
  return {
    country: {
      height,
      surface: (x, z, _h, _steep, o) => {
        const d = span(x, z);
        mixInto(o, scrub, dust, ease(0.4, 0.62, swell(x, z, 40, seed + 8, 2)));
        mixInto(o, o, hills, ease(4000, 9000, d));
        paint(o, o, grain(x, z, seed, 14));
      },
      from: 70,
      to: 26000,
      standing: [
        ...plant({
          from: 74, to: 2600, crowd: 0.16, seed: seed + 41,
          kinds: [
            { shape: 'bush', colour: 0x6d7048, tall: [0.9, 1.9] },
            { shape: 'bush', colour: 0x7e7650, tall: [0.7, 1.5] },
          ],
          grows: (x, z) => ease(0.35, 0.7, swell(x, z, 130, seed + 9)),
        }),
        // Aspens, where there were sidings.
        ...plant({
          from: 180, to: 900, crowd: 0.09, seed: seed + 43,
          kinds: [{ shape: 'broadleaf', colour: 0x7f8f4e, tall: [6, 11] }],
          grows: (x, z) => 0.8 * ease(0.62, 0.8, swell(x, z, 260, seed + 6)),
        }),
      ],
    },
    floor: FLOOR_BY_DAY.copperline_halt,
    lights: [
      // The gantry is not in the painting: somebody can walk to it. See `render/line.ts`.
      ...GLASSES.map(({ id, x, z, up }) => ({ id, x, z, up, colour: id === 'signal-red' ? 0xff3b2a : 0x3dff9a, spread: 0.0055, near: true as const })),
      // And look back from there.
      { id: 'our-fire', x: 0, z: 0, up: 0.5, colour: 0xff8a3a, spread: 0.009, near: true, fireFromM: 150 },
      // "You come up the line and there is a light on the lamp post, which has had no lamp for decades."
      ...(post ? [onThePost(onTheBracket(post, ground))] : []),
    ],
    clearM: 24000,
    mistTop: 5,
    mistM: 1900,
  };
};

const onThePost = (flame: { readonly x: number; readonly up: number; readonly z: number }): FarLight => ({
  id: 'the-lamp', ...flame, colour: 0xffb45a, spread: 0.085, near: true, happens: { secret: 'ch_the_lamp_lights', at: () => ({ ...flame, much: 0.9 }) },
});

/** "Long slow swells with peat hags cut into them." Down to the beck, up to the cairn. */
const foxgloveFells: Site = (options) => {
  const { basin, seed } = options;
  const beck = basin?.bearing ?? 2;
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    const uphill = (1 - Math.cos(roundFrom(x, z, beck))) / 2;
    return (
      ease(40, 260, d) * (uphill * 34 - (1 - uphill) * 16) +
      from(260, 950, d, () => 60 + 80 * swell(x, z, 420, seed)) +
      from(900, 3600, d, () => 230 * (0.35 + 0.8 * swell(x, z, 1300, seed + 4))) +
      from(70, 200, d, () => 7 * (swell(x, z, 46, seed + 9) - 0.5))
    );
  };
  const heather = rgb(0x54423f);
  const grass = rgb(0x66633f);
  const bracken = rgb(0x7a5a35);
  const peat = rgb(0x33281f);
  const rock = rgb(0x77787a);
  const cairnAt = at(beck + Math.PI + 0.35, 150);
  return {
    country: {
      height,
      surface: (x, z, _h, steep, o) => {
        const patch = swell(x, z, 85, seed + 13) + 0.22 * (speck(Math.floor(x / 2.4), Math.floor(z / 2.4), seed) - 0.5);
        mixInto(o, heather, grass, ease(0.4, 0.66, patch) * 0.9);
        mixInto(o, o, bracken, ease(0.66, 0.74, swell(x, z, 55, seed + 17)) * 0.8);
        mixInto(o, o, peat, ease(0.7, 0.78, swell(x, z, 24, seed + 19, 2)) * 0.85);
        mixInto(o, o, rock, ease(0.16, 0.3, steep + 0.16 * (crags(x, z, 60, seed + 23) - 0.5)));
        paint(o, o, grain(x, z, seed, 7));
      },
      from: 46,
      to: 9000,
      standing: [{ ...cairnAt, tall: 6, shape: 'cairn', colour: rgb(0x4c4d50), seed }],
    },
    floor: FLOOR_BY_DAY.foxglove_fells,
    bed: 0x6a5338,
    lights: [],
    clearM: 5200,
    mistTop: 22,
    mistM: 420,
  };
};

/** One butte: a cap of hard rock, a wall under it, and what has fallen off the wall. */
function butte(x: number, z: number, cx: number, cz: number, radius: number, tall: number, seed: number): number {
  const dx = x - cx;
  const dz = z - cz;
  const far = span(dx, dz);
  if (far > radius * 2.6) return 0;
  const wall = radius * (0.82 + 0.36 * swell(cx + (dx / far) * 90 || 0, cz + (dz / far) * 90 || 0, 46, seed));
  if (far < wall) return tall * (0.97 + 0.03 * swell(x, z, 60, seed));
  const cliff = 1 - ease(wall, wall + radius * 0.13, far);
  const talus = clamp01(1 - (far - wall) / (radius * 1.35)) ** 1.5;
  return tall * Math.max(cliff, 0.44 * talus);
}

/** "A flat shelf with a drop on one side", and a butte that is "the compass for the whole site". */
const lanternMesa: Site = (options) => {
  const { seed } = options;
  const toward = bearingOf(options, 'the_butte', 4.6);
  const main = { ...at(toward, 1250), radius: 235, tall: 176 };
  const others = [0, 1, 2, 3, 4, 5].map((i) => {
    const away = toward + 0.62 + i * 0.93 + 0.3 * speck(i, 1, seed);
    const distance = 5200 + 5200 * speck(i, 2, seed);
    return { ...at(away, distance), radius: 500 + 900 * speck(i, 3, seed), tall: 170 + 210 * speck(i, 4, seed) };
  });
  const drop = toward + 0.9;
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    const dropped = Math.cos(roundFrom(x, z, drop));
    let h = -ease(60, 420, d) * 34 * clamp01(0.45 + dropped) + ease(80, 700, d) * 12 * clamp01(-dropped);
    h += from(300, 1400, d, () => 26 * (swell(x, z, 500, seed + 2) - 0.5));
    h = Math.max(h, butte(x, z, main.x, main.z, main.radius, main.tall, seed) - 14);
    for (const [i, o] of others.entries()) h = Math.max(h, butte(x, z, o.x, o.z, o.radius, o.tall, seed + i) - 20);
    return Math.max(h, from(12000, 21000, d, () => 520 * swell(x, z, 9000, seed + 8) ** 1.6));
  };
  // "A single warm light near the top of the far butte", on the side of it that is towards you.
  const window = { ...at(toward + 0.045, 1000), up: 143 };
  const litWindow: FarLight = {
    ...window,
    id: 'lit-window',
    colour: 0xffbf73,
    spread: 0.006,
    noticedWithin: 0.24,
    happens: { secret: 'lm_lit_window', at: (seconds) => (seconds < 30 ? { ...window, much: 0.6 } : null) },
  };
  const sand = rgb(0xa86a48);
  const slick = rgb(0xb5714d);
  const wall = rgb(0xa24d33);
  const pale = rgb(0xd8a883);
  const cap = rgb(0x6e4238);
  return {
    country: {
      height,
      surface: (x, z, h, steep, o) => {
        const d = span(x, z);
        mixInto(o, sand, slick, ease(0.4, 0.6, swell(x, z, 60, seed + 5)));
        // Laid down flat, a band at a time, and the same bands on every butte.
        const band = h + 5 * (swell(x, z, 220, seed + 7, 2) - 0.5);
        const layer = speck(Math.floor(band / 9), 3, 77);
        if (h > 18 && steep > 0.08) {
          mixInto(o, o, wall, 0.9);
          paint(o, o, 0.82 + 0.4 * layer);
          if (Math.abs(band - 118) < 9) mixInto(o, o, pale, 0.75);
          if (band > 158) mixInto(o, o, cap, 0.7);
          if (steep > 0.3) paint(o, o, 0.86 + 0.28 * speck(Math.floor(Math.atan2(z, x) * 420), 5, seed));
        }
        paint(o, o, grain(x, z, seed, Math.max(12, d * 0.012)));
      },
      from: 60,
      to: 30000,
      standing: plant({
        from: 90, to: 2400, crowd: 0.1, seed: seed + 51,
        kinds: [
          { shape: 'bush', colour: 0x4d5636, tall: [1.6, 3.6] },
          { shape: 'bush', colour: 0x5e6140, tall: [1.1, 2.6] },
        ],
        grows: (x, z) => 0.8 * ease(0.42, 0.7, swell(x, z, 170, seed + 9)),
      }),
    },
    floor: FLOOR_BY_DAY.lantern_mesa,
    lights: [plane, litWindow],
    clearM: 34000,
    mistTop: 6,
    mistM: 6000,
  };
};

/** How high it is, metres, and how high up in the glass at the top of it the lamp is. */
const LIGHTHOUSE = { tall: 25, lampAt: 22 } as const;

/** Where the land is highest against the sky, about that way: whatever stands there is seen down to its foot. */
function onTheSkyline(height: Country['height'], about: number, nearest: number, furthest: number): { x: number; z: number } {
  const bearing = betweenColumns(about);
  const climb = (d: number): number => (height(Math.cos(bearing) * d, Math.sin(bearing) * d) - EYE) / d;
  let best = nearest;
  for (let d = nearest; d <= furthest; d += 2) if (climb(d) > climb(best)) best = d;
  return at(bearing, best);
}

/** "A cold-water Pacific beach below a headland", and the light on the point. */
const longlightShore: Site = ({ basin, seed }) => {
  const sea = basin ?? { bearing: 0, distanceM: 9.5, depthM: 1.6 };
  /** How far out the land comes at this distance along the beach. */
  const cape = (along: number): number => 480 * ease(330, 760, along) * (1 - ease(900, 1050, along)) - 26 * ease(60, 300, Math.abs(along));
  /** How much of it is headland, and not the back of a beach. */
  const headland = (along: number): number => ease(300, 620, along);
  const land = (x: number, z: number): number => {
    const along = alongShore(sea, x, z);
    // The sea has been at the head of it longest: it has bays in it, and buttresses between them.
    return cape(along) + (14 + 74 * headland(along)) * (swell(x, z, 60 + 90 * headland(along), seed) - 0.5) - pastShore(sea, x, z);
  };
  const height = (x: number, z: number): number => {
    const inland = land(x, z);
    if (inland < 0) return NO_LAND;
    const head = headland(alongShore(sea, x, z));
    // It comes down to the end in two steps.
    const past = pastShore(sea, x, z);
    const down = 1 - 0.3 * ease(330, 372, past) - 0.34 * ease(414, 440, past);
    return (
      ease(0, 26, inland) * 1.4 +
      // Gullies down the back of the beach, and slumps at the foot of each.
      from(20, 60, inland, () => 7 * (1 - head) * (crags(x, z, 34, seed + 5, 3) - 0.45) * (1 - ease(120, 220, inland))) +
      from(24, 90 - 60 * head, inland, () => (15 + 22 * head) * down * (0.75 + 0.5 * swell(x, z, 120, seed + 1))) +
      from(200, 1500, inland, () => 130 * swell(x, z, 700, seed + 2)) +
      from(2500, 9000, span(x, z), () => 720 * swell(x, z, 3600, seed + 3) ** 1.4 * ease(0, 2500, inland))
    );
  };
  // Out at the end of it, and on the edge, where it stands against the sky. It was behind that edge, with its foot in the sea and its lamp shining through forty metres of rock.
  const point = onTheSkyline(height, sea.bearing + ROUND_FROM_THE_WATER.point, 500, 950);
  const sand = rgb(0x8f8668);
  const cliff = rgb(0x857a66);
  const slate = rgb(0x4d4941);
  const rock: Rgb = [0, 0, 0];
  const grass = rgb(0x5d6642);
  const salal = rgb(0x34472f);
  const wood = rgb(0x2b3d30);
  return {
    country: {
      height,
      surface: (x, z, h, steep, o) => {
        mixInto(o, sand, grass, ease(2.5, 6, h + 5 * (swell(x, z, 16, seed + 14) - 0.5)));
        mixInto(o, o, salal, ease(0.46, 0.6, swell(x, z, 21, seed + 15)) * ease(3, 7, h) * 0.9);
        mixInto(o, o, wood, ease(20, 60, h));
        // Laid down flat, and tipped up a little since. Up a cliff it is only how high it is that changes.
        const along = alongShore(sea, x, z);
        const layer = speck(Math.floor((h + 0.035 * along + 5 * swell(x, z, 70, seed + 18)) / 4.2), 3, 77);
        mixInto(rock, slate, cliff, layer);
        mixInto(o, o, rock, ease(0.24, 0.5, steep + 0.2 * (swell(x, z, 9, seed + 16) - 0.5)));
        paint(o, o, steep > 0.4 ? grain(along, h * 1.5, seed, 9) : grain(x, z, seed, 5));
      },
      from: 44,
      to: 16000,
      standing: [
        ...plant({
          from: 100, to: 1900, crowd: 0.72, seed: seed + 61,
          kinds: [
            { shape: 'spruce', colour: 0x2f4836, tall: [13, 23] },
            { shape: 'spruce', colour: 0x3a5440, tall: [10, 19] },
          ],
          grows: (x, z) => {
            const h = height(x, z);
            // Bare at the end of the point, where the wind and the light are.
            return h === NO_LAND ? 0 : ease(6, 14, h) * ease(120, 260, span(x - point.x, z - point.z));
          },
        }),
        ...plant({
          from: 62, to: 700, crowd: 0.4, seed: seed + 63,
          kinds: [
            { shape: 'bush', colour: 0x33452f, tall: [1.4, 3.4] },
            { shape: 'bush', colour: 0x46573a, tall: [1, 2.4] },
          ],
          grows: (x, z) => {
            const h = height(x, z);
            return h === NO_LAND ? 0 : ease(2, 5, h) * ease(0.36, 0.6, swell(x, z, 26, seed + 17));
          },
        }),
        { ...point, tall: LIGHTHOUSE.tall, shape: 'lighthouse', colour: rgb(0xd9d6cb), seed },
      ],
    },
    floor: FLOOR_BY_DAY.longlight_shore,
    lights: [
      {
        id: 'point_light', ...point, up: height(point.x, point.z) + LIGHTHOUSE.lampAt, colour: 0xfff0c8, spread: 0.05, turnsEvery: 9, overWater: 1,
        // It goes on turning in the dark. So when it is there again it is on the beat.
        outFor: { secret: 'ls_light_stutters', left: (seconds) => 1 - ease(0, 0.3, seconds) + ease(40, 40.3, seconds) },
      },
    ],
    clearM: 9000,
    mistTop: 14,
    mistM: 900,
  };
};

/** Shield country: water both sides, a low dark shore, and the island everybody looks at. */
const loonwaterNarrows: Site = ({ basin, seed }) => {
  const lake = basin ?? { bearing: 0, distanceM: 9.5, depthM: 1.6 };
  const facing = lake.bearing + ROUND_FROM_THE_WATER.island;
  const island = at(facing, 330);
  const height = (x: number, z: number): number => {
    const past = pastShore(lake, x, z);
    const fromIsland = span((x - island.x) * 0.8, z - island.z);
    const hump = fromIsland > 58 ? 0 : 11 * (1 - (fromIsland / 58) ** 2) * (0.75 + 0.5 * swell(x, z, 24, seed + 6));
    if (hump > 0.4) return hump;
    const across = 780 + 420 * swell(x, z, 700, seed) - 340 * ease(500, 1500, Math.abs(alongShore(lake, x, z)));
    const inland = past > 0 ? past - across : -past;
    // The lake runs on behind, too, past the end of the point.
    if (past > 0 ? inland < 0 : inland < 20) return past > 0 ? NO_LAND : 0.4;
    return (
      1 +
      from(0, 240, inland, () => 13 * (0.6 + 0.8 * swell(x, z, 210, seed + 2))) +
      from(200, 2600, inland, () => 92 * swell(x, z, 1300, seed + 3))
    );
  };
  // "At the base of the three spruce", on the side that is towards the camp.
  const hearth = { x: island.x - Math.sin(facing) * 10 - Math.cos(facing) * 9, z: island.z + Math.cos(facing) * 10 - Math.sin(facing) * 9 };
  const granite = rgb(0x9c8378);
  const floor = rgb(0x3f4a33);
  const wood = rgb(0x2b3c2e);
  return {
    country: {
      height,
      surface: (x, z, h, _steep, o) => {
        mixInto(o, floor, granite, Math.max(1 - ease(0.8, 2, h), ease(0.6, 0.72, swell(x, z, 17, seed)) * 0.9));
        mixInto(o, o, wood, ease(700, 2200, span(x, z)));
        paint(o, o, grain(x, z, seed, 8));
      },
      from: 46,
      to: 9000,
      standing: [
        ...plant({
          from: 105, to: 2300, crowd: 0.8, seed: seed + 71,
          kinds: [
            { shape: 'spruce', colour: 0x2c4031, tall: [9, 17] },
            { shape: 'spruce', colour: 0x354b36, tall: [8, 15] },
            { shape: 'broadleaf', colour: 0x5a713f, tall: [8, 13] },
          ],
          grows: (x, z) => {
            const h = height(x, z);
            if (h === NO_LAND || span(x - island.x, z - island.z) < 90) return 0;
            return ease(1.2, 3, h) * (0.6 + 0.5 * swell(x, z, 80, seed + 8));
          },
        }),
        // "Three tall spruce on it."
        ...([-15, 3, 17] as const).map((off, i): Standing => ({
          x: island.x - Math.sin(facing) * off,
          z: island.z + Math.cos(facing) * off,
          tall: [19, 25, 16][i]!,
          shape: 'spruce',
          colour: rgb(0x29392d),
          seed: seed + i * 7,
        })),
        ...[-29, -22, -8, 10, 25, 33].map((off, i): Standing => ({
          x: island.x - Math.sin(facing) * off,
          z: island.z + Math.cos(facing) * off,
          tall: 5 + 2.5 * speck(i, 4, seed),
          shape: 'bush',
          colour: rgb(0x344831),
          seed: seed + i * 13,
        })),
      ],
    },
    floor: FLOOR_BY_DAY.loonwater_narrows,
    lights: [islandFire({ ...hearth, up: height(hearth.x, hearth.z) + 0.7 })],
    clearM: 9000,
    mistTop: 5,
    mistM: 1500,
  };
};

/** The country past the lip of the bowl: a wooded valley side, then rock, then snow. */
const RANGES = [
  { offM: 2700, deepM: 900, tall: 150 },
  { offM: 5400, deepM: 1500, tall: 620 },
  { offM: 11000, deepM: 2600, tall: 1750 },
] as const;

/** The night that the middle snowfield does. */
const LETS_GO = 'mc_the_thaw';

/** "Four hundred metres of grey rock closing the bowl", and a lip on the other side. */
const meltwaterCirque: Site = ({ basin, seed, leftHere = [] }) => {
  const tarn = basin?.bearing ?? 0;
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    const off = roundFrom(x, z, tarn);
    // Its two arms come round to either side of the camp and run down.
    const closes = 1 - ease(0.95, 2.25, off);
    let beyond = 0;
    for (let i = 0; i < RANGES.length; i++) {
      const range = RANGES[i]!;
      const near = 1 - Math.abs(d - range.offM) / range.deepM;
      if (near <= 0) continue;
      // Its crest goes up and down along the range; its spurs run down off that.
      const along = range.offM / d;
      const crest = crags(x * along, z * along, range.offM * 0.34, seed + 40 + i, 4);
      const spur = crags(x * along, z * along, range.offM * 0.085, seed + 50 + i, 2);
      beyond = range.tall * (0.3 + 1.15 * crest) * Math.min(1, near * (0.75 + 0.7 * spur));
      break;
    }
    let wall = 0;
    // Past the top of it there is nothing to see until the next range.
    if (closes > 0 && d < 1500) {
      const rib = crags(Math.atan2(z, x) * 210, d * 0.22, 74, seed);
      const reach = d + 105 * (rib - 0.42) - 190 * ease(0.5, 1.9, off);
      wall =
        ease(130, 470, reach) * 46 +
        ease(440, 690, reach) * 214 * (0.84 + 0.32 * rib) +
        from(660, 980, reach, () => 178 * (0.5 + 1.05 * crags(x, z, 210, seed + 3)));
    }
    const water = basin && !basin.halfWidthM ? pastShore(basin, x, z) : -1;
    if (water > 0 && water < 84 && wall < 1.5) return NO_LAND;
    return Math.max((wall + 3 * lumps(x / 40, z / 40, seed + 9)) * closes, beyond) - (1 - closes) * ease(60, 400, d) * 60;
  };
  const granite = rgb(0x85878c);
  const dark = rgb(0x55585f);
  const scree = rgb(0x8e8a84);
  const snow = rgb(0xe6edf4);
  const larch = rgb(0x33463a);
  const bushes = plant({
    from: 90, to: 420, crowd: 0.08, seed: seed + 81,
    kinds: [{ shape: 'bush', colour: 0x4a573a, tall: [1.2, 3] }],
    grows: (x, z) => {
      const h = height(x, z);
      return h === NO_LAND || h > 60 ? 0 : 0.8 * ease(0.45, 0.7, swell(x, z, 40, seed + 19));
    },
  });
  /** Before the night that the middle snowfield lets go, and after it. */
  const bowl = (after: boolean): Country => ({
    height,
    surface: (x, z, h, steep, o) => {
      const d = span(x, z);
      const turn = turnFrom(x, z, tarn);
      mixInto(o, scree, granite, ease(30, 90, h));
      // Cracks and ribs run down it, and the wet ones are black.
      const crack = crags(turn * 260, h * 0.16, 17, seed + 11, 3);
      mixInto(o, o, dark, ease(0.42, 0.8, crack) * ease(0.1, 0.3, steep) * 0.8);
      paint(o, o, grain(turn * 300, h * 0.7, seed, 5));
      // "Three snowfields, high on the headwall."
      let white = d > 1700 ? 0 : snowOn(turn, h, seed, after);
      if (after && d <= 1700 && white <= IS_SNOW) leftOn(turn, h, seed, o);
      // And whatever has caught on the ledges, and lies on the peaks beyond.
      if (h > 150 && steep < 0.2 && lumps(turn * 90, h * 0.12, seed + 16) > 0.66) white = Math.max(white, 0.3);
      if (d > 1700) {
        mixInto(o, larch, granite, ease(170, 300, h + 120 * (swell(x, z, 420, seed + 21, 2) - 0.5)));
        mixInto(o, o, dark, 0.5 * ease(0.4, 0.7, crags(x, z, 380, seed + 22, 2)));
        white = ease(330, 560, h + 260 * (swell(x, z, 700, seed + 20, 2) - 0.5)) * (0.25 + 0.75 * ease(0.42, 0.2, steep));
      }
      if (white > IS_SNOW) paint(o, snow, 0.92 + 0.1 * lumps(turn * 200, h, seed + 18));
    },
    from: 84,
    to: 16000,
    // What was in the way of it is under it.
    standing: after ? bushes.filter(({ x, z }) => fanAt(turnFrom(x, z, tarn), height(x, z), seed) <= 0.2) : bushes,
  });
  const isOver = leftHere.some(({ secretId }) => secretId === LETS_GO);
  return {
    country: bowl(isOver),
    ...(isOver
      ? {}
      : {
          changes: {
            secret: LETS_GO,
            leaves: bowl(true),
            from: tarn + ROUND_FROM_THE_WATER.middleSnow - 0.23,
            to: tarn + ROUND_FROM_THE_WATER.middleSnow + 0.24,
            goes: (seconds, still) => {
              const at = goingOn(seconds, seed, still);
              return (bearing, high, up, out) => at(turnBetween(tarn, bearing), high, up, out);
            },
          },
        }),
    floor: FLOOR_BY_DAY.meltwater_cirque,
    lights: [headlamp(tarn)],
    clearM: 21000,
    mistTop: 10,
    mistM: 5200,
  };
};

/** "A low blue line, forty kilometres off, doubled by the water." */
const mirrorFlats: Site = ({ basin, seed }) => {
  const toward = basin?.bearing ?? 0;
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    if (d < 26000) return basin && pastShore(basin, x, z) > 0 ? NO_LAND : 0;
    const off = turnFrom(x, z, toward);
    // Highest straight across the water, and it comes to an end each way.
    const line = 0.3 + 0.7 * Math.exp(-((off / 0.85) ** 2));
    const up = ease(30000, 41000, d) * (460 + 1500 * line * (0.35 + 0.85 * crags(x, z, 9000, seed)));
    return up * (0.62 + 0.38 * ease(0.16, 0.5, swell(x, z, 30000, seed + 2, 2)));
  };
  // "Far out on the flats, in the direction of nothing." It is the right colour and the right size, and when you put a log on yours it is brighter.
  const nothing = { ...at(toward - 0.75, 2600), up: 1.1 };
  const otherFire: FarLight = {
    ...nothing,
    id: 'the-other-fire',
    colour: 0xff8a3a,
    spread: 0.0085,
    flickers: 0.25,
    asOurs: true,
    overWater: 0.6,
    happens: { secret: 'mf_your_own_light', at: (seconds) => ({ ...nothing, much: ease(0, 5, seconds) }) },
  };
  const salt = rgb(0xb7b2ba);
  const dry = rgb(0xd0ccd0);
  const range = rgb(0x6b6a78);
  return {
    country: {
      height,
      surface: (x, z, _h, _steep, o) => {
        if (span(x, z) > 20000) {
          paint(o, range, grain(x, z, seed, 900));
          return;
        }
        mixInto(o, salt, dry, ease(0.4, 0.62, swell(x, z, 30, seed + 4, 2)));
      },
      from: 60,
      to: 60000,
      standing: [],
    },
    floor: FLOOR_BY_DAY.mirror_flats,
    lights: [truck(toward), truck(toward, true), otherFire],
    clearM: 30000,
    mistTop: 60,
    mistM: 90000,
  };
};

/** "The coulee is a fold twelve metres below the prairie." */
const sweetgrassCoulee: Site = (options) => {
  const { basin, seed } = options;
  const river = basin ?? { bearing: 0, distanceM: 9.5, depthM: 1.2 };
  const rim = (x: number, z: number): number => {
    const past = pastShore(river, x, z);
    // Sixty metres of river, then the outside of the bend, which it has cut
    // straight; behind you the ground goes up the way ground does.
    const bend = 30 * (swell(x, z, 120, seed) - 0.5);
    return past > 0 ? ease(58 + bend, 74 + bend, past) : ease(56 + bend, 190 + bend, -past);
  };
  const height = (x: number, z: number): number => {
    const past = pastShore(river, x, z);
    const up = rim(x, z);
    if (past > 0 && up <= 0) return NO_LAND;
    const d = span(x, z);
    return (
      up * (11.5 + 3 * swell(x, z, 170, seed + 1)) +
      from(300, 2400, d, () => 9 * (swell(x, z, 900, seed + 2) - 0.5)) +
      from(9000, 24000, d, () => 260 * swell(x, z, 8000, seed + 3) ** 2.2)
    );
  };
  const toMill = bearingOf(options, 'windmill', Math.PI);
  const grass = rgb(0xb09a5c);
  const green = rgb(0x8c8a4c);
  const clay = rgb(0xa98a64);
  return {
    country: {
      height,
      surface: (x, z, _h, steep, o) => {
        mixInto(o, grass, green, ease(0.42, 0.68, swell(x, z, 75, seed + 5)));
        mixInto(o, o, clay, ease(0.12, 0.24, steep));
        // The bank is laid down in bands, and the river has been at it.
        paint(o, o, grain(x, z, seed, 6) * (steep > 0.2 ? 0.85 + 0.3 * speck(Math.floor(_h * 1.2), 2, seed) : 1));
      },
      from: 50,
      to: 40000,
      standing: [
        ...plant({
          from: 84, to: 900, crowd: 0.15, seed: seed + 91,
          kinds: [
            { shape: 'broadleaf', colour: 0x6f7f44, tall: [11, 19] },
            { shape: 'broadleaf', colour: 0x5f7040, tall: [8, 14] },
          ],
          // Cottonwoods follow the water, and nothing else out here has any.
          grows: (x, z) => {
            const past = pastShore(river, x, z);
            const near = past > 0 ? past - 66 : -past - 60;
            // And none behind the mill, which is to be seen against the sky.
            const clear = ease(0.18, 0.3, roundFrom(x, z, toMill));
            return near < 0 ? 0 : clear * 0.8 * (1 - ease(20, 90, near)) * ease(0.4, 0.62, swell(x, z, 110, seed + 6));
          },
        }),
      ],
    },
    floor: FLOOR_BY_DAY.sweetgrass_coulee,
    lights: [],
    clearM: 30000,
    mistTop: 5,
    mistM: 2400,
  };
};

/** A cone with its top knocked off. */
function cone(x: number, z: number, cx: number, cz: number, radius: number, tall: number, bite: number): number {
  const far = span(x - cx, z - cz) / radius;
  if (far > 1) return 0;
  const slope = tall * (1 - far) ** 1.25;
  const lip = tall * (1 - bite) ** 1.25;
  return slope > lip ? lip - (slope - lip) * 0.7 : slope;
}

/** A young volcanic plateau: black ground, dunes to the north, and what made it. */
const ashfallBarrens: Site = ({ seed }) => {
  const NORTH = -Math.PI / 2;
  const big = { ...at(NORTH + 0.85, 9000), radius: 5200, tall: 1220 };
  const small = [
    { ...at(NORTH - 0.75, 2300), radius: 330, tall: 118 },
    { ...at(NORTH - 1.05, 2900), radius: 420, tall: 142 },
    { ...at(NORTH + 2.5, 3300), radius: 390, tall: 110 },
  ];
  const height = (x: number, z: number): number => {
    const d = span(x, z);
    const north = Math.cos(roundFrom(x, z, NORTH));
    // Dunes: a long slope up and a short one down, across the wind.
    let h = from(200, 1500, d, () => 14 * swell(x, z, 600, seed + 3));
    if (d < 1500) {
      const run = (x * 0.35 - z * 0.94) / 54 + 1.6 * swell(x, z, 210, seed);
      const saw = run - Math.floor(run);
      const dune = (saw < 0.76 ? saw / 0.76 : (1 - saw) / 0.24) * (0.4 + 0.9 * swell(x, z, 90, seed + 2));
      h += ease(56, 110, d) * (1 - ease(700, 1500, d)) * dune * (2.2 + 9.5 * clamp01(north));
    }
    for (const c of small) h = Math.max(h, cone(x, z, c.x, c.z, c.radius, c.tall, 0.17));
    const peak = cone(x, z, big.x, big.z, big.radius, big.tall, 0.06);
    return peak > h ? Math.max(h, peak * (0.92 + 0.14 * crags(x, z, 1500, seed + 4))) : h;
  };
  const ash = rgb(0x4a4844);
  const pumice = rgb(0x807868);
  const rust = rgb(0x74432f);
  const snow = rgb(0xdfe6ec);
  return {
    country: {
      height,
      surface: (x, z, h, _steep, o) => {
        const d = span(x, z);
        mixInto(o, ash, pumice, ease(0.52, 0.74, swell(x, z, 70, seed + 5)) * 0.7);
        for (const c of small) {
          const far = span(x - c.x, z - c.z) / c.radius;
          if (far < 0.62) mixInto(o, o, rust, ease(0.62, 0.2, far) * 0.9 + 0);
        }
        if (d > 4000) {
          // Snow, with the gullies showing through it.
          const gully = crags(Math.atan2(z - big.z, x - big.x) * 900, h * 0.3, 210, seed + 6, 3);
          if (h > 560 + 520 * gully) paint(o, snow, 0.94 + 0.1 * lumps(x / 90, z / 90, seed));
        }
        paint(o, o, grain(x, z, seed, Math.max(6, d * 0.02)));
      },
      from: 54,
      to: 20000,
      standing: [],
    },
    floor: FLOOR_BY_DAY.ashfall_barrens,
    bed: 0x9a7a4e,
    lights: [],
    clearM: 24000,
    mistTop: 8,
    mistM: 1500,
  };
};

const SITES: Readonly<Record<string, Site>> = {
  pine_hollow: pineHollow,
  cedar_switchback: cedarSwitchback,
  cicada_bottoms: cicadaBottoms,
  copperline_halt: copperlineHalt,
  foxglove_fells: foxgloveFells,
  lantern_mesa: lanternMesa,
  longlight_shore: longlightShore,
  loonwater_narrows: loonwaterNarrows,
  meltwater_cirque: meltwaterCirque,
  mirror_flats: mirrorFlats,
  sweetgrass_coulee: sweetgrassCoulee,
  ashfall_barrens: ashfallBarrens,
};

/** Nothing for a campsite nobody has described: the horizon it always had. */
export function skylineFor(environmentId: string | undefined, options: SkylineOptions): Skyline | null {
  return SITES[environmentId ?? '']?.(options) ?? null;
}

export { EYE };
