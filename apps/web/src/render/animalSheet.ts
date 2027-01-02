/**
 * What the animals are painted with.
 *
 * One small sheet to a campsite, with a block of it for each kind that lives
 * there, and a block is not painted until one of them comes: most nights most
 * of them do not. What goes round a body is painted by where on the body it is,
 * down the middle of its back or down the middle of its belly, because that is
 * how an animal is marked.
 */

import * as THREE from 'three';
import { Rng, hashString } from '@somemore/sim';
import type { AnimalModel, Cells } from './animalMaker.js';
import { blotches, layOut, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import type { Cell } from './tubes.js';

/** How much of the sheet one kind has. */
export const BLOCK = 64;
const ACROSS = 3;

/**
 * Its colour at a place on it: 0 along the middle of its back and 1 along the
 * middle of its belly, 0 to 1 from one end to the other, and which side.
 */
export type Coat = (round: number, along: number, side: 1 | -1, x: number, y: number) => Ink;

/** Paints something with a coat on it. `rough` is how uneven the coat is. */
export function fur(put: Put, cell: Cell, rng: Rng, coat: Coat, rough = 0.2): void {
  const [big, small] = [blotches(rng, 7), blotches(rng, 2.7)];
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      const u = ((x + 0.5) / cell.w) * 2 - 1;
      const tone = 1 + rough * (0.55 * big(x, y) + 0.45 * small(x + 31, y) - 0.5) * 1.6;
      put(cell.x + x, cell.y + y, coat(Math.abs(u), (y + 0.5) / cell.h, u < 0 ? -1 : 1, x, y), tone);
    }
  }
}

/** 0 to 1 as `x` goes from `from` to `to`, and round at both ends. */
export function ease(from: number, to: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Dark above and pale below, which is most of them. */
export const counter = (back: Ink, side: Ink, belly: Ink, from = 0.6): Coat => (round) =>
  round < from ? mix(back, side, ease(0, from, round)) : mix(side, belly, ease(from, Math.min(1, from + 0.24), round));

/** All one colour. */
export const plain = (ink: Ink): Coat => () => ink;

/** An eye by day: dark, with one wet place on its upper side, and a ring of colour round it if it has one. */
export function paintEye(put: Put, cell: Cell, ring: Ink = [18, 14, 14]): void {
  const inside = (n: number): boolean => n > 0 && n < 3;
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) put(cell.x + x, cell.y + y, x === 1 && y === 1 ? [176, 174, 168] : inside(x) && inside(y) ? [18, 14, 14] : ring);
  }
}

export class AnimalSheet {
  readonly texture: THREE.DataTexture;
  readonly page: { readonly w: number; readonly h: number };
  private readonly blocks = new Map<string, Cells>();

  /** Room for this many kinds. */
  constructor(private readonly kinds: number) {
    this.page = { w: BLOCK * ACROSS, h: BLOCK * Math.max(1, Math.ceil(kinds / ACROSS)) };
    this.texture = sheetTexture(new Uint8Array(this.page.w * this.page.h * 4).fill(255), this.page.w, this.page.h);
  }

  /** Where everything one of these wants is, painted if it had not been. */
  cells(id: string, model: AnimalModel): Cells {
    const known = this.blocks.get(id);
    if (known) return known;
    const slot = this.blocks.size;
    if (slot >= this.kinds) throw new Error(`no room on the sheet for ${id}`);
    const [left, top] = [(slot % ACROSS) * BLOCK, Math.floor(slot / ACROSS) * BLOCK];
    const own = layOut(BLOCK, model.wants);
    const painted = paintSheet(BLOCK, (put) => model.paint(put, own, new Rng(hashString(`coat:${id}`))));
    const data = this.texture.image.data as Uint8Array;
    for (let row = 0; row < BLOCK; row++) {
      // The first row of a texture is its bottom, in the block and in the sheet.
      const to = ((this.page.h - top - BLOCK + row) * this.page.w + left) * 4;
      data.set(painted.subarray(row * BLOCK * 4, (row + 1) * BLOCK * 4), to);
    }
    this.texture.needsUpdate = true;
    const cells = Object.fromEntries(Object.entries(own).map(([name, cell]) => [name, { ...cell, x: cell.x + left, y: cell.y + top }]));
    this.blocks.set(id, cells);
    return cells;
  }
}
