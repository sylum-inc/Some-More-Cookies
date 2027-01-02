/**
 * Frost, as it comes and as it goes.
 *
 * It was a sheet of white specks that was turned up, which on dark glass is a
 * starry night. Frost starts where the cold gets in, at a corner or along a
 * seam, and sends out a spine with a barb on each side of it, and it stops
 * where it meets another one. So each of them is a fern, with a dark line
 * round it, and can be told from the next.
 *
 * What is worked out beforehand is not frost but when each place gets some and
 * when it loses it again. Painting it is then a matter of asking every place in
 * turn, and is the same whether anybody watched it happen or not.
 */

import * as THREE from 'three';
import { Rng, type FrostWays } from '@somemore/sim';
import { BODY, CHAMBER, DOOR, WINDOW } from './machineShell.js';
import { blotches, mix, sheetTexture, type Ink } from './sheet.js';
import type { Cell } from './tubes.js';

/** Thin, as it is, and thick. */
const INKS: Readonly<Record<FrostWays['ink'], readonly [Ink, Ink, Ink]>> = {
  white: [[104, 140, 168], [172, 202, 220], [242, 250, 255]],
  blue: [[74, 98, 126], [124, 152, 180], [196, 216, 234]],
  gold: [[146, 136, 108], [212, 201, 166], [252, 246, 222]],
};

/** What was there before it: what steam leaves, what salt leaves, and chalk. The second of each is where there is most, or, of chalk, with frost all round it. */
const UNDER: Readonly<Record<NonNullable<FrostWays['on']>, readonly [Ink, Ink]>> = {
  bloom: [[158, 162, 142], [190, 192, 172]],
  salt: [[176, 176, 168], [214, 212, 204]],
  chalk: [[206, 208, 198], [58, 70, 66]],
};
/**
 * A drop of water, which is a small picture of what it is on upside down: most
 * of it darker than that, the light in it at the top, and a light edge at the
 * bottom. All of it light blue, a wet door had confetti on it.
 */
const DROP: Readonly<Record<'glass' | 'enamel', readonly [body: Ink, light: Ink, edge: Ink]>> = {
  glass: [[30, 42, 52], [214, 232, 242], [112, 136, 152]],
  enamel: [[82, 98, 92], [226, 238, 236], [162, 178, 168]],
};
/** Water that is on its way down. */
const RUNNING: Ink = [226, 242, 250];

/** How far a barb stands off what it grows from. */
const BARB = 1.02;
/** Dots from one barb to the next. */
const APART = 4;
/** How much more of it has to come before what has is as thick as it gets. A breath of it takes nearly all of the time. */
const THICKENS = { ferns: 0.3, middle: 0.3, evenly: 0.85 } as const;
/** What a film of it is on that is too thin to have a colour of its own: smoked glass, and the enamel. And what it is once it has one. */
const THROUGH: Readonly<Record<'glass' | 'enamel', Ink>> = { glass: [44, 60, 74], enamel: [124, 140, 130] };
const BREATHED: Ink = [160, 180, 188];

/** One surface with an edge all round, counted from the sheet's top left. One that is laid over another has that place to itself. */
export interface Pane {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** When the first of it gets here and when the last does, out of all that comes. */
  readonly comes: readonly [number, number];
  /** And when the first of it goes again and when the last does, out of all the time that takes. */
  readonly goes?: readonly [number, number];
  /** Something in the middle of it that is not part of it, in its own dots: it grows out from that, and not in from the edges. */
  readonly round?: Cell;
  /** Whether it is glass, with a lamp behind it. */
  readonly glass?: boolean;
  /** What is on it whether there is any frost or not, how far up that has got and how far over it from the right, 0 to 1. */
  readonly on?: FrostWays['on'];
  readonly high?: number;
  readonly over?: number;
}

/** When each place on a pane has frost on it, 0 to 1, and how bright it is there. */
interface Spread {
  readonly when: Float32Array;
  readonly lit: Float32Array;
}

interface Tip {
  x: number;
  y: number;
  way: number;
  readonly curl: number;
  /** Dots still to go, and how many there were. */
  left: number;
  readonly long: number;
  /** When it gets there, and how long it takes over each dot. */
  at: number;
  readonly pace: number;
  readonly order: number;
  readonly fern: number;
  /** Dots to the next barb. */
  next: number;
}

/** In ferns, out of the corners and off the edges. */
function ferns({ w, h, round }: Pane, rng: Rng, size: number): Spread {
  const when = new Float32Array(w * h).fill(9);
  const lit = new Float32Array(w * h);
  const whose = new Int16Array(w * h);
  const small = Math.min(w, h);
  const pace = 0.84 / (small * 0.95 * size);
  const tips: Tip[] = [];
  let sown = 0;
  const sow = (x: number, y: number, way: number, long: number, at: number): void => {
    tips.push({ x, y, way, curl: rng.range(0.008, 0.034) * (rng.chance(0.5) ? 1 : -1), left: long, long, at, pace, order: 0, fern: ++sown, next: 3 });
  };
  // Where the cold comes from: the edge all round it, or what it goes round.
  const { x: x0, y: y0, w: wide, h: high } = round ?? { x: 0, y: 0, w, h };
  const out = round ? Math.PI : 0;
  for (const [x, y] of [[0, 0], [wide - 1, 0], [wide - 1, high - 1], [0, high - 1]] as const) {
    sow(x0 + x, y0 + y, Math.atan2(high / 2 - y, wide / 2 - x) + out + rng.range(-0.3, 0.3), small * rng.range(0.75, 1.05) * size, rng.range(0, 0.05));
  }
  const edge = (wide + high) * 2;
  for (let along = rng.range(4, 10); along < edge; along += rng.range(9, 15) * size) {
    const [x, y, way] =
      along < wide ? [along, 0, 0.5]
      : along < wide + high ? [wide - 1, along - wide, 1]
      : along < wide * 2 + high ? [wide * 2 + high - along, high - 1, -0.5]
      : [0, edge - along, 0];
    sow(x0 + x, y0 + y, Math.PI * way + out + rng.range(-0.55, 0.55), small * rng.range(0.3, 0.75) * size, rng.range(0.06, 0.42));
  }

  const taken = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : whose[y * w + x]!);
  const grow = (tip: Tip): boolean => {
    const [x, y] = [Math.round(tip.x), Math.round(tip.y)];
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    if (round && x > x0 && y > y0 && x < x0 + wide - 1 && y < y0 + high - 1) return false;
    // It stops short of another one, which leaves a dark line between the two.
    for (const ahead of [0, 1, 2]) {
      const other = taken(Math.round(tip.x + Math.cos(tip.way) * ahead), Math.round(tip.y + Math.sin(tip.way) * ahead));
      if (other !== 0 && other !== tip.fern) return false;
    }
    // Two dots wide, across the way it is going: one would come and go as somebody moves.
    const level = Math.abs(Math.cos(tip.way)) > Math.abs(Math.sin(tip.way));
    for (const [i, j] of [[x, y], level ? [x, y + 1] : [x + 1, y]] as const) {
      if (i >= w || j >= h || (whose[j * w + i]! !== 0 && whose[j * w + i]! !== tip.fern)) continue;
      const at = j * w + i;
      whose[at] = tip.fern;
      if (tip.at < when[at]!) {
        when[at] = tip.at;
        lit[at] = Math.max(lit[at]!, tip.order === 0 ? 1 : tip.order === 1 ? 0.88 - 0.3 * (1 - tip.left / tip.long) : 0.46);
      }
    }
    return true;
  };

  const finest = size > 1.3 ? 2 : 1;
  for (let t = 0; t <= 1.02 && tips.length > 0; t += 1 / 256) {
    for (let i = tips.length - 1; i >= 0; i--) {
      const tip = tips[i]!;
      while (tip.at <= t) {
        if (!grow(tip) || --tip.left < 0) {
          tips.splice(i, 1);
          break;
        }
        tip.x += Math.cos(tip.way);
        tip.y += Math.sin(tip.way);
        tip.way += tip.curl;
        tip.at += tip.pace;
        if (tip.order < finest && --tip.next <= 0) {
          tip.next = finest === 1 ? APART : tip.order === 0 ? 7 : 4;
          for (const side of [-1, 1]) {
            const reach = Math.min(tip.left * 0.62, tip.long * 0.42) * rng.range(0.8, 1.1) + 1;
            tips.push({ x: tip.x, y: tip.y, way: tip.way + side * BARB, curl: -side * 0.02, left: reach, long: reach, at: tip.at, pace: tip.pace * (tip.order === 0 ? 1.5 : 2), order: tip.order + 1, fern: tip.fern, next: 4 });
          }
        }
      }
    }
  }
  return { when, lit };
}

/** What is between the ferns comes last, from them outward, and stays thin. */
function fillIn({ when, lit }: Spread, { w, h }: Pane, rng: Rng): void {
  const from = when.slice();
  const nearer = (at: number, other: number, far: number): void => {
    if (when[other]! + far < when[at]!) when[at] = when[other]! + far;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = y * w + x;
    if (x > 0) nearer(at, at - 1, 0.07);
    if (y > 0) nearer(at, at - w, 0.07);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const at = y * w + x;
    if (x < w - 1) nearer(at, at + 1, 0.07);
    if (y < h - 1) nearer(at, at + w, 0.07);
  }
  for (let at = 0; at < when.length; at++) {
    if (from[at] === when[at]) continue;
    when[at] = when[at]! + 0.1 + rng.next() * 0.06;
    lit[at] = 0.1 + rng.next() * 0.16;
  }
}

/**
 * A number for each place, 0 to 1, and never much the same one for two that are
 * close together. What is left to chance alone comes in heaps. It is one tile
 * over and over, and nothing in it is big enough to see that by.
 */
function apart(rng: Rng): (x: number, y: number) => number {
  const size = 40;
  const of = Float32Array.from({ length: size * size }, () => rng.next());
  const order = Uint32Array.from(of, (_, i) => i);
  for (let pass = 0; pass < 4; pass++) {
    const own = of.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let round = 0;
      for (const [dx, dy, much] of NEIGHBOURS) round += own[((y + dy + size) % size) * size + ((x + dx + size) % size)]! * much;
      of[y * size + x] = own[y * size + x]! - round;
    }
    order.sort((a, b) => of[a]! - of[b]!).forEach((at, i) => (of[at] = i / (size * size)));
  }
  return (x, y) => of[(y % size) * size + (x % size)]!;
}
const NEIGHBOURS = [[-1, 0, 0.17], [1, 0, 0.17], [0, -1, 0.17], [0, 1, 0.17], [-1, -1, 0.08], [1, -1, 0.08], [-1, 1, 0.08], [1, 1, 0.08]] as const;

/**
 * All over, as fine as breath, in no order anybody could name.
 *
 * It is everywhere early and hardly to be seen, and then there is more and more
 * of it. Coming a dot here and a dot there, at the white it ends up as, it was
 * a chessboard.
 */
function evenly({ w, h }: Pane, rng: Rng): Spread {
  const when = new Float32Array(w * h);
  const lit = new Float32Array(w * h);
  const soft = blotches(rng, 19);
  const grain = apart(rng);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const own = grain(x, y);
    when[y * w + x] = 0.02 + 0.2 * own + 0.16 * soft(x, y);
    lit[y * w + x] = 0.8 - 0.16 * own - 0.18 * soft(x, y);
  }
  return { when, lit };
}

/** Out from the middle, in an oval, and never to where the damp gets in. */
function middle({ w, h }: Pane, rng: Rng): Spread {
  const when = new Float32Array(w * h);
  const lit = new Float32Array(w * h);
  const grain = Array.from({ length: Math.ceil(w / 2) * Math.ceil(h / 2) }, () => rng.next());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const out = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2));
    const own = grain[(y >> 1) * Math.ceil(w / 2) + (x >> 1)]!;
    when[y * w + x] = out > 1.04 ? 9 : Math.max(0.01, 0.86 * out + 0.2 * (own - 0.5) * (0.3 + out));
    lit[y * w + x] = 0.95 - 0.95 * out * out + own * 0.1;
  }
  return { when, lit };
}

/** What somebody chalked on it, in parts of a pane: a ring with a cross through it, and a line under that. */
const CHALKED: readonly (readonly (readonly [number, number])[])[] = [
  Array.from({ length: 15 }, (_, i) => [0.44 + 0.2 * Math.cos(i * 0.46 - 1.9), 0.66 + 0.125 * Math.sin(i * 0.46 - 1.9)] as const),
  [[0.28, 0.55], [0.45, 0.67], [0.63, 0.79]],
  [[0.62, 0.55], [0.44, 0.66], [0.26, 0.78]],
  [[0.2, 0.85], [0.46, 0.83], [0.74, 0.845]],
];

/** From the log a fern is thinner than a dot, and a dot that is only ever one of them or the gap beside it is noise. */
function fromFarOff(texture: THREE.DataTexture): THREE.DataTexture {
  texture.generateMipmaps = true;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  return texture;
}

/** A sheet of it on this machine, and what it looks like from one moment to the next. */
export class Rime {
  readonly texture: THREE.DataTexture;
  /** When each place gets its frost and when it loses it again, and how bright it is there. Counted from the top; 9 is never. */
  readonly when: Float32Array;
  readonly goes: Float32Array;
  readonly lit: Float32Array;
  /** Whether there is something on it even with no frost at all. */
  readonly marked: boolean;
  /** When the last of the wet is gone from a place where a drop is left: 0 where none is. */
  private readonly dries: Float32Array;
  /** And which part of the drop that is. */
  private readonly part: Uint8Array;
  /** When water runs over a place, out of all the time it takes to go: 9 where it does not. */
  private readonly runs: Float32Array;
  /** What is under it, as an ink: 0 for nothing but the machine. */
  private readonly under: Uint8Array;
  /** Which of the two rows of inks a place has: on the glass, or on anything else. */
  private readonly solid: Uint8Array;
  private readonly data: Uint8Array;
  private readonly inks: Uint8Array;
  private readonly grain: Float32Array;

  constructor(
    readonly across: number,
    readonly down: number,
    readonly ways: FrostWays,
    seed: string,
    panes: readonly Pane[] = [{ x: 0, y: 0, w: across, h: down, comes: [0, 0.9], glass: true }],
    runs: readonly Cell[] = [{ x: 0, y: 0, w: across, h: down }],
  ) {
    const dots = across * down;
    this.when = new Float32Array(dots).fill(9);
    this.goes = new Float32Array(dots);
    this.lit = new Float32Array(dots);
    this.dries = new Float32Array(dots);
    this.part = new Uint8Array(dots);
    this.runs = new Float32Array(dots).fill(9);
    this.under = new Uint8Array(dots);
    this.solid = new Uint8Array(dots);
    panes.forEach((pane, i) => this.lay(pane, new Rng(`${seed}-rime-${i}`)));
    const water = new Rng(`${seed}-rime-water`);
    if (ways.to === 'sheets') this.slide(runs, water);
    if (ways.to === 'runs') this.run(runs, water);
    if (ways.to !== 'air') this.bead(water);
    this.marked = panes.some(({ on }) => on !== undefined);

    const own = new Rng(`${seed}-rime-grain`);
    this.grain = Float32Array.from({ length: dots }, () => 0.95 + own.next() * 0.07);
    const [thin, plain, thick] = INKS[ways.ink];
    this.inks = new Uint8Array(128 * 3);
    for (let i = 0; i < 128; i++) {
      const through = THROUGH[i < 64 ? 'glass' : 'enamel'];
      const much = (i % 64) / 63;
      const ink: Ink =
        ways.spreads === 'evenly' ? (much < 0.45 ? mix(through, BREATHED, much / 0.45) : mix(BREATHED, thick, (much - 0.45) / 0.55))
        // With nothing but the machine behind it there is less light in it.
        : mix(much < 0.5 ? mix(thin, plain, much * 2) : mix(plain, thick, much * 2 - 1), through, i < 64 ? 0 : 0.1);
      this.inks.set(ink.map(Math.round), i * 3);
    }
    this.data = new Uint8Array(dots * 4);
    this.texture = fromFarOff(sheetTexture(this.data, across, down));
  }

  /** One pane of it: how it spreads over that, and what is on it. */
  private lay(pane: Pane, rng: Rng): void {
    const { ways } = this;
    const { w, h, round, comes: [first, last], goes: [soonest, latest] = [0, 1] } = pane;
    const spread = ways.spreads === 'evenly' ? evenly(pane, rng) : ways.spreads === 'middle' ? middle(pane, rng) : ferns(pane, rng, ways.size ?? 1);
    if (ways.spreads === 'ferns') fillIn(spread, pane, rng);
    const end = spread.when.reduce((most, when) => (when < 2 && when > most ? when : most), 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (pane.y + y) * this.across + pane.x + x;
      const from = y * w + x;
      const when = spread.when[from]!;
      const gone = round && x >= round.x && y >= round.y && x < round.x + round.w && y < round.y + round.h;
      this.when[at] = when > 2 || gone ? 9 : first + (last - first) * when;
      this.lit[at] = spread.lit[from]!;
      this.solid[at] = pane.glass ? 0 : 64;
      this.under[at] = 0;
      // What came last goes first, and where the cold came in it is the last to go.
      const order = 0.06 + 0.54 * (1 - Math.min(1, when / end)) + 0.28 * spread.lit[from]! + 0.12 * rng.next();
      // Where some of it never goes, most of the rest is back before the next run has made any: it is given longer.
      this.goes[at] = soonest + (latest - soonest) * (ways.keeps === undefined ? order : order ** 1.8);
      if (gone) continue;
      // The same ferns, there for good, and only the thick of them the further they are from where the weather comes from.
      const far = Math.min(1, (1 - x / w) / (pane.over ?? 9));
      if (pane.on === 'bloom' && when < 0.72 - far * 0.3 && spread.lit[from]! > 0.3 + far * 0.71) this.under[at] = spread.lit[from]! > 0.8 ? 2 : 1;
      if (pane.on === 'salt') {
        // A crust as far up as it has crept, whitest along the top of that, and thinning out above it.
        const { high = 0.3 } = pane;
        const up = (h - 1 - y) / h - high + Math.sin(x * 0.21 + Math.sin(x * 0.07) * 3) * 0.012;
        if (up < 0 ? rng.chance(0.9) : rng.next() < 0.5 * Math.exp(-up * 9)) this.under[at] = up < 0 && (up > -0.05 || rng.chance(0.4)) ? 2 : 1;
      }
    }
    if (pane.on !== 'chalk') return;
    for (const line of CHALKED) for (let i = 1; i < line.length; i++) {
      const [[x0, y0], [x1, y1]] = [line[i - 1]!, line[i]!];
      const steps = Math.ceil(Math.hypot((x1 - x0) * w, (y1 - y0) * h) * 1.5);
      for (let k = 0; k <= steps; k++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        // Not pressed hard all the way.
        if (rng.chance(0.14)) continue;
        const [x, y] = [Math.round((x0 + ((x1 - x0) * k) / steps) * w) + dx, Math.round((y0 + ((y1 - y0) * k) / steps) * h) + dy];
        if (x >= 0 && y >= 0 && x < w && y < h) this.under[(pane.y + y) * this.across + pane.x + x] = 1;
      }
    }
  }

  /** Water, which starts somewhere up there, runs to the bottom, and takes what is in its way along. */
  private run(places: readonly Cell[], rng: Rng): void {
    const melts = blotches(rng, 6);
    for (let at = 0; at < this.goes.length; at++) this.goes[at] = 0.58 + 0.36 * melts(at % this.across, Math.floor(at / this.across)) + 0.05 * rng.next();
    for (const { x: x0, y: y0, w, h } of places) {
      for (let along = rng.range(0, 3); along < w; along += rng.range(2.5, 6.5)) {
        const top = h * Math.max(0, rng.range(-0.4, 0.55));
        const from = rng.range(0.04, 0.66);
        const takes = rng.range(0.1, 0.24);
        const wide = rng.chance(0.3) ? 3 : 2;
        let x = along;
        for (let y = Math.floor(top); y < h; y++) {
          if (rng.chance(0.13)) x += rng.chance(0.5) ? 1 : -1;
          const when = from + (takes * (y - top)) / h;
          for (let i = 0; i < wide; i++) {
            const column = Math.round(x) + i;
            if (column < 0 || column >= w) continue;
            const at = (y0 + y) * this.across + x0 + column;
            if (when < this.runs[at]!) this.runs[at] = when;
            if (when < this.goes[at]!) this.goes[at] = when;
          }
        }
      }
    }
  }

  /** In sheets: whole pieces of it let go at once. */
  private slide(places: readonly Cell[], rng: Rng): void {
    const clings = blotches(rng, 7);
    for (const { x: x0, y: y0, w, h } of places) {
      const pieces = Array.from({ length: Math.max(3, Math.round((w * h) / 620)) }, () => ({ x: rng.range(0, w), y: rng.range(0, h), when: 0.03 + 0.55 * rng.next() ** 1.7 }));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const torn = Math.sin(x * 0.9 + y * 0.37) * 1.7 + Math.sin(y * 0.8 - x * 0.31) * 1.7;
        let [when, near] = [0, Infinity];
        for (const piece of pieces) {
          const [dx, dy] = [piece.x - x + torn, (piece.y - y) * 0.8 - torn];
          const far = dx * dx + dy * dy;
          if (far < near) [when, near] = [piece.when, far];
        }
        // A rag of it always hangs on.
        const holds = clings(x0 + x + torn, y0 + y - torn * 0.7) - 0.76;
        this.goes[(y0 + y) * this.across + x0 + x] = holds > 0 ? Math.max(when, 0.6 + holds * 1.5) : when;
      }
    }
  }

  /** And what is left of it: drops, a few dots to each of them. */
  private bead(rng: Rng): void {
    const { across, down } = this;
    for (let i = 0; i < (across * down) / 40; i++) {
      const [x, y] = [rng.int(0, across - 2), rng.int(0, down - 3)];
      const long = rng.chance(0.45) ? 4 : 3;
      // Two of them that touch are one.
      let free = true;
      for (let j = -1; j <= long; j++) for (let i = -1; i <= 2; i++) if (this.dries[(y + j) * across + x + i]! > 0) free = false;
      if (!free) continue;
      const until = rng.range(0.5, 1.02);
      for (let j = 0; j < long; j++) for (let i = 0; i < 2; i++) {
        if (x + i >= across || y + j >= down) continue;
        const at = (y + j) * across + x + i;
        this.dries[at] = until;
        this.part[at] = j === long - 1 ? 2 : i === 0 && j === long - 3 ? 1 : 0;
      }
    }
  }

  /**
   * Paints it with this much come, this much of that gone again, and this much
   * of what was there before gone with the water.
   */
  show(come: number, gone = 0, washed = 0): void {
    const { across, down, when, goes, lit, dries, part, runs, under, solid, data, inks, grain, ways } = this;
    const wet = ways.to !== 'air';
    const thickens = THICKENS[ways.spreads];
    // What is not there has a colour as well, for when a dot of the picture is some of each.
    const clear = [inks[20 * 3]!, inks[20 * 3 + 1]!, inks[20 * 3 + 2]!] as const;
    const below = UNDER[ways.on ?? 'chalk'];
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const at = y * across + x;
        const texel = ((down - 1 - y) * across + x) * 4;
        const here = come > when[at]!;
        let ink: Ink | null = null;
        if (here && gone < goes[at]!) {
          if (ways.on === 'chalk' && under[at] !== 0 && washed < goes[at]!) ink = below[1];
          else {
            const thick = Math.min(1, (come - when[at]!) / thickens);
            // It goes grey before it runs.
            const soaked = wet && gone > 0 ? Math.min(1, 0.45 + (goes[at]! - gone) * 5) : 1;
            const level = (solid[at]! + Math.min(63, Math.round((0.12 + lit[at]! * 0.88) * (0.25 + 0.75 * thick) * soaked * 63))) * 3;
            const k = grain[at]!;
            data[texel] = Math.min(255, inks[level]! * k);
            data[texel + 1] = Math.min(255, inks[level + 1]! * k);
            data[texel + 2] = Math.min(255, inks[level + 2]! * k);
            data[texel + 3] = 255;
            continue;
          }
        } else if (here && wet && gone > 0) {
          const since = gone - runs[at]!;
          // The head of a run, and then the drops it leaves.
          if (since >= 0 && since < 0.022) ink = RUNNING;
          else if (gone < dries[at]!) ink = DROP[solid[at] === 0 ? 'glass' : 'enamel'][part[at]!]!;
        }
        // The mark goes with the frost that was round it. Salt only goes where water has run.
        if (!ink && under[at] !== 0 && washed < (ways.on === 'chalk' ? goes[at]! : runs[at]!)) ink = below[ways.on === 'chalk' ? 0 : under[at]! - 1]!;
        if (!ink) {
          data[texel] = clear[0];
          data[texel + 1] = clear[1];
          data[texel + 2] = clear[2];
          data[texel + 3] = 0;
          continue;
        }
        data[texel] = ink[0];
        data[texel + 1] = ink[1];
        data[texel + 2] = ink[2];
        data[texel + 3] = 255;
      }
    }
    this.texture.needsUpdate = true;
  }

  /** What is painted, a row at a time from the bottom, as a texture has it. */
  get painted(): Readonly<Uint8Array> {
    return this.data;
  }
}

/** A sheet of it as it is laid out, and what it is laid on. */
export interface RimeSheet {
  readonly across: number;
  readonly down: number;
  readonly panes: readonly Pane[];
  readonly runs: readonly Cell[];
  readonly geometry: THREE.BufferGeometry;
}

/** One rectangle of it where it lies: four corners from the top left round by the top right, and where on the sheet. */
interface Laid {
  readonly corners: readonly (readonly [number, number, number])[];
  readonly cell: Cell;
}

function lay(pieces: readonly Laid[], across: number, down: number): THREE.BufferGeometry {
  const at: number[] = [];
  const uv: number[] = [];
  for (const { corners, cell } of pieces) {
    const on = [[cell.x, cell.y], [cell.x + cell.w, cell.y], [cell.x + cell.w, cell.y + cell.h], [cell.x, cell.y + cell.h]] as const;
    for (const i of [0, 3, 2, 0, 2, 1]) {
      at.push(...corners[i]!);
      uv.push(on[i]![0] / across, 1 - on[i]![1] / down);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** How far in front of what it is on. */
const PROUD_M = 0.0015;
/** Where the front of the glass is, in the door's own frame: it stands out of the enamel. */
const GLASS_Z = 0.048;

/**
 * The door's, at six and a half millimetres to a texel: about what one is from
 * where somebody stands to watch it. On the glass first. The enamel round it
 * goes over later, and only on a programme that gets cold enough.
 *
 * It was one sheet flat against the enamel, and the glass stands out further
 * than that. So the one place where there was any on most programmes, and the
 * one that is looked through, had it behind smoked plastic.
 */
export const DOOR_RIME = { across: 90, down: 74 } as const;

export function doorRime({ spreads, on, keeps }: FrostWays): RimeSheet & { readonly glass: Cell } {
  const { across, down } = DOOR_RIME;
  const [x, y] = [across / DOOR.width, down / DOOR.height];
  const [w, h] = [Math.round(WINDOW.width * x), Math.round(WINDOW.height * y)];
  const glass: Cell = {
    x: Math.round((WINDOW.x - DOOR.x + DOOR.width / 2) * x - w / 2),
    y: Math.round((DOOR.height / 2 - WINDOW.y + DOOR.y) * y - h / 2),
    w,
    h,
  };
  const [right, below] = [glass.x + w, glass.y + h];
  const enamel = DOOR.z + DOOR.depth / 2 + PROUD_M;
  const point = (column: number, row: number, z: number, aside = 0, up = 0): [number, number, number] => [DOOR.x - DOOR.width / 2 + column / x + aside, DOOR.y + DOOR.height / 2 - row / y + up, z];
  const flat = (cell: Cell, z: number): Laid => ({
    cell,
    corners: [point(cell.x, cell.y, z), point(cell.x + cell.w, cell.y, z), point(cell.x + cell.w, cell.y + cell.h, z), point(cell.x, cell.y + cell.h, z)],
  });
  const front = GLASS_Z + PROUD_M;
  const goes = leaves(keeps);
  return {
    across,
    down,
    glass,
    panes: [
      // Where it comes from the middle it is the glass that is the middle.
      ...(spreads === 'middle' ? [] : [{ x: 0, y: 0, w: across, h: down, comes: [0.34, 1.16], goes, on: on === 'chalk' ? undefined : on, high: 0, over: 0.42 } as const]),
      { ...glass, comes: [0, 0.94], goes, glass: true },
    ],
    runs: [{ x: 0, y: 0, w: across, h: down }],
    geometry: lay(
      [
        flat({ x: 0, y: 0, w: across, h: glass.y }, enamel),
        flat({ x: 0, y: below, w: across, h: down - below }, enamel),
        flat({ x: 0, y: glass.y, w: glass.x, h }, enamel),
        flat({ x: right, y: glass.y, w: across - right, h }, enamel),
        flat(glass, front),
        // And over the edge of the glass, which is a dark line with gaps in it otherwise.
        ...(
          [
            [{ x: glass.x, y: glass.y - 1, w, h: 1 }, 0, PROUD_M, [glass.x, glass.y, enamel], [right, glass.y, enamel], [right, glass.y, front], [glass.x, glass.y, front]],
            [{ x: glass.x - 1, y: glass.y, w: 1, h }, -PROUD_M, 0, [glass.x, glass.y, enamel], [glass.x, glass.y, front], [glass.x, below, front], [glass.x, below, enamel]],
            [{ x: right, y: glass.y, w: 1, h }, PROUD_M, 0, [right, glass.y, front], [right, glass.y, enamel], [right, below, enamel], [right, below, front]],
          ] as const
        ).map(([cell, aside, up, ...corners]): Laid => ({ cell, corners: corners.map(([column, row, z]) => point(column, row, z, aside, up)) })),
      ],
      across,
      down,
    ),
  };
}

/** Where some of it never goes, that is on its sides, and all but the corners of the front are clear by then. */
const leaves = (keeps: number | undefined): readonly [number, number] => [0, keeps === undefined ? 1 : 1.2 * (1 - keeps)];

/** What of it has the lamp in the chamber behind it: the glass, and most of all the middle of that. */
export function createGlow(glass: Cell): THREE.DataTexture {
  const { across, down } = DOOR_RIME;
  const data = new Uint8Array(across * down * 4);
  for (let y = 0; y < glass.h; y++) for (let x = 0; x < glass.w; x++) {
    const out = Math.hypot((x + 0.5) / glass.w - 0.5, ((y + 0.5) / glass.h - 0.5) * 0.8) * 2;
    const at = ((down - 1 - glass.y - y) * across + glass.x + x) * 4;
    data.fill(Math.round(255 * Math.max(0.2, 1 - out * 0.8)), at, at + 3);
    data[at + 3] = 255;
  }
  const glow = sheetTexture(data, across, down);
  glow.colorSpace = THREE.NoColorSpace;
  return glow;
}

/** A little coarser on the cabinet, which nobody stands as near to. */
const CABINET_DOT = 0.008;
/** The front of it round the door, up to the desk and down to the plinth, and a side. */
const FRONT = { x: 0.403, bottom: 0.06, top: 0.79 };
const SIDE = { z: BODY.depth / 2 - 0.004, bottom: 0.092, top: BODY.height - 0.004 };
/** What the door shuts against, which stands out of the front. */
const MOUTH = { x: CHAMBER.width / 2 + 0.038, bottom: CHAMBER.centreY - CHAMBER.height / 2 - 0.038 };

/**
 * And the cabinet's: out from round the door, over the front of it, and on the
 * sides that it gets to here. `early` is a machine with something the matter
 * with its left side, which has it there before anywhere.
 */
export function cabinetRime({ panels = [], on, keeps }: FrostWays, early = false): RimeSheet {
  const dots = (m: number): number => Math.round(m / CABINET_DOT);
  const [w, h] = [dots(FRONT.x * 2), dots(FRONT.top - FRONT.bottom)];
  const [wide, tall] = [dots(SIDE.z * 2), dots(SIDE.top - SIDE.bottom)];
  const sides = (['left', 'right'] as const).filter((side) => panels.includes(side) || (early && side === 'left') || on === 'salt');
  const [across, down] = [w + sides.length * wide, Math.max(h, sides.length > 0 ? tall : 0)];
  const round: Cell = { x: dots(FRONT.x - MOUTH.x), y: 0, w: w - dots(FRONT.x - MOUTH.x) * 2, h: dots(FRONT.top - MOUTH.bottom) };
  const past = round.x + round.w;
  const z = BODY.depth / 2 + PROUD_M;
  const facing = (cell: Cell): Laid => {
    const [x0, x1, y0, y1] = [-FRONT.x + cell.x * CABINET_DOT, -FRONT.x + (cell.x + cell.w) * CABINET_DOT, FRONT.top - cell.y * CABINET_DOT, FRONT.top - (cell.y + cell.h) * CABINET_DOT];
    return { cell, corners: [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] };
  };
  const pieces: Laid[] = [
    facing({ x: 0, y: 0, w: round.x, h: round.h }),
    facing({ x: past, y: 0, w: w - past, h: round.h }),
    facing({ x: 0, y: round.h, w, h: h - round.h }),
  ];
  const panes: Pane[] = [{ x: 0, y: 0, w, h, round, comes: panels.includes('front') ? [0.18, 1.02] : [0.6, 1.3], goes: leaves(keeps), on: on === 'chalk' ? undefined : on, high: (0.3 - FRONT.bottom) / (FRONT.top - FRONT.bottom), over: 0.3 }];
  sides.forEach((side, i) => {
    const cell: Cell = { x: w + i * wide, y: 0, w: wide, h: tall };
    const sign = side === 'left' ? -1 : 1;
    const x = sign * (BODY.width / 2 + PROUD_M);
    // As it is seen from that side, with what is on its left at the left.
    const [l, r] = [sign * SIDE.z, -sign * SIDE.z];
    pieces.push({ cell, corners: [[x, SIDE.top, l], [x, SIDE.top, r], [x, SIDE.bottom, r], [x, SIDE.bottom, l]] });
    panes.push({
      ...cell,
      comes: early && side === 'left' ? [0, 0.7] : panels.includes(side) ? [0.1, 0.98] : [9, 9],
      // The last of it to go, wherever some of it stays.
      goes: [0.5, 1],
      // The salt came up out of the ground. The rest is on the side that the weather and everybody else comes from.
      on: on === 'salt' || side === 'right' ? on : undefined,
      high: (0.3 - SIDE.bottom) / (SIDE.top - SIDE.bottom),
    });
  });
  return { across, down, panes, runs: panes, geometry: lay(pieces, across, down) };
}

/** Pieces of it that let go, and how big one is, in dots of the door's sheet. */
const SCRAPS = 14;
const SCRAP = { w: 20, h: 15, kinds: 3 } as const;
/** How fast it gets faster on its way down, and how long it then lies there. */
const FALLS = 8.4;
const LIES_S = 0.9;
/** Where the ground is, and what lies on it, where nobody has put anything over that. */
const ON_THE_GROUND = 0.018;

interface Scrap {
  /** Where it was: on the door, in the door's own frame, or on the front beside that. And how much of it all has gone when it goes. */
  readonly from: THREE.Vector3;
  readonly swings: boolean;
  readonly when: number;
  readonly kind: number;
  readonly turn: number;
  /** Seconds since it let go: below 0 before, and past everything once it is water. */
  since: number;
  /** Where it let go, in the machine's frame, and which way it was facing. */
  readonly at: THREE.Vector3;
  facing: number;
}

/**
 * What comes off it in one piece where it is warm out, and falls: off the door
 * in the moment that swings away, and off the front for a while after that.
 *
 * Cut out of the door's own sheet with all of it on, so that what falls is what
 * was there.
 */
export class Scraps {
  readonly texture: THREE.DataTexture;
  readonly geometry = new THREE.BufferGeometry();
  private readonly pieces: readonly Scrap[];
  private gone = 1;

  constructor(door: Rime, seed: string, private readonly floor = ON_THE_GROUND) {
    const rng = new Rng(`${seed}-rime-scraps`);
    const { w, h, kinds } = SCRAP;
    door.show(1);
    const data = new Uint8Array(w * kinds * h * 4);
    for (let kind = 0; kind < kinds; kind++) {
      const [x0, y0] = [rng.int(0, door.across - w), rng.int(0, door.down - h)];
      const edge = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)] as const;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = ((y0 + y) * door.across + x0 + x) * 4;
        const to = (y * w * kinds + kind * w + x) * 4;
        for (let i = 0; i < 3; i++) data[to + i] = door.painted[from + i]!;
        // Torn all round.
        const [u, v] = [(x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5];
        const way = Math.atan2(v, u);
        const reach = 0.4 + 0.05 * Math.sin(way * 3 + edge[0]) + 0.05 * Math.sin(way * 5 + edge[1]) + 0.04 * Math.sin(way * 9 + edge[2]);
        data[to + 3] = Math.hypot(u, v * 0.9) < reach ? 255 : 0;
      }
    }
    this.texture = sheetTexture(data, w * kinds, h);
    const enamel = DOOR.z + DOOR.depth / 2 + PROUD_M * 3;
    this.pieces = Array.from({ length: SCRAPS }, (_, i) => {
      const swings = i % 5 < 3;
      const [u, v] = [rng.range(0.1, 0.9), rng.range(0.08, 0.92)];
      const side = i % 2 === 0 ? 1 : -1;
      return {
        from: swings
          ? new THREE.Vector3(DOOR.x + (u - 0.5) * DOOR.width, DOOR.y + (0.5 - v) * DOOR.height, enamel)
          : new THREE.Vector3(side * rng.range(0.34, 0.38), rng.range(0.2, 0.74), BODY.depth / 2 + PROUD_M * 3),
        swings,
        when: swings ? door.goes[Math.floor(v * door.down) * door.across + Math.floor(u * door.across)]! : rng.range(0.1, 0.9),
        kind: i % kinds,
        turn: rng.range(-0.5, 0.5),
        since: Infinity,
        at: new THREE.Vector3(),
        facing: 0,
      };
    });
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SCRAPS * 12), 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(SCRAPS * 12), 3));
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.pieces.flatMap(({ kind }) => [[0, 0], [1, 0], [1, 1], [0, 1]].flatMap(([x, y]) => [(kind + x!) / kinds, y!])), 2));
    this.geometry.setIndex(this.pieces.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner)));
  }

  /** One step of it, with this much of what was on the door gone by now. Says whether any of it is to be seen. */
  step(gone: number, door: THREE.Object3D, dt: number): boolean {
    const was = this.gone;
    this.gone = gone;
    let any = false;
    for (const piece of this.pieces) {
      // Nobody sees it fall who was not there, and it only falls once.
      if (gone < was) piece.since = -1;
      if (gone - was > 0.2 && piece.when <= gone) piece.since = Infinity;
      if (piece.since < 0 && gone >= piece.when && was < piece.when) {
        piece.at.copy(piece.from);
        piece.facing = piece.swings ? door.rotation.y : 0;
        if (piece.swings) {
          door.updateMatrix();
          piece.at.applyMatrix4(door.matrix);
        }
        piece.since = 0;
      } else if (piece.since >= 0) piece.since += dt;
      any = this.place(piece) || any;
    }
    if (any) {
      this.geometry.getAttribute('position').needsUpdate = true;
      this.geometry.getAttribute('normal').needsUpdate = true;
    }
    return any;
  }

  private place(piece: Scrap): boolean {
    const i = this.pieces.indexOf(piece) * 4;
    const [position, normal] = [this.geometry.getAttribute('position') as THREE.BufferAttribute, this.geometry.getAttribute('normal') as THREE.BufferAttribute];
    const { at, since, facing, turn } = piece;
    const lands = Math.sqrt((2 * Math.max(0, at.y - this.floor)) / FALLS);
    const there = since >= 0 && since < lands + LIES_S;
    const falls = Math.min(since, lands);
    // Its top comes away from the door first, and by the time it is down it is flat on its back.
    const tips = there ? (falls / Math.max(lands, 1e-3)) ** 2 * (Math.PI / 2) : 0;
    const [out, side] = [[Math.sin(facing), Math.cos(facing)], [Math.cos(facing), -Math.sin(facing)]] as const;
    const clear = 0.02 + falls * 0.22;
    const y = since >= lands ? this.floor : at.y - (FALLS * falls * falls) / 2;
    const [wide, high] = [(SCRAP.w / DOOR_RIME.across) * DOOR.width * 0.5, (SCRAP.h / DOOR_RIME.down) * DOOR.height * 0.5];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], corner) => {
      // One that is not there is a point.
      const along = there ? a! * wide : 0;
      const up = there ? b! * high : 0;
      const [s, u] = [along * Math.cos(turn) - up * Math.sin(turn), along * Math.sin(turn) + up * Math.cos(turn)];
      const forward = clear + u * Math.sin(tips);
      position.setXYZ(i + corner, at.x + side[0]! * s + out[0]! * forward, Math.max(this.floor, y + u * Math.cos(tips)), at.z + side[1]! * s + out[1]! * forward);
      normal.setXYZ(i + corner, out[0]! * Math.cos(tips), Math.sin(tips), out[1]! * Math.cos(tips));
    });
    return there;
  }
}
