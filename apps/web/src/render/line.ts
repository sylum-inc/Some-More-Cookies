/**
 * The line at Copperline Halt: four hundred metres of it each way, and what
 * there is where it stops.
 *
 * "Dead level, because a railway made it level." By the platform it goes along
 * with the ground, evened out by whoever laid it. Out past the campsite there
 * is a bank under it, and that metre is the only topography for kilometres.
 */

import { RAIL_M } from '@somemore/sim';
import { CELLS as C } from './landmarkSheet.js';
import type { Made } from './landmarkMaker.js';
import { sub, type Point } from './tubes.js';

type Build = (m: Made) => void;
const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** How far to its middle, from the way in, which runs beside it. */
export const TRACK_ASIDE_M = -7.4;
/** And likewise to either side of the platform, which is between the two; and along it, to where that starts and stops. */
export const PLATFORM = { near: -4.65, far: -6.32, from: -16, to: 24 } as const;
/** Half way between the rails, and how high the tops of them are over the bed. */
const HALF_GAUGE_M = 0.72;
export const RAIL_TOP_M = 0.32;
/** How far it goes. */
export const LINE_M = 400;
/** The part of it that is laid as one piece with the platform, and with sleepers that have a side to them. */
const NEAR = { from: -58, to: 59, every: 1.5 } as const;
/** Out there: how high the ground is, how high the bed of the line is, and where it goes up to that. */
export const OUT_THERE = { groundM: 0.42, bedM: 1.3, from: 58, to: 110 } as const;

/** What is across it, from the middle to either side: flat for as far as the sleepers are long, and then down to where the ballast stops. Metres, and from the bed. */
export const BALLAST = { flatM: 0.86, topM: 0.13, footM: 1.55, lowM: -0.12 } as const;
export const overBed = (aside: number): number => {
  const { flatM, topM, footM, lowM } = BALLAST;
  return topM + (lowM - topM) * Math.min(1, Math.max(0, (Math.abs(aside) - flatM) / (footM - flatM)));
};

const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How high the bed is this far out, given the ground along the middle of it. */
export function bedOver(groundAlong: (out: number) => number, out: number): number {
  const up = ease(OUT_THERE.from, OUT_THERE.to, Math.abs(out));
  if (up >= 1) return OUT_THERE.bedM;
  let sum = 0;
  for (const k of [-6, -3, 0, 3, 6]) sum += groundAlong(out + k);
  return (sum / 5) * (1 - up) + OUT_THERE.bedM * up;
}

/** The ground beside the line, evened out the way whoever laid it had to. */
export const graded = ({ spot }: Made, out: number, aside: number): number => {
  let sum = 0;
  for (const k of [-6, -3, 0, 3, 6]) {
    const at = spot.trail(out + k, aside);
    sum += spot.level?.(...at) ?? spot.ground(...at);
  }
  return sum / 5;
};

/** Which way the line runs, as a turn from the way this faces. */
export const lineYaw = (m: Made): number => {
  const [a, b] = [m.spot.trail(0, 0), m.spot.trail(1, 0)];
  return Math.atan2(b[0] - a[0], b[1] - a[1]);
};

/** A place on the line: so far out, so far to the right of the middle, so far over the bed. */
type On = (out: number, aside: number, up: number) => Point;
const onLineOf = ({ spot }: Made): On => {
  const known = new Map<number, number>();
  const ground = (far: number): number => {
    const at = spot.trail(far, TRACK_ASIDE_M);
    return spot.level?.(...at) ?? spot.ground(...at);
  };
  return (out, aside, up) => {
    let bed = known.get(out);
    if (bed === undefined) known.set(out, (bed = bedOver(ground, out)));
    const [x, z] = spot.trail(out, TRACK_ASIDE_M + aside);
    return [x, bed + up, z];
  };
};

/**
 * Two rails, from one place to another. Rust down the sides, and a bright line
 * along the top of each, because that is the whole picture of this place: two
 * lines of light going away until they are one.
 */
function layRails(m: Made, at: On, outs: readonly number[]): void {
  const yaw = lineYaw(m);
  const [low, high] = [Math.min(outs[0]!, outs.at(-1)!), Math.max(outs[0]!, outs.at(-1)!)];
  for (const side of [-1, 1] as const) {
    const aside = side * HALF_GAUGE_M;
    for (const [i, out] of outs.slice(1).entries()) {
      m.tube({ rings: [outs[i]!, out].map((o) => ({ at: at(o, aside, 0.255), wide: 0.05, deep: 0.09 })), back: [0, 1, 0], sides: 4, cell: C.rail });
    }
    m.tinted([1.5, 1.56, 1.62], () => m.cloth(outs.map((out) => [at(out, aside + 0.025, RAIL_TOP_M + 0.002), at(out, aside - 0.025, RAIL_TOP_M + 0.002)]), C.steel));
    // Where one stops and the next begins, a plate down each side of the two of them, and a gap.
    const half = side < 0 ? 0.5 : 0;
    for (let out = (Math.ceil(low / RAIL_M + half) - half) * RAIL_M; out < high; out += RAIL_M) {
      m.slab({ at: at(out, aside, 0.24), size: [0.125, 0.055, 0.64], yaw, top: C.iron, lies: true });
      m.cloth([at(out - 0.014, 0, RAIL_TOP_M + 0.004), at(out + 0.014, 0, RAIL_TOP_M + 0.004)].map(([, y], k) => [0.04, -0.04].map((half): Point => {
        const [x, , z] = at(out + (k ? 0.014 : -0.014), aside + half, 0);
        return [x, y, z];
      })), C.black);
    }
  }
}

/** The line where it goes by the platform: not one of the named things, and the reason for all of them. */
export const layTrack: Build = (m) => {
  const at = onLineOf(m);
  const { flatM, topM, footM, lowM } = BALLAST;
  const { from, to, every } = NEAR;
  const rows = upTo(Math.round((to - from) / every) + 1).map((i) => from + i * every);
  for (const out of rows) if (Math.abs(out) < 44) m.clear(...m.spot.trail(out, TRACK_ASIDE_M), 1.7);
  m.cloth(rows.map((out) => [at(out, flatM, topM), at(out, -flatM, topM)]), C.track);
  // It goes on down as far as the ground does, where whoever laid it had a hollow to fill.
  const foot = (out: number, side: number): Point => {
    let hangs = 0;
    const lies = (): Point => at(out, side * (footM + (hangs * (footM - flatM)) / (topM - lowM)), lowM - hangs);
    // Further down is further out, where it may be lower again.
    for (const _ of upTo(4)) {
      const [x, y, z] = lies();
      hangs += Math.max(0, y - m.ground(x, z) + 0.06);
    }
    return lies();
  };
  for (const side of [-1, 1]) m.cloth(rows.filter((_, i) => i % 2 === 0).map((out) => [at(out, side * flatM, topM), foot(out, side)]), C.ballast);
  // Two sleepers to a length near the fire, where they have a side to them.
  for (const i of upTo(56)) m.slab({ at: at(-14.6 + (i + 0.5) * 0.75, 0, 0.13), size: [1.96, 0.1, 0.23], yaw: lineYaw(m), top: C.sleeper, side: C.sleeper, end: C.endOld });
  const lengths = rows.filter((_, i) => i % 2 === 0);
  layRails(m, at, lengths);
  // Lengthways, which is how something with no neck and short legs keeps out of sight on one.
  for (const aside of [-HALF_GAUGE_M, HALF_GAUGE_M]) {
    for (const [i, out] of lengths.slice(1).entries()) {
      if (Math.abs(lengths[i]!) >= 16) continue;
      const [a, b] = [at(lengths[i]!, aside, 0.3), at(out, aside, 0.3)];
      m.perch([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], { faces: sub(b, a) });
    }
  }
};

/** From where that stops to where all of it stops, one way or the other. */
export const layFurther = (way: 1 | -1): Build => (m) => {
  const at = onLineOf(m);
  const { flatM, topM, footM, lowM } = BALLAST;
  const near = way > 0 ? NEAR.to : -NEAR.from;
  /** Every so many metres from there as far as that. */
  const outs = (every: number, far: number): number[] => {
    const many = Math.ceil((far - near) / every);
    return upTo(many + 1).map((i) => way * (near + ((far - near) * i) / many));
  };
  const facing = (row: readonly [Point, Point]): readonly [Point, Point] => (way > 0 ? row : [row[1], row[0]]);
  m.cloth(outs(1.5, LINE_M).map((out) => facing([at(out, flatM, topM), at(out, -flatM, topM)])), C.track);
  // The ballast goes on further than the rails do, and at the end where they were taken up a good deal further. And then it comes down to the ground.
  const past = way > 0 ? [0, 1.5, 3, 5.5] : upTo(12).map((i) => i * 4);
  const beyond = past.map((k) => way * (LINE_M + k));
  const last = beyond.at(-1)!;
  const under = OUT_THERE.groundM - OUT_THERE.bedM - 0.3;
  m.cloth(beyond.map((out) => facing([at(out, flatM, out === last ? under : topM), at(out, -flatM, out === last ? under : topM)])), C.ballast);
  for (const side of [-1, 1]) {
    const foot = (out: number): Point => {
      const [x, high, z] = at(out, side * footM, lowM);
      const low = Math.min(m.ground(x, z), OUT_THERE.groundM) - 0.25;
      const [fx, , fz] = at(out, side * (footM + Math.max(0, high - low) * 1.4), 0);
      return [fx, low, fz];
    };
    const across = (out: number): Point[] => (out === last ? [flatM, footM, footM + 0.4].map((aside) => at(out, side * aside, under)) : [at(out, side * flatM, topM), at(out, side * footM, lowM), foot(out)]);
    m.cloth([...outs(3, LINE_M), ...beyond.slice(1)].map(across), C.ballast);
  }
  layRails(m, at, outs(6, LINE_M));
  if (way > 0) theGantryEnd(m, at);
  else theOtherEnd(m, at);
};

/** The two wires go on out to it on their pulleys, and the rails go on under it, and then there are two sleepers across them. */
function theGantryEnd(m: Made, at: On): void {
  let last: [Point, Point] | null = null;
  for (let out = 70.7; out < GANTRY_M; out += 11) {
    const foot = at(out, 2, -0.3);
    if (last) m.pole(foot, at(out, 2, 0.12), 0.035, 0.032, C.boardOld, 4);
    const ends: [Point, Point] = [at(out, 2, 0), at(out, 2, 0.06)];
    if (last) for (const k of [0, 1] as const) m.wire(last[k], ends[k]);
    last = ends;
  }
  for (const [i, turn] of [0.05, -0.09, 0.02].entries()) {
    const out = LINE_M + (i === 2 ? 0.15 : i * 0.3);
    m.slab({ at: at(out, 0.1 * i, RAIL_TOP_M + (i === 2 ? 0.24 : 0.075)), size: [2.3, 0.15, 0.25], yaw: lineYaw(m) + turn, top: C.sleeper, side: C.sleeper, end: C.endOld });
  }
}

/** And there they just stop, and somebody has put a kitchen chair, facing on out the way that it went. */
function theOtherEnd(m: Made, at: On): void {
  const [x, y, z] = at(-CHAIR_M, 0, BALLAST.topM);
  m.within([x, z], lineYaw(m) + Math.PI, () => {
    // It was painted, once, the colour that kitchens were, and is the palest thing for four hundred metres.
    m.tinted([1.02, 0.98, 0.8], () => {
      m.slab({ at: [0, 0.445, 0], size: [0.44, 0.045, 0.43], top: C.white, side: C.white });
      for (const side of [-1, 1]) {
        m.pole([side * 0.19, -0.03, 0.18], [side * 0.17, 0.43, 0.165], 0.021, 0.024, C.white, 4);
        m.pole([side * 0.19, -0.03, -0.2], [side * 0.175, 0.44, -0.175], 0.021, 0.024, C.white, 4);
        m.pole([side * 0.175, 0.44, -0.175], [side * 0.18, 0.96, -0.255], 0.024, 0.02, C.white, 4);
        m.pole([side * 0.18, 0.2, 0.172], [side * 0.182, 0.2, -0.19], 0.012, 0.012, C.white, 4);
      }
      m.pole([-0.18, 0.24, 0], [0.18, 0.24, 0], 0.012, 0.012, C.white, 4);
      for (const [up, tall] of [[0.63, 0.06], [0.88, 0.15]] as const) m.slab({ at: [0, up, -0.19 - (up - 0.44) * 0.15], size: [0.35, tall, 0.018], pitch: -0.15, top: C.white });
    });
  }, { up: y - m.ground(x, z) });
  // The last of what held them down, in a heap.
  for (const [i, turn] of [0.4, -0.9, 1.5, 0.1, 2.2].entries()) {
    const [sx, sy, sz] = at(-LINE_M - 0.5 - (i % 3) * 0.12, 1.15 + (i % 2) * 0.13, 0.05 + (i > 2 ? 0.05 : 0));
    m.pole([sx, sy, sz], [sx + Math.cos(turn) * 0.17, sy + 0.012, sz + Math.sin(turn) * 0.17], 0.011, 0.009, C.rust, 4);
  }
}

/** How far out the gantry stands, and how far back the chair does. */
export const GANTRY_M = 392;
export const CHAIR_M = LINE_M + 1.35;

/** Where the posts of it are, to either side of the line, and the two glasses, which hang on the right of each of them. */
const POSTS_M = 3.7;
export const GLASS = [
  { id: 'signal-green', asideM: -POSTS_M + 0.34, upM: 17.2 },
  { id: 'signal-red', asideM: POSTS_M + 0.34, upM: 17.2 },
] as const;

/**
 * "A steel lattice over the track with both arms down and the spectacle glass
 * intact." The front of it is the side that the fire is on, +X is to the right
 * of whoever is looking at it from there, and it stands on the ground.
 *
 * Every bar in it is a line as well, because from any further off than the
 * platform is long a bar is thinner than a dot, and a lattice made of things
 * thinner than dots is a handful of dots.
 */
export const layGantry: Build = (m) => {
  const bar = (a: Point, b: Point, thick = 0.045): void => {
    m.pole(a, b, thick, thick, C.iron, 4);
    m.wire(a, b);
  };
  const [half, deep] = [0.42, 0.34];
  const [under, over] = [10.3, 11.4];
  const levels = 9;
  for (const [k, side] of [-1, 1].entries()) {
    const x = side * POSTS_M;
    m.slab({ at: [x, 0.05, 0], size: [1.5, 0.62, 1.4], top: C.concrete });
    const corner = (i: number, y: number): Point => {
      const [sx, sz] = [[-1, 1], [1, 1], [1, -1], [-1, -1]][i % 4]!;
      const in_ = 1 - 0.3 * (y / over);
      return [x + sx! * half * in_, y, sz! * half * in_];
    };
    for (const i of upTo(4)) bar(corner(i, 0.3), corner(i, over + 0.25), 0.05);
    const up = (j: number): number => 0.4 + ((over - 0.4) * j) / levels;
    for (const j of upTo(levels)) for (const i of upTo(4)) bar(corner(i + (j % 2), up(j)), corner(i + 1 - (j % 2), up(j + 1)), 0.026);
    // Up the outside of it, for whoever had the lamps to light.
    const ladder = x + side * (half + 0.16);
    for (const z of [-0.17, 0.17]) bar([ladder, 0.4, z], [ladder - side * 0.16, 16.2, z], 0.018);
    for (const j of upTo(39)) {
      const y = 0.75 + j * 0.4;
      const at = ladder - (side * 0.16 * (y - 0.4)) / 15.8;
      m.pole([at, y, -0.17], [at, y, 0.17], 0.012, 0.012, C.iron, 4);
    }
    signal(m, bar, x, over, k === 0 ? 'greenGlass' : 'redGlass');
    // And what has kept it up since: a stay to either side of the line.
    for (const z of [-7.5, 7.5]) m.wire([x, 16.4, 0], [x + side * 2.6, -0.1, z]);
  }
  // And across between them.
  const bays = 8;
  const along = (i: number): number => -POSTS_M + ((POSTS_M * 2) / bays) * i;
  for (const y of [under, over]) for (const z of [-deep, deep]) bar([-POSTS_M, y, z], [POSTS_M, y, z], 0.05);
  for (const i of upTo(bays)) {
    for (const z of [-deep, deep]) bar([along(i), i % 2 ? over : under, z], [along(i + 1), i % 2 ? under : over, z], 0.026);
    for (const y of [under, over]) bar([along(i), y, i % 2 ? deep : -deep], [along(i + 1), y, i % 2 ? -deep : deep], 0.02);
  }
  m.plank([-POSTS_M, over + 0.06, 0.08], [POSTS_M, over + 0.06, 0.08], 0.32, 0.035, C.boardOld);
  for (const i of upTo(5)) {
    const x = -POSTS_M + 0.7 + i * ((POSTS_M * 2 - 1.4) / 4);
    bar([x, over, -deep], [x, over + 0.95, -deep], 0.015);
  }
  bar([-POSTS_M, over + 0.95, -deep], [POSTS_M, over + 0.95, -deep], 0.017);
};

/** One post, with its arm hanging, and the glass that went over the lamp. */
function signal(m: Made, bar: (a: Point, b: Point, thick?: number) => void, x: number, foot: number, glass: 'redGlass' | 'greenGlass'): void {
  const { upM } = GLASS[0];
  bar([x, foot - 0.2, 0], [x, upM + 0.6, 0], 0.075);
  m.rock(x, 0, [0.24, 0.42, 0.24], { from: upM + 0.55, sink: 0, cell: C.iron, top: C.iron, sides: 6, turn: 0 });
  // Down is most of the way down.
  const [down, long] = [1.0, 1.7];
  const on = (far: number, z: number): Point => [x - 0.1 - Math.cos(down) * far, upM + 0.12 - Math.sin(down) * far, z];
  m.slab({ at: on(long / 2, 0.13), size: [long, 0.3, 0.03], roll: down, top: C.redGlass });
  m.slab({ at: on(long * 0.8, 0.13), size: [0.17, 0.305, 0.036], roll: down, top: C.white });
  for (const off of [-0.1, 0, 0.1]) m.wire([on(0, 0.15)[0] + off, on(0, 0.15)[1] + off * 0.6, 0.15], [on(long, 0.15)[0] + off, on(long, 0.15)[1] + off * 0.6, 0.15]);
  // The two glasses on the other side of the post, and the lamp behind the one of them that it stopped at.
  const at = x + 0.34;
  m.slab({ at: [x + 0.2, upM - 0.02, 0.1], size: [0.36, 0.09, 0.03], top: C.iron });
  m.slab({ at: [at, upM - 0.12, 0.1], size: [0.33, 0.66, 0.03], top: C.iron });
  m.slab({ at: [at, upM, 0.13], size: [0.23, 0.25, 0.045], top: C[glass] });
  m.slab({ at: [at, upM - 0.28, 0.13], size: [0.21, 0.2, 0.04], top: C[glass === 'redGlass' ? 'greenGlass' : 'redGlass'] });
  m.drum(at, -0.08, [0.11, upM - 0.16], [0.11, upM + 0.16], C.iron, { sides: 6, times: 1 });
  bar([x + 0.13, foot, 0.1], [x + 0.13, upM - 0.1, 0.1], 0.013);
}

/**
 * The campsite, to somebody who has walked as far away from it as the line
 * goes: every tree that there is in it, six dots high. They are flat to the
 * line, because nobody can see it like this from anywhere else.
 */
export const layGrove =
  (trees: readonly { readonly at: readonly [number, number]; readonly foot: number; readonly tallM: number; readonly crownM: number; readonly tone: number }[]): Build =>
  (m) => {
    const { x, y, w, h } = C.olive;
    for (const [i, { at: [right, away], foot, tallM, crownM, tone }] of trees.entries()) {
      const [low, high] = [foot + tallM * 0.34, foot + tallM];
      // Narrow at the top, and no two the same way round.
      const round = [[-0.45, 0], [0.5, 0.04], [1, 0.36], [0.62, 0.8], [0.06, 1], [-0.7, 0.74], [-0.94, 0.3]].map(([u, v]): Point => [right + u! * (i % 2 ? 1 : -1) * crownM * 1.15, low + v! * (high - low), away]);
      const shade = 0.72 + tone * 0.5;
      m.tinted([1.7 * shade, 2.05 * shade, 0.85 * shade], () => {
        for (const side of [-1, 1]) for (let k = 1; k + 1 < round.length; k++) {
          m.triangle(round[0]!, round[k]!, round[k + 1]!, m.uv(x + 1, y + 1), m.uv(x + w - 1, y + 1), m.uv(x + w - 1, y + h - 1), [right, (low + high) / 2, away - side]);
        }
      });
      if (i % 3 === 0) m.wire([right, foot, away], [right, low + 0.6, away]);
    }
  };
