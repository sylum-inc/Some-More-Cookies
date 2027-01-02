/**
 * What is written down of anything that is on the radio.
 *
 * Who plays what, when, how high and how loud, and who says what in between. It
 * is a list, so it can be looked at and tested without a sound being made.
 * `bandstand.ts` plays it, from wherever it has got to when somebody finds the
 * station.
 */

import type { ProgrammeSegment, RadioLine, RadioVoice } from '@somemore/sim';
import { midiToHz } from './math.js';
import type { PlayerId } from './players.js';
import type { Rng } from './rng.js';
import type { Phrase, Speaker } from './saying.js';
import { about, swung, type Changes, type Chord, type Sung, type Tune } from './tunes.js';

export interface Played {
  /** How far into it, seconds, and for how long. */
  readonly at: number;
  readonly lasts: number;
  readonly by: PlayerId;
  readonly hz: number;
  /** Next to everything else that they play, which is about 1 for whoever has the tune. */
  readonly loud: number;
  /** It is come up to from so far below, cents, or down to from above, and takes so long about it, seconds. */
  readonly from?: number;
  readonly slides?: number;
}

/** A few words of somebody's, up to where they take a breath. */
export interface Spoken {
  readonly at: number;
  readonly lasts: number;
  readonly who: Speaker;
  readonly phrase: Phrase;
  readonly loud: number;
}

export interface Score {
  readonly notes: readonly Played[];
  readonly says?: readonly Spoken[];
  /** When there is anybody there, for what comes and goes: in between is all the static of an empty dial. Left out, there always is. */
  readonly onAir?: readonly (readonly [from: number, to: number])[];
  /** How much of the static it holds down while it is there, 0..1, for one that has nothing on it, or next to nothing. */
  readonly quiets?: number;
  /** The hole in the record is not quite in the middle: how far off the note that takes it, cents, and once in how many seconds. */
  readonly wavers?: { readonly cents: number; readonly everyS: number };
}

/** What else there is about it in the station's own file, and which of its blocks it is. */
export interface Particulars {
  readonly says?: readonly RadioLine[] | null;
  readonly by?: RadioVoice | null;
  readonly over?: 'two-way' | 'repeater' | null;
  readonly sends?: string | null;
  readonly turn?: number;
  /** The same for everything that one station ever plays. */
  readonly station?: number;
}

/** All of that, of what a station has on. */
export const particularsOf = ({ says, by, over, sends, index }: ProgrammeSegment): Particulars => ({ says, by, over, sends, turn: index });

export type Writes = (seed: number, seconds: number, what: Particulars) => Score;

export function inOrder<T extends { readonly at: number }>(list: readonly T[], seconds: number): readonly T[] {
  return list.filter(({ at }) => at >= 0 && at < seconds).sort((a, b) => a.at - b.at);
}

/** What goes on for as long as it does. */
export const all = (by: PlayerId, seconds: number, loud: number): Played => ({ at: 0, lasts: seconds, by, hz: 1, loud });

/** A record goes round seventy-eight times a minute, or did, and then thirty-three and a third. */
export const ONCE_ROUND_S = 60 / 78;
export const ONCE_ROUND_SLOWLY_S = 60 / (100 / 3);

/** A page to write one on: everything on it is in beats and in the notes of a piano. */
export class Sheet {
  readonly notes: Played[] = [];

  constructor(
    readonly rng: Rng,
    readonly beatS: number,
    /** When the first beat is, where the half of one is, and how far off it anybody is. */
    private readonly how: { readonly begins?: number; readonly swings?: number; readonly loose?: number } = {},
  ) {}

  when(beat: number): number {
    return (this.how.begins ?? 0.3) + this.beatS * swung(beat, this.how.swings ?? 0.5);
  }

  play(by: PlayerId, beat: number, beats: number, midi: number, loud: number, { late = 0, ...more }: { readonly late?: number; readonly from?: number; readonly slides?: number } = {}): void {
    this.notes.push({ at: Math.max(0, this.when(beat) + late + about(this.rng, this.how.loose ?? 0.01)), lasts: Math.max(0.06, beats * this.beatS * 0.97), by, hz: midiToHz(midi), loud, ...more });
  }

  /** Something with one sound to it, and no height that anybody has written down. */
  hit(by: PlayerId, beat: number, loud: number, hz = 1, lasts = 1.4): void {
    this.notes.push({ at: Math.max(0, this.when(beat) + about(this.rng, (this.how.loose ?? 0.01) * 0.6)), lasts, by, hz, loud });
  }
}

/** One bar of it: where it is, what is under it, and what comes after. */
export interface Bar {
  readonly at: number;
  readonly chord: Chord;
  /** In the second half of it, if that is not the same. */
  readonly then: Chord;
  readonly next: Chord;
  /** Which of the eight, and of how many in this section. */
  readonly n: number;
  readonly of: number;
}

export interface Section {
  readonly is: string;
  /** Where it begins, in beats, and which one it is. */
  readonly from: number;
  readonly which: number;
  readonly isLast: boolean;
  readonly bars: readonly Bar[];
  /** The tune of it, with its beats counted from the beginning of the piece. Small letters have none. */
  readonly sung: readonly Sung[];
}

/**
 * A piece laid out: `i` is the last four bars of the tune without anybody
 * singing it, `A` and `B` the tune and what comes in between, and `a` and `b` the
 * same without the tune.
 */
export function laidOut(tune: Tune, form: string, per = 4): { readonly sections: readonly Section[]; readonly ends: number } {
  const chords = [...form].map((is): Changes => (is === 'i' ? tune.a.bars.slice(4) : is.toLowerCase() === 'b' ? tune.b.bars : tune.a.bars));
  let from = 0;
  const sections = [...form].map((is, which): Section => {
    const bars = chords[which]!;
    const begins = from;
    from += bars.length * per;
    const sung = is === 'A' ? tune.a.sung : is === 'B' ? tune.b.sung : [];
    return {
      is, which, from: begins, isLast: which === form.length - 1,
      bars: bars.map((bar, n) => ({
        at: begins + n * per, chord: bar[0]!, then: bar[1] ?? bar[0]!, next: (bars[n + 1] ?? chords[which + 1]?.[0] ?? bars[0]!)[0]!, n, of: bars.length,
      })),
      sung: sung.map((one) => ({ ...one, beat: begins + one.beat })),
    };
  });
  return { sections, ends: from };
}

/** How many beats there are to a form, with so many to a bar. */
const beatsOf = (form: string, per: number): number => [...form].reduce((sum, is) => sum + (is === 'i' ? 4 : 8) * per, 0);

/** How often something goes round in that time at about that pace, and how long a beat is then, so that the last of them ends when the time does. */
export function goesEven(seconds: number, pace: number, beats: number): { readonly rounds: number; readonly beatS: number } {
  const rounds = Math.max(1, Math.round((seconds * pace) / (60 * beats)));
  return { rounds, beatS: seconds / (rounds * beats) };
}

/** As much of it as there is time for at about that pace, and how long a beat is then, so that it comes out even with `tail` seconds left over. */
export function paced(seconds: number, forms: readonly string[], [slow, fast]: readonly [number, number], tail: number, per = 4): { readonly form: string; readonly beatS: number } {
  const all = forms.map((form) => ({ form, beatS: (seconds - tail) / beatsOf(form, per) }));
  const off = ({ beatS }: { readonly beatS: number }): number => Math.max(0, 60 / beatS - fast, slow - 60 / beatS);
  return all.reduce((best, one) => (off(one) < off(best) ? one : best));
}
