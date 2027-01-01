/** What there is to find at Meltwater Cirque: somebody's pack, or what is left of it, at the bottom of the tarn. */

import type { FindModel } from '../findMaker.js';
import { flat } from '../findParts.js';
import { blotches, fillCell, mix, type Ink } from '../sheet.js';
import { between, type Point } from '../tubes.js';

/** What grows on anything that has been down there for that long. */
const FUR: Ink = [92, 88, 58];

/**
 * The frame of a pack, standing up. It is one tube up the one side, over the top
 * and down the other, bent to go with somebody's back, and four across that are
 * bowed away from it. Everything that was ever tied to it has gone.
 */
const packFrame: FindModel = {
  wavers: true,
  cells: {
    tube: [14, 128, (put, cell, rng) => {
      // Down it: one foot, up the side, over the top, and down to the other foot.
      const grown = blotches(rng, 5);
      fillCell(put, cell, (x, y) => {
        const up = 1 - Math.abs(y / (cell.h - 1) - 0.5) * 2;
        const round = Math.abs(x - 6.5) / 6.5;
        const bare = mix([214, 220, 222], [112, 120, 126], round * round);
        // Where the pins went through it, and the two rubbed places where it was carried by.
        const pin = y % 13 === 6 && Math.abs(x - 6.5) < 1.2;
        const fur = Math.max(0, grown(x, y) * 1.1 - 0.28 - up * 0.5 + (up < 0.14 ? 0.5 : 0));
        return pin ? [58, 60, 62] : mix(bare, FUR, Math.min(0.92, fur));
      }, () => 0.94 + rng.next() * 0.12);
    }],
    bar: [12, 40, (put, cell, rng) => {
      const grown = blotches(rng, 4);
      fillCell(put, cell, (x, y) => mix(mix([204, 210, 212], [110, 118, 124], (Math.abs(x - 5.5) / 5.5) ** 2), FUR, Math.min(0.9, Math.max(0, grown(x, y) * 1.2 - 0.42))), () => 0.94 + rng.next() * 0.12);
    }],
    foot: [4, 4, flat([44, 44, 46], 0.2)],
  },
  build: (f, { tube, bar, foot }) => {
    // Across, and how far that is from flat, for each way up it: hips, the small of a back, shoulders.
    const side = (x: number, y: number): Point => [x, y, 0.055 * Math.sin((y + 0.16) * 6.4) - 0.02];
    const [half, top, foot0] = [0.185, 0.375, -0.375];
    const left = [foot0, -0.2, -0.02, 0.15, top - 0.05].map((y) => side(-half, y));
    const over = ([[-half + 0.05, top], [0, top + 0.012], [half - 0.05, top]] as const).map(([x, y]) => side(x, y));
    const right = [...left].reverse().map(([x, y, z]): Point => [-x, y, z]);
    f.tube({ rings: [...left, ...over, ...right].map((at) => ({ at, wide: 0.0155, deep: 0.0155 })), back: [0, 0, 1], sides: 6, cell: tube! });
    for (const x of [-half, half]) f.turned({ at: [x, foot0 - 0.012, side(x, foot0)[2]], profile: [[0.0175, 0.03], [0.018, 0]], sides: 6, cell: foot! });
    for (const [y, bow] of [[-0.3, 0.05], [-0.1, 0.046], [0.09, 0.05], [0.26, 0.04]] as const) {
      const [a, b] = [side(-half, y), side(half, y)];
      const rings = [0, 0.22, 0.5, 0.78, 1].map((t) => {
        const [x, up, z] = between(a, b, t);
        return { at: [x, up, z - bow * 4 * t * (1 - t)] as Point, wide: 0.012, deep: 0.012 };
      });
      f.tube({ rings, back: [0, 0, 1], sides: 5, cell: bar! });
    }
  },
};

/** By what its file calls them. */
export const MELTWATER_CIRQUE: Readonly<Record<string, FindModel>> = {
  mc_thing_in_the_tarn: packFrame,
};
