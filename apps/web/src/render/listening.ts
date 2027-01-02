/**
 * The outside of the fold at Foxglove Fells, from a hand's breadth away.
 *
 * From the fire it is a painted wall with forty dots to the metre. Somebody
 * with an ear to it has their eyes that far from the stones, so there is a
 * second one in front of that for whoever is beside it: every stone in it is a
 * stone, laid where the simulation has laid it, and the dark between one and
 * the next is a gap that can be listened to.
 *
 * What the wind is doing in them is there to be seen as well. The sheep have
 * been along here, and there is wool in some of them.
 */

import * as THREE from 'three';
import { clamp01, EAR, Rng, RUNS_ON, speaks, WALL, type DrystoneWall } from '@somemore/sim';
import { blotches, fillCell, mix, paintSheet, sheetTexture, type Ink } from './sheet.js';
import { Solid, type Point } from './tubes.js';

/** Dots across the sheet, and to the metre of stone. */
export const GRIT_SHEET = 256;
const DOTS_M = 230;
/** Down here on it are the ones with something growing along the top of them, and beyond those is nothing but that. */
const MOSSY = { x: 224, y: 194 } as const;

/** As much of the wall as is laid stone by stone: from beside the gap in the front of the fold to behind whoever is listening. */
export const LAID = { from: -1.12, to: WALL.long + RUNS_ON - 0.3 } as const;

/** Somewhere by the wall, as a place in the world: along it, up it, and out from the face of it. */
export type OnTheWall = (along: number, up: number, out: number) => Point;

/** Nobody had a level. The courses rise and fall as they go along, all of them together, and more the further up they are. */
export const settled = (along: number, up: number): number => up + Math.min(1, up) * (0.022 * Math.sin(along * 1.7 + 0.6) + 0.011 * Math.sin(along * 4.1 + up * 2.6));

/** How far back between them it is dark. */
const DEEP_M = 0.055;
/** The row on edge along the top: how high, how thick, how far back, and which way they have all been pushed. */
const COPE = { high: [0.19, 0.31], thick: [0.085, 0.19], deep: 0.46, lean: [0.1, 0.2] } as const;

type Flat = readonly [along: number, up: number];

/**
 * A stone with its corners knocked off, about its own middle.
 *
 * Three rings of eight, from the dark between it and the next one out to its
 * face, and the face in eight pieces to a point that is not quite the middle
 * of it, or it would be a brick. `open` is one with nothing on top of it but
 * the sky.
 */
function layStone(solid: Solid, on: OnTheWall, rng: Rng, [along, up]: Flat, [wide, high]: Flat, { tone, deep = DEEP_M, lean = 0, mossy = false, open = false }: { tone: Point; deep?: number; lean?: number; mossy?: boolean; open?: boolean }): void {
  const [w, h] = [wide / 2, high / 2];
  const proud = rng.range(-0.013, 0.013);
  const [tipped, turned] = [rng.range(-0.07, 0.05), rng.range(-0.06, 0.06)];
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const wander = (by: number): number => rng.range(-by, by);
  const place = (x: number, y: number, out: number): Point => on(along + x * cos + y * sin, up + y * cos - x * sin, out);
  // No two of its corners are as far out as each other, and what it lies on is flatter than what lies on it.
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [wander(0.006) - sx! * 0.002, sy! < 0 ? rng.range(0, 0.05) * high : -rng.range(0, 0.17) * high] as const);
  const ring = (inset: number, cut: number, out: number, rough: number): (readonly [number, number, number])[] => {
    const [i, c] = [Math.min(inset, h * 0.4), Math.min(cut, h * 0.6)];
    const [r, t] = [w - i, h - i];
    return ([[-r + c, -t], [r - c, -t], [r, -t + c], [r, t - c], [r - c, t], [-r + c, t], [-r, t - c], [-r, -t + c]] as const).map(([x0, y0], k) => {
      const [dx, dy] = corners[k === 0 || k === 7 ? 0 : k < 3 ? 1 : k < 5 ? 2 : 3]!;
      const [x, y] = [x0 + dx + wander(rough), y0 + dy + wander(rough * 0.7)];
      return [x, y, out + (out > -0.02 ? proud + x * turned + y * tipped + wander(0.0025) : 0)];
    });
  };
  const rings = [ring(0, 0.006, -deep, 0), ring(0.003, 0.012, -0.015, 0.0022), ring(0.014, 0.021, 0, 0.004)];
  // Its own piece of the sheet, and no two the same.
  const [cw, ch] = [Math.ceil(wide * DOTS_M) + 4, Math.ceil(high * DOTS_M) + 4];
  const [cx, cy] = [rng.range(0, Math.max(0, (mossy ? MOSSY.x : GRIT_SHEET) - cw)), mossy ? MOSSY.y : rng.range(open ? deep * DOTS_M : 0, Math.max(0, MOSSY.y - ch))];
  const uv = (x: number, y: number): Point => solid.uv(cx + (x + w) * DOTS_M + 2, cy + (h - y) * DOTS_M + 2);
  const inside = place(0, 0, -deep);
  const light = (much: number): void => {
    solid.tint = [tone[0] * much, tone[1] * much, tone[2] * much];
  };
  for (let j = 0; j + 1 < rings.length; j++) {
    for (let k = 0; k < 8; k++) {
      const [a, b, c, d] = [rings[j]![k]!, rings[j]![(k + 1) % 8]!, rings[j + 1]![(k + 1) % 8]!, rings[j + 1]![k]!];
      light(j === 0 ? 0.26 : 0.86);
      if (j === 0 && open && k >= 3 && k <= 5) {
        // The top of it, from front to back, and what grows best is up there.
        const back = (at: readonly [number, number, number]): Point => uv(at[0], at[1] + deep);
        light(k === 4 ? 1.04 : 0.8);
        if (mossy) solid.tint = [solid.tint[0] * 0.66, solid.tint[1] * 0.86, solid.tint[2] * 0.42];
        solid.triangle(place(...a), place(...b), place(...c), back(a), back(b), uv(c[0], c[1]), inside);
        solid.triangle(place(...a), place(...c), place(...d), back(a), uv(c[0], c[1]), uv(d[0], d[1]), inside);
        continue;
      }
      solid.triangle(place(...a), place(...b), place(...c), uv(a[0], a[1]), uv(b[0], b[1]), uv(c[0], c[1]), inside);
      solid.triangle(place(...a), place(...c), place(...d), uv(a[0], a[1]), uv(c[0], c[1]), uv(d[0], d[1]), inside);
    }
  }
  const face = rings[2]!;
  const [mx, my] = [rng.range(-0.4, 0.4) * w, rng.range(-0.3, 0.3) * h];
  const middle = [mx, my, proud + mx * turned + my * tipped + rng.range(0.003, 0.012)] as const;
  light(1);
  for (let k = 0; k < 8; k++) {
    const [a, b] = [face[k]!, face[(k + 1) % 8]!];
    solid.triangle(place(...a), place(...b), place(...middle), uv(a[0], a[1]), uv(b[0], b[1]), uv(mx, my), inside);
  }
}

/** A cushion of moss, in the corner between one stone and the next. */
function layMoss(solid: Solid, on: OnTheWall, rng: Rng, [along, up]: Flat, wide: number): void {
  const sides = 7;
  const ring = (far: number, out: number): readonly (readonly [x: number, y: number, at: Point])[] =>
    Array.from({ length: sides }, (_, k) => {
      const round = (k / sides) * Math.PI * 2;
      const r = wide * 0.5 * far * rng.range(0.82, 1.14);
      const [x, y] = [Math.cos(round) * r, Math.sin(round) * r * 0.6];
      return [x, y, on(along + x, up + y, out)];
    });
  const [foot, dome] = [ring(1, -0.014), ring(0.62, wide * 0.17)];
  const top = on(along, up + wide * 0.06, wide * 0.25);
  const inside = on(along, up, -0.06);
  const [cx, cy] = [(MOSSY.x + GRIT_SHEET) / 2 + rng.range(-3, 3), MOSSY.y + rng.range(16, 44)];
  const uv = (x: number, y: number): Point => solid.uv(cx + x * DOTS_M, cy - y * DOTS_M);
  for (let k = 0; k < sides; k++) {
    const [[ax, ay, a], [bx, by, b], [dx, dy, d], [ex, ey, e]] = [foot[k]!, foot[(k + 1) % sides]!, dome[(k + 1) % sides]!, dome[k]!];
    solid.tint = [0.72, 0.72, 0.72];
    solid.triangle(a, b, d, uv(ax, ay), uv(bx, by), uv(dx, dy), inside);
    solid.triangle(a, d, e, uv(ax, ay), uv(dx, dy), uv(ex, ey), inside);
    solid.tint = [1.05, 1.05, 1.05];
    solid.triangle(e, d, top, uv(ex, ey), uv(dx, dy), uv(0, 0), inside);
  }
}

/** A fern no longer than a finger, that has never had more to live on than that. */
function layFern(solid: Solid, on: OnTheWall, rng: Rng, [along, up]: Flat): void {
  const fronds = rng.int(5, 8);
  for (let i = 0; i < fronds; i++) {
    const round = -Math.PI / 2 + ((i + rng.range(-0.3, 0.3)) / (fronds - 1) - 0.5) * 2.9;
    const long = rng.range(0.04, 0.085);
    const at = (t: number, aside: number): Point => {
      const [x, y] = [Math.cos(round) * long * t - Math.sin(round) * aside, Math.sin(round) * long * t * (0.4 + 0.6 * t) + Math.cos(round) * aside];
      return on(along + x, up + y, -0.012 + Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.6) * 0.03);
    };
    const uv = solid.uv(40 + i * 3, 60);
    // A stalk with a leaf no bigger than a lentil every so often on both sides of it.
    const leaves = 5;
    const cuts = Array.from({ length: leaves * 2 + 1 }, (_, k): Flat => [k / (leaves * 2), k === leaves * 2 ? 0 : k % 2 ? 0.0058 - 0.003 * (k / (leaves * 2)) : 0.001]);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [[t0, w0], [t1, w1]] = [cuts[k]!, cuts[k + 1]!];
      const tone = rng.range(0.8, 1.3);
      solid.tint = [0.46 * tone, 0.86 * tone, 0.34 * tone];
      // Both sides of it, and nothing in between.
      for (const from of [on(along, up, -0.3), on(along, up, 0.4)]) {
        solid.triangle(at(t0, -w0), at(t0, w0), at(t1, w1), uv, uv, uv, from);
        if (w1 > 0) solid.triangle(at(t0, -w0), at(t1, w1), at(t1, -w1), uv, uv, uv, from);
      }
    }
  }
}

/** All of it, one stone at a time, and the dark behind them. */
export function createNearWall({ stones, gaps, whistler }: DrystoneWall, onWall: OnTheWall): THREE.BufferGeometry {
  const on: OnTheWall = (along, up, out) => onWall(along, settled(along, up), out);
  const rng = new Rng('the near side of the fold');
  const solid = new Solid(GRIT_SHEET);
  // Off the same hill, and out of four or five different parts of it.
  const tone = (): Point => {
    const [k, warm] = [rng.range(0.74, 1.16), rng.range(-0.06, 0.07)];
    return [k * (1 + warm), k, k * (1 - warm * 1.2)];
  };
  for (const { along, up, wide, high } of stones) {
    const from = Math.max(LAID.from, along - wide / 2);
    const to = Math.min(LAID.to, along + wide / 2);
    // The ends of it are cut off square, by whoever built the way in.
    if (to - from < 0.05) continue;
    const mossy = rng.chance(0.34);
    // Where there was nothing as thick as the one beside it, there are two of them, and that is the end of anybody's straight line.
    const under = high > 0.115 && rng.chance(0.46) ? rng.range(0.34, 0.66) * high : high;
    layStone(solid, on, rng, [(from + to) / 2, up - (high - under) / 2], [to - from, under], { tone: tone(), mossy: mossy && under === high });
    if (under < high) layStone(solid, on, rng, [(from + to) / 2, up + under / 2], [to - from, high - under], { tone: tone(), mossy });
  }
  // One against the next, all the way along, like books.
  const lean = rng.range(...COPE.lean);
  for (let along: number = LAID.from + 0.04; along < LAID.to - 0.14; ) {
    const [thick, high] = [rng.range(...COPE.thick), rng.range(...COPE.high)];
    layStone(solid, on, rng, [along + thick / 2 + Math.sin(lean) * high * 0.5, WALL.high + high / 2 - 0.016], [thick, high], { tone: tone(), deep: COPE.deep, lean: lean + rng.range(-0.06, 0.06), mossy: rng.chance(0.4), open: true });
    along += thick + 0.005;
  }
  // No light has been in there for two hundred years.
  solid.tint = [0.05, 0.05, 0.055];
  const [pieces, top] = [24, WALL.high + 0.03];
  for (let i = 0; i < pieces; i++) {
    const [a, b] = [i, i + 1].map((n) => LAID.from + ((LAID.to - LAID.from) * n) / pieces) as [number, number];
    const [p, q, r, s] = [on(a, -0.06, -DEEP_M), on(b, -0.06, -DEEP_M), on(b, top, -DEEP_M), on(a, top, -DEEP_M)];
    const [uv, behind] = [solid.uv(9, 9), on((a + b) / 2, top / 2, -0.4)];
    solid.triangle(p, q, r, uv, uv, uv, behind);
    solid.triangle(p, r, s, uv, uv, uv, behind);
  }
  // What has got a hold, where one of them meets the two underneath it. Nothing has in the one that whistles.
  for (const [i, { along, up, high }] of gaps.entries()) {
    if (i === whistler || along < LAID.from + 0.1 || along > LAID.to - 0.1) continue;
    const here = rng.next();
    if (here < 0.26) layMoss(solid, on, rng, [along + rng.range(-0.02, 0.02), up - high / 2], rng.range(0.03, 0.075));
    else if (here < 0.34 && up > 0.3) layFern(solid, on, rng, [along, up - high * 0.1]);
  }
  return solid.finish();
}

/* --- What the sheep have left on it ---------------------------------------- */

/** Of every so many gaps, one has some of it in. And the one that whistles has: that is how it can be seen to. */
const HAS_WOOL = 0.3;
/** A tuft is so many locks, each of them so many pieces long and with so many sides to it. */
const [LOCKS, PIECES, SIDES] = [8, 5, 3] as const;

interface Lock {
  readonly gap: number;
  readonly along: number;
  readonly up: number;
  /** How long, how thick at the root, and which way along the wall it lies. */
  readonly long: number;
  readonly thick: number;
  readonly aside: number;
  /** Where it is in its own flutter, and the kink there is in it. */
  readonly beat: number;
  readonly kink: number;
}

/**
 * Wool, in some of the gaps.
 *
 * It hangs, where nothing is coming through. Where something is it streams out
 * of the wall and shakes, as much as there is of that to hear.
 */
export class Wool {
  readonly geometry = new THREE.BufferGeometry();
  private readonly locks: Lock[] = [];
  private readonly at: Float32Array;
  private readonly normals: Float32Array;

  constructor(
    private readonly wall: DrystoneWall,
    private readonly onWall: OnTheWall,
  ) {
    const rng = new Rng('what the sheep left');
    const tones: number[] = [];
    wall.gaps.forEach(({ along, up, high, wide }, gap) => {
      if (along < EAR.from - 0.3 || along > EAR.to + 0.3 || up < 0.2) return;
      if (gap !== wall.whistler && !rng.chance(HAS_WOOL)) return;
      const [tone, much, height] = [rng.range(0.84, 1), rng.range(0.7, 1.15), rng.range(-0.3, 0.34) * high];
      for (let i = 0; i < LOCKS; i++) {
        this.locks.push({
          gap, along: along + rng.range(-0.6, 0.6) * wide, up: up + height + rng.range(-0.009, 0.009),
          long: rng.range(0.024, 0.062) * much, thick: rng.range(0.0026, 0.0052) * much, aside: rng.range(-0.75, 0.75), beat: rng.range(0, 6.28), kink: rng.range(0.35, 0.8),
        });
        // Clean where it has been out in the rain, and what it was on the sheep further in.
        const own = tone * rng.range(0.8, 1.06);
        for (let k = 0; k < PIECES; k++) {
          const clean = own * (0.62 + (0.42 * k) / (PIECES - 1));
          for (let v = 0; v < SIDES * 6; v++) tones.push(clean, clean * 0.965, clean * 0.88);
        }
      }
    });
    const count = this.locks.length * PIECES * SIDES * 6;
    this.at = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.5), 2));
    this.geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
    this.step(0, 0);
  }

  /** As it is after so many seconds in a wind of so many metres a second. `most` is as far as any of it may move, 0 to 1. */
  step(seconds: number, windMs: number, { covered = 0, gap = -1, most = 1 }: { covered?: number; gap?: number; most?: number } = {}): void {
    const { at, normals, wall, onWall } = this;
    let n = 0;
    for (const lock of this.locks) {
      const through = speaks(wall, lock.gap, windMs) * (lock.gap === gap ? 1 - covered : 1);
      // The one that whistles has it going like a reed.
      const quick = lock.gap === wall.whistler ? 41 : 17;
      let [x, y, out] = [lock.along, lock.up, -0.009];
      let last: Point[] | null = null;
      for (let k = 0; k <= PIECES; k++) {
        const t = k / PIECES;
        const shake = through * most * (0.12 + 0.34 * t) * (Math.sin(seconds * quick + lock.beat - k * 0.7) + 0.5 * Math.sin(seconds * quick * 0.37 + lock.beat * 2));
        // From straight down to straight out of the wall, and it is never quite either. And it is wool: it goes this way and that way as it goes.
        const crimp = lock.kink * Math.sin(k * 2.1 + lock.beat);
        const lift = 0.3 + 1.15 * through + shake + crimp * 0.6;
        const thick = lock.thick * (1 - 0.85 * t ** 1.5) * (k === 0 ? 0.7 : 1);
        const ring = Array.from({ length: SIDES }, (_, i): Point => {
          const round = (i / SIDES) * Math.PI * 2 + lock.beat + k * 0.4;
          return onWall(x + Math.cos(round) * thick, settled(x, y) + Math.sin(round) * thick * 0.8, out + Math.sin(round + 0.8) * thick);
        });
        if (last) {
          for (let i = 0; i < SIDES; i++) {
            const [a, b, c, d] = [last[i]!, last[(i + 1) % SIDES]!, ring[(i + 1) % SIDES]!, ring[i]!];
            const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const [vx, vy, vz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
            const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
            const size = Math.hypot(...normal) || 1;
            for (const corner of [a, b, c, a, c, d]) {
              at.set(corner, n);
              normals.set([normal[0]! / size, normal[1]! / size, normal[2]! / size], n);
              n += 3;
            }
          }
        }
        last = ring;
        const piece = lock.long / PIECES;
        const side = lock.aside + crimp + shake * 0.8;
        x += Math.sin(lift) * side * piece * 0.8;
        y -= Math.cos(lift) * piece;
        out += Math.sin(lift) * piece * (1 - 0.35 * Math.min(1, Math.abs(side)));
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('normal').needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

const PALE: Ink = [141, 132, 116];
const DARK: Ink = [88, 82, 74];
const STAIN: Ink = [61, 61, 52];
const QUARTZ: Ink = [168, 160, 144];
const CRACK: Ink = [44, 41, 38];
/** And in the wet along the top edge of one: down between, most of it, and the tips. */
const MOSS: readonly [Ink, Ink, Ink] = [[45, 56, 26], [78, 94, 40], [113, 128, 60]];
/** What grows on it, an inch in fifty years: the edge of it, the rest of it, and what is in the middle. */
const LICHENS: readonly (readonly [rim: Ink, inside: Ink, dots: Ink])[] = [
  [[176, 179, 164], [150, 156, 140], [96, 100, 90]],
  [[158, 166, 138], [134, 144, 116], [86, 94, 74]],
  [[168, 171, 158], [146, 149, 138], [104, 104, 96]],
  [[164, 140, 78], [140, 116, 62], [104, 84, 46]],
];

/** Gritstone: coarse, laid down in a river, wet on one side for two hundred years, and with something growing on it. */
export function paintGritstone(): Uint8Array {
  const rng = new Rng('gritstone');
  const [big, small, wander, wet, thick] = [blotches(rng, 38), blotches(rng, 9), blotches(rng, 23), blotches(rng, 52), blotches(rng, 15)];
  const crusts = Array.from({ length: 58 }, (_, i) => ({
    x: rng.range(0, GRIT_SHEET), y: rng.range(0, GRIT_SHEET), r: i < 12 ? rng.range(8, 15) : rng.range(2.2, 6),
    ink: LICHENS[i % 9 === 4 ? 3 : i % 3]!, ragged: blotches(rng.split(`crust-${i}`), 2.6), lobes: rng.range(0, 6),
  }));
  return paintSheet(GRIT_SHEET, (put) => {
    fillCell(put, { x: 0, y: 0, w: GRIT_SHEET, h: GRIT_SHEET }, (x, y) => {
      // It splits along the beds of it, and that is the way up it has been laid.
      const bed = 0.5 + 0.5 * Math.sin((y + wander(x, y) * 21) * 0.4) * thick(y * 2, x / 3);
      const ink = mix(PALE, DARK, Math.min(1, 0.5 * big(x, y) + 0.24 * small(x, y) + 0.3 * bed));
      return mix(ink, STAIN, Math.max(0, wet(x, y) - 0.6) * 1.5);
    }, () => 0.95 + rng.next() * 0.1);
    // Coarse enough to take the skin off a knuckle: a grain that stands up has a dark side to it.
    for (let i = 0; i < 1500; i++) {
      const [x, y] = [rng.int(0, GRIT_SHEET - 1), rng.int(0, GRIT_SHEET - 1)];
      const base = mix(PALE, DARK, 0.5 * big(x, y) + 0.4);
      if (i % 3 === 0) put(x, y, mix(base, QUARTZ, 0.5));
      put(x + 1, y + 1, mix(base, CRACK, 0.34));
    }
    // And here and there it has begun to come apart, along the beds of it. No more than that: from a hand's breadth away a black line is a worm.
    for (let i = 0; i < 40; i++) {
      let [x, y] = [rng.range(0, GRIT_SHEET), rng.range(0, GRIT_SHEET)];
      const [lean, long] = [rng.range(-0.3, 0.3), rng.range(8, 34)];
      for (let k = 0; k < long; k++) {
        if (rng.chance(0.86)) put(Math.round(x), Math.round(y), mix(DARK, CRACK, 0.1 + 0.3 * Math.sin((k / long) * Math.PI)));
        x += 1;
        y += lean + rng.range(-0.7, 0.7);
      }
    }
    for (const { x: cx, y: cy, r, ink: [rim, inside, dots], ragged, lobes } of crusts) {
      for (let dy = -r - 2; dy <= r + 2; dy++) for (let dx = -r - 2; dx <= r + 2; dx++) {
        const [x, y] = [Math.round(cx + dx), Math.round(cy + dy)];
        const round = Math.atan2(dy, dx);
        const off = Math.hypot(dx, dy) / r + (ragged(x, y) - 0.5) * 0.55 + 0.1 * Math.sin(round * 5 + lobes);
        if (off > 1) continue;
        const ink = off > 0.76 ? rim : ragged(y + 7, x) > 0.72 ? dots : inside;
        // Thin in the middle, where it has been longest and the stone is coming through.
        if (off < 0.5 && r > 7 && rng.chance(0.4)) continue;
        put(x, y, ink, 0.95 + rng.next() * 0.1);
      }
    }
    // It comes up over the edge of a stone out of the dark behind it, and hangs down the front as far as that stays wet.
    const [hang, tufts] = [blotches(rng, 17), blotches(rng, 3.2)];
    for (let y = MOSSY.y; y < GRIT_SHEET; y++) for (let x = 0; x < GRIT_SHEET; x++) {
      const down = y - MOSSY.y;
      const deep = Math.max(0, hang(x, 5) - 0.3) * 17 + (tufts(x * 2, 40) - 0.4) * 7;
      if (x < MOSSY.x && down > 2 + deep) continue;
      const edge = x < MOSSY.x ? clamp01((down - deep + 2) / 4) : 0;
      const much = tufts(x, y) + (rng.next() - 0.5) * 0.5 - edge * 0.4;
      put(x, y, MOSS[much > 0.68 ? 2 : much > 0.36 ? 1 : 0]);
    }
  });
}

let grit: THREE.DataTexture | null = null;
/** One tile and nothing else on it, so that it can be had smaller for somebody further off. Without that it is gravel from two metres away. */
export function gritstoneTexture(): THREE.DataTexture {
  if (!grit) {
    grit = sheetTexture(paintGritstone(), GRIT_SHEET);
    grit.minFilter = THREE.NearestMipmapNearestFilter;
    grit.generateMipmaps = true;
  }
  return grit;
}
