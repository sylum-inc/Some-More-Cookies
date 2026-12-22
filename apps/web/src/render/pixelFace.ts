/**
 * The pixel face, as a typeface the browser can set.
 *
 * The booklets have been lettered in `GLYPHS` since the overlays moved into
 * the buffer, by drawing it on a canvas a dot at a time. Everything that had to
 * stay real text, because it wraps, or is announced, or is a button's name, was
 * still in whatever Courier the machine had: thin grey type over a world made
 * of squares.
 *
 * So the same rows are made into a font when the page starts, and the page sets
 * it like any other. Nothing is downloaded and there is no font file anywhere
 * (ADR-0002): this is `GLYPHS` with a table of contents. If a browser will not
 * have it, the Courier behind it in `FONT_STACK.pixel` is what they had before.
 */

import { BASELINE_ROW, CELL_HEIGHT, CELL_WIDTH, DEFAULT_TRACKING, SUPPORTED_CHARACTERS, glyphFor } from './bitmapFont.js';

export const PIXEL_FAMILY = 'Some More';
/** Pixels of the face to its em, so that ten CSS pixels of type is one to one. */
export const FACE_EM = 10;
/** Font units to a pixel. */
const U = 100;
/** Between two words, less the pixel that follows every letter. */
const SPACE = 2;

/** Big-endian, which is the only thing a font file ever is. */
class Bytes {
  private readonly at: number[] = [];
  get length(): number {
    return this.at.length;
  }
  u8(...all: number[]): this {
    for (const n of all) this.at.push(n & 255);
    return this;
  }
  u16(...all: number[]): this {
    for (const n of all) this.u8(n >> 8, n);
    return this;
  }
  u32(...all: number[]): this {
    for (const n of all) this.u8(n >>> 24, n >>> 16, n >>> 8, n);
    return this;
  }
  text(s: string): this {
    for (const c of s) this.u8(c.charCodeAt(0));
    return this;
  }
  add(more: Bytes): this {
    for (const n of more.at) this.at.push(n);
    return this;
  }
  pad(to: number): this {
    while (this.at.length % to !== 0) this.at.push(0);
    return this;
  }
  sum(): number {
    let total = 0;
    for (let i = 0; i < this.at.length; i += 4) {
      total = (total + (((this.at[i]! << 24) | ((this.at[i + 1] ?? 0) << 16) | ((this.at[i + 2] ?? 0) << 8) | (this.at[i + 3] ?? 0)) >>> 0)) >>> 0;
    }
    return total;
  }
  buffer(): ArrayBuffer {
    return Uint8Array.from(this.at).buffer;
  }
}

/** A letter as boxes, each as wide as its run and as deep as the run repeats. */
function boxes(bits: Uint8Array, left: number): { x: number; y: number; w: number; h: number }[] {
  const all: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < CELL_HEIGHT; y += 1) {
    for (let x = 0; x < CELL_WIDTH; x += 1) {
      if (bits[y * CELL_WIDTH + x] !== 1 || (x > 0 && bits[y * CELL_WIDTH + x - 1] === 1)) continue;
      let w = 1;
      while (x + w < CELL_WIDTH && bits[y * CELL_WIDTH + x + w] === 1) w += 1;
      const above = all.find((b) => b.x === x - left && b.w === w && b.y + b.h === y);
      if (above) above.h += 1;
      else all.push({ x: x - left, y, w, h: 1 });
    }
  }
  return all;
}

/** One letter's outline, and nothing at all for a space. */
function outline(bits: Uint8Array, left: number): Bytes {
  const all = boxes(bits, left);
  const out = new Bytes();
  if (all.length === 0) return out;
  const top = (y: number): number => (BASELINE_ROW + 1 - y) * U;
  out.u16(
    all.length,
    Math.min(...all.map((b) => b.x)) * U,
    Math.min(...all.map((b) => top(b.y + b.h))),
    Math.max(...all.map((b) => b.x + b.w)) * U,
    Math.max(...all.map((b) => top(b.y))),
  );
  all.forEach((_, i) => out.u16(i * 4 + 3));
  out.u16(0);
  for (let i = 0; i < all.length * 4; i += 1) out.u8(1);
  // Clockwise, which is the side of the line that is ink.
  const corners = all.flatMap((b) => {
    const [x0, x1, y0, y1] = [b.x * U, (b.x + b.w) * U, top(b.y + b.h), top(b.y)];
    return [[x0, y0], [x0, y1], [x1, y1], [x1, y0]] as const;
  });
  for (const axis of [0, 1] as const) {
    let was = 0;
    for (const corner of corners) {
      out.u16(corner[axis] - was);
      was = corner[axis];
    }
  }
  return out.pad(4);
}

/** The whole face, ready to hand to `new FontFace`. */
export function pixelFace(): ArrayBuffer {
  const letters = [...SUPPORTED_CHARACTERS]
    .filter((c) => c.length === 1)
    .sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
  // Glyph nought is the one a font has to have for what it has not got.
  const glyphs = [glyphFor('￾'), ...letters.map(glyphFor)];
  const glyf = new Bytes();
  const loca = new Bytes().u32(0);
  const hmtx = new Bytes();
  let points = 0;
  let contours = 0;
  for (const glyph of glyphs) {
    const blank = glyph.inkLeft < 0;
    const drawn = boxes(glyph.bits, 0).length;
    [contours, points] = [Math.max(contours, drawn), Math.max(points, drawn * 4)];
    glyf.add(outline(glyph.bits, Math.max(0, glyph.inkLeft)));
    loca.u32(glyf.length);
    hmtx.u16((blank ? SPACE + DEFAULT_TRACKING : glyph.inkRight - glyph.inkLeft + 1 + DEFAULT_TRACKING) * U, 0);
  }

  // Runs of letters whose codes follow on, each a piece of the map.
  const runs: { from: number; to: number; glyph: number }[] = [];
  letters.forEach((letter, i) => {
    const code = letter.charCodeAt(0);
    const last = runs.at(-1);
    if (last && last.to === code - 1) last.to = code;
    else runs.push({ from: code, to: code, glyph: i + 1 });
  });
  runs.push({ from: 0xffff, to: 0xffff, glyph: 0 });
  const half = 2 ** Math.floor(Math.log2(runs.length));
  const map = new Bytes().u16(4, 16 + runs.length * 8, 0, runs.length * 2, half * 2, Math.log2(half), (runs.length - half) * 2);
  map.u16(...runs.map((r) => r.to), 0, ...runs.map((r) => r.from));
  map.u16(...runs.map((r) => (r.from === 0xffff ? 1 : r.glyph - r.from)), ...runs.map(() => 0));

  const names = [PIXEL_FAMILY, 'Regular', PIXEL_FAMILY, PIXEL_FAMILY, '1.0', PIXEL_FAMILY.replace(' ', '')];
  const name = new Bytes().u16(0, names.length, 6 + names.length * 12);
  const said = new Bytes();
  names.forEach((text, i) => {
    name.u16(3, 1, 0x409, i + 1, text.length * 2, said.length);
    for (const c of text) said.u16(c.charCodeAt(0));
  });
  name.add(said);

  const [up, down, widest] = [8 * U, 2 * U, (CELL_WIDTH + DEFAULT_TRACKING) * U];
  const head = new Bytes()
    .u16(1, 0, 1, 0)
    .u32(0, 0x5f0f3cf5)
    .u16(3, FACE_EM * U)
    .u32(0, 0, 0, 0)
    .u16(0, -down, widest, up, 0, FACE_EM, 2, 1, 0);
  const tables: [string, Bytes][] = [
    [
      'OS/2',
      new Bytes()
        .u16(4, 5 * U, 400, 5, 0, 5 * U, 5 * U, 0, U, 5 * U, 5 * U, 0, 3 * U, U, 3 * U, 0)
        .u8(...new Array<number>(10).fill(0))
        .u32(3, 0, 0, 0)
        .text('NONE')
        .u16(0x40, letters[0]!.charCodeAt(0), letters.at(-1)!.charCodeAt(0), up, -down, 0, up, down)
        .u32(1, 0)
        .u16(5 * U, 7 * U, 0, 32, 1),
    ],
    ['cmap', new Bytes().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20).add(map)],
    ['glyf', glyf],
    ['head', head],
    ['hhea', new Bytes().u16(1, 0, up, -down, 0, widest, 0, 0, CELL_WIDTH * U, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length)],
    ['hmtx', hmtx],
    ['loca', loca],
    ['maxp', new Bytes().u16(1, 0, glyphs.length, points, contours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
    ['name', name],
    ['post', new Bytes().u32(0x30000, 0).u16(-U, U).u32(0, 0, 0, 0, 0)],
  ];

  const file = new Bytes().u32(0x10000).u16(tables.length, 128, 3, tables.length * 16 - 128);
  let at = 12 + tables.length * 16;
  for (const [tag, table] of tables) {
    file.text(tag).u32(table.sum(), at, table.length);
    at += Math.ceil(table.length / 4) * 4;
  }
  for (const [, table] of tables) file.add(table).pad(4);
  const whole = file.buffer();
  // The sum of the file with this left out, taken from a number that says so.
  const headAt = 12 + tables.length * 16 + tables.slice(0, 3).reduce((n, [, t]) => n + Math.ceil(t.length / 4) * 4, 0);
  new DataView(whole).setUint32(headAt + 8, (0xb1b0afba - file.sum()) >>> 0);
  return whole;
}

/** Puts the face on the page. A browser that will not have it keeps its Courier. */
export function installPixelFace(): void {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return;
  const face = new FontFace(PIXEL_FAMILY, pixelFace());
  document.fonts.add(face);
  face.load().catch(() => document.fonts.delete(face));
}
