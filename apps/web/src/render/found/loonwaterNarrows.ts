/** What there is to find at Loonwater Narrows: on the back of a sign that is behind a sign, and at the bottom of the lake. */

import { blitText } from '../bitmapFont.js';
import type { FindMaker, FindModel } from '../findMaker.js';
import { INK, card, flat, letters, plume } from '../findParts.js';
import { sign, wood } from '../landmarkSheet.js';
import { SUNKEN_CAIRN } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import type { Cell } from '../tubes.js';
import type { Rng } from '@somemore/sim';

/** Ninety rods is how far it is to carry a canoe from here. The one behind it was for going somewhere else. */
const theRods: FindModel = {
  cells: {
    yellow: [88, 68, (put, cell, rng) => {
      sign(put, cell, rng, [206, 168, 44], INK, [], 0);
      const on = (x: number, y: number): void => put(cell.x + x, cell.y + y, INK);
      for (let x = 0; x < 88; x++) for (let y = 0; y < 68; y++) if ((x === 2 || x === 85 || y === 2 || y === 65) && x > 1 && x < 86 && y > 1 && y < 66) on(x, y);
      blitText(on, 16, 43, '90', { scale: 2 });
      blitText(on, 47, 50, 'RODS');
      // A canoe over a pair of legs: carried. And where it has been shot at.
      for (let x = 0; x < 60; x++) for (let y = 0; y < 11 * Math.sqrt(Math.max(0, 1 - ((x - 29.5) / 31) ** 2)); y++) on(14 + x, 22 - y);
      for (const [x0, x1] of [[40, 35], [47, 53]] as const) for (let y = 23; y < 40; y++) for (let t = 0; t < 4; t++) on(Math.round(x0 + ((x1 - x0) * (y - 23)) / 17) + t, y);
      for (const [x, y] of [[70, 34], [22, 33]] as const) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) { const d = Math.hypot(dx, dy); if (d < 2.6) put(cell.x + x + dx, cell.y + y + dy, d < 1.3 ? [44, 36, 34] : [150, 98, 58]); }
    }],
    plain: [22, 17, (put, cell, rng) => sign(put, cell, rng, [150, 148, 140], INK, [], 0)],
    old: [86, 56, (put, cell, rng) => {
      wood(put, { ...cell }, rng, [188, 164, 130], [126, 100, 76], { cracks: 2, knots: 1 });
      // Out of the weather all that time, with its face to the tree.
      const black: Ink = [52, 42, 38];
      blitText((x, y) => {
        if (!rng.chance(0.05)) put(cell.x + x, cell.y + y, black, 0.9 + rng.next() * 0.25);
      }, 8, 7, '230', { scale: 2 });
      letters(put, cell, 'RODS', 52, 14, black, rng, 0.05);
      letters(put, cell, 'TO WIDOW', 19, 29, black, rng, 0.05);
      letters(put, cell, 'LAKE', 31, 40, black, rng, 0.05);
      for (let x = 0; x < 86; x++) for (const y of [0, 55]) put(cell.x + x, cell.y + y, mix(black, [126, 100, 76], 0.6));
    }],
    behind: [36, 24, (put, cell, rng) => wood(put, cell, rng, [150, 138, 122], [88, 78, 68], { cracks: 4, knots: 1 })],
    edge: [6, 6, flat([120, 102, 82], 0.2)],
    nail: [4, 4, flat([146, 144, 142], 0.3)],
  },
  build: (f, { yellow, plain, old, behind, edge, nail }) => {
    const [low, high] = [-0.15, 0.14];
    // The top nail of it has been loose for years. It goes round on the other.
    f.part([[0.1, [0, low, 0.006], [0, 0, 0.03]], [0.16, [0, low, 0.006], [0, 0, 0.06]], [0.44, [0, low, 0.006], [0, 0, 2.72]], [0.52, [0, low, 0.006], [0, 0, 2.5]], [1, [0, low, 0.006], [0, 0, 2.52]]], () => {
      f.part([[0, [0, -low, 0]], [1, [0, -low, 0]]], () => card(f, yellow!, plain!, edge!, [0.58, 0.45], 0.008));
      f.slab({ at: [0, 0, 0.008], size: [0.02, 0.02, 0.01], top: nail! });
    });
    f.part([[0.06, [0, high, 0.014]], [0.14, [0.02, high - 0.01, 0.06], [0.6, 0, 0.8]], [0.3, [0.03, -1.7, 0.1], [2, 0, 3]], [1, [0.03, -1.7, 0.1], [2, 0, 3]]], () => f.slab({ at: [0, 0, 0], size: [0.02, 0.02, 0.012], top: nail! }));
    // And what was behind it comes off and is turned to where there is somebody to read it.
    f.part([[0.46, [0, 0.03, -0.014], [0, Math.PI, 0.02]], [0.58, [0, 0.03, 0.16], [0, Math.PI, 0]], [0.84, [0, 0.01, 0.1], [0, 0, -0.02]], [1, [0, 0.01, 0.09], [0, 0, -0.02]]], () => card(f, old!, behind!, edge!, [0.56, 0.364], 0.018));
  },
};

/** "Furred with a decade of algae": pale along the top of a stone, where there is some light to be had, and hanging down all round it over the dark between it and the next. */
const furred = (hangs: boolean) => (put: Put, cell: Cell, rng: Rng): void => {
  const thick = blotches(rng, 5);
  fillCell(put, cell, (x, y) => {
    const own = mix([158, 154, 104], [104, 102, 66], thick(x, y));
    return hangs ? mix(own, [26, 28, 22], Math.min(1, Math.max(0, (y - 3) / (cell.h - 6)))) : own;
  }, () => 0.94 + rng.next() * 0.12);
  if (!hangs) return;
  // In locks, two dots wide, and no two of them as long as each other.
  for (let x = 0; x < cell.w; x += 2) {
    const long = rng.int(4, cell.h - 2);
    for (let y = 2; y < long; y++) for (const dx of [0, 1]) put(cell.x + x + dx, cell.y + y, mix([150, 146, 98], [92, 92, 58], y / cell.h), 0.92 + rng.next() * 0.14);
  }
};

/** As much brighter than it is as a metre of that lake has it darker. */
const THROUGH_IT = [1.5, 1.5, 1.5] as const;

/** Across, up and deep, where each of them is off the middle, and which way round. */
const STONES = [
  [0.35, 0.1, 0.28, 0, 0, 0.4],
  [0.25, 0.09, 0.21, 0.022, 0.006, 1.7],
  [0.27, 0.076, 0.21, -0.02, 0, 2.9],
  [0.16, 0.074, 0.14, 0.014, 0.008, 0.9],
  [0.135, 0.052, 0.11, -0.012, 0, 2.2],
] as const;

function stacked(f: FindMaker, sides: Cell, over: Cell, clean?: Cell): void {
  let foot = -SUNKEN_CAIRN.middle;
  for (const [w, h, d, x, z, turn] of STONES) {
    f.tinted(THROUGH_IT, () => f.rock(x, z, [w, h, d], { cell: sides, top: over, sides: 8, flat: true, level: true, from: foot, sink: 0, turn }));
    foot += h * 0.96;
  }
  if (clean) f.tinted(THROUGH_IT, () => f.rock(0.008, 0.004, [0.11, 0.062, 0.092], { cell: clean, top: clean, sides: 7, flat: true, from: foot, sink: 0, turn: 1.1 }));
}

const fiveStones: FindModel = {
  wavers: true,
  cells: { fur: [72, 12, furred(true)], over: [30, 26, furred(false)] },
  build: (f, { fur, over }) => stacked(f, fur!, over!),
};

/** And on any night after that, somebody has been: the one on the top of it has nothing growing on it. */
const sixStones: FindModel = {
  wavers: true,
  cells: {
    ...fiveStones.cells,
    clean: [26, 14, (put, cell, rng) => {
      const band = blotches(rng, 5);
      fillCell(put, cell, (x, y) => mix([226, 220, 212], [168, 158, 152], band(x, y)), () => 0.94 + rng.next() * 0.12);
    }],
  },
  build: (f, { fur, over, clean }) => stacked(f, fur!, over!, clean!),
};

/**
 * Nobody saw which of them it was from. There is a stone on the end of it, and
 * nobody here put that there either. Half as long again as any of theirs are,
 * because nobody is told that it is there.
 */
const feather: FindModel = {
  cells: {
    feather: [16, 54, (put, cell, rng) => {
      // White as far as it was under the next one, and black from there on, with the white square near the end of it that all of those on its back have.
      fillCell(put, cell, (x, y) => {
        const aside = Math.abs(x - 7.5);
        if (aside < 0.9) return [206, 202, 194];
        return y > 29 + aside * 0.5 || (y > 7 && y < 15) ? [246, 246, 240] : (y + aside * 1.4) % 3 < 1 ? [44, 50, 60] : [20, 22, 28];
      }, () => 0.94 + rng.next() * 0.12);
    }],
    stone: [20, 14, (put, cell, rng) => {
      const band = blotches(rng, 6);
      fillCell(put, cell, (x, y) => mix([186, 176, 164], [120, 112, 108], band(x, y)), () => 0.94 + rng.next() * 0.12);
    }],
  },
  build: (f, { feather: plumage, stone }) => {
    f.part([[0, [0, 0.002, 0], [-Math.PI / 2, 0, 0]], [1, [0, 0.002, 0], [-Math.PI / 2, 0, 0]]], () => plume(f, plumage!, 0.26));
    f.rock(0.004, 0.096, [0.075, 0.04, 0.062], { cell: stone!, top: stone!, sides: 6, from: 0.002, sink: 0, turn: 0.7 });
  },
};

/** By what its file calls them, and then what each leaves that only ever happens once. */
export const LOONWATER_NARROWS: Readonly<Record<string, FindModel>> = {
  ln_the_rods: theRods,
  ln_the_quartz_seam: fiveStones,
};
export const LEFT_AT_LOONWATER_NARROWS: Readonly<Record<string, FindModel>> = { ln_the_answer: feather, ln_the_quartz_seam: sixStones };
