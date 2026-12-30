/**
 * Painting a sheet a texel at a time.
 *
 * Everything drawn close to the player is cut from a small painted sheet, laid
 * out in cells, and unwrapped onto geometry that knows which cell each of its
 * faces is. These are the parts every such sheet needs.
 */

import * as THREE from 'three';
import type { Rng } from '@somemore/sim';
import type { Cell } from './tubes.js';

export type Ink = readonly [r: number, g: number, b: number];

/** Puts one texel down, counted from the top left. `k` brightens it. */
export type Put = (x: number, y: number, ink: Ink, k?: number) => void;

export const mix = (a: Ink, b: Ink, t: number): Ink => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Paints a sheet this many texels across and, if it is not square, down. Black where nothing is put. */
export function paintSheet(size: number, paint: (put: Put) => void, down = size): Uint8Array {
  const data = new Uint8Array(size * down * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  paint((x, y, [r, g, b], k = 1) => {
    if (x < 0 || y < 0 || x >= size || y >= down) return;
    // Row 0 of the sheet is its top; a texture's first row is its bottom.
    const at = ((down - 1 - y) * size + x) * 4;
    data[at] = Math.max(0, Math.min(255, Math.round(r * k)));
    data[at + 1] = Math.max(0, Math.min(255, Math.round(g * k)));
    data[at + 2] = Math.max(0, Math.min(255, Math.round(b * k)));
  });
  return data;
}

/** A painted sheet as a texture, with every texel left a square. */
export function sheetTexture(data: Uint8Array, size: number, down = size): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, size, down, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Fills a cell from a colour for each place in it. */
export function fillCell(put: Put, cell: Cell, ink: (x: number, y: number) => Ink, mottle: () => number = () => 1): void {
  for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) put(cell.x + x, cell.y + y, ink(x, y), mottle());
}

/** Soft blotches, 0 to 1, about `size` texels across. */
export function blotches(rng: Rng, size: number): (x: number, y: number) => number {
  const grid = Array.from({ length: 24 * 24 }, () => rng.next());
  const at = (i: number, j: number): number => grid[(((j % 24) + 24) % 24) * 24 + (((i % 24) + 24) % 24)]!;
  return (x, y) => {
    const [u, v] = [x / size, y / size];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [(u - i) ** 2 * (3 - 2 * (u - i)), (v - j) ** 2 * (3 - 2 * (v - j))];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

/**
 * Finds every cell a place on a square sheet, tallest first, each as high up
 * as it will go.
 *
 * Forty of them placed by hand is forty chances to paint one over another.
 */
export function layOut<Name extends string>(size: number, wants: Readonly<Record<Name, readonly [w: number, h: number]>>): Readonly<Record<Name, Cell>> {
  const cells = {} as Record<Name, Cell>;
  /** How far down each column is already full. */
  const full = new Uint16Array(size);
  const names = (Object.keys(wants) as Name[]).sort((a, b) => wants[b][1] - wants[a][1] || wants[b][0] - wants[a][0]);
  for (const name of names) {
    const [w, h] = wants[name];
    let best = { x: 0, y: Infinity };
    for (let x = 0; x + w <= size; x++) {
      const y = Math.max(...full.subarray(x, x + w));
      if (y < best.y) best = { x, y };
    }
    if (best.y + h > size) throw new Error(`no room on the sheet for ${name}`);
    full.fill(best.y + h, best.x, best.x + w);
    cells[name] = { ...best, w, h };
  }
  return cells;
}

const BARK_CRACK: Ink = [32, 25, 20];
const BARK_DARK: Ink = [58, 45, 35];
const BARK_FACE: Ink = [82, 64, 49];
const BARK_LIT: Ink = [112, 90, 69];

/**
 * Bark, in ridges.
 *
 * Long ones that run up the tree and wander into each other, dark in the gaps
 * and lit down one side, and cracked part of the way across here and there.
 * Blocks laid out in rows with a line round each, which is the easy way to draw
 * plates, come out as a brick chimney.
 */
export function paintRidges(put: Put, cell: Cell, rng: Rng, ridges: number): void {
  const mottle = (by: number): number => 1 - by / 2 + rng.next() * by;
  const wide = cell.w / ridges;
  const gaps = Array.from({ length: ridges }, (_, i) => {
    let x = i * wide;
    let open = rng.next();
    return Array.from({ length: cell.h }, () => {
      if (rng.chance(0.34)) x += rng.chance(0.5) ? 1 : -1;
      x = Math.max((i - 0.42) * wide, Math.min((i + 0.42) * wide, x));
      open = Math.max(0, Math.min(1, open + rng.range(-0.22, 0.22)));
      return { x: Math.round(x), open };
    });
  });
  gaps.forEach((gap, i) => {
    const next = gaps[(i + 1) % ridges]!;
    let tone = rng.range(0.86, 1.14);
    let crack = Math.floor(rng.next() * 16);
    for (let y = 0; y < cell.h; y++) {
      const { x: from, open } = gap[y]!;
      const to = next[y]!.x + (i + 1 === ridges ? cell.w : 0);
      const cracked = y === crack;
      if (cracked) {
        tone = rng.range(0.84, 1.18);
        crack += 9 + Math.floor(rng.next() * 24);
      }
      const torn = rng.range(0.35, 0.9);
      for (let x = from; x < to; x++) {
        const across = (x - from) / Math.max(1, to - from);
        const shut = x - from < (open > 0.6 ? 2 : 1);
        const ink = shut || (cracked && across < torn) ? BARK_CRACK
          : across > 0.72 ? BARK_LIT
          : across < 0.34 ? BARK_DARK
          : BARK_FACE;
        put(cell.x + ((x + cell.w) % cell.w), cell.y + y, ink, (shut ? 1 : tone) * mottle(0.2));
      }
    }
  });
}
