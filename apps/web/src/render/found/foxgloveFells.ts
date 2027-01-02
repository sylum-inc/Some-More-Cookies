/** What there is to find at Foxglove Fells: under the moss on a lintel, and under a stack of turves. */

import { blitText } from '../bitmapFont.js';
import type { FindModel } from '../findMaker.js';
import { carved, flat, letters, lookingDown, round } from '../findParts.js';
import type { Flat } from '../landmarkMaker.js';
import { rock, wood } from '../landmarkSheet.js';
import { LINTEL, TURVES } from '../measures.js';
import { blotches, fillCell, mix, type Ink } from '../sheet.js';
import { type Point } from '../tubes.js';

const GRIT: Ink = [150, 146, 136];
const GRIT_DARK: Ink = [104, 102, 96];

const lintelDate: FindModel = {
  cells: {
    middle: [LINTEL.dots, 60, (put, cell, rng) => {
      rock(put, cell, rng, GRIT, GRIT_DARK, [150, 150, 118], 0.8);
      // Cut by somebody who cut stone: deep, twice as large as anybody needed, and gone soft.
      const worn: [number, number][] = [];
      for (const [text, left] of [['JA', 7], ['1741', 40], ['MT', 97]] as const) blitText((x, y) => worn.push([x, y]), left, 6, text, { scale: 2 });
      for (const [x, y] of worn) put(cell.x + x + 1, cell.y + y + 1, [190, 184, 168]);
      for (const [x, y] of worn) put(cell.x + x, cell.y + y, rng.chance(0.1) ? [110, 106, 98] : [70, 68, 66], 0.9 + rng.next() * 0.2);
      // And by two people who did not, with whatever was in their pockets.
      for (const [text, left] of [['J A', 12], ['M T', 99]] as const) carved(put, cell, text, left, 36, { deep: [92, 86, 78], lit: [206, 200, 182], shaky: true, rng });
    }],
    side: [60, 24, (put, cell, rng) => rock(put, cell, rng, GRIT, GRIT_DARK, [150, 150, 118], 0.74)],
    moss: [34, 26, (put, cell, rng) => {
      const [tuft, damp] = [blotches(rng, 3), blotches(rng, 8)];
      fillCell(put, cell, (x, y) => mix([116, 140, 62], [48, 66, 34], 0.25 + 0.75 * tuft(x, y) * (0.6 + 0.6 * damp(x, y))), () => 0.84 + rng.next() * 0.32);
      // What it has up, this time of year.
      for (let i = 0; i < 16; i++) put(cell.x + rng.int(2, 31), cell.y + rng.int(2, 23), [176, 132, 72]);
    }],
    under: [8, 8, flat([66, 54, 40], 0.3)],
  },
  build: (f, { middle, side, moss, under }) => {
    const { wide, high, read } = LINTEL;
    const rest = (wide - read) / 2;
    f.panel([-read / 2, high / 2, 0], [read, 0, 0], [0, -high, 0], middle!, [1, 1], [0, 0, -1]);
    f.panel([-wide / 2, high / 2, 0], [rest, 0, 0], [0, -high, 0], side!, [1, 1], [0, 0, -1]);
    f.panel([read / 2, high / 2, 0], [rest, 0, 0], [0, -high, 0], side!, [1, 1], [0, 0, -1]);
    // All of it in one mat, until somebody gets their fingers under that. It goes from one end to the other, and what is over the words goes last.
    for (const [i, [x, y, w, h]] of ([[-0.25, 0.05, 0.29, 0.22], [0.25, 0.06, 0.29, 0.2], [-0.21, -0.08, 0.34, 0.17], [0.24, -0.075, 0.31, 0.18], [-0.02, 0.065, 0.34, 0.2], [0.03, -0.072, 0.32, 0.18]] as const).entries()) {
      const from = 0.06 + i * 0.115;
      const near = 0.006 + (i % 3) * 0.005;
      const ring = (k: number): Flat[] => round(11, [w * k, h * k], (j) => 1 + 0.1 * Math.sin(j * 2.1 + i * 3));
      f.part([[from, [x, y, near]], [from + 0.05, [x, y - 0.006, near + 0.012], [0.1, 0, 0.05]], [from + 0.3, [x * 1.1, -2.06, near + 0.14], [1.5, 0, i % 2 ? 0.5 : -0.4]], [1, [x * 1.1, -2.06, near + 0.14], [1.5, 0, i % 2 ? 0.5 : -0.4]]], () => {
        // A cushion: thin at its edge, and thicker in the middle.
        const uv = ([px, py]: Flat): Point => f.uv(moss!.x + 0.5 + (px / w + 0.5) * (moss!.w - 1), moss!.y + 0.5 + (0.5 - py / h) * (moss!.h - 1));
        const [out, top] = [ring(1), ring(0.72)];
        for (let j = 0; j < out.length; j++) {
          const n = (j + 1) % out.length;
          const [a, b, c, d]: Point[] = [[...out[j]!, 0], [...out[n]!, 0], [...top[n]!, 0.022], [...top[j]!, 0.022]];
          f.triangle(a!, b!, c!, uv(out[j]!), uv(out[n]!), uv(top[n]!), [0, 0, -0.1]);
          f.triangle(a!, c!, d!, uv(out[j]!), uv(top[n]!), uv(top[j]!), [0, 0, -0.1]);
          f.triangle(d!, c!, [0, 0, 0.03], uv(top[j]!), uv(top[n]!), uv([0, 0]), [0, 0, -0.1]);
          if (j % 2 === 0) f.triangle(b!, a!, [0, 0, -0.002], f.uv(under!.x + 1, under!.y + 1), f.uv(under!.x + 6, under!.y + 1), f.uv(under!.x + 3, under!.y + 6), [0, 0, 1]);
        }
      });
    }
  },
};

/** A spade in oilcloth, and both of them in better order than anything else there. */
const turfSpade: FindModel = {
  cells: {
    cloth: [56, 20, (put, cell, rng) => {
      const crease = blotches(rng, 6);
      fillCell(put, cell, (x, y) => mix([72, 74, 58], [26, 30, 28], crease(x * 0.5, y * 1.6)), () => 0.92 + rng.next() * 0.16);
      for (const x of [12, 41]) for (let y = 0; y < 20; y++) for (const k of [0, 1]) put(cell.x + x + k, cell.y + y, k ? [122, 102, 68] : [186, 162, 112], 0.9 + rng.next() * 0.2);
    }],
    lining: [56, 20, (put, cell, rng) => {
      const crease = blotches(rng, 7);
      fillCell(put, cell, (x, y) => mix([158, 138, 94], [104, 88, 58], crease(x * 0.6, y) * 0.9), () => 0.95 + rng.next() * 0.1);
    }],
    blade: [64, 32, (put, cell, rng) => {
      // Oiled, and ground to an edge, and not once used since.
      const [oil, brushed] = [blotches(rng, 12), Array.from({ length: 32 }, () => rng.range(0, 0.4))];
      fillCell(put, cell, (x, y) => (x < 5 ? [228, 234, 238] : y < 1 || y > 30 ? [96, 100, 106] : mix([186, 192, 198], [112, 118, 126], 0.55 * oil(x, y) + brushed[y]!)), () => 0.96 + rng.next() * 0.08);
      for (const x of [53, 59]) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) put(cell.x + x + dx, cell.y + 15 + dy, dx + dy ? [74, 76, 80] : [212, 214, 216]);
    }],
    handle: [14, 100, (put, cell, rng) => wood(put, cell, rng, [188, 146, 92], [136, 96, 58], { cracks: 0, knots: 1 })],
    named: [48, 11, (put, cell, rng) => {
      // Along the grain of it, a letter at a time, with something out of the fire.
      const grain = blotches(rng, 8);
      fillCell(put, cell, (x, y) => mix([188, 146, 92], [136, 96, 58], 0.3 + 0.5 * grain(x * 0.25, y * 2.4)), () => 0.95 + rng.next() * 0.1);
      letters(put, cell, 'ARKLE', 9, 1, [54, 32, 22], rng);
    }],
  },
  build: (f, { cloth, lining, blade, handle, named }) => {
    const { at, level } = lookingDown(TURVES.down);
    const flat90: Point = [level - Math.PI / 2, 0, -Math.PI / 2];
    const [long, tall] = [0.78, 0.13];
    f.part([[0.03, at(0, -0.15, -0.62), flat90], [0.26, at(0, -0.14, -0.1), flat90], [0.42, at(0.04, -0.03, 0), [-0.5, 0, 0.1]], [0.5, [0.115, -0.01, 0], [-0.1, 0, 0.03]], [1, [0.115, 0, 0], [0, 0, 0.03]]], () => {
      // What it is lying on, and two sides of that up and over it.
      const sheet = (at: Point, high: number): void => f.slab({ at, size: [long, high, 0.003], top: cloth!, side: lining!, end: cloth!, back: cloth! });
      sheet([0, 0, -0.022], tall);
      for (const [side, from, up] of [[1, 0.6, 0.05], [-1, 0.5, 0.055]] as const) {
        const folds = (at: Point, by: number, build: () => void): void => f.part([[from, at, [side * by, 0, 0]], [from + 0.2, at, [side * 0.06, 0, 0]], [1, at, [side * 0.04, 0, 0]]], build);
        folds([0, (side * tall) / 2, -0.022], Math.PI / 2, () => {
          sheet([0, (side * up) / 2, 0], up);
          folds([0, side * up, 0], Math.PI / 2 - 0.02, () => sheet([0, side * 0.05, 0], 0.1));
        });
      }
      // The blade, a hand wide and two long, and the wing on one side of it that cuts the next one free.
      f.slab({ at: [-0.24, 0, -0.006], size: [0.25, 0.104, 0.005], top: blade!, side: blade!, end: blade! });
      f.slab({ at: [-0.3, 0.054, 0.008], size: [0.13, 0.004, 0.03], top: blade!, side: blade!, end: blade! });
      f.slab({ at: [-0.11, 0, -0.002], size: [0.05, 0.05, 0.014], top: blade!, side: blade!, end: blade! });
      // As much of the handle as anybody held it by, where it has a flat on it. From the edge of the blade to the end of the name is what there is to see.
      const thick = 0.019;
      f.pole([-0.115, 0, 0], [0.335, 0, 0], thick, thick, handle!, 8, handle!);
      f.pole([0.335, 0.055, 0], [0.335, -0.055, 0], 0.017, 0.017, handle!, 6, handle!);
      f.slab({ at: [0.035, 0, thick - 0.003], size: [0.2, 0.036, 0.008], top: handle!, side: named!, end: handle! });
    });
  },
};

/** Stood up in the cutting, where whoever it was would have left it at the end of a day: the blade of it in the peat as far as it goes in by itself. */
const spadeStood: FindModel = {
  cells: { blade: turfSpade.cells['blade']!, handle: turfSpade.cells['handle']!, named: turfSpade.cells['named']! },
  build: (f, { blade, handle, named }) => {
    // Made as it was found, which is lying down with the blade to the left of it.
    f.part([[0, [0, 0, 0], [0, 0, Math.PI / 2]], [1, [0, 0, 0], [0, 0, Math.PI / 2]]], () => {
      f.slab({ at: [0, 0, 0], size: [0.25, 0.104, 0.005], top: blade!, side: blade!, end: blade! });
      f.slab({ at: [-0.06, 0.054, 0.014], size: [0.13, 0.004, 0.03], top: blade!, side: blade!, end: blade! });
      f.slab({ at: [0.13, 0, 0.004], size: [0.05, 0.05, 0.014], top: blade!, side: blade!, end: blade! });
      const thick = 0.019;
      f.pole([0.125, 0, 0.006], [0.9, 0, 0.006], thick, thick, handle!, 8, handle!);
      f.pole([0.9, 0.07, 0.006], [0.9, -0.07, 0.006], 0.018, 0.018, handle!, 6, handle!);
      f.slab({ at: [0.3, 0, thick + 0.003], size: [0.2, 0.036, 0.008], top: handle!, side: named!, end: handle! });
    });
  },
};

/** And what it was in, folded in four, on the top of the stack. */
const clothFolded: FindModel = {
  cells: { cloth: turfSpade.cells['cloth']!, lining: turfSpade.cells['lining']! },
  build: (f, { cloth, lining }) => {
    for (const [i, [w, d]] of ([[0.34, 0.2], [0.33, 0.19], [0.325, 0.194]] as const).entries()) {
      f.slab({ at: [0.004 * i, 0.011 + i * 0.019, -0.003 * i], size: [w, 0.016, d], yaw: 0.02 * (i - 1), top: cloth!, side: i === 1 ? lining! : cloth!, lies: true });
    }
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const FOXGLOVE_FELLS: Readonly<Record<string, FindModel>> = {
  ff_lintel_date: lintelDate,
  ff_turves_that_never_dried: turfSpade,
};
export const LEFT_AT_FOXGLOVE_FELLS: Readonly<Record<string, FindModel>> = {
  ff_turves_that_never_dried: spadeStood,
  'ff_turves_that_never_dried/cloth': clothFolded,
};
