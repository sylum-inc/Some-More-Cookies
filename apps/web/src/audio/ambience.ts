/**
 * The air at a campsite: the wind, what it is in, and how quiet it is when there
 * is none.
 *
 *  - wind  : one broad band of noise, and a great deal more of it, and higher, the
 *            harder it blows. It is the same wind the flames are leaning in, so a
 *            gust is heard when it is seen
 *  - moves : what it goes through, which is most of what anybody hears of it.
 *            Needles, grass and heather are three sounds, and there are places with
 *            nothing in them for it to move
 *  - finds : wherever there is a note in anything, and it has to blow so hard first
 *  - front : the edge of a line of it on its way over, from where that is
 *  - room  : a very quiet low bed, which stops the night from sounding switched off
 *
 * There used to be a brook in here as well, and a cricket, and a loon, an owl or a
 * nightjar every forty seconds, and they were the same ones at every campsite. The
 * water is in `water.ts` now and whatever sings is in `insects.ts`, and nothing
 * calls out there but an animal that is there, or something that the campsite
 * itself says can be heard a long way off.
 *
 * All of it is configured by an `AmbienceProfile`, which is plain data, so that a
 * manifest can say what a campsite sounds like without any code.
 */

import { safeDisconnect, safeStop } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { SpaceType } from './impulse.js';
import type { LayerDeps } from './layer.js';
import { clamp, clamp01, lerp, smoothstep } from './math.js';
import { TUBE_HZ } from './rail.js';
import { SpatialEmitter } from './spatial.js';
import { noiseLoop, type NoiseLoop } from './synth.js';

/* -------------------------------------------------------------------------- */
/* What a campsite's is like                                                   */
/* -------------------------------------------------------------------------- */

/** Something for the wind to move. */
export interface Moved {
  /** About where it is, hertz, how narrow, and how much of it there is, 0..1. */
  readonly hz: number;
  readonly q: number;
  readonly much: number;
  /** An aspen never quite stops. This much of it, 0..1, with no wind at all. */
  readonly least?: number;
}

/** Somewhere for the wind to find a note. */
export interface Found {
  readonly hz: number;
  readonly q: number;
  readonly much: number;
  /** It has not found it at the first of these, metres a second, and has all of it by the second. */
  readonly between: readonly [from: number, full: number];
}

export interface WindCharacter {
  /** How much of it there is on a night with as much wind as there usually is here, 0..1. */
  level: number;
  /** And that is so many metres a second. */
  usualMs: number;
  /** How much it comes and goes besides, 0..1, and about how often, hertz. */
  gustiness: number;
  gustRateHz: number;
  /** Centre of the main band, and 0 = airy, 1 = narrow. */
  cutoffHz: number;
  bandwidth: number;
  moves: readonly Moved[];
  finds: readonly Found[];
}

export interface RoomToneCharacter {
  level: number;
  cutoffHz: number;
}

export interface ReverbCharacter {
  space: SpaceType;
  wet: number;
  /** How much of what is a long way off goes round the place before it gets here, next to what comes straight here. */
  afar: number;
}

export interface AmbienceProfile {
  id: string;
  wind: WindCharacter;
  roomTone: RoomToneCharacter;
  reverb: ReverbCharacter;
}

export const DEFAULT_AMBIENCE_PROFILE: Readonly<AmbienceProfile> = Object.freeze<AmbienceProfile>({
  id: 'default',
  wind: { level: 0.32, usualMs: 1.5, gustiness: 0.5, gustRateHz: 0.08, cutoffHz: 480, bandwidth: 0.35, moves: [{ hz: 2600, q: 0.6, much: 0.4 }], finds: [] },
  roomTone: { level: 0.05, cutoffHz: 260 },
  reverb: { space: 'openForest', wet: 0.35, afar: 1 },
});

export interface AmbienceProfileInput {
  id?: string;
  wind?: Partial<WindCharacter>;
  roomTone?: Partial<RoomToneCharacter>;
  reverb?: Partial<ReverbCharacter>;
}

/**
 * Merge a manifest fragment over a base profile and clamp everything into a
 * safe range. This is the only supported way to build a profile — a manifest
 * cannot produce a painful mix by writing `level: 40`.
 */
export function resolveAmbienceProfile(
  input: AmbienceProfileInput = {},
  base: AmbienceProfile = DEFAULT_AMBIENCE_PROFILE,
): AmbienceProfile {
  const wind = { ...base.wind, ...input.wind };
  const roomTone = { ...base.roomTone, ...input.roomTone };
  const reverb = { ...base.reverb, ...input.reverb };
  const safely = <T extends Moved | Found>(it: T): T => ({ ...it, hz: safeFrequency(it.hz), q: clamp(it.q, 0.1, 40), much: clamp01(it.much) });

  return {
    id: input.id ?? base.id,
    wind: {
      level: clamp01(wind.level),
      usualMs: clamp(wind.usualMs, 0.2, 12),
      gustiness: clamp01(wind.gustiness),
      gustRateHz: clamp(wind.gustRateHz, 0.005, 2),
      cutoffHz: safeFrequency(wind.cutoffHz),
      bandwidth: clamp01(wind.bandwidth),
      moves: wind.moves.map(safely),
      finds: wind.finds.map(safely),
    },
    roomTone: { level: clamp01(roomTone.level), cutoffHz: safeFrequency(roomTone.cutoffHz) },
    reverb: { space: reverb.space, wet: clamp01(reverb.wet), afar: clamp01(reverb.afar) },
  };
}

/**
 * A campsite's own soundscape, as the catalogue describes it.
 *
 * Structural rather than an import of `@somemore/content`, so the audio layer
 * keeps knowing nothing about the content package.
 */
export interface CampsiteAmbienceSpec {
  readonly wind: {
    readonly character: string;
    readonly baseLevel: number;
    readonly gustiness: number;
    /** What the wind is moving *through* — needles, grass, tin, nothing. */
    readonly material: string;
    /** How much of it there usually is, metres a second. */
    readonly usualMs?: number;
  };
  /** How much of what there is to hear is water, 0..1. */
  readonly waterPresence: number;
  readonly reverb: string;
  /** What comes back whole, and the landmark it comes back off. */
  readonly echoes?: readonly { readonly afterS: number; readonly level: number; readonly darker: number; readonly changed?: number; readonly off?: string }[];
  /** Approximate dBFS of the quiet floor. Silence is used deliberately (§2.3). */
  readonly nightFloorDb: number;
  /** What there is to walk about on. */
  readonly ground?: string;
  /** Which one of its kind this campsite is. Some of what is heard is where the picture has it, and the picture goes by this. */
  readonly campsiteSeed?: string;
}

/** How each wind character behaves, beyond its level and its gustiness. */
const WIND_CHARACTER: Record<string, { gustRateHz: number; cutoffHz: number; bandwidth: number }> = {
  still: { gustRateHz: 0.02, cutoffHz: 300, bandwidth: 0.2 },
  breathing: { gustRateHz: 0.05, cutoffHz: 420, bandwidth: 0.3 },
  steady: { gustRateHz: 0.03, cutoffHz: 520, bandwidth: 0.42 },
  gusting: { gustRateHz: 0.16, cutoffHz: 620, bandwidth: 0.5 },
  onshore: { gustRateHz: 0.07, cutoffHz: 340, bandwidth: 0.55 },
  channelled: { gustRateHz: 0.1, cutoffHz: 760, bandwidth: 0.3 },
  katabatic: { gustRateHz: 0.04, cutoffHz: 260, bandwidth: 0.6 },
  buffeting: { gustRateHz: 0.26, cutoffHz: 700, bandwidth: 0.58 },
};

/** Words for whatever is in the way of it, and what that does. Nothing, for what does nothing. */
const IN_THE_WAY: readonly (readonly [words: RegExp, moves: Moved | null])[] = [
  [/needle|\bpine|\bfir\b|spruce|conifer/, { hz: 2300, q: 0.5, much: 0.72 }],
  // Sixty metres up, it has lost the top of it by the time it is down here.
  [/canopy|crown/, { hz: 1250, q: 0.5, much: 0.62 }],
  [/leaf|leaves|aspen|birch|willow|cottonwood/, { hz: 4300, q: 0.6, much: 0.55, least: 0.1 }],
  [/grass|sedge|reed/, { hz: 3000, q: 0.4, much: 0.95 }],
  [/heather|brush|bracken|scrub/, { hz: 5200, q: 0.8, much: 0.3 }],
  [/grit|sand/, { hz: 6800, q: 1.1, much: 0.3 }],
  [/moss/, { hz: 900, q: 0.5, much: 0.14 }],
  [/tarp|canvas|\btin\b|metal/, { hz: 1700, q: 0.7, much: 0.2 }],
  [/rock|stone|snow|\bice\b|nothing/, null],
];
/** What a thing with no word for it does. */
const SOMETHING: Moved = { hz: 2600, q: 0.6, much: 0.3 };
/** Whatever is said of it after the first thing is there as well, and is not most of it. */
const AS_WELL = 0.4;

/** And what has a note in it. */
const WITH_A_NOTE: readonly (readonly [words: RegExp, finds: readonly Found[]])[] = [
  [/hollow|\blog\b/, [{ hz: 176, q: 7, much: 0.6, between: [1.1, 6] }]],
  [/\blip\b|\bwash\b/, [{ hz: 236, q: 3, much: 0.3, between: [0.8, 5] }]],
  [/wall/, [{ hz: 1480, q: 15, much: 0.24, between: [1.8, 8] }]],
  // A tube with one end open has every other one of what a string has, and that is what makes it hollow.
  [/lattice|gantry/, [{ hz: TUBE_HZ, q: 22, much: 1, between: [0.3, 3] }, { hz: 3 * TUBE_HZ, q: 26, much: 0.45, between: [0.7, 4] }]],
];

/**
 * What the wind has to do with here, out of the sentence somebody wrote about it.
 *
 * The manifests describe the material in prose — "pine needles, thirty feet up",
 * "heather, cotton grass and the top course of a drystone wall", "nothing — there
 * is nothing for wind to move" — because it is written for a person. Whatever
 * comes first in it is what it is mostly in, which is how anybody would put it.
 */
export function inTheWind(material: string): Pick<WindCharacter, 'moves' | 'finds'> {
  const text = material.toLowerCase();
  const there = IN_THE_WAY.map(([words, moves]) => ({ moves, at: text.search(words) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at);
  const finds = WITH_A_NOTE.flatMap(([words, notes]) => (words.test(text) ? notes : []));
  if (there.length === 0) return { moves: [SOMETHING], finds };
  return { moves: there.flatMap(({ moves }, i) => (moves ? [{ ...moves, much: moves.much * (i === 0 ? 1 : AS_WELL) }] : [])), finds };
}

/** How much of it there is, per space. A snowfield eats sound; a canyon hands it back. */
const RINGS: Record<string, Omit<ReverbCharacter, 'space'>> = {
  openForest: { wet: 0.35, afar: 1 },
  clearing: { wet: 0.3, afar: 1 },
  canyon: { wet: 0.52, afar: 0.7 },
  snowfield: { wet: 0.18, afar: 1 },
  // As if it were indoors, and it is not: not quite half of what there is in the hut (`IN_A` in `engine.ts`).
  indoorSmall: { wet: 0.2, afar: 0.25 },
};

function isSpaceType(value: string): value is SpaceType {
  return value in RINGS;
}

/**
 * Turns a campsite's written soundscape into a mix.
 *
 * Every environment in the catalogue has had one of these since the content
 * was authored, and the audio bridge used a single hardcoded preset for all of
 * them, so twelve campsites written to sound completely different from one
 * another sounded like one campsite.
 */
export function ambienceFromCampsite(id: string, { wind, reverb, nightFloorDb }: CampsiteAmbienceSpec): AmbienceProfile {
  const character = WIND_CHARACTER[wind.character] ?? WIND_CHARACTER['breathing']!;
  // dBFS to a linear room-tone level, floored so "silent" is still a floor
  // and not an absence — §2.3 uses silence deliberately, which means it has
  // to be a chosen quietness rather than nothing at all.
  const floor = clamp(Math.pow(10, clamp(nightFloorDb, -80, -20) / 20) * 2.2, 0.004, 0.12);

  return resolveAmbienceProfile({
    id,
    wind: {
      level: wind.baseLevel,
      gustiness: wind.gustiness,
      ...(wind.usualMs === undefined ? {} : { usualMs: wind.usualMs }),
      ...character,
      ...inTheWind(wind.material),
    },
    roomTone: { level: floor },
    ...(isSpaceType(reverb) ? { reverb: { space: reverb, ...RINGS[reverb]! } } : {}),
  });
}

/* -------------------------------------------------------------------------- */
/* How much of it there is                                                     */
/* -------------------------------------------------------------------------- */

/**
 * How much there is to hear of so much wind, in what there usually is here.
 *
 * Next to none of it when it has dropped, twice as much in a gust and more than
 * three times as much in a gale, and never more than five, however hard it blows.
 */
export function windLevel({ wind: { level, usualMs } }: AmbienceProfile, windMs: number): number {
  const much = (Math.max(0, windMs) / usualMs) ** 1.7;
  return (level * much * 5) / (much + 4);
}

/** Wind band centre in Hz. The harder it blows the higher it is. */
export function windCutoff({ wind: { cutoffHz, usualMs } }: AmbienceProfile, windMs: number): number {
  return safeFrequency(cutoffHz * lerp(0.7, 1.9, clamp01(windMs / (usualMs * 5))));
}

/** The edge of a line of wind, seen from where somebody is listening. */
export interface Front {
  /** The way it is coming from, radians, and how far off it still is, metres. Less than nothing is past them. */
  readonly from: number;
  readonly awayM: number;
  readonly x: number;
  readonly z: number;
}

/** It is heard from no further off than this: five seconds of it, and then it is there. And once it is past, as far as that. */
const HEARD_FROM_M = 45;
const GONE_BY_M = 32;

/** 0..1, how much there is to hear of the edge of it by itself. What comes behind the edge is only wind. */
export const frontLevel = (awayM: number): number =>
  awayM >= 0 ? 1 - smoothstep(2, HEARD_FROM_M, awayM) : 1 - smoothstep(0, GONE_BY_M, -awayM);

/* -------------------------------------------------------------------------- */
/* The sound of it                                                             */
/* -------------------------------------------------------------------------- */

/** How loud each part of it is, as it comes out of the noise it is made from. */
const LOUD = { wind: 0.36, moves: 0.115, finds: 1.3, front: 0.3, room: 1 } as const;

/** Somewhere a number is turned to, and only when it has moved by enough for anybody to hear. */
class Turned {
  private was = Number.NaN;

  constructor(
    private readonly param: AudioParam,
    private readonly overS: number,
  ) {}

  to(value: number, now: number): void {
    if (Math.abs(value - this.was) <= 0.02 * Math.abs(this.was)) return;
    this.was = value;
    this.param.setTargetAtTime(value, now, this.overS);
  }
}

interface Part {
  readonly loop: NoiseLoop;
  readonly level: Turned;
}

/** All of it that is only there while it is going. */
interface Going {
  readonly wind: Part;
  readonly band: Turned;
  readonly room: Part;
  readonly moves: readonly Part[];
  readonly finds: readonly Part[];
  readonly wavers: readonly OscillatorNode[];
  readonly depths: readonly GainNode[];
}

export class NightAmbience {
  /** Up and down with the gusts, and then held if it is held, and then all of it. */
  private readonly gusts: GainNode;
  private readonly held: GainNode;
  private readonly output: GainNode;
  private readonly over: SpatialEmitter;
  private going: Going | null = null;
  private front: { readonly rush: Part; readonly hiss: Part } | null = null;
  private windMs: number;
  private disposed = false;

  constructor(
    private readonly deps: LayerDeps,
    private profileValue: AmbienceProfile = DEFAULT_AMBIENCE_PROFILE,
  ) {
    const { ctx, destination } = deps;
    [this.gusts, this.held, this.output] = [ctx.createGain(), ctx.createGain(), ctx.createGain()];
    this.output.gain.value = 0;
    this.gusts.connect(this.held).connect(this.output).connect(destination);
    // As wide as the flats are. It is told from how much of it there is how near it has got.
    this.over = new SpatialEmitter(ctx, this.held, { panningModel: 'equalpower', refDistance: 1000, maxDistance: 1001, rolloffFactor: 0 });
    this.windMs = profileValue.wind.usualMs;
  }

  get profile(): Readonly<AmbienceProfile> {
    return this.profileValue;
  }

  get running(): boolean {
    return this.going !== null;
  }

  start(): void {
    if (this.going || this.disposed) return;
    const { ctx, rng } = this.deps;
    const { wind, roomTone } = this.profileValue;
    const now = ctx.currentTime;
    const main = this.part('pink', 'bandpass', wind.cutoffHz, lerp(0.35, 2, wind.bandwidth), this.gusts);
    const band = main.loop.filters[0]!.frequency;
    // It never blows quite the same for two moments together, and there is no time to it.
    const depths: GainNode[] = [];
    const wavers = ([[1, 0.34], [2.73, 0.2], [7.1, 0.08]] as const).map(([times, depth]) => {
      const waver = ctx.createOscillator();
      waver.frequency.value = wind.gustRateHz * times * rng.range(0.9, 1.12);
      const [much, higher] = [ctx.createGain(), ctx.createGain()];
      much.gain.value = depth * wind.gustiness;
      higher.gain.value = depth * wind.gustiness * wind.cutoffHz;
      waver.connect(much).connect(this.gusts.gain);
      waver.connect(higher).connect(band);
      waver.start(now);
      depths.push(much, higher);
      return waver;
    });
    this.going = {
      wind: main,
      band: new Turned(band, 0.5),
      room: this.part('brown', 'lowpass', roomTone.cutoffHz, 0.7, this.held),
      moves: wind.moves.map(({ hz, q }) => this.part('white', 'bandpass', hz, q, this.gusts)),
      // It takes a moment to find one, and as long to lose it.
      finds: wind.finds.map(({ hz, q }) => this.part('pink', 'bandpass', hz, q, this.gusts, 0.9)),
      wavers,
      depths,
    };
    this.going.room.level.to(roomTone.level * LOUD.room, now);
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setTargetAtTime(1, now, 0.3);
    this.setWind(this.windMs, null);
  }

  stop(fadeSeconds = 1): void {
    if (!this.going) return;
    const { currentTime } = this.deps.ctx;
    const over = Math.max(fadeSeconds, 0.01);
    this.output.gain.setTargetAtTime(0, currentTime, over / 4);
    this.takeAway(currentTime + over);
  }

  /** Another campsite. */
  setProfile(profile: AmbienceProfile): void {
    const { running } = this;
    if (running) this.takeAway(this.deps.ctx.currentTime);
    this.profileValue = profile;
    this.windMs = profile.wind.usualMs;
    if (running) this.start();
  }

  /** How hard it is blowing where they are, metres a second, and the edge of anything harder on its way. Every step. */
  setWind(windMs: number, front: Front | null): void {
    this.windMs = windMs;
    const { going } = this;
    if (!going) return;
    const now = this.deps.ctx.currentTime;
    const { wind } = this.profileValue;
    const level = windLevel(this.profileValue, windMs);
    going.wind.level.to(level * LOUD.wind, now);
    going.band.to(windCutoff(this.profileValue, windMs), now);
    going.moves.forEach((part, i) => {
      const { much, least = 0 } = wind.moves[i]!;
      part.level.to(much * Math.max(level, least) * LOUD.moves, now);
    });
    going.finds.forEach((part, i) => {
      const { much, between } = wind.finds[i]!;
      part.level.to(much * smoothstep(...between, windMs) * LOUD.finds, now);
    });
    this.comesOver(front, now);
  }

  /** Not a sound out of any of it, for that long. */
  hold(forS: number): void {
    const { gain } = this.held;
    const now = this.deps.ctx.currentTime;
    gain.setTargetAtTime(0, now, 0.03);
    gain.setTargetAtTime(1, now + forS, 0.12);
  }

  /** The edge of a line of it: a rush with somewhere to be, that goes straight over the top of them. */
  private comesOver(front: Front | null, now: number): void {
    const much = front ? frontLevel(front.awayM) : 0;
    if (!front || much <= 0) {
      this.frontGone(now);
      return;
    }
    const { from, awayM, x, z } = front;
    // Never right on top of them, or it would be in one ear and then in the other.
    const off = Math.sign(awayM || 1) * Math.max(6, Math.abs(awayM));
    this.over.setPosition(x + Math.cos(from) * off, 1.5, z + Math.sin(from) * off, this.front ? 0.12 : 0.001);
    this.front ??= {
      rush: this.part('pink', 'bandpass', 460, 0.5, this.over.input, 0.16),
      hiss: this.part('white', 'bandpass', 2500, 0.5, this.over.input, 0.16),
    };
    this.front.rush.level.to(much ** 1.6 * LOUD.front, now);
    // There is no top to it until it is close.
    this.front.hiss.level.to(much ** 3 * LOUD.front * 0.16, now);
  }

  private frontGone(now: number): void {
    const { front } = this;
    if (!front) return;
    this.front = null;
    for (const { loop, level } of [front.rush, front.hiss]) {
      level.to(0, now);
      this.finish(loop, now + 0.8);
    }
  }

  private part(kind: 'pink' | 'white' | 'brown', type: BiquadFilterType, hz: number, q: number, to: AudioNode, overS = 0.35): Part {
    const loop = noiseLoop(this.deps, to, kind, [[type, hz, q]]);
    return { loop, level: new Turned(loop.gain.gain, overS) };
  }

  private finish({ source, filters, gain }: NoiseLoop, at: number): void {
    source.onended = () => {
      for (const node of [source, ...filters, gain]) safeDisconnect(node);
    };
    safeStop(source, at);
  }

  private takeAway(at: number): void {
    const { going } = this;
    if (!going) return;
    this.going = null;
    for (const { loop } of [going.wind, going.room, ...going.moves, ...going.finds]) this.finish(loop, at);
    for (const waver of going.wavers) safeStop(waver, at);
    for (const node of [...going.wavers, ...going.depths]) safeDisconnect(node);
    this.frontGone(this.deps.ctx.currentTime);
  }

  dispose(): void {
    if (this.disposed) return;
    this.takeAway(this.deps.ctx.currentTime);
    this.disposed = true;
    this.over.dispose();
    for (const node of [this.gusts, this.held, this.output]) safeDisconnect(node);
  }
}
