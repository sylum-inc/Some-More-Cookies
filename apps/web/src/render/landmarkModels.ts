/**
 * The named things at the twelve campsites, each made to its own sentence.
 *
 * The catalogue describes sixty-two of them one at a time, and for a long
 * time each was one of six stand-ins: a post, a box, a lump. This is what the
 * sentences say. Where a sentence is about something on the horizon — the far
 * butte, the island — that thing is painted there already (`skylines.ts`), and
 * what is made here is where you go to look at it from. Four of them are trees,
 * and those are grown with the wood.
 */

import { IN_SPATE, ROCK_POOLS, SHEET, SHELF, TUB, WALL, cordAt, lerp, standsInTheRock } from '@somemore/sim';
import { bundled, crosswise, inRows, onEnd, piled } from './laid.js';
import { BEDS, CELLS as C } from './landmarkSheet.js';
import { Made, type Flat, type Lump, type Spot } from './landmarkMaker.js';
import { PLATFORM, graded, lineYaw } from './line.js';
import { BRACKET, BUTTON, CACHE, CAN, GAUGE, HOLLOW, HUT, LAST_STAKE, LINTEL, MILL, NEW_VENT, PACK, POLE_PAINTED, PUT_THERE, RUB, SUNKEN_CAIRN, TABLE_TOP, TRANSOM, TUB_BENCH, TURVES, UNDER_BENCH } from './measures.js';
import { add, between, cross, length, sub, unit, type Cell, type Point } from './tubes.js';
import { layMill } from './windmill.js';

type Build = (m: Made) => void;

const TAU = Math.PI * 2;
const SANDSTONE: Point = [1.25, 0.54, 0.29];
const WET: Point = [0.62, 0.66, 0.6];
const GRITSTONE: Point = [0.84, 0.82, 0.78];
const PINK_GRANITE: Point = [1.08, 0.94, 0.88];
const SALTED: Point = [1.4, 1.38, 1.32];
const CEDAR_GREY: Point = [0.92, 0.88, 0.84];

const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** From there by steps to the one side and the other, for what is to lie in the first of them that has room: no further than `most` either way, metres. */
const about = (first: number, most: number, step = 0.7): number[] =>
  upTo(Math.ceil((most * 4) / step)).map((i) => first + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step).filter((along) => Math.abs(along) <= most);

/** How wide a creek mostly is, which is how far apart the stones in it were put. On the evening when there is most water they stand out in it, and when there is least the last of them is up on the gravel. */
const mostly = ({ widestM }: Spot): number => widestM / IN_SPATE;

/** A flat stone big enough to stand on and look out from. */
function lookout(m: Made, [x, z]: Flat, [w, h, d]: Point, turn = 0.4): Lump {
  const stone = m.rock(x, z, [w, h, d], { flat: true, sides: 9, turn, sink: 0.3 });
  const top = m.ground(x, z) + h * 0.7;
  m.tread([x, top, z - d * 0.48], [x, top, z + d * 0.48], w * 0.94, { round: h * 0.5 });
  return stone;
}

/** Where somebody's eyes are, that far from what they look at and looking that far down at it, and where their feet are, a bit further back: from straight out along that way from it. */
function downAt(at: Point, [x, z]: Flat, down: number, away: number, back = 0.2): { readonly faces: Point; readonly eye: Point; readonly stand: Flat } {
  const k = Math.hypot(x, z);
  const [near, up] = [Math.cos(down), Math.sin(down)];
  const [ox, oz] = [x / k, z / k];
  return {
    faces: [ox * near, up, oz * near],
    eye: [at[0] + ox * near * away, at[1] + up * away, at[2] + oz * near * away],
    stand: [at[0] + ox * (near * away + back), at[2] + oz * (near * away + back)],
  };
}

/** Where the edge of water that high would go across a flat piece of something: from one side of it to another, or nowhere. */
const levelOn = ([a, b, c]: readonly [Point, Point, Point], y: number): Point[] =>
  ([[a, b], [b, c], [c, a]] as const).filter(([p, q]) => p[1] > y !== q[1] > y).map(([p, q]) => between(p, q, (y - p[1]) / (q[1] - p[1])));

/** A board on something, facing out along +Z. */
const board = (m: Made, at: Point, size: Point, side: keyof typeof C, back: keyof typeof C, edge: keyof typeof C = back, more: { yaw?: number; roll?: number; pitch?: number } = {}): void =>
  m.slab({ at, size, top: C[edge], end: C[edge], side: C[side], back: C[back], ...more });

/** Where its north side is: the wall of a box, by which way it faces. */
function northWall(m: Made): Flat {
  const [nx, nz] = m.spot.north;
  // Never its front, where the door is.
  return -nz > Math.abs(nx) ? [0, -1] : [nx < 0 ? -1 : 1, 0];
}

/* --- Pine Hollow ----------------------------------------------------------- */

const sitePost: Build = (m) =>
  m.within([0, -0.07], 0, () => {
    m.post(0, 0, { high: 1.24, thick: 0.055, sides: 4, sink: 0.3 });
    m.slab({ at: [0, 1.27, 0], size: [0.15, 0.03, 0.15], pitch: 0.24, top: C.boardOld });
    for (const yaw of [0, Math.PI]) {
      m.within([0, 0], yaw, () => {
        board(m, [0, 1.06, 0.063], [0.25, 0.22, 0.014], 'plate', 'black');
        board(m, [0, 0.58, 0.06], [0.075, 0.075, 0.012], 'reflector', 'black');
      });
    }
    // Pinned up by one corner.
    board(m, [0.012, 0.8, 0.061], [0.16, 0.205, 0.006], 'card', 'white', 'white', { roll: 0.07 });
    for (const [x, z, s] of [[0.16, 0.05, 0.2], [-0.13, 0.12, 0.16], [-0.09, -0.15, 0.22], [0.1, -0.16, 0.15]] as const) m.rock(x, z, [s, s * 0.6, s * 0.8]);
    m.stop(0, 0, 0.12);
  });

const bearBox: Build = (m) =>
  m.within([0, -0.52], 0, () => {
    const [w, h, d] = [1.34, 0.9, 0.78];
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slab({ at: [x * (w / 2 - 0.09), 0.05, z * (d / 2 - 0.09)], size: [0.1, 0.24, 0.1], top: C.iron });
    m.slab({ at: [0, 0.16 + h / 2, 0], size: [w, h, d], top: C.olive, side: C.bearDoor, back: C.olive, end: C.olive });
    m.slab({ at: [0, 0.18 + h, 0.015], size: [w + 0.07, 0.045, d + 0.08], top: C.olive });
    m.slab({ at: [0, 0.16 + h * 0.48, d / 2 + 0.024], size: [0.19, 0.055, 0.05], top: C.steel });
    m.stop(-0.32, 0, 0.42);
    m.stop(0.32, 0, 0.42);
    // "Firewood is stacked against its north side", and "sold on the honour system": so there is a can for the money.
    const [x, z] = northWall(m);
    m.within([(x * w) / 2, (z * d) / 2], Math.atan2(x, z), () => {
      // Along the back of it, from there.
      const back = x || 1;
      m.wood('pine', 'log', [-0.08 * back, 0.25], inRows(4));
      m.wood('pine', 'kindling', [0.6 * back, 0.24], inRows(5));
      m.wood('pine', 'tinder', [0.98 * back, 0.2], inRows(5));
      m.stop(-0.08 * back, 0.26, 0.35);
    });
    const [cx, cz, lid] = [x * (w / 2 - 0.13) + z * 0.3, z * (d / 2 - 0.13) + x * 0.16, 0.2 + h];
    m.drum(cx, cz, [0.064, lid], [0.064, lid + 0.14], C.can, { sides: 9 });
    m.disc([cx, lid + 0.141, cz], 0.064, 0.064, C.steel, 9);
    m.slab({ at: [cx, lid + 0.143, cz], size: [0.052, 0.006, 0.014], yaw: 0.5, top: C.black });
  });

/** A block of something without the front of it, when that is what there is to find. */
function frontless(m: Made, at: Point, [w, h, d]: Point, back: Cell, edges: Cell): void {
  const corner = (x: number, y: number, z: number): Point => add(at, [(x * w) / 2, (y * h) / 2, (z * d) / 2]);
  m.panel(corner(1, 1, -1), [-w, 0, 0], [0, -h, 0], back, [1, 1], at);
  for (const side of [-1, 1]) {
    m.panel(corner(-1, side, -1), [w, 0, 0], [0, 0, d], edges, [1, 1], at);
    m.panel(corner(side, 1, -1), [0, 0, d], [0, -h, 0], edges, [1, 1], at);
  }
}

/** The boards of a table, this high and this thick, and how somebody under the end of it sees the underside of them: which is what there is to find, and all of it. */
function tableTop(m: Made, high: number, thick: number, id: string): void {
  const { boards, every, wide, long } = TABLE_TOP;
  for (const i of upTo(boards)) {
    const z = (i - (boards - 1) / 2) * every;
    m.plank([-long / 2, high, z], [long / 2, high, z], wide, thick, undefined, { lies: true });
  }
  const under = high - thick / 2;
  m.find(id, [0.16, under, 0], { faces: [0, -1, 0], up: [1, 0, 0], eye: [0.76, under - 0.467, 0.04], stand: [1.36, 0.02], wide: 0.58, high: 0.27 });
}

const timberTable: Build = (m) =>
  m.within([0, -1.1], 0, () => {
    const high = 0.76;
    const half = TABLE_TOP.long / 2;
    tableTop(m, high, 0.042, 'ph_carved_initials');
    for (const side of [-1, 1]) {
      for (const k of [0, 1]) m.plank([-half, 0.45, side * (0.64 + k * 0.16)], [half, 0.45, side * (0.64 + k * 0.16)], 0.15, 0.042);
      const x = side * 0.79;
      // Two legs to a frame, leaning in to each other, with a beam across for the benches and a batten for the top.
      for (const z of [-1, 1]) m.plank([x, m.ground(x, z * 0.66) - 0.05, z * 0.66], [x, high - 0.02, z * 0.24], 0.045, 0.1, C.boardOld);
      m.plank([x + side * 0.045, 0.385, -0.84], [x + side * 0.045, 0.385, 0.84], 0.045, 0.1, C.boardOld);
      m.plank([x + side * 0.045, high - 0.065, -0.36], [x + side * 0.045, high - 0.065, 0.36], 0.045, 0.085, C.boardOld);
    }
    for (const x of [-0.6, 0, 0.6]) m.stop(x, 0, 0.64);
    // "Sits closed on the picnic table on every later visit."
    m.keeps('ph_creek_tin', [-0.1, high + 0.021, 0.1], { faces: [0.3, 0, 1] });
    m.perch([0.5, high + 0.02, 0.2]);
    m.perch([-0.62, high + 0.02, -0.24]);
    m.perch([-0.3, 0.475, 0.8]);
  });

const creekStones: Build = (m) => {
  const { spot } = m;
  const top = spot.water + 0.1;
  const wide = mostly(spot);
  const [near, mid, far] = [spot.shore(-wide * 0.15, -0.05), spot.shore(-wide * 0.5, 0.1), spot.shore(-wide * 0.85, -0.05)];
  for (const [x, z] of [near, far]) m.rock(x, z, [0.86, 0.5, 0.7], { flat: true, sides: 8, from: top - 0.5, sink: 0 });
  // "The middle one wobbles": it is a flat one on the top of another, and there is something between them.
  m.rock(...mid, [0.9, 0.48, 0.74], { flat: true, sides: 8, from: spot.water - 0.5, sink: 0 });
  m.rock(...mid, [0.84, 0.08, 0.68], { flat: true, sides: 8, from: top - 0.08, sink: 0, turn: 0.3 });
  // From the one before it, on the side that the tin is under.
  const [dx, dz] = [near[0] - mid[0], near[1] - mid[1]];
  const gap = Math.hypot(dx, dz);
  const edge: Point = [mid[0] + (dx / gap) * 0.4, top - 0.05, mid[1] + (dz / gap) * 0.4];
  m.find('ph_creek_tin', edge, { faces: [dx / gap, 0.72, dz / gap], eye: [edge[0] + (dx / gap) * 0.52, top + 0.44, edge[2] + (dz / gap) * 0.52], stand: near, wide: 0.36, high: 0.28 });
  const [a, b] = [spot.shore(0.1, 0), spot.shore(-spot.widestM - 0.1, 0)];
  m.tread([a[0], top, a[1]], [b[0], top, b[1]], 0.7);
};

/** The poles, the cord and the stump. What goes over the cord is `render/mothsheet.ts`, because it moves. */
const clothesline: Build = (m) => {
  const { z, cord, lamp } = SHEET;
  for (const side of [-1, 1]) {
    const x = side * cord.halfM;
    // Leaning away from each other a little, which is what a cord does to two poles that were straight.
    m.post(x, z, { high: 2.02 - m.ground(x, z), thick: 0.046, taper: 0.8, cell: C.silver, end: C.endOld, sides: 7, lean: [side * -0.05, 0] });
    for (const [a, s] of [[0.4, 0.17], [2.6, 0.14], [4.4, 0.19]] as const) m.rock(x + Math.sin(a) * 0.12, z + Math.cos(a) * 0.12, [s, s * 0.62, s * 0.8]);
    // Twice round, and the end of it hanging down.
    m.pole([x, cord.upM - 0.02, z], [x, cord.upM + 0.025, z], 0.05, 0.05, C.rope, 7);
    m.pole([x + side * 0.05, cord.upM, z + 0.02], [x + side * 0.06, cord.upM - 0.2, z + 0.03], 0.008, 0.008, C.rope, 4);
    m.stop(x, z, 0.12);
  }
  const pieces = 8;
  const at = (i: number): Point => {
    const x = cord.halfM * ((i * 2) / pieces - 1);
    return [x, cordAt(x), z];
  };
  for (const i of upTo(pieces)) m.pole(at(i), at(i + 1), 0.0085, 0.0085, C.rope, 4);
  // Two pegs that nobody has put away.
  for (const [x, roll] of [[1.02, 0.1], [1.09, -0.16]] as const) m.slab({ at: [x, cordAt(x) - 0.018, z], size: [0.014, 0.085, 0.02], roll, top: C.pole });

  const foot = m.ground(lamp.x, lamp.z);
  const top = foot + lamp.up - 0.062;
  m.pole([lamp.x + 0.02, foot - 0.12, lamp.z], [lamp.x, top, lamp.z], 0.2, 0.17, C.bark, 9, C.endGrain, 2);
  // The groove in the block is under the torch, and there are two of it with a gap between.
  for (const side of [-1, 1]) m.slab({ at: [lamp.x + side * 0.05, top + 0.028, lamp.z + 0.068], size: [0.066, 0.076, 0.06], top: C.endOld, side: C.boardOld });
  m.slab({ at: [lamp.x, top + 0.008, lamp.z + 0.068], size: [0.05, 0.03, 0.06], top: C.boardOld });
  for (const [a, r, s] of [[0.9, 0.31, 0.2], [2.9, 0.27, 0.15], [4.9, 0.33, 0.17]] as const) m.rock(lamp.x + Math.sin(a) * r, lamp.z + Math.cos(a) * r, [s, s * 0.55, s * 0.85]);
  m.stop(lamp.x, lamp.z, 0.24);
  // Nothing grows up through the sheet, or between it and the light.
  m.clear(0, z, 1.1);
  m.clear(lamp.x, (z + lamp.z) / 2, 0.8);
};

/* --- Longlight Shore ------------------------------------------------------- */

const bigLog: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  const [from, to] = [0.9, 20.9];
  const at = (along: number, back = 3.82): Flat => spot.shore(back, along);
  const [low, high] = [m.ground(...at(from + 3)), m.ground(...at(to - 3))];
  const thick = (t: number): number => 0.6 - 0.31 * t;
  const middle = (t: number, up = 0): Point => {
    const [x, z] = at(from + (to - from) * t);
    return [x, low + (high - low) * ((t * 20 - 3) / 14) + thick(t) * 0.66 + up, z];
  };
  const SIDES = 9;
  m.pole(middle(0), middle(1), thick(0), thick(1), C.silver, SIDES, C.endOld, 4);
  /** On the flat of it, that far along. */
  const onTop = (along: number): Point => {
    const t = (along - from) / (to - from);
    return middle(t, thick(t) * Math.cos(Math.PI / SIDES));
  };

  // The root end of it, torn out of a bank somewhere.
  const heart = middle(0);
  const [far] = [middle(0.05)];
  const along: Flat = [far[0] - heart[0], far[2] - heart[2]];
  const yaw = Math.atan2(along[0], along[1]);
  m.within([heart[0], heart[2]], yaw, () => {
    // Its trunk runs off along +Z from here.
    m.rock(0, 0.08, [1.16, 1.26, 0.66], { cell: C.silver, top: C.silver, sides: 8, from: -0.52, sink: 0 });
    for (const i of upTo(12)) {
      const a = (i / 12) * TAU + rng.range(-0.18, 0.18);
      const long = rng.range(0.95, 1.5) * (Math.sin(a) < -0.5 ? 0.6 : 1);
      const back = rng.range(-0.5, 0.16);
      const ring = (r: number, z: number, w: number) => ({ at: [Math.cos(a + r * 0.12) * r, Math.sin(a + r * 0.12) * r, z] as Point, wide: w, deep: w });
      m.tube({ rings: [ring(0.32, 0.12, 0.16), ring(long * 0.6, back * 0.35 - 0.05, 0.09), ring(long, back, 0.024)], back: [0, 0, 1], sides: 5, cell: C.silver });
    }
    m.stop(0, 0, 0.85);
  }, { up: heart[1] - m.ground(heart[0], heart[2]) });

  for (const t of [0.22, 0.31, 0.47, 0.62, 0.83]) {
    const a = rng.range(0.2, 1.4) * (rng.chance(0.5) ? 1 : -1);
    const foot = middle(t);
    const [ox, oz] = [foot[0] - at(from + (to - from) * t, 2.8)[0], foot[2] - at(from + (to - from) * t, 2.8)[1]];
    const out = thick(t) + rng.range(0.2, 0.55);
    m.pole(foot, [foot[0] + ox * Math.sin(a) * out, foot[1] + Math.cos(a) * out, foot[2] + oz * Math.sin(a) * out], 0.075, 0.03, C.silver, 5, C.endOld);
  }

  // "Sand piled against its seaward side." More of it here and less there, and it runs out to nothing at both ends.
  const sand = upTo(17).map((i) => {
      const t = 0.03 + (i / 16) * 0.97;
      const full = Math.sin(Math.PI * Math.max(0.02, Math.min(0.98, i / 16))) ** 0.45;
      const [heap, r] = [rng.range(0.7, 1.12) * full, thick(t)];
      const reach = (0.95 + 0.5 * Math.sin(i * 1.3 + 0.6) + rng.range(0, 0.5)) * full + 0.12;
      const row = (back: number, up: number): Point => {
        const [x, z] = at(from + (to - from) * t, 3.82 - back);
        return [x, m.ground(x, z) + up, z];
      };
      const high = middle(t)[1] - m.ground(middle(t)[0], middle(t)[2]) + r * 0.5;
      return [row(r * 0.5, high * heap), row(r + 0.1 * reach, high * 0.72 * heap), row(r + 0.36 * reach, high * 0.36 * heap), row(r + 0.68 * reach, high * 0.11 * heap), row(r + reach, -0.05)];
    });
  m.drift(sand);
  // Up that and on to the top, and a step or two along: that is the way the fox comes.
  const [, crest, slope, foot, edge] = sand[2]! as [Point, Point, Point, Point, Point];
  const [cx, cz] = [edge[0] - crest[0], edge[2] - crest[2]];
  const off = 0.6 / Math.hypot(cx, cz);
  m.goesUp(m.on(edge[0] + cx * off, edge[2] + cz * off, 0), m.on(edge[0], edge[2], 0), foot, slope, crest, onTop(PUT_THERE.up), onTop(PUT_THERE.stands));
  // And there it puts them, where somebody can lean over and look.
  {
    const there = onTop(PUT_THERE.along);
    const [nx, nz] = at(PUT_THERE.along, 4.82);
    const inland: Point = [nx - there[0], 0, nz - there[2]];
    const lengthways = unit(sub(onTop(PUT_THERE.along + 0.5), onTop(PUT_THERE.along - 0.5)));
    const upwards = unit(cross(lengthways, inland));
    m.find('ls_fox_brings_something', there, {
      ...downAt(there, [inland[0], inland[2]], PUT_THERE.down, PUT_THERE.away, 0.48),
      faces: upwards[1] < 0 ? [-upwards[0], -upwards[1], -upwards[2]] : upwards,
      up: [-inland[0], 0, -inland[2]],
      wide: PUT_THERE.wide,
      high: PUT_THERE.high,
    });
  }
  for (const i of upTo(26)) {
    const t = i / 25;
    const [x, z] = at(from + (to - from) * t);
    m.stop(x, z, thick(t) + 0.03);
  }
  // "A bundle someone carried down and did not use", up against it.
  m.wood('pine', 'log', about(3.4, 15, 1.1).map((along) => at(along, 4.72)), bundled, { turned: 0.5, corded: true });
};

const plankWalk: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  for (const side of [-0.38, 0.38]) m.strip(upTo(8).map((i) => spot.trail(6.4 + i * 1.75, side)), 0.075, C.boardOld, 0.02);
  let missing = 0;
  for (const i of upTo(60)) {
    const out = 6.4 + i * 0.205;
    // Two whole stretches gone, and one here and there. Never two running otherwise.
    missing = (i > 17 && i < 22) || (i > 41 && i < 47) || (missing === 0 && rng.chance(0.2)) ? 1 : 0;
    if (missing) continue;
    const [skew, slip] = [rng.range(-0.03, 0.03), rng.range(-0.05, 0.05)];
    const end = (aside: number, by: number): Point => m.on(...spot.trail(out + by, aside + slip), 0.045 + rng.range(-0.012, 0.012));
    m.plank(end(-0.56, -skew), end(0.56, skew), 0.168, 0.036);
  }
  // Between the two stretches that are gone it is boards to walk on, a few at a time: they lie as the sand does.
  for (const [first, last] of [[0, 17], [22, 41], [47, 59]] as const) {
    const pieces = Math.ceil((last - first) / 5);
    const at = (k: number): Point => m.on(...spot.trail(6.3 + (first + ((last + 1 - first) * k) / pieces) * 0.205, 0), 0.06);
    for (const k of upTo(pieces)) m.tread(at(k), at(k + 1), 1.12, { boards: true });
  }
  // "One with a boot heel still stuck between them."
  const [x, z] = spot.trail(6.4 + 9.5 * 0.205, 0.2);
  const [bx, bz] = spot.trail(6.4 + 9.5 * 0.205 - 1, 0.2);
  const back: Flat = [bx - x, bz - z];
  m.find('ls_boot_in_the_planks', m.on(x, z, 0.085), { faces: [back[0], 1.35, back[1]], eye: m.on(x + back[0] * 0.56, z + back[1] * 0.56, 0.58), stand: [x + back[0] * 0.66, z + back[1] * 0.66], wide: 0.2, high: 0.14 });
  // And what somebody has stood in the other end of that gap, on any evening after the light went out.
  const [cx, cz] = spot.trail(6.4 + 9.5 * 0.205, -0.2);
  m.find('ls_light_stutters', m.on(cx, cz, 0.118), { faces: [back[0], 0.62, back[1]], eye: m.on(cx + back[0] * 0.5, cz + back[1] * 0.5, 0.47), stand: [cx + back[0] * 0.62, cz + back[1] * 0.62], wide: 0.19, high: 0.115 });
};

const wrackLine: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  const tide = (along: number, over = 0): Flat => spot.shore(0.72 + 0.4 * Math.sin(along * 0.8 + 1) + 0.22 * Math.sin(along * 2.1) + over, along);
  for (const i of upTo(22)) {
    const along = -6.4 + i * 0.6 + rng.range(-0.2, 0.2);
    const by = rng.range(-0.14, 0.14);
    const at = (k: number): Flat => {
      const [x, z] = tide(along + k * 0.32);
      return [x + by + rng.range(-0.06, 0.06), z + rng.range(-0.08, 0.08)];
    };
    m.strip([at(-1), at(0), at(1), at(2)], (t) => 0.05 + 0.2 * Math.sin(Math.PI * (0.12 + t * 0.8)), C.kelp, 0.035);
  }
  for (const i of upTo(6)) {
    const [x, z] = tide(-5 + i * 1.9 + rng.range(-0.4, 0.4));
    m.rock(x, z, [rng.range(0.4, 0.75), rng.range(0.1, 0.19), rng.range(0.3, 0.5)], { heap: true, cell: C.kelp, top: C.kelp, sides: 7 });
  }
  // One of glass, with a net on it, where the last tide left it.
  const along = -2.15;
  const [gx, gz] = tide(along);
  const [ix, iz] = spot.shore(3, along);
  const inland = Math.hypot(ix - gx, iz - gz);
  const up: Flat = [(ix - gx) / inland, (iz - gz) / inland];
  // What it is lying in, for whoever gets down to it.
  const weed = rng.split('weed');
  for (const i of upTo(9)) {
    const [a, bend, long, own] = [weed.range(0, TAU), weed.range(-0.7, 0.7), weed.range(0.14, 0.27), weed.range(0.62, 1.1)];
    const [cx, cz] = [gx + weed.range(-0.36, 0.36), gz + weed.range(-0.11, 0.11)];
    const at = (k: number): Flat => [cx + Math.cos(a + bend * k) * long * k, cz + Math.sin(a + bend * k) * long * k];
    m.tinted([own, own, own * 0.9], () => m.strip([at(-1), at(-0.4), at(0.3), at(1)], (t) => 0.008 + 0.05 * Math.sin(Math.PI * (0.06 + 0.9 * t)), C.kelp, 0.04 + i * 0.004, 0.008));
  }
  m.find('ls_float_with_a_name', m.on(gx, gz, 0.1), { faces: [up[0], 0.9, up[1]], eye: m.on(gx + up[0] * 0.5, gz + up[1] * 0.5, 0.58), stand: [gx + up[0] * 0.72, gz + up[1] * 0.72], wide: 0.25, high: 0.27 });
  // A fishing float, and the rope that was on it.
  const [fx, fz] = tide(0.5);
  m.rock(fx + 0.1, fz + 0.12, [0.34, 0.33, 0.34], { cell: C.orange, top: C.orange, sides: 9, sink: 0.12, turn: 0 });
  m.pole(m.on(fx + 0.1, fz + 0.12, 0.27), m.on(fx + 0.12, fz + 0.1, 0.36), 0.03, 0.03, C.black, 5, C.black);
  const rope = upTo(15).map((i): Point => {
    const a = i * 0.72;
    const r = 0.16 + i * 0.028;
    return m.on(fx - 0.25 + Math.cos(a) * r, fz + 0.12 + Math.sin(a) * r * 0.8, 0.03);
  });
  for (const i of upTo(14)) m.tube({ rings: [rope[i]!, rope[i + 1]!].map((at) => ({ at, wide: 0.018, deep: 0.018 })), back: [0, 1, 0], sides: 3, cell: C.rope });
  for (const i of upTo(7)) {
    const [x, z] = tide(-4.6 + i * 1.5);
    m.slab({ at: m.on(x + rng.range(-0.2, 0.2), z + rng.range(-0.15, 0.2), 0.05), size: [0.035, 0.006, 0.17], yaw: rng.range(0, TAU), pitch: rng.range(-0.5, -0.1), top: i % 3 === 0 ? C.black : C.white });
  }
  for (const i of upTo(6)) {
    const [x, z] = tide(-5.6 + i * 2.1);
    const [a, long] = [rng.range(0, TAU), rng.range(0.3, 0.8)];
    m.pole(m.on(x - Math.cos(a) * long, z - Math.sin(a) * long * 0.5, 0.05), m.on(x + Math.cos(a) * long, z + Math.sin(a) * long * 0.5, 0.04), 0.032, 0.014, C.silver, 5);
  }
  // And what of it burns: driftwood anywhere along it, and one slat of a pallet.
  // But for where the float is, and its rope.
  const washedUp = (first: number): Flat[] => about(first, 6.4).filter((by) => Math.abs(by - 0.5) > 1.4).map((by) => tide(by, 0.45));
  m.wood('driftwood', 'log', washedUp(3.2));
  m.wood('driftwood', 'kindling', washedUp(-4.1));
  m.wood('driftwood', 'tinder', washedUp(1.6));
  m.wood('oak', 'log', washedUp(5.2));
};

/** How far the hole for a pool is cut back from the pool, which has a collar of its own to cover the difference. */
export const CUT_BACK = 1.16;
const SEA_Y = -0.16;

/**
 * Black rock running out into the sea, with three holes in the top of it.
 *
 * What is in the holes is not here: it moves, and it is looked at from half a
 * metre off (`render/tidepools.ts`). On a night when the sea is over them this
 * is a dark shape under the water, and the few rocks that still stick up.
 */
const tidePools: Build = (m) => {
  const { rng, water, covered } = m.spot;
  // Its heights are the world's, and this is made from the ground at its front.
  const high = (y: number): number => y - SEA_Y + water - (covered ? 0.5 : 0);
  const [wide, mid] = [3.45, -3.6];
  /** Further towards the land than out to sea, so that it comes up out of the sand. */
  const deep = (seaward: number): number => (seaward > 0 ? 2.95 : 2.2);
  const edge = (angle: number): number => 1 + 0.06 * Math.sin(angle * 3 + 0.8) + 0.055 * Math.sin(angle * 5 + 2.1) + 0.03 * Math.sin(angle * 11 + 0.3);
  /** 0 in the middle, 1 at its edge. */
  const out = (x: number, z: number): number => {
    const [across, along] = [x / wide, (z - mid) / deep(z - mid)];
    return Math.hypot(across, along) / edge(Math.atan2(across, along));
  };
  /** A place that far out, this way round from the front of it. */
  const at = (angle: number, by: number): readonly [x: number, z: number] => [Math.sin(angle) * wide * by, mid + Math.cos(angle) * deep(Math.cos(angle)) * by];
  /*
   * Level about the pools, and from there down to the sand and the sea by
   * ledges, none of them straight. As one smooth curve it was a whale.
   */
  const LEDGES = [[0.47, 0.075], [0.7, 0.075], [0.89, 0.09]] as const;
  const top = (x: number, z: number): number => {
    const level = Math.min(...ROCK_POOLS.map((pool) => Math.hypot(x - pool.x, z - pool.z) - pool.radiusM * CUT_BACK * 1.38));
    const off = Math.min(1, Math.max(0, level / 0.3));
    const far = out(x, z) + 0.085 * Math.sin(x * 2.1 + z * 0.9 + 0.4) + 0.055 * Math.sin(z * 3.1 - x * 1.7 + 2);
    const down = LEDGES.reduce((sum, [from, step]) => sum + step * Math.min(1, Math.max(0, (far - from) / 0.05)), 0);
    return high(SHELF.topM - off * (down - 0.024 * Math.sin(x * 2.3 + 1) * Math.sin(z * 2.9)));
  };
  const rock = C.wetRock;
  // There and back again across its cell, so that no edge of it meets another edge.
  const over = 3;
  const back = (i: number): number => {
    const k = (((i / over) % 2) + 2) % 2;
    return k > 1 ? 2 - k : k;
  };
  const uv = (i: number, j: number): Point => m.uv(rock.x + 0.5 + back(i) * (rock.w - 1), rock.y + 0.5 + back(j) * (rock.h - 1));

  const every = 0.34;
  const [across, along] = [Math.ceil((wide * 1.1) / every), Math.ceil((deep(1) * 1.1) / every)];
  /** A place on it, or on the edge of whatever that would have been off or in: the rock, or one of the holes. */
  const place = (i: number, j: number): { at: Point; hole: number } => {
    let [x, z] = [i * every, mid + j * every];
    const k = out(x, z);
    if (k > 0.93) [x, z] = [x / k, mid + (z - mid) / k];
    const hole = covered ? -1 : ROCK_POOLS.findIndex((pool) => Math.hypot(x - pool.x, z - pool.z) < pool.radiusM * CUT_BACK + every / 2);
    if (hole >= 0) {
      const pool = ROCK_POOLS[hole]!;
      const far = Math.hypot(x - pool.x, z - pool.z) || 1;
      [x, z] = [pool.x + ((x - pool.x) / far) * pool.radiusM * CUT_BACK, pool.z + ((z - pool.z) / far) * pool.radiusM * CUT_BACK];
    }
    return { at: [x, top(x, z), z], hole };
  };
  // Wet and black, darker where it steps down, and green on the last step before the sea.
  const BLACK: Point = [0.76, 0.79, 0.84];
  const face = (a: Point, b: Point, c: Point, ...uvs: [Point, Point, Point]): void => {
    const heights = [a[1], b[1], c[1]];
    const [lowest, highest] = [Math.min(...heights), Math.max(...heights)];
    const [mx, mz] = [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3];
    const tint: Point = highest - lowest > 0.042 ? [0.46, 0.49, 0.55] : highest < high(SHELF.topM - 0.12) && mz < mid + 0.8 + Math.sin(mx * 3) * 0.5 ? [0.66, 0.78, 0.55] : BLACK;
    m.tinted(tint, () => m.triangle(a, b, c, ...uvs, [a[0], high(-9), a[2]]));
  };
  for (let j = -along; j < along; j++) {
    for (let i = -across; i < across; i++) {
      const [a, b, c, e] = [place(i, j), place(i + 1, j), place(i + 1, j + 1), place(i, j + 1)];
      if (a.hole >= 0 && a.hole === b.hole && b.hole === c.hole && c.hole === e.hole) continue;
      face(a.at, b.at, c.at, uv(i, j), uv(i + 1, j), uv(i + 1, j + 1));
      face(a.at, c.at, e.at, uv(i, j), uv(i + 1, j + 1), uv(i, j + 1));
    }
  }
  // Cracks, along the way the rock splits, with the last of the sea still in them.
  m.tinted([0.3, 0.33, 0.38], () => {
    for (const [x, z, long, half, lean] of [[-1.0, -2.75, 2.1, 0.035, 0.5], [0.92, -2.6, 2.6, 0.045, 0.42], [-2.5, -2.6, 1.2, 0.028, 0.62], [2.3, -2.55, 1.3, 0.03, 0.3], [0.1, -1.9, 0.9, 0.022, 1.25]] as const) {
      const steps = 6;
      const line = upTo(steps + 1).map((k): readonly [number, number, number] => {
        const t = k / steps - 0.5;
        const wander = 0.07 * Math.sin(k * 2.3 + x * 5);
        return [x + Math.sin(lean) * long * t + Math.cos(lean) * wander, z + Math.cos(lean) * long * t - Math.sin(lean) * wander, half * (k === 0 || k === steps ? 0.15 : 0.7 + 0.45 * Math.abs(Math.sin(k * 1.9 + z)))];
      });
      for (let k = 0; k < steps; k++) {
        const corner = (n: number, side: number): Point => {
          const [cx, cz, w] = line[n]!;
          const [px, pz] = [cx + Math.cos(lean) * w * side, cz - Math.sin(lean) * w * side];
          return [px, top(px, pz) + 0.012, pz];
        };
        const [a, b, c, e] = [corner(k, -1), corner(k, 1), corner(k + 1, 1), corner(k + 1, -1)];
        const under: Point = [a[0], high(-9), a[2]];
        m.triangle(a, b, c, uv(k, 0), uv(k, 0.3), uv(k + 1, 0.3), under);
        m.triangle(a, c, e, uv(k, 0), uv(k + 1, 0.3), uv(k + 1, 0), under);
      }
    }
  });
  // Its sides, down past the sand, from just under the edge of its top.
  const sides = 28;
  const ring = (k: number, by: number, y: number): Point => {
    const angle = ((k % sides) / sides) * TAU;
    const [x, z] = at(angle, edge(angle) * by * (1 + 0.035 * Math.sin((k % sides) * 4.7 + by * 9)));
    return [x, y, z];
  };
  const rings = [[0.95, SHELF.topM - 0.235], [1.01, SHELF.topM - 0.27], [1.04, -0.1], [1.12, -0.8]] as const;
  m.tinted(BLACK, () => {
    for (const k of upTo(sides)) {
      for (let r = 0; r + 1 < rings.length; r++) {
        const [[k0, y0], [k1, y1]] = [rings[r]!, rings[r + 1]!];
        const [a, b, c, e] = [ring(k, k0, high(y0)), ring(k + 1, k0, high(y0)), ring(k + 1, k1, high(y1)), ring(k, k1, high(y1))];
        const from: Point = [0, high(-0.4), mid];
        m.triangle(a, b, c, uv(k, r), uv(k + 1, r), uv(k + 1, r + 1), from);
        m.triangle(a, c, e, uv(k, r), uv(k + 1, r + 1), uv(k, r + 1), from);
      }
    }
  });
  /*
   * What has been left standing on the seaward side of it, which is what the
   * sea has to get past: one great lump with the rest of itself lying round it,
   * and one by itself. Six of a size in a row were somebody's teeth.
   */
  const stand = { cell: rock, top: rock, sink: 0, from: -0.5 - SEA_Y + water };
  for (const [x, z, w, h, d, turn, lx] of [
    [1.25, -6.25, 2.5, 1.72, 1.5, 2.7, -0.2], [-0.35, -6.35, 1.5, 0.98, 1.15, 1.9, 0.16], [2.95, -5.75, 1.25, 0.86, 1.0, 0.9, -0.1], [-1.35, -6.6, 0.8, 0.66, 0.7, 0.2, 0],
    [-3.75, -5.05, 1.35, 1.02, 1.1, 0.4, 0.06],
  ] as const) {
    const { peak } = m.rock(x, z, [w, h, d], { ...stand, turn, sides: 9, lean: [lx, 0.05] });
    m.stop(x, z, Math.min(w, d) * 0.46);
    // Out of the reach of most waves, and with a view of whoever is coming. The small one is under half of them.
    if (h > 0.8) m.perch(peak);
  }
  for (const i of upTo(5)) {
    const [x, z] = at(0.5 + i * 0.62 + rng.range(-0.2, 0.2), rng.range(1.08, 1.32));
    m.rock(x, z, [rng.range(0.22, 0.6), rng.range(0.14, 0.3), rng.range(0.2, 0.44)], { cell: rock, top: rock, sides: 6, sink: 0.36 });
  }
  // Weed, over the seaward edge and down it, in tresses.
  m.tinted([0.62, 0.66, 0.6], () => {
    for (const i of upTo(26)) {
      const angle = Math.PI + (i - 12.5) * 0.135 + rng.range(-0.05, 0.05);
      const half = rng.range(0.035, 0.065);
      const from = rng.range(0.8, 0.88);
      const drift = rng.range(-0.05, 0.05);
      const line = [from, 0.92, 1.0, 1.055, 1.09].map((by, k): Point => {
        const a = angle + drift * k;
        const [x, z] = at(a, edge(a) * by);
        return k < 2 ? [x, top(x, z) + 0.016, z] : [x, high([SHELF.topM - 0.17, 0, -0.2][k - 2]!), z];
      });
      const [ax, az] = [Math.cos(angle) * half, -Math.sin(angle) * half];
      const { kelp } = C;
      for (let k = 0; k + 1 < line.length; k++) {
        const [p, q] = [line[k]!, line[k + 1]!];
        const [w0, w1] = [[0.3, 1, 0.8, 1, 0.3][k]!, [0.3, 1, 0.8, 1, 0.3][k + 1]!];
        const [a, b, c, e]: Point[] = [[p[0] - ax * w0, p[1], p[2] - az * w0], [p[0] + ax * w0, p[1], p[2] + az * w0], [q[0] + ax * w1, q[1], q[2] + az * w1], [q[0] - ax * w1, q[1], q[2] - az * w1]];
        const [t, u] = [kelp.y + 0.5 + k * 11, kelp.y + 0.5 + (k + 1) * 11];
        const inside: Point = [0, high(-0.6), mid];
        m.triangle(a!, b!, c!, m.uv(kelp.x + 0.5, t), m.uv(kelp.x + kelp.w - 0.5, t), m.uv(kelp.x + kelp.w - 0.5, u), inside);
        m.triangle(a!, c!, e!, m.uv(kelp.x + 0.5, t), m.uv(kelp.x + kelp.w - 0.5, u), m.uv(kelp.x + 0.5, u), inside);
      }
    }
  });
  // Nobody stands in one of them.
  if (!covered) for (const pool of ROCK_POOLS) m.stop(pool.x, pool.z, pool.radiusM);
  const middle = mid + (deep(1) - deep(-1)) / 2;
  m.tread([-wide * 0.9, high(SHELF.topM), middle], [wide * 0.9, high(SHELF.topM), middle], (deep(1) + deep(-1)) * 0.9, { round: 0.09 });
};

/* --- Lantern Mesa ---------------------------------------------------------- */

const butteLookout: Build = (m) =>
  m.tinted(SANDSTONE, () => {
    const stone = lookout(m, [0, -1.1], [2.7, 0.46, 1.9]);
    m.rock(-1.6, -1.9, [1.5, 0.34, 1.1], { flat: true, sides: 8 });
    m.rock(1.5, -0.4, [0.7, 0.3, 0.6], { flat: true });
    // "A brass disk set into the rock at the edge of the bench, easy to walk over a hundred times."
    const [x, z] = [0.5, -1.6];
    const at: Point = [x, stone.top(x, z) + 0.03, z];
    const { eye, stand } = downAt(at, [0, 1], 0.75, 0.56);
    // Put in crooked, leaning to whoever was putting it in.
    m.find('lm_survey_marker', at, { faces: [0, 1, 0.24], up: [0, 0, -1], eye, stand, wide: 0.108, high: 0.095 });
  });

/** "The sixth one leads somewhere the others do not": a long stone on the top of it, and where that points, off to one side of the way. */
function pointsAt(m: Made, [x, up, z]: Point, [sx, sz]: Flat): void {
  const [dx, dz] = [x - sx, z - sz];
  const far = Math.hypot(dx, dz);
  m.slab({ at: [x - (dx / far) * 0.07, up + 0.025, z - (dz / far) * 0.07], size: [0.15, 0.06, 0.62], yaw: Math.atan2(-dx, -dz), top: C.slabTop, side: C.stone });
  const at: Point = [sx, m.ground(sx, sz) + 0.17, sz];
  const { eye, stand } = downAt(at, [dx, dz], 0.72, 1.06, 0.1);
  // Tipped towards the trail a little, as it has always lain.
  m.find('lm_sixth_cairn', at, { faces: [(dx / far) * 0.16, 1, (dz / far) * 0.16], up: [-dx, 0, -dz], eye, stand, wide: 0.62, high: 0.36 });
  m.stop(sx, sz, 0.34);
}

const cairnLine: Build = (m) =>
  // Of the palest stones there were, because the whole of a cairn is to be seen.
  m.tinted([1.3, 0.8, 0.55], () => {
    for (const i of upTo(7)) {
      const [x, z] = m.spot.trail(7.85 + i * 3.4, 1.45 + 0.3 * Math.sin(i * 1.9));
      // "One has fallen over and been rebuilt slightly wrong."
      if (i === 3) {
        m.cairn(x, z, 0.62, 0.6, { lean: [0.22, 0.12] });
        m.rock(x + 0.5, z + 0.32, [0.36, 0.13, 0.28], { flat: true });
        m.rock(x + 0.72, z - 0.1, [0.26, 0.1, 0.22], { flat: true });
      } else {
        const up = m.cairn(x, z, m.spot.rng.range(0.82, 1.05), m.spot.rng.range(0.52, 0.64));
        if (i === 5) pointsAt(m, [x, up, z], m.spot.trail(7.85 + i * 3.4, 4.2));
      }
      m.stop(x, z, 0.3);
    }
  });

/** How much of the way up it is, for so much of the way in from the edge of it to the lip of the hole, where it is worn round: and on the side where a bed of it still stands out. */
const WORN = [[0.05, 0.16, 0.12], [0.2, 0.42, 0.3], [0.29, 0.56, 0.68], [0.54, 0.81, 0.84], [0.8, 0.96, 0.96], [1, 1, 1]] as const;
/** How high the rock is over the floor of the hole, how far up from there the bottom is, and how high the water has ever been and is at the least. */
const HOLE = { up: 0.31, floor: 0.035, full: 0.235, dish: 0.08 } as const;

/**
 * "Cross-bedded sandstone", worn round, and "a basin in the rock, a metre across"
 * in the top of it. Its beds go round it as it has been worn and across it as
 * they were laid. On the wall of the basin is how high the water has been, and
 * there is as much in it as there is tonight, or none, and what that leaves.
 */
const pothole: Build = (m) =>
  m.within([0, -0.95], 0, () => {
    const { rng } = m.spot;
    const sides = 16;
    const turn = upTo(6).map(() => rng.range(0, TAU));
    const bent = (a: number, i: number, two: number, three: number): number => 1 + two * Math.sin(2 * a + turn[i]!) + three * Math.sin(3 * a + turn[i + 1]!);
    // The hole is not in the middle of it: there is least of it on the side that you come up to.
    const edge = (a: number): number => 1.42 * (bent(a, 0, 0.08, 0.06) - 0.13 * Math.cos(a + 0.5 * Math.sin(turn[5]!)));
    const hole = (a: number): number => 0.6 * bent(a, 2, 0.05, 0.035);
    const ring = (out: (a: number) => number, up: (x: number, z: number, a: number) => number): Point[] =>
      upTo(sides + 1).map((k) => {
        const a = ((k % sides) / sides) * TAU;
        const [x, z] = [Math.sin(a) * out(a), Math.cos(a) * out(a)];
        return [x, up(x, z, a), z];
      });
    // The ground comes up through anything that is lower than it is, so the bottom is over the highest of what there is under it.
    const floor = Math.max(m.ground(0, 0), ...ring(hole, (x, z) => m.ground(x, z)).map(([, y]) => y));
    const top = floor + HOLE.up;

    /** What goes between two rings, with how far down its cell each place is. Every four pieces round are the cell once across. */
    const band = (from: readonly Point[], to: readonly Point[], cell: Cell, down: (at: Point, far: 0 | 1) => number, inside: (at: Point) => Point, again = Infinity): void => {
      for (const k of upTo(sides)) {
        const [a, b, c, e] = [from[k]!, from[k + 1]!, to[k + 1]!, to[k]!];
        const [va, vb, vc, ve] = [down(a, 0), down(b, 0), down(c, 1), down(e, 1)];
        const less = again === Infinity ? 0 : Math.floor(Math.min(va, vb, vc, ve) / again) * again;
        const [l, r] = [cell.x + 0.5 + ((k % 4) / 4) * (cell.w - 1), cell.x + 0.5 + (((k % 4) + 1) / 4) * (cell.w - 1)];
        const uv = (u: number, v: number): Point => m.uv(u, cell.y + 0.5 + v - less);
        m.triangle(a, b, c, uv(l, va), uv(r, vb), uv(r, vc), inside(a));
        m.triangle(a, c, e, uv(l, va), uv(r, vc), uv(l, ve), inside(a));
      }
    };

    const laid = rng.range(0, TAU);
    const beds = ([x, , z]: Point): number => 120 - Math.hypot(x, z) * 42 + (x * Math.cos(laid) + z * Math.sin(laid)) * 20;
    const under = ([x, y, z]: Point): Point => [x * 0.8, y - 4, z * 0.8];
    const rows = [
      ring((a) => edge(a) * 1.06, (x, z) => m.ground(x, z) - 0.1),
      ...WORN.map(([way, smooth, stepped]) =>
        ring((a) => edge(a) + (hole(a) + 0.07 - edge(a)) * way, (x, z, a) => {
          const high = lerp(smooth, stepped, 0.5 + 0.5 * Math.sin(a + turn[5]!));
          return lerp(m.ground(x, z), top, high) + 0.02 * high * Math.sin(3 * a + way * 5 + turn[4]!);
        }),
      ),
    ];
    for (let i = 0; i + 1 < rows.length; i++) band(rows[i]!, rows[i + 1]!, C.slickrock, beds, under, BEDS);

    const wall = [
      rows.at(-1)!,
      ring(hole, () => top - 0.025),
      ring((a) => hole(a) - 0.05, () => top - 0.13),
      ring((a) => hole(a) - 0.075, () => floor + HOLE.floor + 0.03),
      ring((a) => hole(a) * 0.76, () => floor + HOLE.floor),
    ];
    band(wall[0]!, wall[1]!, C.slickrock, beds, under, BEDS);
    // The white mark on it is as high as the water has ever been.
    const down = ([, y]: Point): number => Math.max(0, Math.min(1, (top - 0.025 - y) / (HOLE.up - 0.025 - HOLE.floor))) * (C.bathRing.h - 1);
    const level = standsInTheRock(m.spot.tonight);
    const water = floor + (level === null ? HOLE.floor : lerp(HOLE.dish, HOLE.full, level));
    // What there is to see in the water is the sky, and not what is under it.
    const drowned = (build: () => void): void => m.tinted([0.13, 0.1, 0.085], build);
    for (let i = 1; i + 1 < wall.length; i++) {
      const piece = (): void => band(wall[i]!, wall[i + 1]!, C.bathRing, down, ([x, y, z]) => [x * 3, y - 0.4, z * 3]);
      if (wall[i]![0]![1] < water) drowned(piece);
      else piece();
    }
    if (level === null) m.disc([0, water, 0], 0.5, 0.5, C.driedMud, sides);
    else {
      drowned(() => m.disc([0, floor + HOLE.floor, 0], 0.5, 0.5, C.sand, sides));
      m.pool([0, water, 0], 0.62);
    }
    // Over the near side of it and looking at the middle, in the same place however much there is in it.
    const middle: Point = [0, floor + (HOLE.dish + HOLE.full) / 2, 0];
    m.find('lm_pothole_sky', middle, { ...downAt(middle, [0, 1], 0.715, 0.74), wide: 1, high: 0.68, reach: 2.3 });
    m.rock(1.6, 0.5, [0.5, 0.2, 0.4], { flat: true, cell: C.slickrock, top: C.slickrock });
    m.tread([0, top + 0.04, -1.75], [0, top + 0.04, 1.75], 3.5, { round: 0.3 });
    // It is round it that you walk.
    m.stop(0, 0, 0.42);
  });

const ringOfRocks: Build = (m) =>
  m.within([0, -0.8], 0, () => {
    const { rng } = m.spot;
    m.disc(m.on(0, 0, 0.025), 0.62, 0.62, C.char, 10);
    for (const i of upTo(9)) {
      const a = (i / 9) * TAU + 0.2;
      const size: Point = [rng.range(0.32, 0.46), rng.range(0.2, 0.32), rng.range(0.12, 0.18)];
      const by = (off: number, x = 0): void =>
        m.tinted(i % 3 === 1 ? [0.8, 0.37, 0.21] : [0.5, 0.31, 0.24], () =>
          m.slab({ at: [Math.sin(a + off) * 0.64, m.ground(0, 0) + size[1] * 0.42, Math.cos(a + off) * 0.64], size: [size[0] * (x || 1), size[1], size[2]], yaw: a + off + rng.range(-0.1, 0.1), pitch: -rng.range(0.05, 0.3), roll: x ? (off < 0 ? 0.14 : -0.1) : 0, top: C.slabTop, side: C.stone }),
        );
      // "One cracked clean through by heat."
      if (i === 0) {
        by(-0.17, 0.52);
        by(0.17, 0.46);
      } else by(0);
    }
    for (const [a, long] of [[0.4, 0.34], [1.9, 0.28], [3.6, 0.3]] as const) m.pole(m.on(-Math.cos(a) * long, -Math.sin(a) * long, 0.05), m.on(Math.cos(a) * long, Math.sin(a) * long, 0.09), 0.034, 0.02, C.char, 5);
    m.stop(0, 0, 0.62);
    // "A neat stack behind the fire ring, left by whoever built it."
    m.wood('mesquite', 'log', [0.06, -1.24], inRows(4));
    m.wood('mesquite', 'kindling', [0.78, -1.06], inRows(5), { turned: 0.12 });
    m.wood('mesquite', 'tinder', [-0.7, -1.08], inRows(5), { turned: -0.1 });
    m.stop(0.06, -1.24, 0.35);
  });

const dryWash: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  const line = (z: number, wave: number): Flat[] => upTo(9).map((i) => [-7.2 + i * 1.8, z + wave * Math.sin(i * 0.9 + 0.6)] as const);
  for (const [x, z] of line(-2, 0.5)) m.clear(x, z, 1.7);
  m.strip(line(-2, 0.5), (t) => 2.5 + 0.7 * Math.sin(t * 9), C.sand, 0.03);
  m.strip(line(-0.75, 0.42), (t) => 0.7 + 0.3 * Math.sin(t * 13), C.cobbles, 0.045);
  m.strip(line(-3.3, 0.5), 0.6, C.cobbles, 0.045);
  m.tinted(SANDSTONE, () => {
    // The ledge it has cut on its outside bend.
    for (const i of upTo(6)) {
      const [x, z] = [-6.4 + i * 2.5, -4.4 + 0.5 * Math.sin(i * 1.3)];
      const size: Point = [rng.range(2.3, 3), rng.range(0.55, 0.95), rng.range(1, 1.5)];
      m.rock(x, z, size, { flat: true, sides: 8, turn: 0.4 });
      m.rock(x + 0.5, z - 0.4, [size[0] * 0.7, size[1] + 0.35, size[2] * 0.7], { flat: true, sides: 7, turn: 0.4 });
      for (const k of [-0.7, 0.7]) m.stop(x + k, z, size[2] * 0.42);
    }
  });
  for (const i of upTo(8)) m.rock(rng.range(-6, 6), -0.75 + rng.range(-0.5, 0.4), [rng.range(0.16, 0.38), rng.range(0.12, 0.24), rng.range(0.16, 0.3)], { sides: 6, sink: 0.3 });
  // "From the head of the wash", which is as far up it as there is any.
  m.wood('oak', 'log', [-4.4, -1.9]);
  m.wood('oak', 'kindling', [-2.9, -1.6]);
};

/* --- Meltwater Cirque ------------------------------------------------------ */

const headwallLookout: Build = (m) => {
  lookout(m, [0, -1], [2.3, 0.62, 1.7], 0.9);
  m.rock(1.55, -0.7, [0.8, 0.5, 0.7], { sides: 8 });
  m.rock(-1.5, -1.2, [0.55, 0.36, 0.5]);
};

const tarnSlab: Build = (m) => {
  // Plates of it going down into the water one after another: two to walk out on, and the next one, which you see through it.
  const { water } = m.spot;
  const top = water + 0.16;
  m.rock(0, -0.9, [2.3, 0.7, 2.3], { flat: true, sides: 9, from: top - 0.7, sink: 0, turn: 0.2 });
  m.tread([0, top, -1.9], [0, top, 0.1], 2, { round: 0.1 });
  const next = water + 0.07;
  m.rock(-0.3, -2.7, [2, 0.8, 2.1], { flat: true, sides: 8, from: next - 0.8, sink: 0, turn: 0.5 });
  m.tread([-0.3, next, -3.5], [-0.3, next, -1.9], 1.6, { round: 0.1 });
  m.rock(1.3, -3.4, [1.9, 0.6, 1.6], { flat: true, sides: 8, from: water - 0.72, sink: 0 });
  m.rock(-1.5, -0.6, [0.7, 0.5, 0.6], { sides: 7 });
  m.rock(1.7, -0.5, [0.5, 0.34, 0.5], { sides: 7 });
  // And past the end of them it is deep, and as clear as it is anywhere. It stands in what has come down off the headwall since.
  const [x, z] = PACK.at;
  const bed = m.ground(x, z);
  // What floats in is left along the edge of it.
  m.wood('aspen', 'log', about(2.7, 7).map((along) => m.spot.shore(0.55, along)));
  m.wood('aspen', 'kindling', about(-2.3, 7).map((along) => m.spot.shore(0.55, along)));
  m.find('mc_thing_in_the_tarn', [x, bed + PACK.up, z], { faces: [Math.sin(PACK.turned), 0.09, Math.cos(PACK.turned)], up: [0.05, 1, 0], eye: [-0.3, next + PACK.eye, -3.55], stand: [-0.3, -3.15], wide: 0.5, high: 0.78 });
  for (const [dx, dz, w, h] of [[-0.24, 0.02, 0.26, 0.15], [0.2, 0.09, 0.3, 0.13], [0.02, -0.15, 0.34, 0.16], [0.42, -0.2, 0.2, 0.12], [-0.5, 0.3, 0.3, 0.14]] as const) m.rock(x + dx, z + dz, [w, h, w * 0.8], { sides: 6, sink: 0.25 });
};

/** Where the seat of it is, from the front of the wall. */
export const CAPSTONE: Flat = [1.86, -0.32];

const shelterWall: Build = (m) => {
  const arc = upTo(10).map((i): Flat => {
    const a = -2.15 + (i / 9) * 4.15;
    return [1.62 * Math.sin(a), -1.55 - 1.45 * Math.cos(a)];
  });
  m.wall(arc, (t) => 0.98 * Math.min(1, 0.62 + 2.6 * Math.min(t, 1 - t)), 0.5);
  // "A flat capstone that is the best seat in the cirque."
  const [x, z] = CAPSTONE;
  for (const side of [-0.36, 0.36]) m.rock(x + side, z + side * 0.2, [0.34, 0.42, 0.5], { sides: 6, sink: 0.1 });
  m.rock(x, z, [1.2, 0.13, 0.78], { flat: true, sides: 9, from: m.ground(x, z) + 0.38, sink: 0, turn: 0.2 });
  m.stop(x, z, 0.36);
  m.perch([x, m.ground(x, z) + 0.51, z]);
  m.rock(-0.4, -1.2, [0.4, 0.16, 0.34], { flat: true });
  m.disc(m.on(0.1, -1.7, 0.03), 0.36, 0.36, C.char, 9);
  // "A bundle of dwarf birch someone hauled up and cached under the wall": along the foot of it, inside.
  m.wood('birch', 'kindling', [-0.68, -2.38], bundled, { turned: 0.62, corded: true });
};

const bootCache: Build = (m) =>
  // Between the two stones the seat is on, and drawn out a little.
  m.within([CAPSTONE[0] - 1.9, CAPSTONE[1] + 0.1], 0.2, () => {
    m.slab({ at: [0, 0.07, 0], size: [0.25, 0.12, 0.17], top: C.can, side: C.can });
    m.slab({ at: [0.03, 0.02, 0.24], size: [0.25, 0.02, 0.17], yaw: 0.5, top: C.can });
    // The inside of it, which is only to be seen with nothing in there.
    m.slab({ at: [0, 0.131, 0], size: [0.22, 0.002, 0.14], top: C.black });
    m.lent(() => {
      m.slab({ at: [-0.02, 0.145, 0.01], size: [0.17, 0.03, 0.12], yaw: 0.1, top: C.pages });
      m.pole([-0.06, 0.168, 0.05], [0.08, 0.168, 0.0], 0.007, 0.004, C.yellow, 4);
    });
  });

const snowPatches: Build = (m) => {
  m.rock(0.5, -1.5, [2.2, 1.45, 1.6], { sides: 9 });
  m.rock(-1.3, -1.9, [1.1, 0.7, 0.9], { sides: 8 });
  m.stop(0.5, -1.5, 0.95);
  m.stop(-1.3, -1.9, 0.45);
  for (const [x, z, w, d, h, turn] of [[-0.6, -0.9, 3.2, 1.7, 0.16, 0.4], [1.9, -0.6, 1.5, 0.9, 0.1, 2.1], [-1.8, 0.5, 1.1, 0.7, 0.07, 4.4]] as const) lyingSnow(m, [x, z], [w, d], h, turn);
};

/** A line round something that has no particular edge, on the ground or a little above it. */
const ragged = (m: Made, [x, z]: Flat, [w, d]: Flat, turn: number, share: number, up: number): Point[] => {
  const sides = 17;
  return upTo(sides + 1).map((i) => {
    const a = (-(i % sides) / sides) * Math.PI * 2;
    const out = share * (1 + 0.17 * Math.sin(a * 2 + turn) + 0.12 * Math.sin(a * 3 + turn * 2.3) + 0.09 * Math.sin(a * 7 + turn * 5));
    return m.on(x + (Math.cos(a) * out * w) / 2, z + (Math.sin(a) * out * d) / 2, up);
  });
};

/** Ground that things with hooves stand about on: mud in the middle, and drying out round the edge. */
const trodden = (m: Made, at: Flat, size: Flat, turn: number): void => {
  const ring = (share: number, up: number): Point[] => ragged(m, at, size, turn, share, up);
  m.tinted([2.3, 2.2, 1.9], () => m.cloth([ring(1, 0.012), ring(0.8, 0.022)], C.soil, [5, 1]));
  m.tinted([1.55, 1.5, 1.4], () => m.cloth([ring(0.8, 0.022), ring(0.55, 0.026)], C.soil, [4, 1]));
  m.cloth([ring(0.55, 0.026), ring(0.01, 0.026)], C.soil, [3, 1]);
};

/** What is left of a drift: thin and ragged at its edge, and nowhere as deep as a boot. */
const lyingSnow = (m: Made, at: Flat, size: Flat, deep: number, turn: number): void => {
  m.drift([[1, 0.004], [0.92, deep * 0.2], [0.74, deep * 0.62], [0.36, deep], [0.01, deep * 0.94]].map(([share, up]) => ragged(m, at, size, turn, share!, up!)), { of: 'snow' });
};

/* --- Sweetgrass Coulee ----------------------------------------------------- */

/** The mill, and what it was for: a trough to the left of it with rain in it. */
const windmill: Build = (m) => {
  m.within([0, -MILL.back], 0, () => layMill(m));
  m.within([-1.72, -0.5], 0.1, () => {
    const [w, h, d] = [2, 0.54, 0.74];
    for (const z of [-1, 1]) {
      m.slab({ at: [0, h / 2 + 0.02, (z * d) / 2], size: [w, h, 0.035], top: C.steel, side: C.corrugated });
      m.slab({ at: [0, h + 0.03, (z * d) / 2], size: [w + 0.06, 0.05, 0.07], top: C.galvanised });
    }
    for (const x of [-1, 1]) {
      m.slab({ at: [(x * w) / 2, h / 2 + 0.02, 0], size: [0.035, h, d], top: C.steel, end: C.galvanised });
      m.slab({ at: [(x * w) / 2, h + 0.03, 0], size: [0.07, 0.05, d], top: C.galvanised });
    }
    m.pool([0, h - 0.1, 0], w / 2 - 0.03, d / 2 - 0.03);
    // The pipe that came to it from the well, over the back of it, and stops short.
    const top: Point = [0.62, 1.02, -0.56];
    m.pole([0.62, -0.1, -0.56], top, 0.034, 0.034, C.galvanised, 5);
    m.pole(top, [0.62, 1.02, -0.16], 0.03, 0.03, C.galvanised, 5);
    m.pole([0.62, 1.03, -0.16], [0.62, 0.84, -0.13], 0.03, 0.034, C.galvanised, 5);
    for (const x of [-0.68, 0, 0.68]) m.stop(x, 0, 0.4);
  });
  // What the cattle have done to the ground in front of it.
  trodden(m, [-1.5, 0.66], [3.2, 1.5], 1.3);
};

/** Half the length of it, metres. Dead straight, and past where you can go. */
const FENCE_HALF_M = 72;
const FENCE_POST_M = 4;

const fenceLine: Build = (m) => {
  const { spot } = m;
  const at = (along: number): Flat => {
    const [ax, az] = spot.shore(25.25, 0);
    const [bx, bz] = spot.shore(25.25, 1);
    return [ax + (bx - ax) * along, az + (bz - az) * along];
  };
  let last: Point | null = null;
  for (const i of upTo((FENCE_HALF_M * 2) / FENCE_POST_M + 1)) {
    const along = -FENCE_HALF_M + i * FENCE_POST_M + 1.4;
    const [x, z] = at(along);
    // Nobody fences the way in.
    if (spot.offTheWay(x, z) < 1.8) {
      last = null;
      continue;
    }
    const high = 1.24 + 0.09 * Math.sin(i * 2.7);
    const lean: Flat = [0.05 * Math.sin(i * 1.7), 0.05 * Math.sin(i * 3.1)];
    m.post(x, z, { high, thick: 0.062, cell: C.cedar, sides: 5, lean, taper: 0.86 });
    if (Math.abs(along) < 40) m.stop(x, z, 0.08);
    const foot = m.on(x, z);
    if (last) {
      for (const up of [0.3, 0.58, 0.86, 1.13]) m.wire([last[0], last[1] + up, last[2]], [foot[0], foot[1] + up, foot[2]]);
      // On the top wire, and across it: nothing sits along a wire.
      if (Math.abs(along) < 34) m.perch([(last[0] + foot[0]) / 2, (last[1] + foot[1]) / 2 + 1.13, (last[2] + foot[2]) / 2], { faces: [last[2] - foot[2], 0, foot[0] - last[0]] });
    }
    last = foot;
  }
  // "Two cedar fence posts, replaced and stacked": along the foot of it, on the side that the fire is.
  m.wood('oak', 'log', spot.shore(24.8, 3.3), undefined, { turned: Math.PI });
};

const gravelBar: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  const line = upTo(9).map((i) => spot.shore(0.62 + 0.5 * Math.sin((i / 8) * Math.PI), -4.4 + i * 1.1));
  m.strip(line, (t) => 0.3 + 1.7 * Math.sin(Math.PI * (0.06 + t * 0.88)), C.cobbles, 0.04);
  for (const i of upTo(26)) {
    const [x, z] = spot.shore(rng.range(-0.3, 1.5), rng.range(-3.8, 3.8));
    const s = rng.range(0.12, 0.34);
    m.tinted(rng.chance(0.4) ? [1.12, 0.98, 0.84] : [0.9, 0.94, 1], () => m.rock(x, z, [s * 1.25, s * 0.55, s], { sides: 7, cell: C.polished, top: C.polished, sink: 0.3 }));
    if (i > 24) break;
  }
  // "Stranded by a high water", and some of it has been since before the grass had grown round that.
  for (const [sort, first] of [['log', 1.7], ['kindling', -1.7], ['tinder', 3.1]] as const) m.wood('driftwood', sort, about(first, 4.2).map((along) => spot.shore(1, along)));
};

const buffaloRub: Build = (m) =>
  m.within([0, -1.25], 0, () => {
    m.tinted([0.98, 0.94, 0.92], () => {
      // Polished as high as a bison's shoulder, on the one side.
      const stone = m.rock(0, -0.05, [2.5, 2.1, 2], { sides: 11, turn: 0.35, level: true, worn: { cell: C.polished, up: 0.8 } });
      // "There is a gap under the polished side big enough for a hand."
      const x = 0.24;
      const low = m.ground(x, 1) + 0.03;
      const at: Point = [x, low + 0.146, stone.front(x, low + 0.05) + 0.25];
      m.find('sg_the_rub_stone', at, { ...downAt(at, [0, 1], RUB.down, 0.68), wide: 0.255, high: 0.26, reach: 1.8 });
      // "On the flat top of the stone", which is a hand higher than somebody's eyes, and so at the edge of it.
      const edge = stone.front(-0.12, stone.peak[1] - 0.03) - 0.08;
      m.keeps('sg_the_rub_stone', [-0.12, stone.top(-0.12, edge), edge], { faces: [-0.2, 0, 1] });
    });
    trodden(m, [0, 0.8], [3.7, 2.4], 3.4);
    m.stop(0, 0, 1.05);
  });

/* --- Cicada Bottoms -------------------------------------------------------- */

const lawnChair = (m: Made): void => {
  for (const x of [-0.27, 0.27]) {
    m.pole([x, 0, 0.26], [x, 0.44, -0.24], 0.013, 0.013, C.steel, 4);
    m.pole([x, 0, -0.26], [x, 0.44, 0.24], 0.013, 0.013, C.steel, 4);
    m.pole([x, 0.44, -0.2], [x * 1.02, 0.94, -0.4], 0.013, 0.013, C.steel, 4);
    m.slab({ at: [x, 0.62, 0.02], size: [0.045, 0.02, 0.46], top: C.boardOld });
  }
  m.slab({ at: [0, 0.42, 0.01], size: [0.5, 0.016, 0.46], pitch: -0.06, top: C.webbing });
  m.slab({ at: [0, 0.69, -0.3], size: [0.5, 0.46, 0.016], pitch: -0.38, top: C.webbing });
};

const fishingPlatform: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  const [w, near, far] = [3.4, -0.3, -4.1];
  const top = Math.max(m.ground(0, near) + 0.12, spot.water + 0.42);
  for (const i of upTo(18)) {
    const z = near - 0.1 - i * 0.212;
    if (i === 11) continue;
    const [by, up, askew] = [rng.range(-0.12, 0.12), rng.range(-0.008, 0.008), rng.range(-0.02, 0.02)];
    const cell = rng.next() < 0.5 ? C.board : C.boardOld;
    // "Three boards replaced in newer wood, and one that is a slightly different width and always creaks."
    m.plank([-w / 2 + by, top - 0.02 + up, z], [w / 2 + by, top - 0.02, z + askew], i === 7 ? 0.15 : 0.195, 0.04, [3, 4, 9].includes(i) ? C.boardNew : cell);
    if (i === 7) m.tread([-w / 2, top, z], [w / 2, top, z], 0.15, { creaks: true });
  }
  for (const x of [-1.3, 1.3]) m.pole([x, top - 0.1, near], [x, top - 0.1, far], 0.07, 0.07, C.boardOld, 4);
  // Cypress posts, some of which go on up.
  for (const [x, z, up] of [[-1.62, -0.6, 0.1], [1.62, -0.6, 0.12], [-1.62, far + 0.1, 1.95], [1.62, far + 0.1, 1.05], [-1.62, -2.3, 0.06], [1.62, -2.3, 1.02]] as const) {
    m.post(x, z, { high: top + up - m.ground(x, z), thick: 0.105, cell: C.silver, sides: 7, taper: 0.88, sink: 0.4 });
    m.stop(x, z, 0.1);
  }
  // "A hook for a lantern."
  m.pole([-1.62, top + 1.86, far + 0.1], [-1.3, top + 1.92, far + 0.1], 0.014, 0.014, C.rust, 4);
  m.pole([-1.3, top + 1.92, far + 0.1], [-1.27, top + 1.8, far + 0.1], 0.013, 0.01, C.rust, 4);
  // "A shelf of rusted coffee cans full of tackle."
  m.plank([1.6, top + 0.98, far + 0.1], [1.6, top + 0.98, -2.3], 0.24, 0.035, C.board);
  for (const i of upTo(5)) {
    const [z, r] = [far + 0.5 + i * 0.29 + rng.range(-0.05, 0.05), rng.range(0.052, 0.07)];
    if (i === 2) {
      // The third one, which can be gone through: from beside the chair, and not through it.
      const at: Point = [1.54, top + 1.148, z + 0.037];
      m.find('cb_coffee_can_tackle', at, { ...downAt(at, [-0.74, 0.67], CAN.down, 0.6), wide: 0.25, high: 0.24 });
      continue;
    }
    m.drum(1.58, z, [r, top + 1], [r, top + 1 + r * 2.5], C.can, { sides: 7, times: 1 });
    m.disc([1.58, top + 1 + r * 2.2, z], r, r, C.black, 7);
    if (i % 2 === 0) m.pole([1.58, top + 1.05, z], [1.6 + rng.range(-0.05, 0.05), top + 1.27, z + 0.05], 0.006, 0.004, C.steel, 4);
  }
  m.within([-0.62, -2.9], 2.75, () => lawnChair(m), { up: top - m.ground(-0.62, -2.9) });
  m.within([0.55, -3], 3.4, () => lawnChair(m), { up: top - m.ground(0.55, -3) });
  m.stop(-0.62, -2.9, 0.22);
  m.stop(0.55, -3, 0.22);
  // As near to the boat as anybody gets.
  m.lookout('cb_boat_name', [0, top + 1.5, far + 0.36], [0, far + 0.48]);
  // The top of a post, and the water under the edge of the boards.
  m.perch([-1.62, top + 1.95, far + 0.1]);
  for (const x of [-1, 1]) m.perch([x * (w / 2 + 0.6), spot.water, far + 1.2], { wet: true, faces: [-x, 0, 0.4] });
  m.tread([0, top, near], [0, top, far], w, { boards: true });
  // On the side of it that is away from the way in: there is a gauge at the other. "Split and stacked, up off the mud on two bricks": one under each of the bottom two.
  const side = spot.shore(0, 1)[0] < 0 ? -1 : 1;
  const stack: Flat = [side * (w / 2 + 0.62), near - 0.2];
  m.within(stack, 0.1, () => {
    for (const x of [-0.17, 0.17]) m.slab({ at: m.on(x, 0, 0.03), size: [0.105, 0.075, 0.215], top: C.brick });
  });
  m.wood('oak', 'log', stack, crosswise(3, 2), { turned: 0.1, up: 0.068 });
  m.wood('oak', 'kindling', [stack[0] + side * 0.56, near - 0.1], inRows(5), { turned: 0.1 });
  m.wood('oak', 'tinder', [stack[0] + side * 0.9, near + 0.02], inRows(5), { turned: 0.1 });
  m.stop(...stack, 0.34);
  // "Fat lighter, in a coffee can", on the near end of the boards.
  const can: Flat = [-side * (w / 2 - 0.3), near - 0.32];
  const tin = { radius: 0.082, high: 0.17 };
  m.drum(...can, [tin.radius, top], [tin.radius, top + tin.high], C.can, { sides: 9 });
  m.drum(...can, [tin.radius * 0.94, top + 0.06], [tin.radius * 0.94, top + tin.high], C.rust, { sides: 9, inside: true });
  m.disc([can[0], top + 0.07, can[1]], tin.radius * 0.94, tin.radius * 0.94, C.black, 9);
  m.wood('pine', 'tinder', can, onEnd(tin.radius * 0.9, tin.high), { up: top - m.ground(...can) + 0.01 });
  // And what has come down the river and been caught by the posts.
  m.wood('driftwood', 'log', [-side * (w / 2 + 0.42), -1.75], undefined, { turned: Math.PI / 2, afloat: true });
  m.wood('driftwood', 'kindling', [side * (w / 2 + 0.4), -2.2], undefined, { turned: Math.PI / 2, afloat: true });
};

const drumFire: Build = (m) =>
  m.within([0, -0.42], 0, () => {
    const [r, low, high] = [0.31, 0.3, 0.72];
    for (const i of upTo(3)) {
      const a = (i / 3) * TAU + 0.5;
      m.pole([Math.sin(a) * r * 1.16, -0.05, Math.cos(a) * r * 1.16], [Math.sin(a) * r * 0.98, low + 0.16, Math.cos(a) * r * 0.98], 0.022, 0.022, C.rust, 4);
    }
    m.drum(0, 0, [r, low], [r, high], C.rust, { sides: 14, times: 4 });
    m.drum(0, 0, [r * 1.06, high - 0.035], [r * 1.06, high], C.rust, { sides: 14, times: 4 });
    m.drum(0, 0, [r * 0.94, low + 0.1], [r * 0.94, high], C.char, { sides: 14, times: 3, inside: true });
    m.disc([0, high, 0], 0, 0, C.char, 3);
    for (const k of upTo(14)) {
      // Its rim, seen from above.
      const [a, b] = [(k / 14) * TAU, ((k + 1) / 14) * TAU];
      const at = (angle: number, q: number): Point => [Math.sin(angle) * r * q, high, Math.cos(angle) * r * q];
      m.panel(at(a, 0.94), [at(b, 0.94)[0] - at(a, 0.94)[0], 0, at(b, 0.94)[2] - at(a, 0.94)[2]], [at(a, 1.06)[0] - at(a, 0.94)[0], 0, at(a, 1.06)[2] - at(a, 0.94)[2]], C.rust, [1, 1], [0, 0, 0]);
    }
    m.disc([0, high - 0.14, 0], r * 0.94, r * 0.94, C.glowHole, 12);
    for (const [a, l] of [[0.3, 0.22], [1.5, 0.2], [2.5, 0.24]] as const) m.pole([-Math.cos(a) * l, high - 0.12, -Math.sin(a) * l], [Math.cos(a) * l, high - 0.07, Math.sin(a) * l], 0.036, 0.03, C.char, 5);
    // "Rusted through in one spot so a bar of orange light escapes sideways."
    board(m, [0.05, low + 0.15, r + 0.002], [0.17, 0.09, 0.012], 'glowHole', 'rust', 'rust', { roll: 0.12 });
    board(m, [0.13, low + 0.1, r - 0.01], [0.06, 0.05, 0.02], 'glowHole', 'rust', 'rust', { roll: -0.3 });
    m.stop(0, 0, 0.36);
  });

const sunkenBoat: Build = (m) => {
  const [x, z] = m.spot.shore(-13.6, 1.2);
  // Nose down and over on one side, with the water inside it as black as the
  // water outside; and what is out of the water is the end of it with a name on,
  // which is turned to the far end of the platform, or near enough.
  const [px, pz] = m.spot.shore(-3, 8.2);
  const [dx, dz] = [px - x, pz - z];
  for (let t = 0.1; t < 0.9; t += 0.1) m.clear(x + dx * t, z + dz * t, 0.8);
  m.within([x, z], Math.atan2(dz, -dx) + 0.24, () => {
    const { wide, high, narrows } = TRANSOM;
    const [long, tall, slopes] = [3.9, 0.5, 0.1];
    const hull = (from: Point, across: Point, down: Point, n: Flat, inside: Point): void => {
      m.panel(from, across, down, C.olive, n, inside);
      // And the other side of the same skin, seen from as far out as that is in.
      m.panel(from, across, down, C.galvanised, n, sub(add(add(add(from, from), across), down), inside));
    };
    for (const side of [-1, 1]) {
      hull([-long / 2, tall, (side * wide) / 2], [long, 0, 0], [slopes, -tall, -side * narrows], [3, 1], [0, 0.2, 0]);
      m.slab({ at: [0, tall + 0.012, (side * wide) / 2], size: [long, 0.03, 0.06], top: C.galvanised });
    }
    // The outside of that is what there is to find, and the inside of it is the same as the rest.
    m.panel([-long / 2, tall, -wide / 2], [0, 0, wide], [slopes, -tall, 0], C.galvanised, [1, 1], [-9, 0, 0]);
    m.find('cb_boat_name', [-long / 2 + slopes / 2 - 0.004, tall / 2, 0], { faces: [-tall, -slopes, 0], up: [0, 1, 0], wide: wide + 0.1, high });
    hull([long / 2, tall, -wide / 2], [0, 0, wide], [-0.5, -tall, 0], [1, 1], [0, 0.2, 0]);
    for (const at of [-1.2, 0.1, 1.2]) m.slab({ at: [at, tall - 0.12, 0], size: [0.24, 0.03, wide - 0.06], top: C.boardOld });
    // "One small tree growing out of it."
    m.pole([-0.55, 0.1, 0.1], [-0.72, 1.35, 0.32], 0.034, 0.018, C.silver, 5);
    m.pole([-0.72, 1.3, 0.32], [-0.95, 1.95, 0.3], 0.018, 0.008, C.silver, 4);
    m.pole([-0.66, 0.95, 0.24], [-0.36, 1.6, 0.52], 0.014, 0.006, C.silver, 4);
    for (const [lx, ly, lz, s] of [[-0.95, 1.95, 0.3, 0.62], [-0.34, 1.6, 0.54, 0.5], [-0.74, 1.5, 0.12, 0.46]] as const) m.rock(lx, lz, [s, s * 0.62, s * 0.9], { cell: C.turf, top: C.turf, from: ly - s * 0.3, sink: 0, sides: 6 });
  }, { up: m.spot.water - m.ground(x, z) - 0.28, roll: -0.15, pitch: 0.2 });
  m.stop(x, z, 0.9);
};

const gaugeBoard: Build = (m) => {
  const { water, tonight } = m.spot;
  const z = -GAUGE.outM;
  // "Never quite the same number twice": how far up the board the water is, is how high it is tonight.
  const at = (feet: number): number => water + (feet - lerp(...GAUGE.tonight, tonight)) * GAUGE.footM;
  const flood = at(GAUGE.flood);
  // It goes on up for a long way past where anybody would think to put a figure.
  for (const [from, to, tint] of [[m.ground(0, z) - 0.4, flood - 0.15, 0.68], [flood - 0.15, flood, 0.3], [flood, at(GAUGE.to) + 0.16, 1.14]] as const) {
    m.tinted([tint, tint * 0.97, tint * 0.93], () => m.pole([0, from, z], [0, to, z], 0.13, 0.126, C.silver, 8, to > flood ? C.endOld : null));
  }
  m.stop(0, z, 0.14);
  m.highWater = flood;
  const face = z + 0.15;
  const back = face + GAUGE.backM;
  m.find('cb_gauge_reading', [0, at(GAUGE.looked), face], {
    eye: [0.05, m.ground(0, back) + 1.56, back], stand: [0.05, back + 0.05], first: [0, at(3.4), face], wide: 1.3, high: 1.5,
  });
};

/* --- Ashfall Barrens ------------------------------------------------------- */

/** The wood of it, and the pipe. What is in it, what comes off it and the plug are `render/soak.ts`. */
const soakingBox: Build = (m) =>
  m.within([0, -TUB.behindM], 0, () => {
    const { wideM: w, highM: h, deepM: d, sideM: t, floorM, pipe, drain } = TUB;
    for (const side of [-1, 1]) {
      m.panel([-w / 2, h, (side * d) / 2], [w, 0, 0], [0, -h - 0.12, 0], C.cedar, [6, 1], [0, 0, 0]);
      m.panel([-w / 2 + t, h, side * (d / 2 - t)], [w - t * 2, 0, 0], [0, -h, 0], C.cedar, [6, 1], [0, 0, side * d]);
      m.panel([(side * w) / 2, h, -d / 2], [0, 0, d], [0, -h - 0.12, 0], C.cedar, [4, 1], [0, 0, 0]);
      m.panel([side * (w / 2 - t), h, -d / 2], [0, 0, d], [0, -h, 0], C.cedar, [4, 1], [side * w, 0, 0]);
      m.slab({ at: [0, h + 0.012, side * (d / 2 - 0.02)], size: [w + 0.08, 0.035, 0.11], top: C.cedar });
      m.slab({ at: [side * (w / 2 - 0.02), h + 0.012, 0], size: [0.11, 0.035, d], top: C.cedar });
    }
    // The boards in the bottom, darker for being under water, and the hole in them.
    m.tinted([0.62, 0.62, 0.64], () => m.panel([-w / 2 + t, floorM, -d / 2 + t], [w - t * 2, 0, 0], [0, 0, d - t * 2], C.cedar, [7, 1], [0, -1, 0]));
    m.disc([drain.x, floorM + 0.004, drain.z], 0.052, 0.052, C.brass, 9);
    m.disc([drain.x, floorM + 0.007, drain.z], 0.036, 0.036, C.black, 9);
    // What will not fit goes over the end, and has done for years.
    m.tinted([0.42, 0.46, 0.44], () => m.panel([w / 2 + 0.004, h, -0.34], [0, 0, 0.26], [0, -h - 0.02, 0], C.cedar, [1, 1], [0, 0, 0]));

    /*
     * "Fed by a pipe hammered into the seep." It comes up through its own crust
     * behind the box, a yard off, where whoever it was found it.
     */
    const [x, z] = [pipe.x - 0.06, -d / 2 - 0.86];
    const [foot, up] = [m.ground(x, z), h + 0.3];
    m.drum(x, z, [0.62, foot - 0.14], [0.3, foot + 0.07], C.sulphur, { sides: 11, times: 4, rough: 0.12 });
    m.drum(x, z, [0.3, foot + 0.07], [0.06, foot + 0.13], C.sulphur, { sides: 11, times: 2, rough: 0.1 });
    for (const [a, r, s] of [[0.7, 0.55, 0.2], [2.4, 0.62, 0.15], [3.6, 0.5, 0.24], [5.1, 0.66, 0.17]] as const) {
      m.rock(x + Math.sin(a) * r, z + Math.cos(a) * r, [s, s * 0.5, s * 0.8], { cell: C.sulphur, top: C.sulphur, sides: 6 });
    }
    m.steams([x, foot + 0.12, z], 0.4);
    m.pole([x, foot - 0.2, z - 0.05], [x, up, z], 0.03, 0.03, C.rust, 6);
    m.pole([x, up, z - 0.02], [pipe.x, h + 0.19, pipe.z - 0.04], 0.03, 0.03, C.galvanised, 6);
    m.pole([pipe.x, h + 0.205, pipe.z - 0.045], [pipe.x, pipe.up, pipe.z], 0.03, 0.034, C.rust, 6);
    m.stop(x, z, 0.3);
    m.clear(x, z, 0.75);

    /*
     * "A wooden bench, and a broom leaning against it." It is at this end of the
     * box and not at the one that the water goes over, and it can be stood on:
     * there is a pine bowed down over it.
     */
    const { aside, from, to, high, wide } = TUB_BENCH;
    m.plank([aside, high - 0.025, to], [aside, high - 0.025, from], wide, 0.05, C.cedar);
    for (const bz of [to - 0.2, from + 0.2]) m.slab({ at: [aside, 0.2, bz], size: [0.26, 0.44, 0.06], top: C.cedar });
    // And from a little way off it: a body is wider than half a bench.
    m.tread([aside, high, from - 0.1], [aside, high, to + 0.1], wide + 0.42, { boards: true });
    m.pole([aside - 0.31, 0.14, to - 0.6], [aside - 0.15, 1.32, to - 0.96], 0.014, 0.014, C.pole, 5);
    m.slab({ at: [aside - 0.33, 0.08, to - 0.56], size: [0.09, 0.22, 0.3], yaw: -0.2, roll: -0.12, top: C.rope });
    // "A pencilled note under the bench", between the boards and the leg of it.
    const note: Point = [aside - 0.19, high - 0.045, to - 0.25];
    m.find('ab_who_keeps_the_tub', note, { ...downAt(note, [-1, 0], UNDER_BENCH.down, 0.5), wide: 0.142, high: 0.142 });
    for (const sx of [-0.55, 0, 0.55]) m.stop(sx, 0, 0.56);
    underATarp(m);
    if (m.spot.left?.('ab_the_ground_breathes')) m.within([NEW_VENT.aside, TUB.behindM + NEW_VENT.out], 0.7, () => aNewVent(m));
  });

/** "Afterwards a thin new vent opens beside the tub, hissing quietly." The other three were like this once. */
function aNewVent(m: Made): void {
  const rng = m.spot.rng.split('a new vent');
  m.drum(0, 0, [0.27, -0.05], [0.13, 0.055], C.sulphur, { sides: 9, times: 2, rough: 0.16 });
  m.drum(0, 0, [0.13, 0.055], [0.065, 0.085], C.sulphur, { sides: 9, times: 1, rough: 0.12 });
  m.drum(0, 0, [0.045, 0.03], [0.065, 0.085], C.char, { sides: 9, times: 1, inside: true, rough: 0.12 });
  m.disc([0, 0.035, 0], 0.055, 0.055, C.black, 7);
  for (const i of upTo(6)) {
    const [a, r, s] = [(i / 6) * TAU + rng.range(-0.4, 0.4), rng.range(0.24, 0.42), rng.range(0.05, 0.1)];
    m.rock(Math.sin(a) * r, Math.cos(a) * r, [s, s * 0.5, s * 0.8], { cell: C.sulphur, top: C.sulphur, sides: 5 });
  }
  m.steams([0, 0.08, 0], 0.34);
}

/** "A stack under a tarp by the tub, replenished by whoever looks after this place": at the end of it that the bench is not. */
function underATarp(m: Made): void {
  const [x, z] = [TUB.wideM / 2 + 1.12, 0.1];
  m.within([x, z], 0.16, () => {
    m.wood('birch', 'log', [-0.24, 0], inRows(4), { roofed: true });
    m.wood('birch', 'kindling', [0.28, 0.02], inRows(6), { roofed: true });
    m.wood('birch', 'tinder', [0.52, 0.08], undefined, { roofed: true });
    // Four sticks, the front two longer, and it hangs down at the back.
    const [half, front, back] = [0.66, 0.36, -0.36];
    const corner = (side: number, end: number): Point => m.on(side * half, end, end > 0 ? 0.78 : 0.56);
    for (const side of [-1, 1]) for (const end of [front, back]) m.pole(m.on(side * half, end, -0.15), add(corner(side, end), [0, 0.03, 0]), 0.018, 0.016, C.pole, 4);
    const sag = (side: number, end: number): Point => add(between(between(corner(-1, end), corner(1, end), (side + 1) / 2), corner(0, end), 0), [0, -0.07 * (1 - side * side), 0]);
    const hem = (side: number): Point => m.on(side * half * 1.02, back - 0.13, 0.2 + 0.05 * Math.sin(side * 3 + 1));
    m.cloth([1, 0, -1, -2].map((row) => [-1, -0.33, 0.33, 1].map((side): Point => (row === 1 ? add(sag(side, front), [0, 0, 0.1]) : row === 0 ? add(between(sag(side, front), sag(side, back), 0.5), [0, -0.05 * (1 - side * side), 0]) : row === -1 ? sag(side, back) : hem(side)))), C.olive, [1, 1]);
  });
}

/** "The count is always thirty-one." */
export const STAKES = 31;

const stakeLine: Build = (m) => {
  const { rng } = m.spot;
  for (const i of upTo(STAKES)) {
    const [x, z] = m.spot.trail(6.75 + i * 0.86, -1.3 + 0.1 * Math.sin(i * 1.3));
    const [high, lean] = [rng.range(0.78, 0.92), [rng.range(-0.05, 0.05), rng.range(-0.05, 0.05)] as const];
    const [foot, top] = [m.on(x, z, -0.15), m.on(x + lean[0], z + lean[1], high)];
    m.pole(foot, between(foot, top, 0.55), 0.02, 0.02, C.board, 4);
    m.pole(between(foot, top, 0.55), top, 0.023, 0.023, C.yellow, 4, C.yellow);
    m.stop(x, z, 0.03);
  }
  // "Walk out past the last stake in the direction the line was going."
  const at = m.on(...m.spot.trail(35.8, -1.5), LAST_STAKE.high / 2);
  const eye = m.on(...m.spot.trail(33.45, -1.32), 1.5);
  m.find('ab_thirty_second_stake', at, { faces: [eye[0] - at[0], 0, eye[2] - at[2]], up: [0, 1, 0], eye, stand: m.spot.trail(33.3, -1.3), wide: 0.34, high: LAST_STAKE.high });
};

const steamVents: Build = (m) => {
  const { rng } = m.spot;
  for (const [k, [x, z]] of m.spot.vents.entries()) {
    m.within([x, z], k * 1.7, () => {
      const [wide, high] = [rng.range(0.62, 0.8), rng.range(0.16, 0.26)];
      m.drum(0, 0, [wide, -0.16], [0.4, high * 0.7], C.sulphur, { sides: 11, times: 4, rough: 0.09 });
      m.drum(0, 0, [0.4, high * 0.7], [0.2, high], C.sulphur, { sides: 11, times: 2, rough: 0.09 });
      m.drum(0, 0, [0.13, high - 0.2], [0.2, high], C.char, { sides: 11, times: 2, inside: true, rough: 0.09 });
      m.disc([0, high - 0.16, 0], 0.17, 0.17, C.black, 9);
      for (const i of upTo(5)) {
        const [a, r, s] = [rng.range(0, TAU), rng.range(0.6, 0.95), rng.range(0.12, 0.26)];
        m.rock(Math.sin(a) * r, Math.cos(a) * r, [s, s * 0.55, s * 0.8], { cell: i % 2 ? C.sulphur : C.stone, top: C.sulphur, sides: 6 });
      }
      m.steams([0, high, 0], 1, true);
      m.stop(0, 0, 0.34);
    });
  }
  // "Dried on the warm ground beside a vent", and not in the channel that it came down.
  const beside = (...order: readonly number[]): Flat[] =>
    order.flatMap((k) => [[1.25, 0.2], [-1.25, 0.2], [0.9, 0.9], [-0.9, 0.9], [1, -0.8], [-1, -0.8]].map(([x, z]) => [m.spot.vents[k % m.spot.vents.length]![0] + x!, m.spot.vents[k % m.spot.vents.length]![1] + z!] as const));
  m.wood('driftwood', 'log', beside(0, 1, 2));
  m.wood('driftwood', 'kindling', beside(1, 2, 0));
};

const ashDunes: Build = (m) => {
  const { rng } = m.spot;
  // Not across from you but away from you, so that whichever side the sun is on there is a lit side and a dark one.
  for (const [ox, oz, long, high, turn] of [[-0.8, -2.2, 9.5, 0.86, 1.12], [4.9, -3.4, 8.5, 0.98, 1.3], [-6.6, -4.6, 10, 0.78, 1]] as const) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = (along: number, across: number, up: number): Point => m.on(ox + along * cos - across * sin, oz + along * sin + across * cos, up);
    m.drift(
      upTo(13).map((i) => {
        const t = i / 12;
        const along = (t - 0.5) * long;
        // Bent like a bow, with both its ends ahead of it.
        const across = -1.5 * Math.sin(t * Math.PI) + 0.16 * Math.sin(t * 13 + ox);
        const full = Math.sin(Math.PI * Math.max(0.015, Math.min(0.985, t))) ** 0.8 * rng.range(0.92, 1.08);
        // Long and easy up the windward side and steep down the other, and it runs out to nothing all the way round, more here and less there.
        return [
          at(along + rng.range(-0.15, 0.15), across + (2.5 + rng.range(-0.35, 0.35)) * full, -0.05),
          at(along, across + 1.55 * full, high * full * 0.24),
          at(along, across + 0.66 * full, high * full * 0.74),
          at(along, across, high * full),
          at(along, across - 0.4 * full, high * full * 0.6),
          at(along + rng.range(-0.1, 0.1), across - (1.15 + rng.range(-0.12, 0.16)) * full, -0.06),
        ];
      }),
      { of: 'blown', grown: true },
    );
  }
};

/* --- Mirror Flats ---------------------------------------------------------- */

const picnicTable: Build = (m) =>
  m.within([0, -1.3], 0, () => {
    m.slab({ at: [0, 0.03, 0], size: [2.9, 0.16, 2.5], top: C.concrete, side: C.edgeLine, end: C.edgeLine, back: C.edgeLine });
    const y = 0.11;
    tableTop(m, y + 0.75, 0.04, 'mf_the_table_carving');
    for (const side of [-1, 1]) {
      for (const k of [0, 1]) m.plank([-0.95, y + 0.45, side * (0.66 + k * 0.16)], [0.95, y + 0.45, side * (0.66 + k * 0.16)], 0.146, 0.04);
      const x = side * 0.82;
      for (const z of [-1, 1]) {
        m.pole([x, y, z * 0.62], [x, y + 0.72, z * 0.2], 0.026, 0.026, C.galvanised, 5);
        m.slab({ at: [x, y + 0.01, z * 0.62], size: [0.14, 0.02, 0.14], top: C.steel });
      }
      m.pole([x, y + 0.42, -0.86], [x, y + 0.42, 0.86], 0.024, 0.024, C.galvanised, 5);
      m.pole([x, y + 0.72, -0.36], [x, y + 0.72, 0.36], 0.024, 0.024, C.galvanised, 5);
    }
    for (const x of [-0.6, 0, 0.6]) m.stop(x, 0, 0.66);
    m.tread([0, y, -1.25], [0, y, 1.25], 2.9);
  });

const boatRamp: Build = (m) => {
  const { water } = m.spot;
  // Where it starts on the bank, and where it goes under.
  const [from, to, w] = [1.7, -4.6, 3.4];
  const [high, low] = [m.ground(0, from) + 0.05, water - 0.3];
  const run = (z: number): number => high + ((low - high) * (from - z)) / (from - to);
  const lie = (z: number): number => Math.max(run(z), ...upTo(5).map((k) => m.ground(-w / 2 + (k * w) / 4, z) + 0.035));
  const rows = upTo(8).map((i) => from + ((to - from) * i) / 7);
  m.cloth(rows.map((z) => upTo(3).map((k): Point => [-w / 2 + (k * w) / 2, lie(z), z])), C.concrete, [1, 2]);
  for (const side of [-1, 1]) {
    for (const [i, z] of rows.entries()) {
      const next = rows[i + 1];
      if (next === undefined) break;
      m.plank([(side * w) / 2, lie(z), z], [(side * w) / 2, lie(next), next], 0.2, 0.22, C.edgeLine, { end: C.edgeLine });
    }
  }
  m.tread([0, high, from], [0, low, to], w);
  // Up to its ankles off the side of the end of it.
  m.perch([-w / 2 - 0.35, water - 0.08, to + 0.9], { wet: true });
  m.within([w / 2 + 0.55, 0.3], -0.12, () => {
    m.post(0, 0, { high: 1.72, thick: 0.05, sides: 4, lean: [0.03, 0] });
    board(m, [0.03, 1.5, 0.062], [0.72, 0.54, 0.02], 'noWake', 'steel');
    m.stop(0, 0, 0.08);
    m.find('mf_the_ramp_sign', [0.03, 1.5, 0.074], { eye: [0.05, 1.53, 0.72], stand: [0.05, 0.86], wide: 0.38, high: 0.28 });
    // In the one side of it, with enough behind the plate to hold it there, and over none of what that says.
    m.keeps('mf_the_ramp_sign', [0.455, 1.545, 0.049], { up: [0.07, 1, 0] });
    // "Stacked behind the boat ramp sign."
    m.wood('oak', 'log', [0.1, -0.5], piled(3), { turned: Math.PI / 2 });
    m.wood('oak', 'kindling', [0.72, -0.46], piled(3, 0.3));
  });
};

const causeway: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  // As far as there is any ground to put it on, getting narrower with the
  // distance. It begins the way a load of gravel ends, and not like the end of
  // a plank; and it is salted, or at night it is the brightest thing there is.
  const nose = (t: number): number => 2.3 * Math.min(1, 0.3 + 0.7 * Math.sqrt((t * 37 * 2.2) / 2.4));
  m.tinted([0.6, 0.59, 0.62], () =>
    m.strip(upTo(38).map((i) => spot.trail(3.6 + i * 2.2, 0.14 * Math.sin(i * 0.7))), nose, C.gravel, 0.035, 0.026));
  // "With your own footprints on it", which is one pair coming and none going.
  for (const i of upTo(26)) {
    const [x, z] = spot.trail(3.9 + i * 0.36, (i % 2 ? 0.14 : -0.14) + rng.range(-0.03, 0.03));
    const [bx, bz] = spot.trail(4.16 + i * 0.36, (i % 2 ? 0.12 : -0.12));
    m.tinted([0.36, 0.35, 0.37], () => m.strip([[x, z], [bx, bz]], 0.1, C.gravel, 0.044));
  }
  // As far as anybody has carried it from the truck that is at the other end.
  m.wood('mesquite', 'log', spot.trail(6.9, 1.75), bundled, { turned: 0.5, corded: true });
  m.wood('mesquite', 'kindling', spot.trail(6.3, 1.9), bundled, { turned: -0.3, corded: true });
};

const rangeLookout: Build = (m) =>
  m.tinted(SALTED, () => {
    lookout(m, [0, -0.85], [2.1, 0.44, 1.5], 0.2);
    m.rock(1.4, -0.5, [0.8, 0.2, 0.6], { flat: true, cell: C.salt, top: C.salt });
    m.rock(-1.2, -1.4, [0.9, 0.24, 0.7], { flat: true, cell: C.salt, top: C.salt });
  });

const measuringPole: Build = (m) => {
  const [x, z] = m.spot.shore(-15, 0);
  const { water } = m.spot;
  const [foot, top, r]: [Point, Point, number] = [[x, m.ground(x, z) - 0.3, z], [x + 0.1, water + 3.1, z], 0.075];
  // Its stripes again every so often, and it is thinner behind what is painted round it low down, or the two of them come through each other.
  const pieces = Math.round((top[1] - foot[1]) / 1.5);
  const up = (over: number): number => (water + over - foot[1]) / (top[1] - foot[1]);
  const [from, to] = [up(POLE_PAINTED.from + 0.01), up(POLE_PAINTED.to - 0.01)];
  for (const i of upTo(pieces)) {
    const [low, high] = [i / pieces, (i + 1) / pieces];
    const waist = [from, to].filter((t) => t > low && t < high).flatMap((t) => [t - 0.001, t + 0.001]);
    const rings = [low, ...waist, high];
    m.tube({
      rings: rings.map((t) => ({ at: between(foot, top, t), wide: t > from && t < to ? r * 0.8 : r, deep: t > from && t < to ? r * 0.8 : r })),
      down: rings.map((t) => (t - low) / (high - low)),
      back: [0, 0, 1],
      sides: 12,
      cell: C.stripes,
    });
  }
  m.disc(top, r, r, C.white, 12);
  m.stop(x, z, 0.08);
  // "Forty centimetres up", which is over the knees of whoever has waded out to it.
  const [nx, nz] = m.spot.shore(-14, 0);
  const at: Point = [x + 0.026, water + POLE_PAINTED.at, z];
  m.find('mf_the_pole_mark', [at[0] + (nx - x) * 0.078, at[1], at[2] + (nz - z) * 0.078], {
    faces: [nx - x, 0, nz - z],
    up: [0.0273, 1, 0],
    eye: [x + (nx - x) * 0.6, water + 0.62, z + (nz - z) * 0.6],
    stand: [x + (nx - x) * 0.74, z + (nz - z) * 0.74],
    wide: 0.2,
    high: 0.3,
  });
  // And the last of the ones it was measured from, at the edge.
  m.rock(0.2, -0.6, [0.5, 0.26, 0.4], { flat: true, cell: C.salt, top: C.salt });
  // "Wood from an old shoreline", which is further up than there is any now.
  for (const [sort, first] of [['log', -1.9], ['kindling', 1.7], ['tinder', 3]] as const) m.wood('driftwood', sort, about(first, 9).map((along) => m.spot.shore(1.9, along)));
};

/* --- Foxglove Fells -------------------------------------------------------- */

const sheepfold: Build = (m) =>
  m.tinted(GRITSTONE, () => {
    const { spot } = m;
    const [r, cz] = [4.45, -4.75];
    const gap = 0.75 / r;
    const wall = upTo(27).map((i): Flat => {
      const a = gap + (i / 26) * (TAU - gap * 2);
      return [r * Math.sin(a), cz + r * Math.cos(a)];
    });
    // As high as the one that goes in front of it for somebody with an ear to it, for as far as that goes. And a little lower where sheep have been getting out at the back.
    m.wall(wall, (t) => WALL.high - 0.17 * Math.max(0, 1 - ((t - 0.6) / 0.14) ** 2), 0.5);
    // "A lintel over the gap with a date cut into it that is worn almost smooth."
    for (const side of [-1, 1]) {
      m.slab({ at: m.on(side * 0.84, cz + r - 0.03, 0.94), size: [0.34, 2.1, 0.52], yaw: side * 0.04, top: C.slabTop, side: C.stone });
      m.stop(side * 0.86, cz + r - 0.03, 0.26);
    }
    const { wide, high, deep } = LINTEL;
    const [, y, z] = m.on(0, cz + r - 0.02, 2.13);
    frontless(m, [0, y, z], [wide, high, deep], C.stone, C.slabTop);
    const front = z + deep / 2;
    m.find('ff_lintel_date', [0, y, front], { faces: [0, 0, 1], up: [0, 1, 0], eye: [0, y - 0.44, front + 0.74], stand: [0, front + 0.84], wide: 0.66, high: 0.27 });
    // "A stone-lined hearth against the north wall."
    const [nx, nz] = spot.north;
    m.within([nx * (r - 0.62), cz + nz * (r - 0.62)], Math.atan2(-nx, -nz), () => {
      for (const side of [-1, 1]) {
        m.slab({ at: [side * 0.62, 0.42, 0], size: [0.26, 0.9, 0.62], top: C.slabTop, side: C.stone });
        m.stop(side * 0.62, 0, 0.26);
      }
      m.slab({ at: [0, 0.95, 0], size: [1.66, 0.2, 0.7], top: C.slabTop, side: C.stone });
      m.slab({ at: [0, 0.45, -0.26], size: [1.04, 0.9, 0.1], top: C.char });
      m.disc([0, 0.03, 0.1], 0.5, 0.42, C.char, 9);
      // "Cut birch by the hearth, left by whoever was here last, kept dry under a slate", and the bag that it came in.
      m.within([1.38, 0.2], -0.16, () => {
        for (const x of [-0.46, 0.46]) m.slab({ at: m.on(x, 0, 0.2), size: [0.12, 0.56, 0.36], top: C.stone });
        m.slab({ at: m.on(0, 0, 0.505), size: [1.14, 0.045, 0.52], roll: 0.02, top: C.slabTop, side: C.stone });
        m.wood('birch', 'log', [0, 0.02], inRows(4), { roofed: true });
        for (const [x, round] of [[-0.46, 0.22], [0, 0.35], [0.46, 0.22]] as const) m.stop(x, 0, round);
      });
      const bag: Flat = [-1.24, 0.22];
      m.tinted([0.92, 0.84, 0.7], () => {
        m.drum(...bag, [0.19, m.ground(...bag) - 0.03], [0.15, m.ground(...bag) + 0.25], C.sand, { sides: 9, times: 1, rough: 0.1 });
        m.drum(...bag, [0.14, m.ground(...bag) + 0.05], [0.15, m.ground(...bag) + 0.25], C.sand, { sides: 9, times: 1, inside: true });
      });
      m.wood('birch', 'kindling', bag, onEnd(0.14, 0.25), { up: 0.01 });
      m.wood('birch', 'tinder', [-1.66, 0.3]);
    });
  });

const beck: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  m.tinted([0.7, 0.66, 0.6], () => {
    const top = spot.water;
    // A sill it comes down over.
    const wide = mostly(spot);
    for (const i of upTo(4)) {
      const [x, z] = spot.shore(-0.35 - i * (wide / 3.6), 0.3 + 0.2 * Math.sin(i * 2));
      m.rock(x, z, [1, 0.5, 0.9], { flat: true, sides: 7, from: top - 0.4 + (i % 2) * 0.06, sink: 0 });
    }
    for (const i of upTo(9)) {
      const [x, z] = spot.shore(i % 2 ? rng.range(-0.3, 0.5) : -wide + rng.range(-0.5, 0.3), -2.6 + i * 0.62);
      const s = rng.range(0.4, 0.95);
      m.rock(x, z, [s * 1.2, s * 0.8, s], { sides: 7 });
      if (s > 0.7) m.stop(x, z, s * 0.42);
    }
  });
  m.wood('aspen', 'log', about(2.5, 6).map((along) => spot.shore(1, along)));
  m.wood('aspen', 'kindling', about(-2.3, 6).map((along) => spot.shore(1, along)));
};

const waymarkCairn: Build = (m) =>
  m.within([0, -0.85], 0, () =>
    m.tinted(GRITSTONE, () => {
      const { rng } = m.spot;
      m.drum(0, 0, [0.86, -0.2], [0.72, 0.8], C.drystone, { sides: 11, times: 4, rough: 0.05 });
      m.drum(0, 0, [0.72, 0.8], [0.5, 1.62], C.drystone, { sides: 11, times: 3, rough: 0.05 });
      m.drum(0, 0, [0.5, 1.62], [0.3, 2.02], C.drystone, { sides: 11, times: 2, rough: 0.05 });
      m.disc([0, 2, 0], 0.32, 0.32, C.slabTop, 11);
      m.rock(0, 0, [0.62, 0.17, 0.52], { flat: true, from: 2, sink: 0 });
      m.rock(0.02, 0.02, [0.36, 0.16, 0.3], { flat: true, from: 2.16, sink: 0 });
      m.rock(0, 0, [0.17, 0.24, 0.15], { from: 2.3, sink: 0, sides: 6 });
      for (const i of upTo(12)) {
        const [a, up] = [i * 2.4, 0.15 + (i / 12) * 1.6];
        const r = 0.86 - up * 0.26;
        m.slab({ at: [Math.sin(a) * r, up, Math.cos(a) * r], size: [rng.range(0.24, 0.42), rng.range(0.08, 0.15), 0.24], yaw: a, roll: rng.range(-0.1, 0.1), top: C.slabTop, side: C.stone });
      }
      for (const i of upTo(6)) m.rock(Math.sin(i * 1.1) * 1.1, Math.cos(i * 1.1) * 1.05, [0.32, 0.18, 0.26], { sides: 6 });
      m.stop(0, 0, 0.88);
    }),
  );

const peatCutting: Build = (m) => {
  const { rng } = m.spot;
  const [w, face, high] = [5, -1.1, 0.86];
  const columns = [-4.7, -3.9, -3.1, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.1, 3.9, 4.7];
  const shoulder = (x: number): number => {
    const t = Math.max(0, Math.min(1, (4.7 - Math.abs(x)) / 2.2));
    return t * t * (3 - 2 * t);
  };
  const lip = (x: number): Point => m.on(x, face + 0.12 * Math.sin(x * 1.9), high * shoulder(x));
  // What the spade left: cut down to the ground, and nothing at either end of it.
  for (const [i, x] of columns.entries()) {
    const next = columns[i + 1];
    if (next === undefined) break;
    const [a, b] = [lip(x), lip(next)];
    const [c, e]: Point[] = [[b[0], m.ground(b[0], b[2]) - 0.08, b[2]], [a[0], m.ground(a[0], a[2]) - 0.08, a[2]]];
    const [u0, u1] = [((x + 4.7) / 2.35) % 1, (((x + 4.7) / 2.35) % 1) + (next - x) / 2.35];
    const uv = (u: number, v: number): Point => m.uv(C.peatFace.x + 0.5 + Math.min(1, u) * (C.peatFace.w - 1), C.peatFace.y + 0.5 + Math.min(1, v) * (C.peatFace.h - 1));
    const back: Point = [(x + next) / 2, a[1], face - 5];
    const [da, db] = [(a[1] - e![1]) / high, (b[1] - c![1]) / high];
    m.triangle(a, b, c!, uv(u0, 0), uv(u1, 0), uv(u1, db), back);
    m.triangle(a, c!, e!, uv(u0, 0), uv(u1, db), uv(u0, da), back);
  }
  // The moor going on over the top of it, heather and all, and back down to where it was.
  m.drift(
    [0, 1.2, 2.7, 4.4].map((back, j) =>
      columns.map((x): Point => (j === 0 ? add(lip(x), [0, 0.015, 0.05]) : m.on(x * (1 + j * 0.05), face - back, [0, 1, 0.62, -0.05][j]! * (j === 3 ? 1 : high * shoulder(x)) + rng.range(-0.02, 0.05)))),
    ),
    { grown: true },
  );
  m.strip([[-w / 2, face + 0.7], [0, face + 0.7], [w / 2, face + 0.7]], 1.5, C.soil, 0.03);
  for (const x of [-1.6, 0, 1.6]) m.clear(x, face + 0.7, 0.9);
  // "A stack of cut turves that never dried."
  m.within([1.35, 0.1], 0.5, () => {
    for (const row of upTo(4)) {
      for (const i of upTo(5 - row)) {
        const across = row % 2 === 0;
        const at = (i - (4 - row) / 2) * 0.2;
        const [yaw, roll] = [rng.range(-0.12, 0.12), rng.range(-0.06, 0.06)];
        // "Underneath the stack", where there ought to be another of them.
        if (row === 0 && i === 2) continue;
        m.slab({ at: [across ? at : 0, 0.07 + row * 0.125, across ? 0 : at], size: across ? [0.16, 0.12, 0.4] : [0.4, 0.12, 0.16], yaw, roll, top: C.soil, side: C.peatFace });
      }
    }
    const before: Point = [0, 0.22, 0.62];
    m.find('ff_turves_that_never_dried', before, { ...downAt(before, [0, 1], TURVES.down, 0.75), wide: 0.52, high: 0.3 });
    m.keeps('ff_turves_that_never_dried/cloth', [0.02, 0.51, 0], { faces: [0.1, 0, 1] });
    m.stop(0, 0, 0.34);
  });
  // "The spade stands upright in the cutting face": at the foot of that, leaning back on it.
  m.keeps('ff_turves_that_never_dried', m.on(-0.55, face + 0.2, 0.02), { faces: [0.12, 0.13, 1], up: [-0.05, 1, -0.13] });
  // Nobody walks up a face as high as their waist. Round to the back of it, and
  // up onto the moor, which has not stopped growing.
  for (const i of upTo(7)) m.stop(-w / 2 + (i * w) / 6, face - 0.5, 0.45, { grown: true });
  for (const x of [-3, -1, 1, 3]) m.clear(x, face - 1.8, 2);
  // "Dug out of a peat hag", and left on the edge of it.
  m.wood('oak', 'log', [-1.95, face + 0.85]);
};

const gateToNowhere: Build = (m) => {
  const { rng } = m.spot;
  m.tinted(GRITSTONE, () => {
    for (const side of [-1, 1]) {
      const wall = upTo(6).map((i): Flat => [side * (0.86 + i * 0.68), -0.42 + 0.12 * Math.sin(i * 1.4)]);
      // "In a stretch of collapsed wall."
      m.wall(wall, (t) => (side > 0 ? 1.02 - 0.95 * t ** 1.6 : 0.95 - 0.62 * t), 0.48);
      m.slab({ at: m.on(side * 0.72, -0.42, 0.62), size: [0.26, 1.5, 0.34], yaw: side * 0.06, roll: side * 0.02, top: C.slabTop, side: C.stone });
      m.stop(side * 0.74, -0.42, 0.18);
      for (const i of upTo(5)) {
        const s = rng.range(0.18, 0.36);
        m.rock(side * rng.range(1.7, 4.4), -0.42 + rng.range(-0.9, 0.9), [s * 1.3, s * 0.6, s], { sides: 6 });
      }
    }
  });
  // "Still hung, still swinging."
  const hung = new Made(m.spot);
  const bar = (a: Point, b: Point, r = 0.015): void => hung.pole(a, b, r, r, C.iron, 5);
  const [w, low, high] = [1.12, 0.16, 1.14];
  for (const y of [low, high]) bar([0, y, 0], [w, y, 0], 0.02);
  for (const i of upTo(7)) bar([(i * w) / 6, i % 6 === 0 ? 0.08 : low, 0], [(i * w) / 6, high + (i % 6 === 0 ? 0.06 : 0.1), 0], i % 6 === 0 ? 0.024 : 0.013);
  bar([0, low, 0], [w, high, 0], 0.013);
  m.swings = { made: hung, at: m.on(-0.58, -0.42), yaw: -0.62 };
};

/* --- Cedar Switchback ------------------------------------------------------ */

const plankBridge: Build = (m) => {
  const { spot } = m;
  const [near, far] = [spot.shore(0.75, 0), spot.shore(-spot.widestM - 0.75, 0)];
  const y = Math.max(m.ground(...near), m.ground(...far)) + 0.07;
  const run: Flat = [far[0] - near[0], far[1] - near[1]];
  const long = Math.hypot(...run);
  m.within([near[0], near[1]], Math.atan2(run[0], run[1]), () => {
    // Over the water along +Z.
    for (const [x, end] of [[-0.17, 0.1], [0.17, -0.06]] as const) m.plank([x, 0, -0.1], [x, 0.01, long + end], 0.31, 0.065, x < 0 ? C.board : C.boardOld);
    for (const z of [0.1, long - 0.1]) m.slab({ at: [0, -0.09, z], size: [0.95, 0.16, 0.2], top: C.boardOld });
    for (const x of [-0.62, 0.62]) {
      for (const z of [0.05, long - 0.05]) {
        m.pole([x, -0.5, z], [x * 1.04, 1.06, z], 0.055, 0.05, C.cedar, 6, C.endGrain);
        m.stop(x, z, 0.09);
      }
      // "With a section of the cable replaced in newer wire."
      const line = (t: number): Point => [x * 1.02, 0.98 - 0.5 * t * (1 - t), 0.05 + (long - 0.1) * t];
      for (const i of upTo(8)) {
        const fresh = x > 0 && (i === 3 || i === 4);
        m.pole(line(i / 8), line((i + 1) / 8), fresh ? 0.013 : 0.016, fresh ? 0.013 : 0.016, fresh ? C.steel : C.rust, 4);
      }
      for (const t of x > 0 ? [0.375, 0.625] : []) m.slab({ at: line(t), size: [0.05, 0.05, 0.08], top: C.steel });
    }
    m.tread([0, 0.035, -0.1], [0, 0.035, long + 0.1], 0.68, { boards: true });
  }, { up: y - m.ground(...near) });
  m.wood('birch', 'log', about(-2, 7).map((along) => spot.shore(1.05, along)));
  m.wood('birch', 'kindling', about(1.6, 7).map((along) => spot.shore(1.1, along)));
};

const slot: Build = (m) => {
  const { spot } = m;
  const { rng } = spot;
  m.tinted(WET, () => {
    // Carved in bands on the far side, where it has gone on cutting.
    for (const i of upTo(5)) {
      const [x, z] = spot.shore(-mostly(spot) - 0.5 - 0.25 * Math.sin(i * 1.7), -3.4 + i * 1.7);
      const [w, h, d] = [rng.range(2, 2.6), rng.range(1.7, 2.6), rng.range(1.2, 1.7)];
      m.rock(x, z, [w, h * 0.45, d * 1.15], { sides: 9, flat: true });
      m.rock(x + 0.1, z, [w * 0.82, h * 0.3, d * 0.86], { sides: 9, flat: true, from: m.ground(x, z) + h * 0.3 });
      m.rock(x - 0.1, z, [w * 0.98, h * 0.42, d * 1.06], { sides: 9, flat: true, from: m.ground(x, z) + h * 0.54, top: C.turf });
      m.stop(x, z, d * 0.5);
    }
    for (const i of upTo(5)) {
      const [x, z] = spot.shore(-0.05 + 0.12 * Math.sin(i * 2.1), -2.6 + i * 1.3);
      m.rock(x, z, [1.35, 0.42, 0.8], { sides: 8, flat: true, top: i % 2 ? C.turf : C.slabTop });
    }
  });
  // "A pool at the bottom that holds a green light even at night."
  const [x, z] = spot.shore(-spot.wideM * 0.52, 0.2);
  m.disc([x, spot.water + 0.012, z], Math.min(1.5, spot.wideM * 0.42), Math.min(1.15, spot.wideM * 0.42), C.greenPool, 14);
  // "Wedged in the slot by high water", which was over the rocks on this side.
  m.wood('driftwood', 'log', about(1.9, 3.4).map((along) => spot.shore(0.55, along)));
  m.wood('driftwood', 'kindling', about(-1.5, 3.4).map((along) => spot.shore(0.55, along)));
};

const trailSign: Build = (m) =>
  m.within([0, -0.09], 0, () => {
    for (const x of [-0.46, 0.46]) {
      m.post(x, 0, { high: 1.92, thick: 0.06, sides: 6, cell: C.cedar, end: C.endGrain, lean: [x * 0.03, 0], sink: 0.3 });
      m.stop(x, 0, 0.1);
    }
    for (const [i, cell] of (['trailA', 'trailB', 'trailC'] as const).entries()) {
      board(m, [0.015 * (i - 1), 1.7 - i * 0.255, 0.075], [1.24, 0.218, 0.04], cell, 'board', 'cedar', { roll: [0.012, -0.02, 0.03][i]! });
    }
    // "One arrow has been prised off, leaving four clean screw holes." When it is back it is under those, on the post, pointing the way it did.
    m.keeps('cs_missing_arrow', [0.47, 0.995, 0.056], { up: [0.05, -1, 0] });
  });

const cacheBox: Build = (m) =>
  m.within([0, -0.5], 0, () => {
    const top = 0.46;
    m.drum(0, 0, [0.42, -0.1], [0.3, 0.16], C.bark, { sides: 9, times: 3, rough: 0.06 });
    m.drum(0, 0, [0.3, 0.16], [0.27, top], C.bark, { sides: 9, times: 3, rough: 0.06 });
    m.disc([0, top, 0], 0.28, 0.28, C.endGrain, 9);
    const [w, h, d] = [0.46, 0.24, 0.2];
    m.tinted([0.4, 0.4, 0.4], () => m.slab({ at: [0, top + 0.01, 0.02], size: [w - 0.03, 0.02, d - 0.03], top: C.olive }));
    for (const z of [-1, 1]) board(m, [0, top + h / 2, 0.02 + (z * d) / 2], [w, h, 0.012], z > 0 ? 'cacheLid' : 'olive', 'olive');
    for (const x of [-1, 1]) m.slab({ at: [(x * w) / 2, top + h / 2, 0.02], size: [0.012, h, d], top: C.olive });
    // Open, because somebody has always just been.
    m.slab({ at: [0, top + h + 0.09, -d / 2 - 0.035], size: [w, d + 0.01, 0.014], pitch: -0.42, top: C.olive });
    const over: Point = [-0.02, top + h + 0.15, 0.1];
    m.find('cs_cache_logbook', over, { ...downAt(over, [0, 1], CACHE.down, 0.52, 0.22), wide: 0.165, high: 0.2, reach: 1.8 });
    for (const [i, cell] of (['orange', 'yellow', 'green'] as const).entries()) m.slab({ at: [0.075 + i * 0.03, top + h - 0.03, 0.06], size: [0.022, 0.075, 0.014], roll: 0.2, top: C[cell] });
    // "And a small ceramic bird."
    m.rock(0.16, -0.02, [0.06, 0.05, 0.09], { from: top + h - 0.03, sink: 0, cell: C.white, top: C.white, sides: 6, turn: 0 });
    m.rock(0.16, 0.035, [0.034, 0.034, 0.036], { from: top + h + 0.01, sink: 0, cell: C.white, top: C.white, sides: 5, turn: 0 });
    m.slab({ at: [0.16, top + h + 0.027, 0.06], size: [0.008, 0.008, 0.02], top: C.orange });
    // "Wired to a stump."
    for (const y of [0.24, 0.3]) {
      const ring = upTo(11).map((i): Point => [Math.sin((i / 10) * TAU) * 0.31, y + 0.02 * Math.sin(i), Math.cos((i / 10) * TAU) * 0.31]);
      for (const i of upTo(10)) m.wire(ring[i]!, ring[i + 1]!);
    }
    for (const x of [-0.2, 0.2]) m.wire([x, 0.28, 0.27], [x, top + h, 0.13]);
    m.stop(0, 0, 0.4);
  });

/**
 * "One is hollow at the base: a burned-out cavity a person can stand inside, dry in
 * any weather." The trees are grown with the wood, and the hole through the bark of the
 * north one with it (`flora.ts`). What is in there is this, from a bit behind that.
 */
const theTwoCedars: Build = (m) => {
  const { aside, middle, mouth, thick, groove, back, shelf } = HOLLOW;
  // It stands at the height of its own floor.
  m.within([aside, 0], 0, () => m.sheltered(() => inTheCedar(m)), { up: m.ground(aside, middle) - m.ground(aside, 0) });
  const floor = m.ground(aside, middle);
  m.room([aside, middle], [2, 2.5], floor + 3.4, 'tree');

  const at: Point = [aside, floor + shelf.high + shelf.over, back];
  m.find('cs_hollow_cedar', at, { ...downAt(at, [0, 1], shelf.down, shelf.away), wide: shelf.wide + 0.02, high: 0.3 });

  // Round what there is of it, a buttress at a time, and not through the middle.
  for (const [x, z, radius] of [[0, -1.2, 1.3], [1.9, 0.45, 0.94], [1.62, 1.35, 0.68], [1.5, 2.5, 0.52], [1, 2.06, 0.34], [0.86, 0.06, 0.32], [2.84, 0, 0.6], [1.42, -2.46, 0.6], [1.5, -0.88, 0.84]] as const) {
    for (const side of x === 0 ? [1] : [-1, 1]) m.stop(aside + x * side, z, radius);
  }
  // And what is stacked in it, which has the one side to itself.
  m.wood('oak', 'log', [aside + 0.46, 1.02], inRows(5), { up: 0.05, roofed: true });
  m.wood('oak', 'kindling', [aside - 0.72, 1.42], inRows(5), { up: 0.05, roofed: true });
  m.stop(aside + 0.46, 0.96, 0.4);
  // Nothing grows in there, nor where whoever keeps it full has gone in and out.
  m.clear(aside, middle, 1.1, 'trodden');
  const out = groove.at - thick + mouth[0][1];
  for (const [x, z, radius] of [[0, out + 0.6, 0.7], [-0.1, out + 1.5, 0.75], [-0.35, out + 2.5, 0.6]] as const) m.clear(aside + x, z, radius, 'trodden');
};

/** Round each of these from the floor to the top and down again, across and up, and how far out of the tree it is. */
const ROUND_THE_HOLLOW = [
  [1.5, [-0.98, -0.4], [-1.02, 0.85], [-0.94, 1.6], [-0.66, 2.5], [-0.3, 3.2], [0.03, 3.8], [0.34, 3.05], [0.68, 2.3], [0.96, 1.2], [0.96, -0.4]],
  [0.82, [-0.9, -0.4], [-0.95, 0.95], [-0.86, 1.65], [-0.58, 2.5], [-0.26, 3.2], [0.02, 3.8], [0.3, 3.1], [0.6, 2.35], [0.9, 1.2], [0.9, -0.4]],
  [HOLLOW.back, [-0.62, -0.4], [-0.64, HOLLOW.shelf.high], [-0.6, 1.85], [-0.42, 2.4], [-0.18, 2.8], [0, 3.1], [0.2, 2.75], [0.44, 2.35], [0.63, HOLLOW.shelf.high], [0.62, -0.4]],
] as const;

const IN_THE_WOOD: readonly Flat[] = [[-1.2, -0.4], [-1.22, 1.3], [-0.86, 2.9], [0, 4.2], [0.86, 2.9], [1.2, 1.3], [1.18, -0.4]];

/** All of it black but the floor, which is dust: a sack of a place, higher than anybody can see, and a wall at the back. */
function inTheCedar(m: Made): void {
  const { groove, thick, mouth, back, shelf } = HOLLOW;
  const { charred } = C;
  const on = (along: number, up: number): Point => m.uv(charred.x + 0.5 + along * (charred.w - 1), charred.y + 0.5 + (1 - up) * (charred.h - 1));
  // The grain runs up it, and each piece has the whole of it: the one over it the other way up.
  const middle: Point = [0, 1.3, 1.2];
  const piece = ([a, b, c, e]: readonly [Point, Point, Point, Point], k: number): void => {
    const centre = between(between(a, c, 0.5), between(b, e, 0.5), 0.5);
    const from = add(centre, sub(centre, middle), 2);
    const [low, high] = [k % 2, 1 - (k % 2)];
    m.triangle(a, b, c, on(0, low), on(1, low), on(1, high), from);
    m.triangle(a, c, e, on(0, low), on(1, high), on(0, high), from);
  };
  // From just this side of the back of the wood that the way in goes through, and out past the edge of that.
  const first = mouth.map(([x, y]): Point => [x * 1.22, y < 0 ? y : y * 1.06, groove.at - thick + 0.04 - groove.leans * y]);
  const rounds = [first, ...ROUND_THE_HOLLOW.map(([z, ...all]) => all.map(([x, y]): Point => [x, y, z]))];
  // Less of any light the further in and the further up it is, and least where the back of it meets the sides.
  const reaches = ([x, y, z]: Point): number => {
    const far = 0.3 + 0.38 * Math.min(1, Math.max(0, (z - back) / 1.6));
    return far * Math.max(0.3, 1 - Math.max(0, y - 1.4) * 0.42) * (z < back + 0.01 && Math.abs(x) > shelf.wide / 2 + 0.01 ? 0.55 : 1);
  };
  m.lit(reaches, () => {
    for (let j = 0; j + 1 < rounds.length; j++) {
      for (let k = 0; k + 1 < first.length; k++) piece([rounds[j]![k]!, rounds[j + 1]![k]!, rounds[j + 1]![k + 1]!, rounds[j]![k + 1]!], k);
    }
    // And once more, in the thick of the wood, where nobody sees it: what the sun is kept out
    // by has to be a hand's breadth off, or there is a line of it down every corner.
    for (let k = 0; k + 1 < IN_THE_WOOD.length; k++) {
      const [[ax, ay], [bx, by]] = [IN_THE_WOOD[k]!, IN_THE_WOOD[k + 1]!];
      piece([[ax, ay, 1.75], [ax, ay, -0.2], [bx, by, -0.2], [bx, by, 1.75]], k);
    }
    // And the back of it, but for where a shelf has been cut into that.
    const end = rounds.at(-1)!.map(([x, y]): Flat => [x, y]);
    const wall = (points: readonly Flat[]): void => {
      const [a, ...rest] = points.map(([x, y]): Point => [x, y, back]);
      const [left, right, low, high] = [Math.min(...points.map(([x]) => x)), Math.max(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y)), Math.max(...points.map(([, y]) => y))];
      const at = ([x, y]: Point): Point => on(Math.min(1, (x - left) / Math.max(0.7, right - left)), Math.min(1, (y - low) / Math.max(0.9, high - low)));
      rest.slice(1).forEach((c, i) => m.triangle(a!, rest[i]!, c, at(a!), at(rest[i]!), at(c), [0, 1.3, -9]));
    };
    const [half, low, high, [off, down]] = [shelf.wide / 2, shelf.high, shelf.high + shelf.tall, shelf.off];
    const [left, right] = [end[1]![0], end[8]![0]];
    wall([end[0]!, end[1]!, [-half, low], [0, low], [0, -0.4]]);
    wall([[0, -0.4], [0, low], [half, low], end[8]!, end[9]!]);
    wall([[left, high], [-half + off, high], [-half, high - down], [-half, low], end[1]!]);
    wall([[right, high], [half - off, high], [half, high - down], [half, low], end[8]!]);
    wall([end[2]!, [left, high], [-half + off, high], [0, high], [0, 2.4], end[3]!]);
    wall([end[7]!, [right, high], [half - off, high], [0, high], [0, 2.4], end[6]!]);
    wall([[0, 2.4], end[3]!, end[4]!, end[5]!, end[6]!]);
    // What has come down off all of that for as long as it has stood there, over whatever the ground is.
    const rows = [[groove.at + 0.16, 0.012], [groove.at - 0.35, 0.035], [1.45, 0.045], [0.8, 0.045], [0.15, 0.05]] as const;
    m.tinted([1.5, 1.5, 1.5], () => m.bare(rows.map(([z, up], j) => [-1.08, -0.36, 0.34, 1.08].map((x, k): Point => {
      const out = j === 0 ? z + 0.1 * Math.abs(x) + 0.05 * Math.sin(k * 2.6) : z;
      return [x, m.ground(x, out) + up, out];
    })), C.punk));
  });
}

/* --- Copperline Halt ------------------------------------------------------- */

const nameBoard: Build = (m) =>
  // Square to the platform, so it is read from a train, and from the fire.
  m.within([0, -0.06], lineYaw(m) - Math.PI / 2, () => {
    for (const x of [-1.02, 1.02]) {
      m.pole([x, m.ground(x, 0) - 0.3, 0], [x, 1.98, 0], 0.045, 0.045, C.green, 4, C.green);
      m.stop(x, 0, 0.09);
    }
    board(m, [-0.06, 1.62, 0], [2.2, 0.384, 0.11], 'halt', 'halt', 'green');
    // "With one corner bent": the end of it, coming forward.
    m.slab({ at: [1.09, 1.62, 0.045], size: [0.14, 0.384, 0.05], yaw: -0.62, top: C.green });
  });

const platform: Build = (m) => {
  const { spot } = m;
  const { near, far, from, to } = PLATFORM;
  const steps = upTo(17).map((i) => from + ((to - from) * i) / 16);
  const tops = steps.map((out) => graded(m, out, -5.2) + 0.42);
  // It is laid in lengths, each of them flat, and what is on it lies on those and not on the lie of the land.
  const top = (out: number): number => {
    const along = Math.min(15.999, Math.max(0, ((out - from) / (to - from)) * 16));
    const i = Math.floor(along);
    return lerp(tops[i]!, tops[i + 1]!, along - i);
  };
  const at = (out: number, aside: number, up = 0): Point => {
    const [x, z] = spot.trail(out, aside);
    return [x, top(out) + up, z];
  };
  m.cloth(steps.map((out) => [at(out, near), at(out, far)]), C.concrete);
  const inside = (out: number): Point => at(out, (near + far) / 2, -1);
  for (const [i, out] of steps.entries()) {
    const next = steps[i + 1];
    if (next === undefined) break;
    for (const aside of [near, far]) {
      const [a, b] = [at(out, aside), at(next, aside)];
      m.panel(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [0, -1, 0], C.concrete, [2, 1], inside((out + next) / 2));
    }
    // "With a yellow edge line", as far from the edge as somebody thought was safe.
    const edge = [out, (out + next) / 2, next];
    m.cloth(edge.map((o) => [at(o, far + 0.44, 0.006), at(o, far + 0.24, 0.006)]), C.yellowLine);
    // Something to stand on, a slab of it at a time.
    m.tread(at(out, (near + far) / 2), at(next, (near + far) / 2), near - far);
  }
  for (const [out, sign] of [[from, -1], [to, 1]] as const) {
    const [a, b] = [at(out, near), at(out, far)];
    m.panel(a, [b[0] - a[0], 0, b[2] - a[2]], [0, -1, 0], C.concrete, [1, 1], at(out - sign, near, -0.5));
  }
  // "Three benches' worth of bolt holes and no benches, and a drain."
  for (const bench of [-6, 4, 13]) for (const o of [-0.8, 0.8]) for (const a of [-0.16, 0.16]) for (const k of [-0.05, 0.05]) m.disc(at(bench + o + k, near - 0.34 + a, 0.007), 0.021, 0.021, C.black, 5);
  const [dx, dz] = spot.trail(9, near - 0.9);
  m.slab({ at: [dx, top(9) + 0.004, dz], size: [0.46, 0.012, 0.3], yaw: lineYaw(m), top: C.iron });
  // Up onto it, where people have always gone up onto it.
  const [sx, sz] = spot.trail(6.9, near + 0.2);
  m.slab({ at: [sx, top(6.9) - 0.32, sz], size: [1.3, 0.26, 0.42], yaw: lineYaw(m) - Math.PI / 2, top: C.concrete });
  const [ax, az] = spot.trail(6.25, near + 0.2);
  const [bx, bz] = spot.trail(7.55, near + 0.2);
  m.tread([ax, top(6.9) - 0.19, az], [bx, top(6.9) - 0.19, bz], 0.42);
  // On the edge of it, past the line, where somebody with wings would put a thing down.
  const left = at(7.7, far + 0.12, 0.002);
  const feet = at(7.7, far + 1.12);
  m.find('ch_the_trade', left, { ...downAt(left, [feet[0] - left[0], feet[2] - left[2]], BUTTON.down, 0.5, 0.24), wide: 0.075, high: 0.05 });
};

const lampPost: Build = (m) =>
  m.within([0, -BRACKET.behindM], 0, () => {
    m.tinted([0.62, 0.72, 0.66], () => {
      m.drum(0, 0, [0.19, -0.1], [0.19, 0.12], C.iron, { sides: 8, times: 2 });
      m.drum(0, 0, [0.19, 0.12], [0.12, 0.2], C.iron, { sides: 8, times: 2 });
      m.drum(0, 0, [0.12, 0.2], [0.1, 0.72], C.iron, { sides: 8, times: 2 });
      m.drum(0, 0, [0.13, 0.72], [0.06, 0.86], C.iron, { sides: 8, times: 2 });
      m.pole([0, 0.86, 0], [0, 3.06, 0], 0.058, 0.044, C.iron, 8);
      m.drum(0, 0, [0.075, 2.3], [0.075, 2.38], C.iron, { sides: 8, times: 2 });
      m.rock(0, 0, [0.13, 0.2, 0.13], { from: 3.05, sink: 0, cell: C.iron, top: C.iron, sides: 7 });
      // "The bracket still there": out over the machine, and a ring with nothing in it.
      const [mx, mz] = m.spot.machine ?? [-1, 0.5];
      const far = Math.hypot(mx, mz + BRACKET.behindM) || 1;
      const out = (r: number, y: number): Point => [(mx / far) * r, y, ((mz + BRACKET.behindM) / far) * r];
      const neck = [out(0.03, 2.62), out(0.3, 2.94), out(0.62, 3.06), out(0.9, 2.98), out(1.04, 2.8)];
      for (const i of upTo(4)) m.pole(neck[i]!, neck[i + 1]!, 0.026, 0.024, C.iron, 6);
      m.pole(out(0.05, 2.36), out(0.56, 3.02), 0.014, 0.014, C.iron, 5);
      const [rx, ry, rz] = out(BRACKET.outM, BRACKET.ringM);
      for (const i of upTo(8)) {
        const ring = (k: number): Point => [rx + Math.sin((k / 8) * TAU) * 0.13, ry, rz + Math.cos((k / 8) * TAU) * 0.13];
        m.pole(ring(i), ring(i + 1), 0.011, 0.011, C.iron, 4);
      }
      for (const a of [0, 2.1, 4.2]) m.pole([rx + Math.sin(a) * 0.13, ry, rz + Math.cos(a) * 0.13], [rx, BRACKET.hookM, rz], 0.007, 0.007, C.iron, 4);
      m.hangsFrom([rx, BRACKET.hookM, rz]);
    });
    m.stop(0, 0, 0.16);
  });

/** The gantry is down the line, where it catches the light. These are what worked it. */
const groundFrame: Build = (m) => {
  const { spot } = m;
  const yaw = lineYaw(m);
  m.within([0, -0.5], yaw - Math.PI / 2, () => {
    m.slab({ at: [0, 0.03, 0], size: [1.5, 0.14, 0.7], top: C.concrete, side: C.edgeLine, end: C.concrete, back: C.edgeLine });
    m.slab({ at: [0, 0.17, 0], size: [0.92, 0.16, 0.42], top: C.iron });
    for (const [i, cell] of (['redGlass', 'greenGlass'] as const).entries()) {
      const x = -0.2 + i * 0.4;
      // Both pulled over, which is why both arms are down.
      m.pole([x, 0.2, 0.05], [x, 1.18, -0.34], 0.022, 0.019, C.iron, 5);
      m.pole([x, 1.18, -0.34], [x, 1.42, -0.436], 0.024, 0.022, C.steel, 6, C.steel);
      m.pole([x + 0.045, 1.06, -0.32], [x + 0.045, 1.34, -0.43], 0.008, 0.008, C.rust, 4);
      board(m, [x, 0.84, -0.17], [0.13, 0.1, 0.02], cell, 'iron', 'iron', { pitch: -0.38 });
    }
    m.stop(0, 0, 0.45);
  });
  // The wires, off down the line on their pulleys.
  const [px, pz] = [0, -0.5];
  let last: [Point, Point] | null = null;
  for (const i of upTo(9)) {
    const [ox, oz] = [spot.trail(1, 0)[0] - spot.trail(0, 0)[0], spot.trail(1, 0)[1] - spot.trail(0, 0)[1]];
    const [x, z] = [px + ox * (0.9 + i * 5.5), pz + oz * (0.9 + i * 5.5)];
    if (i > 0) m.post(x, z, { high: 0.42, thick: 0.035, sides: 4, cell: C.boardOld });
    const ends: [Point, Point] = [m.on(x, z, 0.3), m.on(x, z, 0.36)];
    if (last) for (const k of [0, 1] as const) m.wire(last[k], ends[k]);
    last = ends;
  }
};

const stockTank: Build = (m) =>
  m.within([0, -1.25], 0, () => {
    const [r, h] = [1.16, 0.66];
    m.drum(0, 0, [r, -0.08], [r, h], C.corrugated, { sides: 16, times: 6 });
    m.drum(0, 0, [r - 0.03, h - 0.4], [r - 0.03, h], C.galvanised, { sides: 16, times: 6, inside: true });
    for (const i of upTo(16)) {
      const at = (k: number): Point => [Math.sin((k / 16) * TAU) * r, h, Math.cos((k / 16) * TAU) * r];
      m.pole(at(i), at(i + 1), 0.026, 0.026, C.galvanised, 4);
    }
    m.disc([0, h - 0.26, 0], r - 0.02, r - 0.02, C.duckweed, 16);
    // What there is left of the pen that it watered.
    m.wood('pine', 'log', [1.62, 0.5], piled(2, 0.5), { turned: 0.5 });
    m.wood('pine', 'kindling', [-1.6, 0.55]);
    // "A float valve that has not worked in years."
    m.pole([-0.95, -0.1, -0.78], [-0.95, h + 0.12, -0.78], 0.03, 0.03, C.galvanised, 5);
    m.pole([-0.95, h + 0.1, -0.78], [-0.2, h - 0.14, -0.2], 0.012, 0.012, C.brass, 4);
    m.rock(-0.14, -0.16, [0.24, 0.2, 0.24], { from: h - 0.3, sink: 0, cell: C.brass, top: C.brass, sides: 8 });
    // "And one very determined frog", which is in it, and is one of the animals.
    m.perch([0.4, h - 0.255, 0.62], { wet: true, faces: [0.3, 0, 1] });
    m.stop(0, 0, r);
  });

/**
 * "A brick hut the size of a shed with a fireplace, a stove pipe, a bench, and
 * a door that does not lock." It stands open, and there is room in there for
 * somebody to come in out of the rain and turn round.
 */
const platelayersHut: Build = (m) =>
  m.within([0, -1.75], 0, () => {
    const { wide: w, deep: d, thick: t, eaves, ridge, over, door } = HUT;
    const low = -0.25;
    const [front, side] = [d / 2, w / 2];
    const [jamb, hinge] = [door.at + door.half, door.at - door.half];
    // Nobody's floor is under the ground at one end.
    const floor = Math.max(...[-1, 1].flatMap((x) => [-1, 1].map((z) => m.ground(x * side, z * front))), m.ground(0, 0)) + 0.05;
    const slope = (ridge - eaves) / front;
    const under = (z: number): number => ridge - Math.abs(z) * slope;
    const gable = (x: number, half: number, cell: Cell, from: Point): void =>
      m.triangle([x, under(half), -half], [x, under(half), half], [x, ridge, 0], m.uv(cell.x + 1, cell.y + cell.h - 1), m.uv(cell.x + cell.w - 1, cell.y + cell.h - 1), m.uv(cell.x + cell.w / 2, cell.y + cell.h * 0.45), from);

    const wall = (a: Flat, b: Flat, n: number): void => m.panel([a[0], eaves, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, low - eaves, 0], C.brick, [n, 2], [0, 0, 0]);
    wall([-side, front], [hinge, front], 1);
    wall([jamb, front], [side, front], 2);
    wall([-side, -front], [side, -front], 2);
    for (const x of [-side, side]) {
      wall([x, -front], [x, front], 2);
      gable(x, front, C.brick, [0, 1, 0]);
    }
    for (const z of [-1, 1]) {
      const run = front + over;
      m.slab({ at: [0, ridge - (slope * run) / 2 + 0.03, (z * run) / 2], size: [w + 0.36, 0.05, Math.hypot(run, run * slope)], pitch: z * Math.atan(slope), top: C.roof, side: C.rust });
    }
    // The way in: a board all round it, and one across the top.
    const top = door.high + floor;
    m.panel([hinge, eaves, front], [door.half * 2, 0, 0], [0, top - eaves, 0], C.boardOld, [1, 1], [0, 0, 0]);
    for (const [x, from] of [[hinge, -9], [jamb, 9]] as const) m.panel([x, top, front - t], [0, 0, t], [0, floor - top, 0], C.boardOld, [1, 1], [from, 1, front]);
    m.panel([hinge, top, front - t], [door.half * 2, 0, 0], [0, 0, t], C.boardOld, [1, 1], [door.at, 9, front]);
    // In the thick of the walls, where nobody sees it, and no sun gets past it at the corners.
    const [mx, mz] = [side - t / 2, front - t / 2];
    for (const k of [-1, 1]) {
      m.panel([k * mx, under(mz), -mz], [0, 0, mz * 2], [0, low - under(mz), 0], C.black, [1, 1], [k * 9, 1, 0]);
      gable(k * mx, mz, C.black, [k * 9, 1, 0]);
    }
    m.panel([-mx, under(mz), -mz], [mx * 2, 0, 0], [0, low - under(mz), 0], C.black, [1, 1], [0, 1, -9]);
    for (const [from, to] of [[-mx, hinge - 0.02], [jamb + 0.02, mx]] as const) m.panel([from, under(mz), mz], [to - from, 0, 0], [0, low - under(mz), 0], C.black, [1, 1], [0, 1, 9]);

    // "A door that does not lock", and has been standing open.
    m.within([hinge, front + 0.02], -2.05, () => {
      const each = (door.half * 2 - 0.02) / 4;
      for (const i of upTo(4)) m.slab({ at: [each * (i + 0.5), door.high / 2, 0], size: [each - 0.01, door.high - 0.08, 0.035], top: C.boardOld, side: i % 2 ? C.board : C.boardOld });
      for (const y of [0.4, 1.44]) m.slab({ at: [door.half, y, 0.03], size: [door.half * 2 - 0.06, 0.11, 0.03], top: C.boardOld });
      for (const x of [0.16, 0.5, 0.84]) m.stop(x, 0, 0.09);
    }, { up: floor - m.ground(hinge, front) });
    // And a bench out at the front, for when it is fine.
    m.plank([jamb + 0.24, 0.45, front + 0.24], [side + 0.02, 0.45, front + 0.24], 0.28, 0.05, C.board);
    for (const x of [jamb + 0.34, side - 0.1]) m.slab({ at: [x, 0.2, front + 0.24], size: [0.07, 0.46, 0.24], top: C.boardOld });
    m.stop((jamb + side) / 2 + 0.12, front + 0.24, 0.22);

    const room: Flat = [side - t, front - t];
    const hearth = { at: room[0] - 0.42, from: -0.72, to: 0.22, high: 0.96, mouth: 0.46 } as const;
    const flue = (hearth.at + room[0]) / 2 + 0.02;
    const mid = (hearth.from + hearth.to) / 2;
    m.pole([flue, floor + hearth.high + 0.05, mid], [flue, ridge + 0.75, mid], 0.075, 0.075, C.rust, 8);
    m.drum(flue, mid, [0.15, ridge + 0.78], [0.02, ridge + 0.92], C.rust, { sides: 8, times: 2 });
    m.sheltered(() => inTheHut(m, { floor, room, front, under, gable, hinge, jamb, top, hearth, mid }));

    m.tread([0, floor, -room[1]], [0, floor, front], room[0] * 2);
    m.room([0, t / 2], [room[0] * 2, room[1] + front], ridge, 'hut');
    // Round by the door, and not through the walls.
    const shut = (a: Flat, b: Flat, radius = 0.13): void => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.26);
      for (let i = 0; i <= n; i++) m.stop(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, radius);
    };
    shut([-mx, -mz], [mx, -mz]);
    for (const x of [-mx, mx]) shut([x, -mz + 0.26], [x, mz]);
    shut([-mx + 0.26, mz], [hinge - 0.13, mz]);
    shut([jamb + 0.13, mz], [mx - 0.26, mz]);
    shut([HUT.bench.from + 0.1, HUT.bench.deep - room[1] - 0.1], [HUT.bench.to - 0.08, HUT.bench.deep - room[1] - 0.1], 0.1);
    shut([room[0] - 0.3, hearth.from + 0.1], [room[0] - 0.3, hearth.to - 0.1], 0.14);

    // "Behind the hut, cut short and stacked square by somebody methodical."
    m.wood('oak', 'log', [0.5, -front - 0.46], crosswise(2), { turned: Math.PI });
    m.stop(0.5, -front - 0.46, 0.34);
    m.clear(0.5, -front - 1.6, 1.05, 'trodden');

    // "The radio somebody left on is still going": over the fireplace, clear of the pipe, and turned a little to the door.
    m.leavesRadio([hearth.at + 0.16, floor + hearth.high + 0.06, 0.07], { faces: [-1, 0, 0.45] });

    const { shelf } = HUT;
    const at: Point = [shelf.at, floor + shelf.high + shelf.over, shelf.deep - room[1]];
    m.find('ch_the_hut_shelf', at, { ...downAt(at, [0, 1], shelf.down, shelf.away), wide: 0.15, high: 0.18 });
  });

interface InTheHut {
  readonly floor: number;
  /** Half of it each way, inside the walls, and how far it is to the outside of the front one. */
  readonly room: Flat;
  readonly front: number;
  readonly under: (z: number) => number;
  readonly gable: (x: number, half: number, cell: Cell, from: Point) => void;
  readonly hinge: number;
  readonly jamb: number;
  readonly top: number;
  readonly hearth: { readonly at: number; readonly from: number; readonly to: number; readonly high: number; readonly mouth: number };
  readonly mid: number;
}

/** And what it is like in there, which is a good deal darker. */
function inTheHut(m: Made, { floor, room: [x1, z1], front, under, gable, hinge, jamb, top, hearth, mid }: InTheHut): void {
  const { ridge, bench, shelf } = HUT;
  // A bit above the boards overhead, which go past it.
  const high = under(z1);
  m.tinted([0.6, 0.56, 0.52], () => {
    /** From one corner to the next, in lengths: whole, or with the plaster off it, which is the other way round in some of them. */
    const plastered = (a: Flat, b: Flat, lengths: readonly (0 | 1 | -1)[], from: Point): void =>
      lengths.forEach((off, i) => {
        const at = (k: number): Flat => [a[0] + ((b[0] - a[0]) * k) / lengths.length, a[1] + ((b[1] - a[1]) * k) / lengths.length];
        const [l, r] = off < 0 ? [at(i + 1), at(i)] : [at(i), at(i + 1)];
        m.panel([l[0], high, l[1]], [r[0] - l[0], 0, r[1] - l[1]], [0, floor - high, 0], off === 0 ? C.plaster : C.plasterOff, [1, 1], from);
      });
    plastered([-x1, z1], [hinge, z1], [0], [0, 1, 9]);
    plastered([jamb, z1], [x1, z1], [-1], [0, 1, 9]);
    plastered([-x1, -z1], [x1, -z1], [0, 1], [0, 1, -9]);
    plastered([-x1, z1], [-x1, -z1], [-1, 0], [-9, 1, 0]);
    plastered([x1, -z1], [x1, z1], [0, 0], [9, 1, 0]);
    m.panel([hinge, high, z1], [jamb - hinge, 0, 0], [0, top - high, 0], C.boardOld, [1, 1], [0, 1, 9]);
    for (const x of [-x1, x1]) gable(x, z1, C.plaster, [x * 9, 1, 0]);
    // Bricks laid flat.
    m.panel([-x1, floor, -z1], [x1 * 2, 0, 0], [0, 0, z1 + front], C.brick, [3, 3], [0, -9, 0]);
  });
  // Boards under the iron, black with every fire there has been, and a beam from wall to wall.
  m.tinted([0.4, 0.36, 0.34], () => {
    for (const z of [-1, 1]) m.panel([-x1, ridge - 0.05, 0], [x1 * 2, 0, 0], [0, under(z1) - ridge, z * z1], C.boardOld, [8, 1], [0, 9, 0]);
    for (const x of [-0.72, 0.72]) m.slab({ at: [x, high - 0.02, 0], size: [0.1, 0.14, z1 * 2], top: C.sleeper });
  });

  // "A real brick fireplace with a stove pipe that draws beautifully", and has not been swept.
  const { at, from, to, high: breast, mouth } = hearth;
  const [l, r, over] = [mid - mouth / 2, mid + mouth / 2, mouth + 0.06];
  m.tinted([0.72, 0.66, 0.6], () => {
    const brick = (corner: Point, across: Point, down: number, inside: Point): void => m.panel(corner, across, [0, -down, 0], C.brick, [1, 1], inside);
    brick([at, floor + breast, from], [0, 0, l - from], breast, [9, 1, mid]);
    brick([at, floor + breast, r], [0, 0, to - r], breast, [9, 1, mid]);
    brick([at, floor + breast, l], [0, 0, mouth], breast - over, [9, 1, mid]);
    for (const z of [from, to]) brick([at, floor + breast, z], [x1 - at, 0, 0], breast, [x1, 1, mid]);
    m.slab({ at: [(at + x1) / 2 - 0.03, floor + breast + 0.03, mid], size: [x1 - at + 0.1, 0.06, to - from + 0.1], top: C.boardOld });
  });
  // Black, and with the last of somebody's fire in it.
  m.panel([x1 - 0.06, floor + over, l], [0, 0, mouth], [0, -over, 0], C.black, [1, 1], [9, 1, mid]);
  m.tinted([0.3, 0.27, 0.26], () => {
    for (const [z, out] of [[l, -9], [r, 9]] as const) m.panel([at, floor + over, z], [x1 - at, 0, 0], [0, -over, 0], C.brick, [1, 1], [at, 1, out]);
    for (const [z, turn] of [[mid - 0.09, 0.5], [mid + 0.07, -0.4]] as const) m.pole([at + 0.06, floor + 0.09, z], [at + 0.3, floor + 0.11, z + turn * 0.25], 0.03, 0.024, C.boardOld, 5, C.endOld);
  });
  m.tinted([0.6, 0.6, 0.62], () => m.slab({ at: [(at + x1) / 2, floor + 0.03, mid], size: [x1 - at - 0.06, 0.06, mouth - 0.04], top: C.concrete }));

  // "A bench", along the back of it, and "a plank shelf above the bench, at head height". Both are let into the wall.
  m.tinted([0.74, 0.7, 0.66], () => {
    const board = (along: number, long: number, up: number, deep: number, thick: number, cell: Cell, end: Cell): void => m.plank([along - long / 2, floor + up - thick / 2, deep / 2 - z1 - 0.02], [along + long / 2, floor + up - thick / 2, deep / 2 - z1 - 0.02], deep + 0.04, thick, cell, { end });
    const middle = (bench.from + bench.to) / 2;
    board(middle, bench.to - bench.from, bench.high, bench.deep, 0.05, C.boardOld, C.endOld);
    for (const along of [-0.62, 0.66]) m.slab({ at: [middle + along, floor + (bench.high - 0.05) / 2, bench.deep / 2 - z1], size: [0.06, bench.high - 0.05, bench.deep - 0.04], top: C.boardOld });
    board(shelf.at, shelf.long, shelf.high, shelf.deep, 0.025, C.board, C.endGrain);
    for (const along of [-0.4, 0.4]) m.slab({ at: [shelf.at + along, floor + shelf.high - 0.085, 0.07 - z1], size: [0.03, 0.12, 0.12], top: C.boardOld });
  });
}

/* --- Loonwater Narrows ----------------------------------------------------- */

const thePoint: Build = (m) =>
  m.tinted(PINK_GRANITE, () => {
    const { water } = m.spot;
    // A whale's back: up out of the wood, along, and down into the water.
    const [w, long, mid] = [5.4, 10.4, -3.6];
    const top = Math.max(m.ground(0, 0) + 0.62, water + 0.95);
    const height = (u: number, v: number): number => top - 1.32 * (u * u * 0.9 + v * v);
    m.bare(
      upTo(9).map((j) => {
        const u = -1 + (j / 8) * 2;
        const half = Math.sqrt(Math.max(0.05, 1 - u * u * 0.92));
        return upTo(6).map((k): Point => {
          const v = (-1 + (k / 5) * 2) * half;
          const step = 0.05 * Math.sin(j * 2.3 + k * 1.7);
          return [(v * w) / 2, height(u, v) + step, mid + (u * long) / 2];
        });
      }),
      C.slabTop,
    );
    m.tread([0, top, mid - long / 2], [0, top, mid + long / 2], w, { round: 1.25 });
    // "A natural bench where the rock steps down."
    m.rock(-1.25, -1.5, [1.9, 0.86, 1], { flat: true, sides: 8, from: height(0.4, -0.46) - 0.5, sink: 0, turn: 0.3 });
    m.rock(1.7, 0.7, [0.9, 0.5, 0.8], { sides: 8 });
    m.rock(-2.2, 0.9, [0.6, 0.34, 0.5], { sides: 7 });
    downBehindThePoint(m);
  });

/** "Downed birch behind the point, and bark peeled from a dead trunk that lights in any weather." */
function downBehindThePoint(m: Made): void {
  const behind = (...first: Flat[]): Flat[] => [...first, ...about(0, 4.5, 1.3).flatMap((x): Flat[] => [[x, 3], [x, 4.2]])];
  m.wood('birch', 'log', behind([-2, 2.7], [2.2, 2.7]));
  m.wood('birch', 'kindling', behind([-3.1, 1.8], [3.2, 1.8]));
  m.wood('birch', 'tinder', behind([-3.3, 3.2], [3.4, 3.2]));
}

const fireGrate: Build = (m) =>
  m.within([0, -0.62], 0, () => {
    m.tinted(PINK_GRANITE, () => m.rock(0, 0, [2.2, 0.3, 1.7], { flat: true, sides: 9, sink: 0.5 }));
    const y = 0.14;
    m.disc([0, y + 0.02, 0], 0.5, 0.4, C.char, 10);
    for (const x of [-0.4, 0.4]) {
      for (const z of [-0.26, 0.26]) {
        m.slab({ at: [x, y + 0.15, z], size: [0.05, 0.3, 0.05], top: C.iron });
        // "The bolt heads worn shiny by boots."
        m.slab({ at: [x * 1.13, y + 0.02, z], size: [0.13, 0.016, 0.07], top: C.iron });
        m.slab({ at: [x * 1.2, y + 0.038, z], size: [0.03, 0.02, 0.03], top: C.steel });
      }
      m.slab({ at: [x, y + 0.31, 0], size: [0.045, 0.035, 0.6], top: C.iron });
    }
    for (const i of upTo(9)) m.pole([-0.42, y + 0.33, -0.27 + i * 0.0675], [0.42, y + 0.33, -0.27 + i * 0.0675], 0.011, 0.011, C.iron, 4);
    for (const z of [-0.29, 0.29]) m.slab({ at: [0, y + 0.31, z], size: [0.86, 0.035, 0.04], top: C.iron });
    for (const [a, l] of [[0.3, 0.26], [2.2, 0.22]] as const) m.pole([-Math.cos(a) * l, y + 0.05, -Math.sin(a) * l], [Math.cos(a) * l, y + 0.08, Math.sin(a) * l], 0.035, 0.026, C.char, 5);
    m.stop(0, 0, 0.5);
  });

const portageSign: Build = (m) => {
  // The birch behind it is planted with the wood.
  const [x, y, z] = m.on(0, 0.036, 1.62);
  m.find('ln_the_rods', [x, y, z], { faces: [0, 0, 1], up: [0, 1, 0], eye: [x, y - 0.02, z + 0.95], stand: [x, z + 1.05], wide: 0.65, high: 0.43 });
};

const quartzSeam: Build = (m) => {
  const { spot } = m;
  const { water } = spot;
  // A low back of bare rock going down into the water, and a white band a hand wide going down it.
  const [w, long, mid] = [3.4, 5.6, -1.7];
  const top = Math.max(m.ground(0, 0) + 0.3, water + 0.42);
  const height = (u: number, v: number): number => top + u * 0.16 - 0.72 * (u * u + v * v);
  const half = (u: number): number => Math.sqrt(Math.max(0.04, 1 - u * u * 0.94));
  const corner = (j: number, k: number): Point => {
    const u = -1 + j / 4;
    const v = (-1 + (k / 5) * 2) * half(u);
    return [(v * w) / 2, height(u, v) + 0.02 * Math.sin(j * 2.1 + k * 1.3), mid + (u * long) / 2];
  };
  m.tinted(PINK_GRANITE, () => {
    m.bare(upTo(9).map((j) => upTo(6).map((k) => corner(j, k))), C.slabTop);
    m.rock(1.8, 0.5, [0.7, 0.4, 0.6], { sides: 7 });
    m.rock(-1.7, -0.3, [0.5, 0.3, 0.44], { sides: 7 });
  });
  const seam = (u: number, side: number): Point => {
    const x = 0.34 * Math.sin(u * 2.2 + 0.4) + side * (0.05 + 0.02 * Math.sin(u * 9));
    return [x, height(u, (x * 2) / w) + 0.035, mid + (u * long) / 2];
  };
  m.cloth(upTo(13).map((i) => [seam(-0.9 + i * 0.15, -1), seam(-0.9 + i * 0.15, 1)]), C.snow);
  // "And straight down into the water, visible under the surface for several metres." A low ridge of the same rock goes on along the bed with the white in it.
  const [from, to] = [mid - 0.84 * (long / 2), -10.2];
  const along = (i: number): number => from + ((to - from) * i) / 7;
  const middle = (z: number): number => 0.34 * Math.sin(((z - mid) / (long / 2)) * 2.2 + 0.4);
  const ridge = (z: number): number => Math.max(m.ground(middle(z), z), m.ground(middle(z) - 0.5, z), m.ground(middle(z) + 0.5, z)) + 0.13;
  m.tinted(PINK_GRANITE, () =>
    m.bare(upTo(8).map((i) => {
      const [z, x] = [along(i), middle(along(i))];
      return ([[-0.95, -0.42], [-0.4, -0.02], [0.36, 0], [0.9, -0.42]] as const).map(([side, off]): Point => [x + side * (1 + 0.14 * Math.sin(i * 2.7 + side * 3)), ridge(z) + off, z]);
    }), C.slabTop));
  m.cloth(upTo(15).map((i) => {
    const z = from + ((to - from) * i) / 14;
    const wide = 0.055 + 0.018 * Math.sin(i * 1.9);
    return [[middle(z) - wide, ridge(z) + 0.03, z], [middle(z) + wide, ridge(z) + 0.03, z]];
  }), C.snow);
  // "On the white band, in a place where nobody could have stood."
  const [there, stand] = [-5.75, -3.05];
  const [x, foot] = [middle(there), ridge(there) + 0.02];
  m.find('ln_the_quartz_seam', [x, foot + SUNKEN_CAIRN.middle, there], { faces: [0, 0, 1], up: [0, 1, 0], eye: [x * 0.5, height((stand - mid) / (long / 2), 0) + SUNKEN_CAIRN.eye, stand - 0.5], stand: [x * 0.5, stand], wide: 0.37, high: 0.45 });
  // "On the rock at the waterline": out at the end of it, where the white goes under and where somebody who has walked out along the top is looking, and along the edge of the water as if that had left it.
  const edges = upTo(4).flatMap((j) => {
    const [a, b, c, d] = [corner(j, 2), corner(j, 3), corner(j + 1, 3), corner(j + 1, 2)];
    return ([[a, b, c], [a, c, d]] as const).flatMap(([p, q, r]) => {
      const [white, far] = levelOn([p, q, r], water + 0.05).sort((one, other) => one[0] - other[0]);
      return white && far ? [{ white, far, up: cross(sub(r, p), sub(q, p)) }] : [];
    });
  });
  const runs = ({ white, far }: (typeof edges)[number]): number => length(sub(far, white));
  const [edge] = edges.sort((one, other) => runs(other) - runs(one));
  // As far along that from the white as there is flat rock for it to lie on.
  if (edge) m.keeps('ln_the_answer', between(edge.far, edge.white, 0.13 / runs(edge)), { faces: sub(edge.far, edge.white), up: edge.up });
  m.tread([0, top, mid - long / 2], [0, top, mid + long / 2], w, { round: 0.62 });
  m.wood('driftwood', 'log', about(-2.4, 9).map((along) => spot.shore(1, along)));
  m.wood('driftwood', 'kindling', about(2.5, 9).map((along) => spot.shore(1, along)));
};

/** How far apart the two birches are, and so how long the poles have to be. */
export const CANOE_REST_M = 2.3;

const canoeRest: Build = (m) => {
  const half = CANOE_REST_M / 2;
  const at = (x: number, z: number, up: number): Point => [x, Math.max(m.ground(-half, -0.3), m.ground(half, -0.3)) + up, z];
  // Peeled, and worn pale and smooth along the top by forty years of gunwales.
  for (const [z, end] of [[-0.13, 0.5], [-0.48, 0.38]] as const) {
    m.tinted([1.75, 1.68, 1.5], () => m.pole(at(-half - end, z, 1.3), at(half + end * 0.8, z, 1.34), 0.074, 0.06, C.pole, 8, C.endGrain, 2));
    m.tinted([1.9, 1.85, 1.7], () => m.plank(at(-half + 0.12, z, 1.366), at(half - 0.12, z, 1.396), 0.056, 0.012, C.polished));
  }
  // The lashings go round the pair of them and the tree between.
  m.tinted([1.5, 1.42, 1.2], () => {
    for (const x of [-half, half]) {
      for (const k of [-0.075, -0.025, 0.025, 0.075]) {
        for (const z of [-0.13, -0.48]) m.tube({ rings: [{ at: at(x + k - 0.022, z, 1.32), wide: 0.088, deep: 0.088 }, { at: at(x + k + 0.022, z, 1.32), wide: 0.088, deep: 0.088 }], back: [0, 1, 0], sides: 7, cell: C.rope });
      }
      m.pole(at(x + 0.09, -0.06, 1.3), at(x + 0.13, -0.05, 1.02), 0.016, 0.02, C.rope, 4);
    }
  });
};

const islandLookout: Build = (m) => {
  m.tinted(PINK_GRANITE, () => {
    lookout(m, [0, -0.9], [2.2, 0.5, 1.7], 0.6);
    m.rock(-1.5, -0.6, [0.8, 0.55, 0.7], { sides: 8 });
  });
  // "Beaver-cut poplar washed across from the island."
  m.wood('aspen', 'log', about(-2, 7).map((along) => m.spot.shore(1, along)));
  m.wood('aspen', 'kindling', about(1.9, 7).map((along) => m.spot.shore(1, along)));
};

/* --- All of them ----------------------------------------------------------- */

/** By the campsite and the thing. What is not here is grown with the wood. */
export const LANDMARK_MODELS: Readonly<Record<string, Readonly<Record<string, Build>>>> = {
  pine_hollow: { site_post_11: sitePost, bear_box: bearBox, creek_stones: creekStones, clothesline, picnic_table: timberTable },
  longlight_shore: { the_big_log: bigLog, plank_walk: plankWalk, wrack_line: wrackLine, tide_pools: tidePools },
  lantern_mesa: { the_butte: butteLookout, cairn_line: cairnLine, pothole, ring_of_rocks: ringOfRocks, dry_wash: dryWash },
  meltwater_cirque: { headwall: headwallLookout, the_tarn: tarnSlab, shelter_wall: shelterWall, snow_patches: snowPatches, boot_cache: bootCache },
  sweetgrass_coulee: { windmill, fence_line: fenceLine, gravel_bar: gravelBar, buffalo_rub: buffaloRub },
  cicada_bottoms: { the_platform: fishingPlatform, drum_fire: drumFire, sunken_boat: sunkenBoat, gauge_board: gaugeBoard },
  ashfall_barrens: { the_tub: soakingBox, stake_line: stakeLine, steam_vents: steamVents, ash_dunes: ashDunes },
  mirror_flats: { picnic_table: picnicTable, boat_ramp: boatRamp, the_causeway: causeway, far_range: rangeLookout, the_pole: measuringPole },
  foxglove_fells: { the_fold: sheepfold, the_beck: beck, the_cairn: waymarkCairn, peat_cutting: peatCutting, the_gate: gateToNowhere },
  cedar_switchback: { the_two_cedars: theTwoCedars, plank_bridge: plankBridge, the_slot: slot, trail_sign: trailSign, the_cache_box: cacheBox },
  copperline_halt: { name_board: nameBoard, the_platform: platform, lamp_post: lampPost, signal_gantry: groundFrame, stock_tank: stockTank, the_hut: platelayersHut },
  loonwater_narrows: { the_point: thePoint, iron_grate: fireGrate, portage_sign: portageSign, the_quartz_seam: quartzSeam, canoe_rest: canoeRest, far_island: islandLookout },
};

/** Makes one of them, standing where it stands. Null for a tree, or anything nobody has described. */
export function makeLandmark(environmentId: string, id: string, spot: Spot): Made | null {
  const build = LANDMARK_MODELS[environmentId]?.[id];
  if (!build) return null;
  const made = new Made(spot);
  build(made);
  return made;
}
