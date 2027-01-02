/** What there is to find at Copperline Halt: what was left on the platform in place of something else, and a book on a shelf. */

import type { Rng } from '@somemore/sim';
import type { FindModel, Stage } from '../findMaker.js';
import { flat, letters, lookingDown, paper, plume, round } from '../findParts.js';
import { blitText } from '../bitmapFont.js';
import { write } from '../handwriting.js';
import { BUTTON, HUT } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import type { Cell, Point } from '../tubes.js';

const BRASS: Ink = [206, 164, 84];
const DULL: Ink = [122, 90, 46];

/** Somebody's in uniform, a hundred years ago: a wheel with a wing each side of it, and the letters of a line that is not there any more. */
const theTrade: FindModel = {
  cells: {
    face: [34, 34, (put, cell, rng) => {
      const mid = 16.5;
      fillCell(put, cell, (x, y) => {
        const [dx, dy] = [x - mid, y - mid];
        const out = Math.hypot(dx, dy);
        // Domed, with a raised edge, so it is lit from over one shoulder.
        const lit = 0.5 - ((dx + dy) / (out + 4)) * (out > 13.5 ? 0.5 : 0.22);
        const own = mix(DULL, [246, 216, 140], lit);
        return out > 12.6 && out < 13.8 ? mix(own, [70, 48, 26], 0.7) : own;
      }, () => 0.95 + rng.next() * 0.1);
      const raised = (x: number, y: number): void => {
        put(cell.x + x + 1, cell.y + y + 1, [84, 58, 30]);
        put(cell.x + x, cell.y + y, [250, 226, 158]);
      };
      // Seven dots of wheel, and the wings of it.
      const wheel = ['..###..', '.#.#.#.', '#..#..#', '#######', '#..#..#', '.#.#.#.', '..###..'];
      wheel.forEach((row, y) => [...row].forEach((each, x) => each === '#' && raised(13 + x, 6 + y)));
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) for (let k = 0; k < 4 - i; k++) raised(16 + side * (5 + k), 8 + i * 2 - (k > 1 ? 1 : 0));
      blitText((x, y) => raised(x, y), 8, 16, 'CLR');
    }],
    back: [20, 20, (put, cell, rng) => fillCell(put, cell, (x, y) => {
      const out = Math.hypot(x - 9.5, y - 9.5);
      return mix(out > 8 ? BRASS : DULL, [70, 60, 44], out < 3 ? 0.5 : rng.next() * 0.3);
    })],
    edge: [16, 4, flat([172, 132, 66], 0.3)],
    feather: [12, 46, (put, cell, rng) => {
      // As black as it can be and still have a blue in it.
      fillCell(put, cell, (x, y) => {
        const barb = (y + Math.abs(x - 5.5) * 1.4) % 3 < 1;
        return Math.abs(x - 5.5) < 0.9 ? [150, 146, 140] : y > 38 ? [92, 90, 92] : barb ? [64, 72, 96] : [30, 32, 42];
      }, () => 0.9 + rng.next() * 0.2);
    }],
  },
  build: (f, { face, back, edge, feather }) => {
    const { at, level } = lookingDown(BUTTON.down);
    const r = 0.0125;
    // On its face on the concrete, and then up in front of somebody's nose, and over.
    f.part([[0.12, at(-0.0195, 0.0036, 0), [level + Math.PI / 2, 0, 0.5]], [0.36, at(-0.0145, 0.02, 0.012), [level + Math.PI / 2 + 0.3, 0, 0.3]], [0.52, [-0.011, 0.002, 0.14], [Math.PI, 0, 0.1]], [0.6, [-0.011, 0.002, 0.16], [Math.PI, 0, 0]], [0.82, [-0.0087, 0.002, 0.2], [Math.PI * 2, 0, 0.04]], [1, [-0.0087, 0.002, 0.2], [Math.PI * 2, 0, 0.04]]], () => {
      const rim = (k: number, z: number): Point[] => round(18, [r * 2 * k, r * 2 * k]).map(([x, y]): Point => [x, y, z]);
      const on = (cell: typeof face, [x, y]: Point, k = 1): Point => f.uv(cell!.x + 0.5 + (x / (r * 2 * k) + 0.5) * (cell!.w - 1), cell!.y + 0.5 + (0.5 - y / (r * 2 * k)) * (cell!.h - 1));
      const [low, high, behind] = [rim(1, 0), rim(0.72, 0.0026), rim(1, -0.0012)];
      low.forEach((a, i) => {
        const n = (i + 1) % low.length;
        const [b, c, d] = [low[n]!, high[n]!, high[i]!];
        f.triangle(a, b, c, on(face, a), on(face, b), on(face, c), [0, 0, -1]);
        f.triangle(a, c, d, on(face, a), on(face, c), on(face, d), [0, 0, -1]);
        f.triangle(d, c, [0, 0, 0.0034], on(face, d), on(face, c), on(face, [0, 0, 0]), [0, 0, -1]);
        f.triangle(behind[n]!, behind[i]!, [0, 0, -0.0012], on(back, behind[n]!), on(back, behind[i]!), on(back, [0, 0, 0]), [0, 0, 1]);
        f.panel(a, [b[0] - a[0], b[1] - a[1], 0], [0, 0, -0.0012], edge!, [1, 1], [0, 0, 0]);
      });
      // What it was sewn on by.
      f.pole([-0.0026, 0, -0.001], [-0.0026, 0, -0.005], 0.0008, 0.0008, edge!, 4);
      f.pole([0.0026, 0, -0.001], [0.0026, 0, -0.005], 0.0008, 0.0008, edge!, 4);
      f.pole([-0.0033, 0, -0.005], [0.0033, 0, -0.005], 0.0008, 0.0008, edge!, 4);
    });
    // And something of whoever it was that was so pleased with the last one.
    f.part([[0, at(0.0155, 0.0035, -0.004), [level - Math.PI / 2, 0, -0.7]], [1, at(0.0155, 0.0035, -0.004), [level - Math.PI / 2, 0, -0.7]]], () => {
      plume(f, feather!, 0.068);
    });
  },
};

const PAGE = { dots: [76, 118], size: [0.106, 0.165] } as const;
/** Whoever it was wrote down the weather, when they came on, what they did and when they went off. */
const SHIFTS = [
  ['Mon. Wind.', 'On 6.00', '2 new ties', 'Off 2.10'],
  ['Tues. Hot.', 'On 5.30', 'Keys in. 14', 'of them.', 'Off 1.15'],
  ['Wed. Fog.', 'On 6.10', 'Drain clear', 'Off 2.00'],
  // And it stops there.
  ['Thurs. Fine.', 'On 5.55', 'Lamp was lit', 'again, so I', 'went to'],
] as const;

/** Two days to a page, in pencil, with a line ruled under the first. */
function shifts(put: Put, cell: Cell, rng: Rng, days: readonly (readonly string[])[], from: number): void {
  paper(put, cell, rng, [218, 210, 184]);
  for (let y = 11; y < cell.h - 3; y += 10) for (let x = 2; x < cell.w - 2; x++) if (rng.chance(0.8)) put(cell.x + x, cell.y + y, [186, 192, 186]);
  let y = 3;
  for (const [i, day] of days.entries()) {
    for (const [k, line] of day.entries()) write(put, 'pencil', line, cell.x + from + (k === 0 ? 0 : 3), cell.y + y + k * 10, rng);
    y += day.length * 10;
    if (i === 0) for (let x = 6; x < cell.w - 12; x++) put(cell.x + x, cell.y + y + 2, [104, 98, 92]);
    y += 10;
  }
}

/** "A tin of tea gone to dust, a candle, a paperback with the cover missing, and a notebook." */
const hutShelf: FindModel = {
  cells: {
    before: [...PAGE.dots, (put, cell, rng) => shifts(put, cell, rng, SHIFTS.slice(0, 2), 5)],
    last: [...PAGE.dots, (put, cell, rng) => shifts(put, cell, rng, SHIFTS.slice(2), 10)],
    cover: [44, 66, (put, cell, rng) => {
      const worn = blotches(rng, 7);
      fillCell(put, cell, (x, y) => {
        const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
        return x < 7 ? mix([58, 40, 36], [36, 28, 28], worn(x, y)) : mix([126, 54, 44], [176, 138, 104], Math.max(0, 0.45 - edge * 0.2) + Math.max(0, worn(x, y) - 0.72) * 1.4);
      }, () => 0.93 + rng.next() * 0.12);
      letters(put, cell, 'SHIFT', 11, 15, [46, 28, 28], rng);
    }],
    pages: [6, 24, (put, cell, rng) => fillCell(put, cell, (_x, y) => (y % 2 ? [208, 198, 170] : [170, 158, 130]), () => 0.92 + rng.next() * 0.14)],
    pencil: [6, 30, (put, cell, rng) => fillCell(put, cell, (x, y) => (y < 2 ? [58, 54, 56] : y < 6 ? [206, 170, 124] : x % 3 === 0 ? [104, 34, 34] : [158, 52, 46]), () => 0.94 + rng.next() * 0.1)],
    tin: [44, 58, (put, cell, rng) => {
      const worn = blotches(rng, 6);
      fillCell(put, cell, (x, y) => {
        const line = y === 8 || y === 10 || y === 47 || y === 49;
        const own: Ink = line ? [206, 168, 88] : [34, 74, 66];
        // Worn through at the corners, and wherever it has been picked up by.
        return mix(own, [150, 116, 88], Math.max(0, 0.9 - Math.min(x, cell.w - 1 - x) * 0.4) * 0.8 + Math.max(0, worn(x, y) - 0.66) * 1.6);
      }, () => 0.94 + rng.next() * 0.1);
      for (let y = 18; y < 38; y++) for (let x = 7; x < 37; x++) put(cell.x + x, cell.y + y, [206, 184, 132], 0.95 + rng.next() * 0.1);
      letters(put, cell, 'TEA', 14, 24, [62, 34, 30], rng);
    }],
    lid: [12, 12, flat([46, 84, 74], 0.3)],
    wax: [10, 22, (put, cell, rng) => fillCell(put, cell, (x, y) => mix([232, 222, 196], [190, 170, 132], y > 17 ? 0.7 : (x * 3) % 7 < 2 ? 0.4 : 0), () => 0.94 + rng.next() * 0.1)],
    top: [4, 4, flat([240, 230, 204])],
    jar: [8, 8, flat([150, 146, 138], 0.3)],
    wick: [4, 4, flat([38, 32, 30])],
    print: [30, 46, (put, cell, rng) => {
      paper(put, cell, rng, [196, 176, 136]);
      for (let y = 8; y < cell.h - 5; y += 2) for (let x = 4; x < cell.w - (y % 12 === 0 ? 12 : 4); x++) if (rng.chance(0.62)) put(cell.x + x, cell.y + y, [122, 106, 84]);
    }],
  },
  build: (f, { before, last, cover, pages, pencil, tin, lid, wax, top, jar, wick, print }) => {
    const { shelf } = HUT;
    const { at, level } = lookingDown(shelf.down);
    const [w, h] = PAGE.size;
    const stays = (right: number, back: number, turn: number): Stage[] => [0, 1].map((by): Stage => [by, at(right, -shelf.over, back - shelf.deep), [level, turn, 0]]);
    f.part(stays(-0.165, 0.085, 0.16), () => {
      f.slab({ at: [0, 0.052, 0], size: [0.078, 0.104, 0.058], top: lid!, side: tin!, end: tin! });
      f.slab({ at: [0, 0.112, 0], size: [0.081, 0.018, 0.061], top: lid! });
    });
    // In the lid of a jar, in what has run down it.
    f.part(stays(0.145, 0.07, 0), () => {
      f.pole([0, 0, 0], [0, 0.008, 0], 0.034, 0.035, jar!, 10, jar!);
      f.pole([0, 0.008, 0], [0, 0.016, 0], 0.024, 0.014, wax!, 8);
      f.pole([0, 0.012, 0], [0.002, 0.062, 0], 0.0115, 0.0105, wax!, 8, top!);
      f.pole([0.002, 0.062, 0], [0.005, 0.071, 0], 0.0014, 0.0012, wick!, 4);
    });
    f.part(stays(0.265, 0.1, -0.3), () => f.slab({ at: [0, 0.012, 0], size: [0.11, 0.024, 0.172], top: print!, side: pages!, end: pages! }));

    const [fold, flatOn] = [-w / 2, level - Math.PI / 2];
    f.part([[0.05, at(0.02, 0.0075 - shelf.over, 0.108 - shelf.deep), [flatOn, 0, 0.12]], [0.2, at(0.02, -0.02, -0.06), [level - 1, 0, 0.08]], [0.34, [0.022, 0, 0], [-0.04, 0, 0.01]], [1, [0.022, 0, 0], [-0.04, 0, 0.01]]], () => {
      f.slab({ at: [0, 0, -0.0065], size: [w, h, 0.013], top: pages!, side: last!, end: pages!, back: cover! });
      // It does not shut on the pencil that is in it.
      f.part([[0.32, [fold, 0, 0], [0, Math.PI - 0.16, 0]], [0.68, [fold, 0, 0], [0, 0.14, 0]], [1, [fold, 0, 0], [0, 0.1, 0]]], () =>
        f.slab({ at: [-w / 2, 0, -0.002], size: [w, h, 0.004], top: pages!, side: before!, end: pages!, back: cover! }));
      f.pole([fold + 0.0044, 0.066, 0.0034], [fold + 0.0038, -0.052, 0.0034], 0.0034, 0.0034, pencil!, 6, wick!);
    });
  },
};

export const COPPERLINE_HALT: Readonly<Record<string, FindModel>> = {
  ch_the_hut_shelf: hutShelf,
  ch_the_trade: theTrade,
};
