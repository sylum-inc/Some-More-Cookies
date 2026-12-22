/**
 * What shows in a drawn field, and where in it you are.
 *
 * The page's own word wrap throws spaces away and starts every line fresh,
 * which is right for prose and wrong for something being typed: a space you
 * have just pressed has to be seen, and the caret has to stand where the real
 * field's caret is. So a field has a wrap of its own that keeps every
 * character, and says which one each line starts at.
 */

import { letterPlaces, type TextStyle } from '../../render/bitmapFont.js';

/** Where somebody is in a field, in the units `selectionStart` counts in. */
export interface Typing {
  /** The control. */
  readonly id: string;
  /** The end that moves. */
  readonly caret: number;
  /** The end that stays, when something is selected. The same when nothing is. */
  readonly anchor: number;
}

export interface FieldLine {
  readonly text: string;
  /** Index of its first character in the whole value. */
  readonly at: number;
  /** Where the caret stands in front of each letter, and after the last. */
  readonly edges: readonly { readonly at: number; readonly x: number }[];
}

interface Letter {
  readonly text: string;
  readonly at: number;
  readonly width: number;
}

/** What is typed, a letter at a time, with the line breaks among them. */
function lettersOf(value: string, style: TextStyle): Letter[] {
  const letters: Letter[] = [];
  let start = 0;
  for (const paragraph of value.split('\n')) {
    if (start > 0) letters.push({ text: '\n', at: start - 1, width: 0 });
    const places = letterPlaces(paragraph, style);
    places.forEach(({ at, before, after }, i) => {
      const text = paragraph.slice(at, places[i + 1]?.at);
      letters.push({ text, at: start + at, width: Math.abs(after - before) });
    });
    start += paragraph.length + 1;
  }
  return letters;
}

function lineOf(value: string, at: number, end: number, style: TextStyle): FieldLine {
  const text = value.slice(at, end).replace(/\n$/, '');
  const places = letterPlaces(text, style);
  const edges = places.map((place) => ({ at: at + place.at, x: place.before }));
  edges.push({ at: at + text.length, x: places[places.length - 1]?.after ?? 0 });
  return { text, at, edges };
}

/** Where each line of the value starts, with none of it lost. */
function breaks(letters: readonly Letter[], room: number): number[] {
  const starts = [0];
  let first = 0;
  let width = 0;
  letters.forEach((letter, i) => {
    // A space may hang over the edge: there is nothing of it to cut off.
    if (i > first && letter.text !== ' ' && letter.text !== '\n' && width + letter.width > room) {
      let from = i;
      while (from > first && letters[from - 1]!.text !== ' ') from -= 1;
      first = from === first ? i : from;
      starts.push(letters[first]!.at);
      width = letters.slice(first, i).reduce((sum, one) => sum + one.width, 0);
    }
    width += letter.width;
    if (letter.text === '\n') {
      starts.push(letter.at + 1);
      first = i + 1;
      width = 0;
    }
  });
  return starts;
}

/** The part of one long line that fits, slid along so that the caret is in it. */
function slide(letters: readonly Letter[], room: number, caret: number): [number, number] {
  const total = letters.reduce((sum, letter) => sum + letter.width, 0);
  if (total <= room) return [0, letters.length];
  const upToCaret = letters.reduce((sum, letter) => (letter.at < caret ? sum + letter.width : sum), 0);
  // Two thirds across, so there is something to read on both sides of it, and
  // hard up against either end once there is no more that way.
  const from = Math.min(Math.max(0, upToCaret - Math.round((room * 2) / 3)), total - room);
  let first = 0;
  for (let x = 0; first < letters.length && x < from; first++) x += letters[first]!.width;
  let last = first;
  for (let x = 0; last < letters.length && x + letters[last]!.width <= room; last++) x += letters[last]!.width;
  return [first, last];
}

/**
 * The lines a well shows.
 *
 * One line slides sideways to keep the caret in sight, and shows its beginning
 * when nobody is in it. Several wrap, and show the ones around the caret, or
 * the end of what was put there: a pasted code is checked at its last line.
 */
export function fieldLines(
  value: string,
  room: number,
  rows: number,
  style: TextStyle,
  caret: number | null,
): FieldLine[] {
  const letters = lettersOf(value, style);
  if (rows <= 1) {
    const [first, last] = slide(letters, room, caret ?? 0);
    return [lineOf(value, letters[first]?.at ?? 0, letters[last]?.at ?? value.length, style)];
  }
  const starts = breaks(letters, room);
  const at = caret ?? value.length;
  const on = starts.filter((start) => start <= at).length - 1;
  const first = Math.min(Math.max(0, on - Math.floor(rows / 2)), Math.max(0, starts.length - rows));
  return starts
    .slice(first, first + rows)
    .map((start, i) => lineOf(value, start, starts[first + i + 1] ?? value.length, style));
}

/** Which of some lines an index is on. At a break, the start of the lower one. */
export function lineAt(lines: readonly FieldLine[], index: number): number {
  let on = 0;
  lines.forEach((line, i) => {
    if (line.at <= index) on = i;
  });
  return on;
}

/** How far along a line an index is. */
export function edgeAt(line: FieldLine, index: number): number {
  let x = 0;
  for (const edge of line.edges) if (edge.at <= index) x = edge.x;
  return x;
}

/** The place between two letters nearest to a point: where a click puts the caret. */
export function indexAt(line: FieldLine, x: number): number {
  let best = line.edges[0]!;
  for (const edge of line.edges) if (Math.abs(edge.x - x) < Math.abs(best.x - x)) best = edge;
  return best.at;
}
