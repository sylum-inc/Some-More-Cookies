/**
 * Solids made by running a ring along a line.
 *
 * Fingers, forearms, sticks, posts, rope and rails are all the same thing: a
 * cross-section that changes size as it goes from one place to another. Given
 * the places and the sizes, this makes the faces, lays them across a cell of a
 * painted sheet, works out how much light reaches each corner past everything
 * else in the same object, and gets the winding right.
 */

import * as THREE from 'three';

export type Point = readonly [x: number, y: number, z: number];

export interface Ring {
  readonly at: Point;
  /** Half its size across, and half its size from the underside to the back. */
  readonly wide: number;
  readonly deep: number;
  /** Which part of something that bends it goes with. */
  readonly joint?: number;
}

/** A rectangle of a sheet, in texels, from its top left. */
export interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Which way is out: the same way all along, or worked out where it is asked. */
export type Back = Point | ((at: Point) => Point);

export const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: Point, b: Point): Point => add(a, b, -1);
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Point): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Point): Point => {
  const k = length(a) || 1;
  return [a[0] / k, a[1] / k, a[2] / k];
};
export const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export interface Tube {
  readonly rings: readonly Ring[];
  /** The side the middle of the cell goes on. One facet is centred on it. */
  readonly back: Back;
  readonly sides: number;
  readonly cell: Cell;
  /** Whether each end is shut. */
  readonly closed?: boolean;
  readonly closedAtStart?: boolean;
  /** How far down the cell each ring comes, 0 to 1. By how far along it is, if this does not say. */
  readonly down?: readonly number[] | undefined;
}

/** A box, by its middle and its size. Turned, then tipped away, then leaned. */
export interface Slab {
  readonly at: Point;
  readonly size: Point;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly roll?: number;
  /** What its top and underside, its front and back, and its two ends are cut from. */
  readonly top: Cell;
  readonly side?: Cell;
  readonly end?: Cell;
  /** Its back, if that is not its front again. Reads the right way round from behind. */
  readonly back?: Cell;
  /** It lies on something, and so there is nothing to be seen of its underside. */
  readonly lies?: boolean;
}

/** Something made on a lathe, standing up. */
export interface Turned {
  readonly at: Point;
  /**
   * Its outline as [radius, height]: up the outside, over, and down the inside
   * if it has one. Shut wherever it starts or ends on the middle.
   */
  readonly profile: readonly (readonly [radius: number, height: number])[];
  readonly sides: number;
  readonly cell: Cell;
  /** Painted as seen from above, rather than wrapped round it. */
  readonly flat?: boolean;
  readonly turn?: number;
}

/** Collects triangles, and knows which way out is. */
export class Solid {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  protected readonly corners: Point[] = [];
  private readonly uvs: number[] = [];
  /** Everything that can stand between a surface and the light: middle, radius. */
  private readonly blockers: { at: Point; radius: number }[] = [];
  private readonly tints: Point[] = [];
  /** What the sheet is multiplied by on whatever is added from here on. */
  tint: Point = [1, 1, 1];
  /** And how much of that there is at each of the next three corners. */
  protected light: Point = [1, 1, 1];

  /**
   * @param sheet The size of the square sheet its cells are on, in texels.
   * @param mirrored Whether x is written as "to the right of whoever is
   *   holding this". The scene's own x runs to their left, so every point is
   *   mirrored on the way out and the winding goes the other way round.
   */
  constructor(
    private readonly sheet: number,
    private readonly mirrored = false,
  ) {}

  /** Whether nothing has been made of it. */
  get empty(): boolean {
    return this.corners.length === 0;
  }

  /** `from` is any point on the inside, so nobody has to count corners. */
  triangle(a: Point, b: Point, c: Point, ua: Point, ub: Point, uc: Point, from: Point): void {
    let normal = cross(sub(b, a), sub(c, a));
    if (length(normal) < 1e-12) return;
    normal = unit(normal);
    const middle: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const flip = dot(normal, sub(middle, from)) < 0;
    if (flip) normal = [-normal[0], -normal[1], -normal[2]];
    const swap = flip !== this.mirrored;
    const [la, lb, lc] = this.light;
    const order: [Point, Point, number][] = swap ? [[a, ua, la], [c, uc, lc], [b, ub, lb]] : [[a, ua, la], [b, ub, lb], [c, uc, lc]];
    const x = this.mirrored ? -1 : 1;
    for (const [point, uv, light] of order) {
      this.positions.push(point[0] * x, point[1], point[2]);
      this.normals.push(normal[0] * x, normal[1], normal[2]);
      this.uvs.push(uv[0], uv[1]);
      this.corners.push(point);
      this.tints.push(light === 1 ? this.tint : [this.tint[0] * light, this.tint[1] * light, this.tint[2] * light]);
    }
  }

  /** Told of every corner a ring of a tube has, for whoever minds which ring it was. */
  protected placed(_corner: Point, _ring: Ring): void {}

  /** Where a texel is on the sheet. */
  uv(x: number, y: number): Point {
    return [x / this.sheet, 1 - y / this.sheet, 0];
  }

  tube({ rings, back, sides, cell, closed = false, closedAtStart = false, down }: Tube): void {
    const facet = (Math.PI * 2) / sides;
    // Facets are laid out from just past the underside on one side round to it
    // on the other, which puts the back in the middle of the cell.
    const first = -(Math.ceil(sides / 2) - 0.5) * facet;
    const corners = rings.map((ring, i) => {
      const along = unit(sub(rings[Math.min(i + 1, rings.length - 1)]!.at, rings[Math.max(i - 1, 0)]!.at));
      const facing = typeof back === 'function' ? back(ring.at) : back;
      const out = unit(add(facing, along, -dot(facing, along)));
      const across = unit(cross(along, out));
      this.placed(ring.at, ring);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const angle = first + k * facet;
        const corner = add(add(ring.at, out, Math.cos(angle) * ring.deep), across, Math.sin(angle) * ring.wide);
        this.placed(corner, ring);
        return corner;
      });
    });
    const lengths = [0];
    for (let i = 1; i < rings.length; i++) lengths.push(lengths[i - 1]! + length(sub(rings[i]!.at, rings[i - 1]!.at)));
    const total = lengths[lengths.length - 1]! || 1;
    const uv = (k: number, i: number): Point =>
      this.uv(cell.x + (k / sides) * cell.w, cell.y + (down?.[i] ?? lengths[i]! / total) * cell.h);
    for (let i = 0; i + 1 < rings.length; i++) {
      const from = between(rings[i]!.at, rings[i + 1]!.at, 0.5);
      for (let k = 0; k < sides; k++) {
        const a = corners[i]![k]!;
        const b = corners[i]![k + 1]!;
        const c = corners[i + 1]![k + 1]!;
        const d = corners[i + 1]![k]!;
        this.triangle(a, b, c, uv(k, i), uv(k + 1, i), uv(k + 1, i + 1), from);
        this.triangle(a, c, d, uv(k, i), uv(k + 1, i + 1), uv(k, i + 1), from);
      }
    }
    const shut = (end: number, inside: number): void => {
      for (let k = 0; k < sides; k++) {
        this.triangle(
          corners[end]![k]!, corners[end]![k + 1]!, rings[end]!.at,
          uv(k, end), uv(k + 1, end), uv(k + 0.5, end),
          rings[inside]!.at,
        );
      }
    };
    if (closed) shut(rings.length - 1, Math.max(0, rings.length - 2));
    if (closedAtStart) shut(0, Math.min(1, rings.length - 1));
  }

  slab({ at, size: [w, h, d], yaw = 0, pitch = 0, roll = 0, top, side = top, end = side, back, lies = false }: Slab): void {
    const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
    const [cx, sx] = [Math.cos(pitch), Math.sin(pitch)];
    const [cz, sz] = [Math.cos(roll), Math.sin(roll)];
    const corner = (i: number, j: number, k: number): Point => {
      const x0 = (i * w) / 2;
      const y0 = (j * h) / 2;
      const z0 = (k * d) / 2;
      const x1 = x0 * cz - y0 * sz;
      const y1 = x0 * sz + y0 * cz;
      const y2 = y1 * cx - z0 * sx;
      const z2 = y1 * sx + z0 * cx;
      return [at[0] + x1 * cy + z2 * sy, at[1] + y2, at[2] - x1 * sy + z2 * cy];
    };
    const face = (cell: Cell, a: Point, b: Point, c: Point, e: Point): void => {
      // Half a texel in, so nothing samples the cell next door.
      const l = cell.x + 0.5;
      const r = cell.x + cell.w - 0.5;
      const t = cell.y + 0.5;
      const u = cell.y + cell.h - 0.5;
      this.triangle(a, b, c, this.uv(l, t), this.uv(r, t), this.uv(r, u), at);
      this.triangle(a, c, e, this.uv(l, t), this.uv(r, u), this.uv(l, u), at);
    };
    for (const j of lies ? [1] : [1, -1]) face(top, corner(-1, j, -1), corner(1, j, -1), corner(1, j, 1), corner(-1, j, 1));
    face(side, corner(-1, 1, 1), corner(1, 1, 1), corner(1, -1, 1), corner(-1, -1, 1));
    if (back) face(back, corner(1, 1, -1), corner(-1, 1, -1), corner(-1, -1, -1), corner(1, -1, -1));
    else face(side, corner(-1, 1, -1), corner(1, 1, -1), corner(1, -1, -1), corner(-1, -1, -1));
    for (const i of [1, -1]) face(end, corner(i, 1, -1), corner(i, 1, 1), corner(i, -1, 1), corner(i, -1, -1));
  }

  turned({ at, profile, sides, cell, flat = false, turn = 0 }: Turned): void {
    const widest = Math.max(...profile.map(([radius]) => radius));
    const runs = [0];
    for (let i = 1; i < profile.length; i++) {
      const [r0, h0] = profile[i - 1]!;
      const [r1, h1] = profile[i]!;
      runs.push(runs[i - 1]! + Math.hypot(r1 - r0, h1 - h0));
    }
    const total = runs[runs.length - 1]! || 1;
    const corner = (i: number, k: number): Point => {
      const [radius, height] = profile[i]!;
      const angle = turn + (k / sides) * Math.PI * 2;
      return [at[0] + Math.sin(angle) * radius, at[1] + height, at[2] + Math.cos(angle) * radius];
    };
    const uv = (i: number, k: number): Point => {
      if (!flat) return this.uv(cell.x + (k / sides) * cell.w, cell.y + cell.h - (runs[i]! / total) * cell.h);
      const angle = turn + (k / sides) * Math.PI * 2;
      const out = (profile[i]![0] / widest) * 0.49;
      return this.uv(cell.x + cell.w * (0.5 + Math.sin(angle) * out), cell.y + cell.h * (0.5 + Math.cos(angle) * out));
    };
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, h0] = profile[i]!;
      const [r1, h1] = profile[i + 1]!;
      const run = Math.hypot(r1 - r0, h1 - h0) || 1;
      for (let k = 0; k < sides; k++) {
        const angle = turn + ((k + 0.5) / sides) * Math.PI * 2;
        // Which side of the outline is out is the way it is drawn, because the
        // inside of a bowl faces the middle.
        const out = (h1 - h0) / run;
        const up = (r0 - r1) / run;
        const mid = (r0 + r1) / 2;
        const from: Point = [
          at[0] + Math.sin(angle) * (mid - out),
          at[1] + (h0 + h1) / 2 - up,
          at[2] + Math.cos(angle) * (mid - out),
        ];
        const a = corner(i, k);
        const b = corner(i, k + 1);
        const c = corner(i + 1, k + 1);
        const e = corner(i + 1, k);
        this.triangle(a, b, c, uv(i, k), uv(i, k + 1), uv(i + 1, k + 1), from);
        this.triangle(a, c, e, uv(i, k), uv(i + 1, k + 1), uv(i + 1, k), from);
      }
    }
  }

  /** A sphere of something that stands in the light without being drawn here. */
  blocker(at: Point, radius: number): void {
    this.blockers.push({ at, radius });
  }

  /** Marks a tube as something that stands in the light. */
  block(rings: readonly Ring[]): void {
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i]!;
      this.blocker(ring.at, (ring.wide + ring.deep) / 2);
      const next = rings[i + 1];
      if (next) this.blocker(between(ring.at, next.at, 0.5), (ring.wide + ring.deep + next.wide + next.deep) / 4);
    }
  }

  /**
   * The finished thing. `color` is light, and a colour only where a tint was
   * asked for: how much reaches each corner past everything marked as standing
   * in the way.
   *
   * @param own How much bigger than itself a blocker's own surface counts as.
   *   A finger does not shade the finger it is part of.
   */
  finish(shade = 0.9, own = 1.35): THREE.BufferGeometry {
    const count = this.corners.length;
    const tones = new Float32Array(count * 3);
    const flip = this.mirrored ? -1 : 1;
    // Every corner against everything in its light is a hundred thousand of
    // these for one person, so there is nothing in here that makes anything.
    const spheres = Float64Array.from(this.blockers.flatMap(({ at: [x, y, z], radius }) => [x, y, z, radius]));
    for (let i = 0; i < count; i++) {
      const [x, y, z] = this.corners[i]!;
      const nx = this.normals[i * 3]! * flip;
      const ny = this.normals[i * 3 + 1]!;
      const nz = this.normals[i * 3 + 2]!;
      let shut = 0;
      for (let k = 0; k < spheres.length; k += 4) {
        const dx = spheres[k]! - x;
        const dy = spheres[k + 1]! - y;
        const dz = spheres[k + 2]! - z;
        const facing = nx * dx + ny * dy + nz * dz;
        if (facing <= 0) continue;
        const radius = spheres[k + 3]!;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (distance < radius * own + 0.002) continue;
        shut += (facing * radius * radius) / (distance * distance * distance);
      }
      const light = 1 / (1 + shut * shade);
      const tint = this.tints[i]!;
      for (let c = 0; c < 3; c++) tones[i * 3 + c] = tint[c]! * light;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
