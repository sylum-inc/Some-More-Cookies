/**
 * Wood that somebody has stacked: in rows, each row in the dips of the one under
 * it, with the ends of it towards whoever comes for it.
 *
 * It used to be eight logs put down in the same three places along their own
 * length, so they were mostly inside each other.
 */

import type { FuelGrade, FuelPatch } from '@somemore/sim';

/** How far apart the pieces are, and the rows, and how far off whatever they lie on the first of those is, metres; and how many rows there are before it gets wider instead. */
interface Rows {
  readonly apart: number;
  readonly up: number;
  readonly first: number;
  readonly high: number;
}

const ROWS: Readonly<Record<FuelGrade, Rows>> = {
  log: { apart: 0.142, up: 0.112, first: 0.062, high: 5 },
  kindling: { apart: 0.066, up: 0.05, first: 0.028, high: 5 },
  tinder: { apart: 0.05, up: 0.036, first: 0.02, high: 5 },
};

/** How long a piece of each is, and how thick. */
export const STACKED_M: Readonly<Record<FuelGrade, readonly [long: number, thick: number]>> = { log: [0.55, 0.07], kindling: [0.38, 0.032], tinder: [0.24, 0.02] };

/** One piece of it: where its middle is, which way round it lies, and how far over it has rolled. */
export interface StackedPiece {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY: number;
  readonly tilt: number;
  readonly scale: number;
}

interface Stack {
  readonly x: number;
  /** How high what it lies on is. */
  readonly y: number;
  readonly z: number;
  /** Which way the ends of it look: a bearing. */
  readonly rotation: number;
}

/** How many there are in the bottom row, for that many in all. */
function widest(stock: number, high: number): number {
  let wide = 1;
  while (inRows(wide, high) < stock) wide++;
  return wide;
}

/** How many that many in the bottom row come to, with one fewer in each over it. */
const inRows = (wide: number, high: number): number => Array.from({ length: Math.min(wide, high) }, (_, row) => wide - row).reduce((sum, n) => sum + n, 0);

/** Every piece that is left of so many. What has been taken was on the top. */
export function stacked({ x, y, z, rotation }: Stack, grade: FuelGrade, stock: number, left = stock): StackedPiece[] {
  const { apart, up, first, high } = ROWS[grade];
  const k = apart / ROWS.log.apart;
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  const pieces: StackedPiece[] = [];
  for (let row = 0, across = widest(stock, high); across > 0 && pieces.length < left; row++, across--) {
    for (let i = 0; i < across && pieces.length < left; i++) {
      const n = pieces.length;
      const wobble = Math.sin(n * 12.9) * 0.5;
      const [along, aside] = [wobble * 0.07, (i - (across - 1) / 2) * apart + wobble * 0.012 * k];
      pieces.push({
        x: x + cos * along - sin * aside,
        y: y + first + row * up,
        z: z + sin * along + cos * aside,
        rotationY: wobble * 0.11 - rotation,
        // Rolled, because about X is along it: on a split face, or bark up.
        tilt: [0.7, -0.74, 2.5, -0.68, 0.76, -2.45][n % 6]!,
        scale: 0.96 + wobble * 0.08,
      });
    }
  }
  return pieces;
}

/** All there is of a patch that somebody has stacked, on ground that high. */
export const stackOf = ({ x, z, stacked: how, grade, stock, remaining }: FuelPatch, ground: number): StackedPiece[] =>
  how ? stacked({ x, y: ground + how.upM, z, rotation: how.rotation }, grade, stock, remaining) : [];
