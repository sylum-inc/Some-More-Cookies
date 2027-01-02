/**
 * What the small things are painted with, and the few flat shapes most of them
 * come down to: a page, a card, a stone with something cut into it.
 *
 * `findMaker.ts` has the parts that move, and `found/` the things.
 */

import type { Rng } from '@somemore/sim';
import { blitText } from './bitmapFont.js';
import type { FindMaker } from './findMaker.js';
import { widthOf, write } from './handwriting.js';
import type { Flat } from './landmarkMaker.js';
import { blotches, fillCell, mix, type Ink, type Put } from './sheet.js';
import type { Cell, Point } from './tubes.js';

export const INK: Ink = [26, 24, 24];

/* --- What they are painted with ------------------------------------------- */

export const flat = (ink: Ink, rough = 0.1) => (put: Put, cell: Cell, rng: Rng): void => fillCell(put, cell, () => ink, () => 1 - rough / 2 + rng.next() * rough);

/** Paper that has been somewhere damp: brown at its edges, and darker along wherever it was folded. */
export function paper(put: Put, cell: Cell, rng: Rng, ground: Ink = [214, 204, 178], { across = [] as readonly number[], down = [] as readonly number[] } = {}): void {
  const damp = blotches(rng, 9);
  fillCell(put, cell, (x, y) => {
    const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
    const k = Math.max(0, 0.5 - edge * 0.16) + Math.max(0, damp(x, y) - 0.55) * 0.9;
    const fold = across.includes(y) || down.includes(x) ? 0.34 : across.includes(y - 1) || down.includes(x - 1) ? -0.12 : 0;
    return mix(ground, [136, 112, 78], Math.max(0, k + fold) * 0.8);
  }, () => 0.96 + rng.next() * 0.07);
}

/** Letters, in whatever it is that they are in. */
export function letters(put: Put, { x, y }: Cell, text: string, left: number, top: number, ink: Ink, rng?: Rng, worn = 0): void {
  blitText((px, py) => {
    if (!rng || !rng.chance(worn)) put(x + px, y + py, ink, rng ? 0.92 + rng.next() * 0.16 : 1);
  }, left, top, text);
}

/**
 * And cut into it: dark where the knife went, and the far side of the cut in the
 * light. `tall` is each letter that much taller than it is, for what is read from
 * low down; `shaky` is in the hand.
 */
export function carved(put: Put, cell: Cell, text: string, left: number, top: number, { deep = [44, 30, 24] as Ink, lit = [178, 142, 104] as Ink, tall = 1, shaky = false, rng }: { deep?: Ink; lit?: Ink; tall?: number; shaky?: boolean; rng: Rng }): void {
  const dots: [number, number][] = [];
  [...text].forEach((each, i) => {
    const [aside, off] = shaky ? [rng.int(-1, 1), rng.int(-1, 2)] : [0, 0];
    blitText((px, py) => {
      for (let y = Math.round(py * tall); y < Math.round((py + 1) * tall); y++) dots.push([left + i * 6 + px + aside + (shaky && y > 6 * tall ? 1 : 0), top + y + off]);
    }, 0, 0, each);
  });
  for (const [x, y] of dots) put(cell.x + x + 1, cell.y + y + 1, lit);
  for (const [x, y] of dots) put(cell.x + x, cell.y + y, deep, 0.9 + rng.next() * 0.2);
}

/** In somebody's own handwriting, in the middle of it, from this far down. */
export function penned(put: Put, cell: Cell, hand: 'pencil' | 'pen' | 'capitals' | 'ink', lines: readonly string[], top: number, rng: Rng, every = 10): void {
  lines.forEach((text, i) => write(put, hand, text, cell.x + Math.round((cell.w - widthOf(hand, text)) / 2), cell.y + top + i * every, rng));
}

/** A photograph: a white edge, and everything in it gone the way that colours go. */
export function photograph(put: Put, cell: Cell, rng: Rng, shows: (x: number, y: number, wide: number, high: number) => Ink, { edge = 3, faded = 0.3 } = {}): void {
  const [wide, high] = [cell.w - edge * 2, cell.h - edge * 2];
  const spots = blotches(rng, 7);
  fillCell(put, cell, (x, y) => {
    const [px, py] = [x - edge, y - edge];
    const own = px < 0 || py < 0 || px >= wide || py >= high ? ([222, 214, 196] as Ink) : mix(shows(px, py, wide, high), [196, 150, 104], faded);
    return mix(own, [150, 128, 92], Math.max(0, spots(x, y) - 0.72) * 1.4);
  }, () => 0.96 + rng.next() * 0.08);
}

/** One line of something done by hand: from place to place, in dots. */
export type Stroke = readonly Flat[];

/** The letters and figures anybody has scratched into anything, as the hand goes: a letter is one across, and a bit more than half as much again down. */
const BY_HAND: Readonly<Record<string, readonly Stroke[]>> = {
  L: [[[0.1, 0], [0.05, 1.56], [0.88, 1.5]]],
  O: [[[0.52, 0.02], [0.14, 0.4], [0.1, 1.1], [0.46, 1.57], [0.88, 1.16], [0.92, 0.44], [0.52, 0.02]]],
  K: [[[0.1, 0], [0.15, 1.6]], [[0.94, 0.05], [0.16, 0.84], [0.98, 1.6]]],
  0: [[[0.5, 0], [0.12, 0.5], [0.16, 1.2], [0.5, 1.58], [0.86, 1.1], [0.84, 0.4], [0.5, 0]]],
  2: [[[0.1, 0.36], [0.46, 0], [0.86, 0.32], [0.72, 0.82], [0.08, 1.56], [0.94, 1.52]]],
  5: [[[0.9, 0.04], [0.2, 0.06], [0.14, 0.72], [0.66, 0.66], [0.92, 1.1], [0.6, 1.56], [0.08, 1.42]]],
};

/** How that is written, from the top left of it: so many dots to a letter, and so many from one to the next. */
export const byHand = (text: string, [left, top]: Flat, size: number, every: number): Stroke[] =>
  [...text].flatMap((letter, i) => (BY_HAND[letter] ?? []).map((stroke) => stroke.map(([x, y]): Flat => [left + i * every + x * size, top + y * size])));

/** Scratched through the skin of a thing, to what is paler underneath. It is as wide as what it was done with, and no line of it is quite straight. */
export function scratched(put: Put, cell: Cell, strokes: readonly Stroke[], { pale, dark, wide = 2, rng }: { pale: Ink; dark: Ink; wide?: number; rng: Rng }): void {
  const through: Flat[] = [];
  for (const stroke of strokes) {
    const slip = rng.range(0, 6);
    for (let i = 0; i + 1 < stroke.length; i++) {
      const [[x0, y0], [x1, y1]] = [stroke[i]!, stroke[i + 1]!];
      const long = Math.hypot(x1 - x0, y1 - y0);
      for (let k = 0; k <= long; k += 0.5) through.push([x0 + ((x1 - x0) * k) / long + 0.5 * Math.sin(k * 0.3 + slip), y0 + ((y1 - y0) * k) / long + 0.5 * Math.sin(k * 0.23 + slip * 2)]);
    }
  }
  const dots = (off: number, ink: Ink): void => {
    for (const [x, y] of through) for (let dx = 0; dx < wide; dx++) for (let dy = 0; dy < wide; dy++) {
      const [px, py] = [Math.round(x) + dx + off, Math.round(y) + dy + off];
      if (px >= 0 && py >= 0 && px < cell.w && py < cell.h) put(cell.x + px, cell.y + py, ink, 0.88 + rng.next() * 0.2);
    }
  };
  dots(1, dark);
  dots(0, pale);
}

/** Wax crayon, in the hand of whoever it is: it skips where the paper is smooth, and is never quite where the last line was. */
export function crayons(put: Put, cell: Cell, rng: Rng): { readonly line: (ink: Ink, points: Stroke, thick?: number) => void; readonly fill: (ink: Ink, inside: (x: number, y: number) => boolean) => void } {
  const dot = (x: number, y: number, ink: Ink): void => {
    const [px, py] = [Math.round(x), Math.round(y)];
    if (px < 1 || py < 1 || px >= cell.w - 1 || py >= cell.h - 1 || rng.chance(0.1)) return;
    put(cell.x + px, cell.y + py, ink, 0.86 + rng.next() * 0.28);
  };
  return {
    line: (ink, points, thick = 1) => {
      for (let i = 0; i + 1 < points.length; i++) {
        const [[x0, y0], [x1, y1]] = [points[i]!, points[i + 1]!];
        const long = Math.max(0.5, Math.hypot(x1 - x0, y1 - y0));
        for (let k = 0; k <= long; k += 0.5) for (let t = 0; t < thick; t++) dot(x0 + ((x1 - x0) * k) / long + t, y0 + ((y1 - y0) * k) / long + (t % 2), ink);
      }
    },
    fill: (ink, inside) => {
      // To and fro across it, all one way, with paper between.
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) if (inside(x, y) && (x * 2 + y * 3) % 7 > 1) dot(x, y, ink);
    },
  };
}

/* --- What they are made with ---------------------------------------------- */

/** One flat thing, this big, square to whoever is looking and with its middle at `at`. */
export const face = (f: FindMaker, cell: Cell, [w, h]: readonly [number, number], at: Point = [0, 0, 0]): void =>
  f.panel([at[0] - w / 2, at[1] + h / 2, at[2]], [w, 0, 0], [0, -h, 0], cell, [1, 1], [at[0], at[1], at[2] - 1]);

/** And one with something on the back of it, read by turning it over from one side to the other. */
export const card = (f: FindMaker, front: Cell, back: Cell, edge: Cell, [w, h]: readonly [number, number], thick = 0.002): void =>
  f.slab({ at: [0, 0, 0], size: [w, h, thick], top: edge, side: front, end: edge, back });

/** A flat thing with as many corners as it has, square to whoever is looking, and its picture on it by where each of them is. */
export function flag(f: FindMaker, cell: Cell, outline: readonly Flat[], [w, h]: readonly [number, number], z = 0): void {
  const uv = ([x, y]: Flat): Point => f.uv(cell.x + 0.5 + (x / w + 0.5) * (cell.w - 1), cell.y + 0.5 + (0.5 - y / h) * (cell.h - 1));
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    f.triangle([x, y, z], [nx, ny, z], [0, 0, z], uv([x, y]), uv([nx, ny]), uv([0, 0]), [0, 0, z - 1]);
  });
}

/** And the edge of one that is as thick as that, going back from it. */
export function rim(f: FindMaker, cell: Cell, outline: readonly Flat[], z: number, thick: number): void {
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    f.panel([x, y, z], [nx - x, ny - y, 0], [0, 0, -thick], cell, [1, 1], [0, 0, z - thick / 2]);
  });
}

/** What is made lying flat, stood up to face them: what was the top of it is the front. */
export const facing = (f: FindMaker, build: () => void): void => f.part([[0, [0, 0, 0], [Math.PI / 2, 0, 0]], [1, [0, 0, 0], [Math.PI / 2, 0, 0]]], build);

/**
 * For something looked down at, that far down. Where what is so far to the right
 * of it, so far up and so far towards them comes in its picture, and `level`,
 * which is how whatever stands or lies flat there is turned.
 */
export const lookingDown = (down: number): { readonly at: (right: number, up: number, near: number) => Point; readonly level: number } => ({
  at: (right, up, near) => [right, up * Math.cos(down) - near * Math.sin(down), up * Math.sin(down) + near * Math.cos(down)],
  level: down,
});

/** Round, or near enough: this many corners, each as far out as it comes. */
export const round = (sides: number, [w, h]: readonly [number, number], out: (i: number) => number = () => 1): Flat[] =>
  Array.from({ length: sides }, (_, i): Flat => {
    const a = (i / sides) * Math.PI * 2;
    return [Math.sin(a) * out(i) * (w / 2), Math.cos(a) * out(i) * (h / 2)];
  });

/** So far up a feather, as much of it as is to the one side of its quill, and as much as is to the other, for one that is one long. */
const PLUME = [[0.5, 0, 0], [0.4, 0.053, 0.074], [0.18, 0.076, 0.106], [-0.03, 0.074, 0.097], [-0.2, 0.056, 0.068], [-0.3, 0.012, 0.015], [-0.5, 0.009, 0.009]] as const;

/** A feather, lying face up with the end of its quill towards them, and a curl in it, so that it lies on its two ends. */
export function plume(f: FindMaker, cell: Cell, long: number): void {
  const on = (x: number, y: number): Point => [x * long, y * long, (0.06 - 0.27 * y * y - 2.7 * x * x) * long];
  const uv = (x: number, y: number): Point => f.uv(cell.x + 0.5 + (x / 0.212 + 0.5) * (cell.w - 1), cell.y + 0.5 + (0.5 - y) * (cell.h - 1));
  for (let i = 0; i + 1 < PLUME.length; i++) {
    const [[y0, l0, r0], [y1, l1, r1]] = [PLUME[i]!, PLUME[i + 1]!];
    for (const [a0, b0, a1, b1] of [[-l0, 0, -l1, 0], [0, r0, 0, r1]] as const) {
      f.triangle(on(a0, y0), on(b0, y0), on(b1, y1), uv(a0, y0), uv(b0, y0), uv(b1, y1), [0, 0, -1]);
      f.triangle(on(a0, y0), on(b1, y1), on(a1, y1), uv(a0, y0), uv(b1, y1), uv(a1, y1), [0, 0, -1]);
    }
  }
}
