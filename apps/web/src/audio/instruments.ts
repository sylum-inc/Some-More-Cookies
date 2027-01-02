/**
 * What makes each of them sound like what it is.
 *
 * One note of an instrument, or one of whatever else there is to be heard on the
 * radio, sample by sample: a string that is struck or plucked, so many people on
 * one note, a needle in a groove. `players.ts` says which notes there are of each
 * and how they are played.
 */

import { after, fillBubbles, fillPinkNoise, normalizeInPlace, turnOf } from './noise.js';
import type { Rng } from './rng.js';

/** Fills in one note, as high as `hz` where it is a note. */
export type Makes = (out: Float32Array, rate: number, rng: Rng, hz: number) => void;

const TAU = Math.PI * 2;
/** Strings and bars: each part of it at its own height, loudness and length (seconds to a third of it), one after another on top of what is there. */
function rings(out: Float32Array, rate: number, parts: readonly (readonly [hz: number, loud: number, lasts: number])[]): void {
  for (const [hz, loud, lasts] of parts) {
    if (hz > rate * 0.45) continue;
    const less = Math.exp(-1 / (lasts * rate));
    const [c, s] = [Math.cos((TAU * hz) / rate) * less, Math.sin((TAU * hz) / rate) * less];
    let [x, y] = [0, loud];
    // Up to where there is nothing of it left that anybody would miss: most of what rings high is over long before the note is.
    const over = Math.min(out.length, Math.ceil(lasts * rate * Math.log(Math.max(1, Math.abs(loud) * 1e5))));
    for (let i = 0; i < over; i += 1) {
      out[i] = (out[i] ?? 0) + x;
      const next = x * c + y * s;
      y = y * c - x * s;
      x = next;
    }
  }
}

/** Noise between two heights, as loud as `loud` says at each moment. */
function rushes(out: Float32Array, rate: number, rng: Rng, lowHz: number, highHz: number, loud: (t: number) => number): void {
  const [up, down] = [1 - Math.exp((-TAU * highHz) / rate), 1 - Math.exp((-TAU * lowHz) / rate)];
  let [a, b, low] = [0, 0, 0];
  for (let i = 0; i < out.length; i += 1) {
    a += up * (rng.next() * 2 - 1 - a);
    b += up * (a - b);
    low += down * (b - low);
    out[i] = (out[i] ?? 0) + (b - low) * loud(i / rate);
  }
}

/** The first and the last of it are nothing, whatever it was in the middle of. */
function eases(out: Float32Array, rate: number, inS: number, outS: number): void {
  const [a, b] = [Math.max(1, Math.round(inS * rate)), Math.max(1, Math.round(outS * rate))];
  for (let i = 0; i < a && i < out.length; i += 1) out[i] = (out[i] ?? 0) * (0.5 - 0.5 * Math.cos((Math.PI * i) / a));
  for (let i = 0; i < b && i < out.length; i += 1) out[out.length - 1 - i] = (out[out.length - 1 - i] ?? 0) * (0.5 - 0.5 * Math.cos((Math.PI * i) / b));
}

/** Round without a join: as the end goes, what came before the beginning comes. */
function goesRound(out: Float32Array, rate: number, seconds: number): void {
  const join = Math.round(seconds * rate);
  for (let i = 0; i < join; i += 1) {
    const k = i / join;
    const last = out.length - join + i;
    out[last] = (out[last] ?? 0) * Math.sqrt(1 - k) + (out[i] ?? 0) * Math.sqrt(k);
  }
  out.copyWithin(0, join);
}

/**
 * A piano with the felt well worn in. The strings of it are stiff, so what
 * sounds over each note is a little sharp of where it ought to be; there are two
 * to a note, and they are not quite agreed; and each goes quickly at first and
 * then takes its time.
 */
export const aPiano = (seconds: number): Makes => (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  // The lower it is, the more there is in it.
  for (let n = 1; n <= Math.min(16, Math.max(11, 1600 / hz)); n += 1) {
    const at = n * hz * Math.sqrt(1 + 0.00035 * n * n);
    const loud = (Math.abs(Math.sin(Math.PI * n * 0.13)) / n ** 0.9) * Math.exp(-at / 2300);
    const lasts = (2.3 * Math.sqrt(262 / hz)) / (1 + 0.2 * (n - 1));
    parts.push([at - 0.2 * n, loud, lasts * 0.38], [at + 0.23 * n, loud * 0.6, lasts * 1.4]);
  }
  rings(out, rate, parts);
  // The hammer, and the wood that it is all in.
  rushes(out, rate, rng, 90, 900, (t) => 0.5 * Math.exp(-t / 0.012));
  eases(out, rate, 0.003, seconds * 0.3);
};

export const aBass: Makes = (out, rate, rng, hz) => {
  const loud = [1, 0.95, 0.7, 0.5, 0.36, 0.26, 0.17, 0.12, 0.07];
  rings(out, rate, loud.map((much, i) => [(i + 1) * hz * (1 + 0.0002 * i * i), much, 0.62 / (1 + 0.3 * i)] as const));
  rushes(out, rate, rng, 200, 1300, (t) => 0.5 * Math.exp(-t / 0.009));
  eases(out, rate, 0.006, 0.4);
};

export const aString: Makes = (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 14; n += 1) parts.push([n * hz * (1 + 0.00006 * n * n), Math.abs(Math.sin((Math.PI * n) / 4.6)) / n ** 0.8, 0.42 / (1 + 0.09 * n)]);
  rings(out, rate, parts);
  rushes(out, rate, rng, 700, 4200, (t) => 0.9 * Math.exp(-t / 0.006));
  eases(out, rate, 0.002, 0.2);
};

/** A tooth of a comb: what it is, and over that hardly anything that belongs to it, which is gone at once. */
export const aTine: Makes = (out, rate, rng, hz) => {
  rings(out, rate, [[hz, 1, 0.75], [hz * 1.003, 0.35, 1.1], [hz * 2.02, 0.16, 0.2], [hz * 2.76, 0.12, 0.09], [hz * 5.4, 0.2, 0.035]]);
  rushes(out, rate, rng, 1500, 6000, (t) => 0.7 * Math.exp(-t / 0.0025));
  eases(out, rate, 0.0015, 0.7);
};

/**
 * So many of them on one note, and no two quite on it, each with a shake in it
 * of their own. A second of that goes round with no join: everything in it
 * comes out even in a second.
 */
const aSection = (off: readonly number[], shake: { readonly hz: number; readonly cents: number }, over: (hz: number, n: number) => number): Makes => (out, rate, _rng, hz) => {
  const loud: number[] = [];
  for (let n = 1; n * hz < 5200; n += 1) loud.push(over(n * hz, n));
  const turn = turnOf((radians) => loud.reduce((sum, much, i) => sum + much * Math.sin((i + 1) * radians + i * i * 0.7), 0));
  // Where the pitch goes up and down by so many cents, where it has got to does by this much of a turn.
  const sways = (hz * (2 ** (shake.cents / 1200) - 1)) / (TAU * shake.hz);
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    let sum = 0;
    off.forEach((away, who) => {
      sum += after((hz + away) * t + sways * Math.sin(TAU * (shake.hz * t + who / 3)) + who * 0.31, turn);
    });
    out[i] = sum / off.length;
  }
};

/** How much of a note comes out at some height, of something with its own hollows in it. */
const hollow = (hz: number, at: number, wide: number): number => Math.exp(-(((hz - at) / wide) ** 2));

export const reeds = aSection([0, 1, -1], { hz: 5, cents: 9 }, (hz, n) => (n ** -0.8 * (0.5 + hollow(hz, 620, 260) + 0.6 * hollow(hz, 1350, 380))) / (1 + (hz / 2300) ** 3));
export const clarinet = aSection([0], { hz: 5, cents: 8 }, (hz, n) => ((n % 2 ? 1 : 0.1) * n ** -0.7) / (1 + (hz / 1900) ** 3));
export const mute = aSection([0, 1], { hz: 6, cents: 7 }, (hz, n) => (0.16 + hollow(hz, 1250, 420) + 0.55 * hollow(hz, 2300, 500)) * n ** -0.15);

/** How often a record goes round, seconds, and how many times there are of it here before it is the same again. */
const TURN_S = 60 / 78;
export const GROOVE_S = TURN_S * 4;
const TURNS = 4;

/** Dust, and one scratch right across it that comes round with every turn. */
export const aGroove: Makes = (out, rate, rng) => {
  const ticks = (at: number, loud: number, lasts: number): void => {
    const from = Math.round(at * rate);
    for (let i = 0; i < lasts * 6 * rate; i += 1) {
      const k = (from + i) % out.length;
      out[k] = (out[k] ?? 0) + loud * Math.exp(-i / (lasts * rate)) * (rng.next() * 2 - 1);
    }
  };
  rushes(out, rate, rng, 500, 5200, (t) => 0.34 * (1 + 0.35 * Math.sin((TAU * t) / TURN_S)));
  goesRound(out, rate, 0.2);
  for (let n = 0; n < 150; n += 1) ticks(rng.range(0, TURNS * TURN_S), 0.25 * rng.next() ** 5 + 0.03, 0.0004);
  for (let n = 0; n < TURNS; n += 1) {
    ticks((n + 0.32) * TURN_S, rng.range(0.75, 1), 0.0011);
    ticks((n + 0.35) * TURN_S, rng.range(0.25, 0.4), 0.0007);
  }
};

/** What is on every wire in that country, and what it does to a small loudspeaker: fifty, and more of what goes into it three and five times. */
export const aHum: Makes = (out, rate) => {
  const over = [1, 0.5, 0.85, 0.3, 0.75, 0.2, 0.5, 0.1, 0.26, 0.05, 0.12];
  const turn = turnOf((radians) => over.reduce((sum, much, i) => sum + much * Math.sin((i + 1) * radians + i * 1.9), 0));
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    out[i] = after(50 * t, turn) * (1 + 0.07 * Math.sin(TAU * 0.5 * t) + 0.04 * Math.sin(TAU * 1.75 * t));
  }
};

/** Nobody in it, or nobody who is saying anything. There is a size to it. */
export const aRoom: Makes = (out, rate, rng) => {
  fillPinkNoise(out, rng);
  let [a, b] = [0, 0];
  const k = 1 - Math.exp((-TAU * 620) / rate);
  for (let i = 0; i < out.length; i += 1) {
    a += k * ((out[i] ?? 0) - a);
    b += k * (a - b);
    out[i] = b;
  }
  goesRound(out, rate, 0.4);
};

export const aCreek: Makes = (out, rate, rng) => {
  fillBubbles(out, rng, rate, { aSecond: 90, lowHz: 380, highHz: 1900 });
  const water = normalizeInPlace(new Float32Array(out), 0.8);
  out.fill(0);
  aRoom(out, rate, rng, 1);
  normalizeInPlace(out, 0.5);
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) + (water[i] ?? 0);
};

/** A chair goes back on boards: it catches and lets go, and each time the whole of it jumps. */
export const aChair: Makes = (out, rate, rng) => {
  const one = new Float32Array(Math.round(0.09 * rate));
  rings(one, rate, [[172, 1, 0.022], [305, 0.8, 0.016], [512, 0.6, 0.012], [840, 0.34, 0.008], [1330, 0.16, 0.005]]);
  let t = 0.02;
  while (t < 0.84) {
    const along = t / 0.84;
    const loud = Math.sin(Math.PI * Math.min(1, along * 1.25 + 0.12)) ** 0.6 * rng.range(0.6, 1);
    const from = Math.round(t * rate);
    for (let i = 0; i < one.length && from + i < out.length; i += 1) out[from + i] = (out[from + i] ?? 0) + loud * (one[i] ?? 0);
    t += rng.range(0.75, 1.25) / (19 + 30 * along);
  }
  eases(out, rate, 0.01, 0.08);
};

/** Wood and wire, round and round on a drum with the snares off it. */
export const aSwish: Makes = (out, rate, rng) => rushes(out, rate, rng, 1500, 5200, (t) => Math.sin(Math.PI * Math.min(1, t / 0.44)) ** 2);
export const aTap: Makes = (out, rate, rng) => {
  rings(out, rate, [[188, 0.5, 0.04], [331, 0.25, 0.028]]);
  rushes(out, rate, rng, 900, 6000, (t) => 2.4 * Math.exp(-t / 0.026));
  eases(out, rate, 0.002, 0.03);
};
/** Two small cymbals shut with a foot. */
export const aHat: Makes = (out, rate, rng) => {
  rushes(out, rate, rng, 4200, 7800, (t) => Math.exp(-t / 0.017));
  eases(out, rate, 0.001, 0.03);
};
export const aCymbal: Makes = (out, rate, rng) => {
  rushes(out, rate, rng, 2400, 7600, (t) => Math.exp(-t / 0.4));
  eases(out, rate, 0.002, 0.3);
};

/* ------------------------------------------------------- struck and plucked */

/** A tooth of steel, and the bar over it that it sets going: it is round, and at the very beginning it is a small bell. */
export const anElectricPiano: Makes = (out, rate, rng, hz) => {
  rings(out, rate, [[hz, 1, 1.5], [hz * 1.0015, 0.3, 2], [hz * 2, 0.3, 0.7], [hz * 3.01, 0.1, 0.45], [hz * 4.03, 0.05, 0.25], [hz * 7.1, 0.15, 0.06], [hz * 14.3, 0.04, 0.02]]);
  rushes(out, rate, rng, 120, 1200, (t) => 0.3 * Math.exp(-t / 0.008));
  // It goes up and down a little, by itself, for as long as it is switched on.
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) * (1 - 0.14 * (0.5 - 0.5 * Math.cos((TAU * 4.6 * i) / rate)));
  eases(out, rate, 0.003, 0.9);
};

/** Steel strings over a box, and a thumb or a nail. */
export const aGuitar: Makes = (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 13; n += 1) {
    const at = n * hz * (1 + 0.00007 * n * n);
    const loud = (Math.abs(Math.sin(Math.PI * n * 0.19)) / n ** 0.95) * (1 + 0.7 * hollow(at, 210, 90) + 0.3 * hollow(at, 2600, 900));
    const lasts = (1.25 * Math.sqrt(196 / hz)) / (1 + 0.3 * (n - 1));
    parts.push([at, loud, lasts], [at * 1.0009, loud * 0.4, lasts * 1.5]);
  }
  rings(out, rate, parts);
  rings(out, rate, [[104, 0.2, 0.05], [212, 0.16, 0.035]]);
  rushes(out, rate, rng, 900, 4600, (t) => 0.5 * Math.exp(-t / 0.0045));
  eases(out, rate, 0.002, 0.8);
};

/** One with a magnet under it, through an amplifier that goes up and down, and a spring that says it again. */
export const aTwang: Makes = (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 16; n += 1) parts.push([n * hz * (1 + 0.0001 * n * n), (Math.abs(Math.sin(Math.PI * n * 0.13)) / n ** 0.75) * Math.exp(-(n * hz) / 3600), (1.7 * Math.sqrt(147 / hz)) / (1 + 0.13 * (n - 1))]);
  rings(out, rate, parts);
  rushes(out, rate, rng, 900, 3800, (t) => 0.5 * Math.exp(-t / 0.005));
  for (const [late, much] of [[0.037, 0.3], [0.061, 0.24], [0.109, 0.2]] as const) {
    const by = Math.round(late * rate);
    for (let i = out.length - 1; i >= by; i -= 1) out[i] = (out[i] ?? 0) + much * (out[i - by] ?? 0);
  }
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) * (0.66 + 0.34 * Math.cos((TAU * 5.4 * i) / rate));
  eases(out, rate, 0.002, 0.9);
};

/** One at the far end of a hall with a hard floor: what there is of it is mostly the hall. */
export const aDrowned: Makes = (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 7; n += 1) {
    const loud = Math.abs(Math.sin(Math.PI * n * 0.21)) / n ** 1.05;
    parts.push([n * hz, loud * 0.9, 0.5 / (1 + 0.2 * n)]);
    // It comes up out of the floor as the string goes.
    const lasts = 2.1 / (1 + 0.13 * (n - 1));
    for (const off of [rng.range(-0.003, -0.001), rng.range(0.001, 0.003)]) parts.push([n * hz * (1 + off), loud * 0.8, lasts], [n * hz * (1 + off), -loud * 0.8, 0.16]);
  }
  rings(out, rate, parts);
  rushes(out, rate, rng, 300, 2600, (t) => 0.05 * (Math.exp(-t / 1.2) - Math.exp(-t / 0.05)));
  eases(out, rate, 0.004, 1.6);
};

/** A bar of hard wood, and a hard stick. */
export const aWoodenBar: Makes = (out, rate, rng, hz) => {
  rings(out, rate, [[hz, 1, 0.13], [hz * 3, 0.4, 0.045], [hz * 6.2, 0.16, 0.016]]);
  rushes(out, rate, rng, 1800, 7000, (t) => 0.8 * Math.exp(-t / 0.002));
  eases(out, rate, 0.0012, 0.2);
};

/* ------------------------------------------------------ for as long as held */

/** What an organ has over each note, for as long as somebody is on it. It goes up and down because the thing that it comes out of goes round. */
const pipes = (loud: readonly (readonly [times: number, much: number])[], turns: { readonly hz: number; readonly cents: number; readonly much: number }, off: readonly number[] = [0]): Makes => (out, rate, _rng, hz) => {
  const sways = (hz * (2 ** (turns.cents / 1200) - 1)) / (TAU * Math.max(1, turns.hz));
  // All of the pipes at once, over two turns of the note: one of them is an octave under it.
  const both = turnOf((radians) => loud.reduce((sum, [times, much]) => sum + much * Math.sin(2 * times * radians + times), 0));
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    const round = TAU * turns.hz * t;
    let sum = 0;
    for (const away of off) sum += after(((hz + away) * t + sways * Math.sin(round)) / 2, both);
    out[i] = (sum / off.length) * (1 - turns.much * (0.5 - 0.5 * Math.cos(round)));
  }
};
export const anOrgan = pipes([[0.5, 0.7], [1, 1], [1.5, 0.55], [2, 0.5], [3, 0.22], [4, 0.2], [6, 0.06], [8, 0.08]], { hz: 6, cents: 9, much: 0.28 });
/** And one in a church, or a hall, which stays where it is. Two pipes to a note do not quite agree. */
export const aPipeOrgan = pipes([[1, 1], [2, 0.55], [3, 0.26], [4, 0.3], [5, 0.08], [6, 0.1], [8, 0.1]], { hz: 0, cents: 0, much: 0 }, [0, 1]);

/** As many as come on a Sunday, on one note, near enough. */
export const aCongregation = aSection([0, 1, -2, 2, -1, 3], { hz: 5, cents: 24 }, (hz, n) => (n ** -0.9 * (0.16 + hollow(hz, 620, 190) + 0.55 * hollow(hz, 1040, 230) + 0.16 * hollow(hz, 2650, 450))));
/** And a few who do it for a living, at the top of their voices, for four seconds. */
export const theSingers = aSection([0, 1, -1], { hz: 6, cents: 16 }, (hz, n) => (n ** -0.7 * (0.16 + hollow(hz, 780, 240) + 0.8 * hollow(hz, 1250, 280) + 0.4 * hollow(hz, 2900, 500))));

export const someStrings = aSection([0, 1, -1, 2], { hz: 5, cents: 13 }, (hz, n) => (n ** -0.9 * (0.5 + 0.6 * hollow(hz, 480, 200) + 0.5 * hollow(hz, 1100, 400))) / (1 + (hz / 2800) ** 2));
export const aFiddle = aSection([0], { hz: 6, cents: 15 }, (hz, n) => n ** -0.8 * (0.3 + 0.8 * hollow(hz, 470, 130) + hollow(hz, 1150, 350) + 0.7 * hollow(hz, 2700, 700)));
export const aSaxophone = aSection([0], { hz: 5, cents: 17 }, (hz, n) => n ** -0.6 * (0.3 + hollow(hz, 500, 190) + 0.75 * hollow(hz, 1180, 330) + 0.3 * hollow(hz, 2350, 450)));
export const aFlute = aSection([0], { hz: 5, cents: 10 }, (_hz, n) => [1, 0.4, 0.14, 0.05][n - 1] ?? 0);
/** A string with a bar of steel lying on it, and a foot on the pedal so that nobody hears it being struck. */
export const aSteel = aSection([0], { hz: 5, cents: 13 }, (hz, n) => (Math.abs(Math.sin(Math.PI * n * 0.23)) * n ** -0.9) / (1 + (hz / 2600) ** 2));
export const trumpets = aSection([0, 1], { hz: 6, cents: 6 }, (hz, n) => n ** -0.3 * (hz < 1400 ? 1 : (1400 / hz) ** 1.9));
export const trombones = aSection([0, 1], { hz: 5, cents: 5 }, (hz, n) => n ** -0.4 * (hz < 620 ? 1 : (620 / hz) ** 1.6));
export const aTuba = aSection([0], { hz: 4, cents: 3 }, (hz, n) => n ** -0.3 * (hz < 300 ? 1 : (300 / hz) ** 1.7));

/* ------------------------------------------------------------------- beaten */

/** A foot on a pedal, and a good deal of felt. What of it a small loudspeaker plays is the second half of it. */
export const aKick: Makes = (out, rate, rng) => {
  let along = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    along += (52 + 120 * Math.exp(-t / 0.022)) / rate;
    out[i] = Math.sin(TAU * along) * Math.exp(-t / 0.085);
  }
  rings(out, rate, [[176, 0.3, 0.03]]);
  rushes(out, rate, rng, 300, 2400, (t) => 0.7 * Math.exp(-t / 0.004));
  eases(out, rate, 0.002, 0.05);
};
export const aSnare: Makes = (out, rate, rng) => {
  rings(out, rate, [[192, 0.6, 0.05], [334, 0.36, 0.035]]);
  rushes(out, rate, rng, 1300, 7200, (t) => 1.5 * Math.exp(-t / 0.075));
  eases(out, rate, 0.0015, 0.06);
};

/* --------------------------------------------------------- and not by anybody */

/** One height, and nothing over it. A second of that comes out even. */
export const aTone: Makes = (out, rate, _rng, hz) => {
  for (let i = 0; i < out.length; i += 1) out[i] = Math.sin((TAU * Math.round(hz) * i) / rate);
};
/** Something large and electrical that is not well. */
export const aBuzz: Makes = (out, rate) => {
  const turn = turnOf((radians) => Array.from({ length: 30 }, (_, n) => Math.sin((n + 1) * radians + n * n * 0.4) * (0.35 + hollow((n + 1) * 84, 1050, 420)) * (n + 1) ** -0.25).reduce((sum, one) => sum + one, 0));
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    out[i] = after(84 * t, turn) * (1 + 0.3 * Math.sin(TAU * 21 * t));
  }
};
/** Five thousandths of a second of a thousand hertz, which is what a second is. */
export const aTick: Makes = (out, rate) => {
  for (let i = 0; i < 0.006 * rate; i += 1) out[i] = Math.sin((TAU * 1000 * i) / rate);
  eases(out, rate, 0.0004, 0.001);
};
/** And one that is a good deal slower about it, and made of brass. */
export const aSlowTick: Makes = (out, rate, rng) => {
  rings(out, rate, [[930, 0.7, 0.012], [2140, 1, 0.006], [3480, 0.6, 0.004], [412, 0.5, 0.02]]);
  rushes(out, rate, rng, 1500, 6500, (t) => 0.8 * Math.exp(-t / 0.0015));
  eases(out, rate, 0.0008, 0.03);
};
/** Once. It would be a motor, if it were not for the other half of it. */
export const aBeat: Makes = (out, rate, rng) => {
  // The lowest of it is for whoever has a set that plays it; the others get the next three.
  rings(out, rate, [[61, 0.8, 0.05], [122, 0.8, 0.05], [183, 1, 0.042], [247, 0.8, 0.032], [318, 0.4, 0.02]]);
  rushes(out, rate, rng, 160, 620, (t) => 1.1 * Math.exp(-t / 0.028));
  eases(out, rate, 0.006, 0.08);
};
/**
 * Lightning on the other side of the world. It has come all the way along a line
 * of the earth's own magnet and back down again, and the high part of it gets
 * here first.
 */
export const aWhistler: Makes = (out, rate, rng) => {
  const whole = out.length / rate;
  // How high it is and how loud, at so long since it began.
  const high = (t: number): number => Math.min(5600, (48 / (t + 0.62)) ** 2);
  for (const [late, much] of [[0, 1], [0.05, 0.5], [0.11, 0.3]] as const) {
    const loud = (t: number): number => much * Math.sin(Math.PI * Math.min(1, t / (whole - late))) ** 0.7 * (0.5 + 0.5 * Math.min(1, 1600 / high(t)));
    let along = rng.next();
    let shakes = 0;
    let [hz, much0] = [high(0), 0];
    // Neither changes by much in a hundredth of a second, and a straight line between two of them will do.
    const few = Math.round(rate * 0.004);
    for (let from = Math.round(late * rate); from < out.length; from += few) {
      const t = (from + few) / rate - late;
      const [hz1, much1] = [high(t), loud(t)];
      for (let k = 0; k < few && from + k < out.length; k += 1) {
        shakes += 0.02 * ((rng.next() * 2 - 1) * 400 - shakes);
        along += (hz + ((hz1 - hz) * k) / few + shakes) / rate;
        out[from + k] = (out[from + k] ?? 0) + (much0 + ((much1 - much0) * k) / few) * Math.sin(TAU * along);
      }
      [hz, much0] = [hz1, much1];
    }
  }
  eases(out, rate, 0.05, 0.3);
};
/** And what small ones there are, all at once, when it is about to get light over there. */
export const aChirp: Makes = (out, rate) => {
  let along = 0;
  const whole = out.length / rate;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate / whole;
    along += (1300 + 1500 * t * t) / rate;
    out[i] = Math.sin(TAU * along) * Math.sin(Math.PI * t) ** 2;
  }
};

/** Brown ribbon going past a piece of iron, with nothing on it. */
export const aTape: Makes = (out, rate, rng) => {
  rushes(out, rate, rng, 900, 7600, () => 1);
  rushes(out, rate, rng, 60, 500, () => 0.5);
  goesRound(out, rate, 0.3);
};
/** The same with a set at either end of it, and a good deal between the two. */
export const aLine: Makes = (out, rate, rng) => {
  rushes(out, rate, rng, 600, 3200, (t) => 1 + 0.25 * Math.sin(TAU * 11 * t) * Math.sin(TAU * 1.5 * t));
  goesRound(out, rate, 0.1);
};
/** A thumb on a button, or off it. */
export const aClick: Makes = (out, rate, rng) => {
  rings(out, rate, [[620, 0.8, 0.003], [1900, 0.6, 0.0016]]);
  rushes(out, rate, rng, 500, 5000, (t) => 2 * Math.exp(-t / 0.0016));
  eases(out, rate, 0.0008, 0.012);
};
