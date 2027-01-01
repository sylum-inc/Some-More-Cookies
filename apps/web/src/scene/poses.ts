/**
 * How somebody at the fire is holding themselves.
 *
 * What they are doing is turned into places and directions: where the hips are,
 * where each hand is and which way its palm is, where the feet are, where the
 * eyes go. Those are eased from what they were to what is wanted, and then the
 * joints are bent to fit. So nobody jumps from one thing to the next, and there
 * is nothing anywhere that says how to get from standing to sitting.
 *
 * Everything is in the frame they stand in, straight ahead being +X and their
 * right +Z, in metres of somebody 1.75 m tall.
 */

import { approach, clamp, lerp, type Vec3 } from '@somemore/sim';
import type { Gesture, Posture, Presence } from '@somemore/protocol';
import { footfall, glance } from '../render/animalMaker.js';
import { Figure, type Side } from '../render/limbs.js';
import { BONES, type Thing } from '../render/person.js';
import { add, cross, dot, unit, type Point } from '../render/tubes.js';

/** What they are doing, which is all that how they hold themselves is worked out from. */
export interface Deed {
  /** Seconds, and their own number, so that no two of them do anything together. */
  readonly time: number;
  readonly own: number;
  /** How fast they are going, metres a second, and how many strides they have done. */
  readonly speed: number;
  readonly beat: number;
  readonly posture: Posture;
  readonly activity: Presence['activity'];
  /** How high what they are sitting on is, or what they have their back against. On the ground it is nothing. */
  readonly seat: number;
  readonly gesture: { readonly kind: Gesture; readonly since: number } | null;
  readonly speaking: boolean;
  /** Which way the eyes go: round to the right of where they are facing, and up. */
  readonly look: readonly [round: number, up: number];
  /** Whether they are facing the fire and near enough to feel it. */
  readonly warm: boolean;
  /** The marshmallow on the end of their stick, the top of the stump, or the front of the machine, when they are busy with it. */
  readonly at: Point | null;
  /** Both hands and both feet on the rungs of a ladder, right and then left, for somebody who is up one. */
  readonly rungs?: { readonly hands: readonly [Point, Point]; readonly feet: readonly [Point, Point] } | null;
  /** The middle of the fire, for anybody with something to throw on it. */
  readonly fire: Point;
  /** What they have with them. */
  readonly lamp: boolean;
  readonly pack: number;
  readonly mug: boolean;
}

/* How they are holding themselves ------------------------------------------- */

const PARTS = {
  /** Where the hips are, and how they and the chest are turned: over to the right, to the left, and up at the front. */
  hips: 3, lean: 3, bend: 3,
  /** Round to the right, up, and over to the right. */
  look: 3,
  handR: 3, elbowR: 3, fingersR: 3, palmR: 3, closedR: 1,
  handL: 3, elbowL: 3, fingersL: 3, palmL: 3, closedL: 1,
  footR: 3, kneeR: 3, toesR: 2,
  footL: 3, kneeL: 3, toesL: 2,
} as const;
type Part = keyof typeof PARTS;

const AT = {} as Record<Part, number>;
let many = 0;
for (const part of Object.keys(PARTS) as Part[]) {
  AT[part] = many;
  many += PARTS[part];
}

class Hold {
  readonly all = new Float32Array(many);

  set(part: Part, ...values: readonly number[]): void {
    this.all.set(values, AT[part]);
  }

  get(part: Part): Point {
    const i = AT[part];
    return [this.all[i]!, this.all[i + 1]!, this.all[i + 2]!];
  }

  one(part: Part, i = 0): number {
    return this.all[AT[part] + i]!;
  }

  /** Some of the way from what it says to something else. */
  towards(part: Part, k: number, ...values: readonly number[]): void {
    values.forEach((value, i) => (this.all[AT[part] + i] = lerp(this.all[AT[part] + i]!, value, k)));
  }
}

const sideways = (side: Side): 1 | -1 => (side === 'R' ? 1 : -1);

/** An arm: where its wrist is, which way the elbow is out, which way the fingers go and the palm faces, and how far it is closed. */
function arm(hold: Hold, side: Side, wrist: Point, elbow: Point, fingers: Point, palm: Point, closed = 0.25): void {
  const z = sideways(side);
  const over = ([x, y, across]: Point): readonly number[] => [x, y, across * z];
  hold.set(`hand${side}`, ...over(wrist));
  hold.set(`elbow${side}`, ...over(elbow));
  hold.set(`fingers${side}`, ...over(fingers));
  hold.set(`palm${side}`, ...over(palm));
  hold.set(`closed${side}`, closed);
}

/** A fist closed on something that goes along `way`, with the middle of it at a place. Not mirrored: a place is a place. */
function grasp(hold: Hold, side: Side, at: Point, way: Point, elbow: Point, down: Point = [0.25, -1, 0]): void {
  const z = sideways(side);
  const along = unit(way);
  const fingers = unit(add(down, along, -dot(down, along)));
  const palm = z === 1 ? cross(along, fingers) : cross(fingers, along);
  const wrist = add(add(at, fingers, -BONES.grip), palm, -BONES.palm);
  hold.set(`hand${side}`, ...wrist);
  hold.set(`elbow${side}`, elbow[0], elbow[1], elbow[2] * z);
  hold.set(`fingers${side}`, ...fingers);
  hold.set(`palm${side}`, ...palm);
  hold.set(`closed${side}`, 0.86);
}

function legs(hold: Hold, right: Point, left: Point, knees: readonly [ahead: number, up: number, out: number], toes: readonly [right: number, left: number, up?: number]): void {
  hold.set('footR', ...right);
  hold.set('footL', ...left);
  hold.set('kneeR', ...knees);
  hold.set('kneeL', knees[0], knees[1], -knees[2]);
  hold.set('toesR', toes[0], toes[2] ?? 0);
  hold.set('toesL', toes[1], toes[2] ?? 0);
}

const ANKLE = BONES.hip[1] - BONES.thigh - BONES.shin;
/** How high an ankle is with the toes of that foot turned under, and the middle of somebody's hips over what they are sitting on: they give a little. */
const TUCKED = 0.2;
const SITS = 0.135;
/** How much lower a shoulder is than on somebody standing up. */
const lower = ({ posture, seat }: Deed): number => (posture === 'seated' ? seat + SITS - 0.936 : 0);
const breath = ({ time, own }: Deed): number => Math.sin(time * 1.4 + own * 6.3);

/** What they do with their hands when there is nothing they have to be doing with them. */
type Idle = 'pockets' | 'warm' | 'folded' | 'sides' | 'hip' | 'mug';

/** Which of these it is just now. One of them goes on for a good while. */
function idly({ time, own }: Deed, of: readonly Idle[]): Idle {
  return of[Math.min(of.length - 1, Math.floor((glance(time, own, 19, 9) * 0.5 + 0.5) * of.length))]!;
}

function handsStanding(hold: Hold, deed: Deed, idle: Idle): void {
  const slow = Math.sin(deed.time * 0.7 + deed.own * 9);
  switch (idle) {
    case 'warm': {
      // Held out to it with the palms down, and turned over now and then.
      const over = glance(deed.time, deed.own, 5, 4) > 0.55 ? -1 : 1;
      for (const side of ['R', 'L'] as const) arm(hold, side, [0.33, 1.02 + slow * 0.012, 0.13], [-0.35, -1, 0.3], [0.9, 0.18, -0.05], [0.3 * over, -0.9 * over, -0.1], 0.1);
      return;
    }
    case 'folded':
      arm(hold, 'R', [0.2, 1.12, -0.07], [0.25, -0.75, 0.9], [-0.1, 0.12, -1], [-1, 0, 0], 0.2);
      arm(hold, 'L', [0.225, 1.07, -0.09], [0.25, -0.75, 0.9], [-0.25, -0.05, -1], [-1, 0, 0], 0.4);
      return;
    case 'hip':
      arm(hold, 'R', [0.02, 0.99, 0.2], [-0.6, 0, 1], [0.6, -0.5, -0.65], [-0.3, 0, -1], 0.3);
      arm(hold, 'L', [0.03, 0.86, 0.235], [-1, 0, 0.35], [0.08, -1, 0], [-0.2, 0, -1], 0.3);
      return;
    case 'mug': {
      // Up to the mouth every so often, and down again.
      const sip = glance(deed.time, deed.own, 4.2, 7) > 0.35 ? 1 : 0;
      arm(hold, 'R', [0.05, 0.95, 0.12], [-0.8, -0.1, 0.8], [0.5, -0.8, -0.2], [0, 0, -1], 0.3);
      grasp(hold, 'L', [0.27 - sip * 0.1, 1.13 + sip * 0.33, -0.1 + sip * 0.08], [-0.15, 1, 0.1], [-0.3, -0.9, 0.7], [0.6, 0, 1]);
      return;
    }
    case 'sides':
      for (const side of ['R', 'L'] as const) arm(hold, side, [0.035, 0.865, 0.23], [-1, 0, 0.3], [0.1, -1, 0], [-0.15, 0, -1], 0.3);
      return;
    default:
      // In the pockets of whatever they have on, so what is drawn is the arms.
      for (const side of ['R', 'L'] as const) arm(hold, side, [0.06, 0.95, 0.13], [-0.8, -0.1, 0.75], [0.5, -0.8, -0.3], [0, 0, -1], 0.3);
  }
}

function standing(hold: Hold, deed: Deed): void {
  // On one leg more than the other, and after a while on the other.
  const on = glance(deed.time, deed.own, 13, 2) > 0 ? 1 : -1;
  const air = breath(deed);
  hold.set('hips', -0.006, 0.9465, 0.024 * on);
  hold.set('lean', -0.04 * on, 0, 0);
  hold.set('bend', 0.055 * on, 0, -0.035 + air * 0.012);
  const free = (side: 1 | -1): Point => (side === on ? [-0.012, ANKLE, 0.098 * side] : [0.07, ANKLE, 0.13 * side]);
  legs(hold, free(1), free(-1), [1, 0, 0.2], [on === 1 ? 0.18 : 0.42, on === 1 ? -0.42 : -0.18]);
  handsStanding(hold, deed, idly(deed, deed.warm ? (deed.mug ? ['warm', 'pockets', 'mug', 'mug', 'warm'] : ['warm', 'pockets', 'folded', 'warm', 'hip']) : ['pockets', 'folded', 'sides', 'hip', 'pockets']));
}

/** Both feet, the swing of both arms, and what the hips do about it. */
function walking(hold: Hold, deed: Deed, k: number): void {
  const { beat, speed } = deed;
  // Somebody who has just stopped is still part of the way through one.
  const long = clamp(speed / Math.max(stridesAt(speed), 0.5), 0.3, 1.7) * 0.29;
  const step = (side: Side): void => {
    const c = beat + (side === 'R' ? 0 : 0.5);
    const z = sideways(side);
    const [x, up] = footfall(c, 0.6, long * 2, 0.1);
    const phase = c - Math.floor(c);
    // Down on the heel, flat, and off the toe.
    const [roll, off] = phase < 0.6 ? [phase / 0.6, true] : [(phase - 0.6) / 0.4, false];
    const toes = off ? (roll < 0.2 ? 0.28 * (1 - roll / 0.2) : roll > 0.6 ? (-0.62 * (roll - 0.6)) / 0.4 : 0) : lerp(-0.62, 0.28, roll);
    const heel = off && roll > 0.6 ? (0.085 * (roll - 0.6)) / 0.4 : off ? 0 : 0.085 * (1 - roll);
    hold.towards(`foot${side}`, k, x - 0.03, ANKLE + up + heel, 0.075 * z);
    hold.towards(`toes${side}`, k, 0.06 * z, toes);
    hold.towards(`knee${side}`, k, 1, 0, 0.08 * z);
  };
  step('R');
  step('L');
  const turn = Math.cos(beat * Math.PI * 2);
  const bob = Math.cos(beat * Math.PI * 4);
  hold.towards('hips', k, 0, 0.918 - bob * 0.016, 0.012 * Math.sin(beat * Math.PI * 2));
  hold.towards('lean', k, 0, turn * 0.07, -0.02);
  hold.towards('bend', k, 0, -turn * 0.14, -0.06);
  for (const side of ['R', 'L'] as const) {
    const z = sideways(side);
    const swing = -turn * z * long * 0.52;
    const lamp = side === 'L' && deed.lamp;
    if (lamp) continue;
    hold.towards(`hand${side}`, k, 0.05 + swing, 0.885 + Math.abs(swing) * 0.22, 0.225 * z);
    hold.towards(`elbow${side}`, k, -1, -0.1, 0.35 * z);
    hold.towards(`fingers${side}`, k, 0.25 + swing, -1, 0);
    hold.towards(`palm${side}`, k, -0.1, 0, -z);
    hold.towards(`closed${side}`, k, 0.45);
  }
}

/** Strides a second, both feet being one, at this many metres a second. */
export const stridesAt = (speed: number): number => (speed < 0.05 ? 0 : 0.52 + 0.3 * speed);

function seated(hold: Hold, deed: Deed): void {
  const air = breath(deed);
  if (deed.seat < 0.1) {
    // On the ground, with their arms round their knees.
    hold.set('hips', -0.1, SITS + 0.03, 0);
    hold.set('lean', 0, 0, 0.12);
    hold.set('bend', 0, 0, -0.5 + air * 0.012);
    legs(hold, [0.4, ANKLE, 0.13], [0.44, ANKLE, -0.12], [0.8, 1, 0.12], [0.12, -0.12]);
    arm(hold, 'R', [0.36, 0.42, 0.03], [-0.2, -0.3, 1], [0.2, -0.35, -1], [-1, 0, 0], 0.35);
    arm(hold, 'L', [0.38, 0.385, 0.02], [-0.2, -0.3, 1], [0.2, -0.2, -1], [-1, 0, 0], 0.45);
    return;
  }
  hold.set('hips', -0.02, deed.seat + SITS, 0);
  hold.set('lean', 0, 0, -0.06);
  const idle = idly(deed, deed.mug ? ['mug', 'folded', 'mug', 'warm'] : ['folded', 'warm', 'folded', 'pockets']);
  const forward = idle === 'folded' ? -0.55 : idle === 'warm' ? -0.4 : -0.2;
  hold.set('bend', 0, 0, forward + air * 0.012);
  legs(hold, [0.46, ANKLE, 0.17], [0.38, ANKLE, -0.15], [0.7, 1, 0.12], [0.2, -0.16]);
  if (idle === 'folded') {
    // Elbows on their knees and their hands together.
    arm(hold, 'R', [0.5, 0.56, 0.025], [-0.25, -0.5, 1], [0.7, -0.6, -0.32], [-0.1, 0, -1], 0.5);
    arm(hold, 'L', [0.515, 0.565, 0.022], [-0.25, -0.5, 1], [0.7, -0.52, -0.36], [-0.1, 0, -1], 0.6);
  } else if (idle === 'warm') {
    for (const side of ['R', 'L'] as const) arm(hold, side, [0.55, 0.72 + Math.sin(deed.time * 0.6 + deed.own * 7) * 0.012, 0.14], [-0.3, -1, 0.5], [0.95, 0.25, -0.05], [0.35, -0.9, -0.1], 0.1);
  } else if (idle === 'mug') {
    const sip = glance(deed.time, deed.own, 4.2, 7) > 0.4 ? 1 : 0;
    grasp(hold, 'L', lerped([0.4, 0.66, -0.05], [0.2, 1.0, -0.02], sip), [-0.12 * sip, 1, 0], [-0.3, -0.9, 0.8], [0.6, 0, 1]);
    arm(hold, 'R', [0.32, 0.62, 0.13], [-0.4, -0.4, 1], [0.8, -0.3, -0.5], [-0.1, -0.7, -0.6], 0.25);
  } else {
    // A hand on each knee.
    for (const side of ['R', 'L'] as const) arm(hold, side, [0.3, 0.6, 0.17], [-0.6, -0.1, 0.9], [0.85, -0.45, -0.05], [-0.2, -1, 0], 0.25);
  }
}

const lerped = (a: Point, b: Point, k: number): Point => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Down on their right knee with a stick out over the coals. */
function roasting(hold: Hold, deed: Deed): void {
  const air = breath(deed);
  hold.set('hips', -0.1, 0.5, 0.02);
  hold.set('lean', 0, -0.1, -0.12);
  hold.set('bend', 0, 0.08, -0.36 + air * 0.01);
  hold.set('footL', 0.22, ANKLE, -0.16);
  hold.set('kneeL', 0.7, 1, -0.2);
  hold.set('toesL', -0.12, 0);
  hold.set('footR', -0.43, TUCKED, 0.12);
  hold.set('kneeR', 0.8, -1, 0.16);
  hold.set('toesR', 0.05, -1.1);
  const end = deed.at ?? [0.9, 0.42, 0];
  // Further out and higher up with it, and not by as much.
  const fist: Point = [0.36 + clamp(end[0] - 0.9, -0.2, 0.2) * 0.4, 0.66 + clamp(end[1] - 0.42, -0.2, 0.3) * 0.45, 0.15 + clamp(end[2], -0.3, 0.3) * 0.4];
  grasp(hold, 'R', fist, add(end, fist, -1), [-0.5, -0.6, 0.9], [0.2, -1, -0.5]);
  // The other one is on the knee that is up.
  arm(hold, 'L', [0.2, 0.575, 0.15], [-0.4, -0.3, 1], [0.85, -0.5, 0.05], [-0.3, -1, 0], 0.3);
}

/** Down on their heels over something on the ground. */
function crouching(hold: Hold, deed: Deed): void {
  hold.set('hips', -0.16, 0.3, 0);
  hold.set('lean', 0, 0, -0.16);
  hold.set('bend', 0, 0, -0.5 + breath(deed) * 0.012);
  legs(hold, [0.08, ANKLE + 0.02, 0.15], [0.02, ANKLE + 0.05, -0.15], [0.9, 0.75, 0.3], [0.25, -0.25, -0.12]);
  arm(hold, 'R', [0.4, 0.42, 0.07], [-0.3, -0.2, 1], [0.75, -0.6, -0.3], [-0.1, -0.5, -0.9], 0.35);
  arm(hold, 'L', [0.36, 0.38, 0.1], [-0.3, -0.2, 1], [0.7, -0.65, -0.3], [-0.1, -0.5, -0.9], 0.4);
}

/** On both knees at the stump, with their hands over what is on it. */
function building(hold: Hold, deed: Deed): void {
  const [x, y, z] = deed.at ?? [0.6, 0.34, 0];
  hold.set('hips', -0.14, 0.49, 0);
  hold.set('lean', 0, 0, -0.1);
  hold.set('bend', 0, 0, -0.42 + breath(deed) * 0.01);
  legs(hold, [-0.38, TUCKED, 0.1], [-0.4, TUCKED, -0.1], [1, -0.7, 0.16], [0.03, -0.03, -1.15]);
  // One hand to and fro between what is laid out and what is being built, and the other steadying it.
  const fetch = clamp(Math.sin(deed.time * 1.9 + deed.own * 5) * 1.7, -1, 1) * 0.5 + 0.5;
  arm(hold, 'R', [x - 0.1 + fetch * 0.02, y + 0.13 + Math.sin(fetch * Math.PI) * 0.07, z + 0.05 + fetch * 0.13], [-0.4, -0.2, 1], [0.7, -0.75, -0.35], [0.05, -0.8, -0.6], 0.42);
  arm(hold, 'L', [x - 0.12, y + 0.11, 0.08 - z], [-0.4, -0.2, 1], [0.75, -0.6, -0.3], [0.05, -0.75, -0.7], 0.4);
}

/** Up at the machine, with a hand on it. */
function working(hold: Hold, deed: Deed): void {
  standing(hold, deed);
  const [x, y, z] = deed.at ?? [0.5, 1.05, 0.1];
  const press = glance(deed.time, deed.own, 1.6, 3) > 0 ? 0.035 : 0;
  hold.set('bend', 0, 0.1, -0.2);
  arm(hold, 'R', [x - 0.17 + press, y - 0.02, z], [-0.5, -0.8, 0.8], [1, 0.12, -0.05], [0.1, -0.9, -0.3], 0.35);
  arm(hold, 'L', [0.1, 0.96, 0.2], [-0.7, 0.05, 1], [0.6, -0.6, -0.5], [-0.3, 0, -1], 0.3);
}

/** Having one: it goes to their mouth, and stays there for as long as a bite takes. */
const BITE_S = 5.2;
export function bite({ time, own }: Pick<Deed, 'time' | 'own'>): number {
  const c = ((time + own * 9) % BITE_S) / BITE_S;
  return c < 0.12 ? c / 0.12 : c < 0.24 ? 1 : c < 0.38 ? 1 - (c - 0.24) / 0.14 : 0;
}

function eating(hold: Hold, deed: Deed): void {
  const up = bite(deed);
  const low = lower(deed);
  const far = deed.posture === 'seated' && deed.seat > 0.1 ? 0.1 : 0;
  // Pinched, with the back of the hand out and the fingers across in front of them.
  arm(hold, 'R', lerped([0.27 + far, 1.13 + low, 0.14], [0.168 + far * 1.5, 1.468 + low - far * 0.6, 0.128], up), [-0.2, -0.9, 0.9], lerped([0.62, 0.35, -0.7], [0.12, 0.42, -0.9], up), lerped([-0.5, 0.45, -0.6], [-0.9, 0.2, 0], up), 0.3);
  if (deed.posture !== 'seated') arm(hold, 'L', [0.06, 0.95, 0.13], [-0.8, -0.1, 0.75], [0.5, -0.8, -0.3], [0, 0, -1], 0.3);
}

/** On their back, looking at the sky with a hand behind their head. */
function lying(hold: Hold, deed: Deed): void {
  hold.set('hips', 0, 0.125, 0);
  hold.set('lean', 0, 0, 1.42);
  hold.set('bend', 0, 0, 0.02 + breath(deed) * 0.012);
  legs(hold, [0.82, 0.1, 0.11], [0.62, ANKLE, -0.12], [0.3, 1, 0.1], [0.5, -0.3, 1.1]);
  hold.set('toesL', -0.2, 0.05);
  arm(hold, 'R', [-0.62, 0.1, 0.12], [0.2, 0.1, 1], [-0.3, 0, -1], [0, 1, 0], 0.2);
  arm(hold, 'L', [-0.16, 0.27, 0.05], [0, -0.2, 1], [0.35, -0.1, -1], [0, -1, 0], 0.2);
}

/** On the ground with their back against a log, looking at the sky over the fire. */
function leaning(hold: Hold, deed: Deed): void {
  hold.set('hips', 0, SITS + 0.045, 0);
  hold.set('lean', 0, 0, 0.62);
  hold.set('bend', 0, 0, 0.16 + breath(deed) * 0.012);
  legs(hold, [0.5, ANKLE, 0.15], [0.58, ANKLE, -0.13], [0.5, 1, 0.14], [0.22, -0.26]);
  arm(hold, 'R', [-0.5, 0.66, 0.13], [-0.4, 0.2, 1], [-0.35, 0.1, -1], [0.7, 0.7, 0], 0.2);
  arm(hold, 'L', [0.02, 0.36, 0.05], [-0.3, -0.5, 1], [0.35, -0.1, -1], [-0.3, -1, 0], 0.2);
}
/** How far up they are looking, that being what it is for. */
const AT_THE_SKY = 0.7;

/** In warm water up to the chest of them, with an arm along the edge. */
function soaking(hold: Hold, deed: Deed): void {
  hold.set('hips', 0, deed.seat + SITS, 0);
  hold.set('lean', 0, 0, 0.2);
  hold.set('bend', 0, 0, breath(deed) * 0.014);
  legs(hold, [0.55, ANKLE + 0.05, 0.12], [0.6, ANKLE + 0.05, -0.12], [0.6, 1, 0.1], [0.1, -0.1, 0.3]);
  for (const side of ['R', 'L'] as const) arm(hold, side, [0.12, deed.seat + 0.52, 0.42], [-0.5, -0.3, 0.8], [0.5, -0.1, 0.4], [0, -1, 0], 0.15);
}

/** Up a ladder, and close in to it. */
function climbing(hold: Hold, deed: Deed, { hands, feet }: NonNullable<Deed['rungs']>): void {
  hold.set('hips', 0.01, 0.93, 0);
  hold.set('lean', 0, 0, -0.07);
  hold.set('bend', 0, 0, -0.03 + breath(deed) * 0.012);
  // On the ball of it, with the heel out behind.
  const ankle = ([x, y, z]: Point): Point => [x - 0.13, y + ANKLE, z];
  legs(hold, ankle(feet[0]), ankle(feet[1]), [1, 0, 0.3], [0.08, -0.08]);
  grasp(hold, 'R', hands[0], [0, 0, -1], [-0.5, -1, 0.45], [0.2, 1, 0]);
  grasp(hold, 'L', hands[1], [0, 0, 1], [-0.5, -1, 0.45], [0.2, 1, 0]);
}

/** Two hands at their mouth. */
function calling(hold: Hold, deed: Deed): void {
  standing(hold, deed);
  hold.set('bend', 0, 0, 0.06);
  for (const side of ['R', 'L'] as const) arm(hold, side, [0.115, 1.45, 0.115], [0.1, -0.9, 1], [0.75, 0.55, -0.35], [0.1, 0.1, -1], 0.22);
}

/** Something held up to both eyes. */
function peering(hold: Hold, deed: Deed): void {
  standing(hold, deed);
  for (const side of ['R', 'L'] as const) grasp(hold, side, [0.15, 1.615, 0.045 * sideways(side)], [-1, 0.05, 0], [0.1, -1, 0.7], [0, 1, -0.2 * sideways(side)]);
}

/* What is over in a moment -------------------------------------------------- */

/** How long each of the things said without words goes on for, seconds. Sitting down goes on until something else does. */
export const GESTURE_S: Readonly<Record<Gesture, number>> = {
  wave: 2.6,
  high_five: 1.9,
  fist_bump: 1.8,
  sit: 0,
  stand: 0,
  point: 2.6,
  applaud: 2.8,
  toss_stick: 1.7,
  offer_food: 3.2,
  photograph: 2.4,
};
/** When in taking a picture the picture is taken, and when in a throw it leaves the hand. */
export const SHUTTER_S = 1.25;
export const LETS_GO_S = 0.62;
/** How long it is in the air, and how far anybody throws one. */
const FLIES_S = 0.55;
const THROWS_M = 5;

function gesturing(hold: Hold, deed: Deed): void {
  const { gesture } = deed;
  if (!gesture) return;
  const { kind, since } = gesture;
  const low = lower(deed);
  switch (kind) {
    case 'wave': {
      const to = Math.sin(since * 12.5);
      arm(hold, 'R', [0.12, 1.66 + low, 0.33 + to * 0.07], [0, -0.6, 1], [0.05, 1, to * 0.42], [1, 0, 0], 0.05);
      return;
    }
    case 'high_five': {
      const hit = clamp(1 - Math.abs(since - 0.75) / 0.25, 0, 1);
      arm(hold, 'R', [0.24 + hit * 0.2, 1.6 + low, 0.17], [-0.2, -0.8, 1], [0.05, 1, 0], [1, 0, 0], 0.05);
      return;
    }
    case 'fist_bump': {
      const hit = clamp(1 - Math.abs(since - 0.75) / 0.25, 0, 1);
      arm(hold, 'R', [0.36 + hit * 0.12, 1.2 + low, 0.12], [-0.4, -0.8, 0.8], [1, 0, 0], [0, -1, -0.1], 1);
      return;
    }
    case 'point':
      arm(hold, 'R', [0.47, 1.34 + low, 0.16], [-0.1, -1, 0.5], [1, 0.02, 0], [0, -0.7, -0.7], 0.12);
      return;
    case 'applaud': {
      const apart = Math.abs(Math.sin(since * 13)) * 0.075;
      for (const side of ['R', 'L'] as const) arm(hold, side, [0.27, 1.16 + low, 0.045 + apart], [-0.3, -0.8, 1], [0.75, 0.65, -0.12], [0, 0, -1], 0.08);
      return;
    }
    case 'toss_stick': {
      // Back, and through, and it has gone by the time the arm is out in front.
      const k = since < 0.4 ? -clamp(since / 0.4, 0, 1) : clamp((since - 0.4) / 0.24, 0, 1) * 2 - 1;
      arm(hold, 'R', [0.06 + k * 0.36, 0.93 + low + Math.max(0, k) * 0.24, 0.23], [-1, -0.2, 0.5], [0.3 + k * 0.7, -0.7 + k * 0.7, 0], [0.2, 0.4, -0.9], since < LETS_GO_S ? 0.8 : 0.15);
      return;
    }
    case 'offer_food':
      arm(hold, 'R', [0.4, 1.09 + low, 0.1], [-0.3, -1, 0.5], [1, 0.16, -0.05], [-0.1, 1, -0.1], 0.18);
      return;
    case 'photograph':
      grasp(hold, 'R', [0.155, 1.61 + low, 0.05], [-1, 0.02, 0], [0.1, -1, 0.75], [0, 1, -0.15]);
      // And the other under it.
      arm(hold, 'L', [0.13, 1.49 + low, 0.055], [0.1, -1, 0.6], [0.5, 0.75, -0.3], [-0.1, 0.5, -0.9], 0.45);
      return;
    default:
  }
}

/* Putting it together ------------------------------------------------------- */

/** How quickly each part of them gets to where it is going, and how quickly in the middle of something quick. */
const SETTLES = 6.5;
const QUICK = 17;
/** And for what has hold of something that is going by them as they climb. */
const HOLDS = 45;
/** And no more than this, metres or radians a second, however far there is to go: nobody is on their back one moment and on their feet the next. */
const MOST: Partial<Readonly<Record<Part, number>>> = { hips: 0.85, lean: 2.2, bend: 2.2, footR: 3.4, footL: 3.4, handR: 4.5, handL: 4.5 };
/** But a foot that is walking goes a good deal faster than whoever it belongs to, and a hand that is waving than one that is not. */
const STRIDES = 4;
const WAVES = 2;
const HANDS: readonly Part[] = ['handR', 'elbowR', 'fingersR', 'palmR', 'closedR', 'handL', 'elbowL', 'fingersL', 'palmL', 'closedL'];
const BODY: readonly Part[] = ['hips', 'lean', 'bend'];
const FEET: readonly Part[] = ['footR', 'kneeR', 'toesR', 'footL', 'kneeL', 'toesL'];

/** Somebody, and how they are holding themselves just now. */
export class Bearing {
  private readonly now = new Hold();
  private readonly wanted = new Hold();
  private held = false;
  /** How much of a walk it is, 0 to 1. It takes a step to get into. */
  private pace = 0;

  constructor(readonly figure: Figure) {}

  /** What they are after doing whatever it is for this many more seconds. */
  hold(deed: Deed, dt: number): void {
    const { wanted, now } = this;
    const { posture, activity, gesture } = deed;
    const { rungs } = deed;
    if (rungs) climbing(wanted, deed, rungs);
    else if (posture === 'soaking') soaking(wanted, deed);
    else if (posture === 'lying') (deed.seat > 0.1 ? leaning : lying)(wanted, deed);
    else if (activity === 'roasting' && deed.at) roasting(wanted, deed);
    else if (activity === 'assembling' && deed.at) building(wanted, deed);
    else if (activity === 'machine' && deed.at) working(wanted, deed);
    else if (posture === 'seated') seated(wanted, deed);
    else if (posture === 'crouching') crouching(wanted, deed);
    else if (posture === 'calling') calling(wanted, deed);
    else if (posture === 'peering') peering(wanted, deed);
    else standing(wanted, deed);
    if (activity === 'eating' && !rungs && (posture === 'standing' || posture === 'seated')) eating(wanted, deed);
    const going = rungs ? 0 : clamp(deed.speed / 0.4, 0, 1);
    const pace = (this.pace = this.held ? approach(this.pace, going, 6, dt) : going);
    // Down at the way in front of them.
    if (deed.lamp && posture !== 'lying') grasp(wanted, 'L', [0.24, 1.0, -0.2], [1, -0.4, 0.05], [-1, -0.4, 0.4]);
    if (pace > 0.01 && posture === 'standing') walking(wanted, deed, pace);
    gesturing(wanted, deed);
    wanted.set('look', deed.look[0], posture === 'lying' && deed.seat > 0.1 ? AT_THE_SKY : deed.look[1], 0);

    const strides = pace > 0.6 && posture === 'standing';
    const ease = (parts: readonly Part[], rate: number, quicker: number): void => {
      for (const part of parts) {
        const most = (MOST[part] ?? Infinity) * dt * quicker;
        for (let i = AT[part]; i < AT[part] + PARTS[part]; i++) {
          const [is, to] = [now.all[i]!, wanted.all[i]!];
          now.all[i] = this.held ? is + clamp(approach(is, to, rate, dt) - is, -most, most) : to;
        }
      }
    };
    ease(HANDS, rungs ? HOLDS : gesture || strides ? QUICK : SETTLES, rungs || gesture ? WAVES : 1);
    ease(BODY, strides ? QUICK * 1.3 : SETTLES, 1);
    ease(FEET, rungs ? HOLDS : strides ? QUICK * 1.3 : SETTLES, rungs || strides ? STRIDES : 1);
    ease(['look'], 7, 1);
    this.held = true;
    this.bend(deed);
  }

  /** They are not on their feet: down on the ground or on something, or part of the way up from it. */
  get down(): boolean {
    return this.held && this.now.one('hips', 1) < ON_THEIR_FEET_M;
  }

  private bend(deed: Deed): void {
    const { figure, now } = this;
    const { named } = figure.hide;
    const j = (name: string): number => named[name]!;
    figure.clear();
    this.carry(deed);
    figure.size[j('head')] = HEAD_SIZE;
    figure.size[j('lids')] = blinking(deed) ? 1 : 0;
    figure.size[j('mouth')] = mouth(deed);

    const [hx, hy, hz] = now.get('hips');
    const root = j('root');
    figure.shift(root, hx - BONES.hips[0], hy - BONES.hips[1], hz - BONES.hips[2]);
    figure.bend(root, ...now.get('lean'));
    figure.settle(root);
    const [roll, yaw, pitch] = now.get('bend');
    for (const name of ['waist', 'chest']) {
      figure.bend(j(name), roll / 2, yaw / 2, pitch / 2);
      figure.settle(j(name));
    }
    // The eyes are level whatever the back of them is doing, and the neck is half way between the two.
    const [round, up] = now.get('look');
    const gaze = (joint: number, a: number, b: number, k: number): void => {
      const ahead: Point = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      const right: Point = [-Math.sin(a), 0, Math.cos(a)];
      const tall = cross(right, ahead);
      const lean = this.lying(now) * k;
      // Somebody on their back is looking up without having to lift their head to do it.
      figure.aim(joint, ...tipped(ahead, tall, right, lean));
    };
    gaze(j('neck'), round * 0.5, up * 0.5 + (now.one('lean', 2) + pitch) * 0.45, 1);
    gaze(j('head'), round, up, 1);
    figure.settle(j('lids'));
    figure.settle(j('mouth'));
    figure.settle(j('pack'));

    for (const side of ['R', 'L'] as const) {
      figure.limb(`arm${side}`, now.get(`hand${side}`), now.get(`elbow${side}`));
      figure.hand(side, now.get(`fingers${side}`), now.get(`palm${side}`), clamp(now.one(`closed${side}`), 0, 1));
      figure.limb(`leg${side}`, now.get(`foot${side}`), now.get(`knee${side}`));
      figure.foot(side, now.one(`toes${side}`), now.one(`toes${side}`, 1));
    }
    // What hangs down round the tops of the legs goes half of the way that they do.
    const thighs = add(figure.along('legR'), figure.along('legL'));
    const trunk = figure.turned(root, [0, -1, 0]);
    const hang = unit(add(unit(thighs), trunk, 0.9));
    figure.aim(j('hem'), unit(cross([-hang[0], -hang[1], -hang[2]], [0, 0, 1])), [-hang[0], -hang[1], -hang[2]], [0, 0, 1]);
    for (const thing of ['smore', 'camera', 'lamp', 'mug', 'twig'] as const) figure.settle(j(thing));
    this.fly(deed);
  }

  /** A stick on its way to the fire, end over end. */
  private fly({ gesture, fire }: Deed): void {
    const { figure } = this;
    const { grip } = figure.person;
    const twig = figure.hide.named['twig']!;
    if (gesture?.kind !== 'toss_stick') return;
    const k = (gesture.since - LETS_GO_S) / FLIES_S;
    if (k < 0) {
      this.leaves = figure.at(twig, grip);
      return;
    }
    const far = Math.hypot(fire[0], fire[2]);
    const to: Point = far > THROWS_M ? [fire[0] * (THROWS_M / far), 0.05, fire[2] * (THROWS_M / far)] : fire;
    const [x, y, z] = lerped(this.leaves, to, k);
    const over = 0.4 - k * 7;
    figure.put(twig, grip, [x, y + 4 * k * (1 - k) * 0.38, z], [Math.cos(over) * (fire[0] / far), Math.sin(over), Math.cos(over) * (fire[2] / far)]);
  }
  private leaves: Point = [0.4, 1.2, 0.2];

  private lying(hold: Hold): number {
    return clamp((hold.one('lean', 2) - 0.5) / 0.9, 0, 1) * 1.35;
  }

  /** What they have in their hands, and on their back. */
  private carry(deed: Deed): void {
    const { figure } = this;
    const { gesture, posture } = deed;
    const has: Record<Thing, number> = {
      pack: deed.pack,
      lamp: deed.lamp ? 1 : 0,
      smore: (deed.activity === 'eating' && !gesture && (posture === 'standing' || posture === 'seated')) || gesture?.kind === 'offer_food' ? 1 : 0,
      camera: gesture?.kind === 'photograph' || posture === 'peering' ? 1 : 0,
      mug: 0,
      twig: gesture?.kind === 'toss_stick' && gesture.since < LETS_GO_S + FLIES_S ? 1 : 0,
    };
    if (deed.mug && !deed.lamp && !gesture && deed.activity === 'idle' && deed.speed < 0.3) {
      const idle = posture === 'seated' && deed.seat > 0.1 ? idly(deed, ['mug', 'folded', 'mug', 'warm']) : posture === 'standing' && deed.warm ? idly(deed, ['warm', 'pockets', 'mug', 'mug', 'warm']) : null;
      if (idle === 'mug') has.mug = 1;
    }
    for (const thing of Object.keys(has) as Thing[]) figure.size[figure.hide.named[thing]!] = has[thing];
    this.has = has;
  }

  /** Whether they have each of these about them just now, or how much of it there is. */
  has: Readonly<Record<Thing, number>> = { pack: 0, lamp: 0, smore: 0, camera: 0, mug: 0, twig: 0 };
}

/** How high the middle of somebody's hips is once they could take a step. */
const ON_THEIR_FEET_M = 0.76;

/** A little more head than life, or there is no face on it from across a fire. */
const HEAD_SIZE = 1.09;

const tipped = (ahead: Point, up: Point, right: Point, by: number): readonly [Point, Point, Point] => {
  const [c, s] = [Math.cos(by), Math.sin(by)];
  return [add([ahead[0] * c, ahead[1] * c, ahead[2] * c], up, s), add([up[0] * c, up[1] * c, up[2] * c], ahead, -s), right];
};

/** Whether their eyes are shut just now, which they are for a tenth of a second every few. */
export function blinking({ time, own }: Pick<Deed, 'time' | 'own'>): boolean {
  const every = 3.4 + own * 1.7;
  const n = Math.floor(time / every + own);
  const at = (Math.sin(n * 91.7 + own * 40) * 0.5 + 0.5) * 0.6 * every;
  const c = (time / every + own - n) * every;
  return c > at && c < at + 0.14;
}

/** How far open their mouth is: talking, or with something in it. */
export function mouth(deed: Pick<Deed, 'time' | 'own' | 'speaking' | 'activity' | 'posture'>): number {
  const { time, own } = deed;
  if (deed.speaking) return Math.max(0, Math.sin(time * 17 + own * 5) * 0.6 + Math.sin(time * 7.3) * 0.5) * 1.1;
  if (deed.posture === 'calling') return 1.2;
  if (deed.activity !== 'eating') return 0;
  const up = bite(deed);
  if (up > 0) return up;
  // Chewing, for a while after.
  const c = ((time + own * 9) % BITE_S) / BITE_S;
  return c < 0.8 ? Math.max(0, Math.sin(time * 14)) * 0.45 : 0;
}

/** Where a place in the world is to somebody standing here and facing this way, in the metres they are written in. */
export function inTheirFrame(place: Readonly<Vec3>, stands: Readonly<Vec3>, facing: number, scale: number): Point {
  const [dx, dz] = [place.x - stands.x, place.z - stands.z];
  const [c, s] = [Math.cos(facing), Math.sin(facing)];
  return [(dx * c + dz * s) / scale, (place.y - stands.y) / scale, (dz * c - dx * s) / scale];
}
