/**
 * What is on the air and is not played by anybody: letters in Morse, the minute,
 * a number station's nine notes, a carrier with nothing on it. Each of them goes
 * by a rule, and somebody who knows the rule ought to be able to check it.
 */

import { describe, expect, it } from 'vitest';

import type { Played, Score } from '../src/audio/score.js';
import { BEATS_A_MINUTE, inMorse } from '../src/audio/signals.js';
import { SCORES } from '../src/audio/stations.js';
import { STATIONS, airings, writtenFor, type Airing } from './air.js';

const midi = (hz: number): number => Math.round(69 + 12 * Math.log2(hz / 440));
const by = ({ notes }: Score, who: Played['by']): readonly Played[] => notes.filter((one) => one.by === who);
const allOf = (sound: string, rounds = 2): readonly Airing[] => airings(rounds).filter(({ block }) => block.sounds === sound);

/** Somebody at a desk, with a pencil and headphones on, who has only ever been shown this much of it. */
const LETTERS: Readonly<Record<string, string>> = {
  '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L', '--': 'M',
  '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y', '--..': 'Z',
};
function read(marks: readonly (readonly [at: number, lasts: number])[]): string {
  const short = Math.min(...marks.map(([, lasts]) => lasts));
  let [text, letter, over] = ['', '', NaN];
  const done = (): void => {
    text += LETTERS[letter] ?? (letter ? '?' : '');
    letter = '';
  };
  for (const [at, lasts] of marks) {
    if (at - over > short * 2) done();
    if (at - over > short * 10) text += ' ';
    letter += lasts > short * 2 ? '-' : '.';
    over = at + lasts;
  }
  done();
  return text;
}

describe('in Morse', () => {
  it('is every letter there is, to somebody who can read it', () => {
    const all = 'THEQUICKBROWNFOXJUMPSOVERTHELAZYDOG';
    expect(read(inMorse(all).marks)).toBe(all);
  });

  it('is what each station’s file says it sends, again and again', () => {
    const sends = allOf('morse');
    expect(new Set(sends.map(({ station }) => station.id)).size).toBeGreaterThan(1);
    for (const one of sends) {
      const marks = by(writtenFor(one), 'tone').map(({ at, lasts }) => [at, lasts] as const);
      const words = read(marks).split(' ');
      expect(words.length, one.name).toBeGreaterThan(3);
      expect(new Set(words), one.name).toEqual(new Set([one.block.sends]));
    }
  });
});

describe('what time it is', () => {
  const minute = (turn: number): Score => SCORES['time-signal'](1, 60, { turn });

  it('is a tick for every second but the last, and a tone for the minute', () => {
    const { notes } = minute(0);
    expect(by({ notes }, 'tick').map(({ at }) => at)).toEqual(Array.from({ length: 58 }, (_, n) => n + 1));
    expect(by({ notes }, 'tone').map(({ at }) => at)).toEqual([0]);
    // So that one of them is over where the next begins: each block of it is a minute, no more and no less.
    for (const { block } of allOf('time-signal')) expect(block.forS).toEqual([60, 60]);
  });

  it('is said before it is, and is another one each time', () => {
    const said = [0, 1, 2, 19, 20, 21, 1338, 1339].map((turn) => {
      const { says = [] } = minute(turn);
      const last = says[says.length - 1]!;
      // Over in time for the tick that is left out to be missed.
      expect(last.at + last.lasts).toBeCloseTo(58.4, 6);
      expect(says[0]!.at).toBeGreaterThan(44);
      return says.flatMap(({ phrase }) => phrase.says.map(({ sound }) => sound)).join(' ');
    });
    expect(new Set(said).size).toBe(said.length);
    expect(minute(3 + 1440).says).toEqual(minute(3).says);
  });

  it('is five short ones and a long one, a second apart', () => {
    const pips = by(SCORES['six-pips'](1, 9, {}), 'tone');
    expect(pips.map(({ lasts }) => lasts > 0.3)).toEqual([false, false, false, false, false, true]);
    for (let i = 1; i < pips.length; i += 1) expect(pips[i]!.at - pips[i - 1]!.at).toBeCloseTo(1, 9);
  });
});

describe('what never changes', () => {
  it('is forty-two to the minute, exactly, as the file at the elevator has it', () => {
    const elevator = STATIONS.find(({ id }) => id === 'grain_elevator')!;
    expect(elevator.note).toContain(`exactly ${BEATS_A_MINUTE} beats a minute`);
    for (const one of allOf('heartbeat')) {
      // Two sounds to each of them, as there are.
      const beats = by(writtenFor(one), 'beat').filter((_, i) => i % 2 === 0);
      for (let i = 1; i < beats.length; i += 1) expect(beats[i]!.at - beats[i - 1]!.at).toBeCloseTo(60 / BEATS_A_MINUTE, 9);
      expect(beats.filter(({ at }) => at >= beats[0]!.at && at < beats[0]!.at + 60 - 1e-6)).toHaveLength(BEATS_A_MINUTE);
    }
  });

  it('is the same nine notes each time, and a little while in between', () => {
    for (const one of allOf('nine-notes')) {
      const bars = by(writtenFor(one), 'xylophone');
      expect(bars.length % 9).toBe(0);
      const heights = bars.map(({ hz }) => midi(hz));
      for (let round = 9; round < bars.length; round += 9) {
        expect(heights.slice(round, round + 9)).toEqual(heights.slice(0, 9));
        expect(bars[round]!.at - bars[round - 1]!.at).toBeGreaterThan(2);
      }
    }
  });

  it('is a little over a second of it, and a little over a second without', () => {
    const [one, ...more] = by(SCORES.buzzer(1, 120, {}), 'buzz');
    expect(one!.lasts).toBeGreaterThan(1);
    expect(one!.lasts).toBeLessThan(1.3);
    more.forEach(({ at, lasts }, i) => {
      const before = more[i - 1] ?? one!;
      expect(lasts).toBe(one!.lasts);
      expect(at - before.at - before.lasts).toBeCloseTo(1.25, 6);
    });
  });

  it('is a music box that somebody has worn out: two of its teeth are gone, and the same two all night', () => {
    const [one] = allOf('music-box', 1);
    const tune = by(writtenFor(one!), 'tine').filter(({ loud }) => loud > 0.6);
    const rounds = Math.round(tune.length / 14);
    expect(rounds).toBeGreaterThan(2);
    const many = tune.length / rounds;
    // Two of the sixteen, or one that was picked twice.
    expect([14, 15]).toContain(many);
    for (let i = many; i < tune.length; i += 1) expect(midi(tune[i]!.hz)).toBe(midi(tune[i - many]!.hz));
  });

  it('is nothing at all, held open, and it holds down the noise', () => {
    for (const one of allOf('dead-carrier')) expect(writtenFor(one)).toEqual({ notes: [], quiets: 1 });
    // And what has next to nothing on it lets through more of that.
    const quiets = (['heartbeat', 'note-in-a-room', 'slow-tick', 'hum-in-a-room'] as const).map((sound) => SCORES[sound](1, 300, {}).quiets!);
    for (const much of quiets) {
      expect(much).toBeGreaterThan(0.2);
      expect(much).toBeLessThan(1);
    }
  });
});

describe('what comes from a very long way off', () => {
  it('is never when anybody would expect it', () => {
    const score = SCORES.whistlers(3, 400, {});
    const falls = by(score, 'whistler');
    const between = falls.slice(1).map(({ at }, i) => at - falls[i]!.at);
    expect(falls.length).toBeGreaterThan(30);
    expect(new Set(between.map((seconds) => seconds.toFixed(1))).size).toBeGreaterThan(20);
    expect(by(score, 'chirp').length).toBeGreaterThan(12);
  });
});
