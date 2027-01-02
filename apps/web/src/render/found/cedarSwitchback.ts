/** What there is to find at Cedar Switchback: in the box on the stump, up the wrong side, and in the tree that somebody can stand inside. */

import type { Handwriting, Rng } from '@somemore/sim';
import type { FindModel } from '../findMaker.js';
import { flag, flat, letters, lookingDown, paper, rim } from '../findParts.js';
import { linesOf, write } from '../handwriting.js';
import type { Flat } from '../landmarkMaker.js';
import { wood } from '../landmarkSheet.js';
import { CACHE, HOLLOW } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import type { Cell, Point } from '../tubes.js';

const PAGE = { dots: [96, 122], size: [0.15, 0.19] } as const;

type Entry = readonly [hand: Handwriting, said: string];

/** Everyone writes about the trees. */
const BEFORE: readonly Entry[] = [
  ['pen', 'June 3. Sun. It took four of us to hug one.'],
  ['capitals', '7/9 WARM. TREES!! WOW.'],
  ['ink', 'Aug 12. Dry. I told a tree all of it.'],
];
/** And one of them does not. */
const AND_THEN: readonly Entry[] = [
  ['capitals', '9/2 FOG. SO MUCH TREE.'],
  ['ink', 'Sept 14. Rain. Dear old trees.'],
  ['pencil', 'heard it twice tonight. same as last year.'],
  ['pen', 'Oct 3. Mist. These trees!'],
];

function written(put: Put, cell: Cell, rng: Rng, entries: readonly Entry[]): void {
  paper(put, cell, rng, [220, 212, 188]);
  let y = 4;
  for (const [i, [hand, said]] of entries.entries()) {
    if (i > 0) {
      // A line under each, by whoever came next.
      for (let x = 6; x < cell.w - 8; x++) if (rng.chance(0.86)) put(cell.x + x, cell.y + y + Math.round(0.6 * Math.sin(x * 0.11 + i)), [150, 160, 176]);
      y += 3;
    }
    for (const line of linesOf(hand, said, cell.w - 12)) {
      write(put, hand, line, cell.x + 6, cell.y + y, rng);
      y += 10;
    }
    y += 2;
  }
}

const cacheLogbook: FindModel = {
  cells: {
    before: [...PAGE.dots, (put, cell, rng) => written(put, cell, rng, BEFORE)],
    page: [...PAGE.dots, (put, cell, rng) => written(put, cell, rng, AND_THEN)],
    cover: [44, 56, (put, cell, rng) => {
      const worn = blotches(rng, 6);
      fillCell(put, cell, (x, y) => {
        const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
        return x < 7 ? mix([112, 40, 36], [70, 28, 28], worn(x, y)) : mix([48, 74, 66], [126, 120, 96], Math.max(0, 0.5 - edge * 0.2) + Math.max(0, worn(x, y) - 0.7) * 1.3);
      }, () => 0.94 + rng.next() * 0.1);
      for (let y = 15; y < 34; y++) for (let x = 13; x < 39; x++) put(cell.x + x, cell.y + y, y === 15 || y === 33 || x === 13 || x === 38 ? [96, 60, 48] : [214, 202, 172], 0.95 + rng.next() * 0.1);
      letters(put, cell, 'LOG', 17, 20, [52, 44, 48], rng);
    }],
    pages: [6, 24, (put, cell, rng) => fillCell(put, cell, (_x, y) => (y % 2 ? [206, 196, 168] : [172, 160, 132]), () => 0.92 + rng.next() * 0.14)],
    pencil: [6, 30, (put, cell, rng) => fillCell(put, cell, (x, y) => (y < 2 ? [58, 54, 56] : y < 6 ? [206, 170, 124] : y > 26 ? [196, 110, 104] : x % 3 === 0 ? [176, 132, 36] : [222, 176, 52]), () => 0.94 + rng.next() * 0.1)],
    lead: [4, 4, flat([64, 60, 62])],
  },
  build: (f, { before, page, cover, pages, pencil, lead }) => {
    const { at, level } = lookingDown(CACHE.down);
    const [w, h] = PAGE.size;
    f.part([[0.08, at(-0.07, -0.18, -0.08), [level - Math.PI / 2, 0, Math.PI / 2]], [0.2, at(-0.06, -0.08, -0.04), [level - 1.2, 0, 1.2]], [0.36, [-0.01, 0, 0.02], [-0.1, 0, 0.1]], [0.44, [0, 0, 0.04], [0, 0, 0.02]], [1, [0, 0, 0.04], [0, 0, 0.02]]], () => {
      f.slab({ at: [0, 0, -0.007], size: [w, h, 0.014], top: pages!, side: page!, end: pages!, back: cover! });
      // The half of it that is over the other until it is opened.
      f.part([[0.4, [-w / 2, 0, 0.001], [0, 3.1, 0]], [0.74, [-w / 2, 0, 0.001], [0, 0.08, 0]], [1, [-w / 2, 0, 0.001], [0, 0.06, 0]]], () =>
        f.slab({ at: [-w / 2, 0, -0.004], size: [w, h, 0.007], top: pages!, side: before!, end: pages!, back: cover! }));
    });
    // Whoever wrote in it last put the pencil down on it.
    f.part([[0.06, at(-0.08, -0.156, -0.05), [level, 0.5, 0]], [0.14, at(0.01, -0.16, -0.03), [level, 0.2, 2]], [0.24, at(0.05, -0.24, -0.02), [level, 0.1, 4]], [1, at(0.05, -0.24, -0.02), [level, 0.1, 4]]], () => f.pole([-0.055, 0, 0], [0.055, 0, 0], 0.0042, 0.0042, pencil!, 6, lead!));
  },
};

/** As it was cut: with a notch in the tail of it, and as big as the clean place on the third board of the sign. */
const ARROW = [[-0.095, 0.029], [0.02, 0.029], [0.02, 0.0585], [0.095, 0], [0.02, -0.0585], [0.02, -0.029], [-0.095, -0.029], [-0.081, 0]] as const;
const ARROW_SIZE = [0.19, 0.117] as const;

/** One like the others on the sign, and for some reason out here. */
const strayArrow: FindModel = {
  cells: {
    face: [78, 48, (put, cell, rng) => {
      // Along the grain, which `wood` has going down.
      const along: Put = (x, y, ink, k) => put(cell.x + y - cell.y, cell.y + x - cell.x, ink, k);
      wood(along, { x: cell.x, y: cell.y, w: cell.h, h: cell.w }, rng, [170, 112, 76], [106, 64, 46], { cracks: 3, knots: 1 });
      // A line cut into it all the way round, a finger in from the edge, with what there is left of some white in it.
      const [w, h] = ARROW_SIZE;
      const dot = ([x, y]: Flat): Flat => [(x / w + 0.5) * (cell.w - 1), (0.5 - y / h) * (cell.h - 1)];
      ARROW.forEach((from, i) => {
        const to = ARROW[(i + 1) % ARROW.length]!;
        const [[x0, y0], [x1, y1]] = [dot([from[0] * 0.87, from[1] * 0.74]), dot([to[0] * 0.87, to[1] * 0.74])];
        const long = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
        for (let k = 0; k <= long; k += 0.5) {
          const [x, y] = [Math.round(x0 + ((x1 - x0) * k) / long), Math.round(y0 + ((y1 - y0) * k) / long)];
          put(cell.x + x, cell.y + y, rng.chance(0.6) ? [214, 200, 172] : [78, 48, 36]);
        }
      });
      // Where the four screws were, each of them clean.
      for (const [x, y] of [[-0.014, 0.014], [0.036, 0.014], [-0.014, -0.014], [0.036, -0.014]] as const) {
        const [px, py] = dot([x, y]).map(Math.round) as [number, number];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) put(cell.x + px + dx, cell.y + py + dy, [34, 24, 22]);
      }
    }],
    edge: [24, 4, (put, cell, rng) => wood(put, cell, rng, [150, 98, 68], [88, 54, 40], { cracks: 0, knots: 0 })],
    nail: [4, 4, flat([150, 146, 142], 0.3)],
  },
  build: (f, { face, edge, nail }) => {
    flag(f, face!, ARROW, ARROW_SIZE, 0.009);
    rim(f, edge!, ARROW, 0.009, 0.016);
    // It is nailed to the one place on a trunk that is as flat as it is, and no trunk has one.
    f.slab({ at: [-0.01, 0, -0.035], size: [0.05, 0.045, 0.06], top: edge! });
    f.pole([-0.058, 0.004, 0.008], [-0.057, 0.008, 0.019], 0.0026, 0.0026, nail!, 5, nail!);
    f.pole([0.062, -0.002, 0.008], [0.066, 0.006, 0.017], 0.0026, 0.0026, nail!, 5, nail!);
  },
};

/** On the sign again, by whoever had a screwdriver and four screws, none of which is like another. */
const arrowPutBack: FindModel = {
  cells: { face: strayArrow.cells['face']!, edge: strayArrow.cells['edge']!, brass: [6, 6, flat([222, 180, 92], 0.2)], steel: [6, 6, flat([190, 192, 196], 0.2)], rust: [6, 6, flat([132, 74, 48], 0.4)], slot: [4, 4, flat([40, 34, 32])] },
  build: (f, { face, edge, brass, steel, rust, slot }) => {
    flag(f, face!, ARROW, ARROW_SIZE, 0.009);
    rim(f, edge!, ARROW, 0.009, 0.016);
    for (const [x, y, r, turn, cell, sides] of [[-0.044, 0.017, 0.0075, 0.4, brass, 8], [0.018, 0.02, 0.0055, 1.9, steel, 8], [-0.046, -0.016, 0.0085, 0.2, rust, 6], [0.016, -0.018, 0.0062, 0.9, steel, 8]] as const) {
      f.pole([x, y, 0.008], [x, y, 0.014], r, r * 0.86, cell!, sides, cell!);
      // One of them is a bolt, and so has nothing to put a screwdriver in.
      if (sides === 8) f.slab({ at: [x, y, 0.0142], size: [r * 1.7, 0.0022, 0.001], roll: turn, top: slot! });
    }
  },
};

/** Eleven of them, each what was left when somebody had seen enough: how far along, how thick, how much there is of it, and of what. */
const STUBS = [
  [-0.331, 0.014, 0.034, 'white'], [-0.265, 0.0185, 0.021, 'cream'], [-0.202, 0.0125, 0.061, 'honey'], [-0.135, 0.015, 0.04, 'white'],
  [-0.07, 0.0135, 0.015, 'red'], [-0.005, 0.0175, 0.05, 'cream'], [0.061, 0.013, 0.029, 'white'], [0.124, 0.0145, 0.073, 'honey'],
  [0.19, 0.0195, 0.024, 'green'], [0.259, 0.013, 0.043, 'cream'], [0.325, 0.016, 0.012, 'white'],
] as const;

/** Wax that has run down the outside of itself and stopped. */
const wax = (ink: Ink) => (put: Put, cell: Cell, rng: Rng): void => {
  const runs = Array.from({ length: cell.w }, () => rng.range(0.2, 0.9) * cell.h);
  fillCell(put, cell, (x, y) => mix(ink, [88, 72, 58], y > runs[x >> 1]! ? 0.22 : y < 2 ? 0.12 : 0), () => 0.95 + rng.next() * 0.1);
};

/**
 * "A shelf cut into the living wood, and eleven candle stubs on it in a row." The
 * tree is red a hand's breadth in behind the black, and whoever cut it did not hurry.
 */
const hollowShelf: FindModel = {
  cells: {
    back: [120, 40, (put, cell, rng) => {
      wood(put, cell, rng, [188, 116, 80], [128, 72, 52], { cracks: 2, knots: 0 });
      // Each time the chisel came down there is a hollow, lit along the bottom of it, where the light gets in.
      const [off, sooty] = [Array.from({ length: 8 }, () => rng.int(0, 9)), blotches(rng, 7)];
      for (let y = 0; y < cell.h; y++) {
        for (let x = 0; x < cell.w; x++) {
          const [row, down] = [Math.floor(y / 6), y % 6];
          const between = (x + off[row]!) % 10 === 0;
          // And over each of them it is black, and blacker and wider the further up it is.
          const over = Math.max(...STUBS.map(([at, , tall]) => {
            const up = 1 - y / cell.h - (tall + 0.03) / HOLLOW.shelf.tall;
            return up > 0 ? 1 - Math.abs(x - (at / HOLLOW.shelf.wide + 0.5) * cell.w) / (4 + up * 9) : 0;
          }));
          const dark = Math.max(0, Math.min(0.88, over * 0.55 + (1 - y / cell.h) * 0.62 + (sooty(x, y) - 0.5) * 0.7 - 0.16));
          const own: Ink = down === 5 ? [214, 144, 102] : between ? [120, 68, 50] : mix([188, 116, 80], [140, 80, 58], ((x * 5) % 7) / 7);
          if (down === 5 || between || dark > 0.08) put(cell.x + x, cell.y + y, mix(own, [40, 31, 29], dark), 0.94 + rng.next() * 0.12);
        }
      }
    }],
    // Across the grain: the rings of it, from end to end, and what has dripped.
    floor: [120, 24, (put, cell, rng) => {
      const worn = blotches(rng, 8);
      fillCell(put, cell, (x, y) => mix((Math.round(y + worn(x, 4) * 5) % 4 < 2 ? [176, 108, 76] : [146, 86, 62]), [74, 50, 42], Math.max(0, worn(x, y) - 0.55) * 1.1), () => 0.93 + rng.next() * 0.14);
    }],
    side: [20, 30, (put, cell, rng) => wood(put, cell, rng, [156, 94, 66], [104, 60, 46], { cracks: 1, knots: 0 })],
    lip: [120, 5, (put, cell, rng) => fillCell(put, cell, (x, y) => (y === 4 ? [66, 48, 42] : (x * 7) % 11 < 2 ? [178, 112, 80] : [216, 150, 108]), () => 0.94 + rng.next() * 0.12)],
    white: [14, 18, wax([236, 230, 214])],
    cream: [14, 18, wax([232, 208, 158])],
    honey: [14, 18, wax([218, 164, 84])],
    red: [14, 18, wax([164, 52, 46])],
    green: [14, 18, wax([92, 124, 88])],
    wick: [4, 4, flat([34, 28, 27])],
  },
  build: (f, { back, floor, side, lip, wick, ...of }) => {
    const { wide, tall, deep, off, over, down } = HOLLOW.shelf;
    const [half, low, high] = [wide / 2, -over, tall - over];
    const upright: Point = [lookingDown(down).level, 0, 0];
    f.part([[0, [0, 0, 0], upright], [1, [0, 0, 0], upright]], () => {
      f.panel([-half, high, -deep], [wide, 0, 0], [0, -tall, 0], back!, [1, 1], [0, 0, -1]);
      f.panel([-half, low, -deep], [wide, 0, 0], [0, 0, deep], floor!, [1, 1], [0, -1, 0]);
      for (const k of [-1, 1]) {
        f.panel([half * k, high - off[1], 0], [0, 0, -deep], [0, off[1] - tall, 0], side!, [1, 1], [k, 0, 0]);
        f.panel([(half - off[0]) * k, high, 0], [0, 0, -deep], [off[0] * k, -off[1], 0], side!, [1, 1], [k, 1, 0]);
      }
      // What of it is worn, from all the hands that have been put there.
      f.panel([-half, low, 0], [wide, 0, 0], [0, -0.016, 0.01], lip!, [1, 1], [0, 0, -1]);
      for (const [i, [x, r, h, kind]] of STUBS.entries()) {
        const z = -0.072 + 0.011 * Math.sin(i * 2.4);
        // In what had run down it by the time it was put out.
        f.turned({ at: [x, low, z], profile: [[r * 1.7, 0], [r * 1.02, 0.008], [r * 0.96, h], [0, h - 0.002]], sides: 6, cell: of[kind]!, turn: Math.PI });
        f.panel([x - 0.0018 + 0.003 * Math.sin(i * 3.1), low + h + 0.011, z], [0.0036, 0, 0], [0, -0.013, 0], wick!, [1, 1], [x, low, z - 1]);
      }
    });
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const CEDAR_SWITCHBACK: Readonly<Record<string, FindModel>> = {
  cs_cache_logbook: cacheLogbook,
  cs_hollow_cedar: hollowShelf,
  cs_missing_arrow: strayArrow,
};
export const LEFT_AT_CEDAR_SWITCHBACK: Readonly<Record<string, FindModel>> = { cs_missing_arrow: arrowPutBack };
