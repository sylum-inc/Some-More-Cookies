/**
 * What gets picked up and carried: the torch, the fishing rod, and what is on
 * the end of the line.
 *
 * The torch was a white tube that floated along beside whoever had taken it,
 * with nobody's hand on it. The rod was one stick in the stone tile, and it
 * stayed on the bank: they cast, waited, struck and wound with nothing in
 * their hands, and the line ran out to the float from a pole behind them.
 *
 * Both are written as they are held: the middle of the grip is nothing and +Z
 * is away. Everything is cut from one painted sheet.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { fillCell, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { Solid, type Cell, type Point, type Ring } from './tubes.js';

export const KIT_SHEET = 96;
const CORK: Cell = { x: 0, y: 0, w: 24, h: 20 };
/** Butt at the top, tip at the bottom. */
const CANE: Cell = { x: 24, y: 0, w: 12, h: 60 };
const TIN: Cell = { x: 36, y: 0, w: 30, h: 30 };
const HEAD: Cell = { x: 66, y: 0, w: 30, h: 14 };
const KNURL: Cell = { x: 66, y: 14, w: 30, h: 8 };
// Half a texel in from the next one, because these are stretched over whole parts.
const RED: Cell = { x: 66.5, y: 22, w: 7, h: 8 };
const CREAM: Cell = { x: 74.5, y: 22, w: 7, h: 8 };
const STEEL: Cell = { x: 82, y: 22, w: 14, h: 8 };
const GLASS: Cell = { x: 36, y: 30, w: 20, h: 20 };
const REEL: Cell = { x: 56, y: 30, w: 16, h: 16 };
const TWIG: Cell = { x: 72, y: 30, w: 24, h: 30 };
const PLAIN: Cell = { x: 0, y: 60, w: 32, h: 36 };
const BARRED: Cell = { x: 32, y: 60, w: 32, h: 36 };
const FIN: Cell = { x: 64, y: 60, w: 16, h: 16 };
const WEED: Cell = { x: 64, y: 76, w: 32, h: 20 };

const UP: Point = [0, 1, 0];

// --- The torch ---------------------------------------------------------------

/** From the middle of the grip to the glass, metres. */
export const TORCH_LENS_M = 0.1228;
/** How thick it is where the hand is. */
export const TORCH_RADIUS = 0.0148;
/** And round the glass. */
export const TORCH_HEAD_M = 0.0286;

/** Two cells and a bulb: spun aluminium, a fluted barrel, a red slide on the top. */
export function createTorchGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET);
  const round = (away: number, radius: number): Ring => ({ at: [0, 0, away], wide: radius, deep: radius });
  const cap = [round(-0.096, 0.0098), round(-0.093, 0.0142), round(-0.088, 0.0158), round(-0.07, 0.0158), round(-0.067, 0.0136)];
  const barrel = [round(-0.068, TORCH_RADIUS), round(0.056, TORCH_RADIUS)];
  const collar = [round(0.055, 0.0148), round(0.058, 0.0176), round(0.07, 0.0176), round(0.073, 0.0162)];
  const head = [round(0.072, 0.0164), round(0.082, 0.0186), round(0.1, 0.0266), round(0.121, 0.0276)];
  const bezel = [round(0.12, TORCH_HEAD_M), round(0.1235, TORCH_HEAD_M)];
  built.tube({ rings: cap, back: UP, sides: 10, cell: KNURL, closedAtStart: true });
  built.tube({ rings: barrel, back: UP, sides: 10, cell: TIN });
  built.tube({ rings: collar, back: UP, sides: 10, cell: KNURL });
  built.tube({ rings: head, back: UP, sides: 12, cell: HEAD });
  built.tube({ rings: bezel, back: UP, sides: 12, cell: STEEL });
  // The rim in front, and the glass set in it.
  rim(built, 0.1235, TORCH_HEAD_M, 0.0244);
  disc(built, TORCH_LENS_M, 0.0246, GLASS);
  // The slide, on a plate of its own.
  built.slab({ at: [0, 0.0154, 0.026], size: [0.0088, 0.0022, 0.034], top: STEEL });
  built.slab({ at: [0, 0.0182, 0.031], size: [0.0062, 0.0042, 0.0125], top: RED });
  built.block(barrel);
  return built.finish(0.5);
}

/** Its glass alone, for when there is a light behind it. */
export function createLensGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET);
  disc(built, TORCH_LENS_M + 0.0008, 0.0238, GLASS);
  return built.finish();
}

/** The front of a ring, from its outside to its inside. */
function rim(built: Solid, away: number, outer: number, inner: number, sides = 12): void {
  const at = (k: number, radius: number): Point => {
    const angle = (k / sides) * Math.PI * 2;
    return [Math.sin(angle) * radius, Math.cos(angle) * radius, away];
  };
  const uv = (k: number, y: number): Point => built.uv(STEEL.x + 0.5 + ((k / sides) * (STEEL.w - 1)), STEEL.y + y);
  for (let k = 0; k < sides; k++) {
    const [a, b, c, d] = [at(k, outer), at(k + 1, outer), at(k + 1, inner), at(k, inner)];
    built.triangle(a, b, c, uv(k, 1), uv(k + 1, 1), uv(k + 1, 4), [0, 0, away - 0.05]);
    built.triangle(a, c, d, uv(k, 1), uv(k + 1, 4), uv(k, 4), [0, 0, away - 0.05]);
  }
}

/** A round face looking away, painted as seen from in front. */
function disc(built: Solid, away: number, radius: number, cell: Cell, sides = 12): void {
  const at = (k: number): Point => {
    const angle = (k / sides) * Math.PI * 2;
    return [Math.sin(angle) * radius, Math.cos(angle) * radius, away];
  };
  const uv = ([x, y]: Point): Point =>
    built.uv(cell.x + cell.w * (0.5 + (x / radius) * 0.47), cell.y + cell.h * (0.5 - (y / radius) * 0.47));
  for (let k = 0; k < sides; k++) {
    const [a, b, c] = [at(k), at(k + 1), [0, 0, away] as Point];
    built.triangle(a, b, c, uv(a), uv(b), uv(c), [0, 0, away - 0.05]);
  }
}

// --- The rod -----------------------------------------------------------------

/** From the middle of the grip to the end of the butt, and to the tip. */
export const ROD_BUTT_M = 0.2;
export const ROD_TIP_M = 1.62;
/** Where the reel is hung, below the cork and in front of the hand. */
export const REEL_AT: Point = [0, -0.037, 0.118];
/** The rings the line runs through, by how far along the rod they are. */
export const GUIDES_M: readonly number[] = [0.42, 0.78, 1.08, 1.32, 1.5];
/** How far under the cane a ring hangs. */
const GUIDE_DROP_M = 0.011;

/** Split cane, a cork grip, and rings whipped on in red thread. */
export function createRodGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET, true);
  const ring = (away: number, radius: number): Ring => ({ at: [0, 0, away], wide: radius, deep: radius });
  const cork = [ring(-ROD_BUTT_M, 0.0112), ring(-0.19, 0.0128), ring(-0.1, 0.0116), ring(0, 0.0092), ring(0.07, 0.0096), ring(0.092, 0.0078)];
  built.tube({ rings: [ring(-ROD_BUTT_M - 0.006, 0.0078), ring(-ROD_BUTT_M, 0.0112)], back: UP, sides: 6, cell: STEEL, closedAtStart: true });
  built.tube({ rings: cork, back: UP, sides: 6, cell: CORK });
  // Where the reel is clamped.
  built.tube({ rings: [ring(0.09, 0.0084), ring(0.146, 0.0084)], back: UP, sides: 6, cell: STEEL });
  const cane = [0.144, 0.3, 0.5, 0.7, 0.88, 1.05, 1.2, 1.34, 1.47, 1.56, ROD_TIP_M].map((away) =>
    ring(away, 0.0062 - ((away - 0.144) / (ROD_TIP_M - 0.144)) * 0.0046),
  );
  built.tube({ rings: cane, back: UP, sides: 4, cell: CANE, closed: true });
  for (const away of GUIDES_M) {
    built.slab({ at: [0, -GUIDE_DROP_M / 2 - 0.002, away], size: [0.0022, GUIDE_DROP_M, 0.0022], top: STEEL });
    built.slab({ at: [0, -GUIDE_DROP_M - 0.002, away], size: [0.0066, 0.002, 0.003], top: STEEL });
  }
  built.block(cork);
  return built.finish(0.5);
}

/**
 * How far along the bend a place on the rod is: nothing at the reel, all of it
 * at the tip, and most of the curve in the last half, which is what a taper does.
 */
export function alongTheBend(away: number): number {
  const s = Math.max(0, Math.min(1, (away - 0.16) / (ROD_TIP_M - 0.16)));
  return s * s * (1.45 - 0.45 * s);
}

/** Where a place on the rod is with the tip pulled this far across, in the rod's own frame. */
export function bentTo([x, y, z]: Point, [across, up]: readonly [number, number]): Point {
  const k = alongTheBend(z);
  // It is as long as it was, so a tip that goes across comes back too.
  return [x + across * k, y + up * k, z - ((across * across + up * up) * k * 0.42) / ROD_TIP_M];
}

/** Bends a rod, given where every corner of it is when it is straight. */
export function bendRod(rod: THREE.BufferGeometry, straight: ArrayLike<number>, by: readonly [number, number]): void {
  const position = rod.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = bentTo([straight[i * 3]!, straight[i * 3 + 1]!, straight[i * 3 + 2]!], by);
    position.setXYZ(i, x, y, z);
  }
  position.needsUpdate = true;
}

/** The reel's frame and its foot. What turns is {@link createSpoolGeometry}. */
export function createReelGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET, true);
  const [, y, z] = REEL_AT;
  built.slab({ at: [0, -0.0135, z], size: [0.007, 0.012, 0.012], top: STEEL });
  built.slab({ at: [0, -0.0095, z], size: [0.0075, 0.0035, 0.05], top: STEEL });
  const wheel = (from: number, to: number, radius: number): Ring[] => [
    { at: [from, y, z], wide: radius, deep: radius },
    { at: [to, y, z], wide: radius, deep: radius },
  ];
  built.tube({ rings: wheel(0.0065, 0.0105, 0.0265), back: UP, sides: 10, cell: REEL, closed: true, closedAtStart: true });
  // The line that is wound on it.
  built.tube({ rings: wheel(-0.0068, 0.0065, 0.0165), back: UP, sides: 10, cell: CREAM });
  return built.finish(0.5);
}

/** The side of the reel that goes round, about its own middle, with the handle on it. */
export function createSpoolGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET, true);
  const rings: Ring[] = [
    { at: [-0.0105, 0, 0], wide: 0.025, deep: 0.025 },
    { at: [-0.0068, 0, 0], wide: 0.025, deep: 0.025 },
  ];
  built.tube({ rings, back: UP, sides: 10, cell: REEL, closed: true, closedAtStart: true });
  built.slab({ at: [-0.0122, 0, 0], size: [0.0026, 0.0055, 0.034], top: STEEL });
  for (const end of [-1, 1]) {
    const knob: Ring[] = [
      { at: [-0.0245, 0, end * 0.015], wide: 0.0036, deep: 0.0036 },
      { at: [-0.013, 0, end * 0.015], wide: 0.0042, deep: 0.0042 },
    ];
    built.tube({ rings: knob, back: UP, sides: 6, cell: CREAM, closedAtStart: true });
  }
  return built.finish(0.5);
}

/** A forked stick pushed into the bank, with the ground at nothing. */
export const FORK_UP_M = 0.56;
export function createForkGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET);
  const ring = (at: Point, radius: number): Ring => ({ at, wide: radius, deep: radius });
  const stem = [ring([0.012, -0.12, 0], 0.0135), ring([-0.006, 0.2, 0.004], 0.0125), ring([0.002, FORK_UP_M - 0.05, 0], 0.0135)];
  built.tube({ rings: stem, back: [0, 0, 1], sides: 5, cell: TWIG });
  built.tube({ rings: [stem[2]!, ring([0.05, FORK_UP_M + 0.045, 0.006], 0.0098), ring([0.072, FORK_UP_M + 0.13, 0.004], 0.0084)], back: [0, 0, 1], sides: 5, cell: TWIG, closed: true });
  built.tube({ rings: [stem[2]!, ring([-0.044, FORK_UP_M + 0.05, -0.004], 0.0106), ring([-0.055, FORK_UP_M + 0.105, 0], 0.0094)], back: [0, 0, 1], sides: 5, cell: TWIG, closed: true });
  built.block(stem);
  return built.finish(0.5);
}

/** The float, a size and a half too big: it is the only thing there is to watch. */
export function createFloatGeometry(): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET);
  built.turned({ at: [0, 0, 0], sides: 7, cell: CREAM, profile: [[0, -0.062], [0.02, -0.035], [0.03, 0]] });
  built.turned({ at: [0, 0, 0], sides: 7, cell: RED, profile: [[0.03, 0], [0.026, 0.024], [0.0075, 0.042], [0.0075, 0.082], [0, 0.082]] });
  return built.finish(0);
}

// --- What comes up on it -----------------------------------------------------

/** What a fish is like to look at. */
export interface FishLook {
  /** Metres, nose to tail, and how deep it is for that. */
  readonly longM: number;
  readonly deep: number;
  readonly barred: boolean;
  /** What the painted fish is multiplied by. */
  readonly tint: Ink;
}

/** By what they are called, because that is all the simulation says about them. */
export const FISH_LOOKS: Readonly<Record<string, FishLook>> = {
  'a smallmouth': { longM: 0.36, deep: 0.31, barred: true, tint: [0.92, 0.84, 0.58] },
  'a walleye': { longM: 0.44, deep: 0.23, barred: true, tint: [1.02, 0.94, 0.6] },
  'a perch': { longM: 0.23, deep: 0.3, barred: true, tint: [1.12, 1.02, 0.52] },
  'a channel cat': { longM: 0.5, deep: 0.23, barred: false, tint: [0.62, 0.66, 0.72] },
  'a shiner': { longM: 0.16, deep: 0.24, barred: false, tint: [1.22, 1.28, 1.34] },
  'a small trout': { longM: 0.24, deep: 0.24, barred: false, tint: [1.02, 0.92, 0.72] },
  'a chub': { longM: 0.25, deep: 0.26, barred: false, tint: [0.98, 0.96, 0.84] },
  'a bluegill': { longM: 0.2, deep: 0.5, barred: true, tint: [0.72, 0.88, 1.02] },
  'a bowfin': { longM: 0.54, deep: 0.2, barred: false, tint: [0.7, 0.72, 0.5] },
  'a warmouth': { longM: 0.21, deep: 0.44, barred: true, tint: [0.86, 0.72, 0.56] },
  'a surfperch': { longM: 0.31, deep: 0.42, barred: true, tint: [1.02, 1.06, 1.12] },
  'a small rockfish': { longM: 0.33, deep: 0.34, barred: false, tint: [1.5, 0.74, 0.42] },
};

/**
 * A fish on a line, hanging by the mouth, which is at nothing.
 *
 * Nobody had seen one. It was landed, and there was a sentence about it.
 */
export function createFishGeometry({ longM, deep, barred, tint }: FishLook): THREE.BufferGeometry {
  const built = new Solid(KIT_SHEET);
  const half = (longM * deep) / 2;
  const along = (t: number, k: number, belly = 0): Ring => ({
    at: [0, -t * longM, belly * half],
    wide: Math.max(0.003, half * k * 0.46),
    deep: Math.max(0.003, half * k),
  });
  // Its back is to +Z and its belly to -Z, and it hangs a little curled.
  const rings = [along(0, 0.16), along(0.07, 0.5), along(0.2, 0.84), along(0.36, 1), along(0.54, 0.86, 0.02), along(0.7, 0.52, 0.06), along(0.81, 0.26, 0.12)];
  built.tube({ rings, back: [0, 0, 1], sides: 8, cell: barred ? BARRED : PLAIN, closed: true, closedAtStart: true });
  const fin = (points: readonly Point[], ): void => {
    const uv = [built.uv(FIN.x + 1, FIN.y + 1), built.uv(FIN.x + 15, FIN.y + 2), built.uv(FIN.x + 14, FIN.y + 15), built.uv(FIN.x + 1, FIN.y + 14)];
    // Both sides of something as thin as this can be seen.
    for (const side of [-1, 1]) {
      for (let i = 1; i + 1 < points.length; i++) {
        built.triangle(points[0]!, points[i]!, points[i + 1]!, uv[0]!, uv[i]!, uv[i + 1]!, [side, -longM / 2, 0]);
      }
    }
  };
  const y = (t: number): number => -t * longM;
  fin([[0, y(0.79), half * 0.12], [0, y(0.98), half * 0.95], [0, y(0.9), half * 0.14], [0, y(1), -half * 0.6]]);
  fin([[0, y(0.24), half * 0.86], [0, y(0.3), half * 1.52], [0, y(0.52), half * 1.36], [0, y(0.62), half * 0.72]]);
  fin([[0, y(0.36), -half * 0.9], [0, y(0.44), -half * 1.4], [0, y(0.48), -half * 0.9]]);
  fin([[0, y(0.6), -half * 0.6], [0, y(0.7), -half * 1.12], [0, y(0.74), -half * 0.36]]);
  return tinted(built.finish(0), tint);
}

/** For a moment it was the fish of your life. */
export function createWeedGeometry(): THREE.BufferGeometry {
  const rng = new Rng('a length of kelp');
  const built = new Solid(KIT_SHEET);
  for (let k = 0; k < 5; k++) {
    const angle = k * 1.26 + rng.range(-0.3, 0.3);
    const long = rng.range(0.3, 0.58);
    const out = rng.range(0.02, 0.06);
    const rings = [0, 0.12, 0.4, 0.75, 1].map((t): Ring => ({
      at: [Math.sin(angle) * out * Math.sin(t * 5 + k), -t * long, Math.cos(angle) * out * Math.sin(t * 4 + k)],
      wide: [0.005, 0.012, 0.024, 0.019, 0.003][Math.round(t * 4)] ?? 0.012,
      deep: 0.0024,
    }));
    built.tube({ rings, back: [Math.sin(angle), 0, Math.cos(angle)], sides: 4, cell: WEED, closed: true });
  }
  return built.finish(0.2);
}

function tinted(geometry: THREE.BufferGeometry, [r, g, b]: Ink): THREE.BufferGeometry {
  const color = geometry.getAttribute('color');
  for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * r, color.getY(i) * g, color.getZ(i) * b);
  return geometry;
}

// --- What it is painted with -------------------------------------------------

const TIN_FACE: Ink = [132, 138, 142];
const TIN_DARK: Ink = [66, 72, 80];
const TIN_LIT: Ink = [206, 212, 210];
const IRON: Ink = [40, 42, 48];
const CORK_FACE: Ink = [158, 116, 72];
const CORK_PIT: Ink = [92, 60, 36];
const CANE_FACE: Ink = [148, 98, 44];
const CANE_DARK: Ink = [96, 58, 26];
const CANE_LIT: Ink = [186, 136, 70];
const THREAD: Ink = [122, 30, 24];
const PAINT_RED: Ink = [206, 52, 32];
const PAINT_CREAM: Ink = [226, 214, 184];
const FISH_BACK: Ink = [58, 70, 56];
const FISH_SIDE: Ink = [142, 148, 122];
const FISH_BELLY: Ink = [214, 208, 186];
const WEED_FACE: Ink = [84, 78, 32];

export function paintKit(): Uint8Array {
  const rng = new Rng('what is carried');
  const mottle = (by = 0.1) => (): number => 1 - by / 2 + rng.next() * by;
  return paintSheet(KIT_SHEET, (put) => {
    fillCell(put, { x: 0, y: 0, w: KIT_SHEET, h: KIT_SHEET }, () => TIN_DARK);
    // Cork, in the rings it is turned from. A texel is six times as long down
    // the rod as it is round it, so a pit is a few of them side by side.
    const rows = Array.from({ length: CORK.h }, () => ({ tone: rng.range(0.84, 1.1), pit: Math.floor(rng.next() * CORK.w), wide: rng.chance(0.55) ? rng.range(2, 5) : 0 }));
    fillCell(put, CORK, (x, y) => {
      const { tone, pit, wide } = rows[y]!;
      const pitted = (x - pit + CORK.w) % CORK.w < wide;
      return mix([0, 0, 0], pitted ? CORK_PIT : CORK_FACE, tone);
    }, mottle(0.08));
    // Cane in strips, and a red whipping wherever there is a ring.
    fillCell(put, CANE, (x) => (x % 3 === 0 ? CANE_DARK : x % 3 === 1 ? CANE_LIT : CANE_FACE), mottle(0.12));
    for (const away of [0.16, ...GUIDES_M, 1.6]) {
      const y = Math.round(((away - 0.144) / (ROD_TIP_M - 0.144)) * CANE.h);
      for (const row of [y - 1, y]) for (let x = 0; x < CANE.w; x++) put(CANE.x + x, CANE.y + Math.max(0, Math.min(CANE.h - 1, row)), THREAD);
    }
    fluted(put, TIN, mottle(0.06));
    // The spun part has rings in it, and the light goes round it in one band.
    fillCell(put, HEAD, (x, y) => mix(metal((x + 0.5) / HEAD.w), TIN_DARK, y % 5 === 4 ? 0.5 : 0), mottle(0.05));
    fillCell(put, KNURL, (x, y) => mix(metal((x + 0.5) / KNURL.w), IRON, (x + y) % 2 === 0 ? 0.62 : 0.24));
    fillCell(put, STEEL, (x, y) => (y < 2 ? TIN_LIT : y > 5 ? TIN_DARK : TIN_FACE), mottle(0.08));
    fillCell(put, { x: 66, y: 22, w: 8, h: 8 }, () => PAINT_RED, mottle(0.1));
    fillCell(put, { x: 74, y: 22, w: 8, h: 8 }, () => PAINT_CREAM, mottle(0.08));
    // A reflector round a bulb that is off: rings, and a dark one round the edge.
    fillCell(put, GLASS, (x, y) => {
      const r = Math.hypot(x - 9.5, y - 9.5);
      return r < 2 ? [236, 226, 190] : r < 3.2 ? TIN_DARK : r < 8.6 ? mix(TIN_LIT, TIN_FACE, (Math.floor(r) % 2) * 0.7) : IRON;
    });
    fillCell(put, REEL, (x, y) => (((x + 2) % 5) - 2) ** 2 + (((y + 2) % 5) - 2) ** 2 < 1.5 ? [18, 19, 24] : IRON, mottle(0.2));
    fillCell(put, TWIG, (x) => (x % 6 === 0 ? [44, 32, 24] : x % 6 > 3 ? [104, 84, 62] : [74, 57, 42]), mottle(0.3));
    for (const cell of [PLAIN, BARRED]) fish(put, cell, rng);
    fillCell(put, FIN, (x) => (x % 3 === 0 ? [96, 88, 62] : [146, 132, 92]), mottle(0.16));
    fillCell(put, WEED, (x) => (x % 8 === 0 ? [48, 46, 20] : WEED_FACE), mottle(0.3));
  });
}

/** Round a polished tube, from the underside over the top and back. */
function metal(round: number): Ink {
  const up = Math.abs(round - 0.5) * 2;
  if (up < 0.16) return TIN_LIT;
  return up < 0.55 ? TIN_FACE : mix(TIN_FACE, TIN_DARK, Math.min(1, (up - 0.55) * 3));
}

function fluted(put: Put, cell: Cell, mottle: () => number): void {
  fillCell(put, cell, (x, y) => {
    const face = metal((x + 0.5) / cell.w);
    // Plain at both ends, where a thumbnail finds the join.
    if (y < 2 || y >= cell.h - 2) return face;
    return x % 3 === 0 ? mix(face, IRON, 0.66) : x % 3 === 1 ? mix(face, TIN_LIT, 0.22) : face;
  }, mottle);
}

/** Dark along the back, pale underneath, a gill, an eye on each side. */
function fish(put: Put, cell: Cell, rng: Rng): void {
  const barred = cell === BARRED;
  fillCell(put, cell, (x, y) => {
    const up = 1 - Math.abs((x + 0.5) / cell.w - 0.5) * 2;
    let ink = up > 0.7 ? FISH_BACK : up > 0.36 ? mix(FISH_SIDE, FISH_BACK, (up - 0.36) * 1.4) : FISH_BELLY;
    if (barred && up > 0.3 && y > 8 && (y + Math.floor(up * 4)) % 6 < 2) ink = mix(ink, [30, 34, 28], 0.62);
    if (!barred && up > 0.42 && y > 7 && rng.next() < 0.12) ink = mix(ink, [28, 28, 24], 0.6);
    // Scales.
    if ((x + (y % 2) * 1) % 2 === 0 && y > 7) ink = mix(ink, [232, 230, 214], 0.1);
    if (y === 7 && up > 0.12 && up < 0.8) ink = mix(ink, [40, 30, 28], 0.6);
    return ink;
  }, () => 0.94 + rng.next() * 0.12);
  for (const x of [8, cell.w - 10]) {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) put(cell.x + x + i, cell.y + 3 + j, [14, 14, 16]);
    put(cell.x + x + (x < 16 ? -1 : 2), cell.y + 3, [214, 176, 74]);
  }
}

let sheet: THREE.DataTexture | null = null;

/** One sheet, whatever is being carried. */
export function kitTexture(): THREE.DataTexture {
  sheet ??= sheetTexture(paintKit(), KIT_SHEET);
  return sheet;
}
