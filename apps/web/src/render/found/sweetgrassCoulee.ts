/** What there is to find at Sweetgrass Coulee. */

import type { Rng } from '@somemore/sim';
import { blitText } from '../bitmapFont.js';
import type { FindModel, Stage } from '../findMaker.js';
import { crayons, facing, flag, letters, lookingDown, paper, round, scratched, type Stroke } from '../findParts.js';
import { write } from '../handwriting.js';
import { metal } from '../landmarkSheet.js';
import { MAKERS_PLATE, RUB } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import { add, type Cell, type Point } from '../tubes.js';

const JODY = 'JODY';

/** What is round this bend, by somebody who lived on it, and how old they were. */
const drawn: Readonly<Record<'seven' | 'eight' | 'nine' | 'eleven', readonly [w: number, h: number, paint: (put: Put, cell: Cell, rng: Rng) => void]>> = (() => {
  const [GREEN, LEAF, BROWN, BLUE, YELLOW, RED, GREY, GOLD, BLACK]: Ink[] = [[62, 134, 62], [112, 158, 58], [122, 78, 46], [58, 112, 188], [236, 190, 50], [204, 62, 48], [112, 112, 116], [204, 164, 84], [52, 48, 50]];
  const page = (put: Put, cell: Cell, rng: Rng): ReturnType<typeof crayons> => {
    paper(put, cell, rng, [228, 220, 196], { down: [24] });
    return crayons(put, cell, rng);
  };
  const ring = (x: number, y: number, r: number): Stroke => round(12, [r * 2, r * 2]).concat([[0, r]]).map(([a, b]) => [x + a, y + b]);
  return {
    seven: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(GREEN!, (_x, y) => y > 22 && y < 26);
      fill(YELLOW!, (x, y) => Math.hypot(x - 8, y - 8) < 4.4);
      for (let i = 0; i < 8; i++) line(YELLOW!, [[8 + Math.sin(i * 0.785) * 6, 8 + Math.cos(i * 0.785) * 6], [8 + Math.sin(i * 0.785) * 9, 8 + Math.cos(i * 0.785) * 9]]);
      fill(BROWN!, (x, y) => x > 29 && x < 34 && y > 14 && y < 24);
      fill(GREEN!, (x, y) => Math.hypot(x - 31.5, y - 10) < 8.6);
      line(BLUE!, Array.from({ length: 15 }, (_, i): readonly [number, number] => [3 + i * 3, 27 - (i % 2) * 2]), 2);
      // The one letter that is the wrong way round.
      [...JODY].forEach((letter, i) => blitText((x, y) => put(cell.x + 7 + i * 6 + (i === 0 ? 4 - x : x), cell.y + 30 + y + [0, -1, 0, 1][i]!, RED!), 0, 0, letter));
      letters(put, cell, '7', 35, 30, RED!);
    }],
    eight: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(LEAF!, (x, y) => y > 15 && y < 28 && !(y > 18 + Math.sin(x * 0.16) * 3 && y < 24 + Math.sin(x * 0.16) * 3));
      fill(BLUE!, (x, y) => y > 18 + Math.sin(x * 0.16) * 3 && y < 24 + Math.sin(x * 0.16) * 3);
      line(BROWN!, [[12, 20], [12, 9]], 2);
      for (const [x, y] of [[6, 5], [9, 3], [15, 3], [19, 6]] as const) line(BROWN!, [[12, 11], [x, y]]);
      fill(GREEN!, (x, y) => [[5, 5], [10, 3], [15, 3], [20, 6]].some(([a, b]) => Math.hypot(x - a!, y - b!) < 3.1));
      // There was a fish in it, and it was this big.
      line(RED!, [[29, 21], [33, 18], [38, 19], [41, 22], [37, 24], [32, 23], [29, 20]]);
      line(RED!, [[29, 21], [26, 18], [26, 24], [29, 21]]);
      put(cell.x + 38, cell.y + 21, BLACK!);
      letters(put, cell, `${JODY} 8`, 6, 29, BLUE!, rng, 0.04);
    }],
    nine: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      fill(GOLD!, (x, y) => y > 24 - Math.sin(x * 0.09) * 2 && y < 28);
      line(GREY!, [[16, 26], [20, 9]]);
      line(GREY!, [[25, 26], [21, 9]]);
      for (const [a, b] of [[25, 20], [20, 15]] as const) { line(GREY!, [[16.4 + (26 - a) * 0.24, a], [24.4 - (26 - b) * 0.2, b]]); line(GREY!, [[24.6 - (26 - a) * 0.2, a], [16.4 + (26 - b) * 0.24, b]]); }
      line(BLACK!, ring(20.5, 8, 6.4));
      for (let i = 0; i < 8; i++) line(RED!, [[20.5, 8], [20.5 + Math.sin(i * 0.785) * 6, 8 + Math.cos(i * 0.785) * 6]]);
      line(GREY!, [[21, 8], [30, 7], [33, 4], [33, 11], [30, 8]]);
      // And somebody's cow.
      fill(BROWN!, (x, y) => x > 34 && x < 43 && y > 18 && y < 23);
      for (const x of [35, 37, 40, 42]) line(BROWN!, [[x, 22], [x, 26]]);
      fill(BROWN!, (x, y) => x > 42 && x < 46 && y > 15 && y < 20);
      letters(put, cell, 'Jody 9', 6, 29, GREY!, rng);
    }],
    eleven: [48, 38, (put, cell, rng) => {
      const { line, fill } = page(put, cell, rng);
      // All of it, from the top of this stone, with the far things small.
      const hill = (x: number): number => 9 - 2.4 * Math.sin(x * 0.17) - 1.4 * Math.sin(x * 0.41 + 2);
      const bank = (y: number): number => 25 + 13 * Math.sin((y - 10) * 0.19) - (y - 10) * 0.55;
      const half = (y: number): number => 1.4 + (y - 10) * 0.34;
      fill([150, 188, 218], (_x, y) => y < 7);
      fill(GOLD!, (x, y) => y > hill(x) && y < 28);
      fill(LEAF!, (x, y) => y > 17 && y < 28 && (x * 5 + y * 3) % 9 < 4);
      fill(BLUE!, (x, y) => y > 11 && y < 28 && Math.abs(x - bank(y)) < half(y));
      line(GREY!, [[39, 9], [40, 3], [41, 9]]);
      line(GREY!, ring(40, 3, 1.8));
      line(BROWN!, [[9, 19], [9, 12]], 2);
      fill(GREEN!, (x, y) => Math.hypot((x - 9.5) / 1.25, y - 9) < 5.2);
      fill(GREY!, (x, y) => Math.hypot((x - 39) / 1.6, y - 22) < 3.4 && y < 24);
      letters(put, cell, 'jody, 11', 1, 29, BLACK!, rng);
    }],
  };
})();

const TIN = [0.122, 0.026, 0.094] as const;

/** Four drawings out of one tin, each folded once, and each of them better than the last. */
const rubStone: FindModel = {
  cells: {
    lid: [44, 30, (put, cell, rng) => {
      metal(put, cell, rng, [126, 44, 36], { rust: 0.3, runs: 3 });
      for (let y = 2; y < 28; y++) for (let x = 2; x < 42; x++) if ((x === 2 || y === 2 || x === 41 || y === 27) && rng.chance(0.84)) put(cell.x + x, cell.y + y, [206, 168, 84]);
      letters(put, cell, 'PLUG', 10, 5, [222, 186, 102], rng, 0.1);
      letters(put, cell, 'CUT', 13, 16, [222, 186, 102], rng, 0.1);
    }],
    side: [44, 10, (put, cell, rng) => metal(put, cell, rng, [126, 44, 36], { rust: 0.5, runs: 6 })],
    inside: [44, 30, (put, cell, rng) => metal(put, cell, rng, [172, 158, 120], { rust: 0.26, runs: 3 })],
    plain: [24, 38, (put, cell, rng) => paper(put, cell, rng, [222, 212, 186])],
    hole: [24, 12, (put, cell, rng) => fillCell(put, cell, (x, y) => mix([22, 16, 14], [74, 56, 42], Math.hypot((x - 11.5) / 12, (y - 4) / 8) ** 2), () => 0.9 + rng.next() * 0.2)],
    ...drawn,
  },
  build: (f, { lid, side, inside, plain, hole, seven, eight, nine, eleven }) => {
    const { at, level } = lookingDown(RUB.down);
    const [w, h, d] = TIN;
    // A hand could get in under there, and whoever it was had small ones.
    f.part([[0, at(0, -0.146, -0.24), [level - Math.PI / 2 + 0.1, 0, 0]], [1, at(0, -0.146, -0.24), [level - Math.PI / 2 + 0.1, 0, 0]]], () => flag(f, hole!, round(10, [0.34, 0.17], (i) => 1 + 0.1 * Math.sin(i * 3.1)), [0.38, 0.2]));
    const out: readonly (readonly [by: number, at: Point, turn: Point])[] = [[0.05, at(0.01, -0.136, -0.285), [level, 0.3, 0]], [0.1, at(0.008, -0.136, -0.26), [level, 0.12, 0]], [0.2, at(0, -0.13, -0.12), [level, 0.06, 0]], [0.32, at(0, -0.13, -0.02), [level - 0.2, 0, 0]], [1, at(0, -0.135, -0.01), [level - 0.24, 0, 0]]];
    f.part(out, () => {
      const wall = (where: Point, size: Point): void => f.slab({ at: where, size, top: inside!, side: side!, end: side! });
      for (const s of [-1, 1]) wall([0, h / 2, (s * d) / 2], [w, h, 0.003]);
      for (const s of [-1, 1]) wall([(s * w) / 2, h / 2, 0], [0.003, h, d]);
      f.slab({ at: [0, 0.0015, 0], size: [w, 0.003, d], top: inside! });
      f.part([[0.3, [0, h, -d / 2]], [0.42, [0, h, -d / 2], [-1.9, 0, 0]], [1, [0, h, -d / 2], [-1.95, 0, 0]]], () => {
        f.slab({ at: [0, 0.003, d / 2], size: [w + 0.004, 0.006, d + 0.004], top: inside!, side: side! });
        f.panel([-w / 2 - 0.002, 0.0066, -0.002], [w + 0.004, 0, 0], [0, 0, d + 0.004], lid!, [1, 1], [0, -1, 0]);
      });
    });
    const [pw, ph] = [0.108, 0.0855];
    [seven!, eight!, nine!, eleven!].forEach((cell, i) => {
      const from = 0.38 + i * 0.1;
      const [x, y, lean] = [(i % 2 ? 1 : -1) * 0.0575, i < 2 ? 0.072 : -0.019, [0.05, -0.04, -0.03, 0.02][i]!];
      // In the tin for as long as that is shut, and lying flat.
      const shut = out.slice(0, 4).map(([by, where, turn]): Stage => [by, add(where, at(0, 0.008 + i * 0.003, 0)), [turn[0] - Math.PI / 2, 0, 0]]);
      const goes: readonly Stage[] = [...shut, [from, ...shut[3]!.slice(1)] as unknown as Stage, [from + 0.06, [x * 0.5, -0.02, 0.03], [-0.3, 0, lean]], [from + 0.15, [x, y, 0.045 + i * 0.002], [0, 0, lean]], [1, [x, y, 0.045 + i * 0.002], [0, 0, lean]]];
      f.part(goes, () => {
        const half = (right: boolean): void => f.slab({ at: [(right ? 1 : -1) * (pw / 4), 0, 0], size: [pw / 2, ph, 0.0012], top: plain!, side: { ...cell, x: cell.x + (right ? cell.w / 2 : 0), w: cell.w / 2 }, end: plain!, back: plain! });
        half(false);
        f.part([[from + 0.06, [0, 0, 0.001], [0, -3.05, 0]], [from + 0.16, [0, 0, 0]], [1, [0, 0, 0]]], () => half(true));
      });
    });
  },
};

/** Up on the stone, with something out of the river on it, so that it stays there. */
const weighedDown: FindModel = {
  cells: {
    lid: rubStone.cells['lid']!,
    side: rubStone.cells['side']!,
    cobble: [32, 20, (put, cell, rng) => {
      const [band, grit] = [blotches(rng, 9), blotches(rng, 2)];
      fillCell(put, cell, (x, y) => mix([150, 142, 130], [96, 94, 92], 0.7 * band(x * 0.4, y * 1.6) + 0.3 * grit(x, y)), () => 0.94 + rng.next() * 0.12);
    }],
  },
  build: (f, { lid, side, cobble }) => {
    const [w, h, d] = TIN;
    f.slab({ at: [0, h / 2, 0], size: [w, h, d], top: lid!, side: side!, lies: true });
    f.rock(0.008, 0.002, [0.1, 0.058, 0.078], { cell: cobble!, top: cobble!, sides: 7, from: h - 0.004, sink: 0, turn: 0.4 });
  },
};

/** How many dots of it there are to a metre. */
const DOTS_M = 1000 / 3;
/** The sheet of iron it is all on, the plate that is bolted to that, and how far down from the top of the one the other begins, in dots. */
const [SHEET, PLATE, UNDER] = [
  [Math.round(MAKERS_PLATE.wide * DOTS_M), Math.round(MAKERS_PLATE.high * DOTS_M)],
  [84, 62],
  5,
] as const;

/** Somebody who was here much later, and had been before: in the hand on the last of the drawings, with a nail. */
const BY_JODY: readonly (readonly [from: number, strokes: readonly Stroke[]])[] = [
  [0, [[[0.72, 0], [0.74, 1.14], [0.5, 1.56], [0.16, 1.5], [0.06, 1.2]]]],
  [1.02, [[[0.46, 0.7], [0.14, 0.9], [0.14, 1.34], [0.44, 1.56], [0.76, 1.36], [0.76, 0.92], [0.46, 0.7]]]],
  [1.98, [[[0.76, 0.84], [0.42, 0.74], [0.12, 1.02], [0.16, 1.46], [0.46, 1.58], [0.78, 1.36]], [[0.82, 0], [0.8, 1.58]]]],
  [3.02, [[[0.1, 0.78], [0.16, 1.3], [0.42, 1.48], [0.74, 1.24]], [[0.8, 0.76], [0.76, 1.66], [0.5, 2.1], [0.12, 2.04]]]],
];

/** Who made it, where and when. It is hung by its two top bolts, and behind it is who put it up. */
const windmillPlate: FindModel = {
  cells: {
    plate: [PLATE[0], PLATE[1], (put, cell, rng) => {
      const [GREEN, DIM, BARE]: Ink[] = [[48, 68, 58], [34, 46, 42], [190, 180, 148]];
      const grime = blotches(rng, 8);
      fillCell(put, cell, (x, y) => {
        const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
        // It was cast with a rim to it, which is as bright as the letters are.
        return edge === 2 ? BARE! : mix(GREEN!, DIM!, grime(x, y) * 0.9 + (edge < 2 ? 0.3 : 0));
      }, () => 0.94 + rng.next() * 0.12);
      const raised = (text: string, top: number, tall = 1): void => {
        const left = Math.round((cell.w - text.length * 6 + 1) / 2);
        blitText((x, y) => {
          for (let row = Math.round(y * tall); row < Math.round((y + 1) * tall); row++) {
            put(cell.x + left + x + 1, cell.y + top + row + 1, DIM!, 0.7);
            put(cell.x + left + x, cell.y + top + row, rng.chance(0.07) ? mix(BARE!, GREEN!, 0.5) : BARE!, 0.9 + rng.next() * 0.16);
          }
        }, 0, 0, text);
      };
      raised('STEADFAST', 5, 1.7);
      raised('WINDMILL CO.', 22);
      raised('HARROW FORKS', 34);
      raised('PAT. 1908', 46);
      // And two holes with nothing in them.
      for (const side of [0, 1]) {
        const [x, y] = [side ? cell.w - 8 : 7, cell.h - 9];
        for (let dy = -2; dy <= 14; dy++) for (let dx = -2; dx <= 2; dx++) {
          const off = Math.hypot(dx, dy);
          if (off < 1.6) put(cell.x + x + dx, cell.y + y + dy, [14, 14, 14]);
          else if (off < 2.9 || (dy > 0 && dy < 6 && Math.abs(dx) < 2)) put(cell.x + x + dx, cell.y + y + dy, [104, 62, 38], 0.9 + rng.next() * 0.2);
        }
      }
    }],
    back: [32, 24, (put, cell, rng) => metal(put, cell, rng, [88, 80, 72], { rust: 0.5, runs: 3 })],
    edge: [8, 8, (put, cell, rng) => metal(put, cell, rng, [70, 74, 70], { rust: 0.2, runs: 0 })],
    bolt: [12, 12, (put, cell, rng) => metal(put, cell, rng, [122, 116, 106], { rust: 0.3, runs: 0 })],
    sheet: [SHEET[0], SHEET[1], (put, cell, rng) => {
      const [DULL, DARK, NEW, NEWER, RUST]: Ink[] = [[112, 108, 102], [84, 78, 72], [160, 168, 174], [186, 194, 200], [110, 64, 38]];
      const [spangle, stain] = [blotches(rng, 5), blotches(rng, 12)];
      const left = (cell.w - PLATE[0]) / 2;
      /** How far in under the plate it is, and less than nothing where the weather could get at it. */
      const under = (x: number, y: number): number => Math.min(x - left, left + PLATE[0] - 1 - x, y - UNDER, UNDER + PLATE[1] - 1 - y);
      fillCell(put, cell, (x, y) => {
        const shut = under(x, y);
        if (shut >= 3) return mix(NEW!, NEWER!, spangle(x, y));
        if (shut >= 0) return mix(RUST!, NEW!, shut / 4 + 0.2 * stain(x, y));
        return mix(mix(DULL!, DARK!, spangle(x, y) * 0.8), RUST!, Math.max(0, stain(x, y) - 0.6) * 1.1);
      }, () => 0.95 + rng.next() * 0.1);
      // Five of them on the day, by whoever was up here with the nail.
      const cut: (readonly [number, number])[] = [];
      ['R. TULLY', 'ED OSTBY', 'W. MARSH', 'CAL TULLY', 'NELS', 'JUNE 1911'].forEach((text, i) => {
        write((x, y) => cut.push([x, y]), 'capitals', text, cell.x + Math.round(left + 15 + (i === 5 ? 12 : rng.int(-1, 2))), cell.y + UNDER + Math.round(3.6 + i * 9.3 + (i === 5 ? 1 : 0)), rng);
      });
      for (const [x, y] of cut) put(x + 1, y + 1, [214, 220, 224]);
      for (const [x, y] of cut) put(x, y, [58, 50, 48], 0.9 + rng.next() * 0.24);
      for (const side of [0, 1]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(cell.x + Math.round(side ? left + PLATE[0] - 8 : left + 7) + dx, cell.y + UNDER + PLATE[1] - 9 + dy, [18, 16, 16]);
      // And under that, where the weather is, one more.
      const size = 10.5;
      scratched(put, cell, BY_JODY.flatMap(([from, strokes]) => strokes.map((stroke) => stroke.map(([x, y]) => [20 + (from + x) * size * 1.15, UNDER + PLATE[1] + 7 + y * size] as const))), { pale: [200, 204, 204], dark: [54, 46, 42], wide: 1, rng });
    }],
  },
  build: (f, { plate, back, edge, bolt, sheet }) => {
    const [w, h] = [PLATE[0] / DOTS_M, PLATE[1] / DOTS_M];
    const top = MAKERS_PLATE.high / 2 - UNDER / DOTS_M;
    const thick = 0.007;
    f.slab({ at: [0, 0, -0.0015], size: [MAKERS_PLATE.wide, MAKERS_PLATE.high, 0.003], top: edge!, side: sheet!, end: edge!, back: back! });
    const hung: Point = [0, top, 0.001];
    f.part([[0, hung], [0.2, hung], [0.26, hung, [-0.09, 0, 0]], [0.34, hung, [-0.03, 0, 0]], [0.56, hung, [-1.62, 0, 0]], [1, hung, [-1.66, 0, 0]]], () => {
      f.slab({ at: [0, -h / 2, thick / 2], size: [w, h, thick], top: edge!, side: plate!, end: edge!, back: back! });
    });
    for (const side of [-1, 1]) {
      f.part([[0, [side * (w / 2 - 0.022), top - 0.02, thick]], [1, [side * (w / 2 - 0.022), top - 0.02, thick]]], () => facing(f, () => f.turned({ at: [0, 0, 0], profile: [[0.0105, 0], [0.0105, 0.007], [0.0085, 0.009], [0, 0.009]], sides: 6, cell: bolt!, turn: side * 0.4 })));
    }
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const SWEETGRASS_COULEE: Readonly<Record<string, FindModel>> = {
  sg_the_rub_stone: rubStone,
  sg_windmill_plate: windmillPlate,
};
export const LEFT_AT_SWEETGRASS_COULEE: Readonly<Record<string, FindModel>> = { sg_the_rub_stone: weighedDown };
