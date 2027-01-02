/**
 * One voice at a time.
 *
 * There were four plates of words with a stone in hand and three over the
 * stars, each of them written by somebody who had seen the other three.
 */

import { describe, expect, it } from 'vitest';
import { Asides, goesBy, isByHand, onTheKey, readOut, signsOf, whoSpeaks, type GoingBy, type Voices } from '../src/ui/voice.js';

const NOBODY: Voices = { notice: null, heard: null, hint: null, doing: null, urgent: false };

describe('whose turn it is', () => {
  it('is nobody’s when nobody has anything to say', () => {
    expect(whoSpeaks(NOBODY)).toBe(null);
  });

  it('is the answer to what they did first, then what there is to hear, what to press, and how it is going', () => {
    const all: Voices = { notice: 'n', heard: 'h', hint: 'w', doing: 'd', urgent: false };
    expect(whoSpeaks(all)).toBe('notice');
    expect(whoSpeaks({ ...all, notice: null })).toBe('heard');
    expect(whoSpeaks({ ...all, notice: null, heard: null })).toBe('hint');
    expect(whoSpeaks({ ...all, notice: null, heard: null, hint: null })).toBe('doing');
  });

  it('is the hint’s, over all of them, when there are two seconds to do it in', () => {
    const all: Voices = { notice: 'n', heard: 'h', hint: 'w', doing: 'd', urgent: true };
    expect(whoSpeaks(all)).toBe('hint');
    // And with nothing to press there is nothing to hurry for.
    expect(whoSpeaks({ ...all, hint: null })).toBe('notice');
  });
});

describe('a hint', () => {
  it('is the keys, each with what it does', () => {
    expect(signsOf('{H} clap {hold H} call')).toEqual([
      { press: 'H', does: 'clap' },
      { press: 'hold H', does: 'call' },
    ]);
    expect(signsOf('It has jammed. {X} release the latch')).toEqual([
      { press: null, does: 'It has jammed.' },
      { press: 'X', does: 'release the latch' },
    ]);
    // The brackets are keys as well.
    expect(signsOf('{[ ]} turn it')).toEqual([{ press: '[ ]', does: 'turn it' }]);
  });

  it('is only what there is to say, where there is nothing to press', () => {
    expect(signsOf('Watch the float.')).toEqual([{ press: null, does: 'Watch the float.' }]);
    expect(signsOf('')).toEqual([]);
  });

  it('is read out as what those are called, since nobody can hear an arrow', () => {
    const hint = '{up and down} in and out {left and right} turn it';
    expect(signsOf(hint).map(({ press }) => onTheKey(press!))).toEqual(['↑↓', '←→']);
    expect(readOut(hint)).toBe('up and down in and out, left and right turn it');
    expect(readOut(hint)).not.toMatch(/[↑↓←→{}]/);
    // One that begins with a sentence has its own full stop, and no comma after it.
    expect(readOut('It fell in. {pull right back} take another')).toBe('It fell in. pull right back take another');
    expect(onTheKey('WASD')).toBe('WASD');
  });

  it('has an edge round a key and none round what a finger does', () => {
    for (const press of ['tap', 'drag', 'hold', 'slide up', 'sideways', 'let go', 'pull right back', 'pull back']) expect(isByHand(press), press).toBe(true);
    for (const press of ['H', 'hold H', 'hold R', 'WASD', 'Enter', '[ ]', 'arrows', 'up', 'down']) expect(isByHand(press), press).toBe(false);
  });
});

describe('a line that goes by itself', () => {
  /** For how long it is up, and until when, with somebody else speaking for the first so many seconds. */
  const goes = (text: string, waitsS = 0): { readonly upS: number; readonly goneS: number } => {
    const dt = 1 / 60;
    let line: GoingBy | null = null;
    let [upS, at] = [0, 0];
    do {
      line = goesBy(line, text, dt, at < waitsS);
      at += dt;
      if (at > waitsS && line) upS += dt;
    } while (line !== null && at < 60);
    return { upS, goneS: at };
  };

  it('is up for as long as it takes to read', () => {
    expect(goes('[the latch clunks]').upS).toBeCloseTo(2.6, 1);
    const friend = 'Priya: '.padEnd(120, 'and another thing ');
    expect(goes(friend).upS).toBeCloseTo(8.4, 1);
  });

  it('has all of that after whoever was speaking has done, unless it is about something that is over', () => {
    expect(goes('[a loon]', 3).upS).toBeCloseTo(2.6, 1);
    const late = goes('[a loon]', 30);
    expect(late.upS).toBe(0);
    expect(late.goneS).toBeCloseTo(9.6, 1);
  });

  it('begins again with the next one', () => {
    const one = goesBy(null, 'a', 2)!;
    expect(goesBy(one, 'b', 1)).toEqual({ text: 'b', shownS: 1, ageS: 1 });
    expect(goesBy(one, null, 1)).toBe(null);
  });
});

describe('what a campsite says by itself', () => {
  /** What is said, and when, to somebody who is doing this at each second of it. */
  const evening = (asides: Asides, seconds: number, at: (s: number) => { readonly speaking?: boolean; readonly stillS?: number; readonly takesPlace?: boolean } = () => ({})): readonly (readonly [number, string])[] => {
    const said: (readonly [number, string])[] = [];
    for (let i = 0; i < seconds * 10; i += 1) {
      const { speaking = false, stillS = 100, takesPlace = false } = at(i / 10);
      const aside = asides.next(0.1, speaking, stillS, takesPlace);
      if (aside) said.push([Math.round(i / 10), aside.words]);
    }
    return said;
  };

  it('waits for a moment when nobody is speaking and somebody is just standing there', () => {
    const asides = new Asides();
    asides.add({ what: 'wind', words: 'It comes down off the snow.' });
    expect(evening(asides, 20, () => ({ speaking: true }))).toEqual([]);
    expect(evening(asides, 20, () => ({ stillS: 1 }))).toEqual([]);
    expect(evening(asides, 10)).toEqual([[0, 'It comes down off the snow.']]);
    // It was said, and it is not said again.
    expect(evening(asides, 120)).toEqual([]);
  });

  it('is never two things one after the other', () => {
    const asides = new Asides();
    for (const what of ['wind', 'cold', 'hearth']) asides.add({ what, words: what });
    const said = evening(asides, 200);
    // They all came true together, and the third had had its minute by the time it could have been said.
    expect(said.map(([, words]) => words)).toEqual(['wind', 'cold']);
    expect(said[1]![0] - said[0]![0]).toBeGreaterThanOrEqual(45);
  });

  it('is what became of their own fire before it is how the wind blows', () => {
    const asides = new Asides();
    asides.add({ what: 'wind', words: 'wind' });
    asides.add({ what: 'hearth', words: 'There is warmth left in the bed.', theirs: true });
    expect(evening(asides, 60).map(([, words]) => words)).toEqual(['There is warmth left in the bed.', 'wind']);
  });

  it('does not keep anybody waiting for what is on its way, or tell them of it afterwards', () => {
    const asides = new Asides();
    asides.add({ what: 'cold', words: 'cold' });
    expect(evening(asides, 6)).toHaveLength(1);
    asides.add({ what: 'wind', words: 'wind' });
    asides.add({ what: 'weather', words: 'It is going to rain.', soon: true });
    // Before the other, though that one was there first, and well before it is that one's turn.
    const [first] = evening(asides, 20);
    expect(first).toEqual([expect.any(Number), 'It is going to rain.']);
    expect(first![0]).toBeLessThan(6);
    asides.add({ what: 'weather', words: 'It is going to rain.', soon: true });
    expect(evening(asides, 31, () => ({ speaking: true }))).toEqual([]);
    expect(evening(asides, 10).map(([, words]) => words)).not.toContain('It is going to rain.');
  });

  it('is not about something that has already come, or has gone', () => {
    const asides = new Asides();
    asides.add({ what: 'noticing', words: 'Stay a while.', soon: true });
    asides.add({ what: 'wind', words: 'wind' });
    expect(evening(asides, 2)).toEqual([]);
    asides.drop('noticing');
    expect(evening(asides, 90).map(([, words]) => words)).toEqual(['wind']);
    // And what was never waiting is not missed.
    asides.drop('noticing');
    asides.add({ what: 'noticing', words: 'Stay a while.', soon: true });
    expect(evening(asides, 20).map(([, words]) => words)).toEqual(['Stay a while.']);
  });

  it('is nothing about the place while there is something going on in it', () => {
    const asides = new Asides();
    asides.add({ what: 'cold', words: 'There is river air at your knees.' });
    expect(evening(asides, 40, () => ({ takesPlace: true }))).toEqual([]);
    // Which way to look is about that, and rain on its way is on its way.
    asides.add({ what: 'look', words: 'Look behind you.', soon: true });
    expect(evening(asides, 5, () => ({ takesPlace: true })).map(([, words]) => words)).toEqual(['Look behind you.']);
    asides.add({ what: 'wind', words: 'wind' });
    expect(evening(asides, 50, () => ({ takesPlace: true }))).toEqual([]);
    expect(evening(asides, 5).map(([, words]) => words)).toEqual(['wind']);
  });

  it('is not the same thing twice over, or nothing', () => {
    const asides = new Asides();
    asides.add({ what: 'wind', words: 'wind' });
    asides.add({ what: 'wind', words: 'wind' });
    asides.add({ what: 'echo', words: '' });
    expect(evening(asides, 58).map(([, words]) => words)).toEqual(['wind']);
  });
});
