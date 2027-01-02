/**
 * Everything that goes about on four legs, from a mouse to a moose.
 *
 * They are one body with different numbers in it. What makes a fox of it is how
 * long its muzzle is against its ears, how high it stands off the ground, what
 * its tail does and how it is marked, and each of those is a line in
 * `animalBeasts.ts`.
 */

import { lerp } from '@somemore/sim';
import { footfall, glance, type AnimalModel, type Body, type Cells, type Doing, type Hoop, type Pose, type Size } from './animalMaker.js';
import { fur, paintEye, type Coat } from './animalSheet.js';
import type { Ink } from './sheet.js';
import type { Point } from './tubes.js';

export interface Quad {
  /** Height at the shoulder, metres. Every other size is in these. */
  readonly tall: number;
  /** Breast to rump. */
  readonly long: number;
  /** How high its rump stands against its shoulder, and how far its back is humped or hollow. */
  readonly rump?: number;
  readonly arch?: number;
  readonly chest: Size;
  readonly waist: Size;
  readonly haunch: Size;
  readonly neck: { readonly long: number; readonly up: number; readonly size: Size };
  readonly head: { readonly long: number; readonly size: Size; readonly down?: number };
  readonly muzzle: { readonly long: number; readonly size: Size; readonly nose?: number };
  readonly ear: { readonly long: number; readonly wide: number; readonly out?: number; readonly back?: number; readonly round?: boolean };
  /** An ear with a bit out of it: the left one, and as a share of it. */
  readonly notch?: number;
  readonly leg: { readonly thick: number; readonly ankle: number; readonly foot: number; readonly apart?: number };
  /** Legs folded under it, with long hind feet, like a mouse or a hare. */
  readonly folded?: boolean;
  readonly tail: {
    readonly long: number;
    /** Half its thickness from the root to the tip. */
    readonly thick: readonly number[];
    /** Which way it goes from the rump, radians up from straight out behind, and how much more so in each half. */
    readonly up: number;
    readonly curl?: number;
    /** How deep it is against how wide. */
    readonly flat?: number;
  };
  readonly eye: { readonly wide: number; readonly set?: number; readonly forward?: number };
  /** How it goes when it is not in a hurry, and what it does when it stops. */
  readonly goes: 'walks' | 'bounds' | 'hops';
  readonly rests: 'stands' | 'sits' | 'crouches' | 'sits up' | 'rears' | 'feeds';
  /** In the water, this much of its height is under it. */
  readonly swims?: number;
  /** How many sides its body has, and its legs. */
  readonly sides?: number;
  readonly legSides?: number;
  readonly shine: Ink | null;
  readonly coat: {
    readonly body: Coat;
    readonly head: Coat;
    readonly leg: Coat;
    readonly tail: Coat;
    readonly ear: Coat;
    readonly inside?: Coat;
    readonly eye?: Ink;
    readonly rough?: number;
  };
  /** Horns, webs, and whatever else only it has, and what they are painted with. */
  readonly wears?: {
    readonly wants: Readonly<Record<string, readonly [number, number]>>;
    readonly coats: Readonly<Record<string, Coat>>;
    make(body: Body, cells: Cells, at: Parts, which: number): void;
    /** What it does with them. */
    move?(pose: Pose, doing: Doing): void;
  };
}

/** Where the parts of one are, metres, for what is hung on them. */
export interface Parts {
  readonly tall: number;
  readonly rump: Point;
  readonly withers: Point;
  readonly breast: Point;
  readonly neck: Point;
  /** Where the head turns, the top of it, the end of the nose, and which way it points. */
  readonly head: Point;
  readonly crown: Point;
  readonly nose: Point;
  readonly down: number;
  readonly headWide: number;
}

/** Nose to the ground, for one that has to get down to it: how far its back tips, and its shoulders after that, and its neck, radians. */
const NOSE_DOWN = { tip: 0.14, flex: 0.22, neck: 0.9 } as const;

/** Where each ring of a head comes on its cell, so that whoever paints a mask knows where the eyes are. */
export const HEAD = { neck: 0, nape: 0.3, crown: 0.46, brow: 0.62, muzzle: 0.72, nose: 0.94 } as const;

function parts(q: Quad): Parts {
  const { tall: T, long, neck, head, muzzle } = q;
  const front = long / 2;
  const base: Point = [(front - 0.1) * T, (1 - neck.size[1] * 0.95) * T, 0];
  const turn: Point = [base[0] + Math.cos(neck.up) * neck.long * T, base[1] + Math.sin(neck.up) * neck.long * T, 0];
  const down = head.down ?? 0.15;
  const ahead = (far: number, up = 0): Point => [turn[0] + (Math.cos(down) * far + Math.sin(down) * up) * T, turn[1] + (Math.cos(down) * up - Math.sin(down) * far) * T, 0];
  return {
    tall: T,
    rump: [-front * T, (q.rump ?? 1) * T, 0],
    withers: [front * 0.7 * T, T, 0],
    breast: [front * T, (1 - q.chest[1]) * T, 0],
    neck: base,
    head: turn,
    crown: ahead(head.long * 0.45, head.size[1]),
    nose: ahead(head.long + muzzle.long, -head.size[1] * 0.3),
    down,
    headWide: head.size[0] * T,
  };
}

export function quad(q: Quad): AnimalModel {
  const T = q.tall;
  const front = q.long / 2;
  const rump = q.rump ?? 1;
  const arch = q.arch ?? 0;
  const at = (x: number, y: number, z = 0): Point => [x * T, y * T, z * T];
  const size = ([wide, deep]: Size, k = 1): Size => [wide * T * k, deep * T * k];
  const apart = q.leg.apart ?? q.chest[0] * 0.62;
  const spot = parts(q);
  const hips: Point = at(-front + 0.16, rump - q.haunch[1] * 1.1);
  const tailAt: Point = at(-front + 0.02, rump - q.haunch[1] * 0.55);
  /** How long its legs are, which is how far it goes at a stride. */
  const legLong = q.folded ? 0.62 * T : 0.6 * T;
  /** How low it can get its hips, and how far back it is leaning by the time its front feet are still on the ground. */
  const seatHigh = (q.haunch[1] * 0.92 + 0.02) * T;
  const sitTip = ((): number => {
    const [x, y] = [front - 0.26 - (-front + 0.16), 0.6 - hips[1] / T];
    let [low, high] = [0, 1.3];
    for (let i = 0; i < 16; i++) {
      const tip = (low + high) / 2;
      if (seatHigh / T + Math.sin(tip) * x + Math.cos(tip) * y < 0.6) low = tip;
      else high = tip;
    }
    return low;
  })();

  const build = (body: Body, cells: Cells, which: number): void => {
    body.stand(hips);
    const waistAt: Point = at(-0.06 * q.long, (rump + 1) / 2 + arch - q.waist[1]);
    body.joint('chest', waistAt);
    body.joint('neck', spot.neck, 'chest');
    body.joint('head', spot.head, 'neck');

    const { neck, head, muzzle } = q;
    body.skin(
      [
        { at: at(-front - 0.03, rump - q.haunch[1] * (q.folded ? 1.15 : 0.85)), size: size(q.haunch, q.folded ? 0.34 : 0.42) },
        ...(q.folded ? [{ at: at(-front + 0.03, rump - q.haunch[1] * 1.06), size: size(q.haunch, 0.76) }] : []),
        { at: at(-front + 0.13, rump - q.haunch[1]), size: size(q.haunch) },
        { at: waistAt, size: size(q.waist) },
        { at: at(front * 0.42, 1 + arch * 0.45 - q.chest[1]), size: size(q.chest), joint: 'chest' },
        { at: at(front * 0.84, 0.985 - q.chest[1] * 0.96), size: size(q.chest, 0.84), joint: 'chest' },
        { at: [spot.neck[0] + 0.03 * T, spot.neck[1], 0], size: size(neck.size, 1.18), joint: 'neck' },
      ],
      cells['coat']!,
      { sides: q.sides ?? 6, closed: false, shades: true },
    );

    const { down } = spot;
    const ahead = (far: number, up = 0): Point => [spot.head[0] + (Math.cos(down) * far + Math.sin(down) * up) * T, spot.head[1] + (Math.cos(down) * up - Math.sin(down) * far) * T, 0];
    // The top of the muzzle is lower than the top of the head, by most of what it is shallower.
    const drop = -(head.size[1] - muzzle.size[1]) * 0.55;
    const nose = muzzle.nose ?? 0.5;
    body.skin(
      [
        { at: spot.neck, size: size(neck.size, 1.14), joint: 'neck', down: HEAD.neck },
        { at: [(spot.neck[0] + spot.head[0]) / 2, (spot.neck[1] + spot.head[1]) / 2, 0], size: size(neck.size), joint: 'neck', down: 0.16 },
        { at: ahead(-0.02), size: size([head.size[0] * 0.78, head.size[1] * 0.86]), joint: 'head', down: HEAD.nape },
        { at: ahead(head.long * 0.42), size: size(head.size), joint: 'head', down: HEAD.crown },
        { at: ahead(head.long * 0.88, drop * 0.25), size: size([head.size[0] * 0.8, head.size[1] * 0.8]), joint: 'head', down: HEAD.brow },
        { at: ahead(head.long * 1.06, drop * 0.9), size: size(muzzle.size), joint: 'head', down: HEAD.muzzle },
        { at: ahead(head.long + muzzle.long * 0.9, drop * 1.05), size: size(muzzle.size, (1 + nose) * 0.44), joint: 'head', down: HEAD.nose },
        { at: ahead(head.long + muzzle.long, drop), size: size(muzzle.size, nose * 0.62), joint: 'head', down: 1 },
      ],
      cells['head']!,
      { sides: q.sides ?? 6, closedAtStart: false, shades: true },
    );

    // Ears, cupped: a fold down the middle, and the inside of it to the front.
    for (const side of [1, -1] as const) {
      const name = side > 0 ? 'earR' : 'earL';
      const { long, wide, out = 0.35, back = 0.12, round } = q.ear;
      const root = ahead(head.long * 0.34, head.size[1] * 0.72);
      const foot: Point = [root[0], root[1], side * head.size[0] * 0.62 * T];
      body.joint(name, foot, 'head');
      const bit = which === 0 && side < 0 ? (q.notch ?? 0) : 0;
      const on = (across: number, up: number, cup: number): Point => {
        const [w, h] = [across * wide * T, up * long * T];
        return [foot[0] - Math.sin(back) * h + cup * wide * T, foot[1] + Math.cos(back) * Math.cos(out) * h - side * Math.sin(out) * w * 0.5, foot[2] + side * Math.sin(out) * h + w];
      };
      const tip = round ? 0.62 : 0.06;
      body.of(name, () => {
        const inside = { under: cells['ear']!, up: [1, 0.2, side * 0.4] as Point };
        for (const half of [1, -1] as const) {
          const cut = bit > 0 && half === -side ? bit : 0;
          const edge: (readonly [Point, number, number])[] = [
            [on(0, 0, -0.22), 0.5, 1],
            [on(half * 0.5, 0, 0.1), 0.5 + half * 0.5, 1],
            [on(half * 0.5 * (round ? 1.05 : 0.86), 0.5, 0.06), 0.5 + half * 0.46, 0.5],
            ...(cut > 0
              ? ([[on(half * 0.42, 0.7, 0.03), 0.5 + half * 0.4, 0.3], [on(half * (0.42 - cut), 0.76, 0), 0.5 + half * 0.1, 0.24], [on(half * 0.24, 0.86, 0), 0.5 + half * 0.24, 0.14]] as const)
              : []),
            [on(half * 0.5 * tip, 1, 0), 0.5 + half * 0.5 * tip, 0],
            [on(0, round ? 1.06 : 1, -0.04), 0.5, 0],
          ];
          body.leaf(edge, cells['inside'] ?? cells['ear']!, inside);
        }
      });
    }

    body.of('head', () => {
      const { wide, set = 0.5, forward = 0.35 } = q.eye;
      for (const side of [1, -1] as const) {
        const eyeAt = ahead(head.long * 0.8, head.size[1] * 0.26);
        body.eye([eyeAt[0], eyeAt[1], side * head.size[0] * (0.62 + set * 0.36) * T], [forward, 0.12, side], wide * T, cells['eye']!);
      }
    });

    legs(body, cells);
    tail(body, cells);
    q.wears?.make(body, cells, spot, which);
  };

  const legs = (body: Body, cells: Cells): void => {
    const { thick, ankle, foot } = q.leg;
    const cell = cells['leg']!;
    for (const side of [1, -1] as const) {
      const [fz, hz] = [side * apart, side * apart * (q.folded ? 1.15 : 1)];
      const f = `front${side > 0 ? 'R' : 'L'}`;
      const h = `hind${side > 0 ? 'R' : 'L'}`;
      const fx = front - 0.26;
      const hx = -front + 0.2;
      const sides = q.legSides ?? 4;
      const toe = (x: number, z: number, joint: string): Hoop => ({ at: at(x + foot, ankle * 0.7, z), size: size([ankle * 1.15, ankle * 0.7]), joint });
      if (q.folded) {
        // Elbows tucked in, and a hind leg that is mostly haunch and foot.
        body.leg(f, at(fx, 0.5, fz), at(fx - 0.06, 0.26, fz), at(fx + 0.03, 0.05, fz), 'chest');
        body.skin([
          { at: at(fx, 0.52, fz * 0.9), size: size([thick * 1.2, thick * 1.5]), joint: f },
          { at: at(fx - 0.06, 0.26, fz), size: size([thick * 0.8, thick * 0.9]), joint: `${f}2` },
          { at: at(fx + 0.02, 0.06, fz), size: size([ankle, ankle]), joint: `${f}2` },
          { at: at(fx + 0.03 + foot * 0.45, 0.03, fz), size: size([ankle * 0.9, ankle * 0.6]), joint: `${f}2` },
        ], cell, { sides, closedAtStart: false });
        body.leg(h, at(hx, 0.5, hz), at(hx + 0.2, 0.28, hz * 1.12), at(hx - 0.04, 0.07, hz * 1.12));
        body.skin([
          { at: at(hx - 0.02, 0.66, hz * 0.8), size: size([thick * 1.5, thick * 2]), joint: h },
          { at: at(hx + 0.08, 0.42, hz * 1.08), size: size([thick * 1.55, thick * 2.5]), joint: h },
          { at: at(hx + 0.18, 0.24, hz * 1.12), size: size([thick * 0.9, thick * 1.3]), joint: `${h}2` },
          { at: at(hx - 0.04, 0.08, hz * 1.12), size: size([ankle * 1.1, ankle * 1.1]), joint: `${h}2` },
        ], cell, { sides, closedAtStart: false, closed: false });
        // The long foot, which stays flat to the ground whatever the rest of the leg does.
        body.joint(`${h}3`, at(hx - 0.04, 0.05, hz * 1.12), `${h}2`);
        body.of(`${h}3`, () => body.skin([
          { at: at(hx - 0.07, 0.05, hz * 1.12), size: size([ankle, ankle * 0.8]) },
          { at: at(hx + foot * 0.8, 0.045, hz * 1.12), size: size([ankle * 1.2, ankle * 0.7]) },
          { at: at(hx + foot * 1.7, 0.03, hz * 1.12), size: size([ankle * 0.9, ankle * 0.4]) },
        ], cell, { sides, back: [0, 1, 0] }));
        continue;
      }
      body.leg(f, at(fx, 0.6, fz), at(fx + 0.02, 0.29, fz), at(fx - 0.01, 0, fz), 'chest');
      body.skin([
        { at: at(fx - 0.01, 0.68, fz * 0.92), size: size([thick * 1.35, thick * 2.1]), joint: f },
        { at: at(fx - 0.01, 0.48, fz), size: size([thick * 1.05, thick * 1.3]), joint: f },
        { at: at(fx + 0.02, 0.29, fz), size: size([thick * 0.78, thick * 0.86]), joint: `${f}2` },
        { at: at(fx - 0.01, 0.07, fz), size: size([ankle, ankle]), joint: `${f}2` },
        toe(fx - 0.01, fz, `${f}2`),
      ], cell, { sides, closedAtStart: false });
      body.leg(h, at(hx, 0.64 * rump, hz), at(hx - 0.13, 0.3 * rump, hz), at(hx - 0.05, 0, hz));
      body.skin([
        { at: at(hx, 0.76 * rump, hz * 0.86), size: size([thick * 1.5, thick * 2.5]), joint: h },
        { at: at(hx + 0.05, 0.54 * rump, hz), size: size([thick * 1.3, thick * 2.1]), joint: h },
        { at: at(hx - 0.07, 0.38 * rump, hz), size: size([thick * 0.8, thick]), joint: h },
        { at: at(hx - 0.13, 0.29 * rump, hz), size: size([thick * 0.62, thick * 0.74]), joint: `${h}2` },
        { at: at(hx - 0.05, 0.07, hz), size: size([ankle, ankle]), joint: `${h}2` },
        toe(hx - 0.05, hz, `${h}2`),
      ], cell, { sides, closedAtStart: false });
    }
  };

  const tail = (body: Body, cells: Cells): void => {
    const { long, thick, up, curl = 0, flat = 1 } = q.tail;
    if (long <= 0) return;
    const pieces = thick.length - 1;
    let from = tailAt;
    let parent = 'root';
    const hoops: Hoop[] = [];
    for (let i = 0; i <= pieces; i++) {
      const name = `tail${Math.floor((i * 3) / (pieces + 1)) + 1}`;
      if (!body.joints.some((joint) => joint.name === name)) {
        body.joint(name, from, parent);
        parent = name;
      }
      hoops.push({ at: from, size: size([thick[i]!, thick[i]! * flat]), joint: name });
      const angle = up + curl * ((i + 0.5) / pieces);
      const step = (long * T) / pieces;
      from = [from[0] - Math.cos(angle) * step, from[1] + Math.sin(angle) * step, 0];
    }
    body.skin(hoops, cells['tail']!, { sides: 5 });
  };

  /** The steepest its tail can come off it, from this high up, and go along the ground and not into it. */
  const tailLies = (high: number): number => {
    const { long, thick, curl = 0 } = q.tail;
    const pieces = thick.length - 1;
    for (let angle = -1.3; angle < 0.6; angle += 0.08) {
      let [y, lowest] = [high, Infinity];
      for (let i = 0; i < pieces; i++) {
        y += (Math.sin(angle + (curl * (i + 0.5)) / pieces) * long) / pieces;
        lowest = Math.min(lowest, y - thick[i + 1]!);
      }
      if (lowest > 0) return angle;
    }
    return 0.6;
  };

  const beats = (speed: number): number => {
    const hurry = speed / Math.sqrt(9.8 * legLong);
    const bounding = q.goes !== 'walks' || hurry > 1.5;
    const far = bounding ? (q.goes === 'hops' ? 4.6 : 3) : hurry < 0.5 ? 1.25 : 1.9;
    return speed / (legLong * far * (0.75 + 0.35 * Math.min(2, hurry)));
  };

  const pose = (p: Pose, doing: Doing): void => {
    const { time, own, speed, beat, rest, look: [yaw, pitch], alarm, interest, aloft, slope, lean } = doing;
    const J = p.hide.named;
    p.clear();
    const hurry = speed / Math.sqrt(9.8 * legLong);
    const going = Math.min(1, hurry * 9);
    const bounding = q.goes !== 'walks' || hurry > 1.5;
    const still = rest * (1 - going);
    const breath = Math.sin(time * (1.7 + alarm * 5) + own * 6) * 0.012;
    let [drop, tip, flex] = [0, 0, 0];
    let up = 0;
    if (bounding) {
      const c = beat - Math.floor(beat);
      const air = Math.sin(Math.PI * 2 * (c - 0.12));
      const high = q.goes === 'hops' ? 0.95 : 0.34;
      up = Math.max(0, air) * high * legLong * going * Math.min(1.4, 0.5 + hurry * 0.5);
      tip = Math.cos(Math.PI * 2 * (c - 0.08)) * (q.goes === 'hops' ? 0.16 : 0.24) * going;
      flex = -Math.cos(Math.PI * 2 * (c - 0.05)) * (q.goes === 'hops' ? 0.12 : 0.34) * going;
    } else {
      up = Math.abs(Math.sin(Math.PI * 2 * beat)) * 0.03 * legLong * going;
    }

    // What it settles into, when it has nothing to put its nose to.
    const down = (doing.nose ?? 0) * (1 - alarm);
    const seat = still * (1 - alarm) * (1 - down);
    let arms = 0;
    const hipHigh = hips[1];
    if (q.rests === 'sits') {
      drop = -(hipHigh - seatHigh) * seat;
      tip += sitTip * seat;
      flex += 0.16 * seat;
    } else if (q.rests === 'crouches') {
      drop = -hipHigh * (q.folded ? 0.3 : 0.42) * seat;
    } else if (q.rests === 'sits up' || q.rests === 'rears') {
      const rears = q.rests === 'rears';
      // Up to look at you, and down again after a bit.
      const upright = rears ? seat * Math.max(0, Math.min(1, glance(time, own, 5, 3) * 3 + 1.2)) : seat;
      drop = rears ? hipHigh * 0.12 * upright : -hipHigh * 0.2 * upright;
      tip += (rears ? 1.28 : 0.95) * upright;
      arms = upright;
    }
    // The ground is further down than its neck is long, so its shoulders go after it.
    tip -= NOSE_DOWN.tip * down;
    flex -= NOSE_DOWN.flex * down;
    // Two feet are enough for some.
    if (q.goes === 'hops') tip += 0.42;
    if (q.swims) drop -= q.swims * T;
    // Flat to the ground, when it does not like it.
    drop -= hipHigh * 0.22 * alarm * (1 - going) * (q.swims ? 0 : 1);

    p.shift(J['root']!, 0, drop + up, 0);
    p.bend(J['root']!, lean, 0, tip + slope);
    p.bend(J['chest']!, 0, yaw * 0.1, flex);
    p.size[J['chest']!] = 1 + breath;
    p.settle(J['root']!);
    const haunches = !q.folded && (q.rests === 'sits' || q.rests === 'sits up') ? seat : 0;
    if (haunches > 0.02) {
      // Haunches forward, and the foot flat along the ground beside its front ones.
      for (const leg of p.hide.legs.filter((_, i) => i % 2 === 1)) {
        const down = Math.atan2(leg.footAt[1] - leg.kneeAt[1], leg.footAt[0] - leg.kneeAt[0]);
        p.bend(leg.hip, 0, 0, (1.42 - tip) * haunches);
        p.bend(leg.knee, 0, 0, (-down - 1.42) * haunches);
        p.settle(leg.hip);
        p.settle(leg.knee);
      }
      // And the rest of it wherever that leaves it.
      const { knee, footAt } = p.hide.legs[1]!;
      p.shift(J['root']!, 0, drop + up - (p.at(knee, footAt)[1] - q.leg.ankle * T) * haunches, 0);
      p.settle(J['root']!);
    }
    p.settle(J['chest']!);

    const level = -(tip + flex + slope);
    // Its nose down to something, and then up again to look about.
    const feeding = q.rests === 'feeds' ? still * Math.max(0, Math.min(1, 0.8 + Math.sin(time * 0.36 + own * 6) * 2)) * (1 - alarm) * 1.15 : 0;
    const nosing = Math.max(NOSE_DOWN.neck * down, feeding || (still > 0.6 || interest > 0.7 ? 0 : Math.max(0, glance(time, own, 1.9, 5)) * 0.5 * (1 - alarm)));
    p.bend(J['neck']!, 0, yaw * 0.42, level * 0.55 + pitch * 0.4 - nosing + alarm * 0.12);
    p.bend(J['head']!, glance(time, own, 2.6, 1) * 0.12 * interest, yaw * 0.5, level * 0.4 + pitch * 0.6 - nosing * 0.5);
    for (const [name, side, salt] of [['earR', 1, 7], ['earL', -1, 8]] as const) {
      const flick = glance(time, own, 0.35, salt) > 0.93 ? 0.5 : 0;
      p.bend(J[name]!, -side * alarm * 0.5, side * flick, alarm * 1.05 - interest * 0.08 + flick * 0.3);
    }

    const swim = q.swims ? 1 : 0;
    const stride = legLong * (bounding ? 1.1 : 0.95) * going;
    const [duty, lift] = bounding ? [0.36, 0.34] : hurry < 0.5 ? [0.62, 0.2] : [0.46, 0.3];
    const phases = bounding ? [0.42, 0, 0.5, 0.06] : hurry < 0.5 ? [0.25, 0.5, 0.75, 0] : [0, 0.5, 0.5, 0];
    // Right front, right hind, left front, left hind, as they were made.
    p.hide.legs.forEach((leg, i) => {
      const hind = i % 2 === 1;
      const [fx, fy] = footfall(beat + phases[i]!, duty, stride, lift * legLong * going);
      if (aloft > 0.5 || swim) {
        // Spread wide in the air, and paddling in the water.
        const paddle = Math.sin((time * 1.6 + (i % 3) * 0.5) * Math.PI * 2) * 0.4 * swim;
        const out = (i < 2 ? -1 : 1) * 1.25 * aloft;
        p.bend(leg.hip, out, 0, (hind ? -0.35 : 0.5) * aloft + paddle);
        p.bend(leg.knee, 0, 0, (hind ? -0.3 : 0.1) * aloft - Math.abs(paddle) * 0.5);
        return;
      }
      if (!hind && (arms > 0.02 || q.goes === 'hops')) {
        // Hands held in front of its chest.
        const held = q.goes === 'hops' ? 1 : arms;
        p.bend(leg.hip, 0, 0, -0.5 * held - tip * 0.1);
        p.bend(leg.knee, 0, 0, 1.5 * held + Math.sin(time * 9 + own * 5) * 0.12 * held * interest);
        return;
      }
      if (hind && haunches > 0.02) return;
      // Its front feet stay under its shoulders, wherever they have got to.
      const under = hind ? 0 : (p.at(J['chest']!, leg.hipAt)[0] - leg.hipAt[0]) * (1 - going);
      p.reach(leg, leg.footAt[0] + fx + under, leg.footAt[1] + fy + Math.max(0, up - lift * legLong * 0.2));
      const flat = hind ? J[i === 1 ? 'hindR3' : 'hindL3'] : undefined;
      // Flat on the ground, and pointing down when it is off it.
      if (flat !== undefined) p.bend(flat, 0, 0, -(tip + slope) - p.turn[leg.hip * 3 + 2]! - p.turn[leg.knee * 3 + 2]! - Math.min(0.9, (fy + up) / (legLong * 0.4)));
    });

    // The tail follows, and says what it thinks.
    const wag = Math.sin(time * 1.3 + own * 9) * 0.16 + glance(time, own, 1.4, 11) * 0.12;
    const lies = haunches > 0.02 ? tailLies(p.at(J['root']!, tailAt)[1] / T) : 0;
    for (let i = 1; i <= 3; i++) {
      const joint = J[`tail${i}`];
      if (joint === undefined) continue;
      // One that is held up over the back streams out behind when it runs, and
      // curls away again at the end of it when it is sitting.
      const held = q.tail.up > 0.8;
      const trail = held
        ? (i === 1 ? -tip * 0.75 * (1 - going) + 0.85 * going : (i === 3 ? 0.8 : 0.1) * (1 - going) + 0.24 * going)
        : i === 1 ? lerp(-(tip + flex) * 0.8 + going * 0.1 - alarm * 0.2, q.tail.up - tip - lies, haunches) : glance(time, own, 0.9, 12 + i) * 0.06;
      p.bend(joint, 0, wag * (i === 1 ? 0.8 : 0.6) * (1 - alarm * 0.7) * (swim ? 2 : 1), trail);
    }
    q.wears?.move?.(p, doing);
    p.settleAll();
  };

  return {
    wants: { coat: [36, 36], head: [28, 36], leg: [12, 24], tail: [16, 28], ear: [10, 10], inside: [10, 10], eye: [4, 4], ...q.wears?.wants },
    longM: (q.long + q.neck.long + q.head.long + q.muzzle.long + q.tail.long * 0.6) * T,
    shine: q.shine,
    paint(put, cells, rng) {
      const { body, head, leg, tail: brush, ear, inside = ear, eye, rough } = q.coat;
      for (const [name, coat] of Object.entries({ coat: body, head, leg, tail: brush, ear, inside, ...q.wears?.coats })) fur(put, cells[name]!, rng.split(name), coat, rough);
      paintEye(put, cells['eye']!, eye);
    },
    build,
    beats,
    pose,
  };
}
