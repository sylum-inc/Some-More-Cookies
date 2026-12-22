import { describe, expect, it } from 'vitest';

import { CELL_HEIGHT, CELL_WIDTH, SUPPORTED_CHARACTERS, glyphFor, measureText } from '../src/render/bitmapFont.js';
import { FACE_EM, pixelFace } from '../src/render/pixelFace.js';

/** The file, opened the way a browser opens one. */
const file = new DataView(pixelFace());
const tables = new Map<string, { at: number; length: number; sum: number }>();
for (let i = 0; i < file.getUint16(4); i += 1) {
  const at = 12 + i * 16;
  const tag = String.fromCharCode(...[0, 1, 2, 3].map((k) => file.getUint8(at + k)));
  tables.set(tag, { sum: file.getUint32(at + 4), at: file.getUint32(at + 8), length: file.getUint32(at + 12) });
}
const start = (tag: string): number => tables.get(tag)!.at;

function glyphOf(code: number): number {
  const at = start('cmap') + 20;
  const n = file.getUint16(at + 6) / 2;
  for (let i = 0; i < n; i += 1) {
    if (code > file.getUint16(at + 14 + i * 2)) continue;
    const from = file.getUint16(at + 16 + n * 2 + i * 2);
    return code < from ? 0 : (code + file.getUint16(at + 16 + n * 4 + i * 2)) & 0xffff;
  }
  return 0;
}

/** What a letter's outline fills in, back on the five by nine cell. */
function filled(glyph: number): string[] {
  const rows = Array.from({ length: CELL_HEIGHT }, () => new Array<string>(CELL_WIDTH).fill('.'));
  const [from, to] = [file.getUint32(start('loca') + glyph * 4), file.getUint32(start('loca') + glyph * 4 + 4)];
  if (from !== to) {
    const at = start('glyf') + from;
    const n = file.getInt16(at);
    const xs = at + 10 + n * 2 + 2 + n * 4;
    let [x, y] = [0, 0];
    for (let c = 0; c < n; c += 1) {
      const corners: [number, number][] = [];
      for (let k = 0; k < 4; k += 1) {
        x += file.getInt16(xs + (c * 4 + k) * 2);
        y += file.getInt16(xs + (n * 4 + c * 4 + k) * 2);
        corners.push([x / 100, y / 100]);
      }
      const [x0, x1] = [Math.min(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[1]))];
      for (let row = 7 - y1; row < 7 - y0; row += 1) for (let col = x0; col < x1; col += 1) rows[row]![col] = '#';
    }
  }
  return rows.map((row) => row.join(''));
}

describe('the pixel face as a typeface', () => {
  it('has every letter the game has drawn, dot for dot', () => {
    for (const letter of SUPPORTED_CHARACTERS) {
      const code = letter.charCodeAt(0);
      const glyph = glyphOf(code);
      expect(glyph, letter).toBeGreaterThan(0);
      const drawn = glyphFor(letter);
      const left = Math.max(0, drawn.inkLeft);
      expect(filled(glyph), letter).toEqual(drawn.rows.map((row) => row.slice(left).padEnd(CELL_WIDTH, '.')));
    }
  });

  it('leaves what it has not got to the type behind it', () => {
    expect(glyphOf('ж'.charCodeAt(0))).toBe(0);
    expect(glyphOf('花'.charCodeAt(0))).toBe(0);
  });

  it('sets a line as wide as the booklets do', () => {
    const wide = (line: string): number =>
      [...line].reduce((sum, c) => sum + file.getUint16(start('hmtx') + glyphOf(c.charCodeAt(0)) * 4) / 100, -1);
    for (const line of ['A gravel spur off the loop road.', 'Look around. WASD walks.', 'Firewood, 11:42']) {
      expect(wide(line), line).toBe(measureText(line, { proportional: true }).width);
    }
  });

  it('is a file a browser will not turn away', () => {
    expect(file.byteLength % 4).toBe(0);
    let whole = 0;
    for (let i = 0; i < file.byteLength; i += 4) whole = (whole + file.getUint32(i)) >>> 0;
    expect(whole).toBe(0xb1b0afba);
    for (const [tag, table] of tables) {
      let sum = 0;
      for (let i = 0; i < table.length; i += 4) {
        // The head's own sum leaves out the number that makes the file add up.
        if (tag === 'head' && i === 8) continue;
        sum = (sum + file.getUint32(table.at + i)) >>> 0;
      }
      expect(sum, tag).toBe(table.sum);
    }
    expect([...tables.keys()]).toEqual([...tables.keys()].sort());
    expect(file.getUint16(start('head') + 18)).toBe(FACE_EM * 100);
    expect(tables.get('OS/2')!.length).toBe(96);
    expect(tables.get('hhea')!.length).toBe(36);
    expect(tables.get('head')!.length).toBe(54);
    expect(tables.get('maxp')!.length).toBe(32);
    expect(tables.get('post')!.length).toBe(32);
  });
});
