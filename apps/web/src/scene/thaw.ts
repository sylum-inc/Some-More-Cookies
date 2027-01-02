/**
 * The three snowfields on the headwall, and the night the middle one lets go.
 *
 * "A long grinding collapse high on the headwall, that goes on for eleven
 * seconds. Nothing reaches the bowl." Most of the field goes, from its foot up
 * to a line across the top of it. It goes down the one gully under it, and what
 * was in it ends up on the talus in a fan, which is still there every time they
 * come back.
 *
 * All of it is paint on the country out there (`render/skyline.ts`), and is given
 * here by how far round from the tarn a place is, radians, and how high, metres.
 */

import type { Happened, Rgb } from '../render/skyline.js';
import { lumps, speck } from '../render/skyline.js';
import { ROUND_FROM_THE_WATER } from './whence.js';

const clamp = (v: number, least: number, most: number): number => (v < least ? least : v > most ? most : v);
const clamp01 = (v: number): number => clamp(v, 0, 1);
const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/* --- How they lie --------------------------------------------------------- */

interface Field {
  readonly turn: number;
  readonly up: number;
  /** From the middle to either end, radians, and to the top or the foot of it, metres. */
  readonly wide: number;
  readonly deep: number;
}

const MIDDLE: Field = { turn: ROUND_FROM_THE_WATER.middleSnow, up: 306, wide: 0.11, deep: 38 };
const FIELDS: readonly Field[] = [{ turn: -0.52, up: 262, wide: 0.15, deep: 42 }, MIDDLE, { turn: 0.61, up: 232, wide: 0.18, deep: 36 }];

const acrossIt = (field: Field, turn: number): number => (turn - field.turn) / field.wide;
/** They all lie with one end of them up. */
const upIt = (field: Field, turn: number, high: number): number => (high - field.up - 26 * acrossIt(field, turn)) / field.deep;

/** Snow from here on, by `snowOn`. */
export const IS_SNOW = 0.12;

/** How far inside the part of the middle one that goes this is. Under nought it stays. */
const goes = (turn: number, high: number, seed: number): number =>
  1 - ((acrossIt(MIDDLE, turn) + 0.12) / 0.64) ** 2 - ((upIt(MIDDLE, turn, high) + 0.52) / 0.98) ** 2 + 0.5 * (lumps(turn * 90, high * 0.14, seed + 23) - 0.5);

/** How much of one of them there is here, before that night or after it. */
export function snowOn(turn: number, high: number, seed: number, after: boolean): number {
  let white = 0;
  const ragged = 0.55 * (lumps(turn * 60, high * 0.09, seed + 15) - 0.3);
  for (const field of FIELDS) {
    const [across, up] = [acrossIt(field, turn), upIt(field, turn, high)];
    const here = 1 - (across * across + up * up) - ragged;
    if (here > white) white = field === MIDDLE && after && goes(turn, high, seed) > 0 ? 0 : here;
  }
  return white;
}

/* --- Where it goes -------------------------------------------------------- */

/** How high up the gully begins, and where it comes out on the talus, and how far down that it gets, metres. */
const GULLY = { from: 282, to: 94 } as const;
const TOE_M = 17;

/** Which way the gully is at that height, and how far it is from the middle of it to the side. */
const gullyAt = (high: number): number => MIDDLE.turn - 0.014 + 0.007 * Math.sin(high / 29) + 0.004 * Math.sin(high / 11);
const gullyHalf = (high: number): number => 0.019 + 0.046 * ease(150, 285, high);

/** 1 in the middle of the gully, 0 at the side of it and everywhere else. */
function inTheGully(turn: number, high: number, wider = 1): number {
  if (high > GULLY.from + 20 || high < GULLY.to - 8) return 0;
  return ease(1, 0.55, Math.abs(turn - gullyAt(high)) / (gullyHalf(high) * wider));
}

/** How far down the fan that height is, 0 where it comes out and 1 at the foot of it. */
const downTheFan = (high: number): number => (GULLY.to - high) / (GULLY.to - TOE_M);

/** How thick it lies there, 0..1. */
export function fanAt(turn: number, high: number, seed: number): number {
  const down = downTheFan(high);
  if (down < -0.1 || down > 1.3) return 0;
  const half = 0.012 + 0.1 * Math.max(0, down) ** 0.85;
  const off = (turn - gullyAt(GULLY.to)) / half;
  if (off < -1.4 || off > 1.4) return 0;
  // It has run out further in some places than in others, and a few blocks went further than the rest.
  const foot = 0.96 - 0.17 * off * off + 0.2 * (lumps(turn * 44, 3.5, seed + 25) - 0.5);
  const much = clamp01((1 - Math.abs(off) + 0.3 * (lumps(turn * 120, high * 0.13, seed + 26) - 0.5)) * 4) * clamp01((foot - down) * 9 + 0.9 * (lumps(turn * 130, high * 0.3, seed + 36) - 0.5));
  const block = Math.abs(off) < 1.15 && down < foot + 0.14 && speck(Math.floor(turn * 245), Math.floor(high / 2.6), seed + 37) > 0.9 ? 0.7 : 0;
  return Math.max(much, block);
}

const FRESH: Rgb = [0.77, 0.78, 0.8];
const SNOW: Rgb = [0.87, 0.9, 0.94];
const WET: Rgb = [0.24, 0.25, 0.28];

const over = (out: Rgb, ink: Rgb, much: number, light = 1): void => {
  for (let i = 0; i < 3; i++) out[i] = out[i]! + (ink[i]! * light - out[i]!) * much;
};

/** What that leaves of the rock, where there is no snow on it. */
export function leftOn(turn: number, high: number, seed: number, out: Rgb): void {
  // What was under the snow has not been out in the light for a long time.
  if (goes(turn, high, seed) > 0 && snowOn(turn, high, seed, false) > IS_SNOW) return over(out, WET, 0.62, 0.85 + 0.4 * lumps(turn * 210, high * 0.2, seed + 27));
  const swept = inTheGully(turn, high);
  const lies = fanAt(turn, high, seed);
  if (swept <= 0 && lies <= 0) return;
  const block = speck(Math.floor(turn * 245), Math.floor(high / 2.6), seed + 28);
  // Some of the snow stayed in the gully, in the cracks of it.
  if (swept > 0) over(out, lumps(turn * 320, high * 0.1, seed + 29) > 0.6 ? SNOW : FRESH, 0.5 * swept, 0.86 + 0.16 * block);
  if (lies > 0) {
    over(out, FRESH, lies, 0.84 + 0.3 * block);
    // Blocks of snow in it, and of rock, and the dark between them.
    if (lumps(turn * 190, high * 0.16, seed + 24) > 0.62) over(out, SNOW, 0.75 * lies, 0.9 + 0.1 * block);
    else if (block > 0.84) over(out, WET, 0.55 * lies);
  }
}

/* --- And how ------------------------------------------------------------- */

/** How long the last of the dust is about, seconds. The grinding is over long before that. */
export const SETTLED_S = 46;

/** How fast it gathers speed down the wall, metres a second each second, and as fast as it gets. */
const [GATHERS, FASTEST] = [8, 52];
const FULL_S = FASTEST / GATHERS;
const FULL_M = (FASTEST * FULL_S) / 2;
/** How long something takes to come down so many metres. */
const takes = (metres: number): number => (metres <= 0 ? 0 : metres < FULL_M ? Math.sqrt((2 * metres) / GATHERS) : FULL_S + (metres - FULL_M) / FASTEST);

/** When the first of it gets down to there, and when the last of it has gone by. */
const firstBy = (high: number): number => 0.5 + takes(268 - high);
const lastBy = (high: number): number => 4.1 + takes(334 - high);
/** And when there is first anything on the talus. */
const LANDS_S = firstBy(GULLY.to);

/** The cloud it makes where it lands: how high up in the picture the middle of that is, and how far it gets to either side and up, radians. */
const CLOUD = { up: 0.135, wide: 0.2, tall: 0.13 } as const;

/**
 * How that is going, so many seconds into it: of each place, whether it is yet as it
 * will be, and what there is in front of it. `up` is how high in the picture that is,
 * radians. With `still` nothing in it moves but for coming and going.
 */
export function goingOn(seconds: number, seed: number, still: boolean): (turn: number, high: number, up: number, out: Happened) => void {
  const moves = still ? 0 : seconds;
  const since = seconds - LANDS_S;
  const grows = 1 - Math.exp(-Math.max(0, since) / 5);
  const [wide, tall] = [CLOUD.wide * (0.2 + 0.8 * grows), CLOUD.tall * (0.2 + 0.8 * grows)];
  const [middle, above] = [MIDDLE.turn - 0.012 + 0.0011 * clamp(since, 0, 30), CLOUD.up + 0.055 * grows];
  const cloud = since > 0 && seconds < SETTLED_S ? 0.95 * ease(0, 1.8, since) * ease(SETTLED_S, LANDS_S + 5, seconds) ** 1.3 : 0;

  return (turn, high, up, out) => {
    out.much = 0;
    out.light = 0.5;

    /* The field, which breaks from its foot up, and is going as it breaks. */
    const inside = high > 200 && goes(turn, high, seed) > 0;
    const first = firstBy(high);
    if (inside) out.gone = seconds > 5.2 || seconds >= 0.4 + 3.5 * clamp01((upIt(MIDDLE, turn, high) + 1) / 1.5) + 0.8 * lumps(turn * 200, high * 0.3, seed + 30);
    else if (high >= GULLY.to) out.gone = seconds >= first + 0.3;
    /* The fan, behind the cloud that it comes down in. */
    else out.gone = since > 5 || (since > 0.4 && since >= 0.4 + 3.4 * clamp01(downTheFan(high)) + 0.9 * lumps(turn * 60, high * 0.2, seed + 33));

    /* What is on its way down, in lumps, and the dust that it leaves standing in the gully. */
    const last = lastBy(high);
    if (seconds > first - 0.3 && seconds < last + 24) {
      const after = clamp(seconds - first, 0, 14);
      const among = inside ? 1 : inTheGully(turn, high, 1.15 + 0.09 * Math.min(1, after) + 0.05 * after);
      if (among > 0) {
        const going = ease(first - 0.3, first + 0.4, seconds) * ease(last + 0.3, last - 1.1, seconds);
        const falls = going <= 0 ? 0 : 0.95 * going * ease(0.05, 0.5, among) * (still ? 0.55 : ease(0.36, 0.6, lumps(turn * 190, (high + 40 * moves) / 14, seed + 31)));
        const stays = ease(last + 24, last - 2, seconds);
        const dust = 0.62 * ease(first, first + 1.6, seconds) * stays * stays * among * (0.35 + 0.85 * lumps(turn * 46 - moves * 0.16, high / 30 - moves * 0.14, seed + 32));
        out.much = Math.max(dust, falls);
        out.light = falls > dust ? 0.95 - 0.35 * ease(260, 110, high) : 0.42;
      }
    }

    if (cloud <= out.much) return;
    const [x, y] = [(turn - middle) / wide, (up - above) / tall];
    const far = x * x + y * y;
    if (far > 2.2) return;
    const billows = lumps(turn * 42 - moves * 0.1, up * 62 - moves * 0.22, seed + 34) * 0.65 + lumps(turn * 110 - moves * 0.16, up * 150 - moves * 0.4, seed + 35) * 0.35;
    const thick = cloud * ease(1.02, 0.35, Math.sqrt(far) + 0.85 * (billows - 0.5));
    if (thick <= out.much) return;
    out.much = thick;
    out.light = 0.3 + 0.45 * billows;
  };
}
