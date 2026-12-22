/**
 * Wood that is no longer a tree: what is burning, what is stacked to burn, what
 * is lying about to be picked up, and what you sit on.
 *
 * All of it used to be one seven-sided can with the bark tile wrapped over the
 * cut ends as well as the sides. That is fine for something four pixels across
 * in the dark and it is most of the picture when somebody is kneeling at the
 * pit with a marshmallow out, which is where the most time is spent.
 *
 * So there are three faces a piece of wood can show — bark, the pale grain
 * where it was split, and the rings where it was sawn — on one sheet, and every
 * piece is cut from those. A second sheet, laid out the same way, says where a
 * burning one glows.
 */

import * as THREE from 'three';
import { Rng, type FuelGrade, type Log } from '@somemore/sim';
import { Solid, type Cell, type Point } from './tubes.js';

export const WOOD_SHEET = 128;
/** Bark: once round the piece, once along it. */
export const BARK: Cell = { x: 0, y: 0, w: 64, h: 128 };
/** Where it was split: from the heart out to the bark, and once along. */
export const SPLIT: Cell = { x: 64, y: 0, w: 32, h: 128 };
/** Where it was sawn: the rings, with the heart of the tree in the middle. */
export const SAWN: Cell = { x: 96, y: 0, w: 32, h: 32 };
/** Bark too thin to have plates: twigs, and split kindling's outside. */
export const TWIG: Cell = { x: 96, y: 32, w: 32, h: 96 };

/** One run of a cross-section that shares a cell: points as [across, up]. */
interface Strip {
  readonly cell: Cell;
  readonly points: readonly (readonly [z: number, y: number])[];
  /** How far across the cell the first and the last of them are, 0..1. */
  readonly from: number;
  readonly to: number;
}

interface Piece {
  readonly length: number;
  readonly strips: readonly Strip[];
  /** Where the heart of the tree was in that cross-section, and how big it was. */
  readonly heart: readonly [z: number, y: number];
  readonly tree: number;
  /** How far the middle bows off the straight. */
  readonly bow?: number;
  /** How thick the +X end is against the other. */
  readonly taper?: number;
  /** Snapped rather than sawn, by this much. */
  readonly splintered?: number;
  readonly at?: Point;
  /** Swung about the vertical, for things lying across each other. */
  readonly yaw?: number;
  readonly pitch?: number;
}

/** Cuts one piece, lying along X. */
function cut(solid: Solid, rng: Rng, piece: Piece): void {
  const { length, strips, heart, tree, bow = 0, taper = 1, splintered = 0, at = [0, 0, 0], yaw = 0, pitch = 0 } = piece;
  const stations = bow > 0 || length > 1 ? [0, 0.3, 0.64, 1] : [0, 0.55, 1];
  const bends = stations.map((t) => Math.sin(t * Math.PI) * bow * (rng.chance(0.5) ? 1 : 0.7));
  const swell = stations.map(() => 0.96 + rng.next() * 0.08);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const rise = Math.tan(pitch);
  const place = (x: number, y: number, z: number): Point => [
    at[0] + x * cos + z * sin,
    at[1] + y + x * rise,
    at[2] - x * sin + z * cos,
  ];
  // A snapped end is a different length at every corner of it.
  const snap = new Map<string, readonly [number, number]>();
  const snapped = (key: string): readonly [number, number] => {
    let pair = snap.get(key);
    if (!pair) {
      pair = [rng.next() * splintered, rng.next() * splintered];
      snap.set(key, pair);
    }
    return pair;
  };
  const corner = (i: number, [z, y]: readonly [number, number]): Point => {
    const t = stations[i]!;
    const k = (1 + (taper - 1) * t) * swell[i]!;
    const [near, far] = snapped(`${z.toFixed(4)},${y.toFixed(4)}`);
    const x = (t - 0.5) * length + (i === 0 ? near : i === stations.length - 1 ? -far : 0);
    return place(x, y * k + bends[i]!, z * k);
  };
  const middle = (i: number): Point => place((stations[i]! - 0.5) * length, bends[i]!, 0);

  for (const { cell, points, from, to } of strips) {
    const across = (k: number): number => cell.x + (from + (to - from) * (k / (points.length - 1))) * cell.w;
    for (let i = 0; i + 1 < stations.length; i++) {
      const inside = [0, 1, 2].map((axis) => (middle(i)[axis]! + middle(i + 1)[axis]!) / 2) as unknown as Point;
      // Half a texel in from the ends, so nothing samples the cell next door.
      const down = (j: number): number => cell.y + 0.5 + stations[j]! * (cell.h - 1);
      for (let k = 0; k + 1 < points.length; k++) {
        const a = corner(i, points[k]!);
        const b = corner(i, points[k + 1]!);
        const c = corner(i + 1, points[k + 1]!);
        const d = corner(i + 1, points[k]!);
        const ua = solid.uv(across(k), down(i));
        const ub = solid.uv(across(k + 1), down(i));
        const uc = solid.uv(across(k + 1), down(i + 1));
        const ud = solid.uv(across(k), down(i + 1));
        solid.triangle(a, b, c, ua, ub, uc, inside);
        solid.triangle(a, c, d, ua, uc, ud, inside);
      }
    }
  }
  const rings = ([z, y]: readonly [number, number]): Point =>
    solid.uv(
      SAWN.x + SAWN.w / 2 + Math.max(-0.97, Math.min(0.97, (z - heart[0]) / tree)) * (SAWN.w / 2),
      SAWN.y + SAWN.h / 2 - Math.max(-0.97, Math.min(0.97, (y - heart[1]) / tree)) * (SAWN.h / 2),
    );
  const edge = strips.flatMap((strip) => strip.points.slice(0, -1));
  for (const [end, inner] of [[0, 1], [stations.length - 1, stations.length - 2]] as const) {
    const out = middle(end);
    // The middle of a break is torn out, so it is further in than its edges.
    const centre: Point = splintered > 0
      ? place((stations[end]! - 0.5) * length * (1 - splintered / length), bends[end]!, 0)
      : out;
    for (let k = 0; k < edge.length; k++) {
      const p = edge[k]!;
      const q = edge[(k + 1) % edge.length]!;
      solid.triangle(corner(end, p), corner(end, q), centre, rings(p), rings(q), rings([0, 0]), middle(inner));
    }
  }
}

/** The outside of a whole trunk or branch: not quite round, and round once. */
function round(rng: Rng, radius: number, sides: number, cell = BARK): Strip[] {
  const points = Array.from({ length: sides }, (_, k): readonly [number, number] => {
    const angle = (k / sides) * Math.PI * 2;
    const r = radius * (0.93 + rng.next() * 0.14);
    return [Math.sin(angle) * r, Math.cos(angle) * r];
  });
  return [{ cell, points: [...points, points[0]!], from: 0, to: 1 }];
}

/**
 * A trunk or a branch, whole: something to sit on, or something that came down.
 *
 * @param broken Whether the ends were snapped by falling rather than sawn.
 */
export function createWholeLogGeometry(
  length = 0.5,
  radius = 0.07,
  { broken = false, stubs = 0, seed = 0, sides }: { broken?: boolean; stubs?: number; seed?: number; sides?: number } = {},
): THREE.BufferGeometry {
  const rng = new Rng(`log:${seed}:${length}:${radius}`);
  const solid = new Solid(WOOD_SHEET);
  const facets = sides ?? (radius > 0.12 ? 9 : 7);
  cut(solid, rng, {
    length,
    strips: round(rng, radius, facets),
    heart: [0, 0],
    tree: radius * 1.02,
    taper: 0.9,
    bow: length * 0.012,
    splintered: broken ? radius * 0.9 : 0,
  });
  for (let i = 0; i < stubs; i++) {
    // Where the branches were, snapped off short.
    const along = (0.12 + ((i + rng.next() * 0.7) / stubs) * 0.76 - 0.5) * length;
    const lean = rng.range(0.7, 1.1);
    const reach = radius * rng.range(0.9, 1.9);
    const thick = radius * rng.range(0.16, 0.26);
    const up = rng.range(-0.5, 0.9);
    const side = rng.chance(0.5) ? 1 : -1;
    cut(solid, rng, {
      length: reach + radius,
      strips: round(rng, thick, 4, TWIG),
      heart: [0, 0],
      tree: thick,
      taper: 0.7,
      splintered: thick,
      at: [along + (Math.cos(lean) * (reach + radius)) / 2, radius * 0.3 * up, (side * Math.sin(lean) * (reach + radius)) / 2],
      yaw: -side * lean,
      pitch: up * 0.5,
    });
  }
  return solid.finish();
}

/** How wide a wedge of the tree a split piece is. */
const WEDGE = 1.75;

/**
 * A length of trunk split down the middle and down the middle again: bark on
 * one side, and two pale faces meeting at what was the heart of the tree.
 *
 * About as thick as a whole log of the same radius.
 */
export function createSplitLogGeometry(length = 0.55, radius = 0.07, seed = 0): THREE.BufferGeometry {
  const rng = new Rng(`split:${seed}:${length}:${radius}`);
  const solid = new Solid(WOOD_SHEET);
  const tree = radius * 1.62;
  const heart: readonly [number, number] = [0, -radius * 0.86];
  const wedge = WEDGE * rng.range(0.9, 1.1);
  const bark = Array.from({ length: 5 }, (_, k): readonly [number, number] => {
    const angle = (k / 4 - 0.5) * wedge;
    const r = tree * (k === 0 || k === 4 ? 1 : rng.range(0.97, 1.05));
    return [heart[0] + Math.sin(angle) * r, heart[1] + Math.cos(angle) * r];
  });
  // An axe follows the grain, so a split face is never quite flat.
  const face = (outer: readonly [number, number], k: number): readonly [number, number] => [
    (outer[0] + heart[0]) / 2 + k * radius * 0.07,
    (outer[1] + heart[1]) / 2 - radius * 0.05,
  ];
  const start = rng.next() * 0.5;
  cut(solid, rng, {
    length,
    strips: [
      { cell: BARK, points: bark, from: start, to: start + 0.5 },
      { cell: SPLIT, points: [bark[4]!, face(bark[4]!, 1), heart], from: 0.99, to: 0.01 },
      { cell: SPLIT, points: [heart, face(bark[0]!, -1), bark[0]!], from: 0.01, to: 0.99 },
    ],
    heart,
    tree,
    taper: 0.97,
  });
  return solid.finish();
}

/** A few thin splits lying together, or a handful of twigs. */
export function createSticksGeometry(count: number, length: number, thick: number, spread: number, seed = 0): THREE.BufferGeometry {
  const rng = new Rng(`sticks:${seed}:${count}:${length}`);
  const solid = new Solid(WOOD_SHEET);
  for (let i = 0; i < count; i++) {
    const radius = thick * rng.range(0.75, 1.2);
    const split = count < 5;
    const strips = split
      ? ((): Strip[] => {
          const w = radius * rng.range(0.8, 1.25);
          const h = radius * rng.range(0.7, 1);
          const corners: (readonly [number, number])[] = [[-w, h], [w, h * 0.8], [w * 0.8, -h], [-w * 0.9, -h * 0.9]];
          return corners.map((p, k) => ({
            cell: k === 0 ? TWIG : SPLIT,
            points: [p, corners[(k + 1) % 4]!],
            from: 0.05 + k * 0.1,
            to: 0.55 + k * 0.1,
          }));
        })()
      : round(rng, radius, 3, TWIG);
    cut(solid, rng, {
      length: length * rng.range(0.78, 1.08),
      strips,
      heart: [0, -radius],
      tree: radius * 3,
      taper: split ? 0.92 : 0.6,
      bow: split ? 0 : length * 0.03,
      splintered: radius * 0.8,
      at: [rng.range(-0.06, 0.06) * length, rng.range(-0.4, 1) * spread, count === 1 ? 0 : (i / (count - 1) - 0.5) * 2 * spread],
      yaw: rng.range(-0.22, 0.22),
      pitch: rng.range(-0.1, 0.12),
    });
  }
  return solid.finish();
}

/** Half the length of each kind of fuel in the pit when it goes on, and how thick it is. */
const FUEL: Record<FuelGrade, { readonly half: number; readonly radius: number }> = {
  log: { half: 0.2, radius: 0.05 },
  kindling: { half: 0.13, radius: 0.024 },
  tinder: { half: 0.085, radius: 0.022 },
};

/** What a piece of fuel looks like in the pit, whole. Its +X end goes in the fire. */
export function createFuelGeometry(grade: FuelGrade, seed = 0): THREE.BufferGeometry {
  const { half, radius } = FUEL[grade];
  switch (grade) {
    case 'log':
      return createSplitLogGeometry(half * 2, radius, seed);
    case 'kindling':
      return createSticksGeometry(3, half * 2, radius * 0.4, radius * 0.85, seed);
    case 'tinder':
      return createSticksGeometry(8, half * 2, radius * 0.16, radius * 1.15, seed);
  }
}

/** How a piece of fuel lies in the pit, for drawing it and for resting things on it. */
export interface Lie {
  /** Its middle. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** How far the end in the fire is lifted, radians. */
  tilt: number;
  /** What it has burnt down to, of what {@link createFuelGeometry} makes. */
  length: number;
  girth: number;
  half: number;
  radius: number;
}

export function lieOf(log: Pick<Log, 'spot' | 'grade' | 'mass'>, out: Partial<Lie> = {}): Lie {
  const { half, radius } = FUEL[log.grade];
  const left = Math.max(0, Math.min(1, log.mass));
  /*
   * Wood burns thinner far faster than it burns shorter.
   *
   * It used to lose three fifths of its length and none of its girth, so a log
   * most of the way gone was a stubby can.
   */
  const whole = log.grade === 'log';
  const length = whole ? 0.72 + 0.28 * left : 1;
  const girth = whole ? 0.5 + 0.5 * Math.sqrt(left) : 1;
  const tilt = log.spot.lean * 0.62;
  out.x = log.spot.x;
  out.z = log.spot.z;
  // The other way round to a bearing: turning about +Y takes +X towards -Z.
  // Handed straight over, as it was, the raised end pointed out of the fire.
  out.yaw = -log.spot.angle;
  out.tilt = tilt;
  out.length = length;
  out.girth = girth;
  out.half = half * length;
  out.radius = radius * girth;
  // The outer end is on the ground and the inner one is up on the pile.
  out.y = out.radius * 0.85 + Math.sin(tilt) * out.half * 0.94;
  return out as Lie;
}

const LIE: Partial<Lie> = {};

/** Which way up each piece has come to rest: on a split face, mostly. */
const ROLLS = [0.72, -0.78, 2.5, 0.64, -2.6, -0.7] as const;

/** Puts a piece of fuel where the simulation says it is, the way up it landed. */
export function layWood(piece: THREE.Object3D, log: Pick<Log, 'spot' | 'grade' | 'mass'>, slot: number): void {
  const lie = lieOf(log, LIE);
  piece.position.set(lie.x, lie.y, lie.z);
  // Rolled about its own length, then its far end lifted, then turned.
  piece.rotation.set(log.grade === 'log' ? ROLLS[slot % ROLLS.length]! : 0, lie.yaw, lie.tilt, 'YZX');
  piece.scale.set(lie.length, lie.girth, lie.girth);
}

/**
 * How high something this big has to be to clear the wood underneath it.
 *
 * What cooks a marshmallow is where the model has it, and the model has no wood
 * in the way: a marshmallow pushed right in over the coals is in the middle of
 * whatever is burning there. It used to be drawn there too, inside a log, which
 * is where nobody has ever held one. Drawn, it rides up over the wood.
 *
 * Zero where there is nothing to clear. Smooth on the way up and over.
 */
export function overWood(
  logs: readonly Pick<Log, 'spot' | 'grade' | 'mass'>[],
  x: number,
  z: number,
  size: number,
): number {
  let top = 0;
  for (const log of logs) {
    const lie = lieOf(log, LIE);
    const cos = Math.cos(lie.yaw);
    const sin = -Math.sin(lie.yaw);
    const flat = Math.cos(lie.tilt);
    const reach = lie.half * flat;
    const along = Math.max(-reach, Math.min(reach, (x - lie.x) * cos + (z - lie.z) * sin));
    const offX = x - lie.x - along * cos;
    const offZ = z - lie.z - along * sin;
    const room = lie.radius + size;
    const left = room * room - offX * offX - offZ * offZ;
    if (left <= 0) continue;
    top = Math.max(top, lie.y + along * Math.tan(lie.tilt) + Math.sqrt(left) / flat);
  }
  return top;
}

type Ink = readonly [r: number, g: number, b: number];

const BARK_CRACK: Ink = [32, 25, 20];
const BARK_DARK: Ink = [58, 45, 35];
const BARK_FACE: Ink = [82, 64, 49];
const BARK_LIT: Ink = [112, 90, 69];
const HEARTWOOD: Ink = [142, 101, 64];
const SAPWOOD: Ink = [184, 146, 100];
const GRAIN: Ink = [112, 78, 48];
const RING: Ink = [118, 84, 53];

const mix = (a: Ink, b: Ink, t: number): Ink => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Paints a sheet with a texel at a time, from its top left. */
function sheetOf(paint: (put: (x: number, y: number, ink: Ink, k?: number) => void) => void): Uint8Array {
  const data = new Uint8Array(WOOD_SHEET * WOOD_SHEET * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  paint((x, y, [r, g, b], k = 1) => {
    if (x < 0 || y < 0 || x >= WOOD_SHEET || y >= WOOD_SHEET) return;
    // Row 0 of the sheet is its top; a texture's first row is its bottom.
    const at = ((WOOD_SHEET - 1 - y) * WOOD_SHEET + x) * 4;
    data[at] = Math.max(0, Math.min(255, Math.round(r * k)));
    data[at + 1] = Math.max(0, Math.min(255, Math.round(g * k)));
    data[at + 2] = Math.max(0, Math.min(255, Math.round(b * k)));
  });
  return data;
}

/** What each face of a piece of wood is made of. */
export function paintWood(): Uint8Array {
  return sheetOf((put) => {
    const rng = new Rng('cut wood');
    const mottle = (by: number): number => 1 - by / 2 + rng.next() * by;

    /*
     * Bark, in ridges.
     *
     * Long ones that run up the tree and wander into each other, dark in the
     * gaps and lit down one side, and cracked part of the way across here and
     * there. Blocks laid out in rows with a line round each, which is the easy
     * way to draw plates, come out as a brick chimney.
     */
    const RIDGES = 9;
    const wide = BARK.w / RIDGES;
    const gaps = Array.from({ length: RIDGES }, (_, i) => {
      let x = i * wide;
      let open = rng.next();
      return Array.from({ length: BARK.h }, () => {
        if (rng.chance(0.34)) x += rng.chance(0.5) ? 1 : -1;
        x = Math.max((i - 0.42) * wide, Math.min((i + 0.42) * wide, x));
        open = Math.max(0, Math.min(1, open + rng.range(-0.22, 0.22)));
        return { x: Math.round(x), open };
      });
    });
    gaps.forEach((gap, i) => {
      const next = gaps[(i + 1) % RIDGES]!;
      let tone = rng.range(0.86, 1.14);
      let crack = Math.floor(rng.next() * 16);
      for (let y = 0; y < BARK.h; y++) {
        const { x: from, open } = gap[y]!;
        const to = next[y]!.x + (i + 1 === RIDGES ? BARK.w : 0);
        const cracked = y === crack;
        if (cracked) {
          tone = rng.range(0.84, 1.18);
          crack += 9 + Math.floor(rng.next() * 24);
        }
        const torn = rng.range(0.35, 0.9);
        for (let x = from; x < to; x++) {
          const across = (x - from) / Math.max(1, to - from);
          const shut = x - from < (open > 0.6 ? 2 : 1);
          const ink = shut || (cracked && across < torn) ? BARK_CRACK
            : across > 0.72 ? BARK_LIT
            : across < 0.34 ? BARK_DARK
            : BARK_FACE;
          put(BARK.x + ((x + BARK.w) % BARK.w), BARK.y + y, ink, (shut ? 1 : tone) * mottle(0.2));
        }
      }
    });

    // The split face: darker towards the heart, the grain running along it.
    const streaks = Array.from({ length: SPLIT.w }, () => (rng.chance(0.3) ? rng.range(0.3, 0.75) : 0));
    for (let y = 0; y < SPLIT.h; y++) {
      for (let x = 0; x < SPLIT.w; x++) {
        const out = x / (SPLIT.w - 1);
        const sway = Math.round(Math.sin(y * 0.045 + x * 0.21) * 1.2);
        const streak = streaks[Math.max(0, Math.min(SPLIT.w - 1, x + sway))]!;
        let ink = mix(mix(HEARTWOOD, SAPWOOD, Math.min(1, out * 1.5)), GRAIN, streak);
        if (x >= SPLIT.w - 2) ink = BARK_DARK;
        put(SPLIT.x + x, SPLIT.y + y, ink, mottle(0.12));
      }
    }
    // Where fibres lifted away instead of parting.
    for (let i = 0; i < 16; i++) {
      const x = SPLIT.x + 2 + Math.floor(rng.next() * (SPLIT.w - 6));
      const y = SPLIT.y + Math.floor(rng.next() * (SPLIT.h - 16));
      const tall = 5 + Math.floor(rng.next() * 11);
      for (let j = 0; j < tall; j++) {
        put(x, y + j, GRAIN, 0.8);
        put(x + 1, y + j, SAPWOOD, 1.08);
      }
    }

    // The sawn end: rings, a few drying cracks, and the bark round the outside.
    const checks = Array.from({ length: 4 }, () => ({ angle: rng.range(-Math.PI, Math.PI), reach: rng.range(8, 14) }));
    for (let y = 0; y < SAWN.h; y++) {
      for (let x = 0; x < SAWN.w; x++) {
        const dx = x - SAWN.w / 2 + 0.5;
        const dy = y - SAWN.h / 2 + 0.5;
        const angle = Math.atan2(dy, dx);
        const r = Math.hypot(dx, dy) * (1 + 0.03 * Math.sin(angle * 3 + 1));
        const dry = checks.some((c) => {
          const off = Math.atan2(Math.sin(angle - c.angle), Math.cos(angle - c.angle));
          return r < c.reach && Math.abs(off) * r < 0.7 && r > 1.5;
        });
        const ring = r % 2.7 < 1;
        const ink = r > 14 ? BARK_DARK : dry ? BARK_CRACK : ring ? mix(RING, SAPWOOD, 0.15) : mix(HEARTWOOD, SAPWOOD, Math.min(1, r / 10));
        put(SAWN.x + x, SAWN.y + y, ink, mottle(0.1));
      }
    }

    for (let y = 0; y < TWIG.h; y++) {
      for (let x = 0; x < TWIG.w; x++) {
        const knot = rng.chance(0.012);
        put(TWIG.x + x, TWIG.y + y, knot ? BARK_CRACK : x % 5 === 0 ? BARK_DARK : x % 5 === 3 ? BARK_LIT : BARK_FACE, mottle(0.26));
      }
    }
  });
}

/**
 * Where a burning piece glows, laid out as {@link paintWood} is.
 *
 * Wood does not glow evenly. It chars, the char shrinks into blocks along the
 * grain, and what is alight underneath shows in the gaps: black almost
 * everywhere, bright in the seams. The bottom of every cell is the end that is
 * in the fire — see `spotFrom` in the simulation, which is what points it
 * there — so that is where nearly all of it is, and the end sticking out over
 * the stones is only wood.
 *
 * These seams used to be painted across the tile, which on a log is round it,
 * so a burning log wore three or four bright yellow hoops.
 */
export function paintCracks(seed: number): Uint8Array {
  const rng = new Rng(`cracks:${seed}`);
  const heat = new Float32Array(WOOD_SHEET * WOOD_SHEET);
  const burn = (x: number, y: number, k: number): void => {
    if (x < 0 || y < 0 || x >= WOOD_SHEET || y >= WOOD_SHEET) return;
    heat[y * WOOD_SHEET + x] = Math.max(heat[y * WOOD_SHEET + x]!, k);
  };
  /** How far into the fire this row is. */
  const into = (cell: Cell, y: number): number => Math.max(0, Math.min(1, ((y - cell.y) / cell.h - 0.3) / 0.55));

  for (const [cell, seams] of [[BARK, 9], [SPLIT, 5], [TWIG, 5]] as const) {
    const gap = cell.w / seams;
    const lines = Array.from({ length: seams }, (_, i) => {
      let x = (i + rng.range(0.25, 0.75)) * gap;
      const strength = rng.range(0.5, 1);
      return Array.from({ length: cell.h }, () => {
        if (rng.chance(0.3)) x += rng.chance(0.5) ? 1 : -1;
        x = Math.max(i * gap, Math.min((i + 1) * gap - 1, x));
        return { x: Math.floor(x), k: strength };
      });
    });
    for (const line of lines) {
      let open = rng.next();
      line.forEach(({ x, k }, y) => {
        // Seams open and close along their length.
        open = Math.max(0, Math.min(1, open + rng.range(-0.16, 0.16)));
        const reach = into(cell, cell.y + y) * (0.35 + 0.65 * open) * k;
        burn(cell.x + x, cell.y + y, reach);
        if (open > 0.72) burn(cell.x + ((x + 1) % cell.w), cell.y + y, reach * 0.7);
      });
    }
    // Across, from one seam to the next, which is what makes it blocks.
    lines.forEach((line, i) => {
      const next = lines[(i + 1) % lines.length]!;
      let y = Math.floor(rng.next() * 9);
      while (y < cell.h) {
        const from = line[y]!.x;
        const to = i + 1 < lines.length ? next[y]!.x : next[y]!.x + cell.w;
        const k = into(cell, cell.y + y) * rng.range(0.15, 0.55);
        for (let x = from; x <= to; x++) burn(cell.x + (x % cell.w), cell.y + y, k);
        y += 5 + Math.floor(rng.next() * 9);
      }
    });
  }
  // Both ends share this one, so it keeps to a rim and a few checks.
  for (let i = 0; i < 5; i++) {
    const angle = rng.range(-Math.PI, Math.PI);
    for (let r = 3; r < 14; r += 0.5) {
      burn(Math.floor(SAWN.x + 16 + Math.cos(angle) * r), Math.floor(SAWN.y + 16 + Math.sin(angle) * r), 0.16 + 0.018 * r);
    }
  }
  return sheetOf((put) => {
    for (let y = 0; y < WOOD_SHEET; y++) {
      for (let x = 0; x < WOOD_SHEET; x++) {
        const k = heat[y * WOOD_SHEET + x]!;
        if (k <= 0.02) continue;
        // Dull red, then orange. It never gets to yellow: that is the flame's.
        put(x, y, [Math.min(255, 70 + 230 * k), 168 * k * k, 40 * k * k * k]);
      }
    }
  });
}

function textureOf(data: Uint8Array): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, WOOD_SHEET, WOOD_SHEET, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

let wood: THREE.DataTexture | null = null;
export function woodTexture(): THREE.DataTexture {
  wood ??= textureOf(paintWood());
  return wood;
}

const cracks = new Map<number, THREE.DataTexture>();
export function crackTexture(seed: number): THREE.DataTexture {
  let texture = cracks.get(seed);
  if (!texture) {
    texture = textureOf(paintCracks(seed));
    cracks.set(seed, texture);
  }
  return texture;
}
