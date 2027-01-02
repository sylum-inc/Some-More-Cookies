/**
 * Somebody saying something, on the radio.
 *
 * What makes a voice is two flaps of skin that open and shut so many times a
 * second, and the shape of what that has to come out through. Of the shape only
 * three hollows matter, and how high each of them is: that is the whole
 * difference between one vowel and another. So a few words are a list of shapes,
 * one after another, and the mouth on its way between them.
 *
 * It is worked out a whole phrase at a time, once (`players.ts`). It is meant to
 * be heard through static, or through a door.
 */

import { clamp01 } from './math.js';
import type { Rng } from './rng.js';

interface Shape {
  /** How high the three hollows are, hertz. */
  readonly hollows: readonly [number, number, number];
  /** How much of it is voice, 0..1. */
  readonly voice: number;
  /** And how much is air through a gap, and how high that is and how wide, hertz. */
  readonly air?: readonly [much: number, hz: number, wide: number];
}

const SHAPES = {
  ee: { hollows: [290, 2250, 2950], voice: 0.9 },
  ih: { hollows: [420, 1900, 2550], voice: 0.95 },
  eh: { hollows: [560, 1760, 2480], voice: 1 },
  ah: { hollows: [720, 1180, 2500], voice: 1 },
  aw: { hollows: [590, 880, 2450], voice: 1 },
  oo: { hollows: [350, 950, 2250], voice: 0.85 },
  uh: { hollows: [540, 1350, 2450], voice: 0.9 },
  l: { hollows: [350, 1050, 2650], voice: 0.62 },
  m: { hollows: [260, 1050, 2200], voice: 0.36 },
  n: { hollows: [270, 1500, 2450], voice: 0.36 },
  ng: { hollows: [270, 1950, 2500], voice: 0.34 },
  d: { hollows: [300, 1700, 2600], voice: 0.12 },
  th: { hollows: [330, 1350, 2550], voice: 0.4, air: [0.05, 5200, 2600] },
  s: { hollows: [320, 1800, 2600], voice: 0, air: [0.34, 5600, 1400] },
  ch: { hollows: [320, 1900, 2600], voice: 0, air: [0.4, 3300, 1500] },
  k: { hollows: [400, 1900, 2400], voice: 0, air: [0.3, 1900, 900] },
  t: { hollows: [400, 1800, 2600], voice: 0, air: [0.26, 4300, 2200] },
  /** With the mouth shut, or between two words. */
  '': { hollows: [480, 1500, 2500], voice: 0 },
} as const satisfies Record<string, Shape>;

/** One shape after another: for how long, and how high the voice is there, hertz, where that is somewhere else than it was. */
export type Saying = readonly (readonly [shape: keyof typeof SHAPES, seconds: number, hz?: number])[];

/** What the station is called, once an hour, by somebody who is glad to be the one to say so. */
export const ITS_NAME: Saying = [
  ['', 0.03], ['k', 0.035], ['eh', 0.07, 166], ['ee', 0.1, 182],
  ['s', 0.11], ['ee', 0.19, 174],
  ['eh', 0.08, 168], ['ee', 0.06, 166], ['', 0.05], ['ch', 0.09],
  ['eh', 0.13, 162], ['l', 0.18, 138],
  ['', 0.55],
  ['th', 0.05, 142], ['uh', 0.07, 146],
  ['l', 0.09, 152], ['aw', 0.28, 184], ['ng', 0.12, 164],
  ['n', 0.08, 152], ['ah', 0.2, 150], ['ee', 0.17, 116], ['', 0.05], ['t', 0.05], ['', 0.1],
];

/** Four words to somebody who has just come in. It does not matter which. */
export const FOUR_WORDS: Saying = [
  ['', 0.03], ['k', 0.04], ['uh', 0.12, 176], ['m', 0.11, 184],
  ['uh', 0.06, 172], ['n', 0.07, 166],
  ['s', 0.11], ['ih', 0.12, 202], ['', 0.04], ['t', 0.03],
  ['d', 0.05, 172], ['ah', 0.16, 162], ['oo', 0.15, 128], ['n', 0.2, 108], ['', 0.1],
];

export const lastsToSay = (words: Saying): number => words.reduce((sum, [, seconds]) => sum + seconds, 0);

const TAU = Math.PI * 2;
/** How often where the mouth has got to is looked at again, samples. */
const EVERY = 16;
/** How long it takes to get most of the way from one shape to the next, seconds. */
const ON_THE_WAY_S = 0.022;
/** How wide the hollows are, and one more that hardly moves, whoever it is. */
const WIDE = [75, 100, 150, 280] as const;
const FOURTH_HZ = 3500;

/** One hollow: what goes in comes out with that height of it ringing. */
class Hollow {
  private a = 1;
  private b = 0;
  private c = 0;
  private was = 0;
  private before = 0;

  tune(hz: number, wide: number, rate: number): void {
    this.c = -Math.exp((-TAU * wide) / rate);
    this.b = 2 * Math.exp((-Math.PI * wide) / rate) * Math.cos((TAU * hz) / rate);
    this.a = 1 - this.b - this.c;
  }

  through(value: number): number {
    const out = this.a * value + this.b * this.was + this.c * this.before;
    this.before = this.was;
    this.was = out;
    return out;
  }
}

/** How far open the two flaps are at each part of one go of theirs, 0..1: open slowly, shut fast, and stay shut. */
const open = (along: number): number => (along < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * along) / 0.42) : along < 0.6 ? Math.cos((Math.PI * (along - 0.42)) / 0.36) : 0);

export function say(out: Float32Array, rate: number, rng: Rng, words: Saying): void {
  const hollows = WIDE.map(() => new Hollow());
  const gap = new Hollow();
  const ease = 1 - Math.exp(-EVERY / (ON_THE_WAY_S * rate));
  const first = SHAPES[words[0]![0]];
  const at = { hollows: [...first.hollows] as number[], voice: 0, air: 0, hz: words.find(([, , hz]) => hz)?.[2] ?? 150, gapHz: 4000, gapWide: 1500 };
  let [which, over, hz] = [0, words[0]![1], at.hz];
  let [along, was] = [0, 0];

  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    while (t >= over && which < words.length - 1) {
      which += 1;
      over += words[which]![1];
      hz = words[which]![2] ?? hz;
    }
    if (i % EVERY === 0) {
      const shape: Shape = SHAPES[words[which]![0]];
      const done = t >= over;
      // Air goes off and on faster than a mouth moves, and a voice is between.
      at.hollows.forEach((was, n) => {
        at.hollows[n] = was + ease * (shape.hollows[n]! - was);
      });
      at.voice += Math.min(1, ease * 1.6) * ((done ? 0 : shape.voice) - at.voice);
      at.air += Math.min(1, ease * 3) * ((done ? 0 : (shape.air?.[0] ?? 0)) - at.air);
      if (shape.air) [at.gapHz, at.gapWide] = [shape.air[1], shape.air[2]];
      at.hz += ease * 0.45 * (hz - at.hz);
      hollows.forEach((hollow, n) => hollow.tune(at.hollows[n] ?? FOURTH_HZ, WIDE[n]!, rate));
      gap.tune(at.gapHz, at.gapWide, rate);
    }
    // Nobody holds a note quite still.
    along += (at.hz * (1 + 0.012 * Math.sin(TAU * 5.1 * t))) / rate;
    if (along >= 1) along -= 1;
    const now = open(along);
    const breath = (rng.next() * 2 - 1) * 0.05 * (0.3 + now);
    let sound = ((now - was) * (rate / (at.hz * 9)) + breath) * at.voice;
    was = now;
    for (const hollow of hollows) sound = hollow.through(sound);
    out[i] = sound + gap.through(rng.next() * 2 - 1) * at.air * clamp01(1.4 - at.voice);
  }
}
