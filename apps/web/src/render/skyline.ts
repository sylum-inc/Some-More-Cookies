/**
 * The land beyond the campsite.
 *
 * Past forty metres there was nothing at all: twelve places described by their
 * horizons, and every one of them ended at the same flat edge with the sky
 * behind it. The far butte, "the compass for the whole site", was a dead log.
 *
 * It is painted the way the flying games of 1992 painted country. Walk out from
 * the eye along each column of the picture, remember the highest thing seen so
 * far, and paint whatever comes up over it. Once, on arrival, into a strip that
 * goes all the way round; after that it costs one draw call and two texture
 * reads. Trees and towers are stamped on afterwards, against the depth the walk
 * left behind.
 *
 * What is stored is what is *there*: the colour of the ground, which way it
 * faces, how far off it is and how high. Light and air are put on by the
 * shader, so the same strip has a noon and a sunset, and the water can reflect
 * it by asking the same question the horizon does (`landSeen`).
 *
 * Pure except for the two factories at the end, and tested without a renderer.
 */

import * as THREE from 'three';
import { AIR, AIR_GLSL, QUANTISE_GLSL, followDither, type RenderSettings } from './ps1.js';
import { SKY, SKY_GLSL } from './sky.js';

/* --- The strip ----------------------------------------------------------- */

/**
 * Four and a quarter texels to a degree, all the way round.
 *
 * The game is drawn 240 lines high through a 62 degree lens, which is 3.9
 * pixels to a degree. A little finer than that, so nothing is stretched, and
 * no finer, because anything more would only shimmer.
 */
export const STRIP = {
  width: 1536,
  height: 176,
  /** Elevation of the bottom edge and of the top one, radians. */
  low: -0.02,
  high: -0.02 + (176 / 1536) * Math.PI * 2,
} as const;

const PER_ROW = (STRIP.high - STRIP.low) / STRIP.height;
const PER_COLUMN = (Math.PI * 2) / STRIP.width;

/** How far above the ground the picture is taken from. */
export const EYE = 1.6;

/** A height that says there is no land here to see: open water, out to the sky. */
export const NO_LAND = Number.NEGATIVE_INFINITY;

/** Distances are stored on a scale that doubles, from here, this many times. */
const NEAREST = 40;
const DOUBLINGS = 11;
/** And heights by their square root, up to this. */
const TALLEST = 1600;

export type Rgb = [number, number, number];

/** A stretch of country: what the painter needs to know about anywhere on it. */
export interface Country {
  /** Metres above the campsite's own ground, `x` east and `z` south of the fire. */
  height: (x: number, z: number) => number;
  /**
   * The colour of the ground there, as sRGB in 0..1, written into `out`.
   * `steep` is 0 on the flat and 1 on a wall.
   */
  surface: (x: number, z: number, height: number, steep: number, out: Rgb) => void;
  /** Where the painting starts and stops, metres from the fire. */
  from: number;
  to: number;
  /** What stands on it. */
  standing: readonly Standing[];
}

/** How a thing that stands on the land is drawn, a texel at a time. */
export type StandingShape = 'spruce' | 'pine' | 'cedar' | 'broadleaf' | 'cypress' | 'bush' | 'lighthouse' | 'cairn';

export interface Standing {
  x: number;
  z: number;
  tall: number;
  shape: StandingShape;
  colour: Rgb;
  seed: number;
}

export interface PaintedStrip {
  /** RGBA: the colour of what is there, and whether anything is. */
  what: Uint8Array;
  /** RGBA: which way it faces (x, z), how far off it is, how high it stands. */
  where: Uint8Array;
  /** The top of the land in each column, radians above the level. */
  skyline: Float32Array;
}

/** Bearing of a column's middle, in the scene's own terms: 0 is +X, a quarter turn is +Z. */
export const bearingOfColumn = (column: number): number => (column + 0.5) * PER_COLUMN;
export const columnOfBearing = (bearing: number): number =>
  Math.floor((((bearing / (Math.PI * 2)) % 1) + 1) % 1 * STRIP.width) % STRIP.width;
export const elevationOfRow = (row: number): number => STRIP.low + (row + 0.5) * PER_ROW;

/** Some of the columns, from one of them round to another. */
export interface Columns {
  readonly first: number;
  readonly many: number;
}
const ALL_OF_IT: Columns = { first: 0, many: STRIP.width };
/** Every column with anything of what is between those two bearings in it. */
export const columnsBetween = (from: number, to: number): Columns => {
  const first = Math.floor(from / PER_COLUMN);
  return { first: ((first % STRIP.width) + STRIP.width) % STRIP.width, many: Math.ceil(to / PER_COLUMN) - first };
};

/** The nearest way to this one that falls between two columns, so that what stands there is as wide to the left of it as to the right. */
export const betweenColumns = (bearing: number): number => Math.round(bearing / PER_COLUMN) * PER_COLUMN;

/** How high the land comes that way, radians over the level, without the steps that it is drawn in. */
export function topOfLand({ skyline }: Pick<PaintedStrip, 'skyline'>, bearing: number): number {
  const across = (((bearing / PER_COLUMN - 0.5) % STRIP.width) + STRIP.width) % STRIP.width;
  const left = Math.floor(across);
  const [a, b] = [skyline[left]!, skyline[(left + 1) % STRIP.width]!];
  return a + (b - a) * (across - left);
}

/** How far off what is painted there is, metres: the same as `landAway` in the shaders. Of the sky, as far as anything goes. */
export function awayAt({ what, where }: Pick<PaintedStrip, 'what' | 'where'>, bearing: number, up: number): number {
  const row = Math.max(0, Math.floor((up - STRIP.low) / PER_ROW));
  const o = (row * STRIP.width + columnOfBearing(bearing)) * 4;
  return row >= STRIP.height || what[o + 3]! < 128 ? 1e5 : NEAREST * 2 ** ((where[o + 2]! / 255) * DOUBLINGS);
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The world falls away: a hundred metres of it at forty kilometres. */
const fallsAway = (distance: number): number => (distance * distance) / 1.48e7;

/** Repeatable noise off three numbers, 0..1. */
export function speck(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/*
 * A quarter of a million questions get asked of the noise below for one strip,
 * so its corners are looked up rather than worked out. It repeats every 256
 * lumps, which is further than anybody can see it do so.
 */
const CORNERS = new Float32Array(256 * 256);
for (let i = 0; i < CORNERS.length; i++) CORNERS[i] = speck(i & 255, i >> 8, 0x5eed);

/** Smooth noise over the ground, 0..1, one lump to a unit. */
export function lumps(x: number, z: number, seed: number): number {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const xf = x - fx;
  const zf = z - fz;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const left = (fx + seed * 73) & 255;
  const right = (left + 1) & 255;
  const up = ((fz + seed * 151) & 255) << 8;
  const down = (up + 256) & 0xffff;
  const a = CORNERS[up | left]!;
  const b = CORNERS[up | right]!;
  const c = CORNERS[down | left]!;
  const d = CORNERS[down | right]!;
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** All of it, or only some of its columns, with nothing in the rest. */
export function paintStrip(country: Country, { first, many }: Columns = ALL_OF_IT): PaintedStrip {
  const { width, height } = STRIP;
  const what = new Uint8Array(width * height * 4);
  const where = new Uint8Array(width * height * 4);
  const depth = new Float32Array(width * height).fill(Infinity);
  const skyline = new Float32Array(width).fill(STRIP.low);
  /** The first row in each column with no land in it. */
  const clear = new Int16Array(width);
  const ink: Rgb = [0, 0, 0];

  const put = (at: number, colour: Rgb, nx: number, nz: number, distance: number, tall: number): void => {
    const o = at * 4;
    for (let i = 0; i < 3; i++) what[o + i] = Math.round(clamp01(colour[i]!) * 255);
    what[o + 3] = 255;
    where[o] = Math.round((nx * 0.5 + 0.5) * 255);
    where[o + 1] = Math.round((nz * 0.5 + 0.5) * 255);
    where[o + 2] = Math.round(clamp01(Math.log2(distance / NEAREST) / DOUBLINGS) * 255);
    where[o + 3] = Math.round(Math.sqrt(clamp01(tall / TALLEST)) * 255);
    depth[at] = distance;
  };

  /*
   * The land, a column at a time. How high something looks is compared as rise
   * over run, against the rows' own slopes, so the walk needs no trigonometry.
   */
  const slopes = Float64Array.from({ length: height }, (_, row) => Math.tan(elevationOfRow(row)));
  for (let i = 0; i < many; i++) {
    const column = (first + i) % width;
    const bearing = bearingOfColumn(column);
    const cx = Math.cos(bearing);
    const cz = Math.sin(bearing);
    let row = 0;
    let rose = -Infinity;
    const climbAt = (d: number): number => {
      const top = country.height(cx * d, cz * d);
      return top === NO_LAND ? -Infinity : (top - EYE - fallsAway(d)) / d;
    };
    // Where it is a hill already when it begins, what is lower than that is nearer. All of it used to be the one spot, in a streak straight down.
    const start = climbAt(country.from) > slopes[2]! ? country.from * 0.3 : country.from;
    let before = start;
    for (let d = start; d <= country.to && row < height; d *= 1.045) {
      const climb = climbAt(d);
      /*
       * A cliff climbs through a dozen rows in one stride, and what was painted
       * up the face of it was the pattern of the strides, which is a row of even
       * zigzags. So a stride as steep as that is walked over again in short ones.
       */
      const short = climb - Math.max(rose, slopes[row]!) > 3 * PER_ROW ? 8 : 1;
      const began = before;
      for (let i = 1; i <= short && row < height; i++) {
        const now = i === short ? d : began + ((d - began) * i) / short;
        const up = i === short ? climb : climbAt(now);
        while (row < height && slopes[row]! <= up) {
          // Each row gets the piece of ground it is actually looking at.
          const slope = slopes[row]!;
          const share = rose === -Infinity || up <= rose ? 1 : clamp01((slope - rose) / (up - rose));
          const at = before + (now - before) * share;
          const x = cx * at;
          const z = cz * at;
          const stands = EYE + slope * at + fallsAway(at);
          const step = Math.max(0.8, at * 0.006);
          const here = country.height(x, z);
          const east = country.height(x + step, z);
          const south = country.height(x, z + step);
          let nx = here === NO_LAND || east === NO_LAND ? 0 : (here - east) / step;
          let nz = here === NO_LAND || south === NO_LAND ? 0 : (here - south) / step;
          const long = Math.sqrt(nx * nx + 1 + nz * nz);
          nx /= long;
          nz /= long;
          country.surface(x, z, stands, clamp01(1 - 1 / long), ink);
          put(row * width + column, ink, nx, nz, at, Math.max(0, stands));
          row++;
        }
        if (up > rose) rose = up;
        before = now;
      }
    }
    skyline[column] = STRIP.low + row * PER_ROW;
    clear[column] = row;
  }

  /* And what stands on it, tested against how far off the land is. */
  for (const thing of country.standing) {
    const distance = Math.hypot(thing.x, thing.z);
    const foot = country.height(thing.x, thing.z);
    if (foot === NO_LAND || distance < 1) continue;
    const base = (Math.atan2(foot - EYE - fallsAway(distance), distance) - STRIP.low) / PER_ROW;
    const top = (Math.atan2(foot + thing.tall - EYE - fallsAway(distance), distance) - STRIP.low) / PER_ROW;
    // A tree the strip is not tall enough for would have its top sawn off flat.
    if (top > height - 1) continue;
    const rows = top - base;
    const middle = Math.atan2(thing.z, thing.x) / PER_COLUMN;
    const across = rows * WIDE[thing.shape];
    // Something less than a texel wide is still something: it takes the one.
    const reach = Math.max(0.5, across / 2);
    const rightX = -thing.z / distance;
    const rightZ = thing.x / distance;
    for (let c = Math.floor(middle - reach); c <= Math.ceil(middle + reach); c++) {
      const u = across < 1 ? 0 : (c + 0.5 - middle) / across;
      if (Math.abs(u) > 0.5 || (across < 1 && c !== Math.floor(middle))) continue;
      const column = ((c % width) + width) % width;
      if ((column - first + width) % width >= many) continue;
      for (let r = Math.max(0, Math.floor(base) - 1); r < Math.min(height, Math.ceil(top)); r++) {
        const at = r * width + column;
        if (depth[at]! < distance) continue;
        // Its foot is in the ground: a row of sky between the two of them is some of it.
        const v = (r >= clear[column]! ? Math.max(0, r + 0.5 - base) : r + 0.5 - base) / Math.max(1, rows);
        const shade = SHAPES[thing.shape](u, v, thing.seed, c, r, rows);
        if (shade <= 0) continue;
        ink[0] = thing.colour[0] * shade;
        ink[1] = thing.colour[1] * shade;
        ink[2] = thing.colour[2] * shade;
        // Round: its left side faces left. `right` is the way right is, for
        // somebody looking at it from the fire.
        const turn = clampTurn(u * 1.7);
        const out = Math.sqrt(1 - turn * turn) * 0.8;
        const nx = rightX * turn - (thing.x / distance) * out;
        const nz = rightZ * turn - (thing.z / distance) * out;
        put(at, ink, nx * 0.92, nz * 0.92, distance, Math.max(0, foot + v * thing.tall));
        const above = STRIP.low + (r + 1) * PER_ROW;
        if (above > skyline[column]!) skyline[column] = above;
      }
    }
  }
  return { what, where, skyline };
}

/* --- Something that changes it -------------------------------------------- */

/** How one place in it is, while it is changing. */
export interface Happened {
  /** It is already as it will be. */
  gone: boolean;
  /** How much there is in the air in front of it, 0..1, and how light that is: 0 is rock dust and 1 is snow. */
  much: number;
  light: number;
}

/** The one thing in the country that will not be as it was. */
export interface Change {
  /** How it is when that is over. */
  readonly leaves: Country;
  /** All of it is between these bearings. */
  readonly from: number;
  readonly to: number;
  /** How that is going, so many seconds into it, for each place in there, by which way it is, how high it stands and how high up it is seen. With `still`, without anything moving. */
  readonly goes: (seconds: number, still: boolean) => (bearing: number, high: number, up: number, out: Happened) => void;
}

/** Rock dust and snow, in the air. */
const [ROCK_DUST, SNOW_DUST]: readonly [Rgb, Rgb] = [
  [0.6, 0.61, 0.63],
  [0.9, 0.93, 0.97],
];

/**
 * A few columns of a strip that are painted again and again, for as long as
 * something is coming down them.
 *
 * They are painted once more when everything else is, as they will be when it is
 * over. What there is in between is each dot of the one or of the other, with
 * dust in front of it, which is little enough to do ten times a second.
 */
export class Changing {
  private readonly columns: Columns;
  private readonly was: PaintedStrip;
  private readonly will: PaintedStrip;
  /** The highest row with any land in it, of all of them. */
  readonly rows: number;
  private readonly here: Happened = { gone: false, much: 0, light: 0 };

  constructor(
    private readonly strip: PaintedStrip,
    private readonly change: Change,
  ) {
    this.columns = columnsBetween(change.from, change.to);
    this.will = paintStrip(change.leaves, this.columns);
    let top: number = STRIP.low;
    this.each((column) => (top = Math.max(top, strip.skyline[column]!)));
    this.rows = Math.min(STRIP.height, Math.ceil((top - STRIP.low) / PER_ROW));
    this.was = { ...strip, what: strip.what.slice(0, this.rows * STRIP.width * 4), where: strip.where.slice(0, this.rows * STRIP.width * 4) };
  }

  private each(does: (column: number) => void): void {
    for (let i = 0; i < this.columns.many; i++) does((this.columns.first + i) % STRIP.width);
  }

  /** From which number in the picture's bytes, and how many of them, each row of it is: two of those where it goes over the edge. */
  spans(): { start: number; count: number }[] {
    const { first, many } = this.columns;
    const before = Math.min(many, STRIP.width - first);
    return Array.from({ length: this.rows }, (_, row) => row * STRIP.width * 4).flatMap((row) => [
      { start: row + first * 4, count: before * 4 },
      ...(before < many ? [{ start: row, count: (many - before) * 4 }] : []),
    ]);
  }

  /** Paints it as it is, so many seconds after that began. */
  show(seconds: number, still: boolean): void {
    const { strip, was, will, here, rows } = this;
    const goes = this.change.goes(seconds, still);
    this.each((column) => {
      const bearing = bearingOfColumn(column);
      const [east, south] = [Math.cos(bearing), Math.sin(bearing)];
      for (let row = 0; row < rows; row++) {
        const o = (row * STRIP.width + column) * 4;
        if (!was.what[o + 3]) continue;
        const stands = (was.where[o + 3]! / 255) ** 2 * TALLEST;
        goes(bearing, stands, elevationOfRow(row), here);
        const under = here.gone ? will : was;
        for (let i = 0; i < 3; i++) {
          const dust = (ROCK_DUST[i]! + (SNOW_DUST[i]! - ROCK_DUST[i]!) * here.light) * 255;
          strip.what[o + i] = Math.round(under.what[o + i]! + (dust - under.what[o + i]!) * here.much);
        }
        // What is in the air has the light from over it, and not the shape of the wall it is in front of.
        for (let i = 0; i < 2; i++) {
          const faces = 127.5 - 64 * (i === 0 ? east : south);
          strip.where[o + i] = Math.round(under.where[o + i]! + (faces - under.where[o + i]!) * here.much);
        }
        for (let i = 2; i < 4; i++) strip.where[o + i] = under.where[o + i]!;
      }
    });
  }
}

const clampTurn = (v: number): number => (v < -0.95 ? -0.95 : v > 0.95 ? 0.95 : v);

/* --- What stands on it ---------------------------------------------------- */

/** How wide each is for its height, crown and all. */
const WIDE: Record<StandingShape, number> = {
  spruce: 0.3,
  pine: 0.42,
  cedar: 0.36,
  broadleaf: 0.85,
  cypress: 0.62,
  bush: 1.4,
  lighthouse: 0.25,
  cairn: 0.62,
};

/**
 * One texel of each, given where it is across (-0.5 to 0.5) and up (0 to 1).
 * Nought where there is nothing, otherwise how light it is.
 *
 * They are drawn at the size they come out: a spruce a kilometre off is four
 * texels of dark with a point on it, and nothing here tries to say more.
 */
type Texel = (u: number, v: number, seed: number, column: number, row: number, rows: number) => number;

/** Clumps, at the size a clump comes out: three texels or so, whatever the tree. */
const clump = (seed: number, column: number, row: number, wide = 3.4, high = 2.6): number =>
  lumps(column / wide, row / high, seed & 1023);

/**
 * A fir: skirts of branches, each one wide at its hem and drawn in above it,
 * and dark under the one over it.
 */
const skirts = (narrow: number, trunk: number, bare: number): Texel => (u, v, seed, column, row, rows) => {
  if (v > 1 || v < 0) return 0;
  if (v < bare) return Math.abs(u) < trunk ? 0.55 : 0;
  const up = (v - bare) / (1 - bare);
  const skirt = up * Math.max(3, Math.min(11, rows / 4.6)) + 0.35 * speck(seed, 1, 0);
  const hem = 1 - (skirt % 1);
  const lean = 0.14 * (clump(seed + (u < 0 ? 5 : 0), column, row, 5, 2) - 0.5);
  const half = (1 - up) ** narrow * (0.46 + 0.54 * hem) + lean;
  if (Math.abs(u) * 2 > Math.max(half, 0.9 / Math.max(1, rows * 0.3))) return 0;
  return 0.6 + 0.3 * up + 0.34 * hem * clump(seed + 9, column, row) + (hem < 0.3 ? -0.1 : 0.06);
};

/** Foliage in clumps inside an outline, with the sky coming through near the edge. */
const crowned = (middle: number, deep: number, bare: number, trunk: number, open: number): Texel => (u, v, seed, column, row) => {
  if (v > 1.02 || v < 0) return 0;
  const rise = (v - middle) / deep;
  const inside = 1 - rise * rise - u * u * 4;
  const mass = clump(seed, column, row, 4.2, 3) * 0.62 + clump(seed + 31, column, row, 2, 1.6) * 0.38;
  if (v > bare && inside > mass * open) {
    // Lit on top of each clump, dark in between and underneath.
    const above = clump(seed, column, row + 1.3, 4.2, 3) * 0.62 + clump(seed + 31, column, row + 1.3, 2, 1.6) * 0.38;
    return 0.66 + 0.3 * v + clampTurn((mass - above) * 1.9) * 0.4 + 0.12 * mass;
  }
  return Math.abs(u) < trunk && v < middle ? 0.62 : 0;
};

const SHAPES: Record<StandingShape, Texel> = {
  spruce: skirts(0.9, 0.1, 0.05),
  cedar: skirts(0.62, 0.1, 0.12),
  pine: crowned(0.68, 0.34, 0.36, 0.055, 0.95),
  broadleaf: crowned(0.6, 0.42, 0.2, 0.045, 0.9),
  cypress: (u, v, seed, column, row, rows) => {
    if (v > 1 || v < 0) return 0;
    // Swollen at the water and straight above it.
    const trunk = 0.035 + 0.11 * Math.max(0, 1 - v * 4.5) ** 2;
    if (Math.abs(u) < Math.max(trunk, 0.6 / Math.max(1, rows * 0.62)) && v < 0.86) return v < 0.5 ? 0.98 : 0.8;
    if (v < 0.44) return 0;
    // Flat-topped, in layers with the sky showing between them.
    const wide = Math.min(1, (1 - v) * 3.1 + 0.34);
    const mass = clump(seed, column, row, 5.5, 1.9);
    if (Math.abs(u) * 2 > wide * (0.55 + 0.6 * clump(seed + 3, row, 0, 2.2, 1)) || mass < 0.36) return 0;
    return 0.58 + 0.34 * v + 0.3 * (mass - 0.36);
  },
  bush: (u, v, seed, column, row) => {
    const round = 1 - v ** 2 - (u / 0.5) ** 2;
    return v >= 0 && round > 0.3 * speck(seed, column, row) ? 0.75 + 0.4 * v : 0;
  },
  // White, and dark at the top, where the light in it is somebody else's job. Two texels wide: of a thing one wide you see nothing from most places.
  lighthouse: (_u, v) => (v > 1 || v < 0 ? 0 : v > 0.74 ? 0.3 : 1),
  cairn: (u, v, seed, column, row) => {
    if (v > 1 || v < 0) return 0;
    const half = 0.5 * (1 - v * 0.62) * (0.84 + 0.2 * speck(seed, row, 9));
    return Math.abs(u) < half ? 0.72 + 0.4 * speck(seed, column, row) : 0;
  },
};

/* --- Seeing it ------------------------------------------------------------ */

const nothing = (): THREE.DataTexture => {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  texture.needsUpdate = true;
  return texture;
};
const colour = (): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color(0) });

/**
 * The land, now. One of them, like the sky, because there is one horizon: the
 * strip draws it and the water mirrors it. The light is written every frame by
 * `Campsite.tsx`, from the lamps the rest of the world is lit by.
 */
export const LAND = {
  uLand: { value: nothing() } as THREE.IUniform<THREE.Texture>,
  uLandWhere: { value: nothing() } as THREE.IUniform<THREE.Texture>,
  /** The sun and then the moon: which way each is, and what it is giving. */
  uLandSunWay: { value: new THREE.Vector3(0, 1, 0) } as THREE.IUniform<THREE.Vector3>,
  uLandSun: colour(),
  uLandMoonWay: { value: new THREE.Vector3(0, 1, 0) } as THREE.IUniform<THREE.Vector3>,
  uLandMoon: colour(),
  /** Light from everywhere, from above, and back up off the ground. */
  uLandFill: colour(),
  uLandAbove: colour(),
  uLandBelow: colour(),
  /** Snow lying on it, 0..1. */
  uLandSnow: { value: 0 } as THREE.IUniform<number>,
  /** What reaches level ground out there as a share of what reaches it here. See `lightLand`. */
  uLandShare: { value: new THREE.Color(1, 1, 1) } as THREE.IUniform<THREE.Color>,
  /** And what does reach it here, from all of the lamps but the fire. */
  uLandHere: colour(),
};

/**
 * How much of the lamps' light honest colours want.
 *
 * The sun was set by a clearing whose floor reflects about one per cent, and it
 * is fifteen times what it takes to make white paper white. Bare rock under it
 * was a sheet of paper too.
 */
export const LAND_EXPOSURE = 0.5;

/** The lamps a campsite is lit by. */
export interface Lamps {
  readonly sun: THREE.DirectionalLight;
  readonly moon: THREE.DirectionalLight;
  readonly ambient: THREE.AmbientLight;
  readonly hemisphere: THREE.HemisphereLight;
}

/**
 * Lights the land by the campsite's own lamps, for this frame.
 *
 * All but the moon. The campsite's stands in for eyes that have got used to the
 * dark as well as for the moon, and on a night without one it is at its
 * brightest, so that you can see where you are walking. Nobody walks on the
 * hills. `moonlight` is how much of that lamp is really the moon, and `wet` is
 * what the weather has left of the ground's own brightness.
 */
export function lightLand(lamps: Lamps, moonlight: number, snow: number, wet: number): void {
  const { sun, moon, ambient, hemisphere } = lamps;
  LAND.uLandSunWay.value.copy(sun.position).normalize();
  LAND.uLandSun.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity * LAND_EXPOSURE : 0);
  LAND.uLandMoonWay.value.copy(moon.position).normalize();
  LAND.uLandMoon.value.copy(moon.color).multiplyScalar(moon.visible ? moonlight * LAND_EXPOSURE : 0);
  LAND.uLandFill.value.copy(ambient.color).multiplyScalar(ambient.intensity * LAND_EXPOSURE);
  LAND.uLandAbove.value.copy(hemisphere.color).multiplyScalar(hemisphere.intensity * LAND_EXPOSURE);
  LAND.uLandBelow.value.copy(hemisphere.groundColor).multiplyScalar(hemisphere.intensity * LAND_EXPOSURE);
  LAND.uLandSnow.value = snow;

  const share = LAND.uLandShare.value;
  for (const part of ['r', 'g', 'b'] as const) {
    const common =
      LAND.uLandSun.value[part] * Math.max(0, LAND.uLandSunWay.value.y) + LAND.uLandFill.value[part] + LAND.uLandAbove.value[part];
    const high = Math.max(0, LAND.uLandMoonWay.value.y);
    const here = common / LAND_EXPOSURE + (moon.visible ? moon.color[part] * moon.intensity * high : 0);
    LAND.uLandHere.value[part] = here;
    share[part] = wet * (here > 1e-5 ? (common + LAND.uLandMoon.value[part] * high) / here : LAND_EXPOSURE);
  }
}

const g = (value: number): string => value.toFixed(6);

/** The light there is out there. See `lightLand`. */
export const LAND_LIGHT_GLSL = /* glsl */ `
uniform vec3 uLandSunWay;
uniform vec3 uLandSun;
uniform vec3 uLandMoonWay;
uniform vec3 uLandMoon;
uniform vec3 uLandFill;
uniform vec3 uLandAbove;
uniform vec3 uLandBelow;
uniform vec3 uLandShare;
uniform float uLandSnow;
`;

/** `landThere(dir)` and `landAway(dir)`: whether there is land that way, and how far off. */
export const LAND_THERE_GLSL = /* glsl */ `
uniform sampler2D uLand;
uniform sampler2D uLandWhere;

/* Where in the painting a direction is. Past 1 up is over the top of it. */
vec2 landAt(vec3 dir) {
  float up = (asin(clamp(dir.y, -1.0, 1.0)) - ${g(STRIP.low)}) / ${g(STRIP.high - STRIP.low)};
  return vec2(atan(dir.z, dir.x) / 6.283185, max(up, ${g(0.5 / STRIP.height)}));
}
bool landThere(vec3 dir) {
  vec2 at = landAt(dir);
  return at.y < 1.0 && texture2D(uLand, at).a > 0.5;
}
/* How far off it is, metres. Of the sky, as far as anything goes. */
float landAway(vec3 dir) {
  vec2 at = landAt(dir);
  if (at.y >= 1.0 || texture2D(uLand, at).a < 0.5) return 1.0e5;
  return ${g(NEAREST)} * exp2(texture2D(uLandWhere, at).z * ${g(DOUBLINGS)});
}
`;

/**
 * `landSeen(dir)`: what land there is in a direction, lit, with the air in
 * front of it, ready for the screen. Its alpha is whether there is any.
 *
 * Needs `SKY_GLSL` and `AIR_GLSL` before it.
 */
export const LAND_GLSL = /* glsl */ `
${LAND_THERE_GLSL}
${LAND_LIGHT_GLSL}

vec4 landSeen(vec3 dir) {
  vec2 at = landAt(dir);
  if (at.y >= 1.0) return vec4(0.0);
  vec4 what = texture2D(uLand, at);
  if (what.a < 0.5) return vec4(0.0);
  vec4 there = texture2D(uLandWhere, at);
  vec2 level = there.xy * 2.0 - 1.0;
  vec3 facing = vec3(level.x, sqrt(max(0.0, 1.0 - dot(level, level))), level.y);

  /* Snow goes on what faces up, the way it does in the clearing. */
  vec3 ground = mix(what.rgb, vec3(0.72, 0.77, 0.86), uLandSnow * smoothstep(0.35, 0.85, facing.y));
  vec3 lit = ground * 0.318310 * (
    uLandSun * max(0.0, dot(facing, uLandSunWay))
    + uLandMoon * max(0.0, dot(facing, uLandMoonWay))
    + uLandFill
    + mix(uLandBelow, uLandAbove, facing.y * 0.5 + 0.5)
  );
  #ifdef TONE_MAPPING
    lit = toneMapping(lit);
  #endif
  vec3 seen = linearToOutputTexel(vec4(lit, 1.0)).rgb;

  /*
   * The air. Mist lies on the ground and hills stand up out of it, so how much
   * of it there is depends on how high up the thing you are looking at is; and
   * then there is plain distance, which is what makes a far range blue.
   */
  float away = ${g(NEAREST)} * exp2(there.z * ${g(DOUBLINGS)});
  float stands = there.w * there.w * ${g(TALLEST)} / uAirHaze.z;
  float through = stands > 0.01 ? (1.0 - exp(-stands)) / stands : 1.0;
  float air = max(uAirHaze.w, airBetween(away, through));
  /*
   * It fades to the sky it stands against, not to a fog colour of its own, so
   * that a hill nobody can see any more is not there, rather than being the
   * shape of a hill in grey. Down on the level that is the fog the ground
   * under it is already going into.
   */
  vec3 behind = airToward(dir);
  float aloft = smoothstep(0.0, 0.06, dir.y);
  aloft *= 1.0 - uMist.x;
  if (aloft > 0.0) behind = mix(behind, linearToOutputTexel(vec4(skyBehind(dir, vec3(0.0)), 1.0)).rgb, aloft);
  return vec4(mix(seen, behind, air), 1.0);
}
`;

/** How far off the painting hangs. Behind everything that is really there, in front of the stars. */
export const SKYLINE_DISTANCE = 165;

/** A band all the way round the eye, from below the level to the top of the strip. */
export function createSkylineGeometry(): THREE.BufferGeometry {
  const lowest = -0.16;
  const from = Math.PI / 2 - STRIP.high;
  return new THREE.SphereGeometry(SKYLINE_DISTANCE, 48, 6, 0, Math.PI * 2, from, Math.PI / 2 - lowest - from);
}

/** The strip's two pictures, on the card. Point-sampled: they are pixels. */
export function stripTextures(strip: PaintedStrip): { what: THREE.DataTexture; where: THREE.DataTexture } {
  const [what, where] = [strip.what, strip.where].map((data) => {
    const texture = new THREE.DataTexture(data, STRIP.width, STRIP.height, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  });
  what!.colorSpace = THREE.SRGBColorSpace;
  return { what: what!, where: where! };
}

export function createSkylineMaterial(settings: RenderSettings): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...SKY, ...AIR, ...LAND },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      ${AIR_GLSL}
      ${QUANTISE_GLSL}
      ${LAND_GLSL}
      varying vec3 vDirection;
      void main() {
        vec3 dir = normalize(vDirection);
        vec4 land = landSeen(dir);
        /*
         * Under the level with no land in it is water, further off than the
         * sheet of it that is really there goes. It has the far shore in it.
         */
        if (land.a < 0.5 && dir.y < 0.0) land = landSeen(vec3(dir.x, -dir.y, dir.z));
        if (land.a < 0.5) discard;
        if (uMist.x > 0.0) land.rgb = mix(land.rgb, mistFire(land.rgb, dir, MIST_ENDS, 1.0), uMist.x);
        if (uMistBeam.w > 0.0) land.rgb = mistBeam(land.rgb, dir, MIST_ENDS);
        gl_FragColor = vec4(ps1Quantise(land.rgb, gl_FragCoord.xy), 1.0);
      }
    `,
    side: THREE.BackSide,
    fog: false,
  });
  followDither(material, settings);
  return material;
}
