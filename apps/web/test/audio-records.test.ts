/**
 * The records there are at the stations, as they are written down.
 *
 * Whether it is any good is for somebody with ears. That it is in the chord it
 * is played over, that two things that are held do not rub, that there is a tune
 * in it and that the tune comes back, and that it stops when its time is over and
 * not a good while before: that much can be counted.
 */

import { RADIO_SOUNDS, type RadioSound } from '@somemore/sim';
import { describe, expect, it } from 'vitest';

import { PLAYERS, type PlayerId } from '../src/audio/players.js';
import { createRng } from '../src/audio/rng.js';
import { goesEven, paced, type Played, type Score } from '../src/audio/score.js';
import { SCORES } from '../src/audio/stations.js';
import { chordOf, isIn, over, tuneIn, type Style } from '../src/audio/tunes.js';
import { airings, writtenFor, type Airing } from './air.js';

const midi = (hz: number): number => Math.round(69 + 12 * Math.log2(hz / 440));

/** What nobody plays as a record: it is there to say that it is there. */
const SIGNALS: readonly RadioSound[] = ['four-notes', 'nine-notes', 'music-box'];
const RECORDS = (Object.keys(RADIO_SOUNDS) as RadioSound[]).filter((sound) => RADIO_SOUNDS[sound] === 'music-bed' && !SIGNALS.includes(sound));
const ON_THE_AIR = airings(6);
const allOf = (sound: RadioSound): readonly Airing[] => ON_THE_AIR.filter(({ block }) => block.sounds === sound);

/** Whoever has a height to what they play, and so can be in tune or not. */
const hasAHeight = ({ by }: Played): boolean => PLAYERS[by].notes[0]!.hz > 1;
/** What goes on for as long as the record does, and is not played by anybody. */
const GOES_ON: readonly PlayerId[] = ['groove', 'tape', 'room'];

describe('how a tune is made', () => {
  it('reads what is pencilled over the music', () => {
    const notes = (name: string): number[] => chordOf(name).of.map((note) => (note + chordOf(name).root) % 12);
    expect(notes('I5')).toEqual([0, 4, 7]);
    expect(notes('ii7')).toEqual([2, 5, 9, 0]);
    expect(notes('V7')).toEqual([7, 11, 2, 5]);
    expect(notes('IVM7')).toEqual([5, 9, 0, 4]);
    expect(notes('bIIIo')).toEqual([3, 6, 9, 0]);
    expect(notes('vi5')).toEqual([9, 0, 4]);
    expect(notes('iv6')).toEqual([5, 8, 0, 2]);
  });

  const STYLE: Style = {
    a: [['I5', 'V7', 'vi5', 'IV5', 'I5', 'ii7', 'V7', 'I5'].map((name) => [chordOf(name)])],
    b: [['IV5', 'I5', 'II7', 'V7', 'vi5', 'iii5', 'ii7', 'V7'].map((name) => [chordOf(name)])],
    asks: [[[0, 2, 0], [2, 1, 1], [3, 1, 2], [4, 3, 1]], [[1, 1, 0], [2, 1, 2], [3, 1, 4], [4, 2, 2], [6, 1.5, 1]]],
    answers: [[[0, 1, 3], [1, 1, 2], [2, 2, 1], [4, 3.5, 0]]],
    ends: [[[0, 1, 2], [1, 1, 1], [2, 1, 1], [3, 1, -1], [4, 3.5, 0]]],
  };

  it('is in the chord where it counts, in the scale on the way, and comes home', () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const { a, b } = tuneIn(STYLE, createRng(seed));
      for (const { beat, beats, note, chord } of [...a.sung, ...b.sung]) {
        if (beats >= 1.5 || beat % 2 === 0) expect(isIn(chord, note), `seed ${seed}, beat ${beat}`).toBe(true);
        else expect(isIn(chord, note) || [0, 2, 4, 5, 7, 9, 11].includes(((note % 12) + 12) % 12), `seed ${seed}, beat ${beat}`).toBe(true);
      }
      // The same two bars come twice in eight, over what is under them then.
      const shape = (from: number): string => a.sung.filter(({ beat }) => beat >= from && beat < from + 8).map(({ beat, beats }) => `${beat - from}:${beats}`).join(' ');
      expect(shape(16)).toBe(shape(0));
      expect(((a.sung[a.sung.length - 1]!.note % 12) + 12) % 12).toBe(0);
    }
  });

  it('does not play the same note twice where there is another one that will do', () => {
    const sung = over([[chordOf('I5')]], 0, [[0, 1, 0], [1, 1, 1], [2, 1, 1], [3, 1, 2]], 0);
    expect(new Set(sung.slice(1).map(({ note }, i) => note === sung[i]!.note))).toEqual(new Set([false]));
  });

  it('has the time that there is for it, and is out when that is over', () => {
    for (let seconds = 90; seconds <= 260; seconds += 7) {
      const { rounds, beatS } = goesEven(seconds, 60, 32);
      expect(rounds * 32 * beatS).toBeCloseTo(seconds, 6);
      expect(60 / beatS).toBeGreaterThan(48);
      expect(60 / beatS).toBeLessThan(74);
      const { form, beatS: beat } = paced(seconds, ['iAA', 'iAABA', 'iAABABA'], [70, 88], 5);
      expect([...form].reduce((sum, is) => sum + (is === 'i' ? 16 : 32), 0) * beat + 5).toBeCloseTo(seconds, 6);
    }
  });
});

describe('a record', () => {
  /** What each of them plays that is loud enough to be the tune, in the order it comes. */
  function tunes({ notes }: Score): number[][] {
    const each = new Map<PlayerId, number[]>();
    for (const one of notes) if (hasAHeight(one) && one.loud > 0.5 && !['bass', 'tuba'].includes(one.by)) each.set(one.by, [...(each.get(one.by) ?? []), midi(one.hz)]);
    return [...each.values()];
  }
  /** The longest stretch of it that there is again later on, in notes. */
  function comesBack(tune: readonly number[]): number {
    let longest = 0;
    for (let a = 0; a < tune.length; a += 1) {
      for (let b = a + 1; b < tune.length; b += 1) {
        let many = 0;
        while (a + many < b && b + many < tune.length && tune[a + many] === tune[b + many]) many += 1;
        longest = Math.max(longest, many);
      }
    }
    return longest;
  }

  it.each(RECORDS)('is another one each time, and there is something in it that comes back: %s', (sound) => {
    const all = allOf(sound).map((one) => ({ one, score: writtenFor(one) }));
    expect(all.length).toBeGreaterThan(5);
    // All but the one that says it is that one again.
    const own = all.filter(({ one }) => !one.block.again);
    expect(new Set(own.map(({ score }) => JSON.stringify(score.notes))).size).toBe(own.length);
    for (const { one, score } of all) {
      // A piano between two people who are talking has no time for it.
      if (one.segment.durationSeconds < 90) continue;
      expect(Math.max(...tunes(score).map(comesBack)), one.name).toBeGreaterThanOrEqual(6);
    }
  });

  it.each(RECORDS)('is over when its time is, and not long before: %s', (sound) => {
    for (const one of allOf(sound)) {
      const { durationSeconds: seconds } = one.segment;
      const played = writtenFor(one).notes.filter(({ by }) => !GOES_ON.includes(by));
      const last = Math.max(...played.map(({ at }) => at));
      expect(seconds - last, one.name).toBeLessThan(12);
      // Nobody is still leaning on something when the next one comes on. What was struck is ringing, and that may be taken away.
      for (const { at, lasts, by } of played) if ('holds' in PLAYERS[by]) expect(at + lasts, `${one.name}: ${by}`).toBeLessThan(seconds + 0.5);
      // And somebody begins before anybody has turned away.
      expect(played[0]!.at, one.name).toBeLessThan(2);
    }
  });

  it.each(RECORDS)('does not rub: %s', (sound) => {
    let [held, rubs] = [0, 0];
    for (let seed = 1; seed <= 12; seed += 1) {
      const long = allOf(sound).map(({ block }) => block.forS);
      const [least, most] = [Math.min(...long.map(([from]) => from)), Math.max(...long.map(([, to]) => to))];
      const notes = SCORES[sound](seed * 7919, least + ((most - least) * seed) / 12, {}).notes.filter(hasAHeight).filter(({ lasts, loud }) => lasts >= 0.35 && loud >= 0.2).map((one) => ({ ...one, note: midi(one.hz), ends: one.at + one.lasts }));
      for (const one of notes) {
        held += 1;
        // Half a step over something, or that and an octave or two, for long enough to be heard as that.
        if (notes.some((other) => other.note < one.note && (one.note - other.note) % 12 === 1 && Math.min(one.ends, other.ends) - Math.max(one.at, other.at) > 0.3)) rubs += 1;
      }
    }
    expect(held).toBeGreaterThan(100);
    expect(rubs / held).toBeLessThan(0.04);
  });
});

describe('what a station sings of itself', () => {
  const sung = (station: number, seed = 1): string => SCORES.jingle(seed, 4.5, { station }).notes.filter(({ by }) => by === 'singers').map(({ hz, at }) => `${midi(hz)}@${at.toFixed(1)}`).join(' ');

  it('is the same whenever it does, and not what another one sings', () => {
    expect(sung(8, 1)).toBe(sung(8, 2));
    const theirs = allOf('jingle').map(({ station }) => station.id);
    expect(new Set(theirs).size).toBeGreaterThan(3);
    const each = new Map(allOf('jingle').map((one) => [one.station.id, JSON.stringify(writtenFor(one).notes.filter(({ by }) => by === 'singers').map(({ hz, at }) => [midi(hz), at]))]));
    expect(new Set(each.values()).size).toBe(each.size);
  });
});
