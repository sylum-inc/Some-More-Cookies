/**
 * The tiles the wood is painted with: bark on the left, foliage on the right.
 *
 * Every campsite's manifest names what grows there, and for a long time one
 * cone was drawn at all of them. What tells a birch from a hemlock at three
 * hundred and twenty pixels across is not its polygons: it is a white trunk
 * with black dashes on it, or a bough with a ragged hanging edge. That is
 * texture work, and it is how the handhelds this game looks like did trees — a
 * few big quads with holes cut in them.
 *
 * One 128-pixel tile per kind of tree, split down the middle so that a whole
 * tree is one material and one draw call:
 *
 *     0            64      96      128
 *     +-------------+-------+-------+ 128
 *     |             | mass  | veil  |
 *     |    bark     +-------+-------+  96
 *     |  (repeats   |leader | twigs |
 *     |  up the     +-------+-------+  64
 *     |  trunk)     |boughC |boughD |
 *     |             +-------+-------+  32
 *     |             |boughA |boughB |
 *     +-------------+-------+-------+   0
 *
 * Rows run upwards, so "up" in a cell is up on the tree. Boughs hang from the
 * left edge of their cell and reach right; a leader stands on its bottom edge;
 * a veil hangs from its top.
 *
 * Painted into plain bytes rather than onto a canvas, so there is no image
 * file (ADR-0002), no browser needed to test what was painted, and no
 * antialiasing to undo afterwards.
 */

import { Rng } from '@somemore/sim';

export const ATLAS_SIZE = 128;
export const BARK_WIDTH = 64;
export const CELL_SIZE = 32;
/**
 * No trunk with plates on it is big enough round to use all of them. From this
 * column on there is bare wood instead, for one of those that has lost its bark.
 */
export const BARE_FROM = 42;

export type BarkKind =
  | 'plated'
  | 'fibrous'
  | 'flaky'
  | 'furrowed'
  | 'birch'
  | 'aspen'
  | 'weathered';

export type LeafKind = 'tuft' | 'spray' | 'fringe' | 'leaf' | 'feather' | 'willow';

/** Which square of the foliage half. The order is the layout above. */
export const FLORA_CELLS = [
  'boughA',
  'boughB',
  'boughC',
  'boughD',
  'leader',
  'twigs',
  'mass',
  'veil',
] as const;
export type FloraCell = (typeof FLORA_CELLS)[number];

export interface FloraAtlas {
  /** RGBA, sRGB bytes, bottom row first. */
  readonly data: Uint8Array;
  /** Average linear brightness of the painted bough pixels. */
  readonly leafMean: number;
  /** Average linear colour of the bark. */
  readonly barkMean: readonly [number, number, number];
}

/** A cell, as texture coordinates. */
export interface CellRect {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

/** Where a cell sits, as texture coordinates pulled just inside its own edge. */
export function cellRect(cell: FloraCell): CellRect {
  const index = FLORA_CELLS.indexOf(cell);
  const inset = 0.04;
  const x = BARK_WIDTH + (index % 2) * CELL_SIZE;
  const y = Math.floor(index / 2) * CELL_SIZE;
  return {
    u0: (x + inset) / ATLAS_SIZE,
    v0: (y + inset) / ATLAS_SIZE,
    u1: (x + CELL_SIZE - inset) / ATLAS_SIZE,
    v1: (y + CELL_SIZE - inset) / ATLAS_SIZE,
  };
}

/* -------------------------------------------------------------------------- */
/* Colour                                                                     */
/* -------------------------------------------------------------------------- */

function toByte(linear: number): number {
  const c = Math.min(1, Math.max(0, linear));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

export function toLinear(byte: number): number {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export type Rgb = readonly [number, number, number];

/**
 * A foliage tone, 0..1 in linear light, as a colour.
 *
 * Nearly grey on purpose: the campsite's own foliage colour is multiplied in
 * by the material, and the tile only says how lit each needle is. The one
 * thing it adds is a drift, cool in the shadows and yellow in the lit tips,
 * which is what a leaf does and what stops a crown being one green.
 */
export function leafRgb(tone: number): Rgb {
  const t = Math.min(1, Math.max(0, tone));
  return [toByte(t * (0.84 + 0.3 * t)), toByte(t), toByte(t * (1.16 - 0.5 * t))];
}

export function hexRgb(hex: number): Rgb {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

/** Blends two paints in a few steps, so a trunk has a palette and not a ramp. */
function blend(a: number, b: number, t: number, steps = 5): Rgb {
  const k = Math.round(Math.min(1, Math.max(0, t)) * steps) / steps;
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  return [Math.round(ar + (br - ar) * k), Math.round(ag + (bg - ag) * k), Math.round(ab + (bb - ab) * k)];
}

/* -------------------------------------------------------------------------- */
/* Drawing                                                                    */
/* -------------------------------------------------------------------------- */

/** One 32-pixel square of foliage. Anything never painted stays a hole. */
export class CellPaint {
  constructor(
    private readonly data: Uint8Array,
    private readonly x0: number,
    private readonly y0: number,
  ) {}

  /** A pixel in a colour of its own. */
  dot(x: number, y: number, [r, g, b]: Rgb): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= CELL_SIZE || py >= CELL_SIZE) return;
    const i = ((this.y0 + py) * ATLAS_SIZE + this.x0 + px) * 4;
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = 255;
  }

  /** A pixel of leaf, as bright as `tone`, in whatever green this campsite is. */
  put(x: number, y: number, tone: number): void {
    this.dot(x, y, leafRgb(tone));
  }

  /** A stroke whose tone runs from one end to the other. */
  stroke(x0: number, y0: number, x1: number, y1: number, from: number, to = from): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, from + (to - from) * t);
    }
  }
}

/**
 * A conifer's bough, seen from the side: short twigs hanging off a spine.
 *
 * Built twig by twig rather than as an outline with noise on it. Each twig has
 * its own length and its own tone and leans toward the tip, so the lower edge
 * is a row of points of different sizes — a saw blade with even teeth is the
 * thing that reads as a drawn Christmas tree.
 */
function paintSpray(cell: CellPaint, rng: Rng, thick: number, droop: number, twig: number): void {
  const spine = (x: number): number => 20 - droop * (x / 31) * (x / 31);
  let x = 0;
  while (x < 31) {
    const width = twig + rng.int(-1, 1);
    const along = Math.min(1, (x + width / 2) / 31);
    // Widest a third of the way out, and gone at the tip.
    const envelope = Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + along * 0.84)), 0.7);
    const length = Math.max(1, thick * envelope * rng.range(0.55, 1.15));
    const tone = rng.range(0.26, 0.5);
    const missing = rng.chance(0.1);
    for (let dx = 0; dx < width && x + dx < 32; dx++) {
      const px = x + dx;
      const top = spine(px);
      const reach = missing ? 1 : length * (0.32 + (0.68 * (dx + 1)) / width);
      const above = Math.round(envelope * thick * 0.28 * rng.range(0.2, 1));
      for (let y = Math.round(top - reach); y <= Math.round(top) + above; y++) {
        const depth = (Math.round(top) + above - y) / Math.max(1, reach + above);
        // Lit along the top, darkest where the twigs leave the spine, and a
        // little light again at the hanging tips.
        const lit = depth < 0.14 ? 0.95 : depth < 0.32 ? 0.62 : depth > 0.86 ? tone * 1.25 : tone;
        cell.put(px, y, lit * rng.range(0.86, 1.08));
      }
    }
    x += width;
  }
}

/** Pine: bottle-brush tufts at the ends of a forking twig. */
export function paintTuft(cell: CellPaint, rng: Rng, tufts: number): void {
  cell.stroke(0, 14, 25, 17, 0.2, 0.3);
  for (let k = 0; k < tufts; k++) {
    const along = (k + 0.7) / tufts;
    const cx = 5 + along * 21 + rng.range(-1.5, 1.5);
    const cy = 15.5 + (k % 2 === 0 ? 1 : -1) * rng.range(1.5, 6) * (1.1 - along * 0.6);
    cell.stroke(cx - 6, 14 + along * 2, cx, cy, 0.2, 0.3);
    const rays = 17;
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const length = rng.range(3.6, 6.6);
      const up = Math.sin(angle);
      const lit = up > 0.25 ? rng.range(0.66, 1) : up > -0.35 ? rng.range(0.4, 0.62) : rng.range(0.2, 0.34);
      cell.stroke(cx, cy, cx + Math.cos(angle) * length, cy + Math.sin(angle) * length, 0.24, lit);
    }
  }
}

/** Cedar: a curtain of flat sprays hanging off an arched limb. */
function paintFringe(cell: CellPaint, rng: Rng, droop: number): void {
  const spine = (x: number): number => 27 - droop * Math.pow(x / 31, 2);
  for (let x = 0; x < 32; x++) {
    const along = x / 31;
    const top = spine(x);
    const envelope = 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.2 + along * 0.75));
    cell.put(x, top, 0.5);
    cell.put(x, top - 1, 0.34);
    if (rng.chance(0.18)) continue;
    const length = Math.max(2, 17 * envelope * rng.range(0.4, 1) * (1 - along * 0.35));
    const tone = rng.range(0.26, 0.56);
    const lean = rng.range(0.02, 0.2);
    for (let k = 0; k < length; k++) {
      const down = k / length;
      const lit = down < 0.16 ? 0.9 : down > 0.84 ? tone * 1.35 : tone * (0.82 + 0.3 * (1 - down));
      cell.put(x + k * lean, top - k, lit * rng.range(0.88, 1.1));
    }
  }
}

/**
 * Broadleaves: a clump of overlapping leaves, painted back to front.
 *
 * Back to front is the whole trick. The dark leaves go down first and the lit
 * ones land on top of them, so the clump has an inside, and sky shows through
 * wherever nothing landed.
 */
function paintLeaves(cell: CellPaint, rng: Rng, count: number, size: number, spread: number): void {
  // One lobe in the middle and a ring round it, so the clump fills its square
  // and its edge is a row of bumps rather than a circle.
  const ring = rng.range(0, Math.PI * 2);
  const lobes = Array.from({ length: 7 }, (_, i) => {
    const out = i === 0 ? 0 : rng.range(6.2, 9.4) * spread;
    const angle = ring + (i / 6) * Math.PI * 2 + rng.range(-0.35, 0.35);
    return { x: 15.5 + Math.cos(angle) * out, y: 15.5 + Math.sin(angle) * out, r: rng.range(4.6, 7.4) };
  });
  for (let i = 0; i < count; i++) {
    const front = i / count;
    const lobe = lobes[rng.int(0, lobes.length - 1)] ?? { x: 16, y: 16, r: 7 };
    const angle = rng.range(0, Math.PI * 2);
    const reach = lobe.r * Math.sqrt(rng.next()) * (1.2 - front * 0.3);
    const x = lobe.x + Math.cos(angle) * reach;
    const y = lobe.y + Math.sin(angle) * reach;
    const height = Math.min(1, Math.max(0, y / 31));
    const tone = 0.15 + front * 0.42 + height * 0.3 * front + rng.range(-0.05, 0.14);
    const wide = rng.chance(0.5);
    const w = size + (wide ? 1 : 0);
    const h = size + (wide ? 0 : 1);
    for (let dx = 0; dx < w; dx++) {
      for (let dy = 0; dy < h; dy++) {
        // One corner off, which is all the shape a three-pixel leaf can have.
        if (dx === w - 1 && dy === 0 && w > 2) continue;
        cell.put(x + dx, y + dy, tone * (dy === h - 1 ? 1.22 : 0.92));
      }
    }
  }
}

/** Cypress: soft, flat, feathery, and thin enough to see the evening through. */
function paintFeather(cell: CellPaint, rng: Rng): void {
  const plumes = 5;
  cell.stroke(0, 15, 27, 18, 0.24, 0.34);
  for (let k = 0; k < plumes; k++) {
    // Alternately above and below the twig they hang on, spreading like a hand.
    const from = 2 + k * 4.6 + rng.range(-1, 1);
    const side = k % 2 === 0 ? 1 : -1;
    const y0 = 15 + from * 0.1;
    const length = rng.range(12, 17) * (1 - k * 0.06);
    const angle = side * rng.range(0.3, 0.72) + 0.05;
    for (let i = 0; i <= length; i++) {
      const t = i / length;
      const x = from + Math.cos(angle) * i;
      const y = y0 + Math.sin(angle) * i - t * t * 1.5;
      const reach = 1 + 3.4 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8));
      cell.put(x, y, 0.34);
      // Every other pixel of the stalk throws a needle each way.
      if (i % 2 === 0) {
        cell.stroke(x, y, x + reach * 0.5, y + reach, 0.46, rng.range(0.66, 1));
        cell.stroke(x, y, x + reach * 0.5, y - reach, 0.34, rng.range(0.24, 0.44));
      }
    }
  }
}

/** Willow: long narrow leaves off an arching wand. */
function paintWillow(cell: CellPaint, rng: Rng): void {
  for (let k = 0; k < 3; k++) {
    const base = 9 + k * 5 + rng.range(-1, 1);
    const crest = base + rng.range(7, 11);
    const end = rng.range(26, 31);
    for (let x = 0; x <= end; x++) {
      const t = x / end;
      const y = base + Math.sin(Math.PI * Math.min(1, t * 0.78)) * (crest - base) - t * t * 7;
      cell.put(x, y, 0.3);
      if (x % 2 === 0 && x > 2) {
        cell.stroke(x, y, x + 3, y - rng.range(3, 6), 0.36, rng.range(0.42, 0.66));
        if (rng.chance(0.7)) cell.stroke(x, y, x + 3, y + rng.range(1.5, 3.5), 0.5, rng.range(0.72, 1));
      }
    }
  }
}

/** Bare twigs, forking. Dead limbs, and the lower trunks of live pines. */
export function paintTwigs(cell: CellPaint, rng: Rng): void {
  const branch = (x: number, y: number, angle: number, length: number, depth: number): void => {
    const x1 = x + Math.cos(angle) * length;
    const y1 = y + Math.sin(angle) * length;
    const tone = depth === 0 ? 0.62 : 0.5 + rng.range(-0.08, 0.14);
    cell.stroke(x, y, x1, y1, tone, tone * 1.2);
    // Two pixels thick near the trunk, or a limb is the same line as its twigs.
    if (depth === 0) cell.stroke(x, y - 1, x + (x1 - x) * 0.6, y - 1 + (y1 - y) * 0.6, 0.34);
    if (depth >= 3) return;
    const forks = depth === 0 ? 3 : 2;
    for (let i = 0; i < forks; i++) {
      const at = depth === 0 ? 0.35 + i * 0.3 : rng.range(0.45, 0.95);
      const side = i % 2 === 0 ? 1 : -1;
      branch(
        x + (x1 - x) * at,
        y + (y1 - y) * at,
        angle + side * rng.range(0.4, 0.95),
        length * rng.range(0.42, 0.62),
        depth + 1,
      );
    }
  };
  branch(0, 15, rng.range(-0.05, 0.2), 20, 0);
  branch(0, 13, rng.range(-0.55, -0.3), 13, 1);
}

/** The top of the tree: a narrow ragged spire, or a round tufted one. */
function paintLeader(cell: CellPaint, rng: Rng, kind: LeafKind): void {
  if (kind === 'leaf' || kind === 'willow') {
    paintLeaves(cell, rng, 150, 2, 0.8);
    return;
  }
  const blunt = kind === 'tuft' || kind === 'feather';
  let left = 0;
  let right = 0;
  for (let y = 0; y < 32; y++) {
    const t = y / 31;
    const half = blunt ? 8.5 * Math.pow(1 - t, 0.45) : 9.5 * Math.pow(1 - t, 0.92);
    // A new twig on each side every few rows; between them the edge falls away.
    if (y % 4 === 0) left = rng.range(0.38, 1.2);
    if (y % 4 === 2) right = rng.range(0.38, 1.2);
    const row = 1 - (y % 4) * 0.15;
    const x0 = 16 - half * left * row;
    const x1 = 16 + half * right * row;
    for (let x = Math.round(x0); x <= Math.round(x1); x++) {
      const across = (x - x0) / Math.max(1, x1 - x0);
      const edge = y % 4 === 3 ? 0.92 : 0.4;
      cell.put(x, y, edge * (1.1 - across * 0.4) * rng.range(0.8, 1.1));
    }
    cell.put(16, y, 0.32);
  }
}

/** The dark inside of a crown, so a tree is not a set of boughs with sky between. */
function paintMass(cell: CellPaint, rng: Rng): void {
  let left = 0;
  let right = 0;
  for (let y = 0; y < 32; y++) {
    const t = y / 31;
    // Rounded at the foot and drawn in at the top; its edges step in and out in
    // short runs, because an edge that is ragged by the pixel reads as noise
    // and one ragged by the bough reads as boughs.
    const body = Math.min(1, Math.pow(t * 5.5, 0.6)) * Math.min(1, Math.pow((1 - t) * 3.2, 0.6));
    if (y % 3 === 0) left = rng.range(0.55, 1.08);
    if (y % 3 === 1) right = rng.range(0.55, 1.08);
    for (let x = 0; x < 32; x++) {
      const off = x - 15.5;
      if (off < 0 ? -off > 15 * body * left : off > 15 * body * right) continue;
      if (rng.chance(0.06)) continue;
      cell.put(x, y, rng.chance(0.14) ? rng.range(0.34, 0.5) : rng.range(0.12, 0.26));
    }
  }
}

/** Moss hanging in strands from the top edge of the cell. */
function paintVeil(cell: CellPaint, rng: Rng): void {
  let x = 1;
  while (x < 31) {
    const width = rng.int(1, 3);
    const middle = 1 - Math.abs(x - 15.5) / 17;
    const length = Math.min(31, 8 + 23 * middle * rng.range(0.45, 1.1));
    const phase = rng.range(0, 6);
    const tone = rng.range(0.34, 0.66);
    for (let k = 0; k <= length; k++) {
      const down = k / length;
      const sway = Math.sin(k * 0.3 + phase) * 1.1 * down;
      const thin = down > 0.62 ? 1 : width;
      for (let dx = 0; dx < thin; dx++) {
        cell.put(x + dx + sway, 31 - k, tone * (dx === 0 ? 1.2 : 0.78) * (1.1 - down * 0.35));
      }
    }
    x += width + (rng.chance(0.4) ? 1 : 0);
  }
}

const BOUGH_PAINTERS: Record<LeafKind, (cell: CellPaint, rng: Rng, index: number) => void> = {
  tuft: (cell, rng, index) => paintTuft(cell, rng, 4 + (index % 2)),
  spray: (cell, rng, index) => paintSpray(cell, rng, 10 + index, 4 + index * 2.4, 5),
  fringe: (cell, rng, index) => paintFringe(cell, rng, 5 + index * 2.6),
  leaf: (cell, rng, index) => paintLeaves(cell, rng, 205 + index * 12, 2, 1),
  feather: (cell, rng) => paintFeather(cell, rng),
  willow: (cell, rng) => paintWillow(cell, rng),
};

/* -------------------------------------------------------------------------- */
/* Bark                                                                       */
/* -------------------------------------------------------------------------- */

const BARK_HEIGHT = ATLAS_SIZE;

/** Value noise that meets itself at both edges of the tile. */
function tileNoise(x: number, y: number, cellsX: number, cellsY: number, seed: number): number {
  const fx = (x / BARK_WIDTH) * cellsX;
  const fy = (y / BARK_HEIGHT) * cellsY;
  const xi = Math.floor(fx);
  const yi = Math.floor(fy);
  const u = fx - xi;
  const v = fy - yi;
  const at = (i: number, j: number): number => {
    const wx = ((i % cellsX) + cellsX) % cellsX;
    const wy = ((j % cellsY) + cellsY) % cellsY;
    let h = Math.imul(wx + 1, 0x27d4eb2d) ^ Math.imul(wy + 1, 0x165667b1) ^ seed;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
    return ((h ^ (h >>> 13)) >>> 0) / 0xffffffff;
  };
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * su;
  const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * su;
  return a + (b - a) * sv;
}

type BarkPainter = (rng: Rng, seed: number) => (x: number, y: number) => Rgb;

/** Strips running up the trunk, their edges, and which one a pixel is in. */
function strips(rng: Rng, min: number, max: number): { index: (x: number) => number; into: (x: number) => number } {
  const starts: number[] = [0];
  for (;;) {
    const next = (starts[starts.length - 1] as number) + rng.int(min, max);
    if (next > BARK_WIDTH - min) break;
    starts.push(next);
  }
  const find = (x: number): number => {
    const wrapped = ((x % BARK_WIDTH) + BARK_WIDTH) % BARK_WIDTH;
    let i = starts.length - 1;
    while (i > 0 && (starts[i] as number) > wrapped) i--;
    return i;
  };
  return {
    index: find,
    into: (x) => (((x % BARK_WIDTH) + BARK_WIDTH) % BARK_WIDTH) - (starts[find(x)] as number),
  };
}

const BARK_PAINTERS: Record<BarkKind, BarkPainter> = {
  /** Lodgepole: small loose scales, orange where they are fresh and grey where not. */
  plated: (rng, seed) => {
    const points = Array.from({ length: 210 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.range(0, BARK_HEIGHT),
      tone: rng.next(),
      grey: rng.chance(0.55),
    }));
    return (x, y) => {
      let near = Infinity;
      let second = Infinity;
      let owner = points[0] as (typeof points)[number];
      for (const p of points) {
        let dx = Math.abs(x - p.x);
        let dy = Math.abs(y - p.y);
        if (dx > BARK_WIDTH / 2) dx = BARK_WIDTH - dx;
        if (dy > BARK_HEIGHT / 2) dy = BARK_HEIGHT - dy;
        // Scales are taller than they are wide.
        const d = Math.hypot(dx * 1.5, dy * 0.82);
        if (d < near) {
          second = near;
          near = d;
          owner = p;
        } else if (d < second) second = d;
      }
      const gap = second - near;
      if (gap < 1.05) return hexRgb(0x2f2520);
      const lit = gap < 2.6 && y > owner.y ? 0.35 : 0;
      const wear = tileNoise(x, y, 4, 6, seed) * 0.3;
      return owner.grey
        ? blend(0x6f655b, 0xa09487, owner.tone * 0.6 + lit + wear)
        : blend(0x65493a, 0xa27a5a, owner.tone * 0.6 + lit + wear);
    };
  },

  /** Redcedar: long shreds of bark running straight up, reddish and dry. */
  fibrous: (rng, seed) => {
    const strip = strips(rng, 3, 6);
    const breaks = Array.from({ length: 24 }, () => rng.int(0, BARK_HEIGHT - 1));
    return (x, y) => {
      const wx = x + Math.round((tileNoise(x, y, 2, 8, seed) - 0.5) * 5);
      const i = strip.index(wx);
      const into = strip.into(wx);
      const across = (y + (breaks[i % breaks.length] as number)) % 41;
      if (into === 0) return hexRgb(0x2c1d16);
      if (across === 0) return hexRgb(0x3a271d);
      const tone = tileNoise(i * 5, y, 12, 9, seed ^ 0x51) * 0.75 + (into === 1 ? 0.35 : 0);
      return blend(0x5c3f2f, 0xa27a5e, tone);
    };
  },

  /** Spruce and hemlock: small dark flakes with lichen on them. */
  flaky: (rng, seed) => {
    const lichen = Array.from({ length: 9 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.range(0, BARK_HEIGHT),
      r: rng.range(1.6, 3.6),
    }));
    return (x, y) => {
      for (const l of lichen) {
        if (Math.hypot(x - l.x, (y - l.y) * 0.8) < l.r * (0.7 + tileNoise(x, y, 16, 32, seed) * 0.6)) {
          return blend(0x68735f, 0x93a08a, tileNoise(x, y, 20, 40, seed ^ 9));
        }
      }
      const n = tileNoise(x, y, 13, 17, seed) * 0.62 + tileNoise(x, y, 29, 37, seed ^ 0x77) * 0.38;
      if (n < 0.33) return hexRgb(0x261e1a);
      return blend(0x4d4038, 0x87776a, (n - 0.33) * 1.7);
    };
  },

  /** Cottonwood: ridges that braid together and apart, deep enough to lose a hand in. */
  furrowed: (rng, seed) => {
    // Each furrow wanders on its own. Given one wave between them they cross in
    // step, and the trunk comes out wearing a chain-link fence.
    const furrows = Array.from({ length: 9 }, (_, i) => ({
      x: (i + rng.range(-0.25, 0.25)) * (BARK_WIDTH / 9),
      a: rng.range(1.6, 3.6),
      b: rng.range(0.8, 2),
      pa: rng.range(0, Math.PI * 2),
      pb: rng.range(0, Math.PI * 2),
      wa: rng.int(1, 2),
      wb: rng.int(3, 5),
    }));
    return (x, y) => {
      const turn = (y / BARK_HEIGHT) * Math.PI * 2;
      let near = Infinity;
      for (const f of furrows) {
        const at = f.x + f.a * Math.sin(turn * f.wa + f.pa) + f.b * Math.sin(turn * f.wb + f.pb);
        let d = Math.abs(((x - at) % BARK_WIDTH + BARK_WIDTH) % BARK_WIDTH);
        if (d > BARK_WIDTH / 2) d = BARK_WIDTH - d;
        near = Math.min(near, d);
      }
      // Ridges break across as well as along.
      const chip = tileNoise(x, y, 9, 26, seed ^ 0x2f);
      if (near < 0.9 || chip < 0.13) return hexRgb(0x231c18);
      if (near < 1.8) return hexRgb(0x4a3f35);
      return blend(0x6e6255, 0xb3a591, (near - 1.8) * 0.2 + tileNoise(x, y, 11, 23, seed) * 0.55);
    };
  },

  /**
   * Paper birch. The manifest: "white trunks that hold firelight better than
   * anything else in the catalogue". White, with black dashes running round
   * them, a few black scars, and curls where it peels.
   */
  birch: (rng, seed) => {
    const marks = Array.from({ length: 46 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.int(0, BARK_HEIGHT - 1),
      length: rng.range(3, 12),
      dark: rng.chance(0.68),
    }));
    const scars = Array.from({ length: 4 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.range(0, BARK_HEIGHT),
      size: rng.range(3.5, 6),
    }));
    const curls = Array.from({ length: 5 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.int(0, BARK_HEIGHT - 1),
      length: rng.range(8, 18),
    }));
    const across = (x: number, from: number): number => ((x - from) % BARK_WIDTH + BARK_WIDTH) % BARK_WIDTH;
    return (x, y) => {
      for (const s of scars) {
        const dx = Math.abs(across(x, s.x - BARK_WIDTH / 2) - BARK_WIDTH / 2);
        const dy = y - s.y;
        // Where a branch came off: a black smudge with a brow over it, its edge
        // eaten into, because a clean triangle reads as an arrow.
        const ragged = tileNoise(x, y, 22, 44, seed ^ 0x15) * 2.4;
        if (Math.hypot(dx / 1.5, dy) < s.size * 0.62 - ragged) return hexRgb(0x1f1b1a);
        if (dy > 0 && dy < s.size && Math.abs(dy - s.size * 0.8 + dx * 0.42) < 0.8) return hexRgb(0x3a3230);
      }
      for (const m of marks) {
        if (y === m.y && across(x, m.x) < m.length) return hexRgb(m.dark ? 0x2b2523 : 0x8f8578);
      }
      for (const c of curls) {
        const at = across(x, c.x);
        if (at < c.length) {
          if (y === c.y) return hexRgb(0x7c5f49);
          if (y === c.y + 1) return hexRgb(0xd3a67f);
        }
      }
      return blend(0xbdb4a6, 0xf2ece0, tileNoise(x, y, 7, 9, seed) * 0.8 + 0.18);
    };
  },

  /** Aspen: smooth, pale green, and covered in eyes where the branches fell. */
  aspen: (rng, seed) => {
    const eyes = Array.from({ length: 9 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.range(0, BARK_HEIGHT),
      w: rng.range(3.2, 5.4),
    }));
    const lines = Array.from({ length: 14 }, () => ({
      x: rng.range(0, BARK_WIDTH),
      y: rng.int(0, BARK_HEIGHT - 1),
      length: rng.range(5, 16),
    }));
    return (x, y) => {
      for (const e of eyes) {
        const dx = Math.abs((((x - e.x + BARK_WIDTH / 2) % BARK_WIDTH) + BARK_WIDTH) % BARK_WIDTH - BARK_WIDTH / 2);
        const dy = y - e.y;
        const lid = Math.hypot(dx / e.w, dy / 2);
        if (lid < 0.62) return hexRgb(0x1f1d1b);
        if (lid < 1.05) return hexRgb(0x6e6a57);
        // The brow over it.
        if (dy > 2 && dy < 4 && dx < e.w * 1.3 && dy > 2 + dx * 0.16) return hexRgb(0x3c3830);
      }
      for (const l of lines) {
        if (y === l.y && (((x - l.x) % BARK_WIDTH) + BARK_WIDTH) % BARK_WIDTH < l.length) return hexRgb(0x7f7c67);
      }
      return blend(0xa3a589, 0xe0dfc6, tileNoise(x, y, 5, 7, seed) * 0.85 + 0.12);
    };
  },

  /** Dead wood: no bark left on it, silver, with the grain showing. */
  weathered: (rng, seed) => {
    const strip = strips(rng, 2, 4);
    return (x, y) => {
      const wx = x + Math.round((tileNoise(x, y, 2, 5, seed) - 0.5) * 9);
      const i = strip.index(wx);
      if (strip.into(wx) === 0 && tileNoise(i * 7, y, 9, 11, seed ^ 0x3d) > 0.42) return hexRgb(0x4f4943);
      return blend(0x857d73, 0xc9c1b5, tileNoise(i * 4, y, 16, 6, seed) * 0.9);
    };
  },
};

/**
 * And a trunk that still stands with none of it left on: grey, with a grain that is
 * fine and goes on for metres, a knot where there was a branch, and a crack here and
 * there that is as long as somebody is tall.
 */
const standingBare: BarkPainter = (rng, seed) => {
  const somewhere = (): number => rng.range(BARE_FROM, BARK_WIDTH);
  const cracks = Array.from({ length: 8 }, () => ({ x: somewhere(), y: rng.range(0, BARK_HEIGHT), long: rng.range(12, 48) }));
  const knots = Array.from({ length: 5 }, () => ({ x: somewhere(), y: rng.range(0, BARK_HEIGHT) }));
  const upFrom = (y: number, from: number): number => (((y - from) % BARK_HEIGHT) + BARK_HEIGHT) % BARK_HEIGHT;
  return (x, y) => {
    const near = Math.min(...knots.map((knot) => Math.hypot(x - knot.x, (upFrom(y, knot.y - 64) - 64) * 0.7)));
    if (near < 1.1) return hexRgb(0x4a4038);
    const wander = (tileNoise(x, y, 3, 4, seed) - 0.5) * 3;
    if (cracks.some((crack) => Math.abs(x + wander - crack.x) < 0.55 && upFrom(y, crack.y) < crack.long)) return hexRgb(0x433b35);
    const grain = tileNoise(Math.round(x + wander), y, BARK_WIDTH, 4, seed ^ 0x51) * 0.7 + tileNoise(Math.round(x + wander), y, BARK_WIDTH, 17, seed ^ 0x8d) * 0.3;
    return blend(0x6e675f, 0xb7b0a4, grain * 1.1 - (near < 2.2 ? 0.3 : 0), 8);
  };
};

/** The bark of one kind of tree, a tile of it: for what has come down off one as well as for what has not. */
export const barkPainter = (kind: BarkKind, seed: number): ((x: number, y: number) => Rgb) => BARK_PAINTERS[kind](new Rng(seed ^ 0x6b17), seed | 0);

/* -------------------------------------------------------------------------- */
/* The tile                                                                   */
/* -------------------------------------------------------------------------- */

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** Paints one kind of tree's tile. The same seed is the same tile. */
export function paintFloraAtlas(bark: BarkKind, leaf: LeafKind, seed: number): FloraAtlas {
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);

  const painter = barkPainter(bark, seed);
  const bare = bark === 'plated' ? standingBare(new Rng(seed ^ 0x3b9a), seed | 0) : painter;
  const sum = [0, 0, 0];
  for (let y = 0; y < BARK_HEIGHT; y++) {
    for (let x = 0; x < BARK_WIDTH; x++) {
      const [r, g, b] = (x < BARE_FROM ? painter : bare)(x, y);
      const i = (y * ATLAS_SIZE + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
      sum[0] = (sum[0] as number) + toLinear(r);
      sum[1] = (sum[1] as number) + toLinear(g);
      sum[2] = (sum[2] as number) + toLinear(b);
    }
  }
  const barkPixels = BARK_WIDTH * BARK_HEIGHT;

  FLORA_CELLS.forEach((name, index) => {
    const cell = new CellPaint(data, BARK_WIDTH + (index % 2) * CELL_SIZE, Math.floor(index / 2) * CELL_SIZE);
    const stream = new Rng((seed ^ 0x9e3779b9) + index * 7919);
    if (index < 4) BOUGH_PAINTERS[leaf](cell, stream, index);
    else if (name === 'leader') paintLeader(cell, stream, leaf);
    else if (name === 'twigs') paintTwigs(cell, stream);
    else if (name === 'mass') paintMass(cell, stream);
    else paintVeil(cell, stream);
  });

  let lit = 0;
  let painted = 0;
  for (let y = 0; y < CELL_SIZE * 2; y++) {
    for (let x = BARK_WIDTH; x < ATLAS_SIZE; x++) {
      const i = (y * ATLAS_SIZE + x) * 4;
      if ((data[i + 3] as number) === 0) continue;
      painted++;
      lit +=
        toLinear(data[i] as number) * LUMA[0] +
        toLinear(data[i + 1] as number) * LUMA[1] +
        toLinear(data[i + 2] as number) * LUMA[2];
    }
  }

  return {
    data,
    leafMean: painted > 0 ? lit / painted : 1,
    barkMean: [
      (sum[0] as number) / barkPixels,
      (sum[1] as number) / barkPixels,
      (sum[2] as number) / barkPixels,
    ],
  };
}

/**
 * Smaller copies of a tile for trees further away.
 *
 * Without them a bough thirty metres off is eight pixels wide and picks eight
 * of its thirty-two texels, a different eight every time the camera breathes,
 * and the whole wood sparkles. Averaging the holes away would be the other
 * mistake: at each step a pixel stays solid if at least two of its four were,
 * so a crown keeps its weight as it shrinks instead of dissolving.
 */
export function floraMips(base: Uint8Array): { data: Uint8Array; width: number; height: number }[] {
  const levels = [{ data: base, width: ATLAS_SIZE, height: ATLAS_SIZE }];
  while ((levels[levels.length - 1] as { width: number }).width > 1) {
    const from = levels[levels.length - 1] as { data: Uint8Array; width: number };
    const size = from.width / 2;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let solid = 0;
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ] as const) {
          const i = ((y * 2 + dy) * from.width + x * 2 + dx) * 4;
          if ((from.data[i + 3] as number) < 128) continue;
          solid++;
          r += toLinear(from.data[i] as number);
          g += toLinear(from.data[i + 1] as number);
          b += toLinear(from.data[i + 2] as number);
        }
        const o = (y * size + x) * 4;
        if (solid === 0) continue;
        data[o] = toByte(r / solid);
        data[o + 1] = toByte(g / solid);
        data[o + 2] = toByte(b / solid);
        data[o + 3] = solid >= 2 ? 255 : 0;
      }
    }
    levels.push({ data, width: size, height: size });
  }
  return levels;
}
