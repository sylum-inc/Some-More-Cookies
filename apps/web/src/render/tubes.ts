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
}

/** Collects triangles, and knows which way out is. */
export class Solid {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly corners: Point[] = [];
  private readonly uvs: number[] = [];
  /** Everything that can stand between a surface and the light: middle, radius. */
  private readonly blockers: { at: Point; radius: number }[] = [];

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

  /** `from` is any point on the inside, so nobody has to count corners. */
  triangle(a: Point, b: Point, c: Point, ua: Point, ub: Point, uc: Point, from: Point): void {
    let normal = cross(sub(b, a), sub(c, a));
    if (length(normal) < 1e-12) return;
    normal = unit(normal);
    const middle: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const flip = dot(normal, sub(middle, from)) < 0;
    if (flip) normal = [-normal[0], -normal[1], -normal[2]];
    const swap = flip !== this.mirrored;
    const order: [Point, Point][] = swap ? [[a, ua], [c, uc], [b, ub]] : [[a, ua], [b, ub], [c, uc]];
    const x = this.mirrored ? -1 : 1;
    for (const [point, uv] of order) {
      this.positions.push(point[0] * x, point[1], point[2]);
      this.normals.push(normal[0] * x, normal[1], normal[2]);
      this.uvs.push(uv[0], uv[1]);
      this.corners.push(point);
    }
  }

  /** Where a texel is on the sheet. */
  uv(x: number, y: number): Point {
    return [x / this.sheet, 1 - y / this.sheet, 0];
  }

  tube({ rings, back, sides, cell, closed = false, closedAtStart = false }: Tube): void {
    const facet = (Math.PI * 2) / sides;
    // Facets are laid out from just past the underside on one side round to it
    // on the other, which puts the back in the middle of the cell.
    const first = -(Math.ceil(sides / 2) - 0.5) * facet;
    const corners = rings.map((ring, i) => {
      const along = unit(sub(rings[Math.min(i + 1, rings.length - 1)]!.at, rings[Math.max(i - 1, 0)]!.at));
      const facing = typeof back === 'function' ? back(ring.at) : back;
      const out = unit(add(facing, along, -dot(facing, along)));
      const across = unit(cross(along, out));
      return Array.from({ length: sides + 1 }, (_, k) => {
        const angle = first + k * facet;
        return add(add(ring.at, out, Math.cos(angle) * ring.deep), across, Math.sin(angle) * ring.wide);
      });
    });
    const lengths = [0];
    for (let i = 1; i < rings.length; i++) lengths.push(lengths[i - 1]! + length(sub(rings[i]!.at, rings[i - 1]!.at)));
    const total = lengths[lengths.length - 1]! || 1;
    const uv = (k: number, i: number): Point =>
      this.uv(cell.x + (k / sides) * cell.w, cell.y + (lengths[i]! / total) * cell.h);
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
   * The finished thing. `color` is light, not a colour: how much of it reaches
   * each corner past everything marked as standing in the way.
   *
   * @param own How much bigger than itself a blocker's own surface counts as.
   *   A finger does not shade the finger it is part of.
   */
  finish(shade = 0.9, own = 1.35): THREE.BufferGeometry {
    const count = this.corners.length;
    const tones = new Float32Array(count * 3);
    const x = this.mirrored ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const at = this.corners[i]!;
      const normal: Point = [this.normals[i * 3]! * x, this.normals[i * 3 + 1]!, this.normals[i * 3 + 2]!];
      let shut = 0;
      for (const { at: middle, radius } of this.blockers) {
        const to = sub(middle, at);
        const distance = length(to);
        if (distance < radius * own + 0.002) continue;
        const facing = dot(normal, to) / distance;
        if (facing > 0) shut += facing * (radius / distance) ** 2;
      }
      tones.fill(1 / (1 + shut * shade), i * 3, i * 3 + 3);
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
