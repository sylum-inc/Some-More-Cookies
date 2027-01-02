/**
 * Whatever sings all night (`ambience.insectNote` in every manifest).
 *
 * It was the same field cricket at every campsite, more of it or less. They say
 * what theirs are: a modest chorus that stops dead if somebody stands up too
 * fast, two crickets at a quarter of a kilometre with a long silence between, a
 * mosquito that finds your ear about once a minute, one very loud individual
 * under the edge of the platform, and at three of them, once it is properly dark,
 * nothing whatever. So each of these is somebody, and is somewhere.
 *
 * What they sing is worked out once and goes round, a little faster on a warm
 * night than on a cold one, which is what they do. One that only sings now and
 * then is gone through once and waits. When something frightens them they all
 * stop at the same moment, and nobody wants to be the first to start again.
 */

import { safeDisconnect, safeStop } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import { clamp01, lerp, smoothstep } from './math.js';
import { after, turnOf } from './noise.js';
import type { Rng } from './rng.js';
import { SpatialEmitter } from './spatial.js';

/* --- What they sing -------------------------------------------------------- */

/** Paints one into what it is given, as loud as one at the most. */
type Song = { readonly seconds: number; readonly fill: (out: Float32Array, rng: Rng, sampleRate: number) => void };

/** One stroke of a wing over the other: a note that is there and gone. */
function strokeOf(sampleRate: number, seconds: number, hz: number, over = 0.14): Float32Array {
  const long = Math.round(seconds * sampleRate);
  return Float32Array.from({ length: long }, (_, i) => {
    const t = i / long;
    const turned = (2 * Math.PI * hz * i) / sampleRate;
    return Math.sin(Math.PI * t) ** 0.7 * (1 - 0.35 * t) * (Math.sin(turned) + over * Math.sin(2 * turned));
  });
}

/** One of those, there, and as loud as that. What runs off the end comes in at the beginning. */
function lay(out: Float32Array, one: Float32Array, from: number, loud: number): void {
  let place = from % out.length;
  for (let i = 0; i < one.length; i++) {
    out[place] = out[place]! + loud * one[i]!;
    place = place + 1 === out.length ? 0 : place + 1;
  }
}

const stroke = (out: Float32Array, sampleRate: number, at: number, seconds: number, hz: number, loud: number, over?: number): void =>
  lay(out, strokeOf(sampleRate, seconds, hz, over), Math.round(at * sampleRate), loud);

/** How often anything slow is worked out, in samples: a millisecond and a half. In between it is a straight line. */
const STEP = 32;

/** Something slow, sample by sample, by how it goes. */
function slowly(samples: number, goes: (i: number) => number): Float32Array {
  const out = new Float32Array(samples);
  let here = goes(0);
  for (let from = 0; from < samples; from += STEP) {
    const next = goes(from + STEP);
    const many = Math.min(STEP, samples - from);
    for (let j = 0; j < many; j++) out[from + j] = here + ((next - here) * j) / STEP;
    here = next;
  }
  return out;
}

/** The same out of noise: a file and not a flute. */
function rasp(out: Float32Array, rng: Rng, sampleRate: number, at: number, seconds: number, hz: number, loud: number): void {
  const [from, long] = [Math.round(at * sampleRate), Math.round(seconds * sampleRate)];
  let [low, band] = [0, 0];
  const f = 2 * Math.sin((Math.PI * Math.min(hz, sampleRate * 0.16)) / sampleRate);
  for (let i = 0; i < long; i++) {
    const high = rng.next() * 2 - 1 - low - 0.32 * band;
    band += f * high;
    low += f * band;
    const place = (from + i) % out.length;
    out[place] = out[place]! + loud * band * Math.exp((-4 * i) / long);
  }
}

/** "Crick-and-pause": a few chirps, and then it thinks about it. */
const cricket = (hz: number, strokes: number, every: number, pauses: number): Song => ({
  seconds: 9.7,
  fill: (out, rng, sampleRate) => {
    const seconds = out.length / sampleRate;
    for (let at = 0.1; at < seconds - every; ) {
      const row = pauses > 0 ? rng.int(3, 8) : Infinity;
      for (let i = 0; i < row && at < seconds - every; i++) {
        for (let s = 0; s < strokes; s++) stroke(out, sampleRate, at + s * 0.027, 0.0165, hz * rng.range(0.996, 1.004), lerp(0.62, 1, s / Math.max(1, strokes - 1)));
        at += every * rng.range(0.96, 1.05);
      }
      at += pauses * rng.range(0.6, 1.5);
    }
  },
});

/** A great many of them, none of them near: there is no gap in it anywhere. */
const floorOfThem: Song = {
  seconds: 5.9,
  fill: (out, rng, sampleRate) => {
    const seconds = out.length / sampleRate;
    for (let one = 0; one < 7; one++) {
      const [hz, every, loud] = [rng.range(3300, 4700), rng.range(0.0155, 0.022), rng.range(0.12, 0.34)];
      const slow = rng.range(0.4, 1.7);
      const many = Math.round(seconds / every);
      const it = strokeOf(sampleRate, 0.011, hz, 0.06);
      // A whole number of them, so it goes round.
      for (let i = 0; i < many; i++) lay(out, it, Math.round((i * out.length) / many), loud * (0.72 + 0.28 * Math.sin((2 * Math.PI * i * Math.round(slow * seconds)) / many + one)));
    }
  },
};

/** "Ka-ty-did." */
const katydid: Song = {
  seconds: 11.3,
  fill: (out, rng, sampleRate) => {
    const seconds = out.length / sampleRate;
    for (let at = 0.2; at < seconds - 0.7; ) {
      const parts = rng.bool(0.72) ? [0, 0.15, 0.31] : [0, 0.17];
      for (const part of parts) for (let i = 0; i < 9; i++) rasp(out, rng, sampleRate, at + part + i * 0.0092, 0.007, 4300, 0.9 * Math.sin((Math.PI * (i + 1)) / 10) * (part === 0.31 ? 1 : 0.8));
      at += rng.bool(0.12) ? rng.range(2, 3) : rng.range(0.98, 1.16);
    }
  },
};

const SINE = turnOf(Math.sin);
/** A ridge, and then a gap: what it has for a note is how fast those go by. */
const TEETH = turnOf((x) => Math.max(0, Math.sin(x)) ** 3);

/** "A cicada band that pulses about every eleven seconds." */
const cicadas: Song = {
  seconds: 11,
  fill: (out, rng, sampleRate) => {
    const voices = Array.from({ length: 5 }, () => ({ hz: rng.range(4100, 6400), buzz: rng.range(118, 176), late: rng.range(-0.5, 0.5), phase: rng.range(0, 6) }));
    const hiss = new Float32Array(out.length);
    let [low, band] = [0, 0];
    const f = 2 * Math.sin((Math.PI * Math.min(5200, sampleRate * 0.16)) / sampleRate);
    for (let i = 0; i < out.length; i++) {
      const high = rng.next() * 2 - 1 - low - 0.5 * band;
      band += f * high;
      low += f * band;
      hiss[i] = 0.75 * band;
    }
    for (const { hz, buzz, late, phase } of voices) {
      const [notes, bites, begins] = [hz / sampleRate, buzz / sampleRate, phase / (2 * Math.PI)];
      const much = slowly(out.length, (i) => {
        const t = i / sampleRate;
        const swell = smoothstep(0.6 + late, 3.6 + late, t) * (1 - smoothstep(5.6 + late, 8.6 + late, t));
        // It winds up, and there is a beat in it while it is going.
        return 0.5 * swell * (0.68 + 0.32 * Math.sin(2 * Math.PI * lerp(3.1, 5.4, swell) * t + phase));
      });
      for (let i = 0; i < out.length; i++) {
        if (much[i]! > 0) out[i] = out[i]! + much[i]! * after(i * bites + begins, TEETH) * (0.5 * after(i * notes, SINE) + hiss[i]!);
      }
    }
  },
};

type Mouth = readonly (readonly [hz: number, wide: number, much: number])[];

/** One turn of a throat at that note: everything over it that there is, as far as the mouth lets it out. */
const throat = (hz: number, mouth: Mouth): Float32Array => {
  const parts = Array.from({ length: Math.floor(3600 / hz) }, (_, i) => mouth.reduce((sum, [centre, wide, much]) => sum + much / (1 + (((i + 1) * hz - centre) / wide) ** 2), 0));
  return turnOf((x) => parts.reduce((sum, much, i) => sum + much * Math.sin((i + 1) * x), 0));
};

/** A tone made of a few, with its mouth shut or open, falling from the one note to the other. */
function croak(out: Float32Array, sampleRate: number, times: readonly number[], seconds: number, from: number, to: number, mouth: Mouth, loud: number): void {
  const [first, last] = [throat(from, mouth), throat(to, mouth)];
  const long = Math.round(seconds * sampleRate);
  let turns = 0;
  const one = Float32Array.from({ length: long }, (_, i) => {
    const t = i / long;
    turns += lerp(from, to, t) / sampleRate;
    return lerp(after(turns, first), after(turns, last), t) * Math.min(1, t / 0.08) * (1 - t) ** 0.6;
  });
  for (const at of times) lay(out, one, Math.round(at * sampleRate), loud);
}

/** A loose string on a banjo, once. */
const plucked: Song = { seconds: 0.5, fill: (out, _rng, sampleRate) => croak(out, sampleRate, [0.01], 0.24, 152, 128, [[330, 90, 0.4], [1450, 260, 0.26]], 0.8) };
/** Something the size of a dinner plate, asking for rum. */
const bass: Song = {
  seconds: 2.4,
  fill: (out, _rng, sampleRate) => {
    for (const [at, seconds, hz] of [[0.02, 0.42, 96], [0.56, 0.36, 103], [1.02, 0.72, 92]] as const) croak(out, sampleRate, [at], seconds, hz, hz * 0.93, [[205, 70, 0.6], [1240, 330, 0.16]], 0.8);
  },
};
/** A cowbell with a cold. It goes on. */
const quonks: Song = {
  seconds: 5.2,
  fill: (out, rng, sampleRate) => {
    croak(out, sampleRate, Array.from({ length: 7 }, (_, i) => 0.05 + i * 0.58 + rng.range(0, 0.03)), 0.17, 118, 112, [[930, 170, 0.36], [2700, 380, 0.4]], 0.7);
  },
};
/** Two pebbles, knocked together faster and faster. */
const pebbles: Song = {
  seconds: 6.4,
  fill: (out, rng, sampleRate) => {
    for (let [i, at, every] = [0, 0.05, 0.42]; i < 26 && at < 6.2; i++, at += every, every = Math.max(0.085, every * 0.93)) {
      stroke(out, sampleRate, at, 0.018, 2850 * rng.range(0.99, 1.01), 0.4 + 0.6 * (i / 26), 0.3);
    }
  },
};

const WINGS = turnOf((x) => Math.sin(x) + 0.45 * Math.sin(2 * x) + 0.2 * Math.sin(3 * x));

/** So many pairs of wings, at about that note, none of them holding it. */
const cloud = (many: number, low: number, high: number): Song => ({
  seconds: 6.7,
  fill: (out, rng, sampleRate) => {
    const seconds = out.length / sampleRate;
    for (let one = 0; one < many; one++) {
      // Whole numbers of everything, so it goes round.
      const turns = Math.round(rng.range(low, high) * seconds);
      const [sways, comes, phase, by] = [rng.int(1, 5), rng.int(1, 4), rng.range(0, 6.28), rng.range(6, 26)];
      const round = (2 * Math.PI) / out.length;
      const near = slowly(out.length, (i) => (0.5 + 0.5 * Math.sin(comes * round * i + phase)) ** 3 / many);
      const off = slowly(out.length, (i) => (by * Math.sin(sways * round * i + phase)) / (2 * Math.PI));
      for (let i = 0; i < out.length; i++) out[i] = out[i]! + near[i]! * after((turns * i) / out.length + off[i]!, WINGS);
    }
  },
});

const WHINE = turnOf((x) => ([[1, 0.6], [2, 0.5], [3, 0.34], [4, 0.2], [5, 0.12], [7, 0.05]] as const).reduce((sum, [times, much]) => sum + much * Math.sin(times * x), 0));

/** It comes past, and it does not stop there: that is the worst of it. */
const mosquito: Song = {
  seconds: 3.6,
  fill: (out, rng, sampleRate) => {
    const near = slowly(out.length, (i) => {
      const t = i / sampleRate;
      return 0.62 * (Math.exp(-(((t - 1.7) / 0.62) ** 2)) + 0.4 * Math.exp(-(((t - 2.75) / 0.24) ** 2))) * Math.min(1, Math.max(0, out.length - i) / (0.1 * sampleRate));
    });
    // Higher coming than going.
    const hz = slowly(out.length, (i) => 585 - 46 * Math.tanh((i / sampleRate - 1.75) * 3) + 14 * Math.sin((i / sampleRate) * 9) + 5 * Math.sin((i / sampleRate) * 31));
    for (let [i, turns] = [0, 0]; i < out.length; i++) {
      turns += hz[i]! / sampleRate;
      out[i] = near[i]! * after(turns, WHINE) * (0.94 + 0.06 * rng.next());
    }
  },
};

/** Something with no idea about glass. */
const ticking = (hz: number, hard: number): Song => ({
  seconds: 1.9,
  fill: (out, rng, sampleRate) => {
    const many = rng.int(3, 7);
    for (let [i, at] = [0, 0.02]; i < many && at < 1.8; i++, at += rng.range(0.07, 0.42)) {
      stroke(out, sampleRate, at, 0.0035, hz * rng.range(0.94, 1.06), hard * rng.range(0.4, 1), 0.5);
      stroke(out, sampleRate, at + 0.001, 0.03, hz * 0.62, 0.16 * hard, 0);
    }
  },
});

const SONGS = {
  cricket: cricket(4450, 3, 0.47, 1.3),
  dry: cricket(4900, 2, 0.93, 0),
  loud: cricket(4150, 4, 0.52, 0.35),
  lone: cricket(3900, 3, 0.62, 0),
  floor: floorOfThem,
  katydid,
  cicadas,
  plucked,
  bass,
  quonks,
  pebbles,
  midges: cloud(13, 760, 1240),
  flies: cloud(11, 1500, 2500),
  mosquito,
  sandfly: ticking(4700, 1),
  cranefly: ticking(1250, 0.8),
} as const satisfies Readonly<Record<string, Song>>;

/* --- Who there is ---------------------------------------------------------- */

/** What it is like out there. */
export interface Evening {
  readonly temperatureC: number;
  /** Metres a second. */
  readonly windMs: number;
  /** 0..1 */
  readonly wetness: number;
  /** 0 with the sun up and 1 once it is properly dark, and how long ago it went, hours. */
  readonly dark: number;
  readonly sinceSunsetH: number;
  /** Where they are, from the fire, and how fast they are going, metres and metres a second. */
  readonly x: number;
  readonly z: number;
  readonly speed: number;
  /** 0..1: how loud anybody is being, or anything that is answering them. */
  readonly loud: number;
}

interface Singer {
  readonly song: keyof typeof SONGS;
  /** Which way, as a part of a whole turn from the way in, and how far off, metres. Or it is at the lamp, or their ear. */
  readonly at: readonly [turn: number, metres: number] | 'lamp' | 'ear' | 'platform';
  readonly loud: number;
  readonly pitch?: number;
  /** Once through, and then it is quiet for between this long and this long, seconds. Left out, it goes on. */
  readonly every?: readonly [least: number, most: number];
  /** The one before it in the list, heard, and answered after this long. */
  readonly answersAfter?: number;
  /** How much there is of it on a night like this, 0..1. Not in the cold and not by day, if it does not say. */
  readonly when?: (evening: Evening) => number;
}

/** Warm enough, dark enough and dry enough for anything with wings to sing with. */
const nights = ({ temperatureC, wetness, dark }: Evening): number => smoothstep(1, 7, temperatureC) * (1 - 0.8 * smoothstep(0.35, 0.8, wetness)) * dark;
const allDay = (evening: Evening): number => nights({ ...evening, dark: 1 });
/** Nothing that small flies in any wind. */
const still = ({ windMs }: Evening): number => 1 - smoothstep(1.2, 2.8, windMs);
/** But down in the grass there is always less of it. */
const inTheGrass = ({ windMs }: Evening): number => 1 - smoothstep(2.4, 4.6, windMs);
/** Up on the bank among the leaves, and not out on the bare rock. */
const awayFromTheOpen = ({ x, z }: Evening): number => smoothstep(3.5, 6.5, Math.hypot(x, z));

/** By campsite. One that is not here has nobody, and says so. */
export const WHO_SINGS: Readonly<Record<string, readonly Singer[]>> = {
  // "A modest crick-and-pause chorus that stops dead if you stand up too fast, then restarts one voice at a time."
  pine_hollow: [
    { song: 'cricket', at: [0.12, 8], loud: 0.085 },
    { song: 'cricket', at: [0.43, 11], loud: 0.08, pitch: 0.955 },
    { song: 'cricket', at: [0.71, 7], loud: 0.07, pitch: 1.04 },
    { song: 'cricket', at: [0.88, 17], loud: 0.07, pitch: 0.98 },
    { song: 'floor', at: [0.55, 40], loud: 0.02 },
  ],
  // "A single sand fly ticking against the lantern glass is all the insects there are."
  longlight_shore: [{ song: 'sandfly', at: 'lamp', loud: 0.11, every: [5, 19], when: ({ dark }) => dark }],
  // "One cricket at forty metres, then a second answering from two hundred. Long true silences between."
  lantern_mesa: [
    { song: 'lone', at: [0.3, 40], loud: 0.07, every: [24, 55] },
    { song: 'lone', at: [0.64, 200], loud: 0.026, pitch: 0.93, answersAfter: 11.5 },
  ],
  // "Mosquitoes only in the first hour after dusk."
  meltwater_cirque: [{ song: 'mosquito', at: 'ear', loud: 0.09, every: [40, 90], when: (evening) => still(evening) * smoothstep(-0.1, 0.05, evening.sinceSunsetH) * (1 - smoothstep(0.9, 1.1, evening.sinceSunsetH)) }],
  // "Crickets and katydids in layers, some near and some a long way off, and a single mosquito that finds your ear about once a minute."
  sweetgrass_coulee: [
    { song: 'floor', at: [0.2, 60], loud: 0.11 },
    { song: 'floor', at: [0.68, 80], loud: 0.095, pitch: 0.9 },
    { song: 'cricket', at: [0.07, 6], loud: 0.13, pitch: 1.03 },
    { song: 'cricket', at: [0.38, 9], loud: 0.13, pitch: 0.96 },
    { song: 'cricket', at: [0.86, 13], loud: 0.12 },
    { song: 'katydid', at: [0.52, 12], loud: 0.17 },
    { song: 'katydid', at: [0.95, 24], loud: 0.14, pitch: 0.93 },
    { song: 'mosquito', at: 'ear', loud: 0.1, every: [38, 85], when: (evening) => nights(evening) * inTheGrass(evening) },
  ],
  // "A cicada band that pulses about every eleven seconds, a continuous cricket floor, and individual frogs that are clearly individuals."
  cicada_bottoms: [
    { song: 'cicadas', at: [0.16, 26], loud: 0.74, when: allDay },
    { song: 'cicadas', at: [0.6, 38], loud: 0.55, pitch: 0.92, when: allDay },
    { song: 'floor', at: [0.4, 30], loud: 0.46, when: allDay },
    { song: 'floor', at: [0.9, 46], loud: 0.42, pitch: 0.87, when: allDay },
    { song: 'quonks', at: [0.3, 9], loud: 0.3, every: [6, 15] },
    { song: 'bass', at: [0.77, 17], loud: 0.5, every: [9, 21] },
    { song: 'plucked', at: [0.52, 7], loud: 0.4, every: [3.5, 9] },
    { song: 'pebbles', at: [0.02, 12], loud: 0.24, every: [7, 18] },
  ],
  // "You see them rather than hear them."
  ashfall_barrens: [],
  // "A thin high shimmer from the brine flies at dusk and then, after dark, genuinely nothing."
  mirror_flats: [{ song: 'flies', at: [0.5, 5], loud: 0.1, when: ({ sinceSunsetH, temperatureC }) => smoothstep(-1.6, -0.6, sinceSunsetH) * (1 - smoothstep(0.35, 1.1, sinceSunsetH)) * smoothstep(4, 10, temperatureC) }],
  // "Midges in still damp air. You hear them as a fine high shimmer near the ears, and they hate smoke."
  foxglove_fells: [{ song: 'midges', at: 'ear', loud: 0.085, when: (evening) => still(evening) * smoothstep(3, 7, evening.temperatureC) * smoothstep(1.6, 3.4, Math.hypot(evening.x, evening.z)) }],
  // "Few, and mostly a single cranefly bouncing off things."
  cedar_switchback: [{ song: 'cranefly', at: 'lamp', loud: 0.1, every: [7, 24], when: ({ dark }) => dark }],
  // "A dry, sparse, evenly spaced cricket field, with one very loud individual under the platform edge."
  copperline_halt: [
    { song: 'loud', at: 'platform', loud: 0.21 },
    { song: 'dry', at: [0.1, 18], loud: 0.06 },
    { song: 'dry', at: [0.36, 24], loud: 0.055, pitch: 0.965 },
    { song: 'dry', at: [0.62, 20], loud: 0.06, pitch: 1.03 },
    { song: 'dry', at: [0.86, 30], loud: 0.05, pitch: 0.985 },
  ],
  // "A summer-night chorus, plus mosquitoes in the still air behind the point and none at all out on the exposed rock."
  loonwater_narrows: [
    { song: 'floor', at: [0.05, 50], loud: 0.05 },
    { song: 'cricket', at: [0.14, 12], loud: 0.09, pitch: 0.97 },
    { song: 'cricket', at: [0.93, 15], loud: 0.085, pitch: 1.02 },
    { song: 'cricket', at: [0.24, 21], loud: 0.075 },
    { song: 'mosquito', at: 'ear', loud: 0.1, every: [22, 60], when: (evening) => nights(evening) * still(evening) * awayFromTheOpen(evening) },
  ],
};

/* --- And the singing of it ------------------------------------------------- */

/** After a fright: how long the first of them waits, and how much longer than that the last. */
const NERVE_S = [3.5, 11] as const;
/** As loud as this, and there is something there. */
const TOO_LOUD = 0.2;
/** And one of them by itself minds anybody going by who is any quicker and any closer than this. */
const TOO_QUICK_MS = 0.5;
const TOO_CLOSE_M = 4.5;
/** Where anything that is at somebody's ear is, metres off it. */
const AT_THE_EAR_M = 0.45;

interface Voice {
  readonly singer: Singer;
  readonly spot: readonly [x: number, y: number, z: number];
  readonly emitter: SpatialEmitter;
  readonly air: BiquadFilterNode;
  /** How much of it there is on a night like this, and whether it dares. */
  readonly out: GainNode;
  readonly dares: GainNode;
  source: AudioBufferSourceNode | null;
  /** When it next has anything to say, for one that does not go on. */
  next: number;
  much: number;
  quietUntil: number;
}

/** Where some of them are that is not just somewhere round the fire. */
export interface Perches {
  /** Which way round everything here is, radians, and it is the same way every time. */
  readonly turned: number;
  readonly lamp: readonly [x: number, y: number, z: number];
  readonly platform?: readonly [x: number, y: number, z: number];
}

export class InsectChorus implements PumpableLayer {
  private voices: Voice[] = [];
  private readonly output: GainNode;
  private pace = 1;
  private disposed = false;

  constructor(private readonly deps: LayerDeps) {
    this.output = deps.ctx.createGain();
    this.output.connect(deps.destination);
  }

  /** Everybody who sings at this campsite, where they are. */
  place(id: string, { turned, lamp, platform }: Perches): void {
    this.clear();
    if (this.disposed) return;
    const { ctx, rng } = this.deps;
    this.voices = (WHO_SINGS[id] ?? []).map((singer): Voice => {
      const { at } = singer;
      const metres = typeof at === 'string' ? 1 : at[1];
      // Near ones are somewhere and stay there. A long way off is a long way off from everywhere.
      const emitter = new SpatialEmitter(ctx, this.output, { panningModel: 'equalpower', refDistance: Math.max(2, metres * 0.7), rolloffFactor: metres > 30 || at === 'ear' ? 0 : 1, maxDistance: 400 });
      const bearing = turned + (typeof at === 'string' ? 0 : at[0]) * 2 * Math.PI;
      const spot = at === 'lamp' ? lamp : at === 'platform' && platform ? platform : ([Math.cos(bearing) * metres, 0.2, Math.sin(bearing) * metres] as const);
      emitter.setPosition(...spot, 0.001);
      const [air, out, dares] = [ctx.createBiquadFilter(), ctx.createGain(), ctx.createGain()];
      air.type = 'lowpass';
      air.frequency.value = safeFrequency(lerp(12000, 4200, smoothstep(10, 120, metres)), ctx.sampleRate);
      air.Q.value = 0.4;
      out.gain.value = 0;
      out.connect(dares).connect(air).connect(emitter.input);
      return { singer, spot, emitter, air, out, dares, source: null, next: ctx.currentTime + (singer.every ? rng.range(1, singer.every[0] * 0.7) : 0), much: 0, quietUntil: 0 };
    });
  }

  /** Nobody is here any more. */
  stop(): void {
    this.clear();
  }

  /** How many of them there is anything of to hear, and how many there are. */
  get singing(): number {
    const { currentTime } = this.deps.ctx;
    return this.waiting ? 0 : this.voices.filter(({ much, quietUntil }) => much > 0.01 && quietUntil <= currentTime).length;
  }
  get many(): number {
    return this.voices.length;
  }

  setState(evening: Evening): void {
    const { ctx, mixer, rng } = this.deps;
    const t = ctx.currentTime;
    this.here = evening;
    if (evening.loud > TOO_LOUD !== this.waiting) {
      this.waiting = !this.waiting;
      // They stop at the same moment. Nobody wants to be the first to start again.
      if (this.waiting) for (const voice of this.voices) this.quiet(voice, Infinity);
      else this.hush(0);
    }
    // They are cold-blooded. It is slower, and lower, and there is no other thermometer as good.
    this.pace = lerp(0.8, 1.07, smoothstep(5, 24, evening.temperatureC));
    for (const voice of this.voices) {
      const { singer, out, emitter, spot } = voice;
      const much = clamp01((singer.when ?? nights)(evening));
      if (Math.abs(much - voice.much) > 0.01 || (much === 0 && voice.much > 0)) {
        voice.much = much;
        out.gain.setTargetAtTime(much * singer.loud * mixer.shaping.peakScale, t, 0.6);
      }
      if (singer.at === 'ear') {
        if (!singer.every) emitter.setPosition(evening.x, 1.6, evening.z - AT_THE_EAR_M, 0.1);
      } else if (evening.speed > TOO_QUICK_MS && voice.quietUntil < t + 3 && Math.hypot(evening.x - spot[0], evening.z - spot[2]) < TOO_CLOSE_M) {
        this.quiet(voice, t + rng.range(4, 9));
      }
      // One that goes on is only going while there is any of it.
      if (!singer.every && singer.answersAfter === undefined && (much > 0) !== (voice.source !== null)) this.goOn(voice, much > 0);
    }
  }
  private here: Pick<Evening, 'x' | 'z'> = { x: 0, z: 0 };
  /** For whoever is being loud to be done. */
  private waiting = false;

  /** Nobody says anything for that long. Then it is one of them at a time, or everybody at once. */
  hush(forS: number, together = false): void {
    const { ctx, rng } = this.deps;
    const from = ctx.currentTime + forS;
    const order = this.voices.map((voice) => ({ voice, turn: rng.next() })).sort((a, b) => a.turn - b.turn);
    order.forEach(({ voice }, i) => {
      const nerve = NERVE_S[0] + (NERVE_S[1] * i) / Math.max(1, order.length - 1) + rng.range(0, 1);
      const until = from + (together ? 0 : nerve);
      if (voice.quietUntil === Infinity || until > voice.quietUntil) this.quiet(voice, until, together);
    });
  }

  private quiet(voice: Voice, until: number, atOnce = false): void {
    const { gain } = voice.dares;
    const now = this.deps.ctx.currentTime;
    voice.quietUntil = until;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0, now, 0.012);
    if (until < Infinity) gain.setTargetAtTime(1, until, atOnce ? 0.03 : 0.35);
  }

  pump(now: number): number {
    let many = 0;
    this.voices.forEach((voice, i) => {
      const { singer } = voice;
      if (!singer.every || voice.next > now + 0.4) return;
      const { rng } = this.deps;
      const t = Math.max(voice.next, now + 0.02);
      if (voice.quietUntil > t) {
        voice.next = Math.min(voice.quietUntil, t + 1) + rng.range(0.5, 2);
        return;
      }
      const long = SONGS[singer.song].seconds / this.pace;
      voice.next = t + long + rng.range(...singer.every);
      if (voice.much <= 0.01) return;
      this.once(voice, t);
      many += 1;
      const after = this.voices[i + 1];
      if (after?.singer.answersAfter !== undefined && after.much > 0.01) {
        this.once(after, t + after.singer.answersAfter);
        voice.next += after.singer.answersAfter;
        many += 1;
      }
    });
    return many;
  }

  /** Through once. */
  private once(voice: Voice, t: number): void {
    const { singer, emitter } = voice;
    const source = this.sourceOf(voice);
    if (singer.at === 'ear') {
      const { rng } = this.deps;
      const { x, z } = this.here;
      const [way, side] = [rng.range(0, 6.28), rng.bool(0.5) ? 1 : -1];
      const past = (turn: number, off: number): readonly [number, number, number] => [x + Math.cos(way + turn * side) * off, 1.62, z + Math.sin(way + turn * side) * off];
      emitter.travel(past(0, 1.4), past(2.6, AT_THE_EAR_M), t, t + SONGS[singer.song].seconds);
    }
    source.loop = false;
    source.start(t);
  }

  private goOn(voice: Voice, on: boolean): void {
    const { ctx, rng } = this.deps;
    if (on) {
      const source = this.sourceOf(voice);
      source.loop = true;
      source.start(ctx.currentTime, rng.range(0, SONGS[voice.singer.song].seconds * 0.95));
      voice.source = source;
    } else {
      safeStop(voice.source, ctx.currentTime + 4);
      voice.source = null;
    }
  }

  private sourceOf({ singer, out }: Voice): AudioBufferSourceNode {
    const { ctx, bank } = this.deps;
    const { seconds, fill } = SONGS[singer.song];
    const source = ctx.createBufferSource();
    source.buffer = bank.made(singer.song, seconds, fill, Math.min(ctx.sampleRate, singer.song === 'bass' || singer.song === 'plucked' || singer.song === 'midges' || singer.song === 'flies' ? 16000 : 24000));
    source.playbackRate.value = (singer.pitch ?? 1) * this.pace;
    source.connect(out);
    return source;
  }

  private clear(): void {
    for (const { source, emitter, air, out, dares } of this.voices) {
      safeStop(source);
      for (const node of [source, out, dares, air]) safeDisconnect(node);
      emitter.dispose();
    }
    this.voices = [];
    this.waiting = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    safeDisconnect(this.output);
  }
}
