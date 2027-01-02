/**
 * The camp radio, as it stands on the log.
 *
 * It was a plain box with a grid stuck on it, a needle that hung in front of a
 * lit card, and an aerial that was a row of dots from anywhere at all. And most
 * of it was inside the log: what there was to see of it was two fingers of its
 * top.
 *
 * One box with its face painted on, like the machine beside it: a speaker, a
 * scale with a lamp behind it, a key for each band and a knob at each end. The
 * scale and the keys and the big knob are painted again when they have moved,
 * which is a few hundred texels, so that all of it is one thing to draw. It is
 * the same set as the one that comes up along the bottom of the picture when
 * there is a hand on it (`ui/radioFace.ts`), and goes by the same marks.
 *
 * It stands on its feet with its front to +Z, and the ground is at nothing.
 */

import * as THREE from 'three';
import { Rng, placeOnDial, type RadioBand } from '@somemore/sim';
import { LOUDEST, TURNS, marksOn, type SetNow } from './radioDial.js';
import { fillCell, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { Solid, type Cell, type Point } from './tubes.js';

/** Metres, and how high its feet are, which take up what a log is round. */
export const SET = { wide: 0.25, high: 0.1275, deep: 0.065, feet: 0.014 } as const;

const SHEET = 128;
/** Two and a half millimetres to a texel. */
const FRONT: Cell = { x: 0, y: 0, w: 100, h: 51 };
const END: Cell = { x: 100, y: 0, w: 26, h: 51 };
const TOP: Cell = { x: 0, y: 51, w: 100, h: 26 };
const BACK: Cell = { x: 0, y: 77, w: 100, h: 51 };
const KNOB: Cell = { x: 100, y: 51, w: 20, h: 20 };
const MILLED: Cell = { x: 100, y: 71, w: 24, h: 5 };
const VOLUME: Cell = { x: 100, y: 77, w: 12, h: 12 };
const METAL: Cell = { x: 113, y: 77, w: 8, h: 8 };
const RUBBER: Cell = { x: 113, y: 86, w: 8, h: 8 };

/** On the front, in texels from its top left. The glass, and the middle and the size of each knob. */
const GLASS: Cell = { x: 40, y: 7, w: 54, h: 17 };
const SPEAKER: Cell = { x: 5, y: 6, w: 30, h: 39 };
const KEYS = { x: 40, y: 32, w: 5, h: 10, apart: 8 } as const;
const TUNING = { x: 82, y: 37, r: 9 } as const;
const LOUD = { x: 13, y: 37, r: 5 } as const;

/** Where a texel of its front is on the set itself. */
const onFront = (x: number, y: number, out = 0): Point => [
  (x / FRONT.w - 0.5) * SET.wide,
  SET.feet + (1 - y / FRONT.h) * SET.high,
  SET.deep / 2 + out,
];

export function createSetGeometry(): THREE.BufferGeometry {
  const built = new Solid(SHEET);
  const { wide, high, deep, feet } = SET;
  built.slab({ at: [0, feet + high / 2, 0], size: [wide, high, deep], top: TOP, side: FRONT, end: END, back: BACK });
  for (const aside of [-1, 1]) built.slab({ at: [aside * (wide / 2 - 0.022), feet / 2, 0], size: [0.026, feet, deep - 0.012], top: RUBBER, lies: true });
  for (const [{ x, y, r }, cell, out] of [[TUNING, KNOB, 0.013], [LOUD, VOLUME, 0.009]] as const) knob(built, onFront(x, y), (r / FRONT.w) * wide, out, cell);
  // The aerial, folded down along the top.
  const [y, z, thick] = [feet + high + 0.0035, deep / 2 - 0.011, 0.0035];
  const ring = (at: number, k: number): { at: Point; wide: number; deep: number } => ({ at: [at, y, z], wide: thick * k, deep: thick * k });
  built.tube({ rings: [ring(-wide * 0.45, 1.1), ring(0, 1), ring(wide * 0.38, 0.8)], back: [0, 1, 0], sides: 4, cell: METAL, closed: true, closedAtStart: true });
  return built.finish(0.4);
}

/** A round one that stands out of the front of it, with its own picture on the end. */
function knob(built: Solid, at: Point, radius: number, out: number, cell: Cell, sides = 12): void {
  const ring = (z: number): { at: Point; wide: number; deep: number } => ({ at: [at[0], at[1], at[2] + z], wide: radius, deep: radius });
  built.tube({ rings: [ring(-0.002), ring(out)], back: [0, 1, 0], sides, cell: MILLED });
  const corner = (k: number): Point => {
    const angle = (k / sides) * Math.PI * 2;
    return [Math.sin(angle) * radius, Math.cos(angle) * radius, 0];
  };
  const uv = ([x, y]: Point): Point => built.uv(cell.x + cell.w * (0.5 + (x / radius) * 0.48), cell.y + cell.h * (0.5 - (y / radius) * 0.48));
  const middle: Point = [at[0], at[1], at[2] + out];
  for (let k = 0; k < sides; k++) {
    const [a, b] = [corner(k), corner(k + 1)];
    const put = ([x, y]: Point): Point => [middle[0] + x, middle[1] + y, middle[2]];
    built.triangle(put(a), put(b), middle, uv(a), uv(b), uv([0, 0, 0]), at);
  }
}

/* What it is painted with ---------------------------------------------------- */

const CASE: Ink = [42, 43, 42];
const CASE_LIT: Ink = [102, 100, 92];
const CASE_DARK: Ink = [20, 20, 20];
const SLAT: Ink = [98, 95, 86];
const SLOT: Ink = [40, 39, 37];
const CHROME: Ink = [204, 200, 188];
const STEEL: Ink = [150, 147, 138];
const SHADE: Ink = [84, 80, 72];
const CREAM: Ink = [226, 215, 188];
const PRESSED: Ink = [150, 142, 124];
const PRINT: Ink = [46, 40, 33];
const STAMP: Ink = [150, 58, 40];
const EMBER: Ink = [226, 84, 30];
const RUBBED: Ink = [24, 23, 22];

/** What does not move: the case with its scuffs, the speaker and the rim of the glass. */
function paintStill(put: Put, seed: number): void {
  const rng = new Rng(seed).split('what the set has been through');
  const mottle = (by: number) => (): number => 1 - by / 2 + rng.next() * by;
  const box = (cell: Cell): void => {
    const { w, h } = cell;
    fillCell(put, cell, (x, y) => (y === 0 || x === 0 ? CASE_LIT : y === h - 1 || x === w - 1 ? CASE_DARK : mix(CASE, CASE_DARK, (y / h) * 0.35)), mottle(0.14));
    // Worn to the metal along its edges, here and there.
    for (let i = 0; i < 9; i++) {
      const [along, long] = [rng.int(1, w - 6), rng.int(1, 4)];
      for (let k = 0; k < long; k++) put(cell.x + along + k, cell.y + (rng.chance(0.7) ? 0 : h - 2), STEEL);
    }
  };
  [FRONT, END, TOP, BACK].forEach(box);
  // The speaker behind its slats. Holes the size of a texel were a plaid from two steps off.
  const { w, h } = SPEAKER;
  fillCell(put, SPEAKER, (x, y) => (x === 0 || y === 0 ? CASE_DARK : x === w - 1 || y === h - 1 ? SHADE : y % 5 < 2 ? SLOT : y % 5 === 2 ? STEEL : SLAT), mottle(0.1));
  for (const { x, y, r } of [TUNING, LOUD]) {
    for (let dy = -r - 2; dy <= r + 2; dy++) for (let dx = -r - 2; dx <= r + 2; dx++) if (Math.hypot(dx, dy) <= r + 1.6) put(x + dx, y + dy, CASE_DARK);
  }
  const rim = { x: GLASS.x - 2, y: GLASS.y - 2, w: GLASS.w + 4, h: GLASS.h + 4 };
  fillCell(put, rim, (x, y) => (y < 2 ? CHROME : x < 2 ? STEEL : y >= rim.h - 2 ? SHADE : STEEL));
  // Two screws in the back of it, and the lid over where the batteries go.
  fillCell(put, { x: BACK.x + 30, y: BACK.y + 22, w: 40, h: 20 }, (x, y) => (x === 0 || y === 0 ? CASE_DARK : x === 39 || y === 19 ? CASE_LIT : CASE), mottle(0.1));
  for (const x of [8, 91]) fillCell(put, { x: BACK.x + x, y: BACK.y + 6, w: 2, h: 2 }, () => STEEL);
  // Where the aerial lies there is a shadow under it.
  fillCell(put, { x: TOP.x + 4, y: TOP.y + 19, w: 84, h: 4 }, () => CASE_DARK);
  fillCell(put, METAL, (_x, y) => (y < 3 ? CHROME : y < 6 ? STEEL : SHADE), mottle(0.08));
  fillCell(put, RUBBER, () => RUBBED, mottle(0.2));
  fillCell(put, MILLED, (x, y) => (y === 0 ? CHROME : x % 2 === 0 ? STEEL : SHADE));
}

/** The light in the metal stands still while it is turned: it is the mark that goes round. */
function paintKnob(put: Put, cell: Cell, half: number, mark: 'line' | 'dimple'): void {
  const r = cell.w / 2 - 0.5;
  const [sin, cos] = [Math.sin(half * Math.PI), Math.cos(half * Math.PI)];
  fillCell(put, cell, (x, y) => {
    const [dx, dy] = [x - r, y - r];
    const far = Math.hypot(dx, dy) / r;
    // How far along the mark, and how far to the side of it.
    const [along, aside] = [(dx * sin - dy * cos) / r, (dx * cos + dy * sin) / r];
    if (mark === 'line' ? along > 0.15 && along < 0.88 && Math.abs(aside) < 0.17 : Math.hypot(along - 0.52, aside) < 0.24) return PRINT;
    if (far > 0.82) return dx + dy < 0 ? CHROME : SHADE;
    const sheen = 0.5 + 0.5 * Math.cos(2 * (Math.atan2(dy, dx) + Math.PI * 0.75));
    return mix(mix(STEEL, SHADE, 0.35), CHROME, sheen);
  });
}

/** Its keys from left to right, as they are in the picture of it. */
const BANDS: readonly ('off' | RadioBand)[] = ['off', 'fm', 'am', 'shortwave'];
/** How far the lamp lights up the glass to either side of the needle: with nobody there, and with somebody as clear as can be. In texels. */
const LAMP = { least: 2.5, opens: 9 } as const;
/** What the lamp is like through the paint on the glass, where it is and round about the needle. */
const LAMPLIGHT: Ink = [255, 186, 92];
const BRIGHT: Ink = [255, 226, 168];

/** Everything that is painted again when it has changed, as paint and as light. */
function paintNow(put: Put, light: Put, { on, band, plan, stations, dial, clarity, volume }: SetNow): void {
  const place = placeOnDial(plan, dial);
  const needle = Math.min(GLASS.w - 2, Math.floor(place * (GLASS.w - 1)));
  const open = LAMP.least + LAMP.opens * clarity;
  const { lines, seams, stations: marked } = marksOn(plan, GLASS.w, stations);
  const print = new Map<number, 'long' | 'short'>();
  for (const { x, long } of lines) if (long || !print.has(x)) print.set(x, long ? 'long' : 'short');
  const line = 10;
  for (let y = 0; y < GLASS.h; y++) {
    for (let x = 0; x < GLASS.w; x++) {
      const low = y / GLASS.h;
      let ink: Ink = on ? mix(CREAM, LAMPLIGHT, low * 0.4) : mix(CREAM, SHADE, 0.35 + low * 0.25);
      let much = on ? 0.5 + low * 0.25 : 0;
      if (on) much += Math.max(0, 1 - Math.abs(x + 0.5 - (needle + 1)) / open) * 0.5;
      const mark = print.get(x);
      const isNumber = y >= 1 && y <= 4 && [-1, 0, 1].some((by) => print.get(x + by) === 'long') && !(y === 2 && mark === 'long');
      if (y === line || isNumber || (mark !== undefined && y < line && y >= (mark === 'long' ? 6 : 8))) [ink, much] = [PRINT, much * 0.12];
      if (y > line + 1 && y < line + 4 && marked.some((at) => x === at || x === at + 1)) [ink, much] = [STAMP, much * 0.3];
      if (seams.includes(x)) [ink, much] = [PRINT, 0];
      if (x === needle || x === needle + 1) [ink, much] = [on ? EMBER : STAMP, on ? 0.34 : 0];
      put(GLASS.x + x, GLASS.y + y, ink);
      const lit = x === needle || x === needle + 1 ? EMBER : mix(LAMPLIGHT, BRIGHT, Math.min(1, Math.max(0, much * 2 - 1)));
      light(GLASS.x + x, GLASS.y + y, lit, much);
    }
  }
  const pressed = on ? band : 'off';
  const has = new Set(stations.map((station) => station.band));
  let next = 0;
  for (const of of BANDS) {
    if (of !== 'off' && !has.has(of)) continue;
    const isIn = of === pressed;
    fillCell(put, { x: KEYS.x + next * KEYS.apart, y: KEYS.y, w: KEYS.w, h: KEYS.h }, (_x, y) => (isIn ? (y < 3 ? CASE_DARK : PRESSED) : y > KEYS.h - 3 ? STEEL : CREAM));
    next++;
  }
  paintKnob(put, KNOB, place * TURNS * 2, 'dimple');
  paintKnob(put, VOLUME, LOUDEST * (2 * volume - 1), 'line');
}

/** How strong the lamp is. It is behind painted glass, in a picture that has a fire in it. */
export const LAMP_IS = 2.1;

/** The two sheets of one set, and what was on them last. */
export class SetPaint {
  readonly map: THREE.DataTexture;
  readonly glow: THREE.DataTexture;
  private readonly paint: Uint8Array;
  private readonly light: Uint8Array;
  private shown = '';

  constructor(seed: number) {
    this.paint = paintSheet(SHEET, (put) => paintStill(put, seed));
    this.light = paintSheet(SHEET, () => undefined);
    this.map = sheetTexture(this.paint, SHEET);
    this.glow = sheetTexture(this.light, SHEET);
  }

  /** Whether there was anything to be painted again. */
  show(now: SetNow): boolean {
    const place = placeOnDial(now.plan, now.dial);
    const key = [now.on, now.band, Math.floor(place * (GLASS.w - 1)), Math.round(place * TURNS * 32), now.on ? Math.round(now.clarity * 9) : 0, Math.round(now.volume * 24)].join();
    if (key === this.shown) return false;
    this.shown = key;
    paintNow(putOn(this.paint), putOn(this.light), now);
    this.map.needsUpdate = true;
    this.glow.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.map.dispose();
    this.glow.dispose();
  }
}

/** One texel at a time on a sheet that has been painted before. */
const putOn =
  (data: Uint8Array): Put =>
  (x, y, [r, g, b], k = 1) => {
    const at = ((SHEET - 1 - y) * SHEET + x) * 4;
    data[at] = Math.max(0, Math.min(255, Math.round(r * k)));
    data[at + 1] = Math.max(0, Math.min(255, Math.round(g * k)));
    data[at + 2] = Math.max(0, Math.min(255, Math.round(b * k)));
  };
