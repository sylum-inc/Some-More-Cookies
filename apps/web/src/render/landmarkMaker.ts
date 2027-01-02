/**
 * The few shapes everything at a campsite is put together from.
 *
 * A landmark is made in its own frame, in metres: its front is at nothing and
 * faces +Z, and +X is to the right of whoever is looking at it. It knows the
 * ground under it, where the water is and which way people came in, because a
 * line of stakes that stops at the edge of a model is not a line of stakes.
 */

import * as THREE from 'three';
import type { FuelGrade, Heap, Indoors, Rng } from '@somemore/sim';
import type { Lay, Under } from './laid.js';
import { CELLS, DRYSTONE, LANDMARK_SHEET } from './landmarkSheet.js';
import { Solid, add, between, cross, dot, length, sub, unit, type Cell, type Point } from './tubes.js';

export type Flat = readonly [x: number, z: number];

/** Where one is being built. All of it in the landmark's own frame. */
export interface Spot {
  /** How high the ground is, from the ground at its front. */
  ground(x: number, z: number): number;
  /** And as it was before any of it was dug out, where any was. */
  level?(x: number, z: number): number;
  /** How high the water lies, the same way, and how far it is to the other bank. */
  readonly water: number;
  readonly wideM: number;
  /** And how wide it is when there is most in it. Nothing that stands in a creek or goes over it has moved since the last evening. */
  readonly widestM: number;
  /** So far out from the fire along the way in, and so far to the right of it. */
  trail(out: number, aside: number): Flat;
  /** How far this is off the way in. */
  offTheWay(x: number, z: number): number;
  /** This far back from the edge of the water, and this far along it from here, away from the way in. */
  shore(back: number, along: number): Flat;
  /** Where the machine is, for what stands over it. */
  readonly machine?: Flat;
  /** Which way north is. */
  readonly north: Flat;
  /** The other holes the steam comes out of. */
  readonly vents: readonly Flat[];
  readonly rng: Rng;
  /** The sea is over it tonight. */
  readonly covered?: boolean;
  /** How high the water is tonight, 0 to 1. */
  readonly tonight: number;
  /** Whether that was here on an evening before this one, and has left something of itself: what only ever happens once. */
  left?(secretId: string): boolean;
  /** Only where it stands and what is in the way of what, and nothing to look at. */
  readonly planOnly?: boolean;
}

export interface Round {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** In the way, and things grow on it all the same. */
  readonly grown?: true;
  /** Nothing grows there, not even what is low. */
  readonly bare?: true;
}

/** Still water somebody has collected. */
export interface Pool {
  readonly at: Point;
  readonly wide: number;
  readonly deep: number;
}

/** Something to stand on, from one end of its middle to the other. See `Deck` in the simulation. */
export interface Tread {
  readonly from: Point;
  readonly to: Point;
  readonly wide: number;
  readonly round?: number;
  readonly boards?: true;
  readonly creaks?: true;
}

/** Somewhere in it with a roof over it and walls round it, to come in out of the rain: the middle of its floor and which way is across it, how wide and how deep it is and how high it goes. */
export interface Room {
  readonly at: Flat;
  readonly across: Flat;
  readonly wide: number;
  readonly deep: number;
  readonly top: number;
  readonly of: Indoors['of'];
}

/** A part of it that moves: what it is hung from, and the axis it goes round. */
export interface Moving {
  readonly made: Made;
  readonly at: Point;
  readonly yaw: number;
}

/** What goes round on top of a windmill, and how far up: what turns to the wind, the wheel on the front of that, and the rod that goes up and down with it. */
export interface Mill {
  readonly at: Point;
  readonly head: Made;
  readonly wheel: Made;
  readonly rod: Made;
}

const UP: Point = [0, 1, 0];
const C = CELLS;

interface PostOptions {
  high: number;
  /** Half of it across. */
  thick?: number;
  cell?: Cell;
  end?: Cell;
  sides?: number;
  /** How far its top is from over its foot. */
  lean?: Flat;
  /** How much thinner it is at the top. */
  taper?: number;
  sink?: number;
  /** Stands on this rather than on the ground. */
  from?: number;
}

/** A worn side goes this far round to either hand, and its cell shows the whole of it: rough stone at the edges, so there is no join. */
const WORN_ROUND = 1.8;

interface RockOptions {
  cell?: Cell;
  top?: Cell;
  sides?: number;
  /** Flat on top, and thin. */
  flat?: boolean;
  /** Level along the top of it, whatever the rest of it is like. */
  level?: boolean;
  /** Something heaped rather than something hard: no sides to it at all. */
  heap?: boolean;
  /** What it is worn to on the side facing +Z, and how high that goes, 0 to 1. */
  worn?: { readonly cell: Cell; readonly up: number };
  sink?: number;
  /** Its foot is here rather than on the ground. */
  from?: number;
  lean?: Flat;
  turn?: number;
}

export interface Perch {
  readonly at: Point;
  readonly faces?: Point;
  readonly wet: boolean;
}

/**
 * Somewhere that there is something to find, and how it is looked at.
 *
 * It is made as a picture is, for somebody in front of it: +X to their right,
 * +Y up, and +Z out of it and at them. So wherever it is, under a table or at
 * the bottom of a hole, what it is made of is the same way round to whoever
 * makes it.
 */
export interface Find {
  /** What is found there. */
  readonly id: string;
  readonly lies: THREE.Matrix4;
  /** What they look at, where their eyes are while they do, and where their feet are, unless that is on another of them. */
  readonly at: Point;
  readonly eye?: Point;
  readonly stand?: Flat;
  /** Where on it their eyes begin, if it is taller than a look at it is. */
  readonly first?: Point;
  /** And the ladder up to it, if that is where it is. */
  readonly rungs?: Rungs<Point>;
  /** How much of it there is to see, metres. */
  readonly wide: number;
  readonly high: number;
  /** From how far off it is to be had, metres, where that is further than it is for most of them: whoever has gone up to what it is on, and been told about that, is to have it in front of them. */
  readonly reach?: number;
}

/** A ladder, as far up it as anybody goes: where their feet are on the lowest rung and on the highest, how many that is, and how far in front of each that has them, metres. */
export interface Rungs<At> {
  readonly low: At;
  readonly top: At;
  readonly many: number;
  readonly off: number;
}

/** Where something on another of them is looked at from, when it is nowhere near that one's own front. */
export interface Lookout {
  readonly id: string;
  readonly eye: Point;
  readonly stand: Flat;
}

/** A stone that has been made, for whatever is to go on it or under it. */
export interface Lump {
  /** The middle of its top. */
  readonly peak: Point;
  /** How high the top of it is there. */
  top(x: number, z: number): number;
  /** How far forward the side of it comes, so far across and so high up. */
  front(x: number, y: number): number;
}

/** Which way the front of something is, and which way is up it. */
interface Lies {
  readonly faces?: Point;
  readonly up?: Point;
}

/** How big a dot is on anything that has to have its picture in pieces, which is about what one is on the ground. */
const DOT_M = 0.036;
/** And how big it may be before it does. */
const COARSE_M = 0.05;

/** Somewhere for wood to be: what it lies in, which is turned as somebody would come for it, and what it lies on in there. */
export interface WoodPlace {
  readonly lies: THREE.Matrix4;
  readonly ground: Under['ground'];
  readonly solid: NonNullable<Under['solid']>;
}

/** Wood that is kept somewhere, or in the next best place if there is something there already; and how it lies, if not anyhow. */
export interface KeptWood {
  readonly places: readonly WoodPlace[];
  readonly lay?: Lay;
  /** No weather gets to it. */
  readonly roofed: boolean;
  /** There is a cord round it, until somebody takes the first of it. */
  readonly corded: boolean;
}

/** How it is turned from the way the landmark is; and how far up off the ground, if it is on something level, or whether it is afloat where there is water. */
interface KeptHow {
  readonly turned?: number;
  readonly up?: number;
  readonly afloat?: boolean;
  readonly roofed?: boolean;
  readonly corded?: boolean;
}

/** What a heap of the floor is a heap of. */
export type DriftOf = 'ground' | 'blown' | 'snow';

export class Made extends Solid {
  /** What you walk into. */
  readonly stops: Round[] = [];
  readonly pools: Pool[] = [];
  /** Lines too thin to have sides, as pairs of ends. */
  readonly wires: Point[] = [];
  /** Where steam comes out, and how much. */
  readonly steam: { at: Point; much: number; vent: boolean }[] = [];
  /** Where a lantern would go, if there was one. */
  hook: Point | null = null;
  /** Where somebody has left a radio on: its feet, and its front to +Z. */
  radioLies: THREE.Matrix4 | null = null;
  /** What you can stand on. */
  readonly treads: Tread[] = [];
  readonly rooms: Room[] = [];
  /** What the floor is, in heaps. Not painted: it is drawn with the floor, and is the same stuff at every hour and in any weather. */
  readonly drifts: { readonly heap: Heap; readonly of: DriftOf; readonly grown: boolean }[] = [];
  /** Where nothing else of any size grows or lies, although nothing stops you walking there. */
  readonly clears: Round[] = [];
  /** Where an animal would sit. */
  readonly perches: Perch[] = [];
  /** The way up on to it for something on four legs, if there is one: from the ground to where that goes. */
  readonly wayUp: Point[] = [];
  /** What there is to find on it, and where anything is that was left behind when it was. */
  readonly finds: Find[] = [];
  readonly kept: { readonly id: string; readonly lies: THREE.Matrix4 }[] = [];
  /** And where somebody stands for what there is to find on another of them. */
  readonly lookouts: Lookout[] = [];
  /** The firewood that is kept by it, by the id of what there is of each. What it looks like is in `woods.ts`. */
  readonly woods = new Map<string, KeptWood>();
  /** What lies flat on the ground: as good as the ground, to whatever is put down there. It is over it here and there, where the ground dips. */
  private readonly laidFlat: (readonly [Point, Point, Point])[] = [];
  /** Round the widest of every rock. */
  private readonly rocks: (readonly Flat[])[] = [];
  /** A gate on its hinges. */
  swings: Moving | null = null;
  /** And a windmill's wheel. */
  mill: Mill | null = null;
  /** How high up it somebody looks who has come to look at it, metres, if it is a good deal taller than they are. */
  lookedUpAt: number | null = null;
  /** How high the water once came, by this: and then it is so on everything else that was standing there. */
  highWater: number | null = null;
  /** What of it is in under a roof, where no weather gets to it. It is drawn by itself. */
  inside: Made | null = null;
  /** What of it is thinner than a dot from a little way off. That is drawn by itself as well, and only from near by: the line down the middle of each is there from anywhere. */
  bars: Made | null = null;
  private into: Made | null = null;
  private reaches: ((at: Point) => number) | null = null;
  /** How many corners of it there are without what can be taken away, which is built last. All of them, if nothing can. */
  left = Infinity;
  private frame: THREE.Matrix4 | null = null;

  constructor(
    readonly spot: Spot,
    sheet = LANDMARK_SHEET,
  ) {
    super(sheet);
  }

  /** Builds something turned `yaw` and standing at `[x, z]`, `up` off the ground there. */
  within([x, z]: Flat, yaw: number, build: () => void, { up = 0, pitch = 0, roll = 0 } = {}): void {
    const before = this.frame;
    const own = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, this.ground(x, z) + up, z);
    this.frame = before ? before.clone().multiply(own) : own;
    build();
    this.frame = before;
  }

  /** What goes round on top of a windmill, this high up. */
  turns(at: Point, head: Made, wheel: Made, rod: Made): void {
    this.mill = { at: this.out(at), head, wheel, rod };
  }

  /** The last of it, and what is not there while somebody has it in their hands. */
  lent(build: () => void): void {
    this.left = this.corners.length;
    build();
  }

  /** Something indoors. */
  sheltered(build: () => void): void {
    this.into = this.inside ??= new Made(this.spot);
    build();
    this.into = null;
  }

  /** A bar from one place to another, half as thick as that, and the line that it is from any way off. */
  bar(a: Point, b: Point, thick: number, cell: Cell = C.iron, sides = 4): void {
    this.into = this.bars ??= new Made(this.spot);
    this.pole(a, b, thick, thick, cell, sides);
    this.into = null;
    this.wire(a, b);
  }

  /** Out of the frame something is being built in. */
  private out(p: Point): Point {
    if (!this.frame) return p;
    const { x, y, z } = new THREE.Vector3(...p).applyMatrix4(this.frame);
    return [x, y, z];
  }

  private flat(x: number, z: number): Flat {
    const [ox, , oz] = this.out([x, 0, z]);
    return [ox, oz];
  }

  override triangle(a: Point, b: Point, c: Point, ua: Point, ub: Point, uc: Point, from: Point): void {
    if (this.spot.planOnly) return;
    const into = this.into ?? this;
    into.tint = this.tint;
    if (this.reaches) into.light = [this.reaches(a), this.reaches(b), this.reaches(c)];
    super.triangle.call(into, this.out(a), this.out(b), this.out(c), ua, ub, uc, this.out(from));
  }

  /** Something that light only gets so far into: how much of it there is at each place in the frame this is being built in, 0..1. */
  lit(reaches: (at: Point) => number, build: () => void): void {
    this.reaches = reaches;
    build();
    this.reaches = null;
    for (const each of [this, this.inside, this.bars]) if (each) each.light = [1, 1, 1];
  }

  /** How high the ground is here. */
  ground(x: number, z: number): number {
    return this.spot.ground(...this.flat(x, z)) - (this.frame?.elements[13] ?? 0);
  }

  /** This far off the ground here. */
  on(x: number, z: number, up = 0): Point {
    return [x, this.ground(x, z) + up, z];
  }

  stop(x: number, z: number, radius: number, { grown = false } = {}): void {
    const [ox, oz] = this.flat(x, z);
    this.stops.push({ x: ox, z: oz, radius, ...(grown ? { grown: true as const } : {}) });
  }

  /**
   * Some of the floor, heaped up: as it lies, or with the wind's ripples on it,
   * or the snow there is left on it, whose first row is its edge.
   * It is walked on like the rest of the floor, and if it has been there long
   * enough to be `grown` then what grows round here grows on it as well. Its
   * edges want to be a little way down in the ground, and not in a straight line.
   */
  drift(rows: Heap, { of = 'ground', grown = false }: { of?: DriftOf; grown?: boolean } = {}): void {
    this.drifts.push({ heap: rows.map((row) => row.map((p) => this.out(p))), of, grown });
  }

  clear(x: number, z: number, radius: number, trodden?: 'trodden'): void {
    const [ox, oz] = this.flat(x, z);
    this.clears.push({ x: ox, z: oz, radius, ...(trodden ? { bare: true } : {}) });
  }

  pool(at: Point, wide: number, deep = wide): void {
    this.pools.push({ at: this.out(at), wide, deep });
  }

  /**
   * Somewhere an animal would sit, facing one way or the other along `faces` if
   * it has no choice about it. `wet` is one that is in the water, at the top of it.
   */
  perch(at: Point, { faces, wet = false }: { faces?: Point; wet?: boolean } = {}): void {
    this.perches.push({ at: this.out(at), wet, ...(faces ? { faces: sub(this.out(add(at, faces)), this.out(at)) } : {}) });
  }

  /** And how it would get up on it, if it is not one that could fly. */
  goesUp(from: Point, ...on: readonly Point[]): void {
    this.wayUp.push(...[from, ...on].map((at) => this.out(at)));
  }

  private lies(at: Point, { faces = [0, 0, 1], up = [0, 1, 0] }: Lies): THREE.Matrix4 {
    const out = unit(faces);
    const over = unit(sub(up, [out[0] * dot(up, out), out[1] * dot(up, out), out[2] * dot(up, out)]));
    const own = new THREE.Matrix4().makeBasis(new THREE.Vector3(...cross(over, out)), new THREE.Vector3(...over), new THREE.Vector3(...out)).setPosition(...at);
    return this.frame ? this.frame.clone().multiply(own) : own;
  }

  /**
   * Something to find, here: what it is made of is in `found/`. Looked at
   * from `eye`, by somebody whose feet are at `stand`, where no tree is; or from
   * wherever another landmark says that it is (`lookout`). If that is the top of
   * something tall, their eyes begin at `first` and go up it. If it is at the top
   * of a ladder they climb that, from where they stand.
   */
  find(id: string, at: Point, { eye, stand, first, rungs, wide, high, reach, ...lies }: Lies & { eye?: Point; stand?: Flat; first?: Point; rungs?: Rungs<Point>; wide: number; high: number; reach?: number }): void {
    if (stand) this.clear(...stand, 0.5);
    this.finds.push({ id, lies: this.lies(at, lies), at: this.out(at), wide, high, ...(reach ? { reach } : {}), ...(eye ? { eye: this.out(eye) } : {}), ...(stand ? { stand: this.flat(...stand) } : {}), ...(first ? { first: this.out(first) } : {}), ...(rungs ? { rungs: { ...rungs, low: this.out(rungs.low), top: this.out(rungs.top) } } : {}) });
  }

  /** Where that one, which is on another of them, is looked at from. */
  lookout(id: string, eye: Point, stand: Flat): void {
    this.clear(...stand, 0.5);
    this.lookouts.push({ id, eye: this.out(eye), stand: this.flat(...stand) });
  }

  /** And where whatever was left behind by finding it is, on any night after that. */
  keeps(id: string, at: Point, lies: Lies = {}): void {
    this.kept.push({ id, lies: this.lies(at, lies) });
  }

  /**
   * Wood for the fire, as it is kept here, with its front to whoever comes for
   * it. What is not laid in any way lies as it came down. Of several places it
   * is in the first that has nothing else in it: nobody who makes a beach knows
   * where the one rock on it is going to be.
   */
  wood(woodId: string, sort: FuelGrade, at: Flat | readonly Flat[], lay?: Lay, { turned = 0, up, afloat = false, roofed = false, corded = false }: KeptHow = {}): void {
    const places: WoodPlace[] = [];
    for (const one of typeof at[0] === 'number' ? [at as Flat] : (at as readonly Flat[])) {
      this.within(one, turned, () => {
        const lies = this.frame!;
        const ground = (x: number, z: number): number => {
          const high = this.inFrame(lies, () => Math.max(this.ground(x, z), this.topOfWhatLies(x, z)));
          return afloat ? Math.max(high, this.spot.water - lies.elements[13]! - 0.02) : high;
        };
        places.push({ lies, ground: up === undefined ? ground : () => 0, solid: (x, z) => this.inFrame(lies, () => this.isInRock(...this.flat(x, z))) });
      }, { up: up ?? 0 });
    }
    this.woods.set(`fuel-${woodId}-${sort}`, { places, ...(lay ? { lay } : {}), roofed, corded });
  }

  /** What something comes to in there, asked from anywhere else. */
  private inFrame<T>(frame: THREE.Matrix4, ask: () => T): T {
    const before = this.frame;
    this.frame = frame;
    const answer = ask();
    this.frame = before;
    return answer;
  }

  /** Whether that is in the widest of any rock that there is here, in the landmark's own frame. */
  private isInRock(x: number, z: number): boolean {
    return this.rocks.some((round) => round.reduce((inside, [ax, az], i) => {
      const [bx, bz] = round[(i + 1) % round.length]!;
      return az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az) ? !inside : inside;
    }, false));
  }

  /** How high the top of any strip is that has been laid there. */
  private topOfWhatLies(x: number, z: number): number {
    const [px, pz] = this.flat(x, z);
    let high = -Infinity;
    for (const [a, b, c] of this.laidFlat) {
      const across = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      const s = ((px - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (pz - a[2])) / across;
      const t = ((b[0] - a[0]) * (pz - a[2]) - (px - a[0]) * (b[2] - a[2])) / across;
      if (s >= 0 && t >= 0 && s + t <= 1) high = Math.max(high, a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t);
    }
    return high - (this.frame?.elements[13] ?? 0);
  }

  /** Something to stand on, along the middle of it from `from` to `to`. It is stone, unless this says that it is boards, or the one of them that always creaks. */
  tread(from: Point, to: Point, wide: number, { round, boards, creaks }: { round?: number; boards?: true; creaks?: true } = {}): void {
    this.treads.push({ from: this.out(from), to: this.out(to), wide, ...(round === undefined ? {} : { round }), ...(boards ? { boards } : {}), ...(creaks ? { boards: true, creaks } : {}) });
  }

  /** So much of it is indoors, whatever there is of it in `sheltered`. */
  room([x, z]: Flat, [wide, deep]: Flat, top: number, of: Indoors['of']): void {
    const [at, along] = [this.out([x, top, z]), this.flat(x + 1, z)];
    this.rooms.push({ at: [at[0], at[2]], across: [along[0] - at[0], along[1] - at[2]], wide, deep, top: at[1], of });
  }

  /** A `vent` is one of the three that stop together, and not whatever else here is warm. */
  steams(at: Point, much = 1, vent = false): void {
    this.steam.push({ at: this.out(at), much, vent });
  }

  hangsFrom(at: Point): void {
    this.hook = this.out(at);
  }

  leavesRadio(at: Point, lies: Lies): void {
    this.radioLies = this.lies(at, lies);
  }

  /** A slack line between two places. */
  wire(a: Point, b: Point, sag = 0, pieces = sag > 0 ? 6 : 1): void {
    let from = a;
    for (let i = 1; i <= pieces; i++) {
      const t = i / pieces;
      const at = between(a, b, t);
      const to: Point = [at[0], at[1] - sag * 4 * t * (1 - t), at[2]];
      this.wires.push(this.out(from), this.out(to));
      from = to;
    }
  }

  /** Paints whatever `build` adds this much darker, paler or redder. */
  tinted(tint: Point, build: () => void): void {
    const before = this.tint;
    this.tint = [before[0] * tint[0], before[1] * tint[1], before[2] * tint[2]];
    build();
    this.tint = before;
  }

  private pick<T>(of: readonly T[]): T {
    return of[Math.min(of.length - 1, Math.floor(this.spot.rng.next() * of.length))]!;
  }

  /** Something round between two places. `sides` of four is square, and then sizes are half its width. */
  pole(a: Point, b: Point, thick: number, thin = thick, cell: Cell = C.pole, sides = 5, end: Cell | null = null, times = 1): void {
    const along = unit(sub(b, a));
    const back: Point = Math.abs(along[1]) > 0.9 ? [0, 0, 1] : UP;
    const k = sides === 4 ? Math.SQRT2 : 1;
    const aside = unit(cross(along, back));
    const over = unit(cross(aside, along));
    // Its cell again every metre and a half, or a long one is one smear.
    const pieces = Math.max(1, Math.round(length(sub(b, a)) / 1.5));
    for (let i = 0; i < pieces; i++) {
      const ring = (t: number) => ({ at: between(a, b, t), wide: (thick + (thin - thick) * t) * k, deep: (thick + (thin - thick) * t) * k });
      if (times === 1) {
        this.tube({ rings: [ring(i / pieces), ring((i + 1) / pieces)], back, sides, cell });
        continue;
      }
      // Its cell more than once round it, and moved along by some every time.
      const [low, high] = [ring(i / pieces), ring((i + 1) / pieces)];
      const slip = Math.floor(this.spot.rng.next() * cell.w);
      for (let q = 0; q < sides; q++) {
        // One of its sides on top, and the corners of them where those of its ends are.
        const on = (r: { at: Point; wide: number }, i: number): Point => add(add(r.at, over, Math.cos(((i - 0.5) / sides) * Math.PI * 2) * r.wide), aside, Math.sin(((i - 0.5) / sides) * Math.PI * 2) * r.wide);
        const w = Math.min(cell.w, (cell.w * times) / sides);
        const x = cell.x + ((slip + q * w) % (cell.w - w + 0.001));
        const [p0, p1, p2, p3] = [on(low, q), on(low, q + 1), on(high, q + 1), on(high, q)];
        const [u0, u1, v0, v1] = [x + 0.5, x + w - 0.5, cell.y + cell.h - 0.5, cell.y + 0.5];
        this.triangle(p0, p1, p2, this.uv(u0, v0), this.uv(u1, v0), this.uv(u1, v1), low.at);
        this.triangle(p0, p2, p3, this.uv(u0, v0), this.uv(u1, v1), this.uv(u0, v1), low.at);
      }
    }
    if (!end) return;
    // Its two ends, across the grain.
    for (const [at, r, inside] of [[a, thick * k, b], [b, thin * k, a]] as const) {
      const corner = (i: number): readonly [Point, Point] => {
        const angle = -(Math.ceil(sides / 2) - 0.5) * ((Math.PI * 2) / sides) + (i / sides) * Math.PI * 2;
        const [u, v] = [Math.sin(angle), Math.cos(angle)];
        return [add(add(at, over, v * r), aside, u * r), this.uv(end.x + end.w * (0.5 + u * 0.46), end.y + end.h * (0.5 + v * 0.46))];
      };
      for (let i = 0; i < sides; i++) {
        const [p, up] = corner(i);
        const [q, uq] = corner(i + 1);
        this.triangle(at, p, q, this.uv(end.x + end.w / 2, end.y + end.h / 2), up, uq, inside);
      }
    }
  }

  /** Something standing in the ground. Gives back the middle of its top. */
  post(x: number, z: number, { high, thick = 0.05, cell = C.boardOld, end = C.endOld, sides = 6, lean = [0, 0], taper = 0.92, sink = 0.2, from }: PostOptions): Point {
    const foot = from === undefined ? this.ground(x, z) : from;
    const top: Point = [x + lean[0], foot + high, z + lean[1]];
    this.pole([x - (lean[0] * sink) / high, foot - sink, z - (lean[1] * sink) / high], top, thick, thick * taper, cell, sides, end);
    return top;
  }

  /** A board from one place to another, grain along it, `wide` across and lying flat unless rolled. What `lies` on something has no underside. */
  plank(a: Point, b: Point, wide: number, thick: number, cell?: Cell, { roll = 0, end = C.endOld, lies = false }: { roll?: number; end?: Cell; lies?: boolean } = {}): void {
    const [dx, dy, dz] = sub(b, a);
    const long = Math.hypot(dx, dy, dz);
    this.slab({
      at: between(a, b, 0.5),
      size: [wide, thick, long],
      yaw: Math.atan2(dx, dz),
      pitch: -Math.asin(Math.max(-1, Math.min(1, dy / long))),
      roll,
      top: cell ?? this.pick([C.board, C.boardOld]),
      side: end,
      end: C.boardOld,
      lies,
    });
  }

  /**
   * A stone, by how big it is. Never round, and no two the same.
   *
   * Its top is cut from its own cell, because a stone's top is where the
   * weather and the lichen are.
   */
  rock(x: number, z: number, [w, h, d]: Point, { cell = C.stone, top = C.slabTop, sides = 7, flat = false, level = false, heap = false, sink = 0.18, from, lean = [0, 0], turn, worn }: RockOptions = {}): Lump {
    const { rng } = this.spot;
    const foot = (from === undefined ? this.ground(x, z) : from) - h * sink;
    const outline: Flat[] = heap ? [[1, 0], [0.82, 0.52], [0.48, 0.88]] : flat ? [[0.93, 0], [1, 0.5], [0.94, 1]] : [[0.88, 0], [1, 0.36], [0.84, 0.76], [0.46, 1]];
    const spin = turn ?? rng.range(0, Math.PI * 2);
    const bulge = Array.from({ length: sides }, () => rng.range(0.82, 1.14));
    const rings = outline.map(([out, up], j) =>
      Array.from({ length: sides + 1 }, (_, k): Point => {
        const angle = spin + ((k % sides) / sides) * Math.PI * 2;
        const own = out * bulge[k % sides]! * (1 + 0.1 * Math.sin((k % sides) * 5.1 + j * 2.3 + spin));
        return [
          x + Math.sin(angle) * own * w * 0.5 + lean[0] * up,
          foot + h * up * (1 + (j === outline.length - 1 && !level ? 0.12 * Math.sin((k % sides) * 2.9 + spin) * (flat || heap ? 0.5 : 1) : 0)),
          z + Math.cos(angle) * own * d * 0.5 + lean[1] * up,
        ];
      }),
    );
    this.rocks.push(rings[heap ? 0 : 1]!.slice(0, sides).map(([px, , pz]) => this.flat(px, pz)));
    const mid: Point = [x, foot + h * 0.45, z];
    const some = (k: number): number => {
      const n = Math.sin(k * 12.9898 + x * 78.233 + z * 37.719) * 43758.5453;
      return n - Math.floor(n);
    };
    // Its picture goes once round a stone, and on one the size of a car that is a dot as big as a hand. So each face of that has a piece of it.
    const face = (Math.PI * 0.9 * (w + d)) / 2 / sides;
    const spread = (own: Cell): boolean => (face * sides) / own.w > COARSE_M;
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let k = 0; k < sides; k++) {
        // How far round from the front this face is, and the edge at either side of it.
        const round = Math.atan2(Math.sin(spin + ((k + 0.5) / sides) * Math.PI * 2), Math.cos(spin + ((k + 0.5) / sides) * Math.PI * 2));
        const rubbed = worn !== undefined && Math.abs(round) + Math.PI / sides < WORN_ROUND && outline[j + 1]![1] <= worn.up;
        const own = rubbed ? worn.cell : heap ? top : cell;
        const across = (i: number): number => (rubbed ? 0.5 + (round + ((i - k - 0.5) / sides) * Math.PI * 2) / (2 * WORN_ROUND) : i / sides);
        const [long, high] = [Math.min(own.w - 1, face / DOT_M), Math.min(own.h - 1, h / DOT_M)];
        const uv = (i: number, up: number): Point =>
          spread(own) && !rubbed
            ? this.uv(own.x + 0.5 + some(k) * (own.w - 1 - long) + (i - k) * long, own.y + own.h - 0.5 - some(-1) * (own.h - 1 - high) - outline[up]![1] * high)
            : this.uv(own.x + 0.5 + across(i) * (own.w - 1), own.y + own.h - 0.5 - outline[up]![1] * (own.h - 1));
        const [a, b, c, e] = [rings[j]![k]!, rings[j]![k + 1]!, rings[j + 1]![k + 1]!, rings[j + 1]![k]!];
        this.triangle(a, b, c, uv(k, j), uv(k + 1, j), uv(k + 1, j + 1), mid);
        this.triangle(a, c, e, uv(k, j), uv(k + 1, j + 1), uv(k, j + 1), mid);
      }
    }
    const last = rings[rings.length - 1]!;
    const peak: Point = [x + lean[0], foot + h * (flat ? 1 : level ? 1.01 : 1.08), z + lean[1]];
    const over = ([px, , pz]: Point): Point =>
      this.uv(top.x + top.w * Math.max(0.03, Math.min(0.97, 0.5 + (px - peak[0]) / (w * 1.1))), top.y + top.h * Math.max(0.03, Math.min(0.97, 0.5 + (pz - peak[2]) / (d * 1.1))));
    for (let k = 0; k < sides; k++) {
      const [a, b] = [last[k]!, last[k + 1]!];
      if ((Math.max(w, d) * 1.1) / top.w <= COARSE_M) {
        this.triangle(a, b, peak, over(a), over(b), over(peak), mid);
        continue;
      }
      // The same again for the top of it, a slice at a time.
      const [west, north] = [Math.min(a[0], b[0], peak[0]), Math.min(a[2], b[2], peak[2])];
      const [wide, deep] = [Math.max(a[0], b[0], peak[0]) - west, Math.max(a[2], b[2], peak[2]) - north];
      const dot = Math.max(DOT_M, wide / (top.w - 1), deep / (top.h - 1));
      const slice = ([px, , pz]: Point): Point =>
        this.uv(top.x + 0.5 + some(k + 20) * (top.w - 1 - wide / dot) + (px - west) / dot, top.y + 0.5 + some(k + 40) * (top.h - 1 - deep / dot) + (pz - north) / dot);
      this.triangle(a, b, peak, slice(a), slice(b), slice(peak), mid);
    }
    return {
      peak,
      top: (px, pz) => {
        for (let k = 0; k < sides; k++) {
          const [a, b] = [last[k]!, last[k + 1]!];
          const area = (b[0] - a[0]) * (peak[2] - a[2]) - (b[2] - a[2]) * (peak[0] - a[0]);
          const [u, v] = [((px - a[0]) * (peak[2] - a[2]) - (pz - a[2]) * (peak[0] - a[0])) / area, ((b[0] - a[0]) * (pz - a[2]) - (b[2] - a[2]) * (px - a[0])) / area];
          if (u >= 0 && v >= 0 && u + v <= 1) return a[1] * (1 - u - v) + b[1] * u + peak[1] * v;
        }
        return peak[1];
      },
      front: (px, y) => {
        // All the way round it at that height, and as far forward as any of that is.
        let j = 0;
        while (j < rings.length - 2 && rings[j + 1]![0]![1] < y) j++;
        const [low, high] = [rings[j]!, rings[j + 1]!];
        const t = Math.max(0, Math.min(1, (y - low[0]![1]) / (high[0]![1] - low[0]![1])));
        const round = low.map((p, k) => between(p, high[k]!, t));
        let out = z;
        for (let k = 0; k < sides; k++) {
          const [a, b] = [round[k]!, round[k + 1]!];
          const along = (px - a[0]) / (b[0] - a[0]);
          if (along >= 0 && along <= 1) out = Math.max(out, a[2] + (b[2] - a[2]) * along);
        }
        return out;
      },
    };
  }

  /** Flat stones one on another. Gives back how high they came to. */
  cairn(x: number, z: number, high: number, wide: number, { cell, top, lean = [0, 0] }: { cell?: Cell; top?: Cell; lean?: Flat } = {}): number {
    const { rng } = this.spot;
    let up = this.ground(x, z);
    const foot = up;
    while (up < foot + high) {
      const t = (up - foot) / high;
      const across = wide * (1 - 0.62 * t) * rng.range(0.86, 1.14);
      const thick = Math.min(0.2, across * rng.range(0.26, 0.4));
      this.rock(
        x + lean[0] * t + rng.range(-0.05, 0.05) * wide, z + lean[1] * t + rng.range(-0.05, 0.05) * wide,
        [across, thick, across * rng.range(0.74, 1)],
        { flat: true, sides: 6, sink: up === foot ? 0.3 : 0.08, from: up, ...(cell ? { cell } : {}), ...(top ? { top } : {}) },
      );
      up += thick * 0.94;
    }
    return up;
  }

  /** A stretch of a cell this many texels long, from anywhere along it. */
  private stretch(cell: Cell, texels: number): Cell {
    const w = Math.max(8, Math.min(cell.w, Math.round(texels)));
    return { x: cell.x + Math.floor(this.spot.rng.next() * (cell.w - w + 1)), y: cell.y, w, h: cell.h };
  }

  /**
   * Stones laid dry along a line, with a row on edge along the top.
   *
   * `high` can change as it goes, which is how a wall falls down: from the top,
   * so the row along that has gone from wherever it is much lower than the rest
   * of it, and the big ones at the foot of it have not. It goes up and down with
   * the ground, and it is thinner at the top than it is at the foot.
   */
  wall(line: readonly Flat[], high: number | ((t: number) => number), thick = 0.46): void {
    const { rng } = this.spot;
    const gone = [0];
    for (const [i, [x, z]] of line.slice(1).entries()) gone.push(gone[i]! + Math.hypot(x - line[i]![0], z - line[i]![1]));
    const total = gone.at(-1)!;
    const at = (far: number): Flat => {
      let i = 0;
      while (i < line.length - 2 && gone[i + 1]! < far) i++;
      const t = (far - gone[i]!) / (gone[i + 1]! - gone[i]!);
      return [line[i]![0] + (line[i + 1]![0] - line[i]![0]) * t, line[i]![1] + (line[i + 1]![1] - line[i]![1]) * t];
    };
    const tall = (far: number): number => (typeof high === 'number' ? high : high(Math.min(1, far / total)));
    const cell = C.drystone;
    // Half of what is painted to a piece, so that one goes on from where the last of them stopped.
    const pieces = Math.max(2, Math.round((total * DRYSTONE.along * 2) / cell.w));
    const joints = Array.from({ length: pieces + 1 }, (_, i) => {
      const far = (total * i) / pieces;
      const [x, z] = at(far);
      const [[ax, az], [bx, bz]] = [at(Math.max(0, far - 0.15)), at(Math.min(total, far + 0.15))];
      const k = Math.hypot(bx - ax, bz - az);
      const [y, up] = [this.ground(x, z), Math.max(0.02, tall(far))];
      const out = (side: number, half: number, up: number): Point => [x - (side * half * (bz - az)) / k, y + up, z + (side * half * (bx - ax)) / k];
      return {
        v: cell.y + Math.max(0.5, cell.h - (up + DRYSTONE.footM) * DRYSTONE.up), mid: [x, y + up / 2, z] as Point,
        foot: [-1, 1].map((side) => out(side, thick / 2, -DRYSTONE.footM)), top: [-1, 1].map((side) => out(side, thick * 0.42, up)),
      };
    });
    const quad = ([a, b, c, d]: readonly Point[], [ua, ub, uc, ud]: readonly Point[], from: Point): void => {
      this.triangle(a!, b!, c!, ua!, ub!, uc!, from);
      this.triangle(a!, c!, d!, ua!, uc!, ud!, from);
    };
    const foot = cell.y + cell.h - 0.5;
    const lid = C.slabTop;
    for (let i = 0; i < pieces; i++) {
      const [one, next] = [joints[i]!, joints[i + 1]!];
      const [u0, u1] = [0, 1].map((k) => cell.x + 0.5 + ((i % 2) + k) * ((cell.w - 1) / 2)) as [number, number];
      const inside = between(one.mid, next.mid, 0.5);
      for (const side of [0, 1]) {
        quad([one.foot[side]!, next.foot[side]!, next.top[side]!, one.top[side]!], [this.uv(u0, foot), this.uv(u1, foot), this.uv(u1, next.v), this.uv(u0, one.v)], inside);
      }
      const [l, r, t, b] = [lid.x + 0.5, lid.x + lid.w - 0.5, lid.y + 0.5, lid.y + lid.h / 2];
      quad([one.top[0]!, next.top[0]!, next.top[1]!, one.top[1]!], [this.uv(l, t), this.uv(r, t), this.uv(r, b), this.uv(l, b)], inside);
    }
    for (const [end, from] of [[joints[0]!, joints[1]!], [joints[pieces]!, joints[pieces - 1]!]] as const) {
      const [l, r] = [cell.x + 0.5, cell.x + thick * DRYSTONE.along];
      quad([end.foot[0]!, end.foot[1]!, end.top[1]!, end.top[0]!], [this.uv(l, foot), this.uv(r, foot), this.uv(r, end.v), this.uv(l, end.v)], from.mid);
    }
    // One against the next, like books, and all of them pushed the same way.
    const full = Math.max(...Array.from({ length: 24 }, (_, i) => tall((total * i) / 23)));
    const lean = rng.range(0.08, 0.18) * (rng.chance(0.5) ? 1 : -1);
    for (let far = 0.03; far < total - 0.1; ) {
      const each = rng.range(0.14, 0.27);
      const middle = far + each / 2;
      far += each;
      if (tall(middle) < full * 0.88 || middle > total - 0.06) continue;
      const [[x, z], [nx, nz], tip] = [at(middle), at(Math.min(total, middle + 0.05)), rng.range(0.17, 0.29)];
      const own = rng.range(0.8, 1.1);
      this.tinted([own, own, own], () =>
        this.slab({ at: [x, this.ground(x, z) + tall(middle) + tip / 2 - 0.03, z], size: [each * 0.93, tip, thick * rng.range(0.78, 0.95)], yaw: Math.atan2(-(nz - z), nx - x), roll: lean + rng.range(-0.06, 0.06), top: C.slabTop, side: C.stone, lies: true }));
    }
    for (let i = 0, many = Math.ceil(total / 0.5); i < many; i++) {
      const far = ((i + 0.5) / many) * total;
      if (tall(far) > 0.34) this.stop(...at(far), thick / 2 + 0.06);
    }
  }

  /**
   * A surface through rows of places: a path, a drift, a dune.
   *
   * Its cell goes over `over` of its patches across and along before it comes
   * round again, because a crack that repeats every patch is scales on a fish.
   */
  cloth(rows: readonly (readonly Point[])[], cell: Cell, over: Flat = [1, 1]): void {
    const cut = (i: number, n: number, from: number, size: number): Flat => {
      const k = i % n;
      return [from + 0.5 + (k / n) * (size - 1), from + 0.5 + ((k + 1) / n) * (size - 1)];
    };
    for (let j = 0; j + 1 < rows.length; j++) {
      for (let k = 0; k + 1 < rows[j]!.length; k++) {
        const [a, b, c, e] = [rows[j]![k]!, rows[j]![k + 1]!, rows[j + 1]![k + 1]!, rows[j + 1]![k]!];
        const under: Point = [(a[0] + c[0]) / 2, Math.min(a[1], b[1], c[1], e[1]) - 4, (a[2] + c[2]) / 2];
        const [l, r] = cut(k, over[0], cell.x, cell.w);
        const [t, u] = cut(j, over[1], cell.y, cell.h);
        this.triangle(a, b, c, this.uv(l, t), this.uv(r, t), this.uv(r, u), under);
        this.triangle(a, c, e, this.uv(l, t), this.uv(r, u), this.uv(l, u), under);
      }
    }
  }

  /**
   * Bare rock, as rows of places across it. Each piece has a piece of the cell,
   * from anywhere on it and either way round: where two of them meet is a joint.
   */
  bare(rows: readonly (readonly Point[])[], cell: Cell): void {
    const { rng } = this.spot;
    for (let j = 0; j + 1 < rows.length; j++) {
      for (let k = 0; k + 1 < rows[j]!.length; k++) {
        const [a, b, c, e] = [rows[j]![k]!, rows[j]![k + 1]!, rows[j + 1]![k + 1]!, rows[j + 1]![k]!];
        const under: Point = [(a[0] + c[0]) / 2, Math.min(a[1], b[1], c[1], e[1]) - 4, (a[2] + c[2]) / 2];
        const piece = (from: number, size: number, metres: number): Flat => {
          const long = Math.min(size - 1, metres / DOT_M);
          const first = from + 0.5 + rng.next() * (size - 1 - long);
          return rng.chance(0.5) ? [first, first + long] : [first + long, first];
        };
        const [l, r] = piece(cell.x, cell.w, Math.max(length(sub(b, a)), length(sub(c, e))));
        const [t, u] = piece(cell.y, cell.h, Math.max(length(sub(e, a)), length(sub(c, b))));
        this.triangle(a, b, c, this.uv(l, t), this.uv(r, t), this.uv(r, u), under);
        this.triangle(a, c, e, this.uv(l, t), this.uv(r, u), this.uv(l, u), under);
      }
    }
  }

  /**
   * A strip lying on the ground through these places.
   *
   * Cut into pieces no bigger than its cell is at `texel` metres to a texel,
   * each from somewhere else on it, and enough of them across that the ground
   * does not come up through the middle.
   */
  strip(line: readonly Flat[], wide: number | ((t: number) => number), cell: Cell, up = 0.03, texel = 0.034): void {
    const { rng } = this.spot;
    const far = [0];
    for (let i = 1; i < line.length; i++) far.push(far[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
    const total = far[far.length - 1]!;
    const at = (d: number): Flat => {
      let i = 1;
      while (i < line.length - 1 && far[i]! < d) i++;
      const t = (d - far[i - 1]!) / (far[i]! - far[i - 1]! || 1);
      return [line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * t, line[i - 1]![1] + (line[i]![1] - line[i - 1]![1]) * t];
    };
    const widest = typeof wide === 'number' ? wide : Math.max(...[0.1, 0.3, 0.5, 0.7, 0.9].map(wide));
    const columns = Math.max(1, Math.ceil(widest / Math.min(1.1, cell.w * texel)));
    const pieces = Math.max(1, Math.ceil(total / Math.min(1.6, cell.h * texel)));
    const rows = Array.from({ length: pieces + 1 }, (_, j) => {
      const t = j / pieces;
      const [x, z] = at(total * t);
      const [ax, az] = at(Math.max(0, total * t - 0.4));
      const [bx, bz] = at(Math.min(total, total * t + 0.4));
      const long = Math.hypot(bx - ax, bz - az) || 1;
      const half = (typeof wide === 'number' ? wide : wide(t)) / 2;
      const [nx, nz] = [(-(bz - az) / long) * half, ((bx - ax) / long) * half];
      return Array.from({ length: columns + 1 }, (_, k): Point => {
        const s = 1 - (2 * k) / columns;
        return this.on(x + nx * s, z + nz * s, up);
      });
    });
    for (let j = 0; j < pieces; j++) {
      for (let k = 0; k < columns; k++) {
        const [a, b, c, e] = [rows[j]![k]!, rows[j]![k + 1]!, rows[j + 1]![k + 1]!, rows[j + 1]![k]!];
        this.laidFlat.push([this.out(a), this.out(b), this.out(c)], [this.out(a), this.out(c), this.out(e)]);
        const [w, h] = [Math.min(cell.w, Math.max(2, Math.hypot(b[0] - a[0], b[2] - a[2]) / texel)), Math.min(cell.h, Math.max(2, Math.hypot(e[0] - a[0], e[2] - a[2]) / texel))];
        const [x, y] = [cell.x + rng.next() * (cell.w - w), cell.y + rng.next() * (cell.h - h)];
        const under: Point = [(a[0] + c[0]) / 2, a[1] - 4, (a[2] + c[2]) / 2];
        const [l, r, t, u] = [x + 0.5, x + w - 0.5, y + 0.5, y + h - 0.5];
        this.triangle(a, b, c, this.uv(l, t), this.uv(r, t), this.uv(r, u), under);
        this.triangle(a, c, e, this.uv(l, t), this.uv(r, u), this.uv(l, u), under);
      }
    }
  }

  /** A flat wall of something repeated: `across` and `down` are its two edges from its top left. */
  panel(from: Point, across: Point, down: Point, cell: Cell, [n, m]: Flat, inside: Point): void {
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const at = (u: number, v: number): Point => add(add(from, across, (i + u) / n), down, (j + v) / m);
        const [l, r, t, u] = [cell.x + 0.5, cell.x + cell.w - 0.5, cell.y + 0.5, cell.y + cell.h - 0.5];
        this.triangle(at(0, 0), at(1, 0), at(1, 1), this.uv(l, t), this.uv(r, t), this.uv(r, u), inside);
        this.triangle(at(0, 0), at(1, 1), at(0, 1), this.uv(l, t), this.uv(r, u), this.uv(l, u), inside);
      }
    }
  }

  /** The outside or the inside of something round, with its cell this many times round it. */
  drum(
    x: number, z: number, [r0, y0]: Flat, [r1, y1]: Flat, cell: Cell,
    { sides = 14, times = 2, inside = false, rough = 0 }: { sides?: number; times?: number; inside?: boolean; rough?: number } = {},
  ): void {
    const at = (k: number, r: number, y: number): Point => {
      const angle = (k / sides) * Math.PI * 2;
      const out = r * (1 + rough * (Math.sin((k % sides) * 2.4 + 1) + 0.6 * Math.sin((k % sides) * 5.3)));
      return [x + Math.sin(angle) * out, y, z + Math.cos(angle) * out];
    };
    for (let k = 0; k < sides; k++) {
      const u = (i: number): number => {
        const t = (i * times) / sides;
        const whole = Math.floor((k * times) / sides + 1e-6);
        return cell.x + 0.5 + Math.max(0, Math.min(1, t - whole)) * (cell.w - 1);
      };
      const [a, b, c, e] = [at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1)];
      const mid = between(a, c, 0.5);
      const from: Point = inside ? [x + (mid[0] - x) * 2, mid[1] - 0.01, z + (mid[2] - z) * 2] : [x, mid[1] - Math.abs(r1 - r0), z];
      const [v0, v1] = [cell.y + cell.h - 0.5, cell.y + 0.5];
      this.triangle(a, b, c, this.uv(u(k), v0), this.uv(u(k + 1), v0), this.uv(u(k + 1), v1), from);
      this.triangle(a, c, e, this.uv(u(k), v0), this.uv(u(k + 1), v1), this.uv(u(k), v1), from);
    }
  }

  /** A round of something lying flat, as seen from above. */
  disc(at: Point, wide: number, deep: number, cell: Cell, sides = 12): void {
    const edge = (k: number): readonly [Point, Point] => {
      const angle = (k / sides) * Math.PI * 2;
      const [u, v] = [Math.sin(angle), Math.cos(angle)];
      return [[at[0] + u * wide, at[1], at[2] + v * deep], this.uv(cell.x + cell.w * (0.5 + u * 0.48), cell.y + cell.h * (0.5 + v * 0.48))];
    };
    for (let k = 0; k < sides; k++) {
      const [p, up] = edge(k);
      const [q, uq] = edge(k + 1);
      this.triangle(at, p, q, this.uv(cell.x + cell.w / 2, cell.y + cell.h / 2), up, uq, [at[0], at[1] - 1, at[2]]);
    }
  }

  /**
   * The finished thing, darker where it meets the ground.
   *
   * Everything standing on something is darkest where the two meet, and
   * without that it is a cut-out standing in front of a picture of the ground.
   */
  standing(): THREE.BufferGeometry {
    const geometry = this.finish(0);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');
    for (let i = 0; i < position.count; i++) {
      const up = position.getY(i) - this.spot.ground(position.getX(i), position.getZ(i));
      const flat = normal.getY(i) > 0.8 && up < 0.12;
      const near = flat ? 1 : 0.62 + 0.38 * Math.max(0, Math.min(1, up / 0.4));
      const light = near * (normal.getY(i) < -0.4 ? 0.62 : 1);
      color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
    }
    return geometry;
  }
}
