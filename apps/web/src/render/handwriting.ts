/**
 * Five people's writing, which is five ways of putting down the same letters.
 *
 * One of the five is whoever is playing: it makes its e like a three turned
 * round and puts a bar through its seven. It is in the book in the tin, where
 * there is one line in that hand from long before, and wherever else they have
 * written something down.
 *
 * There is nothing in here but where the dots go, so that a page drawn without
 * any of the world round it can be written on as well.
 */

import type { Handwriting, Rng } from '@somemore/sim';
import { BASELINE_ROW, CELL_HEIGHT, CELL_WIDTH, glyphFor } from './bitmapFont.js';
import type { Ink, Put } from './sheet.js';

interface Hand {
  readonly ink: Ink;
  /** Dots to the right for each row it goes up. One that leans back only does so over the top of the small letters: they are four or five dots wide, and break. */
  readonly lean: number;
  readonly capitals?: true;
  /** How far apart its letters are. */
  readonly loose: number;
  /** How often a letter is a dot off the line. */
  readonly unsteady: number;
  /** How much of a line hardly comes out, which of a pencil is a good deal. */
  readonly faint: number;
}

const HANDS: Readonly<Record<Handwriting, Hand>> = {
  pencil: { ink: [88, 83, 79], lean: 0, loose: 1, unsteady: 0.1, faint: 0.14 },
  pen: { ink: [36, 45, 88], lean: 0.34, loose: 1, unsteady: 0.06, faint: 0 },
  ink: { ink: [86, 50, 28], lean: 0.25, loose: 1, unsteady: 0, faint: 0.08 },
  capitals: { ink: [24, 66, 122], lean: 0, capitals: true, loose: 1, unsteady: 0.24, faint: 0 },
  yours: { ink: [66, 62, 61], lean: -0.2, loose: 1, unsteady: 0.06, faint: 0.08 },
};

/** What somebody writes with. */
export const inkOf = (hand: Handwriting): Ink => HANDS[hand].ink;

/** The two letters that anybody would know their own by. */
const YOUR_OWN: Readonly<Record<string, string>> = {
  e: '...../...../.###./#..../.##../#..../.###./...../.....',
  7: '#####/....#/...#./.####/..#../..#../..#../...../.....',
};

/** Between two words. */
const SPACE = 3;
/** The top row of a small letter. */
const SMALL_ROW = 2;

interface Letter {
  readonly at: (x: number, y: number) => boolean;
  readonly from: number;
  readonly wide: number;
}

function letterOf(hand: Handwriting, letter: string): Letter {
  const own = hand === 'yours' ? YOUR_OWN[letter] : undefined;
  if (own) {
    const rows = own.split('/');
    return { at: (x, y) => rows[y]?.[x] === '#', from: 0, wide: rows[0]!.length };
  }
  const { bits, inkLeft, inkRight } = glyphFor(letter);
  if (inkLeft < 0) return { at: () => false, from: 0, wide: SPACE };
  return { at: (x, y) => bits[y * CELL_WIDTH + x] === 1, from: inkLeft, wide: inkRight - inkLeft + 1 };
}

const written = (hand: Handwriting, text: string): string => (HANDS[hand].capitals ? text.toUpperCase() : text);

/** How wide that comes out in somebody's writing. */
export function widthOf(hand: Handwriting, text: string): number {
  let wide = 0;
  for (const letter of written(hand, text)) wide += letterOf(hand, letter).wide + HANDS[hand].loose;
  return Math.max(0, wide - HANDS[hand].loose);
}

/** Words on to lines that wide, none of them broken. */
export function linesOf(hand: Handwriting, text: string, wide: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ').filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && widthOf(hand, `${last} ${word}`) <= wide) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export function write(put: Put, hand: Handwriting, text: string, x: number, y: number, rng: Pick<Rng, 'chance' | 'range'>): void {
  const { ink, lean, loose, unsteady, faint } = HANDS[hand];
  for (const letter of written(hand, text)) {
    const { at, from, wide } = letterOf(hand, letter);
    const off = rng.chance(unsteady) ? (rng.chance(0.5) ? 1 : -1) : 0;
    const press = rng.range(0.86, 1.1);
    for (let row = 0; row < CELL_HEIGHT; row++) {
      const over = lean < 0 && row >= SMALL_ROW && row <= BASELINE_ROW ? 0 : Math.round(lean * (BASELINE_ROW - row));
      for (let column = 0; column < wide; column++) {
        // Fainter, and not missing: a stroke is one dot thick, and with a hole in it is two strokes.
        if (at(from + column, row)) put(x + column + over, y + row + off, ink, rng.chance(faint) ? press * 1.5 : press);
      }
    }
    x += wide + loose;
  }
}
