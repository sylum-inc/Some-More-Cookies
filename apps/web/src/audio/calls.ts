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
  /** Or it has an edge on it. Or it is only air, and then the note is where in that it is. */
  readonly wave?: 'sawtooth' | 'square' | 'triangle' | 'air';
  /**
   * What it comes out through: where that rings, how narrowly, and how much. For
   * what is only air it is how many times the note, and not hertz.
   */
  readonly mouth?: readonly (readonly [hz: number, q: number, much: number])[];
  /** So many times a second it is cut short, and by how much of itself. */
  readonly rough?: readonly [hz: number, much: number];
  /** How much breath there is behind it, next to how much of it there is. */
  readonly breath?: number;
}

/** Wood that is being asked to bend. It lets go so many times a second, and that is the note. */
export const TIMBER = [
  [270, 5, 1],
  [690, 7, 0.75],
  [1430, 8, 0.4],
  [2450, 8, 0.16],
] as const;

/** Clean, and just enough on top of it to be something alive. */
const WHISTLED = [
  [1, 1],
  [2, 0.09],
] as const;

/** Noise is quieter the narrower what it goes through is. This much more of it is as loud as a note would be. */
const evened = (hz: number, q: number, sampleRate: number): number => 0.7 / (0.577 * Math.sqrt(Math.min(1, (3.14 * hz) / q / sampleRate)));

/** Sings it, from then on, and says when that is over. */
export function sing(deps: LayerDeps, synth: Synth, line: Line, from: number, how: Sung, to: AudioNode = synth.output): number {
  const { ctx, mixer, bank, rng } = deps;
  const { peak, pitch = 1, slow = 1, partials = WHISTLED, wave, mouth, rough, breath = 0 } = how;
  const { sampleRate } = ctx;
  const { shaping } = mixer;
  const loudest = Math.min(peak * shaping.peakScale, shaping.ceiling);
  const over = from + lasts(line) * slow;
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const gain = (value: number, into: AudioNode | AudioParam): GainNode => {
    const node = ctx.createGain();
    node.gain.value = value;
    if (into instanceof Object && 'connect' in into) node.connect(into);
    else node.connect(into as AudioParam);
    nodes.push(node);
    return node;
  };
  /** It goes the way that the line does, so many times as high. */
  const follows = (param: AudioParam, times: number): void => {
    param.setValueAtTime(safeFrequency(line[0]![1] * pitch * times, sampleRate), from);
    for (const [at, hz] of line.slice(1)) param.linearRampToValueAtTime(safeFrequency(hz * pitch * times, sampleRate), from + at * slow);
  };
  const turning = (type: OscillatorType, into: AudioNode): OscillatorNode => {
    const node = ctx.createOscillator();
    node.type = type;
    node.connect(into);
    sources.push(node);
    return node;
  };
  const blowing = (into: readonly AudioNode[]): void => {
    const node = ctx.createBufferSource();
    node.buffer = bank.loop('white');
    node.loop = true;
    node.loopStart = rng.range(0, 0.5);
    node.loopEnd = bank.loopEnd('white');
    for (const each of into) node.connect(each);
    sources.push(node);
  };
  const rings = (hz: number, q: number): BiquadFilterNode => {
    const node = ctx.createBiquadFilter();
    node.type = 'bandpass';
    node.frequency.value = safeFrequency(hz, sampleRate);
    node.Q.value = q;
    nodes.push(node);
    return node;
  };

  let out: AudioNode = to;
  if (rough) {
    const [hz, much] = rough;
    const cut = gain(1 - much / 2, to);
    turning('sine', gain(much / 2, cut.gain)).frequency.value = hz;
    out = cut;
  }
  const shape = gain(0, out);
  shape.gain.setValueAtTime(0, from);
  for (const [at, , loud] of line.slice(1)) shape.gain.linearRampToValueAtTime(loud * loudest, from + at * slow);

  if (wave === 'air') {
    blowing(
      (mouth ?? [[1, 1.4, 1]]).map(([times, q, much]) => {
        const ring = rings(line[0]![1] * pitch * times, q);
        follows(ring.frequency, times);
        ring.connect(gain(much * evened(line[1]![1] * pitch * times, q, sampleRate), shape));
        return ring;
      }),
    );
  } else {
    let into: readonly AudioNode[] = [shape];
    if (mouth) {
      into = mouth.map(([hz, q, much]) => {
        const ring = rings(hz, q);
        ring.connect(gain(much, shape));
        return ring;
      });
    }
    for (const [times, much] of wave ? [[1, 1] as const] : partials) {
      const mix = gain(much, into[0]!);
      for (const each of into.slice(1)) mix.connect(each);
      follows(turning(wave ?? 'sine', mix).frequency, times);
    }
  }
  if (breath > 0) {
    const ring = rings(line[1]![1] * pitch * 1.7, 0.7);
    ring.connect(gain(breath, shape));
    blowing([ring]);
  }

  for (const source of sources) {
    source.start(from);
    source.stop(over + 0.05);
  }
  synth.cleanupLater(nodes, over - ctx.currentTime + 0.2);
  return over;
}

/** One thing said, from the first of it to the last: when each part of it starts, how that goes, and whatever is different about it. */
export type Said = readonly (readonly [at: number, line: Line, how?: Partial<Sung>])[];

/** Says all of it, and says when that is over. */
export function say(deps: LayerDeps, synth: Synth, said: Said, from: number, how: Sung, to: AudioNode = synth.output): number {
  const { pitch = 1, slow = 1, peak } = how;
  let ends = from;
  for (const [at, line, own = {}] of said) {
    const its = { ...how, ...own, peak: peak * (own.peak ?? 1), pitch: pitch * (own.pitch ?? 1), slow: slow * (own.slow ?? 1) };
    ends = Math.max(ends, sing(deps, synth, line, from + at * slow, its, to));
  }
  return ends;
}

/** How long that is, said at the speed it is written down at. */
export const lastsFor = (said: Said): number => Math.max(0, ...said.map(([at, line, own]) => at + lasts(line) * (own?.slow ?? 1)));

/** The same small thing over and over, as one line. `how` is what is different about each: how long until the next one, how high, how loud. */
export function again(times: number, one: Line, how: (i: number, t: number) => readonly [every: number, pitch?: number, loud?: number]): Line {
  const line: [number, number, number][] = [];
  let at = 0;
  for (let i = 0; i < times; i++) {
    const [every, pitch = 1, loud = 1] = how(i, times > 1 ? i / (times - 1) : 0);
    // Nothing overlaps: one that would run on into the next is cut short.
    const fits = Math.min(1, (every * 0.96) / Math.max(1e-6, lasts(one)));
    for (const [after, hz, much] of one) line.push([at + after * fits, hz * pitch, much * loud]);
    at += every;
  }
  return line;
}

/* --- The curlew ------------------------------------------------------------ */

/** What it is called after: up, and then up again. */
export const CURLEE: Line = [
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
export const BUBBLING = bubbling();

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

/* --- Coyotes --------------------------------------------------------------- */

/** The one that everybody knows. */
export const HOWL: Line = [
  [0, 430, 0],
  [0.14, 560, 0.5],
  [0.42, 870, 0.9],
  [0.95, 935, 1],
  [1.6, 900, 0.95],
  [2.0, 770, 0.6],
  [2.35, 560, 0],
];
/** Up as far as it will go, and then it breaks. */
export const CLIMBS: Line = [
  [0, 520, 0],
  [0.2, 940, 0.8],
  [0.6, 1330, 1],
  [0.64, 960, 0.9],
  [1.2, 1020, 0.9],
  [1.26, 740, 0.6],
  [1.7, 640, 0],
];
/** Back and forth over the break. It is this that makes two of them sound like six. */
export const YODELS: Line = [
  [0, 700, 0],
  [0.07, 820, 0.8],
  [0.16, 1240, 1],
  [0.24, 830, 0.8],
  [0.36, 1310, 1],
  [0.45, 880, 0.8],
  [0.58, 1260, 1],
  [0.68, 820, 0.8],
  [0.84, 1190, 0.9],
  [1.0, 780, 0.6],
  [1.2, 700, 0],
];
const YIP: Line = [
  [0, 760, 0],
  [0.03, 1130, 1],
  [0.085, 1480, 0.8],
  [0.15, 880, 0],
];
/** So many of those, one after another. */
export const yips = (count: number, apart: number): Line =>
  Array.from({ length: count }, (_, i) => YIP.map(([at, hz, loud]) => [at + i * apart, hz * (1 + (i % 3) * 0.06), loud] as const)).flat();

/* --- The loon --------------------------------------------------------------- */

/** A wail. */
export const WAIL: Line = [
  [0, 372, 0],
  [0.16, 392, 0.62],
  [0.62, 408, 0.7],
  // There is no getting from the one to the other gradually.
  [0.69, 640, 1],
  [1.5, 652, 0.95],
  [1.58, 474, 0.6],
  [2.15, 452, 0.34],
  [2.7, 430, 0],
];
