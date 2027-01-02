/**
 * What is on the air and is not played by anybody.
 *
 * Something that says where it is, or what time it is, or only that it is still
 * there. Each of them goes by a rule, and is the same whenever it is come back to:
 * that is what it is for.
 */

import { midiToHz } from './math.js';
import { createRng } from './rng.js';
import { all, inOrder, type Played, type Spoken, type Writes } from './score.js';
import { timed } from './talk.js';

/** Two times down, and a fourth each time. It could go on for ever, and does. */
const FOUR = [86, 81, 84, 79];

/**
 * A music box, and the creek that it is standing beside. It is wound up at the
 * beginning, and by the end it is nearly run down.
 */
export const fourNotes: Writes = (_seed, seconds) => {
  const notes: Played[] = [all('creek', seconds, 1)];
  let round = 1.2;
  while (round < seconds - 7) {
    const slow = 1 + 0.34 * (round / seconds) ** 2;
    FOUR.forEach((note, i) => notes.push({ at: round + i * 0.98 * slow, lasts: 2.6, by: 'tine', hz: midiToHz(note), loud: [1, 0.86, 0.94, 0.8][i]! }));
    round += 7.4 * slow;
  }
  return { notes: inOrder(notes, seconds) };
};

/** Nine, on bars of wood, so that whoever is looking for the station knows when they have found it. Nobody ever says which it is. */
const NINE = [
  [0, 79], [0.36, 76], [0.72, 79], [1.08, 84], [1.8, 83], [2.16, 79], [2.52, 81], [2.88, 77], [3.6, 79],
] as const;
export const nineNotes: Writes = (_seed, seconds) => {
  const notes: Played[] = [all('room', seconds, 0.03)];
  for (let round = 0.8; round < seconds - 5; round += 6.2) NINE.forEach(([at, note], i) => notes.push({ at: round + at, lasts: 0.6, by: 'xylophone', hz: midiToHz(note), loud: i % 4 === 0 ? 1 : 0.84 }));
  return { notes: inOrder(notes, seconds) };
};

/** Sixteen bars of something for a child, and it has been played so often that two of its teeth are gone. */
const BOX = [
  [0, 2, 84], [2, 1, 83], [3, 2, 81], [5, 1, 79], [6, 1, 77], [7, 1, 79], [8, 1, 81], [9, 3, 79],
  [12, 2, 76], [14, 1, 77], [15, 2, 79], [17, 1, 84], [18, 1, 83], [19, 1, 81], [20, 1, 83], [21, 3, 84],
] as const;
const BOX_UNDER = [60, 65, 65, 64, 60, 64, 67, 60];
export const musicBox: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const gone = [rng.int(0, BOX.length - 1), rng.int(0, BOX.length - 1)];
  const notes: Played[] = [all('room', seconds, 0.04)];
  // It is wound up, and then it goes at the pace that the spring has.
  const when = (beat: number): number => 0.9 + 0.33 * beat * (1 + beat / 900);
  for (let round = 0; when(round * 24 + 24) < seconds - 2; round += 1) {
    BOX.forEach(([beat, beats, note], i) => {
      if (!gone.includes(i)) notes.push({ at: when(round * 24 + beat), lasts: 0.5 + beats * 0.5, by: 'tine', hz: midiToHz(note), loud: 0.7 });
    });
    BOX_UNDER.forEach((note, bar) => [0, 1, 2].forEach((beat) => notes.push({ at: when(round * 24 + bar * 3 + beat), lasts: 1, by: 'tine', hz: midiToHz(note + [0, 7, 12][beat]! + 12), loud: beat ? 0.2 : 0.31 })));
  }
  return { notes: inOrder(notes, seconds) };
};

const CODE: Readonly<Record<string, string>> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...',
  T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
};
/** How long a short one is, seconds: nobody has to write this down in a hurry. */
const SHORT_S = 0.15;
/** When each of them is, short and long, and how long all of it takes. */
export function inMorse(text: string): { readonly marks: readonly (readonly [at: number, lasts: number])[]; readonly lasts: number } {
  const marks: [number, number][] = [];
  let t = 0;
  for (const letter of text) {
    for (const mark of CODE[letter] ?? '') {
      const lasts = mark === '-' ? 3 * SHORT_S : SHORT_S;
      marks.push([t, lasts]);
      t += lasts + SHORT_S;
    }
    t += 2 * SHORT_S;
  }
  return { marks, lasts: Math.max(0, t - 3 * SHORT_S) };
}
export const morse: Writes = (_seed, seconds, { sends }) => {
  const { marks, lasts } = inMorse(sends ?? '');
  const notes: Played[] = [];
  for (let round = 0.8; round + lasts < seconds - 0.5; round += lasts + 3.6) for (const [at, long] of marks) notes.push({ at: round + at, lasts: long, by: 'tone', hz: 1020, loud: 0.8 });
  return { notes: inOrder(notes, seconds) };
};

/** What the first minute of tonight is over there, counted from midnight. */
const BEGAN_AT = 100;
/**
 * A tick for every second, but for one that is left out so that you can hear
 * which it is, a tone for the minute, and somebody who says what minute that is
 * going to have been.
 */
export const timeSignal: Writes = (_seed, seconds, { turn = 0 }) => {
  const notes: Played[] = [{ at: 0, lasts: 0.8, by: 'tone', hz: 1000, loud: 0.9 }];
  for (let second = 1; second < Math.min(60, seconds); second += 1) if (second !== 59) notes.push({ at: second, lasts: 0.012, by: 'tick', hz: 1, loud: 0.9 });
  const minute = (BEGAN_AT + turn + 1) % 1440;
  const [hours, minutes] = [Math.floor(minute / 60), minute % 60];
  const { says } = timed([['recorded', `At the tone, ${hours} ${hours === 1 ? 'hour' : 'hours'}, ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, coordinated universal time.`]]);
  const takes = says[says.length - 1]!.at + says[says.length - 1]!.lasts;
  return { notes: inOrder(notes, seconds), says: says.map((one): Spoken => ({ ...one, at: one.at + 58.4 - takes })).filter(({ at }) => at < seconds) };
};

/** Five short ones and a long one. It is the hour when the long one begins. */
export const sixPips: Writes = (_seed, seconds) => ({
  notes: inOrder([all('room', seconds, 0.03), ...[0, 1, 2, 3, 4, 5].map((n): Played => ({ at: 1.6 + n, lasts: n === 5 ? 0.5 : 0.1, by: 'tone', hz: 1000, loud: 0.9 }))], seconds),
});

/** A little over a second of it and a little over a second without. It has never said why. */
export const buzzer: Writes = (_seed, seconds) => {
  const notes: Played[] = [];
  for (let at = 0.7; at < seconds - 1.4; at += 2.4) notes.push({ at, lasts: 1.15, by: 'buzz', hz: 1, loud: 0.9 });
  return { notes };
};

/** Each of them is lightning, a very long way off. There is no telling when. */
export const whistlers: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const notes: Played[] = [];
  for (let at = rng.range(1, 4); at < seconds - 3; at += rng.range(2.5, 11)) {
    const hz = rng.range(0.75, 1.25);
    notes.push({ at, lasts: 2.6, by: 'whistler', hz, loud: rng.range(0.5, 1) });
    // It has been there and back once more, and is longer about it.
    if (rng.bool(0.4)) notes.push({ at: at + 1.5 / hz, lasts: 3, by: 'whistler', hz: hz * 0.72, loud: rng.range(0.2, 0.4) });
  }
  for (let at = rng.range(10, 30); at < seconds - 8; at += rng.range(25, 60)) {
    const many = rng.int(6, 16);
    for (let n = 0; n < many; n += 1) notes.push({ at: at + rng.range(0, 5), lasts: 0.16, by: 'chirp', hz: rng.range(0.7, 1.5), loud: rng.range(0.15, 0.5) });
  }
  return { notes: inOrder(notes, seconds) };
};

/** It is there, and that is all that can be said for it. */
export const deadCarrier: Writes = () => ({ notes: [], quiets: 1 });

/** What is on every wire out there, and behind it a room with somebody in it, who moves their chair. */
export const humInARoom: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const notes: Played[] = [all('hum', seconds, 1), all('room', seconds, 0.7)];
  for (let at = rng.range(20, 50); at < seconds - 5; at += rng.range(50, 110)) notes.push({ at, lasts: 0.95, by: 'chair', hz: rng.range(0.8, 0.95), loud: 0.22 });
  return { notes: inOrder(notes, seconds), quiets: 0.3 };
};

/** Somebody has put something heavy on one key. There are people in there, and none of them takes it off. */
export const noteInARoom: Writes = (seed, seconds) => {
  const rng = createRng(seed);
  const notes: Played[] = [
    { at: 0, lasts: seconds, by: 'pipe-organ', hz: midiToHz(55), loud: 0.9 },
    { at: 0, lasts: seconds, by: 'pipe-organ', hz: midiToHz(67), loud: 0.2 },
    all('room', seconds, 0.5),
  ];
  // A chair, or two steps, or something put down.
  for (let at = rng.range(4, 14); at < seconds - 5; at += rng.range(9, 32)) {
    const what = rng.int(0, 2);
    if (what === 0) notes.push({ at, lasts: 0.95, by: 'chair', hz: rng.range(0.75, 1.1), loud: rng.range(0.16, 0.3) });
    else if (what === 1) for (let n = 0; n < rng.int(3, 7); n += 1) notes.push({ at: at + n * rng.range(0.52, 0.6), lasts: 0.2, by: 'tap', hz: rng.range(0.42, 0.5), loud: 0.42 - 0.04 * n });
    else notes.push({ at, lasts: 0.3, by: 'kick', hz: 1.2, loud: 0.3 }, { at: at + 0.06, lasts: 0.2, by: 'tap', hz: 0.7, loud: 0.3 });
  }
  return { notes: inOrder(notes, seconds), quiets: 0.6 };
};

/** One height that never changes, and something under it that counts. */
export const slowTick: Writes = (_seed, seconds) => {
  const notes: Played[] = [{ at: 0, lasts: seconds, by: 'tone', hz: 620, loud: 0.2 }];
  for (let at = 1; at < seconds - 0.5; at += 2) notes.push({ at, lasts: 0.09, by: 'slow-tick', hz: at % 4 === 1 ? 1 : 0.92, loud: 0.8 });
  return { notes, quiets: 0.4 };
};

/** Forty-two times a minute, and it has never been forty-one. */
export const BEATS_A_MINUTE = 42;
export const heartbeat: Writes = (_seed, seconds) => {
  const notes: Played[] = [];
  const every = 60 / BEATS_A_MINUTE;
  for (let n = 0; 0.6 + n * every < seconds - 0.8; n += 1) notes.push({ at: 0.6 + n * every, lasts: 0.34, by: 'beat', hz: 1, loud: 1 }, { at: 0.6 + n * every + 0.34, lasts: 0.3, by: 'beat', hz: 1.18, loud: 0.62 });
  return { notes, quiets: 0.75 };
};
