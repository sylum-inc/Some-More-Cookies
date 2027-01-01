/** What there is to find at Loonwater Narrows: on the back of a sign that is behind a sign. */

import { blitText } from '../bitmapFont.js';
import type { FindModel } from '../findMaker.js';
import { INK, card, flat, letters, plume } from '../findParts.js';
import { sign, wood } from '../landmarkSheet.js';
import { blotches, fillCell, mix, type Ink } from '../sheet.js';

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
};
export const LEFT_AT_LOONWATER_NARROWS: Readonly<Record<string, FindModel>> = { ln_the_answer: feather };
