/**
 * Somebody else at the fire: what they look like, what they are painted with,
 * and how they are put together.
 *
 * They were six boxes: a cube for a head, a bar through the chest for arms, and
 * nobody had a face, a hand or a foot. A person across a fire is seventy dots
 * tall and their head is ten, so most of who somebody is has to be in the shape
 * of them and in what they have on: a hat, a beard, a check shirt, a yellow
 * coat. Those come from the account and from nothing else, so that a friend is
 * the same friend on every machine and every visit.
 *
 * Made the way the animals are: one skin over a few joints, one mesh however
 * many pieces, bent on the processor. Standing at nothing, arms at their sides,
 * facing +X with +Z on their right. Everything is written for somebody 1.75 m
 * tall and made bigger or smaller all together.
 */

import { Rng, hashString } from '@somemore/sim';
import { Body, type Cells, type Hide, type Hoop } from './animalMaker.js';
import { blotches, layOut, mix, paintSheet, type Ink, type Put } from './sheet.js';
import type { Cell, Point } from './tubes.js';

/** How tall what is written below is. */
export const WRITTEN_M = 1.75;

/* Who they are ------------------------------------------------------------- */

export type Cut = 'cropped' | 'short' | 'curly' | 'long' | 'tied' | 'bald';
export type Hat = 'none' | 'beanie' | 'bobble' | 'cap' | 'brim';
export type Top = 'flannel' | 'quilted' | 'jumper' | 'raincoat' | 'fleece' | 'denim';
export type Legs = 'jeans' | 'cords' | 'canvas';

export interface Looks {
  readonly tall: number;
  /** How wide against how tall, 1 being middling. */
  readonly broad: number;
  readonly skin: Ink;
  readonly hair: Ink;
  readonly cut: Cut;
  /** None of it, a day or two of it, or all of it. */
  readonly beard: 0 | 1 | 2;
  readonly glasses: boolean;
  readonly hat: Hat;
  readonly wool: Ink;
  readonly top: Top;
  readonly cloth: Ink;
  readonly second: Ink;
  readonly legs: Legs;
  readonly legInk: Ink;
  readonly boots: Ink;
  readonly laces: Ink;
  /** With the ends of the fingers out of them. */
  readonly gloves: boolean;
  readonly scarf: boolean;
  readonly pack: Ink;
  /** Whether they are somebody who has brought a mug of something. */
  readonly mug: boolean;
  /** Their own, 0 to 1, for whatever they do in their own time. */
  readonly own: number;
}

const SKINS: readonly Ink[] = [[60, 38, 28], [78, 50, 36], [98, 64, 45], [114, 76, 52], [128, 88, 64], [142, 100, 76], [152, 110, 87]];
const DARK_HAIR: readonly Ink[] = [[20, 16, 15], [28, 21, 18], [40, 28, 21]];
const ANY_HAIR: readonly Ink[] = [...DARK_HAIR, [66, 44, 28], [104, 66, 34], [128, 98, 56], [112, 52, 26], [112, 108, 102]];
const WOOLS: readonly Ink[] = [[112, 40, 32], [138, 98, 36], [44, 66, 76], [58, 72, 46], [128, 116, 94], [50, 46, 50]];
/** What each thing somebody might have on comes in: most of it, and the rest of it. */
const WARDROBE: Readonly<Record<Top, readonly (readonly [Ink, Ink])[]>> = {
  flannel: [[[50, 78, 52], [22, 28, 26]], [[132, 92, 36], [48, 34, 24]], [[48, 68, 106], [22, 26, 38]], [[108, 100, 84], [44, 36, 34]]],
  quilted: [[[40, 54, 82], [22, 28, 42]], [[142, 72, 34], [70, 34, 20]], [[46, 72, 52], [24, 36, 28]], [[86, 46, 70], [42, 24, 36]]],
  jumper: [[[140, 126, 102], [92, 60, 40]], [[72, 76, 82], [146, 134, 116]], [[38, 70, 60], [138, 124, 96]], [[96, 36, 40], [142, 124, 98]]],
  raincoat: [[[156, 118, 34], [98, 70, 22]], [[36, 88, 92], [20, 50, 54]], [[82, 84, 50], [46, 48, 30]], [[132, 44, 34], [74, 26, 22]]],
  fleece: [[[54, 80, 106], [26, 32, 44]], [[120, 66, 46], [42, 34, 32]], [[78, 94, 66], [34, 40, 32]]],
  denim: [[[56, 74, 102], [136, 122, 98]], [[42, 48, 58], [116, 104, 86]]],
};
const LEGS: Readonly<Record<Legs, readonly Ink[]>> = {
  jeans: [[42, 54, 76], [56, 70, 92], [34, 36, 44]],
  cords: [[84, 58, 36], [66, 68, 46], [96, 72, 40]],
  canvas: [[88, 78, 58], [58, 62, 52], [70, 58, 48]],
};
const LEATHERS: readonly Ink[] = [[74, 46, 28], [52, 36, 28], [98, 68, 40], [44, 42, 42]];
const LACES: readonly Ink[] = [[128, 44, 34], [134, 116, 84], [130, 96, 38]];

/** Who somebody is to look at. The same account is the same person everywhere, every time. */
export function looksOf(accountId: string): Looks {
  const rng = new Rng(hashString(`camper:${accountId}`));
  const pick = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;
  // One draw each, in one order, so that a new choice further down leaves everybody's face alone.
  const tall = rng.range(1.58, 1.9);
  const broad = rng.range(0.91, 1.1);
  const skin = pick(SKINS);
  const hair = pick(skin[0] < 110 ? DARK_HAIR : ANY_HAIR);
  const cut = pick<Cut>(['cropped', 'short', 'short', 'curly', 'long', 'tied', 'tied', 'bald']);
  const beard = pick([0, 0, 0, 1, 2] as const);
  const glasses = rng.chance(0.25);
  const hat = pick<Hat>(['none', 'none', 'none', 'none', 'beanie', 'beanie', 'bobble', 'cap', 'brim']);
  const wool = pick(WOOLS);
  const top = pick<Top>(['flannel', 'quilted', 'jumper', 'raincoat', 'fleece', 'denim']);
  const [cloth, second] = pick(WARDROBE[top]);
  const legs = pick<Legs>(['jeans', 'jeans', 'cords', 'canvas']);
  const legInk = pick(LEGS[legs]);
  return {
    tall,
    broad,
    skin,
    hair,
    cut,
    // Hair down the back and all of a beard is one person in a hundred, and this is a handful of people.
    beard: cut === 'long' || cut === 'tied' ? (Math.min(beard, 1) as 0 | 1) : beard,
    glasses,
    hat,
    wool,
    top,
    cloth,
    second,
    legs,
    legInk,
    boots: pick(LEATHERS),
    laces: pick(LACES),
    gloves: rng.chance(0.3),
    scarf: rng.chance(0.25),
    pack: pick([[52, 66, 50], [116, 56, 34], [44, 56, 78], [104, 86, 52]] as const),
    mug: rng.chance(0.55),
    own: rng.next(),
  };
}

/* What they are painted with ------------------------------------------------ */

export const PERSON_SHEET = 128;

/** How many sides each part has. A cell goes round once, with the middle of one facet of it dead ahead. */
const SIDES = { head: 8, torso: 8, limb: 6, arm: 5, hand: 4, boot: 6 } as const;

const WANTS = {
  head: [64, 36],
  hat: [48, 16],
  torso: [64, 44],
  sleeve: [36, 40],
  leg: [36, 46],
  boot: [24, 26],
  palm: [32, 10],
  fingers: [32, 14],
  neck: [18, 8],
  collar: [40, 8],
  hair: [20, 26],
  pack: [24, 26],
  roll: [18, 10],
  lamp: [18, 16],
  glass: [6, 6],
  side: [12, 8],
  top: [8, 8],
  dark: [6, 6],
  lid: [6, 5],
  ear: [6, 8],
  camera: [18, 12],
  mug: [18, 8],
} as const satisfies Record<string, readonly [number, number]>;

/** Where on somebody's sheet everything is. The same for everybody. */
export const PERSON_CELLS: Cells & Readonly<Record<keyof typeof WANTS, Cell>> = layOut(PERSON_SHEET, WANTS);

/** Which way a column of a cell faces, radians round from dead ahead: right is more, and it is behind them at both ends. */
const facing = (cell: Cell, sides: number, x: number): number => ((x + 0.5) / cell.w) * Math.PI * 2 - (Math.ceil(sides / 2) - 0.5) * ((Math.PI * 2) / sides);

const WHITE: Ink = [150, 143, 133];
const EYES: Ink = [22, 16, 14];
const LENS: Ink = [92, 100, 104];
const RIMS: Ink = [26, 22, 22];
const PALE: Ink = [142, 132, 112];
const STEEL: Ink = [116, 118, 120];
const SOLE: Ink = [22, 19, 18];
const CREAM: Ink = [150, 142, 124];

const darker = (ink: Ink, k: number): Ink => [ink[0] * k, ink[1] * k, ink[2] * k];
/** What blood is under. */
const warmer = ([r, g, b]: Ink, k: number): Ink => [r * (1 + 0.1 * k), g * (1 - 0.13 * k), b * (1 - 0.14 * k)];

/** From the top of a head to under the chin, metres up, and where the rows of a face are on it. */
const CROWN_M = 1.782;
const CHIN_M = 1.512;
const down = (y: number): number => (CROWN_M - y) / (CROWN_M - CHIN_M);

/** How far down the head there is hair on this side of it, metres up. */
function hairline(looks: Looks, a: number): number {
  const round = Math.abs(a);
  const { cut } = looks;
  if (cut === 'bald') return round < 1.15 ? 9 : round < 1.5 ? 1.69 : 1.685;
  const front = cut === 'long' ? 1.712 : cut === 'curly' ? 1.7 : 1.722;
  if (round < 0.5) return front + (cut === 'short' ? 0.012 * Math.sin(a * 5 + 1) : 0);
  if (round < 0.95) return front - 0.006;
  // In front of the ear, and behind it down to the neck.
  if (round < 1.3) return cut === 'long' ? 1.55 : cut === 'cropped' ? 1.655 : 1.628;
  if (round < 1.75) return cut === 'long' ? 1.54 : 1.66;
  return cut === 'long' ? 1.5 : 1.572;
}

function paintHead(put: Put, looks: Looks, rng: Rng): void {
  const cell = PERSON_CELLS.head;
  const { skin, hair, beard, glasses, cut } = looks;
  const [patches, strands] = [blotches(rng, 5), blotches(rng, 1.7)];
  const brow = mix(hair, EYES, 0.25);
  for (let y = 0; y < cell.h; y++) {
    const up = CROWN_M - ((y + 0.5) / cell.h) * (CROWN_M - CHIN_M);
    for (let x = 0; x < cell.w; x++) {
      const a = facing(cell, SIDES.head, x);
      const across = Math.abs(a);
      const to = put.bind(null, cell.x + x, cell.y + y);
      if (up > hairline(looks, a)) {
        // In locks, that run the way it was combed.
        const lock = strands(x * (cut === 'curly' ? 1 : 1.6), y * (cut === 'curly' ? 1 : 0.45));
        to(hair, (cut === 'cropped' ? 0.86 : 0.72) + lock * (cut === 'curly' ? 0.75 : 0.5) + (up > 1.74 ? 0.1 : 0));
        continue;
      }
      let ink: Ink = skin;
      let k = 0.97 + patches(x, y) * 0.09;
      // The light is from above and from the fire: a forehead, a nose and two cheeks, and a dark place under each brow.
      if (across < 0.8 && up > 1.675) k *= 1.06;
      if (across < 0.72 && up < 1.662 && up > 1.63) k *= across > 0.16 ? 0.76 : 1.02;
      if (across < 0.13 && up < 1.655 && up > 1.6) k *= 1.12;
      if (across > 0.3 && across < 0.85 && up < 1.628 && up > 1.59) ink = warmer(skin, 0.8);
      if (up < 1.6 && up > 1.592 && across < 0.24) k *= across < 0.07 ? 0.8 : 0.62;
      if (across > 1) k *= 0.9;
      if (up < 1.534) k *= 0.82;
      // A mouth: the line of it, and a lip above and below.
      if (across < 0.34 && Math.abs(up - 1.5665) < 0.0085) {
        ink = up > 1.566 && up < 1.5735 ? darker(warmer(skin, 1), 0.52) : warmer(skin, across < 0.26 ? 1.6 : 0.6);
        if (up < 1.566) k *= 1.04;
      } else if (across < 0.2 && up < 1.558 && up > 1.549) k *= 0.8;
      if (beard > 0 && across < 1.25 && up < 1.592 - Math.max(0, across - 0.42) * -0.062 && !(across < 0.29 && Math.abs(up - 1.5665) < 0.008)) {
        // Up in front of the ears to meet the rest of it.
        const thick = beard === 2 ? 0.86 : 0.34;
        if (across < 0.36 || up < 1.584 + (across - 0.36) * 0.06) {
          ink = mix(ink, hair, thick);
          k *= 0.84 + strands(x * 1.4, y) * 0.36;
        }
      }
      // Eyes: a lid, a white with the dark of it in the middle, and what is under them.
      if (across > 0.21 && across < 0.62) {
        if (up <= 1.6515 && up > 1.644) [ink, k] = [darker(skin, 0.42), 1];
        else if (up <= 1.644 && up > 1.629) [ink, k] = across > 0.31 && across < 0.52 ? [EYES, 1] : [WHITE, 0.9];
      }
      if (across > 0.17 && across < 0.68 && up > 1.6615 - (across > 0.5 ? 0.004 : 0) && up < 1.671 - (across > 0.5 ? 0.004 : 0)) [ink, k] = [mix(skin, brow, 0.86), 1];
      if (glasses) {
        const lens = across > 0.17 && across < 0.68 && up < 1.655 && up > 1.6175;
        const rim = across > 0.12 && across < 0.74 && up < 1.662 && up > 1.61;
        const bar = across <= 0.13 && up < 1.65 && up > 1.642;
        const arm = across >= 0.74 && across < 1.6 && up < 1.65 && up > 1.642;
        if (lens && up > 1.647) ink = LENS;
        else if ((rim && !lens) || bar || arm) [ink, k] = [RIMS, 1];
      }
      to(ink, k);
    }
  }
}

/** One thing somebody has on, at a place on it: its colour, round from dead ahead, and across and down in texels. */
type Weave = (a: number, x: number, y: number) => readonly [Ink, number];

/** What a top is made of, front and back, and its sleeves. */
function weave({ top, cloth, second }: Looks, rng: Rng, sleeve: boolean): Weave {
  const { w, h } = sleeve ? PERSON_CELLS.sleeve : PERSON_CELLS.torso;
  /** Columns from the line down the front. */
  const middle = sleeve ? 99 : (w * 3.5) / 8;
  const off = (x: number): number => (sleeve ? 99 : x + 0.5 - middle);
  const [folds, nap] = [blotches(rng, 8), blotches(rng, 1.6)];
  const base = (x: number, y: number): number => 0.86 + folds(x, y) * 0.22 + nap(x, y) * 0.08;
  const pocket = (a: number, y: number, from: number, to: number): 'flap' | 'edge' | 'in' | null => {
    const out = Math.abs(a);
    if (sleeve || out < 0.36 || out > 0.98 || y < from || y > to) return null;
    return y < from + 3 ? (y === from + 2 ? 'edge' : 'flap') : out < 0.44 || out > 0.9 || y === to ? 'edge' : 'in';
  };
  switch (top) {
    case 'flannel':
      return (a, x, y) => {
        const [across, along] = [Math.floor((x + 2) / 4) % 2 === 0, Math.floor((y + 1) / 4) % 2 === 0];
        const check: Ink = across && along ? cloth : across || along ? mix(cloth, second, 0.55) : second;
        const line = x % 8 === 3 || y % 8 === 4;
        const k = base(x, y) * (line ? 1.24 : 1);
        if (Math.abs(off(x)) < 1.6) return Math.abs(off(x)) < 0.6 && y % 7 === 3 ? [PALE, 1] : [check, k * (Math.abs(off(x)) > 1 ? 0.7 : 1.15)];
        const at = pocket(a, y, 11, 20);
        return [check, k * (at === 'edge' ? 0.6 : at === 'flap' ? 1.12 : 1)];
      };
    case 'quilted':
      return (_a, x, y) => {
        const row = y % 7;
        const k = (row === 0 ? 0.5 : row === 1 ? 1.24 : row === 2 ? 1.14 : row === 6 ? 0.76 : 1) * (0.94 + folds(x * 1.6, y) * 0.16);
        if (Math.abs(off(x)) < 1.1) return [off(x) < 0 ? second : STEEL, off(x) < 0 ? 0.8 : y % 2 === 0 ? 0.8 : 0.5];
        return [cloth, k];
      };
    case 'jumper':
      return (_a, x, y) => {
        // Rib at the bottom of it, a band of pattern over the chest, and stitches everywhere.
        const stitch = (x + (y % 2)) % 2 === 0 ? 1.08 : 0.9;
        if (y >= h - 5) return [cloth, x % 2 === 0 ? 1.05 : 0.68];
        const [n, from] = [y - (sleeve ? 5 : 8), 11];
        if (n >= 0 && n < from) {
          const zig = Math.abs((x % 8) - 4);
          const drawn = n === 0 || n === from - 1 ? x % 2 === 0 : n < 5 ? zig === n - 1 || zig === n : (x + n) % 4 === 0 || Math.abs((x % 8) - 4) + Math.abs(n - 7) === 2;
          if (drawn) return [second, stitch];
        }
        return [cloth, stitch * (0.9 + folds(x, y) * 0.18)];
      };
    case 'raincoat':
      return (a, x, y) => {
        const c = off(x);
        const k = 0.84 + folds(x, y * 0.7) * 0.34;
        if (Math.abs(c) < 3.1) return Math.abs(c) < 1.1 && y % 9 === 4 ? [STEEL, 1] : [cloth, Math.abs(c) > 2 ? 0.58 : k * 1.1];
        const at = pocket(a, y, 27, 38);
        if (sleeve && y >= h - 5) return [second, y === h - 5 ? 0.7 : 1.1];
        return at === 'edge' ? [second, 0.9] : [cloth, k * (at === 'flap' ? 1.12 : 1)];
      };
    case 'fleece':
      return (_a, x, y) => {
        const pile = 0.82 + nap(x, y) * 0.32;
        const yoke = y < (sleeve ? 0 : 13);
        if (Math.abs(off(x)) < 1.1 && y < 24) return [off(x) < 0 ? second : STEEL, y % 2 === 0 ? 0.9 : 0.55];
        if (!sleeve && y === 13) return [PALE, 0.8];
        return [yoke || (!sleeve && y >= h - 3) || (sleeve && y >= h - 4) ? second : cloth, pile];
      };
    case 'denim':
      return (a, x, y) => {
        const twill = (x + y) % 3 === 0 ? 1.12 : 0.95;
        const c = Math.abs(off(x));
        if (c < 2.1) return c < 0.6 && y % 6 === 2 ? [[134, 88, 46], 1] : [cloth, c > 1.2 ? 0.6 : 1.12];
        const at = pocket(a, y, 12, 21);
        const seam = !sleeve && (y === 9 || (y > 21 && Math.abs(Math.abs(a) - 0.66) < 0.05));
        if (seam || at === 'edge') return [[112, 82, 48], 0.86];
        return [cloth, twill * base(x, y) * (y >= h - 4 ? 1.15 : 1)];
      };
  }
}

function paintClothes(put: Put, looks: Looks, rng: Rng): void {
  const { torso, sleeve, leg, collar, pack, roll } = PERSON_CELLS;
  const front = weave(looks, rng.split('front'), false);
  for (let y = 0; y < torso.h; y++) {
    for (let x = 0; x < torso.w; x++) {
      const a = facing(torso, SIDES.torso, x);
      const [ink, k] = front(a, x, y);
      // Under the arms is out of the light, and so is most of it lower down.
      const under = Math.abs(Math.abs(a) - Math.PI / 2) < 0.4 && y > 6 && y < 26 ? 0.78 : 1;
      put(torso.x + x, torso.y + y, ink, k * under * (1.08 - 0.2 * (y / torso.h)) * (y === torso.h - 1 ? 0.6 : 1));
    }
  }
  const arm = weave(looks, rng.split('sleeve'), true);
  for (let y = 0; y < sleeve.h; y++) {
    for (let x = 0; x < sleeve.w; x++) {
      const a = facing(sleeve, SIDES.arm, x);
      const [ink, k] = arm(a, x, y);
      // Where it bends, and where the cuff of it is.
      const crease = (y === 20 || y === 22) && Math.abs(a) > 1.3 ? 0.68 : 1;
      const cuff = y === sleeve.h - 5 ? 0.66 : 1;
      put(sleeve.x + x, sleeve.y + y, ink, k * crease * cuff * (1.08 - 0.16 * (y / sleeve.h)));
    }
  }

  const { legs, legInk } = looks;
  const [worn, thread] = [blotches(rng, 7), blotches(rng, 1.5)];
  for (let y = 0; y < leg.h; y++) {
    for (let x = 0; x < leg.w; x++) {
      const a = facing(leg, SIDES.limb, x);
      const ahead = Math.abs(a) < 0.8;
      const knee = Math.abs(y - 23) < 5;
      let ink = legInk;
      let k = 0.86 + worn(x, y) * 0.2 + thread(x, y) * 0.1;
      if (legs === 'jeans') {
        // Gone pale down the front of the thigh and on the knee, with a line of thread down the outside.
        if (ahead && (knee || (y > 6 && y < 18))) k *= 1.22;
        if (Math.abs(Math.abs(a) - Math.PI / 2) < 0.1) [ink, k] = [[118, 86, 48], 0.7];
      } else if (legs === 'cords') k *= x % 2 === 0 ? 1.16 : 0.8;
      else if (ahead && Math.abs(y - 23) < 6) k *= Math.abs(y - 23) === 5 || Math.abs(a) > 0.68 ? 0.66 : 1.14;
      if ((y === 26 || y === 29) && !ahead) k *= 0.72;
      if (y >= leg.h - 2) k *= 0.74;
      put(leg.x + x, leg.y + y, ink, k * (1.04 - 0.14 * (y / leg.h)));
    }
  }

  const { top, cloth, second, wool, scarf } = looks;
  for (let y = 0; y < collar.h; y++) {
    for (let x = 0; x < collar.w; x++) {
      const fold = 0.86 + worn(x + 50, y * 2) * 0.3;
      if (scarf) put(collar.x + x, collar.y + y, (x + y * 2) % 12 < 3 ? PALE : wool, fold * ((x + y) % 2 === 0 ? 1.06 : 0.92));
      else if (top === 'jumper') put(collar.x + x, collar.y + y, cloth, x % 2 === 0 ? 1.06 : 0.7);
      else put(collar.x + x, collar.y + y, top === 'denim' || top === 'fleece' ? second : cloth, fold * (y === 0 ? 1.2 : y === collar.h - 1 ? 0.6 : 1));
    }
  }

  // What they carried in: a lid with two straps over it, a pocket, and a mat rolled up on the top.
  for (let y = 0; y < pack.h; y++) {
    for (let x = 0; x < pack.w; x++) {
      const strap = Math.abs(x - 6) < 1 || Math.abs(x - 17) < 1;
      const lid = y < 9;
      const sewn = y === 9 || (y > 12 && (y === 13 || x === 4 || x === 19) && x > 3 && x < 20);
      put(pack.x + x, pack.y + y, strap ? [98, 76, 46] : looks.pack, (sewn ? 0.55 : lid ? 1.14 : 0.94) * (0.9 + worn(x, y) * 0.2));
    }
  }
  for (let y = 0; y < roll.h; y++) for (let x = 0; x < roll.w; x++) put(roll.x + x, roll.y + y, y === 2 || y === roll.h - 3 ? [98, 76, 46] : [104, 92, 60], 0.8 + worn(x * 2, y) * 0.36);
}

function paintRest(put: Put, looks: Looks, rng: Rng): void {
  const { hat, hair, boot, palm, fingers, neck, lamp, glass, side, top, dark, lid, ear, camera, mug } = PERSON_CELLS;
  const [soft, fine] = [blotches(rng, 5), blotches(rng, 1.6)];
  const fill = (cell: Cell, ink: (x: number, y: number) => readonly [Ink, number]): void => {
    for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) put(cell.x + x, cell.y + y, ...ink(x, y));
  };
  const { skin, wool } = looks;
  fill(hat, (x, y) => {
    if (looks.hat === 'cap') return [y > hat.h - 4 ? darker(wool, 0.72) : wool, (x % 6 === 0 ? 0.7 : 0.94) + soft(x, y) * 0.12];
    if (looks.hat === 'brim') return [y > 8 && y < 12 ? [38, 28, 24] : [96, 78, 52], 0.84 + soft(x, y) * 0.28];
    // Knitted, with the edge of it turned up.
    const turned = y >= hat.h - 6;
    const band = !turned && y > 4 && y < 7;
    return [band ? PALE : wool, (turned ? (x % 2 === 0 ? 1.12 : 0.7) : (x + y) % 2 === 0 ? 1.04 : 0.84) * (y === hat.h - 6 ? 0.6 : 1)];
  });
  fill(hair, (x, y) => [looks.hair, 0.64 + fine(x * 1.5, y * 0.4) * 0.62]);
  fill(boot, (x, y) => {
    // Heel at the top of it and toe at the bottom, and laced down the middle.
    const a = Math.abs(facing(boot, SIDES.boot, x));
    if (a > 2.05) return [SOLE, 0.8 + (y % 3 === 0 ? 0.5 : 0)];
    if (a > 1.72) return [[84, 68, 48], 0.8];
    const laced = a < 0.62 && y > 6 && y < 17;
    if (laced && y % 2 === 0) return [looks.laces, 1];
    if (laced) return [darker(looks.boots, 0.55), 1];
    return [looks.boots, (y > 20 ? 0.82 : 1) * (0.84 + soft(x, y) * 0.3) * (y === 20 ? 0.6 : 1)];
  });
  // Round a hand from the thumb's side of it: that side, the back, the other side, the palm.
  const wear = (y: number, to: number): boolean => looks.gloves && y < to;
  fill(palm, (x, y) => {
    if (wear(y, palm.h)) return [wool, (x + y) % 2 === 0 ? 1.05 : 0.8];
    const back = x >= 8 && x < 16;
    return [back ? skin : warmer(skin, 0.5), (back && x % 2 === 0 && y > 3 ? 1.08 : 0.96) * (0.95 + fine(x, y) * 0.1)];
  });
  fill(fingers, (x, y) => {
    const facet = Math.floor(x / 8);
    const between = (facet === 1 || facet === 3) && (x % 8 === 2 || x % 8 === 4 || x % 8 === 6);
    if (wear(y, 6)) return [wool, between ? 0.5 : (x + y) % 2 === 0 ? 1.05 : 0.8];
    if (between) return [darker(skin, 0.5), 1];
    const nail = facet === 1 && y >= fingers.h - 3;
    return [nail ? mix(skin, PALE, 0.4) : facet === 3 ? warmer(skin, 0.6) : skin, y === 6 ? 0.84 : 1];
  });
  fill(neck, (x, y) => [skin, (y < 3 ? 0.66 : 0.84) + fine(x, y) * 0.08]);
  fill(ear, (x, y) => [warmer(skin, 0.7), x > 1 && x < 4 && y > 1 && y < 6 ? 0.68 : 1]);
  fill(lid, (_x, y) => [skin, y === lid.h - 1 ? 0.5 : 0.84]);
  fill(dark, () => [[34, 13, 12], 1]);
  // A torch of their own: fluted, with a red slide on it, and something shining at the end.
  fill(lamp, (x, y) => (y < 2 || y === 11 ? [STEEL, 0.55] : x > 6 && x < 9 && y > 3 && y < 7 ? [[132, 36, 26], 1] : [STEEL, x % 3 === 0 ? 1.18 : 0.8]));
  fill(glass, () => [[250, 236, 190], 1]);
  // Cracker, chocolate, marshmallow, cracker.
  fill(side, (x, y) => (y < 2 || y > 5 ? [[128, 84, 42], x % 3 === 0 ? 0.8 : 1] : y === 5 ? [[48, 26, 17], 1] : [y === 2 && x % 4 < 2 ? [136, 92, 50] : CREAM, 1]));
  fill(top, (x, y) => [[132, 88, 44], (x % 3 === 1 && y % 3 === 1 ? 0.62 : 1) * (0.92 + fine(x, y) * 0.16)]);
  fill(camera, (x, y) => {
    if (y < 3) return [STEEL, x > 6 && x < 12 ? 1.2 : 0.9];
    return [x > 13 && y < 6 ? [250, 246, 230] : [34, 30, 32], 0.9 + fine(x, y) * 0.3];
  });
  fill(mug, (x, y) => (y === 0 ? [[32, 40, 66], 1] : [[120, 126, 126], (x * 7 + y * 5) % 23 === 0 ? 0.5 : 0.94 + soft(x, y) * 0.1]));
}

/** Somebody's own sheet, first row at the bottom, as a texture has it. */
export function paintPerson(looks: Looks): Uint8Array {
  const rng = new Rng(hashString(`painted:${looks.own}`));
  return paintSheet(PERSON_SHEET, (put) => {
    paintHead(put, looks, rng.split('head'));
    paintClothes(put, looks, rng.split('clothes'));
    paintRest(put, looks, rng.split('rest'));
  });
}

/* How they are put together -------------------------------------------------- */

/** Where the parts of an arm and a leg are, and how long each half of them is. */
export const BONES = {
  hips: [0, 0.95, 0],
  waist: [0, 1.06, 0],
  chest: [0, 1.2, 0],
  neck: [0, 1.49, -0.012],
  head: [0, 1.555, -0.004],
  shoulder: [0, 1.412, 0.19],
  upper: 0.276,
  fore: 0.25,
  hip: [0, 0.925, 0.09],
  thigh: 0.425,
  shin: 0.415,
  /** From a wrist to the middle of what a fist is closed on, and how far off the line of the arm that is. */
  grip: 0.085,
  palm: 0.03,
} as const;

/** What they may or may not have about them, each of which is a joint of its own so that it can be put away. */
export const THINGS = ['smore', 'mug', 'lamp', 'pack', 'twig', 'camera'] as const;
export type Thing = (typeof THINGS)[number];

export interface Person {
  readonly looks: Looks;
  readonly hide: Hide;
  /** How many corners there are of what throws the shadow: the trunk, the limbs and the head. */
  readonly bulk: number;
  /** And of everything they always have, after which come the things they may not. */
  readonly all: number;
  /** Which corners each of those is. */
  readonly things: Readonly<Record<Thing, readonly [from: number, to: number]>>;
  /** The middle of their right fist, which goes with that hand, and where the light comes out of the lamp, which goes with the lamp. */
  readonly grip: Point;
  readonly lens: Point;
}

/** Puts somebody together. */
export function buildPerson(looks: Looks): Person {
  const body = new Body({ w: PERSON_SHEET, h: PERSON_SHEET });
  const { cut, hat, top, broad, scarf } = looks;
  const cells = PERSON_CELLS;
  const FRONT: Point = [1, 0, 0];
  const UP: Point = [0, 1, 0];

  body.stand(BONES.hips);
  body.joint('waist', BONES.waist);
  body.joint('hem', [0, 0.93, 0]);
  body.joint('chest', BONES.chest, 'waist');
  body.joint('neck', BONES.neck, 'chest');
  body.joint('head', BONES.head, 'neck');
  body.joint('lids', BONES.head, 'head');
  body.joint('mouth', [0.0885, 1.566, 0], 'head');
  const limbs = [['R', 1], ['L', -1]] as const;
  for (const [side, z] of limbs) {
    const [sx, sy, sz] = BONES.shoulder;
    const out = sz * broad * z;
    const [elbow, wrist] = [sy - BONES.upper, sy - BONES.upper - BONES.fore];
    body.joint(`arm${side}`, [sx, sy, out], 'chest');
    // Half of the bend goes with each of two joints in the same place, so that an elbow is a corner and not a pinch.
    body.joint(`elbow${side}`, [sx, elbow, out], `arm${side}`);
    body.joint(`fore${side}`, [sx, elbow, out], `elbow${side}`);
    body.joint(`hand${side}`, [sx, wrist, out], `fore${side}`);
    body.joint(`fingers${side}`, [sx, wrist - 0.084, out], `hand${side}`);
    body.joint(`tips${side}`, [sx, wrist - 0.131, out - 0.002 * z], `fingers${side}`);
    const [hx, hy, hz] = BONES.hip;
    const apart = hz * (0.6 + 0.4 * broad) * z;
    const [knee, ankle] = [hy - BONES.thigh, hy - BONES.thigh - BONES.shin];
    body.joint(`leg${side}`, [hx, hy, apart], 'root');
    body.joint(`knee${side}`, [hx, knee, apart], `leg${side}`);
    body.joint(`shin${side}`, [hx, knee, apart], `knee${side}`);
    body.joint(`foot${side}`, [hx, ankle, apart], `shin${side}`);
  }
  const grip: Point = [0, BONES.shoulder[1] - BONES.upper - BONES.fore - BONES.grip, BONES.shoulder[2] * broad - BONES.palm];
  const left: Point = [grip[0], grip[1], -grip[2]];
  body.joint('pack', [-0.12, 1.3, 0], 'chest');
  for (const thing of ['smore', 'camera', 'twig'] as const) body.joint(thing, grip, 'handR');
  for (const thing of ['lamp', 'mug'] as const) body.joint(thing, left, 'handL');

  const hoop = (y: number, wide: number, deep: number, x = 0, joint?: string): Hoop => ({ at: [x, y, 0], size: [wide * broad, deep * (0.7 + 0.3 * broad)], ...(joint ? { joint } : {}) });

  // The trunk of them, from the neck to the bottom of whatever they have on, and what is under that.
  const thick = top === 'quilted' ? 0.018 : top === 'raincoat' || top === 'fleece' ? 0.009 : 0.004;
  body.skin(
    [
      hoop(1.506, 0.066, 0.06, -0.012, 'chest'),
      hoop(1.462, 0.142 + thick, 0.09 + thick, -0.012, 'chest'),
      hoop(1.396, 0.18 + thick, 0.112 + thick, -0.002, 'chest'),
      hoop(1.27, 0.166 + thick, 0.124 + thick, 0.006, 'chest'),
      hoop(1.08, 0.15 + thick, 0.112 + thick, 0.004, 'waist'),
      hoop(0.94, 0.17 + thick * 1.4, 0.124 + thick * 1.4, 0, 'root'),
      hoop(top === 'raincoat' ? 0.78 : 0.86, 0.186 + thick * (top === 'raincoat' ? 2.8 : 1.2), 0.14 + thick * (top === 'raincoat' ? 2.8 : 1.2), 0, 'hem'),
    ],
    cells.torso,
    { sides: SIDES.torso, back: FRONT, closed: false, closedAtStart: false, shades: true },
  );
  const seat: Cell = { ...cells.leg, h: 9 };
  body.skin([hoop(0.93, 0.158, 0.112, 0, 'root'), hoop(0.8, 0.146, 0.108, -0.004, 'root')], seat, { sides: SIDES.torso, back: FRONT, closedAtStart: false });

  for (const [side, z] of limbs) {
    const [hx, hy, hz] = BONES.hip;
    const apart = hz * (0.6 + 0.4 * broad) * z;
    const heavy = 0.55 + 0.45 * broad;
    const leg = (y: number, wide: number, deep: number, x: number, joint: string): Hoop => ({ at: [hx + x, y, apart], size: [wide * heavy, deep * heavy], joint: `${joint}${side}` });
    const knee = hy - BONES.thigh;
    body.skin(
      [leg(hy, 0.08, 0.094, 0, 'leg'), leg(knee + 0.075, 0.07, 0.077, 0.004, 'leg'), leg(knee, 0.066, 0.072, 0.004, 'knee'), leg(knee - 0.075, 0.063, 0.069, -0.006, 'shin'), leg(0.085, 0.06, 0.068, -0.008, 'shin')],
      cells.leg,
      { sides: SIDES.limb, back: FRONT, closed: false, closedAtStart: false, shades: true },
    );
  }
  for (const [side, z] of limbs) {
    const [, sy, sz] = BONES.shoulder;
    const out = sz * broad;
    const arm = (y: number, wide: number, deep: number, joint: string, from = 0): Hoop => ({ at: [0, y, (out + from) * z], size: [wide + thick * 0.8, deep + thick * 0.8], joint: `${joint}${side}` });
    const elbow = sy - BONES.upper;
    body.skin(
      [arm(sy + 0.022, 0.034, 0.03, 'arm', -0.03), arm(sy - 0.034, 0.058, 0.053, 'arm', -0.004), arm(elbow + 0.055, 0.052, 0.048, 'arm'), arm(elbow, 0.051, 0.048, 'elbow'), arm(elbow - 0.055, 0.05, 0.046, 'fore'), arm(elbow - BONES.fore + 0.01, 0.041, 0.037, 'fore')],
      cells.sleeve,
      { sides: SIDES.arm, back: [0, 0, z], shades: true },
    );
  }

  // The head of them. What their hair does is mostly how big round it is.
  const full = hat === 'none' ? { cropped: 0.003, short: 0.011, curly: 0.03, long: 0.015, tied: 0.007, bald: 0 }[cut] : 0;
  const skull = (y: number, wide: number, deep: number, x: number, hairy: number): Hoop => ({ at: [x - full * hairy * 0.5, y, 0], size: [wide + full * hairy, deep + full * hairy * 0.75], joint: 'head', down: Math.max(0, down(y)) });
  const capped = hat !== 'none';
  body.skin(
    [
      ...(capped ? [] : [skull(CROWN_M + full * 0.9, 0.022, 0.03, -0.014, 0.4), skull(1.768 + full * 0.8, 0.05, 0.066, -0.012, 0.9)]),
      skull(1.73, 0.073, 0.094, -0.006, 1),
      skull(1.684, 0.08, 0.101, -0.002, 0.8),
      skull(1.64, 0.079, 0.099, 0, 0.45),
      skull(1.59, 0.073, 0.093, 0.004, 0.15),
      skull(1.55, 0.06, 0.079, 0.013, 0),
      skull(1.522, 0.038, 0.05, 0.034, 0),
      skull(CHIN_M, 0.014, 0.018, 0.042, 0),
    ],
    cells.head,
    { sides: SIDES.head, back: FRONT, shades: true },
  );
  const bulk = body.made;

  // From here on it is what would not be missed in a shadow.
  body.of('head', () => {
    // A nose, which is what gives them a side.
    const tip: Point = [0.114, 1.603, 0];
    const bridge: Point = [0.0955, 1.646, 0];
    const side = (z: number): Point => [0.087, 1.595, 0.0185 * z];
    const patch = (at: number, y: number): readonly [number, number] => [at, down(y)];
    const middle = 3.5 / 8;
    body.tinted([0.8, 0.78, 0.78], () => {
    for (const z of [1, -1]) {
      body.leaf([[bridge, ...patch(middle, 1.63)], [tip, ...patch(middle, 1.615)], [side(z), ...patch(middle + 0.02 * z, 1.607)]], cells.head, { under: null, up: [0.3, 0.3, z] });
    }
    body.leaf([[tip, ...patch(middle, 1.594)], [side(1), ...patch(middle + 0.02, 1.596)], [side(-1), ...patch(middle - 0.02, 1.596)]], cells.head, { under: null, up: [0.3, -1, 0] });
    });
    if (!(capped && (hat === 'beanie' || hat === 'bobble')) && cut !== 'long' && cut !== 'curly') {
      for (const z of [1, -1]) {
        body.leaf([[[0.006, 1.652, 0.079 * z], 0, 0], [[-0.022, 1.657, 0.096 * z], 1, 0], [[-0.018, 1.612, 0.092 * z], 1, 1], [[0.004, 1.603, 0.077 * z], 0, 1]], cells.ear, { up: [0.4, 0, z] });
      }
    }
  });
  body.of('lids', () => {
    for (const z of [1, -1]) {
      // An eye goes round the corner between the front of a face and the side of it, and so does its lid.
      const [inner, corner, outer]: readonly Point[] = [[0.094, 0, 0.0165 * z], [0.094, 0, 0.031 * z], [0.0735, 0, 0.049 * z]];
      const lid = ([ax, , az]: Point, [bx, , bz]: Point, from: number, to: number): void => body.leaf([[[ax, 1.6455, az], from, 0], [[bx, 1.6455, bz], to, 0], [[bx, 1.628, bz], to, 1], [[ax, 1.628, az], from, 1]], cells.lid, { under: null, up: [1, 0, 0.5 * z] });
      lid(inner!, corner!, 0, 0.45);
      lid(corner!, outer!, 0.45, 1);
    }
  });
  body.of('mouth', () => {
    const at = (y: number, z: number): Point => [0.09, y, z];
    body.leaf([[at(1.574, 0), 0, 0], [at(1.569, 0.019), 1, 0], [at(1.556, 0.012), 1, 1], [at(1.553, 0), 1, 1], [at(1.556, -0.012), 0, 1], [at(1.569, -0.019), 0, 0]], cells.dark, { under: null, up: FRONT });
  });
  body.skin([{ at: [-0.004, 1.56, 0], size: [0.05, 0.053], joint: 'head' }, { at: [-0.012, 1.485, 0], size: [0.056, 0.058], joint: 'chest' }], cells.neck, { sides: 6, back: FRONT, closed: false, closedAtStart: false });

  // Round their neck.
  const high = scarf ? 0.062 : { flannel: 0.028, quilted: 0.066, jumper: 0.034, raincoat: 0.05, fleece: 0.058, denim: 0.04 }[top];
  const stands = scarf ? 0.024 : top === 'jumper' ? 0.004 : top === 'flannel' ? 0.012 : 0.016;
  body.skin(
    [
      { at: [-0.01, 1.492 + high, 0], size: [0.054 + stands, 0.058 + stands], joint: scarf ? 'neck' : 'chest' },
      { at: [-0.012, 1.492 + high * 0.4, 0], size: [0.066 + stands, 0.066 + stands], joint: 'chest' },
      { at: [-0.012, 1.478, 0], size: [0.084 + stands, 0.076 + stands], joint: 'chest' },
    ],
    cells.collar,
    { sides: 6, back: FRONT, closed: false, closedAtStart: false },
  );
  if (scarf) body.of('chest', () => body.leaf([[[0.088, 1.49, 0.028], 0, 0], [[0.092, 1.49, 0.082], 0.3, 0], [[0.142, 1.24, 0.088], 0.3, 1], [[0.144, 1.24, 0.034], 0, 1]], cells.collar, { up: FRONT }));
  if (top === 'raincoat') body.of('chest', () => body.skin([{ at: [-0.09, 1.525, 0], size: [0.07, 0.03] }, { at: [-0.126, 1.468, 0], size: [0.098, 0.05] }, { at: [-0.122, 1.395, 0], size: [0.05, 0.022] }], cells.collar, { sides: 5, back: [-1, 0.2, 0] }));

  // On their head, or down from it.
  const cap = (y: number, wide: number, deep: number, x = -0.004, at?: number): Hoop => ({ at: [x, y, 0], size: [wide, deep], joint: 'head', ...(at === undefined ? {} : { down: at }) });
  if (hat === 'beanie' || hat === 'bobble') {
    body.skin([cap(1.814, 0.024, 0.032, -0.018, 0), cap(1.788, 0.058, 0.075, -0.014, 0.2), cap(1.724, 0.086, 0.108, -0.006, 0.62), cap(1.667, 0.092, 0.114, -0.001, 1)], cells.hat, { sides: 8, back: FRONT, closed: false });
    if (hat === 'bobble') body.skin([cap(1.852, 0.014, 0.014, -0.02), cap(1.832, 0.034, 0.034, -0.02), cap(1.806, 0.024, 0.024, -0.02)], { ...cells.hat, w: 12, h: 9 }, { sides: 5, back: FRONT });
  } else if (hat === 'cap') {
    body.skin([cap(1.806, 0.018, 0.024, -0.012), cap(1.79, 0.055, 0.07, -0.01), cap(1.74, 0.081, 0.103, -0.006), cap(1.69, 0.085, 0.107, -0.003)], cells.hat, { sides: 8, back: FRONT, closed: false });
    const peak: Cell = { x: cells.hat.x, y: cells.hat.y + cells.hat.h - 3, w: 12, h: 3 };
    body.of('head', () => body.leaf([[[0.083, 1.697, -0.066], 0, 0], [[0.15, 1.678, -0.056], 0, 1], [[0.176, 1.672, 0], 0.5, 1], [[0.15, 1.678, 0.056], 1, 1], [[0.083, 1.697, 0.066], 1, 0], [[0.105, 1.702, 0], 0.5, 0]], peak));
  } else if (hat === 'brim') {
    body.skin([cap(1.812, 0.03, 0.045, -0.006, 0), cap(1.804, 0.06, 0.078, -0.006, 0.18), cap(1.7, 0.084, 0.106, -0.003, 0.74), cap(1.692, 0.148, 0.17, -0.001, 1)], cells.hat, { sides: 8, back: FRONT, closed: false });
    body.skin([cap(1.692, 0.148, 0.17, -0.001, 1), cap(1.686, 0.078, 0.1, -0.001, 0.8)], cells.hat, { sides: 8, back: FRONT, closed: false, closedAtStart: false });
  }
  if (cut === 'long') body.skin([{ at: [-0.066, 1.665, 0], size: [0.079, 0.05], joint: 'head' }, { at: [-0.074, 1.54, 0], size: [0.092, 0.05], joint: 'neck' }, { at: [-0.112, 1.37, 0], size: [0.088, 0.03], joint: 'chest' }], cells.hair, { sides: 6, back: [-1, 0, 0], closedAtStart: false });
  else if (cut === 'tied') body.skin([{ at: [-0.09, 1.7, 0], size: [0.019, 0.019], joint: 'head' }, { at: [-0.142, 1.672, 0], size: [0.032, 0.028], joint: 'head' }, { at: [-0.15, 1.58, 0], size: [0.031, 0.026], joint: 'head' }, { at: [-0.13, 1.476, 0], size: [0.01, 0.01], joint: 'neck' }], cells.hair, { sides: 5, back: [-1, 0, 0] });

  for (const [side, z] of limbs) {
    // Hands are boxes with the corners in: a palm, four fingers that go together, and a thumb.
    const wrist = BONES.shoulder[1] - BONES.upper - BONES.fore;
    const out = BONES.shoulder[2] * broad * z;
    const slab = (y: number, wide: number, deep: number, joint: string, in_ = 0): Hoop => ({ at: [0.002, y, out - in_ * z], size: [wide * 1.41, deep * 1.41], joint: `${joint}${side}` });
    body.skin([slab(wrist + 0.016, 0.029, 0.021, 'hand'), slab(wrist - 0.084, 0.046, 0.018, 'hand')], cells.palm, { sides: 4, back: [0, 0, z], closed: false, closedAtStart: false });
    body.skin([slab(wrist - 0.084, 0.046, 0.0175, 'fingers'), slab(wrist - 0.131, 0.045, 0.0155, 'tips', 0.002), slab(wrist - 0.178, 0.037, 0.0125, 'tips', 0.005)], cells.fingers, { sides: 4, back: [0, 0, z], closedAtStart: false });
    body.of(`hand${side}`, () => body.skin([{ at: [0.034, wrist - 0.026, out - 0.01 * z], size: [0.021, 0.019] }, { at: [0.062, wrist - 0.114, out - 0.028 * z], size: [0.0145, 0.0135] }], { ...cells.fingers, x: cells.fingers.x + 8, w: 8 }, { sides: 4, back: [0.6, 0, 0.8 * z], closedAtStart: false }));

    const [hx, hy, hz] = BONES.hip;
    const apart = hz * (0.6 + 0.4 * broad) * z;
    // Its underside is flat, which is what half of a boot's height says where the middle of it is.
    const sole = (x: number, wide: number, deep: number): Hoop => ({ at: [hx + x, deep * 0.866, apart + 0.004 * z], size: [wide, deep] });
    body.of(`foot${side}`, () => {
      body.skin([sole(-0.092, 0.036, 0.052), sole(0.03, 0.05, 0.066), sole(0.13, 0.056, 0.042), sole(0.202, 0.034, 0.029)], cells.boot, { sides: SIDES.boot, back: UP });
    });
  }
  const all = body.made;

  // The ones that are out most often first, because what is drawn stops after the last of them.
  const things = {} as Record<Thing, readonly [number, number]>;
  const thing = (name: Thing, build: () => void): void => {
    const from = body.made;
    body.of(name, build);
    things[name] = [from, body.made];
  };
  const along = (from: Point, line: readonly (readonly [x: number, thick: number])[]): Hoop[] => line.map(([x, r]) => ({ at: [from[0] + x, from[1], from[2]], size: [r, r] }));
  // In the ends of the fingers.
  const pinch: Point = [grip[0] + 0.022, grip[1] - 0.052, grip[2] - 0.012];
  thing('smore', () => body.slab({ at: pinch, size: [0.064, 0.064, 0.046], pitch: Math.PI / 2, top: cells.side, side: cells.top, end: cells.side }));
  thing('mug', () => {
    body.turned({ at: [left[0] + 0.03, left[1] - 0.045, left[2] + 0.012], profile: [[0, 0], [0.036, 0], [0.039, 0.082], [0.034, 0.082], [0.031, 0.03], [0, 0.03]], sides: 7, cell: cells.mug });
  });
  thing('lamp', () => {
    body.skin(along(left, [[-0.07, 0.0165], [0.055, 0.0155], [0.085, 0.027], [0.105, 0.028]]), cells.lamp, { sides: 6, back: UP, closed: false });
    body.skin(along(left, [[0.1, 0.0255], [0.104, 0.0255]]), cells.glass, { sides: 6, back: UP, closedAtStart: false });
  });
  thing('pack', () => {
    body.slab({ at: [-0.225, 1.235, 0], size: [0.17, 0.44, 0.31], top: { ...cells.pack, h: 8 }, side: { ...cells.pack, x: cells.pack.x + 7, w: 8 }, end: cells.pack });
    body.skin([{ at: [-0.225, 1.5, 0.21], size: [0.062, 0.062] }, { at: [-0.225, 1.5, -0.21], size: [0.062, 0.062] }], cells.roll, { sides: 6, back: UP });
  });
  thing('twig', () => body.skin(along(grip, [[-0.12, 0.007], [0.2, 0.009]]), cells.hair, { sides: 4, back: UP }));
  // Held with the thumb behind it, so in a hand that hangs down it is upside down and looking backwards.
  thing('camera', () => {
    const middle: Point = [grip[0] - 0.012, grip[1] + 0.005, grip[2] - 0.044];
    body.slab({ at: middle, size: [0.044, 0.08, 0.122], roll: Math.PI, top: cells.dark, side: cells.dark, end: cells.camera });
    body.skin([{ at: [middle[0] - 0.02, middle[1] + 0.006, middle[2]], size: [0.029, 0.029] }, { at: [middle[0] - 0.056, middle[1] + 0.006, middle[2]], size: [0.029, 0.029] }], { ...cells.camera, y: cells.camera.y + 4, h: 4 }, { sides: 6, back: UP, closed: false, closedAtStart: false });
    body.skin([{ at: [middle[0] - 0.05, middle[1] + 0.006, middle[2]], size: [0.027, 0.027] }, { at: [middle[0] - 0.052, middle[1] + 0.006, middle[2]], size: [0.027, 0.027] }], cells.dark, { sides: 6, back: UP, closedAtStart: false });
  });
  return { looks, hide: body.hide(0.5), bulk, all, things, grip, lens: [left[0] + 0.104, left[1], left[2]] };
}
