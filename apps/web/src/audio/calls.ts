/**
 * Voices that go up and down, written out the way that they go.
 *
 * Most of what calls at night is close to being one clean note that slides
 * about. What it is made of hardly matters, and how it goes is the whole of who
 * it is: so that is what is written down, a corner at a time, and anything here
 * that has a voice like that is given a line to sing.
 */

import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import type { Synth } from './synth.js';

/** A voice, as it goes: seconds in, hertz, and how loud. It is a straight line from each to the next. */
export type Line = readonly (readonly [at: number, hz: number, loud: number])[];

/** How long one lasts. */
export const lasts = (line: Line): number => line[line.length - 1]?.[0] ?? 0;

export interface Sung {
  /** At its loudest, before how much of that a gentler mix wants. */
  readonly peak: number;
  /** So many times as high, and so many times as long. */
  readonly pitch?: number;
  readonly slow?: number;
  /** What it is made of: how many times the note, and how much of that. */
  readonly partials?: readonly (readonly [times: number, much: number])[];
}

/** Clean, and just enough on top of it to be something alive. */
const WHISTLED = [
  [1, 1],
  [2, 0.09],
] as const;

/** Sings it, from then on, and says when that is over. */
export function sing({ ctx, mixer }: LayerDeps, synth: Synth, line: Line, from: number, { peak, pitch = 1, slow = 1, partials = WHISTLED }: Sung, to: AudioNode = synth.output): number {
  const { shaping } = mixer;
  const loudest = Math.min(peak * shaping.peakScale, shaping.ceiling);
  const shape = ctx.createGain();
  shape.connect(to);
  shape.gain.setValueAtTime(0, from);
  for (const [at, , loud] of line.slice(1)) shape.gain.linearRampToValueAtTime(loud * loudest, from + at * slow);
  const over = from + lasts(line) * slow;
  const nodes: AudioNode[] = [shape];
  for (const [times, much] of partials) {
    const voice = ctx.createOscillator();
    voice.type = 'sine';
    const mix = ctx.createGain();
    mix.gain.value = much;
    voice.connect(mix).connect(shape);
    voice.frequency.setValueAtTime(safeFrequency(line[0]![1] * pitch * times, ctx.sampleRate), from);
    for (const [at, hz] of line.slice(1)) voice.frequency.linearRampToValueAtTime(safeFrequency(hz * pitch * times, ctx.sampleRate), from + at * slow);
    voice.start(from);
    voice.stop(over + 0.05);
    nodes.push(mix);
  }
  synth.cleanupLater(nodes, over - ctx.currentTime + 0.2);
  return over;
}

/* --- The curlew ------------------------------------------------------------ */

/** What it is called after: up, and then up again. */
const CURLEE: Line = [
  [0, 1140, 0],
  [0.05, 1270, 0.62],
  [0.19, 1330, 0.75],
  [0.25, 1500, 0.7],
  [0.42, 2080, 1],
  [0.5, 2190, 0.5],
  [0.57, 2160, 0],
];

/** And then it runs away with itself: every one of them is the same thing again, only quicker. */
const BUBBLES = 24;
function bubbling(): Line {
  const line: [number, number, number][] = [];
  let at = 0;
  for (let i = 0; i < BUBBLES; i++) {
    const t = i / (BUBBLES - 1);
    // It climbs as it hurries, and comes down as it stops hurrying.
    const hurry = Math.sin(Math.min(1, t * 1.25 + 0.08) * Math.PI) ** 0.8;
    const every = 0.18 - 0.082 * hurry;
    const hz = 1180 + 470 * Math.sin(Math.min(1, 0.12 + t * 0.95) * Math.PI);
    const loud = 0.42 + 0.58 * Math.sin(Math.min(1, 0.16 + t * 0.84) * Math.PI);
    line.push([at, hz, 0], [at + every * 0.22, hz * 1.07, loud * 0.8], [at + every * 0.68, hz * 1.4, loud], [at + every * 0.9, hz * 1.44, 0]);
    at += every;
  }
  return line;
}
const BUBBLING = bubbling();

/** One of them, from the first of it to the last: when each part of it starts, and how much slower than the last. */
export const CURLEW: readonly (readonly [at: number, line: Line, slow: number])[] = [
  [0, CURLEE, 1.12],
  [0.9, CURLEE, 1],
  [1.62, CURLEE, 0.88],
  [2.2, BUBBLING, 1],
];
/** And one that has only heard another of them. */
export const CURLEW_FAR: typeof CURLEW = [
  [0, CURLEE, 1.05],
  [0.76, BUBBLING, 1.06],
];
