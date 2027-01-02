/**
 * What the small things are made with: the same few shapes as everything else
 * at a campsite, off a small sheet of their own, and with parts that come out
 * and open while somebody goes on looking.
 *
 * Each is made as a picture is, for somebody in front of it: +X to their right,
 * +Y up, +Z out of it at them, in metres from the middle of what they look at.
 */

import * as THREE from 'three';
import { Rng, hashString, smoothstep } from '@somemore/sim';
import { Made, type Spot } from './landmarkMaker.js';
import { layOut, paintSheet, sheetTexture, type Put } from './sheet.js';
import type { Cell, Point } from './tubes.js';

/** What the evening has to do with what is written on a thing. */
export interface When {
  readonly year: number;
  /** For something left behind: how many visits ago it was. */
  readonly ago: number;
  /** Which of their visits this is, from one. */
  readonly visit: number;
}

type Paint = (put: Put, cell: Cell, rng: Rng, when: When) => void;

export interface FindModel {
  /** What it is cut from: how many dots across and down, and how those are painted. */
  readonly cells: Readonly<Record<string, readonly [w: number, h: number, paint: Paint]>>;
  readonly build: (f: FindMaker, cells: Readonly<Record<string, Cell>>, when: When) => void;
  /** It is under water, and does not keep still to be looked at until somebody has been at it for a while. */
  readonly wavers?: true;
}

/** Where a part of it is by then, and how it is turned: tipped back, turned to their left, leaned to their left. */
export type Stage = readonly [by: number, at: Point, turn?: Point];

interface Part {
  readonly stages: readonly Stage[];
  readonly within: number;
  /** For one of a few that come one at a time: which of them it is, from one. */
  readonly nth: number;
}

/** What is there from the beginning. */
const ALWAYS = 0;
/** And every one there will ever be of the rest. */
const ALL = Infinity;

/** Nowhere in particular. What these stand on is in the landmark, and is not theirs. */
const NOWHERE: Omit<Spot, 'rng'> = {
  ground: () => -10,
  water: -10,
  wideM: 1,
  widestM: 1,
  trail: (out, aside) => [out, aside],
  offTheWay: () => Infinity,
  shore: (back, along) => [back, along],
  north: [0, -1],
  vents: [],
  tonight: 0.5,
};

const LOOSE = -1;

export class FindMaker extends Made {
  private readonly parts: Part[] = [];
  /** Which part each corner is of. */
  private readonly of: number[] = [];
  private now = LOOSE;
  private which = ALWAYS;

  constructor(rng: Rng, sheet: number) {
    super({ ...NOWHERE, rng }, sheet);
  }

  /**
   * A part that moves. It is made round its own middle, and the stages say
   * where that is and which way it is turned: the first of them is how it is
   * found. Made inside another, it goes wherever that one goes.
   */
  part(stages: readonly Stage[], build: () => void): void {
    const within = this.now;
    this.now = this.parts.push({ stages, within, nth: this.which }) - 1;
    build();
    this.now = within;
  }

  /**
   * For parts of something there gets to be more of from one evening to
   * another: these are there once there are so many of it. Only the last that
   * there is moves; the others have been looked at.
   */
  nth(which: number, build: () => void): void {
    const before = this.which;
    this.which = which;
    build();
    this.which = before;
  }

  override triangle(a: Point, b: Point, c: Point, ua: Point, ub: Point, uc: Point, from: Point): void {
    super.triangle(a, b, c, ua, ub, uc, from);
    while (this.of.length < this.corners.length) this.of.push(this.now);
  }

  made(wavers = false): MadeFind {
    return new MadeFind(this.finish(0.9, 1.35), this.parts, Int16Array.from(this.of), wavers);
  }
}

const EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const TURN = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);

const STRAIGHT: Point = [0, 0, 0];
/** How often to look how far out it has got, on its way from how it is found to how it is left. */
const POSES = 24;

function stageAt(stages: readonly Stage[], open: number, out: THREE.Matrix4): THREE.Matrix4 {
  let i = 0;
  while (i < stages.length - 2 && stages[i + 1]![0] <= open) i++;
  const [from, a, ta = STRAIGHT] = stages[i]!;
  const [to, b, tb = STRAIGHT] = stages[Math.min(i + 1, stages.length - 1)]!;
  const k = to > from ? smoothstep(from, to, open) : 1;
  const mid = (p: Point, q: Point, axis: 0 | 1 | 2): number => p[axis] + (q[axis] - p[axis]) * k;
  EULER.set(mid(ta, tb, 0), mid(ta, tb, 1), mid(ta, tb, 2));
  return out.compose(new THREE.Vector3(mid(a, b, 0), mid(a, b, 1), mid(a, b, 2)), TURN.setFromEuler(EULER), ONE);
}

/**
 * For a part that is inside another until it comes out of it: what to call a
 * place outside, and which way it is turned there, once that other has stopped
 * where this says. What goes there is then there, and not in what it came out of.
 */
export function outside(of: Stage, where: Point, turn: Point = STRAIGHT): readonly [at: Point, turn: Point] {
  const own = stageAt([of, of], 1, new THREE.Matrix4()).invert();
  const there = stageAt([[0, where, turn], [0, where, turn]], 1, new THREE.Matrix4()).premultiply(own);
  const at = new THREE.Vector3().setFromMatrixPosition(there);
  const { x, y, z } = new THREE.Euler().setFromRotationMatrix(there, 'YXZ');
  return [[at.x, at.y, at.z], [x, y, z]];
}

/** How far to one side and the other what is under water goes, metres, and how long the bends in it are and how fast they go up it. */
const WAVERS_M = 0.013;
const BENDS = [[11, 2.1], [19, -3.3]] as const;
/** Twelve times a second, as the water over it does. */
const STEPS_A_SECOND = 12;

/** One of them, all in one piece to draw, however many it is in. */
export class MadeFind {
  private readonly rest: Float32Array;
  private readonly matrices: THREE.Matrix4[];
  private open = -1;
  private stirred = -1;
  private many = -1;

  constructor(
    readonly geometry: THREE.BufferGeometry,
    private readonly parts: readonly Part[],
    private readonly of: Int16Array,
    private readonly wavers = false,
  ) {
    this.rest = (geometry.getAttribute('position').array as Float32Array).slice();
    this.matrices = parts.map(() => new THREE.Matrix4());
    (geometry.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    // As far as any of it ever gets, so that it is not worked out again each time it moves.
    const reach = new THREE.Box3();
    for (let i = 0; i <= POSES; i++) {
      this.pose(i / POSES);
      geometry.computeBoundingBox();
      reach.union(geometry.boundingBox!);
    }
    geometry.boundingBox = reach;
    geometry.boundingSphere = reach.getBoundingSphere(new THREE.Sphere());
    this.pose(0);
  }

  /**
   * How much of it has been seen, 0 to 1: what is shut is open, what is wedged
   * is out, and what was all over the place is as plain as anything. And how
   * many there are, if it is something there gets to be more of.
   */
  pose(open: number, seconds = 0, many = ALL): void {
    const stirred = this.wavers && open < 1 ? Math.floor(seconds * STEPS_A_SECOND) : 0;
    if (open === this.open && stirred === this.stirred && many === this.many) return;
    this.open = open;
    this.stirred = stirred;
    this.many = many;
    if (this.wavers) this.waver(stirred / STEPS_A_SECOND, WAVERS_M * (1 - smoothstep(0.1, 0.95, open)));
    if (this.parts.length === 0) return;
    this.parts.forEach(({ stages, within, nth }, i) => {
      if (nth > many) return void this.matrices[i]!.makeScale(0, 0, 0);
      const own = stageAt(stages, nth === ALWAYS || nth === many || many === ALL ? open : 0, this.matrices[i]!);
      // Whatever it is in was made before it was.
      if (within !== LOOSE) own.premultiply(this.matrices[within]!);
    });
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const at = new THREE.Vector3();
    for (let i = 0; i < this.of.length; i++) {
      const part = this.of[i]!;
      if (part === LOOSE) continue;
      at.fromArray(this.rest, i * 3).applyMatrix4(this.matrices[part]!);
      position.setXYZ(i, at.x, at.y, at.z);
    }
    position.needsUpdate = true;
  }

  /** All of it bent from side to side, this far, by what is going on at the top of the water. */
  private waver(seconds: number, much: number): void {
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [this.rest[i * 3]!, this.rest[i * 3 + 1]!, this.rest[i * 3 + 2]!];
      const aside = BENDS.reduce((all, [every, fast], k) => all + Math.sin(y * every + x * 2.4 + seconds * fast + k) / (k + 1), 0);
      position.setXYZ(i, x + aside * much, y + Math.sin(x * 9 + seconds * 2.6) * much * 0.4, z);
    }
    position.needsUpdate = true;
  }
}

/** The sheets there are, the smallest first. */
const SHEETS = [64, 128, 256] as const;

/** All that there is at a campsite, off one sheet. */
export function makeFinds(models: Readonly<Record<string, FindModel>>, when: (id: string) => When): { readonly made: ReadonlyMap<string, MadeFind>; readonly sheet: THREE.DataTexture } {
  const wants: Record<string, readonly [number, number]> = {};
  for (const [id, { cells }] of Object.entries(models)) for (const [name, [w, h]] of Object.entries(cells)) wants[`${id} ${name}`] = [w, h];
  const size = SHEETS.find((across) => {
    try {
      layOut(across, wants);
      return true;
    } catch {
      return false;
    }
  }) ?? 512;
  const cells = layOut(size, wants);
  const sheet = sheetTexture(
    paintSheet(size, (put) => {
      for (const [id, model] of Object.entries(models)) {
        for (const [name, [, , paint]] of Object.entries(model.cells)) paint(put, cells[`${id} ${name}`]!, new Rng(hashString(`${id} ${name}`)), when(id));
      }
    }),
    size,
  );
  const made = new Map<string, MadeFind>();
  for (const [id, model] of Object.entries(models)) {
    const maker = new FindMaker(new Rng(hashString(id)), size);
    model.build(maker, Object.fromEntries(Object.keys(model.cells).map((name) => [name, cells[`${id} ${name}`]!])), when(id));
    made.set(id, maker.made(model.wavers));
  }
  return { made, sheet };
}
