/** What there is to find at Copperline Halt: what was left on the platform in place of something else. */

import type { FindModel } from '../findMaker.js';
import { flat, lookingDown, plume, round } from '../findParts.js';
import { blitText } from '../bitmapFont.js';
import { BUTTON } from '../measures.js';
import { fillCell, mix, type Ink } from '../sheet.js';
import type { Point } from '../tubes.js';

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

export const COPPERLINE_HALT: Readonly<Record<string, FindModel>> = {
  ch_the_trade: theTrade,
};
