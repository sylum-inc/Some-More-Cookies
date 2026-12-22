/**
 * A bed of coals.
 *
 * What a fire comes down to, and what a marshmallow is held over. It was a
 * light on the floor of the pit with a dozen specks scattered round it, and the
 * brightest of it was duller than the buttons.
 *
 * It is a low heap of broken charcoal now, gone dark on top and alight
 * underneath, and what glows is worked out a texel at a time: how hot each one
 * is when the bed is at its best, which never changes, put through sixteen
 * colours that do. Turning a picture's colours over instead of drawing it again
 * is how fire and lava were done when there was no time to draw it again, and
 * it is a table look-up here too.
 *
 * A face is six texels across. From standing height a coal is five pixels, and
 * at more texels than that what reaches the screen is one in three of them,
 * which is confetti.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { mix, sheetTexture, type Ink } from './sheet.js';
import { Solid, add, cross, dot, sub, unit, type Cell, type Point } from './tubes.js';

export const COALS_SHEET = 64;
/** How far out the heap goes and how high, at its biggest. */
export const HEAP = { radius: 0.285, height: 0.05 } as const;

const FACE = 6;
/** What is between them: the heap itself, seen from over it. */
const BED: Cell = { x: 0, y: 0, w: 40, h: 40 };
/** Six at a time, beside the bed and then below it. */
const cellAt = (i: number): Cell =>
  i < 24
    ? { x: BED.w + (i % 4) * FACE, y: Math.floor(i / 4) * FACE, w: FACE, h: FACE }
    : { x: ((i - 24) % 10) * FACE, y: BED.h + Math.floor((i - 24) / 10) * FACE, w: FACE, h: FACE };
const cells = (from: number, count: number): Cell[] => Array.from({ length: count }, (_, i) => cellAt(from + i));
/** The sides of one, hottest at the bottom of the cell, and from the hottest one to the coolest. */
const SIDES = cells(0, 18);
/** The top of one: alight all over in the middle, and gone over black, with a split in it, further out. */
const TOPS = cells(18, 22);
/** One that has gone out. */
const COLD = cells(40, 8);

/** How high the heap stands this far from the middle of it. */
const heapAt = (r: number): number => HEAP.height * Math.max(0, 1 - (r / HEAP.radius) ** 2);

/** One broken piece: a block with its corners knocked about. `out` is how far from the middle, nought to one. */
function chunk(solid: Solid, rng: Rng, at: Point, size: number, long: number, out: number): void {
  const half: Point = [size * long * rng.range(0.44, 0.56), size * rng.range(0.32, 0.44), size * rng.range(0.42, 0.56)];
  const turned = new THREE.Euler(rng.range(-0.42, 0.42), rng.range(0, Math.PI * 2), rng.range(-0.42, 0.42) / long);
  const knocked = Array.from({ length: 8 }, () => rng.range(0.78, 1.1));
  const v = new THREE.Vector3();
  const corners = knocked.map((by, i): Point => {
    v.set(i & 1 ? half[0] : -half[0], i & 2 ? half[1] : -half[1], i & 4 ? half[2] : -half[2]);
    v.multiplyScalar(by).applyEuler(turned);
    return [at[0] + v.x, at[1] + v.y, at[2] + v.z];
  });
  /** One of these, the further along the cooler. */
  const from = (choice: readonly Cell[], where: number): Cell =>
    choice[Math.max(0, Math.min(choice.length - 1, Math.round(where * (choice.length - 1) + rng.range(-1.6, 1.6))))]!;
  for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]] as const) {
    const round = [corners[a]!, corners[b]!, corners[c]!, corners[d]!];
    const facing = unit(cross(sub(round[2]!, round[0]!), sub(round[3]!, round[1]!)));
    const up = dot(facing, sub(round[0]!, at)) < 0 ? -facing[1] : facing[1];
    // Nothing gets to see the bottom of it.
    if (up < -0.7) continue;
    // Its lowest edge goes along the bottom of the cell, where it is hottest.
    const height = (i: number): number => round[i % 4]![1] + round[(i + 1) % 4]![1];
    const low = [1, 2, 3].reduce((best, i) => (height(i) < height(best) ? i : best), 0);
    const [p, q, r, s] = [round[(low + 2) % 4]!, round[(low + 3) % 4]!, round[low]!, round[(low + 1) % 4]!];
    const cell = out > 1 ? from(COLD, rng.next()) : up > 0.6 ? from(TOPS, out) : from(SIDES, out);
    const [l, t, e, u] = [cell.x + 0.02, cell.y + 0.02, cell.x + cell.w - 0.02, cell.y + cell.h - 0.02];
    solid.triangle(p, q, r, solid.uv(l, t), solid.uv(e, t), solid.uv(e, u), at);
    solid.triangle(p, r, s, solid.uv(l, t), solid.uv(e, u), solid.uv(l, u), at);
  }
  solid.blocker(at, size * 0.4);
}

/** The heap, everything lying on it, and what has rolled off. */
export function createCoalsGeometry(): THREE.BufferGeometry {
  const rng = new Rng('the coals');
  const solid = new Solid(COALS_SHEET);
  const sides = 14;
  const rings = [0, 0.36, 0.7, 1];
  const uneven = Array.from({ length: sides }, () => rng.range(0.9, 1.08));
  const on = (i: number, k: number): Point => {
    const r = rings[i]! * HEAP.radius * uneven[k % sides]!;
    const angle = (k / sides) * Math.PI * 2;
    // Down into the ash at its edge, so there is no line where it stops.
    return [Math.cos(angle) * r, i === rings.length - 1 ? -0.004 : heapAt(r), Math.sin(angle) * r];
  };
  const uv = ([x, , z]: Point): Point =>
    solid.uv(BED.x + BED.w * (0.5 + (x / HEAP.radius) * 0.45), BED.y + BED.h * (0.5 + (z / HEAP.radius) * 0.45));
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [on(i, k), on(i, k + 1), on(i + 1, k + 1), on(i + 1, k)];
      solid.triangle(a, b, c, uv(a), uv(b), uv(c), [0, -1, 0]);
      solid.triangle(a, c, d, uv(a), uv(c), uv(d), [0, -1, 0]);
    }
  }

  // Laid the way seeds are in a sunflower, and then disturbed.
  const lying = 60;
  for (let i = 0; i < lying; i++) {
    const out = Math.sqrt((i + 0.6) / lying);
    const angle = i * 2.39996 + rng.range(-0.3, 0.3);
    const r = Math.min(0.98, out * rng.range(0.92, 1.05)) * HEAP.radius;
    // A few that are still the end of something, and are longer than they are wide.
    const end = i % 11 === 5;
    const size = end ? rng.range(0.038, 0.046) : rng.range(0.036, 0.062) * (1.06 - out * 0.26);
    const at = add([Math.cos(angle) * r, heapAt(r), Math.sin(angle) * r], [0, 1, 0], size * 0.1);
    chunk(solid, rng, at, size, end ? rng.range(2.1, 3) : rng.range(1, 1.35), out);
  }
  for (let i = 0; i < 9; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = rng.range(1.04, 1.26) * HEAP.radius;
    const size = rng.range(0.018, 0.034);
    chunk(solid, rng, [Math.cos(angle) * r, size * 0.24, Math.sin(angle) * r], size, 1, 1.1);
  }
  return solid.finish(0.8, 1.5);
}

// Next to black. It is lit from a hand away by its own fire, and anything
// browner than this comes out as brick.
const CHAR: Ink = [11, 10, 11];
const SCAB: Ink = [19, 17, 18];
const ASH: Ink = [116, 110, 103];

/** What each texel is, for as long as there is a fire. */
export interface Bed {
  /** How hot it gets, nought to one. */
  readonly heat: Float32Array;
  /** How much of that ash takes off it, and how much of it goes grey. */
  readonly covered: Float32Array;
  /** Where it has got to in going brighter and duller. */
  readonly phase: Uint8Array;
  /** What it is made of, three to a texel, before any ash. */
  readonly made: Float32Array;
}

interface Texel {
  readonly hot: number;
  readonly under: number;
  readonly ink: Ink;
}

/** Works out the bed: its heat, its colours, and what ash does to each. */
export function layBed(): Bed {
  const rng = new Rng('the coals, painted');
  const area = COALS_SHEET ** 2;
  const bed: Bed = { heat: new Float32Array(area), covered: new Float32Array(area), phase: new Uint8Array(area), made: new Float32Array(area * 3) };
  const paint = (cell: Cell, what: (x: number, y: number) => Texel): void => {
    const [along, down, from] = [rng.range(-7, 7), rng.range(-7, 7), rng.range(0, 256)];
    for (let y = 0; y < cell.h; y++) {
      for (let x = 0; x < cell.w; x++) {
        const at = (cell.y + y) * COALS_SHEET + cell.x + x;
        const { hot, under, ink } = what(x, y);
        bed.heat[at] = Math.max(0, Math.min(1, hot));
        bed.covered[at] = under;
        bed.phase[at] = Math.round(from + x * along + y * down) & 255;
        bed.made.set(ink, at * 3);
      }
    }
  };

  // Everything too small to have been made, down between the ones that were.
  const cinders = Array.from({ length: 130 }, () => {
    const [x, y] = [rng.range(0, BED.w), rng.range(0, BED.h)];
    return { x, y, hot: rng.chance(0.16) ? rng.range(0.3, 0.5) : rng.range(0.74, 0.95) };
  });
  paint(BED, (x, y) => {
    const out = Math.min(1, Math.hypot(x + 0.5 - BED.w / 2, y + 0.5 - BED.h / 2) / (BED.w * 0.45));
    const away = cinders.map((c) => Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y));
    const [first, second] = [...away].sort((a, b) => a - b);
    const between = second! - first! < 0.7;
    const hot = (between ? 1 : cinders[away.indexOf(first!)]!.hot) * (1 - out ** 2 * 0.56);
    return { hot, under: between ? 0.6 : 0.85, ink: mix(CHAR, ASH, Math.max(0, out - 0.6)) };
  });
  SIDES.forEach((cell, i) => {
    const most = 1 - (i / (SIDES.length - 1)) * 0.42;
    const split = Math.floor(rng.range(1, FACE - 1));
    paint(cell, (x, y) => {
      const low = y / (FACE - 1);
      const hot = most * (0.42 + 0.56 * low ** 0.8) + rng.range(-0.05, 0.05) + (x === split && low > 0.3 ? 0.1 : 0);
      // It is still alight down there when the tops have gone grey.
      return { hot, under: 0.46 + 0.4 * (1 - low), ink: CHAR };
    });
  });
  TOPS.forEach((cell, i) => {
    const out = i / (TOPS.length - 1);
    const skin = 0.14 + 0.62 * (1 - out) ** 2.2;
    // Split from one side to the other, and glowing along one edge of it.
    const [fromX, slope, edge] = [rng.range(1, 4), rng.range(-0.6, 0.6), rng.int(0, 3)];
    paint(cell, (x, y) => {
      const split = Math.abs(x - fromX - slope * (y - 2.5)) < 0.55;
      const rim = [y === 0, x === FACE - 1, y === FACE - 1, x === 0][edge]!;
      const hot = split ? 1 - 0.55 * out : rim ? 0.86 - 0.5 * out : skin + rng.range(-0.04, 0.04);
      return { hot, under: rng.range(0.78, 0.97), ink: split || rim ? CHAR : i > TOPS.length / 2 ? mix(SCAB, ASH, rng.range(0, 0.36)) : SCAB };
    });
  });
  for (const cell of COLD) {
    const warm = rng.range(0, 0.45);
    paint(cell, (x, y) => ({ hot: y === FACE - 1 ? warm : 0, under: 0.96, ink: mix(SCAB, ASH, rng.range(0.1, 0.8)) }));
  }
  return bed;
}

/** From cold to as hot as it gets, in sixteen. */
const HEATS: readonly (readonly [at: number, ink: Ink])[] = [
  [0, [0, 0, 0]],
  [0.14, [22, 3, 2]],
  [0.32, [96, 14, 4]],
  [0.5, [186, 42, 6]],
  [0.66, [238, 88, 14]],
  [0.8, [255, 142, 34]],
  [0.92, [255, 200, 84]],
  [1, [255, 236, 156]],
];
export const PALETTE: readonly Ink[] = Array.from({ length: 16 }, (_, i) => {
  const t = i / 15;
  const next = Math.max(1, HEATS.findIndex(([at]) => at >= t));
  const [[from, cool], [to, warm]] = [HEATS[next - 1]!, HEATS[next]!];
  return mix(cool, warm, (t - from) / (to - from));
});

const SWING = Float32Array.from({ length: 256 }, (_, i) => Math.sin((i / 256) * Math.PI * 2));

/** How the bed is doing, in the simulation's terms. */
export interface BedState {
  /** Degrees. */
  readonly emberTemp: number;
  /** How much of it is under ash, nought to one. */
  readonly ashCover: number;
}

/**
 * How much of its best the bed is at.
 *
 * Dull red at 330 degrees and yellow between the coals by 540, which is as cold
 * as snow gets a bed that is worth roasting over. More heat than that spreads
 * it rather than brightens it.
 */
export const kindled = (temp: number): number =>
  Math.max(0, Math.min(1, (temp - 190) / 350)) + Math.max(0, Math.min(0.16, (temp - 540) / 2000));

/** How much this much ash hides: next to nothing at first, and then all at once. A dusting lets it through. */
export const hidden = (ashCover: number): number => Math.max(0, Math.min(1, ashCover)) ** 1.8;

/** Puts one texel down, bottom row first, which is how a texture is kept. */
const put = (data: Uint8Array, x: number, y: number, r: number, g: number, b: number): void => {
  const at = ((COALS_SHEET - 1 - y) * COALS_SHEET + x) * 4;
  data[at] = r;
  data[at + 1] = g;
  data[at + 2] = b;
  data[at + 3] = 255;
};

/**
 * Turns the colours over: what is alight in the bed `t` seconds in.
 *
 * `swing` is how far each place in it wanders, which reduced flicker takes most
 * of away.
 */
export function turnOver(data: Uint8Array, bed: Bed, state: BedState, t: number, swing = 1): void {
  const best = kindled(state.emberTemp);
  const ash = hidden(state.ashCover);
  const slow = Math.floor(t * 34);
  const slower = Math.floor(t * 13);
  for (let at = 0; at < bed.heat.length; at++) {
    const p = bed.phase[at]!;
    const wander = (SWING[(p + slow) & 255]! + SWING[(p * 3 + 90 - slower) & 255]!) * 0.07 * swing;
    const heat = bed.heat[at]! * best * (1 + wander) * (1 - ash * bed.covered[at]!);
    const [r, g, b] = PALETTE[Math.max(0, Math.min(15, Math.round(heat * 15)))]!;
    put(data, at % COALS_SHEET, Math.floor(at / COALS_SHEET), r, g, b);
  }
}

/** What the bed is made of with this much ash over it. */
export function dust(data: Uint8Array, bed: Bed, ashCover: number): void {
  const ash = hidden(ashCover);
  for (let at = 0; at < bed.heat.length; at++) {
    const under = ash * bed.covered[at]!;
    const [r, g, b] = [0, 1, 2].map((i) => bed.made[at * 3 + i]! + (ASH[i]! - bed.made[at * 3 + i]!) * under);
    put(data, at % COALS_SHEET, Math.floor(at / COALS_SHEET), r!, g!, b!);
  }
}

/** The two pictures of it: what it is made of, and what of it is alight. */
export function createCoalsTextures(): { bed: Bed; made: THREE.DataTexture; alight: THREE.DataTexture } {
  const bed = layBed();
  const blank = (): THREE.DataTexture => sheetTexture(new Uint8Array(COALS_SHEET ** 2 * 4), COALS_SHEET);
  const [made, alight] = [blank(), blank()];
  dust(made.image.data as Uint8Array, bed, 0);
  turnOver(alight.image.data as Uint8Array, bed, { emberTemp: 620, ashCover: 0 }, 0);
  return { bed, made, alight };
}
