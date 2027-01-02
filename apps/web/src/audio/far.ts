/**
 * What is heard a long way off (`ambience.distantEvents` in every manifest).
 *
 * Each campsite has four or five of these, each with a sentence about what it
 * is like, and until this existed nearly all of them were the sentence and
 * nothing else: a foghorn, a freight train and a cow, in square brackets, over
 * the same quiet as before. So this is those sentences again, as they go.
 *
 * How far off something is, is in how it sounds and never in how much of it is
 * left: air takes the top off first, and a place that gives anything back gives
 * these back as well. They are placed where they come from, and one that is going
 * somewhere goes there for as long as it is heard.
 *
 * Some of them are not sounds at all but something happening to one that was
 * there already: the stream dropping a note, or everything stopping. Those are
 * what `DOES_TO_THE_BEDS` is, and are nothing in here.
 */

import { again, HOWL, say, sing, TIMBER, type Line, type Said, type Sung } from './calls.js';
import { FAR_OFF, type Speech } from './creatures.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { lerp } from './math.js';
import type { NoiseKind } from './noise.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth, noiseLoop, type NoiseLoop } from './synth.js';

export type Place = readonly [x: number, y: number, z: number];

/** Where one of them is, and where it has got to by the end of it, if it is going anywhere. */
export interface Whence {
  readonly at: Place;
  readonly to?: Place;
}

/** What is done with a sound that was going already. */
export interface ToTheBeds {
  /** The water goes up or down by this many semitones, for this long, seconds. For good, if it says nothing of how long. */
  readonly water?: { readonly by: number; readonly forS?: number };
  /** What is lapping laps differently, for this long. */
  readonly laps?: number;
  /** Whatever sings here stops, for this long, and comes back one at a time or all at once. */
  readonly hush?: { readonly forS: number; readonly together?: true };
  /** Nothing comes out of the vents for this long. */
  readonly vents?: number;
  /** And so does everything else. */
  readonly dead?: number;
}

export const DOES_TO_THE_BEDS: Readonly<Record<string, ToTheBeds>> = {
  // "The hiss drops a fifth for thirty seconds and comes back."
  vent_surge: { water: { by: -7, forS: 30 } },
  // "The invisible stream drops a note and stays there for a while."
  meltwater_surge: { water: { by: -2, forS: 75 } },
  // "After rain upstream."
  beck_surge: { water: { by: 2, forS: 130 } },
  // "The note of the whole creek changes slightly and stays changed."
  creek_stone: { water: { by: -0.8 } },
  lake_lap_change: { laps: 70 },
  // "Two seconds of total silence, then it all resumes."
  insect_dropout: { hush: { forS: 2, together: true }, dead: 2 },
  // "A flat crack across the water and then complete silence for a long time."
  beaver_slap: { hush: { forS: 26 } },
  // And what takes place, by its secret's id. "It passes and the crickets pick up again immediately."
  ph_lantern_on_the_road: { hush: { forS: 100, together: true } },
  // "The whole plain sounds different because the hiss that lay over everything is gone."
  ab_the_ground_breathes: { vents: 90 },
  // And what comes of one of those further on. "Then it is quiet and the crickets restart."
  fence_hums_high: { hush: { forS: 29, together: true } },
};

/** "Felt through the boots more than heard", and "you feel through the sand before you hear it": for how long, milliseconds. */
export const FELT_MS: Readonly<Record<string, number>> = { ground_thump: 90, log_boom: 55 };

/** What somebody playing one of these has to play it with. */
interface Playing {
  readonly deps: LayerDeps;
  /** Goes out through the air there is between here and there. */
  readonly synth: Synth;
  /** When it begins. */
  readonly t: number;
  /** The same thing in the other three quarters, for one that is from all round. */
  readonly round: readonly Synth[];
}

/** Plays it, and says when it is over. */
type Recipe = (playing: Playing) => number;

interface Far {
  /** Nothing much over this gets here, hertz. */
  readonly air: number;
  /** It is loud enough there to come back off something. */
  readonly rings?: true;
  /** So many times as loud as it is written. Nothing struck gets to be loud by itself. */
  readonly loud?: number;
  readonly played: Recipe;
}

/* --- Ways of making a noise ------------------------------------------------ */

type Through = readonly (readonly [type: BiquadFilterType, hz: number, q: number])[];
type Levels = readonly (readonly [at: number, much: number])[];

/** From one of these to the next in a straight line. */
function goes(param: AudioParam, t: number, levels: Levels, times = 1): void {
  param.setValueAtTime((levels[0]?.[1] ?? 0) * times, t);
  for (const [at, much] of levels.slice(levels[0]?.[0] === 0 ? 1 : 0)) param.linearRampToValueAtTime(much * times, t + at);
}

/** Air, water or a great many wheels: a noise that is there for as long as this says, and as loud. */
function rush({ deps, synth, t }: Playing, kind: NoiseKind, through: Through, levels: Levels, sweep?: Levels): number {
  const loop: NoiseLoop = noiseLoop(deps, synth.output, kind, through);
  const over = t + (levels[levels.length - 1]?.[0] ?? 0);
  goes(loop.gain.gain, t, levels, deps.mixer.shaping.peakScale);
  if (sweep) goes(loop.filters[0]!.frequency, t, sweep);
  loop.source.stop(over + 0.05);
  synth.cleanupLater([...loop.filters, loop.gain], over - deps.ctx.currentTime + 0.3);
  return over;
}

/** A note that goes on, with something always a little out with it. */
function drone({ deps, synth, t }: Playing, notes: readonly number[], levels: Levels, { wave = 'sawtooth', lowpass = 600, bends = 0 }: { wave?: OscillatorType; lowpass?: number; bends?: number } = {}): number {
  const { ctx, rng, mixer } = deps;
  const over = t + (levels[levels.length - 1]?.[0] ?? 0);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = safeFrequency(lowpass, ctx.sampleRate);
  filter.Q.value = 0.5;
  const shape = ctx.createGain();
  goes(shape.gain, t, levels, Math.min(mixer.shaping.peakScale, 1) / Math.sqrt(notes.length * 2));
  filter.connect(shape).connect(synth.output);
  for (const hz of notes) {
    for (const off of [0, rng.range(3, 8)]) {
      const voice = ctx.createOscillator();
      voice.type = wave;
      voice.frequency.value = hz;
      voice.detune.setValueAtTime(off, t);
      if (bends) voice.detune.linearRampToValueAtTime(off + bends, over);
      voice.connect(filter);
      voice.start(t);
      voice.stop(over + 0.05);
    }
  }
  synth.cleanupLater([filter, shape], over - ctx.currentTime + 0.3);
  return over;
}

/** Up to it, along it, and off the end. */
const held = (seconds: number, hz: number, { on = 0.12, off = 0.3, to = hz }: { on?: number; off?: number; to?: number } = {}): Line => [
  [0, hz, 0],
  [on, hz, 1],
  [seconds - off, to, 0.9],
  [seconds, to, 0],
];

const speaks = (speech: Speech, peak: number): Recipe => ({ deps, synth, t }) => {
  const { said, ...how } = speech;
  return say(deps, synth, said, t, { ...how, peak });
};
const says = (said: Said, how: Sung): Recipe => ({ deps, synth, t }) => say(deps, synth, said, t, how);

/** All of those, one on top of another or one after another. */
const both = (...recipes: readonly Recipe[]): Recipe => (playing) => Math.max(...recipes.map((each) => each(playing)));
/** That, but so long after. */
const later = (seconds: number, recipe: Recipe): Recipe => (playing) => recipe({ ...playing, t: playing.t + seconds });

/** The top wire, with the wind along it. How hard that is, is what note it is. */
const topWire = (line: Line, peak: number): Recipe =>
  says([[0, line]], { peak, partials: [[1, 1], [2.003, 0.55], [3.01, 0.34], [4.02, 0.12], [6.05, 0.07]], rough: [1.7, 0.4] });

/* --- What there is of them ------------------------------------------------- */

/** Rock on rock, by how big the smaller of the two is: 0 is a pebble and 1 would have your foot off. */
function clack({ synth, t }: Playing, at: number, size: number, loud: number): number {
  const { rng } = synth;
  const hz = lerp(1900, 430, size ** 0.7) * rng.range(0.9, 1.12);
  if (size > 0.45) synth.thump(t + at, hz * 0.34, hz * 0.17, 0.03, 0.02 + 0.03 * size, loud * 0.8 * size);
  return synth.modalRing(t + at, [hz, hz * 1.72, hz * 2.61, hz * 3.9], 15, 0.02 + 0.045 * size, loud);
}

/** A lot of it on its way down. Each one is less than the last, and further on. */
function cascade(playing: Playing, from: number, seconds: number, many: number, size: number, loud: number): number {
  const { rng } = playing.synth;
  let over = playing.t + from;
  for (let i = 0; i < many; i++) {
    const t = i / many;
    over = Math.max(over, clack(playing, from + seconds * t ** 0.8 + rng.range(0, 0.05), size * (1 - 0.8 * t) * rng.range(0.7, 1.1), loud * (1 - t) ** 1.3 * rng.range(0.5, 1)));
  }
  return over;
}

/** How much there is of something by then. */
function at(levels: Levels, seconds: number): number {
  const next = levels.findIndex(([when]) => when > seconds);
  if (next <= 0) return levels[next === 0 ? 0 : levels.length - 1]![1];
  const [[before, was], [after, will]] = [levels[next - 1]!, levels[next]!];
  return lerp(was, will, (seconds - before) / (after - before));
}

/** Something very heavy on its way over something that does not give. It sticks, and it slips. */
function grinds({ synth, t }: Playing, levels: Levels): number {
  const { rng } = synth;
  let over = t;
  for (let when = levels[0]![0]; when < levels[levels.length - 1]![0]; when += rng.range(0.07, 0.24)) {
    // Lower than this and there is nothing of it in a telephone.
    const hz = rng.range(170, 480);
    // It sticks for longer now and then, and what comes after that is the worse for it.
    const held = rng.bool(0.16) ? rng.range(0.15, 0.4) : 0;
    when += held;
    over = Math.max(over, synth.noiseBurst(t + when, hz, 1.3, rng.range(0.01, 0.04), rng.range(0.07, 0.24), at(levels, when) * (held > 0 ? 1.3 : rng.range(0.25, 1)), 'bandpass', hz * rng.range(0.6, 1.4), synth.output, 'pink'));
  }
  return over;
}

/** Metal on metal with nothing left between them. */
const HINGE = [[1120, 6, 1], [2050, 7, 0.7], [3250, 7, 0.35]] as const;

/** Five notes that were never meant to agree with each other. */
const AIR_HORN = [311, 370, 415, 494, 622] as const;
/** What is left of three of them by the time it has come that far. */
const OLD_HORN = [262, 330, 392] as const;

/** Somebody's mouth: "ha", and "oh". */
const HA = [[740, 4, 1], [1120, 5, 0.6], [2450, 6, 0.24]] as const;
const OH = [[490, 4, 1], [880, 5, 0.5], [2400, 7, 0.12]] as const;
const HA_HA: Line = [
  [0, 1.08, 0],
  [0.025, 1.12, 1],
  [0.1, 0.95, 0.4],
  [0.16, 0.88, 0],
];
/** Laughing: so many of those, starting at so high and running down. */
const laughs = (times: number, hz: number, every: number, down: number): Line =>
  again(times, HA_HA, (_, t) => [every * (1 + 0.25 * t), hz * (1 - down * t), 0.55 + 0.45 * Math.sin(Math.min(1, t * 1.5 + 0.2) * Math.PI)]);

const BARK: Line = [
  [0, 300, 0],
  [0.014, 430, 1],
  [0.06, 370, 0.75],
  [0.14, 225, 0],
];
const KYOW: Line = [
  [0, 940, 0],
  [0.03, 1390, 1],
  [0.13, 1190, 0.8],
  [0.26, 800, 0],
];
const KEK: Line = [
  [0, 1180, 0],
  [0.01, 1330, 1],
  [0.05, 1120, 0.5],
  [0.08, 980, 0],
];

/** So many blows on a sheet of iron that is only held down at one end. */
function sheetOfIron(playing: Playing, at: number): number {
  const { synth, t } = playing;
  const { rng } = synth;
  synth.thump(t + at, 150, 74, 0.05, 0.05, 0.16);
  let over = synth.modalRing(t + at, [187, 431, 772, 1310, 2140, 3300], 11, 0.2, 1);
  let [when, every] = [0.16, 0.105];
  for (let i = 0; i < 9; i++) {
    over = Math.max(over, synth.modalRing(t + at + when, [431 * rng.range(0.96, 1.05), 1310, 2140, 3300], 9, 0.05, 1 - i / 12));
    when += every * rng.range(0.85, 1.15);
    every *= 0.9;
  }
  return over;
}

/** Steel letting go of the day, on its way along. */
function tapping({ synth, t }: Playing): number {
  const { rng } = synth;
  let [at, over] = [0, t];
  for (let i = 0; i < 13; i++) {
    const near = i / 12;
    over = synth.modalRing(t + at, [2204, 3560, 5120, 7300].map((hz) => hz * rng.range(0.985, 1.015)), 48, 0.035, lerp(0.22, 1, near ** 1.4));
    // Each is a little further down than it would have been. It is getting closer.
    at += lerp(0.72, 0.24, near) * rng.range(0.75, 1.25);
  }
  return over;
}

/** Two goods wagons to a length of rail, and a rail every so often. */
function overTheJoints(playing: Playing, levels: Levels): number {
  const { deps, synth, t } = playing;
  const { ctx } = deps;
  const over = t + (levels[levels.length - 1]?.[0] ?? 0);
  const cut = ctx.createGain();
  cut.gain.value = 0.55;
  cut.connect(synth.output);
  for (const [hz, much] of [[1.55, 0.26], [3.1, 0.2]] as const) {
    const beats = ctx.createOscillator();
    beats.frequency.value = hz;
    const depth = ctx.createGain();
    depth.gain.value = much;
    beats.connect(depth).connect(cut.gain);
    beats.start(t);
    beats.stop(over + 0.05);
    synth.cleanupLater([depth], over - ctx.currentTime + 0.3);
  }
  synth.cleanupLater([cut], over - ctx.currentTime + 0.3);
  return rush({ ...playing, synth: new Synth(deps, cut) }, 'pink', [['bandpass', 330, 0.7]], levels);
}

/** So long on, and so long off. */
function blows(playing: Playing, chord: readonly number[], blown: readonly (readonly [at: number, seconds: number])[], loud: number, lowpass: number, bends = -14): number {
  return Math.max(...blown.map(([at, seconds]) => drone({ ...playing, t: playing.t + at }, chord, [[0, 0], [0.09, loud * 0.8], [0.3, loud], [seconds - 0.22, loud * 0.92], [seconds, 0]], { lowpass, bends })));
}

/** A heavy engine a long way over there, that nobody is in any hurry with. */
const DIESEL = [[92, 3, 1], [188, 4, 0.75], [415, 5, 0.42], [830, 5, 0.16]] as const;
const OUTBOARD = [[205, 3, 1], [520, 4, 0.75], [1180, 4, 0.34]] as const;

/** The crackle of something that has been standing for a long time and is not going to. */
function tears(playing: Playing, seconds: number, loud: number): number {
  const { synth, t } = playing;
  const { rng } = synth;
  let over = t;
  for (let at = 0; at < seconds; ) {
    const done = at / seconds;
    over = synth.modalRing(t + at, [rng.range(620, 900), rng.range(1300, 1900), rng.range(2300, 3400)], 8, 0.02 + 0.03 * done, loud * (0.2 + 0.8 * done ** 1.6) * rng.range(0.5, 1));
    at += lerp(0.17, 0.028, done ** 0.8) * rng.range(0.5, 1.5);
  }
  return over;
}

/** Something wooden on something wooden. */
const knockOnWood = ({ synth, t }: Playing, at: number, hz: number, loud: number): number => {
  synth.thump(t + at, hz * 0.7, hz * 0.4, 0.03, 0.025, loud * 0.5);
  return synth.modalRing(t + at, [hz, hz * 2.13, hz * 3.6], 10, 0.05, loud);
};

/** What the wagons do: in from nothing, most of it, and away again. */
const FOUR_MINUTES = 240;
const passes = (loud: number): Levels => [
  [0, 0],
  [22, loud * 0.12],
  [70, loud * 0.75],
  [112, loud],
  [150, loud * 0.8],
  [205, loud * 0.16],
  [FOUR_MINUTES, 0],
];

/* --- All of them ----------------------------------------------------------- */

export const FAR: Readonly<Record<string, Far>> = {
  /* Pine Hollow */

  // "Tyres on gravel, a door, then nothing. Never arrives."
  far_car: {
    air: 2100,
    loud: 1.4,
    played: (playing) => {
      const { synth, t } = playing;
      const { rng } = synth;
      rush(playing, 'brown', [['bandpass', 240, 0.5]], [[0, 0], [2.6, 0.14], [5, 0.24], [6.6, 0.2], [7.3, 0]]);
      rush(playing, 'white', [['bandpass', 1300, 0.6]], [[0, 0], [2.6, 0.07], [5, 0.14], [6.8, 0.15], [7.3, 0]]);
      for (let at = 1; at < 7.2; at += rng.range(0.04, 0.17)) synth.noiseBurst(t + at, rng.range(900, 2400), 2.4, 0.002, 0.014, 0.75 * Math.min(1, at / 5) * rng.range(0.3, 1));
      // A door, and it is a heavy one, and it is shut once.
      synth.thump(t + 9, 128, 66, 0.03, 0.04, 0.2);
      return synth.modalRing(t + 9, [176, 402, 890, 1700], 7, 0.05, 1);
    },
  },
  // "Two people, too far to make out words. Warm, not intrusive."
  far_laugh: {
    air: 1500,
    played: says(
      [
        [0, laughs(5, 172, 0.19, 0.3)],
        [0.52, laughs(8, 322, 0.165, 0.26), { peak: 0.72 }],
        [1.5, laughs(4, 150, 0.21, 0.24), { peak: 0.7 }],
        [2.35, held(0.62, 205, { to: 132, on: 0.08, off: 0.35 }), { peak: 0.5, mouth: OH }],
      ],
      { peak: 0.4, wave: 'sawtooth', mouth: HA, breath: 0.22 },
    ),
  },
  // "A long wooden complaint from directly overhead when the tops move."
  snag_creak: {
    air: 3600,
    played: says(
      [
        [0, [[0, 30, 0], [0.3, 44, 0.5], [0.9, 71, 1], [1.4, 58, 0.7], [1.9, 83, 0.95], [2.5, 49, 0.6], [3.1, 31, 0.45], [3.6, 17, 0.3], [4.1, 11, 0]]],
        [4.5, [[0, 26, 0], [0.12, 39, 0.5], [0.4, 28, 0.3], [0.7, 14, 0]]],
      ],
      { peak: 0.62, wave: 'sawtooth', mouth: TIMBER },
    ),
  },
  // "The same tin-whistle note, from a different direction than last time."
  far_owl: { air: 1700, played: speaks(FAR_OFF.owl, 0.12) },

  /* Longlight Shore */

  // "Two notes, low, from somewhere the light is not."
  foghorn: {
    air: 700,
    rings: true,
    played: says(
      [
        [0, held(2.7, 156, { on: 0.3, off: 0.5 })],
        [2.95, held(2.3, 104, { on: 0.22, off: 0.95 }), { peak: 1.15 }],
      ],
      { peak: 0.27, wave: 'sawtooth', mouth: [[160, 1.2, 0.8], [312, 2.5, 0.7], [560, 3, 0.45]] },
    ),
  },
  // "A deep knock you feel through the sand before you hear it."
  log_boom: {
    air: 1100,
    loud: 1.2,
    played: (playing) => {
      const { synth, t } = playing;
      synth.thump(t, 58, 34, 0.2, 0.17, 0.75);
      synth.thump(t + 0.13, 124, 74, 0.05, 0.08, 0.42);
      // And then hear it: a wet log as long as a bus, on another.
      synth.thump(t + 0.13, 241, 207, 0.03, 0.045, 0.36);
      synth.thump(t + 0.13, 518, 466, 0.02, 0.02, 0.2);
      knockOnWood(playing, 0.13, 232, 1);
      // And it rolls back.
      synth.thump(t + 1.15, 96, 58, 0.05, 0.07, 0.16);
      synth.thump(t + 1.15, 203, 178, 0.03, 0.04, 0.12);
      return knockOnWood(playing, 1.15, 196, 0.3);
    },
  },
  // "Brief, ridiculous, over as soon as it starts."
  gull_argument: {
    air: 3000,
    played: says(
      [
        [0, KYOW],
        [0.31, KYOW, { pitch: 1.16, peak: 0.7 }],
        [0.42, KYOW, { pitch: 0.94 }],
        [0.7, again(6, KEK, (_, t) => [0.1, 1.05 + 0.12 * t, 1 - 0.4 * t]), { pitch: 1.1, peak: 0.8 }],
        [0.86, KYOW, { pitch: 1.24, peak: 0.6 }],
        [1.3, KYOW, { pitch: 0.9, slow: 1.35 }],
        [1.42, again(4, KEK, () => [0.12]), { peak: 0.6 }],
        [1.98, KYOW, { pitch: 1.05, slow: 1.7, peak: 0.55 }],
      ],
      { peak: 0.16, wave: 'sawtooth', mouth: [[1450, 2, 1], [2900, 3, 0.55]], rough: [58, 0.3] },
    ),
  },
  // "Diesel, unhurried, tracking left to right and never getting closer."
  boat_engine: {
    air: 900,
    loud: 1.4,
    played: (playing) => {
      const goesBy: Levels = [[0, 0], [9, 0.55], [21, 1], [33, 0.6], [44, 0]];
      rush(playing, 'brown', [['lowpass', 210, 0.7]], goesBy.map(([at, much]) => [at, much * 0.085]));
      const thuds: Line = goesBy.map(([at, much]) => [at, 13.4 + (at > 21 ? -0.5 : 0), much]);
      return sing(playing.deps, playing.synth, thuds, playing.t, { peak: 0.5, wave: 'sawtooth', mouth: DIESEL });
    },
  },

  /* Lantern Mesa */

  // "One knock, then a small cascade, then silence resuming."
  rockfall: {
    air: 4600,
    loud: 1.7,
    rings: true,
    played: (playing) => {
      clack(playing, 0, 0.75, 0.62);
      rush(playing, 'white', [['bandpass', 2300, 0.7]], [[0, 0], [0.6, 0], [0.95, 0.034], [2.2, 0.014], [3.2, 0]]);
      return cascade(playing, 0.62, 2.1, 30, 0.44, 1.3);
    },
  },
  // "A tiny moving light and a sound that arrives long after it has passed."
  plane_high: {
    air: 800,
    loud: 2.2,
    // It is as far behind the light as the light is far up, and loudest when that has been gone past the top for as long.
    played: later(28, (playing) => {
      const comesOver = (loud: number): Levels => [[0, 0], [36, loud * 0.16], [62, loud * 0.58], [82, loud], [112, loud * 0.58], [150, 0]];
      rush(playing, 'brown', [['bandpass', 165, 0.6]], comesOver(0.2));
      rush(playing, 'pink', [['bandpass', 420, 0.8]], comesOver(0.06), [[0, 520], [150, 300]]);
      return drone(playing, [233], comesOver(0.022), { lowpass: 500, bends: -150 });
    }),
  },
  // "Sharp, small, from directly underneath. The mesa letting go of the day."
  thermal_tick: {
    air: 12000,
    loud: 2.1,
    played: ({ synth, t }) => {
      const { rng } = synth;
      const many = rng.int(1, 4);
      let over = t;
      for (let [i, at] = [0, 0]; i < many; i++, at += rng.range(0.25, 1.9)) {
        over = synth.modalRing(t + at, [2900, 4650, 6900].map((hz) => hz * rng.range(0.92, 1.08)), 26, 0.012, 0.7 * rng.range(0.6, 1));
        synth.thump(t + at, 520, 260, 0.006, 0.006, 0.09);
      }
      return over;
    },
  },

  /* Meltwater Cirque */

  // "A clatter high up, then the sound of it arriving somewhere you cannot see."
  rockfall_headwall: {
    air: 1900,
    loud: 1.8,
    rings: true,
    played: (playing) => {
      const { synth, t } = playing;
      cascade(playing, 0, 1.7, 26, 0.62, 1.4);
      rush(playing, 'white', [['bandpass', 1300, 0.7]], [[0, 0], [0.15, 0.05], [1, 0.03], [2, 0]]);
      for (const [at, size, loud] of [[3.5, 1, 1], [3.72, 0.8, 0.6], [3.84, 1, 0.8], [4.15, 0.7, 0.5], [4.5, 0.6, 0.34]] as const) {
        synth.thump(t + at, 92 / size, 44, 0.08, 0.1, 0.32 * loud);
        synth.modalRing(t + at, [204, 377, 640, 1100], 6, 0.08, 1 * loud);
      }
      rush({ ...playing, t: t + 3.4 }, 'brown', [['lowpass', 320, 0.6]], [[0, 0], [0.15, 0.2], [0.9, 0.14], [2.6, 0.05], [4.2, 0]]);
      return cascade(playing, 4.6, 2.2, 16, 0.34, 0.5);
    },
  },
  // "A low compressed groan, felt more than heard. Nothing moves."
  ice_groan: {
    air: 520,
    played: both(
      says([[0, [[0, 37, 0], [0.7, 46, 0.7], [1.6, 39, 1], [2.5, 52, 0.9], [3.6, 34, 0.7], [5.1, 27, 0]]]], { peak: 0.95, wave: 'sawtooth', mouth: [[78, 3, 1], [168, 4, 0.8], [345, 5, 0.5]] }),
      (playing) => rush(playing, 'brown', [['lowpass', 130, 0.7]], [[0, 0], [1.5, 0.16], [3.4, 0.1], [5.1, 0]]),
    ),
  },

  // "A long grinding collapse high on the headwall, … that goes on for eleven seconds." It gets here a little after it can be seen to, and the talus is a long way down.
  mc_the_thaw: {
    air: 1250,
    loud: 2.1,
    rings: true,
    played: later(1.2, (playing) => {
      const { synth, t } = playing;
      // It lets go.
      synth.thump(t, 88, 40, 0.1, 0.16, 0.42);
      synth.modalRing(t, [196, 371, 648, 1120], 5, 0.14, 0.8);
      tears(playing, 0.9, 0.5);
      // And goes, and all of what it takes with it.
      rush(playing, 'brown', [['bandpass', 170, 0.5]], [[0, 0], [0.5, 0.06], [2.4, 0.2], [6.2, 0.26], [8.4, 0.22], [10, 0.08], [11.6, 0]]);
      grinds(playing, [[0.25, 0.7], [2, 1.9], [4.5, 2.7], [7, 3.1], [8.8, 1.6], [10.8, 0.3]]);
      cascade(playing, 0.5, 8.4, 30, 0.85, 1.2);
      // What is snow of it, and that is most of it.
      rush(playing, 'pink', [['bandpass', 880, 0.5]], [[0, 0], [1.5, 0.03], [5, 0.07], [7.6, 0.11], [9.4, 0.05], [12.6, 0]]);
      // The talus.
      for (const [when, size, loud] of [[6.9, 0.9, 0.7], [7.25, 1, 1], [7.5, 0.8, 0.6], [7.95, 1, 0.9], [8.5, 0.8, 0.7], [9.2, 0.7, 0.45]] as const) {
        synth.thump(t + when, 80 / size, 38, 0.1, 0.14, 0.42 * loud);
        synth.modalRing(t + when, [176, 342, 590, 1010], 6, 0.09, loud);
      }
      return cascade(playing, 9.6, 3.4, 13, 0.3, 0.5);
    }),
  },

  /* Sweetgrass Coulee */

  // "Four minutes of it, from the far side of the prairie. Two horn notes at a crossing you will never find."
  freight_train: {
    air: 1000,
    played: (playing) => {
      rush(playing, 'brown', [['bandpass', 125, 0.5]], passes(0.66));
      overTheJoints(playing, passes(0.23));
      blows(playing, AIR_HORN, [[84, 2.7], [88.1, 3.8]], 0.2, 1000);
      return playing.t + FOUR_MINUTES;
    },
  },
  // "A dry metal complaint, one revolution, then it stops again."
  windmill_squeal: {
    air: 4200,
    played: (playing) => {
      const { deps, synth, t } = playing;
      const goesRound: Line = [[0, 330, 0], [0.25, 470, 0.55], [0.8, 560, 1], [1.25, 430, 0.35], [1.7, 505, 0.6], [2.35, 640, 1], [2.95, 520, 0.6], [3.5, 390, 0.35], [WHEEL_TURNS_S, 260, 0]];
      sing(deps, synth, goesRound, t, { peak: 0.38, wave: 'sawtooth', mouth: HINGE, rough: [29, 0.55] });
      return knockOnWood(playing, WHEEL_TURNS_S + 0.05, 380, 0.22);
    },
  },
  // "A single sustained note off the top wire when the wind hits the right speed."
  fence_hum: { air: 5000, played: topWire([[0, 292, 0], [1.4, 294, 0.6], [3, 295, 1], [5.2, 294, 0.85], [6.6, 292, 0.5], [8, 291, 0]], 0.075) },
  // "The fence hums a fourth higher", for as long as it takes that to go by.
  fence_hums_high: { air: 5000, played: topWire([[0, 372, 0], [0.5, 388, 0.55], [1.2, 393, 1], [5.4, 392, 0.95], [7.5, 389, 0.6], [10.5, 385, 0.24], [14, 381, 0]], 0.1) },
  // And what it came out of, from over there: "A whole storm, being enormous somewhere else." It goes on for longer the further off it is, and there is no crack left in it.
  storm_rolls: {
    air: 620,
    loud: 2.4,
    played: (playing) => {
      const { rng } = playing.synth;
      const swells: [number, number][] = [[0, 0]];
      // The near end of it is here first, and is not the most of it.
      let when = 0;
      for (const much of [0.5, 1, 0.55, 0.9, 0.5, 0.62, 0.34, 0.3, 0.16]) {
        when += rng.range(0.7, 1.35);
        swells.push([when - 0.34, much * 0.42], [when, much * rng.range(0.85, 1.1)]);
      }
      const over = when + 2.6;
      swells.push([over, 0]);
      const by = (times: number): Levels => swells.map(([at, much]) => [at, much * times]);
      rush(playing, 'brown', [['bandpass', 105, 0.6], ['highpass', 52, 0.6]], by(0.9));
      // This is what there is of it in a telephone.
      return rush(playing, 'pink', [['bandpass', 300, 0.55], ['highpass', 130, 0.5]], by(0.78), [[0, 330], [over * 0.4, 270], [over, 170]]);
    },
  },

  /* Cicada Bottoms */

  // "Two of them, from the direction of the far light, briefly, and then somebody calls them in."
  far_dogs: {
    air: 1700,
    loud: 0.8,
    played: both(
      says(
        [0, 0.36, 0.92, 1.24, 1.55, 2.6, 2.95].map((at): Said[number] => [at, BARK, { pitch: 0.82 }]).concat(
          [0.62, 0.84, 1.08, 1.75, 1.97, 2.2, 3.1].map((at): Said[number] => [at, BARK, { pitch: 1.55, peak: 0.6, slow: 0.72 }]),
        ),
        { peak: 0.42, wave: 'sawtooth', mouth: [[610, 2.5, 1], [1240, 3, 0.65], [2300, 4, 0.2]], breath: 0.25 },
      ),
      // Two fingers in the mouth, and then a word, and that is that.
      later(3.9, says([[0, [[0, 1350, 0], [0.05, 1500, 0.9], [0.2, 2150, 1], [0.34, 1620, 0.8], [0.44, 1500, 0]]]], { peak: 0.09, partials: [[1, 1], [2, 0.06]], breath: 0.3 })),
      later(4.75, says([[0, [[0, 176, 0], [0.05, 214, 1], [0.24, 232, 0.8], [0.3, 240, 0.35], [0.38, 262, 0.95], [0.85, 196, 0.7], [1.1, 160, 0]]]], { peak: 0.3, wave: 'sawtooth', mouth: OH, breath: 0.15 })),
    ),
  },
  // "A single heavy splash out past the sunken boat. A limb. It is a limb."
  tree_fall: {
    air: 3000,
    played: (playing) => {
      const { synth, t } = playing;
      const { rng } = synth;
      synth.thump(t, 104, 42, 0.09, 0.12, 0.7);
      synth.noiseBurst(t, 700, 0.5, 0.006, 0.16, 0.6, 'bandpass', 1500, synth.output, 'pink');
      synth.noiseBurst(t + 0.05, 2300, 0.6, 0.03, 0.24, 0.24);
      // What it threw up comes down again, and what it shut in comes up.
      for (let i = 0; i < 16; i++) synth.noiseBurst(t + 0.55 + rng.next() ** 1.5 * 1.3, rng.range(1100, 2600), 3, 0.002, 0.012, 0.2 * rng.range(0.3, 1));
      for (let i = 0; i < 7; i++) {
        const hz = rng.range(210, 520);
        synth.thump(t + 0.8 + i * 0.21 + rng.range(0, 0.1), hz, hz * 1.5, 0.05, 0.022, 0.14 * (1 - i / 9));
      }
      return synth.noiseBurst(t + 0.9, 420, 0.7, 0.5, 0.5, 0.06, 'bandpass', 260, synth.output, 'pink');
    },
  },
  // "Somebody running a channel a long way off, throttling down, then nothing."
  boat_motor: {
    air: 1500,
    played: says([[0, [[0, 97, 0], [3, 98, 0.7], [7.5, 101, 1], [9.2, 97, 0.95], [11.4, 58, 0.7], [13.2, 41, 0.5], [14.2, 38, 0.4], [14.45, 24, 0]]]], {
      peak: 0.2,
      wave: 'sawtooth',
      mouth: OUTBOARD,
      rough: [23, 0.35],
    }),
  },
  // "Flattened and stretched by the wet air until it sounds like a held chord."
  train_horn: {
    air: 900,
    rings: true,
    played: (playing) => drone(playing, [233, 277, 311, 370, 466], [[0, 0], [1.5, 0.1], [4.5, 0.15], [7, 0.12], [9.5, 0]], { lowpass: 760, bends: -45 }),
  },

  /* Ashfall Barrens */

  // "Felt through the boots more than heard. One, never two."
  ground_thump: {
    air: 420,
    loud: 1.15,
    played: ({ synth, t }) => {
      synth.thump(t, 118, 62, 0.05, 0.06, 0.5);
      return synth.thump(t, 56, 31, 0.16, 0.2, 1);
    },
  },
  // "Three knocks from somewhere across the flats."
  raven_far: { air: 2400, loud: 0.85, played: speaks(FAR_OFF.raven, 0.3) },

  /* Mirror Flats */

  // "Ten kilometres off, audible for four minutes, gone."
  distant_truck: {
    air: 620,
    played: (playing) => {
      rush(playing, 'pink', [['bandpass', 380, 0.7]], passes(0.042));
      return drone(playing, [83, 124.5], passes(0.1), { lowpass: 320, bends: -70 });
    },
  },
  // "Very small, very sharp, from a hundred metres in every direction simultaneously."
  salt_tick: {
    air: 12000,
    loud: 2.1,
    played: ({ synth, round, t }) => {
      const { rng } = synth;
      let over = t;
      for (let i = 0; i < 30; i++) {
        const from = i % 4 === 0 ? synth : (round[(i % 4) - 1] ?? synth);
        over = Math.max(over, from.modalRing(t + 2.4 * rng.next() ** 1.3, [rng.range(4300, 6200), rng.range(7000, 8600)], 34, 0.008, 0.6 * rng.range(0.3, 1)));
      }
      return over;
    },
  },
  // "One note, close, from a bird you never see."
  heron_croak: { air: 5200, played: speaks(FAR_OFF.heron, 0.34) },

  /* Foxglove Fells */

  // "One clack and a small settle from a stretch of wall you cannot see."
  stone_falls: {
    air: 3400,
    loud: 1.6,
    played: (playing) => {
      const { synth, t } = playing;
      clack(playing, 0, 0.6, 0.8);
      synth.thump(t + 0.34, 118, 62, 0.03, 0.035, 0.26);
      clack(playing, 0.52, 0.34, 0.22);
      clack(playing, 0.71, 0.2, 0.13);
      return clack(playing, 1.12, 0.12, 0.08);
    },
  },
  // "An astonishingly human sound from ten metres away in the fog."
  sheep_cough: { air: 3600, played: speaks(FAR_OFF.cough, 0.32) },
  // "A rusted hinge, twice, and then stopping."
  gate_swing: {
    air: 4400,
    played: (playing) => {
      const { deps, synth, t } = playing;
      const how: Sung = { peak: 0.27, wave: 'sawtooth', mouth: HINGE, rough: [34, 0.6] };
      sing(deps, synth, [[0, 300, 0], [0.15, 430, 0.6], [0.55, 690, 1], [0.9, 560, 0.7], [1.15, 380, 0]], t, how);
      sing(deps, synth, [[0, 420, 0], [0.12, 610, 0.7], [0.5, 470, 0.9], [0.95, 310, 0.4], [1.1, 250, 0]], t + 1.75, { ...how, peak: 0.26 });
      return knockOnWood(playing, 2.95, 340, 0.3);
    },
  },

  /* Cedar Switchback */

  // "One very large drop hitting a fern from sixty metres up."
  canopy_drop: {
    air: 9000,
    loud: 2.4,
    played: ({ synth, t }) => {
      const { rng } = synth;
      const hz = rng.range(430, 610);
      synth.thump(t, hz * 0.8, hz * 0.42, 0.014, 0.014, 0.26);
      synth.modalRing(t, [hz, hz * 1.9, hz * 3.1], 6, 0.022, 0.8);
      // And the fern lets go of it.
      synth.noiseBurst(t + 0.02, 3600, 0.8, 0.012, 0.08, 0.06);
      return synth.noiseBurst(t + 0.34, 2900, 1.2, 0.004, 0.03, 0.05);
    },
  },
  // "A long tearing crack and then a series of impacts. Always far. Always fine."
  limb_fall: {
    air: 1800,
    loud: 1.6,
    rings: true,
    played: (playing) => {
      const { synth, t } = playing;
      tears(playing, 1.9, 1.7);
      synth.thump(t + 1.92, 210, 96, 0.03, 0.05, 0.26);
      synth.modalRing(t + 1.92, [310, 640, 1240, 2200], 8, 0.1, 1);
      rush({ ...playing, t: t + 2.1 }, 'white', [['bandpass', 1900, 0.5]], [[0, 0], [0.5, 0.06], [1.7, 0.085], [2.1, 0.03], [3, 0]]);
      for (const [at, loud] of [[2.75, 0.5], [3.1, 0.34], [3.42, 0.6], [4.0, 1], [4.24, 0.4]] as const) {
        synth.thump(t + at, 112, 52, 0.06, 0.07, 0.3 * loud);
        synth.modalRing(t + at, [186, 352, 610, 1050], 7, 0.06, 0.9 * loud);
      }
      return t + 5.1;
    },
  },
  // "One note, and its echo off the far wall, arriving as a chord."
  thrush_far: {
    air: 3600,
    played: (playing) => {
      // Half way through it settles, and what comes back is not what it is singing by then.
      const settles: Line = [
        [0, 2480, 0],
        [0.24, 2480, 0.8],
        [1.25, 2480, 1],
        [1.5, 1960, 0.95],
        [2.5, 1960, 0.75],
        [2.9, 1960, 0],
      ];
      const { said: _, ...how } = FAR_OFF.thrush;
      const one = say(playing.deps, playing.synth, [[0, settles]], playing.t, { ...how, peak: 0.075 });
      const back = 1.5;
      say(playing.deps, playing.round[0] ?? playing.synth, [[0, settles]], playing.t + back, { ...how, peak: 0.055 });
      return one + back;
    },
  },
  // "A slow wooden groan from a tree that fell over a century ago and is still going."
  log_shift: {
    air: 2200,
    played: says([[0, [[0, 16, 0], [0.5, 24, 0.5], [1.5, 37, 1], [2.3, 29, 0.75], [3.1, 41, 0.9], [4.2, 22, 0.6], [5.2, 13, 0.35], [5.8, 9, 0]]]], {
      peak: 0.75,
      wave: 'sawtooth',
      mouth: [[148, 4, 1], [365, 6, 0.8], [840, 7, 0.4], [1650, 8, 0.14]],
    }),
  },
  // "A knock under the water sound."
  creek_stone: {
    air: 900,
    loud: 1.2,
    played: ({ synth, t }) => {
      synth.thump(t, 262, 148, 0.03, 0.035, 0.5);
      synth.thump(t + 0.21, 205, 124, 0.03, 0.03, 0.26);
      return synth.modalRing(t, [318, 566, 905], 7, 0.05, 1);
    },
  },

  /* Copperline Halt */

  // "Single sharp taps from a long way up the line and travelling toward you."
  rail_tick: { air: 11000, loud: 2.6, played: tapping },
  // "The lattice whistles a clean pitch when the wind hits the right speed, and holds it, and stops."
  gantry_moan: {
    air: 3000,
    loud: 0.8,
    played: says([[0, [[0, 326, 0], [1.1, 330, 0.55], [2.4, 331, 1], [5.6, 331, 0.95], [6.1, 330, 0.8], [6.3, 327, 0]]]], { peak: 0.12, partials: [[1, 1], [2, 0.14], [3.01, 0.05]], breath: 0.5 }),
  },
  // "A bang and a rattle from the hut roof, twice, and then nothing."
  iron_sheet: { air: 5200, loud: 2.8, played: (playing) => Math.max(sheetOfIron(playing, 0), sheetOfIron(playing, 2.6)) },
  // "Two long, one short, one long, from a very long way away."
  far_horn: { air: 850, rings: true, played: (playing) => blows(playing, OLD_HORN, [[0, 2.5], [3.3, 2.5], [6.6, 0.75], [8.1, 4]], 0.17, 800, -22) },
  // "A sound exactly like heavy rain arriving, for four seconds, with no rain."
  aspen_rush: {
    air: 12000,
    played: (playing) => {
      const { synth, t } = playing;
      const { rng } = synth;
      rush(playing, 'white', [['bandpass', 3100, 0.45]], [[0, 0], [0.7, 0.045], [1.5, 0.075], [2.8, 0.06], [4, 0]]);
      rush(playing, 'velvet', [['highpass', 2600, 0.6]], [[0, 0], [0.6, 0.07], [1.6, 0.16], [2.7, 0.12], [4, 0]]);
      for (let at = 0.3; at < 3.7; at += rng.range(0.012, 0.05)) synth.noiseBurst(t + at, rng.range(2600, 6200), 3, 0.001, 0.006, 0.13 * Math.sin((at / 4) * Math.PI) * rng.range(0.3, 1));
      return t + 4;
    },
  },

  /* Loonwater Narrows */

  // "A flat crack across the water."
  beaver_slap: { air: 4200, rings: true, played: speaks(FAR_OFF.tail, 0.4) },
  // "Three or four voices, kilometres away, for about twenty seconds."
  wolf_far: {
    air: 1150,
    loud: 0.72,
    rings: true,
    played: says(
      [
        [0, HOWL, { pitch: 0.47, slow: 2.7 }],
        [3.7, HOWL, { pitch: 0.4, slow: 3.1, peak: 0.85 }],
        [5.6, HOWL, { pitch: 0.58, slow: 2.3, peak: 0.7 }],
        [9.1, HOWL, { pitch: 0.5, slow: 2.9, peak: 0.95 }],
        [10.4, HOWL, { pitch: 0.36, slow: 3.2, peak: 0.8 }],
        [13.2, HOWL, { pitch: 0.63, slow: 2.1, peak: 0.55 }],
        [14.2, HOWL, { pitch: 0.44, slow: 2.6, peak: 0.75 }],
      ],
      { peak: 0.13, partials: [[1, 1], [2, 0.34], [3, 0.12]] },
    ),
  },
  // "One hard sound from the direction of the island, unexplained, not repeated."
  ice_or_rock: {
    air: 2600,
    loud: 1.9,
    rings: true,
    played: (playing) => {
      playing.synth.thump(playing.t, 172, 96, 0.02, 0.025, 0.6);
      return playing.synth.modalRing(playing.t, [512, 760, 1180, 2230], 13, 0.06, 1);
    },
  },
};

/** How long the wheel at Sweetgrass takes over going round once. It is drawn going round by the same. */
export const WHEEL_TURNS_S = 3.9;

/* --- And the playing of them ----------------------------------------------- */

/** As many as there are ever at once: a train takes four minutes, and an owl does not wait for it. */
const AT_ONCE = 5;

/** As loud wherever it is. */
const NO_FURTHER_AWAY = { rolloffFactor: 0, refDistance: 1, maxDistance: 20000 } as const;

interface Channel {
  readonly emitter: SpatialEmitter;
  /** When whatever is in it is over. */
  until: number;
  /** What to take away if it has to stop before that. */
  gate: GainNode | null;
}

export class FarKit {
  private readonly channels: readonly Channel[];

  constructor(
    private readonly deps: LayerDeps,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination } = deps;
    this.channels = Array.from({ length: AT_ONCE }, () => ({ emitter: new SpatialEmitter(ctx, destination, { panningModel, ...NO_FURTHER_AWAY }), until: 0, gate: null }));
  }

  /** Plays it, from over there. Says when that is over, or nothing if there is nothing of it to hear by itself. */
  play(id: string, { at, to }: Whence, when?: number): number | null {
    const far = FAR[id];
    if (!far) return null;
    const { ctx, carries } = this.deps;
    const t = Math.max(when ?? 0, ctx.currentTime + 0.02);
    const [channel, ...others] = [...this.channels].sort((a, b) => a.until - b.until);
    const { emitter } = channel!;
    const nodes: AudioNode[] = [];
    /** What there is between here and there, into that. */
    const through = (into: AudioNode, echoed: boolean): Synth => {
      const [air, gate] = [ctx.createBiquadFilter(), ctx.createGain()];
      air.type = 'lowpass';
      air.frequency.value = safeFrequency(far.air, ctx.sampleRate);
      air.Q.value = 0.45;
      gate.gain.value = far.loud ?? 1;
      air.connect(gate).connect(into);
      if (echoed && carries) gate.connect(carries);
      nodes.push(air, gate);
      return new Synth(this.deps, air);
    };
    const synth = through(emitter.input, far.rings === true);
    channel!.gate = nodes[1] as GainNode;
    // The other three quarters, if it wants them: whoever is free, or it is all from the one.
    const round = others.slice(0, 3).map((other, i) => {
      if (other.until > t) return synth;
      const turn = ((i + 1) * Math.PI) / 2;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      other.emitter.travel([at[0] * cos - at[2] * sin, at[1], at[0] * sin + at[2] * cos], null, t, t);
      return through(other.emitter.input, false);
    });
    const over = far.played({ deps: this.deps, synth, t, round });
    emitter.travel(at, to ?? null, t, over);
    channel!.until = over;
    synth.cleanupLater(nodes, over - ctx.currentTime + 1);
    return over;
  }

  /** Whatever is still going out there is not here. */
  stop(): void {
    const { currentTime: now } = this.deps.ctx;
    for (const channel of this.channels) {
      channel.gate?.gain.setTargetAtTime(0, now, 0.3);
      channel.until = 0;
    }
  }

  dispose(): void {
    for (const { emitter } of this.channels) emitter.dispose();
  }
}

/** Whether anything here is heard for it, or done about it. */
export const hasSound = (id: string): boolean => id in FAR || id in DOES_TO_THE_BEDS;
