/**
 * Letters with marks on them.
 *
 * A person's name is the one piece of type in this game that we did not write,
 * and José is not spelled with a hollow box. There are a few hundred accented
 * letters and about twenty marks, so the marks are drawn once and set over or
 * under the letters `bitmapFont.ts` already has.
 *
 * The cell has two rows over the x line and two under the baseline, which is
 * room for a mark on any small letter. A capital fills the cell, so one that
 * carries a mark is drawn five rows high instead of seven — which is what a
 * signwriter does with É on a board that is one letter tall.
 */

/** Over a letter: rows 0 and 1 of the cell. */
const OVER: Readonly<Record<string, string>> = {
  '\u0300': '.#.../..#..', // grave
  '\u0301': '...#./..#..', // acute
  '\u0302': '..#../.#.#.', // circumflex
  '\u0303': '.##.#/#.##.', // tilde
  '\u0304': '.###./.....', // macron
  '\u0306': '.#.#./..#..', // breve: two rows cannot round it, so it is the caron's V
  '\u0307': '..#../.....', // dot
  '\u0308': '.#.#./.....', // diaeresis
  '\u0309': '..##./..#..', // hook
  '\u030a': '.##../.##..', // ring
  '\u030b': '..#.#/.#.#.', // double acute
  '\u030c': '.#.#./..#..', // caron
};

/**
 * The ones as wide in their lower row as a letter is at its top.
 *
 * Set straight on the letter they close up with it — û becomes a house with a
 * pointed roof — so these go over a letter a row shorter, with a gap between.
 */
const NEEDS_A_GAP = new Set(['\u0302', '\u0303', '\u030a', '\u030b']);

/** Under a letter: rows 7 and 8. */
const UNDER: Readonly<Record<string, string>> = {
  '\u0323': '...../..#..', // dot
  '\u0326': '..#../.#...', // comma
  '\u0327': '..#../.##..', // cedilla
  '\u0328': '..#../..##.', // ogonek
};

/**
 * Capitals five rows high, on rows 2 to 6. That is as tall as a small letter,
 * so the ones that are the same shape as theirs — O, S, U, Z — are squared off.
 */
const SQUAT: Readonly<Record<string, string>> = {
  A: '.###./#...#/#####/#...#/#...#',
  C: '.####/#..../#..../#..../.####',
  D: '####./#...#/#...#/#...#/####.',
  E: '#####/#..../####./#..../#####',
  G: '.####/#..../#..##/#...#/.####',
  H: '#...#/#...#/#####/#...#/#...#',
  I: '.###./..#../..#../..#../.###.',
  J: '..###/...#./...#./#..#./.##..',
  L: '#..../#..../#..../#..../#####',
  N: '#...#/##..#/#.#.#/#..##/#...#',
  O: '#####/#...#/#...#/#...#/#####',
  R: '####./#...#/####./#..#./#...#',
  S: '#####/#..../#####/....#/#####',
  T: '#####/..#../..#../..#../..#..',
  U: '#...#/#...#/#...#/#...#/#####',
  W: '#...#/#...#/#.#.#/##.##/#...#',
  Y: '#...#/.#.#./..#../..#../..#..',
  Z: '#####/...##/..#../##.../#####',
};

/** Small letters a row short of the x line, on rows 3 to 6, tails to 8. */
const SHORT: Readonly<Record<string, string>> = {
  a: '.####/#...#/#..##/.##.#',
  c: '.####/#..../#..../.####',
  e: '.###./#####/#..../.###.',
  g: '.####/#...#/#...#/.####/....#/.###.',
  i: '..#../..#../..#../..#..',
  j: '...#./...#./...#./...#./#..#./.##..',
  n: '####./#...#/#...#/#...#',
  o: '.###./#...#/#...#/.###.',
  s: '.####/##.../...##/####.',
  u: '#...#/#...#/#...#/.####',
  w: '#...#/#.#.#/#.#.#/.#.#.',
  y: '#...#/#...#/.#.#./..#../.#.../##...',
};

/** The ones whose mark is not simply over or under them. */
const DRAWN_WHOLE: Readonly<Record<string, string>> = {
  ď: '..#.#/..#.#/.##../#.#../#.#../#.#../.##../...../.....',
  ľ: '..#.#/..#.#/..#../..#../..#../..#../..##./...../.....',
  ť: '....#/.#..#/####./.#.../.#.../.#.../..##./...../.....',
  Ľ: '#...#/#...#/#..../#..../#..../#..../#####/...../.....',
  // The ring closes on the top of the letter.
  å: '.###./.#.#./.###./....#/.####/#...#/.####/...../.....',
  Å: '.###./.#.#./.###./#...#/#####/#...#/#...#/...../.....',
  // A cedilla has nowhere to go under a g, so it is turned over and stood on it.
  ģ: '...#./..#../.####/#...#/#...#/#...#/.####/....#/.###.',
};

const BLANK = '.....';
/** Small letters with nothing over the x line, for a mark to go there. */
const LOW = /^[acegmnopqrsuvwxyzæœøı]$/;

function laid(over: string, under: string): string {
  return Array.from(over, (cell, x) => (cell === '#' || under[x] === '#' ? '#' : '.')).join('');
}

/**
 * The nine rows of a marked letter, or null for one this cannot draw.
 *
 * `plain` gives the rows of an unmarked letter. Two marks over one letter, as
 * in Vietnamese, do not fit in two rows, and leaving one off would be spelling
 * somebody's name wrong — so that is a null as well, not a guess.
 */
export function accented(letter: string, plain: (letter: string) => readonly string[] | null): string | null {
  const [whole, ...parts] = [letter.normalize('NFC'), ...letter.normalize('NFD')];
  const drawn = DRAWN_WHOLE[whole];
  if (drawn !== undefined) return drawn;
  const [base = '', ...marks] = parts;
  const over = marks.filter((mark) => mark in OVER);
  const under = marks.filter((mark) => mark in UNDER);
  if (marks.length === 0 || over.length > 1 || under.length > 1 || over.length + under.length !== marks.length) return null;

  let rows = plain(base)?.slice();
  if (rows === undefined) return null;
  const mark = over[0];
  if (mark !== undefined) {
    const short = NEEDS_A_GAP.has(mark) ? SHORT[base] : undefined;
    if (short !== undefined) rows = [BLANK, BLANK, BLANK, ...short.split('/')];
    else if (base in SQUAT) rows = [BLANK, BLANK, ...SQUAT[base]!.split('/')];
    else if (base === 'i' || base === 'j') rows = [BLANK, BLANK, ...rows.slice(2)];
    else if (!LOW.test(base)) return null;
    while (rows.length < 9) rows.push(BLANK);
    OVER[mark]!.split('/').forEach((row, y) => (rows![y] = laid(rows![y]!, row)));
  }
  if (under[0] !== undefined) {
    if (rows[7] !== BLANK || rows[8] !== BLANK) return null;
    UNDER[under[0]]!.split('/').forEach((row, y) => (rows![7 + y] = row));
  }
  return rows.join('/');
}
