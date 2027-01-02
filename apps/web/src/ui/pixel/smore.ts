/**
 * What they made, drawn.
 *
 * It was written down: its class, its roast, its stack, the unit and the cycle
 * it came out of, how it was turned, and its class again, in eight lines of
 * small capitals, for every one of them. They had looked at the thing itself,
 * on a tray, for as long as they liked, and what they were given to remember it
 * by was its receipt.
 *
 * So it is drawn, from the same numbers that made it, seen from the front and a
 * little from above. One that slid stands crooked here, one that was squashed
 * is thin and hangs out at the sides, one that burned has black in it, and one
 * that was left to freeze is white on top. No two are the same, and each is
 * the same every time the book is opened.
 */

import type { SandwichAppearance } from '@somemore/sim';
import type { PanelInk } from './palette.js';
import type { PanelSurface, Rect } from './surface.js';

/** What there is to see of one. */
export interface SmoreLook extends Pick<SandwichAppearance, 'layerOffsets' | 'lean' | 'creamThickness' | 'edgeBulge' | 'swirlStrength' | 'fleckDensity' | 'crumbs' | 'smear' | 'frost'> {
  /** How brown the marshmallow was, 0 to 1. */
  readonly brown: number;
  readonly seed: number;
}

/** How big a drawing is, in type pixels. */
export const SMORE = { width: 58, height: 36 } as const;

/** Where the front of it begins, how wide it is, and how far back the top of it goes. */
const [LEFT, WIDE, DEEP] = [10, 38, 9];
const [CRACKER, CHOCOLATE] = [4, 2];
/** Type pixels to a metre, along it. A cracker is a hand's breadth. */
const TO_A_METRE = 600;
/** One that has slid further than this has come apart, and nobody would have put it in the machine. */
const MOST_SLID = 7;

/** Always the same numbers for the same s'more, or for whatever else is drawn with them. */
export function chanceOf(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const even = (x: number, y: number): boolean => ((x + y) & 1) === 0;

/** A plain one, for a place that has none in it yet, and for a record from before there was so much to it. */
export const ANY_SMORE: SmoreLook = {
  layerOffsets: [0, 0.002, 0.003, 0.002, 0.004],
  lean: 0,
  creamThickness: 0.02,
  edgeBulge: 0.3,
  swirlStrength: 0.4,
  fleckDensity: 0,
  crumbs: 0,
  smear: 0,
  frost: 0,
  brown: 0.4,
  seed: 1,
};

/**
 * Draws one in the top left corner of `area`, at a whole number of pixels to
 * each of its own. Given `faint`, only where the edge of it would be, dotted
 * in that ink.
 */
export function drawSmore(surface: PanelSurface, area: Rect, look: SmoreLook, faint?: PanelInk): void {
  const { width, height } = SMORE;
  const scale = Math.max(1, Math.floor(Math.min(area.width / width, area.height / height)));
  const cells: (PanelInk | null)[] = new Array<PanelInk | null>(width * height).fill(null);
  const chance = chanceOf(look.seed);
  const at = (x: number, y: number): PanelInk | null => (x < 0 || y < 0 || x >= width || y >= height ? null : cells[y * width + x]!);
  const put = (x: number, y: number, ink: PanelInk): void => {
    if (x >= 0 && y >= 0 && x < width && y < height) cells[y * width + x] = ink;
  };
  const thick = Math.round(6 + Math.max(0, Math.min(1, (look.creamThickness - 0.013) / 0.01)) * 4);
  const ground = height - 4;
  /** How far over a layer is, by which it is and how far up. */
  const over = (layer: number, y: number): number => {
    const slid = Math.max(-MOST_SLID, Math.min(MOST_SLID, look.layerOffsets[layer]! * TO_A_METRE));
    return Math.round(slid + Math.tan(Math.max(-0.4, Math.min(0.4, look.lean))) * (ground - y));
  };

  // The cracker it stands on.
  let y = ground - 1;
  const cracker = (layer: number): void => {
    for (let n = 0; n < CRACKER; n += 1, y -= 1) {
      for (let x = LEFT; x < LEFT + WIDE; x += 1) {
        const edge = x === LEFT || x === LEFT + WIDE - 1;
        put(x + over(layer, y), y, n === 0 || edge ? 'stamp' : n === CRACKER - 1 ? 'amber' : even(x, y) ? 'amber' : 'stamp');
      }
    }
  };
  const chocolate = (layer: number): void => {
    for (let n = 0; n < CHOCOLATE; n += 1, y -= 1) for (let x = LEFT + 1; x < LEFT + WIDE - 1; x += 1) put(x + over(layer, y), y, 'ink');
  };
  cracker(0);
  chocolate(1);

  // What was a marshmallow. It hangs out further the harder it was pressed, and most in the middle.
  const bulge = look.edgeBulge * 3.4;
  const swirl = chance() * 6;
  for (let n = 0; n < thick; n += 1, y -= 1) {
    const round = Math.sin((Math.PI * (n + 0.5)) / thick);
    const out = Math.round(bulge * round) - (n === 0 || n === thick - 1 ? 1 : 0);
    for (let x = LEFT - out; x < LEFT + WIDE + out; x += 1) {
      const wave = Math.sin(x * 0.27 + swirl + Math.sin(x * 0.11 + swirl) * 2) * 1.6 + thick / 2;
      const inSwirl = Math.abs(n - wave) < look.swirlStrength * 1.5;
      const toasted = look.brown > 0.75 ? true : look.brown > 0.45 ? even(x, y) : look.brown > 0.2 ? even(x, y) && n % 2 === 0 : false;
      const shaded = n < 2 || x > LEFT + WIDE + out - 3;
      put(x + over(2, y), y, chance() < look.fleckDensity * 0.3 ? 'ink' : inSwirl ? (even(x, y) ? 'amber' : 'paperEdge') : toasted ? 'paperEdge' : shaded ? 'paper' : 'paperLit');
    }
  }
  chocolate(3);
  // It has run, where it was warm enough to.
  for (let runs = Math.round(look.smear * 7); runs > 0; runs -= 1) {
    const [x, long] = [LEFT + 2 + Math.floor(chance() * (WIDE - 4)), 1 + Math.floor(chance() * 3)];
    for (let n = 0; n < long; n += 1) put(x + over(3, y), y + CHOCOLATE + 1 + n, 'ink');
  }
  cracker(4);

  // And the top of it, going back. It hardly narrows: it is a biscuit and not a bun.
  const [iceAt, iceAlong] = [chance() * 6, chance() * 6];
  for (let n = 0; n < DEEP; n += 1, y -= 1) {
    const back = Math.floor((n + 1) / 4);
    const wide = WIDE - back * 2;
    for (let x = LEFT + back; x < LEFT + back + wide; x += 1) {
      const rim = n === DEEP - 1 || x === LEFT + back || x === LEFT + back + wide - 1;
      const across = (x - LEFT - back) / (wide - 1);
      // The line it would snap along, and the holes either side of that.
      const seam = Math.abs(across - 0.5) * wide < 0.8 && n % 3 !== 2;
      const hole = (n === 2 || n === 5) && [0.13, 0.26, 0.39, 0.61, 0.74, 0.87].some((h) => Math.round(h * (wide - 1)) === x - LEFT - back);
      // It freezes from the back and from the ends, and lies in patches.
      const cold = 0.5 + 0.28 * Math.sin(x * 0.42 + iceAt + Math.sin(n * 0.9)) + 0.22 * Math.sin(n * 0.8 - x * 0.19 + iceAlong);
      const iced = look.frost * 1.5 - 0.8 + (n / DEEP) * 0.28 + Math.abs(across - 0.5) * 0.36 > cold;
      put(x + over(4, y), y, iced ? (even(x, y) && cold > 0.35 ? 'ice' : 'paperLit') : rim || seam || hole ? 'stamp' : even(x, y) ? 'amber' : 'paperShade');
    }
  }
  // An edge of ink round all of it, a shadow for it to stand in, and what fell off it.
  const drawn = cells.slice();
  const isIn = (x: number, row: number): boolean => x >= 0 && row >= 0 && x < width && row < height && drawn[row * width + x] !== null;
  for (let row = 0; row < height; row += 1) {
    for (let x = 0; x < width; x += 1) {
      const onTheEdge = !isIn(x, row) && (isIn(x - 1, row) || isIn(x + 1, row) || isIn(x, row - 1) || isIn(x, row + 1));
      if (faint !== undefined) cells[row * width + x] = onTheEdge && (x + row) % 3 === 0 ? faint : null;
      else if (onTheEdge) put(x, row, 'ink');
    }
  }
  if (faint === undefined) {
    const foot = over(0, ground);
    for (let row = 0; row < 3; row += 1) {
      for (let x = LEFT - 3 + row; x < LEFT + WIDE + 5 - row; x += 1) {
        if (at(x + foot, ground + row) === null && even(x, row)) put(x + foot, ground + row, 'paperShade');
      }
    }
    for (let crumbs = Math.round(look.crumbs * 9); crumbs > 0; crumbs -= 1) {
      const x = LEFT - 6 + Math.floor(chance() * (WIDE + 14));
      put(x, ground + 1 + Math.floor(chance() * 2), chance() < 0.5 ? 'stamp' : 'amber');
    }
  }

  for (let row = 0; row < height; row += 1) {
    for (let x = 0; x < width; ) {
      const ink = cells[row * width + x]!;
      let run = 1;
      while (x + run < width && cells[row * width + x + run] === ink) run += 1;
      if (ink !== null) surface.fill(area.x + x * scale, area.y + row * scale, run * scale, scale, ink);
      x += run;
    }
  }
}
