/**
 * The records that there are at the stations.
 *
 * Each is a way of playing: what it is played on, how fast, and what the left
 * hand does meanwhile. Which piece it is comes out of the seed of its airing, as
 * everything else here does (`tunes.ts`), so there is no end to them and none is
 * anybody's.
 */

import type { PlayerId } from './players.js';
import { createRng } from './rng.js';
import { ONCE_ROUND_SLOWLY_S, Sheet, all, goesEven, inOrder, laidOut, paced, type Bar, type Played, type Section, type Writes } from './score.js';
import { MAJOR, below, changes, chordOf, climb, closeTo, isIn, lowest, octaveFor, tuneIn, type Style, type Sung } from './tunes.js';

const written = (...list: readonly string[]) => list.map(changes);
/** The last of it, held until it has stopped ringing. */
const HOME = chordOf('I6');
const HOME_SAD = chordOf('vi5');

/* --------------------------------------------------- how a tune goes, by kind */

/** What anybody could sing. */
const SONG: Style = {
  a: written(
    'I5 | V7 | vi5 | IV5 | I5 | V7 | IV5 V7 | I5',
    'I5 | iii5 | IV5 | I5 | ii7 | V7 | I5 IV5 | I5',
    'I5 | IVM7 | I5 | vi5 | IV5 | ii7 | V7 | I5',
  ),
  b: written('IV5 | I5 | IV5 | I5 | vi5 | iii5 | ii7 | V7', 'vi5 | iii5 | IV5 | I5 | vi5 | II7 | ii7 | V7'),
  asks: [
    [[0, 2, 0], [2, 1, 1], [3, 1, 2], [4, 3, 1]],
    [[0, 1, 2], [1, 1, 1], [2, 2, 0], [4, 1, 1], [5, 2.5, 2]],
    [[1, 1, 0], [2, 1, 2], [3, 1, 4], [4, 2, 2], [6, 1.5, 1]],
  ],
  answers: [
    [[0, 1, 3], [1, 1, 2], [2, 2, 1], [4, 3.5, 0]],
    [[0, 2, 2], [2, 1, 3], [3, 1, 1], [4, 3, 1]],
  ],
  ends: [
    [[0, 1, 2], [1, 1, 1], [2, 1, 1], [3, 1, -1], [4, 3.5, 0]],
    [[0, 2, 2], [2, 2, 1], [4, 3.5, 0]],
  ],
};

/** One chord to a word, near enough, and everybody knows it. */
const HYMN: Style = {
  lifts: [4, 5],
  a: written('I5 | IV5 I5 | V5 | I5 | vi5 IV5 | I5 V5 | IV5 V7 | I5', 'I5 V5 | vi5 IV5 | I5 | V5 | I5 IV5 | ii5 V5 | I5 V7 | I5', 'I5 IV5 | I5 | IV5 I5 | V5 | I5 IV5 | I5 vi5 | ii5 V7 | I5'),
  b: written('V5 | I5 | V5 | I5 | IV5 | I5 vi5 | ii5 | V5', 'IV5 | I5 | ii5 | V5 | vi5 | IV5 | I5 ii5 | V5'),
  asks: [
    [[0, 1, 0], [1, 1, 1], [2, 1, 2], [3, 1, 0], [4, 2, 1], [6, 2, 2]],
    [[0, 2, 2], [2, 1, 1], [3, 1, 0], [4, 1, 1], [5, 1, 2], [6, 2, 1]],
    [[0, 1, 2], [1, 1, 2], [2, 1, 3], [3, 1, 2], [4, 2, 1], [6, 2, 0]],
  ],
  answers: [
    [[0, 1, 2], [1, 1, 3], [2, 1, 2], [3, 1, 1], [4, 2, 0], [6, 2, 1]],
    [[0, 1, 1], [1, 1, 2], [2, 2, 3], [4, 1, 2], [5, 1, 0], [6, 2, 1]],
  ],
  ends: [[[0, 1, 2], [1, 1, 1], [2, 1, 0], [3, 1, -1], [4, 4, 0]], [[0, 2, 1], [2, 1, 1], [3, 1, -1], [4, 4, 0]]],
};

/** For somebody who is driving, or not quite asleep. */
const SOFT: Style = {
  a: written('IM7 | vi7 | ii7 | V7 | iii7 | vi7 | ii7 V7 | IM7', 'IM7 | IVM7 | iii7 | vi7 | ii7 | V7 | IVM7 | IM7', 'IVM7 | iii7 | ii7 | IM7 | IVM7 | iii7 vi7 | ii7 V7 | IM7'),
  b: written('IVM7 | V7 | iii7 | vi7 | IVM7 | V7 | IM7 | I7', 'vi7 | iii7 | IVM7 | IM7 | vi7 | II7 | ii7 | V7'),
  asks: [
    [[0.5, 0.5, 0], [1, 0.5, 2], [1.5, 1.5, 4], [3, 1, 3], [4, 3, 2]],
    [[0, 1.5, 2], [1.5, 0.5, 1], [2, 1.5, 2], [3.5, 0.5, 4], [4, 3, 3]],
    [[1, 0.5, 4], [1.5, 1, 3], [2.5, 1.5, 2], [4, 2.5, 0]],
  ],
  answers: [
    [[0.5, 0.5, 3], [1, 1, 2], [2, 1, 1], [3, 1, 2], [4, 3, 0]],
    [[0, 1, 1], [1.5, 0.5, 2], [2, 2, 3], [4, 3, 1]],
  ],
  ends: [[[0, 1.5, 2], [1.5, 0.5, 1], [2, 1, 0], [3, 1, 1], [4, 3, 0]], [[0.5, 1, 4], [1.5, 1, 2], [2.5, 1.5, 1], [4, 3, 0]]],
};

/** By somebody who is on their own with a piano, a hundred and fifty years ago. */
const NOCTURNE: Style = {
  a: written('I5 | I5 | V7 | V7 | I5 | ii7 | V7 | I5', 'I5 | vi5 | ii7 | V7 | I5 I7 | IV5 iv6 | I5 V7 | I5', 'I5 | III7 | vi5 | II7 | ii7 | V7 | I5 V7 | I5'),
  b: written('IV5 | iv6 | I5 | VI7 | ii7 | V7 | iii5 VI7 | ii7 V7', 'vi5 | III7 | vi5 | vi5 | II7 | V5 | II7 | V7'),
  asks: [
    [[0, 3, 4], [3, 0.5, 3], [3.5, 0.5, 2], [4, 3.5, 1]],
    [[0, 2, 2], [2, 1.5, 4], [3.5, 0.5, 3], [4, 2, 2], [6, 2, 1]],
    [[1, 1, 0], [2, 1, 2], [3, 1, 4], [4, 3.5, 3]],
  ],
  answers: [
    [[0, 2, 3], [2, 1, 2], [3, 1, 1], [4, 3.5, 0]],
    [[0, 1.5, 1], [1.5, 0.5, 2], [2, 2, 3], [4, 3, 1]],
  ],
  ends: [[[0, 2, 2], [2, 1, 1], [3, 1, -1], [4, 4, 0]], [[0, 1, 4], [1, 1, 3], [2, 1, 2], [3, 1, 1], [4, 4, 0]]],
};
const NOCTURNE_SAD: Style = {
  ...NOCTURNE,
  isMinor: true,
  a: written('vi5 | vi5 | III7 | III7 | vi5 | ii5 | III7 | vi5', 'vi5 | ii5 | V7 | I5 | IV5 | ii5 | III7 | vi5'),
  b: written('I5 | V7 | I5 | IV5 | ii5 | vi5 | II7 | III7', 'IV5 | I5 | ii5 | vi5 | IV5 | I5 | ii5 | III7'),
};

/** Three to a bar, in a ballroom with the chairs already on the tables. */
const WALTZ: Style = {
  per: 3,
  a: written('I5 | I5 | V7 | V7 | V7 | V7 | I5 | I5', 'I6 | VI7 | ii7 | V7 | ii7 | V7 | I6 | I6', 'I5 | iii5 | IV5 | ii7 | I5 | V7 | I5 | I5'),
  b: written('IV5 | IV5 | I5 | I5 | II7 | II7 | V7 | V7', 'III7 | III7 | vi5 | vi5 | II7 | II7 | V7 | V7'),
  asks: [
    [[0, 2, 0], [2, 1, 1], [3, 3, 2]],
    [[0, 1, 2], [1, 1, 3], [2, 1, 4], [3, 2, 2], [5, 1, 1]],
    [[0, 3, 4], [3, 2, 2], [5, 1, 3]],
  ],
  answers: [
    [[0, 2, 3], [2, 1, 2], [3, 3, 1]],
    [[0, 1, 1], [1, 1, 2], [2, 1, 3], [3, 2.5, 1]],
  ],
  ends: [[[0, 1, 2], [1, 1, 1], [2, 1, -1], [3, 3, 0]], [[0, 2, 1], [2, 1, -1], [3, 3, 0]]],
};

/** A long straight road, and nobody else on it. */
const DUST: Style = {
  isMinor: true,
  a: written('vi5 | vi5 | IV5 | I5 | ii5 | vi5 | III7 | vi5', 'vi5 | V5 | IV5 | V5 | vi5 | I5 | ii5 III7 | vi5', 'vi5 | ii5 | vi5 | V5 | IV5 | I5 | III7 | vi5'),
  b: written('I5 | V5 | ii5 | vi5 | IV5 | I5 | II7 | III7', 'IV5 | I5 | V5 | vi5 | IV5 | I5 | ii5 | III7'),
  asks: [
    [[0, 1.5, 0], [1.5, 0.5, 2], [2, 2, 4], [4, 3.5, 2]],
    [[0, 3, 0], [3, 0.5, -1], [3.5, 0.5, 0], [4, 3.5, 1]],
    [[0, 0.5, 0], [0.5, 0.5, 1], [1, 2, 2], [3, 1, 1], [4, 3.5, 0]],
  ],
  answers: [
    [[0, 2, 2], [2, 1, 1], [3, 1, 0], [4, 3.5, -2]],
    [[0, 1, 1], [1, 1, 2], [2, 2, 1], [4, 3.5, 0]],
  ],
  ends: [[[0, 2, 1], [2, 1, 0], [3, 1, -1], [4, 3.5, 0]], [[0, 3, 2], [3, 1, -1], [4, 3.5, 0]]],
};

/** What they have in the jukebox. */
const COUNTRY: Style = {
  a: written('I5 | I5 | IV5 | I5 | I5 | V7 | V7 | I5', 'I5 | IV5 | I5 | V7 | I5 | IV5 | I5 V7 | I5', 'I5 | I7 | IV5 | IV5 | I5 | V7 | I5 IV5 | I5'),
  b: written('IV5 | IV5 | I5 | I5 | II7 | II7 | V7 | V7', 'IV5 | I5 | IV5 | I5 | IV5 | I5 | II7 | V7'),
  asks: [
    [[0, 1, 0], [1, 1, 2], [2, 1.5, 4], [3.5, 0.5, 2], [4, 3, 2]],
    [[0, 2, 2], [2, 1, 1], [3, 1, 0], [4, 3, 1]],
    [[1, 0.5, 2], [1.5, 0.5, 4], [2, 2, 5], [4, 1, 4], [5, 2, 2]],
  ],
  answers: [
    [[0, 1, 4], [1, 1, 2], [2, 1, 1], [3, 1, 2], [4, 3, 0]],
    [[0, 1.5, 1], [1.5, 0.5, 2], [2, 2, 3], [4, 3, 1]],
  ],
  ends: [[[0, 1, 2], [1, 1, 1], [2, 1, 1], [3, 1, -1], [4, 3, 0]], [[0, 2, 4], [2, 1, 2], [3, 1, 1], [4, 3, 0]]],
};

/** Loud, and not meant for anybody in particular. */
const MARCH: Style = {
  isMinor: true,
  a: written('vi5 | vi5 | III7 | vi5 | ii5 | vi5 | III7 | vi5', 'vi5 | ii5 | vi5 | III7 | vi5 | I5 | ii5 III7 | vi5'),
  b: written('I5 | V7 | I5 | III7 | vi5 | ii5 | vi5 | III7', 'IV5 | I5 | V7 | I5 | IV5 | vi5 | III7 | III7'),
  asks: [
    [[0, 1.5, 0], [1.5, 0.5, 1], [2, 1, 2], [3, 1, 4], [4, 1.5, 2], [5.5, 0.5, 1], [6, 2, 0]],
    [[0, 0.5, 4], [0.5, 0.5, 4], [1, 1, 4], [2, 1, 2], [3, 1, 4], [4, 3, 2]],
    [[0, 1, 0], [1, 1, 0], [2, 0.5, 1], [2.5, 0.5, 2], [3, 1, 3], [4, 3, 4]],
  ],
  answers: [
    [[0, 1, 3], [1, 0.5, 2], [1.5, 0.5, 1], [2, 1, 2], [3, 1, 0], [4, 3, 1]],
    [[0, 1.5, 2], [1.5, 0.5, 2], [2, 1, 1], [3, 1, 2], [4, 3, 0]],
  ],
  ends: [[[0, 1, 2], [1, 1, 1], [2, 1, 0], [3, 1, -1], [4, 3, 0]], [[0, 1.5, 4], [1.5, 0.5, 2], [2, 1, 1], [3, 1, -1], [4, 3, 0]]],
};

/* -------------------------------------------------------------- what they share */

/** The tune as it is written, for whoever has it. */
function sing(section: Section, high: number, how: (one: Sung, note: number, isLong: boolean, next: number) => void): void {
  section.sung.forEach((one, i) => how(one, high + one.note, one.beats >= 1.5, (section.sung[i + 1]?.beat ?? section.from + section.bars.length * 4) - one.beat));
}

/** Louder in the middle of a line than at either end of it. */
const swells = (beat: number, over: number): number => 0.82 + 0.18 * Math.sin((Math.PI * (beat % over)) / over);

/** So much is under it, and it is not to rub: nothing half a step from what is being sung. */
const keepsClear = (notes: readonly number[], sung: readonly number[]): number[] => notes.filter((note) => !sung.some((high) => Math.abs(high - note) % 12 === 1));

/** What is being sung in that bar, and is not only on its way past. */
const over = (section: Section, bar: Bar, high: number, per = 4): number[] => section.sung.filter(({ beat, beats }) => beats >= 1 && beat < bar.at + per && beat + beats > bar.at).map(({ note }) => high + note);

/* ------------------------------------------------------------------ the loops */

const LOOPS = written('ii7 | V7 | IM7 | vi7', 'IVM7 | iii7 | ii7 | IM7', 'IM7 | vi7 | IVM7 | iv6', 'vi7 | ii7 | IVM7 | iii7', 'IVM7 | IM7 | ii7 | vi7');

/**
 * Four bars of something, on a piece of tape with its two ends stuck together.
 * It is the same every time it comes round. What there is with it comes and goes.
 */
export const tapeLoop: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const bars = rng.pick(LOOPS, LOOPS[0]!);
  const tonic = 60 + rng.pick([-5, -3, -1, 0, 2], 0);
  const { rounds, beatS } = goesEven(seconds - 6, rng.range(66, 77), 16);
  const sheet = (): Sheet => new Sheet(rng, beatS, { begins: 0, swings: 0.58, loose: 0.016 });
  const [keys, high, low, beaten] = [sheet(), sheet(), sheet(), sheet()];

  const where = rng.pick([62, 64, 66], 64);
  const again = rng.pick([1.5, 2.5, 3], 2.5);
  // A few notes that are nearly a tune: two of them asked, and one that comes back.
  const few = [[0.5, 0, 1], [1.5, 1, 1.5], [3, 2, 2], [4.5, 1, 3]].filter(() => rng.bool(0.85));
  bars.forEach(([chord], bar) => {
    const at = bar * 4;
    closeTo(chord!, tonic, where, [1, 2, 3]).forEach((note, i) => {
      keys.play('electric-piano', at, again, note, 0.62 - 0.05 * i, { late: 0.012 * i });
      keys.play('electric-piano', at + again, 4 - again, note, 0.36, { late: 0.008 * i });
    });
    keys.play('electric-piano', at, 3.8, lowest(chord!, tonic, 43), 0.5);
    low.play('bass', at, 2.2, lowest(chord!, tonic, 31), 1);
    low.play('bass', at + 2.5, 1.3, lowest(chord!, tonic, 31, rng.pick([0, 2], 2)), 0.72);
    if (bar % 2 === 0) for (const [beat, n, beats] of few) high.play('electric-piano', at + beat!, beats!, climb(bars[bar + (beat! < 4 ? 0 : 1)]![0]!, 76 - tonic, 4)[n!]! + tonic, 0.6);
    beaten.hit('kick', at, 0.9);
    beaten.hit('kick', at + 2.5, 0.62);
    for (const beat of [1, 3]) beaten.hit('tap', at + beat, 0.9, 1.25);
    for (let beat = 0; beat < 4; beat += 0.5) beaten.hit('hat', at + beat, beat % 1 ? 0.5 : 0.3);
  });

  const notes: Played[] = [all('tape', seconds, 0.5)];
  for (let n = 0; n < rounds; n += 1) {
    const on = [keys, ...(n >= 1 && n % 4 !== 3 ? [high] : []), ...(n >= 2 && n < rounds - 1 ? [low] : []), ...(n >= 3 && n % 8 !== 7 && n < rounds - 2 ? [beaten] : [])];
    for (const layer of on) for (const note of layer.notes) notes.push({ ...note, at: 1.5 + n * 16 * beatS + note.at });
  }
  return { notes: inOrder(notes, seconds - 0.3), wavers: { cents: 8, everyS: 2.7 } };
};

/* -------------------------------------------------------------------- guitars */

/** Somebody sitting on the edge of a bed. The thumb goes from one string to another and back, and the tune is on top. */
export const quietGuitar: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, 0, 2], 0);
  const tune = tuneIn(SONG, rng);
  const { form, beatS } = paced(seconds, ['iAABA', 'iAABAb', 'iAABAa', 'iAABABA'], [74, 90], 5);
  const on = new Sheet(rng, beatS, { begins: 0.6, loose: 0.012 });
  const high = tonic + octaveFor(tune, tonic, 69);
  const { sections, ends } = laidOut(tune, form);
  const fingers = rng.pick([[1, 2, 0, 2], [2, 1, 2, 0], [0, 2, 1, 2]], [1, 2, 0, 2]);
  for (const section of sections) {
    sing(section, high, ({ beat, beats, chord }, note, isLong) => {
      on.play('picked', beat, beats + 0.6, note, 0.95 * swells(beat - section.from, 16));
      if (isLong && section.isLast) on.play('picked', beat, beats, below(chord, note - tonic, 1)[0]! + tonic, 0.4, { late: 0.014 });
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      for (let beat = 0; beat < 4; beat += 1) {
        const chord = beat < 2 ? bar.chord : bar.then;
        const [third, fifth] = [lowest(chord, tonic, 48, 1), lowest(chord, tonic, 48, 2)];
        // A string rings for as long as the hand that holds it down stays where it is.
        const rings = (beats: number): number => Math.min(beats, (bar.then === bar.chord || beat > 1 ? 4 : 2) - beat);
        on.play('picked', bar.at + beat, rings(1.5), beat % 2 ? (beat === 1 || keepsClear([third], sung).length === 0 ? fifth : third) : lowest(chord, tonic, 41), beat % 2 ? 0.42 : 0.6);
        const inner = keepsClear(climb(chord, 56 - tonic, 3).map((note) => note + tonic), sung);
        const note = inner[fingers[beat]! % Math.max(1, inner.length)];
        if (note !== undefined && (section.sung.length === 0 || rng.bool(0.8))) on.play('picked', bar.at + beat + 0.5, rings(1.7) - 0.5, note, 0.3);
      }
    }
  }
  [0, 2, 1].forEach((part, i) => on.play('picked', ends, 7, lowest(HOME, tonic, [41, 48, 56][i]!, part), 0.5, { late: 0.05 * i }));
  on.play('picked', ends, 7, tonic + 12, 0.6, { late: 0.16 });
  return { notes: inOrder([...on.notes, { ...all('groove', seconds, 0.1) }], seconds), wavers: { cents: 3, everyS: ONCE_ROUND_SLOWLY_S } };
};

/** Low strings, and an amplifier that goes up and down. Whoever has the brushes has nowhere to be. */
export const dustyGuitar: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, -1, 0], 0);
  const tune = tuneIn(DUST, rng);
  const { form, beatS } = paced(seconds, ['iAABA', 'iAAbA', 'iAABAa', 'iAABABA'], [64, 78], 6);
  const on = new Sheet(rng, beatS, { begins: 0.5, swings: 0.58, loose: 0.014 });
  const high = tonic + octaveFor(tune, tonic, 55);
  const { sections, ends } = laidOut(tune, form);
  for (const section of sections) {
    sing(section, high, ({ beat, beats }, note, isLong, next) => {
      on.play('twang', beat, Math.min(next + 0.3, beats + 1), note, 1.12 * swells(beat - section.from, 16), isLong ? { from: rng.pick([0, 0, 100], 0), slides: 0.11 } : {});
    });
    for (const bar of section.bars) {
      on.play('bass', bar.at, 1.8, lowest(bar.chord, tonic, 31), 0.72);
      on.play('bass', bar.at + 2, 1.8, lowest(bar.then, tonic, 31, bar.then === bar.chord ? 2 : 0), 0.55);
      const sung = over(section, bar, high);
      const chord = keepsClear(climb(bar.chord, 62 - tonic, 3).map((note) => note + tonic), sung);
      // On the third, all of it, from the bottom up; by themselves they take it apart.
      if (section.sung.length > 0) chord.forEach((note, i) => on.play('picked', bar.at + 2, 2, note, 0.26, { late: 0.022 * i }));
      else [0, 0.5, 1, 1.5, 2, 2.5, 3].forEach((beat, i) => on.play('twang', bar.at + beat, 1.6, climb(beat < 2 ? bar.chord : bar.then, 52 - tonic, 4)[[0, 1, 2, 3, 2, 1, 2][i]!]! + tonic, 0.44));
      for (let beat = 0; beat < 4; beat += 1) {
        on.hit('swish', bar.at + beat - 0.1, beat % 2 ? 0.55 : 0.34, 0.9);
        if (beat % 2) on.hit('tap', bar.at + beat, 0.55, 0.92);
      }
    }
  }
  const home = [lowest(HOME_SAD, tonic, 45), lowest(HOME_SAD, tonic, 45) + 7, lowest(HOME_SAD, tonic, 45) + 12, lowest(HOME_SAD, tonic, 45) + 15];
  home.forEach((note, i) => on.play('twang', ends, 7, note, 0.55, { late: 0.06 * i }));
  on.play('bass', ends, 6, lowest(HOME_SAD, tonic, 31), 0.9);
  return { notes: inOrder(on.notes, seconds) };
};

/**
 * A guitar, a long way down a hall with a hard floor, and the tape that it is on.
 * There are two chords in it, or four, and each has all the time it wants.
 */
export const drownedGuitar: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, -2, 0, 2], 0);
  const all4 = rng.pick(written('IVM7 | I5 | vi7 | IVM7', 'vi7 | IVM7 | I5 | V5', 'IM7 | IVM7 | IM7 | iv6', 'IVM7 | V5 | vi7 | iii7'), changes('IVM7 | I5 | vi7 | IVM7'));
  const { rounds, beatS } = goesEven(seconds - 12, rng.range(54, 64), 32);
  const on = new Sheet(rng, beatS, { begins: 0.8, loose: 0.03 });
  const order = rng.pick([[0, 2, 1, 3], [0, 1, 2, 3], [0, 3, 2, 1]], [0, 2, 1, 3]);
  // Five notes, and where they go. They are in no hurry to be anywhere else the next time.
  const line = Array.from({ length: 5 }, (_, i) => ({ beat: [0, 3, 6, 9, 12][i]! + rng.pick([0, 0.5, 1], 0), step: rng.int(0, 4) }));
  for (let round = 0; round < rounds; round += 1) {
    all4.forEach(([chord], n) => {
      const at = round * 32 + n * 8;
      on.play('drowned', at, 7.6, lowest(chord!, tonic, 41), 0.85);
      if (round > 0) on.play('drowned', at + 4, 4, lowest(chord!, tonic, 41, 2), 0.5);
      // What the bass has, the seventh is not to be beside.
      const strings = climb(chord!, 57 - tonic, 8).filter((note) => chord!.of[3] !== 11 || (note - chord!.root) % 12 !== 0).map((note) => note + tonic);
      for (let beat = 0; beat < 8; beat += 1) {
        if (round === 0 && beat > 5) continue;
        on.play('drowned', at + beat, Math.min(3, 8.3 - beat), strings[order[beat % 4]! + (beat > 3 && beat % 4 === 3 ? 1 : 0)]!, 0.46 - 0.05 * (beat % 2));
      }
    });
    if (round % 3 !== 0) {
      for (const { beat, step } of line) for (const half of [0, 16]) {
        const [chord] = all4[Math.floor((half + beat) / 8) % 4]!;
        on.play('drowned', round * 32 + half + beat, Math.min(5, 8.3 - (beat % 8)), climb(chord!, 71 - tonic, 5)[step]! + tonic, 0.62);
      }
    }
  }
  on.play('drowned', rounds * 32, 10, lowest(all4[0]![0]!, tonic, 41), 0.8);
  return { notes: inOrder([all('tape', seconds, 0.85), ...on.notes], seconds - 0.2), wavers: { cents: 7, everyS: 3.9 } };
};

/* -------------------------------------------------------------------- country */

/** It is not struck but leaned on, and it gets to where it is going from somewhere else. */
export const steelGuitar: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, 0, 2, 4], 0);
  const tune = tuneIn(COUNTRY, rng);
  const { form, beatS } = paced(seconds, ['iAABA', 'iAABAa', 'iAABABA', 'iAABAABA'], [66, 80], 5);
  const on = new Sheet(rng, beatS, { begins: 0.4, swings: 0.6, loose: 0.01 });
  const high = tonic + octaveFor(tune, tonic, 74);
  const { sections, ends } = laidOut(tune, form);
  let last = 0;
  for (const section of sections) {
    sing(section, high, ({ beat, beats, chord }, note, isLong, next) => {
      const from = last ? Math.max(-300, Math.min(300, (note - last) * 100)) : 200;
      const slide = { from: isLong && Math.abs(from) < 100 ? 200 : from, slides: isLong ? 0.2 : 0.09 };
      on.play('steel', beat, Math.min(next, beats + 0.4), note, 0.95 * swells(beat - section.from, 16), slide);
      // Two strings at once, and the other one goes along.
      if (isLong) on.play('steel', beat, beats, below(chord, note - tonic, 1)[0]! + tonic, 0.5, slide);
      last = note;
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      for (const [beat, chord] of [[0, bar.chord], [2, bar.then]] as const) {
        on.play('bass', bar.at + beat, 1.6, lowest(chord, tonic, 31, beat === 2 && bar.then === bar.chord ? 2 : 0), 0.95);
        keepsClear(climb(chord, 55 - tonic, 4).map((note) => note + tonic), sung).forEach((note, i) => {
          on.play('picked', bar.at + beat + 1, 0.9, note, 0.32, { late: 0.009 * i });
          if (rng.bool(0.5)) on.play('picked', bar.at + beat + 1.5, 0.5, note, 0.16, { late: -0.006 * i });
        });
        on.hit('tap', bar.at + beat + 1, 0.5, 1.1);
        on.hit('swish', bar.at + beat, 0.5, 1.1);
      }
    }
    // Where nobody is singing it talks to itself.
    if (section.sung.length === 0) for (const bar of section.bars.filter(({ n }) => n % 2 === 0)) {
      const goes = climb(bar.chord, 72 - tonic, 2).map((note) => note + tonic);
      goes.forEach((note) => on.play('steel', bar.at + 1, 5.5, note, 0.5, { from: 200, slides: 0.3 }));
    }
  }
  below(chordOf('I5'), 12, 2).concat(12).forEach((note) => on.play('steel', ends, 5, note + tonic + (high - tonic > 12 ? 12 : 0), 0.5, { from: -200, slides: 0.4 }));
  on.play('bass', ends, 4, lowest(chordOf('I5'), tonic, 31), 0.9);
  return { notes: inOrder(on.notes, seconds) };
};

/** Two steps and a good floor. The fiddle has it first. */
export const twoStep: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, 0, 2], 0);
  const tune = tuneIn(COUNTRY, rng);
  const { form, beatS } = paced(seconds, ['iAABAAB', 'iAABAABA', 'iAABAABAA', 'iAABAABABA', 'iAABAABAABA'], [176, 204], 3);
  const on = new Sheet(rng, beatS, { begins: 0.3, swings: 0.56, loose: 0.006 });
  const { sections, ends } = laidOut(tune, form);
  const [fiddle, steel, electric] = [tonic + octaveFor(tune, tonic, 77), tonic + octaveFor(tune, tonic, 74), tonic + octaveFor(tune, tonic, 64)];
  for (const section of sections) {
    const turn = section.which <= 4 ? 0 : section.which <= 7 ? 1 : 2;
    const [who, high] = section.is === 'B' ? (['steel', steel] as const) : turn === 1 ? (['twang', electric] as const) : (['fiddle', fiddle] as const);
    sing(section, high, ({ beat, beats, chord }, note, isLong, next) => {
      on.play(who, beat, Math.min(next, beats + 0.2), note, swells(beat - section.from, 16), who === 'twang' ? {} : { from: isLong ? 100 : 0, slides: 0.06 });
      if (who === 'fiddle' && (isLong || turn === 2)) on.play('fiddle', beat, beats, below(chord, note - tonic, 1)[0]! + tonic, 0.5);
      // Somebody has something to say to that.
      if (isLong && next >= 3) climb(chord, 74 - tonic, 3).forEach((answer, i) => on.play(who === 'steel' ? 'fiddle' : 'steel', beat + 2 + i * 0.5, i === 2 ? 1 : 0.5, answer + tonic, 0.4));
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      on.play('bass', bar.at, 1, lowest(bar.chord, tonic, 31), 1);
      on.play('bass', bar.at + 2, 1, lowest(bar.then, tonic, 31, bar.then === bar.chord ? 2 : 0), 0.9);
      for (const beat of [1, 3]) {
        keepsClear(closeTo(beat === 1 ? bar.chord : bar.then, tonic, 60, [0, 1, 2]), sung).forEach((note) => on.play('guitar', bar.at + beat, 0.45, note, 0.85));
        on.hit('tap', bar.at + beat, 1.5, 1.15);
      }
      on.hit('kick', bar.at, 0.5);
      on.hit('kick', bar.at + 2, 0.45);
      for (let beat = 0; beat < 4; beat += 0.5) on.hit('hat', bar.at + beat, beat % 1 ? 0.42 : 0.66);
    }
  }
  [0, 1].forEach((beat) => closeTo(chordOf('I5'), tonic, 72, [0, 1, 2]).forEach((note) => on.play('fiddle', ends + beat * 2, beat ? 2 : 0.4, note, 0.5)));
  on.play('bass', ends, 0.8, tonic - 24, 1);
  on.play('bass', ends + 2, 2, tonic - 24, 1);
  return { notes: inOrder(on.notes, seconds) };
};

/* ------------------------------------------------------------- late, and slow */

/** Three to every beat of it, an organ that somebody has left on, and a saxophone that comes in when it feels like it. */
export const slowSoul: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, -2, 0], 0);
  const tune = tuneIn({ ...SOFT, a: written('I6 | III7 | vi7 | I7 | IVM7 | iv6 | I6 V7 | I6', 'I6 | vi7 | ii7 | V7 | I6 I7 | IVM7 iv6 | I6 V7 | I6', 'I6 | I7 | IV6 | iv6 | I6 | VI7 | ii7 V7 | I6') }, rng);
  const { form, beatS } = paced(seconds, ['iAABA', 'iAABAa', 'iAABaBA', 'iAABAaBA'], [52, 66], 6);
  const on = new Sheet(rng, beatS, { begins: 0.6, swings: 2 / 3, loose: 0.012 });
  const high = tonic + octaveFor(tune, tonic, 64);
  const { sections, ends } = laidOut(tune, form);
  for (const section of sections) {
    sing(section, high, ({ beat, beats }, note, isLong, next) => {
      on.play('saxophone', beat, Math.min(next - 0.05, beats), note, swells(beat - section.from, 16), { from: isLong ? 110 : 40, slides: isLong ? 0.14 : 0.06, late: 0.03 });
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      for (const [beat, chord] of [[0, bar.chord], [2, bar.then]] as const) {
        if (beat === 0 || bar.then !== bar.chord) keepsClear(closeTo(chord, tonic, 65, [1, 2, 3]), sung).forEach((note) => on.play('organ', bar.at + beat, bar.then !== bar.chord ? 1.95 : 3.95, note, section.sung.length ? 0.4 : 0.66));
        const three = keepsClear(closeTo(chord, tonic, 67, [1, 2, 3]), sung);
        for (let n = 0; n < 6; n += 1) three.forEach((note) => on.play('piano', bar.at + beat + n / 3, 0.3, note, n % 3 ? 0.15 : 0.22));
        on.play('bass', bar.at + beat, beat ? 1.2 : 1.6, lowest(chord, tonic, 31), 1);
        on.play('guitar', bar.at + beat + 1, 0.3, closeTo(chord, tonic, 70, [1])[0]!, 0.9);
        on.play('guitar', bar.at + beat + 1, 0.3, closeTo(chord, tonic, 66, [3])[0]!, 0.8);
        on.hit('kick', bar.at + beat, 0.85);
        on.hit('snare', bar.at + beat + 1, 0.85, 0.96);
      }
      on.play('bass', bar.at + 1.5, 0.35, lowest(bar.chord, tonic, 31, 2), 0.6);
      on.play('bass', bar.at + 3.5, 0.35, lowest(bar.next, tonic, 31) + rng.pick([-1, 1, 2], -1), 0.7);
      on.hit('kick', bar.at + 1.5, 0.5);
      for (let beat = 0; beat < 12; beat += 1) on.hit('hat', bar.at + beat / 3, beat % 3 ? 0.44 : 0.75);
    }
    // The organ has the next one by itself.
    if (section.sung.length === 0 && section.is !== 'i') for (const bar of section.bars) climb(bar.chord, 72 - tonic, 4).forEach((note, i) => on.play('organ', bar.at + [0, 1, 1.5, 2][i]!, i === 3 ? 1.8 : 0.8, note + tonic, 0.7));
  }
  closeTo(HOME, tonic, 65, [0, 1, 2, 3]).forEach((note) => on.play('organ', ends, 4.5, note, 0.5));
  on.play('bass', ends, 4, lowest(HOME, tonic, 31), 1);
  on.hit('cymbal', ends, 0.5);
  return { notes: inOrder([all('groove', seconds, 0.34), ...on.notes], seconds), wavers: { cents: 4, everyS: ONCE_ROUND_SLOWLY_S } };
};

/** What there is on at that hour. Nobody has ever asked what it is called. */
export const softBand: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -3, -1, 0, 2, 4], 0);
  const tune = tuneIn(SOFT, rng);
  const { form, beatS } = paced(seconds, ['iAA', 'iAAB', 'iAABA', 'iAABAb', 'iAABABA', 'iAABAaBA'], [78, 96], 6);
  const on = new Sheet(rng, beatS, { begins: 0.5, swings: 0.52, loose: 0.007 });
  const who: PlayerId = rng.pick(['saxophone', 'flute', 'twang'] as const, 'saxophone');
  const high = tonic + octaveFor(tune, tonic, who === 'flute' ? 79 : who === 'twang' ? 67 : 66);
  const { sections, ends } = laidOut(tune, form);
  const pushes = rng.pick([1.5, 2.5], 2.5);
  for (const section of sections) {
    sing(section, high, ({ beat, beats }, note, isLong, next) => {
      on.play(who, beat, Math.min(next - 0.04, beats), note, (who === 'twang' ? 1.25 : 0.95) * swells(beat - section.from, 16), { from: isLong && who !== 'flute' ? 70 : 0, slides: 0.08 });
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      const [one, two] = [keepsClear(closeTo(bar.chord, tonic, 62, [1, 2, 3]), sung), keepsClear(closeTo(bar.then, tonic, 62, [1, 2, 3]), sung)];
      one.forEach((note, i) => on.play('electric-piano', bar.at, pushes, note, 0.38, { late: 0.006 * i }));
      two.forEach((note, i) => on.play('electric-piano', bar.at + pushes, 4 - pushes, note, 0.28, { late: 0.006 * i }));
      on.play('bass', bar.at, 1.4, lowest(bar.chord, tonic, 31), 0.85);
      on.play('bass', bar.at + 1.5, 0.45, lowest(bar.chord, tonic, 31), 0.5);
      on.play('bass', bar.at + 2, 1.4, lowest(bar.then, tonic, 31, bar.then === bar.chord ? 2 : 0), 0.85);
      on.play('bass', bar.at + 3.5, 0.45, lowest(bar.next, tonic, 31), 0.6);
      if (section.is !== 'i') {
        on.hit('kick', bar.at, 0.8);
        on.hit('kick', bar.at + 2.5, 0.6);
        for (const beat of [1, 3]) on.hit('snare', bar.at + beat, 0.9, 0.92);
      }
      for (let beat = 0; beat < 4; beat += 0.5) on.hit('hat', bar.at + beat, beat % 1 ? 0.4 : 0.62);
      if (section.is.toLowerCase() === 'b' || section.isLast) keepsClear(closeTo(bar.chord, tonic, 69, [1, 2]), sung).forEach((note) => on.play('strings', bar.at, 3.9, note, 0.34));
    }
    if (section.sung.length === 0 && section.is !== 'i') for (const bar of section.bars) if (bar.n % 2 === 0) climb(bar.chord, 72 - tonic, 4).forEach((note, i) => on.play('electric-piano', bar.at + 2 + i * 0.5, 1.4, note + tonic, 0.5));
  }
  closeTo(chordOf('IM7'), tonic, 64, [1, 2, 3]).forEach((note) => on.play('electric-piano', ends, 6, note, 0.5));
  on.play('bass', ends, 5, lowest(chordOf('IM7'), tonic, 31), 1);
  on.hit('cymbal', ends, 0.5);
  return { notes: inOrder(on.notes, seconds) };
};

/** A left hand that never stops and a right one that thinks about it, and nobody has turned it up. */
export const nightPiano: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const sad = rng.bool(0.45);
  const tonic = 60 + rng.pick(sad ? [-2, 0, 3, 5] : [-4, -2, 1, 3], 0);
  const tune = tuneIn(sad ? NOCTURNE_SAD : NOCTURNE, rng);
  const isShort = seconds < 60;
  const { form, beatS } = paced(seconds, isShort ? ['A'] : ['iA', 'iAA', 'iAB', 'iAAB', 'iAABA', 'iAABAB', 'iAABABA'], [50, 64], isShort ? 3 : 7);
  // It waits at the end of every line, and makes up for it after.
  const on = new Sheet(rng, beatS, { begins: 0.7, loose: 0.014 });
  const waits = (beat: number): number => 0.16 * beatS * Math.sin((Math.PI * 2 * (beat - 11)) / 16);
  const high = tonic + octaveFor(tune, tonic, 74);
  const { sections, ends } = laidOut(tune, form);
  for (const section of sections) {
    sing(section, high, ({ beat, beats, chord }, note, isLong, next) => {
      const loud = 0.95 * swells(beat - section.from, 16);
      // Leaned on from above, now and then, in the way that they had.
      if (isLong && beats >= 2 && rng.bool(0.3)) {
        on.play('piano', beat, 0.25, note + (MAJOR.includes((((note + 2 - tonic) % 12) + 12) % 12) ? 2 : 1), loud * 0.5, { late: waits(beat) });
        on.play('piano', beat, beats + 0.5, note, loud, { late: waits(beat) + 0.11 });
      } else on.play('piano', beat, Math.max(beats, next) + 0.3, note, loud, { late: waits(beat) + 0.02 });
      if (isLong && section.isLast) on.play('piano', beat, beats, below(chord, note - tonic, 1)[0]! + tonic, loud * 0.5, { late: waits(beat) });
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high);
      for (const [half, chord] of [[0, bar.chord], [2, bar.then]] as const) {
        const low = lowest(chord, tonic, 38);
        // Up from the bottom and part of the way back.
        const hand = [low, ...climb(chord, low + 5 - tonic, 3).map((note) => note + tonic)];
        [0, 1, 2, 3].forEach((step, i) => {
          const note = hand[half === 2 && bar.then === bar.chord ? [1, 3, 2, 3][i]! : step]!;
          if (i > 0 && keepsClear([note], sung).length === 0) return;
          on.play('piano', bar.at + half + i * 0.5, i === 0 ? 2.4 : 1, note, i === 0 ? 0.54 : 0.3, { late: waits(bar.at + half + i * 0.5) });
        });
      }
    }
  }
  const home = sad ? HOME_SAD : chordOf('I5');
  const low = lowest(home, tonic, 38);
  [low, low + 7, low + 12, low + (sad ? 15 : 16), low + 24].forEach((note, i) => on.play('piano', ends, isShort ? 2.6 : 6, note, 0.45, { late: 0.09 * i }));
  return { notes: inOrder(on.notes, seconds) };
};

/** An orchestra of the lighter sort, playing for ships. */
export const lateWaltz: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-3, 0, 2, 5], 0);
  const tune = tuneIn(WALTZ, rng);
  const { form, beatS } = paced(seconds, ['iAABAAB', 'iAABAABA', 'iAABAABAA', 'iAABAABABA'], [98, 118], 5, 3);
  const on = new Sheet(rng, beatS, { begins: 0.5, loose: 0.012 });
  const high = tonic + octaveFor(tune, tonic, 74);
  const { sections, ends } = laidOut(tune, form, 3);
  for (const section of sections) {
    const isFlute = section.is === 'B' || section.which === 5;
    section.sung.forEach(({ beat, beats, note, chord }) => {
      const loud = swells(beat - section.from, 12);
      if (isFlute) on.play('flute', beat, beats * 0.96, high + note + (high + note < 77 ? 12 : 0), loud);
      else {
        on.play('strings', beat, beats, high + note, 0.95 * loud, { from: beats >= 2 ? 40 : 0 });
        on.play('strings', beat, beats, high + note - 12, 0.5 * loud);
        if (section.isLast) on.play('strings', beat, beats, below(chord, high + note - tonic, 1)[0]! + tonic, 0.5 * loud);
      }
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high, 3);
      on.play('bass', bar.at, 1, lowest(bar.chord, tonic, 31, bar.n % 2 ? 2 : 0), 0.9);
      const chord = keepsClear(closeTo(bar.chord, tonic, 62, [0, 1, 2]), sung);
      for (const beat of [1, 2]) chord.forEach((note) => on.play('strings', bar.at + beat, 0.5, note, beat === 1 ? 0.26 : 0.2));
      // A harp, from the bottom to the top, where there is room for one.
      if (bar.n === 7 || section.is === 'i') climb(bar.chord, 60 - tonic, 6).forEach((note, i) => on.play('picked', bar.at + i * 0.5, 2, note + tonic, 0.4));
      if (isFlute) keepsClear(closeTo(bar.chord, tonic, 67, [1, 2]), sung).forEach((note) => on.play('strings', bar.at, 2.9, note, 0.3));
    }
  }
  closeTo(chordOf('I5'), tonic, 70, [0, 1, 2]).forEach((note) => on.play('strings', ends, 5, note, 0.5));
  on.play('bass', ends, 4, lowest(chordOf('I5'), tonic, 31), 0.9);
  on.play('tine', ends + 1, 4, tonic + 24, 0.3);
  return { notes: inOrder(on.notes, seconds) };
};

/* ----------------------------------------------------------------- a good many */

/** A small room with a great deal of echo in it, and nobody in there who has ever been taught to sing. */
export const congregation: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-3, -2, 0, 2, 3], 0);
  const tune = tuneIn(HYMN, rng);
  const { form, beatS } = paced(seconds, ['iAB', 'iABA', 'iABiAB', 'iABAiA', 'iAABiAAB'], [62, 80], 6);
  const on = new Sheet(rng, beatS, { begins: 0.6, loose: 0.03 });
  const high = tonic + octaveFor(tune, tonic, 66);
  const { sections, ends } = laidOut(tune, form);
  const others = ['I5', 'V5', 'IV5', 'ii5', 'vi5', 'iii5'].map(chordOf);
  for (const section of sections) {
    for (const { beat, beats, note, chord: written } of section.sung) {
      // The organ has it as it is in the book, and there every note of a tune has a chord of its own.
      const chord = isIn(written, note) ? written : (others.find((other) => isIn(other, note)) ?? written);
      const isLast = beat % 8 >= 6 || beats >= 4;
      const top = high + note;
      const loud = swells(beat - section.from, 16);
      // Everybody breathes at the end of a line.
      const holds = isLast ? beats * 0.8 : beats;
      const [alto, tenor] = below(chord, note, 2).map((part) => part + high);
      const four = [top, alto!, tenor! > 62 ? tenor! - 12 : tenor!, lowest(chord, tonic, 41)];
      four.forEach((part, i) => {
        on.play('congregation', beat, holds, part, [0.9, 0.5, 0.46, 0.66][i]! * loud, { late: 0.02 + 0.01 * i, ...(i % 3 === 0 ? { from: 50, slides: 0.11 } : {}) });
        on.play('pipe-organ', beat, beats * 0.99, part, 0.3);
      });
      // The men have the tune as well, where they can get at it.
      on.play('congregation', beat, holds, top - 12, 0.5 * loud, { from: 50, slides: 0.1, late: 0.05 });
    }
    if (section.sung.length === 0) for (const bar of section.bars) {
      for (const [beat, chord] of bar.then === bar.chord ? ([[0, bar.chord]] as const) : ([[0, bar.chord], [2, bar.then]] as const)) {
        for (const note of [...closeTo(chord, tonic, 64, [0, 1, 2]), lowest(chord, tonic, 41)]) on.play('pipe-organ', bar.at + beat, bar.then === bar.chord ? 3.96 : 1.98, note, 0.66);
      }
    }
  }
  // And so be it.
  for (const [beat, name] of [[0, 'IV5'], [2, 'I5']] as const) closeTo(chordOf(name), tonic, 62, [0, 1, 2]).concat(lowest(chordOf(name), tonic, 41)).forEach((note) => on.play('congregation', ends + beat, beat ? 3.4 : 2, note, 0.6));
  const chairs: Played[] = [];
  for (let at = rng.range(8, 30); at < seconds - 4; at += rng.range(22, 60)) chairs.push({ at, lasts: 0.95, by: 'chair', hz: rng.range(0.8, 1.1), loud: 0.16 });
  return { notes: inOrder([all('room', seconds, 0.3), ...on.notes, ...chairs], seconds) };
};

/** The trumpets have it, and everybody else is for them. */
export const brassMarch: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-2, 0, 1, 3], 0);
  const tune = tuneIn(MARCH, rng);
  const { form, beatS } = paced(seconds, ['AAB', 'AABA', 'AABAA', 'AABAAB', 'AABAABA'], [108, 126], 2.5);
  const on = new Sheet(rng, beatS, { begins: 0.25, loose: 0.007 });
  const high = tonic + octaveFor(tune, tonic, 72);
  const { sections, ends } = laidOut(tune, form);
  for (const section of sections) {
    const isLow = section.is === 'B';
    sing(section, isLow ? high - 12 : high, ({ beat, beats, chord }, note) => {
      const short = beats <= 1 ? 0.78 : 0.94;
      const who: PlayerId = isLow ? 'trombones' : 'trumpets';
      on.play(who, beat, beats * short, note, 1);
      on.play(who, beat, beats * short, below(chord, note - tonic, 1)[0]! + tonic, 0.72);
      if (section.isLast) on.play('trombones', beat, beats * short, note - 12, 0.6);
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, isLow ? high - 12 : high);
      for (let beat = 0; beat < 4; beat += 1) {
        const chord = beat < 2 ? bar.chord : bar.then;
        on.play('tuba', bar.at + beat, 0.6, lowest(chord, tonic, 36, beat % 2 ? 2 : 0), 0.52);
        keepsClear(closeTo(chord, tonic, isLow ? 65 : 58, [0, 1, 2]), sung).forEach((note) => on.play(isLow ? 'trumpets' : 'trombones', bar.at + beat + 0.5, 0.3, note, 0.36));
        on.hit('kick', bar.at + beat, beat % 2 ? 0.4 : 0.75, 0.86);
      }
      // One, and two-and, and it rolls into the next line.
      const beaten = bar.n % 4 === 3 ? [0, 0.5, 1, 1.5, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75] : [0, 0.5, 0.75, 1, 1.5, 2, 2.5, 2.75, 3, 3.5];
      for (const beat of beaten) on.hit('snare', bar.at + beat, beat % 1 ? 0.5 : 0.95, 1.08);
      if (bar.n % 4 === 0) on.hit('cymbal', bar.at, 1.1);
    }
  }
  for (const [beat, beats] of [[0, 0.5], [1, 0.5], [2, 1.6]] as const) {
    climb(HOME_SAD, high + 5 - tonic - 12, 3).forEach((note) => on.play('trumpets', ends + beat, beats, note + tonic, 0.7));
    on.play('tuba', ends + beat, beats, lowest(HOME_SAD, tonic, 36), 0.6);
    on.hit('snare', ends + beat, 1);
    on.hit('kick', ends + beat, 1, 0.86);
  }
  on.hit('cymbal', ends + 2, 1.2);
  return { notes: inOrder(on.notes, seconds) };
};

/** One for the tuba and two for everybody else, and the clarinets over the top of it all. */
export const brassWaltz: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const tonic = 60 + rng.pick([-5, -2, 0, 3], 0);
  const tune = tuneIn(WALTZ, rng);
  const { form, beatS } = paced(seconds, ['iAABAAB', 'iAABAABA', 'iAABAABAAB', 'iAABAABAABA', 'iAABAABAABAA', 'iAABAABAABAABA'], [152, 176], 3, 3);
  const on = new Sheet(rng, beatS, { begins: 0.3, loose: 0.011 });
  const { sections, ends } = laidOut(tune, form, 3);
  const [clarinets, trumpetsAt] = [tonic + octaveFor(tune, tonic, 79), tonic + octaveFor(tune, tonic, 72)];
  for (const section of sections) {
    const isBrass = section.is === 'B' || (section.which > 4 && section.which % 2 === 1);
    const [who, high] = isBrass ? (['trumpets', trumpetsAt] as const) : (['clarinet', clarinets] as const);
    section.sung.forEach(({ beat, beats, note, chord }, i) => {
      on.play(who, beat, beats * 0.9, high + note, 1);
      on.play(who, beat, beats * 0.9, below(chord, high + note - tonic, 1)[0]! + tonic, 0.76);
      const next = (section.sung[i + 1]?.beat ?? section.from + 24) - beat;
      if (!isBrass && beats >= 2.5 && next >= 3) climb(chord, 67 - tonic, 3).forEach((answer, n) => on.play('trumpets', beat + 1 + n * 0.5, n === 2 ? 0.8 : 0.4, answer + tonic, 0.5));
    });
    for (const bar of section.bars) {
      const sung = over(section, bar, high, 3);
      on.play('tuba', bar.at, 0.8, lowest(bar.chord, tonic, 36, bar.n % 2 ? 2 : 0), 0.66);
      for (const beat of [1, 2]) {
        keepsClear(closeTo(bar.chord, tonic, 60, [0, 1, 2]), sung).forEach((note) => on.play('trombones', bar.at + beat, 0.42, note, 0.6));
        on.hit('snare', bar.at + beat, 0.5, 1.05);
      }
      on.hit('kick', bar.at, 0.8, 0.9);
      if (bar.n === 0) on.hit('cymbal', bar.at, 0.7);
    }
  }
  climb(chordOf('I5'), 67 - tonic, 4).forEach((note) => on.play('trumpets', ends, 2.4, note + tonic, 0.6));
  on.play('tuba', ends, 2, lowest(chordOf('I5'), tonic, 36), 0.66);
  on.hit('cymbal', ends, 1);
  return { notes: inOrder(on.notes, seconds) };
};

/** Four seconds of everybody at once, so that nobody forgets who it is. It has been the same four since they had it made. */
export const jingle: Writes = (seed, seconds, { station }) => {
  const rng = createRng(station ?? seed);
  const tonic = 62 + rng.pick([-4, -2, 0, 1, 3], 0);
  const steps = rng.pick([[7, 4, 9, 7, 12], [12, 7, 9, 11, 12], [4, 7, 12, 9, 14], [0, 4, 7, 14, 12]], [7, 4, 9, 7, 12]);
  const beats = rng.pick([[0, 0.5, 1, 1.5, 2.5], [0, 1, 1.5, 2, 3], [0, 0.5, 1.5, 2, 3]], [0, 0.5, 1, 1.5, 2.5]);
  const under = ['IVM7', 'IVM7', 'ii7', 'V7', 'I6'].map(chordOf);
  const on = new Sheet(rng, 0.44, { begins: 0.06, loose: 0.004 });
  steps.forEach((step, i) => {
    const isLast = i === steps.length - 1;
    const holds = isLast ? 3.4 : beats[i + 1]! - beats[i]! - 0.04;
    [step, ...below(under[i]!, step, 2)].forEach((note, n) => on.play('singers', beats[i]!, holds, tonic + note, n ? 0.84 : 1.25, { from: isLast ? 60 : 0 }));
    closeTo(under[i]!, tonic, 60, [1, 2]).forEach((note) => on.play('electric-piano', beats[i]!, holds + 0.2, note, 0.4));
    on.play('bass', beats[i]!, holds, lowest(under[i]!, tonic, 33), 0.6);
    if (i === 0 || isLast) on.hit('cymbal', beats[i]!, 0.7);
  });
  climb(chordOf('I6'), 24, 4).forEach((note, i) => on.play('tine', beats[4]! + 0.25 + i * 0.25, 2, tonic + note, 0.24));
  return { notes: inOrder(on.notes, seconds) };
};
