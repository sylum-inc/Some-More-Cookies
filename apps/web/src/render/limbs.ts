/**
 * Arms and legs that are told where to put their ends.
 *
 * An animal's leg only ever swings to and fro, and the maker of animals bends it
 * in that one plane. A person's hand goes anywhere: to their mouth, to a stick
 * held out over a fire, round a mug. So here the end of a limb is given a place,
 * and the elbow or the knee a side to be out on, and the rest follows.
 */

import { Pose } from './animalMaker.js';
import type { Person } from './person.js';
import { add, cross, dot, length, sub, unit, type Point } from './tubes.js';

const DOWN: Point = [0, -1, 0];

/** One of them, by the joints it is made of. */
interface Limb {
  readonly top: number;
  readonly half: number;
  readonly low: number;
  readonly end: number;
  readonly upper: number;
  readonly lower: number;
  /** Which way it folds: an elbow brings a hand forward, and a knee takes a foot back. */
  readonly folds: 1 | -1;
}

export type Side = 'R' | 'L';

/** Somebody, able to be bent. Everything is said in the frame they stand in, before they are put anywhere. */
export class Figure extends Pose {
  private readonly limbs: Readonly<Record<'armR' | 'armL' | 'legR' | 'legL', Limb>>;

  constructor(readonly person: Person) {
    super(person.hide);
    const { joints, named } = person.hide;
    const limb = (top: string, half: string, low: string, end: string, folds: 1 | -1): Limb => {
      const [a, b, c, d] = [named[top]!, named[half]!, named[low]!, named[end]!];
      return { top: a, half: b, low: c, end: d, folds, upper: length(sub(joints[b]!.at, joints[a]!.at)), lower: length(sub(joints[d]!.at, joints[c]!.at)) };
    };
    this.limbs = {
      armR: limb('armR', 'elbowR', 'foreR', 'handR', 1),
      armL: limb('armL', 'elbowL', 'foreL', 'handL', 1),
      legR: limb('legR', 'kneeR', 'shinR', 'footR', -1),
      legL: limb('legL', 'kneeL', 'shinL', 'footL', -1),
    };
  }

  /**
   * Turns a joint so that what was straight ahead, up and to the right of it
   * points these three ways, whatever it hangs from is doing. That has to have
   * been settled, and so then is this.
   */
  aim(joint: number, ahead: Point, up: Point, right: Point): void {
    const { parent } = this.hide.joints[joint]!;
    const f = this.frames;
    const p = parent * 12;
    // Back into the frame of what it hangs from, whose own axes are the columns of it, made longer by its size.
    const k = parent < 0 ? 1 : Math.hypot(f[p]!, f[p + 4]!, f[p + 8]!) || 1;
    const of = (axis: number, v: Point): number => (parent < 0 ? v[axis]! : (f[p + axis]! * v[0] + f[p + 4 + axis]! * v[1] + f[p + 8 + axis]! * v[2]) / k);
    const pitch = Math.asin(Math.max(-1, Math.min(1, of(1, ahead))));
    this.bend(joint, Math.atan2(-of(1, right), of(1, up)), Math.atan2(-of(2, ahead), of(0, ahead)), pitch);
    this.settle(joint);
  }

  /** Puts whatever goes with a joint somewhere that has nothing to do with what it hangs from: `middle` of it at a place, and what was straight ahead of it along `way`. */
  put(joint: number, middle: Point, [x, y, z]: Point, way: Point): void {
    const ahead = unit(way);
    const right = unit(Math.abs(ahead[1]) > 0.99 ? [0, 0, 1] : cross(ahead, [0, 1, 0]));
    const up = cross(right, ahead);
    this.frames.set(
      [0, 1, 2].flatMap((axis) => {
        const row = [ahead[axis]!, up[axis]!, right[axis]!] as const;
        return [...row, [x, y, z][axis]! - dot(row, middle)];
      }),
      joint * 12,
    );
  }

  /** Which way something that goes along with a joint points now. */
  turned(joint: number, [x, y, z]: Point): Point {
    const [f, j] = [this.frames, joint * 12];
    return unit([f[j]! * x + f[j + 1]! * y + f[j + 2]! * z, f[j + 4]! * x + f[j + 5]! * y + f[j + 6]! * z, f[j + 8]! * x + f[j + 9]! * y + f[j + 10]! * z]);
  }

  /** Which way the upper half of a limb goes. */
  along(name: 'armR' | 'armL' | 'legR' | 'legL'): Point {
    return this.turned(this.limbs[name].top, DOWN);
  }

  /** Puts a wrist or an ankle at a place, or as near to it as it goes, with the bend in it out towards `pole`. */
  limb(name: 'armR' | 'armL' | 'legR' | 'legL', to: Point, pole: Point): void {
    const { top, half, low, end, upper, lower, folds } = this.limbs[name];
    const { at, parent } = this.hide.joints[top]!;
    const from = this.at(parent, at);
    const way = sub(to, from);
    const along = length(way) < 1e-4 ? DOWN : unit(way);
    const far = Math.max(Math.abs(upper - lower) + 0.06, Math.min((upper + lower) * 0.998, length(way)));
    let out = add(pole, along, -dot(pole, along));
    if (length(out) < 1e-3) out = add([folds === 1 ? -1 : 1, 0, 0], along, -dot([folds === 1 ? -1 : 1, 0, 0], along));
    out = unit(out);
    const cos = Math.max(-1, Math.min(1, (upper * upper + far * far - lower * lower) / (2 * upper * far)));
    const corner = add(add(from, along, upper * cos), out, upper * Math.sqrt(1 - cos * cos));
    const [first, second] = [unit(sub(corner, from)), unit(sub(add(from, along, far), corner))];
    const hinge = unit(cross(out, along));
    const right: Point = folds === 1 ? hinge : [-hinge[0], -hinge[1], -hinge[2]];
    const up: Point = [-first[0], -first[1], -first[2]];
    this.aim(top, unit(cross(up, right)), up, right);
    const fold = (Math.acos(Math.max(-1, Math.min(1, dot(first, second)))) * folds) / 2;
    this.bend(half, 0, 0, fold);
    this.settle(half);
    this.bend(low, 0, 0, fold);
    this.settle(low);
    this.settle(end);
  }

  /** Turns a hand so that its fingers go one way and its palm faces another, and closes it this much, 0 to 1. */
  hand(side: Side, fingers: Point, palm: Point, closed: number): void {
    const { named } = this.hide;
    const z = side === 'R' ? 1 : -1;
    const up = unit([-fingers[0], -fingers[1], -fingers[2]]);
    const flat = add(palm, up, -dot(palm, up));
    const inward = length(flat) < 1e-3 ? unit(cross(up, [1, 0, 0])) : unit(flat);
    const right: Point = [-inward[0] * z, -inward[1] * z, -inward[2] * z];
    this.aim(named[`hand${side}`]!, unit(cross(up, right)), up, right);
    const [knuckles, ends] = [named[`fingers${side}`]!, named[`tips${side}`]!];
    this.bend(knuckles, closed * 1.35 * z, 0, 0);
    this.settle(knuckles);
    this.bend(ends, closed * 1.5 * z, 0, 0);
    this.settle(ends);
  }

  /** Turns a foot: which way its toes go, round to the right, and how far they are up. */
  foot(side: Side, round: number, toes: number): void {
    const [c, s, cp, sp] = [Math.cos(round), Math.sin(round), Math.cos(toes), Math.sin(toes)];
    const ahead: Point = [c * cp, sp, s * cp];
    const right: Point = [-s, 0, c];
    this.aim(this.hide.named[`foot${side}`]!, ahead, cross(right, ahead), right);
  }
}
