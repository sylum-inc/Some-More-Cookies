/**
 * SOME MORE, lettered.
 *
 * It was the player's own Georgia with its letters spread apart, which is a
 * title card for a film and not for this. Five letters is all the name has, so
 * they are drawn here a row at a time, fat and soft at the corners, and then
 * toasted: white where the heat has not got to, gold and brown towards the
 * bottom and never at the same height twice running, with chocolate round them.
 * The edge nearest the fire is still going.
 */

const LETTERS = {
  S: '...########../.###########./.############/#####...#####/####.....####/#####......../#########..../.##########../..##########./....#########/........#####/####.....####/#####...#####/############./.###########./..########...',
  O: '...#######.../..#########../.###########./#####...#####/####.....####/####.....####/####.....####/####.....####/####.....####/####.....####/####.....####/####.....####/#####...#####/.###########./..#########../...#######...',
  M: '.####.......####./#####.......#####/######.....######/######.....######/#######...#######/#######...#######/########.########/####.#######.####/####.#######.####/####..#####..####/####..#####..####/####...###...####/####...###...####/####....#....####/####.........####/.##...........##.',
  E: '.###########/############/############/#####......./####......../####......../##########../###########./##########../####......../####......../####......../#####......./############/############/.###########',
  R: '.#########.../###########../############./####...#####./####....####./####....####./####...#####./############./###########../##########.../####.#####.../####..#####../####...#####./####....#####/####.....####/.##.......##.',
} as const;

/** From the side nobody has toasted to the side somebody has. */
const TOAST = ['#fffdf2', '#fbedcf', '#f2d49c', '#dda356', '#b56c2c', '#7d421b'] as const;
const EMBER = ['#ffd27a', '#ff9d2e', '#f0651a', '#a8380f'] as const;
const CHOCOLATE = '#2c150c';
const UNDER = ['#4a2414', '#2a130b', '#160a06'] as const;
const HALO = [6, 4, 3, 128] as const;

const ROWS = 16;
/** Chocolate all round, then as deep again underneath, then the dark behind it. */
const EDGE = 2;
const WORD_GAP = 9;
const LINE_GAP = 5;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

export interface Logotype {
  readonly width: number;
  readonly height: number;
  /** One for a letter, two for its chocolate, three to five for the side of it, six for the dark. */
  readonly kind: Uint8Array;
}

/** The name laid out on one line, or on two where there is more room down than across. */
export function logotype(stacked: boolean): Logotype {
  const lines = stacked ? ['SOME', 'MORE'] : ['SOME MORE'];
  const placed: { rows: string[]; x: number; y: number }[] = [];
  let width = 0;
  lines.forEach((line, n) => {
    let x = EDGE;
    for (const letter of line) {
      if (letter === ' ') {
        x += WORD_GAP;
        continue;
      }
      const rows = LETTERS[letter as keyof typeof LETTERS].split('/');
      placed.push({ rows, x, y: EDGE + n * (ROWS + LINE_GAP) });
      x += rows[0]!.length + 2;
    }
    width = Math.max(width, x - 2 + EDGE);
  });
  const height = EDGE + lines.length * (ROWS + LINE_GAP) - LINE_GAP + UNDER.length + EDGE;
  const kind = new Uint8Array(width * height);
  const put = (x: number, y: number, is: number): void => {
    if (x >= 0 && y >= 0 && x < width && y < height && kind[y * width + x] === 0) kind[y * width + x] = is;
  };
  for (const { rows, x, y } of placed) {
    rows.forEach((row, dy) => [...row].forEach((c, dx) => c === '#' && put(x + dx, y + dy, 1)));
  }
  const spread = (from: (k: number) => boolean, to: number, steps: readonly (readonly [number, number])[]): void => {
    const was = Uint8Array.from(kind);
    for (let i = 0; i < was.length; i += 1) {
      if (from(was[i]!)) for (const [dx, dy] of steps) put((i % width) + dx, Math.floor(i / width) + dy, to);
    }
  };
  const round = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy] as const));
  spread((k) => k === 1, 2, round);
  UNDER.forEach((_, i) => spread((k) => k === (i === 0 ? 2 : 2 + i), 3 + i, [[0, 1]]));
  spread((k) => k > 1, 6, round);
  return { width, height, kind };
}

/** Flickers in the strip, one under another, and how many of them the light is on its way across for. */
export const FRAMES = 48;
const GLINT_FRAMES = 13;

const bytes = (hex: string): readonly [number, number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
  255,
];
const INK = { toast: TOAST.map(bytes), ember: EMBER.map(bytes), under: UNDER.map(bytes), chocolate: bytes(CHOCOLATE) };
const GLINT = [255, 255, 255, 255] as const;

/** One flicker of it, four bytes to a pixel, a canvas's way round. */
export function logotypeFrame(logo: Logotype, frame: number): Uint8ClampedArray {
  const { width, kind } = logo;
  const out = new Uint8ClampedArray(kind.length * 4);
  const across = (frame - (FRAMES - GLINT_FRAMES)) * ((width + 30) / GLINT_FRAMES) - 8;
  for (let i = 0; i < kind.length; i += 1) {
    const is = kind[i]!;
    if (is === 0) continue;
    const ink =
      is === 1
        ? toasted(logo, i % width, Math.floor(i / width), frame, across)
        : is === 2
          ? INK.chocolate
          : is === 6
            ? HALO
            : INK.under[is - 3]!;
    out.set(ink, i * 4);
  }
  return out;
}

function toasted({ width, kind }: Logotype, x: number, y: number, frame: number, glint: number): readonly number[] {
  const letter = (dx: number, dy: number): boolean => kind[(y + dy) * width + x + dx] === 1;
  // Down the letter, on whichever of the two lines this is.
  const down = ((y - EDGE) % (ROWS + LINE_GAP)) / (ROWS - 1);
  if (frame >= FRAMES - GLINT_FRAMES && Math.abs(x + (y - EDGE) * 0.6 - glint) < 3) return GLINT;
  if (!letter(0, 1) && down > 0.6) {
    // Round again in as many flickers as there are, so that the strip has no seam.
    const on = (frame / FRAMES) * 2 * Math.PI;
    const lick = Math.sin(x * 1.7 + on * 16) + Math.sin(x * 0.6 - on * 10);
    return INK.ember[Math.max(0, Math.min(3, Math.round(1.6 - lick)))]!;
  }
  const uneven = Math.sin(x * 0.31) * 0.09 + Math.sin(x * 0.83 + 2) * 0.05;
  let level = (down + uneven - 0.34) * 6.6;
  if (!letter(0, -1) || !letter(-1, 0)) level -= 1.3;
  if (!letter(1, 0) || !letter(0, 1)) level += 1;
  const over = (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16;
  return INK.toast[Math.max(0, Math.min(TOAST.length - 1, Math.floor(level + over)))]!;
}
