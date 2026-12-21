/**
 * Everything at a campsite that grows and is not a tree.
 *
 * Twenty-four kinds, one for each the catalogue describes. There used to be
 * six shapes shared between them, in one green, so that salal, "waxy,
 * black-green", and dune grass, and cotton grass with its white heads, were
 * told apart by how tall they were.
 *
 * Built the way the trees are (see `flora.ts`), from the campsite's painted
 * tile (see `brushAtlas.ts`): four to forty triangles, in metres, with the
 * root at the origin.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { BRUSH_KINDS, brushRect, isOwnColour, type BrushKind } from './brushAtlas.js';
import { FloraSurfaces, cross, heading, unit, type V3 } from './flora.js';
import type { CellRect } from './floraAtlas.js';
import type { Tone } from './floraSpecies.js';

/** Which kind a catalogue kit is. A kit that is not here is a tree. */
export const KIT_BRUSH: Readonly<Record<string, BrushKind>> = {
  kit_swordfern: 'swordfern',
  kit_devils_club: 'devils_club',
  kit_bracken: 'bracken',
  kit_bracken_moor: 'rust_bracken',
  kit_palmetto: 'palmetto',
  kit_salal: 'salal',
  kit_heather: 'heather',
  kit_heather_alpine: 'alpine_heather',
  kit_blackbrush: 'blackbrush',
  kit_rabbitbrush: 'rabbitbrush',
  kit_lupine: 'lupine',
  kit_foxglove: 'foxglove',
  kit_blueberry_lichen: 'lichen',
  kit_cotton_grass: 'cotton_grass',
  kit_dune_grass: 'dune_grass',
  kit_salt_grass: 'salt_grass',
  kit_shortgrass: 'shortgrass',
  kit_track_weed: 'track_weed',
  kit_pickleweed: 'pickleweed',
  kit_thermal_moss: 'thermal_moss',
  kit_cryptobiotic: 'crust',
  kit_duckweed: 'duckweed',
  kit_alpine_cushion: 'cushion',
  kit_krummholz: 'krummholz',
};

export interface BrushSpec {
  /** The height the shapes are built at. A plant is scaled from this. */
  readonly nominalM: number;
  /** Its green against the campsite's own. */
  readonly tint: Tone;
}

/** Two shapes a kind: enough that neighbours differ, and one draw call each. */
export const BRUSH_VARIANTS = 2;

export const BRUSH_SPEC: Record<BrushKind, BrushSpec> = {
  swordfern: { nominalM: 1, tint: [1.05, 1.22, 0.86] },
  devils_club: { nominalM: 1.85, tint: [1.12, 1.28, 0.8] },
  bracken: { nominalM: 0.6, tint: [1.2, 1.18, 0.78] },
  rust_bracken: { nominalM: 0.8, tint: [1, 1, 1] },
  palmetto: { nominalM: 1.15, tint: [0.98, 1.2, 1] },
  // "Waxy, black-green."
  salal: { nominalM: 1.35, tint: [0.62, 0.82, 0.74] },
  heather: { nominalM: 0.36, tint: [1, 1, 1] },
  alpine_heather: { nominalM: 0.25, tint: [1, 1, 1] },
  blackbrush: { nominalM: 0.5, tint: [1, 1, 1] },
  rabbitbrush: { nominalM: 0.75, tint: [1, 1, 1] },
  lupine: { nominalM: 0.46, tint: [1, 1, 1] },
  foxglove: { nominalM: 1, tint: [1, 1, 1] },
  lichen: { nominalM: 0.22, tint: [1.15, 1.2, 0.8] },
  cotton_grass: { nominalM: 0.32, tint: [1, 1, 1] },
  dune_grass: { nominalM: 0.55, tint: [1, 1, 1] },
  salt_grass: { nominalM: 0.2, tint: [1, 1, 1] },
  shortgrass: { nominalM: 0.38, tint: [1, 1, 1] },
  track_weed: { nominalM: 0.25, tint: [1, 1, 1] },
  pickleweed: { nominalM: 0.25, tint: [1, 1, 1] },
  thermal_moss: { nominalM: 0.06, tint: [1, 1, 1] },
  crust: { nominalM: 0.05, tint: [1, 1, 1] },
  duckweed: { nominalM: 0.015, tint: [1, 1, 1] },
  cushion: { nominalM: 0.09, tint: [1, 1, 1] },
  krummholz: { nominalM: 0.95, tint: [0.9, 1.02, 0.86] },
};

/* -------------------------------------------------------------------------- */
/* Parts                                                                      */
/* -------------------------------------------------------------------------- */

const TAU = Math.PI * 2;

/** A cell of this kind's row, with whether the campsite's green applies to it. */
interface Paint {
  readonly cell: CellRect;
  readonly leaf: number;
}

interface FrondOptions {
  at?: V3;
  bearing: number;
  rise: number;
  length: number;
  width: number;
  sag?: number;
  /** Rolled about its own length, so not every frond is dead level. */
  roll?: number;
  inner?: number;
  outer?: number;
  whip?: number;
  /** Lit as the flat thing it is, rather than as part of a round clump. */
  flat?: boolean;
  tint?: Tone;
}

/** A blade growing out from the root and facing up. */
function frond(s: FloraSurfaces, paint: Paint, o: FrondOptions): void {
  const out = heading(o.bearing, o.rise);
  const level: V3 = [-Math.sin(o.bearing), 0, Math.cos(o.bearing)];
  const over = cross(level, out);
  const roll = o.roll ?? 0;
  const across: V3 = [
    level[0] * Math.cos(roll) + over[0] * Math.sin(roll),
    level[1] * Math.cos(roll) + over[1] * Math.sin(roll),
    level[2] * Math.cos(roll) + over[2] * Math.sin(roll),
  ];
  const face = cross(out, across);
  s.card({
    cell: paint.cell,
    leaf: paint.leaf,
    at: o.at ?? [Math.cos(o.bearing) * 0.04, 0, Math.sin(o.bearing) * 0.04],
    out,
    across,
    length: o.length,
    width: o.width,
    normal: o.flat ? (face[1] < 0 ? [-face[0], -face[1], -face[2]] : face) : unit([out[0] * 0.75, 0.8, out[2] * 0.75]),
    puff: o.flat ? 0 : 0.35,
    inner: o.inner ?? 0.36,
    outer: o.outer ?? 1.05,
    whip: o.whip ?? o.length * 0.12,
    ...(o.sag ? { sag: o.sag } : {}),
    ...(o.tint ? { tint: o.tint } : {}),
  });
}

/** Crossed quads standing on the root, for anything that is mostly stems. */
function tuft(s: FloraSurfaces, paint: Paint, rng: Rng, o: { width: number; height: number; planes?: number; at?: V3; lean?: number; taper?: number; whip?: number; shade?: [number, number]; tint?: Tone }): void {
  const over = o.lean ?? 0.12;
  const way = rng.range(0, TAU);
  s.standing(paint.cell, o.at ?? [0, -0.01, 0], o.width, o.height, rng.range(0, Math.PI), {
    leaf: paint.leaf,
    planes: o.planes ?? 2,
    lean: [Math.cos(way) * over * o.height, 0, Math.sin(way) * over * o.height],
    whip: o.whip ?? o.height * 0.3,
    shade: o.shade ?? [0.42, 1.08],
    up: 0.8,
    ...(o.taper ? { taper: o.taper } : {}),
    ...(o.tint ? { tint: o.tint } : {}),
  });
}

type Paints = readonly [Paint, Paint, Paint, Paint];
type Builder = (s: FloraSurfaces, rng: Rng, cells: Paints, h: number, tint: Tone, variant: number) => void;

/** Three triangular blades to a stem, held out level once it is up. */
const bracken =
  (droop: number): Builder =>
  (s, rng, cells, h, tint, variant) => {
    tuft(s, cells[3], rng, { width: h * 0.62, height: h * 0.72, lean: 0, whip: 0.02, shade: [0.4, 0.8], tint });
    const blades = 6;
    const turn = rng.range(0, TAU);
    for (let k = 0; k < blades; k++) {
      const bearing = turn + (k / blades) * TAU + rng.range(-0.35, 0.35);
      const up = h * rng.range(0.3, 0.68);
      const length = h * rng.range(0.85, 1.2);
      frond(s, cells[k % 2 === 0 ? 0 : 1], {
        at: [Math.cos(bearing) * h * 0.12, up, Math.sin(bearing) * h * 0.12],
        bearing,
        rise: rng.range(0.2, 0.62) - droop,
        length,
        width: length * 0.95,
        roll: rng.range(-0.35, 0.35),
        // "Catches firelight on the topmost fronds only."
        inner: 0.3 + (up / h) * 0.35,
        outer: 0.55 + (up / h) * 0.75,
        tint,
      });
    }
    // The huckleberry growing through it.
    if (variant === 1 && droop === 0) tuft(s, cells[2], rng, { width: h * 0.95, height: h * 0.95, at: [rng.range(-0.25, 0.25), -0.01, rng.range(-0.25, 0.25)], tint: [tint[0] * 0.8, tint[1] * 0.92, tint[2]] });
  };

const BUILDERS: Record<BrushKind, Builder> = {
  /** "Firelight through fern fronds is one of the best-looking things in the product." */
  swordfern: (s, rng, cells, h, tint) => {
    const turn = rng.range(0, TAU);
    for (let k = 0; k < 8; k++) {
      const upright = k < 3;
      const bearing = turn + (upright ? k / 3 : (k - 3) / 5) * TAU + rng.range(-0.28, 0.28);
      const length = h * (upright ? rng.range(1, 1.16) : rng.range(1.05, 1.35));
      frond(s, cells[(k % 4) as 0 | 1 | 2 | 3], {
        bearing,
        rise: upright ? rng.range(1.12, 1.32) : rng.range(0.72, 0.98),
        length,
        width: length * 0.3,
        sag: length * (upright ? rng.range(0.1, 0.2) : rng.range(0.34, 0.5)),
        roll: rng.range(-0.3, 0.3),
        inner: 0.26,
        outer: upright ? 1.15 : 0.95,
        tint,
      });
    }
  },

  /** "Enormous maple-shaped leaves on spined stems along the wet seep." */
  devils_club: (s, rng, cells, h, tint) => {
    const canes = 3;
    const turn = rng.range(0, TAU);
    for (let k = 0; k < canes; k++) {
      const way = turn + (k / canes) * TAU + rng.range(-0.4, 0.4);
      const tall = h * [0.9, 0.72, 0.52][k]! * rng.range(0.95, 1.08);
      const lean = rng.range(0.18, 0.42);
      const tip: V3 = [Math.cos(way) * tall * lean, tall, Math.sin(way) * tall * lean];
      s.standing(cells[3].cell, [Math.cos(way) * 0.08, -0.03, Math.sin(way) * 0.08], tall * 0.42, tall, rng.range(0, Math.PI), {
        leaf: cells[3].leaf, planes: 2, lean: [tip[0], 0, tip[2]], shade: [0.35, 0.9], whip: 0.04, up: 0.4,
      });
      const leaves = k === 0 ? 4 : 3;
      for (let i = 0; i < leaves; i++) {
        const bearing = way + (i / leaves) * TAU + rng.range(-0.35, 0.35);
        const size = h * rng.range(0.36, 0.48);
        frond(s, cells[(i % 3) as 0 | 1 | 2], {
          at: [tip[0], tip[1] - i * 0.05, tip[2]],
          bearing,
          rise: rng.range(-0.28, 0.24),
          length: size,
          width: size,
          roll: rng.range(-0.3, 0.3),
          inner: 0.72,
          outer: lerp(0.8, 1.1, tall / h),
          whip: 0.05,
          tint,
        });
      }
    }
  },

  bracken: bracken(0),
  /** "Dies back to rust and stays standing." */
  rust_bracken: bracken(0.5),

  /** "Hard-edged fans. Catch light like cut metal." */
  palmetto: (s, rng, cells, h, tint) => {
    const fans = 7;
    const turn = rng.range(0, TAU);
    for (let k = 0; k < fans; k++) {
      const inner = k < 3;
      const length = h * (inner ? rng.range(0.95, 1.08) : rng.range(0.78, 0.98));
      frond(s, cells[(k % 4) as 0 | 1 | 2 | 3], {
        bearing: turn + k * 2.4 + rng.range(-0.2, 0.2),
        rise: inner ? rng.range(1, 1.3) : rng.range(0.42, 0.8),
        length,
        width: length * 0.86,
        roll: rng.range(-0.55, 0.55),
        inner: 0.4,
        outer: 1.18,
        whip: 0.05,
        // Each one its own plane, so one is bright and the next is black.
        flat: true,
        tint,
      });
    }
  },

  /** "Waxy, black-green. Only the top leaves ever catch light." */
  salal: (s, rng, cells, h, tint) => {
    const clumps = 11;
    for (let k = 0; k < clumps; k++) {
      const up = Math.pow((k + rng.next() * 0.6) / clumps, 0.8);
      const girth = Math.sqrt(Math.max(0.06, 1 - up * up));
      const bearing = k * 2.4 + rng.range(-0.3, 0.3);
      const at: V3 = [Math.cos(bearing) * h * 0.46 * girth, h * (0.14 + up * 0.62), Math.sin(bearing) * h * 0.46 * girth];
      const size = h * rng.range(0.52, 0.68);
      const face = unit([Math.cos(bearing) * girth, up * 1.1, Math.sin(bearing) * girth]);
      const level: V3 = [-Math.sin(bearing), 0, Math.cos(bearing)];
      const upward = cross(level, face);
      s.card({
        cell: cells[(k % 4) as 0 | 1 | 2 | 3].cell,
        leaf: cells[0].leaf,
        // Faces outward: the painted top of the clump goes to the top.
        at,
        out: level,
        across: upward[1] < 0 ? [-upward[0], -upward[1], -upward[2]] : upward,
        length: size,
        width: size,
        centred: true,
        normal: unit([face[0], face[1] * 0.8 + 0.35, face[2]]),
        puff: 0.4,
        inner: 0.22 + up * 0.95,
        outer: 0.22 + up * 0.95,
        tint,
        whip: 0.03,
      });
    }
  },

  /** "Wall to wall in every direction." */
  heather: (s, rng, cells, h) => {
    tuft(s, cells[rng.int(0, 1) as 0 | 1], rng, { width: 0.92, height: h * 1.05, whip: 0.05 });
    tuft(s, cells[2], rng, { width: 0.8, height: h * 0.86, planes: 1, at: [rng.range(-0.2, 0.2), -0.01, rng.range(-0.2, 0.2)], whip: 0.05 });
    // Seen from standing height it needs a body as well as an outline.
    s.mat(cells[3].cell, [0, h * 0.42, 0], 0.86, rng.range(0, TAU), { leaf: cells[3].leaf, shade: [0.62, 0.8] });
  },

  /** "Rust-and-green mats." */
  alpine_heather: (s, rng, cells, h, _tint, variant) => {
    s.mat(cells[variant === 0 ? 2 : 3].cell, [0, 0.015, 0], 0.95, rng.range(0, TAU), { leaf: cells[2].leaf, dome: h * 0.5 });
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: 0.66, height: h, at: [0, h * 0.12, 0], whip: 0.03 });
  },

  /** "Tight grey-black scribbles. Reads as texture on the rock, not as plants." */
  blackbrush: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 2], rng, { width: h * 1.75, height: h * 1.4, planes: 3, lean: 0.05, whip: 0.02, shade: [0.6, 1.15] });
  },

  rabbitbrush: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: h * 1.15, height: h, planes: 3, taper: 1.18, whip: 0.05, lean: 0.06 });
    s.mat(cells[3].cell, [0, h * 0.6, 0], h * 1.1, rng.range(0, TAU), { leaf: cells[3].leaf, dome: h * 0.18, shade: [0.72, 1] });
  },

  /** "Grey-green leaves that hold single drops of condensed steam." */
  lupine: (s, rng, cells, h) => {
    tuft(s, cells[3], rng, { width: h * 1.3, height: h * 0.62, shade: [0.4, 0.85] });
    for (let k = 0; k < 2; k++) {
      const way = rng.range(0, TAU);
      tuft(s, cells[k as 0 | 1], rng, { width: h * 0.9, height: h * (k === 0 ? 1.05 : 0.8), at: [Math.cos(way) * h * 0.2, 0, Math.sin(way) * h * 0.2] });
    }
    for (let k = 0; k < 4; k++) {
      const way = k * 1.6 + rng.range(-0.3, 0.3);
      s.mat(cells[2].cell, [Math.cos(way) * h * 0.42, h * rng.range(0.34, 0.6), Math.sin(way) * h * 0.42], h * 0.6, rng.range(0, TAU), { leaf: cells[2].leaf });
    }
  },

  /** "Spires that stand well above everything else." */
  foxglove: (s, rng, cells, h, _tint, variant) => {
    const spires = variant === 0 ? 1 : 3;
    for (let k = 0; k < spires; k++) {
      const way = k * 2.2 + rng.range(0, 0.6);
      const off = k === 0 ? 0 : 0.17;
      const tall = h * (k === 0 ? 1 : rng.range(0.62, 0.84));
      tuft(s, cells[(k % 2) as 0 | 1], rng, { width: tall * 0.72, height: tall, at: [Math.cos(way) * off, 0, Math.sin(way) * off], lean: 0.09, whip: 0.07, shade: [0.5, 1.1] });
    }
    for (let k = 0; k < 5; k++) {
      frond(s, cells[k % 2 === 0 ? 2 : 3], { bearing: k * 1.26 + rng.range(-0.2, 0.2), rise: rng.range(0.2, 0.55), length: rng.range(0.3, 0.42), width: 0.34, inner: 0.5, outer: 0.95, whip: 0.01 });
    }
  },

  /** "Low mats in the rock hollows. The lichen glows under a flashlight." */
  lichen: (s, rng, cells, h, tint, variant) => {
    s.mat(cells[variant === 0 ? 0 : 1].cell, [0, 0.012, 0], 1, rng.range(0, TAU), { leaf: 0, dome: h * 0.42, shade: [0.85, 1.05] });
    const way = rng.range(0, TAU);
    tuft(s, cells[2], rng, { width: 0.5, height: h * 1.05, at: [Math.cos(way) * 0.32, 0, Math.sin(way) * 0.32], tint });
    tuft(s, cells[3], rng, { width: 0.46, height: h * 0.95, at: [-Math.cos(way) * 0.28, 0, -Math.sin(way) * 0.3] });
  },

  /** "White seed heads that catch every scrap of light." */
  cotton_grass: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: h * 1.5, height: h * 1.12, planes: 2, shade: [0.55, 1.12] });
    tuft(s, cells[variant === 0 ? 2 : 3], rng, { width: h * 1.2, height: h * 0.86, planes: 1, at: [rng.range(-0.12, 0.12), 0, rng.range(-0.12, 0.12)], shade: [0.55, 1.12] });
  },

  dune_grass: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: h * 1.75, height: h * 1.12, planes: 3 });
    s.mat(cells[3].cell, [0, 0.02, 0], h * 2.5, rng.range(0, TAU), { leaf: cells[3].leaf, shade: [1, 1] });
  },

  salt_grass: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 2], rng, { width: h * 1.7, height: h * 1.3 });
  },

  /** "It has to move as one surface or the whole place dies." */
  shortgrass: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: 0.84, height: h * 1.12, whip: h * 0.42 });
    tuft(s, cells[variant === 0 ? 2 : 3], rng, { width: 0.66, height: h * (variant === 0 ? 0.9 : 0.75), planes: 1, at: [rng.range(-0.22, 0.22), 0, rng.range(-0.22, 0.22)], whip: h * 0.36 });
  },

  track_weed: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 1 : 3], rng, { width: h * 1.6, height: h * 1.1 });
    tuft(s, cells[variant === 0 ? 0 : 2], rng, { width: h * 1.1, height: h * (variant === 0 ? 1.5 : 1.15), at: [rng.range(-0.05, 0.05), 0, rng.range(-0.05, 0.05)] });
  },

  pickleweed: (s, rng, cells, h, _tint, variant) => {
    tuft(s, cells[variant === 0 ? 0 : 1], rng, { width: h * 1.7, height: h * 1.12, planes: 3, whip: 0.01, lean: 0.04, shade: [0.6, 1.1] });
  },

  /** "The only saturated colour in the environment." */
  thermal_moss: (s, rng, cells, h, _tint, variant) => {
    s.mat(cells[variant === 0 ? 0 : 1].cell, [0, 0.012, 0], 0.46, rng.range(0, TAU), { leaf: 0, dome: h * 0.9, shade: [0.78, 1.1] });
  },

  crust: (s, rng, cells, h, _tint, variant) => {
    s.mat(cells[variant === 0 ? 0 : 1].cell, [0, 0.012, 0], 1.05, rng.range(0, TAU), { leaf: 0, dome: h * 0.9, shade: [0.9, 1.15] });
  },

  duckweed: (s, rng, cells, _h, _tint, variant) => {
    s.mat(cells[variant === 0 ? 0 : 1].cell, [0, 0, 0], 1.25, rng.range(0, TAU), { leaf: 0, shade: [1, 1] });
  },

  /** "Tight green buttons in every crack." */
  cushion: (s, rng, cells, h) => {
    for (let k = 0; k < 3; k++) {
      const way = k * 2.1 + rng.range(-0.3, 0.3);
      const size = [0.46, 0.34, 0.26][k]!;
      s.mat(cells[k as 0 | 1 | 2].cell, [Math.cos(way) * 0.24, 0.01, Math.sin(way) * 0.24], size, rng.range(0, TAU), { leaf: 0, dome: h * (0.75 + size), shade: [0.72, 1.12] });
    }
  },

  /**
   * "Ground-hugging, flagged, older than anything else in the catalogue. They
   * look like they are bracing." Grows along its own +X, away from the wind.
   */
  krummholz: (s, rng, cells, h, tint) => {
    for (let k = 0; k < 3; k++) {
      const bearing = [-0.35, 0.3, 0.05][k]!;
      frond(s, cells[3], { at: [-0.55, 0.05 + k * 0.1, 0], bearing, rise: 0.12 + k * 0.1, length: 1.15, width: 0.75, roll: 0.5 - k * 0.5, inner: 0.8, outer: 1, whip: 0.01 });
    }
    for (let k = 0; k < 12; k++) {
      const t = (k + rng.next()) / 12;
      const bearing = rng.range(-0.85, 0.85);
      // Low where the wind meets it, highest two thirds of the way down its lee.
      const top = Math.sin(Math.pow(t, 0.75) * Math.PI) * h * 0.72 + h * 0.12;
      const length = rng.range(0.6, 0.85);
      frond(s, cells[(k % 3) as 0 | 1 | 2], {
        at: [lerp(-0.62, 0.72, t), top * rng.range(0.45, 1), rng.range(-0.48, 0.48)],
        bearing,
        rise: rng.range(-0.12, 0.42),
        length,
        width: length * 0.95,
        roll: rng.range(-0.8, 0.8),
        inner: 0.45,
        outer: 1.05,
        whip: 0.03,
        tint,
      });
    }
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** The shapes one kind comes in, painted from its own row of the tile. */
export function createBrushGeometries(kind: BrushKind, row: number, seed: number): THREE.BufferGeometry[] {
  const cells = [0, 1, 2, 3].map((column) => ({ cell: brushRect(row, column), leaf: isOwnColour(kind, column) ? 0 : 1 })) as unknown as Paints;
  return Array.from({ length: BRUSH_VARIANTS }, (_, variant) => {
    const s = new FloraSurfaces();
    const spec = BRUSH_SPEC[kind];
    BUILDERS[kind](s, new Rng((seed ^ 0x6b43a9) + variant * 9973 + BRUSH_KINDS.indexOf(kind) * 131), cells, spec.nominalM, spec.tint, variant);
    return s.geometry();
  });
}
