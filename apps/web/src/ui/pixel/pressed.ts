/**
 * What is between the pages.
 *
 * Two of the things there are to come upon end up in here, because the file of
 * the campsite they are at says so. One is a permit for somewhere else, that
 * was under the heel of a boot in a walk of planks by the sea: it has been
 * folded in four for a long time, and there is "sand still in the fold". The
 * other is a radio station, with where it is on the dial "written in by hand",
 * which is theirs, and a sprig of heather that somebody has laid in beside it.
 *
 * Both are drawn a dot at a time, and both are the same whenever the book is
 * opened. Neither is in it, nor anywhere to put it, until it has been found.
 */

import { widthOf, write } from '../../render/handwriting.js';
import { bayer4x4 } from './dither.js';
import type { PanelInk } from './palette.js';
import { chanceOf } from './smore.js';
import { PanelBuffer, drawText, pixel, putDown, type PanelSurface, type Rect } from './surface.js';

/** A permit for a night somewhere, or a station and where it is on the dial. */
export type PressedThing = { readonly of: 'permit'; readonly to: string } | { readonly of: 'station'; readonly called: string; readonly dial: string };

/** How big each of them is, in type pixels. */
export const PRESSED: Readonly<Record<PressedThing['of'], { readonly width: number; readonly height: number }>> = {
  permit: { width: 78, height: 56 },
  station: { width: 122, height: 52 },
};

/** Draws one in the top left corner of `area`, at a whole number of pixels to each of its own. */
export function drawPressed(surface: PanelSurface, area: Rect, thing: PressedThing): void {
  const { width, height } = PRESSED[thing.of];
  const scale = Math.max(1, Math.floor(Math.min(area.width / width, area.height / height)));
  const on = new PanelBuffer(width, height);
  if (thing.of === 'permit') permit(on, thing.to);
  else station(on, thing.called, thing.dial);
  putDown(surface, area, on, scale);
}

/* --- The permit ----------------------------------------------------------- */

/** The sheet of it, and where it has been folded: between this dot and the next. */
const [SHEET_WIDE, SHEET_TALL] = [72, 50];
const [DOWN, ACROSS] = [35, 25];

/** The same piece of paper that was under the heel: see `bootHeel` in `render/found/longlightShore.ts`. */
function permit(on: PanelBuffer, to: string): void {
  const chance = chanceOf(41);
  const [left, top] = [1, 1];
  const isOnIt = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SHEET_WIDE && y < SHEET_TALL && !((x === 0 || x === SHEET_WIDE - 1) && (y === 0 || y === SHEET_TALL - 1));
  const put = (x: number, y: number, ink: PanelInk): void => pixel(on, left + x, top + y, ink);
  // It lies on the page, and a sheet that has been folded does not lie flat on it.
  for (let y = 2; y < SHEET_TALL + 2; y += 1) {
    for (let x = 2; x < SHEET_WIDE + 2; x += 1) {
      const out = Math.max(x - SHEET_WIDE, y - SHEET_TALL);
      if (!isOnIt(x, y) && (out < 1 || (x + y) % 2 === 0)) put(x, y, 'paperShade');
    }
  }
  for (let y = 0; y < SHEET_TALL; y += 1) {
    for (let x = 0; x < SHEET_WIDE; x += 1) {
      if (!isOnIt(x, y)) continue;
      // Each of the two folds stands up a little, and has a light side and a dark one.
      const [over, under] = [x - DOWN, y - ACROSS];
      const shade = 0.16 + (under > 0 ? 0.5 * Math.exp(-under / 4) : 0) + (over > 0 ? 0.42 * Math.exp(-over / 4) : 0) + (under <= 0 && over <= 0 ? -0.1 : 0);
      const edge = x === 0 || y === 0 || x === SHEET_WIDE - 1 || y === SHEET_TALL - 1;
      const fold = under === 0 || over === 0;
      put(x, y, edge ? 'paperShade' : fold ? (chance() < 0.7 ? 'paperShade' : 'paperEdge') : shade > bayer4x4(x, y) ? 'paperEdge' : 'paperLit');
    }
  }
  // Printed. No letter of it is on a fold.
  const print = (text: string, y: number, ink: PanelInk = 'inkSoft'): void => void drawText(on, left + 6, top + y, text, ink);
  const [first = '', second = ''] = to.toUpperCase().split(' ');
  print('PERMIT', 4, 'ink');
  print(first, 14);
  print(second, 31);
  print('1 NIGHT', 41);
  // Stamped, with a day across the middle of it, and never handed to anybody.
  for (let y = 0; y < SHEET_TALL; y += 1) {
    for (let x = 0; x < SHEET_WIDE; x += 1) {
      const [dx, dy] = [x - 58, y - 36];
      const [d, off] = [Math.hypot(dx, dy), dy + dx * 0.26];
      const ring = d > 10 && d < 11.6;
      const bars = d < 10 && Math.abs(Math.abs(off) - 4) < 0.55;
      const day = d < 8.6 && Math.abs(off) < 2.1 && (dx + 30) % 4 < 2.6;
      if ((ring || bars || day) && chance() < 0.86) put(x, y, 'stamp');
    }
  }
  // What it was lying in. Most of it has gone down into the one fold, and some of it along the other, and there is always a little more.
  const loose = (x: number, y: number): void => put(x, y, chance() < 0.45 ? 'amber' : chance() < 0.7 ? 'paperShade' : 'inkSoft');
  for (let x = 4; x < SHEET_WIDE - 4; x += 1) {
    const deep = Math.round(1 + 4.2 * Math.exp(-(((x - DOWN - 5) / 13) ** 2)) + 0.9 * Math.sin(x * 0.5) * Math.sin(x * 0.19 + 1));
    for (let n = 0; n < deep; n += 1) {
      const which = chance();
      // Two of its grains to every one of the light between them, and the side of it that is turned away.
      put(x, ACROSS - 1 + n, n === deep - 1 ? (which < 0.6 ? 'paperShade' : 'inkSoft') : which < 0.07 ? 'inkSoft' : which < 0.2 ? 'paperLit' : (x + n) % 2 === 0 ? 'amber' : 'paperEdge');
    }
    if (chance() < 0.04 + deep * 0.06) loose(x, ACROSS + deep + Math.floor(chance() * 3));
    if (chance() < deep * 0.05) loose(x, ACROSS - 2 - Math.floor(chance() * 2));
  }
  for (let y = ACROSS + 3; y < SHEET_TALL - 2; y += 1) if (chance() < 0.8 - (y - ACROSS) * 0.026) loose(DOWN + (chance() < 0.75 ? 0 : 1), y);
  for (let n = 0; n < 9; n += 1) loose(Math.round(DOWN + 2 + (chance() - 0.5) * 22), SHEET_TALL + 2 + Math.floor(chance() * 2.6));
}

/* --- The station ---------------------------------------------------------- */

/** Where the sprig lies in it. */
const SPRIG_AT = 86;

/** Each shoot of it: where it leaves the stem, where its tip is, and how much of the way down from there is in flower. */
const SHOOTS: readonly { readonly from: readonly [number, number]; readonly tip: readonly [number, number]; readonly flowers: number }[] = [
  { from: [15, 43], tip: [2, 21], flowers: 10 },
  { from: [15, 41], tip: [32, 18], flowers: 12 },
  { from: [16, 37], tip: [8, 7], flowers: 18 },
  { from: [16, 33], tip: [25, 5], flowers: 17 },
  { from: [15, 51], tip: [17, 0], flowers: 24 },
];

/** Its name as the book prints it, and then where it is, as they wrote it down on the night. */
function station(on: PanelBuffer, called: string, dial: string): void {
  const chance = chanceOf(77);
  drawText(on, 0, 11, called, 'ink', { proportional: true });
  const line = 38;
  for (let x = 0; x < SPRIG_AT - 4; x += 3) pixel(on, x, line, 'inkSoft');
  const writes = { chance: (p: number) => chance() < p, range: (a: number, b: number) => a + (b - a) * chance() };
  write((x, y, _ink, k = 1) => pixel(on, x, y, k > 1.25 ? 'paperShade' : 'inkSoft'), 'yours', dial, Math.max(0, Math.round((SPRIG_AT - 8 - widthOf('yours', dial)) / 2)), line - 9, writes);
  heather(on, SPRIG_AT, 0, chance);
}

/** Heather, as flat as it gets in a book: browner than it was, and it has left some of that on the page. */
function heather(on: PanelBuffer, left: number, top: number, chance: () => number): void {
  const dots: [number, number, PanelInk][] = [];
  const put = (x: number, y: number, ink: PanelInk): void => void dots.push([x, y, ink]);
  for (const { from, tip, flowers } of SHOOTS) {
    const tall = from[1] - tip[1];
    /** It goes out from the stem, and then up. */
    const at = (down: number): number => Math.round(tip[0] + (from[0] - tip[0]) * Math.max(0, down / tall) ** 2.6);
    for (let down = 0; down <= tall; down += 1) {
      const [x, y, next] = [at(down), tip[1] + down, at(down + 1)];
      for (let n = Math.min(x, next); n <= Math.max(x, next); n += 1) put(n, y, 'inkSoft');
      // Leaves no bigger than a grain of rice, close up along it, first on the one side and then on the other.
      if (down >= flowers) {
        if (down < tall - 2 && down % 2 === 0) put(x + (down % 4 === 0 ? 1 : -1), y, 'inkSoft');
        continue;
      }
      if (down < 2) {
        put(x, y, 'stamp');
        continue;
      }
      // And bells, two and two, each of them dark where it hangs from and gone pale at its mouth.
      const wide = down < 5 ? 1 : down < 13 ? 2 : 3;
      for (const side of [-1, 1]) {
        const row = (down + (side > 0 ? 1 : 0)) % 3;
        if (row === 2) continue;
        for (let n = 1; n <= wide; n += 1) put(x + side * n, y, n === wide && row === 1 && chance() < 0.6 ? 'paperShade' : 'stamp');
      }
    }
  }
  for (const [x, y] of dots) if (chance() < 0.3) pixel(on, left + x + 1, top + y + 1, 'paperEdge');
  for (const [x, y, ink] of dots) pixel(on, left + x, top + y, ink);
  // Held down with a slip of paper.
  for (let y = 0; y < 5; y += 1) for (let x = 0; x < 15; x += 1) pixel(on, left + 8 + x, top + 44 + y - (x > 7 ? 1 : 0), y === 0 || y === 4 || x === 0 || x === 14 ? 'paperShade' : 'paperLit');
}
