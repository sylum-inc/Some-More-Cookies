/**
 * Whoever there is to say something on the radio.
 *
 * Nobody here can listen to them. So it is asked in numbers whether there is a
 * way to say every word that is written for them, whether their mouth is where it
 * has to be for each sound of it, and whether they are done before the station
 * goes on to the next thing.
 */

import { RADIO_VOICES, Rng, drawnByLot, type RadioLine } from '@somemore/sim';
import { describe, expect, it } from 'vitest';

import { Bandstand } from '../src/audio/bandstand.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { bandFraction, largestDiscontinuity, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { SOUNDS, Speaking, lastsToSay, speak, timesOf, type Phrase, type SoundId, type Speaker } from '../src/audio/saying.js';
import { SPEAKERS } from '../src/audio/speakers.js';
import { SCORES } from '../src/audio/stations.js';
import { timed } from '../src/audio/talk.js';
import { createFakeAudioContext, type FakeBufferSourceNode } from '../src/audio/testing.js';
import { everyWord, isASound, phrasesOf, unknownIn } from '../src/audio/words.js';
import { airings, writtenFor } from './air.js';

const RATE = 16000;
const TALKS = airings().filter(({ block }) => block.says);

/** What is written there with everything in it that the lot could fall on, one after the other. */
const whateverTheLot = (written: string): string =>
  written.replace(/\{(\d+)\.\.(\d+)\}/g, (_, from: string, to: string) => Array.from({ length: Number(to) - Number(from) + 1 }, (_one, i) => Number(from) + i).join(' . ')).replace(/[{}|]/g, ' . ');

const sounds = (text: string, isBritish = false): string => phrasesOf(text, isBritish).flatMap(({ says }) => says.map(({ sound }) => sound)).join(' ');

describe('what is said', () => {
  it('is in the book, every word of it, whatever the lot falls on', () => {
    expect(TALKS.length).toBeGreaterThan(50);
    for (const { name, block } of TALKS) for (const [, words] of block.says!) expect(unknownIn(whateverTheLot(words)), `${name}: ${words}`).toEqual([]);
    // And any minute of any night, for the one that says which it is.
    expect(unknownIn('At the tone, hour, hours, minute, minutes, coordinated universal time.')).toEqual([]);
    for (let number = 0; number < 2400; number += 1) expect(unknownIn(String(number))).toEqual([]);
    // What is not in there is found out.
    expect(unknownIn('Nobody would say zyzzyva.')).toContain('zyzzyva');
  });

  it('is in the book as somebody could say it', () => {
    const words = everyWord();
    expect(new Set(words.map(([word]) => word)).size).toBe(words.length);
    for (const [word, says] of words) {
      expect(says.length, word).toBeGreaterThan(0);
      for (const { sound } of says) expect(isASound(sound), `${word}: ${sound}`).toBe(true);
      const vowels = says.filter(({ sound }) => isASound(sound) && SOUNDS[sound].of === 'vowel');
      expect(vowels.length, word).toBeGreaterThan(0);
      // It leans on one of them, or on none, and never on what there is no voice to lean on.
      expect(says.filter(({ weight }) => weight === 1).length, word).toBeLessThanOrEqual(1);
      for (const { sound, weight } of says) if (weight) expect(SOUNDS[sound].of, word).toBe('vowel');
      expect(says.map(({ ends }) => Boolean(ends)), word).toEqual(says.map((_, i) => i === says.length - 1));
    }
  });

  it('is read as somebody reads it who knows what it is', () => {
    for (const [written, read] of [
      ['214', 'two hundred fourteen'],
      ['1013', 'one thousand thirteen'],
      ['9.4', 'nine point four'],
      ['2:05', 'two oh five'],
      ['11:40', 'eleven forty'],
      ['9:00', 'nine'],
      ['KFLA', 'K F L A'],
    ] as const) expect(sounds(written), written).toBe(sounds(read));
    // The first of a sentence is a dog, and the last of KFLA is a letter.
    expect(sounds('A dog')).toBe(`ax ${sounds('dog')}`);
    expect(sounds('KFLA')).toMatch(/ ey$/);
    // A breath for each of these, and no other.
    expect(phrasesOf('Wind, 9.4. Who is there? Nobody').map(({ ends }) => ends)).toEqual([',', '.', '?', '.']);
  });

  it('leaves an r alone across the sea, unless there is a vowel after it', () => {
    expect(sounds('four')).toMatch(/ r$/);
    expect(sounds('four', true)).not.toMatch(/\br\b/);
    expect(sounds('four inches', true)).toMatch(/^f ao r ih n /);
    expect(sounds('river', true)).toMatch(/^r ih v ax$/);
    // And says its t.
    expect(sounds('later')).toContain('dx');
    expect(sounds('later', true)).toContain(' t ');
    for (const voice of RADIO_VOICES) if (SPEAKERS[voice].isBritish) expect(sounds('There are four more over there.', true)).not.toMatch(/\ber\b|\bdx\b/);
  });
});

/* -------------------------------------------------------------------------- */

const heard = (samples: Float32Array): RenderedAudio => ({ sampleRate: RATE, channels: [samples, samples], durationSeconds: samples.length / RATE });
const decibels = (amplitude: number): number => 20 * Math.log10(Math.max(1e-9, amplitude));
const say = (text: string, who: Speaker, rate = RATE): Float32Array => speak(rate, createRng(3), phrasesOf(text, who.isBritish)[0]!, who);

/** How high a voice is there, hertz: after how long it is most like what it was. */
function heightOf(samples: Float32Array, from: number, to: number): number {
  const [begins, many] = [Math.round(from * RATE), Math.round((to - from) * RATE)];
  let [best, at] = [0, 1];
  for (let lag = Math.round(RATE / 420); lag <= RATE / 60; lag += 1) {
    let [together, one, other] = [0, 0, 0];
    for (let i = 0; i + lag < many; i += 1) {
      const [a, b] = [samples[begins + i]!, samples[begins + i + lag]!];
      together += a * b;
      one += a * a;
      other += b * b;
    }
    const like = together / Math.sqrt(one * other + 1e-12);
    // Twice as long after is as much like it, and is not how high it is.
    if (like > best + 0.02) [best, at] = [like, lag];
  }
  return RATE / at;
}

/** All of it voiced, so that there is a height to it all the way along. */
const ALL_ALONG = 'Nine miles all along the river line.';
function heights(who: Speaker, text = ALL_ALONG): number[] {
  const samples = say(text, who);
  const long = samples.length / RATE;
  return Array.from({ length: Math.floor((long - 0.4) / 0.05) }, (_, i) => heightOf(samples, 0.15 + i * 0.05, 0.21 + i * 0.05)).sort((a, b) => a - b);
}
const middle = (numbers: readonly number[]): number => numbers[numbers.length >> 1]!;

describe('a voice', () => {
  it.each(RADIO_VOICES)('is theirs, at their height, and as loud as anybody: %s', (voice) => {
    const who = SPEAKERS[voice];
    const samples = say(ALL_ALONG, who);
    const long = samples.length / RATE;
    expect(long).toBeCloseTo(lastsToSay(phrasesOf(ALL_ALONG, who.isBritish)[0]!, who), 2);
    for (const value of samples) if (!Number.isFinite(value)) throw new Error('not a number');
    const audio = heard(samples);
    // Somebody on the telephone is not standing beside the microphone, and a set in somebody's hand is a small one.
    const under = -14 - decibels(renderRms(audio, 0.1, long - 0.1));
    const [least, most] = who.through === 'set' ? [4, 8] : who.through ? [2, 5] : [-1.5, 1.5];
    expect(under).toBeGreaterThan(least);
    expect(under).toBeLessThan(most);
    expect(renderPeak(audio)).toBeLessThanOrEqual(1);
    expect(Math.abs(samples[0]!)).toBeLessThan(0.01);
    expect(Math.abs(samples[samples.length - 1]!)).toBeLessThan(0.01);

    const high = heights(who);
    expect(middle(high) / who.hz).toBeGreaterThan(0.95);
    expect(middle(high) / who.hz).toBeLessThan(1.3);
    // It is the same voice the next time.
    expect(say(ALL_ALONG, who)).toEqual(samples);
  });

  it('is never the same as another', () => {
    const all = RADIO_VOICES.map((voice) => JSON.stringify(SPEAKERS[voice]));
    expect(new Set(all).size).toBe(RADIO_VOICES.length);
  });

  it('goes up and down for somebody who means it, and hardly at all for a machine', () => {
    const range = (who: Speaker): number => {
      const all = heights(who);
      return 12 * Math.log2(all[Math.floor(all.length * 0.9)]! / all[Math.floor(all.length * 0.1)]!);
    };
    expect(range(SPEAKERS.machine)).toBeLessThan(3);
    expect(range(SPEAKERS.preacher)).toBeGreaterThan(5);
  });

  it('comes down when it is done, stays up when there is more, and goes up when it wants to know', () => {
    const who = { ...SPEAKERS.announcer, shakes: 0 };
    const [over, more, asks] = (['.', ',', '?'] as const).map((ends) => {
      const samples = say(`All along the line${ends}`, who);
      const long = samples.length / RATE;
      return heightOf(samples, long - 0.13, long - 0.06);
    });
    expect(more!).toBeGreaterThan(over! * 1.06);
    expect(asks!).toBeGreaterThan(more! * 1.06);
  });

  it('has its mouth where it has to be for each of them', () => {
    for (const voice of ['announcer', 'level', 'clerk'] as const) {
      const who = SPEAKERS[voice];
      /** How much of a sound is between those two, decibels, with the mouth held there. */
      const within = (sound: SoundId): ((low: number, high: number) => number) => {
        const phrase: Phrase = { says: [{ sound: 'aa', weight: 1 }, { sound, weight: 1 }, { sound: 'aa', weight: 1, ends: true }], ends: ',' };
        const audio = heard(speak(RATE, createRng(3), phrase, who));
        const [, begins, ends] = timesOf(phrase, who.slow) as [number, number, number];
        return (low, high) => 10 * Math.log10(bandFraction(audio, begins + 0.3 * (ends - begins), ends - 0.3 * (ends - begins), low, high) + 1e-9);
      };
      const see = within('iy');
      expect(see(100, 450) - see(700, 1500), voice).toBeGreaterThan(15);
      expect(see(2000, 3600) - see(1000, 1500), voice).toBeGreaterThan(10);
      const father = within('aa');
      expect(father(700, 1500) - father(250, 450), voice).toBeGreaterThan(10);
      const moon = within('uw');
      expect(moon(100, 450) - moon(1500, 3600), voice).toBeGreaterThan(18);
      const bird = within('er');
      expect(bird(1500, 2000) - bird(2000, 2700), voice).toBeGreaterThan(12);
      // The hiss of an s is over that of a sh, and there is no voice in either of them.
      const [sea, shore] = [within('s'), within('sh')];
      expect(sea(3600, 7800), voice).toBeGreaterThan(-3);
      expect(shore(2000, 3600), voice).toBeGreaterThan(-4);
      expect(Math.max(sea(100, 700), shore(100, 700)), voice).toBeLessThan(-25);
    }
  });

  it('is only the middle of itself down a telephone', () => {
    for (const voice of ['caller', 'ranger', 'trucker'] as const) {
      const audio = heard(say('Nothing but fog, and four boats in it.', SPEAKERS[voice]));
      const long = audio.durationSeconds;
      expect(bandFraction(audio, 0.1, long - 0.1, 300, 3600), voice).toBeGreaterThan(0.8);
      expect(bandFraction(audio, 0.1, long - 0.1, 60, 200), voice).toBeLessThan(0.1);
    }
  });

  it('is the same worked out a little at a time as all at once', () => {
    const who = SPEAKERS.warm;
    const [phrase] = phrasesOf('Nothing but fog, and four boats in it.');
    const bit = new Speaking(RATE, createRng(3), phrase!, who);
    let times = 1;
    while (!bit.goOn(0.11)) times += 1;
    expect(times).toBeGreaterThan(5);
    expect(bit.samples).toEqual(speak(RATE, createRng(3), phrase!, who));
  });
});

/* -------------------------------------------------------------------------- */

describe('on the air', () => {
  it('has the time it takes, and not much more, whatever the lot falls on', () => {
    for (const { name, block } of TALKS) {
      for (let lot = 0; lot < 60; lot += 1) {
        const rng = new Rng(lot * 7919 + 1);
        const { says, takes } = timed(block.says!.map(([who, words, restS]): RadioLine => [who, drawnByLot(words, rng), restS]), block.over);
        expect(takes, name).toBeLessThan(block.forS[0]);
        // A station that says nothing for a while is one that somebody turns away from.
        expect(block.forS[1] - takes, name).toBeLessThan(14);
        expect(says.length, name).toBeGreaterThanOrEqual(block.says!.length);
      }
    }
  });

  it('is somebody with a button to press, and what there is of them is there for as long as it is down', () => {
    const overASet = airings(2).filter(({ block }) => block.over);
    expect(new Set(overASet.map(({ block }) => block.over))).toEqual(new Set(['two-way', 'repeater']));
    for (const one of overASet) {
      const { says = [], onAir = [], notes } = writtenFor(one);
      expect(onAir, one.name).toHaveLength(one.block.says!.length);
      for (const { at, lasts } of says) expect(onAir.some(([from, to]) => from < at && at + lasts < to), one.name).toBe(true);
      // They let go of it before anybody else can be heard.
      for (let i = 1; i < onAir.length; i += 1) expect(onAir[i]![0], one.name).toBeGreaterThan(onAir[i - 1]![1]);
      // What stands on the hill says that it has heard them, and stays on for a moment.
      const beeps = notes.filter(({ by }) => by === 'tone');
      expect(beeps, one.name).toHaveLength(one.block.over === 'repeater' ? onAir.length : 0);
      beeps.forEach(({ at }, i) => {
        const last = says.filter((words) => words.at < onAir[i]![1]).reduce((over, words) => Math.max(over, words.at + words.lasts), 0);
        expect(at, one.name).toBeGreaterThan(last + 0.2);
        expect(at, one.name).toBeLessThan(onAir[i]![1]);
      });
    }
  });

  it('is in no language, where nobody knows which', () => {
    const book = new Set(everyWord().map(([, says]) => says.map(({ sound }) => sound).join(' ')));
    const tongues = airings(4).filter(({ block }) => block.sounds === 'another-tongue');
    expect(tongues.length).toBeGreaterThan(4);
    const said = tongues.map((one) => {
      const { says = [] } = writtenFor(one);
      // They have a good deal to say, and hardly stop to breathe.
      const talking = says.reduce((sum, { lasts }) => sum + lasts, 0);
      expect(talking / one.segment.durationSeconds, one.name).toBeGreaterThan(0.6);
      const words: string[] = [];
      let word: string[] = [];
      for (const { sound, ends } of says.flatMap(({ phrase }) => phrase.says)) {
        word.push(sound);
        if (ends) words.push(word.splice(0).join(' '));
      }
      expect(words.length, one.name).toBeGreaterThan(20);
      expect(words.filter((one) => book.has(one)).length / words.length, one.name).toBeLessThan(0.06);
      return words.join('/');
    });
    expect(new Set(said).size).toBe(said.length);
  });

  it('is come upon in the middle of a sentence, and goes on from there', () => {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const bank = new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 1, seed: 5 });
    const band = new Bandstand({ ctx: ctx as never, bank, mixer: new MixerState() }, ctx.destination as never);
    const score = SCORES.talk(1, 20, { says: [['announcer', 'There are more lakes in this province than anyone has counted.', 1], ['announcer', 'Most of them have no name.']] });
    const [first, second] = score.says!;
    const into = first!.at + first!.lasts * 0.4;
    band.play(score, into);
    for (let t = 0; t < 4; t += 0.06) {
      band.pump(ctx.currentTime);
      ctx.advance(0.06);
    }
    const spoken = (ctx.startedSources as FakeBufferSourceNode[]).filter(({ loop }) => !loop);
    expect(spoken).toHaveLength(2);
    // It takes a moment to work out what they are saying, and it is that much further on then.
    const late = spoken[0]!.startedAt! + into - first!.at;
    expect(spoken[0]!.startOffset).toBeCloseTo(late, 3);
    expect(late).toBeGreaterThan(first!.lasts * 0.4);
    expect(late).toBeLessThan(first!.lasts * 0.4 + 0.6);
    // And the next one is on time.
    expect(spoken[1]!.startedAt! + into).toBeCloseTo(second!.at, 3);
    expect(spoken[1]!.startOffset).toBe(0);
  });

  it('is no click, wherever in it a sentence begins or ends', () => {
    const who = SPEAKERS['old-hand'];
    const samples = say('Put it on again.', who);
    const audio = heard(samples);
    const long = audio.durationSeconds;
    const all = largestDiscontinuity(audio).delta;
    expect(largestDiscontinuity(audio, 0, 0.03).delta).toBeLessThan(all * 0.3);
    expect(largestDiscontinuity(audio, long - 0.03, long).delta).toBeLessThan(all * 0.3);
  });
});
