/**
 * What is on.
 *
 * Every kind of thing that a station can be playing (`RADIO_SOUNDS` in
 * `@somemore/sim`) is written down here as a score: who plays what, when, how
 * high and how loud. That is all it is, a list, and so it can be looked at and
 * tested without a sound being made. `bandstand.ts` plays it, from wherever it
 * has got to when somebody finds the station.
 *
 * A piece is made up from the seed of its airing. Two people at two sets are
 * hearing the same one, and there is another after it.
 */

import type { RadioSound } from '@somemore/sim';
import { midiToHz } from './math.js';
import type { PlayerId } from './players.js';
import type { Rng } from './rng.js';
import { createRng } from './rng.js';

export interface Played {
  /** How far into it, seconds, and for how long. */
  readonly at: number;
  readonly lasts: number;
  readonly by: PlayerId;
  readonly hz: number;
  /** Next to everything else that they play, which is about 1 for whoever has the tune. */
  readonly loud: number;
  /** It is come up to from so far below, cents. */
  readonly from?: number;
}

export interface Score {
  readonly notes: readonly Played[];
  /** The hole in the record is not quite in the middle: how far off the note that takes it, cents, and once in how many seconds. */
  readonly wavers?: { readonly cents: number; readonly everyS: number };
}

/* -------------------------------------------------------------------- tunes */

/** What is in a chord, in semitones over what it stands on. */
const KINDS = {
  M7: [0, 4, 7, 11],
  6: [0, 4, 7, 9],
  7: [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  m6: [0, 3, 7, 9],
  o: [0, 3, 6, 9],
} as const;

interface Chord {
  /** What it stands on, in semitones over what the piece is in. */
  readonly root: number;
  readonly of: readonly number[];
}

const STEPS = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];

/** 'ii7', 'bIIIo', 'IV6': the way it is pencilled over the music. Small letters are minor. */
function chordOf(name: string): Chord {
  const [, step = 'I', kind = '7'] = /^([b#]?[IViv]+)(M7|[67o]?)$/.exec(name) ?? [];
  const minor = /[iv]$/.test(step) && kind !== 'o';
  return { root: STEPS.indexOf(step.replace(/[iv]+/, (small) => small.toUpperCase())), of: KINDS[`${minor ? 'm' : ''}${kind || '7'}` as keyof typeof KINDS] };
}

/** Eight bars, and in each of them one chord or two. */
type Changes = readonly (readonly Chord[])[];
const changes = (written: string): Changes => written.split('|').map((bar) => bar.trim().split(/\s+/).map(chordOf));

/** What there is under a beat, counted from the first of them. */
const under = (bars: Changes, beat: number): Chord => {
  const bar = bars[Math.min(bars.length - 1, Math.floor(beat / 4))]!;
  return bar[bar.length > 1 && beat % 4 >= 2 ? 1 : 0]!;
};

/** Two bars of a tune: on which beat, for how many, and how many steps of the scale over where it starts from. */
type Figure = readonly (readonly [beat: number, beats: number, step: number])[];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** So many steps up the scale, in semitones. */
const up = (step: number): number => MAJOR[((step % 7) + 7) % 7]! + 12 * Math.floor(step / 7);

interface Sung {
  readonly beat: number;
  readonly beats: number;
  /** Semitones over what the piece is in. */
  readonly note: number;
  readonly chord: Chord;
}

const isIn = (chord: Chord, note: number): boolean => chord.of.some((over) => (note - chord.root - over) % 12 === 0);

/**
 * A figure put over some chords. What is long, or on the beat that counts, is in
 * the chord that is under it; what is on its way from one such to the next is in
 * the scale, unless that is only just beside something in the chord.
 */
function over(bars: Changes, begins: number, figure: Figure, from: number): Sung[] {
  let last = NaN;
  return figure.map(([beat, beats, step]) => {
    const chord = under(bars, begins + beat);
    let note = up(from + step);
    if (beats >= 1.5 || beat % 2 === 0) {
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

interface Tune {
  /** What comes back, and what comes once in between. */
  readonly a: { readonly bars: Changes; readonly sung: readonly Sung[] };
  readonly b: { readonly bars: Changes; readonly sung: readonly Sung[] };
}

interface Style {
  readonly a: readonly Changes[];
  readonly b: readonly Changes[];
  /** How a phrase begins, what answers that, and how it comes home. */
  readonly asks: readonly Figure[];
  readonly answers: readonly Figure[];
  readonly ends: readonly Figure[];
}

/**
 * Eight bars are two bars, something that answers them, the same two again
 * from another step, and home. That is how you know one when it comes back.
 */
function tuneIn({ a, b, asks, answers, ends }: Style, rng: Rng): Tune {
  const eight = (bars: Changes, [first, second]: readonly [Figure, Figure], last: Figure, from: readonly [number, number, number, number]) => ({
    bars,
    sung: [first, second, first, last].flatMap((figure, i) => over(bars, i * 8, figure, from[i]!)),
  });
  const pick = <T>(list: readonly T[]): T => rng.pick(list, list[0]!);
  const ask = pick(asks);
  const starts = rng.pick([2, 4, 5], 4);
  const goesTo = starts + rng.pick([-1, 1, 2], 1);
  const other = pick(asks.filter((figure) => figure !== ask));
  // Home is the one that is nearer.
  const home = goesTo > 4 ? 7 : 0;
  const high = rng.pick([6, 7], 7);
  return {
    a: eight(pick(a), [ask, pick(answers)], pick(ends), [starts, starts - 1, goesTo, home]),
    b: eight(pick(b), [other, pick(answers)], pick(answers), [high, high - 2, high - 1, 4]),
  };
}

/** Where a tune goes best with everything else, in whole octaves: with the middle of it about there. */
function octaveFor({ a, b }: Tune, tonic: number, middle: number): number {
  const heights = [...a.sung, ...b.sung].map(({ note }) => note).sort((x, y) => x - y);
  return 12 * Math.round((middle - tonic - heights[heights.length >> 1]!) / 12);
}

/** What is in a chord, from some height on up. */
function climb(chord: Chord, from: number, many: number): number[] {
  const found: number[] = [];
  for (let note = from; found.length < many; note += 1) if (isIn(chord, note)) found.push(note);
  return found;
}

/** Between two beats comes late. */
const swung = (beat: number, by: number): number => Math.floor(beat) + (beat % 1 === 0.5 ? by : beat % 1);

/* ------------------------------------------------------------ the long night */

const SLOW: Style = {
  a: [
    'IM7 | vi7 | ii7 | V7 | iii7 | VI7 | ii7 V7 | I6',
    'IM7 | v7 I7 | IVM7 | iv6 | iii7 VI7 | ii7 V7 | I6 VI7 | ii7 V7',
    'IM7 | bIIIo | ii7 | V7 | IM7 I7 | IVM7 iv6 | iii7 VI7 | ii7 V7',
    'I6 | III7 | vi7 | v7 I7 | IVM7 | iv6 | iii7 VI7 | ii7 V7',
  ].map(changes),
  b: [
    'IVM7 | iv6 | iii7 | VI7 | ii7 | II7 | ii7 | V7',
    'vi7 | III7 | vi7 | II7 | ii7 | iv6 | iii7 VI7 | ii7 V7',
    'v7 | I7 | IVM7 | IV6 | vi7 | II7 | ii7 | V7',
  ].map(changes),
  asks: [
    [[0, 1.5, 0], [1.5, 0.5, 1], [2, 2, 2], [4, 3, 1]],
    [[0.5, 0.5, 0], [1, 1, 1], [2, 1, 2], [3, 1, 4], [4, 3, 3]],
    [[0, 3, 2], [3, 0.5, 1], [3.5, 0.5, 0], [4, 3.5, -1]],
    [[1, 0.5, 0], [1.5, 0.5, 1], [2, 1.5, 4], [3.5, 0.5, 3], [4, 2, 2], [6, 1.5, 0]],
  ],
  answers: [
    [[0, 1, 2], [1, 1, 1], [2, 2, 3], [4, 3.5, 1]],
    [[0, 2, 3], [2, 1, 2], [3, 1, 1], [4, 3.5, 0]],
    [[1, 1, 0], [2, 1, 2], [3, 1, 3], [4, 1.5, 2], [5.5, 0.5, 1], [6, 2, 0]],
  ],
  ends: [
    [[0, 1.5, 2], [1.5, 0.5, 1], [2, 1, 0], [3, 1, -1], [4, 3.5, 0]],
    [[0, 1, 1], [1, 1, 2], [2, 1, 1], [3, 1, -1], [4, 3.5, 0]],
    [[0, 2, 4], [2, 1, 2], [3, 1, 1], [4, 3.5, 0]],
  ],
};

/** The chord without what it stands on, because somebody else has that: each part of it as near as it can be to `middle`, from the bottom up. */
const closeTo = (chord: Chord, tonic: number, middle: number, parts: readonly number[]): number[] =>
  parts
    .map((part) => tonic + chord.root + chord.of[part]!)
    .map((note) => note + 12 * Math.round((middle - note) / 12))
    .sort((a, b) => a - b);

/** Everybody in their own time, by the hair that makes it somebody. */
const about = (rng: Rng, seconds: number): number => (rng.next() + rng.next() - 1) * seconds;

/** Four bars to begin with, the tune twice, something else, the tune, and two more until it has stopped ringing. */
const BARS = { before: 4, after: 2 };

/**
 * Piano, bass and brushes, and none of them wants to get anywhere. The left hand
 * keeps out of the way, the bass plays two to a bar, and where the tune takes a
 * breath there is something small and high.
 */
function slowTrio(seed: number, seconds: number): Score {
  const rng = createRng(seed);
  const notes: Played[] = [];
  const tonic = 60 + rng.pick([-2, 0, 1, 3, 5], 0);
  const tune = tuneIn(SLOW, rng);
  const sings = tonic + octaveFor(tune, tonic, 76);
  const beatS = (seconds - 4) / (4 * (BARS.before + 32 + BARS.after));
  const endsAt = 4 * (BARS.before + 32);
  // It slows down over the last bar, as far as it likes.
  const when = (beat: number): number => beatS * (swung(beat, 0.62) + 0.055 * Math.max(0, beat - endsAt + 4) ** 1.5);
  const play = (by: PlayerId, beat: number, beats: number, midi: number, loud: number, late = 0): void => {
    const at = Math.max(0, when(beat) + late);
    notes.push({ at, lasts: beats * beatS * 0.97, by, hz: midiToHz(midi), loud });
  };

  const sections: readonly { readonly of: Tune['a']; readonly from: number; readonly sung: boolean }[] = [
    { of: { bars: tune.a.bars.slice(4), sung: [] }, from: 0, sung: false },
    ...[tune.a, tune.a, tune.b, tune.a].map((of, i) => ({ of, from: 4 * (BARS.before + i * 8), sung: true })),
  ];
  sections.forEach(({ of: { bars, sung }, from }, which) => {
    const last = which === sections.length - 1;
    // The tune, a little behind everybody.
    const held: { readonly note: number; readonly from: number; readonly to: number }[] = [];
    const sing = (beat: number, beats: number, note: number, loud: number, late: number): void => {
      play('piano', from + beat, beats, note, loud, late);
      held.push({ note, from: beat, to: beat + beats });
    };
    sung.forEach(({ beat, beats, note, chord }, i) => {
      const isLong = beats >= 1.5;
      const arc = 0.78 + 0.16 * Math.sin((Math.PI * (beat % 16)) / 16);
      sing(beat, beats, sings + note, arc * (isLong ? 1 : 0.84) * rng.range(0.94, 1.04), 0.022 + about(rng, 0.018));
      // Under a long one, something it goes with; the last time round, more of it.
      if (isLong && rng.bool(last ? 0.95 : 0.55)) {
        const beside = [3, 4, 5, 8, 9].map((down) => note - down).filter((lower) => isIn(chord, lower));
        sing(beat, beats, sings + rng.pick(beside, note - 12), 0.44, 0.012);
      }
      // And where it takes a breath, a few up and out of the top of the chord.
      const gap = (sung[i + 1]?.beat ?? 32) - beat;
      if (isLong && gap >= 3 && rng.bool(0.5)) {
        const begins = rng.pick([1.5, 2], 2);
        const small = climb(chord, Math.max(note + 2, 82 - sings), 4);
        small.forEach((high, n) => play('piano', from + beat + begins + n / 3, n === 3 ? 1.6 : 0.5, sings + high, 0.28 - 0.03 * n, about(rng, 0.012)));
      }
    });

    bars.forEach((_, bar) => {
      const at = from + bar * 4;
      const [one, three] = [under(bars, bar * 4), under(bars, bar * 4 + 2)];
      const next = under(which + 1 < sections.length && bar === bars.length - 1 ? sections[which + 1]!.of.bars : bars, ((bar + 1) % bars.length) * 4);
      const low = (chord: Chord, part: number): number => {
        const note = tonic - 24 + chord.root + chord.of[part]!;
        return note - 12 * Math.ceil((note - 43) / 12);
      };

      // Two to a bar, and now and then a step that leads on.
      play('bass', at, 1.9, low(one, 0), 1, about(rng, 0.012));
      const leads = rng.bool(0.3);
      play('bass', at + 2, leads ? 0.95 : 1.9, low(three, three === one ? 2 : 0), 0.85, about(rng, 0.014));
      if (leads) play('bass', at + 3, 0.9, low(next, 0) + rng.pick([-1, 1, 2], 1), 0.7, about(rng, 0.014));

      // The left hand: what makes each chord that chord, and not much of it.
      const shape = one.of.length > 3 ? [1, 3] : [1, 2];
      const hand = (chord: Chord, beat: number, beats: number, loud: number): void => {
        closeTo(chord, tonic, 57, rng.bool(0.4) ? [...shape, 2] : shape).forEach((note, i) => {
          // Half a step under what the tune is holding it would rub. One step further down is as good, or else it is left to the others.
          const rubs = held.some((one) => one.note > note && (one.note - note) % 12 === 1 && one.from < beat - from + beats && one.to > beat - from);
          const goes = rubs ? note - 2 : note;
          const isHome = MAJOR.includes((((goes - tonic) % 12) + 12) % 12);
          if (!rubs || isHome) play('piano', beat, beats, goes, loud, 0.008 * i + about(rng, 0.01));
        });
      };
      const late = rng.bool(0.3) ? 0.5 : 0;
      hand(one, at + late, 2 - late, 0.34);
      if (three !== one) hand(three, at + 2, 1.9, 0.32);
      else if (rng.bool(0.6)) hand(one, at + rng.pick([2, 2.5, 3], 2.5), 1.2, 0.24);

      // Round and round, and a little harder on two and four.
      for (let beat = 0; beat < 4; beat += 1) {
        notes.push({ at: Math.max(0, when(at + beat) - 0.16 * beatS + about(rng, 0.015)), lasts: 0.6, by: 'swish', hz: 0.86 + 0.06 * (beat % 2), loud: beat % 2 ? 0.95 : 0.6 });
        if (beat % 2) {
          notes.push({ at: when(at + beat) + about(rng, 0.01), lasts: 0.2, by: 'tap', hz: 1, loud: rng.range(0.3, 0.5) });
          notes.push({ at: when(at + beat), lasts: 0.1, by: 'hat', hz: 1, loud: 0.55 });
          if (rng.bool(0.3)) notes.push({ at: when(at + beat + 0.5), lasts: 0.2, by: 'tap', hz: 1.06, loud: rng.range(0.14, 0.24) });
        }
      }
    });
  });

  // Home, and let it ring.
  const home = chordOf(rng.pick(['I6', 'IM7'], 'I6'));
  play('bass', endsAt, 7, tonic - 24, 0.9);
  [0, 7, 4 + 12, home.of[3]! + 12, home.of[3] === 11 ? 26 : 24].forEach((note, i) => play('piano', endsAt, 7.5, tonic - 12 + note, 0.4 - 0.02 * i, 0.035 * i));
  play('piano', endsAt + 2, 5, tonic + 26, 0.28, 0.1);
  play('piano', endsAt + 3, 5, tonic + 31, 0.24, 0.2);
  notes.push({ at: when(endsAt) + 0.02, lasts: 1.4, by: 'cymbal', hz: 0.9, loud: 0.4 });
  return { notes: inOrder(notes, seconds) };
}

/* ------------------------------------------------------------ the dance band */

const DANCE: Style = {
  a: [
    'I6 | VI7 | ii7 | V7 | I6 | VI7 | ii7 V7 | I6',
    'I6 | bIIIo | ii7 | V7 | iii7 | bIIIo | ii7 V7 | I6',
    'I6 | I6 | II7 | II7 | ii7 | V7 | I6 iv6 | I6',
  ].map(changes),
  b: [
    'III7 | III7 | VI7 | VI7 | II7 | II7 | V7 | V7',
    'IV6 | iv6 | I6 | VI7 | II7 | II7 | V7 | V7',
  ].map(changes),
  asks: [
    [[0, 1, 0], [1, 0.5, 1], [1.5, 1.5, 2], [3, 1, 4], [4, 2.5, 2]],
    [[0.5, 0.5, 0], [1, 0.5, 1], [1.5, 1, 2], [2.5, 0.5, 4], [3, 1, 5], [4, 3, 4]],
    [[0, 1.5, 4], [1.5, 0.5, 5], [2, 1.5, 4], [3.5, 0.5, 2], [4, 3, 1]],
  ],
  answers: [
    [[0, 0.5, 4], [0.5, 1, 4], [1.5, 0.5, 2], [2, 2, 1], [4, 1.5, 2], [5.5, 1.5, 0]],
    [[0, 1, 3], [1, 1, 2], [2, 0.5, 3], [2.5, 1.5, 1], [4, 3, 0]],
    [[1, 0.5, 2], [1.5, 0.5, 3], [2, 1, 4], [3, 1, 2], [4, 1, 1], [5, 2, 0]],
  ],
  ends: [
    [[0, 1, 4], [1, 0.5, 2], [1.5, 0.5, 1], [2, 1, 2], [3, 1, 1], [4, 2.5, 0]],
    [[0, 1.5, 2], [1.5, 0.5, 1], [2, 1, 0], [3, 1, -1], [4, 2.5, 0]],
  ],
};

/** A record goes round seventy-eight times a minute. */
const ONCE_ROUND_S = 60 / 78;

/**
 * A dance band in a hotel, a long time ago, and the needle in it. The saxophones
 * have the tune, then a trumpet with a mute in it, and whoever does not have it
 * says something where it takes a breath.
 */
function danceBand(seed: number, seconds: number): Score {
  const rng = createRng(seed);
  const notes: Played[] = [];
  const tonic = 60 + rng.pick([-2, 0, 3, 5], 0);
  const tune = tuneIn(DANCE, rng);
  const sings = tonic + octaveFor(tune, tonic, 74);
  const beatS = (seconds - 3) / (4 * 70);
  const when = (beat: number): number => 0.8 + beatS * swung(beat, 0.64);
  const play = (by: PlayerId, beat: number, beats: number, midi: number, loud: number, from?: number): void => {
    notes.push({ at: when(beat) + about(rng, 0.008), lasts: Math.max(0.08, beats * beatS - 0.05), by, hz: midiToHz(midi), loud, ...(from ? { from } : {}) });
  };
  /** One note of the tune, and what goes with it under it, so that it is one thing that moves. */
  const together = (by: PlayerId, beat: number, beats: number, { note, chord }: Pick<Sung, 'note' | 'chord'>, many: number, loud: number): void => {
    let pitch = note;
    for (let who = 0; who < many; who += 1) {
      play(by, beat, beats, sings + pitch, loud * (who ? 0.74 : 1), beats > 0.9 ? 60 : undefined);
      do pitch -= 1;
      while (!isIn(chord, pitch) || (who === 0 && note - pitch < 3));
    }
  };

  // The needle, all the way through, and somebody puts it down.
  notes.push({ at: 0, lasts: seconds, by: 'groove', hz: 1, loud: 1 }, { at: 0.03, lasts: 0.2, by: 'tap', hz: 0.55, loud: 1 });

  const form = [tune.a, tune.a, tune.b, tune.a];
  const chorus = [...form, ...form].map((of, i) => ({ ...of, from: 16 + i * 32, which: i }));
  const all = [{ bars: tune.a.bars.slice(4), sung: [] as readonly Sung[], from: 0, which: -1 }, ...chorus];
  for (const { bars, sung, from, which } of all) {
    bars.forEach((_, bar) => {
      const at = from + bar * 4;
      for (let beat = 0; beat < 4; beat += 1) {
        const chord = under(bars, bar * 4 + beat);
        if (beat % 2 === 0) {
          const low = tonic - 24 + chord.root + (beat === 2 && under(bars, bar * 4) === chord ? chord.of[2]! : 0);
          play('bass', at + beat, 0.9, low - 12 * Math.ceil((low - 45) / 12), 0.95);
        }
        // Four to the bar, and the second and the fourth are what they dance to.
        closeTo(chord, tonic, 56, [1, 3]).forEach((note) => play('guitar', at + beat, 0.5, note, beat % 2 ? 0.8 : 0.5));
        notes.push({ at: when(at + beat), lasts: 0.3, by: beat % 2 ? 'hat' : 'swish', hz: beat % 2 ? 1 : 1.3, loud: beat % 2 ? 0.8 : 0.5 });
      }
    });
    if (which < 0) {
      // Everybody, to say that it is about to begin.
      const calls: Figure = [[0, 1, 2], [1, 0.5, 4], [1.5, 1.5, 7], [3, 1, 6], [4, 1, 5], [5, 0.5, 4], [5.5, 2, 2]];
      over(bars, 0, calls, 2).forEach((one) => together('brass', one.beat, one.beats, one, 2, 0.85));
      over(bars, 8, [[0, 2, 1], [2, 2, 2], [4, 3, 3]], 2).forEach((one) => together('reeds', one.beat, one.beats, one, 3, 0.8));
      continue;
    }
    const second = which >= 4;
    const [leads, many] = second ? (which === 6 ? (['clarinet', 1] as const) : (['brass', which === 7 ? 2 : 1] as const)) : which === 2 ? (['clarinet', 1] as const) : (['reeds', 3] as const);
    // A clarinet goes over the top of everybody, as far up as it is still a clarinet.
    const higher = leads === 'clarinet' && sings + Math.max(...sung.map(({ note }) => note)) + 12 <= 89 ? 12 : 0;
    sung.forEach((one, i) => {
      together(leads, from + one.beat, one.beats, { note: one.note + higher, chord: one.chord }, many, leads === 'reeds' ? 0.8 : 1);
      const gap = (sung[i + 1]?.beat ?? 32) - one.beat;
      if (one.beats >= 2 && gap >= 3) {
        // Where the tune takes a breath.
        const [who, high] = leads === 'brass' ? (['clarinet', 81] as const) : (['brass', 69] as const);
        climb(one.chord, high - sings, 3).forEach((note, n) => play(who, from + one.beat + [2, 2.5, 3][n]!, n === 2 ? 0.9 : 0.45, sings + note, 0.55));
      }
    });
    // Under somebody who is on their own, the rest of them hold the chord.
    if (leads !== 'reeds') {
      bars.forEach((bar, n) => bar.forEach((chord, half) => {
        const beats = 4 / bar.length;
        closeTo(chord, tonic, 64, [1, 2, 3]).forEach((note) => play('reeds', from + n * 4 + half * 2, beats - 0.3, note, 0.34));
      }));
    }
  }

  const ends = 16 + 8 * 32;
  const home = chordOf('I6');
  [0, 0.5, 1].forEach((beat, i) => together('brass', ends + beat, i === 2 ? 2.6 : 0.4, { note: [7, 7, 12][i]!, chord: home }, 2, 0.95));
  closeTo(home, tonic, 64, [1, 2, 3]).forEach((note) => play('reeds', ends + 1, 2.6, note, 0.8));
  play('bass', ends + 1, 2, tonic - 24, 1);
  notes.push({ at: when(ends + 1), lasts: 1.4, by: 'cymbal', hz: 1, loud: 0.9 });
  return { notes: inOrder(notes, seconds), wavers: { cents: 7, everyS: ONCE_ROUND_S } };
}

/* -------------------------------------------------------------- and the rest */

/** What goes on for as long as it does. */
const all = (by: PlayerId, seconds: number, loud: number): Played => ({ at: 0, lasts: seconds, by, hz: 1, loud });

/** Two times down, and a fourth each time. It could go on for ever, and does. */
const FOUR = [86, 81, 84, 79];

/**
 * A music box, and the creek that it is standing beside. It is wound up at the
 * beginning, and by the end it is nearly run down.
 */
function fourNotes(_seed: number, seconds: number): Score {
  const notes: Played[] = [all('creek', seconds, 1)];
  let round = 1.2;
  while (round < seconds - 7) {
    const slow = 1 + 0.34 * (round / seconds) ** 2;
    FOUR.forEach((note, i) => notes.push({ at: round + i * 0.98 * slow, lasts: 2.6, by: 'tine', hz: midiToHz(note), loud: [1, 0.86, 0.94, 0.8][i]! }));
    round += 7.4 * slow;
  }
  return { notes: inOrder(notes, seconds) };
}

/** What is on every wire out there, and behind it a room with somebody in it, who moves their chair. */
function humInARoom(seed: number, seconds: number): Score {
  const rng = createRng(seed);
  const notes: Played[] = [all('hum', seconds, 1), all('room', seconds, 0.7)];
  for (let at = rng.range(20, 50); at < seconds - 5; at += rng.range(50, 110)) notes.push({ at, lasts: 0.95, by: 'chair', hz: rng.range(0.8, 0.95), loud: 0.22 });
  return { notes: inOrder(notes, seconds) };
}

function inOrder(notes: readonly Played[], seconds: number): readonly Played[] {
  return notes.filter(({ at }) => at >= 0 && at < seconds).sort((a, b) => a.at - b.at);
}

export const SCORES: Readonly<Record<RadioSound, (seed: number, seconds: number) => Score>> = {
  'slow-trio': slowTrio,
  // A transmitter that is on and has nothing to say is not one that is off.
  'between-records': (_, seconds) => ({ notes: [all('room', seconds, 0.05)] }),
  'station-name': (_, seconds) => ({ notes: [all('room', seconds, 0.07), { at: 1.1, lasts: 4, by: 'name', hz: 1, loud: 1 }] }),
  'dance-band': danceBand,
  // The last of it goes round and round with nothing in it, until somebody gets up.
  'run-out': (_, seconds) => ({ notes: [all('groove', seconds - 0.6, 1), { at: seconds - 0.62, lasts: 0.2, by: 'tap', hz: 0.6, loud: 0.8 }], wavers: { cents: 7, everyS: ONCE_ROUND_S } }),
  'hum-in-a-room': humInARoom,
  'four-notes': fourNotes,
};

/** What is to be heard once of the room that record is playing in. */
export const IN_THE_ROOM: Score = {
  notes: [
    { at: 1, lasts: 0.95, by: 'chair', hz: 1, loud: 1.4 },
    { at: 3.3, lasts: 4, by: 'words', hz: 1, loud: 1.2 },
  ],
};
