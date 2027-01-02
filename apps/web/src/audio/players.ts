/**
 * Everybody who plays on the radio.
 *
 * Of each of them there is one note, or two or three, worked out here sample by
 * sample the first time anybody has that station on, and then it is played higher
 * and lower. That is what a sampler does, without anything having been recorded
 * (ADR-0002): what a piano string does is written down below, and so is what the
 * needle does in a groove that goes round seventy-eight times a minute.
 *
 * A note is two nodes this way and not twenty, and a trio can play all night.
 */

import type { NoiseBank } from './buffers.js';
import { after, fillBubbles, fillPinkNoise, normalizeInPlace, turnOf } from './noise.js';
import type { Rng } from './rng.js';
import { FOUR_WORDS, ITS_NAME, lastsToSay, say, type Saying } from './saying.js';

/** One note of somebody's: what it is, how much of it there is, and how it goes. */
interface Taken {
  readonly hz: number;
  readonly seconds: number;
  readonly make: (out: Float32Array, rate: number, rng: Rng, hz: number) => void;
}

export interface Player {
  readonly notes: readonly Taken[];
  /** It goes on for as long as it is held, and the piece of it that there is goes round. */
  readonly holds?: true;
  /** How long it takes to come in and, let go of, to go, seconds. */
  readonly swells: number;
  readonly dies: number;
  /** How much of it there is next to the others, 0..1. */
  readonly loud: number;
}

const TAU = Math.PI * 2;
/** All that a small loudspeaker would make of it anyway. */
const RATE = 16000;

/** Strings and bars: each part of it at its own height, loudness and length (seconds to a third of it), one after another on top of what is there. */
function rings(out: Float32Array, rate: number, parts: readonly (readonly [hz: number, loud: number, lasts: number])[]): void {
  for (const [hz, loud, lasts] of parts) {
    if (hz > rate * 0.45) continue;
    const less = Math.exp(-1 / (lasts * rate));
    const [c, s] = [Math.cos((TAU * hz) / rate) * less, Math.sin((TAU * hz) / rate) * less];
    let [x, y] = [0, loud];
    for (let i = 0; i < out.length; i += 1) {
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

/**
 * A piano with the felt well worn in. The strings of it are stiff, so what
 * sounds over each note is a little sharp of where it ought to be; there are two
 * to a note, and they are not quite agreed; and each goes quickly at first and
 * then takes its time.
 */
const aPiano = (seconds: number): Taken['make'] => (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 11; n += 1) {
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

const aBass: Taken['make'] = (out, rate, rng, hz) => {
  const loud = [1, 0.95, 0.7, 0.5, 0.36, 0.26, 0.17, 0.12, 0.07];
  rings(out, rate, loud.map((much, i) => [(i + 1) * hz * (1 + 0.0002 * i * i), much, 0.62 / (1 + 0.3 * i)] as const));
  rushes(out, rate, rng, 200, 1300, (t) => 0.5 * Math.exp(-t / 0.009));
  eases(out, rate, 0.006, 0.4);
};

const aString: Taken['make'] = (out, rate, rng, hz) => {
  const parts: [number, number, number][] = [];
  for (let n = 1; n <= 14; n += 1) parts.push([n * hz * (1 + 0.00006 * n * n), Math.abs(Math.sin((Math.PI * n) / 4.6)) / n ** 0.8, 0.42 / (1 + 0.09 * n)]);
  rings(out, rate, parts);
  rushes(out, rate, rng, 700, 4200, (t) => 0.9 * Math.exp(-t / 0.006));
  eases(out, rate, 0.002, 0.2);
};

/** A tooth of a comb: what it is, and over that hardly anything that belongs to it, which is gone at once. */
const aTine: Taken['make'] = (out, rate, rng, hz) => {
  rings(out, rate, [[hz, 1, 0.75], [hz * 1.003, 0.35, 1.1], [hz * 2.02, 0.16, 0.2], [hz * 2.76, 0.12, 0.09], [hz * 5.4, 0.2, 0.035]]);
  rushes(out, rate, rng, 1500, 6000, (t) => 0.7 * Math.exp(-t / 0.0025));
  eases(out, rate, 0.0015, 0.7);
};

/**
 * So many of them on one note, and no two quite on it, each with a shake in it
 * of their own. A second of that goes round with no join: everything in it
 * comes out even in a second.
 */
const aSection = (off: readonly number[], shake: { readonly hz: number; readonly cents: number }, over: (hz: number, n: number) => number): Taken['make'] => (out, rate, _rng, hz) => {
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

const reeds = aSection([0, 1, -1], { hz: 5, cents: 9 }, (hz, n) => (n ** -0.8 * (0.5 + hollow(hz, 620, 260) + 0.6 * hollow(hz, 1350, 380))) / (1 + (hz / 2300) ** 3));
const clarinet = aSection([0], { hz: 5, cents: 8 }, (hz, n) => ((n % 2 ? 1 : 0.1) * n ** -0.7) / (1 + (hz / 1900) ** 3));
const mute = aSection([0, 1], { hz: 6, cents: 7 }, (hz, n) => (0.16 + hollow(hz, 1250, 420) + 0.55 * hollow(hz, 2300, 500)) * n ** -0.15);

/** How often a record goes round, seconds, and how many times there are of it here before it is the same again. */
const TURN_S = 60 / 78;
const TURNS = 4;

/** Dust, and one scratch right across it that comes round with every turn. */
const aGroove: Taken['make'] = (out, rate, rng) => {
  const ticks = (at: number, loud: number, lasts: number): void => {
    const from = Math.round(at * rate);
    for (let i = 0; i < lasts * 6 * rate; i += 1) {
      const k = (from + i) % out.length;
      out[k] = (out[k] ?? 0) + loud * Math.exp(-i / (lasts * rate)) * (rng.next() * 2 - 1);
    }
  };
  rushes(out, rate, rng, 500, 5200, (t) => 0.34 * (1 + 0.35 * Math.sin((TAU * t) / TURN_S)));
  // Round without a join: as the end goes, what came before the beginning comes.
  const join = Math.round(0.2 * rate);
  for (let i = 0; i < join; i += 1) {
    const k = i / join;
    const last = out.length - join + i;
    out[last] = (out[last] ?? 0) * Math.sqrt(1 - k) + (out[i] ?? 0) * Math.sqrt(k);
  }
  out.copyWithin(0, join);
  for (let n = 0; n < 150; n += 1) ticks(rng.range(0, TURNS * TURN_S), 0.25 * rng.next() ** 5 + 0.03, 0.0004);
  for (let n = 0; n < TURNS; n += 1) {
    ticks((n + 0.32) * TURN_S, rng.range(0.75, 1), 0.0011);
    ticks((n + 0.35) * TURN_S, rng.range(0.25, 0.4), 0.0007);
  }
};

/** What is on every wire in that country, and what it does to a small loudspeaker: fifty, and more of what goes into it three and five times. */
const aHum: Taken['make'] = (out, rate) => {
  const over = [1, 0.5, 0.85, 0.3, 0.75, 0.2, 0.5, 0.1, 0.26, 0.05, 0.12];
  const turn = turnOf((radians) => over.reduce((sum, much, i) => sum + much * Math.sin((i + 1) * radians + i * 1.9), 0));
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    out[i] = after(50 * t, turn) * (1 + 0.07 * Math.sin(TAU * 0.5 * t) + 0.04 * Math.sin(TAU * 1.75 * t));
  }
};

/** Nobody in it, or nobody who is saying anything. There is a size to it. */
const aRoom: Taken['make'] = (out, rate, rng) => {
  fillPinkNoise(out, rng);
  let [a, b] = [0, 0];
  const k = 1 - Math.exp((-TAU * 620) / rate);
  for (let i = 0; i < out.length; i += 1) {
    a += k * ((out[i] ?? 0) - a);
    b += k * (a - b);
    out[i] = b;
  }
  const join = Math.round(0.4 * rate);
  for (let i = 0; i < join; i += 1) {
    const t = i / join;
    const last = out.length - join + i;
    out[last] = (out[last] ?? 0) * Math.sqrt(1 - t) + (out[i] ?? 0) * Math.sqrt(t);
  }
  out.copyWithin(0, join);
};

const aCreek: Taken['make'] = (out, rate, rng) => {
  fillBubbles(out, rng, rate, { aSecond: 90, lowHz: 380, highHz: 1900 });
  const water = normalizeInPlace(new Float32Array(out), 0.8);
  out.fill(0);
  aRoom(out, rate, rng, 1);
  normalizeInPlace(out, 0.5);
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) + (water[i] ?? 0);
};

/** A chair goes back on boards: it catches and lets go, and each time the whole of it jumps. */
const aChair: Taken['make'] = (out, rate, rng) => {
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
const aSwish: Taken['make'] = (out, rate, rng) => rushes(out, rate, rng, 1500, 5200, (t) => Math.sin(Math.PI * Math.min(1, t / 0.44)) ** 2);
const aTap: Taken['make'] = (out, rate, rng) => {
  rings(out, rate, [[188, 0.5, 0.04], [331, 0.25, 0.028]]);
  rushes(out, rate, rng, 900, 6000, (t) => 2.4 * Math.exp(-t / 0.026));
  eases(out, rate, 0.002, 0.03);
};
/** Two small cymbals shut with a foot. */
const aHat: Taken['make'] = (out, rate, rng) => {
  rushes(out, rate, rng, 4200, 7800, (t) => Math.exp(-t / 0.017));
  eases(out, rate, 0.001, 0.03);
};
const aCymbal: Taken['make'] = (out, rate, rng) => {
  rushes(out, rate, rng, 2400, 7600, (t) => Math.exp(-t / 0.4));
  eases(out, rate, 0.002, 0.3);
};

const piano = (hz: number, seconds: number): Taken => ({ hz, seconds, make: aPiano(seconds) });
const words = (said: Saying): Taken => ({ hz: 1, seconds: lastsToSay(said), make: (out, rate, rng) => say(out, rate, rng, said) });

export const PLAYERS = {
  piano: { notes: [piano(185, 3.6), piano(392, 3), piano(784, 2.4)], swells: 0.001, dies: 0.11, loud: 0.5 },
  bass: { notes: [{ hz: 62, seconds: 1.9, make: aBass }], swells: 0.001, dies: 0.07, loud: 0.62 },
  guitar: { notes: [{ hz: 233, seconds: 0.9, make: aString }], swells: 0.001, dies: 0.03, loud: 0.3 },
  tine: { notes: [{ hz: 1175, seconds: 2.6, make: aTine }], swells: 0.001, dies: 0.3, loud: 0.6 },
  reeds: { notes: [{ hz: 262, seconds: 1, make: reeds }, { hz: 440, seconds: 1, make: reeds }], holds: true, swells: 0.045, dies: 0.05, loud: 0.3 },
  clarinet: { notes: [{ hz: 440, seconds: 1, make: clarinet }, { hz: 784, seconds: 1, make: clarinet }], holds: true, swells: 0.035, dies: 0.045, loud: 0.4 },
  brass: { notes: [{ hz: 330, seconds: 1, make: mute }, { hz: 523, seconds: 1, make: mute }], holds: true, swells: 0.022, dies: 0.04, loud: 0.26 },
  swish: { notes: [{ hz: 1, seconds: 0.44, make: aSwish }], swells: 0.001, dies: 0.05, loud: 0.12 },
  tap: { notes: [{ hz: 1, seconds: 0.2, make: aTap }], swells: 0.001, dies: 0.05, loud: 0.2 },
  hat: { notes: [{ hz: 1, seconds: 0.1, make: aHat }], swells: 0.001, dies: 0.05, loud: 0.13 },
  cymbal: { notes: [{ hz: 1, seconds: 1.4, make: aCymbal }], swells: 0.001, dies: 0.12, loud: 0.2 },
  groove: { notes: [{ hz: 1, seconds: TURNS * TURN_S, make: aGroove }], holds: true, swells: 0.05, dies: 0.1, loud: 0.3 },
  hum: { notes: [{ hz: 1, seconds: 4, make: aHum }], holds: true, swells: 0.2, dies: 0.2, loud: 0.3 },
  room: { notes: [{ hz: 1, seconds: 4, make: aRoom }], holds: true, swells: 0.2, dies: 0.2, loud: 0.3 },
  creek: { notes: [{ hz: 1, seconds: 4, make: aCreek }], holds: true, swells: 0.3, dies: 0.2, loud: 0.3 },
  chair: { notes: [{ hz: 1, seconds: 0.95, make: aChair }], swells: 0.001, dies: 0.05, loud: 0.5 },
  name: { notes: [words(ITS_NAME)], swells: 0.001, dies: 0.05, loud: 0.6 },
  words: { notes: [words(FOUR_WORDS)], swells: 0.001, dies: 0.05, loud: 0.6 },
} as const satisfies Record<string, Player>;

export type PlayerId = keyof typeof PLAYERS;

/** Which of their notes that one is nearest to. */
export function nearestNote(by: PlayerId, hz: number): number {
  const notes: readonly Taken[] = PLAYERS[by].notes;
  let best = 0;
  notes.forEach((note, i) => {
    if (Math.abs(Math.log(hz / note.hz)) < Math.abs(Math.log(hz / notes[best]!.hz))) best = i;
  });
  return best;
}

const called = (by: PlayerId, which: number): string => `plays:${by}:${which}`;
export const isMade = (bank: NoiseBank, by: PlayerId, which: number): boolean => bank.isMade(called(by, which));

/** That note of theirs, made the first time it is asked for. */
export function noteOf(bank: NoiseBank, by: PlayerId, which: number): AudioBuffer {
  const { hz, seconds, make }: Taken = PLAYERS[by].notes[which]!;
  return bank.made(called(by, which), seconds, (out, rng, rate) => {
    make(out, rate, rng, hz);
    normalizeInPlace(out, 1);
  }, RATE);
}
