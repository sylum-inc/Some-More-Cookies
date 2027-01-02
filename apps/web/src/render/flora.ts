/**
 * The trees, one builder per kind the catalogue names.
 *
 * `packages/content` has always said what grows at each campsite and how tall
 * it is: nine-to-twenty-one-metre lodgepoles that "read as columns", paper
 * birch, bald cypress standing in black water, cedars four metres through. The
 * renderer had one conifer, three to six metres high, and drew it at all of
 * them. These are the trees that were written down.
 *
 * Each is a trunk with quads hung on it, painted from the tile in
 * `floraAtlas.ts`. A quad with a ragged bough cut out of it costs two
 * triangles and has an outline no polygon budget here could buy, which is why
 * the machines this game looks like built their trees that way, and why a
 * wood of these is lighter than the wood of cones it replaces.
 *
 * Built at a nominal height and scaled per instance, in metres, with the root
 * at the origin. Everything is seeded: the same campsite grows the same wood.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { ATLAS_SIZE, BARE_FROM, BARK_WIDTH, cellRect, type CellRect, type FloraCell } from './floraAtlas.js';
import { BOWED_PINE, HOLLOW_CEDAR, LONE_BIRCH, SPECIES, SPECIES_SPEC, SPLIT_PINE, type SpeciesId, type SpeciesSpec, type Tone } from './floraSpecies.js';
import { HOLLOW, LEDGE, SNAG } from './measures.js';

export type V3 = readonly [number, number, number];

/* -------------------------------------------------------------------------- */
/* Small vectors                                                              */
/* -------------------------------------------------------------------------- */

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
/** A direction from a bearing and a rise, both in radians. */
export const heading = (bearing: number, rise = 0): V3 => [
  Math.cos(bearing) * Math.cos(rise),
  Math.sin(rise),
  Math.sin(bearing) * Math.cos(rise),
];
const WHITE: Tone = [1, 1, 1];

/* -------------------------------------------------------------------------- */
/* Surfaces                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Texels to the metre on a trunk. Coarse, and deliberately: a birch's black
 * dashes have to survive being drawn eight metres away on a 240-line screen,
 * where a metre is about twenty-two pixels.
 */
const BARK_DENSITY = 26;

interface TubeOptions {
  sides: number;
  /** Radius multiplier by bearing and by how far up, for fluted trunks. */
  flute?: (bearing: number, along: number) => number;
  tone?: (along: number, bearing: number) => Tone;
  /** Extra movement at the far end, for limbs. */
  whip?: number;
  /** What it bends round, for one that starts upright and does not finish that way; or what a corner of it is a quarter turn from, for one that has to face some way. */
  bends?: V3;
  /** Which column of the bark it begins at. */
  column?: number;
  /** Leaves that piece of it out, for whoever says so to put what there is of it there: `at` is a corner so far across and so far up it, 0..1. */
  open?: (side: number, ring: number, at: (across: number, up: number, shade?: number) => number) => boolean;
}

/** A cell of a tree's tile by name, or a rectangle of anybody's. */
type Cell = FloraCell | CellRect;
const rectOf = (cell: Cell): CellRect => (typeof cell === 'string' ? cellRect(cell) : cell);

export interface CardOptions {
  cell: Cell;
  /** Where the bough leaves the tree. */
  at: V3;
  /** Which way it goes, and which way its width runs. */
  out: V3;
  across: V3;
  length: number;
  width?: number;
  normal: V3;
  /** Brightness at the tree and at the tip. */
  inner?: number;
  outer?: number;
  tint?: Tone;
  /** 1 for foliage, 0 for something the colour of bark. */
  leaf?: number;
  whip?: number;
  flutter?: number;
  /** How far the tip has bent down, in metres. Costs two more triangles. */
  sag?: number;
  /** How much the light turns across the quad, 0 flat to 1 a half-ball. */
  puff?: number;
  /** Centred on `at` rather than hung from it. */
  centred?: boolean;
}

/** Somewhere along a branch that would hold a bird, and where the branch leaves the tree. */
export interface Limb {
  readonly at: V3;
  readonly fork: V3;
}

export interface Ring {
  readonly at: V3;
  readonly radius: number;
}

export class FloraSurfaces {
  /** What there is to sit on in it. */
  readonly limbs: Limb[] = [];
  /** And the first thing that was made of it, which is the trunk: ring by ring, how high, and how far out it comes there from where. */
  trunk: readonly Ring[] = [];
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];
  /** Per vertex: how much leaf it is, how far it whips, how much it flutters. */
  readonly flora: number[] = [];
  readonly index: number[] = [];

  get triangles(): number {
    return this.index.length / 3;
  }

  vertex(p: V3, n: V3, u: number, v: number, c: Tone, shade: number, leaf: number, whip: number, flutter: number): number {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(u, v);
    this.colors.push(c[0] * shade, c[1] * shade, c[2] * shade);
    this.flora.push(leaf, whip, flutter);
    return this.positions.length / 3 - 1;
  }

  /** A trunk or a limb: a ring of sides swept along a path. */
  tube(path: readonly V3[], radii: readonly number[], options: TubeOptions, rng: Rng): void {
    const { sides } = options;
    if (this.trunk.length === 0) this.trunk = path.map((at, j) => ({ at, radius: radii[j] as number }));
    const baseRadius = Math.max(...radii);
    // Whole texels per side, so no side samples a sliver of its neighbour.
    const texels = Math.max(2, Math.min(32, Math.round(((baseRadius * Math.PI * 2) / sides) * BARK_DENSITY)));
    const column = options.column ?? 0;
    const run = Math.max(1, Math.floor((BARK_WIDTH - column) / texels));
    const offset = rng.next();
    const inset = 0.04;

    const lengths = [0];
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1] as V3;
      const b = path[j] as V3;
      lengths.push((lengths[j - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    const total = lengths[lengths.length - 1] || 1;

    // One frame per ring, square to the path at that point.
    const frames = path.map((_, j) => {
      const before = path[Math.max(0, j - 1)] as V3;
      const after = path[Math.min(path.length - 1, j + 1)] as V3;
      const along = unit(add(after, before, -1));
      const reference: V3 = options.bends ?? (Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const side = unit(cross(along, reference));
      return { side, other: cross(along, side) };
    });

    for (let i = 0; i < sides; i++) {
      const u0 = (column + (i % run) * texels + inset) / ATLAS_SIZE;
      const u1 = (column + ((i % run) + 1) * texels - inset) / ATLAS_SIZE;
      let last: [number, number] | null = null;
      for (let j = 0; j < path.length; j++) {
        const t = (lengths[j] as number) / total;
        const v = offset + ((lengths[j] as number) * BARK_DENSITY) / ATLAS_SIZE;
        const { side, other } = frames[j] as { side: V3; other: V3 };
        const pair = [i, i + 1].map((corner, k) => {
          const bearing = (corner / sides) * Math.PI * 2;
          const r = (radii[j] as number) * (options.flute?.(bearing, t) ?? 1);
          const n = add([side[0] * Math.cos(bearing), side[1] * Math.cos(bearing), side[2] * Math.cos(bearing)], other, Math.sin(bearing));
          const tone = options.tone?.(t, bearing) ?? WHITE;
          return this.vertex(add(path[j] as V3, n, r), n, k === 0 ? u0 : u1, v, tone, 1, 0, (options.whip ?? 0) * t * t, 0);
        }) as [number, number];
        if (last) {
          const corners = [...last, ...pair];
          if (!options.open?.(i, j, (across, up, shade) => this.between(corners, [(1 - across) * (1 - up), across * (1 - up), (1 - across) * up, across * up], shade))) {
            this.index.push(last[0], pair[0], last[1], last[1], pair[0], pair[1]);
          }
        }
        last = pair;
      }
    }
  }

  /** Another corner, among some there are, with so much of each of them in it. */
  private between(corners: readonly number[], much: readonly number[], shade = 1): number {
    const some = (of: readonly number[], size: number, c: number): number => corners.reduce((sum, corner, k) => sum + (of[corner * size + c] as number) * (much[k] as number), 0);
    const three = (of: readonly number[]): V3 => [some(of, 3, 0), some(of, 3, 1), some(of, 3, 2)];
    const [leaf, whip, flutter] = three(this.flora);
    return this.vertex(three(this.positions), unit(three(this.normals)), some(this.uvs, 2, 0), some(this.uvs, 2, 1), three(this.colors), shade, leaf, whip, flutter);
  }

  /** Where one of them is. */
  placed(corner: number): V3 {
    return [this.positions[corner * 3] as number, this.positions[corner * 3 + 1] as number, this.positions[corner * 3 + 2] as number];
  }

  /** One painted quad. */
  card(options: CardOptions): void {
    const { at, out, across, length, normal } = options;
    const width = options.width ?? length;
    const rect = rectOf(options.cell);
    const tint = options.tint ?? WHITE;
    const inner = options.inner ?? 0.62;
    const outer = options.outer ?? 1;
    const leaf = options.leaf ?? 1;
    const whip = options.whip ?? 0;
    const flutter = options.flutter ?? 0;
    const sag = options.sag ?? 0;
    const puff = options.puff ?? 0;
    const origin = options.centred ? add(at, out, -length / 2) : at;
    const steps = sag > 0 ? 2 : 1;
    let last: [number, number] | null = null;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const middle = add(add(origin, out, length * t), [0, -1, 0], sag * t * t);
      const shade = lerp(inner, outer, t);
      const u = lerp(rect.u0, rect.u1, t);
      const turned = (side: number): V3 =>
        puff > 0 ? unit(add(add(normal, out, (t - 0.5) * 2 * puff), across, side * puff)) : normal;
      const pair: [number, number] = [
        this.vertex(add(middle, across, -width / 2), turned(-1), u, rect.v0, tint, shade, leaf, whip * t, flutter),
        this.vertex(add(middle, across, width / 2), turned(1), u, rect.v1, tint, shade, leaf, whip * t, flutter),
      ];
      if (last) this.index.push(last[0], pair[0], last[1], last[1], pair[0], pair[1]);
      last = pair;
    }
  }

  /** Notes a branch, if it goes out and not up. A bird sits where it is still thick enough not to move. */
  limb(from: V3, out: V3, length: number): void {
    if (Math.abs(out[1]) < 0.45 && length > 0.5) this.limbs.push({ at: add(from, out, Math.min(1.1, length * 0.42)), fork: from });
  }

  /** Two quads crossed on a vertical, standing on or hung from a point. */
  standing(cell: Cell, foot: V3, width: number, height: number, bearing: number, options: {
    shade?: [number, number]; tint?: Tone; leaf?: number; whip?: number; flutter?: number; planes?: number; lean?: V3; up?: number;
    /** Width at the top as a share of the width at the foot. */
    taper?: number;
  } = {}): void {
    const rect = rectOf(cell);
    const planes = options.planes ?? 2;
    const [low, high] = options.shade ?? [0.7, 1];
    const tint = options.tint ?? WHITE;
    const lean = options.lean ?? [0, 0, 0];
    const crown = width * (options.taper ?? 1);
    for (let p = 0; p < planes; p++) {
      const angle = bearing + (p / planes) * Math.PI;
      const side = heading(angle);
      const face = heading(angle + Math.PI / 2);
      const normal = unit([face[0] * 0.5, options.up ?? 0.7, face[2] * 0.5]);
      const top = add(add(foot, [0, 1, 0], height), lean);
      const a = this.vertex(add(foot, side, -width / 2), normal, rect.u0, rect.v0, tint, low, options.leaf ?? 1, 0, options.flutter ?? 0);
      const b = this.vertex(add(foot, side, width / 2), normal, rect.u1, rect.v0, tint, low, options.leaf ?? 1, 0, options.flutter ?? 0);
      const c = this.vertex(add(top, side, -crown / 2), normal, rect.u0, rect.v1, tint, high, options.leaf ?? 1, options.whip ?? 0, options.flutter ?? 0);
      const d = this.vertex(add(top, side, crown / 2), normal, rect.u1, rect.v1, tint, high, options.leaf ?? 1, options.whip ?? 0, options.flutter ?? 0);
      this.index.push(a, c, b, b, c, d);
    }
  }

  /**
   * A square lying on the ground, or, given a `dome`, humped in the middle.
   *
   * Four triangles rather than two when it is humped. Moss and lichen are not
   * decals, and at a low angle the hump is the only thing that says so.
   */
  mat(cell: Cell, at: V3, size: number, bearing: number, options: { dome?: number; shade?: [number, number]; tint?: Tone; leaf?: number } = {}): void {
    const rect = rectOf(cell);
    const [edge, middle] = options.shade ?? [0.8, 1];
    const tint = options.tint ?? WHITE;
    const leaf = options.leaf ?? 1;
    const dome = options.dome ?? 0;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const x = (i as number) * size * 0.5;
      const z = (j as number) * size * 0.5;
      const p: V3 = [at[0] + x * Math.cos(bearing) - z * Math.sin(bearing), at[1], at[2] + x * Math.sin(bearing) + z * Math.cos(bearing)];
      const n = unit([(p[0] - at[0]) * (dome > 0 ? 0.9 : 0), size * 0.5, (p[2] - at[2]) * (dome > 0 ? 0.9 : 0)]);
      return this.vertex(p, n, i === -1 ? rect.u0 : rect.u1, j === -1 ? rect.v0 : rect.v1, tint, edge, leaf, 0, 0);
    }) as [number, number, number, number];
    const [a, b, c, d] = corners;
    if (dome <= 0) {
      this.index.push(a, d, b, b, d, c);
      return;
    }
    const top = this.vertex(add(at, [0, 1, 0], dome), [0, 1, 0], (rect.u0 + rect.u1) / 2, (rect.v0 + rect.v1) / 2, tint, middle, leaf, 0, 0);
    this.index.push(a, top, b, b, top, c, c, top, d, d, top, a);
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aFlora', new THREE.Float32BufferAttribute(this.flora, 3));
    geometry.setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/* -------------------------------------------------------------------------- */
/* Parts                                                                      */
/* -------------------------------------------------------------------------- */

const BOUGHS: readonly FloraCell[] = ['boughA', 'boughB', 'boughC', 'boughD'];

function anyBough(rng: Rng): FloraCell {
  return BOUGHS[rng.int(0, BOUGHS.length - 1)] ?? 'boughA';
}

/** A trunk standing on the origin, with a wander in it so no two are plumb. */
function stem(rng: Rng, height: number, points: number, wander: number, lean = 0, bearing = rng.range(0, Math.PI * 2)): V3[] {
  const path: V3[] = [];
  const kink = rng.range(0, Math.PI * 2);
  for (let j = 0; j < points; j++) {
    const t = j / (points - 1);
    const drift = height * wander * Math.sin(t * Math.PI) * 0.5;
    const over = height * lean * t * t;
    path.push([
      Math.cos(kink) * drift + Math.cos(bearing) * over,
      height * t,
      Math.sin(kink) * drift + Math.sin(bearing) * over,
    ]);
  }
  return path;
}

/** Where a path is at a fraction of its own height. */
function along(path: readonly V3[], t: number): V3 {
  const at = Math.min(0.9999, Math.max(0, t)) * (path.length - 1);
  const i = Math.floor(at);
  const a = path[i] as V3;
  const b = path[Math.min(path.length - 1, i + 1)] as V3;
  return [lerp(a[0], b[0], at - i), lerp(a[1], b[1], at - i), lerp(a[2], b[2], at - i)];
}

interface BoughStyle {
  tint: Tone;
  /** Rise of the bough above level, radians, at the foot of the crown and at the top. */
  riseLow: number;
  riseHigh: number;
  /** How far the quad is rolled from standing on edge. Flat boughs vanish side-on. */
  roll: number;
  sag?: number;
  flutter?: number;
  cell?: (rng: Rng) => FloraCell;
}

/**
 * One bough at one height.
 *
 * The normal is the crown's, not the quad's: out from the trunk, down near the
 * foot of the crown and up near the top. Lit by its own plane each bough comes
 * back a different flat grey and the tree is a pile of cards. Lit as a point
 * on a crown, the side toward the fire is warm, the underside catches it from
 * below, and the top takes the moon.
 */
function bough(s: FloraSurfaces, rng: Rng, at: V3, bearing: number, length: number, up: number, style: BoughStyle): void {
  const rise = lerp(style.riseLow, style.riseHigh, up) + rng.range(-0.12, 0.12);
  const out = heading(bearing, rise);
  const level: V3 = [-Math.sin(bearing), 0, Math.cos(bearing)];
  const upright = cross(level, out);
  const roll = style.roll * (rng.chance(0.5) ? 1 : -1) * rng.range(0.6, 1.25);
  const across = add([upright[0] * Math.cos(roll), upright[1] * Math.cos(roll), upright[2] * Math.cos(roll)], level, Math.sin(roll));
  const normal = unit([Math.cos(bearing) * 0.85, lerp(-0.35, 0.95, up), Math.sin(bearing) * 0.85]);
  s.limb(at, out, length);
  s.card({
    cell: style.cell?.(rng) ?? anyBough(rng),
    at,
    out,
    // `cross(level, out)` can point down; the painted top of a bough goes up.
    across: across[1] < 0 ? [-across[0], -across[1], -across[2]] : across,
    length,
    normal,
    inner: lerp(0.42, 0.7, up) * rng.range(0.9, 1.1),
    outer: lerp(0.74, 1.12, up) * rng.range(0.88, 1.1),
    tint: style.tint,
    puff: 0.25,
    whip: length * 0.1,
    flutter: style.flutter ?? 0,
    ...(style.sag ? { sag: style.sag * length } : {}),
  });
}

/** Whorls of boughs up a conifer, each one turned against the one below. */
function whorls(s: FloraSurfaces, rng: Rng, path: readonly V3[], o: {
  from: number;
  to: number;
  count: number;
  each: number;
  reach: (up: number) => number;
  style: BoughStyle;
  /** Bearing to favour and how strongly, for a tree the wind has shaped. */
  toward?: { bearing: number; spread: number };
  gaps?: number;
}): void {
  let turn = rng.range(0, Math.PI * 2);
  for (let i = 0; i < o.count; i++) {
    const up = o.count === 1 ? 0 : i / (o.count - 1);
    const at = along(path, lerp(o.from, o.to, up) + rng.range(-0.012, 0.012));
    const n = Math.max(2, Math.round(o.each - up * 0.8 + rng.range(-0.4, 0.4)));
    for (let k = 0; k < n; k++) {
      if (o.gaps && rng.chance(o.gaps)) continue;
      const bearing = o.toward
        ? o.toward.bearing + ((k + 0.5) / n - 0.5) * o.toward.spread + rng.range(-0.25, 0.25)
        : turn + (k / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
      bough(s, rng, at, bearing, o.reach(up) * rng.range(0.74, 1.16), up, o.style);
    }
    // The golden angle, so tips never line up into a stripe.
    turn += 2.4;
  }
}

/** Bare wood, as a multiplier on the twig tile, which is painted pale. */
const TWIG: Tone = [0.3, 0.26, 0.23];
/** The same twig years after it died. */
const SILVER: Tone = [0.52, 0.5, 0.47];

/** A bare branch, or a dead one. */
function twig(s: FloraSurfaces, at: V3, out: V3, length: number, tint: Tone): void {
  s.limb(at, out, length);
  s.card({ cell: 'twigs', at, out, across: [0, 1, 0], length, normal: unit([out[0], 0.25, out[2]]), leaf: 0, inner: 0.8, outer: 1, tint });
}

/** A clump of leaves, facing away from the middle of the crown it is part of. */
function clump(s: FloraSurfaces, rng: Rng, at: V3, middle: V3, size: number, tint: Tone, flutter: number, low: number, high: number): void {
  const away = unit(add(at, middle, -1));
  const up = Math.min(1, Math.max(0, (at[1] - low) / Math.max(0.1, high - low)));
  const bearing = rng.range(0, Math.PI * 2);
  const out = heading(bearing, rng.range(-0.45, 0.45));
  const level: V3 = [-Math.sin(bearing), 0, Math.cos(bearing)];
  const upright = unit(cross(level, out));
  // Leant over one way or the other. Stood exactly on edge, a clump seen along
  // its own plane is a vertical line, and a crown grows a dozen green poles.
  const lean = rng.range(0.35, 0.8) * (rng.chance(0.5) ? 1 : -1);
  const across = add([upright[0] * Math.cos(lean), upright[1] * Math.cos(lean), upright[2] * Math.cos(lean)], level, Math.sin(lean));
  const shade = lerp(0.72, 1.08, up) * rng.range(0.86, 1.1);
  s.card({
    cell: anyBough(rng),
    at,
    out,
    across: across[1] < 0 ? [-across[0], -across[1], -across[2]] : across,
    length: size,
    centred: true,
    normal: unit([away[0], away[1] * 0.75 + 0.45, away[2]]),
    puff: 0.45,
    inner: shade,
    outer: shade,
    tint,
    whip: 0.12,
    flutter,
  });
}

/**
 * A broadleaf crown: clumps packed into an egg, thickest at its skin.
 *
 * Hung one by one along each stem they came out as separate balls on sticks.
 * A crown is one shape that the stems happen to hold up, so it is filled as
 * one, and the stems show through the gaps.
 */
function crown(s: FloraSurfaces, rng: Rng, o: {
  middle: V3; reach: number; half: number; count: number; size: readonly [number, number]; tint: Tone; flutter: number;
}): void {
  for (let i = 0; i < o.count; i++) {
    const bearing = i * 2.4 + rng.range(-0.4, 0.4);
    const up = ((i + rng.next()) / o.count) * 2 - 1;
    // Widest a little below the middle.
    const girth = Math.sqrt(Math.max(0, 1 - up * up)) * (1 - up * 0.18);
    const out = o.reach * girth * Math.sqrt(rng.range(0.25, 1));
    const at: V3 = [o.middle[0] + Math.cos(bearing) * out, o.middle[1] + up * o.half, o.middle[2] + Math.sin(bearing) * out];
    clump(s, rng, at, o.middle, rng.range(o.size[0], o.size[1]), o.tint, o.flutter, o.middle[1] - o.half, o.middle[1] + o.half);
  }
}

/** The dark middle of a conifer's crown, drawn in toward the top. */
function heart(s: FloraSurfaces, rng: Rng, path: readonly V3[], from: number, to: number, width: number, taper: number, tint: Tone): void {
  const foot = along(path, from);
  const top = along(path, to);
  s.standing('mass', foot, width, top[1] - foot[1], rng.range(0, Math.PI), {
    shade: [0.7, 0.85],
    tint,
    taper,
    lean: [top[0] - foot[0], 0, top[2] - foot[2]],
    up: 0.25,
  });
}

/* -------------------------------------------------------------------------- */
/* The species                                                                */
/* -------------------------------------------------------------------------- */

type Builder = (s: FloraSurfaces, rng: Rng, spec: SpeciesSpec, variant: number) => void;

/**
 * "Bowed almost to horizontal and still alive."
 *
 * The one with a name. The wind has had it over toward its own +X for as long
 * as it has been there, so it goes up half as far again as a person and then
 * along, and down, until the end of it found out which way up is. Things can be
 * under it, and there is something on it where it is lowest: none of its green
 * is in front of that, for anybody who comes to it from the fire.
 */
function bowedPine(s: FloraSurfaces, rng: Rng, spec: SpeciesSpec): void {
  const [x, y, z] = LEDGE.at;
  const path: V3[] = [[0, -0.4, 0], [-0.22, 0.75, 0.06], [0, 1.5, 0.14], [0.68, 2.14, 0.12], [1.65, 2.5, -0.02], [2.65, 2.43, -0.12], [x - 0.3, y + 0.015, z], [x + 0.3, y - 0.015, z], [4.7, 2.3, 0.1]];
  const thick = [0.36, 0.25, 0.22, 0.2, 0.17, 0.15, LEDGE.thick, LEDGE.thick * 0.94, 0.02];
  s.tube(path, thick, {
    sides: 6,
    bends: [0, 0, 1],
    // Bark on the side it is bowed to, and scoured silver on the side it is bowed by.
    tone: (_, b) => (Math.cos(b) > 0.1 ? [0.5, 0.36, 0.28] : [1.05, 1.05, 1.08]),
  }, rng);
  for (let i = 0; i < 19; i++) {
    const out = i / 18;
    const at = along(path, lerp(0.5, 0.98, out));
    const bearing = rng.range(-1.4, 1.4);
    const [length, up] = [rng.range(1.05, 1.7) * lerp(1, 0.8, out), rng.range(0.15, 1)];
    // Where people stand up under it they start from the top of it, and go up.
    // Along the ledge they all go the other way besides, and are turned hardly at
    // all. None of the others is turned so that it is a line from there, or from
    // the fire.
    const over = at[0] > 1.5;
    const ledge = at[0] > x - 1.9 && at[0] < x + 0.5;
    bough(s, rng, over ? add(at, [0, 1, 0], LEDGE.thick * 0.8) : at, ledge ? -0.2 - Math.abs(bearing) * 0.7 : bearing * 0.4, length * (over ? 0.9 : 1), up, {
      tint: spec.leafTint,
      ...(over ? { riseLow: 0.4, riseHigh: 0.8 } : { riseLow: 0.02, riseHigh: 0.6 }),
      roll: ledge ? 0.12 : 0.3,
    });
  }
  // What died on it is all on the outside of the bend, where the wind gets at it first.
  for (let i = 0; i < 7; i++) {
    const bearing = Math.PI + rng.range(-1.2, 1.2);
    const at = along(path, rng.range(0.2, 0.37));
    if (i < 3) s.tube([at, add(at, heading(bearing, 0.7), rng.range(0.5, 0.9))], [0.055, 0.015], { sides: 3 }, rng);
    twig(s, at, heading(bearing, rng.range(0.2, 0.9)), rng.range(0.7, 1.15), SILVER);
  }
  // "Watches every stage of the ritual from the top of the pine": on the bare wood
  // where it has come round, and not in among the needles, where nobody would see it.
  s.limbs.length = 0;
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    const top = add(along(path, (3 + t) / (path.length - 1)), [0, 1, 0], lerp(thick[3]!, thick[4]!, t));
    s.limbs.push({ at: top, fork: top });
  }
}

/** Which sides of it there are to each side of +X, for a trunk of twelve. */
const [LEFT_OF_IT, RIGHT_OF_IT] = [8, 9];

/**
 * "One is hollow at the base: a burned-out cavity a person can stand inside." The
 * hole in the bark of it, the thickness of the wood it goes through, and the back
 * of that, which shuts what is made in `landmarkModels.ts` against it. `k` is how
 * much of a metre a metre of it is made as.
 */
function wayIntoTheCedar(s: FloraSurfaces, k: number): NonNullable<TubeOptions['open']> {
  const { mouth, root, thick, groove } = HOLLOW;
  const top = mouth.findIndex(([aside]) => aside === 0);
  const edge: V3[] = [];
  // Black, off a tile that is red.
  const burned: Tone = [0.065, 0.085, 0.11];
  return (side, ring, at) => {
    if (ring !== 1 || (side !== LEFT_OF_IT && side !== RIGHT_OF_IT)) return false;
    const left = side === LEFT_OF_IT;
    // So far round from the middle of the groove to the top of the next buttress.
    const from = (out: number, up: number, shade?: number): number => at(left ? 1 - out : out, up, shade);
    const [foot, crest] = [s.placed(from(1, 0)), s.placed(from(1, 1))];
    const tall = crest[1] - foot[1];
    const points = left ? mouth.slice(0, top + 1) : mouth.slice(top);
    const ids = points.map(([aside, up]) => {
      const t = Math.max(0, ((up + root) * k) / tall);
      return from((Math.abs(aside) * k) / Math.abs(lerp(foot[2], crest[2], t)), t, 0.07);
    });
    // All of it that is left: round the hole from the foot of the buttress, and then from the top of it.
    const round = left ? ids : [...ids].reverse();
    const [low, high, over] = [from(1, 0), from(1, 1), from(0, 1)];
    const turn = (round.length - 1) >> 1;
    round.slice(1).forEach((id, i) => s.index.push(i < turn ? low : high, round[i] as number, id));
    s.index.push(low, round[turn] as number, high, high, round[round.length - 1] as number, over);
    for (const id of left ? ids : ids.slice(1)) edge.push(s.placed(id));
    if (left) return true;

    const [inner, outer]: [V3[], V3[]] = [[], []];
    edge.forEach(([, y, z], i) => {
      const x = (groove.at - thick) * k - groove.leans * y;
      const [aside, up] = [z, y - 1.1 * k];
      const long = Math.hypot(aside, up) || 1;
      inner.push([x + 0.05 * k * Math.sin(i * 2.3), y, z * 0.97]);
      outer.push([x, y + (i === 0 || i === edge.length - 1 ? 0 : (up / long) * 0.4 * k), z + (aside / long) * 0.4 * k]);
    });
    const strip = (near: readonly V3[], far: readonly V3[], shades: readonly [number, number], facing: (i: number) => V3): void => {
      for (let i = 1; i < near.length; i++) {
        const n = facing(i);
        const quad = [near[i - 1], near[i], far[i - 1], far[i]].map((p, c) => s.vertex(p as V3, n, ((c >> 1) * 9 + 1) / ATLAS_SIZE, ((p as V3)[1] * BARK_DENSITY) / ATLAS_SIZE, burned, shades[c >> 1] as number, 0, 0, 0)) as [number, number, number, number];
        s.index.push(quad[0], quad[1], quad[2], quad[2], quad[1], quad[3]);
      }
    };
    strip(edge, inner, [1, 0.55], (i) => {
      const [a, b] = [edge[i - 1] as V3, edge[i] as V3];
      return unit([0.25, b[2] - a[2], -(b[1] - a[1])]);
    });
    strip(inner, outer, [0.55, 0.4], () => [-1, 0, 0]);
    return true;
  };
}

/** Off the floor, the left, the top and the right of something that is open at the front, towards the middle of it. */
const INWARDS: readonly V3[] = [[0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0]];

/**
 * "A dead pine caught in the crotch of a living one": the dead one, which has been
 * dead for so long that it is bare, and grey, and most of what it had is off it. One
 * side of it is open where it has split, and it is as dark in there as it is in any
 * tree. What the opening looks like from in front of it, and what is in it, is made
 * in `found/pineHollow.ts`, and goes over this.
 */
function splitPine(s: FloraSurfaces, rng: Rng, nominalM: number): void {
  const k = nominalM / SNAG.tallM;
  const path = SNAG.rings.map(([up]): V3 => [0, up * k, 0]);
  const top = path[path.length - 1]![1];
  s.tube(path, SNAG.rings.map(([, out]) => out * k), {
    sides: 6,
    column: BARE_FROM,
    // So that one of the six is to the fire, which is −Z.
    bends: heading(Math.PI / 6),
    tone: (t) => {
      const k = lerp(0.42, 0.7, Math.min(1, t * 9));
      return [k, k * 1.01, k * 1.03];
    },
    open: (side, ring, at) => {
      if (side !== 0 || ring !== 2) return false;
      // A little in from the corners of it, so that none of the dark shows round the edge of what goes over it.
      const rim = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([across, up]): V3 => {
        const [x, y, z] = s.placed(at(across, up));
        return [x * 0.9, y, z + 0.012];
      });
      const back = rim.map(([x, y, z]): V3 => [x * 0.95, y, z + 0.28 * k]);
      const shut = (corners: readonly V3[], n: V3, near: number): void => {
        const ids = corners.map((p, i) => s.vertex(p, n, (BARE_FROM + 2) / ATLAS_SIZE, 0.1, [1.15, 0.94, 0.76], i < 2 ? near : 0.014, 0, 0, 0)) as [number, number, number, number];
        s.index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      };
      rim.forEach((p, i) => {
        const next = (i + 1) % 4;
        shut([p, rim[next]!, back[next]!, back[i]!], INWARDS[i]!, 0.09);
      });
      shut(back, [0, 0, -1], 0.014);
      return true;
    },
  }, rng);
  // Stubs, for the most part, broken off short. The lowest stick out to the sides, where they are seen from the fire.
  for (let i = 0; i < 13; i++) {
    const up = lerp(0.2, 0.96, (i + rng.next() * 0.7) / 13);
    const at: V3 = [0, top * up, 0];
    const bearing = up < 0.5 ? (i % 2) * Math.PI + rng.range(-0.5, 0.5) : rng.range(0, 6.28);
    if (i % 4 === 3) twig(s, at, heading(bearing, rng.range(-0.1, 0.35)), rng.range(0.9, 1.6), SILVER);
    else s.tube([at, add(at, heading(bearing, rng.range(0, 0.55)), rng.range(0.34, 0.8))], [0.042, 0.016], { sides: 3, column: BARE_FROM, tone: () => [0.62, 0.63, 0.64] }, rng);
  }
}

const BUILDERS: Record<SpeciesId, Builder> = {
  /**
   * "Straight, branchless for the first four metres. Reads as columns, which
   * is what makes the site feel like a room." The last shape but one is dead,
   * and still standing; how often that is planted is up to `wood.ts`.
   */
  lodgepole: (s, rng, spec, variant) => {
    if (variant === SPLIT_PINE) return splitPine(s, rng, spec.nominalM);
    const h = spec.nominalM;
    const dead = variant === SPLIT_PINE - 1;
    const path = stem(rng, dead ? h * 0.82 : h, 4, 0.012, 0.015);
    const r = rng.range(0.155, 0.205);
    s.tube(path, [r * 1.22, r * 0.86, r * 0.58, dead ? r * 0.34 : r * 0.12], {
      sides: 6,
      tone: dead ? () => [1.05, 1.15, 1.28] : (t) => [lerp(0.82, 1.08, t), lerp(0.84, 0.98, t), lerp(0.9, 0.86, t)],
    }, rng);
    const from = dead ? 0.95 : rng.range(0.42, 0.55);
    // Dead lower branches nobody has been tall enough to break off.
    const twigs = dead ? 11 : 6;
    for (let i = 0; i < twigs; i++) {
      twig(s, along(path, lerp(0.2, from, (i + rng.next()) / twigs)), heading(rng.range(0, 6.28), rng.range(-0.25, 0.3)), rng.range(0.8, 1.7) * (dead ? 1.15 : 1), dead ? SILVER : TWIG);
    }
    if (dead) return;
    const reach = rng.range(1.45, 1.9);
    heart(s, rng, path, from + 0.02, 0.97, reach * 1.15, 0.5, spec.leafTint);
    whorls(s, rng, path, {
      from,
      to: 0.95,
      count: 10,
      each: 4,
      // Ragged rather than tapered: fullest a third of the way up.
      reach: (up) => reach * (0.6 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.25 + up * 0.7))) * (1 - up * 0.42),
      style: { tint: spec.leafTint, riseLow: -0.25, riseHigh: 0.6, roll: 0.75 },
    });
    s.standing('leader', along(path, 0.93), 1.05, h * 0.105, rng.range(0, 3), { tint: spec.leafTint, shade: [0.8, 1.12], whip: 0.1 });
  },

  /** "Waist-to-shoulder height. Their only job is to hide the edges of the walkable area without a wall." */
  young_fir: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 2, 0, 0.02);
    s.tube(path, [0.045, 0.012], { sides: 4 }, rng);
    const reach = rng.range(0.82, 1);
    s.standing('mass', [0, h * 0.02, 0], reach * 1.5, h * 0.86, rng.range(0, 3), { tint: spec.leafTint, shade: [0.6, 0.85], up: 0.3, taper: 0.25 });
    whorls(s, rng, path, {
      from: 0.07,
      to: 0.86,
      count: 7,
      each: 5,
      reach: (up) => reach * (1 - up * 0.74),
      style: { tint: spec.leafTint, riseLow: -0.12, riseHigh: 0.34, roll: 0.8 },
    });
    s.standing('leader', along(path, 0.7), h * 0.26, h * 0.34, rng.range(0, 3), { tint: spec.leafTint, shade: [0.8, 1.15] });
  },

  /** "The middle storey. Droopy leaders, dark, and the layer that actually closes the canopy." */
  hemlock: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 4, 0.01, 0.012);
    const r = rng.range(0.26, 0.34);
    const mossy = rng.range(0, Math.PI * 2);
    s.tube(path, [r * 1.3, r * 0.88, r * 0.55, r * 0.06], {
      sides: 7,
      // Moss up one side, thinning with height.
      tone: (t, bearing) => {
        const moss = Math.max(0, Math.cos(bearing - mossy)) * (1 - t) * 0.8;
        return [lerp(1, 0.72, moss), lerp(1, 1.5, moss), lerp(1, 0.62, moss)];
      },
    }, rng);
    const from = rng.range(0.16, 0.24);
    const reach = rng.range(3.3, 4);
    heart(s, rng, path, from, 0.95, reach * 1.35, 0.16, spec.leafTint);
    whorls(s, rng, path, {
      from,
      to: 0.93,
      count: 13,
      each: 4,
      reach: (up) => reach * Math.pow(1 - up * 0.86, 0.8),
      style: { tint: spec.leafTint, riseLow: -0.28, riseHigh: 0.02, roll: 0.95, sag: 0.1 },
    });
    // The leader nods over, which is how you tell a hemlock on a skyline.
    const nod = heading(rng.range(0, Math.PI * 2));
    s.standing('leader', along(path, 0.88), 1.7, h * 0.12, rng.range(0, 3), {
      tint: spec.leafTint,
      shade: [0.8, 1.1],
      lean: [nod[0] * 1.3, -0.5, nod[2] * 1.3],
      whip: 0.2,
    });
  },

  /**
   * "Four to six metres through at the base, fluted, going up out of the top
   * of the frame. The whole environment is designed around not being able to
   * see the tops."
   */
  redcedar: (s, rng, spec, variant) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 7, 0.006, 0.004);
    const [hollow, across] = [variant === HOLLOW_CEDAR, rng.range(2.15, 2.75)];
    const r = hollow ? HOLLOW.round : across;
    // A regular one has a groove between two buttresses exactly on +X. The hole
    // in the hollow one is in that, so whoever plants it knows which way it faces.
    const regular = variant > 0;
    const lobes = regular ? 6 : rng.int(5, 7);
    const turn = regular ? 0 : rng.range(0, Math.PI * 2);
    const mossy = rng.range(0, Math.PI * 2);
    let foot = r * 1.16;
    if (hollow) {
      // Plumb for as far up as anybody can see into it, and with its foot in the ground:
      // it stands at the height of its own floor, and the ground goes down from there.
      const deep = (HOLLOW.root * h) / HOLLOW.tallM;
      const up = (path[1] as V3)[1];
      foot += ((foot - r * 0.72) * deep) / up;
      path.splice(0, 2, [0, -deep, 0], [0, up, 0]);
    }
    s.tube(path, [foot, r * 0.72, r * 0.56, r * 0.46, r * 0.34, r * 0.2, r * 0.05], {
      sides: regular ? 12 : 14,
      // Buttresses at the foot that run up into the trunk and are gone by ten metres.
      flute: (bearing, t) => 1 + Math.cos(bearing * lobes + turn) * 0.17 * Math.max(0.18, 1 - t * 4.2),
      tone: (t, bearing) => {
        const groove = 0.8 + 0.2 * Math.cos(bearing * lobes + turn);
        // Up one side of it, and green. It was lighter than the bark, which is not moss but a yellow tree.
        const moss = Math.max(0, Math.cos(bearing - mossy)) ** 1.3 * Math.max(0, 1 - t * 3.4);
        return [groove * lerp(1, 0.13, moss), groove * lerp(1, 0.72, moss), groove * lerp(1, 0.24, moss)];
      },
      ...(hollow ? { open: wayIntoTheCedar(s, h / HOLLOW.tallM) } : {}),
    }, rng);
    // Great drooping limbs, the lowest already higher than a house.
    const limbs = 17;
    for (let i = 0; i < limbs; i++) {
      const up = i / (limbs - 1);
      const t = lerp(0.17, 0.84, Math.pow(up, 0.9)) + rng.range(-0.015, 0.015);
      const bearing = i * 2.4 + rng.range(-0.4, 0.4);
      const trunkRadius = lerp(r * 0.55, r * 0.14, up);
      const at = add(along(path, t), heading(bearing), trunkRadius * 0.8);
      bough(s, rng, at, bearing, lerp(6.6, 3.4, up) * rng.range(0.85, 1.15), 0.12 + up * 0.7, {
        tint: spec.leafTint, riseLow: -0.05, riseHigh: 0.12, roll: 0.5, sag: 0.2,
      });
      bough(s, rng, add(at, [0, 1, 0], 0.7), bearing + rng.range(0.6, 1.1), lerp(5.2, 2.8, up), 0.12 + up * 0.7, {
        tint: spec.leafTint, riseLow: -0.12, riseHigh: 0.05, roll: 0.9, sag: 0.22,
      });
    }
  },

  /**
   * "Fallen giants with a straight line of young hemlock growing out of the top
   * of each. The clearest visual statement of what this forest is doing."
   */
  nurse_log: (s, rng, spec) => {
    const length = 9.5;
    const r = 0.66;
    const path: V3[] = [0, 0.34, 0.7, 1].map((t) => [(t - 0.5) * length, r * 0.62 + Math.sin(t * 5) * 0.05, Math.sin(t * 3.1) * 0.25] as const);
    s.tube(path, [r * 1.12, r, r * 0.86, r * 0.62], {
      sides: 8,
      // Moss over the top and down the shoulders; the wood stays brown underneath.
      tone: (_, bearing) => {
        const top = Math.max(0, 0.25 - Math.sin(bearing) * 0.75);
        return [lerp(1, 0.55, top), lerp(1, 1.9, top), lerp(1, 0.5, top)];
      },
    }, rng);
    // The root plate, torn up on edge at the thick end.
    const end = path[0] as V3;
    for (let i = 0; i < 9; i++) {
      const bearing = (i / 9) * Math.PI * 2 + rng.range(-0.2, 0.2);
      s.card({
        cell: 'twigs', at: end, out: unit([-0.18, Math.sin(bearing), Math.cos(bearing)]), across: unit([0, Math.cos(bearing), -Math.sin(bearing)]),
        length: rng.range(1.2, 1.9), normal: [-1, 0, 0], inner: 0.7, outer: 1, leaf: 0, tint: TWIG,
      });
    }
    // The straight line of young trees, which is the whole point.
    const saplings = 6;
    for (let i = 0; i < saplings; i++) {
      const t = 0.12 + (i / (saplings - 1)) * 0.78 + rng.range(-0.03, 0.03);
      const foot = add(along(path, t), [0, 1, 0], r * lerp(0.95, 0.62, t));
      const tall = [2.6, 1.5, 3.1, 1.1, 2.3, 1.8][i % 6]! * rng.range(0.85, 1.15);
      const tree: V3[] = [foot, add(foot, [rng.range(-0.05, 0.05), 1, rng.range(-0.05, 0.05)], tall)];
      s.tube(tree, [0.045, 0.01], { sides: 3 }, rng);
      s.standing('mass', add(foot, [0, 1, 0], tall * 0.08), tall * 0.5, tall * 0.8, rng.range(0, 3), { tint: spec.leafTint, shade: [0.7, 0.9], taper: 0.3, up: 0.3 });
      whorls(s, rng, tree, {
        from: 0.12, to: 0.82, count: 3, each: 4,
        reach: (up) => tall * 0.36 * (1 - up * 0.6),
        style: { tint: spec.leafTint, riseLow: -0.2, riseHigh: 0.15, roll: 0.8 },
      });
      s.standing('leader', add(foot, [0, 1, 0], tall * 0.62), tall * 0.26, tall * 0.42, rng.range(0, 3), { tint: spec.leafTint, shade: [0.8, 1.1], whip: 0.05 });
    }
  },

  /**
   * "White trunks that hold firelight better than anything else in the
   * catalogue and read as vertical stripes of light at any distance." They
   * come up from one root in twos, threes and fours.
   */
  paper_birch: (s, rng, spec, variant) => {
    // They come up in threes and fours, and now and then by themselves.
    const stems = variant === LONE_BIRCH ? 1 : 3 + (variant % 2);
    const alone = stems === 1;
    const start = rng.range(0, Math.PI * 2);
    for (let k = 0; k < stems; k++) {
      const h = spec.nominalM * (k === 0 ? 1 : rng.range(0.72, 0.95));
      const bearing = start + (k / stems) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const root = heading(bearing);
      const path = stem(rng, h, 5, 0.018, alone ? 0.012 : rng.range(0.07, 0.15), bearing).map((p) => add(p, root, alone ? 0 : 0.2)) as V3[];
      const r = alone ? 0.15 : rng.range(0.1, 0.145);
      s.tube(path, [r * 1.25, r, r * 0.8, r * 0.52, r * 0.14], {
        sides: 5,
        // Black and cracked at the foot, and thin brown twigs at the top.
        tone: (t) => {
          const foot = Math.max(0, 1 - t * 14);
          const tip = Math.max(0, (t - 0.72) / 0.28);
          const k2 = lerp(lerp(1, 0.22, foot), 0.3, tip);
          return [k2 * lerp(1, 0.85, tip), k2 * lerp(1, 0.72, tip), k2 * lerp(1, 0.62, tip)];
        },
      }, rng);
      const top = along(path, 0.8);
      crown(s, rng, { middle: [top[0] * 0.8, h * 0.76, top[2] * 0.8], reach: 1.95, half: h * 0.25, count: 15, size: [1.5, 2.3], tint: spec.leafTint, flutter: spec.quake });
      twig(s, along(path, rng.range(0.34, 0.6)), heading(rng.range(0, 6.28), 0.55), rng.range(1, 1.7), [0.1, 0.085, 0.075]);
    }
  },

  /** "Narrow, dark, ragged-topped. They make the treeline silhouette that says north before anything else does." */
  black_spruce: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 3, 0.012, 0.03);
    s.tube(path, [0.12, 0.085, 0.015], { sides: 4 }, rng);
    const reach = rng.range(0.75, 1.05);
    const clubbed = rng.range(0.8, 0.88);
    whorls(s, rng, path, {
      from: rng.range(0.08, 0.18),
      to: 0.96,
      count: 14,
      each: 3,
      // Thin all the way up and then a knot of cones at the top, with a bare
      // neck under it. It is the one outline here nobody else has.
      reach: (up) => (up > clubbed ? reach * 0.85 : up > clubbed - 0.12 ? reach * 0.42 : reach * (1.05 - up * 0.55)),
      style: { tint: spec.leafTint, riseLow: -0.5, riseHigh: -0.05, roll: 0.7 },
      gaps: 0.14,
    });
    s.standing('mass', along(path, 0.12), reach * 1.05, h * 0.68, rng.range(0, 3), { tint: spec.leafTint, shade: [0.65, 0.8], up: 0.2, taper: 0.35 });
    s.standing('leader', along(path, 0.85), reach * 1.15, h * 0.17, rng.range(0, 3), { tint: spec.leafTint, shade: [0.85, 1.05], whip: 0.1 });
  },

  /** "A dense fringe everywhere the rock is not." */
  alder: (s, rng, spec) => {
    const h = spec.nominalM;
    for (let k = 0; k < 6; k++) {
      const bearing = (k / 6) * Math.PI * 2 + rng.range(-0.3, 0.3);
      s.tube(stem(rng, h * rng.range(0.7, 1), 3, 0.05, rng.range(0.25, 0.5), bearing), [0.035, 0.025, 0.008], { sides: 3 }, rng);
    }
    // The clumps are half a metre in radius, so the egg stops that far short
    // of the height it was asked for.
    crown(s, rng, { middle: [0, h * 0.45, 0], reach: 1.2, half: h * 0.33, count: 22, size: [0.8, 1.25], tint: spec.leafTint, flutter: spec.quake });
  },

  /**
   * "Buttressed trunks going straight into the water, with knees breaking the
   * surface in rings around each one", and the Spanish moss: "hanging veils,
   * backlit by the fire. The single most identity-defining element of the
   * environment." The moss hangs on the tree, so it is built with it.
   */
  cypress: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 7, 0.01, 0.014).map((p, i): V3 => (i === 1 ? [p[0], 1.5, p[2]] : i === 2 ? [p[0], 3.4, p[2]] : p));
    const r = rng.range(0.98, 1.25);
    const lobes = rng.int(6, 8);
    const turn = rng.range(0, 6.28);
    s.tube(path, [r * 1.25, r * 0.62, r * 0.36, r * 0.29, r * 0.24, r * 0.17, r * 0.06], {
      sides: 12,
      flute: (bearing, t) => 1 + Math.cos(bearing * lobes + turn) * 0.24 * Math.max(0, 1 - t * 4.6),
      // A dark tidemark where the water stands in spring.
      tone: (t, bearing) => {
        const wet = Math.max(0, 1 - t * 7.5);
        const groove = 0.82 + 0.18 * Math.cos(bearing * lobes + turn) * Math.max(0, 1 - t * 4.6);
        return [groove * lerp(1, 0.5, wet), groove * lerp(1, 0.5, wet), groove * lerp(1, 0.46, wet)];
      },
    }, rng);
    // Knees.
    for (let i = 0; i < 7; i++) {
      const bearing = (i / 7) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const foot = add([0, -0.3, 0], heading(bearing), r * rng.range(1.7, 3));
      const tall = rng.range(0.55, 1.25);
      const top = add(add(foot, [0, 1, 0], tall), heading(rng.range(0, 6)), 0.06);
      s.tube([foot, top], [0.17, 0.05], { sides: 5, tone: () => [0.62, 0.6, 0.56] }, rng);
      s.limbs.push({ at: top, fork: top });
    }
    // A flat-topped crown on long level limbs.
    const limbs = 13;
    for (let i = 0; i < limbs; i++) {
      const up = i / (limbs - 1);
      const t = lerp(0.42, 0.97, up);
      const bearing = i * 2.4 + rng.range(-0.3, 0.3);
      const at = along(path, t);
      const length = lerp(3.1, 4.1, Math.sin(Math.PI * Math.min(1, 0.3 + up * 0.6))) * rng.range(0.8, 1.15);
      bough(s, rng, at, bearing, length, up, { tint: spec.leafTint, riseLow: 0.02, riseHigh: 0.2, roll: 0.62 });
      bough(s, rng, add(at, [0, 1, 0], 0.4), bearing + rng.range(0.7, 1.3), length * 0.78, up, { tint: spec.leafTint, riseLow: 0.05, riseHigh: 0.3, roll: 1 });
      if (up < 0.75) {
        // Two veils off each lower limb, and never the same length.
        for (let v = 0; v < 2; v++) {
          const drop = rng.range(1.7, 4.2);
          const from = add(at, heading(bearing + rng.range(-0.2, 0.2)), length * (0.3 + v * 0.38));
          // Grey-green, and paler than the leaves: it is not part of the tree.
          s.standing('veil', add(from, [0, -1, 0], drop - 0.1), rng.range(0.9, 1.6), drop, rng.range(0, 3), {
            tint: [2, 1.6, 1.9], shade: [0.95, 0.7], planes: 1, up: 0.1, whip: 0,
          });
        }
      }
    }
  },

  /**
   * "Grown up through the old sidings in one connected clone. Leaves that never
   * stop moving, even when there is no wind — the most animated thing in the
   * catalogue." The moving is the `quake`, in the material.
   */
  aspen: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 4, 0.02, 0.03);
    const r = rng.range(0.1, 0.13);
    s.tube(path, [r * 1.15, r * 0.9, r * 0.6, r * 0.12], {
      sides: 5,
      tone: (t) => {
        const k = lerp(0.42, 1, Math.min(1, t * 6)) * lerp(1, 0.5, Math.max(0, (t - 0.75) * 4));
        return [k, k, k];
      },
    }, rng);
    const top = along(path, 0.75);
    crown(s, rng, { middle: [top[0], h * 0.74, top[2]], reach: rng.range(1.25, 1.6), half: h * rng.range(0.24, 0.29), count: 22, size: [1.15, 1.75], tint: spec.leafTint, flutter: spec.quake });
    for (let i = 0; i < 2; i++) twig(s, along(path, rng.range(0.26, 0.44)), heading(rng.range(0, 6.28), 0.4), rng.range(0.7, 1.2), [0.2, 0.19, 0.15]);
  },

  /** "Three of them along the bend. Enormous, deeply furrowed." */
  cottonwood: (s, rng, spec) => {
    const h = spec.nominalM;
    const fork = h * 0.24;
    const trunk: V3[] = [[0, 0, 0], [0.08, fork * 0.35, 0.05], [0.12, fork, 0]];
    const r = rng.range(1, 1.3);
    s.tube(trunk, [r * 1.3, r, r * 0.95], { sides: 10, flute: (b, t) => 1 + Math.cos(b * 5 + 1) * 0.1 * (1 - t) }, rng);
    const limbs = 5;
    for (let k = 0; k < limbs; k++) {
      const bearing = (k / limbs) * Math.PI * 2 + rng.range(-0.3, 0.3);
      // One long limb, low and level: the one that reaches out over the fire.
      const low = k === 0;
      const reach = low ? h * 0.42 : h * rng.range(0.22, 0.32);
      const top = low ? h * 0.42 : h * rng.range(0.66, 0.86);
      const start = add(trunk[2] as V3, [0, -1, 0], low ? 0.5 : 0);
      const limb: V3[] = [
        start,
        add([0, lerp(start[1], top, 0.42), 0], heading(bearing), reach * 0.4),
        add([0, lerp(start[1], top, 0.78), 0], heading(bearing + rng.range(-0.2, 0.2)), reach * 0.76),
        add([0, top, 0], heading(bearing + rng.range(-0.3, 0.3)), reach),
      ];
      s.tube(limb, [r * 0.55, r * 0.38, r * 0.22, r * 0.07], { sides: 6, whip: 0.15 }, rng);
      // Every limb carries its own cloud, and between them they make one crown.
      const end = limb[3] as V3;
      crown(s, rng, { middle: [end[0] * 0.86, top + h * 0.02, end[2] * 0.86], reach: h * (low ? 0.15 : 0.19), half: h * (low ? 0.08 : 0.13), count: low ? 11 : 17, size: [2.7, 4.2], tint: spec.leafTint, flutter: spec.quake });
    }
    crown(s, rng, { middle: [0, h * 0.8, 0], reach: h * 0.2, half: h * 0.17, count: 18, size: [2.9, 4.4], tint: spec.leafTint, flutter: spec.quake });
  },

  /** "A grey-green fringe along the water, dense enough to hide the beaver and thin enough to see the river through." */
  willow: (s, rng, spec) => {
    const h = spec.nominalM;
    const wands = 14;
    for (let k = 0; k < wands; k++) {
      const bearing = k * 2.4 + rng.range(-0.3, 0.3);
      const rise = rng.range(0.7, 1.35);
      const out = heading(bearing, rise);
      const across = unit(cross([-Math.sin(bearing), 0, Math.cos(bearing)], out));
      const from = rng.range(0, 0.5);
      const reach = h * rng.range(0.62, 0.95);
      s.card({
        cell: anyBough(rng), at: [Math.cos(bearing) * from, h * rng.range(0, 0.22), Math.sin(bearing) * from], out,
        across: across[1] < 0 ? [-across[0], -across[1], -across[2]] : across,
        length: reach, width: reach * 0.8, normal: unit([out[0], 0.7, out[2]]), puff: 0.3,
        inner: 0.62, outer: rng.range(0.9, 1.12), tint: spec.leafTint, whip: 0.2, flutter: spec.quake, sag: 0.18 * reach,
      });
    }
  },

  /**
   * "Every branch on the landward side. They lean inland like they are all
   * listening to the same thing." Built leaning along +X, and planted with +X
   * pointing away from the sea.
   */
  flagged_spruce: (s, rng, spec) => {
    const h = spec.nominalM;
    const path = stem(rng, h, 5, 0.02, 0.2, rng.range(-0.12, 0.12));
    s.tube(path, [0.2, 0.15, 0.11, 0.07, 0.02], { sides: 5, tone: (t) => { const k = lerp(1.1, 0.85, t); return [k, k, k]; } }, rng);
    whorls(s, rng, path, {
      from: 0.24,
      to: 0.97,
      count: 10,
      each: 3,
      toward: { bearing: 0, spread: 1.7 },
      reach: (up) => 2.5 * (1 - up * 0.5),
      style: { tint: spec.leafTint, riseLow: 0.02, riseHigh: 0.3, roll: 0.6 },
    });
    // The seaward side is bare sticks.
    for (let i = 0; i < 5; i++) twig(s, along(path, rng.range(0.25, 0.85)), heading(Math.PI + rng.range(-0.7, 0.7), 0.15), rng.range(0.5, 1.05), SILVER);
  },

  /** "Wind-twisted, half of every tree dead and silver, half stubbornly green." */
  survivor_pine: (s, rng, spec, variant) => {
    if (variant === BOWED_PINE) {
      bowedPine(s, rng, spec);
      return;
    }
    const h = spec.nominalM;
    const live = rng.range(0, 6.28);
    const path: V3[] = [[0, 0, 0]];
    let x = 0;
    let z = 0;
    for (let j = 1; j <= 5; j++) {
      x += Math.cos(live + rng.range(-1.1, 1.1)) * h * 0.075 + rng.range(-0.18, 0.18);
      z += Math.sin(live + rng.range(-1.1, 1.1)) * h * 0.075 + rng.range(-0.18, 0.18);
      path.push([x, (h * 0.86 * j) / 5, z]);
    }
    s.tube(path, [0.24, 0.19, 0.16, 0.12, 0.08, 0.02], {
      sides: 6,
      // Bark still on the living side, bare silver on the other.
      tone: (_, b) => (Math.cos(b - live) > 0.1 ? [0.5, 0.36, 0.28] : [1.05, 1.05, 1.08]),
    }, rng);
    for (let i = 0; i < 13; i++) {
      const up = i / 12;
      bough(s, rng, along(path, lerp(0.4, 0.98, up)), live + rng.range(-1, 1), rng.range(1.15, 1.85), up, { tint: spec.leafTint, riseLow: 0, riseHigh: 0.5, roll: 0.8 });
    }
    for (let i = 0; i < 6; i++) {
      const bearing = live + Math.PI + rng.range(-1.1, 1.1);
      const at = along(path, rng.range(0.3, 0.95));
      if (i < 3) s.tube([at, add(at, heading(bearing, 0.5), rng.range(0.6, 1.1))], [0.055, 0.015], { sides: 3 }, rng);
      twig(s, at, heading(bearing, rng.range(0, 0.6)), rng.range(0.8, 1.3), SILVER);
    }
  },

  /** "Silver, twisted, sculptural. Each one is a landmark on its own." */
  dead_juniper: (s, rng, spec) => {
    const h = spec.nominalM;
    const limbs = rng.int(3, 4);
    const turn = rng.range(0, 6.28);
    const hub: V3 = [rng.range(-0.1, 0.1), h * 0.26, rng.range(-0.1, 0.1)];
    s.tube([[0, -0.1, 0], [hub[0] * 0.4, h * 0.12, hub[2] * 0.4], hub], [0.36, 0.22, 0.2], { sides: 7, flute: (b, t) => 1 + Math.cos(b * 3 + turn) * 0.28 * (1 - t * 0.6) }, rng);
    for (let k = 0; k < limbs; k++) {
      let bearing = turn + (k / limbs) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const path: V3[] = [hub];
      let at: V3 = hub;
      const reach = h * rng.range(0.2, 0.27);
      for (let j = 0; j < 3; j++) {
        // Each length turns further round than the last: a corkscrew, not a branch.
        bearing += rng.range(0.35, 1.05);
        at = add(at, heading(bearing, rng.range(0.55, 1.1)), reach);
        path.push(at);
      }
      s.tube(path, [0.14, 0.1, 0.065, 0.018], { sides: 5 }, rng);
      for (let i = 0; i < 2; i++) twig(s, along(path, rng.range(0.55, 0.95)), heading(bearing + rng.range(-1.2, 1.2), rng.range(0.2, 0.8)), rng.range(0.45, 0.75), SILVER);
    }
  },
};

/** The limbs and the trunk of whatever has been grown so far, by species and campsite. */
const grown = new Map<string, { readonly limbs: readonly Limb[]; readonly trunk: readonly Ring[] }[]>();

function shapesOf(species: SpeciesId, seed: number): readonly { readonly limbs: readonly Limb[]; readonly trunk: readonly Ring[] }[] {
  const key = `${species}/${seed}`;
  if (!grown.has(key)) for (const geometry of createSpeciesGeometries(species, seed)) geometry.dispose();
  return grown.get(key)!;
}

/** What there is to sit on in each shape of a species, in the shape's own metres. */
export const limbsOf = (species: SpeciesId, seed: number): readonly (readonly Limb[])[] => shapesOf(species, seed).map(({ limbs }) => limbs);

/** Where the middle of one's trunk is so high up it, and how far out the wood of it comes there, in the same. */
export function trunkAt(species: SpeciesId, seed: number, variant: number, high: number): Ring {
  const rings = shapesOf(species, seed)[variant]?.trunk ?? [];
  const above = Math.max(1, rings.findIndex(({ at }) => at[1] > high));
  const [a, b] = [rings[above - 1], rings[above]];
  if (!a || !b) return { at: [0, high, 0], radius: 0 };
  const t = clamp01((high - a.at[1]) / (b.at[1] - a.at[1]));
  return { at: [lerp(a.at[0], b.at[0], t), high, lerp(a.at[2], b.at[2], t)], radius: lerp(a.radius, b.radius, t) };
}

/** The shapes of one species at one campsite. */
export function createSpeciesGeometries(species: SpeciesId, seed: number): THREE.BufferGeometry[] {
  const spec = SPECIES_SPEC[species];
  const shapes: { limbs: readonly Limb[]; trunk: readonly Ring[] }[] = [];
  grown.set(`${species}/${seed}`, shapes);
  return Array.from({ length: spec.variants }, (_, variant) => {
    const surfaces = new FloraSurfaces();
    const rng = new Rng((seed ^ Math.imul(SPECIES.indexOf(species) + 1, 0x9e3779b1)) + variant * 977);
    BUILDERS[species](surfaces, rng, spec, variant);
    shapes.push({ limbs: surfaces.limbs, trunk: surfaces.trunk });
    // Bark tints are baked, so two species on one tile painter still differ.
    for (let i = 0; i < surfaces.flora.length / 3; i++) {
      if ((surfaces.flora[i * 3] as number) > 0.5) continue;
      for (let c = 0; c < 3; c++) {
        surfaces.colors[i * 3 + c] = (surfaces.colors[i * 3 + c] as number) * (spec.barkTint[c] as number);
      }
    }
    return surfaces.geometry();
  });
}
