/** What there is to find at Ashfall Barrens: under the bench by the tub, and past the end of the line. */

import type { FindModel } from '../findMaker.js';
import { card, flat, lookingDown, paper } from '../findParts.js';
import { wood } from '../landmarkSheet.js';
import { LAST_STAKE, UNDER_BENCH } from '../measures.js';
import { write } from '../register.js';
import { blotches, fillCell, mix } from '../sheet.js';

/** The month of it, how many years ago that was, and how it was. */
const KEPT = [[5, 13, 'CLEAN'], [9, 12, 'ALGAE'], [10, 12, 'CLEAN'], [1, 9, 'FROZEN'], [4, 9, 'CLEAN'], [8, 5, 'ALGAE'], [9, 1, 'CLEAN']] as const;

/** One pencil, and one hand, and nobody's name. */
const whoKeepsIt: FindModel = {
  cells: {
    list: [84, 84, (put, cell, rng, { year }) => {
      paper(put, cell, rng, [210, 196, 164], { across: [41] });
      KEPT.forEach(([month, ago, how], i) => {
        const top = cell.y + 5 + i * 11;
        write(put, 'pencil', `${month}/${String((year - ago) % 100).padStart(2, '0')}`, cell.x + 6, top, rng);
        write(put, 'pencil', how, cell.x + 42, top, rng);
      });
    }],
    // The side of a box of something, which is what there was to write on.
    back: [28, 28, (put, cell, rng) => {
      const damp = blotches(rng, 9);
      fillCell(put, cell, (x, y) => mix([168, 132, 92], [104, 76, 54], damp(x, y) * 0.8 + (y % 4 === 0 ? 0.18 : 0)), () => 0.92 + rng.next() * 0.14);
    }],
    edge: [4, 4, flat([142, 110, 78])],
  },
  build: (f, { list, back, edge }) => {
    const { at, level } = lookingDown(UNDER_BENCH.down);
    // Flat up against the boards, held there by the leg, and then out, and over.
    f.part([[0.04, at(0.02, -0.012, -0.075), [level + Math.PI / 2, 0, 0]], [0.1, at(0.02, -0.018, -0.072), [level + Math.PI / 2, 0, 0.1]], [0.34, at(0.01, -0.02, 0.05), [level + Math.PI / 2, 0, 0.06]], [0.5, [0, -0.01, 0.05], [Math.PI, 0, 0.03]], [0.56, [0, 0, 0.05], [Math.PI, 0, 0.03]], [0.84, [0, 0, 0.04], [Math.PI * 2, 0, -0.03]], [1, [0, 0, 0.04], [Math.PI * 2, 0, -0.03]]], () => card(f, list!, back!, edge!, [0.12, 0.12], 0.0025));
  },
};

/** Like the others, and nothing like as new. */
const lastStake: FindModel = {
  cells: {
    side: [10, 120, (put, cell, rng) => {
      wood(put, cell, rng, [184, 172, 152], [112, 100, 86], { cracks: 3, knots: 0 });
      const [flakes, old] = [blotches(rng, 4), blotches(rng, 9)];
      // A yellow that nobody has sold for forty years, and about half of it.
      for (let y = 0; y < 66; y++) for (let x = 0; x < cell.w; x++) {
        if (flakes(x * 1.4, y * 0.5) < 0.2 + (y / 66) ** 3 * 0.6) continue;
        put(cell.x + x, cell.y + y, mix([222, 160, 62], [170, 110, 48], old(x, y)), 0.88 + rng.next() * 0.2);
      }
      // And split down from the top, by the same weather.
      for (let y = 0; y < 34; y++) put(cell.x + 6 - Math.floor(y / 14), cell.y + y, [58, 46, 38]);
    }],
    top: [6, 6, (put, cell, rng) => fillCell(put, cell, (x, y) => ((x + y) % 3 === 0 ? [92, 80, 68] : [150, 138, 120]), () => 0.9 + rng.next() * 0.2)],
  },
  build: (f, { side, top }) => {
    const { deep, high } = LAST_STAKE;
    f.slab({ at: [0, -deep / 2, 0], size: [0.07, high + deep, 0.06], yaw: 0.5, pitch: 0.07, roll: 0.13, top: top!, side: side!, end: side! });
  },
};

export const ASHFALL_BARRENS: Readonly<Record<string, FindModel>> = {
  ab_who_keeps_the_tub: whoKeepsIt,
  ab_thirty_second_stake: lastStake,
};
