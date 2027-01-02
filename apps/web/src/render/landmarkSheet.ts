/**
 * What the named things at the campsites are painted with.
 *
 * One sheet for all twelve places, because a weathered board is a weathered
 * board. Wood runs down its cells, so it runs along whatever is made of it.
 * Signs are lettered with the game's own letters, a texel to the pixel.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { blitText } from './bitmapFont.js';
import { blotches, fillCell, layOut, mix, paintRidges, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import type { Cell } from './tubes.js';

export const LANDMARK_SHEET = 320;

export const CELLS = layOut(LANDMARK_SHEET, {
  charred: [64, 72], punk: [32, 32], plaster: [40, 60], plasterOff: [40, 60], board: [16, 64], boardOld: [16, 64], silver: [32, 64], bark: [32, 64], birch: [32, 64], boardNew: [14, 64], cedar: [16, 48], pole: [12, 48], sleeper: [16, 48], track: [48, 40],
  stripes: [8, 48], kelp: [16, 48], concrete: [48, 48], stone: [48, 48], drystone: [64, 48], brick: [48, 48], cobbles: [48, 48], bearDoor: [64, 44],
  gravel: [32, 32], ballast: [32, 32], wetRock: [32, 32], corrugated: [48, 32], rust: [32, 32], galvanised: [32, 32], olive: [32, 32], slabTop: [32, 32], peatFace: [64, 32], iron: [16, 32],
  sand: [32, 32], roof: [32, 32], polished: [48, 24], salt: [24, 24], greenPool: [24, 24], turf: [24, 24], char: [24, 24], duckweed: [24, 24], noWake: [32, 24],
  cacheLid: [40, 22], webbing: [16, 16], endGrain: [16, 16], endOld: [16, 16], card: [14, 18], glowHole: [16, 16], snow: [16, 16], soil: [16, 16], rope: [16, 8],
  plate: [16, 14], steadfast: [60, 24], halt: [100, 16], trailA: [74, 13], trailB: [74, 13], trailC: [74, 13], edgeLine: [48, 8], yellowLine: [32, 8], rail: [8, 32], can: [16, 12], pages: [12, 12],
  slickrock: [64, 64], bathRing: [64, 24], driedMud: [32, 32],
  reflector: [8, 8], sulphur: [16, 16], redGlass: [6, 6], greenGlass: [6, 6], green: [4, 4], white: [4, 4], black: [4, 4], yellow: [4, 4], orange: [4, 4], steel: [4, 4], brass: [4, 4],
});

const INK: Ink = [26, 24, 24];

/** The red sandstone at the mesa: its pale beds, most of it, its red ones, and where one dune has cut off another. */
const SLICKROCK: readonly [Ink, Ink, Ink, Ink] = [[190, 112, 72], [166, 88, 52], [136, 66, 40], [88, 46, 32]];

/** Long grain with cracks in it, and a knot or two. */
export function wood(put: Put, cell: Cell, rng: Rng, pale: Ink, dark: Ink, { cracks = 3, knots = 1, joins = 0 } = {}): void {
  const tone: number[] = [];
  let t = 0.5;
  for (let x = 0; x < cell.w; x++) tone.push((t = Math.max(0, Math.min(1, t + rng.range(-0.34, 0.34)))));
  const wander = blotches(rng, 11);
  const rounds = Array.from({ length: knots }, () => [rng.range(2, cell.w - 3), rng.range(5, cell.h - 6)] as const);
  fillCell(put, cell, (x, y) => {
    let k = 0.62 * tone[Math.max(0, Math.min(cell.w - 1, Math.round(x + (wander(x, y / 3) - 0.5) * 3)))]! + 0.38 * wander(x * 2.4, y / 2.2);
    for (const [kx, ky] of rounds) {
      const d = Math.hypot(x - kx, (y - ky) * 0.62);
      if (d < 1.1) k = 1;
      else if (d < 2.6) k = d % 1 < 0.5 ? 0.85 : 0.2;
    }
    return mix(pale, dark, k);
  }, () => 0.93 + rng.next() * 0.13);
  for (let i = 0; i < cracks; i++) {
    let x = 1 + Math.floor(rng.next() * (cell.w - 2));
    const from = Math.floor(rng.next() * cell.h * 0.7);
    const to = Math.min(cell.h, from + 8 + rng.next() * 26);
    for (let y = from; y < to; y++) {
      // It opens in the middle and closes at both ends. Black from end to end, it was a tile.
      const open = Math.min(1, 0.3 + Math.min(y - from, to - 1 - y) / 5);
      put(cell.x + x, cell.y + y, mix(mix(pale, dark, 0.8), INK, 0.62 * open));
      if (rng.chance(0.12)) x = Math.max(0, Math.min(cell.w - 1, x + (rng.chance(0.5) ? 1 : -1)));
    }
  }
  for (let i = 1; i <= joins; i++) for (let y = 0; y < cell.h; y++) put(cell.x + Math.round((i * cell.w) / (joins + 1)), cell.y + y, mix(dark, INK, 0.75));
}

/** Rings, off the middle, with a split across them. */
export function endGrain(put: Put, cell: Cell, rng: Rng, pale: Ink, dark: Ink): void {
  const [mx, my] = [cell.w * 0.46, cell.h * 0.54];
  fillCell(put, cell, (x, y) => {
    const d = Math.hypot(x - mx, y - my);
    const split = Math.abs(x - mx - (y - my) * 0.4) < 0.6 && y < my + 2;
    return split || d > cell.w * 0.49 ? mix(dark, INK, 0.5) : mix(pale, dark, d % 2.4 < 1 ? 0.75 : 0.2);
  }, () => 0.92 + rng.next() * 0.14);
}

/** Rock: grain, a few cracks, and what has grown on it. */
export function rock(put: Put, cell: Cell, rng: Rng, face: Ink, dark: Ink, lichen: Ink, grown = 0.72): void {
  const [big, small, patch] = [blotches(rng, 12), blotches(rng, 3.4), blotches(rng, 6)];
  fillCell(put, cell, (x, y) => {
    const base = mix(face, dark, 0.55 * big(x, y) + 0.4 * small(x, y));
    return patch(x + 40, y) > grown ? mix(base, lichen, 0.62) : base;
  }, () => 0.88 + rng.next() * 0.22);
  for (let i = 0; i < 3; i++) {
    let x = rng.next() * cell.w;
    const lean = rng.range(-0.8, 0.8);
    for (let y = 0; y < cell.h; y++) {
      const was = Math.round(x);
      x += lean + rng.range(-0.7, 0.7);
      if (!rng.chance(0.86)) continue;
      // All the way from where it was: dots that only touch at their corners are a row of stitches.
      const now = Math.round(x);
      for (let on = Math.min(was, now); on <= Math.max(was, now); on++) put(cell.x + (((on % cell.w) + cell.w) % cell.w), cell.y + y, mix(dark, INK, on === now ? 0.45 : 0.25));
    }
  }
}

/**
 * What is left of wood that has burned and gone out: in ridges, as it grew, each
 * cracked across into plates, and here and there a plate that shines. Its two
 * sides are both the bottom of a crack, so that it goes on from one to the next.
 */
function charcoal(put: Put, cell: Cell, rng: Rng): void {
  const [brown, grey, wander, deep] = [blotches(rng, 17), blotches(rng, 9), blotches(rng, 10), blotches(rng, 4)];
  const crack: Ink = [25, 22, 21];
  fillCell(put, cell, () => crack, () => 0.9 + rng.next() * 0.2);
  for (let x = 1; x < cell.w - 1; ) {
    const wide = Math.min(cell.w - 1 - x, Math.round(rng.range(3, 6.4)));
    for (let y = -rng.int(0, 5); y < cell.h; ) {
      const high = rng.int(3, 11);
      const tone = rng.range(0.82, 1.2) * (rng.chance(0.12) ? 1.34 : 1);
      // Not every crack goes all the way through.
      const whole = rng.chance(0.3);
      for (let j = 0; j < high; j++) {
        for (let i = 0; i < wide - 1; i++) {
          const [px, py] = [Math.max(1, Math.min(cell.w - 2, x + i + Math.round((wander(x * 2, y + j) - 0.5) * 2.4))), y + j];
          if (py < 0 || py >= cell.h || (j === high - 1 && !whole && deep(px, py) > 0.3)) continue;
          const own = mix(mix([56, 51, 50], [92, 62, 48], Math.max(0, brown(px, py) - 0.66) * 1.7), [92, 88, 86], Math.max(0, grey(px, py) - 0.68) * 1.1);
          // Rounded off, so it is paler along one side of it and the top.
          put(cell.x + px, cell.y + py, own, tone * (i === 0 ? 1.22 : i === wide - 2 && wide > 3 ? 0.76 : 1) * (j === 0 ? 1.12 : 1) * (0.92 + rng.next() * 0.16));
        }
      }
      y += high;
    }
    x += wide;
  }
}

/** How many dots down its cell the beds of it go before they come round again. They go round twice on it, so that any piece as deep as that can begin wherever in them it has to. */
export const BEDS = 32;

/**
 * Sandstone that was dunes, one blown in across another. Thin beds, redder and
 * paler, all leaning one way, until whatever came over next has cut them off and
 * the ones on top of that lean some other way. It comes round again at its sides.
 *
 * With nothing going across its beds it was a plank. So it is cracked down
 * through each set of them, never through two in the same place, and the wind
 * has got a hole or two started in it.
 */
function beds(put: Put, cell: Cell, rng: Rng, [pale, face, red, dark]: readonly [Ink, Ink, Ink, Ink]): void {
  // Each set of them: how deep it is, how far over its beds have gone by the other side of the cell, how red, and where it is cracked and which way that leans.
  const sets = [
    { deep: 14, over: 12, redder: 0.05, cracks: [[13, 0.5]] },
    { deep: 6, over: -4, redder: 0.55, cracks: [[46, -0.7]] },
    { deep: 12, over: 16, redder: 0.2, cracks: [[30, -0.4], [57, 0.3]] },
  ] as const;
  const [a, b] = [rng.range(0, 6), rng.range(0, 6)];
  const [fine, worn] = [blotches(rng, 5), blotches(rng, 9)];
  const thick = [1.5, 0.35, 0.1, 0.7] as const;
  const wide = (x: number): number => ((((x + 32) % cell.w) + cell.w) % cell.w) - 32;
  fillCell(put, cell, (x, y) => {
    const round = (x / cell.w) * Math.PI * 2;
    let down = (((y + 1.5 * Math.sin(round + a) + 0.7 * Math.sin(2 * round + b)) % BEDS) + BEDS) % BEDS;
    for (const { deep, over, redder, cracks } of sets) {
      if (down >= deep) {
        down -= deep;
        continue;
      }
      // One in four of them is a red one.
      const how = thick[Math.floor((((down * 0.9 + (over * x) / cell.w) % 4) + 4) % 4)]!;
      const own = how > 1 ? mix(face, red, 0.95) : mix(pale, face, how);
      const as = mix(mix(own, face, 0.1 + 0.4 * fine(x, y)), red, redder * 0.55 + 0.3 * Math.max(0, worn(x, y) - 0.45));
      // Where one of them ends it has gone back a little, under the edge of the next.
      if (down < 1) return mix(dark, as, 0.3 + 0.5 * worn(y, x));
      if (down < 2) return mix(as, pale, 0.5);
      for (const [at, lean] of cracks) {
        const off = wide(x - at - lean * down - 0.7 * Math.sin(down * 0.8 + at));
        if (Math.abs(off) < 0.5) return mix(dark, as, 0.15 + 0.5 * fine(y, x));
        if (off >= 0.5 && off < 1.5) return mix(as, pale, 0.5);
      }
      return as;
    }
    return face;
  }, () => 0.93 + rng.next() * 0.14);
  // Each of its holes twice, once in each half of the cell.
  for (let i = 0; i < 6; i++) {
    const [x, y] = [rng.int(1, cell.w - 3), rng.int(1, BEDS - 3)];
    for (const half of [0, BEDS]) {
      put(cell.x + x, cell.y + y + half, mix(dark, face, 0.15));
      if (i % 2) put(cell.x + x + 1, cell.y + y + half, mix(dark, face, 0.3));
      put(cell.x + x, cell.y + y + half + 1, mix(pale, face, 0.3));
    }
  }
}

/**
 * The wall of a hole that water stands in and dries out of again, from the lip of
 * it down: bare, and then the white that is left where the top of it has been,
 * and under that what grows in it, which is black, and has run.
 */
function highMarks(put: Put, cell: Cell, rng: Rng, face: Ink): void {
  const [white, black, silt]: readonly [Ink, Ink, Ink] = [[208, 180, 152], [52, 44, 40], [120, 88, 66]];
  const turn = Array.from({ length: 4 }, () => rng.range(0, 6));
  const wave = (x: number, at: number): number => 0.6 * Math.sin((x / cell.w) * Math.PI * 4 + turn[at]!) + 0.4 * Math.sin((x / cell.w) * Math.PI * 10 + turn[at + 1]!);
  const ran = Array.from({ length: cell.w }, () => rng.range(0, 1) ** 2 * 7);
  const gaps = blotches(rng, 4);
  fillCell(put, cell, (x, y) => {
    const mark = 4.6 + 0.9 * wave(x, 0);
    const foot = 15 + 1.6 * wave(x, 2) + ran[x]! * 0.5;
    if (y < mark) return mix(face, white, y > mark - 1.7 && gaps(x, y) > 0.42 ? 0.8 : 0.1);
    if (y < foot) return mix(black, face, y < mark + 1.4 ? 0.42 : 0.1 + 0.2 * gaps(x + 9, y));
    return mix(silt, black, Math.max(0, 0.55 - (y - foot) * 0.14));
  }, () => 0.9 + rng.next() * 0.18);
}

/** What is at the bottom of it when it is dry: in plates, with their edges curling up. */
function plates(put: Put, cell: Cell, rng: Rng, face: Ink, edge: Ink, crack: Ink): void {
  const many = 4;
  const each = cell.w / many;
  const middles = Array.from({ length: (many + 2) ** 2 }, (_, i) => [((i % (many + 2)) - 0.5 + rng.range(-0.34, 0.34)) * each, (Math.floor(i / (many + 2)) - 0.5 + rng.range(-0.34, 0.34)) * each, rng.range(0.86, 1.1)] as const);
  fillCell(put, cell, (x, y) => {
    let [near, next, tone] = [Infinity, Infinity, 1];
    for (const [mx, my, own] of middles) {
      const off = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
      if (off < near) [near, next, tone] = [off, near, own];
      else if (off < next) next = off;
    }
    const gap = next - near;
    const ink = gap < 0.95 ? crack : gap < 2.2 ? edge : face;
    return [ink[0] * tone, ink[1] * tone, ink[2] * tone];
  }, () => 0.94 + rng.next() * 0.12);
}

/** Bricks in rows, each its own tone, lit along the top. */
function courses(put: Put, cell: Cell, rng: Rng, face: Ink, dark: Ink, gap: Ink, { high, wide }: { high: readonly [number, number]; wide: readonly [number, number] }): void {
  fillCell(put, cell, () => gap, () => 0.85 + rng.next() * 0.3);
  let row = 0;
  for (let y = 0; y < cell.h; row++) {
    const h = Math.min(cell.h - y, Math.round(rng.range(...high)));
    for (let x = row % 2 ? -wide[0] / 2 : 0; x < cell.w; ) {
      const w = Math.round(rng.range(...wide));
      const tone = rng.range(0.74, 1.16);
      const own = mix(face, dark, rng.next() * 0.7);
      for (let j = 0; j < h - 1; j++) {
        for (let i = 0; i < w - 1; i++) {
          const at = x + i;
          if (at < 0 || at >= cell.w) continue;
          put(cell.x + at, cell.y + y + j, own, tone * (j === 0 ? 1.18 : j === h - 2 ? 0.74 : 1) * (0.92 + rng.next() * 0.16));
        }
      }
      x += w;
    }
    y += h;
  }
}

/** How much of a wall there is on its cell: dots to the metre along it and up it, and how far of that is in the ground. */
export const DRYSTONE = { along: 46, up: 40, footM: 0.12 } as const;
/** How high each course is, in dots from the top, and how long the stones are at the top of it and at the foot. */
const LAID_IN = [2, 4, 4, 5, 5, 8, 6, 9, 5] as const;
const LONG = [[7, 17], [13, 29]] as const;

/**
 * Stones laid dry: thin ones at the top and the biggest of them at the foot,
 * where whoever laid it did not have to lift them.
 *
 * It is a wall as `layWall` lays it, because from near enough one is in front
 * of the other. It comes round again at its own edges, with no two courses
 * joined in the same place, or there would be a crack from top to bottom of it
 * every metre and a half.
 */
function drystone(put: Put, cell: Cell, rng: Rng): void {
  const [face, dark, gap, damp, moss]: readonly [Ink, Ink, Ink, Ink, Ink] = [[170, 163, 149], [112, 105, 97], [44, 41, 39], [72, 67, 60], [86, 96, 52]];
  const lichens: readonly Ink[] = [[178, 180, 166], [160, 166, 142], [168, 142, 86]];
  const [big, small] = [blotches(rng, 13), blotches(rng, 3.5)];
  // Nobody had a level: a course goes up and down by a dot, and the ones on top of it by more.
  let course = 0;
  const dot = (x: number, y: number, ink: Ink, tone = 1): void => {
    const on = ((x % cell.w) + cell.w) % cell.w;
    const down = y - Math.round(0.9 * Math.sin((on / cell.w) * Math.PI * 2 + 0.6) * (1 - course / LAID_IN.length));
    if (down >= 0 && down < cell.h) put(cell.x + on, cell.y + down, ink, tone);
  };
  fillCell(put, cell, () => gap, () => 0.8 + rng.next() * 0.3);
  const stone = (x: number, y: number, w: number, h: number): void => {
    const [tone, warm] = [rng.range(0.76, 1.14), rng.range(-0.05, 0.06)];
    const knocked = [rng.chance(0.6), rng.chance(0.6), rng.chance(0.3), rng.chance(0.3)];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (h > 2 && (j === 0 ? (i === 0 && knocked[0]) || (i === w - 1 && knocked[1]) : j === h - 1 && ((i === 0 && knocked[2]) || (i === w - 1 && knocked[3])))) continue;
      const [r, g, b] = mix(face, dark, Math.min(1, 0.55 * big(x + i, y * 1.4 + j) + 0.45 * small(x + i, (y + j) * 1.6)));
      // Lit along the top of it, and dark underneath.
      const lit = h < 3 ? 1.04 : j === 0 ? 1.14 : j === h - 1 ? 0.76 : i === 0 ? 0.92 : 1;
      dot(x + i, y + j, [r * (1 + warm), g, b * (1 - warm)], tone * lit * (0.95 + rng.next() * 0.1));
    }
    // What is in the crack under it: the damp, and here and there something that lives on that.
    const green = rng.chance(0.2) ? [rng.int(0, Math.max(0, w - 4)), rng.int(3, 7)] as const : null;
    for (let i = 0; i < w; i++) {
      const grown = green !== null && i >= green[0] && i < green[0] + green[1];
      if (grown || rng.chance(0.4)) dot(x + i, y + h, grown ? moss : damp, 0.85 + rng.next() * 0.3);
      if (grown && h > 2 && rng.chance(0.5)) dot(x + i, y + h - 1, moss, 0.8 + rng.next() * 0.2);
    }
  };
  let y = 0;
  let under: readonly number[] = [];
  for (const high of LAID_IN) {
    const t = course / (LAID_IN.length - 1);
    const wide = (): number => Math.round(rng.range(LONG[0][0] + (LONG[1][0] - LONG[0][0]) * t, LONG[0][1] + (LONG[1][1] - LONG[0][1]) * t));
    const lengths: number[] = [];
    for (let left: number = cell.w; left > 0; ) {
      const w = wide();
      lengths.push(left - w < LONG[0][0] ? left : w);
      left -= lengths.at(-1)!;
    }
    // One on two and two on one.
    const joints = (from: number): number[] => lengths.map((_, i) => (from + lengths.slice(0, i).reduce((sum, w) => sum + w, 0)) % cell.w);
    const over = (from: number): number => joints(from).filter((x) => under.some((other) => Math.min(Math.abs(x - other), cell.w - Math.abs(x - other)) < 3)).length;
    const from = Array.from({ length: 12 }, () => rng.int(0, cell.w - 1)).reduce((best, x) => (over(x) < over(best) ? x : best));
    under = joints(from);
    for (const [i, w] of lengths.entries()) {
      const x = under[i]!;
      if (high >= 5 && rng.chance(0.4)) {
        const low = rng.int(2, high - 3);
        stone(x, y, w - 1, high - low - 1);
        stone(x, y + high - low, w - 1, low - 1);
      } else stone(x, y, w - 1, high - 1);
    }
    y += high;
    course++;
  }
  for (let i = 0; i < cell.w / 4; i++) {
    const [cx, cy, r, ink] = [rng.range(0, cell.w), rng.range(3, cell.h - 6), rng.range(0.7, 2.3), lichens[i % 7 === 3 ? 2 : i % 2]!];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.hypot(dx, dy) < r * (0.7 + 0.5 * rng.next())) dot(Math.round(cx + dx), Math.round(cy + dy), ink, 0.86 + rng.next() * 0.14);
    }
  }
}

/** Rounded stones lying on one another, on `bed`. */
export function pebbles(put: Put, cell: Cell, rng: Rng, tones: readonly Ink[], bed: Ink, from: number, to: number): void {
  fillCell(put, cell, () => bed, () => 0.7 + rng.next() * 0.4);
  for (let i = 0; i < (cell.w * cell.h) / ((from + to) ** 2 * 0.42); i++) {
    const [cx, cy, r] = [rng.next() * cell.w, rng.next() * cell.h, rng.range(from, to)];
    const ink = tones[Math.floor(rng.next() * tones.length)]!;
    const tone = rng.range(0.8, 1.12);
    for (let y = -Math.ceil(r); y <= r; y++) {
      for (let x = -Math.ceil(r * 1.3); x <= r * 1.3; x++) {
        const d = Math.hypot(x / 1.3, y) / r;
        if (d > 1) continue;
        const [px, py] = [Math.floor(cx + x + cell.w) % cell.w, Math.floor(cy + y + cell.h) % cell.h];
        put(cell.x + px, cell.y + py, ink, tone * (d > 0.74 ? 0.6 : 1.04 - (y / r) * 0.24));
      }
    }
  }
}

/** Painted or bare sheet metal, going to rust from the bottom and wherever it is scratched. */
export function metal(put: Put, cell: Cell, rng: Rng, face: Ink, { ribs = 0, rust = 0.35, runs = 4 } = {}): void {
  const [spangle, spots] = [blotches(rng, 3), blotches(rng, 5)];
  const bottom = Array.from({ length: cell.w }, () => rng.range(0.05, 0.42));
  const RUST: Ink = [122, 66, 36];
  const DEEP: Ink = [66, 36, 26];
  fillCell(put, cell, (x, y) => {
    const up = (cell.h - y) / cell.h;
    const rib = ribs > 0 ? 0.82 + 0.3 * Math.sin((x / ribs) * Math.PI * 2) : 1;
    const own = mix(face, [face[0] * 0.8, face[1] * 0.8, face[2] * 0.8], spangle(x, y));
    const eaten = spots(x, y) + (up < bottom[x]! ? 0.45 : 0) > 1 - rust * 0.8;
    const ink = eaten ? mix(RUST, DEEP, spots(y, x)) : own;
    return [ink[0] * rib, ink[1] * rib, ink[2] * rib];
  }, () => 0.93 + rng.next() * 0.14);
  for (let i = 0; i < runs; i++) {
    const x = Math.floor(rng.next() * cell.w);
    const from = Math.floor(rng.next() * cell.h * 0.6);
    const long = 4 + rng.next() * cell.h * 0.5;
    for (let y = from; y < Math.min(cell.h, from + long); y++) put(cell.x + x, cell.y + y, mix(RUST, face, (y - from) / long));
  }
}

/** A board with something written on it. */
export function sign(put: Put, cell: Cell, rng: Rng, ground: Ink, ink: Ink, words: readonly (readonly [text: string, x: number, y: number])[], worn = 0.06): void {
  const dirt = blotches(rng, 7);
  fillCell(put, cell, (x, y) => mix(ground, [ground[0] * 0.66, ground[1] * 0.64, ground[2] * 0.6], dirt(x, y) * 0.7), () => 0.95 + rng.next() * 0.1);
  for (const [text, x, y] of words) {
    blitText((px, py) => {
      // Where it is worn there is some of it left.
      put(cell.x + px, cell.y + py, rng.chance(worn) ? mix(ink, ground, 0.55) : ink, 0.92 + rng.next() * 0.16);
    }, x, y, text);
  }
}

const flat = (put: Put, cell: Cell, ink: Ink): void => fillCell(put, cell, () => ink);

export function paintLandmarks(): { readonly paint: Uint8Array; readonly glow: Uint8Array } {
  const C = CELLS;
  const paint = paintSheet(LANDMARK_SHEET, (put) => {
    const rng = new Rng(0x1a4d);
    const own = (name: string): Rng => rng.split(name);

    wood(put, C.board, own('board'), [150, 138, 122], [92, 82, 72]);
    wood(put, C.boardOld, own('board-old'), [118, 108, 96], [66, 58, 52], { cracks: 6, knots: 2 });
    wood(put, C.silver, own('silver'), [176, 172, 164], [112, 108, 104], { cracks: 10, knots: 2 });
    wood(put, C.cedar, own('cedar'), [142, 92, 62], [88, 54, 40], { cracks: 2, joins: 0 });
    wood(put, C.pole, own('pole'), [172, 146, 108], [122, 98, 70], { cracks: 2, knots: 2 });
    paintRidges(put, C.bark, own('bark'), 5);
    endGrain(put, C.endGrain, own('end'), [172, 146, 108], [118, 90, 62]);
    endGrain(put, C.endOld, own('end-old'), [140, 132, 122], [82, 74, 66]);

    // White, with the long black mouths a birch has.
    const birch = own('birch');
    const peel = blotches(birch, 8);
    fillCell(put, C.birch, (x, y) => mix([206, 200, 188], [168, 152, 136], peel(x, y) * 0.8), () => 0.94 + birch.next() * 0.1);
    for (let i = 0; i < 26; i++) {
      const [x, y, w] = [Math.floor(birch.next() * 32), Math.floor(birch.next() * 63), 2 + Math.floor(birch.next() * 8)];
      for (let k = 0; k < w; k++) {
        put(C.birch.x + ((x + k) % 32), C.birch.y + y, INK, 1.4);
        if (w > 6 && k > 1 && k < w - 2) put(C.birch.x + ((x + k) % 32), C.birch.y + y + 1, INK, 1.7);
      }
    }

    rock(put, C.stone, own('stone'), [158, 154, 148], [104, 102, 100], [150, 152, 122]);
    rock(put, C.slabTop, own('slab'), [168, 162, 152], [122, 118, 112], [176, 172, 136], 0.6);
    beds(put, C.slickrock, own('slickrock'), SLICKROCK);
    highMarks(put, C.bathRing, own('bath ring'), SLICKROCK[1]);
    plates(put, C.driedMud, own('dried mud'), [168, 122, 92], [200, 156, 120], [70, 48, 38]);
    // What the sea is over twice a day: black, cracked, and
    // paler where the barnacles are.
    const wet = own('wet-rock');
    const [lumps, pits, crowd] = [blotches(wet, 9), blotches(wet, 3), blotches(wet, 7)];
    fillCell(put, C.wetRock, (x, y) => {
      const base = mix([70, 74, 80], [30, 33, 38], 0.6 * lumps(x, y) + 0.4 * pits(x, y));
      return mix(base, [104, 101, 92], Math.max(0, crowd(x + 40, y + 9) - 0.6) * 1.7);
    }, () => 0.8 + wet.next() * 0.34);
    for (let i = 0; i < 4; i++) {
      let [x, y] = [wet.next() * 32, wet.next() * 22];
      for (let k = 0; k < 9 + wet.next() * 9; k++) {
        put(C.wetRock.x + (((Math.round(x) % 32) + 32) % 32), C.wetRock.y + (Math.round(y) % 32), [20, 22, 26]);
        x += wet.range(-1.2, 1.2);
        y += wet.range(0.2, 1);
      }
    }
    // Rough stone, and in the middle of it what a great many shoulders have been
    // rubbed on. It gives out a texel at a time.
    rock(put, C.polished, own('polished'), [158, 154, 148], [104, 102, 100], [150, 152, 122]);
    const rubbed = own('rubbed');
    const ragged = blotches(rubbed, 6);
    for (let y = 0; y < C.polished.h; y++) {
      for (let x = 0; x < C.polished.w; x++) {
        const [u, up] = [((x + 0.5) / C.polished.w) * 2 - 1, 1 - (y + 0.5) / C.polished.h];
        const deep = 1 - Math.hypot(u * 1.2, Math.max(0, up - 0.24) / 0.44) + (ragged(x, y) - 0.5) * 0.6;
        if (deep > rubbed.next() * 0.34) put(C.polished.x + x, C.polished.y + y, mix([192, 184, 176], [170, 162, 154], ragged(y + 9, x)), 0.96 + rubbed.next() * 0.08);
      }
    }
    // Crust, and what has blown into the cracks of it.
    rock(put, C.salt, own('salt'), [184, 176, 172], [142, 132, 130], [198, 190, 184], 0.6);
    drystone(put, C.drystone, own('drystone'));
    courses(put, C.brick, own('brick'), [138, 74, 56], [98, 54, 46], [112, 104, 94], { high: [6, 6], wide: [12, 12] });
    // Whitewash, on plaster, on bricks: brown with damp at the foot of it, black
    // where there has been a fire, and here and there off altogether.
    courses(put, C.plasterOff, own('plaster-bricks'), [138, 74, 56], [98, 54, 46], [112, 104, 94], { high: [3, 3], wide: [8, 8] });
    for (const [cell, off] of [[C.plaster, 0], [C.plasterOff, 1]] as const) {
      const lime = own(`plaster-${off}`);
      const [fell, stained, soot] = [blotches(lime, 12), blotches(lime, 8), blotches(lime, 15)];
      // Off in one place, and whole as far as the seams of it, so that no hole stops at a straight line.
      const gone = (x: number, y: number): boolean => off > 0 && Math.hypot((x - 17) / 17, (y - 35) / 21) + (fell(x, y) - 0.5) * 1.5 < 0.72;
      for (let y = 0; y < cell.h; y++) {
        for (let x = 0; x < cell.w; x++) {
          // What is left stands out from what is under it, and has a shadow there.
          if (gone(x, y)) {
            if (!gone(x, y - 1)) put(cell.x + x, cell.y + y, [58, 40, 34]);
            continue;
          }
          const up = 1 - y / cell.h;
          const clean = mix([204, 196, 180], [164, 152, 132], stained(x, y));
          const damp = mix(clean, [112, 98, 78], Math.max(0, Math.min(1, 1 - up * 3.2 + (stained(y, x) - 0.5) * 0.5)) * 0.9);
          put(cell.x + x, cell.y + y, mix(damp, [74, 66, 60], Math.max(0, up - 0.5) * 1.1 * soot(x, y)), (gone(x, y + 1) ? 1.16 : 1) * (0.94 + lime.next() * 0.1));
        }
      }
    }
    charcoal(put, C.charred, own('charred'));
    // What has come down off it, and what flew off whatever has been split in there.
    const dust = own('punk');
    const [clods, fine] = [blotches(dust, 7), blotches(dust, 2.6)];
    fillCell(put, C.punk, (x, y) => mix(mix([112, 80, 58], [76, 52, 40], clods(x, y)), [44, 37, 34], Math.max(0, fine(x, y) - 0.6) * 2), () => 0.9 + dust.next() * 0.2);
    for (let i = 0; i < 9; i++) {
      const [x, y] = [Math.floor(dust.range(1, 30)), Math.floor(dust.range(1, 30))];
      const [across, down] = ([[1, 0], [0, 1], [1, 1], [1, -1]] as const)[i % 4]!;
      put(C.punk.x + x, C.punk.y + y, [150, 118, 86], 0.8 + dust.next() * 0.2);
      put(C.punk.x + x + across, C.punk.y + y + down, [124, 94, 70], 0.84 + dust.next() * 0.2);
    }
    rock(put, C.concrete, own('concrete'), [164, 160, 150], [134, 130, 122], [118, 116, 100], 0.78);
    for (let y = 0; y < 48; y += 24) for (let x = 0; x < 48; x++) put(C.concrete.x + x, C.concrete.y + y, [92, 90, 84]);
    const line = own('line');
    fillCell(put, C.edgeLine, (_x, y) => mix([158, 154, 144], [104, 100, 92], y / 8), () => 0.9 + line.next() * 0.16);
    pebbles(put, C.cobbles, own('cobbles'), [[150, 146, 140], [128, 118, 108], [168, 160, 148], [118, 120, 122]], [70, 66, 60], 2, 4.4);
    pebbles(put, C.gravel, own('gravel'), [[196, 192, 184], [184, 180, 172], [174, 168, 160]], [160, 155, 146], 1.4, 2.4);
    // Ballast that has had the rust of a hundred years washed into it, and a
    // length of the line as it is from far enough off: two sleepers, end on.
    const stones: readonly Ink[] = [[134, 122, 110], [112, 100, 92], [150, 138, 122], [98, 84, 74]];
    pebbles(put, C.ballast, own('ballast'), stones, [78, 66, 58], 1.2, 2.2);
    pebbles(put, C.track, own('track'), stones, [78, 66, 58], 1.2, 2.2);
    wood(put, C.sleeper, own('sleeper'), [96, 82, 70], [54, 46, 42], { cracks: 5, knots: 0 });
    for (const y of [7, 27]) fillCell(put, { x: C.track.x, y: C.track.y + y, w: 48, h: 6 }, (x, k) => (k === 5 ? [40, 34, 32] : mix([92, 78, 68], [60, 50, 46], ((x * 7) % 5) / 5)), () => 0.9 + line.next() * 0.2);
    fillCell(put, C.rail, (x) => (x > 2 && x < 5 ? [156, 138, 122] : [104, 62, 42]), () => 0.88 + line.next() * 0.2);
    fillCell(put, C.yellowLine, () => (line.chance(0.16) ? [150, 146, 136] : [200, 162, 54]), () => 0.9 + line.next() * 0.16);
    const sand = own('sand');
    const ripple = blotches(sand, 9);
    fillCell(put, C.sand, (x, y) => mix([190, 180, 164], [160, 150, 136], 0.5 + 0.5 * Math.sin((y + ripple(x, y) * 9) * 1.05)), () => 0.94 + sand.next() * 0.12);
    fillCell(put, C.snow, () => [226, 232, 240], () => 0.94 + sand.next() * 0.08);

    metal(put, C.rust, own('rust'), [116, 70, 46], { rust: 0.9 });
    metal(put, C.galvanised, own('galvanised'), [150, 154, 156], { rust: 0.24 });
    metal(put, C.corrugated, own('corrugated'), [148, 152, 154], { ribs: 6, rust: 0.4, runs: 7 });
    metal(put, C.roof, own('roof'), [116, 104, 98], { ribs: 5, rust: 0.66, runs: 6 });
    metal(put, C.olive, own('olive'), [88, 92, 62], { rust: 0.16, runs: 1 });
    metal(put, C.iron, own('iron'), [70, 72, 74], { ribs: 5, rust: 0.3, runs: 2 });

    // "Olive drab, dented on the top left, latch worn to bare metal."
    const door = own('door');
    metal(put, C.bearDoor, door, [94, 98, 66], { rust: 0.14, runs: 3 });
    fillCell(put, { x: C.bearDoor.x + 7, y: C.bearDoor.y + 5, w: 15, h: 11 }, (x, y) => {
      const d = Math.hypot((x - 7) / 8, (y - 5) / 6);
      return d > 1 ? [92, 96, 65] : y < 5 ? mix([44, 46, 34], [92, 96, 65], d) : mix([142, 146, 108], [92, 96, 65], d);
    }, () => 0.94 + door.next() * 0.12);
    const edge = (x: number, y: number, k = 1): void => put(C.bearDoor.x + x, C.bearDoor.y + y, [48, 50, 38], k);
    for (let y = 2; y < 42; y++) for (const x of [2, 31, 32, 61]) edge(x, y, x === 32 ? 0.6 : 1);
    for (let x = 2; x < 62; x++) for (const y of [2, 41]) edge(x, y);
    for (const y of [8, 34]) for (const x of [3, 4, 59, 60]) for (let k = 0; k < 4; k++) edge(x, y + k, 0.8);
    fillCell(put, { x: C.bearDoor.x + 27, y: C.bearDoor.y + 19, w: 10, h: 7 }, (_x, y) => (y === 0 ? [204, 206, 204] : y === 6 ? [84, 84, 80] : [160, 162, 160]), () => 0.9 + door.next() * 0.2);
    fillCell(put, { x: C.bearDoor.x + 43, y: C.bearDoor.y + 9, w: 11, h: 8 }, (x, y) => (x === 0 || y === 0 || x === 10 || y === 7 ? INK : [206, 172, 62]));
    for (const [x, y] of [[46, 13], [47, 12], [48, 12], [49, 12], [50, 13], [46, 14], [48, 14], [50, 14], [47, 13], [48, 13], [49, 13]] as const) put(C.bearDoor.x + x, C.bearDoor.y + y, INK);

    // Peat, cut with a spade, so the marks go down it.
    const peat = own('peat');
    const cuts = Array.from({ length: 64 }, (_, x) => (x % 9 === 0 ? 0.5 : 0.86 + peat.next() * 0.28));
    const seams = blotches(peat, 6);
    fillCell(put, C.peatFace, (x, y) => (y < 4 ? [92, 90, 52] : mix([78, 56, 42], [44, 32, 28], seams(x / 2, y * 1.6))), () => 0.88 + peat.next() * 0.2);
    for (let y = 5; y < 32; y++) for (let x = 0; x < 64; x++) if (cuts[x]! < 0.6) put(C.peatFace.x + x, C.peatFace.y + y, [34, 25, 23]);
    const turf = blotches(peat, 3);
    fillCell(put, C.turf, (x, y) => mix([98, 100, 56], [62, 70, 40], turf(x, y)), () => 0.84 + peat.next() * 0.3);
    fillCell(put, C.soil, () => [58, 44, 36], () => 0.8 + peat.next() * 0.4);

    const kelp = own('kelp');
    fillCell(put, C.kelp, (x, y) => mix([92, 78, 36], [48, 42, 24], Math.abs(x - 7.5) / 8 + (y % 7 === 0 ? 0.25 : 0)), () => 0.8 + kelp.next() * 0.4);
    fillCell(put, C.rope, (x, y) => ((x + y) % 4 < 2 ? [170, 148, 108] : [118, 98, 70]), () => 0.92 + kelp.next() * 0.16);
    fillCell(put, C.duckweed, (x, y) => (kelp.chance(0.86) ? mix([112, 136, 52], [74, 104, 42], turf(x + 9, y)) : [24, 34, 26]), () => 0.86 + kelp.next() * 0.28);
    fillCell(put, C.char, () => (kelp.chance(0.16) ? [128, 124, 120] : [40, 38, 38]), () => 0.7 + kelp.next() * 0.6);
    const burnt = blotches(own('burnt'), 4);
    fillCell(put, C.sulphur, (x, y) => mix([190, 176, 84], [156, 148, 132], burnt(x, y)), () => 0.86 + kelp.next() * 0.24);

    // Folding chairs with plastic webbing, from a garage sale.
    fillCell(put, C.webbing, (x, y) => {
      if (x % 5 === 4 && y % 5 === 4) return INK;
      return (x % 5 === 4 ? Math.floor(y / 5) : Math.floor(x / 5)) % 2 === 0 ? [72, 118, 96] : [196, 192, 176];
    }, () => 0.9 + kelp.next() * 0.16);
    metal(put, C.can, own('can'), [146, 52, 44], { rust: 0.6, runs: 3 });
    fillCell(put, C.pages, (x, y) => (y % 3 === 1 && x > 1 && x < 10 && kelp.chance(0.8) ? [92, 96, 128] : [208, 200, 178]));

    sign(put, C.plate, own('plate'), [112, 88, 62], [226, 214, 178], [['11', 3, 3]], 0.04);
    // The ink has gone violet, the way a laminated card's does.
    // What is on the tail of the mill. The sun has had most of the red of it.
    metal(put, C.steadfast, own('steadfast'), [178, 176, 166], { rust: 0.3, runs: 3 });
    const faded = own('steadfast letters');
    blitText((x, y) => {
      if (!faded.chance(0.1)) put(C.steadfast.x + x, C.steadfast.y + y, [150, 58, 48], 0.86 + faded.next() * 0.24);
    }, 4, 8, 'STEADFAST');
    sign(put, C.card, own('card'), [214, 210, 208], [124, 92, 168], [], 0);
    for (let y = 3; y < 15; y += 2) for (let x = 2; x < (y === 13 ? 7 : 12); x++) if (rng.chance(0.82)) put(C.card.x + x, C.card.y + y, [134, 104, 176]);
    // "Matched the lettering carefully and got the spacing slightly wrong."
    sign(put, C.halt, own('halt'), [36, 62, 50], [220, 218, 204], [['COPPERLINE', 5, 5], ['H', 68, 5], ['A', 75, 5], ['LT', 81, 5]], 0.03);
    for (let x = 1; x < 99; x++) for (const y of [1, 14]) put(C.halt.x + x, C.halt.y + y, [198, 196, 182]);
    sign(put, C.noWake, own('no-wake'), [216, 212, 200], [150, 38, 34], [['NO', 11, 3], ['WAKE', 5, 13]], 0.08);
    for (let x = 0; x < 32; x++) for (const y of [0, 23]) put(C.noWake.x + x, C.noWake.y + y, [150, 38, 34]);
    for (let y = 0; y < 24; y++) for (const x of [0, 31]) put(C.noWake.x + x, C.noWake.y + y, [150, 38, 34]);
    // Rockered, routed, and one arrow short.
    const routed: Ink = [44, 26, 22];
    const trail = (cell: Cell, words: string, miles: string, arrow: boolean): void => {
      wood(put, cell, own(words), [150, 98, 66], [104, 64, 46], { cracks: 0, knots: 0 });
      blitText((x, y) => put(cell.x + x, cell.y + y, routed), 4, 3, words);
      blitText((x, y) => put(cell.x + x, cell.y + y, routed), 61 - miles.length * 6, 3, miles);
      for (let k = 0; k < (arrow ? 9 : 11); k++) {
        const wide = k < 5 ? 3 - Math.abs(k - 4) + 1 : 1;
        for (let j = -Math.min(3, wide); j <= Math.min(3, wide); j++) {
          if (arrow) put(cell.x + 72 - k, cell.y + 6 + (k < 4 ? Math.sign(j) * Math.min(Math.abs(j), k) : Math.abs(j) < 1 ? 0 : 99), routed);
          // Where it was, pointing the other way: cleaner wood, and the four holes that held it.
          else put(cell.x + 62 + k, cell.y + 6 + j, (k === 3 || k === 6) && Math.abs(j) === 1 ? INK : [182, 128, 92]);
        }
      }
    };
    trail(C.trailA, 'HOLLOW', '6.2', true);
    trail(C.trailB, 'N FORK', '11', true);
    trail(C.trailC, 'LAKE', '3.4', false);

    sign(put, C.cacheLid, own('cache'), [76, 82, 54], [206, 188, 92], [['TRAIL', 6, 2], ['CACHE', 6, 11]], 0.12);
    // What somebody has had to put in since.
    wood(put, C.boardNew, own('boardNew'), [206, 172, 118], [150, 112, 70], { cracks: 0, knots: 2 });
    const gauge = own('gauge');
    fillCell(put, C.stripes, (_x, y) => (Math.floor(y / 6) % 2 === 0 ? [208, 204, 194] : [168, 48, 38]), () => 0.9 + gauge.next() * 0.14);

    fillCell(put, C.reflector, (x, y) => ((x + y) % 2 === 0 ? [226, 128, 34] : [188, 88, 20]));
    fillCell(put, C.glowHole, (x, y) => mix([255, 186, 74], [150, 42, 14], Math.min(1, Math.hypot(x - 7.5, y - 9) / 8)), () => 0.86 + gauge.next() * 0.28);
    fillCell(put, C.greenPool, (x, y) => mix([44, 92, 74], [16, 30, 30], Math.min(1, Math.hypot(x - 11.5, y - 11.5) / 12)));
    fillCell(put, C.redGlass, (x, y) => (x < 2 && y < 2 ? [240, 150, 130] : [156, 26, 24]));
    fillCell(put, C.greenGlass, (x, y) => (x < 2 && y < 2 ? [176, 236, 190] : [28, 120, 72]));
    flat(put, C.green, [40, 66, 54]);
    flat(put, C.white, [208, 204, 194]);
    flat(put, C.black, [36, 34, 34]);
    flat(put, C.yellow, [208, 168, 44]);
    flat(put, C.orange, [204, 98, 34]);
    flat(put, C.steel, [132, 136, 140]);
    flat(put, C.brass, [168, 132, 66]);
  });

  /** What shines by itself, and what throws a torch back. */
  const glow = paintSheet(LANDMARK_SHEET, (put) => {
    fillCell(put, C.glowHole, (x, y) => mix([255, 170, 60], [90, 18, 4], Math.min(1, Math.hypot(x - 7.5, y - 9) / 8)));
    fillCell(put, C.reflector, () => [70, 34, 6]);
    // "Holds a green light even at night."
    fillCell(put, C.greenPool, (x, y) => mix([22, 74, 54], [0, 0, 0], Math.min(1, Math.hypot(x - 11.5, y - 11.5) / 11.5)));
    fillCell(put, C.redGlass, () => [58, 8, 6]);
    fillCell(put, C.greenGlass, () => [6, 40, 22]);
  });
  return { paint, glow };
}

let textures: { readonly map: THREE.DataTexture; readonly glow: THREE.DataTexture } | null = null;

/** The sheet, painted the first time anybody asks. Every campsite uses the one. */
export function landmarkTextures(): { readonly map: THREE.DataTexture; readonly glow: THREE.DataTexture } {
  if (!textures) {
    const { paint, glow } = paintLandmarks();
    textures = { map: sheetTexture(paint, LANDMARK_SHEET), glow: sheetTexture(glow, LANDMARK_SHEET) };
  }
  return textures;
}
