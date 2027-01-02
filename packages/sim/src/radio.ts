/**
 * The radio (spec §8).
 *
 * Tuning is analogue and tactile: a dial position, a selectivity curve, static
 * between stations, bleed from strong neighbours, slow thermal drift, and
 * reception that answers to the weather and to where the campsite sits.
 *
 * Because there are no audio assets, a station's *content* is a deterministic
 * schedule of segments — a music bed, a station ident, a spoken-word cue, a
 * silence, a burst of interference — which the audio engine realises later.
 * The schedule is a pure function of the station's seed and a segment index,
 * and every station's clock advances whether or not anyone is listening. Tune
 * away and come back and the station has *moved on*; it does not restart. That
 * is the whole trick, and it is what makes the dial feel like a place rather
 * than a menu.
 *
 * Optional codes and clues ride on broadcasts. They are strictly optional
 * (§8): a station with no codes behaves identically in every other respect,
 * and nothing anywhere in the product requires having heard one.
 *
 * `RadioStationSpec` and `RadioProfileSpec` are structurally identical to
 * `RadioStation` and `RadioProfile` in `@somemore/content`'s schema, so
 * `EnvironmentManifest.radio` can be handed straight to {@link createRadio}.
 * This package does not import the content package: content depends on `sim`,
 * and that dependency must not invert.
 */

import { approach, clamp, clamp01, inverseLerp, lerp, smoothstep } from './math.js';
import { Rng, fbm1D, hashString, hashToUnit, mixSeeds } from './rng.js';

/* -------------------------------------------------------------------------- */
/* Content-shaped input                                                       */
/* -------------------------------------------------------------------------- */

export type RadioBand = 'fm' | 'am' | 'shortwave';

export type StationCharacter =
  | 'lofi'
  | 'ambient'
  | 'environmental'
  | 'strange'
  | 'community'
  | 'weather-service';

/**
 * What there can be to hear on a station, each of which the audio has a way of
 * making (`audio/stations.ts`), and which of the seven kinds of thing that is.
 */
export const RADIO_SOUNDS = {
  // Somebody who says what it says in `says`, somebody in a language that nobody here knows, and somebody who has thought of something.
  talk: 'spoken',
  'another-tongue': 'spoken',
  'laughs-once': 'spoken',

  'slow-trio': 'music-bed',
  'dance-band': 'music-bed',
  'tape-loop': 'music-bed',
  'quiet-guitar': 'music-bed',
  'slow-soul': 'music-bed',
  congregation: 'music-bed',
  'soft-band': 'music-bed',
  'night-piano': 'music-bed',
  'late-waltz': 'music-bed',
  'dusty-guitar': 'music-bed',
  'drowned-guitar': 'music-bed',
  'steel-guitar': 'music-bed',
  'two-step': 'music-bed',
  'brass-march': 'music-bed',
  'brass-waltz': 'music-bed',

  'four-notes': 'music-bed',
  'nine-notes': 'music-bed',
  'music-box': 'music-bed',
  jingle: 'ident',
  morse: 'ident',
  'time-signal': 'ident',
  'six-pips': 'ident',

  // A transmitter that is on and has nothing to say, one that nobody is holding the key of, and one that hums.
  'between-records': 'silence',
  'run-out': 'silence',
  'nobody-on': 'silence',
  'dead-carrier': 'carrier',
  'hum-in-a-room': 'carrier',
  'note-in-a-room': 'carrier',
  'slow-tick': 'carrier',
  heartbeat: 'carrier',
  buzzer: 'interference',
  whistlers: 'interference',
} as const satisfies Record<string, SegmentKind>;

export type RadioSound = keyof typeof RADIO_SOUNDS;

/** Whoever there is to say something on the radio. What each of them sounds like is the audio's (`audio/speakers.ts`). */
export const RADIO_VOICES = [
  'announcer', 'level', 'machine', 'clerk', 'clipped', 'reader',
  'host', 'low', 'dj', 'volunteer', 'drowsy', 'pleased', 'seller', 'recorded',
  'old-hand', 'ranger', 'skipper', 'north', 'south', 'day', 'night',
  'caller', 'another-caller', 'trucker', 'another-trucker', 'preacher', 'ballpark', 'warm',
] as const;
export type RadioVoice = (typeof RADIO_VOICES)[number];

/**
 * Who says what, and how long it is then before anybody says anything else,
 * seconds.
 *
 * `{6..14}` is one of those numbers, and `{rain|showers|nothing much}` one of
 * those, drawn by lot each time.
 */
export type RadioLine = readonly [who: RadioVoice, words: string, restS?: number];

/** One thing after another is what a station plays, and then it begins again. */
export interface RadioBlock {
  readonly sounds: RadioSound;
  /** How long there is of it, seconds, from and to. */
  readonly forS: readonly [number, number];
  /** What somebody who cannot hear it is told it is. Left out, for what is only a pause. */
  readonly said?: string;
  /** For `talk`. */
  readonly says?: readonly RadioLine[];
  /** For `another-tongue`, in which it is not written down. */
  readonly by?: RadioVoice;
  /** What is drawn by lot in it is drawn once for the whole evening: a report is the same each time it comes round. */
  readonly tonights?: true;
  /** They have a key to press before anybody hears them, and it says so itself when they let go. */
  readonly over?: 'two-way' | 'repeater';
  /** For `morse`: the letters. */
  readonly sends?: string;
  /** It is the one that was on so many blocks ago, and not another of its kind. */
  readonly again?: number;
}

/** What a station needs to come in at all. Each goes from where there is nothing of it to where there is all of it. */
export interface ComesIn {
  /**
   * How near the set has to be to one of the landmarks, metres; or to any part
   * of it, where it goes on for so far behind its front. 'the-trail' is where
   * the way in comes to the edge of the campsite.
   */
  readonly near?: { readonly what: string; readonly overM?: number; readonly m: readonly [none: number, all: number] };
  /** How much fog there has to be, 0..1; or how little. */
  readonly fog?: readonly [none: number, all: number];
  /** How much wind, metres a second. */
  readonly wind?: readonly [none: number, all: number];
  /** How high the fire has to be, 0..1. Where there is some of it without one, `none` is less than nothing. */
  readonly fire?: readonly [none: number, all: number];
  /** How long past the middle of the night it has to be, hours: before it is less than nothing. */
  readonly pastMidnight?: readonly [none: number, all: number];
  /** There is only anything of it while that is in the sky. */
  readonly sky?: 'aurora' | 'meteor-shower' | 'heat-lightning';
  /** It comes a long way, and swells and sinks: how little of it there ever is, 0..1, and about how long it takes to go down to that and come back, seconds. */
  readonly fades?: readonly [least: number, overS: number];
}

/** One station on the dial. Mirrors the content schema exactly. */
export interface RadioStationSpec {
  readonly id: string;
  /** Dial position. MHz on FM, kHz on AM and shortwave. */
  readonly dial: number;
  readonly band: RadioBand;
  readonly name: string;
  readonly character: StationCharacter;
  /** 0..1 signal quality here. Low is atmosphere, not punishment. */
  readonly reception: number;
  readonly note: string;
  /** What is on it, in order. Left out, it is something like what its character would have. */
  readonly plays?: readonly RadioBlock[];
  /** Where and when it is there. Left out, it always is. */
  readonly comesIn?: ComesIn;
}

/** A campsite's dial. Mirrors the content schema exactly. */
export interface RadioProfileSpec {
  readonly stations: readonly RadioStationSpec[];
  /** 0..1 baseline reception before per-station quality. */
  readonly baseReception: number;
  readonly receptionNote: string;
  /** What the empty dial sounds like between stations. */
  readonly betweenStations: string;
  /** Another set, that somebody left on here: which station it is on, and which of the landmarks it is in. */
  readonly leftOn?: { readonly station: string; readonly at: string };
  /** Where here everything comes in best (one of the landmarks, or 'the-trail'), and how much of it there is anywhere else, 0..1. */
  readonly bestAt?: { readonly what: string; readonly m: readonly [none: number, all: number]; readonly elsewhere: number };
}

/**
 * The weather the aerial feels. `WeatherState` from `./weather.js` satisfies
 * this structurally; restated so the radio does not depend on that model.
 */
export interface RadioWeather {
  readonly precipitation: number;
  readonly windSpeed: number;
  readonly fog: number;
  readonly cloudCover: number;
  /** What there is in the sky, and 0..1 what a radio makes of it just now. */
  readonly skyEvent?: string;
  readonly skyNoise?: number;
}

/* -------------------------------------------------------------------------- */
/* Band plans                                                                 */
/* -------------------------------------------------------------------------- */

/** A stretch of a band that there is a scale for, and where on the glass it is, 0..1 from the left. */
export interface DialPart {
  readonly from: number;
  readonly to: number;
  readonly left: number;
  readonly right: number;
}

/**
 * The physical shape of a band.
 *
 * `halfWidth` is the offset in dial units at which a station has fallen to
 * about a third of its strength — the selectivity of the receiver, and the
 * reason the dial has to be turned *carefully*. Everything about turning it is
 * in those, so that it is as easy on one band as on another.
 */
export interface BandPlan {
  readonly band: RadioBand;
  /** Both ends of it, with what there is no scale for somewhere in between. */
  readonly min: number;
  readonly max: number;
  /** In order, and next to one another on the glass. */
  readonly parts: readonly DialPart[];
  readonly halfWidth: number;
  /** 0..1 how noisy this band is when empty. */
  readonly noiseFloor: number;
}

/**
 * What a band is like, and how much of it a set at home has a scale for.
 *
 * `round` is how much there is to either side of a station that is on none of
 * that, in half-widths.
 */
const BANDS: Record<RadioBand, { readonly home: readonly [number, number] | null; readonly round: number; readonly halfWidth: number; readonly noiseFloor: number }> = {
  fm: { home: [87.5, 108], round: 6, halfWidth: 0.16, noiseFloor: 0.85 },
  am: { home: [520, 1710], round: 6, halfWidth: 6, noiseFloor: 0.95 },
  shortwave: { home: null, round: 60, halfWidth: 4, noiseFloor: 1 },
};

export const RADIO_BANDS: readonly RadioBand[] = ['fm', 'am', 'shortwave'];

/** However little of a band there is somewhere, it is given this much of the glass to begin with, or there would be no room for a number on it. Then all of them are made to fit. */
const LEAST_GLASS = 0.2;

/**
 * Builds the band plans for a profile: what there is a scale for.
 *
 * Content is allowed to put a weather station at 162.475 "on FM" or a beacon
 * at 310 "on AM"; the receiver simply has more dial than a domestic one, which
 * is true of the sort of radio that ends up at a campsite anyway.
 *
 * It has that much more, and not everything in between. The dial went from one
 * to the other and over the fifty megahertz there is nothing in, and shortwave
 * from one end of the world to the other for the sake of one station: a hair's
 * breadth of it was all anybody got for a hand's breadth of turning. So each
 * band is in parts, as it was on any set with a shortwave on it, and a step
 * past the end of one is at the beginning of the next.
 */
export function planBands(profile: RadioProfileSpec): Record<RadioBand, BandPlan> {
  const plan = (band: RadioBand): BandPlan => {
    const { home, round, halfWidth, noiseFloor } = BANDS[band];
    const scales: [number, number][] = home ? [[...home]] : [];
    for (const { dial, id } of profile.stations.filter((station) => station.band === band)) {
      if (home && dial >= home[0] && dial <= home[1]) continue;
      // Not in the middle of it, or that is where anybody would look.
      const lean = home ? 0 : (hashToUnit(hashString(id), 0x1d) * 2 - 1) * 0.6;
      scales.push([dial - round * (1 + lean) * halfWidth, dial + round * (1 - lean) * halfWidth]);
    }
    if (scales.length === 0) scales.push([2300, 26100]);
    scales.sort((a, b) => a[0] - b[0]);
    const joined: [number, number][] = [];
    for (const [from, to] of scales) {
      const last = joined[joined.length - 1];
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else joined.push([from, to]);
    }
    const all = joined.reduce((sum, [from, to]) => sum + to - from, 0);
    const wide = joined.map(([from, to]) => Math.max(LEAST_GLASS, (to - from) / all));
    const glass = wide.reduce((sum, each) => sum + each, 0);
    let left = 0;
    const parts = joined.map(([from, to], i): DialPart => {
      const right = i === joined.length - 1 ? 1 : left + wide[i]! / glass;
      const part = { from, to, left, right };
      left = right;
      return part;
    });
    return { band, min: parts[0]!.from, max: parts[parts.length - 1]!.to, parts, halfWidth, noiseFloor };
  };
  return { fm: plan('fm'), am: plan('am'), shortwave: plan('shortwave') };
}

/** The nearest there is a scale for. */
function onTheScale({ parts }: BandPlan, dial: number): number {
  let best = parts[0]!.from;
  for (const { from, to } of parts) {
    const there = clamp(dial, from, to);
    if (Math.abs(there - dial) < Math.abs(best - dial)) best = there;
  }
  return best;
}

/** Where on the glass that is, 0..1 from the left. */
export function placeOnDial(plan: BandPlan, dial: number): number {
  const there = onTheScale(plan, dial);
  const { from, to, left, right } = plan.parts.find((part) => there <= part.to)!;
  return lerp(left, right, (there - from) / Math.max(to - from, 1e-9));
}

/** And what is there, at some place on the glass. */
export function dialAt(plan: BandPlan, place: number): number {
  const there = clamp01(place);
  const { from, to, left, right } = plan.parts.find((part) => there <= part.right) ?? plan.parts[plan.parts.length - 1]!;
  return lerp(from, to, clamp01((there - left) / Math.max(right - left, 1e-9)));
}

/** The bands this profile actually uses, in dial order. */
export function availableBands(profile: RadioProfileSpec): readonly RadioBand[] {
  return RADIO_BANDS.filter((band) => profile.stations.some((station) => station.band === band));
}

/* -------------------------------------------------------------------------- */
/* Programming                                                                */
/* -------------------------------------------------------------------------- */

export type SegmentKind = 'music-bed' | 'ident' | 'spoken' | 'silence' | 'interference' | 'code' | 'carrier';

/**
 * One block of a station's output.
 *
 * `seed` is handed to the audio engine so a music bed can be synthesised
 * deterministically — the same segment sounds the same to every player at the
 * same campsite, which is what makes a station worth mentioning to a friend.
 */
export interface ProgrammeSegment {
  readonly index: number;
  readonly kind: SegmentKind;
  /** What exactly, for a station that says what it plays. */
  readonly sounds: RadioSound | null;
  /** And what is said in it, with everything in that drawn that is drawn by lot. */
  readonly says?: readonly RadioLine[];
  readonly by?: RadioVoice;
  readonly over?: RadioBlock['over'];
  readonly sends?: string;
  readonly durationSeconds: number;
  /** A short label for subtitles and the Passport. Never a quest hint. */
  readonly label: string;
  /** Deterministic seed for whatever synthesises this segment. */
  readonly seed: number;
  /** 0..1 how energetic the bed is, for the audio engine's benefit. */
  readonly intensity: number;
  /** Set only when a clue rides on this segment. Always optional (§8). */
  readonly code: RadioCode | null;
}

/** An optional clue carried on a broadcast. Never gates anything. */
export interface RadioCode {
  readonly id: string;
  readonly kind: 'numbers' | 'morse' | 'callsign' | 'phrase' | 'timestamp';
  /** What is actually said or sent. */
  readonly text: string;
  /** 0..1 how often it may surface. */
  readonly frequency: number;
}

interface CharacterProfile {
  /** Relative weights for a normal slot. */
  readonly weights: Partial<Record<SegmentKind, number>>;
  /** Seconds, min/max, per kind. */
  readonly bedSeconds: readonly [number, number];
  readonly spokenSeconds: readonly [number, number];
  readonly silenceSeconds: readonly [number, number];
  /** Every Nth segment is an ident. 0 = never. */
  readonly identEvery: number;
  /** 0..1 chance a slot becomes a code segment when codes are available. */
  readonly codeChance: number;
  readonly intensity: readonly [number, number];
}

const CHARACTERS: Record<StationCharacter, CharacterProfile> = {
  lofi: {
    weights: { 'music-bed': 10, spoken: 1, silence: 1 },
    bedSeconds: [150, 320],
    spokenSeconds: [8, 24],
    silenceSeconds: [3, 9],
    identEvery: 7,
    codeChance: 0.02,
    intensity: [0.25, 0.55],
  },
  ambient: {
    weights: { 'music-bed': 14, silence: 2, spoken: 1 },
    bedSeconds: [220, 480],
    spokenSeconds: [6, 16],
    silenceSeconds: [6, 20],
    identEvery: 11,
    codeChance: 0.02,
    intensity: [0.12, 0.4],
  },
  environmental: {
    weights: { spoken: 8, silence: 5, carrier: 2, 'music-bed': 1 },
    bedSeconds: [40, 90],
    spokenSeconds: [25, 95],
    silenceSeconds: [8, 30],
    identEvery: 5,
    codeChance: 0.08,
    intensity: [0.1, 0.3],
  },
  strange: {
    weights: { carrier: 7, silence: 5, interference: 4, spoken: 3, 'music-bed': 2 },
    bedSeconds: [30, 120],
    spokenSeconds: [10, 40],
    silenceSeconds: [10, 60],
    identEvery: 0,
    codeChance: 0.35,
    intensity: [0.05, 0.35],
  },
  community: {
    weights: { spoken: 9, 'music-bed': 6, silence: 2, interference: 1 },
    bedSeconds: [90, 210],
    spokenSeconds: [30, 130],
    silenceSeconds: [2, 8],
    identEvery: 6,
    codeChance: 0.03,
    intensity: [0.3, 0.7],
  },
  'weather-service': {
    weights: { spoken: 12, silence: 3 },
    bedSeconds: [20, 40],
    spokenSeconds: [35, 80],
    silenceSeconds: [3, 10],
    identEvery: 8,
    codeChance: 0.05,
    intensity: [0.08, 0.2],
  },
};

const LABELS: Record<SegmentKind, readonly string[]> = {
  'music-bed': ['a slow instrumental', 'something under tape hiss', 'a long, unhurried record', 'a warm loop'],
  ident: ['the station name, once', 'a very old station ident', 'a callsign and nothing else'],
  spoken: ['someone talking, unhurried', 'a list read in order', 'a forecast', 'a long pause, then more of it'],
  silence: ['nothing at all', 'dead air', 'a held silence'],
  interference: ['a wash of interference', 'something else beating in it', 'a burst of noise'],
  code: ['a sequence, read out', 'a pattern under the signal'],
  carrier: ['an unmodulated carrier', 'a carrier and a room tone'],
};

/** What is in braces, and has nothing in braces in it. */
const DRAWN = /\{([^{}]*)\}/;
const FROM_TO = /^(-?\d+)\.\.(-?\d+)$/;

/** With one number out of each `{6..14}` in it, and one of the things in each `{this|that}`. */
export function drawnByLot(text: string, rng: Rng): string {
  let said = text;
  // From the innermost out, so that there can be the one in the other.
  for (let next = DRAWN.exec(said); next; next = DRAWN.exec(said)) {
    const numbers = FROM_TO.exec(next[1]!);
    const one = numbers ? String(rng.int(Number(numbers[1]), Number(numbers[2]))) : (rng.pick(next[1]!.split('|')) ?? '');
    said = said.slice(0, next.index) + one + said.slice(next.index + next[0].length);
  }
  return said;
}

/** The station's own seed — stable per campsite, per station. */
function stationSeed(campsiteSeed: number, stationId: string): number {
  return mixSeeds(campsiteSeed, hashString(`radio:${stationId}`));
}

/**
 * Generates segment `index` of a station's programming.
 *
 * Pure: `(stationSeed, index)` fully determines the segment. There is no
 * hidden cursor, so any point in a station's history can be recomputed and two
 * players at the same campsite hear the same broadcast.
 */
export function programmeSegment(
  station: RadioStationSpec,
  seed: number,
  index: number,
  codes: readonly RadioCode[] = [],
  /** What goes by the evening and not by the station. */
  night = seed,
): ProgrammeSegment {
  const rng = new Rng(mixSeeds(seed, index * 0x9e37 + 1));
  const turn = station.plays ? index % station.plays.length : 0;
  const block = station.plays?.[turn];
  if (block) {
    // Once more what there was: nothing of it is made up again, not even how long it is.
    if (block.again && index >= block.again) return { ...programmeSegment(station, seed, index - block.again, codes, night), index };
    const lots = block.tonights ? new Rng(mixSeeds(mixSeeds(night, seed), turn)) : rng.split('says');
    return {
      index,
      kind: RADIO_SOUNDS[block.sounds],
      sounds: block.sounds,
      ...(block.says ? { says: block.says.map(([who, words, restS]): RadioLine => [who, drawnByLot(words, lots), restS]) } : {}),
      ...(block.by ? { by: block.by } : {}),
      ...(block.over ? { over: block.over } : {}),
      ...(block.sends ? { sends: block.sends } : {}),
      durationSeconds: rng.range(...block.forS),
      label: block.said ?? '',
      seed: mixSeeds(seed, index),
      intensity: 0.5,
      code: null,
    };
  }
  // A character this build does not know about must not take the whole
  // campsite down with it: live-ops can ship a station type before the client
  // that understands it, and an unfamiliar station should simply sound
  // ordinary rather than throw on the first segment.
  const profile = CHARACTERS[station.character] ?? CHARACTERS.ambient;

  let kind: SegmentKind;
  if (profile.identEvery > 0 && index % profile.identEvery === 0) {
    kind = 'ident';
  } else if (codes.length > 0 && rng.chance(profile.codeChance)) {
    kind = 'code';
  } else {
    const entries = Object.entries(profile.weights) as [SegmentKind, number][];
    const picked = rng.weightedPick(entries, ([, weight]) => weight);
    kind = picked ? picked[0] : 'music-bed';
  }

  let duration: number;
  switch (kind) {
    case 'music-bed':
      duration = rng.range(profile.bedSeconds[0], profile.bedSeconds[1]);
      break;
    case 'spoken':
      duration = rng.range(profile.spokenSeconds[0], profile.spokenSeconds[1]);
      break;
    case 'silence':
      duration = rng.range(profile.silenceSeconds[0], profile.silenceSeconds[1]);
      break;
    case 'ident':
      duration = rng.range(5, 13);
      break;
    case 'interference':
      duration = rng.range(3, 22);
      break;
    case 'carrier':
      duration = rng.range(20, 140);
      break;
    default:
      duration = rng.range(18, 55);
      break;
  }

  let code: RadioCode | null = null;
  if (kind === 'code' && codes.length > 0) {
    code = rng.weightedPick(codes, (candidate) => Math.max(candidate.frequency, 0.0001)) ?? null;
  }

  const pool = LABELS[kind];
  const label = code ? code.text : rng.pick(pool) ?? (pool[0] as string);

  return {
    index,
    kind,
    sounds: null,
    durationSeconds: duration,
    label,
    seed: mixSeeds(seed, index),
    intensity:
      kind === 'silence' || kind === 'carrier'
        ? 0
        : rng.range(profile.intensity[0], profile.intensity[1]),
    code,
  };
}

/* -------------------------------------------------------------------------- */
/* Runtime state                                                              */
/* -------------------------------------------------------------------------- */

/** A station as it exists in this session: a spec plus a running clock. */
export interface StationRuntime {
  readonly spec: RadioStationSpec;
  readonly seed: number;
  readonly night: number;
  readonly codes: readonly RadioCode[];
  /** Seconds since this station started broadcasting for this session. */
  clock: number;
  /** Seconds into the current segment. */
  segmentElapsed: number;
  segment: ProgrammeSegment;
  /** 0..1, how much of it gets to the set, where that is and as the night is. All of it, for one that always comes in. */
  there: number;
}

/** Where a radio is: on something, or with whoever has taken it along. */
export interface RadioPlace {
  /** Its feet. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way its front is, as a bearing. */
  readonly facing: number;
}

export type RadioEventKind = 'segment' | 'code' | 'locked' | 'lost';

export interface RadioEvent {
  readonly kind: RadioEventKind;
  readonly at: number;
  readonly stationId: string;
  readonly stationName: string;
  readonly character: StationCharacter;
  readonly dial: number;
  readonly band: RadioBand;
  /** 0..1 how cleanly it was coming through when this happened. */
  readonly clarity: number;
  readonly segment: ProgrammeSegment | null;
  readonly code: RadioCode | null;
}

export interface RadioOptions {
  readonly campsiteSeed: number | string;
  /** This evening's. Left out, it is the only one there is. */
  readonly night?: number;
  /** Optional clues, keyed by station id. Absent means the station has none. */
  readonly codes?: Readonly<Record<string, readonly RadioCode[]>>;
  readonly band?: RadioBand;
  readonly dial?: number;
  /** How far into their night the stations already are when you switch on. */
  readonly startOffsetSeconds?: number;
  /** Clarity at which a station counts as received. */
  readonly lockThreshold?: number;
  /** Where it is when they come. */
  readonly stands?: RadioPlace;
}

export interface RadioReadout {
  stationId: string | null;
  stationName: string | null;
  character: StationCharacter | null;
  /** 0..1 raw strength of the strongest station at this dial position. */
  strength: number;
  /** 0..1 how cleanly it is coming through once noise and bleed are counted. */
  clarity: number;
  /** 0..1 hiss. What you hear when the dial is between stations. */
  hiss: number;
  /**
   * 0..1, how far the sky has lifted the noise above that. An empty dial is
   * hissing as hard as it can already, so an aurora has to go on top of it.
   */
  lift: number;
  /** 0..1 signal from *other* stations muscling in. */
  bleed: number;
  bleedFromId: string | null;
  /** 0..1 mains and machinery hum riding on the signal. */
  hum: number;
  /** Signed dial-units offset from the station's centre — drives the whistle. */
  detune: number;
  segmentKind: SegmentKind | null;
  segmentLabel: string | null;
  /** True when nothing is receivable here at all. */
  betweenStations: boolean;
}

export interface RadioState {
  on: boolean;
  band: RadioBand;
  /** Where the dial is set. */
  dial: number;
  /** 0..1. */
  volume: number;
  readonly profile: RadioProfileSpec;
  readonly bands: Record<RadioBand, BandPlan>;
  readonly stations: StationRuntime[];
  readonly seed: number;
  readonly lockThreshold: number;
  /** Where it was when they came, which is where it goes back to. */
  readonly home: RadioPlace;
  /** Where it is standing, and nothing while somebody has it with them. */
  stands: RadioPlace | null;
  /** 0..1, how near that is to where everything comes in best. All the way, where it makes no difference. */
  wellPlaced: number;
  elapsed: number;
  /** Analogue thermal drift, in dial units. Small, slow, never annoying. */
  drift: number;
  /** How long it is since anybody turned it. See `HOLDS_ON`. */
  untouchedS: number;
  reception: RadioReadout;
  /** The station currently locked, for enter/leave events. */
  lockedStationId: string | null;
  /** Segment index last announced, so a segment fires once. */
  lastSegmentIndex: number;
  events: RadioEvent[];
}

function emptyReadout(): RadioReadout {
  return {
    stationId: null,
    stationName: null,
    character: null,
    strength: 0,
    clarity: 0,
    hiss: 1,
    lift: 0,
    bleed: 0,
    bleedFromId: null,
    hum: 0,
    detune: 0,
    segmentKind: null,
    segmentLabel: null,
    betweenStations: true,
  };
}

/** Where somebody left it: about the middle, and not on anybody, or there would be nothing left to do. */
function leftAt(plan: BandPlan, { stations }: RadioProfileSpec): number {
  for (let off = 0; off < 0.5; off += 0.02) {
    for (const place of [0.5 - off, 0.5 + off]) {
      const dial = dialAt(plan, place);
      if (stations.every((station) => station.band !== plan.band || Math.abs(station.dial - dial) > plan.halfWidth * 3)) return dial;
    }
  }
  return dialAt(plan, 0.5);
}

export function createRadio(profile: RadioProfileSpec, options: RadioOptions): RadioState {
  const seed =
    typeof options.campsiteSeed === 'string' ? hashString(options.campsiteSeed) : options.campsiteSeed >>> 0;
  const bands = planBands(profile);
  const offset = options.startOffsetSeconds ?? 0;
  const night = options.night ?? seed;

  const stations: StationRuntime[] = profile.stations.map((spec) => {
    const stationOwnSeed = stationSeed(seed, spec.id);
    const codes = options.codes?.[spec.id] ?? [];
    const runtime: StationRuntime = {
      spec,
      seed: stationOwnSeed,
      night,
      codes,
      clock: 0,
      segmentElapsed: 0,
      segment: programmeSegment(spec, stationOwnSeed, 0, codes, night),
      there: spec.comesIn ? 0 : 1,
    };
    // Stations were on the air before the player arrived.
    if (offset > 0) advanceStation(runtime, offset);
    return runtime;
  });

  const band = options.band ?? (availableBands(profile)[0] ?? 'fm');
  const home = options.stands ?? { x: 0, y: 0, z: 0, facing: 0 };
  return {
    on: false,
    band,
    dial: options.dial ?? leftAt(bands[band], profile),
    volume: 0.6,
    profile,
    bands,
    stations,
    seed,
    lockThreshold: options.lockThreshold ?? 0.34,
    home,
    stands: home,
    wellPlaced: profile.bestAt ? 0 : 1,
    elapsed: 0,
    drift: 0,
    untouchedS: 0,
    reception: emptyReadout(),
    lockedStationId: null,
    lastSegmentIndex: -1,
    events: [],
  };
}

/** Advances one station's programming, rolling into new segments as needed. */
function advanceStation(runtime: StationRuntime, dt: number): void {
  runtime.clock += dt;
  runtime.segmentElapsed += dt;
  // A guard rather than an `if`: a large catch-up may span several segments.
  let guard = 0;
  while (runtime.segmentElapsed >= runtime.segment.durationSeconds && guard++ < 4096) {
    runtime.segmentElapsed -= runtime.segment.durationSeconds;
    runtime.segment = programmeSegment(runtime.spec, runtime.seed, runtime.segment.index + 1, runtime.codes, runtime.night);
  }
}

/* -------------------------------------------------------------------------- */
/* Reception                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The receiver's selectivity curve.
 *
 * A Gaussian core gives the sharp "it's right *here*" of a well-tuned station;
 * a Lorentzian tail is what lets a strong neighbour bleed through from further
 * up the dial. Real receivers do both, and the difference is audible.
 */
export function selectivity(offset: number, halfWidth: number): number {
  const x = Math.abs(offset) / Math.max(halfWidth, 1e-6);
  const core = Math.exp(-x * x * 1.1);
  const tail = 0.16 / (1 + x * x * 3.2);
  return clamp01(core * 0.88 + tail);
}

/** How much of a band the weather takes away. Never all of it. */
export function weatherReception(band: RadioBand, weather: RadioWeather | undefined): number {
  if (!weather) return 1;
  const rain = clamp01(weather.precipitation);
  const wind = smoothstep(2, 9, weather.windSpeed);
  const fog = clamp01(weather.fog);
  const cloud = clamp01(weather.cloudCover);
  switch (band) {
    case 'fm':
      // Line of sight: rain fade, and an aerial in a moving tree.
      return clamp(1 - rain * 0.4 - wind * 0.3 + fog * 0.04, 0.12, 1.05);
    case 'am':
      // Ground wave survives weather; lightning does not leave it alone.
      return clamp(1 - rain * 0.22 - wind * 0.08 + cloud * 0.06 + fog * 0.06, 0.2, 1.1);
    default:
      // Shortwave cares about the ionosphere, and a storm is loud on it.
      return clamp(1 - rain * 0.3 - wind * 0.05 + cloud * 0.1, 0.15, 1.12);
  }
}

/** Crash static from a storm overhead: precipitation and wind together. */
function stormCrash(weather: RadioWeather | undefined, elapsed: number, band: RadioBand): number {
  if (!weather) return 0;
  const storminess = clamp01(weather.precipitation) * smoothstep(2.5, 6, weather.windSpeed);
  if (storminess <= 0) return 0;
  const bandGain = band === 'fm' ? 0.35 : 1;
  // Deterministic bursts rather than a constant hiss — crashes, not noise.
  const burst = Math.max(0, fbm1D(0x5c9a, elapsed * 1.6, 3) - 0.55) / 0.45;
  return clamp01(storminess * burst * bandGain);
}

/**
 * What the sky is doing to a band. An aurora swells and sinks with a crackle in
 * it, and a far storm is only the crackle, each time it flickers. FM is mostly
 * out of the way of both.
 */
function skyLift(weather: RadioWeather | undefined, elapsed: number, band: RadioBand): number {
  const noise = clamp01(weather?.skyNoise ?? 0) * (band === 'fm' ? 0.4 : 1);
  if (noise <= 0 || weather?.skyEvent !== 'aurora') return noise;
  return noise * (0.7 + 0.3 * smoothstep(0.55, 0.72, fbm1D(0x39d1, elapsed * 9, 2)));
}

/** The signal a single station is putting into the receiver right now. */
export interface StationSignal {
  readonly station: RadioStationSpec;
  /** Signed dial-units from the tuned position to the station. */
  readonly offset: number;
  /** 0..1 selectivity at that offset. */
  readonly kernel: number;
  /** 0..1 station quality before selectivity. */
  readonly quality: number;
  /** 0..1 what actually arrives. */
  readonly strength: number;
}

export interface RadioConditions {
  readonly weather?: RadioWeather;
  /** 0..1 electrical noise from the SM-01's compressor and the like. */
  readonly machineNoise?: number;
  /** 0..1 extra site attenuation — standing behind a ridge, say. */
  readonly occlusion?: number;
  /** How far the set is from one of the landmarks here, or from any of so much of it behind its front, metres; or from 'the-trail'. */
  readonly awayFrom?: (what: string, overM: number) => number;
  /** How high the fire is, 0..1. */
  readonly fire?: number;
  /** How long it is past the middle of the night, hours: before it is less than nothing. */
  readonly pastMidnight?: number;
}

/** How much of that there is at some value of it. */
const much = (value: number, [none, all]: readonly [number, number]): number => inverseLerp(none, all, value);

/** How much of one there is to be had, where the set is and as the night is. */
function comesIn({ id, comesIn: when }: RadioStationSpec, { weather, awayFrom, fire, pastMidnight }: RadioConditions, elapsed: number): number {
  if (!when) return 1;
  let there = when.near ? much(awayFrom?.(when.near.what, when.near.overM ?? 0) ?? Infinity, when.near.m) : 1;
  if (when.fog) there *= much(weather?.fog ?? 0, when.fog);
  if (when.wind) there *= much(weather?.windSpeed ?? 0, when.wind);
  if (when.fire) there *= much(fire ?? 0, when.fire);
  if (when.pastMidnight) there *= much(pastMidnight ?? -12, when.pastMidnight);
  if (when.sky) there *= weather?.skyEvent === when.sky ? clamp01((weather.skyNoise ?? 0) * 2) : 0;
  if (when.fades) there *= lerp(when.fades[0], 1, smoothstep(0.36, 0.6, fbm1D(hashString(id), elapsed / when.fades[1], 2)));
  return there;
}

/** Whether it is there wherever the set is and all night long, if not always as loud. */
export const isAlwaysThere = ({ comesIn: when = {} }: RadioStationSpec): boolean => Object.keys(when).every((what) => what === 'fades');

/** And how fast that gets through to it, a second: somebody who walks with a set in their hand hears it come up, and not jump. */
const COMES_UP = 1.4;

/** Everything arriving at the current dial position, strongest first. */
export function stationSignals(state: RadioState, conditions: RadioConditions = {}): StationSignal[] {
  const plan = state.bands[state.band];
  const tuned = state.dial + state.drift;
  const weatherFactor = weatherReception(state.band, conditions.weather);
  const occlusion = (1 - clamp01(conditions.occlusion ?? 0) * 0.8) * lerp(state.profile.bestAt?.elsewhere ?? 1, 1, state.wellPlaced);
  const signals: StationSignal[] = [];
  for (const runtime of state.stations) {
    if (runtime.spec.band !== state.band) continue;
    const offset = runtime.spec.dial - tuned;
    const kernel = selectivity(offset, plan.halfWidth);
    const quality = clamp01(
      clamp01(runtime.spec.reception) * lerp(0.55, 1, clamp01(state.profile.baseReception)) * weatherFactor * occlusion * runtime.there,
    );
    signals.push({ station: runtime.spec, offset, kernel, quality, strength: kernel * quality });
  }
  signals.sort((a, b) => b.strength - a.strength);
  return signals;
}

/** Computes what the listener hears without mutating anything. */
export function receptionAt(state: RadioState, conditions: RadioConditions = {}): RadioReadout {
  if (!state.on) return emptyReadout();
  const plan = state.bands[state.band];
  const signals = stationSignals(state, conditions);
  const best = signals[0] ?? null;
  const lift = skyLift(conditions.weather, state.elapsed, state.band);
  if (!best || best.strength <= 0.001) {
    const readout = emptyReadout();
    readout.hiss = clamp01(plan.noiseFloor);
    readout.lift = lift;
    readout.hum = clamp01(conditions.machineNoise ?? 0);
    return readout;
  }

  let bleed = 0;
  let bleedFromId: string | null = null;
  for (const signal of signals) {
    if (signal.station.id === best.station.id) continue;
    if (signal.strength > bleed) {
      bleed = signal.strength;
      bleedFromId = signal.station.id;
    }
  }
  // Everything else that is not the tuned station adds to the mush.
  let interference = 0;
  for (const signal of signals) {
    if (signal.station.id === best.station.id) continue;
    interference += signal.strength;
  }

  const crash = stormCrash(conditions.weather, state.elapsed, state.band);
  const hum = clamp01((conditions.machineNoise ?? 0) * 0.8 + (state.band === 'am' ? 0.12 : 0.04));
  // Capture effect: a strong signal buries the mush; a weak one drowns in it.
  // The second term keeps a genuinely weak station *listenable* rather than
  // unreachable — a 0.2-reception carrier is atmosphere, not punishment (§8).
  // `catalogue.test.ts` holds it to that. It said so here while seven of the
  // stations could not be had at all, with the dial exactly on them.
  const capture = best.strength / (best.strength + interference * 0.7 + 0.05);
  // What the sky does to a band takes nothing from the one that is the sky.
  const covers = best.station.comesIn?.sky ? 0 : lift * 0.45;
  const clarity = clamp01(capture * (0.5 + 0.5 * best.strength) * (1 - crash * 0.7) * (1 - covers));
  const hiss = clamp01((1 - best.strength) * plan.noiseFloor * (1 - clarity * 0.55) + crash * 0.6 + lift * 0.4);

  const runtime = state.stations.find((candidate) => candidate.spec.id === best.station.id) ?? null;
  const locked = clarity >= state.lockThreshold;

  return {
    stationId: locked ? best.station.id : null,
    stationName: locked ? best.station.name : null,
    character: locked ? best.station.character : null,
    strength: best.strength,
    clarity,
    hiss,
    lift,
    bleed,
    bleedFromId,
    hum,
    detune: -best.offset,
    segmentKind: locked && runtime ? runtime.segment.kind : null,
    segmentLabel: locked && runtime ? runtime.segment.label : null,
    betweenStations: !locked,
  };
}

/* -------------------------------------------------------------------------- */
/* Stepping                                                                   */
/* -------------------------------------------------------------------------- */

function push(state: RadioState, event: RadioEvent): void {
  state.events.push(event);
}

/**
 * A set that is on to something eases itself the rest of the way, and keeps it.
 *
 * Sets that could do that were sold by it. Nobody's finger is as fine as a
 * tenth of a megahertz, so to have it a little to one side is enough: when it
 * has been left alone for as long as it takes to hear that there is somebody,
 * it goes and sits on them. Not from so far off that it does the looking.
 */
const HOLDS_ON = { afterS: 0.35, within: 1.5, strength: 0.02, rate: 5 } as const;

function holdOn(state: RadioState, plan: BandPlan, dt: number): void {
  state.untouchedS += dt;
  const { strength, detune } = state.reception;
  if (state.untouchedS < HOLDS_ON.afterS || strength < HOLDS_ON.strength || Math.abs(detune) > HOLDS_ON.within * plan.halfWidth) return;
  state.dial = onTheScale(plan, approach(state.dial, state.dial - detune, HOLDS_ON.rate, dt));
}

/**
 * Advances the radio by one fixed timestep.
 *
 * Every station's programming advances whether or not it is tuned — that is
 * what gives the dial continuity.
 */
export function stepRadio(state: RadioState, dt: number, conditions: RadioConditions = {}): void {
  state.elapsed += dt;

  // Slow analogue drift: a fraction of a channel over many minutes.
  const plan = state.bands[state.band];
  state.drift = (fbm1D(0x7a31, state.elapsed * 0.006, 2) - 0.5) * plan.halfWidth * 0.35;

  for (const runtime of state.stations) {
    advanceStation(runtime, dt);
    if (runtime.spec.comesIn) runtime.there = approach(runtime.there, comesIn(runtime.spec, conditions, state.elapsed), COMES_UP, dt);
  }
  const { bestAt } = state.profile;
  if (bestAt) state.wellPlaced = approach(state.wellPlaced, much(conditions.awayFrom?.(bestAt.what, 0) ?? Infinity, bestAt.m), COMES_UP, dt);

  if (!state.on) {
    state.reception = emptyReadout();
    if (state.lockedStationId !== null) state.lockedStationId = null;
    return;
  }

  holdOn(state, plan, dt);
  const before = state.lockedStationId;
  const readout = receptionAt(state, conditions);
  state.reception = readout;

  if (readout.stationId !== before) {
    if (before !== null) {
      const previous = state.stations.find((candidate) => candidate.spec.id === before);
      if (previous) {
        push(state, {
          kind: 'lost',
          at: state.elapsed,
          stationId: previous.spec.id,
          stationName: previous.spec.name,
          character: previous.spec.character,
          dial: previous.spec.dial,
          band: previous.spec.band,
          clarity: 0,
          segment: null,
          code: null,
        });
      }
    }
    state.lockedStationId = readout.stationId;
    state.lastSegmentIndex = -1;
    if (readout.stationId !== null) {
      const runtime = state.stations.find((candidate) => candidate.spec.id === readout.stationId);
      if (runtime) {
        push(state, {
          kind: 'locked',
          at: state.elapsed,
          stationId: runtime.spec.id,
          stationName: runtime.spec.name,
          character: runtime.spec.character,
          dial: runtime.spec.dial,
          band: runtime.spec.band,
          clarity: readout.clarity,
          segment: runtime.segment,
          code: runtime.segment.code,
        });
      }
    }
  }

  if (state.lockedStationId !== null) {
    const runtime = state.stations.find((candidate) => candidate.spec.id === state.lockedStationId);
    if (runtime && runtime.segment.index !== state.lastSegmentIndex) {
      state.lastSegmentIndex = runtime.segment.index;
      push(state, {
        kind: 'segment',
        at: state.elapsed,
        stationId: runtime.spec.id,
        stationName: runtime.spec.name,
        character: runtime.spec.character,
        dial: runtime.spec.dial,
        band: runtime.spec.band,
        clarity: readout.clarity,
        segment: runtime.segment,
        code: runtime.segment.code,
      });
      // A clue only counts if it was actually audible. Optional, always (§8).
      if (runtime.segment.code && readout.clarity >= state.lockThreshold) {
        push(state, {
          kind: 'code',
          at: state.elapsed,
          stationId: runtime.spec.id,
          stationName: runtime.spec.name,
          character: runtime.spec.character,
          dial: runtime.spec.dial,
          band: runtime.spec.band,
          clarity: readout.clarity,
          segment: runtime.segment,
          code: runtime.segment.code,
        });
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Player intents                                                             */
/* -------------------------------------------------------------------------- */

export function setRadioPower(state: RadioState, on: boolean): void {
  state.on = on;
  if (!on) {
    state.reception = emptyReadout();
    state.lockedStationId = null;
    state.lastSegmentIndex = -1;
  }
}

/** Sets the dial directly, or as near to that as there is any. */
export function tuneTo(state: RadioState, dial: number): void {
  state.dial = onTheScale(state.bands[state.band], dial);
  state.untouchedS = 0;
}

/**
 * Turns the dial.
 *
 * `amount` is in half-widths of a station, which is what makes it the same
 * gesture on every band: one and a half of them is a step that goes past
 * nobody. It was a share of the whole band, twice over, and from one end of
 * shortwave to the other there was a single press of a key.
 */
export function turnDial(state: RadioState, amount: number): void {
  const { parts, halfWidth } = state.bands[state.band];
  // How far along all of it that is, one part after the other.
  let far = amount * halfWidth;
  for (const { from, to } of parts) far += clamp(state.dial, from, to) - from;
  let dial = parts[parts.length - 1]!.to;
  for (const { from, to } of parts) {
    if (far < to - from) {
      dial = Math.max(from, from + far);
      break;
    }
    far -= to - from;
  }
  tuneTo(state, dial);
}

/** Another band, and the needle stays where it is: it is the same glass, and the same needle. */
export function setBand(state: RadioState, band: RadioBand): void {
  if (state.band === band) return;
  const place = placeOnDial(state.bands[state.band], state.dial);
  state.band = band;
  tuneTo(state, dialAt(state.bands[band], place));
  state.lockedStationId = null;
  state.lastSegmentIndex = -1;
}

/** Where a station actually sits, for a "seek" affordance or a test. */
export function stationDial(state: RadioState, stationId: string): number | null {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  return runtime ? runtime.spec.dial : null;
}

/** Tunes exactly onto a station, switching band if necessary. */
export function tuneToStation(state: RadioState, stationId: string): boolean {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  if (!runtime) return false;
  setBand(state, runtime.spec.band);
  state.band = runtime.spec.band;
  tuneTo(state, runtime.spec.dial);
  return true;
}

/* -------------------------------------------------------------------------- */
/* Readouts                                                                   */
/* -------------------------------------------------------------------------- */

export function drainRadioEvents(state: RadioState): RadioEvent[] {
  const events = state.events;
  state.events = [];
  return events;
}

/** What a station is playing right now, whether or not anyone is listening. */
export function currentSegment(state: RadioState, stationId: string): ProgrammeSegment | null {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  return runtime ? runtime.segment : null;
}

/** How far into the current segment a station is, in seconds. */
export function segmentProgress(state: RadioState, stationId: string): number {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  return runtime ? runtime.segmentElapsed : 0;
}

/** What it was playing so many seconds ago, and how far into that it was then: what somebody hears who is that far behind. */
export function segmentAgo(state: RadioState, stationId: string, seconds: number): { readonly segment: ProgrammeSegment; readonly into: number } | null {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  if (!runtime) return null;
  let { segment } = runtime;
  let into = runtime.segmentElapsed - seconds;
  while (into < 0 && segment.index > 0) {
    segment = programmeSegment(runtime.spec, runtime.seed, segment.index - 1, runtime.codes, runtime.night);
    into += segment.durationSeconds;
  }
  return { segment, into: Math.max(0, into) };
}

/**
 * The next few segments a station will play.
 *
 * Handed to the audio engine so it can pre-synthesise a bed rather than glitch
 * at a boundary. It is *not* a programme guide for the player: no UI in this
 * product tells anyone what is coming up.
 */
export function upcomingSegments(state: RadioState, stationId: string, count = 3): ProgrammeSegment[] {
  const runtime = state.stations.find((candidate) => candidate.spec.id === stationId);
  if (!runtime) return [];
  const segments: ProgrammeSegment[] = [];
  for (let i = 1; i <= count; i++) {
    segments.push(programmeSegment(runtime.spec, runtime.seed, runtime.segment.index + i, runtime.codes, runtime.night));
  }
  return segments;
}

/** A short line for subtitles. Describes sound, never instructs. Of a pause there is only whose it is. */
export function describeReception(state: RadioState): string {
  const readout = state.reception;
  if (!state.on) return '';
  if (readout.betweenStations) {
    return readout.hiss > 0.75 ? state.profile.betweenStations : 'Something almost coming through.';
  }
  return [readout.stationName, readout.segmentLabel].filter(Boolean).join(' — ');
}
