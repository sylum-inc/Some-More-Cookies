/**
 * Text cut into what a person would call letters.
 *
 * `for (const character of text)` walks code points, and a code point is not a
 * letter once anybody but us is typing. `é` can arrive as an `e` and a mark
 * that goes over it; a family is seven code points and one picture; a flag is
 * two. A font that draws code points gives a hollow box to every joiner and
 * every mark, and a text field that steps by them puts its caret in the middle
 * of somebody's name.
 *
 * So the font, the word wrap and the drawn fields all ask here, and agree.
 */

export interface Cluster {
  readonly text: string;
  /**
   * Where it starts, in UTF-16 units, because that is what a real text field's
   * `selectionStart` counts in and the drawn caret has to land where the real
   * one is.
   */
  readonly at: number;
}

/** Text with nothing in it that could join: one unit, one letter. */
const PLAIN = /^[\n\x20-\x7e\xa1-\xac\xae-\xff‘’“”–—…]*$/;

/**
 * Marks, joiners and selectors: things that belong to what came before them.
 *
 * Only used where `Intl.Segmenter` is missing, and good enough there: marks,
 * skin tones and joined pictures stay whole, and nothing is ever split into a
 * half of a surrogate pair.
 */
const JOINS_BACK = /^[\p{M}\u200c\u200d\ufe00-\ufe0f\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]$/u;
const FLAG_HALF = /^[\u{1f1e6}-\u{1f1ff}]$/u;
const PICTURE = /^\p{Extended_Pictographic}/u;

let segmenter: Intl.Segmenter | null | undefined;

function graphemes(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter;
}

/** Without a segmenter: code points, with whatever joins back joined back. */
export function joinedByHand(text: string): Cluster[] {
  const out: Cluster[] = [];
  let at = 0;
  let joining = false;
  let flag = false;
  for (const point of text) {
    const last = out[out.length - 1];
    const half = FLAG_HALF.test(point);
    // A joiner only joins pictures: between two letters it is a mark on the
    // first of them and the second is still a letter of its own.
    const joined = joining && PICTURE.test(point);
    if (last !== undefined && last.text !== '\n' && (joined || JOINS_BACK.test(point) || (half && flag))) {
      out[out.length - 1] = { text: last.text + point, at: last.at };
      flag = false;
    } else {
      out.push({ text: point, at });
      flag = half;
    }
    joining = point === '\u200d' && last !== undefined && PICTURE.test(last.text);
    at += point.length;
  }
  return out;
}

/** The letters of a piece of text, in order, and where each one starts. */
export function clustersOf(text: string): readonly Cluster[] {
  if (PLAIN.test(text)) return Array.from(text, (letter, at) => ({ text: letter, at }));
  const by = graphemes();
  if (by === null) return joinedByHand(text);
  return Array.from(by.segment(text), (part) => ({ text: part.segment, at: part.index }));
}
