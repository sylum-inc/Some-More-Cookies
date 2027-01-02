/**
 * What is on.
 *
 * Every kind of thing that a station can be playing (`RADIO_SOUNDS` in
 * `@somemore/sim`) is written down as a score: who plays what, when, how high and
 * how loud, and who says what. That is all it is, a list, and so it can be looked
 * at and tested without a sound being made. `bandstand.ts` plays it, from
 * wherever it has got to when somebody finds the station.
 *
 * A piece is made up from the seed of its airing. Two people at two sets are
 * hearing the same one, and there is another after it.
 *
 * Here are the two that somebody is told about, and the list of all of them. The
 * other records are in `records.ts`, what nobody plays is in `signals.ts`, and who
 * is talking is in `talk.ts`.
 */

import type { RadioSound } from '@somemore/sim';
import { midiToHz } from './math.js';
import type { PlayerId } from './players.js';
import * as records from './records.js';
import { createRng } from './rng.js';
import { ONCE_ROUND_S, all, inOrder, type Played, type Score, type Writes } from './score.js';
import * as signals from './signals.js';
import { anotherTongue, laughsOnce, overheard, talk } from './talk.js';
import { MAJOR, about, changes, chordOf, climb, closeTo, isIn, octaveFor, over, swung, tuneIn, under, type Chord, type Figure, type Style, type Sung, type Tune } from './tunes.js';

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

/* ------------------------------------------------------------- all of them */

/** A transmitter that is on and has nothing to say is not one that is off. */
const nobodyYet: Writes = (_, seconds) => ({ notes: [all('room', seconds, 0.05)] });
/** The last of it goes round and round with nothing in it, until somebody gets up. */
const runOut: Writes = (_, seconds) => ({
  notes: [all('groove', seconds - 0.6, 1), { at: seconds - 0.62, lasts: 0.2, by: 'tap', hz: 0.6, loud: 0.8 }],
  wavers: { cents: 7, everyS: ONCE_ROUND_S },
});

export const SCORES: Readonly<Record<RadioSound, Writes>> = {
  talk,
  'another-tongue': anotherTongue,
  'laughs-once': laughsOnce,

  'slow-trio': slowTrio,
  'dance-band': danceBand,
  'tape-loop': records.tapeLoop,
  'quiet-guitar': records.quietGuitar,
  'slow-soul': records.slowSoul,
  congregation: records.congregation,
  'soft-band': records.softBand,
  'night-piano': records.nightPiano,
  'late-waltz': records.lateWaltz,
  'dusty-guitar': records.dustyGuitar,
  'drowned-guitar': records.drownedGuitar,
  'steel-guitar': records.steelGuitar,
  'two-step': records.twoStep,
  'brass-march': records.brassMarch,
  'brass-waltz': records.brassWaltz,
  jingle: records.jingle,

  'four-notes': signals.fourNotes,
  'nine-notes': signals.nineNotes,
  'music-box': signals.musicBox,
  morse: signals.morse,
  'time-signal': signals.timeSignal,
  'six-pips': signals.sixPips,
  buzzer: signals.buzzer,
  whistlers: signals.whistlers,
  'dead-carrier': signals.deadCarrier,
  'hum-in-a-room': signals.humInARoom,
  'note-in-a-room': signals.noteInARoom,
  'slow-tick': signals.slowTick,
  heartbeat: signals.heartbeat,

  'between-records': nobodyYet,
  'run-out': runOut,
  // Nobody has the button down, and what there is then is the set's own.
  'nobody-on': () => ({ notes: [], onAir: [] }),
};

/** What is to be heard once of the room that record is playing in. */
export const IN_THE_ROOM: Score = {
  notes: [{ at: 1, lasts: 0.95, by: 'chair', hz: 1, loud: 1.4 }],
  says: overheard('old-hand', 'Put it on again.', 3.3, 1.2),
};
