/**
 * Wildlife.
 *
 * The point of the wildlife system is an animal you can hear behind you and
 * cannot see (spec §7), so this layer is spatial first and pretty second.
 * Everything it makes goes through a `SpatialEmitter`, and the two loudest
 * things a player will notice — something moving in the undergrowth, and a call
 * from a direction they were not looking — are both placed in 3D.
 *
 * What each of them says is written down in `creatures.ts`, out of its own
 * campsite's file. What it sounds like going about is what it is going about on:
 * claws on bark, a hoof on ballast, a wing, or whatever the ground is here. An
 * owl makes no sound at all, and neither does anything under water.
 *
 * The `watched` correlate deserves its own note. Spec §2.2 forbids anything
 * that stalks or threatens, and §2.1 forbids generic horror outright, so being
 * watched is *not* a stinger. It is a low, quiet, slowly-rising presence at the
 * watcher's bearing — below a hundredth of full scale, four seconds of fade in
 * and out, no transient anywhere in it — with one small rustle roughly every
 * twenty seconds. If a player never notices it, that is a success.
 */

import { say, type Said } from './calls.js';
import { creatureOf, type Creature, type Speech } from './creatures.js';
import { safeFrequency } from './envelopes.js';
import { footstepSpec, type FootstepMaterial } from './foley.js';
import { clamp, clamp01, lerp, mapExp } from './math.js';
import { safeDisconnect, safeStop } from './context.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import { createRng, hashSeed } from './rng.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth } from './synth.js';
import { LookaheadWindow, PoissonScheduler } from './voices.js';

/* -------------------------------------------------------------------------- */
/* Simulation-shaped input                                                     */
/* -------------------------------------------------------------------------- */

/** Structurally identical to `AnimalPhase` in `@somemore/sim`. */
export type WildlifeAudioPhase =
  | 'absent'
  | 'approaching'
  | 'watching'
  | 'investigating'
  | 'startled'
  | 'fleeing'
  | 'gone';

/** What an animal is on. `nothing` is for one that nobody would hear on anything. */
export type GoesOn = FootstepMaterial | 'bark' | 'wings' | 'swimming' | 'nothing';

/** Where something is, and how far from whoever is listening. */
export interface Whereabouts {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly distanceM: number;
}

/** One animal, as the bridge describes it to the audio engine each frame. */
export interface WildlifeAnimalAudio extends Whereabouts {
  /** The individual's id: what makes a resident subtly recognisable. */
  readonly id: string;
  readonly speciesId: string;
  /** 0 = walks up to you, 1 = you will only ever hear it. */
  readonly shyness: number;
  /** 0 = ignores the camp, 1 = investigates everything. */
  readonly curiosity: number;
  readonly phase: WildlifeAudioPhase;
  readonly alarm: number;
  /** 0..1 how taken with the camp it currently is. Scales how much it says. */
  readonly interest: number;
  readonly on: GoesOn;
  /** On its way somewhere, and not only shifting its feet. */
  readonly moving: boolean;
}

/* -------------------------------------------------------------------------- */
/* Voices (pure)                                                               */
/* -------------------------------------------------------------------------- */

/**
 * How far one of them is off what the rest of its kind sound like.
 *
 * Deliberately small. Recognising the fox is worth having (§7); mistaking it
 * for a different animal is not, so nothing here moves the pitch by more than
 * a semitone or the length by more than a tenth.
 */
export function offTheRest(individualId: string): { readonly pitch: number; readonly slow: number } {
  const rng = createRng(hashSeed(`individual:${individualId}`));
  return { pitch: 1 + rng.range(-0.045, 0.045), slow: rng.range(0.94, 1.07) };
}

/** How long it says nothing for after it has said something, seconds, whatever else happens. */
const DRAWS_BREATH_S = 3.5;
/** And how long an answer is in coming. */
const ANSWERED_AFTER_S = 1.3;
/** One time in so many, the other thing. */
const OR_THIS = 0.2;

/* -------------------------------------------------------------------------- */
/* Movement (pure)                                                             */
/* -------------------------------------------------------------------------- */

/**
 * How often an animal in a given phase disturbs the undergrowth, in events per
 * second, before shyness is taken into account.
 *
 * A watching animal is nearly silent and that is the point: stillness is the
 * mechanic, and an animal that has settled to watch has to reward listening
 * rather than announce itself.
 */
export const PHASE_MOVEMENT_RATE: Readonly<Record<WildlifeAudioPhase, number>> = Object.freeze({
  absent: 0,
  approaching: 1.5,
  watching: 0.12,
  investigating: 0.85,
  startled: 2.4,
  fleeing: 3.2,
  gone: 0,
});

/** Beyond this there is nothing to hear over the fire. */
export const WILDLIFE_AUDIBLE_METRES = 26;

/**
 * How often an animal in a given phase says something, in calls per second.
 *
 * The simulation does not emit "call" events — it has no reason to — so the
 * audio layer decides when an animal is heard from, at a rate slow enough that
 * a call is always a small event. A settled animal watching the camp is the
 * likeliest to speak, which is the behaviour stillness is supposed to buy.
 */
export const PHASE_CALL_RATE: Readonly<Record<WildlifeAudioPhase, number>> = Object.freeze({
  absent: 0,
  approaching: 0.04,
  watching: 0.06,
  investigating: 0.035,
  startled: 0.06,
  fleeing: 0,
  gone: 0,
});

/** Call rate for one animal. Curious animals have more to say, and some of them say nothing. */
export function callRate({ speciesId, phase, curiosity, distanceM }: Pick<WildlifeAnimalAudio, 'speciesId' | 'phase' | 'curiosity' | 'distanceM'>): number {
  const { says, often = 1 } = creatureOf(speciesId);
  const base = PHASE_CALL_RATE[phase] ?? 0;
  if (!says || base <= 0) return 0;
  if (!(distanceM < WILDLIFE_AUDIBLE_METRES * 1.6)) return 0;
  return base * often * lerp(0.6, 1.4, clamp01(curiosity));
}

/** How far off a mouse is heard going about, and how far something the size of a horse. */
const heardWithin = (heavy: number, on: GoesOn): number => Math.min(WILDLIFE_AUDIBLE_METRES, (6 + 22 * Math.sqrt(clamp01(heavy))) * (on === 'wings' ? 0.6 : 1));

/** Whether it makes any noise at all, going about on that. */
const makesNoise = ({ hushed, heavy }: Creature, on: GoesOn): boolean => heavy > 0 && on !== 'nothing' && !(hushed && on === 'wings');

/** How often one of them is heard to move: what it is, what it is doing, what on, and how far off. */
export function movementRate({ speciesId, phase, shyness, distanceM, on, moving }: Pick<WildlifeAnimalAudio, 'speciesId' | 'phase' | 'shyness' | 'distanceM' | 'on' | 'moving'>): number {
  const creature = creatureOf(speciesId);
  if (!makesNoise(creature, on) || !(distanceM < heardWithin(creature.heavy, on))) return 0;
  // On its way from one place to another it is as loud as it was coming here, whatever it is watching.
  const base = PHASE_MOVEMENT_RATE[moving && phase === 'watching' ? 'approaching' : phase] ?? 0;
  if (base <= 0) return 0;
  // Something that is standing on it does no more than shift its feet, and in the water or the air there are no feet.
  if (!moving && (on === 'wings' || on === 'swimming')) return 0;
  // Shy animals place their feet carefully. They are also the ones worth hearing.
  return (moving || phase === 'investigating' ? base : Math.min(base, PHASE_MOVEMENT_RATE.watching)) * lerp(1, 0.45, clamp01(shyness)) * (on === 'swimming' ? 0.3 : 1);
}

/**
 * Air and undergrowth eat the top off a sound over distance. This is the only
 * distance treatment the kit applies itself; level is left to the panner, so
 * the two never fight.
 */
export function distanceCutoffHz(distanceM: number, brightHz: number): number {
  const d = clamp(distanceM, 0, WILDLIFE_AUDIBLE_METRES);
  return safeFrequency(mapExp(1 - d / WILDLIFE_AUDIBLE_METRES, brightHz * 0.22, brightHz));
}

/* -------------------------------------------------------------------------- */
/* Kit                                                                         */
/* -------------------------------------------------------------------------- */

export interface WildlifeKitOptions {
  /** Positioned voices. Sounds are short, so a handful covers a campsite. */
  emitters: number;
  panningModel: SpatialQuality;
  lookaheadSeconds: number;
  /** Peak level of the watched presence. Deliberately tiny. */
  watchedLevel: number;
  /** Seconds the watched presence takes to arrive, and to leave. */
  watchedFadeSeconds: number;
}

export const DEFAULT_WILDLIFE_OPTIONS: Readonly<WildlifeKitOptions> = Object.freeze({
  emitters: 6,
  panningModel: 'auto',
  lookaheadSeconds: 0.4,
  watchedLevel: 0.014,
  watchedFadeSeconds: 4,
});

/** Where there are twigs. */
const UNDER_TREES: ReadonlySet<GoesOn> = new Set<GoesOn>(['pineNeedles', 'moss']);

interface VoiceSlot {
  emitter: SpatialEmitter;
  synth: Synth;
  busyUntil: number;
  /** Who is saying something through it, and what that can be cut off with. */
  whose: string;
  voice: GainNode | null;
}

/**
 * Somebody listening hears a good deal more of a small noise in the dark than
 * there is of it. This is an animal behind them, and it is worth hearing.
 */
const CARRIES = 2.1;

/** An emitter's own level is one within this many metres of it. */
const AS_LOUD_WITHIN_M = 1.2;

interface TrackedAnimal extends Mutable<WildlifeAnimalAudio> {
  /** Times a second it is heard to move, and to say something. */
  rate: number;
  voiceRate: number;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class WildlifeKit implements PumpableLayer {
  private readonly options: WildlifeKitOptions;
  private readonly output: GainNode;
  private readonly slots: VoiceSlot[] = [];
  /** Until when each of them has nothing more to say, and who has said the one thing they had to. */
  private readonly quietUntil = new Map<string, number>();
  private readonly saidIt = new Set<string>();
  /** Whoever is listening. */
  private ear = { x: 0, y: 0, z: 0 };

  private readonly animals: TrackedAnimal[] = [];
  private animalCount = 0;

  private readonly movementScheduler: PoissonScheduler;
  private readonly callScheduler: PoissonScheduler;
  private readonly watchScheduler: PoissonScheduler;
  private readonly window: LookaheadWindow;
  private readonly eventTimes = new Float64Array(12);

  private readonly watchedEmitter: SpatialEmitter | null;
  private readonly watchedGain: GainNode;
  private readonly watchedFilter: BiquadFilterNode;
  private readonly watchedSource: AudioBufferSourceNode;
  private watchedValue = false;
  private started = false;
  private disposed = false;
  private callsPlayed = 0;

  constructor(
    private readonly deps: LayerDeps,
    options: Partial<WildlifeKitOptions> = {},
  ) {
    this.options = { ...DEFAULT_WILDLIFE_OPTIONS, ...options };
    const ctx = deps.ctx;

    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(deps.destination);

    for (let i = 0; i < Math.max(1, this.options.emitters); i += 1) {
      const emitter = new SpatialEmitter(
        ctx,
        this.output,
        { panningModel: this.options.panningModel, refDistance: AS_LOUD_WITHIN_M, maxDistance: 48, rolloffFactor: 1 },
        i,
      );
      this.slots.push({ emitter, synth: new Synth(deps, emitter.input), busyUntil: 0, whose: '', voice: null });
    }

    // The watched presence: a low bed, its own emitter, nothing else.
    this.watchedEmitter = new SpatialEmitter(
      ctx,
      this.output,
      { panningModel: this.options.panningModel, refDistance: 3, maxDistance: 60, rolloffFactor: 0.6 },
      this.slots.length,
    );
    this.watchedFilter = ctx.createBiquadFilter();
    this.watchedFilter.type = 'lowpass';
    this.watchedFilter.frequency.value = 220;
    this.watchedFilter.Q.value = 0.6;
    this.watchedGain = ctx.createGain();
    this.watchedGain.gain.value = 0;
    this.watchedFilter.connect(this.watchedGain);
    this.watchedGain.connect(this.watchedEmitter.input);
    this.watchedSource = ctx.createBufferSource();
    this.watchedSource.buffer = deps.bank.loop('brown');
    this.watchedSource.loop = true;
    this.watchedSource.loopEnd = deps.bank.loopEnd('brown');
    this.watchedSource.playbackRate.value = 0.7;
    this.watchedSource.connect(this.watchedFilter);

    this.movementScheduler = new PoissonScheduler(deps.rng);
    this.callScheduler = new PoissonScheduler(deps.rng);
    this.watchScheduler = new PoissonScheduler(deps.rng);
    this.window = new LookaheadWindow(this.options.lookaheadSeconds);
  }

  get watched(): boolean {
    return this.watchedValue;
  }

  get callsScheduled(): number {
    return this.callsPlayed;
  }

  get tracked(): number {
    return this.animalCount;
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.deps.ctx.currentTime;
    this.watchedSource.start(now, this.deps.rng.range(0, 1));
    this.window.reset(now);
  }

  /** One that nobody is using now, whenever it is wanted for: it is moved there at once. */
  private slotFor(): VoiceSlot {
    const now = this.deps.ctx.currentTime;
    let oldest: VoiceSlot | null = null;
    for (const slot of this.slots) {
      if (slot.busyUntil <= now) {
        slot.whose = '';
        slot.voice = null;
        return slot;
      }
      if (!oldest || slot.busyUntil < oldest.busyUntil) oldest = slot;
    }
    return oldest ?? (this.slots[0] as VoiceSlot);
  }

  private place(slot: VoiceSlot, x: number, y: number, z: number): void {
    // Placement is effectively instant: the emitter is silent between sounds,
    // so there is nothing for a fast move to zip.
    slot.emitter.setPosition(x, y, z, 0.001);
  }

  /**
   * Hot path. Rewrites the tracked animal list in place.
   *
   * Nothing is allocated once the list has been this long before, which matters
   * because this runs at simulation rate. `hush` is how far, 0..1, they have
   * all stopped to listen to something else. `ear` is where somebody is
   * listening from.
   */
  setAnimals(animals: readonly WildlifeAnimalAudio[], hush = 0, ear?: { readonly x: number; readonly y: number; readonly z: number }): void {
    if (this.disposed) return;
    if (ear) this.ear = { x: ear.x, y: ear.y, z: ear.z };
    this.animalCount = 0;
    let movement = 0;
    let voices = 0;
    for (let i = 0; i < animals.length; i += 1) {
      const animal = animals[i];
      if (!animal) continue;
      const rate = movementRate(animal);
      // An animal that is taken with the camp has more to say about it.
      const voice = callRate(animal) * lerp(0.7, 1.35, clamp01(animal.interest)) * (1 - clamp01(hush));
      const tracked = (this.animals[this.animalCount] ??= { ...animal, rate, voiceRate: voice });
      Object.assign(tracked, animal);
      tracked.rate = rate;
      tracked.voiceRate = voice;
      this.animalCount += 1;
      movement += rate;
      voices += voice;
    }
    const now = this.deps.ctx.currentTime;
    this.movementScheduler.setRate(movement, now);
    this.callScheduler.setRate(voices, now);
    // What is singing on the wing is wherever it has got to.
    for (const slot of this.slots) {
      if (!slot.whose || slot.busyUntil < now) continue;
      const singer = this.animals.find(({ id }, i) => i < this.animalCount && id === slot.whose);
      if (singer?.moving) slot.emitter.setPosition(singer.x, singer.y, singer.z, 0.08);
    }
  }

  /**
   * Something shy is watching from the dark.
   *
   * Cozy and slightly eerie, never threatening (spec §2.2). The level is capped
   * at a hundredth of full scale, the fade is measured in seconds, and there is
   * no transient anywhere in it — this cue can only ever be noticed, never
   * inflicted.
   */
  setWatched(watched: boolean, x = 0, y = 0, z = -4): void {
    if (this.disposed) return;
    const now = this.deps.ctx.currentTime;
    if (watched) this.watchedEmitter?.setPosition(x, y, z, 0.4);
    if (this.watchedValue === watched) return;
    this.watchedValue = watched;
    const fade = Math.max(this.options.watchedFadeSeconds, 0.5) / 3;
    // An exact zero, not a floor: a campsite with nothing watching is silent,
    // and silence is information too.
    this.watchedGain.gain.setTargetAtTime(watched ? Math.max(this.options.watchedLevel, 0) : 0, now, fade);
    // One small shift in the leaves every twenty seconds or so. Not a rhythm,
    // not a warning, and easy to put down to the wind.
    this.watchScheduler.setRate(watched ? 1 / 18 : 0, now);
  }

  /* ------------------------------------------------------------ one-shots */

  /**
   * It says what it says, from wherever it is, and this is when that is over.
   *
   * Nothing for one that has nothing to say, or has said it. A worried one says
   * what it says to being worried, if it has anything for that, and otherwise the
   * same thing a little higher and a little faster. `about` is what it has to say
   * about something in particular.
   */
  call(animal: Pick<WildlifeAnimalAudio, 'id' | 'speciesId' | 'x' | 'y' | 'z' | 'distanceM' | 'alarm'>, when?: number, about?: Speech): number {
    const creature = creatureOf(animal.speciesId);
    const worried = clamp01(animal.alarm);
    const { says, or, alarm = says } = creature;
    const speech = about ?? (worried > 0.6 ? alarm : or && this.deps.rng.bool(OR_THIS) ? or : says);
    if (this.disposed || !speech) return 0;
    const from = Math.max(when ?? 0, this.deps.ctx.currentTime);
    if (creature.once) {
      if (this.saidIt.has(animal.id)) return 0;
      this.saidIt.add(animal.id);
    }
    const { pitch, slow } = offTheRest(animal.id);
    const lift = speech === says ? worried : 0;
    let end = this.speak(animal, creature, speech, from, pitch * lerp(1, 1.05, lift), slow * lerp(1, 0.86, lift), 1, animal.id);
    if (creature.answers && speech === says) {
      // From behind whoever is listening, if this is in front of them, and as far off again.
      const over = (at: number, ear: number): number => ear + (ear - at) * 1.35;
      const { ear } = this;
      const other = { x: over(animal.x, ear.x), y: animal.y, z: over(animal.z, ear.z), distanceM: animal.distanceM * 1.35 };
      end = this.speak(other, creature, speech, end + ANSWERED_AFTER_S, pitch * 0.89, slow * 1.04, 0.85, '');
    }
    this.quietUntil.set(animal.id, end + DRAWS_BREATH_S);
    this.callsPlayed += 1;
    return end;
  }

  private speak(at: Whereabouts, { loud, nearM }: Creature, speech: Speech & { readonly said: Said }, from: number, pitch: number, slow: number, much: number, whose: string): number {
    const { ctx } = this.deps;
    const slot = this.slotFor();
    this.place(slot, at.x, at.y, at.z);
    // The air has the top off it, and as near as it is ever heard is as loud as it ever is.
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = distanceCutoffHz(at.distanceM, 15000);
    air.Q.value = 0.3;
    const voice = ctx.createGain();
    voice.gain.value = (much * Math.min(nearM, Math.max(AS_LOUD_WITHIN_M, at.distanceM))) / AS_LOUD_WITHIN_M;
    air.connect(voice);
    voice.connect(slot.emitter.input);
    const nodes: AudioNode[] = [air, voice];
    // "The mesa answers it."
    if (this.deps.carries) {
      const over = ctx.createGain();
      over.gain.value = AS_LOUD_WITHIN_M / Math.max(nearM, at.distanceM);
      voice.connect(over);
      over.connect(this.deps.carries);
      nodes.push(over);
    }
    const end = say(this.deps, slot.synth, speech.said, from, { ...speech, peak: loud, pitch: (speech.pitch ?? 1) * pitch, slow: (speech.slow ?? 1) * slow }, air);
    slot.synth.cleanupLater(nodes, end - ctx.currentTime + 0.4);
    slot.busyUntil = end;
    slot.whose = whose;
    slot.voice = voice;
    return end;
  }

  /** In the middle of a word. */
  private cutShort(id: string, at: number): void {
    for (const slot of this.slots) {
      if (slot.whose !== id || !slot.voice || slot.busyUntil <= at) continue;
      slot.voice.gain.setTargetAtTime(0, at, 0.025);
      slot.whose = '';
      slot.voice = null;
      slot.busyUntil = at + 0.15;
    }
  }

  /**
   * One of them moving, on whatever it is on, and when that is over. Nothing for
   * one that makes no noise about it. `effort` separates a careful step from a
   * scramble.
   */
  move({ speciesId, x, y, z, distanceM, on }: Pick<WildlifeAnimalAudio, 'speciesId' | 'x' | 'y' | 'z' | 'distanceM' | 'on'>, effort = 0.5, when?: number): number {
    const creature = creatureOf(speciesId);
    if (this.disposed || on === 'nothing' || !makesNoise(creature, on)) return 0;
    const { heavy } = creature;
    const slot = this.slotFor();
    this.place(slot, x, y, z);
    const t = slot.synth.at(when);
    const force = clamp01(effort);
    if (on === 'wings') slot.busyUntil = this.beats(slot, t, heavy, distanceM, 3 + Math.round(force * 4));
    else if (on === 'swimming') slot.busyUntil = this.wash(slot, t, heavy, distanceM, force);
    else if (on === 'bark') slot.busyUntil = this.claws(slot, t, heavy, distanceM, 2 + Math.round(force * 6));
    else slot.busyUntil = this.steps(slot, t, heavy, distanceM, force, on);
    return slot.busyUntil;
  }

  /** Feet: a patter of them for something small, and one at a time for something that is not. */
  private steps(slot: VoiceSlot, t: number, heavy: number, distanceM: number, force: number, on: FootstepMaterial): number {
    const { rng } = this.deps;
    const spec = footstepSpec(on);
    const bright = distanceCutoffHz(distanceM, spec.grainCenterHz * lerp(1.35, 0.95, heavy));
    const size = CARRIES * lerp(0.55, 1.6, clamp01(heavy)) * lerp(0.6, 1.5, force);
    const falls = heavy < 0.17 ? 3 + Math.round(force * 4) : heavy < 0.45 && force > 0.6 ? 2 : 1;
    const each = Math.max(1, Math.round((spec.grains * lerp(0.7, 1.3, force)) / falls));
    let end = t;
    let at = t;
    for (let fall = 0; fall < falls; fall += 1) {
      // Whatever weighs nothing has no body to its step.
      const body = spec.bodyPeak * clamp01(heavy * 1.6) * lerp(0.7, 1.3, force);
      if (body > 0.02) end = Math.max(end, slot.synth.thump(at, spec.bodyHz * lerp(1.5, 0.95, heavy), spec.bodyHz * lerp(0.95, 0.6, heavy), spec.bodyDecay * 0.6, spec.bodyDecay, body));
      if (spec.partials.length > 0 && heavy > 0.1) end = Math.max(end, slot.synth.modalRing(at, spec.partials, 9, 0.06, 0.3 * size, slot.emitter.input, 0.75));
      for (let i = 0; i < each; i += 1) {
        const u = rng.next();
        end = Math.max(
          end,
          slot.synth.grain(at + u * u * spec.spreadSeconds, spec.brightness, bright * rng.range(0.6, 1.3), spec.grainQ * rng.range(0.8, 1.3), 0.0005, spec.grainDecay * rng.range(0.7, 1.4), spec.grainPeak * size * rng.range(0.4, 1), rng.range(0.85, 1.5)),
        );
      }
      at += rng.range(0.045, 0.085) * lerp(1, 2.4, heavy);
    }
    return end;
  }

  /** Wings. A pelican's are a rug being shaken, and a finch's are a purr. */
  private beats(slot: VoiceSlot, t: number, heavy: number, distanceM: number, times: number): number {
    const every = lerp(0.05, 0.34, Math.sqrt(clamp01(heavy)));
    const bright = distanceCutoffHz(distanceM, lerp(1500, 420, clamp01(heavy)));
    let end = t;
    for (let i = 0; i < times; i += 1) {
      const loud = lerp(0.16, 0.95, clamp01(heavy)) * (1 - (0.5 * i) / times);
      end = Math.max(end, slot.synth.noiseBurst(t + i * every * (1 + i * 0.03), bright, 0.8, every * 0.3, every * 0.3, loud, 'bandpass', bright * 0.6));
    }
    return end;
  }

  /** Water that is moved aside for something, and closes behind it. */
  private wash(slot: VoiceSlot, t: number, heavy: number, distanceM: number, force: number): number {
    const { rng } = this.deps;
    const bright = distanceCutoffHz(distanceM, 900);
    const loud = lerp(0.1, 0.45, clamp01(heavy)) * lerp(0.6, 1.4, force);
    let end = slot.synth.noiseBurst(t, bright, 1.2, 0.12, 0.3, loud, 'bandpass', bright * 0.6);
    for (let i = 0; i < 3; i += 1) end = Math.max(end, slot.synth.thump(t + 0.15 + rng.range(0, 0.4), rng.range(420, 680), rng.range(700, 1100), 0.03, 0.03, loud * 0.45));
    return end;
  }

  /** Claws, on the bark of something. */
  private claws(slot: VoiceSlot, t: number, heavy: number, distanceM: number, times: number): number {
    const { rng } = this.deps;
    const bright = distanceCutoffHz(distanceM, 4200);
    let end = t;
    let at = t;
    for (let i = 0; i < times; i += 1) {
      const loud = lerp(0.35, 0.9, clamp01(heavy)) * rng.range(0.5, 1);
      end = Math.max(end, slot.synth.grain(at, 0.8, bright * rng.range(0.6, 1.2), rng.range(1.4, 3), 0.0004, 0.006, loud, rng.range(0.9, 1.5)));
      if (rng.bool(0.4)) end = Math.max(end, slot.synth.noiseBurst(at, bright * 0.7, 1.6, 0.006, 0.016, loud * 0.5));
      at += rng.range(0.03, 0.075);
    }
    return end;
  }

  /** A twig going. The loudest thing a careless animal does. */
  twigSnap(x: number, y: number, z: number, distanceM: number, when?: number): number {
    if (this.disposed) return 0;
    const slot = this.slotFor();
    this.place(slot, x, y, z);
    const t = slot.synth.at(when);
    const bright = distanceCutoffHz(distanceM, 3600);
    slot.synth.noiseBurst(t, bright, 1.8, 0.0005, 0.008, 0.16, 'bandpass', bright * 0.55);
    // Near-harmonic partials: this is wood.
    const end = slot.synth.modalRing(t, [560, 1090, 1720], 12, 0.035, 0.13, slot.emitter.input, 0.5);
    slot.busyUntil = end;
    return end;
  }

  /**
   * Something bolting, by whichever way it goes, and with whatever it has to say
   * about that. What it was in the middle of saying it does not finish.
   *
   * Loud by the standards of this layer and still nothing like a scare: it is
   * over in half a second and it recedes.
   */
  startle(animal: Pick<WildlifeAnimalAudio, 'id' | 'speciesId' | 'x' | 'y' | 'z' | 'distanceM' | 'on'>, when?: number): number {
    if (this.disposed) return 0;
    const creature = creatureOf(animal.speciesId);
    const { heavy, alarm } = creature;
    const { distanceM, on } = animal;
    const { rng } = this.deps;
    const now = Math.max(when ?? 0, this.deps.ctx.currentTime);
    this.cutShort(animal.id, now);
    let end = 0;
    if (makesNoise(creature, on)) {
      const slot = this.slotFor();
      this.place(slot, animal.x, animal.y, animal.z);
      const t = slot.synth.at(when);
      if (on === 'wings') end = this.beats(slot, t, heavy * 1.4, distanceM, 9);
      else if (on === 'bark') end = this.claws(slot, t, heavy + 0.4, distanceM, 14);
      else if (on === 'swimming') {
        // It was there, and now there is a hole where it was.
        const bright = distanceCutoffHz(distanceM, 1500);
        slot.synth.thump(t, lerp(240, 120, heavy), lerp(110, 52, heavy), 0.05, 0.08, lerp(0.16, 0.42, heavy));
        end = slot.synth.noiseBurst(t, bright, 0.8, 0.004, 0.12, lerp(0.16, 0.42, heavy), 'bandpass', bright * 0.4);
        for (let i = 0; i < 5; i += 1) end = Math.max(end, slot.synth.thump(t + 0.12 + i * rng.range(0.05, 0.09), rng.range(320, 520), rng.range(620, 980), 0.03, 0.03, 0.09));
      } else if (on !== 'nothing') {
        // A burst of scrambling that thins out as it goes.
        const spec = footstepSpec(on);
        const bright = distanceCutoffHz(distanceM, spec.grainCenterHz);
        end = slot.synth.noiseBurst(t, bright, 1.1, 0.004, 0.11, 0.1 + spec.grainPeak * 1.6 * lerp(0.7, 1.2, heavy), 'bandpass', bright * 0.35);
        const every = lerp(0.045, 0.12, heavy);
        for (let i = 0; i < 7; i += 1) end = Math.max(end, this.steps(slot, t + i * every * rng.range(0.9, 1.1), heavy, distanceM, 0.9 - i * 0.11, on));
      }
      slot.busyUntil = end;
    }
    if (alarm) end = Math.max(end, this.speak(animal, creature, alarm, now + 0.06, offTheRest(animal.id).pitch, 1, 1, animal.id));
    return end;
  }

  /**
   * An animal taking something: a small knock as it is picked up, then the
   * drag of it going, over whatever there is to drag it over.
   */
  tookObject({ x, y, z, distanceM }: Whereabouts, floor: FootstepMaterial = 'pineNeedles', when?: number): number {
    if (this.disposed) return 0;
    const slot = this.slotFor();
    this.place(slot, x, y, z);
    const t = slot.synth.at(when);
    slot.synth.thump(t, 150, 88, 0.02, 0.035, 0.16);
    slot.synth.modalRing(t + 0.002, [430, 812, 1290], 10, 0.03, 0.12, slot.emitter.input, 0.45);
    const { grainCenterHz, grainPeak } = footstepSpec(floor);
    const drag = distanceCutoffHz(distanceM, grainCenterHz);
    const end = slot.synth.noiseBurst(t + 0.07, drag, 1.3, 0.03, 0.16, 0.05 + grainPeak * 0.12, 'bandpass', drag * 0.45);
    slot.busyUntil = end;
    return end;
  }

  /**
   * And one putting something down: small, hard, and on to wood. It is let go
   * of at the one end before the other, and then it rocks. Loud for what it is,
   * because there is a sea beside it.
   */
  putDown({ x, y, z }: Whereabouts, when?: number): number {
    if (this.disposed) return 0;
    const slot = this.slotFor();
    this.place(slot, x, y, z);
    const t = slot.synth.at(when);
    let end = t;
    for (const [after, loud] of [[0, 1], [0.11, 0.62], [0.17, 0.3], [0.205, 0.14]] as const) {
      // The log has three notes, each of them gone sooner than the one under it, and whatever it is has two that stay longer.
      for (const [hz, over, peak] of [[230, 0.04, 0.8], [620, 0.03, 0.9], [1130, 0.018, 0.65]] as const) slot.synth.thump(t + after, hz * 1.15, hz, 0.008, over, peak * loud);
      for (const [hz, peak] of [[2740, 0.26], [4310, 0.16]] as const) end = slot.synth.thump(t + after + 0.001, hz, hz, 0.005, 0.07, peak * loud);
    }
    slot.busyUntil = end;
    return end;
  }

  /* --------------------------------------------------------------- pumping */

  pump(now: number): number {
    if (!this.started || this.disposed) return 0;
    const horizon = this.window.advance(now);
    if (horizon === null) return 0;

    let scheduled = 0;
    const moves = this.movementScheduler.collect(horizon, this.eventTimes);
    for (let i = 0; i < moves; i += 1) {
      const at = this.eventTimes[i] ?? now;
      const animal = this.pick('rate');
      if (!animal) break;
      // Most of what you hear is leaf litter; every so often a twig goes, and a
      // fleeing animal is far less careful about it.
      const careless = animal.phase === 'fleeing' || animal.phase === 'startled';
      const { heavy } = creatureOf(animal.speciesId);
      if (UNDER_TREES.has(animal.on) && heavy > 0.15 && this.deps.rng.bool(careless ? 0.22 : 0.07)) {
        this.twigSnap(animal.x, animal.y, animal.z, animal.distanceM, at);
      } else {
        this.move(animal, careless ? 0.85 : animal.phase === 'investigating' ? 0.4 : 0.25, at);
      }
      scheduled += 1;
    }

    const calls = this.callScheduler.collect(horizon, this.eventTimes);
    for (let i = 0; i < calls; i += 1) {
      const at = this.eventTimes[i] ?? now;
      const animal = this.pick('voiceRate');
      if (!animal) break;
      if (at < (this.quietUntil.get(animal.id) ?? 0)) continue;
      this.call(animal, at);
      scheduled += 1;
    }

    const watches = this.watchScheduler.collect(horizon, this.eventTimes);
    for (let i = 0; i < watches; i += 1) {
      // A single, very quiet shift. Never a stinger — the same rustle everything
      // else uses, at the lowest effort it has.
      const at = this.eventTimes[i] ?? now;
      const animal = this.pickWatcher();
      if (!animal) break;
      if (this.move(animal, 0.12, at) > 0) scheduled += 1;
    }
    return scheduled;
  }

  /** Choose which animal a scheduled event belongs to, weighted by its own rate. */
  private pick(field: 'rate' | 'voiceRate'): TrackedAnimal | null {
    let total = 0;
    for (let i = 0; i < this.animalCount; i += 1) total += this.animals[i]?.[field] ?? 0;
    if (total <= 0) return null;
    let ticket = this.deps.rng.next() * total;
    for (let i = 0; i < this.animalCount; i += 1) {
      const animal = this.animals[i];
      if (!animal) continue;
      ticket -= animal[field];
      if (ticket <= 0) return animal;
    }
    return this.animals[this.animalCount - 1] ?? null;
  }

  private pickWatcher(): TrackedAnimal | null {
    for (let i = 0; i < this.animalCount; i += 1) {
      const animal = this.animals[i];
      if (animal && animal.phase === 'watching') return animal;
    }
    return null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const end = this.deps.ctx.currentTime + 0.05;
    safeStop(this.watchedSource, end);
    safeDisconnect(this.watchedFilter);
    safeDisconnect(this.watchedGain);
    this.watchedEmitter?.dispose();
    for (const slot of this.slots) slot.emitter.dispose();
    this.slots.length = 0;
    this.animals.length = 0;
    this.animalCount = 0;
    safeDisconnect(this.output);
  }
}
