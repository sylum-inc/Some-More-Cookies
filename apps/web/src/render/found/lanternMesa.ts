/** What there is to find at Lantern Mesa: where the sixth cairn points, and under a handful of sand. */

import type { FindModel } from '../findMaker.js';
import { INK, byHand, carved, facing, flag, flat, rim, round, scratched } from '../findParts.js';
import { rock } from '../landmarkSheet.js';
import { blotches, fillCell, mix } from '../sheet.js';

/** As big as the stone is that somebody wrote on, and its edge, going round from the far side of it. */
const SLAB = { size: [0.92, 0.68], edge: [[-0.2, 0.31], [0.14, 0.33], [0.4, 0.2], [0.46, -0.06], [0.34, -0.28], [0.02, -0.33], [-0.3, -0.31], [-0.45, -0.14], [-0.43, 0.13]] } as const;

const sixthCairn: FindModel = {
  cells: {
    top: [140, 104, (put, cell, rng) => {
      const [deep, thin, grit] = [blotches(rng, 26), blotches(rng, 9), blotches(rng, 3)];
      // As dark as rock gets out here in ten thousand years of nobody touching it, and worn off it round the edge.
      fillCell(put, cell, (x, y) => {
        const out = Math.hypot((x - 69.5) / 70, (y - 51.5) / 52);
        const varnish = mix([104, 62, 44], [58, 38, 34], 0.25 + 0.75 * deep(x, y));
        return mix(varnish, [196, 128, 84], Math.max(0, thin(x, y) - 0.72) * 1.3 + Math.max(0, out - 0.82 + 0.2 * grit(x, y)) * 1.7);
      }, () => 0.93 + rng.next() * 0.14);
      // The right way up for somebody lying on it with their head to the trail.
      const [wide, high] = [cell.w - 1, cell.h - 1];
      const word = byHand('LOOK', [28, 37], 19, 23).map((stroke) => stroke.map(([x, y]) => [wide - x, high - y] as const));
      scratched(put, cell, word, { pale: [226, 158, 108], dark: [50, 32, 28], rng });
    }],
    side: [48, 12, (put, cell, rng) => rock(put, cell, rng, [176, 112, 74], [112, 70, 50], [96, 60, 44], 0.6)],
  },
  build: (f, { top, side }) => {
    flag(f, top!, SLAB.edge, SLAB.size);
    rim(f, side!, SLAB.edge, 0, 0.3);
  },
};

/** What it is stamped with, as the sand left it or as somebody's sleeve did. */
const disk = (polished: boolean): FindModel['cells'][string] => [112, 112, (put, cell, rng) => {
  const [green, rubbed] = [blotches(rng, 15), blotches(rng, 7)];
  fillCell(put, cell, (x, y) => {
    const [dx, dy] = [x - 55.5, y - 55.5];
    const out = Math.hypot(dx, dy);
    // Domed a little, so it is lit on one side of the rim and not on the other.
    const lit = 0.34 + 0.3 * rubbed(x, y) + ((-dx - dy) / (out || 1)) * (out > 48 ? 0.34 : 0.1);
    const brass = polished ? mix([146, 106, 54], [255, 228, 150], lit * 1.1) : mix([112, 82, 44], [214, 176, 102], lit);
    const own = mix(brass, [84, 122, 104], Math.max(0, green(x, y) - (polished ? 0.94 : 0.58)) * 1.7);
    return out > 45 && out < 47 ? mix(own, INK, 0.55) : own;
  }, () => 0.95 + rng.next() * 0.1);
  const stamped = (text: string, left: number, top: number): void => carved(put, cell, text, left, top, { deep: [54, 38, 24], lit: [238, 206, 136], rng });
  stamped('LAND SURVEY', 23, 21);
  // The point that all of it was measured to.
  for (let k = 0; k <= 12; k++) for (const [x, y] of [[49.5 + k, 48], [49.5 + k / 2, 48 - k * 0.9], [61.5 - k / 2, 48 - k * 0.9]] as const) put(cell.x + Math.round(x), cell.y + Math.round(y), [54, 38, 24]);
  for (const [x, y] of [[55, 43], [56, 43], [55, 44], [56, 44]] as const) put(cell.x + x, cell.y + y, [40, 28, 20]);
  stamped('ELEV 5214 FT', 20, 56);
  stamped('1934', 25, 69);
  scratched(put, cell, byHand('5205', [46, 79], 9, 11), { pale: [252, 232, 176], dark: [70, 50, 30], wide: 1, rng });
}];

const setInTheRock: FindModel['build'] = (f, { disk, mortar, rim: edge }) => {
  facing(f, () => {
    f.turned({ at: [0, 0, 0], profile: [[0.2, -0.1], [0.165, -0.012], [0.05, 0.002]], sides: 12, cell: mortar!, flat: true });
    f.drum(0, 0, [0.0475, 0], [0.046, 0.01], edge!, { sides: 16, times: 1 });
  });
  flag(f, disk!, round(16, [0.092, 0.092]), [0.092, 0.092], 0.01);
};

const surveyMarker: FindModel = {
  cells: {
    disk: disk(false),
    mortar: [64, 64, (put, cell, rng) => {
      rock(put, cell, rng, [188, 152, 122], [140, 108, 86], [206, 172, 138], 0.66);
      // Put in wet, by somebody in a hurry, with the side of a trowel.
      for (let i = 0; i < 9; i++) {
        const a = rng.range(0, 6.3);
        for (let k = 0; k < 9; k++) put(cell.x + Math.round(32 + Math.sin(a + k * 0.05) * 24), cell.y + Math.round(32 + Math.cos(a + k * 0.05) * 24), [122, 94, 76], 0.9 + rng.next() * 0.2);
      }
    }],
    rim: [32, 4, flat([150, 114, 62], 0.3)],
    dust: [28, 28, (put, cell, rng) => {
      const drift = blotches(rng, 6);
      fillCell(put, cell, (x, y) => mix([214, 158, 112], [178, 120, 82], 0.5 + 0.5 * Math.sin(y * 1.5 + drift(x, y) * 7)), () => 0.92 + rng.next() * 0.16);
    }],
  },
  build: (f, { dust, ...rest }, when) => {
    setInTheRock(f, rest, when);
    // A year of wind over it, which goes a piece at a time.
    for (const [x, y, size, from] of [[-0.024, 0.02, 1, 0.05], [0.026, -0.004, 1.1, 0.2], [-0.016, -0.03, 0.8, 0.36]] as const) {
      const [side, high] = [Math.sign(x), 0.0125 + from * 0.006];
      f.part([[from, [x, y, high]], [from + 0.17, [side * 0.15, y + 0.03, high]], [from + 0.22, [side * 0.18, y + 0.035, -0.09]], [1, [side * 0.18, y + 0.035, -0.09]]], () =>
        flag(f, dust!, round(19, [0.09 * size, 0.08 * size], (i) => 1 + 0.09 * Math.sin(i * 1.1 + from * 40) + 0.05 * Math.sin(i * 2.7)), [0.12 * size, 0.11 * size]));
    }
  },
};

/** Nobody walks over it now without seeing it. */
const keptClean: FindModel = {
  cells: { disk: disk(true), mortar: surveyMarker.cells['mortar']!, rim: [32, 4, flat([214, 174, 96], 0.2)] },
  build: setInTheRock,
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const LANTERN_MESA: Readonly<Record<string, FindModel>> = {
  lm_sixth_cairn: sixthCairn,
  lm_survey_marker: surveyMarker,
};
export const LEFT_AT_LANTERN_MESA: Readonly<Record<string, FindModel>> = { lm_survey_marker: keptClean };
