/** What there is to find at Sweetgrass Coulee. */

import type { Rng } from '@somemore/sim';
import { blitText } from '../bitmapFont.js';
import type { FindModel, Stage } from '../findMaker.js';
import { crayons, flag, letters, lookingDown, paper, round, type Stroke } from '../findParts.js';
import { metal } from '../landmarkSheet.js';
import { RUB } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import { add, type Cell, type Point } from '../tubes.js';

const JODY = 'JODY';

/** What is round this bend, by somebody who lived on it, and how old they were. */
const drawn: Readonly<Record<'seven' | 'eight' | 'nine' | 'eleven', readonly [w: number, h: number, paint: (put: Put, cell: Cell, rng: Rng) => void]>> = (() => {
  const [GREEN, LEAF, BROWN, BLUE, YELLOW, RED, GREY, GOLD, BLACK]: Ink[] = [[62, 134, 62], [112, 158, 58], [122, 78, 46], [58, 112, 188], [236, 190, 50], [204, 62, 48], [112, 112, 116], [204, 164, 84], [52, 48, 50]];
  const page = (put: Put, cell: Cell, rng: Rng): ReturnType<typeof crayons> => {
    paper(put, cell, rng, [228, 220, 196], { down: [24] });
    return crayons(put, cell, rng);
  };
  const ring = (x: number, y: number, r: number): Stroke => round(12, [r * 2, r * 2]).concat([[0, r]]).map(([a, b]) => [x + a, y + b]);
  return {
    seven: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(GREEN!, (_x, y) => y > 22 && y < 26);
      fill(YELLOW!, (x, y) => Math.hypot(x - 8, y - 8) < 4.4);
      for (let i = 0; i < 8; i++) line(YELLOW!, [[8 + Math.sin(i * 0.785) * 6, 8 + Math.cos(i * 0.785) * 6], [8 + Math.sin(i * 0.785) * 9, 8 + Math.cos(i * 0.785) * 9]]);
      fill(BROWN!, (x, y) => x > 29 && x < 34 && y > 14 && y < 24);
      fill(GREEN!, (x, y) => Math.hypot(x - 31.5, y - 10) < 8.6);
      line(BLUE!, Array.from({ length: 15 }, (_, i): readonly [number, number] => [3 + i * 3, 27 - (i % 2) * 2]), 2);
      // The one letter that is the wrong way round.
      [...JODY].forEach((letter, i) => blitText((x, y) => put(cell.x + 7 + i * 6 + (i === 0 ? 4 - x : x), cell.y + 30 + y + [0, -1, 0, 1][i]!, RED!), 0, 0, letter));
      letters(put, cell, '7', 35, 30, RED!);
    }],
    eight: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(LEAF!, (x, y) => y > 15 && y < 28 && !(y > 18 + Math.sin(x * 0.16) * 3 && y < 24 + Math.sin(x * 0.16) * 3));
      fill(BLUE!, (x, y) => y > 18 + Math.sin(x * 0.16) * 3 && y < 24 + Math.sin(x * 0.16) * 3);
      line(BROWN!, [[12, 20], [12, 9]], 2);
      for (const [x, y] of [[6, 5], [9, 3], [15, 3], [19, 6]] as const) line(BROWN!, [[12, 11], [x, y]]);
      fill(GREEN!, (x, y) => [[5, 5], [10, 3], [15, 3], [20, 6]].some(([a, b]) => Math.hypot(x - a!, y - b!) < 3.1));
      // There was a fish in it, and it was this big.
      line(RED!, [[29, 21], [33, 18], [38, 19], [41, 22], [37, 24], [32, 23], [29, 20]]);
      line(RED!, [[29, 21], [26, 18], [26, 24], [29, 21]]);
      put(cell.x + 38, cell.y + 21, BLACK!);
      letters(put, cell, `${JODY} 8`, 6, 29, BLUE!, rng, 0.04);
    }],
    nine: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(GOLD!, (x, y) => y > 24 - Math.sin(x * 0.09) * 2 && y < 28);
      line(GREY!, [[16, 26], [20, 9]]);
      line(GREY!, [[25, 26], [21, 9]]);
      for (const [a, b] of [[25, 20], [20, 15]] as const) { line(GREY!, [[16.4 + (26 - a) * 0.24, a], [24.4 - (26 - b) * 0.2, b]]); line(GREY!, [[24.6 - (26 - a) * 0.2, a], [16.4 + (26 - b) * 0.24, b]]); }
      line(BLACK!, ring(20.5, 8, 6.4));
      for (let i = 0; i < 8; i++) line(RED!, [[20.5, 8], [20.5 + Math.sin(i * 0.785) * 6, 8 + Math.cos(i * 0.785) * 6]]);
      line(GREY!, [[21, 8], [30, 7], [33, 4], [33, 11], [30, 8]]);
      // And somebody's cow.
      fill(BROWN!, (x, y) => x > 34 && x < 43 && y > 18 && y < 23);
      for (const x of [35, 37, 40, 42]) line(BROWN!, [[x, 22], [x, 26]]);
      fill(BROWN!, (x, y) => x > 42 && x < 46 && y > 15 && y < 20);
      letters(put, cell, 'Jody 9', 6, 29, GREY!, rng);
    }],
    eleven: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      // All of it, from the top of this stone, with the far things small.
      const hill = (x: number): number => 9 - 2.4 * Math.sin(x * 0.17) - 1.4 * Math.sin(x * 0.41 + 2);
      const bank = (y: number): number => 25 + 13 * Math.sin((y - 10) * 0.19) - (y - 10) * 0.55;
      const half = (y: number): number => 1.4 + (y - 10) * 0.34;
      fill([150, 188, 218], (_x, y) => y < 7);
      fill(GOLD!, (x, y) => y > hill(x) && y < 28);
      fill(LEAF!, (x, y) => y > 17 && y < 28 && (x * 5 + y * 3) % 9 < 4);
      fill(BLUE!, (x, y) => y > 11 && y < 28 && Math.abs(x - bank(y)) < half(y));
      line(GREY!, [[39, 9], [40, 3], [41, 9]]);
      line(GREY!, ring(40, 3, 1.8));
      line(BROWN!, [[9, 19], [9, 12]], 2);
      fill(GREEN!, (x, y) => Math.hypot((x - 9.5) / 1.25, y - 9) < 5.2);
      fill(GREY!, (x, y) => Math.hypot((x - 39) / 1.6, y - 22) < 3.4 && y < 24);
      letters(put, cell, 'jody, 11', 1, 29, BLACK!, rng);
    }],
  };
})();

const TIN = [0.122, 0.026, 0.094] as const;

/** Four drawings out of one tin, each folded once, and each of them better than the last. */
const rubStone: FindModel = {
  cells: {
    lid: [44, 30, (put, cell, rng) => {
      metal(put, cell, rng, [126, 44, 36], { rust: 0.3, runs: 3 });
      for (let y = 2; y < 28; y++) for (let x = 2; x < 42; x++) if ((x === 2 || y === 2 || x === 41 || y === 27) && rng.chance(0.84)) put(cell.x + x, cell.y + y, [206, 168, 84]);
      letters(put, cell, 'PLUG', 10, 5, [222, 186, 102], rng, 0.1);
      letters(put, cell, 'CUT', 13, 16, [222, 186, 102], rng, 0.1);
    }],
    side: [44, 10, (put, cell, rng) => metal(put, cell, rng, [126, 44, 36], { rust: 0.5, runs: 6 })],
    inside: [44, 30, (put, cell, rng) => metal(put, cell, rng, [172, 158, 120], { rust: 0.26, runs: 3 })],
    plain: [24, 38, (put, cell, rng) => paper(put, cell, rng, [222, 212, 186])],
    hole: [24, 12, (put, cell, rng) => fillCell(put, cell, (x, y) => mix([22, 16, 14], [74, 56, 42], Math.hypot((x - 11.5) / 12, (y - 4) / 8) ** 2), () => 0.9 + rng.next() * 0.2)],
    ...drawn,
  },
  build: (f, { lid, side, inside, plain, hole, seven, eight, nine, eleven }) => {
    const { at, level } = lookingDown(RUB.down);
    const [w, h, d] = TIN;
    // A hand could get in under there, and whoever it was had small ones.
    f.part([[0, at(0, -0.146, -0.24), [level - Math.PI / 2 + 0.1, 0, 0]], [1, at(0, -0.146, -0.24), [level - Math.PI / 2 + 0.1, 0, 0]]], () => flag(f, hole!, round(10, [0.34, 0.17], (i) => 1 + 0.1 * Math.sin(i * 3.1)), [0.38, 0.2]));
    const out: readonly (readonly [by: number, at: Point, turn: Point])[] = [[0.05, at(0.01, -0.136, -0.285), [level, 0.3, 0]], [0.1, at(0.008, -0.136, -0.26), [level, 0.12, 0]], [0.2, at(0, -0.13, -0.12), [level, 0.06, 0]], [0.32, at(0, -0.13, -0.02), [level - 0.2, 0, 0]], [1, at(0, -0.135, -0.01), [level - 0.24, 0, 0]]];
    f.part(out, () => {
      const wall = (where: Point, size: Point): void => f.slab({ at: where, size, top: inside!, side: side!, end: side! });
      for (const s of [-1, 1]) wall([0, h / 2, (s * d) / 2], [w, h, 0.003]);
      for (const s of [-1, 1]) wall([(s * w) / 2, h / 2, 0], [0.003, h, d]);
      f.slab({ at: [0, 0.0015, 0], size: [w, 0.003, d], top: inside! });
      f.part([[0.3, [0, h, -d / 2]], [0.42, [0, h, -d / 2], [-1.9, 0, 0]], [1, [0, h, -d / 2], [-1.95, 0, 0]]], () => {
        f.slab({ at: [0, 0.003, d / 2], size: [w + 0.004, 0.006, d + 0.004], top: inside!, side: side! });
        f.panel([-w / 2 - 0.002, 0.0066, -0.002], [w + 0.004, 0, 0], [0, 0, d + 0.004], lid!, [1, 1], [0, -1, 0]);
      });
    });
    const [pw, ph] = [0.108, 0.0855];
    [seven!, eight!, nine!, eleven!].forEach((cell, i) => {
      const from = 0.38 + i * 0.1;
      const [x, y, lean] = [(i % 2 ? 1 : -1) * 0.0575, i < 2 ? 0.072 : -0.019, [0.05, -0.04, -0.03, 0.02][i]!];
      // In the tin for as long as that is shut, and lying flat.
      const shut = out.slice(0, 4).map(([by, where, turn]): Stage => [by, add(where, at(0, 0.008 + i * 0.003, 0)), [turn[0] - Math.PI / 2, 0, 0]]);
      const goes: readonly Stage[] = [...shut, [from, ...shut[3]!.slice(1)] as unknown as Stage, [from + 0.06, [x * 0.5, -0.02, 0.03], [-0.3, 0, lean]], [from + 0.15, [x, y, 0.045 + i * 0.002], [0, 0, lean]], [1, [x, y, 0.045 + i * 0.002], [0, 0, lean]]];
      f.part(goes, () => {
        const half = (right: boolean): void => f.slab({ at: [(right ? 1 : -1) * (pw / 4), 0, 0], size: [pw / 2, ph, 0.0012], top: plain!, side: { ...cell, x: cell.x + (right ? cell.w / 2 : 0), w: cell.w / 2 }, end: plain!, back: plain! });
        half(false);
        f.part([[from + 0.06, [0, 0, 0.001], [0, -3.05, 0]], [from + 0.16, [0, 0, 0]], [1, [0, 0, 0]]], () => half(true));
      });
    });
  },
};

/** Up on the stone, with something out of the river on it, so that it stays there. */
const weighedDown: FindModel = {
  cells: {
    lid: rubStone.cells['lid']!,
    side: rubStone.cells['side']!,
    cobble: [32, 20, (put, cell, rng) => {
      const [band, grit] = [blotches(rng, 9), blotches(rng, 2)];
      fillCell(put, cell, (x, y) => mix([150, 142, 130], [96, 94, 92], 0.7 * band(x * 0.4, y * 1.6) + 0.3 * grit(x, y)), () => 0.94 + rng.next() * 0.12);
    }],
  },
  build: (f, { lid, side, cobble }) => {
    const [w, h, d] = TIN;
    f.slab({ at: [0, h / 2, 0], size: [w, h, d], top: lid!, side: side!, lies: true });
    f.rock(0.008, 0.002, [0.1, 0.058, 0.078], { cell: cobble!, top: cobble!, sides: 7, from: h - 0.004, sink: 0, turn: 0.4 });
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const SWEETGRASS_COULEE: Readonly<Record<string, FindModel>> = {
  sg_the_rub_stone: rubStone,
};
export const LEFT_AT_SWEETGRASS_COULEE: Readonly<Record<string, FindModel>> = { sg_the_rub_stone: weighedDown };
