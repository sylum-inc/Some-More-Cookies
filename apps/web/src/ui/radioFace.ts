/**
 * The face of the camp radio, as somebody has it in front of them.
 *
 * A dark case with the aerial folded down along the top of it, a speaker, a lit
 * scale with a red needle, a knob for how loud and a big one for where, and a
 * key for each band there is. Nothing on it is a sentence, and the only words
 * are what is printed on a radio. What is coming in is said by the campsite, in
 * the one line it has for things that are heard.
 *
 * How well it comes in is to be seen as well as heard: the light behind the
 * scale opens out round the needle. That is the whole of the meter.
 *
 * Drawn a dot at a time in the inks of every other page. `layOutSet` says where
 * everything goes, for the drawing and for what there is to press.
 */

import { hashToUnit, placeOnDial, type RadioBand } from '@somemore/sim';
import { measureText } from '../render/bitmapFont.js';
import { LOUDEST, TURNS, marksOn, type SetNow } from '../render/radioDial.js';
import { bayer4x4 } from './pixel/dither.js';
import type { PanelInk } from './pixel/palette.js';
import { bottom, drawText, fillRect, frameRect, hLine, pixel, rect, right, vLine, type PanelSurface, type Rect } from './pixel/surface.js';

export interface Knob {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export type SetKey = 'off' | RadioBand;

export interface SetLayout {
  readonly width: number;
  readonly height: number;
  /** The scale, without its frame. */
  readonly glass: Rect;
  readonly keys: readonly { readonly of: SetKey; readonly at: Rect }[];
  readonly volume: Knob;
  readonly tuning: Knob;
  readonly speaker: Rect | null;
  /** What the knobs are for, where somebody has asked for everything to have its name on. */
  readonly named: boolean;
}

/** From the outside of the case to what is in it, and what the aerial takes of the top. */
const EDGE = 6;
const AERIAL = 3;
const GLASS = 32;
/** The least a key can be and still have OFF on it. */
const KEY = { wide: 21, tall: 13 } as const;
const NAME = 11;

/** What is round about it on the page, CSS pixels, and what the end of a finger needs. */
export const MARGIN = 12;
const FINGER_PX = 44;
/** It is along the bottom of a picture, and no more of it than this much of that. */
const AT_MOST = 0.42;

/**
 * How large it is on a page, and where it all goes on that.
 *
 * A dot of it is a dot of everybody's letters, a whole number of pixels, and
 * larger for whoever has asked for larger ones. But not so large that there is
 * no room for it across, or none for the campsite over it: a telephone held
 * sideways is a picture with very little height to spare.
 */
export function fitSet(wide: number, tall: number, textScale: number, byFinger: boolean, bands: readonly RadioBand[], named = false): { readonly px: number; readonly at: SetLayout } {
  const wanted = Math.max(2, Math.round(Math.min(wide, tall) / 360), Math.ceil(1.6 * textScale));
  for (let px = Math.max(1, Math.min(wanted, Math.floor((wide - 2 * MARGIN) / 116))); ; px--) {
    const at = layOutSet(Math.floor((wide - 2 * MARGIN) / px), Math.floor(tall / px), byFinger ? Math.ceil(FINGER_PX / px) : 0, bands, named);
    if (px <= 2 || (at.height * px + 2 * MARGIN) / tall <= AT_MOST) return { px, at };
  }
}

/** Where it all goes, in dots, in the room there is. `finger` is what the end of one takes up. */
export function layOutSet(wide: number, tall: number, finger: number, bands: readonly RadioBand[], named = false): SetLayout {
  const of: SetKey[] = ['off', ...bands];
  const top = AERIAL + EDGE;
  const key = { wide: Math.max(KEY.wide, finger), tall: Math.max(KEY.tall, finger) };
  const name = named ? NAME : 0;

  // A telephone on its side is as good as nothing high: all of it in one row.
  const row = of.length * (key.wide + 1) - 1;
  if (tall < 216 && wide >= 176 + row) {
    const width = Math.min(wide, 250 + row);
    const height = top + Math.max(GLASS + 4, key.tall, 30 + name) + EDGE;
    const middle = Math.round((top + height - EDGE) / 2);
    // With a name under it, it goes up by as much as that, and not out of the top.
    const r = named ? Math.min(18, Math.floor((height - NAME - 5 - AERIAL - 4) / 2)) : Math.min(18, Math.floor((height - top) / 2));
    const knobs = named ? height - NAME - 5 - r : middle;
    const keysAt = width - EDGE - 2 * r - 6 - row;
    return {
      width,
      height,
      glass: rect(EDGE + 36, middle - GLASS / 2, keysAt - 6 - (EDGE + 36), GLASS),
      keys: of.map((each, i) => ({ of: each, at: rect(keysAt + i * (key.wide + 1), middle - Math.floor(key.tall / 2), key.wide, key.tall) })),
      volume: { x: EDGE + 15, y: knobs, r: 13 },
      tuning: { x: width - EDGE - r - 1, y: knobs, r },
      speaker: null,
      named,
    };
  }

  // A page with room to either side: the speaker and how loud to the left of it, and the big knob to the right.
  if (wide >= 216) {
    const width = Math.min(wide, 264);
    const height = top + 1 + GLASS + 6 + key.tall + 1 + EDGE;
    const glass = rect(EDGE + 44, top + 2, width - 2 * EDGE - 44 - 46, GLASS);
    const r = Math.min(19, Math.floor((height - top - EDGE - name) / 2));
    const each = Math.min(34, Math.floor((glass.width + 4 + 1) / of.length) - 1);
    const from = glass.x + Math.floor((glass.width - (each + 1) * of.length + 1) / 2);
    return {
      width,
      height,
      glass,
      keys: of.map((one, i) => ({ of: one, at: rect(from + i * (each + 1), bottom(glass) + 6, each, key.tall) })),
      volume: { x: EDGE + 20, y: height - EDGE - 14 - name, r: 12 },
      tuning: { x: width - EDGE - 21, y: Math.round((top + height - EDGE - name) / 2), r },
      speaker: rect(EDGE + 1, top + 1, 38, height - top - EDGE - 2),
      named,
    };
  }

  // And held upright: the scale the whole width of it, and a knob under each thumb with the keys between them.
  const width = Math.min(wide, 196);
  const glass = rect(EDGE + 2, top + 2, width - 2 * EDGE - 4, GLASS);
  const across = of.length > 2 ? 2 : 1;
  const down = Math.ceil(of.length / across);
  const each = Math.max(key.wide, Math.min(28, Math.floor((glass.width - 72) / across)));
  const block = across * (each + 1) - 1;
  const high = Math.max(down * (key.tall + 1) - 1, 30 + name);
  const height = bottom(glass) + 6 + high + EDGE;
  const column = Math.floor((width - 2 * EDGE - block) / 2);
  // Two dots of dark all round it, and it is as wide as that with the one in the middle.
  const r = Math.min(21, Math.floor((high - name) / 2), Math.floor((column - 5) / 2));
  const [left, under] = [EDGE + column, bottom(glass) + 6 + Math.floor((high - down * (key.tall + 1) + 1) / 2)];
  // An odd one out is the one that is not a band, along the top.
  const odd = of.length % across;
  return {
    width,
    height,
    glass,
    keys: of.map((one, i) => {
      const place = i < odd || odd === 0 ? i : i + across - odd;
      const alone = odd > 0 && i === 0;
      return { of: one, at: rect(left + (place % across) * (each + 1), under + Math.floor(place / across) * (key.tall + 1), alone ? block : each, key.tall) };
    }),
    volume: { x: EDGE + Math.floor(column / 2), y: bottom(glass) + 6 + Math.floor((high - name) / 2), r },
    tuning: { x: width - EDGE - Math.floor(column / 2) - 1, y: bottom(glass) + 6 + Math.floor((high - name) / 2), r },
    speaker: null,
    named,
  };
}

/* -------------------------------------------------------------------------- */
/* What does not move                                                         */
/* -------------------------------------------------------------------------- */

/** What is on the keys. */
export const LETTERS: Readonly<Record<SetKey, string>> = { off: 'OFF', fm: 'FM', am: 'AM', shortwave: 'SW' };

/** The case, the speaker, the frame of the glass, and what the knobs sit in. */
export function drawCase(surface: PanelSurface, at: SetLayout, seed: number): void {
  const { width, height, glass, speaker, volume, tuning } = at;
  const body = rect(0, AERIAL, width, height - AERIAL);
  fillRect(surface, body, 'ink');
  frameRect(surface, body, 'night');
  // Pressed steel, and the light is from the upper left.
  hLine(surface, 2, AERIAL + 1, width - 4, 'inkSoft');
  vLine(surface, 1, AERIAL + 2, height - AERIAL - 4, 'inkSoft');
  hLine(surface, 2, height - 2, width - 4, 'night');
  vLine(surface, width - 2, AERIAL + 2, height - AERIAL - 4, 'night');
  // Where it has been knocked about, which is along its edges, and not the same on any two of them.
  for (let i = 0; i < 26; i++) {
    const [along, which, long] = [hashToUnit(seed, i), hashToUnit(seed, i + 100), 1 + Math.floor(hashToUnit(seed, i + 200) * 3)];
    const x = 3 + Math.floor(along * (width - 8));
    if (which < 0.45) hLine(surface, x, AERIAL + 1, long, 'paperShade');
    else if (which < 0.8) hLine(surface, x, height - 3, long, 'inkSoft');
    else pixel(surface, x, AERIAL + 3 + Math.floor(hashToUnit(seed, i + 300) * (height - AERIAL - 8)), 'inkSoft');
  }
  drawAerial(surface, width);

  if (speaker) {
    // Slats, as on the one on the log, with the light on the top edge of each.
    fillRect(surface, speaker, 'night');
    for (let y = speaker.y + 1; y + 2 < bottom(speaker); y += 4) {
      hLine(surface, speaker.x + 1, y, speaker.width - 2, 'paperShade');
      surface.fill(speaker.x + 1, y + 1, speaker.width - 2, 2, 'inkSoft');
    }
    // And a plate for the knob that is on it, with its marks round it.
    disc(surface, volume.x, volume.y, volume.r + 6, () => 'ink');
  }

  // A rim of bright metal round the glass.
  const rim = rect(glass.x - 2, glass.y - 2, glass.width + 4, glass.height + 4);
  frameRect(surface, rim, 'paperShade');
  hLine(surface, rim.x, rim.y, rim.width, 'paperLit');
  vLine(surface, rim.x, rim.y, rim.height, 'paperEdge');
  frameRect(surface, rect(glass.x - 1, glass.y - 1, glass.width + 2, glass.height + 2), 'night');

  for (const { x, y, r } of [volume, tuning]) disc(surface, x, y, r + 2, () => 'night');
  // How far round the one goes.
  for (let i = 0; i <= 8; i++) {
    const [dx, dy] = turned(LOUDEST * (i / 4 - 1), volume.r + 4);
    pixel(surface, Math.round(volume.x + dx), Math.round(volume.y + dy), i === 0 || i === 8 ? 'paperLit' : 'paperShade');
  }
  if (at.named) {
    // One line of them, under the lower of the two.
    const line = Math.max(volume.y + volume.r, tuning.y + tuning.r) + 4;
    const beside = Math.min(glass.y + glass.height < line ? width : glass.x, ...at.keys.map((key) => key.at.x)) - 2;
    for (const [{ x }, name] of [[volume, 'volume'], [tuning, 'tuning']] as const) {
      const wide = measureText(name, { proportional: true }).width;
      const from = Math.max(3, Math.min(Math.round(x - wide / 2), (x < beside ? beside : width - 3) - wide));
      surface.fill(from - 2, line - 1, wide + 4, 11, 'ink');
      drawText(surface, from, line, name, 'paper', { proportional: true });
    }
  }
}

/** Folded down along the top, each length of it thinner than the one that it goes into. */
function drawAerial(surface: PanelSurface, width: number): void {
  const [from, to] = [14, width - 22];
  const lengths = 4;
  for (let i = 0; i < lengths; i++) {
    const [a, b] = [from + ((to - from) * i) / lengths, from + ((to - from) * (i + 1)) / lengths].map(Math.round) as [number, number];
    hLine(surface, a, 1, b - a, i < 2 ? 'paper' : 'paperEdge');
    if (i < 2) hLine(surface, a, 2, b - a, 'inkSoft');
    pixel(surface, b - 1, 1, 'inkSoft');
  }
  surface.fill(to, 0, 3, 3, 'paperEdge');
  pixel(surface, to, 0, 'paperLit');
  surface.fill(from - 5, 0, 6, 4, 'paperShade');
  hLine(surface, from - 5, 0, 6, 'paperLit');
  pixel(surface, from - 3, 2, 'ink');
}

/* -------------------------------------------------------------------------- */
/* What does                                                                  */
/* -------------------------------------------------------------------------- */

/** What is round about the needle when nobody is there, and how much more of it there is when somebody is, in dots to either side. */
const LIGHT = { least: 4, opens: 24 } as const;

/** What it comes down to, in whole dots and in steps of a knob that can be seen. */
function seenOf({ on, plan, dial, clarity, volume }: SetNow, { glass }: SetLayout): { needle: number; open: number; tuned: number; loud: number } {
  const place = placeOnDial(plan, dial);
  return {
    needle: Math.min(glass.width - 1, Math.floor(place * glass.width)),
    open: on ? LIGHT.least + Math.round(LIGHT.opens * clarity) : 0,
    tuned: Math.round(place * TURNS * 90) / 45,
    loud: LOUDEST * (Math.round(volume * 40) / 20 - 1),
  };
}

/** The same twice running is the same picture. */
export const asDrawn = (now: SetNow, at: SetLayout): string => [now.on, now.band, ...Object.values(seenOf(now, at))].join();

export function drawNow(surface: PanelSurface, at: SetLayout, now: SetNow): void {
  const { needle, open, tuned, loud } = seenOf(now, at);
  drawGlass(surface, at.glass, now, needle, open);
  const pressed: SetKey = now.on ? now.band : 'off';
  for (const { of, at: where } of at.keys) drawKey(surface, where, LETTERS[of], of === pressed);
  drawKnob(surface, at.volume, loud, 'line');
  drawKnob(surface, at.tuning, tuned, 'dimple');
}

function drawGlass(surface: PanelSurface, glass: Rect, { on, plan, stations }: SetNow, along: number, open: number): void {
  const needle = glass.x + along;
  for (let y = glass.y; y < bottom(glass); y++) {
    const low = (y - glass.y) / glass.height;
    for (let x = glass.x; x < right(glass); x++) {
      const step = bayer4x4(x, y);
      let ink: PanelInk = 'ink';
      if (on) {
        // One small bulb along the bottom of it, and the paint is cream.
        ink = low * 0.55 - 0.22 > step ? 'amber' : 'paperEdge';
        if (1.5 - (1.5 * Math.abs(x - needle)) / open > step) ink = 'paperLit';
      } else if (0.3 - low * 0.5 > step) ink = 'inkSoft';
      pixel(surface, x, y, ink);
    }
  }
  const [print, faint]: [PanelInk, PanelInk] = on ? ['ink', 'inkSoft'] : ['paperEdge', 'paperShade'];
  const { numbers, lines, seams, stations: marked } = marksOn(plan, glass.width, stations);
  const line = glass.y + 21;
  hLine(surface, glass.x, line, glass.width, faint);
  for (const { text, x } of numbers) drawText(surface, glass.x + x, glass.y + 3, text, print, { proportional: true });
  for (const { x, long } of lines) vLine(surface, glass.x + x, line - (long ? 8 : 4), long ? 8 : 4, long ? print : faint);
  for (const x of marked) {
    surface.fill(glass.x + x - 1, line + 3, 3, 1, 'stamp');
    surface.fill(glass.x + x, line + 2, 1, 3, 'stamp');
  }
  for (const x of seams) surface.fill(glass.x + x - 1, glass.y, 2, glass.height, on ? 'inkSoft' : 'night');
  surface.fill(needle - 1, glass.y, 3, glass.height, on ? 'stamp' : 'night');
  vLine(surface, needle, glass.y, glass.height, on ? 'ember' : 'stamp');
}

/** A cream one that goes in and stays in, until another of them is pressed. */
function drawKey(surface: PanelSurface, at: Rect, letters: string, isIn: boolean): void {
  fillRect(surface, at, 'night');
  const cap = isIn ? rect(at.x + 1, at.y + 3, at.width - 2, at.height - 4) : rect(at.x + 1, at.y, at.width - 2, at.height - 3);
  fillRect(surface, cap, isIn ? 'paperShade' : 'paper');
  hLine(surface, cap.x, cap.y, cap.width, isIn ? 'inkSoft' : 'paperLit');
  vLine(surface, cap.x, cap.y, cap.height, isIn ? 'inkSoft' : 'paperLit');
  // Its front, which is in the case when it is in.
  if (!isIn) surface.fill(cap.x, bottom(cap), cap.width, 2, 'paperShade');
  vLine(surface, right(cap) - 1, cap.y, cap.height, isIn ? 'paperShade' : 'paperEdge');
  const wide = measureText(letters, { proportional: true }).width;
  drawText(surface, Math.round(cap.x + (cap.width - wide) / 2), cap.y + Math.floor((cap.height - 7) / 2), letters, 'ink', { proportional: true });
}

/** Round the clock from straight up, in half turns, and so far out. */
function turned(half: number, far: number): [number, number] {
  return [Math.sin(half * Math.PI) * far, -Math.cos(half * Math.PI) * far];
}

function disc(surface: PanelSurface, cx: number, cy: number, r: number, ink: (dx: number, dy: number, far: number) => PanelInk): void {
  for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
    for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      const far = Math.hypot(dx, dy);
      if (far <= r + 0.3) pixel(surface, cx + dx, cy + dy, ink(dx, dy, far));
    }
  }
}

const METAL: readonly PanelInk[] = ['inkSoft', 'paperShade', 'paperEdge', 'paper', 'paperLit'];

/**
 * Spun aluminium, with a milled edge.
 *
 * The light on it stands still while it is turned, as it does on a real one. It
 * is the edge that goes round, and the mark.
 */
function drawKnob(surface: PanelSurface, { x, y, r }: Knob, half: number, mark: 'line' | 'dimple'): void {
  const teeth = Math.round(r * 1.3);
  const edge = r > 15 ? 4 : 3;
  disc(surface, x, y, r, (dx, dy, far) => {
    const round = Math.atan2(dy, dx);
    const step = bayer4x4(x + dx, y + dy);
    if (far > r - edge) {
      const tooth = (((round / Math.PI - half) * teeth) / 2) % 1;
      const isOut = (tooth + 1) % 1 < 0.5;
      // Lit from the upper left, and the far side of it is in its own shadow.
      const light = -(dx + dy) / (r * Math.SQRT2);
      return isOut ? (light > 0.1 ? 'paperEdge' : 'inkSoft') : light > 0.5 ? 'inkSoft' : 'ink';
    }
    if (far > r - edge - 1) return 'ink';
    const sheen = 0.5 + 0.5 * Math.cos(2 * (round + Math.PI * 0.75));
    const tone = 0.9 + sheen * 2.6 + (-(dx + dy) / r) * 0.35;
    return METAL[Math.max(0, Math.min(METAL.length - 1, Math.floor(tone + step)))]!;
  });
  const inner = r - edge - 2;
  if (mark === 'line') {
    for (let far = inner * 0.25; far <= inner; far += 0.5) {
      const [dx, dy] = turned(half, far);
      surface.fill(Math.round(x + dx - 0.5), Math.round(y + dy - 0.5), 2, 2, 'ink');
    }
    return;
  }
  const [dx, dy] = turned(half, inner * 0.58);
  const [hx, hy] = [Math.round(x + dx), Math.round(y + dy)];
  disc(surface, hx, hy, 3, (px, py) => (px + py > 1 ? 'paperLit' : px + py < -2 ? 'ink' : 'inkSoft'));
}
