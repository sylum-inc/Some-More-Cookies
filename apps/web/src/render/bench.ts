/**
 * The stump a s'more gets built on, and what is on it.
 *
 * It was a nine-sided can in the bark tile, and it was only there while there
 * was something to build. For the rest of the visit the bag of marshmallows,
 * which was a box, hung in the air over the place where it would be.
 *
 * Everything is written in the stump's own frame: the middle of its top is
 * nothing, +X is the right of whoever is working at it and −Z is away from
 * them, towards the fire. See `BENCH_YAW` in `scene/layout.ts`.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { BAG_AT, LANTERN_AT } from '../scene/layout.js';
import { fillCell, mix, paintRidges, paintSheet, sheetTexture, type Ink } from './sheet.js';
import { Solid, type Cell, type Point, type Ring } from './tubes.js';

export const BENCH_SHEET = 192;
const TOP: Cell = { x: 0, y: 0, w: 128, h: 128 };
const BARK: Cell = { x: 0, y: 132, w: 192, h: 60 };
const ENAMEL: Cell = { x: 128, y: 0, w: 32, h: 32 };
const CRACKER: Cell = { x: 160, y: 0, w: 32, h: 32 };
const PAINT: Cell = { x: 128, y: 32, w: 32, h: 24 };
const STEEL: Cell = { x: 160, y: 32, w: 32, h: 8 };
const FOIL: Cell = { x: 160, y: 48, w: 32, h: 8 };
const CHOCOLATE: Cell = { x: 128, y: 56, w: 32, h: 16 };
const MALLOW: Cell = { x: 160, y: 56, w: 16, h: 16 };
/** Off the edge of it, so the ends do not pick up what is painted next door. */
const PLAIN: Cell = { x: 161, y: 57, w: 14, h: 14 };
const EDGE: Cell = { x: 176, y: 56, w: 16, h: 16 };
const WRAPPER: Cell = { x: 128, y: 72, w: 32, h: 20 };
/** As much of it as goes over the edge. */
const FOLD: Cell = { x: 128, y: 72, w: 32, h: 4 };

/** Across the top of the stump, from the middle to the bark. */
export const STUMP_RADIUS = 0.25;
/** What the s'more is built on, and how far the well of it is off the wood. */
export const PLATE_RADIUS = 0.111;
export const PLATE_WELL = 0.0045;
/** How far up the lantern the flame is. */
export const FLAME_UP = 0.07;
/** Which way the bag has been put down. */
export const BAG_TURN = -0.42;

const SIDES = 14;

/** The stump, the plate, the lantern without its glass, and the makings. */
export function createBenchGeometry(): THREE.BufferGeometry {
  const rng = new Rng('the stump');
  const solid = new Solid(BENCH_SHEET);

  /*
   * A tree somebody took down and left the foot of. Not round, spreading into
   * its roots as it meets the ground, and sunk in it: the ground is not flat.
   */
  const bulge = Array.from({ length: SIDES }, () => rng.range(0.955, 1.045));
  const roots = Array.from({ length: SIDES }, (_, k) => (k % 3 === 0 ? rng.range(0.7, 1.3) : rng.range(0, 0.35)));
  const heights: readonly (readonly [up: number, wide: number, spread: number])[] = [
    [0, STUMP_RADIUS * 0.975, 0],
    [-0.012, STUMP_RADIUS, 0],
    [-0.16, STUMP_RADIUS * 1.03, 0.012],
    [-0.28, STUMP_RADIUS * 1.12, 0.05],
    [-0.44, STUMP_RADIUS * 1.3, 0.13],
  ];
  const corner = (i: number, k: number): Point => {
    const [up, wide, spread] = heights[i]!;
    const side = k % SIDES;
    const angle = (k / SIDES) * Math.PI * 2;
    const r = wide * bulge[side]! + spread * roots[side]!;
    return [Math.sin(angle) * r, up, Math.cos(angle) * r];
  };
  const deep = -heights[heights.length - 1]![0];
  for (let i = 0; i + 1 < heights.length; i++) {
    for (let k = 0; k < SIDES; k++) {
      const uv = (row: number, column: number): Point =>
        solid.uv(BARK.x + (column / SIDES) * BARK.w, BARK.y + 0.5 + (-heights[row]![0] / deep) * (BARK.h - 1));
      const from: Point = [0, (heights[i]![0] + heights[i + 1]![0]) / 2, 0];
      const [a, b, c, d] = [corner(i, k), corner(i, k + 1), corner(i + 1, k + 1), corner(i + 1, k)];
      solid.triangle(a, b, c, uv(i, k), uv(i, k + 1), uv(i + 1, k + 1), from);
      solid.triangle(a, c, d, uv(i, k), uv(i + 1, k + 1), uv(i + 1, k), from);
    }
  }
  const onTop = ([x, , z]: Point): Point =>
    solid.uv(
      TOP.x + TOP.w * (0.5 + (x / STUMP_RADIUS) * 0.47),
      TOP.y + TOP.h * (0.5 + (z / STUMP_RADIUS) * 0.47),
    );
  // Cut in rings, so that what stands on it can darken the wood round it.
  const inner = (k: number, t: number): Point => {
    const [x, , z] = corner(0, k);
    return [x * t, 0, z * t];
  };
  const steps = [1, 0.78, 0.5, 0];
  for (let s = 0; s + 1 < steps.length; s++) {
    for (let k = 0; k < SIDES; k++) {
      const [a, b, c, d] = [inner(k, steps[s]!), inner(k + 1, steps[s]!), inner(k + 1, steps[s + 1]!), inner(k, steps[s + 1]!)];
      solid.triangle(a, b, c, onTop(a), onTop(b), onTop(c), [0, -0.1, 0]);
      solid.triangle(a, c, d, onTop(a), onTop(c), onTop(d), [0, -0.1, 0]);
    }
  }
  for (let k = 0; k < SIDES; k++) {
    const last = heights.length - 1;
    const uv = solid.uv(BARK.x + 1, BARK.y + BARK.h - 1);
    solid.triangle(corner(last, k), corner(last, k + 1), [0, -deep, 0], uv, uv, uv, [0, 0, 0]);
  }

  // Enamelled tin, turned up at the edge.
  solid.turned({
    at: [0, 0, 0],
    sides: SIDES,
    cell: ENAMEL,
    flat: true,
    profile: [
      [0, 0.0008],
      [0.066, 0.0008],
      [0.107, 0.0105],
      [PLATE_RADIUS, 0.0125],
      [0.108, 0.0142],
      [0.071, PLATE_WELL],
      [0, PLATE_WELL],
    ],
  });
  for (let k = 0; k < 10; k++) {
    const angle = (k / 10) * Math.PI * 2;
    solid.blocker([Math.sin(angle) * 0.09, 0.004, Math.cos(angle) * 0.09], 0.02);
  }

  lantern(solid, LANTERN_AT, PAINT);

  // Crackers out of the packet, squared up by somebody in a hurry.
  const pile: Point = [-0.178, 0, 0.058];
  for (let i = 0; i < 4; i++) {
    solid.slab({
      at: [pile[0] + rng.range(-0.005, 0.005), 0.0034 + i * 0.0067, pile[2] + rng.range(-0.005, 0.005)],
      size: [0.064, 0.0066, 0.064],
      yaw: 0.34 + rng.range(-0.16, 0.16),
      top: CRACKER,
      side: EDGE,
    });
  }
  solid.blocker([pile[0], 0.01, pile[2]], 0.034);

  // A bar with its end torn open and a row gone.
  const bar: Point = [-0.088, 0, 0.186];
  const turn = -0.5;
  const along = (x: number, up: number, z: number): Point => [
    bar[0] + x * Math.cos(turn) + z * Math.sin(turn),
    up,
    bar[2] - x * Math.sin(turn) + z * Math.cos(turn),
  ];
  solid.slab({ at: along(-0.018, 0.005, 0), size: [0.062, 0.01, 0.046], yaw: turn, top: WRAPPER, side: FOLD, end: FOIL });
  solid.slab({ at: along(0.019, 0.0045, 0.001), size: [0.018, 0.009, 0.049], yaw: turn, top: FOIL });
  solid.slab({ at: along(0.035, 0.0038, 0), size: [0.03, 0.0064, 0.04], yaw: turn, top: CHOCOLATE });
  solid.blocker([bar[0], 0.004, bar[2]], 0.024);

  // And two that were never going to make it as far as the fire.
  for (const [x, z, lying] of [[0.052, -0.186, false], [0.012, -0.204, true]] as const) {
    const r = 0.0215;
    const tall = 0.034;
    const rings = [[-0.5, 0.72], [-0.4, 0.98], [0.4, 0.98], [0.5, 0.74]].map(([t, k]): Ring => ({
      at: lying ? [x + t! * tall * 0.8, r * 0.95, z + t! * tall * 0.6] : [x, tall / 2 + t! * tall, z],
      wide: r * k!,
      deep: r * k!,
    }));
    solid.tube({ rings, back: lying ? [0, 1, 0] : [0, 0, 1], sides: 8, cell: PLAIN, closed: true, closedAtStart: true });
    solid.blocker([x, 0.012, z], 0.02);
  }

  solid.blocker([BAG_AT[0], 0.03, BAG_AT[2]], 0.05);
  return solid.finish(1.15, 1.02);
}

/** Tin, painted green a long time ago or never: a tank, a cap, and two pipes between. It is stood on something, or it is hung up by its bail. */
function lantern(solid: Solid, [x, , z]: Point, tin: Cell, hung = false): void {
  solid.turned({
    at: [x, 0, z], sides: 9, cell: tin,
    profile: [[0, 0], [0.041, 0], [0.0445, 0.005], [0.0445, 0.02], [0.035, 0.028], [0.021, 0.032], [0.021, 0.038], [0.03, 0.04], [0.03, 0.0435], [0, 0.0435]],
  });
  solid.turned({
    at: [x, 0, z], sides: 9, cell: tin,
    profile: [[0, 0.1], [0.031, 0.1], [0.0365, 0.106], [0.026, 0.119], [0.0205, 0.121], [0.0205, 0.134], [0.0245, 0.137], [0.013, 0.147], [0, 0.147]],
  });
  const turn = 0.5;
  const side = (out: number, up: number, back = 0): Point => [
    x + Math.cos(turn) * out + Math.sin(turn) * back,
    up,
    z - Math.sin(turn) * out + Math.cos(turn) * back,
  ];
  for (const k of [-1, 1]) {
    const pipe = [[0.034, 0.024], [0.05, 0.038], [0.051, 0.098], [0.034, 0.113]].map(([out, up]): Ring => ({
      at: side(k * out!, up!), wide: 0.0036, deep: 0.0036,
    }));
    solid.tube({ rings: pipe, back: side(0, 0, 1).map((v, i) => v - side(0, 0)[i]!) as unknown as Point, sides: 4, cell: tin, closed: true, closedAtStart: true });
  }
  // The bail, fallen a little to one side, or with all of it hanging from that.
  const bail = Array.from({ length: 7 }, (_, i): Ring => {
    const t = (i / 6) * Math.PI;
    return { at: side(Math.cos(t) * 0.047, 0.108 + Math.sin(t) * (hung ? BAIL_UP - 0.108 : 0.072), hung ? 0 : Math.sin(t) * -0.03), wide: 0.0017, deep: 0.0017 };
  });
  solid.tube({ rings: bail, back: [0, 0, 1], sides: 3, cell: STEEL, closed: true, closedAtStart: true });
  solid.blocker([x, 0.014, z], 0.045);
}

/** The lantern's globe, which is the part that is alight. */
export function createGlobeGeometry(): THREE.BufferGeometry {
  const solid = new Solid(GLOBE_SHEET);
  solid.turned({
    at: [0, 0, 0],
    sides: 9,
    cell: { x: 0, y: 0, w: GLOBE_SHEET, h: GLOBE_SHEET },
    profile: [[0.0225, 0.042], [0.0305, 0.055], [0.0325, 0.07], [0.0285, 0.088], [0.021, 0.102]],
  });
  return solid.finish(0);
}

/** How high the top of the bail is, when that is what it hangs by. */
const BAIL_UP = 0.192;
/** And how much bigger than the one on the stump a hurricane lantern is. */
const HURRICANE = 2.1;
/** How far under what it hangs from the flame of it is, metres. */
export const FLAME_UNDER_THE_HOOK = (BAIL_UP - FLAME_UP) * HURRICANE;

/** A hurricane lantern, in bare tin, hanging from nothing at all: the tin of it, and the glass. */
export function createHungLanternGeometry(): { readonly tin: THREE.BufferGeometry; readonly glass: THREE.BufferGeometry } {
  const solid = new Solid(BENCH_SHEET);
  lantern(solid, [0, 0, 0], STEEL, true);
  const hang = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => geometry.translate(0, -BAIL_UP, 0).scale(HURRICANE, HURRICANE, HURRICANE);
  return { tin: hang(solid.finish(1.15, 1.02)), glass: hang(createGlobeGeometry()) };
}

/** One cracker, or a square off the bar, about its own middle. */
export function createPieceGeometry(kind: 'cracker' | 'chocolate', size: Point): THREE.BufferGeometry {
  const solid = new Solid(BENCH_SHEET);
  solid.slab(kind === 'cracker' ? { at: [0, 0, 0], size, top: CRACKER, side: EDGE } : { at: [0, 0, 0], size, top: CHOCOLATE, side: CHOCOLATE });
  return solid.finish(0);
}

/** What has come off the crackers, on the plate round the s'more. */
export function createCrumbsGeometry(count: number): THREE.BufferGeometry {
  const rng = new Rng('crumbs');
  const solid = new Solid(BENCH_SHEET);
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const out = rng.range(0.036, 0.078);
    const size = rng.range(0.0018, 0.0052);
    solid.slab({
      at: [Math.cos(angle) * out, PLATE_WELL + size * 0.35 + Math.max(0, out - 0.071) * 0.2, Math.sin(angle) * out],
      size: [size, size * 0.7, size * rng.range(0.7, 1.4)],
      yaw: angle * 3,
      top: EDGE,
    });
  }
  return solid.finish(0);
}

/* The bag -------------------------------------------------------------------- */

const BAG_SHEET = 64;
/** Once round it: the front in the middle, the back at the two edges. */
const FILM: Cell = { x: 0, y: 0, w: 64, h: 40 };
/** And what can be seen down the neck of it. */
const NECK: Cell = { x: 0, y: 44, w: 32, h: 16 };

/**
 * A bag of marshmallows, open.
 *
 * Fat at the bottom where they are and slack at the top where they were, torn
 * across, with the ones nearest the top showing. Lumpy, because it is full of
 * lumps, and that is most of how anybody knows what it is.
 */
export function createBagGeometry(): THREE.BufferGeometry {
  const rng = new Rng('marshmallows');
  const solid = new Solid(BAG_SHEET);
  const sides = 10;
  const rows: readonly (readonly [up: number, wide: number, deep: number, lump: number])[] = [
    [0, 0.041, 0.024, 0],
    [0.012, 0.052, 0.034, 0.004],
    [0.04, 0.055, 0.037, 0.005],
    [0.068, 0.051, 0.032, 0.005],
    [0.088, 0.047, 0.023, 0.002],
    [0.108, 0.051, 0.021, 0.005],
  ];
  const points = rows.map(([up, wide, deep, lump]) =>
    Array.from({ length: sides }, (_, k): Point => {
      const angle = ((k + 0.5) / sides) * Math.PI * 2;
      const out = 1 + (rng.next() - 0.5) * 2 * (lump / wide);
      // Torn, so the mouth is not level.
      const torn = up > 0.1 ? rng.range(-0.008, 0.007) : 0;
      return [Math.sin(angle) * wide * out, up + torn, Math.cos(angle) * deep * out];
    }));
  const tall = rows[rows.length - 1]![0];
  const uv = (i: number, k: number): Point =>
    solid.uv(FILM.x + ((k + sides / 2) % sides === 0 && k > sides / 2 ? 1 : ((k + sides / 2) % sides) / sides) * FILM.w, FILM.y + 0.5 + (1 - rows[i]![0] / tall) * (FILM.h - 1));
  for (let i = 0; i + 1 < rows.length; i++) {
    const from: Point = [0, (rows[i]![0] + rows[i + 1]![0]) / 2, 0];
    for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides;
      const [a, b, c, d] = [points[i]![k]!, points[i]![next]!, points[i + 1]![next]!, points[i + 1]![k]!];
      const right = (row: number): Point => {
        const at = uv(row, k);
        return [at[0] + 1 / sides, at[1], 0];
      };
      solid.triangle(a, b, c, uv(i, k), right(i), right(i + 1), from);
      solid.triangle(a, c, d, uv(i, k), right(i + 1), uv(i + 1, k), from);
    }
  }
  // The top layer, a little way down, and heaped.
  const last = points[points.length - 1]!;
  const heap: Point = [0.004, 0.103, 0.001];
  const flat = ([x, , z]: Point): Point => solid.uv(NECK.x + NECK.w * (0.5 + (x / 0.056) * 0.46), NECK.y + NECK.h * (0.5 + (z / 0.026) * 0.44));
  for (let k = 0; k < sides; k++) {
    const next = (k + 1) % sides;
    solid.triangle(last[k]!, last[next]!, heap, flat(last[k]!), flat(last[next]!), flat(heap), [0, 0.05, 0]);
    solid.triangle(points[0]![k]!, points[0]![next]!, [0, 0, 0], uv(0, k), uv(0, k), uv(0, k), [0, 0.05, 0]);
  }
  solid.block([{ at: [0, -0.04, 0], wide: 0.07, deep: 0.07 }]);
  return solid.finish(0.6, 0.5);
}

/* What it is all painted with ------------------------------------------------ */

const HEART: Ink = [146, 108, 72];
const SAP: Ink = [190, 156, 112];
const RING: Ink = [116, 84, 56];
const WEATHERED: Ink = [150, 138, 122];
const SPLIT: Ink = [48, 36, 27];
const RIND: Ink = [66, 50, 38];
const BAKED: Ink = [200, 140, 74];
const BAKED_DARK: Ink = [152, 96, 46];
export const COCOA: Ink = [74, 42, 25];
const TIN_WHITE: Ink = [222, 220, 208];
const COBALT: Ink = [36, 54, 98];
const GREEN: Ink = [52, 84, 68];
const METAL: Ink = [148, 150, 148];
export const CREAM: Ink = [226, 208, 172];
export const OXBLOOD: Ink = [98, 40, 32];
/** What the marshmallows come in has a band of this round it. */
export const BAG_BLUE: Ink = [54, 98, 152];
/** Lettering nobody was meant to be able to read said something worse. */
export const COCOA_LABEL = [
  '### ### ### ### ###',
  '#   # # #   # # # #',
  '#   # # #   # # ###',
  '#   # # #   # # # #',
  '### ### ### ### # #',
];
const SWEET: Ink = [244, 238, 226];

export function paintBench(): Uint8Array {
  return paintSheet(BENCH_SHEET, (put) => {
    const rng = new Rng('bench sheet');
    const mottle = (by: number) => (): number => 1 - by / 2 + rng.next() * by;

    /*
     * The top: sixty-odd years of rings round a heart that is not in the
     * middle, checks where it dried, the marks of the saw, and what has been
     * stood on it since.
     */
    const checks = Array.from({ length: 7 }, (_, i) => ({
      angle: (i / 7) * Math.PI * 2 + rng.range(-0.3, 0.3),
      from: rng.range(2, 16),
      reach: rng.range(26, 62),
      drift: rng.range(-0.006, 0.006),
    }));
    fillCell(put, TOP, (x, y) => {
      const dx = x - 63.5 - 8;
      const dy = y - 63.5 + 6;
      const angle = Math.atan2(dy, dx);
      const heart = Math.hypot(dx, dy) * (1 + 0.035 * Math.sin(angle * 3 + 1) + 0.018 * Math.sin(angle * 7));
      const middle = Math.hypot(x - 63.5, y - 63.5);
      if (middle > 58.5) return middle > 61 ? RIND : mix(RIND, SPLIT, 0.4);
      const split = checks.some((check) => {
        const at = check.angle + check.drift * heart;
        const off = Math.abs(Math.atan2(Math.sin(angle - at), Math.cos(angle - at))) * heart;
        return heart > check.from && heart < check.reach && off < 0.55 + (heart / check.reach) * 0.75;
      });
      if (split) return SPLIT;
      // Wide rings when it was young, narrow ones when it was not.
      const age = 9 * Math.log1p(heart / 7);
      let ink = mix(HEART, SAP, Math.min(1, heart / 44));
      if (age % 1 < 0.3) ink = mix(ink, RING, 0.72);
      ink = mix(ink, WEATHERED, 0.3 + 0.22 * Math.sin(x * 0.05 + y * 0.03));
      const saw = (x * 0.86 + y * 0.5 + ((x - y) * (x - y)) * 0.0011) % 11;
      return saw < 1 ? mix(ink, RING, 0.22) : ink;
    }, mottle(0.1));
    // Where a mug stood, more than once.
    for (const [cx, cy, r, k] of [[98, 84, 13, 0.74], [101, 80, 13, 0.86], [34, 100, 9, 0.84]] as const) {
      for (let a = 0; a < Math.PI * 2; a += 0.03) {
        if (Math.sin(a * 2 + cx) < -0.86) continue;
        put(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), RING, k);
      }
    }
    // Wax and crumbs.
    for (const [cx, cy, r] of [[46, 34, 2.6], [41, 40, 1.7], [50, 39, 1.2]] as const) {
      for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (Math.hypot(x, y) < r) put(cx + x, cy + y, CREAM, y < 0 ? 1 : 0.86);
    }
    for (let i = 0; i < 34; i++) {
      const a = rng.range(1.9, 4.4);
      const r = rng.range(33, 52);
      put(Math.round(63.5 + Math.cos(a) * r), Math.round(63.5 + Math.sin(a) * r), BAKED, rng.range(0.7, 1.1));
    }

    paintRidges(put, BARK, rng, 24);
    // Grown green and grey low down, on one side.
    for (let i = 0; i < 520; i++) {
      const y = Math.floor(BARK.h * (0.45 + 0.55 * Math.sqrt(rng.next())));
      const x = Math.floor(BARK.w * (0.55 + rng.normal(0, 0.12)));
      if (x >= 0 && x < BARK.w && y < BARK.h) put(BARK.x + x, BARK.y + y, rng.chance(0.7) ? [74, 88, 48] : [122, 128, 108], rng.range(0.7, 1.05));
    }

    // Enamel: speckled, blue at the edge, chipped to the iron in two places.
    fillCell(put, ENAMEL, (x, y) => {
      const r = Math.hypot(x - 15.5, y - 15.5);
      const angle = Math.atan2(y - 15.5, x - 15.5);
      if (r > 14.2) return Math.abs(angle - 0.7) < 0.09 || Math.abs(angle + 2.2) < 0.07 ? SPLIT : COBALT;
      if (rng.chance(0.075)) return mix(TIN_WHITE, COBALT, rng.range(0.35, 0.8));
      return r > 9.4 && r < 10.5 ? mix(TIN_WHITE, COBALT, 0.16) : TIN_WHITE;
    }, mottle(0.05));

    // Snapped down the middle if you want it to be, with the holes it is
    // docked with so that it bakes flat.
    fillCell(put, CRACKER, (x, y) => {
      if (x === 0 || y === 0 || x === 31 || y === 31) return BAKED_DARK;
      if (x === 15 || x === 16) return y % 3 === 0 ? BAKED : BAKED_DARK;
      const hole = (x % 16 === 4 || x % 16 === 11) && y % 7 === 4;
      return hole ? mix(BAKED_DARK, SPLIT, 0.35) : rng.chance(0.16) ? mix(BAKED, BAKED_DARK, rng.range(0.2, 0.6)) : BAKED;
    }, mottle(0.12));
    fillCell(put, EDGE, (_, y) => (y % 5 === 0 ? BAKED_DARK : mix(BAKED, BAKED_DARK, 0.35)), mottle(0.24));

    fillCell(put, PAINT, (x, y) => {
      if (y % 12 === 0) return mix(GREEN, METAL, 0.3);
      return rng.chance(0.05) ? mix(METAL, SPLIT, rng.next() * 0.7) : x % 11 < 2 ? mix(GREEN, CREAM, 0.16) : GREEN;
    }, mottle(0.16));
    fillCell(put, STEEL, () => METAL, mottle(0.3));
    fillCell(put, FOIL, (x, y) => mix(METAL, SWEET, ((x * 7 + y * 13) % 5) / 6), mottle(0.24));
    fillCell(put, CHOCOLATE, (x, y) => {
      const [u, v] = [x % 11, y % 8];
      return u === 0 || v === 0 ? mix(COCOA, SPLIT, 0.7) : u === 1 || v === 1 ? mix(COCOA, BAKED, 0.3) : COCOA;
    }, mottle(0.1));
    fillCell(put, WRAPPER, (x, y) => {
      if (y < 5 || y > 14) return OXBLOOD;
      return COCOA_LABEL[y - 7]?.[x - 6] === '#' ? OXBLOOD : CREAM;
    }, mottle(0.1));
    fillCell(put, MALLOW, () => SWEET, mottle(0.07));
  });
}

export function paintBag(): Uint8Array {
  return paintSheet(BAG_SHEET, (put) => {
    const rng = new Rng('bag sheet');
    const mottle = (by: number) => (): number => 1 - by / 2 + rng.next() * by;
    // Marshmallows through clear film: pale rounds with the gaps in shadow.
    const lumps = Array.from({ length: 40 }, (_, i) => [
      (i % 10) * 6.4 + 3 + rng.range(-1.2, 1.2) + (Math.floor(i / 10) % 2) * 3.2,
      8 + Math.floor(i / 10) * 7.6 + rng.range(-1, 1),
    ] as const);
    fillCell(put, FILM, (x, y) => {
      // Slack film above them, gathered in folds.
      if (y < 9) return mix([168, 184, 196], SWEET, (x * 5 + Math.floor(y / 2)) % 7 < 2 ? 0.75 : 0.1);
      const near = Math.min(...lumps.map(([lx, ly]) => Math.min(Math.hypot(x - lx, y - ly), Math.hypot(x - lx - 64, y - ly), Math.hypot(x - lx + 64, y - ly))));
      return near < 2.7 ? SWEET : near < 3.7 ? mix(SWEET, [150, 158, 176], 0.45) : [136, 144, 164];
    }, mottle(0.05));
    // A printed band round it, with one of them on the front and the back.
    for (let x = 0; x < 64; x++) {
      for (let y = 17; y < 32; y++) {
        const half = Math.min(Math.abs(x - 32), 32 - Math.abs(x - 32));
        const edge = y === 17 || y === 31;
        const round = Math.abs(y - 24) <= 4 && half <= 5 && !(Math.abs(y - 24) === 4 && half === 5);
        const shade = round && (y > 26 || x % 64 === 37 || x % 64 === 5);
        const letters = !round && half > 7 && half < 14 && y > 20 && y < 28 && (half * 3 + y) % 4 < 2;
        put(FILM.x + x, FILM.y + y, edge || letters ? CREAM : round ? (shade ? [206, 196, 190] : SWEET) : BAG_BLUE, 0.95 + rng.next() * 0.1);
      }
    }
    fillCell(put, NECK, (x, y) => {
      const near = Math.min(...[[7, 8], [15, 6], [23, 9], [12, 12], [20, 3], [28, 7], [3, 4]].map(([lx, ly]) => Math.hypot(x - lx!, (y - ly!) * 1.1)));
      return near < 3.4 ? SWEET : near < 4.4 ? [196, 194, 198] : [104, 108, 128];
    }, mottle(0.05));
  });
}

const GLOBE_SHEET = 32;

/** The globe with nothing burning in it: smoked at the top, a window down one side. Or with somebody keeping it clean. */
export function paintGlobe(clean = false): Uint8Array {
  return paintSheet(GLOBE_SHEET, (put) => {
    const rng = new Rng('globe');
    fillCell(put, { x: 0, y: 0, w: GLOBE_SHEET, h: GLOBE_SHEET }, (x, y) => {
      const soot = clean ? 0 : Math.max(0, 1 - y / 9);
      const pane: Ink = clean
        ? x % 11 === 3 || x % 11 === 4 ? [226, 236, 234] : [132, 146, 146]
        : x % 16 === 3 || x % 16 === 4 ? [170, 180, 176] : [92, 100, 96];
      return mix(pane, [38, 32, 28], soot * 0.8);
    }, () => 0.94 + rng.next() * 0.12);
  });
}

/** And what comes out of it when there is. The flame is low in the glass. */
export function paintGlow(): Uint8Array {
  return paintSheet(GLOBE_SHEET, (put) => {
    fillCell(put, { x: 0, y: 0, w: GLOBE_SHEET, h: GLOBE_SHEET }, (_, y) => {
      const from = Math.abs(y - 18) / 15;
      const k = Math.max(0, 1 - from * from);
      return mix([176, 74, 18], [255, 238, 184], k * k);
    });
  });
}

let bench: THREE.DataTexture | null = null;
let bag: THREE.DataTexture | null = null;
let globe: THREE.DataTexture | null = null;
let clean: THREE.DataTexture | null = null;
let glow: THREE.DataTexture | null = null;
export const benchTexture = (): THREE.DataTexture => (bench ??= sheetTexture(paintBench(), BENCH_SHEET));
export const bagTexture = (): THREE.DataTexture => (bag ??= sheetTexture(paintBag(), BAG_SHEET));
export const globeTexture = (): THREE.DataTexture => (globe ??= sheetTexture(paintGlobe(), GLOBE_SHEET));
export const cleanGlobeTexture = (): THREE.DataTexture => (clean ??= sheetTexture(paintGlobe(true), GLOBE_SHEET));
export const glowTexture = (): THREE.DataTexture => (glow ??= sheetTexture(paintGlow(), GLOBE_SHEET));
