/**
 * How wood lies: what somebody has stacked, and what has only come down.
 *
 * It is worked out a piece at a time, and each from nothing but the ones that
 * are there before it. So what has been taken was the last of them, and none of
 * the others has moved.
 */

import { TAU, clamp, type Rng } from '@somemore/sim';
import type { Point } from './tubes.js';

/** What a piece is like to put down: how long it is, how wide and how high, and which ways round it will lie. */
export interface Lump {
  readonly longM: number;
  readonly wideM: number;
  readonly highM: number;
  /** How far over it has rolled, radians, each of the ways that it stays. */
  readonly rolls: readonly number[];
}

/** One piece that has been put down. It is made along X, rolled about that, its +X end lifted, and turned. */
export interface Laid {
  readonly at: Point;
  readonly yaw: number;
  readonly tilt: number;
  readonly roll: number;
}

/** What it is put down on, and the dice. */
export interface Under {
  ground(x: number, z: number): number;
  /** Whether there is a rock there, if there are any. */
  solid?(x: number, z: number): boolean;
  readonly rng: Rng;
}

/** Where every one of so many pieces goes, in a frame whose +Z is towards whoever comes for it. */
export type Lay = (many: number, lump: Lump, under: Under) => Laid[];

const rolled = ({ rolls }: Lump, i: number): number => rolls[i % rolls.length] ?? 0;
/** Nobody puts two things down in exactly the same way: -1 to 1, and the same one every time. */
const not = (i: number): number => Math.sin(i * 12.9);

/** How many there are in the bottom row, for that many in all in no more rows than that. */
function widest(many: number, rows: number): number {
  const inAll = (wide: number): number => Array.from({ length: Math.min(wide, rows) }, (_, row) => wide - row).reduce((sum, n) => sum + n, 0);
  let wide = 1;
  while (inAll(wide) < many) wide++;
  return wide;
}

/** The ground under something that somebody has stacked, which goes with the slope of it and not with every bump. */
function slope(ground: Under['ground'], halfM: number): { readonly at: (x: number, z: number) => number; readonly along: (yaw: number) => number } {
  const [e, w, s, n] = [ground(halfM, 0), ground(-halfM, 0), ground(0, halfM), ground(0, -halfM)];
  const [middle, dx, dz] = [(e + w + s + n) / 4, (e - w) / (2 * halfM), (s - n) / (2 * halfM)];
  return { at: (x, z) => middle + dx * x + dz * z, along: (yaw) => Math.atan(dx * Math.cos(yaw) - dz * Math.sin(yaw)) };
}

/** One of a stack: that far up it from the ground there, and as level as that is. */
function stacked(floor: ReturnType<typeof slope>, [x, up, z]: Point, yaw: number, roll: number): Laid {
  return { at: [x, floor.at(x, z) + up, z], yaw, tilt: floor.along(yaw), roll };
}

/** In rows, each in the dips of the one under it, with the ends of it towards whoever comes. */
export const inRows = (rows = 5): Lay => (many, lump, { ground }) => {
  const { longM, wideM, highM } = lump;
  const laid: Laid[] = [];
  const floor = slope(ground, longM / 2);
  for (let row = 0, across = widest(many, rows); across > 0 && laid.length < many; row++, across--) {
    for (let i = 0; i < across && laid.length < many; i++) {
      const by = not(laid.length);
      laid.push(stacked(floor, [(i - (across - 1) / 2) * (wideM + 0.002) + by * 0.04 * wideM, highM * (0.44 + row * 0.8), by * 0.035], Math.PI / 2 + by * 0.055, rolled(lump, laid.length)));
    }
  }
  return laid;
};

/** Square: so many side by side, as far apart as leaves it as wide as it is long, and the next of them across those. There can be fewer in the first of it, if they stand on something. */
export const crosswise = (abreast: number, first = abreast): Lay => (many, lump, { ground }) => {
  const { longM, wideM, highM } = lump;
  const floor = slope(ground, longM / 2);
  return Array.from({ length: many }, (_, i): Laid => {
    const layer = i < first ? 0 : 1 + Math.floor((i - first) / abreast);
    const [k, n] = layer === 0 ? [i, first] : [(i - first) % abreast, abreast];
    const aside = n > 1 ? (k / (n - 1) - 0.5) * (longM - wideM) : 0;
    const [by, along] = [not(i), layer % 2 === 0];
    return stacked(floor, [along ? aside + by * 0.008 : by * 0.012, highM * (0.5 + layer), along ? by * 0.012 : aside + by * 0.008], (along ? Math.PI / 2 : 0) + by * 0.02, rolled(lump, i));
  });
};

/** One on top of another, all the same way, and not very carefully: for boards. */
export const piled = (abreast = 1, askew = 0.1): Lay => (many, lump, { ground }) => {
  const { longM, wideM, highM } = lump;
  const floor = slope(ground, longM / 2);
  return Array.from({ length: many }, (_, i): Laid => {
    const by = not(i);
    return stacked(floor, [((i % abreast) - (abreast - 1) / 2) * (wideM + 0.012) + by * askew * 0.2, highM * (0.5 + Math.floor(i / abreast)), not(i + 40) * askew * 0.4], Math.PI / 2 + by * askew, rolled(lump, i));
  });
};

/** As near the middle of a bundle as there is room, and the next nearest: a dot of it either way, and up. */
const IN_A_BUNDLE = Array.from({ length: 81 }, (_, i): readonly [number, number] => {
  const [row, k] = [Math.floor(i / 9) - 4, (i % 9) - 4];
  return [k + (row % 2 === 0 ? 0 : 0.5), row * Math.sqrt(0.75)];
}).sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[1] - b[1]);

/** All the same way and as close as they go, for a cord to go round: along X. What is on top of it is the last of it. */
export const bundled: Lay = (many, lump, { ground }) => {
  const apart = (lump.wideM + lump.highM) / 2;
  const places = IN_A_BUNDLE.slice(0, many).sort((a, b) => a[1] - b[1]);
  const floor = slope(ground, lump.longM / 2);
  const low = lump.highM * 0.48 - (places[0]?.[1] ?? 0) * apart;
  return places.map(([z, y], i) => stacked(floor, [not(i) * 0.08 * lump.longM, low + y * apart, z * apart], not(i) * 0.02, rolled(lump, i)));
};

/** On end in something as wide and as high as that, each against the edge of it. */
export const onEnd = (radiusM: number, edgeM: number): Lay => (many, lump, { ground, rng }) => {
  const floor = ground(0, 0) + 0.01;
  return Array.from({ length: many }, (_, i): Laid => {
    // The last ones in went in the middle.
    const a = i * 2.4 + rng.range(-0.3, 0.3);
    const [foot, edge] = [-rng.range(0.1, 0.8) * (radiusM - lump.wideM / 2), rng.range(0.35, 0.92) * (radiusM - lump.wideM / 2)];
    const lean = Math.atan2(edge - foot, edgeM);
    const half = lump.longM / 2;
    const out = foot + Math.sin(lean) * half;
    return { at: [Math.cos(a) * out, floor + Math.cos(lean) * half, -Math.sin(a) * out], yaw: a, tilt: Math.PI / 2 - lean, roll: rolled(lump, i) };
  });
};

/** Each of them just so: where its middle is, which way it lies, and how much of it is under the ground. */
export const these = (...each: readonly { readonly x?: number; readonly z?: number; readonly yaw?: number; readonly roll?: number; readonly sunkM?: number }[]): Lay => (many, lump, { ground }) =>
  Array.from({ length: many }, (_, i): Laid => {
    const { x = 0, z = 0, yaw = 0, roll, sunkM = 0 } = each[i % each.length] ?? {};
    return { ...rests(x, z, yaw, lump, [], ground, sunkM), roll: roll ?? rolled(lump, i) };
  });

/** How much worse a place is for every half of it that is in a rock: more than anything there is ever lies over the ground. */
const IN_ROCK = 5;

/**
 * Anyhow, as it came down: each on the ground, or across whatever is there
 * already, and the lowest of the few places that were tried, if that is not
 * inside a rock.
 *
 * `one` is how far any of it is from pointing one way, which is every way if it
 * is left out: what the water has brought lies along the edge of that.
 */
export const fallen = (spreadM: number, { one = Math.PI, tries = 3, sunkM = 0, flat = 1 }: { one?: number; tries?: number; sunkM?: number; flat?: number } = {}): Lay => (many, lump, { ground, solid, rng }) => {
  const down: (Laid & Lump)[] = [];
  for (let i = 0; i < many; i++) {
    let best: (Laid & { readonly worse: number }) | null = null;
    // And on from there, if it has come down on a rock every time.
    for (let k = 0; k < tries || (best!.worse > IN_ROCK && k < tries * 6); k++) {
      const [a, r, yaw] = [rng.range(0, TAU), Math.sqrt(rng.next()) * spreadM, rng.range(-one, one)];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r * flat];
      const inRock = solid ? [-1, -0.5, 0, 0.5, 1].filter((t) => solid(x + (Math.cos(yaw) * t * lump.longM) / 2, z - (Math.sin(yaw) * t * lump.longM) / 2)).length : 0;
      const lies = rests(x, z, yaw, lump, down, ground, sunkM);
      const worse = inRock * 2 * IN_ROCK + lies.at[1] - ground(x, z);
      if (!best || worse < best.worse) best = { ...lies, roll: rolled(lump, i), worse };
    }
    down.push({ ...best!, ...lump });
  }
  return down.map(({ at, yaw, tilt, roll }) => ({ at, yaw, tilt, roll }));
};

/** What one would come to rest on there: the two things either side of the middle of it that hold it up. */
function rests(x: number, z: number, yaw: number, lump: Lump, down: readonly (Laid & Lump)[], ground: Under['ground'], sunkM: number): Pick<Laid, 'at' | 'yaw' | 'tilt'> {
  const half = lump.longM / 2;
  /** Two things nearer together than that do not hold anything up between them. */
  const apart = Math.min(0.04, half * 0.3);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  /** So far along it from the middle, and how high the middle of it has to be there. */
  const needs: [s: number, y: number][] = [-1, -0.5, 0, 0.5, 1].map((t) => [t * half, ground(x + cos * t * half, z - sin * t * half) + lump.highM * 0.46 - sunkM]);
  for (const other of down) {
    const [ox, oz] = [other.at[0] - x, other.at[2] - z];
    const [oc, os] = [Math.cos(other.yaw), Math.sin(other.yaw)];
    // Where the one goes over the other, if it does.
    const across = cos * -os - -sin * oc;
    if (Math.abs(across) < 0.05) continue;
    const s = (ox * -os - oz * oc) / across;
    const t = (ox * -sin - oz * cos) / across;
    if (Math.abs(s) > half || Math.abs(t) > other.longM / 2) continue;
    needs.push([s, other.at[1] + Math.tan(other.tilt) * t + (lump.highM + other.highM) * 0.47]);
  }
  let [rise, middle] = [0, Infinity];
  for (const [a, ya] of needs) {
    if (a > 0) continue;
    for (const [b, yb] of needs) {
      if (b < 0 || b - a < apart) continue;
      const slope = (yb - ya) / (b - a);
      const at = ya - slope * a;
      if (at < middle && needs.every(([s, y]) => at + slope * s >= y - 1e-6)) [rise, middle] = [slope, at];
    }
  }
  if (middle === Infinity) {
    // Across the one thing, right at the middle of it: then it has tipped over until its end is on something.
    const [a, ya] = needs.filter(([s]) => Math.abs(s) < apart).reduce((top, one) => (one[1] > top[1] ? one : top));
    rise = Math.max(...needs.filter(([s]) => s - a >= apart).map(([s, y]) => (y - ya) / (s - a)));
    middle = ya - rise * a;
  }
  return { at: [x, middle, z], yaw, tilt: Math.atan(clamp(rise, -0.9, 0.9)) };
}
