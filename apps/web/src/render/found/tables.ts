/** The underside of a table, for what has been cut into it. */

import type { Rng } from '@somemore/sim';
import type { FindMaker } from '../findMaker.js';
import { INK } from '../findParts.js';
import { wood } from '../landmarkSheet.js';
import { TABLE_TOP } from '../measures.js';
import { mix, type Ink, type Put } from '../sheet.js';
import type { Cell, Point } from '../tubes.js';

/**
 * A table from under the end of it: how far along each part of it goes, and how
 * many dots down its picture that is. All of it, and not only the part with
 * something on it, or that is on a board of its own; and the part in front of
 * them in dots of half a centimetre, which are the ones anybody will look at.
 */
const UNDER = [[0.79, 0], [0.33, 30], [-0.33, 162], [-1.11, 198]] as const;
export const UNDERSIDE = [158, UNDER[3][1]] as const;
/** Where the boards of it start, and the part of it that is in front of them. */
export const board = (i: number): number => Math.round((i * UNDERSIDE[0]) / TABLE_TOP.boards);
export const IN_FRONT = UNDER[1][1];

export function underside(f: FindMaker, cell: Cell): void {
  const { boards, every, wide } = TABLE_TOP;
  const across = (x: number): number => cell.x + (x / (boards * every) + 0.5) * cell.w;
  for (let i = 0; i < boards; i++) {
    const mid = (i - (boards - 1) / 2) * every;
    const [l, r] = [mid - wide / 2, mid + wide / 2];
    for (let j = 0; j + 1 < UNDER.length; j++) {
      const [[near, top], [far, foot]] = [UNDER[j]!, UNDER[j + 1]!];
      const [a, b, c, d]: Point[] = [[l, near, 0], [r, near, 0], [r, far, 0], [l, far, 0]];
      const uv = (x: number, y: number): Point => f.uv(across(x), cell.y + Math.max(0.5, Math.min(cell.h - 0.5, y)));
      const above: Point = [mid, (near + far) / 2, -1];
      f.triangle(a!, b!, c!, uv(l, top), uv(r, top), uv(r, foot), above);
      f.triangle(a!, c!, d!, uv(l, top), uv(r, foot), uv(l, foot), above);
    }
  }
}

/** The boards, as they are on the side that the weather does not get to. */
export function boardsUnder(put: Put, cell: Cell, rng: Rng, pale: Ink, dark: Ink, cracks: number): void {
  for (let i = 0; i < TABLE_TOP.boards; i++) {
    const own = { x: cell.x + board(i), y: cell.y, w: board(i + 1) - board(i), h: cell.h };
    wood(put, own, rng.split(`board ${i}`), pale, dark, { cracks, knots: 1 + (i % 2) });
    for (let y = 0; y < cell.h; y++) for (const x of [0, 1, own.w - 1]) put(own.x + x, own.y + y, mix(dark, INK, 0.4));
  }
}
