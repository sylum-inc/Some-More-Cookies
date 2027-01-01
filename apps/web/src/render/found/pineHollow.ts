/** What there is to find at Pine Hollow: under the table, and under the stone that wobbles. */

import { type FindModel } from '../findMaker.js';
import { INK, card, carved, letters, paper, penned, photograph } from '../findParts.js';
import { metal } from '../landmarkSheet.js';
import { blotches, mix, type Ink } from '../sheet.js';
import { add, type Point } from '../tubes.js';
import { IN_FRONT, UNDERSIDE, board, boardsUnder, underside } from './tables.js';

/** Two lobes and a point, for between two people. */
const HEART = ['.#.#.', '#####', '#####', '.###.', '..#..'] as const;

/** Crouched under a picnic table: everybody who ever sat at it, and the same two of them four times. */
const carvedInitials: FindModel = {
  cells: {
    under: [...UNDERSIDE, (put, cell, rng) => {
      boardsUnder(put, cell, rng, [158, 124, 86], [110, 82, 58], 3);
      // Each on a board, as anybody would who had to do it with their arms over their head.
      const on = (i: number, text: string, aside: number, down: number, how: Partial<Parameters<typeof carved>[5]> = {}): void => carved(put, cell, text, board(i) + aside, IN_FRONT + down, { rng, ...how });
      const old = { deep: [84, 62, 46] as Ink, lit: [164, 132, 94] as Ink };
      for (const [i, text, aside, down] of [
        [0, 'BL', 3, 9], [0, 'R', 18, 27], [0, 'JO', 9, 44], [0, '88', 5, 66], [0, 'MC', 14, 84], [0, 'KT', 4, 106], [0, 'DAN', 7, 119],
        [1, 'SAL', 4, 3], [1, 'W', 20, 58], [1, 'PJ', 10, 104], [1, '93', 6, 120],
        [2, 'TK', 5, 2], [2, '77', 15, 15], [2, 'LOU', 7, 35],
        [3, 'AB', 12, 5], [3, 'G', 5, 61], [3, 'NED', 7, 75], [3, '54', 14, 91], [3, 'V', 6, 109],
        [4, 'HH', 12, 8], [4, 'J', 4, 26], [4, 'S', 20, 33], [4, '79', 8, 50], [4, 'EW', 13, 72], [4, 'TOM', 6, 96], [4, 'RAY', 9, 113],
      ] as const) on(i, text, aside, down, old);
      HEART.forEach((row, y) => [...row].forEach((each, x) => each === '#' && put(cell.x + board(4) + 13 + x, cell.y + IN_FRONT + 62 + y, old.deep)));
      // Always the two of them, and always cut the same way.
      for (const [i, when, down] of [[1, '61', 30], [3, '64', 34], [2, '69', 54], [1, '75', 78]] as const) {
        on(i, 'EM+JR', 2, down);
        on(i, when, 9, down + 11);
      }
      // And then not. It is the palest, because it is the newest, and it took the longest.
      const alone = { deep: [62, 42, 30] as Ink, lit: [222, 186, 140] as Ink, tall: 1.5, shaky: true };
      on(2, 'EM', 10, 90, alone);
      on(2, '08', 10, 107, alone);
    }],
  },
  build: (f, { under }) => underside(f, under!),
};

/** What is in it: the place they are in, as it was, and what it says to do. */
const TIN = [0.2, 0.05, 0.124] as const;

const creekTin: FindModel = {
  cells: {
    side: [48, 12, (put, cell, rng) => {
      metal(put, cell, rng, [74, 92, 74], { rust: 0.42, runs: 6 });
      for (let x = 6; x < 42; x++) if (rng.chance(0.86)) put(cell.x + x, cell.y + 3, [188, 176, 132]);
    }],
    lid: [48, 30, (put, cell, rng) => {
      metal(put, cell, rng, [74, 92, 74], { rust: 0.36, runs: 2 });
      // An oval on it that used to have a picture in it, and the place where it was trodden on.
      for (let y = 0; y < 30; y++) for (let x = 0; x < 48; x++) {
        const d = Math.hypot((x - 24) / 19, (y - 15) / 11);
        if (d < 1 && rng.chance(0.9)) put(cell.x + x, cell.y + y, d > 0.88 ? [196, 182, 134] : [132, 74, 52], 0.9 + rng.next() * 0.16);
        const dent = Math.hypot((x - 36) / 9, (y - 21) / 7);
        if (dent < 1) put(cell.x + x, cell.y + y, y < 21 ? [40, 48, 42] : [134, 142, 120], 0.94 + rng.next() * 0.1);
      }
      letters(put, cell, 'OAT', 15, 7, [214, 200, 156], rng, 0.1);
      letters(put, cell, 'CAKES', 9, 16, [214, 200, 156], rng, 0.1);
    }],
    inside: [56, 34, (put, cell, rng) => {
      metal(put, cell, rng, [150, 148, 132], { rust: 0.12, runs: 5 });
      // Rust from the edges in, where it was shut wet.
      const eaten = blotches(rng, 5);
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) {
        const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
        const k = eaten(x, y) * 1.1 - edge * 0.13;
        if (k > 0.3) put(cell.x + x, cell.y + y, mix([126, 74, 48], [84, 50, 38], Math.min(1, k)), 0.88 + rng.next() * 0.2);
      }
    }],
    photo: [46, 36, (put, cell, rng) => photograph(put, cell, rng, (x, y, wide, high) => {
      const ground = high * 0.62;
      const trunk = [2, 8, 15, 27, 34].some((at, i) => x >= at && x < at + 1 + (i % 2) * 2);
      // The ring of it is round stones as big as a head, and not what is there now.
      const ring = Math.hypot((x - wide * 0.52) / 9, (y - high * 0.8) / 4);
      if (ring < 0.5 && y < high * 0.82) return y > high * 0.72 ? [226, 120, 46] : [240, 190, 96];
      if (ring < 1.15 && ring > 0.68) return (x + y) % 4 === 0 ? [96, 92, 88] : [176, 168, 156];
      if (y > ground) return mix([142, 94, 62], [112, 74, 52], (y * 7 + x * 3) % 5 / 5);
      if (trunk) return [72, 54, 46];
      return y < high * 0.3 ? [176, 186, 160] : [92, 112, 84];
    })],
    note: [64, 40, (put, cell, rng) => {
      paper(put, cell, rng, [214, 208, 184], { down: [31], across: [19] });
      penned(put, cell, 'pencil', ['if you find', 'this, put', 'it back.'], 6, rng);
    }],
    ticket: [16, 30, (put, cell, rng) => {
      paper(put, cell, rng, [206, 138, 86]);
      letters(put, cell, 'BUS', 0, 3, INK, rng, 0.06);
      for (let y = 15; y < 26; y += 3) for (let x = 3; x < 13; x++) if (rng.chance(0.8)) put(cell.x + x, cell.y + y, [92, 52, 40]);
      for (let y = 1; y < 30; y += 3) put(cell.x, cell.y + y, INK);
    }],
  },
  build: (f, { side, lid, inside, photo, note, ticket }) => {
    const [w, h, d] = TIN;
    // Lying flat under the stone, with one end of it showing; and then out, and up where it can be seen into.
    f.part([[0.03, [0.02, 0.002, -0.122], [0.624, 0.5, 0]], [0.07, [0.012, -0.004, -0.11], [0.624, 0.42, 0]], [0.15, [0.01, -0.07, 0.014], [0.624, 0.3, -0.04]], [0.3, [0, -0.07, 0.06], [0.5, 0, 0]], [1, [0, -0.075, 0.06], [0.46, 0, 0]]], () => {
      const wall = (at: Point, size: Point): void => f.slab({ at, size, top: inside!, side: side!, end: side! });
      wall([0, h / 2, d / 2], [w, h, 0.004]);
      wall([0, h / 2, -d / 2], [w, h, 0.004]);
      for (const s of [-1, 1]) wall([(s * w) / 2, h / 2, 0], [0.004, h, d]);
      f.slab({ at: [0, 0.002, 0], size: [w, 0.004, d], top: inside! });
      f.part([[0.34, [0, h, -d / 2]], [0.47, [0, h, -d / 2], [-1.75, 0, 0]], [1, [0, h, -d / 2], [-1.8, 0, 0]]], () => {
        // What is painted on it is only on the outside of it.
        const [lw, ld] = [w + 0.008, d + 0.008];
        f.slab({ at: [0, 0.005, d / 2], size: [lw, 0.01, ld], top: inside!, side: side! });
        f.panel([-lw / 2, 0.0106, d / 2 - ld / 2], [lw, 0, 0], [0, 0, ld], lid!, [1, 1], [0, -1, 0]);
      });
      const comesOut = (from: number, lies: Point, at: Point, turn: Point, build: () => void): void =>
        f.part([[from, lies, [-1.5, 0, 0]], [from + 0.13, add(lies, [0, 0.07, 0.01]), [-1, 0, turn[2] / 2]], [from + 0.24, at, turn], [1, at, turn]], build);
      comesOut(0.46, [-0.04, 0.016, 0], [-0.066, 0.108, 0.028], [-0.42, 0.06, 0.07], () => card(f, photo!, note!, note!, [0.118, 0.092]));
      comesOut(0.52, [0.02, 0.02, 0], [0.012, 0.118, 0.012], [-0.42, 0, -0.1], () => card(f, ticket!, ticket!, ticket!, [0.036, 0.07]));
      comesOut(0.6, [0.03, 0.026, 0], [0.072, 0.094, 0.046], [-0.42, -0.05, -0.06], () => card(f, note!, note!, note!, [0.128, 0.08]));
    });
  },
};

/** And shut again, somewhere that it does not have to be looked for. */
const tinPutBack: FindModel = {
  cells: { side: creekTin.cells['side']!, lid: creekTin.cells['lid']! },
  build: (f, { side, lid }) => {
    const [w, h, d] = TIN;
    f.slab({ at: [0, h / 2, 0], size: [w, h, d], top: side!, lies: true });
    f.slab({ at: [0, h + 0.003, 0], size: [w + 0.008, 0.014, d + 0.008], top: lid!, side: side!, lies: true });
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const PINE_HOLLOW: Readonly<Record<string, FindModel>> = {
  ph_carved_initials: carvedInitials,
  ph_creek_tin: creekTin,
};
export const LEFT_AT_PINE_HOLLOW: Readonly<Record<string, FindModel>> = { ph_creek_tin: tinPutBack };
