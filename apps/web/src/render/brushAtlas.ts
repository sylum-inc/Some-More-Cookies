/**
 * The tile the undergrowth is painted with.
 *
 * One tile a campsite, four rows of four cells, a row to each kind of plant
 * that grows there. The catalogue lists at most four:
 *
 *     +-------+-------+-------+-------+
 *     |   A   |   B   |   C   |   D   |  the fourth kind
 *     +-------+-------+-------+-------+
 *     |  ...                          |
 *     +-------+-------+-------+-------+
 *     |   A   |   B   |   C   |   D   |  the first
 *     +-------+-------+-------+-------+
 *
 * Which cell is what is up to the plant: `brush.ts` hangs them.
 *
 * Most cells are leaf, painted grey and given the campsite's own green by the
 * material, the same as the trees. Some have a colour that is the reason they
 * were written down -- white cotton grass on a black moor, thermal moss that
 * is "the only saturated colour in the environment" -- and those are painted
 * in it.
 */

import { Rng } from '@somemore/sim';
import {
  ATLAS_SIZE,
  CELL_SIZE,
  CellPaint,
  hexRgb,
  leafRgb,
  paintTuft,
  paintTwigs,
  toLinear,
  type CellRect,
  type Rgb,
} from './floraAtlas.js';

export const BRUSH_KINDS = [
  'swordfern',
  'devils_club',
  'bracken',
  'rust_bracken',
  'palmetto',
  'salal',
  'heather',
  'alpine_heather',
  'blackbrush',
  'rabbitbrush',
  'lupine',
  'foxglove',
  'lichen',
  'cotton_grass',
  'dune_grass',
  'salt_grass',
  'shortgrass',
  'track_weed',
  'pickleweed',
  'thermal_moss',
  'crust',
  'duckweed',
  'cushion',
  'krummholz',
] as const;
export type BrushKind = (typeof BRUSH_KINDS)[number];

/** Rows in the tile, and so how many kinds one campsite can have. */
export const BRUSH_ROWS = ATLAS_SIZE / CELL_SIZE;

export interface BrushAtlas {
  readonly data: Uint8Array;
  /** Average linear brightness of the leaf cells. */
  readonly leafMean: number;
}

/** Where a cell sits, as texture coordinates pulled just inside its own edge. */
export function brushRect(row: number, column: number): CellRect {
  const inset = 0.04;
  const x = column * CELL_SIZE;
  const y = row * CELL_SIZE;
  return {
    u0: (x + inset) / ATLAS_SIZE,
    v0: (y + inset) / ATLAS_SIZE,
    u1: (x + CELL_SIZE - inset) / ATLAS_SIZE,
    v1: (y + CELL_SIZE - inset) / ATLAS_SIZE,
  };
}

/* -------------------------------------------------------------------------- */
/* Strokes                                                                    */
/* -------------------------------------------------------------------------- */

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Turns a brightness into paint: a leaf's, or something with its own colour. */
type Ink = (tone: number) => Rgb;

/** A ramp through a few paints, dark to light. */
function ink(...hexes: number[]): Ink {
  const paints = hexes.map(hexRgb);
  return (tone) => paints[Math.min(paints.length - 1, Math.max(0, Math.floor(tone * paints.length)))] as Rgb;
}

function line(cell: CellPaint, x0: number, y0: number, x1: number, y1: number, colour: Rgb): void {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i++) cell.dot(lerp(x0, x1, i / steps), lerp(y0, y1, i / steps), colour);
}

/** One long blade with teeth down both sides. */
function frond(cell: CellPaint, rng: Rng, paint: Ink): void {
  for (let x = 0; x < 32; x++) {
    const t = x / 31;
    const reach = 15 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.62);
    cell.dot(x, 16, paint(0.34));
    // Two pixels of leaflet and one of gap: any finer and it is a feather.
    if (x % 3 === 2) continue;
    for (const side of [1, -1]) {
      const length = reach * rng.range(0.82, 1.06);
      for (let k = 1; k <= length; k++) {
        const out = k / length;
        const lit = side > 0 ? lerp(0.55, 1, out) : lerp(0.3, 0.6, out);
        cell.dot(x + k * 0.22, 16 + side * k, paint(lit * (x % 3 === 0 ? 1 : 0.8)));
      }
    }
  }
}

/** A big flat triangle of smaller triangles. */
function brackenFrond(cell: CellPaint, rng: Rng, paint: Ink): void {
  for (let x = 0; x < 31; x++) cell.dot(x, 16, paint(0.3));
  for (let i = 0; i < 7; i++) {
    const x0 = 3 + i * 4;
    const length = 15.5 * Math.pow(1 - i / 7.4, 0.85);
    for (const side of [1, -1]) {
      const reach = length * rng.range(0.86, 1.04);
      for (let k = 0; k <= reach; k++) {
        const out = k / Math.max(1, reach);
        const wide = 2.2 * (1 - out) + 0.4;
        for (let d = -Math.ceil(wide); d <= Math.ceil(wide); d++) {
          // Toothed: every other pixel along its edge is missing.
          if (Math.abs(d) > wide || (Math.abs(d) >= 1 && (k + i) % 2 === 1)) continue;
          const lit = side > 0 ? 0.56 + 0.44 * out : 0.32 + 0.28 * out;
          cell.dot(x0 + k * 0.34 + d, 16 + side * k, paint(lit * (d === 0 ? 1 : 0.84)));
        }
      }
    }
  }
}

/** A maple's leaf seen from above, broad and toothed, its stalk on the left. */
function mapleLeaf(cell: CellPaint, rng: Rng, paint: Ink): void {
  const cx = 11;
  const lobes = [0, 0.72, -0.72, 1.46, -1.46, 2.2, -2.2].map((angle, i) => ({
    angle: angle + rng.range(-0.05, 0.05),
    length: [20.5, 18.5, 18.5, 15, 15, 11.5, 11.5][i]! * rng.range(0.94, 1.03),
  }));
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x - cx;
      const dy = y - 15.5;
      const r = Math.hypot(dx, dy);
      const at = Math.atan2(dy, dx);
      let reach = 0;
      let off = 1;
      for (const lobe of lobes) {
        let d = Math.abs(at - lobe.angle);
        if (d > Math.PI) d = Math.PI * 2 - d;
        // Webbed for two thirds of its reach. Cut any deeper it is not a maple.
        const here = lobe.length * (1 - 0.34 * Math.min(1, Math.pow(d / 0.36, 1.2)) - Math.max(0, d - 0.36) * 1.6);
        if (here > reach) {
          reach = here;
          off = d * r;
        }
      }
      // Toothed round the edge, a pixel in and a pixel out.
      if (r > reach - ((x + y) % 3 === 0 ? 1.3 : 0)) continue;
      // Pale veins down the middle of each finger, and dark in the folds.
      cell.dot(x, y, paint(off < 0.75 ? 0.98 : 0.4 + 0.3 * (r / 20) - Math.min(0.16, off * 0.02) + rng.range(-0.05, 0.08)));
    }
  }
  line(cell, 0, 15.5, cx, 15.5, paint(0.85));
}

/** A ring of paddles, with the drop of steam it is holding in the middle. */
function paddleStar(cell: CellPaint, rng: Rng, paint: Ink, drop: Rgb): void {
  const paddles = 8;
  for (let i = 0; i < paddles; i++) {
    const angle = (i / paddles) * Math.PI * 2 + rng.range(-0.08, 0.08);
    const out = 8.6;
    oval(cell, 15.5 + Math.cos(angle) * out, 15.5 + Math.sin(angle) * out, angle, 6.6 * rng.range(0.88, 1.05), 2.7, i % 2 === 0 ? 0.74 : 0.5, false, paint);
  }
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const) cell.dot(15 + dx, 15 + dy, drop);
}

/** Folded like paper: each ray bright down one side and dark down the other. */
function palmFan(cell: CellPaint, rng: Rng, paint: Ink): void {
  const rays = 15;
  const spread = 1.42;
  const gap = (spread * 2) / (rays - 1);
  const lengths = Array.from({ length: rays }, (_, i) => 24 * (1 - 0.12 * Math.abs(i / (rays - 1) - 0.5) * 2) * rng.range(0.88, 1.03));
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x - 7;
      const dy = y - 15.5;
      const r = Math.hypot(dx, dy);
      const at = Math.atan2(dy, dx);
      const i = Math.round((at + spread) / gap);
      if (i < 0 || i >= rays) continue;
      const length = lengths[i] as number;
      if (r > length || r < 1) continue;
      const off = at + spread - i * gap;
      // Joined for the first half and split into fingers after that.
      const finger = r < length * 0.5 ? 1 : 1 - (r / length - 0.5) * 2;
      if (Math.abs(off) > gap * 0.5 * finger + 0.02) continue;
      cell.dot(x, y, paint(off > 0 ? 0.78 + 0.22 * (r / length) : 0.28 + 0.12 * (r / length)));
    }
  }
  line(cell, 0, 15.5, 8, 15.5, paint(0.5));
}

/** One leaf, long ways along `angle`, with a rib and a shine. */
function oval(cell: CellPaint, x: number, y: number, angle: number, length: number, width: number, tone: number, shine: boolean, paint: Ink): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const reach = Math.ceil(length);
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const a = (i * c + j * s) / length;
      const b = (-i * s + j * c) / width;
      if (a * a + b * b > 1) continue;
      cell.dot(x + i, y + j, paint(shine && b > 0.15 && Math.abs(a) < 0.55 ? 1 : tone * (Math.abs(b) < 0.25 ? 0.82 : b > 0 ? 1.12 : 0.88)));
    }
  }
}

/** Big stiff leaves, back to front, with the shine only on the top ones. */
function waxyLeaves(cell: CellPaint, rng: Rng, paint: Ink): void {
  const count = 62;
  for (let i = 0; i < count; i++) {
    const front = i / count;
    const angle = rng.range(0, Math.PI * 2);
    const out = 12.5 * Math.sqrt(rng.next()) * (1.05 - front * 0.18);
    const y = 15.5 + Math.sin(angle) * out;
    const top = y / 31;
    oval(cell, 15.5 + Math.cos(angle) * out, y, rng.range(-0.7, 0.7) + (rng.chance(0.25) ? 1.3 : 0), rng.range(2.8, 3.9), rng.range(1.4, 2), 0.14 + front * 0.34 + top * 0.2 * front, front > 0.55 && top > 0.5 && rng.chance(0.5), paint);
  }
}

/** Upright sprigs from one root, leafy below and in flower above. */
function sprigs(cell: CellPaint, rng: Rng, o: { count: number; low: number; high: number; from: number; leaf: Ink; flower: Ink }): void {
  for (let i = 0; i < o.count; i++) {
    const spread = (i + rng.next()) / o.count - 0.5;
    const top = rng.range(o.low, o.high) * (1 - Math.abs(spread) * 0.5);
    const foot = 16 + spread * 16;
    const lean = spread * 13 + rng.range(-1.5, 1.5);
    for (let y = 0; y <= top; y++) {
      const t = y / top;
      const x = foot + lean * t;
      if (t < o.from) {
        cell.dot(x, y, o.leaf(0.2 + t * 0.5));
        if (y % 2 === 0) cell.dot(x + (y % 4 === 0 ? 1 : -1), y, o.leaf(rng.range(0.35, 0.85)));
      } else {
        const wide = t > 0.92 ? 0 : 1;
        for (let d = -wide; d <= wide; d++) {
          if (d !== 0 && rng.chance(0.28)) continue;
          cell.dot(x + d, y, o.flower(rng.range(0, 1) * (d === 0 ? 0.9 : 1)));
        }
      }
    }
  }
}

/** Blades arching out of one root, some carrying a seed head. */
function blades(cell: CellPaint, rng: Rng, o: { count: number; arch: number; low: number; paint: Ink; head?: { chance: number; paint: Ink; size: number } }): void {
  for (let i = 0; i < o.count; i++) {
    const way = ((i + rng.next()) / o.count) * 2 - 1;
    const foot = 16 + way * 4;
    const length = 31 * rng.range(o.low, 1) * (1 - Math.abs(way) * 0.16);
    const reach = way * o.arch * rng.range(0.7, 1.15);
    const droop = Math.abs(way) * rng.range(0.1, 0.42);
    const tone = rng.range(0.25, 0.95);
    let x = foot;
    let y = 0;
    for (let k = 0; k <= length; k++) {
      const t = k / length;
      x = foot + reach * t * t;
      y = k - droop * length * t * t;
      cell.dot(x, y, o.paint(tone * (0.55 + 0.5 * t)));
      // Two pixels thick near the root, one after that.
      if (t < 0.3) cell.dot(x + 1, y, o.paint(tone * 0.5));
    }
    if (o.head && rng.chance(o.head.chance)) {
      for (let k = 0; k < o.head.size * o.head.size; k++) {
        const a = rng.range(0, Math.PI * 2);
        const r = o.head.size * 0.5 * Math.sqrt(rng.next());
        cell.dot(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.2, o.head.paint(0.35 + 0.65 * (0.5 + Math.sin(a) * 0.5)));
      }
    }
  }
}

/** Dead-looking twigs going every way at once. */
function scribble(cell: CellPaint, rng: Rng, wood: Ink, leaf: Ink, leaves: number): void {
  const branch = (x: number, y: number, angle: number, length: number, depth: number): void => {
    const x1 = x + Math.cos(angle) * length;
    const y1 = Math.max(0, y + Math.sin(angle) * length);
    line(cell, x, y, x1, y1, wood(rng.range(0.15, 0.95)));
    if (depth === 0) {
      for (let i = 0; i < leaves; i++) cell.dot(x1 + rng.range(-1.6, 1.6), y1 + rng.range(-1.6, 1.6), leaf(rng.next()));
      return;
    }
    const forks = rng.int(2, 3);
    for (let i = 0; i < forks; i++) branch(lerp(x, x1, rng.range(0.5, 1)), lerp(y, y1, rng.range(0.5, 1)), angle + rng.range(-0.95, 0.95), length * rng.range(0.5, 0.8), depth - 1);
  };
  for (let i = 0; i < 9; i++) branch(16 + rng.range(-3, 3), 0, lerp(0.3, 2.84, (i + rng.next()) / 9), rng.range(8, 12), 2);
}

/** Lumps seen from above: moss, lichen, crust, the buttons of a cushion plant. */
function knobs(cell: CellPaint, rng: Rng, o: { count: number; size: readonly [number, number]; spread: number; paint: Ink; speck?: { chance: number; paint: Ink } }): void {
  for (let i = 0; i < o.count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    // Thinning outward, so the edge is separate lumps and not a circle.
    const out = o.spread * Math.pow(rng.next(), 0.6);
    const cx = 15.5 + Math.cos(angle) * out;
    const cy = 15.5 + Math.sin(angle) * out;
    const r = rng.range(o.size[0], o.size[1]) * (1.1 - (out / o.spread) * 0.35);
    const tone = rng.range(0.3, 0.75);
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d > 1) continue;
        cell.dot(cx + dx, cy + dy, o.paint(tone + (dy - dx) * (0.16 / r) - d * d * 0.22 + rng.range(-0.05, 0.05)));
      }
    }
    if (o.speck && rng.chance(o.speck.chance)) cell.dot(cx + rng.range(-1, 1), cy + rng.range(-1, 1), o.speck.paint(rng.next()));
  }
}

/** Bells down a stalk, biggest at the bottom. */
function bells(cell: CellPaint, rng: Rng, o: { stalk: Ink; flower: Ink; wide: number; from: number }): void {
  const lean = rng.range(-1.5, 1.5);
  for (let y = 0; y < 32; y++) {
    const t = y / 31;
    const x = 16 + lean * t;
    cell.dot(x, y, o.stalk(0.4 + t * 0.4));
    cell.dot(x + 1, y, o.stalk(0.2));
    if (t < o.from) {
      if (y % 4 === 0) line(cell, x, y, x + (y % 8 === 0 ? 5 : -5) * (1 - t), y + 3, o.stalk(0.7));
      continue;
    }
    const up = (t - o.from) / (1 - o.from);
    const wide = o.wide * Math.pow(1 - up, 0.7);
    if (y % 3 === 2 && up < 0.85) continue;
    for (let d = -Math.round(wide); d <= Math.round(wide); d++) {
      if (d === 0 && up < 0.8) continue;
      const lip = Math.abs(d) >= Math.round(wide) - 1;
      cell.dot(x + d + (d > 0 ? 1 : 0), y - (lip ? 1 : 0), o.flower(lip ? rng.range(0.7, 1) : rng.range(0.2, 0.7)));
    }
  }
}

/** Fingers in joints, with nothing on the ends of them. */
function joints(cell: CellPaint, rng: Rng, paint: Ink): void {
  for (let i = 0; i < 11; i++) {
    const way = ((i + rng.next()) / 11) * 2 - 1;
    const top = rng.range(15, 30) * (1 - Math.abs(way) * 0.35);
    const red = rng.next();
    for (let y = 0; y <= top; y++) {
      const t = y / top;
      const x = 16 + way * (5 + 8 * t);
      const joint = y % 4 === 0;
      const tone = joint ? 0.1 : 0.25 + 0.45 * t * red + 0.25 * t;
      cell.dot(x, y, paint(tone));
      if (!joint) cell.dot(x + 1, y, paint(tone + 0.16));
    }
  }
}

/* -------------------------------------------------------------------------- */
/* The kinds                                                                  */
/* -------------------------------------------------------------------------- */

interface CellSpec {
  readonly paint: (cell: CellPaint, rng: Rng) => void;
  /** Painted in its own colours, so the campsite's green stays off it. */
  readonly own?: boolean;
}

const LEAF: Ink = leafRgb;
const RUST = ink(0x31170e, 0x502612, 0x743916, 0x915021, 0xa56331);
const HEATHER_LEAF = ink(0x1d2118, 0x2f3524, 0x444d32, 0x59633f);
const HEATHER_BELL = ink(0x3c2540, 0x633c69, 0x8a5790, 0xad7bb0);
const ALPINE_LEAF = ink(0x2b2417, 0x4a3a1f, 0x65562c, 0x74713a);
const ALPINE_BELL = ink(0x5a2b1d, 0x86422a, 0xa95f3c, 0xc4856a);
const SCRUB_WOOD = ink(0x1c1a18, 0x2f2b28, 0x47423c, 0x625b52);
const SAGE = ink(0x3a4035, 0x56604d, 0x78836b, 0x9ba58b, 0xb7bea4);
const GOLD = ink(0x7c5f1c, 0xad8426, 0xd1a63a);
const STRAW = ink(0x55492a, 0x85723f, 0xa9935a, 0xcab67d, 0xe0cf9c);
const DUNE = ink(0x424a2a, 0x6b7341, 0x949559, 0xb9b27a, 0xd6caa0);
/** Sand turned over, damp side up. */
const SCRIBED: Rgb = [84, 74, 60];
const BLEACHED = ink(0x6b5f42, 0x988a63, 0xc0b28a, 0xddd2b0);
const COTTON = ink(0xa8a294, 0xd0cabc, 0xeeeadf, 0xfffdf4);
const SEDGE = ink(0x33331f, 0x54522f, 0x767043, 0x97895a);
// The one saturated colour at its campsite, and still a plant and not a lamp.
const MOSS = ink(0x1d4011, 0x326319, 0x4c8523, 0x6fa836);
const CRUST = ink(0x100d0c, 0x1f1a17, 0x342c27, 0x504640, 0x6b6057);
const LICHEN = ink(0x6f7a63, 0x929d82, 0xb4bda2, 0xd3d9c2);
const DUCKWEED = ink(0x35501b, 0x527529, 0x769c3a, 0x9cbf56);
const CUSHION = ink(0x28381b, 0x425a2a, 0x64803b, 0x89a354);
const BLOSSOM = ink(0xc98aa8, 0xe9c4d3, 0xf6eef0);
const PICKLE = ink(0x3a3c22, 0x5d6231, 0x7d5b36, 0x9d4a3b, 0xbf6353);
const WEED = ink(0x26331d, 0x3e5029, 0x5c713a, 0x7f9352);
const SEED = ink(0x4a2d1a, 0x74492a, 0x9b6a3f);
const LUPINE_LEAF = ink(0x36412f, 0x52614a, 0x76866b, 0x9fae92);
const LUPINE_BELL = ink(0x383a72, 0x5457a0, 0x7d80c6, 0xb0b1e2);
const FOXGLOVE_LEAF = ink(0x27331f, 0x3f5130, 0x5f7446, 0x82976a);
const FOXGLOVE_BELL = ink(0x6a2a57, 0x9a427f, 0xc56ca6, 0xe5a6cd);
const CANE = ink(0x4c3d27, 0x776040, 0xa08560, 0xc3a981);

type Row = readonly [CellSpec, CellSpec, CellSpec, CellSpec];
const four = (spec: CellSpec): Row => [spec, spec, spec, spec];

const ROWS: Record<BrushKind, Row> = {
  swordfern: four({ paint: (c, r) => frond(c, r, LEAF) }),
  bracken: [
    { paint: (c, r) => brackenFrond(c, r, LEAF) },
    { paint: (c, r) => brackenFrond(c, r, LEAF) },
    // The huckleberry in among it.
    { paint: (c, r) => sprigs(c, r, { count: 9, low: 20, high: 31, from: 2, leaf: LEAF, flower: LEAF }) },
    { paint: (c, r) => blades(c, r, { count: 6, arch: 9, low: 0.7, paint: LEAF }) },
  ],
  rust_bracken: [
    { own: true, paint: (c, r) => brackenFrond(c, r, RUST) },
    { own: true, paint: (c, r) => brackenFrond(c, r, RUST) },
    { own: true, paint: (c, r) => brackenFrond(c, r, RUST) },
    { own: true, paint: (c, r) => blades(c, r, { count: 6, arch: 9, low: 0.7, paint: RUST }) },
  ],
  devils_club: [
    { paint: (c, r) => mapleLeaf(c, r, LEAF) },
    { paint: (c, r) => mapleLeaf(c, r, LEAF) },
    { paint: (c, r) => mapleLeaf(c, r, LEAF) },
    {
      own: true,
      // A cane as thick as a thumb, all spines.
      paint: (c, r) => {
        for (let y = 0; y < 32; y++) {
          const x = 15 + Math.sin(y * 0.16) * 1.6;
          for (let d = 0; d < 4; d++) c.dot(x + d, y, CANE(d === 1 ? 0.95 : d === 3 ? 0.2 : 0.55));
          if (r.chance(0.55)) c.dot(x - 1, y, CANE(0.85));
          if (r.chance(0.55)) c.dot(x + 4, y, CANE(0.65));
          if (r.chance(0.2)) c.dot(x + (r.chance(0.5) ? -2 : 5), y, CANE(0.95));
        }
      },
    },
  ],
  palmetto: four({ paint: (c, r) => palmFan(c, r, LEAF) }),
  salal: four({ paint: (c, r) => waxyLeaves(c, r, LEAF) }),
  heather: [
    { own: true, paint: (c, r) => sprigs(c, r, { count: 13, low: 19, high: 31, from: 0.42, leaf: HEATHER_LEAF, flower: HEATHER_BELL }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 11, low: 16, high: 30, from: 0.55, leaf: HEATHER_LEAF, flower: HEATHER_BELL }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 12, low: 15, high: 29, from: 0.8, leaf: HEATHER_LEAF, flower: HEATHER_BELL }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 90, size: [1.2, 2.2], spread: 15, paint: HEATHER_LEAF, speck: { chance: 0.85, paint: HEATHER_BELL } }) },
  ],
  alpine_heather: [
    { own: true, paint: (c, r) => sprigs(c, r, { count: 14, low: 16, high: 29, from: 0.6, leaf: ALPINE_LEAF, flower: ALPINE_BELL }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 14, low: 14, high: 27, from: 0.78, leaf: ALPINE_LEAF, flower: ALPINE_BELL }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 80, size: [1.4, 2.8], spread: 14.5, paint: ALPINE_LEAF, speck: { chance: 0.6, paint: ALPINE_BELL } }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 80, size: [1.4, 2.8], spread: 14.5, paint: ALPINE_LEAF, speck: { chance: 0.45, paint: ALPINE_BELL } }) },
  ],
  blackbrush: four({ own: true, paint: (c, r) => scribble(c, r, SCRUB_WOOD, SAGE, 1) }),
  rabbitbrush: [
    { own: true, paint: (c, r) => sprigs(c, r, { count: 17, low: 21, high: 31, from: 0.84, leaf: SAGE, flower: GOLD }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 16, low: 18, high: 30, from: 0.9, leaf: SAGE, flower: SAGE }) },
    { own: true, paint: (c, r) => scribble(c, r, ink(0x4a4538, 0x6e6a55, 0x8e8b72), SAGE, 9) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 110, size: [1.1, 2], spread: 15, paint: SAGE, speck: { chance: 0.3, paint: GOLD } }) },
  ],
  lupine: [
    { own: true, paint: (c, r) => bells(c, r, { stalk: LUPINE_LEAF, flower: LUPINE_BELL, wide: 3.4, from: 0.42 }) },
    { own: true, paint: (c, r) => bells(c, r, { stalk: LUPINE_LEAF, flower: LUPINE_BELL, wide: 3, from: 0.5 }) },
    { own: true, paint: (c, r) => paddleStar(c, r, LUPINE_LEAF, [236, 244, 248]) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 12, low: 14, high: 25, from: 2, leaf: LUPINE_LEAF, flower: LUPINE_LEAF }) },
  ],
  foxglove: [
    { own: true, paint: (c, r) => bells(c, r, { stalk: FOXGLOVE_LEAF, flower: FOXGLOVE_BELL, wide: 5.4, from: 0.3 }) },
    { own: true, paint: (c, r) => bells(c, r, { stalk: FOXGLOVE_LEAF, flower: FOXGLOVE_BELL, wide: 4.6, from: 0.38 }) },
    { own: true, paint: (c, r) => { for (let i = 0; i < 5; i++) oval(c, 8 + i * 4, 15.5 + r.range(-3, 3), r.range(-0.2, 0.2), 9, 4.6, 0.3 + i * 0.1, false, FOXGLOVE_LEAF); } },
    { own: true, paint: (c, r) => { for (let i = 0; i < 5; i++) oval(c, 8 + i * 4, 15.5 + r.range(-3, 3), r.range(-0.2, 0.2), 9, 4.2, 0.35 + i * 0.1, false, FOXGLOVE_LEAF); } },
  ],
  lichen: [
    { own: true, paint: (c, r) => knobs(c, r, { count: 70, size: [1.4, 3], spread: 14.5, paint: LICHEN }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 54, size: [1.4, 3.2], spread: 15, paint: LICHEN }) },
    { paint: (c, r) => sprigs(c, r, { count: 12, low: 14, high: 28, from: 2, leaf: LEAF, flower: LEAF }) },
    // Blueberry leaves have turned by the end of the summer. Not all of them.
    { own: true, paint: (c, r) => sprigs(c, r, { count: 12, low: 14, high: 27, from: 0.45, leaf: WEED, flower: ink(0x40241c, 0x6c3322, 0x8d4a2b, 0x4c5b87) }) },
  ],
  cotton_grass: four({ own: true, paint: (c, r) => blades(c, r, { count: 13, arch: 9, low: 0.55, paint: SEDGE, head: { chance: 0.62, paint: COTTON, size: 5 } }) }),
  dune_grass: [
    { own: true, paint: (c, r) => blades(c, r, { count: 22, arch: 15, low: 0.62, paint: DUNE, head: { chance: 0.12, paint: STRAW, size: 3 } }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 20, arch: 13, low: 0.55, paint: DUNE, head: { chance: 0.2, paint: STRAW, size: 3 } }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 22, arch: 15, low: 0.5, paint: DUNE }) },
    // "Scribes perfect arcs in the sand around each clump when the wind turns."
    {
      own: true,
      paint: (c, r) => {
        for (const radius of [8, 10.5, 13, 15.2]) {
          const from = r.range(-0.4, 0.4);
          const sweep = r.range(1.5, 2.9);
          for (let a = 0; a < sweep; a += 0.05) c.dot(15.5 + Math.cos(from + a) * radius, 15.5 + Math.sin(from + a) * radius, SCRIBED);
        }
      },
    },
  ],
  salt_grass: four({ own: true, paint: (c, r) => blades(c, r, { count: 14, arch: 10, low: 0.4, paint: BLEACHED }) }),
  shortgrass: [
    { own: true, paint: (c, r) => blades(c, r, { count: 24, arch: 12, low: 0.45, paint: STRAW, head: { chance: 0.34, paint: BLEACHED, size: 3 } }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 22, arch: 14, low: 0.4, paint: STRAW, head: { chance: 0.2, paint: BLEACHED, size: 3 } }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 24, arch: 11, low: 0.45, paint: DUNE, head: { chance: 0.3, paint: STRAW, size: 3 } }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 15, low: 16, high: 28, from: 2, leaf: SAGE, flower: SAGE }) },
  ],
  track_weed: [
    { own: true, paint: (c, r) => bells(c, r, { stalk: WEED, flower: SEED, wide: 2.2, from: 0.5 }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 14, arch: 12, low: 0.4, paint: WEED, head: { chance: 0.4, paint: SEED, size: 3 } }) },
    { own: true, paint: (c, r) => sprigs(c, r, { count: 8, low: 14, high: 30, from: 0.8, leaf: WEED, flower: SEED }) },
    { own: true, paint: (c, r) => blades(c, r, { count: 16, arch: 14, low: 0.35, paint: DUNE }) },
  ],
  pickleweed: four({ own: true, paint: (c, r) => joints(c, r, PICKLE) }),
  thermal_moss: four({ own: true, paint: (c, r) => knobs(c, r, { count: 85, size: [1.5, 3.2], spread: 14.5, paint: MOSS }) }),
  crust: four({ own: true, paint: (c, r) => knobs(c, r, { count: 95, size: [1, 2.3], spread: 15.5, paint: CRUST }) }),
  duckweed: four({ own: true, paint: (c, r) => knobs(c, r, { count: 190, size: [0.6, 1.1], spread: 16, paint: DUCKWEED }) }),
  cushion: [
    { own: true, paint: (c, r) => knobs(c, r, { count: 40, size: [2, 3.6], spread: 13, paint: CUSHION, speck: { chance: 0.6, paint: BLOSSOM } }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 48, size: [1.6, 3], spread: 14, paint: CUSHION }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 36, size: [2, 3.8], spread: 13, paint: CUSHION, speck: { chance: 0.3, paint: BLOSSOM } }) },
    { own: true, paint: (c, r) => knobs(c, r, { count: 48, size: [1.6, 3], spread: 14, paint: CUSHION }) },
  ],
  krummholz: [
    { paint: (c, r) => paintTuft(c, r, 5) },
    { paint: (c, r) => paintTuft(c, r, 6) },
    { paint: (c, r) => paintTuft(c, r, 5) },
    { own: true, paint: (c, r) => paintTwigs(c, r) },
  ],
};

/** Whether a cell carries its own colour. `column` is 0 to 3. */
export function isOwnColour(kind: BrushKind, column: number): boolean {
  return ROWS[kind][column]?.own === true;
}

/** Paints one campsite's undergrowth. The same seed is the same tile. */
export function paintBrushAtlas(kinds: readonly BrushKind[], seed: number): BrushAtlas {
  if (kinds.length > BRUSH_ROWS) throw new Error(`${kinds.length} kinds of undergrowth and ${BRUSH_ROWS} rows to paint them in`);
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  let lit = 0;
  let painted = 0;
  kinds.forEach((kind, row) => {
    ROWS[kind].forEach((spec, column) => {
      const cell = new CellPaint(data, column * CELL_SIZE, row * CELL_SIZE);
      spec.paint(cell, new Rng((seed ^ 0x2f6e2b1) + BRUSH_KINDS.indexOf(kind) * 6151 + column * 7919));
      if (spec.own) return;
      for (let y = 0; y < CELL_SIZE; y++) {
        for (let x = 0; x < CELL_SIZE; x++) {
          const i = ((row * CELL_SIZE + y) * ATLAS_SIZE + column * CELL_SIZE + x) * 4;
          if ((data[i + 3] as number) === 0) continue;
          painted++;
          lit += 0.2126 * toLinear(data[i] as number) + 0.7152 * toLinear(data[i + 1] as number) + 0.0722 * toLinear(data[i + 2] as number);
        }
      }
    });
  });
  return { data, leafMean: painted > 0 ? lit / painted : 1 };
}
