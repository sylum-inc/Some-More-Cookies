/**
 * What each of them has to say for itself, and how it sounds getting about.
 *
 * Every campsite's file says of every animal there what it is like, and most of
 * them say what it sounds like: a song that falls down the scale and slows as it
 * goes, one flat croak, somebody laughing quietly at the far end of a corridor.
 * Until this existed they were all the same four noises at a pitch made out of
 * the letters in their names. This is those sentences, written down as they go.
 *
 * One that is silent in its own file says nothing here. There are a good many of
 * those, and they are heard getting about, or not at all.
 *
 * All of it is lines (`calls.ts`). Nothing here is a recording and nothing here
 * is random except where it says so.
 */

import { again, BUBBLING, CURLEE, HOWL, WAIL, YODELS, yips, type Line, type Said, type Sung } from './calls.js';
import { lerp } from './math.js';
import { createRng, hashSeed } from './rng.js';

export interface Speech extends Omit<Sung, 'peak'> {
  readonly said: Said;
}

export interface Creature {
  /** What that is, to somebody who cannot tell yet who it was. */
  readonly heard?: string;
  /** What it says now and then. Left out for one that says nothing. */
  readonly says?: Speech;
  /** And once in a while, this instead. */
  readonly or?: Speech;
  /** What it says to being frightened off. */
  readonly alarm?: Speech;
  /** And what it says when the machine has finished, because it has been listening to it. */
  readonly afterMachine?: Speech;
  /** As loud as it is ever heard to be, and how near to it that is, metres. */
  readonly loud: number;
  readonly nearM: number;
  /** So many times as often as anybody else. */
  readonly often?: number;
  /** Once a night, and no more than that. */
  readonly once?: true;
  /** It is answered, from the other side of whoever is listening. By itself. */
  readonly answers?: true;
  /** 0 is a mouse and 1 is as big as anything here gets. Nothing for one that nobody would hear moving. */
  readonly heavy: number;
  /** It flies, and nobody hears it do that. */
  readonly hushed?: true;
}

/* --- Ways of putting a note ------------------------------------------------ */

/** Up to it, along it, and off the end of it. */
const note = (seconds: number, from: number, to = from, soft = 0.2): Line => [
  [0, from, 0],
  [seconds * soft, lerp(from, to, soft), 1],
  [seconds * 0.7, lerp(from, to, 0.7), 0.82],
  [seconds, to, 0],
];
/** Hard to begin with, and then there is less of it. */
const struck = (seconds: number, from: number, to = from): Line => [
  [0, from, 0],
  [Math.min(0.006, seconds * 0.12), from, 1],
  [seconds * 0.45, lerp(from, to, 0.6), 0.45],
  [seconds, to, 0],
];
/** So many of one, evenly. */
const row = (times: number, one: Line, every: number, pitch = (_t: number): number => 1, loud = (_t: number): number => 1): Line => again(times, one, (_, t) => [every, pitch(t), loud(t)]);

/** A whistle with some tin in it. */
const TIN = [[1, 1], [2, 0.05], [3, 0.07]] as const;
/** A pipe: a bird that means to be heard over the sea. */
const PIPED = [[1, 1], [2, 0.28], [3, 0.08]] as const;
/** Something with its beak shut, a good way down. */
const HOOTED = [[1, 1], [2, 0.32], [3, 0.1]] as const;
const HOWLED = [[1, 1], [2, 0.24], [3, 0.07]] as const;

/* --- The ones that take some saying ---------------------------------------- */

/** "Who cooks for you, who cooks for you-all." */
const WHO_COOKS: Said = [
  [0, note(0.16, 292, 300)],
  [0.32, note(0.21, 318, 306)],
  [0.64, note(0.12, 296, 296)],
  [0.86, [[0, 318, 0], [0.05, 334, 1], [0.24, 312, 0.8], [0.42, 268, 0]]],
  [1.66, note(0.16, 292, 300)],
  [1.98, note(0.21, 318, 306)],
  [2.3, note(0.12, 296, 296)],
  [2.52, note(0.2, 326, 318)],
  [2.76, [[0, 330, 0], [0.06, 348, 1], [0.3, 300, 0.9], [0.52, 232, 0.6], [0.74, 176, 0]]],
];

/** "A song about eight seconds long and roughly forty notes in it." The same forty every time, because that is its song. */
function fortyNotes(): Said {
  const rng = createRng(hashSeed('pacific_wren'));
  const said: [number, Line][] = [];
  let at = 0;
  for (const many of [5, 9, 4, 7, 6, 11]) {
    const every = many > 6 ? rng.range(0.1, 0.13) : rng.range(0.25, 0.36);
    const hz = rng.range(4300, 6900);
    const goes = rng.range(0.74, 1.3);
    said.push([at, row(many, note(every * 0.72, hz, hz * goes, 0.12), every, (t) => 1 + 0.09 * Math.sin(t * 5), (t) => 0.7 + 0.3 * t)]);
    at += many * every + rng.range(0.03, 0.09);
  }
  return said;
}

/** "A song that falls down the scale and slows as it goes." */
const DOWN_THE_CANYON: Said = [
  [0, again(16, [[0, 1160, 0], [0.012, 1160, 1], [0.1, 900, 0.86], [0.15, 800, 0]], (_, t) => [lerp(0.115, 0.33, t * t), 4.55 * (1.86 / 4.55) ** t, 1 - 0.35 * t])],
  [3.35, note(0.3, 2300, 2050), { rough: [62, 0.8], peak: 0.5 }],
  [3.8, note(0.34, 2250, 1950), { rough: [58, 0.8], peak: 0.4 }],
];

/** A whole tune, and the end of it all in a hurry. */
const TUNE: Said = [
  [0, note(0.17, 2320, 2280)],
  [0.21, note(0.22, 3080, 2960)],
  [0.49, note(0.15, 2480, 2420)],
  [0.7, note(0.2, 1930, 1880)],
  [0.94, again(11, note(0.05, 2000, 1800, 0.15), (i) => [0.062, [1.6, 1.05, 1.75, 1.2, 1.5, 0.95, 1.65, 1.1, 1.35, 0.92, 1.2][i]!, 1 - i * 0.05])],
];

const CHIP: Line = [[0, 4700, 0], [0.004, 4900, 1], [0.018, 3300, 0.6], [0.034, 2700, 0]];
/** "Loud out of all proportion." It starts by saying it, and then it cannot stop. */
const SCOLDS: Said = [
  [0, again(9, CHIP, (_, t) => [lerp(0.44, 0.13, t), 1, 0.6 + 0.4 * t])],
  [2.55, again(52, CHIP, (i, t) => [0.055 + 0.012 * Math.sin(i * 0.9), 0.94 + 0.1 * Math.sin(t * 9), 0.75 + 0.25 * Math.sin(t * 17)])],
  [5.75, again(5, CHIP, () => [0.24, 1.05, 0.7])],
];
const SCOLDING = { wave: 'air', mouth: [[1, 2.6, 1], [1.7, 3, 0.5]] } as const;

const PEENT: Said = [[0, [[0, 2900, 0], [0.03, 3150, 0.8], [0.2, 3300, 1], [0.29, 3100, 0.7], [0.34, 2900, 0]]]];
const NASAL = { partials: [[1, 1], [1.33, 0.5], [0.71, 0.42]], rough: [112, 0.95] } as const;
/** It comes down as if it had been dropped, and pulls out of that, and that is its wings. */
const BOOMS: Speech = { said: [[0, [[0, 118, 0], [0.18, 150, 0.5], [0.42, 168, 1], [0.7, 96, 0.7], [0.92, 72, 0]]]], wave: 'sawtooth', mouth: [[190, 1.2, 1], [420, 1.6, 0.6]], rough: [31, 0.7], breath: 0.7 };

const CROAK: Line = [[0, 212, 0], [0.03, 232, 1], [0.2, 214, 0.9], [0.32, 172, 0]];
const CROAKED = { wave: 'sawtooth', mouth: [[760, 2, 1], [1380, 3, 0.9], [2700, 3, 0.35]], rough: [37, 0.9], breath: 0.3 } as const;
/** A tap that somebody has not quite turned off. */
const DRIP: Line = [[0, 540, 0], [0.01, 610, 1], [0.045, 1420, 0.85], [0.075, 1680, 0]];
const KNOCK: Line = [[0, 980, 0], [0.003, 1010, 1], [0.022, 760, 0.45], [0.05, 610, 0]];

const BAA: Line = [[0, 196, 0], [0.07, 236, 0.9], [0.5, 229, 1], [0.76, 206, 0.6], [0.9, 176, 0]];
const SHEEP_MOUTH = [[640, 3, 1], [1160, 4, 0.75], [2500, 4, 0.4]] as const;

/** The note, and after a long time the same one a semitone away. */
const TUNING_UP: Line = [[0, 2480, 0], [0.35, 2480, 0.75], [1.2, 2480, 1], [1.75, 2480, 0.8], [2.1, 2480, 0]];
const BUZZED = { partials: [[1, 1], [1.043, 0.75]], rough: [96, 0.45] } as const;

const TAIL_ON_WATER: Speech = {
  said: [
    [0, struck(0.09, 1500, 700), { wave: 'air', mouth: [[1, 0.5, 1]] }],
    [0.004, struck(0.22, 170, 78), { partials: [[1, 1], [2, 0.4]], peak: 0.7 }],
    [0.05, [[0, 900, 0], [0.05, 1000, 0.5], [0.35, 620, 0.22], [0.8, 480, 0]], { wave: 'air', mouth: [[1, 0.7, 1]], peak: 0.35 }],
  ],
};

/** Air let go of through a nose that has been under water. */
const BREATH: Speech = { said: [[0, [[0, 620, 0], [0.05, 820, 1], [0.32, 700, 0.5], [0.95, 520, 0]]]], wave: 'air', mouth: [[1, 0.7, 1]] };

const QUOK: Speech = { said: [[0, [[0, 322, 0], [0.02, 338, 1], [0.13, 300, 0.8], [0.23, 226, 0]]]], wave: 'sawtooth', mouth: [[860, 2, 1], [1720, 3, 0.7], [2850, 4, 0.3]], rough: [68, 0.55], breath: 0.5 };

/* --- All of them ----------------------------------------------------------- */

const NOTHING = { loud: 0, nearM: 1 } as const;

const nighthawk: Creature = { heard: 'one flat buzz', says: { said: PEENT, ...NASAL }, or: BOOMS, loud: 0.3, nearM: 5, often: 1.3, heavy: 0.3, hushed: true };
const beaver: Creature = { alarm: TAIL_ON_WATER, loud: 0.5, nearM: 7, heavy: 0.55 };
const redSquirrel: Creature = { heard: 'something small, scolding', says: { said: SCOLDS, ...SCOLDING }, alarm: { said: [[0, again(16, CHIP, () => [0.06])]], ...SCOLDING }, loud: 0.34, nearM: 4, often: 1.8, heavy: 0.2 };

export const CREATURES: Readonly<Record<string, Creature>> = {
  /* Pine Hollow */
  grey_jay: { heard: 'a soft whistle', says: { said: [[0, [[0, 2050, 0], [0.05, 2320, 0.8], [0.18, 2220, 1], [0.34, 1640, 0.5], [0.42, 1480, 0]]], [0.62, note(0.16, 1900, 1650), { peak: 0.6 }]], partials: TIN }, loud: 0.17, nearM: 3.5, heavy: 0.2 },
  douglas_squirrel: redSquirrel,
  flying_squirrel: { ...NOTHING, heavy: 0.12, hushed: true },
  // "A repeating tin-whistle note from the dark, always further away than it sounds."
  saw_whet_owl: { heard: 'one note, over and over', says: { said: [[0, row(13, note(0.13, 1085, 1098), 0.53)]], partials: TIN }, loud: 0.15, nearM: 8, heavy: 0.15, hushed: true },
  deer_mouse: { ...NOTHING, heavy: 0.06 },

  /* Longlight Shore */
  // "Objects to you at length."
  oystercatcher: {
    heard: 'piping, faster and faster',
    says: { said: [[0, again(20, [[0, 2450, 0], [0.018, 2620, 0.8], [0.06, 3250, 1], [0.1, 2900, 0.6], [0.13, 2500, 0]], (_, t) => [lerp(0.42, 0.105, t ** 0.7), 1 + 0.05 * t, 0.7 + 0.3 * Math.sin(t * Math.PI)])]], partials: PIPED },
    alarm: { said: [[0, row(9, [[0, 2500, 0], [0.02, 2700, 0.9], [0.08, 3350, 1], [0.13, 2700, 0]], 0.16)]], partials: PIPED },
    loud: 0.3, nearM: 5, often: 1.4, heavy: 0.25,
  },
  sanderling: { heard: 'a great many small voices', says: { said: [[0, again(9, note(0.035, 3500, 4300), (i) => [[0.11, 0.24, 0.09, 0.31, 0.14, 0.1, 0.26, 0.12, 0.1][i]!, 1 + 0.06 * Math.sin(i * 2.3), 0.6 + 0.4 * Math.abs(Math.sin(i * 1.7))])]] }, loud: 0.09, nearM: 4, heavy: 0.12 },
  shore_fox: { ...NOTHING, heavy: 0.3 },
  harbour_seal: { heard: 'a breath being let go', says: BREATH, loud: 0.3, nearM: 6, heavy: 0.5 },
  ghost_crab: { ...NOTHING, heavy: 0.04 },

  /* Lantern Mesa */
  canyon_wren: { heard: 'a song coming down the scale', says: { said: DOWN_THE_CANYON }, loud: 0.26, nearM: 5, heavy: 0.08 },
  kangaroo_rat: { ...NOTHING, heavy: 0.12 },
  // "Calls its own name, twice, then waits an unreasonable amount of time."
  poorwill: {
    heard: 'two notes, twice',
    says: {
      said: [0, 1.22].flatMap((at): Said => [
        [at, [[0, 1170, 0], [0.03, 1290, 0.75], [0.1, 1190, 0.85], [0.17, 1040, 0.15], [0.2, 1040, 0]]],
        [at + 0.2, [[0, 1380, 0], [0.05, 1720, 1], [0.17, 1500, 0.95], [0.29, 1230, 0]]],
        [at + 0.53, note(0.06, 1120, 1060), { peak: 0.28 }],
      ]),
    },
    loud: 0.2, nearM: 5, often: 0.6, heavy: 0.15, hushed: true,
  },
  ringtail: { ...NOTHING, heavy: 0.22 },
  bark_scorpion_glow: { ...NOTHING, heavy: 0 },

  /* Meltwater Cirque */
  white_winged_snowfinch: { heard: 'a thin chirrup', says: { said: [[0, note(0.07, 4300, 3500)], [0.17, note(0.06, 3700, 4500)], [0.34, [[0, 4600, 0], [0.02, 4700, 1], [0.12, 3000, 0.7], [0.17, 2600, 0]]], [0.72, note(0.06, 4100, 3600), { peak: 0.6 }]], partials: PIPED }, loud: 0.15, nearM: 3.5, heavy: 0.12 },
  // "Makes one absurd bleat, and is not there when you look back."
  pika: { heard: 'one bleat', says: { said: [[0, [[0, 1080, 0], [0.012, 1240, 1], [0.1, 1190, 0.95], [0.17, 980, 0]]]], wave: 'sawtooth', mouth: [[2500, 2.2, 1], [4100, 3, 0.7], [1240, 2, 0.5]] }, loud: 0.36, nearM: 5, often: 1.4, heavy: 0.12 },
  // "Lands like thrown gravel."
  rosy_finch: {
    heard: 'a whole flock of something',
    says: {
      said: [0, 1, 2].map((k): Said[number] => [k * 0.13, again(9 - k, [[0, 4100, 0], [0.01, 4300, 1], [0.05, 2900, 0.8], [0.075, 2500, 0]], (i) => [0.12 + 0.09 * Math.abs(Math.sin(i * 2.7 + k)), 1 - k * 0.07 + 0.05 * Math.sin(i * 1.9), 0.5 + 0.5 * Math.abs(Math.cos(i + k))]), { peak: 1 - k * 0.2 }]),
      partials: PIPED,
    },
    loud: 0.14, nearM: 4, heavy: 0.12,
  },
  ermine: { alarm: { said: [[0, row(11, struck(0.035, 3900, 3000), 0.06)]], wave: 'sawtooth', mouth: [[3600, 2, 1]] }, loud: 0.2, nearM: 3, heavy: 0.1 },
  nutcracker: {
    heard: 'something rasping',
    says: { said: [0, 0.62, 1.2].map((at, i): Said[number] => [at, [[0, 590, 0], [0.03, 640, 1], [0.32, 600, 0.9], [0.44, 520, 0]], { peak: 1 - i * 0.12 }]), wave: 'sawtooth', mouth: [[1750, 1.6, 1], [3050, 2, 0.8]], rough: [54, 0.85], breath: 0.4 },
    loud: 0.42, nearM: 5, heavy: 0.22,
  },

  /* Sweetgrass Coulee */
  meadowlark: { heard: 'most of a tune', says: { said: TUNE, partials: [[1, 1], [2, 0.12]] }, loud: 0.25, nearM: 6, often: 1.3, heavy: 0.15 },
  beaver,
  nighthawk,
  // "Lets you know it is there by choosing to."
  coyote: { heard: 'a howl', says: { said: [[0, yips(3, 0.21), { peak: 0.6 }], [0.9, HOWL], [2.5, YODELS, { pitch: 1.18, peak: 0.6 }], [3.1, HOWL, { pitch: 0.92, peak: 0.8, slow: 1.1 }]], partials: HOWLED }, loud: 0.2, nearM: 16, heavy: 0.35 },
  pelican: { ...NOTHING, heavy: 0.75, hushed: true },
  catfish: { ...NOTHING, heavy: 0.8 },

  /* Cicada Bottoms */
  prothonotary_warbler: { heard: 'one sweet note, eight times', says: { said: [[0, row(8, [[0, 3700, 0], [0.015, 3850, 0.9], [0.075, 4900, 1], [0.1, 5150, 0]], 0.17, () => 1, (t) => 0.65 + 0.35 * t)]] }, loud: 0.22, nearM: 5, heavy: 0.1 },
  // "Calls the eight-note phrase from close range and then answers itself from the other side."
  barred_owl: { heard: 'eight notes, and an answer', says: { said: WHO_COOKS, partials: HOOTED, breath: 0.1 }, loud: 0.3, nearM: 6, answers: true, heavy: 0.4, hushed: true },
  raccoon: { heard: 'a low churring', says: { said: [[0, [[0, 210, 0], [0.12, 250, 0.8], [0.6, 272, 1], [0.85, 230, 0.6], [1.0, 190, 0]]], [1.25, [[0, 220, 0], [0.1, 262, 0.7], [0.4, 270, 0.8], [0.62, 210, 0]]]], wave: 'sawtooth', mouth: [[720, 1.4, 1], [1750, 2, 0.45]], rough: [23, 0.95] }, loud: 0.16, nearM: 3, heavy: 0.45 },
  // "At a volume that goes through the boards and into your feet."
  bullfrog: {
    heard: 'something very deep',
    says: { said: [[0, note(0.5, 104, 97, 0.12)], [0.76, note(0.46, 107, 98, 0.12)], [1.46, note(0.74, 103, 92, 0.12)]], wave: 'sawtooth', mouth: [[215, 3, 1], [560, 3, 0.5], [1450, 3, 0.36]], rough: [43, 0.35] },
    loud: 0.6, nearM: 4, often: 2.4, heavy: 0.2,
  },
  gar: { heard: 'a gulp', says: { said: [[0, [[0, 150, 0], [0.04, 180, 1], [0.12, 420, 0.9], [0.18, 560, 0]]], [0.12, [[0, 700, 0], [0.08, 900, 0.5], [0.5, 520, 0]], { wave: 'air', mouth: [[1, 0.8, 1]], peak: 0.5 }]], partials: [[1, 1], [2, 0.3]] }, loud: 0.42, nearM: 6, once: true, heavy: 0.7 },

  /* Ashfall Barrens */
  horned_lark: { heard: 'something tinkling', says: { said: [[0, again(4, note(0.045, 4500, 4900), (_, t) => [lerp(0.26, 0.15, t)])], [0.78, again(9, note(0.04, 4700, 5300), (i, t) => [0.058, 1 + 0.16 * t + 0.05 * (i % 2), 0.9])]] }, loud: 0.14, nearM: 5, heavy: 0.1 },
  arctic_hare: { ...NOTHING, heavy: 0.35 },
  // "Makes a sound like a dripping tap when the machine finishes."
  raven: {
    heard: 'one low croak',
    says: { said: [[0, CROAK, { pitch: 0.8, slow: 1.25, peak: 0.5 }]], ...CROAKED },
    alarm: { said: [[0, CROAK], [0.42, CROAK, { pitch: 0.95 }]], ...CROAKED },
    afterMachine: { said: [[0, DRIP], [0.62, DRIP, { pitch: 0.94 }], [1.22, DRIP, { pitch: 1.03 }], [1.86, DRIP, { pitch: 0.97 }]], partials: [[1, 1], [2, 0.16]], mouth: [[900, 0.8, 1], [1650, 1.6, 0.6]] },
    loud: 0.38, nearM: 5, often: 1.2, heavy: 0.4,
  },
  // "Like someone laughing quietly at the far end of a corridor."
  ptarmigan: { heard: 'somebody laughing, quietly', says: { said: [[0, again(10, [[0, 470, 0], [0.018, 590, 1], [0.06, 560, 0.75], [0.095, 440, 0]], (_, t) => [lerp(0.13, 0.215, t), lerp(1.08, 0.8, t), lerp(1, 0.4, t)])]], wave: 'triangle', mouth: [[610, 1.4, 1], [1180, 2.4, 0.5]], breath: 0.16 }, loud: 0.24, nearM: 4, heavy: 0.2 },

  /* Mirror Flats */
  burrowing_owl: { heard: 'two low notes', says: { said: [[0, note(0.2, 655, 625)], [0.38, note(0.56, 672, 604, 0.12)]], partials: [[1, 1], [2, 0.1]], breath: 0.08 }, alarm: { said: [[0, row(6, struck(0.07, 3300, 2100), 0.13)]], wave: 'air', mouth: [[1, 1.6, 1]] }, loud: 0.24, nearM: 5, heavy: 0.15, hushed: true },
  // "Silent unless startled, and then absurdly loud."
  avocet: { alarm: { said: [[0, row(11, [[0, 2250, 0], [0.018, 2450, 0.9], [0.07, 2980, 1], [0.13, 2350, 0]], 0.2)]], partials: [[1, 1], [2, 0.42], [3, 0.2]] }, loud: 0.62, nearM: 8, heavy: 0.25 },
  kit_fox: { ...NOTHING, heavy: 0.2 },
  night_heron: { heard: 'one croak', says: QUOK, loud: 0.5, nearM: 6, once: true, heavy: 0.3 },

  /* Foxglove Fells */
  // "Goes up almost vertically, sings on the way down."
  meadow_pipit: { heard: 'thin notes, coming down', says: { said: [[0, again(12, note(0.045, 5000, 4500), (_, t) => [lerp(0.25, 0.12, t), 1, 0.5 + 0.5 * t])], [2.3, again(17, note(0.06, 5700, 5000), (_, t) => [lerp(0.1, 0.15, t), lerp(1, 0.68, t)])], [4.5, row(3, note(0.19, 4700, 4300), 0.27)]] }, loud: 0.13, nearM: 5, heavy: 0.08 },
  curlew: { heard: 'a call that rises and bubbles', says: { said: [[0, CURLEE, { slow: 1.12 }], [0.9, CURLEE], [1.62, CURLEE, { slow: 0.88 }], [2.2, BUBBLING]] }, loud: 0.15, nearM: 14, heavy: 0 },
  hill_sheep: { heard: 'a sheep', says: { said: [[0, BAA], [1.35, BAA, { pitch: 0.84, slow: 1.1, peak: 0.7 }]], wave: 'sawtooth', mouth: SHEEP_MOUTH, rough: [9.2, 0.55], breath: 0.12 }, loud: 0.34, nearM: 4, heavy: 0.6 },
  short_eared_owl: { ...NOTHING, heavy: 0.2, hushed: true },
  // "A soft purring chorus."
  moor_frog: { heard: 'something purring', says: { said: [[0, [[0, 410, 0], [0.18, 425, 0.8], [0.9, 432, 1], [1.2, 420, 0]]], [0.35, [[0, 372, 0], [0.2, 384, 0.8], [1.0, 390, 0.9], [1.3, 380, 0]]], [0.9, [[0, 448, 0], [0.2, 462, 0.7], [0.8, 466, 0.9], [1.1, 450, 0]]]], wave: 'triangle', mouth: [[430, 1.2, 1], [900, 2, 0.6]], rough: [26, 1] }, loud: 0.17, nearM: 4, often: 2.6, heavy: 0.05 },

  /* Cedar Switchback */
  chestnut_backed_chickadee: { heard: 'a small hoarse voice', says: { said: [[0, note(0.05, 6900, 6300)], [0.09, note(0.05, 6500, 5900)], [0.19, row(3, note(0.13, 440, 425, 0.15), 0.16), { wave: 'sawtooth', mouth: [[3700, 3, 1], [4700, 4, 0.7], [2900, 4, 0.4]] }]] }, loud: 0.22, nearM: 3.5, often: 1.6, heavy: 0.08 },
  varied_thrush: { heard: 'one long buzzing note', says: { said: [[0, TUNING_UP], [6.4, TUNING_UP, { pitch: 1.0595 }]], ...BUZZED }, loud: 0.15, nearM: 9, heavy: 0.18 },
  pacific_wren: { heard: 'a very long song from something very small', says: { said: fortyNotes() }, loud: 0.2, nearM: 3, heavy: 0.05 },
  black_bear_sign: { ...NOTHING, heavy: 0 },
  rough_skinned_newt: { ...NOTHING, heavy: 0 },
  flying_squirrel_cedar: { ...NOTHING, heavy: 0.12, hushed: true },

  /* Copperline Halt */
  barn_swallow: { heard: 'twittering', says: { said: [[0, again(13, note(0.045, 3600, 4300), (i) => [0.085 + 0.03 * Math.sin(i * 2.1), [1, 1.18, 0.86, 1.3, 1.02, 0.8, 1.22, 0.95, 1.34, 0.9, 1.1, 1.26, 0.84][i]!, 0.6 + 0.4 * Math.abs(Math.sin(i))])], [1.2, note(0.34, 3150, 2900), { rough: [29, 0.95], peak: 0.7 }]], partials: PIPED }, loud: 0.15, nearM: 4, often: 1.3, heavy: 0.08 },
  // "Screams exactly once a night, which is startling and then very quickly funny."
  barn_owl: { heard: 'a scream, which is only an owl', says: { said: [[0, [[0, 1500, 0], [0.12, 1900, 0.6], [0.9, 2350, 1], [1.35, 2250, 0.9], [1.6, 1700, 0]], { wave: 'air', mouth: [[1, 1.3, 1], [1.8, 1.6, 0.5]] }], [0.04, [[0, 1150, 0], [0.15, 1400, 0.6], [0.95, 1720, 1], [1.5, 1300, 0]], { wave: 'sawtooth', mouth: [[2300, 1.6, 1]], peak: 0.4 }]], rough: [61, 0.6] }, loud: 0.32, nearM: 7, once: true, heavy: 0.3, hushed: true },
  pack_rat: { ...NOTHING, heavy: 0.16 },
  nighthawk_halt: nighthawk,
  stock_tank_frog: { heard: 'something creaking, with an echo to it', says: { said: [[0, again(17, struck(0.034, 1900, 1750), (_, t) => [0.052, lerp(1, 1.42, t), 0.5 + 0.5 * t])], [2.1, again(17, struck(0.034, 1900, 1750), (_, t) => [0.05, lerp(1, 1.44, t), 0.5 + 0.5 * t]), { peak: 0.9 }]], wave: 'sawtooth', mouth: [[2350, 2.4, 1], [612, 11, 0.35]] }, loud: 0.3, nearM: 4, often: 2.4, heavy: 0.05 },
  pronghorn: { ...NOTHING, heavy: 0.85 },

  /* Loonwater Narrows */
  // "Rattling like a wound-up toy."
  belted_kingfisher: { heard: 'a long dry rattle', says: { said: [[0, again(38, [[0, 2650, 0], [0.003, 3100, 1], [0.016, 2650, 0.5], [0.03, 2450, 0]], (i, t) => [0.043 + 0.012 * Math.sin(i * 0.7), 1 + 0.07 * Math.sin(t * 11), 0.6 + 0.4 * Math.sin(Math.min(1, t * 1.4) * Math.PI)])]], wave: 'sawtooth', mouth: [[3050, 1.5, 1], [4700, 2, 0.6]] }, loud: 0.4, nearM: 6, often: 2.5, heavy: 0.2 },
  loon: { heard: 'a wail', says: { said: [[0, WAIL], [2.2, WAIL, { pitch: 1.07, peak: 0.6 }]], partials: [[1, 1], [2, 0.3], [3, 0.13]] }, loud: 0.26, nearM: 10, heavy: 0.4 },
  beaver_narrows: beaver,
  red_squirrel_north: redSquirrel,
  moose_sign: { ...NOTHING, heavy: 1 },
  whiskeyjack: { ...NOTHING, heavy: 0.15 },
};

/** Nobody has said what it is like. It says nothing, and it is about as big as a cat. */
const A_STRANGER: Creature = { ...NOTHING, heavy: 0.3 };
export const creatureOf = (speciesId: string): Creature => CREATURES[speciesId] ?? A_STRANGER;

/* --- The same ones, a long way off ----------------------------------------- */

/** What of any of them is heard from further off than anybody can see it. */
export const FAR_OFF = {
  owl: CREATURES['saw_whet_owl']!.says!,
  thrush: { said: [[0, TUNING_UP]], ...BUZZED },
  heron: QUOK,
  tail: TAIL_ON_WATER,
  // "Three knocks."
  raven: { said: [0, 0.19, 0.38].map((at): Said[number] => [at, KNOCK]), partials: [[1, 1], [2.4, 0.3]] },
  // "An astonishingly human sound."
  cough: {
    said: [
      [0, [[0, 640, 0], [0.012, 700, 1], [0.07, 560, 0.5], [0.15, 430, 0]], { wave: 'air', mouth: [[1, 1.1, 1], [2.1, 1.6, 0.5]] }],
      [0.005, [[0, 188, 0], [0.015, 176, 1], [0.09, 132, 0.5], [0.14, 118, 0]], { wave: 'sawtooth', mouth: [[620, 2, 1], [1120, 2.5, 0.6]], peak: 0.7 }],
      [0.31, [[0, 600, 0], [0.012, 660, 0.9], [0.09, 500, 0.5], [0.24, 380, 0]], { wave: 'air', mouth: [[1, 1, 1], [2.1, 1.6, 0.5]], peak: 0.85 }],
      [0.315, [[0, 176, 0], [0.015, 164, 1], [0.12, 118, 0.4], [0.18, 104, 0]], { wave: 'sawtooth', mouth: [[580, 2, 1], [1080, 2.5, 0.6]], peak: 0.6 }],
    ],
  },
} as const satisfies Readonly<Record<string, Speech>>;
