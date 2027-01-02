/**
 * What the wood at each campsite is, to look at: what it is the bark of, what
 * it is like inside, and what shape the pieces are.
 *
 * It was one and the same brown log everywhere, whatever the campsite's own
 * file said that it was: silver driftwood, the white limbs of an aspen, one
 * slat of a pallet, oak that has been in a bog since before there was anybody
 * to burn it. What it burns like is the simulation's, and only goes by kind.
 *
 * Every picture is laid out as the fire's own is (`firewood.ts`), so whatever
 * can be cut from that can be cut from these.
 */

import * as THREE from 'three';
import { Rng, TAU, clamp01, hashString, lerp, type FuelGrade } from '@somemore/sim';
import { BARK, SAWN, SPLIT, TWIG, WOOD_SHEET, createSplitLogGeometry, cut, paintSawn, paintSplit, paintTwig, round, type Fine, type Inside } from './firewood.js';
import { barkPainter, type BarkKind } from './floraAtlas.js';
import { endGrain, wood as grain } from './landmarkSheet.js';
import { fallen, these, type Lay, type Lump } from './laid.js';
import { blotches, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { Solid, type Point } from './tubes.js';

/** One sort of a wood: what a piece of it is like to put down, how it lies where nobody has kept it anywhere, and the shape of it, of which there are a few. */
export interface SortOfWood extends Lump {
  readonly lies: Lay;
  readonly make: (which: number) => THREE.BufferGeometry;
}

export interface Wood extends Partial<Readonly<Record<FuelGrade, SortOfWood>>> {
  readonly paint: (put: Put, rng: Rng) => void;
}

/* --- What it is cut into --------------------------------------------------- */

/** How many of each shape there are. In a heap, two that are the same are never next to each other. */
export const SHAPES = 3;

const ANYHOW: Readonly<Record<FuelGrade, Lay>> = { log: fallen(0.72), kindling: fallen(0.36), tinder: fallen(0.26) };

/** Any way round, for what is round. */
const ROUND = [0, 1.9, 3.7, 0.8, 5.2, 2.6];
/** Much the same way up as it was: one side of it has been in the wet. */
const AS_IT_LAY = [0, 0.4, -0.3, 0.15, -0.45];
/** On a split face, or bark up. */
const ON_A_FACE = [0.7, -0.74, 2.5, -0.68, 0.76, -2.45];
const FLAT = [0, Math.PI];

/** Split down the middle, and down the middle again. */
const billet = (longM: number, thickM: number, lies: Lay = ANYHOW.log): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 2, rolls: ON_A_FACE, lies,
  make: (which) => createSplitLogGeometry(longM, thickM, which),
});

interface LimbOptions {
  readonly sides?: number;
  /** Branches, snapped off short. */
  readonly stubs?: number;
  /** How far the middle of it is off the straight, for its length. */
  readonly bow?: number;
  /** Sawn through, and not snapped. */
  readonly sawn?: boolean;
  readonly taper?: number;
  readonly rolls?: readonly number[];
}

/** As it grew, and then came down. */
const limb = (longM: number, thickM: number, lies: Lay = ANYHOW.log, { sides = 6, stubs = 0, bow = 0, sawn = false, taper = 0.84, rolls = ROUND }: LimbOptions = {}): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 2, rolls, lies,
  make: (which) => {
    const rng = new Rng(`limb:${which}:${longM}:${thickM}`);
    const solid = new Solid(WOOD_SHEET);
    cut(solid, rng, { length: longM, strips: round(rng, thickM, sides), heart: [0, 0], tree: thickM * 1.02, taper, bow: longM * bow, splintered: sawn ? 0 : thickM * 0.9 });
    for (let i = 0; i < stubs; i++) {
      const [along, a, out] = [(rng.range(0.15, 0.85) - 0.5) * longM, rng.range(0, TAU), thickM * rng.range(1.9, 3)];
      const [y, z] = [Math.cos(a), Math.sin(a)];
      const at = (far: number, on: number): Point => [along + on, y * far, z * far];
      solid.tube({ rings: [{ at: at(thickM * 0.6, 0), wide: thickM * 0.34, deep: thickM * 0.34 }, { at: at(out, thickM * rng.range(0.5, 1.3)), wide: thickM * 0.2, deep: thickM * 0.2 }], back: [1, 0, 0], sides: 3, cell: BARK, closed: true });
    }
    return solid.finish();
  },
});

/** What has had the wind on it all its life, or the sea: nowhere is it straight, and its ends are as old as the rest of it. */
const twisted = (longM: number, thickM: number, lies: Lay = ANYHOW.log, { sides = 5, stubs = 0, wander = 0.07, thin = 0.5, rolls = ROUND }: Omit<LimbOptions, 'bow' | 'sawn' | 'taper'> & { readonly wander?: number; readonly thin?: number } = {}): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 2, rolls, lies,
  make: (which) => {
    const rng = new Rng(`twisted:${which}:${longM}:${thickM}`);
    const solid = new Solid(WOOD_SHEET);
    const off = (): number => rng.range(-wander, wander) * longM;
    const rings = (thickM > 0.03 ? [0, 0.3, 0.68, 1] : [0, 0.42, 1]).map((t, i, { length }) => {
      const r = thickM * (1 - (1 - thin) * t) * rng.range(0.88, 1.1);
      const end = i === 0 || i === length - 1;
      return { at: [(t - 0.5) * longM, end ? 0 : off() * 0.6, end ? 0 : off()] as Point, wide: end ? r * 0.72 : r, deep: end ? r * 0.72 : r };
    });
    solid.tube({ rings, back: [0, 1, 0], sides, cell: BARK, closed: true, closedAtStart: true });
    for (let i = 0; i < stubs; i++) {
      const from = rings[1 + (i % (rings.length - 2))]!;
      const [a, out] = [rng.range(-1.9, 1.9), thickM * rng.range(2, 4.4)];
      const to: Point = [from.at[0] + out * rng.range(0.3, 0.9), from.at[1] + Math.cos(a) * out, from.at[2] + Math.sin(a) * out];
      solid.tube({ rings: [{ at: from.at, wide: from.wide * 0.5, deep: from.wide * 0.5 }, { at: to, wide: from.wide * 0.16, deep: from.wide * 0.16 }], back: [1, 0, 0], sides: 3, cell: BARK });
    }
    return solid.finish();
  },
});

/** Sawn four square. `broken` is how far in from the end of it it has gone, metres. */
const board = (longM: number, wideM: number, highM: number, lies: Lay = ANYHOW.log, { broken = 0 }: { readonly broken?: number } = {}): SortOfWood => ({
  longM, wideM, highM, rolls: FLAT, lies,
  make: (which) => {
    const rng = new Rng(`board:${which}:${longM}:${wideM}`);
    const solid = new Solid(WOOD_SHEET);
    const [w, h] = [wideM / 2, highM / 2];
    const sides = [[[-w, h], [w, h], BARK], [[w, h], [w, -h], SPLIT], [[w, -h], [-w, -h], BARK], [[-w, -h], [-w, h], SPLIT]] as const;
    cut(solid, rng, { length: longM * rng.range(0.94, 1), strips: sides.map(([a, b, cell]) => ({ cell, points: [a, b], from: 0.01, to: 0.99 })), heart: [0, 0], tree: Math.max(w, h) * 1.05, splintered: broken });
    return solid.finish();
  },
});

/** Split small: one side of it bark, and the rest of it pale. */
const stick = (longM: number, thickM: number, lies: Lay = ANYHOW.kindling): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 1.7, rolls: [0, 2.1, -2.1, 0.1], lies,
  make: (which) => {
    const rng = new Rng(`stick:${which}:${longM}:${thickM}`);
    const solid = new Solid(WOOD_SHEET);
    const at = (a: number): readonly [number, number] => [Math.sin(a) * thickM * rng.range(0.85, 1.2), Math.cos(a) * thickM * rng.range(0.85, 1.1)];
    const [a, b, c] = [at(0.1), at(TAU / 3), at(-TAU / 3)];
    cut(solid, rng, { length: longM * rng.range(0.86, 1.06), strips: [{ cell: TWIG, points: [b, c], from: 0.05, to: 0.9 }, { cell: SPLIT, points: [c, a], from: 0.1, to: 0.7 }, { cell: SPLIT, points: [a, b], from: 0.3, to: 0.95 }], heart: [0, -thickM], tree: thickM * 3, taper: 0.9, splintered: thickM * 0.8 });
    return solid.finish();
  },
});

/** Off the end of a branch: no thicker than a pencil, and it comes to nothing. */
const twig = (longM: number, thickM: number, lies: Lay = ANYHOW.tinder): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 2, rolls: ROUND, lies,
  make: (which) => {
    const rng = new Rng(`twig:${which}:${longM}:${thickM}`);
    const solid = new Solid(WOOD_SHEET);
    const ring = (t: number, r: number): { at: Point; wide: number; deep: number } => ({ at: [(t - 0.5) * longM, t === 0.5 ? rng.range(-0.04, 0.05) * longM : 0, t === 0.5 ? rng.range(-0.09, 0.09) * longM : 0], wide: r, deep: r });
    solid.tube({ rings: [ring(0, thickM), ring(0.5, thickM * 0.8), ring(1, thickM * 0.25)], back: [0, 1, 0], sides: 3, cell: TWIG, closedAtStart: true });
    // And what it branched into, some of them.
    const [side, far] = [rng.chance(0.5) ? 1 : -1, rng.range(0.2, 0.34) * longM];
    if (which % SHAPES === 0) solid.tube({ rings: [ring(0.5, thickM * 0.6), { at: [far * 0.9, 0.02 * longM, side * far * 0.8], wide: thickM * 0.2, deep: thickM * 0.2 }], back: [0, 1, 0], sides: 3, cell: TWIG });
    return solid.finish();
  },
});

/** Bark that has come off, and rolled itself up again. */
const curl = (longM: number, acrossM: number, lies: Lay = ANYHOW.tinder): SortOfWood => ({
  longM, wideM: acrossM, highM: acrossM * 0.8, rolls: [0.4, 2.8, -1.2, 1.7], lies,
  make: (which) => {
    const rng = new Rng(`curl:${which}:${longM}:${acrossM}`);
    const solid = new Solid(WOOD_SHEET);
    const [pieces, turns, skew] = [5, rng.range(0.9, 1.35), rng.range(-0.12, 0.12)];
    const line = Array.from({ length: pieces + 1 }, (_, i): readonly [number, number] => {
      const [a, r] = [(i / pieces) * turns * TAU, (acrossM / 2) * (1 - 0.5 * (i / pieces))];
      return [Math.sin(a) * r, Math.cos(a) * r];
    });
    const at = (i: number, end: number): Point => [end * longM * 0.5 + line[i]![0] * skew * 4, line[i]![1], line[i]![0]];
    for (let i = 0; i < pieces; i++) {
      const [a, b, c, d] = [at(i, -1), at(i + 1, -1), at(i + 1, 1), at(i, 1)];
      for (const [cell, from] of [[BARK, [0, 0, 0]], [TWIG, [0, (a[1] + b[1]) * 2, (a[2] + b[2]) * 2]]] as const) {
        const uv = (k: number, v: number): Point => solid.uv(cell.x + 0.5 + (k / pieces) * (cell.w - 1), cell.y + 0.5 + v * (cell.h - 1) * 0.5);
        solid.triangle(a, b, c, uv(i, 0), uv(i + 1, 0), uv(i + 1, 1), from);
        solid.triangle(a, c, d, uv(i, 0), uv(i + 1, 1), uv(i, 1), from);
      }
    }
    return solid.finish();
  },
});

/** Cut down by somebody with four good teeth, at both ends. */
const gnawed = (longM: number, thickM: number, lies: Lay = ANYHOW.log): SortOfWood => ({
  longM, wideM: thickM * 2, highM: thickM * 2, rolls: ROUND, lies,
  make: (which) => {
    const rng = new Rng(`gnawed:${which}:${longM}:${thickM}`);
    const solid = new Solid(WOOD_SHEET);
    const [half, tip] = [longM / 2, thickM * rng.range(1.7, 2.3)];
    const ring = (x: number, r: number): { at: Point; wide: number; deep: number } => ({ at: [x, 0, 0], wide: r, deep: r });
    const [near, far, thin] = [thickM, thickM * 0.88, thickM < 0.03];
    const sides = thin ? 4 : 7;
    solid.tube({ rings: [ring(-half + tip, near), ring(half - tip, far)], back: [0, 1, 0], sides, cell: BARK });
    for (const [end, r] of [[-1, near], [1, far]] as const) {
      const bitten = thin ? [] : [ring(end * (half - tip * 0.3), r * 0.4)];
      solid.tube({ rings: [ring(end * (half - tip), r * 0.98), ...bitten, ring(end * half, r * 0.1)], back: [0, 1, 0], sides, cell: TWIG });
    }
    return solid.finish();
  },
});

/* --- What it is painted with ----------------------------------------------- */

const times = ([r, g, b]: Ink, [kr, kg, kb]: Ink): Ink => [r * kr, g * kg, b * kb];

/** What is over the bark of it: given how far round it a dot is, 0 at the top and again at the top, how far along it, and what is there without. */
type Over = (rng: Rng) => (round: number, along: number, ink: Ink) => Ink;

/** The bark of a tree there are pictures of, in the colour it has here. */
const barkOf = (kind: BarkKind, colour: Ink = [1, 1, 1], ...over: readonly Over[]) => (put: Put, rng: Rng): void => {
  const at = barkPainter(kind, rng.int(0, 1 << 20));
  paintBark(put, rng, (x, y) => times(at(x, y), colour), over);
};

/**
 * The same with everything in it twice the size, and longer than that: nothing
 * that is no thicker than an arm has plates as wide as a tree has. And somebody
 * looks down at it from six feet over it, where a crack the size that it is on
 * the tree is thinner than one dot of the picture: of a row of those every
 * other one is there, and it has spots. Both halves of it are the one half, so
 * that there is no join.
 */
const broad = (kind: BarkKind, colour: Ink = [1, 1, 1], ...over: readonly Over[]) => (put: Put, rng: Rng): void => {
  const at = barkPainter(kind, rng.int(0, 1 << 20));
  paintBark(put, rng, (x, y) => times(at(Math.floor(Math.abs(x + 0.5 - BARK.w / 2) / 2), Math.floor(y / 3)), colour), over);
};

function paintBark(put: Put, rng: Rng, at: (x: number, y: number) => Ink, over: readonly Over[]): void {
  const layers = over.map((each) => each(rng));
  for (let y = 0; y < BARK.h; y++) {
    for (let x = 0; x < BARK.w; x++) put(BARK.x + x, BARK.y + y, layers.reduce((ink, layer) => layer(x / BARK.w, y / BARK.h, ink), at(x, BARK.h - 1 - y)));
  }
}

/** Something green, on that much of it. */
const grown = (ink: Ink, much: number): Over => (rng) => {
  const patch = blotches(rng, 9);
  return (round, along, under) => {
    const k = patch(round * BARK.w, along * BARK.h) + 0.22 * Math.cos(round * TAU);
    return k > 1 - much ? mix(under, times(ink, [0.8 + k * 0.4, 0.8 + k * 0.4, 0.8 + k * 0.4]), 0.85) : under;
  };
};

/** The side that has been lying in the wet, and how dark that is. */
const soaked = (dark: number): Over => (rng) => {
  const wander = blotches(rng, 7);
  return (round, along, under) => {
    const edge = 0.29 + 0.07 * (wander(round * BARK.w, along * BARK.h) - 0.5);
    const k = Math.abs(round - 0.5) < 0.5 - edge ? dark : 1;
    return times(under, [k, k, k * 1.04]);
  };
};

/** Stains out of the ground, a few. */
const stained = (ink: Ink, much = 0.3): Over => (rng) => {
  const patch = blotches(rng, 13);
  return (round, along, under) => mix(under, ink, Math.max(0, patch(round * BARK.w, along * BARK.h) - 1 + much * 1.6) * 1.4);
};

const inside = (heart: Ink, sap: Ink, rim: Ink = [58, 45, 35]): Inside => ({ heart, sap, grain: mix(heart, [0, 0, 0], 0.22), ring: mix(heart, [0, 0, 0], 0.16), rim });
/** The bark of its twigs, from the one colour. */
const fine = (face: Ink, lit = 1.34): Fine => [times(face, [0.4, 0.38, 0.38]), times(face, [0.7, 0.68, 0.68]), face, times(face, [lit, lit, lit])];

/** A wood as it grew. */
const grew = (bark: (put: Put, rng: Rng) => void, within: Inside, twigs: Fine) => (put: Put, rng: Rng): void => {
  bark(put, rng);
  paintSplit(put, rng, within);
  paintSawn(put, rng, within);
  paintTwig(put, rng, twigs);
};

/** What is hammered into a board, or was: how far along it and how far across, 0 to 1. */
interface Nailed {
  readonly at: readonly (readonly [along: number, across: number])[];
  /** A staple is as long as that, in dots. A hole is where a nail was. */
  readonly staple?: number;
}

const RUST: Ink = [104, 58, 34];

/** Sawn, and out in the weather since. */
const sawn = (pale: Ink, dark: Ink, { at, staple = 0 }: Nailed = { at: [] }) => (put: Put, rng: Rng): void => {
  for (const cell of [BARK, SPLIT, TWIG]) grain(put, cell, rng, pale, dark, { cracks: 5, knots: cell === BARK ? 3 : 0 });
  endGrain(put, SAWN, rng, pale, dark);
  for (const [along, across] of at) {
    const [x, y] = [BARK.x + Math.round(across * BARK.w + rng.range(-3, 3)), BARK.y + Math.round(along * BARK.h)];
    // It has run down the grain of it, either way.
    for (let j = -6; j <= 7; j++) for (let i = -2; i <= 3; i++) {
      const k = (1 - Math.abs(j) / 8) * (1 - Math.abs(i - 0.5) / 3.4);
      if (rng.chance(k)) put(x + i, y + j, mix(pale, RUST, 0.35 + 0.5 * k), 0.9);
    }
    if (staple > 0) {
      for (let j = 0; j < staple; j++) for (const i of [0, 1]) put(x + i, y + j, [188, 190, 196], i === 0 ? 1 : 0.7);
    } else for (const [i, j] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] as const) put(x + i, y + j, [26, 20, 18]);
  }
};

/** A nail in each corner of it and two through the middle, and only the holes left. */
const PALLET: Nailed = { at: [0.05, 0.5, 0.94].flatMap((along) => [[along, 0.24], [along, 0.72]] as const) };

const silver = (colour: Ink, ...over: readonly Over[]): ((put: Put, rng: Rng) => void) => {
  const pale: Ink = times([158, 149, 138], colour);
  const end = inside(times([118, 110, 100], colour), times([150, 141, 130], colour), times([92, 85, 77], colour));
  return grew(broad('weathered', colour, ...over), end, fine(times(pale, [0.86, 0.85, 0.84]), 1.3));
};

/** The same with the thin stuff darker than that: on a pale floor what is as pale as the floor is not there. */
const withTwigs = (of: (put: Put, rng: Rng) => void, ink: Ink) => (put: Put, rng: Rng): void => {
  of(put, rng);
  paintTwig(put, rng, fine(ink, 1.3));
};

/** What a white bark comes to, lying out in the leaves. */
const LAIN: Ink = [0.76, 0.755, 0.73];
const BIRCH_BARK = barkOf('birch', [0.78, 0.77, 0.74]);
/** What is under it: the inside of a curl. */
const BISCUIT: Fine = [[132, 84, 52], [170, 116, 76], [190, 134, 92], [208, 154, 110]];
const birch = grew(BIRCH_BARK, inside([188, 146, 100], [226, 196, 150], [196, 188, 176]), BISCUIT);
const MESQUITE = grew(barkOf('furrowed', [0.62, 0.46, 0.37]), inside([126, 58, 36], [186, 126, 76], [52, 34, 26]), fine([88, 60, 44]));
const PALLET_WOOD = sawn([178, 156, 122], [108, 88, 64], PALLET);

/** Where the teeth went in, all the way round and all the way down. It is where the twigs of it would be, which whoever took it kept. */
const toothed = (pale: Ink) => (put: Put, rng: Rng): void => {
  for (let y = 0; y < TWIG.h; y++) {
    for (let x = 0; x < TWIG.w; x++) {
      const row = Math.floor((y + 2.2 * Math.sin(x * 0.8)) / 9);
      const [into, aside] = [((y + 2.2 * Math.sin(x * 0.8)) / 9 - row), (x + row * 3) % 6];
      const k = aside === 0 ? 0.62 : 0.84 + 0.24 * Math.sin(into * Math.PI);
      put(TWIG.x + x, TWIG.y + y, into < 0.14 ? times(pale, [0.66, 0.58, 0.46]) : pale, k * (0.95 + rng.next() * 0.1));
    }
  }
};
const withTeeth = (paint: (put: Put, rng: Rng) => void, pale: Ink) => (put: Put, rng: Rng): void => {
  paint(put, rng);
  toothed(pale)(put, rng);
};

/* --- All of it ------------------------------------------------------------- */

const POST_WIRES = [0.24, 0.42, 0.6, 0.78];

/** What there is of any of them by the fire already: somebody has split that. */
export const AT_CAMP: SortOfWood = billet(0.55, 0.07);

/** By the campsite and by what it burns like. */
export const WOODS: Readonly<Record<string, Readonly<Record<string, Wood>>>> = {
  pine_hollow: {
    // "Split rounds", off the trees that stand there.
    pine: { paint: grew(broad('plated'), inside([182, 130, 78], [220, 184, 126], [78, 60, 46]), fine([104, 78, 58])), log: billet(0.44, 0.082), kindling: stick(0.36, 0.022), tinder: stick(0.22, 0.012, ANYHOW.tinder) },
    // "Two heavy pieces", and the needles have begun to cover them.
    oak: { paint: grew(barkOf('furrowed', [0.66, 0.6, 0.54]), inside([124, 86, 54], [166, 128, 86]), fine([84, 68, 54])), log: limb(0.62, 0.125, these({ x: -0.16, z: 0.02, yaw: 0.5, sunkM: 0.1 }, { x: 0.3, z: -0.3, yaw: -0.45, sunkM: 0.085 }), { sides: 8, sawn: true, taper: 0.94 }) },
    aspen: { paint: grew(barkOf('aspen', LAIN), inside([172, 156, 120], [196, 182, 148], [128, 124, 104]), fine([118, 114, 96])), log: limb(0.85, 0.05, ANYHOW.log, { stubs: 1, bow: 0.03 }), kindling: limb(0.44, 0.019, ANYHOW.kindling, { sides: 3 }) },
  },
  longlight_shore: {
    driftwood: { paint: silver([1.12, 1.11, 1.1], soaked(0.42)), log: twisted(0.78, 0.062, fallen(0.7, { one: 0.5, flat: 0.5 }), { sides: 5, stubs: 1, wander: 0.05, rolls: AS_IT_LAY }), kindling: twisted(0.42, 0.02, fallen(0.3, { one: 0.9, flat: 0.6 }), { sides: 3, wander: 0.06, rolls: AS_IT_LAY }), tinder: twig(0.24, 0.011, fallen(0.24, { one: 1.1, flat: 0.6 })) },
    pine: { paint: grew(broad('plated', [0.66, 0.62, 0.58]), inside([128, 94, 62], [156, 122, 84], [56, 46, 38]), fine([82, 66, 52])), log: stick(0.44, 0.056) },
    oak: { paint: sawn([186, 164, 128], [112, 90, 62], PALLET), log: board(0.86, 0.1, 0.028, these({ yaw: 0.35 }), { broken: 0.09 }) },
  },
  lantern_mesa: {
    mesquite: { paint: MESQUITE, log: limb(0.46, 0.06, ANYHOW.log, { bow: 0.05, sawn: true }), kindling: limb(0.36, 0.022, ANYHOW.kindling, { sides: 3 }), tinder: twig(0.22, 0.01) },
    oak: { paint: grew(barkOf('furrowed', [0.9, 0.9, 0.92]), inside([132, 98, 66], [176, 144, 104]), fine([118, 110, 100])), log: twisted(0.46, 0.034, fallen(0.5, { one: 0.7, flat: 0.7 }), { stubs: 1, wander: 0.09 }), kindling: twisted(0.3, 0.014, fallen(0.34, { one: 0.8, flat: 0.7 }), { sides: 3, stubs: 1, wander: 0.09 }) },
    pine: { paint: grew(broad('plated', [0.86, 0.8, 0.78]), inside([206, 138, 70], [226, 178, 108], [92, 58, 38]), fine([126, 86, 58])), log: limb(1.25, 0.058, these({ yaw: 0.6 }), { sides: 7, stubs: 5, bow: 0.05, taper: 0.5 }) },
  },
  meltwater_cirque: {
    pine: { paint: withTwigs(silver([1.06, 1.03, 0.98]), [98, 84, 70]), log: twisted(0.56, 0.036, fallen(0.42), { stubs: 2, wander: 0.11 }), kindling: twisted(0.36, 0.016, ANYHOW.kindling, { sides: 3, stubs: 1, wander: 0.11 }), tinder: twig(0.2, 0.009) },
    birch: { paint: grew(broad('fibrous', [0.86, 0.62, 0.52]), inside([180, 132, 92], [212, 172, 126]), fine([98, 58, 42], 1.5)), kindling: twisted(0.56, 0.015, ANYHOW.kindling, { sides: 3, wander: 0.03 }) },
    aspen: { paint: silver([1.06, 1.06, 1.09]), log: twisted(0.7, 0.055, fallen(0.6, { one: 0.7, flat: 0.6 }), { sides: 5, stubs: 1, wander: 0.05 }), kindling: twisted(0.36, 0.019, fallen(0.26, { one: 1, flat: 0.7 }), { sides: 3, wander: 0.06 }) },
  },
  sweetgrass_coulee: {
    aspen: { paint: grew(barkOf('furrowed'), inside([198, 178, 140], [224, 210, 176], [112, 100, 84]), fine([86, 74, 62])), log: limb(0.8, 0.062, ANYHOW.log, { stubs: 1, bow: 0.04 }), kindling: limb(0.42, 0.021, ANYHOW.kindling, { sides: 3 }), tinder: twig(0.24, 0.011) },
    driftwood: { paint: withTwigs(silver([0.94, 0.84, 0.7]), [104, 82, 58]), log: twisted(0.72, 0.058, fallen(0.6, { one: 0.6, flat: 0.6 }), { sides: 5, stubs: 1, wander: 0.05 }), kindling: twisted(0.4, 0.019, fallen(0.28, { one: 0.9, flat: 0.7 }), { sides: 3, wander: 0.06 }), tinder: twig(0.22, 0.011, fallen(0.22, { one: 1, flat: 0.7 })) },
    oak: { paint: (put, rng) => { sawn([164, 116, 82], [104, 68, 48])(put, rng); staples(put, rng, POST_WIRES); }, log: limb(1.5, 0.064, these({ x: 0.06, z: 0.15, yaw: -0.05 }, { x: -0.1, z: -0.1, yaw: 0.09 }), { sides: 7, sawn: true, taper: 0.88, rolls: [0.5, -0.1] }) },
    birch: { paint: birch, log: limb(0.5, 0.062, these({ yaw: 0.4 }), { sides: 7, sawn: true, taper: 0.94 }) },
  },
  cicada_bottoms: {
    oak: { paint: grew(barkOf('furrowed', [0.6, 0.57, 0.54]), inside([146, 86, 60], [190, 144, 104], [52, 46, 42]), fine([86, 74, 64])), log: billet(0.48, 0.07), kindling: stick(0.38, 0.022), tinder: stick(0.24, 0.012, ANYHOW.tinder) },
    pine: { paint: grew(broad('plated', [0.8, 0.62, 0.46]), inside([190, 88, 30], [226, 138, 58], [126, 64, 30]), [[116, 50, 20], [176, 84, 32], [206, 108, 42], [232, 148, 72]]), tinder: stick(0.27, 0.011, ANYHOW.tinder) },
    driftwood: { paint: grew(barkOf('fibrous', [0.66, 0.72, 0.74], grown([74, 88, 46], 0.24)), inside([122, 100, 78], [150, 130, 104], [64, 58, 50]), fine([86, 78, 68])), log: limb(0.8, 0.056, ANYHOW.log, { stubs: 1, bow: 0.05 }), kindling: limb(0.44, 0.02, ANYHOW.kindling, { sides: 3 }) },
  },
  ashfall_barrens: {
    pine: { paint: silver([1.12, 1.1, 1.06]), log: twisted(0.72, 0.046, fallen(0.55), { stubs: 2, wander: 0.08 }), kindling: twisted(0.38, 0.018, ANYHOW.kindling, { sides: 3, stubs: 1, wander: 0.09 }), tinder: twig(0.22, 0.01) },
    birch: { paint: birch, log: billet(0.4, 0.062), kindling: stick(0.34, 0.021), tinder: curl(0.13, 0.05) },
    driftwood: { paint: silver([1.14, 1.06, 0.94], stained([176, 148, 62], 0.34)), log: twisted(0.6, 0.05, fallen(0.42), { sides: 5, wander: 0.05 }), kindling: twisted(0.34, 0.018, ANYHOW.kindling, { sides: 3, wander: 0.06 }) },
  },
  mirror_flats: {
    mesquite: { paint: MESQUITE, log: limb(0.46, 0.046, ANYHOW.log, { bow: 0.02, sawn: true }), kindling: limb(0.4, 0.02, ANYHOW.kindling, { sides: 3 }) },
    driftwood: { paint: withTwigs(silver([0.9, 0.85, 0.76]), [96, 80, 62]), log: twisted(0.66, 0.05, fallen(0.55), { sides: 5, stubs: 1, wander: 0.07 }), kindling: twisted(0.36, 0.018, ANYHOW.kindling, { sides: 3, wander: 0.08 }), tinder: twig(0.22, 0.01) },
    oak: { paint: PALLET_WOOD, log: board(0.8, 0.095, 0.02, ANYHOW.log, { broken: 0.05 }), kindling: board(0.34, 0.04, 0.018, ANYHOW.kindling, { broken: 0.05 }) },
  },
  foxglove_fells: {
    birch: { paint: birch, log: billet(0.4, 0.062), kindling: stick(0.34, 0.021), tinder: curl(0.13, 0.05) },
    aspen: { paint: grew(barkOf('aspen', [0.42, 0.41, 0.25]), inside([170, 160, 112], [194, 188, 144], [78, 74, 46]), fine([82, 78, 46])), log: limb(0.8, 0.034, fallen(0.5), { sides: 5, stubs: 2, bow: 0.06, taper: 0.6 }), kindling: limb(0.5, 0.015, ANYHOW.kindling, { sides: 3, taper: 0.5 }) },
    oak: { paint: grew(barkOf('furrowed', [0.3, 0.27, 0.26]), inside([44, 36, 32], [62, 52, 46], [26, 22, 20]), fine([48, 41, 37])), log: limb(0.52, 0.082, fallen(0.4), { sides: 6, taper: 0.7 }) },
  },
  cedar_switchback: {
    pine: { paint: grew(barkOf('flaky', [0.72, 0.64, 0.6], grown([70, 92, 40], 0.3)), inside([132, 96, 72], [164, 130, 98], [48, 38, 34]), fine([70, 56, 48])), log: limb(0.8, 0.055, ANYHOW.log, { sides: 5, stubs: 1 }), kindling: limb(0.44, 0.019, ANYHOW.kindling, { sides: 3 }), tinder: twig(0.24, 0.01) },
    birch: { paint: grew(barkOf('aspen', [0.7, 0.68, 0.67], grown([78, 92, 54], 0.16)), inside([176, 78, 42], [214, 116, 66], [122, 116, 110]), fine([128, 120, 112])), log: limb(0.72, 0.05, ANYHOW.log, { sides: 5 }), kindling: limb(0.42, 0.019, ANYHOW.kindling, { sides: 3 }) },
    oak: { paint: grew(barkOf('flaky', [1.08, 1.04, 0.98]), inside([204, 168, 122], [232, 208, 168], [104, 94, 84]), fine([124, 110, 94])), log: billet(0.55, 0.07), kindling: stick(0.38, 0.028) },
    driftwood: { paint: silver([0.96, 0.9, 0.82]), log: twisted(0.74, 0.052, fallen(0.4, { one: 0.5 }), { stubs: 1, wander: 0.05 }), kindling: twisted(0.38, 0.018, ANYHOW.kindling, { sides: 3, wander: 0.06 }) },
  },
  copperline_halt: {
    aspen: { paint: grew(barkOf('aspen', LAIN), inside([176, 162, 128], [202, 190, 158], [134, 130, 112]), fine([122, 118, 102])), log: limb(0.9, 0.048, ANYHOW.log, { stubs: 1, bow: 0.02 }), kindling: limb(0.46, 0.019, ANYHOW.kindling, { sides: 3 }), tinder: twig(0.24, 0.01) },
    oak: { paint: sawn([66, 54, 45], [27, 22, 20]), log: board(0.5, 0.235, 0.12) },
    pine: { paint: sawn([150, 142, 130], [86, 79, 70], { at: [[0.16, 0.3], [0.52, 0.66], [0.55, 0.3], [0.86, 0.5]], staple: 4 }), log: board(0.95, 0.1, 0.034, ANYHOW.log, { broken: 0.12 }), kindling: board(0.4, 0.036, 0.022, ANYHOW.kindling, { broken: 0.06 }) },
  },
  loonwater_narrows: {
    birch: { paint: birch, log: limb(0.8, 0.066, ANYHOW.log, { sides: 7, taper: 0.9 }), kindling: limb(0.44, 0.02, ANYHOW.kindling, { sides: 3 }), tinder: curl(0.16, 0.06) },
    pine: { paint: grew(barkOf('flaky', [0.82, 0.8, 0.78]), inside([138, 108, 80], [172, 142, 106]), fine([138, 130, 112], 1.2)), kindling: twisted(0.5, 0.013, ANYHOW.kindling, { sides: 3, stubs: 2, wander: 0.05, thin: 0.3 }), tinder: twig(0.26, 0.009) },
    driftwood: { paint: silver([1.08, 1.06, 1.02]), log: twisted(0.7, 0.055, fallen(0.6, { one: 0.6, flat: 0.6 }), { sides: 5, stubs: 1, wander: 0.05 }), kindling: twisted(0.38, 0.019, fallen(0.28, { one: 1, flat: 0.7 }), { sides: 3, wander: 0.06 }) },
    aspen: { paint: withTeeth(grew(barkOf('aspen', [0.66, 0.66, 0.56]), inside([180, 160, 114], [206, 188, 142], [110, 110, 88]), fine([106, 108, 84])), [228, 204, 146]), log: gnawed(0.66, 0.056), kindling: gnawed(0.36, 0.024, ANYHOW.kindling) },
  },
};

/** What held four wires to it, or three of them. */
function staples(put: Put, rng: Rng, heights: readonly number[]): void {
  for (const along of heights) {
    const [x, y] = [BARK.x + 6 + rng.int(-2, 3), BARK.y + Math.round(along * BARK.h)];
    for (let j = 1; j <= 7; j++) for (const i of [-1, 0, 1, 2]) if (rng.chance(0.8 - j * 0.09)) put(x + i, y + j, RUST, 1.1);
    for (const i of [0, 1]) for (const j of [-1, 0, 1]) put(x + i, y + j, j === 0 ? [44, 38, 34] : [196, 198, 204]);
  }
}

/* --- A heap of it ---------------------------------------------------------- */

/** How near another piece has to be to keep any light off, for how thick they are. */
const CLOSE = 0.8;
/** No two of them are quite as dark as one another, or a stack of it is a wall with a pattern. */
const toneOf = (i: number): number => 0.94 + 0.18 * Math.sin(i * 2.4 + 0.7);

/** What a heap is made into: everything that is drawn of it, a corner at a time. */
class Corners {
  private readonly all = { position: [] as number[], normal: [] as number[], uv: [] as number[], color: [] as number[] };

  add(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, r: number, g: number, b: number): void {
    const { position, normal, uv, color } = this.all;
    position.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    uv.push(u, v);
    color.push(r, g, b);
  }

  made(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(this.all[name], size));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

interface Axis {
  readonly piece: THREE.Matrix4;
  readonly at: THREE.Vector3;
  readonly along: THREE.Vector3;
}

const axisOf = (piece: THREE.Matrix4): Axis => ({ piece, at: new THREE.Vector3().setFromMatrixPosition(piece), along: new THREE.Vector3().setFromMatrixColumn(piece, 0) });

/**
 * All of a heap as one thing to draw: so many pieces, each where it has been
 * put. It is darker in between them, and in between them and whatever `all` has
 * in it besides, and down where it lies, which is what makes it wood that is
 * stacked and not a striped wall.
 */
export function heapGeometry(
  { make, longM, wideM, highM }: SortOfWood,
  pieces: readonly THREE.Matrix4[],
  ground: (x: number, z: number) => number,
  { all = pieces, corded = false }: { readonly all?: readonly THREE.Matrix4[]; readonly corded?: boolean } = {},
): THREE.BufferGeometry {
  const shapes = Array.from({ length: Math.min(SHAPES, pieces.length) }, (_, which) => make(which));
  const thick = (wideM + highM) / 4;
  const reach = thick * CLOSE;
  const axes = all.map(axisOf);
  const corners = new Corners();
  const [p, n, off] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  pieces.forEach((piece, i) => {
    const shape = shapes[i % SHAPES]!;
    const [position, normal, uv, color] = (['position', 'normal', 'uv', 'color'] as const).map((name) => shape.getAttribute(name)) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
    const [middle, tone] = [new THREE.Vector3().setFromMatrixPosition(piece), toneOf(all.indexOf(piece))];
    const beside = axes.filter((other) => other.piece !== piece && other.at.distanceTo(middle) < longM + reach);
    for (let k = 0; k < position.count; k++) {
      p.fromBufferAttribute(position, k).applyMatrix4(piece);
      n.fromBufferAttribute(normal, k).transformDirection(piece);
      let light = lerp(0.5, 1, clamp01((p.y - ground(p.x, p.z)) / (highM * 0.7)));
      for (const other of beside) {
        const along = off.subVectors(p, other.at).dot(other.along);
        if (Math.abs(along) > longM / 2) continue;
        const gap = off.addScaledVector(other.along, -along).length() - thick;
        if (gap < reach) light *= 1 - 0.42 * (1 - Math.max(0, gap) / reach);
      }
      light = Math.max(0.16, light) * tone;
      corners.add(p, n, uv.getX(k), uv.getY(k), color.getX(k) * light, color.getY(k) * light, color.getZ(k) * light);
    }
  });
  for (const shape of shapes) shape.dispose();
  if (corded) for (const end of [-0.27, 0.27]) tie(corners, axes, end * longM, thick);
  return corners.made();
}

/** Somewhere on the picture that is pale and has nothing on it, and how much paler a cord is than that. */
const [PLAIN, CORD] = [[(SPLIT.x + SPLIT.w * 0.8) / WOOD_SHEET, 1 - (SPLIT.y + SPLIT.h * 0.5) / WOOD_SHEET], [1.05, 1.12, 1.2]] as const;

/** A cord round all of them, that far along from the middle: as tight as it will go. */
function tie(corners: Corners, axes: readonly Axis[], along: number, thick: number): void {
  const axis = axes.reduce((sum, one) => sum.add(one.along), new THREE.Vector3()).normalize();
  const middle = axes.reduce((sum, { at }) => sum.add(at), new THREE.Vector3()).divideScalar(axes.length).addScaledVector(axis, along);
  const side = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
  const over = new THREE.Vector3().crossVectors(axis, side);
  const there = axes.map((one) => one.at.clone().addScaledVector(one.along, middle.clone().sub(one.at).dot(axis)).sub(middle));
  const [sides, wide] = [10, 0.006];
  const round = Array.from({ length: sides }, (_, i) => {
    const way = side.clone().multiplyScalar(Math.cos((i / sides) * TAU)).addScaledVector(over, Math.sin((i / sides) * TAU));
    return { way, out: Math.max(...there.map((one) => one.dot(way))) + thick + 0.005 };
  });
  const at = (i: number, k: number): THREE.Vector3 => middle.clone().addScaledVector(round[i % sides]!.way, round[i % sides]!.out).addScaledVector(axis, k * wide);
  for (let i = 0; i < sides; i++) {
    for (const [j, k] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]] as const) {
      const light = 0.75 + 0.25 * round[j % sides]!.way.y;
      corners.add(at(j, k), round[j % sides]!.way, ...PLAIN, CORD[0] * light, CORD[1] * light, CORD[2] * light);
    }
  }
}

const textures = new Map<string, THREE.DataTexture>();

/** The picture of one of them, painted when it is first asked for. */
export function woodSheet(environmentId: string, woodId: string): THREE.DataTexture | null {
  const look = WOODS[environmentId]?.[woodId];
  if (!look) return null;
  const key = `${environmentId} ${woodId}`;
  let texture = textures.get(key);
  if (!texture) textures.set(key, (texture = sheetTexture(paintSheet(WOOD_SHEET, (put) => look.paint(put, new Rng(hashString(key)))), WOOD_SHEET)));
  return texture;
}
