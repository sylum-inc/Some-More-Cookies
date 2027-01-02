/**
 * How a tune is made up, for whoever has one to play.
 *
 * Chords as they are pencilled over the music, and a tune over them that asks
 * something, answers it, asks the same again and comes home. What a piece does
 * with that is in `stations.ts` and `records.ts`.
 */

import type { Rng } from './rng.js';

/** What is in a chord, in semitones over what it stands on. */
const KINDS = {
  5: [0, 4, 7],
  m5: [0, 3, 7],
  M7: [0, 4, 7, 11],
  6: [0, 4, 7, 9],
  7: [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  m6: [0, 3, 7, 9],
  o: [0, 3, 6, 9],
} as const;

export interface Chord {
  /** What it stands on, in semitones over what the piece is in. */
  readonly root: number;
  readonly of: readonly number[];
}

const STEPS = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];

/** 'ii7', 'bIIIo', 'IV6': the way it is pencilled over the music. Small letters are minor, and a 5 is no more than three notes. */
export function chordOf(name: string): Chord {
  const [, step = 'I', kind = '7'] = /^([b#]?[IViv]+)(M7|[567o]?)$/.exec(name) ?? [];
  const minor = /[iv]$/.test(step) && kind !== 'o';
  return { root: STEPS.indexOf(step.replace(/[iv]+/, (small) => small.toUpperCase())), of: KINDS[`${minor ? 'm' : ''}${kind || '7'}` as keyof typeof KINDS] };
}

/** Eight bars, and in each of them one chord or two. */
export type Changes = readonly (readonly Chord[])[];
export const changes = (written: string): Changes => written.split('|').map((bar) => bar.trim().split(/\s+/).map(chordOf));

/** What there is under a beat, counted from the first of them, with so many to a bar. */
export const under = (bars: Changes, beat: number, per = 4): Chord => {
  const bar = bars[Math.min(bars.length - 1, Math.floor(beat / per))]!;
  return bar[bar.length > 1 && beat % per >= per / 2 ? 1 : 0]!;
};

/** Two bars of a tune: on which beat, for how many, and how many steps of the scale over where it starts from. */
export type Figure = readonly (readonly [beat: number, beats: number, step: number])[];

export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** So many steps up the scale, in semitones. */
const up = (step: number): number => MAJOR[((step % 7) + 7) % 7]! + 12 * Math.floor(step / 7);

export interface Sung {
  readonly beat: number;
  readonly beats: number;
  /** Semitones over what the piece is in. */
  readonly note: number;
  readonly chord: Chord;
}

export const isIn = (chord: Chord, note: number): boolean => chord.of.some((over) => (note - chord.root - over) % 12 === 0);

/**
 * A figure put over some chords. What is long, or on the beat that counts, is in
 * the chord that is under it; what is on its way from one such to the next is in
 * the scale, unless that is only just beside something in the chord.
 */
export function over(bars: Changes, begins: number, figure: Figure, from: number, per = 4): Sung[] {
  let last = NaN;
  return figure.map(([beat, beats, step]) => {
    const chord = under(bars, begins + beat, per);
    let note = up(from + step);
    if (beats >= 1.5 || beat % (per === 3 ? 3 : 2) === 0) {
      // What is nearest, if that is not what has just been played.
      const far = (by: number): number => Math.abs(by) + (note + by === last ? 2.5 : 0);
      note += [0, -1, 1, -2, 2, -3, 3].filter((by) => isIn(chord, note + by)).reduce((best, by) => (far(by) < far(best) ? by : best));
    } else if (!isIn(chord, note)) {
      const beside = [-1, 1].find((by) => isIn(chord, note + by) && !MAJOR.includes((((note + by) % 12) + 12) % 12));
      note += beside ?? 0;
    }
    last = note;
    return { beat: begins + beat, beats, note, chord };
  });
}

export interface Tune {
  /** What comes back, and what comes once in between. */
  readonly a: { readonly bars: Changes; readonly sung: readonly Sung[] };
  readonly b: { readonly bars: Changes; readonly sung: readonly Sung[] };
}

export interface Style {
  readonly a: readonly Changes[];
  readonly b: readonly Changes[];
  /** How a phrase begins, what answers that, and how it comes home. */
  readonly asks: readonly Figure[];
  readonly answers: readonly Figure[];
  readonly ends: readonly Figure[];
  /** Three to a bar, and not four. */
  readonly per?: 3;
  /** Home is two steps down from where it is in the others, which is what makes it sad. */
  readonly isMinor?: true;
  /** From which step of the scale what comes in between goes up. For people who have never been taught to sing, not very far. */
  readonly lifts?: readonly number[];
}

/**
 * Eight bars are two bars, something that answers them, the same two again
 * from another step, and home. That is how you know one when it comes back.
 */
export function tuneIn({ a, b, asks, answers, ends, per, isMinor, lifts = isMinor ? [5, 6] : [6, 7] }: Style, rng: Rng): Tune {
  const eight = (bars: Changes, [first, second]: readonly [Figure, Figure], last: Figure, from: readonly [number, number, number, number]) => ({
    bars,
    sung: [first, second, first, last].flatMap((figure, i) => over(bars, i * 2 * (per ?? 4), figure, from[i]!, per)),
  });
  const pick = <T>(list: readonly T[]): T => rng.pick(list, list[0]!);
  const ask = pick(asks);
  const starts = isMinor ? rng.pick([0, 2, 4], 2) : rng.pick([2, 4, 5], 4);
  const goesTo = starts + rng.pick([-1, 1, 2], 1);
  const other = pick(asks.filter((figure) => figure !== ask));
  // Home is the one that is nearer.
  const home = isMinor ? (goesTo > 2 ? 5 : -2) : goesTo > 4 ? 7 : 0;
  const high = pick(lifts);
  return {
    a: eight(pick(a), [ask, pick(answers)], pick(ends), [starts, starts - 1, goesTo, home]),
    b: eight(pick(b), [other, pick(answers)], pick(answers), [high, high - 2, high - 1, isMinor ? 2 : 4]),
  };
}

/** Where a tune goes best with everything else, in whole octaves: with the middle of it about there. */
export function octaveFor({ a, b }: Tune, tonic: number, middle: number): number {
  const heights = [...a.sung, ...b.sung].map(({ note }) => note).sort((x, y) => x - y);
  return 12 * Math.round((middle - tonic - heights[heights.length >> 1]!) / 12);
}

/** What is in a chord, from some height on up. */
export function climb(chord: Chord, from: number, many: number): number[] {
  const found: number[] = [];
  for (let note = from; found.length < many; note += 1) if (isIn(chord, note)) found.push(note);
  return found;
}

/** Between two beats comes late. */
export const swung = (beat: number, by: number): number => Math.floor(beat) + (beat % 1 === 0.5 ? by : beat % 1);

/** The chord without what it stands on, because somebody else has that: each part of it as near as it can be to `middle`, from the bottom up. */
export const closeTo = (chord: Chord, tonic: number, middle: number, parts: readonly number[]): number[] =>
  parts
    .map((part) => tonic + chord.root + chord.of[part]!)
    .map((note) => note + 12 * Math.round((middle - note) / 12))
    .sort((a, b) => a - b);

/** Everybody in their own time, by the hair that makes it somebody. */
export const about = (rng: Rng, seconds: number): number => (rng.next() + rng.next() - 1) * seconds;

/** What goes with a note of the tune from under it: so many more that are in the chord, the nearest of them at least so far down. */
export function below(chord: Chord, note: number, many: number, least = 3): number[] {
  const found: number[] = [];
  for (let under = note - least; found.length < many; under -= 1) if (isIn(chord, under)) found.push(under);
  return found;
}

/** What a chord stands on, or another part of it, no lower than `floor` and less than an octave over that. */
export function lowest(chord: Chord, tonic: number, floor: number, part = 0): number {
  const note = tonic + chord.root + (chord.of[part] ?? 7);
  return note - 12 * Math.floor((note - floor) / 12);
}
