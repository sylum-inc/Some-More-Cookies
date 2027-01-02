/**
 * Whoever is on the air, and what they have to say.
 *
 * What a station says is in its campsite's file, a line at a time with who says
 * it. Here it is given its time: a breath after a comma, a longer one when a
 * sentence is over, and for somebody else to answer as long as that takes. What
 * goes out over a set that somebody is holding has the button in it as well, and
 * the noise of the line for as long as it is down.
 */

import type { RadioLine, RadioVoice } from '@somemore/sim';
import { createRng, type Rng } from './rng.js';
import { SOUNDS, lastsToSay, type Phrase, type Said, type SoundId, type Speaker } from './saying.js';
import { all, inOrder, type Played, type Score, type Spoken, type Writes } from './score.js';
import { SPEAKERS } from './speakers.js';
import { phrasesOf } from './words.js';

/** How long they stop for, seconds: at a comma, at the end of a sentence, and before whoever is next. */
const STOPS = { ',': 0.15, '.': 0.42, '?': 0.5 } as const;
const BEFORE_THE_NEXT_S = 0.8;
/** And before the first of it. */
const BEGINS_S = 0.45;

/** One line of somebody's, from `at` on, and when it is over. */
function line(phrases: readonly Phrase[], who: Speaker, at: number, loud: number): { readonly says: Spoken[]; readonly over: number } {
  let t = at;
  let over = at;
  const says = phrases.map((phrase): Spoken => {
    const lasts = lastsToSay(phrase, who);
    const one = { at: t, lasts, who, phrase, loud };
    over = t + lasts;
    t = over + STOPS[phrase.ends] * who.slow;
    return one;
  });
  return { says, over };
}

/** Everything that is said, and how long that takes altogether. */
export function timed(lines: readonly RadioLine[], over?: 'two-way' | 'repeater' | null): { readonly says: readonly Spoken[]; readonly keyed: readonly (readonly [from: number, to: number])[]; readonly takes: number } {
  const says: Spoken[] = [];
  const keyed: [number, number][] = [];
  let t = BEGINS_S;
  let ends = 0;
  for (const [voice, text, restS] of lines) {
    const who = SPEAKERS[voice];
    // With a button to press, it is down before they begin, and they wait for it.
    const said = line(phrasesOf(text, who.isBritish), who, t + (over ? 0.22 : 0), 1);
    says.push(...said.says);
    keyed.push([t, said.over + 0.1]);
    ends = said.over + (over === 'repeater' ? 1.1 : over ? 0.3 : 0.05);
    t = said.over + (restS ?? BEFORE_THE_NEXT_S);
  }
  return { says, keyed, takes: ends };
}

export const talk: Writes = (_seed, seconds, { says: lines, over }) => {
  const { says, keyed } = timed(lines ?? [], over);
  const notes: Played[] = over ? [] : [all('room', seconds, 0.05)];
  // On a hill between the two there is something that says it all again, and stays on for a moment to see whether that was all.
  const stays = over === 'repeater' ? 0.85 : 0;
  if (over) {
    for (const [from, to] of keyed) {
      notes.push({ at: from, lasts: 0.05, by: 'click', hz: 1, loud: 0.8 }, { at: from, lasts: to - from + stays, by: 'line', hz: 1, loud: 0.3 });
      if (stays) notes.push({ at: to + 0.4, lasts: 0.13, by: 'tone', hz: 1180, loud: 0.34 });
      notes.push({ at: to + stays, lasts: 0.14, by: 'line', hz: 1, loud: 1 }, { at: to + stays, lasts: 0.05, by: 'click', hz: 0.8, loud: 0.9 });
    }
  }
  return { notes: inOrder(notes, seconds), says: inOrder(says, seconds), ...(over ? { onAir: keyed.map(([from, to]) => [from, to + stays] as const) } : {}) };
};

/* --------------------------------------------------- in no language you know */

const BEGIN: readonly SoundId[] = ['b', 'd', 'g', 'k', 't', 'p', 'm', 'n', 'l', 'r', 's', 'v', 'z', 'y', 'ch', 'hh'];
const OPEN: readonly SoundId[] = ['aa', 'eh', 'iy', 'ao', 'uw', 'aa', 'eh', 'ao'];
const END: readonly SoundId[] = ['n', 's', 'r', 'l', 'm', 'sh', 't'];

/** A few words that are nobody's, and sound as if they were somebody's. */
function tongue(rng: Rng, ends: Phrase['ends']): Phrase {
  const says: Said[] = [];
  const words = rng.int(2, 5);
  for (let word = 0; word < words; word += 1) {
    const syllables = rng.pick([1, 2, 2, 3, 3, 4], 2);
    for (let n = 0; n < syllables; n += 1) {
      const leans = n === Math.max(0, syllables - 2);
      const isLast = n === syllables - 1;
      if (n > 0 || rng.bool(0.8)) says.push({ sound: rng.pick(BEGIN, 'd'), weight: 0 });
      if (rng.bool(0.14) && SOUNDS[says[says.length - 1]?.sound ?? 'aa'].of === 'stop') says.push({ sound: 'r', weight: 0 });
      const shut = isLast ? rng.bool(0.4) : rng.bool(0.15);
      says.push({ sound: rng.pick(OPEN, 'aa'), weight: leans ? 1 : isLast ? 2 : 0, ...(isLast && !shut ? { ends: true } : {}) });
      if (shut) says.push({ sound: rng.pick(END, 'n'), weight: 0, ...(isLast ? { ends: true } : {}) });
    }
  }
  return { says, ends };
}

/** Somebody with a good deal to say, and all of it a long way away. */
export const anotherTongue: Writes = (seed, seconds, { by }) => {
  const rng = createRng(seed);
  const who = SPEAKERS[by ?? 'warm'];
  const says: Spoken[] = [];
  for (let t = BEGINS_S; ; ) {
    const phrases = Array.from({ length: rng.int(1, 3) }, (_, n, last = n === 0) => tongue(rng, last && rng.bool(0.15) ? '?' : ',')).reverse();
    phrases[phrases.length - 1] = { ...phrases[phrases.length - 1]!, ends: rng.bool(0.15) ? '?' : '.' };
    const said = line(phrases, who, t, 1);
    if (said.over > seconds - 0.3) break;
    says.push(...said.says);
    t = said.over + rng.range(0.35, 1.1);
  }
  return { notes: [all('room', seconds, 0.05)], says };
};

/** It was not the first time that he had heard that one. */
export const laughsOnce: Writes = (_seed, seconds, { by }) => {
  const ha = (weight: Said['weight'], ends = false): Said[] => [{ sound: 'hh', weight: 0 }, { sound: 'aa', weight, ...(ends ? { ends: true } : {}) }];
  const who: Speaker = { ...SPEAKERS[by ?? 'ballpark'], falls: 9, slow: 0.86, breath: 0.34 };
  const phrase: Phrase = { says: [...ha(1), ...ha(2), ...ha(2), ...ha(2), ...ha(0), ...ha(0, true)], ends: '.' };
  return { notes: [all('room', seconds, 0.14)], says: [{ at: 1.3, lasts: lastsToSay(phrase, who), who, phrase, loud: 1.1 }] };
};

/** What somebody says who does not know that they are on the air. */
export const overheard = (voice: RadioVoice, text: string, at: number, loud: number): Score['says'] => line(phrasesOf(text), SPEAKERS[voice], at, loud).says;
