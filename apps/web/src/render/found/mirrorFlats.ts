/** What there is to find at Mirror Flats: under the table, behind the sign, and up the pole. */

import { blitText } from '../bitmapFont.js';
import type { FindModel } from '../findMaker.js';
import { INK, card, flat, letters, paper, penned, photograph, round } from '../findParts.js';
import { POLE_PAINTED } from '../measures.js';
import { blotches, fillCell, mix, type Ink } from '../sheet.js';
import type { Point } from '../tubes.js';
import { IN_FRONT, UNDERSIDE, board, boardsUnder, underside } from './tables.js';

/** As far back as the first, one about every ten years, and the last of them is the year before this. */
const elevenYears = (year: number): readonly number[] => [1921, 1931, 1940, 1952, 1959, 1970, 1981, 1990, 2003, 2014, year - 1];

const tableDates: FindModel = {
  cells: {
    under: [...UNDERSIDE, (put, cell, rng, { year }) => {
      boardsUnder(put, cell, rng, [158, 146, 130], [112, 100, 90], 4);
      // A hot wire, so it is black, and brown on both sides of that.
      const burned = (text: string, left: number, top: number): void => {
        const dots: [number, number][] = [];
        blitText((x, y) => dots.push([x, y]), left, top, text);
        for (const [x, y] of dots) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(cell.x + x + dx, cell.y + y + dy, [122, 84, 58], 0.9 + rng.next() * 0.16);
        for (const [x, y] of dots) put(cell.x + x, cell.y + y, [34, 20, 16]);
      };
      // Three to a row, each on a board, and no name to any of them.
      elevenYears(year).forEach((each, i) => burned(`${each}`, board(1 + (i % 3)) + 4 + (i % 2), IN_FRONT + 32 + Math.floor(i / 3) * 22 + (i % 3)));
    }],
  },
  build: (f, { under }) => underside(f, under!),
};

/** Kept behind the sign, and it is of the ramp that the sign is on. */
const rampSign: FindModel = {
  cells: {
    front: [60, 44, (put, cell, rng, when) => {
      const swell = blotches(rng, 4);
      photograph(put, cell, rng, (x, y, wide, high) => {
        const [sky, water] = [high * 0.34, high * 0.44];
        // Mountains, and then water, all the way up to the top of the concrete.
        const ridge = sky - 3 - 2.5 * Math.sin(x * 0.21) - 1.8 * Math.sin(x * 0.53 + 1);
        const boat = x > 24 && x < 46 && y > water + 5 - (x > 40 ? (x - 40) * 0.5 : 0) && y < water + 11;
        if (boat) return y < water + 7 ? [232, 226, 210] : [168, 52, 42];
        if (x > 28 && x < 34 && y > water && y <= water + 5) return y > water + 1 && x > 29 && x < 33 ? [88, 112, 126] : [232, 226, 210];
        const ramp = Math.abs(x - wide * 0.3) < 3 + (y - water - 8) * 0.9 && y > high * 0.8;
        if (ramp) return mix([178, 172, 158], [138, 134, 124], swell(x, y) * 0.8);
        if (y < ridge) return mix([112, 164, 206], [196, 214, 216], y / sky);
        if (y < water) return y < ridge + 1.5 ? [186, 176, 186] : [126, 118, 134];
        // Under the boat it is dark, and everywhere else it is broken up in lines along it.
        if (x > 25 && x < 45 && y < water + 13) return [58, 74, 92];
        const deep = mix([122, 166, 192], [42, 86, 124], (y - water) / (high - water));
        return mix(deep, [226, 236, 232], swell(x * 0.5 + 9, y * 1.9) > 0.74 ? 0.55 : 0);
      }, { faded: 0.18 + Math.min(0.5, when.ago * 0.09) });
    }],
    back: [60, 44, (put, cell, rng) => {
      paper(put, cell, rng, [220, 216, 202]);
      penned(put, cell, 'pen', ['it was', 'like this.', 'I know.'], 7, rng.split('pen'), 11);
    }],
    edge: [8, 8, flat([226, 224, 214])],
  },
  build: (f, { front, back, edge }) => {
    // Out sideways from behind the plate, and round to the front of it; and then over.
    f.part([[0.06, [0.235, 0.05, -0.016], [0, 0, 0.06]], [0.16, [0.3, 0.05, -0.014], [0, 0, 0.02]], [0.3, [0.3, 0.06, 0.05], [0, 0, -0.03]], [0.42, [0.0, 0.0, 0.11], [0, 0, 0]], [0.66, [0, 0, 0.112], [0, 0.03, 0]], [0.8, [0, 0, 0.13], [0, Math.PI - 0.02, 0]], [1, [0, 0, 0.13], [0, Math.PI, 0]]], () =>
      card(f, front!, back!, edge!, [0.29, 0.212], 0.003));
  },
};

/**
 * As high as anybody ever thought to measure, and a day. The pole is red and
 * white a hand and a half at a time; these are how high above the water each of
 * them goes up to, from under it, and where each thing on it is.
 */
const POLE = { ...POLE_PAINTED, bands: [0.127, 0.355, 0.584], first: 0.2, second: 0.47, dots: 250 } as const;

const poleMark: FindModel = {
  cells: {
    paint: [84, Math.round((POLE.to - POLE.from) * POLE.dots), (put, cell, rng) => {
      const mid = cell.w / 2;
      const [stain, chips] = [blotches(rng, 7), blotches(rng, 3)];
      const row = (high: number): number => Math.round((POLE.to - high) * POLE.dots);
      fillCell(put, cell, (x, y) => {
        const up = POLE.to - y / POLE.dots;
        const red = POLE.bands.filter((top) => up > top).length % 2 === 0;
        const own: Ink = red ? [168, 48, 38] : [208, 204, 194];
        // Stained as far up as it was ever wet, and a white line along the top of that.
        const wet = up - 0.3 - 0.03 * stain(x, 3);
        if (wet > 0) return own;
        if (wet > -0.008) return mix(own, [226, 218, 204], 0.7);
        const worn = mix(own, [112, 92, 68], Math.min(0.86, 0.3 - wet * 1.1 + 0.3 * stain(x, y)));
        return chips(x, y) > 0.76 ? mix(worn, [92, 82, 72], 0.7) : worn;
      }, () => 0.94 + rng.next() * 0.1);
      const mark = (high: number, number: string, left: number): void => {
        const gone = high < 0.3;
        const ink = mix(INK, [118, 98, 76], gone ? 0.62 : 0);
        for (let x = mid - 21; x < mid + 21; x++) for (const dy of [0, 1, 2]) if (!gone || rng.chance(0.72)) put(cell.x + x, cell.y + row(high) + dy, ink);
        letters(put, cell, number, left, row(high) - 11, ink, rng, gone ? 0.3 : 0);
      };
      mark(POLE.first, '1', mid - 3);
      mark(POLE.second, '2', mid - 3);
      // With a nail, down to what is under the paint.
      ['14 VI', '1983'].forEach((text, i) => letters(put, cell, text, mid + 1 - text.length * 3, row(POLE.second) + 6 + i * 11, [228, 212, 190], rng));
    }],
  },
  build: (f, { paint }) => {
    // Round the front of the pole, and into it past where anybody could see round to from there.
    const [r, sides, round] = [0.0778, 10, 4.2];
    const [top, foot] = [POLE.to - POLE.at, POLE.from - POLE.at];
    const at = (k: number, y: number): Point => {
      const a = (k / sides - 0.5) * round;
      const into = k === 0 || k === sides ? 0.9 : 1;
      return [Math.sin(a) * r * into, y, Math.cos(a) * r * into - r];
    };
    const u = (k: number): number => paint!.x + 0.5 + (k / sides) * (paint!.w - 1);
    const [t, b] = [paint!.y + 0.5, paint!.y + paint!.h - 0.5];
    for (let k = 0; k < sides; k++) {
      const [p, q, s, l] = [at(k, top), at(k + 1, top), at(k + 1, foot), at(k, foot)];
      const from: Point = [0, 0, -r * 2];
      f.triangle(p, q, s, f.uv(u(k), t), f.uv(u(k + 1), t), f.uv(u(k + 1), b), from);
      f.triangle(p, s, l, f.uv(u(k), t), f.uv(u(k + 1), b), f.uv(u(k), b), from);
    }
  },
};

/** In the edge of the frame now, where everybody can see it, and the sun. */
const photographShown: FindModel = {
  cells: { front: rampSign.cells['front']!, edge: rampSign.cells['edge']! },
  build: (f, { front, edge }) => card(f, front!, edge!, edge!, [0.29, 0.212], 0.003),
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const MIRROR_FLATS: Readonly<Record<string, FindModel>> = {
  mf_the_table_carving: tableDates,
  mf_the_ramp_sign: rampSign,
  mf_the_pole_mark: poleMark,
};
export const LEFT_AT_MIRROR_FLATS: Readonly<Record<string, FindModel>> = { mf_the_ramp_sign: photographShown };
