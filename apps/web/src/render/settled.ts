/**
 * What each campsite's machine stands on, and what has gathered round the foot
 * of it and on the top.
 *
 * It was one cabinet, set down twelve times on the bare ground, and where the
 * two met there was a ruled line. Nothing that has stood out of doors for
 * thirty years meets the ground in a ruled line. Somebody bolted it down, or
 * put something under it to keep its feet dry, or whatever blows about there
 * has blown up against it.
 *
 * All of it is one shape cut out of one small sheet, and the sheet is a plan,
 * because what there is to see of it is seen from above. The middle of a plan
 * of what a machine stands on is under the machine, where nobody can look: so
 * that is where the top of the machine is painted.
 *
 * But what has blown up against it is the ground, and is not on the sheet. The
 * floor is up to ten times as dark by night as it is by day, and wet when it
 * rains, and white when it snows, and a heap with a colour of its own beside it
 * was a lamp. `heapedAgainst` is the shape of it, and the floor draws it.
 */

import * as THREE from 'three';
import { Rng, hashString, mixSeeds } from '@somemore/sim';
import type { MachineMark, MachineStand } from '@somemore/content';
import { blitText } from './bitmapFont.js';
import { pebbles } from './landmarkSheet.js';
import { BODY, HANDLE_AT, HOOD } from './machineShell.js';
import { blotches, fillCell, layOut, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { Solid, add, length, sub, unit, type Cell, type Point } from './tubes.js';

/** Texels across the sheet, which is square. */
export const SETTLED_SHEET = 160;
/** Texels to the metre. From where somebody stands to work it, one is a dot or a little more. */
const PER_M = 72;
/** Where the plan begins, in the machine's own frame, and how much of it there is. More of that is in front, where it is seen from. */
const PLAN = { x: -0.875, z: -0.72, w: 126, h: 110 } as const;
/** The foot of the machine, out from its middle. */
export const FOOT = { x: (BODY.width + 0.03) / 2, z: (BODY.depth + 0.03) / 2 } as const;
/** Lower than the ground is anywhere near it. */
const UNDER = -0.05;

const TAU = Math.PI * 2;
type Flat = readonly [x: number, z: number];

const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** So many places along each side of something square, from the front left corner round by the right. */
function round(x: number, z: number, each: number): Flat[] {
  const corners: readonly Flat[] = [[-x, z], [x, z], [x, -z], [-x, -z]];
  return corners.flatMap(([x0, z0], i) => {
    const [x1, z1] = corners[(i + 1) % 4]!;
    return upTo(each).map((k): Flat => [x0 + ((x1 - x0) * k) / each, z0 + ((z1 - z0) * k) / each]);
  });
}

/** How far outside the foot of it a place is. */
const off = (x: number, z: number): number => Math.hypot(Math.max(0, Math.abs(x) - FOOT.x), Math.max(0, Math.abs(z) - FOOT.z));
/** Hardly any light gets in there. */
const shaded = (x: number, z: number, dim = 0.58): number => 1 - dim * Math.exp(-((off(x, z) / 0.06) ** 1.2));

/** A crack: from here to there, and not straight. */
function wander(rng: Rng, from: Flat, to: Flat, by = 0.014, steps = 6): Flat[] {
  return upTo(steps + 1).map((i): Flat => {
    const [t, k] = [i / steps, i === 0 || i === steps ? 0 : by];
    return [from[0] + (to[0] - from[0]) * t + rng.range(-k, k), from[1] + (to[1] - from[1]) * t + rng.range(-k, k)];
  });
}

/**
 * Which of the texels on the plan have a crack in them (2), and which are beside
 * one (1). Marked once along each crack: asking every texel how far it is from
 * every one of nine of them took a quarter of a second.
 */
function cracked(lines: readonly (readonly Flat[])[]): (u: number, v: number) => number {
  const marked = new Uint8Array(PLAN.w * PLAN.h);
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i]!, line[i + 1]!];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) * PER_M * 2);
      for (const k of upTo(steps + 1)) {
        const [u, v] = [(ax + ((bx - ax) * k) / steps - PLAN.x) * PER_M, (az + ((bz - az) * k) / steps - PLAN.z) * PER_M];
        for (let y = Math.floor(v) - 1; y <= v + 1; y++) {
          for (let x = Math.floor(u) - 1; x <= u + 1; x++) {
            if (x < 0 || y < 0 || x >= PLAN.w || y >= PLAN.h) continue;
            const far = Math.hypot(x + 0.5 - u, y + 0.5 - v);
            const how = far < 0.58 ? 2 : far < 1.44 ? 1 : 0;
            if (how > marked[y * PLAN.w + x]!) marked[y * PLAN.w + x] = how;
          }
        }
      }
    }
  }
  return (u, v) => marked[v * PLAN.w + u] ?? 0;
}

/** A shape with most of its faces seen from above, and painted where they are. */
class Footing extends Solid {
  constructor(private readonly plan: Cell) {
    super(SETTLED_SHEET);
  }

  private on([x, , z]: Point, [dx, dz]: Flat = [0, 0]): Point {
    return this.uv(this.plan.x + (x + dx - PLAN.x) * PER_M, this.plan.y + (z + dz - PLAN.z) * PER_M);
  }

  /** One face of it. `from` is where on the plan it is cut out of, if that is not where it is. */
  over(a: Point, b: Point, c: Point, from: Flat = [0, 0]): void {
    this.triangle(a, b, c, this.on(a, from), this.on(b, from), this.on(c, from), [(a[0] + b[0] + c[0]) / 3, -9, (a[2] + b[2] + c[2]) / 3]);
  }

  /** From one line round it out to the next. */
  band(inner: readonly Point[], outer: readonly Point[]): void {
    inner.forEach((a, i) => {
      const k = (i + 1) % inner.length;
      this.over(a, inner[k]!, outer[k]!);
      this.over(a, outer[k]!, outer[i]!);
    });
  }

  /** Something lying, whatever shape it is. */
  flat(line: readonly Point[], from: Flat = [0, 0]): void {
    const middle = line.reduce((sum, at) => add(sum, at, 1 / line.length), [0, 0, 0] as Point);
    line.forEach((a, i) => this.over(middle, a, line[(i + 1) % line.length]!, from));
  }

  /** And the side of it, down to the ground, a strip of its own. Each face of it begins somewhere else along that. */
  side(line: readonly Point[], cell: Cell, rng: Rng, { down = UNDER, open = false }: { readonly down?: number; readonly open?: boolean } = {}): void {
    const middle = line.reduce((sum, at) => add(sum, at, 1 / line.length), [0, 0, 0] as Point);
    line.forEach((a, i) => {
      if (open && i === line.length - 1) return;
      const b = line[(i + 1) % line.length]!;
      const long = Math.min(cell.w - 1, length(sub(b, a)) * PER_M);
      const x = cell.x + 0.5 + rng.next() * (cell.w - 1 - long);
      const [top, foot] = [cell.y + 0.5, cell.y + Math.min(cell.h - 0.5, (a[1] - down) * PER_M)];
      const [c, d]: [Point, Point] = [[b[0], down, b[2]], [a[0], down, a[2]]];
      const from: Point = [middle[0], a[1], middle[2]];
      this.light = [1, 1, 0.55];
      this.triangle(a, b, c, this.uv(x, top), this.uv(x + long, top), this.uv(x + long, foot), from);
      this.light = [1, 0.55, 0.55];
      this.triangle(a, c, d, this.uv(x, top), this.uv(x + long, foot), this.uv(x, foot), from);
      this.light = [1, 1, 1];
    });
  }

  /** A stone, or a cushion of something: the second is round on top. */
  lump([x, y, z]: Point, [w, h, d]: Point, cell: Cell, rng: Rng, { sides = 6, soft = false } = {}): void {
    const turn = rng.range(0, TAU);
    const ring = (out: number, up: number): Point[] =>
      upTo(sides).map((i) => {
        const [a, k] = [turn + (i / sides) * TAU, (out * rng.range(0.86, 1.14)) / 2];
        return [x + Math.cos(a) * w * k, y + up * h * rng.range(0.9, 1.1), z + Math.sin(a) * d * k];
      });
    const rings = soft ? [ring(1, -0.2), ring(0.94, 0.5), ring(0.56, 0.92)] : [ring(1, -0.2), ring(0.74, 0.94)];
    const peak: Point = [x, y + h, z];
    const uv = (i: number, v: number): Point => this.uv(cell.x + 0.5 + (i / sides) * (cell.w - 1), cell.y + 0.5 + (1 - v) * (cell.h - 1));
    const middle: Point = [x, y, z];
    const up = soft ? [0, 0.45, 0.8] : [0, 0.68];
    rings.forEach((low, r) => {
      const high = rings[r + 1];
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides;
        this.light = r === 0 ? [0.6, 0.6, 1] : [1, 1, 1];
        if (high) {
          this.triangle(low[i]!, low[k]!, high[k]!, uv(i, up[r]!), uv(i + 1, up[r]!), uv(i + 1, up[r + 1]!), middle);
          this.light = r === 0 ? [0.6, 1, 1] : [1, 1, 1];
          this.triangle(low[i]!, high[k]!, high[i]!, uv(i, up[r]!), uv(i + 1, up[r + 1]!), uv(i, up[r + 1]!), middle);
        } else this.triangle(low[i]!, low[k]!, peak, uv(i, up[r]!), uv(i + 1, up[r]!), uv(i + 0.5, 1), middle);
      }
    });
    this.light = [1, 1, 1];
  }

  /** Something standing up against the machine, flat: four corners from the top left of it, as it is seen, and the piece of the sheet that is on it. */
  panel([a, b, c, d]: readonly [Point, Point, Point, Point], cell: Cell, from: Point = [0, 0, 0]): void {
    const [l, r, t, u] = [cell.x + 0.5, cell.x + cell.w - 0.5, cell.y + 0.5, cell.y + cell.h - 0.5];
    this.triangle(a, b, c, this.uv(l, t), this.uv(r, t), this.uv(r, u), from);
    this.triangle(a, c, d, this.uv(l, t), this.uv(r, u), this.uv(l, u), from);
  }

  /**
   * A length of timber lying along x: from there to there, and from its back to
   * its front. What is on top of it is on the plan, and under that there is no
   * second top: two faces half a millimetre apart show through one another.
   * `beside` is whether there is another right behind it, and right in front:
   * no light gets down between two of them.
   */
  timber([left, right]: Flat, [back, front]: Flat, y: number, edge: Cell, end: Cell, { lean = 0, beside = [false, false] }: { readonly lean?: number; readonly beside?: readonly [boolean, boolean] } = {}): void {
    const at = (x: number, z: number, up = y): Point => [x, up, z + lean * x];
    const xs = [left, left / 3, right / 3, right];
    for (const k of upTo(3)) {
      const [a, b, c, d] = [at(xs[k]!, back), at(xs[k + 1]!, back), at(xs[k + 1]!, front), at(xs[k]!, front)];
      this.over(a, b, c);
      this.over(a, c, d);
    }
    const inside = at((left + right) / 2, (back + front) / 2, (y + UNDER) / 2);
    const lit = (shut: boolean): [number, number, number] => (shut ? [0.24, 0.24, 0.1] : [1, 1, 1]);
    this.light = lit(beside[1]);
    this.panel([at(left, front), at(right, front), at(right, front, UNDER), at(left, front, UNDER)], edge, inside);
    this.light = lit(beside[0]);
    this.panel([at(right, back), at(left, back), at(left, back, UNDER), at(right, back, UNDER)], edge, inside);
    this.light = [1, 1, 1];
    this.panel([at(right, front), at(right, back), at(right, back, UNDER), at(right, front, UNDER)], end, inside);
    this.panel([at(left, back), at(left, front), at(left, front, UNDER), at(left, back, UNDER)], end, inside);
  }

  /** All round the foot of it, a little in front of that, so far up. */
  round(y: number, cell: Cell, sides: readonly (readonly [Flat, Flat])[]): void {
    for (const [[x0, z0], [x1, z1]] of sides) this.panel([[x0, y, z0], [x1, y, z1], [x1, UNDER, z1], [x0, UNDER, z0]], cell);
  }
}

/** The four sides of its foot, each from its left as it is seen, and a hair in front. */
const SIDES: readonly (readonly [Flat, Flat])[] = (() => {
  const [x, z] = [FOOT.x + 0.005, FOOT.z + 0.005];
  return [[[-x, z], [x, z]], [[x, z], [x, -z]], [[x, -z], [-x, -z]], [[-x, -z], [-x, z]]];
})();

type Wants = Readonly<Record<string, readonly [w: number, h: number]>>;
type Cells<W extends Wants> = Readonly<Record<keyof W, Cell>> & { readonly plan: Cell };
/** What is at a place on the plan, which is given in metres and then in texels. The number brightens it. */
type Painted = (x: number, z: number, u: number, v: number) => readonly [Ink, number];

/** One thing that there is to see of it: what it stands on, or what has happened to it since. */
interface Look<W extends Wants = Wants> {
  /** What of it is not seen from above, and how much of the sheet that is given. */
  readonly cells: W;
  /** What is round it on the plan, and what is in the middle of that, which is the top of it. */
  readonly ground?: Painted;
  readonly top?: Painted;
  /** How much light is missing right up against the machine, if that is not what it mostly is. */
  readonly dim?: number;
  /** How much of its light is gone by night, if that is not what goes from most of it. What is white by day is paper beside a floor that is black. */
  readonly dark?: number;
  readonly paint?: (put: Put, C: Cells<W>) => void;
  readonly build?: (on: Footing, C: Cells<W>) => void;
  /** And what of it is on the door, which swings. In the door's own frame. */
  readonly hang?: (on: Footing, C: Cells<W>) => void;
}

const look = <const W extends Wants>(it: Look<W>): Look => it as unknown as Look;
type Stand = (rng: Rng) => Look;

/** Square iron bolts, standing up out of something. */
function bolts(on: Footing, at: readonly Flat[], y: number, cell: Cell, size = 0.036): void {
  for (const [x, z] of at) on.slab({ at: [x, y + 0.011, z], size: [size, 0.022, size], yaw: (x * 7 + z * 11) % 0.8, top: cell, lies: true });
}

/* -------------------------------------------------------------------------- */
/* Twelve of them                                                             */
/* -------------------------------------------------------------------------- */

/** Poured long before there was a machine, and not for one: it is not in the middle of it, and what stood there first was bolted down somewhere else. */
const PAD = { left: -0.66, right: 0.61, back: -0.47, front: 0.58, top: 0.045 } as const;

const pad: Stand = (rng) => {
  const [big, fine, damp] = [blotches(rng, 15), blotches(rng, 3.2), blotches(rng, 9)];
  const crack = cracked([wander(rng, [-0.57, 0.5], [-0.4, 0.3]), wander(rng, [0.42, 0.06], [PAD.right, -0.08]), wander(rng, [-0.3, 0.3], [-0.16, PAD.front], 0.02)]);
  const stubs: readonly Flat[] = [[-0.3, 0.44], [0.14, 0.44]];
  return look({
    cells: { edge: [96, 7], iron: [6, 6] },
    ground: (x, z, u, v) => {
      let ink = mix([166, 160, 148], [124, 119, 110], 0.55 * big(u, v) + 0.45 * fine(u, v));
      const rim = Math.min(x - PAD.left, PAD.right - x, z - PAD.back, PAD.front - z);
      // Run round with an edger, which leaves a lip and a line inside it.
      if (rim < 0.02) ink = mix(ink, [186, 180, 166], 0.5);
      else if (rim < 0.036) ink = mix(ink, [92, 86, 78], 0.5);
      if (damp(u + 50, v) > 0.66 && (rim < 0.1 || x < -0.5)) ink = mix(ink, [88, 98, 62], 0.5);
      // Where the sawn off ends have run.
      const rust = Math.min(...stubs.map(([sx, sz]) => Math.hypot((x - sx) * 1.2, z - sz)));
      if (rust < 0.055) ink = mix(ink, [140, 82, 46], 0.75 * (1 - rust / 0.055) + 0.1);
      if (crack(u, v) === 2) ink = damp(u, v) > 0.5 ? [72, 48, 32] : [50, 44, 38];
      else if (crack(u, v) === 1) ink = mix(ink, [104, 98, 88], 0.45);
      return [ink, 1];
    },
    paint: (put, C) => {
      fillCell(put, C.edge, (x, y) => mix([150, 144, 132], [104, 98, 88], 0.5 * fine(x, y * 2) + 0.14 * y), () => 0.9 + rng.next() * 0.16);
      fillCell(put, C.iron, () => [88, 70, 60], () => 0.8 + rng.next() * 0.4);
      // Somebody had a stick, and it had not set.
      const [x0, y0] = [C.plan.x + Math.round((0.2 - PLAN.x) * PER_M), C.plan.y + Math.round((0.41 - PLAN.z) * PER_M)];
      for (const [drop, ink] of [[1, [190, 184, 170]], [0, [78, 72, 64]]] as const) {
        [...'1968'].forEach((digit, i) => blitText((x, y) => put(x0 + i * 7 + x + drop, y0 + [0, 1, 0, -1][i]! + y + drop, ink), 0, 0, digit));
      }
    },
    build: (on, C) => {
      const y = PAD.top;
      const inner: Flat[] = [[-0.43, 0.14], [-0.43, 0.31], [-0.3, 0.31], [0, 0.31], [0.43, 0.31], [0.43, 0], [0.43, -0.31], [0, -0.31], [-0.43, -0.31], [-0.43, -0.08]];
      const outer: Flat[] = [[PAD.left, 0.42], [PAD.left + 0.05, 0.5], [PAD.left + 0.15, PAD.front], [0, PAD.front], [PAD.right, PAD.front], [PAD.right, 0], [PAD.right, PAD.back], [0, PAD.back], [PAD.left, PAD.back], [PAD.left, -0.06]];
      const lip = outer.map(([x, z]): Point => [x - Math.sign(x) * 0.014, y, z - Math.sign(z) * 0.014]);
      const rim = outer.map(([x, z]): Point => [x, y - 0.012, z]);
      on.band(inner.map(([x, z]): Point => [x, y, z]), lip);
      on.band(lip, rim);
      on.side(rim, C.edge, rng);
      bolts(on, stubs, y - 0.006, C.iron, 0.026);
    },
  });
};

/** One under each foot of it, as they came out of the hill. */
const slates: Stand = (rng) => {
  const [grown, split, tone] = [blotches(rng, 4), blotches(rng, 6), blotches(rng, 14)];
  const four = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([sx, sz], i) => {
    const [cx, cz, turn] = [sx * 0.38, sz * 0.272, rng.range(-0.13, 0.13)];
    const [w, d] = [rng.range(0.19, 0.225), rng.range(0.165, 0.195)];
    const line = ([[-0.96, 0.9], [0.3, 1], [1, 0.72], [0.94, -0.86], [-0.2, -1], [-1, -0.6]] as const).map(([u, v]): Point => {
      const [x, z] = [u * w * rng.range(0.93, 1.05) * (i % 2 ? -1 : 1), v * d * rng.range(0.93, 1.05)];
      return [cx + x * Math.cos(turn) - z * Math.sin(turn), 0.041 + rng.range(-0.003, 0.003), cz + x * Math.sin(turn) + z * Math.cos(turn)];
    });
    return line;
  });
  const faces: readonly (readonly [Ink, Ink])[] = [[[112, 117, 124], [74, 80, 89]], [[99, 103, 110], [66, 71, 79]], [[120, 122, 124], [82, 86, 91]], [[106, 111, 119], [70, 76, 85]]];
  return look({
    cells: { edge: [96, 7], dark: [4, 4] },
    ground: (x, z, u, v) => {
      const [face, dark] = faces[(x < 0 ? 0 : 1) + (z < 0 ? 2 : 0)]!;
      // It splits in leaves, and each of them stops somewhere.
      let ink = mix(face, dark, 0.34 * tone(u, v) + 0.66 * (Math.floor(split(u * 0.5 + v * 0.25, v * 1.7 - u * 0.4) * 5) / 4));
      if (grown(u + 30, v) > 0.78) ink = mix(ink, [170, 174, 150], 0.7);
      else if (grown(u, v + 60) > 0.86) ink = mix(ink, [150, 104, 58], 0.6);
      return [ink, 1];
    },
    paint: (put, C) => {
      fillCell(put, C.edge, (x, y) => mix([98, 103, 110], [40, 44, 51], 0.5 * split(x * 0.4, y * 5) + (y % 2 ? 0.34 : 0)), () => 0.9 + rng.next() * 0.16);
      fillCell(put, C.dark, () => [9, 9, 9]);
    },
    build: (on, C) => {
      for (const line of four) {
        on.flat(line);
        on.side(line, C.edge, rng);
      }
      // And nothing under the rest of it.
      on.round(0.034, C.dark, SIDES);
    },
  });
};

/** Something flat with a straight edge where it has met the machine, and no edge to speak of where it stops. */
function crept(on: Footing, rng: Rng, [x, z]: Flat, most: number, high: (x: number, z: number) => number, each = 11): void {
  const reach = blotches(rng, 3.4);
  const near = round(x, z, each);
  const far = near.map(([px, pz], i): Flat => {
    const way = unit([Math.abs(px) > x - 0.001 ? px : px * 0.35, 0, Math.abs(pz) > z - 0.001 ? pz : pz * 0.35]);
    const out = Math.max(0.004, most * (reach(i * 1.7, 0) - 0.2) + rng.range(-0.02, 0.02));
    return [px + way[0] * out, pz + way[2] * out];
  });
  on.band(near.map(([px, pz]): Point => [px, high(px, pz), pz]), far.map(([px, pz]): Point => [px, high(px, pz), pz]));
}

/** A steel plate on the rock, with the same bolts in it as the grate has. */
const PLATE = { x: 0.505, z: 0.385, y: 0.042 } as const;
/** How near to the steel anything has grown. */
const CLEAR_M = 0.014;

const bedrock: Stand = (rng) => {
  const [big, fine, map] = [blotches(rng, 13), blotches(rng, 2.6), blotches(rng, 5)];
  const heads: readonly Flat[] = [[-0.475, 0.355], [0.475, 0.355], [0.475, -0.355], [-0.475, -0.355]];
  return look({
    cells: { edge: [84, 4], head: [6, 6] },
    ground: (x, z, u, v) => {
      if (Math.abs(x) < PLATE.x && Math.abs(z) < PLATE.z) {
        const bolt = Math.min(...heads.map(([hx, hz]) => Math.hypot(x - hx, z - hz)));
        const own = mix([104, 104, 102], [72, 70, 68], big(u, v));
        return [bolt < 0.036 ? mix([150, 152, 152], [112, 110, 106], fine(u, v)) : mix(own, [126, 72, 44], fine(u, v) > 0.62 ? 0.7 : 0.15), 1];
      }
      // More than one of them, and each has a dark line round it where it has met the next.
      const edge = Math.abs(map(u, v) - 0.5);
      if (edge < 0.035) return [[82, 84, 74], 1];
      if (map(u + 60, v + 20) > 0.84) return [mix([176, 140, 70], [140, 104, 52], fine(v, u)), 1];
      return [mix([158, 166, 142], [120, 130, 108], 0.7 * fine(v, u) + 0.3 * (map(u, v) > 0.5 ? 1 : 0)), 1];
    },
    paint: (put, C) => {
      fillCell(put, C.edge, () => [98, 82, 72], () => 0.75 + rng.next() * 0.4);
      fillCell(put, C.head, (x, y) => (x === 0 || y === 0 || x === 5 || y === 5 ? [132, 130, 126] : [206, 208, 208]), () => 0.92 + rng.next() * 0.14);
    },
    build: (on, C) => {
      const plate = round(PLATE.x, PLATE.z, 5);
      on.band(round(0.43, 0.31, 5).map(([x, z]): Point => [x, PLATE.y, z]), plate.map(([x, z]): Point => [x, PLATE.y, z]));
      on.side(plate.map(([x, z]): Point => [x, PLATE.y, z]), C.edge, rng, { down: 0.02 });
      // It has come in over the rock from all round, and it has come as far as it can.
      const high = (x: number, z: number): number => SHELF.y + 0.008 - 0.05 * Math.max(0, Math.hypot(Math.max(0, Math.abs(x) - SHELF.x), Math.max(0, Math.abs(z) - SHELF.z)));
      crept(on, rng, [PLATE.x + CLEAR_M, PLATE.z + CLEAR_M], 0.24, high);
      bolts(on, heads, PLATE.y, C.head);
    },
  });
};

/** Boards, kept up off the wet. What runs off it has been running off it for years. */
const BOARDS = { x: 0.7, back: -0.57, each: 0.165, gap: 0.009, many: 7, top: 0.045 } as const;
/** How far the stain comes out from under it, which is the same all the way round. */
const STAIN_M = 0.065;
/** What never dries: under the left foot at the back, and as far as it has got from there. */
export const PUDDLE = { x: -0.505, z: -0.17, wide: 0.15, deep: 0.25, y: BOARDS.top + 0.008 } as const;

const deck: Stand = (rng) => {
  const [grain, tone, wet] = [blotches(rng, 5), blotches(rng, 16), blotches(rng, 8)];
  const board = (z: number): number => Math.floor((z - BOARDS.back) / (BOARDS.each + BOARDS.gap));
  const ends = upTo(BOARDS.many).map((): Flat => [-BOARDS.x + rng.range(-0.02, 0.02), BOARDS.x + rng.range(-0.02, 0.02)]);
  const boards = ends.map(() => rng.next());
  return look({
    cells: { edge: [100, 7], end: [12, 7], dark: [4, 4] },
    ground: (x, z, u, v) => {
      const i = board(z);
      const k = 0.75 * grain(u * 0.22 + i * 31, v * 1.9) + 0.25 * tone(u + i * 17, v);
      let ink = mix(mix([146, 138, 124], [122, 110, 92], boards[i] ?? 0), [78, 72, 64], k);
      if (wet(u, v + 40) > 0.72) ink = mix(ink, [88, 98, 62], 0.4);
      const along = z - BOARDS.back - i * (BOARDS.each + BOARDS.gap);
      // Nailed at each end. And worn round at the edges, where there is no light between one and the next.
      if (Math.min(Math.abs(along - 0.042), Math.abs(along - 0.123)) < 0.008 && Math.abs(Math.abs(x) - 0.625) < 0.009) ink = [48, 38, 33];
      const rim = Math.min(along, BOARDS.each - along);
      if (rim < 0.012) ink = mix(ink, [34, 31, 28], 0.72);
      const stained = Math.abs(x) < FOOT.x + STAIN_M && Math.abs(z) < FOOT.z + STAIN_M;
      // Darker again at the very edge of it, where it has dried the most often.
      if (stained) ink = mix(ink, [40, 38, 37], Math.abs(x) > FOOT.x + STAIN_M - 0.014 || Math.abs(z) > FOOT.z + STAIN_M - 0.014 ? 0.82 : 0.68);
      const pool = Math.hypot((x - PUDDLE.x) / (PUDDLE.wide + 0.035), (z - PUDDLE.z) / (PUDDLE.deep + 0.035));
      if (pool < 1 + 0.12 * (wet(u, v) - 0.5)) ink = mix(ink, [30, 29, 27], 0.72);
      return [ink, 1.04];
    },
    paint: (put, C) => {
      fillCell(put, C.edge, (x, y) => mix([96, 88, 76], [42, 38, 33], 0.6 * grain(x * 0.22, y * 3) + 0.09 * y), () => 0.9 + rng.next() * 0.16);
      fillCell(put, C.end, (x, y) => mix([92, 82, 70], [44, 39, 34], (x + y * 2) % 3 === 0 ? 0.8 : 0.3), () => 0.9 + rng.next() * 0.2);
      fillCell(put, C.dark, () => [9, 9, 9]);
    },
    build: (on, C) => {
      ends.forEach((across, i) => {
        const back = BOARDS.back + i * (BOARDS.each + BOARDS.gap);
        const front = back + BOARDS.each;
        on.timber(across, [back, front], BOARDS.top + rng.range(-0.0025, 0.0025), C.edge, C.end, { beside: [i > 0, i < ends.length - 1] });
        if (i === ends.length - 1) return;
        // What is between them is dark. Only there: the ground comes up to within two centimetres of the top of them.
        const [x, y, z] = [BOARDS.x - 0.03, BOARDS.top - 0.011, front + BOARDS.gap];
        on.panel([[-x, y, front], [x, y, front], [x, y, z], [-x, y, z]], C.dark, [0, -9, 0]);
      });
    },
  });
};

/** Raked level by hand, with something round it to keep it there. */
const gravel: Stand = (rng) => {
  const each = 5;
  const line = round(0.665, 0.565, each).map(([x, z]): Flat => [x * rng.range(0.96, 1.03), z * rng.range(0.96, 1.03)]);
  const tones: readonly Ink[] = [[134, 127, 120], [112, 106, 102], [94, 89, 88], [118, 99, 86], [150, 143, 134]];
  return look({
    cells: { stone: [26, 14], pale: [26, 14] },
    ground: () => [[62, 57, 54], 1],
    paint: (put, C) => {
      const under: Put = (x, y, ink, k = 1) => {
        const [px, pz] = [PLAN.x + (x - C.plan.x + 0.5) / PER_M, PLAN.z + (y - C.plan.y + 0.5) / PER_M];
        if (off(px, pz) === 0) return;
        // The rake went the way somebody standing in front of it pulls one.
        put(x, y, ink, k * shaded(px, pz) * (Math.sin((px + 0.012 * Math.sin(pz * 9)) * (TAU / 0.062)) > 0.35 ? 0.8 : 1.06));
      };
      pebbles(under, C.plan, rng.split('bed'), tones, [62, 57, 54], 1.2, 2.3);
      const [face, pits] = [blotches(rng, 6), blotches(rng, 2.2)];
      for (const [cell, light, dark] of [[C.stone, [104, 97, 94], [58, 53, 52]], [C.pale, [142, 134, 124], [92, 84, 78]]] as const) {
        fillCell(put, cell, (x, y) => mix(light, dark, 0.5 * face(x + cell.x, y) + 0.5 * pits(x + cell.x, y)), () => 0.9 + rng.next() * 0.18);
      }
    },
    build: (on, C) => {
      const inner = round(0.43, 0.31, each).map(([x, z]): Point => [x, 0.03, z]);
      const level = line.map(([x, z]): Point => [x, 0.028 + rng.range(-0.003, 0.003), z]);
      on.band(inner, level);
      on.band(level, line.map(([x, z]): Point => [x * 1.1, UNDER, z * 1.1]));
      line.forEach(([x, z], i) => {
        const wide = rng.range(0.11, 0.17);
        on.lump([x * 1.03, 0.01, z * 1.03], [wide, rng.range(0.06, 0.1), wide * rng.range(0.7, 0.95)], i % 3 === 1 ? C.pale : C.stone, rng);
      });
    },
  });
};

/** Two lengths of what the line was laid on. */
const sleepers: Stand = (rng) => {
  const [grain, oil] = [blotches(rng, 5), blotches(rng, 12)];
  const both: readonly Flat[] = [[0.13, 0.405], [-0.405, -0.13]];
  const long = 0.7;
  return look({
    cells: { edge: [102, 8], end: [20, 8], dark: [4, 4] },
    // Black with oil to begin with.
    dark: 0.35,
    ground: (x, z, u, v) => {
      let ink = mix([104, 88, 74], [52, 44, 40], 0.7 * grain(u * 0.2, v * 1.9) + 0.3 * oil(u, v));
      const middle = both[z > 0 ? 0 : 1]!;
      const [dx, dz] = [Math.abs(Math.abs(x) - 0.57), Math.abs(z - (middle[0] + middle[1]) / 2)];
      // Where a rail was held down, and what it was held down with.
      if (dx < 0.072 && dz < 0.1) ink = mix(ink, [128, 76, 46], dx > 0.058 || dz > 0.086 ? 0.8 : 0.42);
      if (Math.abs(dx - 0.036) < 0.01 && Math.abs(dz - 0.055) < 0.012) ink = [26, 22, 20];
      return [ink, 1];
    },
    paint: (put, C) => {
      fillCell(put, C.edge, (x, y) => mix([92, 78, 66], [40, 34, 31], 0.75 * grain(x * 0.2, y * 2.4) + 0.05 * y), () => 0.88 + rng.next() * 0.2);
      fillCell(put, C.end, (x, y) => {
        const d = Math.hypot(x - 9, (y - 9) * 1.3);
        return Math.abs(x - 9 - (y - 8) * 0.5) < 0.7 ? [26, 22, 20] : mix([110, 92, 76], [56, 46, 40], d % 2.6 < 1.1 ? 0.8 : 0.2);
      }, () => 0.9 + rng.next() * 0.2);
      fillCell(put, C.dark, () => [9, 9, 9]);
    },
    build: (on, C) => {
      for (const [z0, z1] of both) {
        const [y, lean] = [0.046 + rng.range(-0.002, 0.002), rng.range(-0.02, 0.02)];
        on.timber([-long + rng.range(-0.03, 0.03), long + rng.range(-0.03, 0.03)], [z0, z1], y, C.edge, C.end, { lean });
      }
      on.round(0.04, C.dark, [SIDES[1]!, SIDES[3]!]);
    },
  });
};

/* What has blown up against it, run down it, or grown. */

interface Drift {
  /** How high it is against each side of the machine, and how far out it goes: in front, on its right, behind it and on its left. */
  readonly up: readonly [number, number, number, number];
  readonly out: readonly [number, number, number, number];
  /** How much of that is chance. */
  readonly rough?: number;
  /** How much of its height is left half the way out. */
  readonly sag?: number;
}

/** All round the foot of it: steep against the machine, and hardly anything by the time it stops. */
function drifted(rng: Rng, { up, out, rough = 0.2, sag = 0.4 }: Drift, each = 6): readonly [high: Point[], mid: Point[], low: Point[]] {
  const side = (of: Drift['up'], i: number): number => {
    const [s, f] = [Math.floor(i / each), (i % each) / each];
    const [mine, next] = [of[s]!, of[f < 0.5 ? (s + 3) % 4 : (s + 1) % 4]!];
    return mine + (next - mine) * Math.abs(f - 0.5);
  };
  const ways = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
  const line = round(FOOT.x, FOOT.z, each).map(([x, z], i) => {
    const s = Math.floor(i / each);
    const [[ax, az], [bx, bz]] = [ways[s]!, ways[i % each === 0 ? (s + 3) % 4 : s]!];
    const way = unit([ax + bx, 0, az + bz]);
    const [h, far] = [side(up, i) * (1 + rng.range(-rough, rough)), side(out, i) * (1 + rng.range(-rough, rough))];
    const at = (k: number, y: number): Point => [x + way[0] * far * k, y, z + way[2] * far * k];
    return [add([x, h, z], way, -0.004), at(0.45, h * sag), at(1, UNDER + 0.005)] as const;
  });
  return [line.map(([high]) => high), line.map(([, mid]) => mid), line.map(([, , low]) => low)];
}

/** How far up it comes, and how far out, wherever it is the ground that has. The wind is from in front of it, mostly. */
const DRIFTS: Partial<Record<MachineStand, Drift>> = {
  sand: { up: [0.034, 0.055, 0.13, 0.15], out: [0.16, 0.24, 0.36, 0.38], sag: 0.36 },
  dust: { up: [0.03, 0.08, 0.12, 0.095], out: [0.15, 0.3, 0.36, 0.34], sag: 0.34 },
  grass: { up: [0.012, 0.045, 0.06, 0.055], out: [0.06, 0.18, 0.24, 0.22] },
  crust: { up: [0.045, 0.055, 0.06, 0.065], out: [0.13, 0.18, 0.19, 0.2], rough: 0.5, sag: 0.3 },
  moss: { up: [0.014, 0.055, 0.07, 0.05], out: [0.07, 0.2, 0.24, 0.2], sag: 0.42 },
};
/** The top of the rock that the one at Loonwater is bolted to, which is a little out of the ground there. */
const SHELF = { x: 0.6, z: 0.5, y: 0.024 } as const;

/** Faces of the ground, three corners to each, in the machine's own frame, and how much light gets to every corner. */
export interface Heaped {
  readonly at: readonly Point[];
  readonly light: readonly number[];
}

/** What of the ground itself is heaped up against the foot of it. The floor draws this: see `createGroundCoverGeometry`. */
export function heapedAgainst(stands: MachineStand, seed: number): Heaped | null {
  const rng = new Rng(mixSeeds(seed, hashString('heaped')));
  const at: Point[] = [];
  const light: number[] = [];
  const band = (inner: readonly Point[], outer: readonly Point[], near: number, far: number): void =>
    inner.forEach((a, i) => {
      const k = (i + 1) % inner.length;
      at.push(a, outer[i]!, outer[k]!, a, outer[k]!, inner[k]!);
      light.push(near, far, far, near, far, near);
    });
  const drift = DRIFTS[stands];
  if (drift) {
    const [high, mid, low] = drifted(rng, drift);
    band(high, mid, 0.5, 0.92);
    band(mid, low, 0.92, 1);
  } else if (stands === 'bedrock') {
    const shelf = round(SHELF.x, SHELF.z, 5).map(([x, z]): Point => [x * rng.range(0.96, 1.05), SHELF.y + rng.range(-0.004, 0.004), z * rng.range(0.96, 1.05)]);
    band(round(0.48, 0.36, 5).map(([x, z]): Point => [x, SHELF.y, z]), shelf, 0.7, 1);
    band(shelf, shelf.map(([x, , z]): Point => [x * 1.3, UNDER, z * 1.3]), 1, 1);
  } else return null;
  return { at, light };
}

/** Nothing but the sand: see `DRIFTS`. */
const sand: Stand = () => look({ cells: {}, build: () => undefined });

const dust: Stand = (rng) => {
  const fine = blotches(rng, 3);
  return look({
    cells: { chip: [20, 10] },
    paint: (put, C) => fillCell(put, C.chip, (x, y) => mix([168, 104, 74], [104, 60, 44], 0.5 * fine(x, y) + (y > 6 ? 0.3 : 0)), () => 0.9 + rng.next() * 0.16),
    build: (on, C) => {
      for (const [x, z] of [[-0.56, 0.36], [0.6, 0.18], [0.53, -0.3]] as const) on.lump([x, 0.02, z], [rng.range(0.07, 0.12), rng.range(0.025, 0.05), rng.range(0.06, 0.09)], C.chip, rng, { sides: 5 });
    },
  });
};

/** How far down the drip tray's edge is, which is where the first of it hangs. */
const LIP = { y: 0.231, z: BODY.depth / 2 + 0.073, wide: 0.19 } as const;

const ice: Stand = (rng) => {
  const [big, clear, fine] = [blotches(rng, 9), blotches(rng, 5), blotches(rng, 2.6)];
  const crack = cracked(
    upTo(7).map(() => {
      const a = rng.range(0, TAU);
      const at: Flat = [Math.cos(a) * 0.58, Math.sin(a) * 0.47];
      return wander(rng, at, [at[0] + rng.range(-0.2, 0.2), at[1] + rng.range(-0.16, 0.16)], 0.02);
    }),
  );
  return look({
    cells: { icicle: [8, 14] },
    ground: (_x, _z, u, v) => {
      let ink = mix([206, 220, 232], [150, 174, 198], 0.6 * big(u, v) + 0.4 * fine(u, v));
      // Clear where it is thick, and what is under it is dark.
      if (clear(u, v) > 0.6) ink = mix(ink, [88, 108, 132], 0.66);
      if (crack(u, v) === 2) ink = [236, 244, 250];
      return [ink, 1.02];
    },
    paint: (put, C) => fillCell(put, C.icicle, (x, y) => mix([232, 242, 250], [136, 166, 196], x < 3 ? 0 : 0.5 + 0.03 * y), () => 0.95 + rng.next() * 0.1),
    build: (on, C) => {
      const [high, mid, low] = drifted(rng, { up: [0.026, 0.05, 0.07, 0.085], out: [0.13, 0.19, 0.2, 0.26], rough: 0.45, sag: 0.34 });
      on.band(high, mid);
      on.band(mid, low);
      for (const i of upTo(7)) {
        const [x, long, wide] = [-LIP.wide + ((i + rng.range(0.1, 0.9)) * LIP.wide * 2) / 7, rng.range(0.03, 0.1), rng.range(0.008, 0.014)];
        on.turned({ at: [x, LIP.y - long, LIP.z], profile: [[0, 0], [wide, long + 0.004]], sides: 4, cell: C.icicle, turn: rng.range(0, 1) });
      }
    },
  });
};

/** One blade is two triangles back to back, because the sheet is only painted on one side. */
function blades(on: Footing, rng: Rng, [x, z]: Flat, cell: Cell, high: number, many: number): void {
  for (const i of upTo(many)) {
    const [way, lean, tall] = [rng.range(0, TAU), rng.range(0.2, 0.6), high * rng.range(0.6, 1.1)];
    const [at, wide]: [Point, number] = [[x + rng.range(-0.045, 0.045), -0.03, z + rng.range(-0.045, 0.045)], rng.range(0.009, 0.016)];
    const across: Point = [-Math.sin(way) * wide, 0, Math.cos(way) * wide];
    const tip: Point = [at[0] + Math.cos(way) * tall * lean, at[1] + tall, at[2] + Math.sin(way) * tall * lean];
    const u = cell.x + ((i * 3) % (cell.w - 2)) + 0.5;
    const [ua, ub, uc] = [on.uv(u, cell.y + cell.h - 0.5), on.uv(u + 1.5, cell.y + cell.h - 0.5), on.uv(u + 0.7, cell.y + 0.5)];
    for (const from of [-1, 1]) on.triangle(add(at, across), add(at, across, -1), tip, ua, ub, uc, add(at, [Math.cos(way) * from, 0, Math.sin(way) * from]));
  }
}

const grass: Stand = (rng) => {
  return look({
    cells: { blade: [24, 18] },
    paint: (put, C) => fillCell(put, C.blade, (x, y) => mix(x % 6 < 3 ? [222, 202, 144] : [176, 172, 112], [122, 102, 62], y / 20), () => 0.9 + rng.next() * 0.2),
    build: (on, C) => {
      // Everywhere that nobody puts their feet, which is not in front.
      for (const [i, [x, z]] of round(FOOT.x + 0.05, FOOT.z + 0.05, 5).entries()) {
        if (z > 0.3) continue;
        blades(on, rng, [x * rng.range(0.99, 1.1), z * rng.range(0.99, 1.14)], C.blade, rng.range(0.2, 0.34) * (i > 9 ? 1.15 : 0.85), rng.int(7, 10));
      }
    },
  });
};

const crust: Stand = (rng) => {
  const [big, fine] = [blotches(rng, 9), blotches(rng, 2.4)];
  return look({
    cells: { plate: [22, 10], foot: [64, 10] },
    dim: 0.2,
    dark: 0.8,
    // White where it is new, which is up against whatever it is coming up, and thin further out.
    ground: (x, z, u, v) => [mix(mix([228, 223, 220], [184, 172, 172], Math.min(1, off(x, z) / 0.2)), [150, 138, 138], 0.55 * fine(u, v) + 0.25 * big(u, v)), 1],
    paint: (put, C) => {
      fillCell(put, C.plate, (x, y) => mix([216, 210, 208], [150, 138, 140], 0.6 * fine(x, y) + (y > 6 ? 0.3 : 0)), () => 0.94 + rng.next() * 0.1);
      // Up the metal of its foot, and hardly any of that is left to see.
      fillCell(put, C.foot, (x, y) => (big(x * 1.5, y * 2) > 0.66 ? [112, 108, 106] : mix([226, 222, 216], [188, 180, 176], fine(x, y))), () => 0.94 + rng.next() * 0.1);
    },
    build: (on, C) => {
      on.round(0.087, C.foot, SIDES);
      // As steep as what has heaped up there, and a finger over it.
      crept(on, rng, [FOOT.x + 0.006, FOOT.z + 0.006], 0.2, (x, z) => 0.058 - 0.34 * Math.min(0.1, off(x, z)) - 0.1 * Math.max(0, off(x, z) - 0.1));
      // It comes up in plates, and where there is something in the way one of them rides up over another.
      for (const [x, z, wide, deep] of [[-0.49, 0.4, 0.2, 0.13], [0.28, 0.42, 0.17, 0.11], [0.54, 0.2, 0.14, 0.19], [0.53, -0.28, 0.17, 0.17], [-0.55, -0.1, 0.15, 0.21]] as const) {
        on.lump([x * rng.range(0.96, 1.04), 0.02, z * rng.range(0.96, 1.04)], [wide, rng.range(0.016, 0.034), deep], C.plate, rng, { sides: 5 });
      }
    },
  });
};

/** How high up the side of it the moss has got by now, between one scraping and the next, from the front to the back. */
const FUZZ = [0.2, 0.26, 0.19, 0.29, 0.13, 0.12, 0.14, 0.27, 0.34, 0.28, 0.38, 0.31, 0.43, 0.37] as const;

const moss: Stand = (rng) => {
  const [big, fine] = [blotches(rng, 10), blotches(rng, 2.6)];
  return look({
    cells: { cushion: [26, 12], fuzz: [46, 30] },
    paint: (put, C) => {
      const green = (x: number, y: number): Ink => mix(mix([78, 93, 41], [46, 62, 31], fine(x, y)), [31, 42, 24], Math.max(0, big(x, y * 2) - 0.4) * 1.5);
      // Where it is going back into the ground it is as brown as that.
      fillCell(put, C.cushion, (x, y) => mix(green(x, y), y < 2 ? [98, 111, 52] : [58, 52, 30], y < 2 ? 0.3 : Math.max(0, (y - 5) / 9)), () => 0.84 + rng.next() * 0.24);
      fillCell(put, C.fuzz, (x, y) => mix(green(x + 60, y), [116, 130, 60], y < 6 ? 0.3 : 0), () => 0.8 + rng.next() * 0.28);
    },
    build: (on, C) => {
      const x = BODY.width / 2 + 0.007;
      const step = (BODY.depth - 0.04) / FUZZ.length;
      // Cut off in points, and never the same height twice, so that it is something growing and not something painted.
      FUZZ.forEach((high, i) => {
        const [z0, z1, tip] = [BODY.depth / 2 - 0.02 - i * step, BODY.depth / 2 - 0.02 - (i + 1) * step, rng.range(0.25, 0.75)];
        const [u0, u1] = [C.fuzz.x + 0.5 + i * 3.2, C.fuzz.x + 0.5 + (i + 1) * 3.2];
        const v = (y: number): number => C.fuzz.y + C.fuzz.h - 0.5 - (y - 0.06) * PER_M;
        const [next, last] = [FUZZ[i + 1] ?? 0.1, high];
        const shoulder = 0.06 + (Math.min(next, last) - 0.06) * 0.72;
        const [a, b, c, d, e]: [Point, Point, Point, Point, Point] = [[x, 0.06, z0], [x, 0.06, z1], [x, shoulder, z1], [x, high, z0 + (z1 - z0) * tip], [x, shoulder, z0]];
        const uv = ([, y]: Point, u: number): Point => on.uv(u, v(y));
        const from: Point = [0, 0.1, 0];
        on.triangle(a, b, c, uv(a, u0), uv(b, u1), uv(c, u1), from);
        on.triangle(a, c, e, uv(a, u0), uv(c, u1), uv(e, u0), from);
        on.triangle(e, c, d, uv(e, u0), uv(c, u1), uv(d, u0 + (u1 - u0) * tip), from);
      });
      // And what has come off it, and come up again where it fell.
      for (const [cx, cz, wide, long] of [[0.53, 0.2, 0.17, 0.25], [0.58, -0.06, 0.25, 0.3], [0.51, -0.24, 0.16, 0.2], [0.6, -0.32, 0.22, 0.2], [0.44, -0.43, 0.27, 0.19], [0.16, -0.42, 0.24, 0.16], [0.49, 0.35, 0.13, 0.11]] as const) {
        on.lump([cx, 0.014, cz], [wide * 1.1, rng.range(0.014, 0.024), long * 1.1], C.cushion, rng, { sides: 8, soft: true });
      }
    },
  });
};

const STANDS: Readonly<Record<MachineStand, Stand>> = { pad, slates, bedrock, deck, gravel, sleepers, sand, dust, ice, grass, crust, moss };

/* -------------------------------------------------------------------------- */
/* On the top of it, and on the side                                          */
/* -------------------------------------------------------------------------- */

/** How high the lid of it is, and how far out somebody can still see of that. */
const LID = { y: 1.07, x: 0.45, z: 0.33 } as const;
/** As thin as it can be without the two of them showing through one another. */
const THIN = 0.005;

/**
 * Something lying on the lid of it, and on the hood over the sign. It does not
 * go quite to the edge, and not to the same distance from that anywhere.
 */
function onTop(on: Footing, rng: Rng, { from = 0.004, to = 0.022 } = {}): void {
  const lie = (x: number, z: number, [cx, y, cz]: Point, each: number): void => {
    on.flat(
      round(x, z, each).map(([px, pz]): Point => [cx + px - Math.sign(px) * (Math.abs(px) > x - 0.001 ? rng.range(from, to) : 0), y, cz + pz - Math.sign(pz) * (Math.abs(pz) > z - 0.001 ? rng.range(from, to) : 0)]),
      [-cx, -cz],
    );
  };
  lie(LID.x, LID.z, [0, LID.y + THIN, 0], 9);
  lie(HOOD.width / 2, (HOOD.front - HOOD.back) / 2, [0, HOOD.y + HOOD.thick / 2 + THIN, (HOOD.front + HOOD.back) / 2], 6);
}

/** Thirty summers with nothing over it. What was paint comes off on your hand. */
const bleached = (rng: Rng): Look => {
  const [big, fine, worn] = [blotches(rng, 12), blotches(rng, 2.6), blotches(rng, 5)];
  return look({
    cells: {},
    top: (_x, _z, u, v) => {
      const ink = mix([222, 216, 200], [190, 182, 164], 0.6 * big(u, v) + 0.4 * fine(u, v));
      // Down to what was under it, in a few places.
      return [worn(u, v) > 0.84 ? mix(ink, [150, 148, 142], 0.7) : ink, 1];
    },
    build: (on) => onTop(on, rng),
  });
};

/** And what has come down on it and stayed, with the marks of whoever leaned there. */
const dusty = (rng: Rng): Look => {
  const [big, fine] = [blotches(rng, 9), blotches(rng, 2.4)];
  const hands = ([[-0.17, 0.24], [0.3, 0.2]] as const).map(([x, z]): Flat => [x + rng.range(-0.04, 0.04), z + rng.range(-0.03, 0.03)]);
  return look({
    cells: {},
    top: (x, z, u, v) => {
      const ink = mix([184, 158, 110], [152, 126, 84], 0.5 * big(u, v) + 0.5 * fine(u, v));
      // Four fingers, pulled towards whoever they belong to.
      const wiped = hands.some(([hx, hz]) => z > hz - 0.07 && z < hz + 0.1 && Math.abs(x - hx) < 0.05 && Math.floor((x - hx + 0.05) / 0.014) % 2 === 0);
      return [wiped ? [96, 92, 84] : ink, 1];
    },
    build: (on) => onTop(on, rng, { from: 0.01, to: 0.05 }),
  });
};

/** Where the panel is on the right of it, how high, and how far it stands open. */
export const SERVICE = { back: -0.25, front: 0.03, low: 0.13, high: 0.43, open: 1.75 } as const;
/** As many as there is room for, and then whoever it is will have to find another panel. */
export const TALLY_MOST = 40;
/** How many were on it before anybody who is playing came: as many as the machine's own number of runs says, and every one of those is somebody's count since the last time it was wiped. */
export const runsMarked = (lifetimeRuns: number): number => 11 + (lifetimeRuns % 13);

/** Strokes in fives, in something that does not come off. */
const tally = (rng: Rng, strokes: number): Look => {
  const [dirt, fine] = [blotches(rng, 7), blotches(rng, 2.4)];
  const many = Math.min(TALLY_MOST, strokes);
  return look({
    cells: { inside: [40, 42], bay: [40, 42], back: [8, 8] },
    paint: (put, { inside, bay, back }) => {
      fillCell(put, inside, (x, y) => {
        if (x === 0 || y === 0 || x === inside.w - 1 || y === inside.h - 1) return [126, 128, 112];
        // It was never painted on that side, only primed, and the dust has come in at the bottom.
        return mix(mix([206, 200, 178], [184, 176, 152], fine(x, y)), [176, 148, 102], Math.max(0, (y - 27) / 16) + (dirt(x, y) > 0.76 ? 0.35 : 0));
      }, () => 0.96 + rng.next() * 0.07);
      const ink: Ink = [46, 42, 46];
      const line = ([x0, y0]: Flat, [x1, y1]: Flat): void => {
        const long = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (const k of upTo(long + 1)) for (const w of [0, 1]) put(inside.x + Math.round(x0 + ((x1 - x0) * k) / long) + w, inside.y + Math.round(y0 + ((y1 - y0) * k) / long), ink);
      };
      // Two fives to a row, and four rows of that.
      for (const i of upTo(many)) {
        const [five, of] = [Math.floor(i / 5), i % 5];
        const [x0, y0] = [3 + (five % 2) * 18, 3 + Math.floor(five / 2) * 9];
        if (of === 4) line([x0 - 1, y0 + 6], [x0 + 14, y0]);
        else {
          const [x, lean] = [x0 + of * 4, rng.int(-1, 1)];
          line([x, y0 + rng.int(-1, 0)], [x + (lean > 0 ? 1 : 0), y0 + 6]);
        }
      }
      // What it was the door of.
      fillCell(put, bay, (x, y) => {
        if (x < 2 || y < 2 || x > bay.w - 3 || y > bay.h - 3) return [92, 92, 84];
        const strip = y > 8 && y < 16 && x > 6 && x < 34;
        if (strip) return x % 5 < 3 ? [196, 178, 120] : [70, 52, 40];
        // Six wires that go down from it, and the same number of colours.
        const wire = Math.round(6 + Math.sin(y * 0.16 + Math.floor(x / 5)) * 1.2 + Math.floor(x / 5) * 4.6) - x;
        if (y >= 16 && y < 36 && (wire === 0 || wire === 1) && x < 34) return [[140, 50, 40], [60, 78, 110], [168, 140, 60], [70, 100, 70], [120, 112, 100], [96, 60, 90]][Math.floor(x / 5) % 6] as unknown as Ink;
        return mix([38, 36, 34], [150, 126, 86], Math.max(0, (y - 31) / 12));
      }, () => 0.9 + rng.next() * 0.16);
      fillCell(put, back, () => [122, 132, 114], () => 0.94 + rng.next() * 0.1);
    },
    build: (on, { inside, bay, back }) => {
      const { back: z0, front: z1, low, high, open } = SERVICE;
      const x = BODY.width / 2 + THIN;
      on.panel([[x, high, z1], [x, high, z0], [x, low, z0], [x, low, z1]], bay);
      // Hung at the back, so that whoever opens it is looking at the inside of the door as well.
      const wide = z1 - z0;
      const far: Flat = [x + 0.004 + Math.sin(open) * wide, z0 + Math.cos(open) * wide];
      const near: Flat = [x + 0.004, z0];
      const out: Point = [Math.sin(open + Math.PI / 2), 0, Math.cos(open + Math.PI / 2)];
      const leaf = (by: number): [Point, Point, Point, Point] => [
        [near[0] - out[0] * by, high, near[1] - out[2] * by],
        [far[0] - out[0] * by, high, far[1] - out[2] * by],
        [far[0] - out[0] * by, low, far[1] - out[2] * by],
        [near[0] - out[0] * by, low, near[1] - out[2] * by],
      ];
      const [a, b, c, d] = leaf(0);
      const [e, f, g, h] = leaf(-0.008);
      on.panel([a, b, c, d], inside, [x + 0.1, 0.2, -2]);
      on.panel([f, e, h, g], back, [x + 0.1, 0.2, 2]);
      on.panel([b, f, g, c], back, [0, 0.2, far[1]]);
      on.panel([e, f, b, a], back, [x, 0, z0]);
    },
  });
};

/** A railwayman's spare, as long as a finger, and how it is tied to the handle: low down, where nobody takes hold of that. */
export const FUSE = { long: 0.088, thick: 0.0125, at: [HANDLE_AT[0], HANDLE_AT[1] - 0.052, HANDLE_AT[2] + 0.019 + 0.0125] } as const;

const fuse = (rng: Rng): Look =>
  look({
    cells: { china: [10, 8], brass: [8, 6], copper: [12, 6] },
    paint: (put, { china, brass, copper }) => {
      fillCell(put, china, () => [234, 232, 222], () => 0.95 + rng.next() * 0.08);
      fillCell(put, brass, (_x, y) => (y < 2 ? [188, 158, 92] : [140, 112, 60]), () => 0.92 + rng.next() * 0.14);
      fillCell(put, copper, (x, y) => ((y + Math.floor(x / 6)) % 3 === 0 ? [84, 48, 34] : [146, 86, 54]), () => 0.92 + rng.next() * 0.14);
    },
    hang: (on, { china, brass, copper }) => {
      const [x, y, z] = FUSE.at;
      const [end, half] = [0.017, FUSE.long / 2];
      for (const up of [-1, 1]) {
        const [from, to] = [up * half, up * (half - end)].sort((a, b) => a - b) as [number, number];
        on.turned({ at: [x, y, z], profile: [[0, from], [FUSE.thick, from], [FUSE.thick, to], [0, to]], sides: 7, cell: brass });
      }
      on.turned({ at: [x, y, z], profile: [[FUSE.thick * 0.84, end - half], [FUSE.thick * 0.84, half - end]], sides: 7, cell: china });
      // Round the two of them, more times than it needed, and what was over has been left on.
      const bar = [HANDLE_AT[0] - 0.0155, HANDLE_AT[0] + 0.0155, HANDLE_AT[2] - 0.0055] as const;
      const way: Flat[] = [[bar[0], bar[2]], [bar[0], z - 0.002], [x - 0.0105, z + 0.0095], [x, z + 0.0145], [x + 0.0105, z + 0.0095], [bar[1], z - 0.002], [bar[1], bar[2]]];
      const [low, high] = [y - 0.0075, y + 0.0075];
      for (const i of upTo(way.length)) {
        const [[ax, az], [bx, bz]] = [way[i]!, way[(i + 1) % way.length]!];
        on.panel([[ax, high, az], [bx, high, bz], [bx, low, bz], [ax, low, az]], copper, [HANDLE_AT[0], y, HANDLE_AT[2] + 0.015]);
      }
      const over: Point = [bar[0] - 0.024, y - 0.036, z + 0.006];
      on.panel([[bar[0], y - 0.002, z], [bar[0] + 0.006, y - 0.006, z + 0.002], [over[0] + 0.006, over[1], over[2]], over], copper, [bar[0], y, 0]);
    },
  });

/** Each of them, if it is one that is done here and not in the paint or in water. */
const MARKS: Partial<Record<MachineMark, (rng: Rng, strokes: number) => Look>> = { bleached, dusty, tally, fuse };

/** What one machine stands on and has on it: a sheet, and a shape in the machine's own frame. */
export interface Settled {
  readonly paint: Uint8Array;
  /** None, where there is nothing but the ground: see `heapedAgainst`. */
  readonly geometry: THREE.BufferGeometry | null;
  /** What is on the door, in the door's own frame, if anything is. */
  readonly hung: THREE.BufferGeometry | null;
  /** How much of its light is gone by night. The floor round it loses more than that. */
  readonly dark: number;
}

/** All of it, for one machine. `strokes` is for the one that somebody is counting on. */
export function settle(stands: MachineStand, shows: readonly MachineMark[], serial: string, strokes = 0): Settled {
  const rng = new Rng(`${serial}-settled`);
  const under = STANDS[stands](rng.split('under'));
  const all = [under, ...shows.flatMap((mark) => MARKS[mark]?.(rng.split(mark), strokes) ?? [])];
  const wants: Wants = Object.assign({ plan: [PLAN.w, PLAN.h] }, ...all.map(({ cells }) => cells));
  const C = layOut(SETTLED_SHEET, wants) as Cells<Wants>;
  const top = all.find((one) => one.top)?.top;
  const grain = rng.split('grain');
  const paint = paintSheet(SETTLED_SHEET, (put) => {
    for (const v of upTo(PLAN.h)) {
      for (const u of upTo(PLAN.w)) {
        const [x, z] = [PLAN.x + (u + 0.5) / PER_M, PLAN.z + (v + 0.5) / PER_M];
        const lid = off(x, z) === 0 ? top : undefined;
        const found = (lid ?? under.ground)?.(x, z, u, v);
        if (found) put(C.plan.x + u, C.plan.y + v, found[0], found[1] * (0.95 + grain.next() * 0.1) * (lid ? 1 : shaded(x, z, under.dim)));
      }
    }
    for (const one of all) one.paint?.(put, C);
  });
  const made = (part: 'build' | 'hang'): THREE.BufferGeometry | null => {
    const on = new Footing(C.plan);
    for (const one of all) one[part]?.(on, C);
    return on.empty ? null : on.finish(0);
  };
  return { paint, geometry: made('build'), hung: made('hang'), dark: under.dark ?? 0.6 };
}

/**
 * The water of the puddle, which is not in the sheet: water is a mirror. It
 * lies flat in a frame of its own, at `PUDDLE`, and wants `aBed` like the rest
 * of the water there is (`createWaterMaterial`).
 */
export function puddleOf(serial: string): THREE.BufferGeometry {
  const rng = new Rng(`${serial}-puddle`);
  const edge = blotches(rng, 1.7);
  const many = 15;
  const position = [0, 0, 0];
  for (const i of upTo(many)) {
    const way = (i / many) * TAU;
    const out = 0.74 + 0.4 * edge(6 + 5 * Math.cos(way), 6 + 5 * Math.sin(way));
    position.push(Math.cos(way) * PUDDLE.wide * out, 0, Math.sin(way) * PUDDLE.deep * out);
  }
  const geometry = new THREE.BufferGeometry();
  const corners = position.length / 3;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(upTo(corners).flatMap(() => [0, 1, 0]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(corners * 2), 2));
  // As deep as a coin is thick, and nothing at all at the edge.
  geometry.setAttribute('aBed', new THREE.Float32BufferAttribute(upTo(corners).map((i) => (i === 0 ? 0.03 : 0.004)), 1));
  geometry.setIndex(upTo(many).flatMap((i) => [0, 1 + ((i + 1) % many), 1 + i]));
  return geometry;
}

/** How high the top of it is in front, which is where anything that comes off the machine lands. */
export const landsOn = (stands: MachineStand | undefined): number => (stands === 'deck' ? BOARDS.top : stands === 'pad' ? PAD.top : 0) + 0.008;

export const settledTexture = (paint: Uint8Array): THREE.DataTexture => sheetTexture(paint, SETTLED_SHEET);

/** What does not glow, for a material that has to be asked. */
let none: THREE.DataTexture | null = null;
export const noGlow = (): THREE.DataTexture => (none ??= sheetTexture(new Uint8Array([0, 0, 0, 255]), 1));
