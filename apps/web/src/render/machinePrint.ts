/**
 * Everything on the SM-01 that is meant to be read: its readout, the plate
 * riveted to it, and the name on the sign.
 *
 * It was set in Helvetica and Courier at two hundred and fifty-six texels and
 * looked at through fifty. A letter thrown away four texels in five comes out
 * as whichever fifth was left, so the machine the game is named after had a
 * smear on it where the name was, and "STANDARD" came and went as somebody
 * shifted their weight.
 *
 * So it is lettered the other way round. The faces are drawn by the pixel, the
 * smallest that are still letters, and nothing is painted any finer than it is
 * seen: from where somebody stands to work it, a dot of this is a dot of that
 * or a little more, on a wide screen and on a phone held upright. There is
 * nothing left over to throw away.
 */

import { Rng } from '@somemore/sim';
import type * as THREE from 'three';
import { paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';

/** Three across and five down, which is as small as a capital goes. */
export const SMALL: Readonly<Record<string, string>> = {
  ' ': '.../.../.../.../...',
  '-': '.../.../###/.../...',
  A: '.#./#.#/###/#.#/#.#',
  B: '##./#.#/##./#.#/##.',
  C: '.##/#../#../#../.##',
  D: '##./#.#/#.#/#.#/##.',
  E: '###/#../##./#../###',
  F: '###/#../##./#../#..',
  G: '.##/#../#.#/#.#/.##',
  H: '#.#/#.#/###/#.#/#.#',
  I: '###/.#./.#./.#./###',
  J: '..#/..#/..#/#.#/.#.',
  K: '#.#/#.#/##./#.#/#.#',
  L: '#../#../#../#../###',
  M: '#.#/###/###/#.#/#.#',
  N: '##./#.#/#.#/#.#/#.#',
  O: '###/#.#/#.#/#.#/###',
  P: '##./#.#/##./#../#..',
  Q: '###/#.#/#.#/###/..#',
  R: '##./#.#/##./#.#/#.#',
  S: '.##/#../.#./..#/##.',
  T: '###/.#./.#./.#./.#.',
  U: '#.#/#.#/#.#/#.#/###',
  V: '#.#/#.#/#.#/#.#/.#.',
  W: '#.#/#.#/###/###/#.#',
  X: '#.#/#.#/.#./#.#/#.#',
  Y: '#.#/#.#/.#./.#./.#.',
  Z: '###/..#/.#./#../###',
  0: '###/#.#/#.#/#.#/###',
  1: '.#./##./.#./.#./###',
  2: '##./..#/.#./#../###',
  3: '##./..#/.#./..#/##.',
  4: '#.#/#.#/###/..#/..#',
  5: '###/#../##./..#/##.',
  6: '.##/#../###/#.#/###',
  7: '###/..#/..#/.#./.#.',
  8: '###/#.#/###/#.#/###',
  9: '###/#.#/###/..#/##.',
};

/** The name, in letters heavy enough to be a sign. Eleven rows each. */
const SIGN: Readonly<Record<string, string>> = {
  S: '.#######./#########/###...###/###....../########./.########/......###/......###/###...###/#########/.#######.',
  O: '.#######./#########/###...###/###...###/###...###/###...###/###...###/###...###/###...###/#########/.#######.',
  M: '###.....###/####...####/#####.#####/###########/###.###.###/###..#..###/###.....###/###.....###/###.....###/###.....###/###.....###',
  E: '########/########/###...../###...../#######./#######./###...../###...../###...../########/########',
  R: '########./#########/###...###/###...###/###...###/########./#######../###.###../###..###./###...###/###...###',
};
export const SIGN_LINES = ['SOME', 'MORE'] as const;
/** Both lines come out the same length, which is luck and a very good sign. */
export const SIGN_SIZE = { across: 43, down: 25 } as const;

/** Every lit place in the name, from its top left. */
export function signLetters(put: (x: number, y: number) => void): void {
  SIGN_LINES.forEach((line, row) => {
    let at = 0;
    for (const letter of line) {
      const rows = (SIGN[letter] ?? '').split('/');
      rows.forEach((bits, y) => [...bits].forEach((bit, x) => bit === '#' && put(at + x, row * 14 + y)));
      at += (rows[0]?.length ?? 0) + 2;
    }
  });
}

export const smallWidth = (text: string): number => Math.max(0, text.length * 4 - 1);

/** Letters a line of small print. Anything it has no letter for is a space. */
export function letter(put: Put, text: string, x: number, y: number, ink: Ink): void {
  [...text].forEach((character, i) => {
    (SMALL[character] ?? SMALL[' ']!).split('/').forEach((bits, row) => {
      for (let column = 0; column < 3; column++) if (bits[column] === '#') put(x + i * 4 + column, y + row, ink);
    });
  });
}

/* -------------------------------------------------------------------------- */
/* The readout                                                                */
/* -------------------------------------------------------------------------- */

/** As many places for a character as DEEP FREEZE has, which is the longest it says. */
export const READOUT_CELLS = 11;
export const READOUT_SIZE = { across: READOUT_CELLS * 4 + 1, down: 9 } as const;

const TUBE_DARK: Ink = [6, 15, 12];
/** What an unlit segment looks like: there, and not on. */
const SEGMENT: Ink = [13, 33, 27];
const LIT: Ink = [98, 255, 196];

/**
 * The text on the readout, painted over whatever was there.
 *
 * @param dropped Whether the segment a worn unit's log complains about is out:
 *   the crossbar of the fourth character. The quirk has always been on the
 *   machine's record, and it was a change in brightness that nobody could have
 *   seen, because it was only thrown when the text changed.
 */
export function paintReadout(texture: THREE.DataTexture, text: string, dropped = false): void {
  const { across, down } = READOUT_SIZE;
  const shown = text.slice(0, READOUT_CELLS);
  const first = Math.floor((READOUT_CELLS - shown.length) / 2);
  const data = paintSheet(
    across,
    (put) => {
      for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) put(x, y, TUBE_DARK);
      for (let cell = 0; cell < READOUT_CELLS; cell++) {
        for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) put(1 + cell * 4 + x, 2 + y, SEGMENT);
      }
      letter(put, shown, 1 + first * 4, 2, LIT);
      if (dropped) for (let x = 0; x < 3; x++) put(1 + 3 * 4 + x, 4, SEGMENT);
    },
    down,
  );
  (texture.image.data as Uint8Array).set(data);
  texture.needsUpdate = true;
}

export function createReadoutTexture(): THREE.DataTexture {
  const { across, down } = READOUT_SIZE;
  return sheetTexture(new Uint8Array(across * down * 4).fill(255), across, down);
}

/* -------------------------------------------------------------------------- */
/* The rating plate                                                           */
/* -------------------------------------------------------------------------- */

export const PLATE_SIZE = { across: 48, down: 24 } as const;

export interface PlatePrint {
  readonly serial: string;
  readonly wear: number;
  readonly decalFade: number;
  readonly stickers: readonly string[];
}

/** Seven high, for the one line on it that has to be read from a way off. */
const MODEL: Readonly<Record<string, string>> = {
  S: '.####/##.../##.../.###./...##/...##/####.',
  M: '#...#/##.##/#####/#####/#.#.#/#...#/#...#',
  '-': '.../.../.../###/.../.../...',
  0: '.###./##.##/##.##/##.##/##.##/##.##/.###.',
  1: '.##./###./.##./.##./.##./.##./####',
};

/**
 * What a sticker comes down to on a tag a hand across, seen from two metres.
 *
 * One word of it, and the number if it has one, in six characters. The longest
 * that will fit, as it is usually the one that says what the sticker is for.
 */
export function stickerWord(sticker: string): string {
  const words = (sticker.split(',')[0] ?? '').match(/[A-Z]+|\d+/g) ?? [];
  const number = words.find((word) => /\d/.test(word));
  const name = words.filter((word) => !/\d/.test(word) && word.length <= (number ? 5 - number.length : 6)).sort((a, b) => b.length - a.length)[0];
  return [name, number].filter(Boolean).join(' ');
}

const PLATE: Ink = [186, 180, 162];
const PRINT: Ink = [30, 32, 36];
const OXIDE: Ink = [138, 59, 42];
/** What the mark on it is of, from the top down. */
const MARK: readonly Ink[] = [[150, 92, 38], [150, 92, 38], [74, 40, 26], [226, 220, 204], [226, 220, 204], [150, 92, 38], [150, 92, 38]];

/**
 * The plate: whose it is, what it is, which one it is, and whatever got stuck
 * on it. The sign over it already says the name, so this has the mark.
 */
export function paintPlate({ serial, wear, decalFade, stickers }: PlatePrint, rusted = false): Uint8Array {
  const { across, down } = PLATE_SIZE;
  const rng = new Rng(`${serial}-plate`);
  const fade = Math.min(0.75, decalFade);
  const screws = [[2, 2], [across - 3, 2], [2, down - 3], [across - 3, down - 3]] as const;
  /** Ink that has had some summers. The name is kept touched up. */
  const faded = (ink: Ink, by: number): Ink => [0, 1, 2].map((i) => ink[i]! + (PLATE[i]! - ink[i]!) * fade * by) as unknown as Ink;
  return paintSheet(
    across,
    (put) => {
      for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) put(x, y, PLATE, rng.range(0.95, 1.04));
      // The finish wears and what is stamped in it does not, so this is first.
      for (let i = 0; i < wear * 9; i++) {
        const [x, y, long] = [rng.int(2, across - 8), rng.int(2, down - 3), rng.int(2, 6)];
        for (let k = 0; k < long; k++) put(x + k, y, mixed(PLATE, 0.82));
      }
      // What goes round every screw in it, where there is salt in the air.
      if (rusted) {
        for (const [sx, sy] of screws) {
          for (let y = -4; y <= 9; y++) {
            for (let x = -4; x <= 4; x++) {
              const far = Math.hypot(x, y > 0 ? y * 0.5 : y);
              if (far < 4.2) put(sx + x, sy + y, blended(PLATE, [150, 84, 44], Math.min(0.85, 1.1 - far / 4.6)), rng.range(0.94, 1.05));
            }
          }
        }
      }
      const rule = faded(OXIDE, 0.4);
      for (let x = 0; x < across; x++) for (const y of [0, down - 1]) put(x, y, rule);
      for (let y = 0; y < down; y++) for (const x of [0, across - 1]) put(x, y, rule);

      let at = 3;
      for (const character of 'SM-01') {
        const rows = MODEL[character]!.split('/');
        rows.forEach((bits, y) => [...bits].forEach((bit, x) => bit === '#' && put(at + x, 2 + y, faded(PRINT, 0.25))));
        at += rows[0]!.length + 1;
      }
      MARK.forEach((ink, y) => {
        const wide = y > 1 && y < 5 ? 12 : 10;
        for (let x = 0; x < wide; x++) put(across - 4 - wide + x + (12 - wide) / -2, 2 + y, faded(ink, 0.4));
      });
      // Its year and which batch, and then its own number.
      const [year = '', ...number] = serial.replace(/^SM01-/, '').split('-');
      letter(put, year, 3, 11, faded(PRINT, 0.5));
      letter(put, number.join('-'), 3, 17, faded(PRINT, 0.5));

      const word = stickerWord(stickers[0] ?? '');
      if (word) {
        const wide = smallWidth(word) + 2;
        // Over the border, so that the longest word still clears the number.
        const left = across - wide;
        const paper: Ink = rng.chance(0.5) ? [216, 206, 168] : [206, 216, 208];
        // Put on by somebody who was not looking: its far half is a texel up.
        const fold = 4 * Math.ceil(word.length / 2);
        const up = (x: number): number => (x > fold ? -1 : 0);
        for (let y = 0; y < 7; y++) for (let x = 0; x < wide; x++) put(left + x, 10 + y + up(x), paper);
        // It is lifting along this edge. Flat, it read as more of the number.
        for (let y = 0; y < 7; y++) put(left - 1, 10 + y, mixed(PLATE, 0.45));
        letter((x, y, ink) => put(x, y + up(x - left), ink), word, left + 1, 11, [44, 42, 40]);
      }
      if (rusted) for (const [x, y] of screws) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) put(x + dx - (x > 9 ? 1 : 0), y + dy - (y > 9 ? 1 : 0), [70, 40, 26]);
    },
    down,
  );
}

const mixed = (ink: Ink, k: number): Ink => [ink[0] * k, ink[1] * k, ink[2] * k];
const blended = (a: Ink, b: Ink, k: number): Ink => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export function createPlateTexture(print: PlatePrint, rusted = false): THREE.DataTexture {
  return sheetTexture(paintPlate(print, rusted), PLATE_SIZE.across, PLATE_SIZE.down);
}
