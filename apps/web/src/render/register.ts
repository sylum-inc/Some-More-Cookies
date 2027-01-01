/**
 * A book that people sign, open: its paper, their writing, and one drawing.
 *
 * Every page is painted a dot at a time and then shown a dot to a dot, square on
 * to whoever is reading it, because a letter five dots wide that lands between
 * two of them is not a letter. What makes it a book and not a panel is the rest:
 * a cover behind it, a block of pages under it, a leaf that comes up and over
 * when it is turned, and a hand that is holding it open.
 *
 * Five people's writing is five ways of putting down the same letters. One of
 * the five is whoever is playing: it makes its e like a three turned round and
 * puts a bar through its seven. There is one line in that hand from long before.
 *
 * The drawing is of what is in front of them. It is traced off the skyline that
 * is painted for that campsite, and how much of it gets on to the paper is how
 * well somebody draws.
 */

import * as THREE from 'three';
import { clamp, hashString, isOnTheRight, PAGE, Rng, ROOM, WRITTEN_S, type Handwriting, type RegisterEntry, type RegisterState } from '@somemore/sim';
import { BASELINE_ROW, CELL_HEIGHT, CELL_WIDTH, glyphFor } from './bitmapFont.js';
import { handOf, type Finger, type Grip } from './hand.js';
import { blotches, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { columnOfBearing, STRIP } from './skyline.js';
import { add, Solid, unit, type Cell, type Point } from './tubes.js';

/* --- Handwriting ---------------------------------------------------------- */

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

export function write(put: Put, hand: Handwriting, text: string, x: number, y: number, rng: Rng): void {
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

/* --- The drawing ---------------------------------------------------------- */

/** What there is to draw: how light each dot of it is, from the top left, and less than nothing for sky. */
export interface View {
  readonly wide: number;
  readonly tall: number;
  readonly light: Float32Array;
}

/** As big as anybody draws it, and as much of the horizon as goes into that. */
export const DRAWN = { wide: 104, tall: 48, across: 2.7, from: 0.05, up: 0.56 } as const;

/** The land that way, off the painted strip, at the size of a drawing. */
export function viewOf(strip: ArrayLike<number>, bearing: number): View {
  const { wide, tall, across, from: low, up } = DRAWN;
  const light = new Float32Array(wide * tall).fill(-1);
  const perRow = (STRIP.high - STRIP.low) / STRIP.height;
  const middle = columnOfBearing(bearing);
  const columns = (across / (Math.PI * 2)) * STRIP.width;
  for (let y = 0; y < tall; y++) {
    const rows = [y, y + 1].map((edge) => (low + (up - low) * (1 - edge / tall) - STRIP.low) / perRow);
    for (let x = 0; x < wide; x++) {
      const from = middle + (x / wide - 0.5) * columns;
      let [sum, land, all] = [0, 0, 0];
      for (let r = Math.floor(rows[1]!); r < rows[0]!; r++) {
        for (let c = Math.floor(from); c < from + columns / wide; c++) {
          const o = (r * STRIP.width + (((c % STRIP.width) + STRIP.width) % STRIP.width)) * 4;
          all++;
          if (r >= STRIP.height || !strip[o + 3]) continue;
          land++;
          sum += (strip[o]! + strip[o + 1]! * 1.5 + strip[o + 2]! * 0.5) / 765;
        }
      }
      if (all > 0 && land * 2 > all) light[y * wide + x] = sum / land;
    }
  }
  return { wide, tall, light };
}

/**
 * That, in pencil, by somebody who is this good at it.
 *
 * To begin with it is a mountain, and not that one: three points, and all of
 * them too steep. Then the edge of it is right. Then there is snow on it in the
 * right places, which is paper with a line round it. Then the cracks that run
 * down it, a few of them and later most, and which side of those is dark.
 */
export function draw(put: Put, view: View, good: number, left: number, top: number, rng: Rng): void {
  const { wide, tall, light } = view;
  const ink = HANDS.pencil.ink;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= wide || y >= tall ? -1 : light[y * wide + x]!);
  /** Paper that a pencil has been kept off. */
  const kept = new Uint8Array(wide * tall);
  const dot = (x: number, y: number, k = 1): void => {
    if (x >= 0 && y >= 0 && x < wide && y < tall && !kept[y * wide + x] && !rng.chance(0.05)) put(left + x, top + y, ink, k * rng.range(0.92, 1.1));
  };
  const line = (from: readonly [number, number], to: readonly [number, number], k = 1): void => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    for (let i = 0; i <= steps; i++) dot(Math.round(from[0] + (dx * i) / steps), Math.round(from[1] + (dy * i) / steps), k);
  };
  const foot = tall - 3;

  if (good < 0.25) {
    const peaks = [[0, foot], [0.2, 9], [0.36, 27], [0.55, 2], [0.72, 24], [0.86, 12], [1, foot]] as const;
    const places = peaks.map(([x, y]) => [Math.round(x * (wide - 1)), Math.max(1, y + rng.range(-2, 2))] as const);
    for (let i = 1; i < places.length; i++) line(places[i - 1]!, places[i]!);
    // Snow is a line across the top of each.
    for (const i of [1, 3, 5]) for (let x = -3; x <= 3; x++) dot(places[i]![0] + x, Math.round(places[i]![1]) + 7 + ((x + 9) % 2) * 2);
    line([0, foot], [wide - 1, foot]);
    return;
  }

  // The edge of it, a little steeper than it is, as everybody draws it.
  const edge = Array.from({ length: wide }, (_, x) => {
    let y = 0;
    while (y < tall && at(x, y) < 0) y++;
    return y;
  });
  const level = edge.reduce((sum, y) => sum + y, 0) / wide;
  const every = Math.max(1, Math.round(9 * (1 - good)));
  const wrong = 4 * (1 - good) ** 1.5;
  const ridge = edge.map((y) => Math.max(1, level + (y - level) * 1.45 - 2));
  for (let x = 0; x < wide - 1; x += every) {
    const to = Math.min(wide - 1, x + every);
    line([x, ridge[x]! + rng.range(-wrong, wrong)], [to, ridge[to]! + rng.range(-wrong, wrong)], 0.86);
  }

  const known = Array.from(light).filter((v) => v >= 0).sort((a, b) => a - b);
  const snow = Math.max(known[Math.floor(known.length * 0.93)] ?? 1, (known[known.length >> 1] ?? 0) * 1.16);
  const isSnow = (x: number, y: number): boolean => at(x, y) >= snow && y > edge[x]! + 2;
  for (let y = 1; y < tall - 1; y++) {
    for (let x = 1; x < wide - 1; x++) {
      if (!isSnow(x, y)) continue;
      const around = [isSnow(x - 1, y), isSnow(x + 1, y), isSnow(x, y - 1), isSnow(x, y + 1)].filter(Boolean).length;
      if (around > 0 && around < 4 && !(good < 0.5 && rng.chance(0.3))) dot(x, y);
      kept[y * wide + x] = 1;
    }
  }

  // Each crack starts at the top and goes down whichever way is darkest.
  const cracks = Math.round(24 * Math.max(0, good - 0.36));
  for (let i = 0; i < cracks; i++) {
    let x = Math.round(((i + 0.5 + rng.range(-0.3, 0.3)) / cracks) * wide);
    const ends = foot - rng.range(0, tall * 0.36) - (i % 3) * 3;
    let resting = 0;
    for (let y = Math.round(ridge[Math.min(wide - 1, x)]!) + 2; y < ends; y++) {
      const ways = [-1, 0, 1]
        .map((step) => ({ step, v: at(x + step, y + 1) }))
        .filter(({ v }) => v >= 0)
        .sort((a, b) => a.v - b.v + 0.012 * (Math.abs(a.step) - Math.abs(b.step)));
      x += ways[0]?.step ?? 0;
      // Off the side of the drawing it is nothing, and there are two of those.
      if (x < 2 || x > wide - 3) break;
      // Lifted off here and there, or it is a set of bars, and not for the last of it, which would be a full stop.
      if (resting > 0) resting--;
      else if (rng.chance(0.07) && y < ends - 7) resting = 3;
      else {
        dot(x, y, 0.95);
        if (good > 0.75 && y % 3 === 0 && !rng.chance(0.25)) for (let far = 1; far <= (good > 0.9 ? 4 : 3); far++) dot(x + far, y - far, 1.16);
      }
    }
  }

  // Where it stands, and what that is standing in.
  line([0, foot], [wide - 1, foot], 0.95);
  if (good > 0.9) for (const [from, to] of [[0.12, 0.3], [0.42, 0.7], [0.8, 0.92]] as const) line([Math.round(from * wide), foot + 2], [Math.round(to * wide), foot + 2], 1.15);
}

/* --- The paper ------------------------------------------------------------ */

/** The four pages there can be at once: the two that are lying there, and the two sides of one that is going over. */
export const SLOTS = [0, 1, 2, 3] as const;
export type Slot = (typeof SLOTS)[number];
/** Dots each way, of everything there is to a book. */
export const REGISTER_SHEET = 320;
const slotAt = (slot: Slot): { x: number; y: number } => ({ x: 2 + (slot & 1) * 128, y: 1 + (slot >> 1) * 142 });
/** Its cover, the edges of all the rest of its pages, and what there is to write in it with. */
const CLOTH: Cell = { x: 2, y: 286, w: 96, h: 32 };
const EDGES: Cell = { x: 100, y: 286, w: 24, h: 32 };
const PENCIL: Cell = { x: 260, y: 2, w: 12, h: 60 };

const NEW_PAPER: Ink = [226, 216, 190];
const OLD_PAPER: Ink = [203, 180, 134];
const RULE: Ink = [134, 150, 164];
const STAIN: Ink = [150, 112, 66];
/** From one line of writing to the next, and from the top of a letter to the line it stands on. */
const LINE = 10;
/** How far down a page of their own the day is, and what the sky was doing under it. */
const DAY_Y = 6;
const SKY_Y = 16;

export interface Leaf {
  /** What is on it. 'clean' is one nobody has got to, and null is the inside of the cover. */
  readonly entry: RegisterEntry | 'clean' | null;
  /** 0..1 how old it is. */
  readonly age: number;
  /** For as long as it is the same page, it is the same paper. */
  readonly number: number;
  /** The day, for anybody who did not write it down themselves. */
  readonly day: string;
}

/** A page with everything there is on it: four numbers to a dot, from its own top left. */
export type Painted = Uint8Array;

const putOn = (page: Painted): Put => (x, y, [r, g, b], k = 1) => {
  if (x < 0 || y < 0 || x >= PAGE.wide || y >= PAGE.tall) return;
  const at = (y * PAGE.wide + x) * 4;
  page[at] = Math.min(255, r * k);
  page[at + 1] = Math.min(255, g * k);
  page[at + 2] = Math.min(255, b * k);
};

/** One page of it, painted. Somebody's own drawing is left to `pencilIn`. */
export function paintPage(leaf: Leaf, side: 'left' | 'right', view: View | null): Painted {
  const page = new Uint8Array(PAGE.wide * PAGE.tall * 4).fill(255);
  paint(putOn(page), leaf, side, view);
  return page;
}

/** What they have drawn on it that is not there yet, and `had` is what is. True if there was any. */
export function pencilIn(page: Painted, marks: Uint8Array, had: Uint8Array): boolean {
  const put = putOn(page);
  let any = false;
  for (let i = 0; i < marks.length; i++) {
    const fresh = marks[i]! & ~had[i]!;
    if (fresh === 0) continue;
    any = true;
    had[i] = marks[i]!;
    for (let bit = 0; bit < 8; bit++) {
      if (!(fresh & (1 << bit))) continue;
      const [x, y] = [(i * 8 + bit) % ROOM.wide, Math.floor((i * 8 + bit) / ROOM.wide)];
      // No two dots of a pencil are quite as dark as each other.
      put(ROOM.left + x, ROOM.top + y, HANDS.yours.ink, 0.9 + 0.02 * ((x * 73 + y * 151) % 11));
    }
  }
  return any;
}

/** The day and then the sky going down at the top of a clean one, that much of the way through both of them. */
export function writeDown(page: Painted, written: Painted, share: number): void {
  const across = clamp(share, 0, 1) * 2 * PAGE.wide;
  for (let y = 0; y < ROOM.top; y++) {
    const upTo = Math.round(clamp(across - (y < SKY_Y - 1 ? 0 : PAGE.wide), 0, PAGE.wide));
    const row = y * PAGE.wide * 4;
    page.set(written.subarray(row, row + upTo * 4), row);
  }
}

function paint(put: Put, { entry, age, number, day }: Leaf, side: 'left' | 'right', view: View | null): void {
  const rng = new Rng(hashString(`page ${number}`));
  const [big, small] = [blotches(rng, 34), blotches(rng, 9)];
  const paper = mix(NEW_PAPER, OLD_PAPER, age);
  const spots = Array.from({ length: Math.round(age * 5) }, () => [rng.range(4, PAGE.wide - 4), rng.range(4, PAGE.tall - 4), rng.range(0.8, 2.4)] as const);
  for (let y = 0; y < PAGE.tall; y++) {
    for (let x = 0; x < PAGE.wide; x++) {
      const [fromGutter, toEdge] = side === 'left' ? [PAGE.wide - 1 - x, x] : [x, PAGE.wide - 1 - x];
      // It goes down into the middle, and it is brown where thumbs have been.
      const falls = 1 - 0.42 * Math.max(0, 1 - fromGutter / 11) ** 1.6;
      const handled = Math.max(0, 1 - Math.min(toEdge, y, PAGE.tall - 1 - y) / 7);
      let ink = mix(paper, OLD_PAPER, 0.3 * big(x, y) + 0.45 * handled * (0.3 + 0.7 * age));
      for (const [sx, sy, r] of spots) if (Math.hypot(x - sx, y - sy) < r) ink = mix(ink, STAIN, 0.4);
      const ruled = y >= ROOM.top && (y - ROOM.top) % LINE === BASELINE_ROW + 1 && y < PAGE.tall - 4;
      if (ruled) ink = mix(ink, RULE, 0.34 - 0.14 * age);
      put(x, y, ink, falls * (0.97 + 0.05 * small(x, y)));
    }
  }
  if (entry === null || entry === 'clean') return;

  const [left, wide] = [ROOM.left, ROOM.wide];
  if (entry.from === 'you') {
    write(put, 'yours', day, left, DAY_Y, rng);
    write(put, 'yours', entry.sky, left, SKY_Y, rng);
    return;
  }
  const { hand, says, by, drew, when } = entry.line;
  write(put, hand, when ?? day, left, 10, rng);
  let y: number = ROOM.top + 2 * LINE;
  if (drew !== undefined && view) {
    if (says === '') y = ROOM.top + LINE;
    else y = ROOM.top;
  }
  for (const line of linesOf(hand, says, wide)) {
    write(put, hand, line, left, y, rng);
    y += LINE;
  }
  if (drew !== undefined && view) {
    y += 4;
    draw(put, view, drew, Math.round((PAGE.wide - view.wide) / 2), y, rng);
    y += view.tall + 6;
  } else y += LINE;
  // On a line of its own, over to the right, where a name goes.
  if (by) write(put, hand, by, Math.max(left, left + wide - widthOf(hand, by)), Math.min(y, PAGE.tall - CELL_HEIGHT - 3), rng);
}

interface Kept {
  readonly page: Painted;
  /** What there is of their own drawing on it. */
  readonly had: Uint8Array;
  /** The same page with the day and the sky on it, and how much of those has gone down. Null for one that has them, or has none. */
  written: Painted | null;
  share: number;
}

/**
 * Every page of it that has been looked at, painted once.
 *
 * Turning back is turning back to the same one, and a page takes a good deal
 * longer to paint than there is between one picture and the next. By number, and
 * less than nothing is the inside of the cover.
 */
export class Pages {
  private readonly kept = new Map<number, Kept>();
  private drawn = -1;

  constructor(
    private readonly register: RegisterState,
    /** What there is to draw, when somebody who drew it is come to. */
    private readonly view: () => View | null,
    private readonly dayOf: (at: number) => string,
  ) {}

  has(number: number): boolean {
    return this.kept.has(number);
  }

  of(number: number): Painted {
    const kept = this.kept.get(number) ?? this.make(number);
    return kept.page;
  }

  /** Tonight's: what has been written and drawn on it since. True if there was anything. */
  step(dt: number, atOnce: boolean): boolean {
    const { entries, marked } = this.register;
    const last = entries.length - 1;
    const [entry, kept] = [entries[last], this.kept.get(last)];
    if (marked === 0 || entry?.from !== 'you' || !kept) return false;
    if (kept.written === null && kept.share === 0) kept.written = paintPage(this.leafOf(last), this.sideOf(last), null);
    let any = false;
    if (kept.written) {
      kept.share = atOnce ? 1 : Math.min(1, kept.share + dt / WRITTEN_S);
      writeDown(kept.page, kept.written, kept.share);
      if (kept.share === 1) kept.written = null;
      any = true;
    }
    if (this.drawn !== marked) any = pencilIn(kept.page, entry.marks, kept.had) || any;
    this.drawn = marked;
    return any;
  }

  private make(number: number): Kept {
    const leaf = this.leafOf(number);
    const page = paintPage(leaf, this.sideOf(number), this.view());
    const kept: Kept = { page, had: new Uint8Array(Math.ceil((ROOM.wide * ROOM.tall) / 8)), written: null, share: leaf.entry === 'clean' ? 0 : 1 };
    if (leaf.entry !== null && leaf.entry !== 'clean' && leaf.entry.from === 'you') pencilIn(page, leaf.entry.marks, kept.had);
    this.kept.set(number, kept);
    return kept;
  }

  private leafOf(number: number): Leaf {
    const { entries } = this.register;
    const before = entries.filter(({ from }) => from === 'before').length;
    const entry = number < 0 ? null : (entries[number] ?? 'clean');
    return {
      entry,
      number,
      age: number < before ? 1 - (0.9 * Math.max(0, number)) / before : 0.04,
      day: entry === null || entry === 'clean' || entry.from === 'before' ? '' : this.dayOf(entry.at),
    };
  }

  private readonly sideOf = (number: number): 'left' | 'right' => (isOnTheRight(this.register, number) ? 'right' : 'left');
}

/* --- The book ------------------------------------------------------------- */

/** How many strips a page is, going over. */
const STRIPS = 8;
const QUADS = 2 + 4 + STRIPS * 2;
/** How far its cover comes out past its pages, and how thick all of them are. */
const COVER = 5;
const THICK = 4;

/**
 * The book itself, laid out in dots from the bottom of its middle: right, up,
 * and out towards whoever has it.
 */
export class OpenBook {
  readonly texture: THREE.DataTexture;
  readonly geometry = new THREE.BufferGeometry();
  private readonly sheet: Uint8Array;
  private readonly positions = new Float32Array(QUADS * 12);
  private readonly normals = new Float32Array(QUADS * 12);
  private readonly uvs = new Float32Array(QUADS * 8);
  /** What is on each of the four just now. */
  private readonly laid: (Painted | null)[] = [null, null, null, null];

  constructor() {
    const rng = new Rng('register');
    this.sheet = paintSheet(REGISTER_SHEET, (put) => {
      const worn = blotches(rng, 9);
      for (let y = 0; y < CLOTH.h; y++) for (let x = 0; x < CLOTH.w; x++) put(CLOTH.x + x, CLOTH.y + y, mix([52, 70, 58], [96, 98, 80], worn(x, y) ** 2 * 0.8), (x + y) % 2 ? 0.94 : 1.04);
      for (let y = 0; y < EDGES.h; y++) for (let x = 0; x < EDGES.w; x++) put(EDGES.x + x, EDGES.y + y, mix(OLD_PAPER, STAIN, rng.range(0, 0.5)), x % 2 ? 0.72 : 1);
      paintPencil(put, rng);
    });
    this.texture = sheetTexture(this.sheet, REGISTER_SHEET);

    const index: number[] = [];
    for (let i = 0; i < QUADS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    this.geometry.setIndex(index);
    for (const [name, array, size] of [['position', this.positions, 3], ['normal', this.normals, 3], ['uv', this.uvs, 2]] as const) {
      this.geometry.setAttribute(name, new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    }
    // All of what it is made of is in the sheet. The pencil is cut from that too, and has corners that are darker.
    this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(QUADS * 12).fill(1), 3));
    const [w, h] = [PAGE.wide, PAGE.tall];
    this.flat(0, -w - COVER, -COVER, w + COVER, h + COVER, -THICK - 1, CLOTH);
    // The rest of the pages, under the two that are open, at the sides and along the bottom.
    this.flat(1, -w - 2, -2, w + 2, h - 1, -THICK, EDGES);
    this.flat(2, -w, 0, 0, h, 0, { ...slotAt(0), w, h });
    this.flat(3, 0, 0, w, h, 0, { ...slotAt(1), w, h });
    this.flat(4, -w - 2, -2, -w, h - 1, -0.5, { x: EDGES.x, y: EDGES.y, w: 4, h: EDGES.h });
    this.flat(5, w, -2, w + 2, h - 1, -0.5, { x: EDGES.x, y: EDGES.y, w: 4, h: EDGES.h });
    // The leaf, both sides of it: a strip of the one and the same strip of the other.
    for (let i = 0; i < STRIPS; i++) {
      const [from, wide] = [(i / STRIPS) * w, w / STRIPS];
      this.cut(6 + i, { x: slotAt(2).x + from, y: slotAt(2).y, w: wide, h });
      this.cut(6 + STRIPS + i, { x: slotAt(3).x + w - from - wide, y: slotAt(3).y, w: wide, h });
    }
    this.turn(null);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h / 2, 0), 240);
  }

  /** Puts a page where one of the four is, if it is not there already or there is something new on it. */
  lay(slot: Slot, page: Painted, changed = false): void {
    if (this.laid[slot] === page && !changed) return;
    this.laid[slot] = page;
    const { x, y } = slotAt(slot);
    const row = PAGE.wide * 4;
    for (let down = 0; down < PAGE.tall; down++) {
      this.sheet.set(page.subarray(down * row, (down + 1) * row), ((REGISTER_SHEET - 1 - (y + down)) * REGISTER_SHEET + x) * 4);
    }
    this.texture.needsUpdate = true;
  }

  /** Lays the leaf that is going over: 0 is flat on the right, 1 is flat on the left, and null is that there is none. `lift` is how far it comes up off the rest, of how far it would. */
  turn(over: number | null, lift = 1): void {
    const [w, h] = [PAGE.wide, PAGE.tall];
    let [x, z] = [0, 0];
    for (let i = 0; i < STRIPS; i++) {
      if (over === null) {
        for (const quad of [6 + i, 6 + STRIPS + i]) this.positions.fill(0, quad * 12, quad * 12 + 12);
        continue;
      }
      // The far edge of it is lifted first and the rest comes after.
      const lags = 0.34 * Math.sin(Math.PI * over);
      const angle = Math.PI * Math.max(0, Math.min(1, over + lags * ((i + 0.5) / STRIPS - 0.6)));
      const [to, up] = [x + (Math.cos(angle) * w) / STRIPS, z + (lift * Math.sin(angle) * w) / STRIPS];
      const clear = 0.6;
      const corners = [[x, 0, z], [to, 0, up], [to, h, up], [x, h, z]] as const;
      const out = [-Math.sin(angle), 0, Math.cos(angle)] as const;
      this.quad(6 + i, corners.map(([a, b, c]) => [a, b, c + clear] as const), out);
      const [a, b, c, d] = corners.map(([p, q, r]) => [p, q, r + clear] as const);
      this.quad(6 + STRIPS + i, [b!, a!, d!, c!], [-out[0], 0, -out[2]]);
      [x, z] = [to, up];
    }
    for (const name of ['position', 'normal', 'uv']) this.geometry.getAttribute(name).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.texture.dispose();
  }

  private flat(quad: number, x0: number, y0: number, x1: number, y1: number, z: number, cell: Cell): void {
    this.quad(quad, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1]);
    this.cut(quad, cell);
  }

  /** Its four corners, from the bottom left and round to the left. */
  private quad(quad: number, corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number]): void {
    corners.forEach((corner, i) => {
      this.positions.set(corner, quad * 12 + i * 3);
      this.normals.set(normal, quad * 12 + i * 3);
    });
  }

  private cut(quad: number, { x, y, w, h }: Cell): void {
    const [u0, u1] = [x / REGISTER_SHEET, (x + w) / REGISTER_SHEET];
    const [v0, v1] = [1 - (y + h) / REGISTER_SHEET, 1 - y / REGISTER_SHEET];
    this.uvs.set([u0, v0, u1, v0, u1, v1, u0, v1], quad * 8);
  }
}

/* --- The hands ------------------------------------------------------------ */

/** One dot of it, in metres: it goes in a coat pocket. */
export const DOT_M = 0.00093;

const finger = (thick: number, back: Point, ...joints: [Point, Point, Point, Point]): Finger => ({ thick, back: unit(back), joints });
const [INDEX, MIDDLE, RING, LITTLE, THUMB] = [0.0105, 0.0111, 0.0106, 0.0092, 0.0121];

/**
 * Holding it open from underneath, laid out from the bottom of its middle.
 *
 * One hand does it: the four fingers behind, and the thumb in front, down the
 * middle, which is what keeps it open. Written for a right hand like all of
 * them, and it is the left.
 */
const HOLDING: Grip = {
  fingers: [
    finger(INDEX, [0, 0.1, 1], [-0.03, -0.022, 0.017], [-0.041, 0.022, 0.0185], [-0.043, 0.046, 0.0175], [-0.044, 0.066, 0.016]),
    finger(MIDDLE, [0, 0.1, 1], [-0.0105, -0.018, 0.02], [-0.014, 0.03, 0.0195], [-0.015, 0.057, 0.018], [-0.015, 0.08, 0.016]),
    finger(RING, [0, 0.1, 1], [0.0105, -0.0215, 0.018], [0.012, 0.024, 0.0185], [0.013, 0.05, 0.0175], [0.013, 0.071, 0.016]),
    finger(LITTLE, [0, 0.1, 1], [0.03, -0.031, 0.013], [0.036, 0.006, 0.017], [0.038, 0.026, 0.0165], [0.039, 0.042, 0.016]),
  ],
  thumb: finger(THUMB, [0.1, 0.12, -1], [-0.026, -0.069, -0.004], [-0.017, -0.034, -0.0135], [-0.0075, -0.0065, -0.0165], [-0.0005, 0.0195, -0.013]),
  wrist: [0.004, -0.117, 0.012],
  elbow: [0.05, -0.36, -0.07],
  back: unit([0, 0.1, 1]),
  holding: Array.from({ length: 6 }, (_, i) => ({ at: [-0.05 + i * 0.02, 0.012, 0.003] as Point, radius: 0.01 })),
  reaching: 0.5,
};

/** Which way a pencil goes from the point of it, to whoever is holding one. */
const PENCIL_GOES: Point = unit([0.5, -0.2, -0.84]);
const along = (metres: number, off: Point = [0, 0, 0]): Point => add(add([0, 0, 0], PENCIL_GOES, metres), off);
/** How far along it each part of it starts, metres, how thick it is there, and how far down its own bit of the sheet. */
const PENCIL_RINGS = [
  [0, 0.0004, 0],
  [0.0042, 0.0012, 0.08],
  [0.0135, 0.0037, 0.25],
  [0.099, 0.0037, 0.8],
  [0.0992, 0.0041, 0.8],
  [0.1055, 0.0041, 0.9],
  [0.1057, 0.0036, 0.9],
  [0.113, 0.0034, 1],
] as const;

/** Yellow, and somebody has been chewing it. */
function paintPencil(put: Put, rng: Rng): void {
  const [LEAD, WOOD, YELLOW, BAND, RUBBER]: Ink[] = [[58, 56, 60], [206, 164, 108], [222, 164, 40], [150, 152, 150], [196, 112, 104]];
  for (let y = 0; y < PENCIL.h; y++) {
    const down = (y + 0.5) / PENCIL.h;
    for (let x = 0; x < PENCIL.w; x++) {
      // Sharpened with a knife, so the paint stops in a scallop on each side of it.
      const scallop = 0.25 + (x % 2) * 0.03;
      const ink = down < 0.08 ? LEAD! : down < scallop ? WOOD! : down < 0.8 ? YELLOW! : down < 0.9 ? (y % 2 ? BAND! : mix(BAND!, LEAD!, 0.45)) : RUBBER!;
      const chewed = down > 0.6 && down < 0.8 && rng.chance(0.16);
      put(PENCIL.x + x, PENCIL.y + y, chewed ? mix(ink, WOOD!, 0.7) : ink, (x >> 1) % 2 ? 1 : 0.84);
    }
  }
}

/** With a pencil in it, laid out from the point of that, which is on the paper. */
const WRITING: Grip = {
  fingers: [
    finger(INDEX, [0.1, 0.9, -0.42], [0.0615, 0.0065, -0.0405], [0.0455, 0.0225, -0.047], [0.0285, 0.016, -0.0375], along(0.027, [0.0005, 0.0125, 0.0015])),
    finger(MIDDLE, [0.5, 0.2, -0.84], [0.0715, -0.0095, -0.031], [0.0535, 0.0005, -0.0345], [0.0345, -0.0045, -0.026], along(0.0225, [0.0035, -0.0105, 0.004])),
    finger(RING, [0.5, 0.2, -0.84], [0.0755, -0.0265, -0.0245], [0.0565, -0.0155, -0.0285], [0.0385, -0.0185, -0.0195], [0.0275, -0.0205, -0.0095]),
    finger(LITTLE, [0.5, 0.2, -0.84], [0.0745, -0.0425, -0.0185], [0.0595, -0.0325, -0.0225], [0.0455, -0.0325, -0.0155], [0.0355, -0.0335, -0.0085]),
  ],
  thumb: finger(THUMB, [-0.5, 0.35, -0.8], [0.0595, -0.0285, -0.0625], [0.0405, -0.0135, -0.0585], [0.0245, -0.0085, -0.047], along(0.0295, [-0.0085, 0.0005, -0.0035])),
  wrist: [0.0985, -0.0665, -0.039],
  elbow: [0.235, -0.285, -0.05],
  back: unit([0.35, 0.62, -0.7]),
  holding: Array.from({ length: 5 }, (_, i) => ({ at: along(0.012 + i * 0.012), radius: 0.0036 })),
};

export const createHoldingGeometry = (): THREE.BufferGeometry => handOf(HOLDING, 'left');
export const createWritingGeometry = (): THREE.BufferGeometry => handOf(WRITING);

/** And the pencil that is in it, cut from the same sheet as the book. */
export function createPencilGeometry(): THREE.BufferGeometry {
  const built = new Solid(REGISTER_SHEET, true);
  built.tube({
    rings: PENCIL_RINGS.map(([out, thick]) => ({ at: along(out), wide: thick, deep: thick })),
    back: [0, 1, 0],
    sides: 6,
    cell: PENCIL,
    closed: true,
    down: PENCIL_RINGS.map(([, , down]) => down),
  });
  // Where there are fingers round it.
  for (const out of [0.03, 0.045]) built.blocker(along(out, [0.012, -0.016, -0.004]), 0.012);
  return built.finish();
}
