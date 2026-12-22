/**
 * Room left on a page, and the caps of keys.
 *
 * A new booklet used to be four headings in a row, each with a line under it
 * to say that there was nothing there yet. An album says that by having empty
 * corners in it. So the places are printed on the page the way they are in a
 * booklet that is meant to be filled: a dotted ring with something faint in
 * the middle where a stamp goes, four mounts where a photograph does, and the
 * outline of a ticket.
 */

import { drawBevelBox } from './chrome.js';
import type { PanelInk } from './palette.js';
import { bottom, pixel, right, type PanelSurface, type Rect } from './surface.js';

export type PlaceFor = 'stamp' | 'photo' | 'stub' | 'record';

/** How tall a row of them is, in type pixels, and how far apart they stand. */
export const PLACE_ROWS: Readonly<Record<PlaceFor, number>> = { stamp: 40, photo: 38, stub: 26, record: 25 };
const APART = 6;
const MOST: Readonly<Record<PlaceFor, number>> = { stamp: 6, photo: 4, stub: 2, record: 1 };

/** What is faintly in the middle of each ring. Different every time along the row. */
const MOTIFS: readonly (readonly string[])[] = [
  // The fire.
  ['......#......', '.....##......', '.....###.....', '....####..#..', '..#.#####.#..', '..#######.##.', '.###########.', '.####...####.', '.###..#..###.', '..##.###.##..', '...#######...'],
  // A tent, with its door open.
  ['......#......', '.....###.....', '....##.##....', '....#...#....', '...##.#.##...', '...#..#..#...', '..##.###.##..', '..#..###..#..', '.##.#####.##.', '.#..#####..#.', '#############'],
  // A pine.
  ['......#......', '.....###.....', '....#####....', '.....###.....', '....#####....', '...#######...', '....#####....', '...#######...', '..#########..', '......#......', '......#......'],
  // The moon and a couple of stars.
  ['....####.....', '..####....#..', '..###........', '.###.........', '.###......#..', '.###.........', '.####........', '..###.....#..', '..#####..##..', '....#####....', '.............'],
  // Something out of the lake.
  ['.............', '.....###.....', '...######...#', '..########.##', '.##.#########', '.############', '..########.##', '...######...#', '.....##......', '.............', '.............'],
  // The s'more.
  ['..#########..', '.###########.', '.............', '.###########.', '..###.#.###..', '.#.........#.', '.#.........#.', '..#.#...#.#..', '.###########.', '.............', '.###########.'],
];

/** A row of empty places across `area`, as many as it has room for. */
export function drawPlaces(surface: PanelSurface, area: Rect, of: PlaceFor, ink: PanelInk = 'paperShade'): void {
  const scale = Math.max(1, Math.round(area.height / PLACE_ROWS[of]));
  const wide =
    of === 'stamp' ? area.height : of === 'photo' ? Math.round((area.height * 16) / 10) : of === 'stub' ? 84 * scale : area.width;
  const step = wide + APART * scale;
  const many = Math.max(1, Math.min(MOST[of], Math.floor((area.width + APART * scale) / step)));
  for (let i = 0; i < many; i += 1) {
    const place: Rect = { x: area.x + i * step, y: area.y, width: Math.min(wide, area.width), height: area.height };
    if (of === 'stamp') drawRing(surface, place, MOTIFS[i % MOTIFS.length]!, scale, ink);
    else if (of === 'photo') drawMounts(surface, place, scale, ink);
    else if (of === 'stub') drawTicket(surface, place, scale, ink);
    else drawRuled(surface, place, scale, ink);
  }
}

function drawRing(surface: PanelSurface, area: Rect, motif: readonly string[], scale: number, ink: PanelInk): void {
  const [cx, cy] = [area.x + (area.width - 1) / 2, area.y + (area.height - 1) / 2];
  const radius = Math.min(area.width, area.height) / 2 - 1;
  const dots = Math.round((radius * 2 * Math.PI) / 4);
  for (let n = 0; n < dots; n += 1) {
    const angle = (n / dots) * Math.PI * 2;
    const [x, y] = [Math.round(cx + Math.cos(angle) * radius), Math.round(cy + Math.sin(angle) * radius)];
    pixel(surface, x, y, ink);
    pixel(surface, x + 1, y, ink);
  }
  const [w, h] = [motif[0]!.length * scale, motif.length * scale];
  const [left, top] = [Math.round(cx - (w - 1) / 2), Math.round(cy - (h - 1) / 2)];
  motif.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '#') surface.fill(left + x * scale, top + y * scale, scale, scale, ink);
    }
  });
}

/** The four corners a print is slipped into, and a hairline where its edge would be. */
function drawMounts(surface: PanelSurface, area: Rect, scale: number, ink: PanelInk): void {
  for (let x = area.x; x < right(area); x += 3) {
    pixel(surface, x, area.y, ink);
    pixel(surface, x, bottom(area) - 1, ink);
  }
  for (let y = area.y; y < bottom(area); y += 3) {
    pixel(surface, area.x, y, ink);
    pixel(surface, right(area) - 1, y, ink);
  }
  const leg = 8 * scale;
  for (let y = 0; y < leg; y += 1) {
    const run = leg - y;
    surface.fill(area.x, area.y + y, run, 1, ink);
    surface.fill(right(area) - run, area.y + y, run, 1, ink);
    surface.fill(area.x, bottom(area) - 1 - y, run, 1, ink);
    surface.fill(right(area) - run, bottom(area) - 1 - y, run, 1, ink);
  }
}

/** A ticket, bitten at both ends, with the part that is torn off marked off. */
function drawTicket(surface: PanelSurface, area: Rect, scale: number, ink: PanelInk): void {
  const [middle, bite] = [area.y + Math.floor(area.height / 2), 4 * scale];
  for (let x = area.x; x < right(area); x += 1) {
    pixel(surface, x, area.y, ink);
    pixel(surface, x, bottom(area) - 1, ink);
  }
  for (let y = area.y; y < bottom(area); y += 1) {
    const off = Math.abs(y - middle);
    const into = off < bite ? Math.round(Math.sqrt(bite * bite - off * off)) : 0;
    pixel(surface, area.x + into, y, ink);
    pixel(surface, right(area) - 1 - into, y, ink);
  }
  const tear = right(area) - 24 * scale;
  for (let y = area.y + 2; y < bottom(area) - 1; y += 3) pixel(surface, tear, y, ink);
  for (let n = 0; n < 3; n += 1) {
    const [y, w] = [area.y + (7 + n * 5) * scale, [36, 26, 31][n]! * scale];
    surface.fill(area.x + 12 * scale, y, w, scale, ink);
  }
  const star = ['..#..', '..#..', '#####', '.###.', '##.##'];
  star.forEach((row, y) => {
    for (let x = 0; x < 5; x += 1) {
      if (row[x] === '#') surface.fill(tear + (8 + x) * scale, middle - (3 - y) * scale, scale, scale, ink);
    }
  });
}

/** Three lines to be written on, and a box to tick beside each. */
function drawRuled(surface: PanelSurface, area: Rect, scale: number, ink: PanelInk): void {
  for (let n = 0; n < 3; n += 1) {
    const [y, box] = [area.y + (n * 9 + 6) * scale, 5 * scale];
    for (let x = area.x + box + 4 * scale; x < right(area); x += 2) pixel(surface, x, y, ink);
    for (let k = 0; k <= box; k += 1) {
      pixel(surface, area.x + k, y - box, ink);
      pixel(surface, area.x + k, y, ink);
      pixel(surface, area.x, y - k, ink);
      pixel(surface, area.x + box, y - k, ink);
    }
  }
}

/** A key, seen from above. */
export function drawKeyCap(surface: PanelSurface, area: Rect): void {
  drawBevelBox(surface, area, 'paperLit', 'out', 'ink');
}
