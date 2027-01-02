/**
 * The windmill at Sweetgrass Coulee, "blades bent, still turning", and
 * connected to nothing.
 *
 * It is made of things thinner than an arm, and from the fire an arm is less
 * than a dot. So every bar in it is a line as well, and from any way off the
 * lines are all there is of them: see `Made.bar`. What goes round is made here
 * and turned in `scene/Windmill.tsx`.
 */

import { CELLS as C } from './landmarkSheet.js';
import { Made } from './landmarkMaker.js';
import { MAKERS_PLATE, MILL } from './measures.js';
import { add, type Point } from './tubes.js';

const TAU = Math.PI * 2;
const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Half of how wide it is, so high up. */
export const millHalf = (y: number): number => MILL.foot - MILL.leans * y;

/** One of its four corners, so high up. */
const corner = (i: number, y: number): Point => {
  const [x, z] = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const)[i % 4]!;
  return [x * millHalf(y), y, z * millHalf(y)];
};

/** The middle of the ladder so high up. It lies back with the front of the thing. */
export const onLadder = (y: number): Point => [0, y, millHalf(y) + MILL.ladder.out];

/** How high that rung is, the first of them being none. */
export const rung = (k: number): number => MILL.ladder.first + MILL.ladder.every * k;

/** As far up as anybody is going to go, so that is as far as the rungs are anything but lines. */
const RUNGS_MADE = 16;

/** And from in front of it they look up at it, and as far up as this is about as far as a neck goes. */
const LOOKED_UP_AT = 4.6;

/** What it is made of was white once, and has been out here for a hundred years. */
const WEATHERED: Point = [0.6, 0.59, 0.58];

/** All of it that keeps still. */
export function layMill(m: Made): void {
  m.tinted(WEATHERED, () => layTower(m));
  const part = (): Made => new Made({ ...m.spot, ground: () => -10 });
  const [head, wheel, rod] = [part(), part(), part()];
  layHead(head);
  layWheel(wheel);
  layRod(rod);
  m.turns([0, MILL.hub, 0], head, wheel, rod);
  // Who made it, and what somebody has to climb to read that.
  const { at, eye, stand, rungs: many, out, wide, high } = MAKERS_PLATE;
  const feet = (k: number): Point => add(onLadder(rung(k)), [0, 0, out]);
  m.find('sg_windmill_plate', [...at], { faces: [0, MILL.leans, 1], up: [0, 1, 0], eye: [...eye], stand: [0, stand], rungs: { low: feet(0), top: feet(many - 1), many, off: out }, wide, high });
  m.lookedUpAt = LOOKED_UP_AT;
}

function layTower(m: Made): void {
  const { girts, top, deck, ladder } = MILL;
  for (const i of upTo(4)) {
    m.bar(corner(i, -0.3), corner(i, top), 0.036, C.galvanised);
    const [x, , z] = corner(i, 0);
    m.slab({ at: m.on(x, z, 0), size: [0.34, 0.16, 0.34], yaw: 0.06 * (i - 1.5), top: C.concrete, lies: true });
    m.stop(x, z, 0.16);
  }
  for (const [j, y] of girts.entries()) {
    for (const i of upTo(4)) {
      m.bar(corner(i, y), corner(i + 1, y), 0.022, C.iron);
      // And crossed between them, in rods that have gone slack.
      const low = j === 0 ? 0.25 : girts[j - 1]!;
      m.wire(corner(i, low), corner(i + 1, y));
      m.wire(corner(i + 1, low), corner(i, y));
    }
  }
  for (const side of [-1, 1]) {
    const out: Point = [(side * ladder.wide) / 2, 0, 0];
    m.bar(add(onLadder(0.05), out), add(onLadder(deck + 0.5), out), 0.014, C.iron);
  }
  for (let k = 0; rung(k) < deck; k++) {
    const [a, b] = [-1, 1].map((side) => add(onLadder(rung(k)), [(side * ladder.wide) / 2, 0, 0])) as [Point, Point];
    if (k < RUNGS_MADE) m.bar(a, b, ladder.thick, C.iron);
    else m.wire(a, b);
  }
  // What somebody stood on to oil it.
  for (const i of upTo(4)) m.plank([-0.575, deck, -0.42 + i * 0.27], [0.575, deck, -0.42 + i * 0.27], 0.25, 0.04, C.silver);
  m.pole([0, top - 0.3, 0], [0, MILL.hub - 0.1, 0], 0.05, 0.05, C.iron, 5);
  // The well, with a lid on it, and all that is left over it of what it was for.
  m.pole([0, -0.1, 0], [0, 0.5, 0], 0.11, 0.11, C.rust, 7);
  m.disc([0, 0.52, 0], 0.15, 0.15, C.rust, 7);
  m.pole([0, 0.49, 0], [0, 0.52, 0], 0.15, 0.15, C.rust, 7);
  // Nobody gets in between the legs: there is a rod across in front of them whichever way they go.
  m.stop(0, 0, 1.2, { grown: true });
}

/** It comes down the middle of the tower, and stops in the air. */
function layRod(m: Made): void {
  const end = 0.86 - MILL.hub;
  m.bar([0, end, 0], [0, -0.25, 0], 0.012, C.iron, 3);
  m.pole([0, end - 0.09, 0], [0, end + 0.06, 0], 0.03, 0.022, C.rust, 4, C.rust);
}

/** What turns to the wind: a box of wheels nobody has oiled, and the tail that holds it round. Its front is +Z. */
function layHead(m: Made): void {
  m.slab({ at: [0, 0.03, 0.02], size: [0.26, 0.4, 0.42], top: C.iron, side: C.iron });
  m.pole([0, 0, 0.16], [0, 0, MILL.front], 0.05, 0.05, C.iron, 5);
  m.pole([0, 0.1, -0.12], [0, 0.04, -1.3], 0.026, 0.022, C.galvanised, 4);
  m.pole([0, -0.12, -0.12], [0, -0.1, -1.3], 0.02, 0.018, C.galvanised, 4);
  // Read from either side of it.
  const [long, high, from] = [1.5, 0.6, -1.12];
  for (const side of [-1, 1]) m.panel([side * 0.012, high / 2, from + (side < 0 ? -long : 0)], [0, 0, side < 0 ? long : -long], [0, -high, 0], C.steadfast, [1, 1], [-side, 0, from - long / 2]);
}

/** One of them has gone, and one is bent: those are how anybody can see it turn. */
const GONE = 4;
const BENT = 9;
/** How far round each is turned to the wind, radians. */
const PITCH = 0.42;
/** Each is one grey, and not the same one as the next: any more in it than that is a dot of this and a dot of that, from the fire. */
const GREYS: readonly Point[] = [[0.33, 0.33, 0.34], [0.4, 0.39, 0.37], [0.3, 0.27, 0.25]];

/** The wheel, flat to +Z. */
function layWheel(m: Made): void {
  const { blades, wheel } = MILL;
  const cell = C.steel;
  const [inner, outer] = [wheel * 0.34, wheel];
  const spoke = (i: number, out: number): Point => [Math.sin((i / blades) * TAU) * out, Math.cos((i / blades) * TAU) * out, 0];
  for (const i of upTo(blades)) {
    for (const out of [inner * 1.06, wheel * 0.86]) m.wire(spoke(i, out), spoke(i + 1, out));
    if (i % 2 === 0) m.wire([0, 0, 0], spoke(i, inner));
    if (i === GONE) {
      m.wire(spoke(i, inner), spoke(i, wheel * 0.86));
      continue;
    }
    const a = (i / blades) * TAU;
    const along: Point = [Math.sin(a), Math.cos(a), 0];
    const over: Point = [Math.cos(a) * Math.cos(PITCH), -Math.sin(a) * Math.cos(PITCH), Math.sin(PITCH)];
    const facing: Point = [-Math.cos(a) * Math.sin(PITCH), Math.sin(a) * Math.sin(PITCH), Math.cos(PITCH)];
    /** Half of how wide it is, so far out. */
    const half = (out: number): number => 0.1 + 0.19 * ((out - inner) / (outer - inner));
    // The end of the bent one has gone over backwards.
    const bend = i === BENT ? wheel * 0.66 : outer;
    const at = (out: number, side: number): Point => {
      const past = Math.max(0, out - bend);
      return add(add(add([0, 0, 0], along, out - past * 0.62), [0, 0, -1], past * 0.8), over, side * half(out));
    };
    for (const [from, to] of i === BENT ? [[inner, bend], [bend, outer]] as const : [[inner, outer]] as const) {
      const [p, q, r, s] = [at(from, -1), at(from, 1), at(to, 1), at(to, -1)];
      const grey = m.uv(cell.x + cell.w / 2, cell.y + cell.h / 2);
      m.tinted(GREYS[(i * 2) % 3]!, () => {
        for (const front of [1, -1]) {
          const behind = add(p, facing, -front);
          m.triangle(p, q, r, grey, grey, grey, behind);
          m.triangle(p, r, s, grey, grey, grey, behind);
        }
      });
    }
  }
  m.pole([0, 0, -0.08], [0, 0, 0.1], 0.1, 0.07, C.iron, 6, C.iron);
}
