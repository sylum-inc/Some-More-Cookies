/**
 * What the animals are put together from.
 *
 * An animal is one skin over a few joints. Every ring of every tube goes with
 * one of them, so a back bends and a leg folds without coming apart, and there
 * is one mesh to it however many pieces it was made in. The bending is done
 * here and not by the graphics card, because a skinned mesh is another shader
 * to get ready before the first picture, and three animals a dozen times a
 * second are nothing.
 *
 * Made standing at nothing, in metres, with its nose along +X and +Z on its
 * right hand.
 */

import type { Rng } from '@somemore/sim';
import type { Ink, Put as Dab } from './sheet.js';
import { Solid, add, cross, dot, length, sub, unit, type Cell, type Point, type Ring } from './tubes.js';

export type Size = readonly [wide: number, deep: number];

export interface Joint {
  readonly name: string;
  readonly parent: number;
  readonly at: Point;
}

export interface Eye {
  readonly at: Point;
  /** Which way it looks. */
  readonly out: Point;
  readonly joint: number;
  readonly wide: number;
}

/** A leg in two parts, which can be told where to put its foot. */
export interface Leg {
  readonly hip: number;
  readonly knee: number;
  readonly hipAt: Point;
  readonly kneeAt: Point;
  readonly footAt: Point;
}

/** One ring of a skin. */
export interface Hoop {
  readonly at: Point;
  readonly size: Size;
  readonly joint?: string;
  /** How far down its cell, 0 to 1. All of them say, or none. */
  readonly down?: number;
}

/** An animal as it was made, before it has moved. */
export interface Hide {
  readonly joints: readonly Joint[];
  /** Which joint has which name. */
  readonly named: Readonly<Record<string, number>>;
  readonly eyes: readonly Eye[];
  readonly legs: readonly Leg[];
  readonly position: Float32Array;
  readonly uv: Float32Array;
  readonly color: Float32Array;
  /** Which joint each corner goes with. */
  readonly goesWith: Uint8Array;
}

/** A corner of something flat, and where on its cell it is, 0 to 1 each way. */
export type LeafCorner = readonly [at: Point, across: number, down: number];

/** A place on a line drawn through these. */
export function onLine(line: readonly (readonly [x: number, y: number])[], x: number): number {
  let i = 1;
  while (i < line.length - 1 && x > line[i]![0]) i++;
  const [a, b] = [line[i - 1]!, line[i]!];
  const t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  return a[1] + (b[1] - a[1]) * t;
}

export class Body extends Solid {
  readonly joints: Joint[] = [{ name: 'root', parent: -1, at: [0, 0, 0] }];
  readonly eyes: Eye[] = [];
  readonly legs: Leg[] = [];
  private readonly joins = new Map<Point, number>();
  private on = 0;

  constructor(private readonly page: { readonly w: number; readonly h: number }) {
    super(page.w);
  }

  override uv(x: number, y: number): Point {
    return [x / this.page.w, 1 - y / this.page.h, 0];
  }

  protected override placed(corner: Point, ring: Ring): void {
    this.joins.set(corner, ring.joint ?? this.on);
  }

  override triangle(a: Point, b: Point, c: Point, ua: Point, ub: Point, uc: Point, from: Point): void {
    for (const corner of [a, b, c]) if (!this.joins.has(corner)) this.joins.set(corner, this.on);
    super.triangle(a, b, c, ua, ub, uc, from);
  }

  /** How many corners there are of it so far. */
  get made(): number {
    return this.corners.length;
  }

  find(name: string): number {
    const at = this.joints.findIndex((joint) => joint.name === name);
    if (at < 0) throw new Error(`no joint called ${name}`);
    return at;
  }

  /** Where the first of them is, which everything else hangs from. */
  stand(at: Point): void {
    this.joints[0] = { name: 'root', parent: -1, at };
  }

  joint(name: string, at: Point, parent = 'root'): number {
    this.joints.push({ name, parent: this.find(parent), at });
    return this.joints.length - 1;
  }

  /** Whatever `build` adds goes with this joint, unless a ring of it says otherwise. */
  of(name: string, build: () => void): void {
    const before = this.on;
    this.on = this.find(name);
    build();
    this.on = before;
  }

  /** Paints whatever `build` adds this much darker, paler or redder. */
  tinted(tint: Point, build: () => void): void {
    const before = this.tint;
    this.tint = [before[0] * tint[0], before[1] * tint[1], before[2] * tint[2]];
    build();
    this.tint = before;
  }

  /**
   * A tube along its middle line, with the middle of its cell along its upper
   * side: the back of a neck as well as of a back, and the front of a leg.
   */
  skin(hoops: readonly Hoop[], cell: Cell, { sides = 6, closed = true, closedAtStart = true, back, shades = false }: SkinOptions = {}): void {
    const rings = hoops.map(({ at, size: [wide, deep], joint }) => ({ at, wide, deep, joint: joint === undefined ? this.on : this.find(joint) }));
    const backs = new Map<Point, Point>();
    // A tail goes the other way from a back, and its upper side is still its upper side.
    const whole = sub(rings[rings.length - 1]!.at, rings[0]!.at);
    const way = whole[0] < 0 && -whole[0] > Math.abs(whole[1]) ? -1 : 1;
    rings.forEach((ring, i) => {
      const along = sub(rings[Math.min(i + 1, rings.length - 1)]!.at, rings[Math.max(i - 1, 0)]!.at);
      backs.set(ring.at, unit([-along[1] * way, along[0] * way, 0]));
    });
    this.tube({
      rings,
      back: back ?? ((at) => backs.get(at)!),
      sides,
      // A little way in, or whatever shuts the end of it is cut from the cell next door.
      cell: { x: cell.x + 0.3, y: cell.y + 0.3, w: cell.w - 0.6, h: cell.h - 0.6 },
      closed,
      closedAtStart,
      down: hoops[0]!.down === undefined ? undefined : hoops.map(({ down }) => down!),
    });
    if (shades) this.block(rings);
  }

  /**
   * Something with no thickness to it, an ear or a wing, and both sides of it.
   * `cell` goes on whichever side faces `up`.
   */
  leaf(corners: readonly LeafCorner[], cell: Cell, { under = cell, up = [0, 1, 0] }: { under?: Cell | null; up?: Point } = {}): void {
    const on = (of: Cell, [, u, v]: LeafCorner): Point => this.uv(of.x + 0.5 + u * (of.w - 1), of.y + 0.5 + v * (of.h - 1));
    for (let i = 1; i + 1 < corners.length; i++) {
      const [a, b, c] = [corners[0]!, corners[i]!, corners[i + 1]!];
      const face = cross(sub(b[0], a[0]), sub(c[0], a[0]));
      if (length(face) < 1e-12) continue;
      const out = dot(face, up) < 0 ? unit([-face[0], -face[1], -face[2]]) : unit(face);
      const middle = add(add(a[0], b[0]), c[0]).map((n) => n / 3) as unknown as Point;
      this.triangle(a[0], b[0], c[0], on(cell, a), on(cell, b), on(cell, c), add(middle, out, -1));
      if (under) this.triangle(a[0], b[0], c[0], on(under, a), on(under, b), on(under, c), add(middle, out, 1));
    }
  }

  /** An eye: a dark bead by day, and by night where the light comes back from. */
  eye(at: Point, out: Point, wide: number, cell: Cell): void {
    const face = unit(out);
    const side = unit(cross([0, 1, 0], face));
    const over = cross(face, side);
    const k = wide / 2;
    const corner = (u: number, v: number): Point => add(add(at, side, u * k), over, v * k);
    this.leaf([[corner(0, 1), 0, 0], [corner(1, 0), 1, 0], [corner(0, -1), 1, 1], [corner(-1, 0), 0, 1]], cell, { under: null, up: face });
    this.eyes.push({ at: add(at, face, wide * 0.4), out: face, joint: this.on, wide });
  }

  /** A leg hung from `parent`: gives it two joints, `name` and `name` with a 2 after it. */
  leg(name: string, hipAt: Point, kneeAt: Point, footAt: Point, parent = 'root'): void {
    const hip = this.joint(name, hipAt, parent);
    const knee = this.joint(`${name}2`, kneeAt, name);
    this.legs.push({ hip, knee, hipAt, kneeAt, footAt });
  }

  hide(shade = 0.55): Hide {
    const geometry = this.finish(shade, 1.6);
    const read = (name: string): Float32Array => Float32Array.from(geometry.getAttribute(name).array);
    const [position, uv, color] = [read('position'), read('uv'), read('color')];
    geometry.dispose();
    return {
      joints: this.joints,
      named: Object.fromEntries(this.joints.map(({ name }, i) => [name, i])),
      eyes: this.eyes,
      legs: this.legs,
      position,
      uv,
      color,
      goesWith: Uint8Array.from(this.corners, (corner) => this.joins.get(corner) ?? 0),
    };
  }
}

export interface SkinOptions {
  readonly sides?: number;
  readonly closed?: boolean;
  readonly closedAtStart?: boolean;
  readonly back?: Point;
  /** Whether it stands in the light of the rest of the animal. */
  readonly shades?: boolean;
}

/** Where an animal has been put: how far along, up and across, turned how far, and how big against how it was made. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

const HERE: Placed = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };

/** What one is doing, which is all that its pose is worked out from. */
export interface Doing {
  /** Seconds, held to as often as it is posed. */
  readonly time: number;
  /** Its own, 0 to 1, so that no two of them fidget together. */
  readonly own: number;
  /** Metres a second. */
  readonly speed: number;
  /** How many strides, hops or wingbeats it has done. */
  readonly beat: number;
  /** 0 on the ground or on whatever it is sitting on, 1 in the air. */
  readonly aloft: number;
  /** 0 on its way somewhere, 1 settled. */
  readonly rest: number;
  /** Which way it is looking against the way it is facing: round to its left, and up. */
  readonly look: readonly [yaw: number, pitch: number];
  readonly alarm: number;
  readonly interest: number;
  /** How steeply it is going up or down, radians. */
  readonly slope: number;
  /** How far it is leaning into a turn, radians, over to its right. */
  readonly lean: number;
  /** How far down its nose is to something on the ground, 0 to 1. */
  readonly nose?: number;
  /** What it has in its mouth. */
  readonly carries?: string | null;
}

export type Cells = Readonly<Record<string, Cell>>;

/** One kind of animal. */
export interface AnimalModel {
  /** What it wants painting, in texels. All of it goes in one block of the sheet. */
  readonly wants: Readonly<Record<string, readonly [w: number, h: number]>>;
  /** Nose to tail, metres. */
  readonly longM: number;
  /** What colour the light comes back out of its eyes, or nothing if it does not. */
  readonly shine: Ink | null;
  /** What colour all of it goes under an ultraviolet light, if it does. */
  readonly fluoresces?: Ink;
  paint(put: Dab, cells: Cells, rng: Rng): void;
  /** One of them. `which` counts them, where there are several and they are not all alike. */
  build(body: Body, cells: Cells, which: number): void;
  /** Strides, hops or wingbeats a second, going at this speed. */
  beats(speed: number, aloft: number): number;
  pose(pose: Pose, doing: Doing): void;
}

/** A number between -1 and 1 that is held for `every` seconds or so and then is another. */
export function glance(time: number, own: number, every: number, salt = 0): number {
  const at = time / every + own * 17;
  const which = Math.floor(at);
  // Now and then it does not bother.
  const n = Math.sin(which * 127.1 + own * 311.7 + salt * 74.7) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
}

/** Where a foot is against where it would be standing: back along the ground, then up and forward again. */
export function footfall(beat: number, duty: number, stride: number, lift: number): readonly [number, number] {
  const c = beat - Math.floor(beat);
  if (c < duty) return [stride * (0.5 - c / duty), 0];
  const u = (c - duty) / (1 - duty);
  return [stride * (u * u * (3 - 2 * u) - 0.5), lift * Math.sin(Math.PI * u)];
}

/** How an animal is holding itself: every joint's turn, how far it has shifted, and how big it is. */
export class Pose {
  /** About +X, +Y and +Z in turn, radians, applied roll first and yaw last. */
  readonly turn: Float32Array;
  readonly move: Float32Array;
  readonly size: Float32Array;
  /** Three rows of four to a joint. */
  protected readonly frames: Float32Array;

  constructor(readonly hide: Hide) {
    const count = hide.joints.length;
    this.turn = new Float32Array(count * 3);
    this.move = new Float32Array(count * 3);
    this.size = new Float32Array(count).fill(1);
    this.frames = new Float32Array(count * 12);
  }

  clear(): void {
    this.turn.fill(0);
    this.move.fill(0);
    this.size.fill(1);
  }

  /** Turns a joint: over to its right, to its left, and up at the front. */
  bend(joint: number, roll: number, yaw: number, pitch: number): void {
    this.turn[joint * 3] = roll;
    this.turn[joint * 3 + 1] = yaw;
    this.turn[joint * 3 + 2] = pitch;
  }

  shift(joint: number, x: number, y: number, z: number): void {
    this.move[joint * 3] = x;
    this.move[joint * 3 + 1] = y;
    this.move[joint * 3 + 2] = z;
  }

  /** Works out where a joint has got to. Its parent's has to have been. */
  settle(j: number): void {
    const { at, parent } = this.hide.joints[j]!;
    const { turn, move, frames } = this;
    const s = this.size[j]!;
    const [ca, sa] = [Math.cos(turn[j * 3]!), Math.sin(turn[j * 3]!)];
    const [cb, sb] = [Math.cos(turn[j * 3 + 1]!), Math.sin(turn[j * 3 + 1]!)];
    const [cc, sc] = [Math.cos(turn[j * 3 + 2]!), Math.sin(turn[j * 3 + 2]!)];
    const [m00, m01, m02] = [cb * cc * s, (sb * sa - cb * sc * ca) * s, (cb * sc * sa + sb * ca) * s];
    const [m10, m11, m12] = [sc * s, cc * ca * s, -cc * sa * s];
    const [m20, m21, m22] = [-sb * cc * s, (sb * sc * ca + cb * sa) * s, (cb * ca - sb * sc * sa) * s];
    const tx = at[0] + move[j * 3]! - (m00 * at[0] + m01 * at[1] + m02 * at[2]);
    const ty = at[1] + move[j * 3 + 1]! - (m10 * at[0] + m11 * at[1] + m12 * at[2]);
    const tz = at[2] + move[j * 3 + 2]! - (m20 * at[0] + m21 * at[1] + m22 * at[2]);
    const o = j * 12;
    if (parent < 0) {
      frames.set([m00, m01, m02, tx, m10, m11, m12, ty, m20, m21, m22, tz], o);
      return;
    }
    const p = parent * 12;
    for (let row = 0; row < 12; row += 4) {
      const [a, b, c, d] = [frames[p + row]!, frames[p + row + 1]!, frames[p + row + 2]!, frames[p + row + 3]!];
      frames[o + row] = a * m00 + b * m10 + c * m20;
      frames[o + row + 1] = a * m01 + b * m11 + c * m21;
      frames[o + row + 2] = a * m02 + b * m12 + c * m22;
      frames[o + row + 3] = a * tx + b * ty + c * tz + d;
    }
  }

  /**
   * Bends a leg so that its foot is `[x, y]` along and up from where the animal
   * is standing. What it hangs from has to have been settled.
   */
  reach(leg: Leg, x: number, y: number): void {
    const p = this.hide.joints[leg.hip]!.parent * 12;
    const f = this.frames;
    const from = [x - f[p + 3]!, y - f[p + 7]!, leg.footAt[2] - f[p + 11]!] as const;
    // Back into the frame of what it hangs from.
    const back = (column: number): number => f[p + column]! * from[0] + f[p + 4 + column]! * from[1] + f[p + 8 + column]! * from[2];
    const [lx, ly] = [back(0), back(1)];
    const [hx, hy] = leg.hipAt;
    const thigh: readonly [number, number] = [leg.kneeAt[0] - hx, leg.kneeAt[1] - hy];
    const shin: readonly [number, number] = [leg.footAt[0] - leg.kneeAt[0], leg.footAt[1] - leg.kneeAt[1]];
    const [l1, l2] = [Math.hypot(...thigh), Math.hypot(...shin)];
    const fold = Math.sign((leg.footAt[0] - hx) * thigh[1] - (leg.footAt[1] - hy) * thigh[0]) || 1;
    let [dx, dy] = [lx - hx, ly - hy];
    const far = Math.hypot(dx, dy) || 1e-6;
    const near = Math.max(Math.abs(l1 - l2) * 1.02, Math.min((l1 + l2) * 0.999, far));
    dx *= near / far;
    dy *= near / far;
    const open = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + near * near - l2 * l2) / (2 * l1 * near))));
    const thighTo = Math.atan2(dy, dx) + fold * open;
    const hipTurn = thighTo - Math.atan2(thigh[1], thigh[0]);
    const shinTo = Math.atan2(dy - Math.sin(thighTo) * l1, dx - Math.cos(thighTo) * l1);
    this.turn[leg.hip * 3 + 2] = hipTurn;
    this.turn[leg.knee * 3 + 2] = shinTo - Math.atan2(shin[1], shin[0]) - hipTurn;
  }

  settleAll(): void {
    for (let j = 0; j < this.hide.joints.length; j++) this.settle(j);
  }

  /** Where a place that goes with this joint has got to. */
  at(joint: number, [x, y, z]: Point): Point {
    const m = joint * 12;
    const f = this.frames;
    return [
      f[m]! * x + f[m + 1]! * y + f[m + 2]! * z + f[m + 3]!,
      f[m + 4]! * x + f[m + 5]! * y + f[m + 6]! * z + f[m + 7]!,
      f[m + 8]! * x + f[m + 9]! * y + f[m + 10]! * z + f[m + 11]!,
    ];
  }

  /** Writes every corner where it has got to, starting at corner `from` of `out`. */
  write(out: Float32Array, from = 0, { x, y, z, yaw, scale }: Placed = HERE): void {
    const { position, goesWith } = this.hide;
    const { frames } = this;
    const [cos, sin] = [Math.cos(yaw) * scale, Math.sin(yaw) * scale];
    for (let i = 0, o = from * 3; i < goesWith.length; i++, o += 3) {
      const m = goesWith[i]! * 12;
      const [px, py, pz] = [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
      const qx = frames[m]! * px + frames[m + 1]! * py + frames[m + 2]! * pz + frames[m + 3]!;
      const qy = frames[m + 4]! * px + frames[m + 5]! * py + frames[m + 6]! * pz + frames[m + 7]!;
      const qz = frames[m + 8]! * px + frames[m + 9]! * py + frames[m + 10]! * pz + frames[m + 11]!;
      out[o] = x + qx * cos + qz * sin;
      out[o + 1] = y + qy * scale;
      out[o + 2] = z - qx * sin + qz * cos;
    }
  }

  /** Where an eye has got to, and which way it is looking now. */
  look({ at, out, joint }: Eye, { x, y, z, yaw, scale }: Placed = HERE): { at: Point; out: Point } {
    const m = joint * 12;
    const { frames } = this;
    const row = (r: number, p: Point, k: number): number => frames[m + r]! * p[0] + frames[m + r + 1]! * p[1] + frames[m + r + 2]! * p[2] + frames[m + r + 3]! * k;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const place = (p: Point, k: number): Point => {
      const [qx, qy, qz] = [row(0, p, k), row(4, p, k), row(8, p, k)];
      return [qx * cos + qz * sin, qy, qz * cos - qx * sin];
    };
    const [px, py, pz] = place(at, 1);
    return { at: [x + px * scale, y + py * scale, z + pz * scale], out: unit(place(out, 0)) };
  }
}
