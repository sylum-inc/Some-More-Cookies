/** What there is to find at Cicada Bottoms: in a can, and on the end of a boat. */

import { blitText } from '../bitmapFont.js';
import { outside, type FindModel, type Stage } from '../findMaker.js';
import { INK, card, flag, flat, letters, lookingDown, photograph } from '../findParts.js';
import { metal } from '../landmarkSheet.js';
import { CAN, TRANSOM } from '../measures.js';
import { blotches, mix, type Ink, type Put } from '../sheet.js';
import type { Point } from '../tubes.js';

/** The third can along. The rest of them are only cans. */
const tackleCan: FindModel = {
  cells: {
    can: [32, 20, (put, cell, rng) => metal(put, cell, rng, [146, 52, 44], { rust: 0.62, runs: 6 })],
    inside: [32, 20, (put, cell, rng) => metal(put, cell, rng, [96, 80, 66], { rust: 0.8, runs: 4 })],
    steel: [8, 8, (put, cell, rng) => metal(put, cell, rng, [158, 158, 154], { rust: 0.3, runs: 1 })],
    lead: [6, 6, flat([104, 106, 112], 0.3)],
    china: [8, 8, flat([222, 218, 204], 0.12)],
    photo: [66, 48, (put, cell, rng, { year }) => {
      photograph(put, cell, rng, (x, y, wide, high) => tenFeetLong(x, y, wide, high), { edge: 2, faded: 0.14 });
      // The day, in the corner, the way that cameras did.
      const day = `'${String((year - 11) % 100).padStart(2, '0')} 7 19`;
      blitText((x, y) => put(cell.x + 13 + x, cell.y + 36 + y, [255, 150, 56]), 0, 0, day);
      // Sealed in, and lifting at the edges.
      for (let x = 0; x < cell.w; x++) for (const y of [0, cell.h - 1]) put(cell.x + x, cell.y + y, [196, 204, 196], 0.9 + rng.next() * 0.2);
      for (let y = 0; y < cell.h; y++) for (const x of [0, cell.w - 1]) put(cell.x + x, cell.y + y, [196, 204, 196], 0.9 + rng.next() * 0.2);
      for (let k = 0; k < 26; k++) put(cell.x + 36 - Math.floor(k / 3), cell.y + 3 + k, [236, 238, 224]);
    }],
    back: [12, 10, flat([206, 208, 196])],
  },
  build: (f, { can, inside, steel, lead, china, photo, back }) => {
    const { at, level } = lookingDown(CAN.down);
    const [r, h] = [0.064, 0.158];
    // Tipped up to see into, on the front edge of it.
    const tipped: Stage = [0.22, at(-0.012, -0.098, -0.06), [level + 0.95, 0, 0.14]];
    f.part([[0.05, at(0, -0.15, -0.055), [level, 0, 0]], tipped, [1, tipped[1], tipped[2]!]], () => {
      f.turned({ at: [0, 0, 0], profile: [[0, 0], [r, 0], [r, h]], sides: 12, cell: can! });
      f.turned({ at: [0, 0, 0], profile: [[r * 1.04, h - 0.008], [r * 1.04, h + 0.002], [r * 0.95, h + 0.002], [r * 0.95, 0.006], [0, 0.006]], sides: 12, cell: inside! });
      const comes = (from: number, lies: Point, turn: Point, build: () => void): void => {
        const [there, turned] = outside(tipped, at(...lies), [level + turn[0], turn[1], turn[2]]);
        f.part([[from, [0, 0.03, 0.03], [0, 0, 0]], [from + 0.07, [lies[0] * 0.3, h + 0.03, 0.02], [turned[0] / 2, turned[1] / 2, turned[2] / 2]], [from + 0.15, there, turned], [1, there, turned]], build);
      };
      // What anybody would keep in one.
      comes(0.24, [0.104, -0.147, 0.05], [0, 0.5, 0], () => {
        const bend: Point[] = [[0, 0, -0.03], [0, 0, 0.012], [0.008, 0, 0.022], [0.017, 0, 0.016], [0.018, 0, 0.004], [0.014, 0, 0.008]];
        bend.slice(1).forEach((to, i) => f.pole(bend[i]!, to, 0.0018, 0.0016, steel!, 4));
        f.slab({ at: [0, 0, -0.032], size: [0.006, 0.003, 0.006], top: steel! });
      });
      for (const [i, x, z] of [[0, 0.07, 0.075], [1, 0.084, 0.088], [2, 0.064, 0.094]] as const) {
        comes(0.28 + i * 0.03, [x, -0.146, z], [0, i, 0], () => f.turned({ at: [0, -0.004, 0], profile: [[0, 0], [0.0045, 0.003], [0.0045, 0.006], [0, 0.009]], sides: 5, cell: lead! }));
      }
      comes(0.34, [0.13, -0.139, 0.01], [1.57, 0.7, 0], () => {
        f.turned({ at: [0, 0, 0], profile: [[0, 0], [0.006, 0], [0.006, 0.016], [0.011, 0.017], [0.011, 0.026], [0.007, 0.027]], sides: 6, cell: steel! });
        f.turned({ at: [0, 0, 0], profile: [[0.007, 0.027], [0.0055, 0.052], [0.003, 0.053], [0.003, 0.06], [0, 0.06]], sides: 6, cell: china! });
      });
      // And what was under it, standing on its end.
      const [there, turned] = outside(tipped, [-0.026, 0.03, 0.09], [0, 0, 0.045]);
      const [half, ways] = outside(tipped, [-0.02, 0, 0.09], [-0.3, 0, 0.5]);
      f.part([[0.44, [0, 0.082, 0], [0, 0, Math.PI / 2]], [0.56, [0, 0.16, 0], [0, 0, Math.PI / 2]], [0.66, half, ways], [0.76, there, turned], [1, there, turned]], () => card(f, photo!, back!, back!, [0.15, 0.109], 0.001));
    });
  },
};

/** Two people on the end of this platform, and what they have between them. */
function tenFeetLong(x: number, y: number, wide: number, high: number): Ink {
  const deck = high * 0.8;
  const [HAT, SHIRT, CHECK, SKIN, TAN, TEETH]: Ink[] = [[196, 166, 92], [206, 202, 190], [176, 58, 48], [206, 150, 112], [170, 112, 78], [250, 246, 236]];
  // It is as long as the two of them are tall, and one of them has the wrong end of it.
  const along = (x - wide * 0.5) / (wide * 0.49);
  const back = high * 0.58 - 2.4 * Math.cos(along * 1.7);
  const deep = along > 0.4 ? 6.6 * Math.sqrt(Math.max(0, 1 - ((along - 0.4) / 0.6) ** 2)) : along > -0.8 ? 6.6 - 5 * ((0.4 - along) / 1.2) ** 1.3 : 0;
  const tail = along < -0.74 && along > -1 ? 1.4 + (-0.74 - along) * 24 : 0;
  const off = Math.abs(y - back);
  if (off < deep || off < tail) {
    if (Math.hypot(x - wide * 0.89, y - back + 1.8) < 1.2) return INK;
    // Its mouth, and behind that its gill.
    if ((x > wide * 0.9 && Math.abs(y - back - 2) < 0.7) || Math.abs(x - wide * 0.8 - 0.1 * (y - back) ** 2) < 0.7) return [58, 52, 50];
    if (along < -0.74) return (x + y) % 2 === 0 ? [70, 76, 66] : [104, 108, 90];
    return y > back + deep * 0.34 ? [224, 218, 198] : (x * 3 + y * 5) % 7 < 2 ? [66, 72, 62] : [100, 110, 90];
  }
  // The fin along the top of it.
  if (along > -0.3 && along < 0.3 && y <= back - deep && y > back - deep - 2.4 + Math.abs(along) * 5) return [70, 76, 66];
  for (const [cx, top, body, skin, hat] of [[wide * 0.28, 7, CHECK!, SKIN!, HAT!], [wide * 0.7, 5, SHIRT!, TAN!, null]] as const) {
    const [hx, hy] = [(x - cx) / 4.6, (y - top - 5) / 5.4];
    if (hat && Math.abs(x - cx) < 7.5 && Math.abs(y - top - 1) < 1) return hat;
    if (hat && Math.abs(x - cx) < 4.2 && y >= top - 3 && y <= top) return hat;
    if (Math.hypot(hx, hy) < 1) {
      // Eyes shut and mouth open.
      if (Math.abs(Math.abs(x - cx) - 2) < 1 && Math.abs(y - top - 3.6) < 0.7) return [62, 40, 34];
      if (Math.abs(x - cx) < 2.9 && y > top + 6 && y < top + 9 - Math.abs(x - cx) * 0.4) return y < top + 7.2 ? TEETH! : [96, 36, 34];
      return !hat && hy < -0.5 ? [58, 42, 36] : skin;
    }
    // Arms under it, and the rest of them behind it.
    if (Math.abs(x - cx) < 6.6 && y > top + 10 && y < deck) return body === CHECK && ((x % 4 < 1) !== (y % 4 < 1)) ? [112, 36, 38] : y > high * 0.68 ? [64, 74, 98] : body;
    if (Math.abs(x - cx) < 10 && y > high * 0.64 && y < high * 0.71) return skin;
  }
  if (y > deck) return Math.floor(y) % 3 === 0 ? [72, 62, 54] : [134, 120, 102];
  const trunk = [0.05, 0.47, 0.9].some((at, i) => Math.abs(x - wide * at) < 2.4 + i * 0.5 + Math.max(0, y - high * 0.4) * 0.12);
  if (trunk) return [88, 82, 76];
  return y > high * 0.52 ? [46, 46, 40] : mix([128, 148, 118], [84, 104, 76], (Math.sin(x * 0.9) + Math.sin(y * 1.3 + x * 0.2) + 2) / 4);
}

/** Her name, and where she was from: with the river still on it, or not. */
const transom = (scraped: boolean): FindModel['cells'][string] => [TRANSOM.across, TRANSOM.down, (put, cell, rng) => {
  metal(put, cell, rng, [104, 110, 76], { rust: 0.14, runs: 3 });
  // Whoever did it went to and fro, with the edge of something.
  if (scraped) for (let y = 1; y < cell.h - 3; y++) for (let x = 2; x < cell.w - 2; x++) if ((x + y * 3 + Math.floor(y / 5) * 7) % 11 < 6) put(cell.x + x, cell.y + y, [142, 148, 112], 0.94 + rng.next() * 0.12);
  const white: Ink = scraped ? [250, 247, 232] : [226, 222, 200];
  const written = new Set<number>();
  const on: Put = (x, y, ink, k) => {
    written.add((y - cell.y) * cell.w + (x - cell.x));
    put(x, y, ink, k);
  };
  letters(on, cell, TRANSOM.name, Math.round((cell.w - TRANSOM.name.length * 6 + 1) / 2), 5, white, rng, 0.02);
  letters(on, cell, TRANSOM.port, Math.round((cell.w - TRANSOM.port.length * 6 + 1) / 2), 16, white, rng, 0.02);
  // Where the water has been up to, and what has grown there since.
  const [weed, hangs] = [blotches(rng, 7), blotches(rng, 3)];
  for (let x = 0; x < cell.w; x++) for (let y = 0; y < cell.h; y++) {
    const up = cell.h - y - (scraped ? 2 : 4) - 5 * weed(x, 2) * (scraped ? 0.3 : 1);
    // It is over some of what is written there, and there is enough of each letter left.
    if (up < 0 || (!scraped && weed(x + 50, y) > 0.72 && hangs(x, y * 0.4) > 0.34 && !written.has(y * cell.w + x))) put(cell.x + x, cell.y + y, up < -3 ? [34, 42, 26] : [72, 92, 44], 0.86 + rng.next() * 0.28);
  }
  // The bolts that a motor hung on.
  for (const x of [34, 46]) for (const y of [2, 27]) for (const [a, b, k] of [[0, 0, 1], [1, 0, 0.7], [0, 1, 0.6]] as const) put(cell.x + x + a, cell.y + y + b, [128, 92, 66], k);
}];

const theEndOfHer: FindModel['build'] = (f, { transom }) => {
  // Narrower at the foot, because its sides come in.
  const w = TRANSOM.wide / 2 + 0.012;
  const [n, h] = [w - TRANSOM.narrows, TRANSOM.high / 2];
  flag(f, transom!, [[-w, h], [w, h], [n, -h], [-n, -h]], [w * 2, h * 2]);
};

const boatName: FindModel = { cells: { transom: transom(false) }, build: theEndOfHer };

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const CICADA_BOTTOMS: Readonly<Record<string, FindModel>> = {
  cb_coffee_can_tackle: tackleCan,
  cb_boat_name: boatName,
};
export const LEFT_AT_CICADA_BOTTOMS: Readonly<Record<string, FindModel>> = { cb_boat_name: { cells: { transom: transom(true) }, build: theEndOfHer } };
