/**
 * Bridges the simulation to the audio engine.
 *
 * The simulation knows nothing about audio (ADR-0001), and the audio engine
 * knows nothing about the ritual. This is the single place the two meet, so
 * the mapping from world state to sound is inspectable in one file.
 */

import {
  animalsPresentInto,
  currentReception,
  currentSegment,
  describeReception,
  describeSighting,
  fireSignals,
  fromTheTub,
  inTheTub,
  intoFrame,
  isCalling,
  isEmberBed,
  isRising,
  leavesTurned,
  outOfFrame,
  segmentAgo,
  segmentProgress,
  SHEET,
  TUB,
  wildlifeSignals,
  windAt,
  WRITTEN_S,
  type CallingEvent,
  type DiscoveryEvent,
  type DistantSoundSpec,
  type Happening,
  type ListeningEvent,
  type WhistleEvent,
  type WildlifeAnimal,
  type MachineEvent,
  type MothSheetEvent,
  type MothSheetState,
  type RadioEvent,
  type RadioState,
  type RailEvent,
  type RegisterEvent,
  type RitualState,
  type ShadowPlayEvent,
  type SoakEvent,
  type Visitor,
  type WildlifeEvent,
} from '@somemore/sim';
import { AudioEngine, type AudioEngineOptions, type Under } from './engine.js';
import { ambienceFromCampsite, type CampsiteAmbienceSpec } from './ambience.js';
import { hashSeed } from './rng.js';
import { OUT_OF_STEP_S, type Behind, type RadioKit } from './radio.js';
import { particularsOf, type Score } from './score.js';
import { IN_THE_ROOM, SCORES } from './stations.js';
import type { GoesOn, WildlifeAnimalAudio } from './wildlife.js';
import { GANTRY } from '../scene/line.js';
import { LEFT_ON } from '../scene/radios.js';
import { perchesHere, waterHere, whence } from '../scene/whence.js';
import type { AudioSettings } from '../state/store.js';

import { creatureOf } from './creatures.js';
import { DOES_TO_THE_BEDS } from './far.js';
import { floorOf, inWeather, type FootstepMaterial } from './foley.js';
import { LEVER_TRAVEL_S } from './machine.js';
import type { PageSound } from './pages.js';

export type FoleySound = 'blow-out' | 'graham-snap' | 'chocolate-fracture' | 'squish' | 'bite' | 'stick' | 'drips' | 'flick' | 'bottle-cap';

/** Where the shadows at Lantern Mesa are answered from: how far round from the way they are thrown, and how far off. */
const THE_RIDGES = [-0.7, 900] as const;
const THE_BRUSH = [0.62, 6.5] as const;
/** How far up the gantry the wind has found a note. */
const IN_THE_LATTICE_M = 9;

/** The pair at Loonwater Narrows: how far round from the water they are, how far off, and how long they let another one finish. */
const THE_PAIR = [0.3, 70, 5.4] as const;
/** And the second curlew: how far round from the first, how far off either of them is, and when it is that one's turn. */
const THE_SECOND = { round: 0.8, farM: [150, 420], afterS: 7 } as const;
/** How far the sun goes down in an hour, once it is going, degrees. */
const DOWN_IN_AN_HOUR = 12;

/** 0..1 how much of the place is holding its tongue. */
const hushIn = ({ calling, shadowPlay }: RitualState): number => Math.max(calling.hush, shadowPlay?.hush ?? 0);

/** Structural: `Vec3` from the simulation and a THREE.Vector3 both satisfy it. */
export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * A line describing something the player just *heard*.
 *
 * Spec §12: no information travels through one channel only, so anything the
 * radio or the wildlife layer says out loud has to be sayable in text as well.
 * The copy comes from `describeReception` and `describeSighting` in the
 * simulation — the bridge never invents a parallel vocabulary — and the caller
 * decides whether the player has subtitles switched on. That keeps the audio
 * engine free of any dependency on the store.
 */
export interface AudioCue {
  readonly kind: 'radio' | 'wildlife';
  readonly text: string;
}

/**
 * A reader over one of the simulation's rolling event logs.
 *
 * `ritual.radioEvents` and `ritual.wildlifeEvents` are bounded *logs*, not
 * queues: nothing drains them, and old entries fall off the front. Replaying
 * the whole log every frame would fire the same call sixty times a second, so
 * this remembers the last entry it handled and hands back only what has arrived
 * since. If the log rolled over completely between two updates (a long stall,
 * or a tab that was backgrounded) the anchor is gone; the reader then plays
 * only the newest few, because dumping sixty banked one-shots into the mix at
 * once is worse than missing some.
 */
class EventLogReader<T> {
  private last: T | null = null;

  constructor(private readonly burstLimit = 4) {}

  take(log: readonly T[], out: T[]): T[] {
    out.length = 0;
    if (log.length === 0) {
      this.last = null;
      return out;
    }
    const anchor = this.last;
    let from = 0;
    if (anchor !== null) {
      const index = log.lastIndexOf(anchor);
      from = index >= 0 ? index + 1 : Math.max(0, log.length - this.burstLimit);
    }
    for (let i = Math.max(from, log.length - this.burstLimit); i < log.length; i += 1) {
      const event = log[i];
      if (event !== undefined) out.push(event);
    }
    this.last = log[log.length - 1] ?? null;
    return out;
  }

  reset(): void {
    this.last = null;
  }
}

/** What one of them is going about on, on this floor. */
function goesOn({ species: { haunt }, way, aloft }: WildlifeAnimal, floor: FootstepMaterial): GoesOn {
  if (!haunt || haunt.on === 'unseen' || haunt.swarms) return 'nothing';
  const by = way?.stretches[0]?.by;
  if (by === 'wings' || by === 'wheeling' || haunt.on === 'air' || aloft > 0.5) return 'wings';
  if (by === 'swimming' || by === 'sinking' || (haunt.on === 'water' && by !== 'feet')) return 'swimming';
  if (by === 'climbing' || (by !== 'feet' && (haunt.on === 'trunk' || haunt.on === 'perch'))) return 'bark';
  return haunt.on === 'shallows' || haunt.on === 'water' ? 'water' : floor;
}

/** How long the machine has been finished for before anything says so. */
const THINKS_ABOUT_IT_S = 2.8;
/** What began no longer ago than this is heard to begin. */
const JUST_NOW_S = 1;

/** Nobody hears a moth from any further off than this. */
const FLUTTERS_WITHIN_M = 3.2;
/** A place on the sheet, or that far out from it, in the world. */
function inTheSheet(sheet: MothSheetState, x: number, up: number, out = 0): readonly [x: number, y: number, z: number] {
  const at = outOfFrame(sheet, x, SHEET.z + out);
  return [at.x, up, at.z];
}

/** What a set has on: whose, and which of the things that they play one after another. */
interface HasOn {
  station: string | null;
  index: number;
}

function forget(has: HasOn): void {
  has.station = null;
  has.index = -1;
}

/** "The carrier is carrying KCHL too, about four seconds late, from a room with someone in it." */
const SECONDS_LATE = 4;

export class AudioBridge {
  private engineValue: AudioEngine | null = null;
  private started = false;
  private pendingSettings: AudioSettings | null = null;
  private lastCompressor = 0;
  private lastFan = 0;
  private crtOn = false;
  private marshmallowBurning = false;

  // --- the night -----------------------------------------------------------
  /** Whose water and whose crickets are out there. */
  private airOf: RitualState | null = null;
  private wasSeated = false;

  // --- radio ---------------------------------------------------------------
  private radioOn = false;
  private radioBand: string | null = null;
  private readonly tuned: HasOn = { station: null, index: -1 };
  private readonly bled: HasOn = { station: null, index: -1 };
  private readonly onTheOther: HasOn = { station: null, index: -1 };
  /** What the other set was playing a few seconds ago, written down once. */
  private late: { readonly index: number; readonly score: Score } | null = null;
  private readonly radioEvents = new EventLogReader<RadioEvent>();
  private readonly radioScratch: RadioEvent[] = [];

  // --- wildlife ------------------------------------------------------------
  private readonly wildlifeEvents = new EventLogReader<WildlifeEvent>();
  private readonly wildlifeScratch: WildlifeEvent[] = [];
  /** Rewritten in place every frame; the wildlife kit copies out of it. */
  private readonly animalScratch: WildlifeAnimalAudio[] = [];
  /** Reused between frames so the per-frame sort allocates nothing. */
  private readonly presentScratch: WildlifeAnimal[] = [];
  private watchedNow = false;
  /** When the machine finished, until somebody has had something to say about it. */
  private finishedAt: number | null = null;

  // --- calling out ---------------------------------------------------------
  private readonly callingEvents = new EventLogReader<CallingEvent>();
  private readonly callingScratch: CallingEvent[] = [];
  /** Whose evening what comes back whole is up for. */
  private echoesOf: RitualState | null = null;

  // --- the box at Ashfall --------------------------------------------------
  private readonly soakEvents = new EventLogReader<SoakEvent>();
  private readonly soakScratch: SoakEvent[] = [];
  private soakOf: RitualState | null = null;
  private railOf: RitualState | null = null;

  // --- the sheet at Pine Hollow --------------------------------------------
  private readonly sheetEvents = new EventLogReader<MothSheetEvent>();
  private readonly sheetScratch: MothSheetEvent[] = [];
  private readonly shadowEvents = new EventLogReader<ShadowPlayEvent>();
  private readonly shadowScratch: ShadowPlayEvent[] = [];
  private readonly registerEvents = new EventLogReader<RegisterEvent>();
  private readonly registerScratch: RegisterEvent[] = [];
  private readonly listeningEvents = new EventLogReader<ListeningEvent>();
  private readonly listeningScratch: ListeningEvent[] = [];
  private readonly whistleEvents = new EventLogReader<WhistleEvent>();
  private readonly whistleScratch: WhistleEvent[] = [];
  private readonly railEvents = new EventLogReader<RailEvent>();
  private readonly railScratch: RailEvent[] = [];
  private sheetOf: RitualState | null = null;
  private torchStood = false;

  /**
   * Move the listener.
   *
   * Without this every emitter in the engine sits at the origin along with the
   * listener, and nothing is anywhere: an animal behind you and an animal in
   * front of you sound identical, which is the one thing the wildlife layer
   * exists to avoid. `up` is assumed to be world up, which is true of this
   * camera; `updateListener` orthonormalises whatever it is given anyway.
   */
  listener(position: Vec3Like, forward: Vec3Like): void {
    this.engine?.listenerUpdate(
      { x: position.x, y: position.y, z: position.z },
      { x: forward.x, y: forward.y, z: forward.z },
      { x: 0, y: 1, z: 0 },
    );
  }

  /** Whatever they are in under, if they are in under anything. */
  indoors(under: Under | null): void {
    this.engine?.setIndoors(under);
  }

  /** Where a set is, and what it is in under: theirs, which goes with whoever takes it along, or the one somebody left on. */
  placeRadio(which: 'own' | 'other', x: number, y: number, z: number, under: Under | null): void {
    this.engine?.placeRadio(which, x, y, z, under);
  }

  /** Place the fixed emitters. The campsite layout lives in the scene, not here. */
  placeEmitters(positions: {
    fire?: readonly [number, number, number];
    machine?: readonly [number, number, number];
  }): void {
    const engine = this.engine;
    if (!engine) return;
    if (positions.fire) engine.setFirePosition(...positions.fire);
    if (positions.machine) engine.setMachinePosition(...positions.machine);
  }

  /**
   * @param engineOptions Merged over the bridge's defaults. Exists so a test
   * can inject a headless context; the game passes nothing.
   */
  constructor(private readonly engineOptions: AudioEngineOptions = {}) {}

  /**
   * The campsite this bridge is at, and therefore what it sounds like.
   *
   * Set before `unlock`, because the profile is handed to the engine when it
   * is built. Every campsite used to get `pineRidge` whatever it was, so a
   * snowfield with no insects and a canyon with a river in it were the same
   * bed of pine wind — twelve written soundscapes, one mix.
   */
  private campsite: { id: string; spec: CampsiteAmbienceSpec } | null = null;

  setCampsite(id: string, spec: CampsiteAmbienceSpec): void {
    this.campsite = { id, spec };
    this.echoesOf = null;
    // Already running: swap the bed rather than waiting for the next session.
    const engine = this.engineValue;
    if (engine) engine.setAmbienceProfile(ambienceFromCampsite(id, spec));
  }

  /** The engine, once unlocked. Read-only inspection, for tests and dev tools. */
  get engine(): AudioEngine | null {
    return this.engineValue;
  }

  /** Called from a user gesture — browsers require one before audio starts. */
  async unlock(): Promise<boolean> {
    if (!this.engineValue) {
      try {
        this.engineValue = new AudioEngine({
          ...(this.campsite ? { ambienceProfile: ambienceFromCampsite(this.campsite.id, this.campsite.spec) } : {}),
          ...this.engineOptions,
        });
      } catch {
        // No WebAudio at all: the product must still be fully playable, so
        // this fails silently and every later call becomes a no-op.
        return false;
      }
    }
    const ok = await this.engineValue.resume();
    if (ok && !this.started) {
      this.engineValue.startBeds();
      this.started = true;
      if (this.pendingSettings) this.applySettings(this.pendingSettings);
    }
    return ok;
  }

  applySettings(settings: AudioSettings): void {
    if (!this.engine) {
      this.pendingSettings = settings;
      return;
    }
    this.engine.setMasterVolume(settings.master);
    this.engine.setMuted(settings.muted);
    this.engine.setReducedAudioIntensity(settings.reducedIntensity);
    this.engine.setBusVolume('ambience', settings.ambience);
    this.engine.setBusVolume('fire', settings.fire);
    this.engine.setBusVolume('machine', settings.machine);
    this.engine.setBusVolume('foley', settings.foley);
    this.engine.setBusVolume('ui', settings.ui);
    this.engine.setBusVolume('voice', settings.voice);
  }

  /**
   * Called once per simulation step.
   *
   * Returns the line describing whatever was most worth *saying* this step, or
   * null. The caller decides what to do with it (spec §12 — subtitles); the
   * audio engine has no idea a settings store exists.
   */
  update(ritual: RitualState): AudioCue | null {
    const engine = this.engine;
    if (!engine || !this.started) return null;
    let cue: AudioCue | null = null;

    // --- Fire bed ---------------------------------------------------------
    const signals = fireSignals(ritual.fire);
    engine.setFireState({
      intensity: signals.intensity,
      emberHeat: signals.emberHeat,
      fuelLoad: signals.fuelLoad,
      windSpeed: Math.min(1, signals.windSpeed / 6),
      // Crackles are emitted as discrete events by the fire model, so the
      // continuous rate is derived from how lively the fire currently is.
      crackleRate: Math.min(1, ritual.fire.cracklesThisStep * 0.5 + signals.intensity * 0.35),
    });

    this.updateNight(ritual, engine);

    const snowing = ritual.weather.kind === 'snow' || ritual.weather.kind === 'snow-squall';
    engine.setFallingState({
      rain: snowing ? 0 : ritual.weather.precipitation,
      snow: snowing ? ritual.weather.precipitation : 0,
      wind: Math.min(1, ritual.weather.windSpeed / 6),
    });

    // --- Marshmallow sizzle ----------------------------------------------
    // Whoever has it over the fire. One that nobody has is not over it.
    if (ritual.making === 'roasting' && ritual.whose !== 'nobodys') {
      let heat = 0;
      let moisture = 0;
      let browning = 0;
      let scorch = 0;
      for (const patch of ritual.marshmallow.patches) {
        heat += Math.max(0, patch.temperatureC - 90);
        moisture += patch.moisture;
        browning += patch.brown;
        scorch += patch.char;
      }
      const count = Math.max(1, ritual.marshmallow.patches.length);
      engine.setSizzleState({
        heat: Math.min(1, heat / count / 120),
        moisture: Math.min(1, moisture / count / 0.45),
        browning: browning / count,
        scorch: scorch / count,
      });
    } else {
      engine.setSizzleState({ heat: 0, scorch: 0 });
    }

    // --- Machine events ---------------------------------------------------
    const kit = engine.machine;
    if (kit) {
      for (const event of ritual.machine.events) this.playMachineEvent(event);
      if (ritual.machine.events.includes('completion-tone')) this.finishedAt = engine.context?.currentTime ?? null;

      // Continuous machine state.
      const compressor = ritual.machine.compressor;
      if (compressor > 0.05 && this.lastCompressor <= 0.05) kit.compressorStart();
      if (compressor <= 0.05 && this.lastCompressor > 0.05) kit.compressorStop();
      this.lastCompressor = compressor;

      const fan = ritual.machine.fan;
      if (Math.abs(fan - this.lastFan) > 0.08) {
        kit.fanRamp(fan);
        this.lastFan = fan;
      }

      kit.frostCrackle(ritual.machine.frost);

      // The CRT whine belongs to the panel being awake, nothing more.
      const shouldWhine = ritual.machine.stage !== 'idle';
      if (shouldWhine !== this.crtOn) {
        kit.crtWhine(shouldWhine);
        this.crtOn = shouldWhine;
      }
    }

    // --- Marshmallow ignition --------------------------------------------
    const foley = engine.foley;
    if (foley) {
      /*
       * One whoosh per fire, not one per patch.
       *
       * The model tracks ignition per patch, correctly — thirty-two of them,
       * catching one after another as the flame spreads. Playing the whoosh on
       * every `ignitedThisStep` therefore fired it twenty-six times during a
       * single ten-second burn, roughly every four hundred milliseconds. A
       * marshmallow catches fire once and then burns; the spreading is what the
       * sustained flame is for, not a stutter of separate ignitions.
       */
      const burning = ritual.marshmallow.burning;
      if (burning && !this.marshmallowBurning) foley.ignitionWhoosh();
      this.marshmallowBurning = burning;
      if (ritual.marshmallow.extinguishedThisStep) foley.blowOut();
    }

    // --- Radio ------------------------------------------------------------
    const radioCue = this.updateRadio(ritual);
    if (radioCue) cue = radioCue;

    this.updateEchoes(ritual);
    this.updateCalling(ritual);
    this.updateSoak(ritual);
    this.updateMothSheet(ritual);
    this.updateShadowPlay(ritual);
    this.updateRegister(ritual);
    this.updateListening(ritual);
    this.updateWhistle(ritual);
    this.updateRail(ritual);

    // --- Wildlife ---------------------------------------------------------
    const wildlifeCue = this.updateWildlife(ritual);
    // A sighting outranks a station identifying itself: it is the rarer event
    // and the one a player is more likely to have missed.
    if (wildlifeCue) cue = wildlifeCue;

    void isEmberBed;
    return cue;
  }

  /** The wind, the water, whatever sings all night, and once in a while something a long way past all of them. */
  private updateNight(ritual: RitualState, engine: AudioEngine): void {
    const { weather, water, presence, place, stargazing, calling, whistle, wildlife } = ritual;
    const { x, z } = presence.position;
    if (this.airOf !== ritual) {
      this.airOf = ritual;
      this.wasSeated = presence.seated;
      engine.far?.stop();
      engine.water?.place(waterHere(ritual, this.campsite?.spec.waterPresence ?? 0.5, this.campsite?.spec.campsiteSeed));
      engine.insects?.place(ritual.options.environmentId ?? '', perchesHere(ritual));
    }

    const { line } = weather;
    const windMs = windAt(weather, x, z);
    const front = line && { from: line.from, awayM: line.awayM - x * Math.cos(line.from) - z * Math.sin(line.from), x, z };
    engine.ambience?.setWind(windMs, front);
    engine.water?.setState(x, z, water?.chop ?? 0);

    const { sun, dark } = stargazing.sky;
    const gotUp = this.wasSeated && !presence.seated;
    this.wasSeated = presence.seated;
    engine.insects?.setState({
      temperatureC: weather.temperatureC,
      windMs,
      wetness: Math.min(1, weather.precipitation + weather.humidity * 0.3),
      dark,
      sinceSunsetH: isRising(sun.azimuth) ? DOWN_IN_AN_HOUR : -((sun.altitude * 180) / Math.PI) / DOWN_IN_AN_HOUR,
      x,
      z,
      speed: presence.speed,
      // They stop for a voice, and for anything that is answering one, and for a
      // bird as big as a house, and for somebody getting up off a log.
      loud: Math.max(calling.sang, whistle?.loud ?? 0, hushIn(ritual), wildlife.startlePulse, gotUp ? 1 : 0),
    });

    if (place.heard) this.hear(place.heard, ritual, engine);
    // And what anything that is taking place has to do with any of them, from when it begins, or from when they came.
    for (const one of ritual.discovery.happenings) {
      if (one.waits || this.takenUp.has(one)) continue;
      this.takenUp.add(one);
      // There is only what it sounds like when it happens for whoever was here then.
      if (one.seconds < JUST_NOW_S) engine.far?.play(one.secretId, whence({ id: one.secretId }, ritual));
      this.doTo(one.secretId, engine, one.seconds);
    }
    // And what there is to hear of it further on, when it comes, from wherever it has got to.
    for (const { later } of this.goneOn.take(ritual.discoveryEvents, this.goneOnScratch)) {
      if (!later?.sounds) continue;
      engine.far?.play(later.sounds, whence({ id: later.sounds, from: later.from }, ritual));
      this.doTo(later.sounds, engine);
    }
  }
  private readonly takenUp = new WeakSet<Happening>();
  private readonly goneOn = new EventLogReader<DiscoveryEvent>();
  private readonly goneOnScratch: DiscoveryEvent[] = [];

  /** Something a long way off, from where that is, by whoever has the sound of it, and whatever else it does. */
  private hear(heard: DistantSoundSpec, ritual: RitualState, engine: AudioEngine): void {
    const { id } = heard;
    const where = whence(heard, ritual);
    const [x, y, z] = where.at;
    const bearing = Math.atan2(z, x);
    const now = engine.context?.currentTime ?? 0;
    if (id === 'loon_far') {
      engine.calling?.loon({ x, y, z }, Math.hypot(x, z));
      const [round, metres, after] = THE_PAIR;
      const off = bearing + round;
      engine.calling?.loon({ x: Math.cos(off) * metres, y: 0, z: Math.sin(off) * metres }, metres, true, now + after);
    } else if (id === 'curlew_far') {
      const { round, farM, afterS } = THE_SECOND;
      engine.listening?.curlew(bearing, farM[0], false);
      engine.listening?.curlew(bearing + round, farM[1], true, now + afterS);
    } else if (id === 'coyote_chorus') engine.shadowPlay?.coyotes(where.at);
    else if (id === 'cattle_far') engine.whistle?.moo(bearing);
    // The flash was twelve seconds ago. There is always one.
    else if (id === 'far_thunder') engine.falling?.thunder(0, 1);
    else engine.far?.play(id, where);

    this.doTo(id, engine);
  }

  /** What that does to whatever was going already, so many seconds into it. */
  private doTo(id: string, engine: AudioEngine, since = 0): void {
    const does = DOES_TO_THE_BEDS[id];
    if (!does) return;
    if (does.water) engine.water?.turn(does.water.by, does.water.forS);
    if (does.laps) engine.water?.hurry(does.laps);
    if (does.hush && does.hush.forS > since) engine.insects?.hush(does.hush.forS - since, does.hush.together);
    if (does.vents && does.vents > since) engine.water?.stop(does.vents - since);
    if (does.dead) {
      engine.ambience?.hold(does.dead);
      engine.water?.hold(does.dead);
    }
  }

  /** What this place hands back whole: a stone, the SM-01, a voice where there is somewhere to call from. Nothing of the last place comes along. */
  private updateEchoes(ritual: RitualState): void {
    const echoes = this.engine?.echoes;
    if (!echoes || this.echoesOf === ritual) return;
    this.echoesOf = ritual;
    echoes.set(
      (this.campsite?.spec.echoes ?? []).map(({ off, ...echo }) => {
        const { x = 0, z = -1 } = ritual.landmarks.find(({ id }) => id === off) ?? {};
        return { ...echo, from: [x * 8, 0, z * 8] };
      }),
    );
  }

  /** Your own voice, and whatever says something to it. */
  private updateCalling(ritual: RitualState): void {
    const engine = this.engine;
    const kit = engine?.calling;
    const { place, bend } = ritual.calling;
    if (!engine || !kit || !place) return;
    kit.voice(isCalling(ritual) ? bend : null);
    const { x, y, z } = ritual.presence.position;
    for (const event of this.callingEvents.take(ritual.callingEvents, this.callingScratch)) {
      if (event.kind === 'clap') kit.clap();
      if (event.kind !== 'answered' && event.kind !== 'asked') continue;
      const { from } = event;
      kit.loon(from, Math.hypot(from.x - x, from.y - y, from.z - z), event.kind === 'answered' && event.near);
    }
  }

  /** What the shadows at Lantern Mesa are answered with. */
  private updateShadowPlay(ritual: RitualState): void {
    const kit = this.engine?.shadowPlay;
    const { shadowPlay } = ritual;
    if (!kit || !shadowPlay) return;
    const there = ([round, metres]: readonly [number, number]) => [Math.cos(shadowPlay.toward + round) * metres, 0.1, Math.sin(shadowPlay.toward + round) * metres] as const;
    for (const { kind } of this.shadowEvents.take(ritual.shadowPlayEvents, this.shadowScratch)) {
      if (kind === 'answered') kit.coyotes(there(THE_RIDGES));
      if (kind === 'hid') kit.feet(there(THE_BRUSH));
    }
  }

  /** The tin at Meltwater, and whatever they do with what is in it. */
  private updateRegister(ritual: RitualState): void {
    const kit = this.engine?.register;
    const { register } = ritual;
    if (!kit || !register) return;
    for (const event of this.registerEvents.take(ritual.registerEvents, this.registerScratch)) {
      if (event.kind === 'turned') {
        const over = leavesTurned(register, event);
        if (over > 0) kit.leaf(over);
      } else if (event.kind === 'signed') kit.writing(WRITTEN_S);
      else kit.lid(event.kind === 'opened');
    }
    kit.pencil(register.drawing);
  }

  /** What comes through the wall at Foxglove Fells to an ear that is against it, and what is out on the moor. */
  private updateListening(ritual: RitualState): void {
    const kit = this.engine?.listening;
    const { listening } = ritual;
    if (!kit || !listening) return;
    kit.hear(listening);
    for (const event of this.listeningEvents.take(ritual.listeningEvents, this.listeningScratch)) {
      if (event.kind === 'answered') kit.curlew(event.bearing, event.farM, event.second);
    }
  }

  /** A blade of grass at Sweetgrass Coulee, and the cow. */
  private updateWhistle(ritual: RitualState): void {
    const kit = this.engine?.whistle;
    const { whistle } = ritual;
    if (!kit || !whistle) return;
    kit.blow(whistle);
    for (const event of this.whistleEvents.take(ritual.whistleEvents, this.whistleScratch)) {
      if (event.kind === 'picked') kit.pick();
      else if (event.kind === 'answered') kit.moo(event.bearing);
    }
  }

  /** Somebody up on a rail at Copperline Halt, and the gantry at the end of it, for whoever has got there. */
  private updateRail(ritual: RitualState): void {
    const kit = this.engine?.rail;
    const { rail } = ritual;
    if (!kit || !rail) return;
    if (this.railOf !== ritual) {
      this.railOf = ritual;
      kit.place([GANTRY.x, GANTRY.y + IN_THE_LATTICE_M, GANTRY.z]);
    }
    const { x, z } = ritual.presence.position;
    kit.blow(ritual.weather.windSpeed, Math.hypot(GANTRY.x - x, GANTRY.z - z));
    for (const event of this.railEvents.take(ritual.railEvents, this.railScratch)) {
      if (event.kind === 'up') kit.step(false, 0);
      else if (event.kind === 'step') kit.step(event.joint, rail.nerve);
      else if (event.kind === 'wobbled') kit.scuff(event.way);
      else if (event.kind === 'off') kit.down(event.fell);
    }
  }

  /** The pipe, what is in the box, and whatever anybody does to it. */
  private updateSoak(ritual: RitualState): void {
    const kit = this.engine?.soak;
    if (!kit) return;
    const { soak, presence } = ritual;
    if (this.soakOf !== ritual) {
      this.soakOf = ritual;
      const at = (up: number, { x, z }: { x: number; z: number }) => [x, up, z] as const;
      const { pipe, drain, floorM } = TUB;
      kit.place(soak && { pipe: at(pipe.up, inTheTub(soak, pipe.x, pipe.z)), hole: at(floorM, inTheTub(soak, drain.x, drain.z)) });
    }
    if (!soak) return;
    const { heard } = this;
    heard.level = soak.level;
    heard.plugged = soak.plugged;
    heard.stir = soak.stir;
    heard.metres = fromTheTub(soak, presence.position);
    kit.setState(heard);
    for (const event of this.soakEvents.take(ritual.soakEvents, this.soakScratch)) {
      if (event.kind === 'got in') kit.getIn();
      else if (event.kind === 'got out') kit.getOut();
      else if (event.kind === 'unplugged' || event.kind === 'plugged') kit.plug(event.kind === 'unplugged');
      else if (event.kind === 'empty') kit.slurp();
      else if (event.kind === 'swept') kit.swish(event.hard);
      else if (event.kind === 'dipped') this.playPlop(0.14);
      else if (event.kind === 'lifted') this.playFoley('drips');
      else if (event.kind === 'felt' && event.as === 'too hot') this.playFoley('flick');
    }
  }
  private readonly heard = { level: 1, plugged: true, stir: 0, metres: 0 };

  /** The cloth, a torch being stood behind it, and whoever is on it and round it. */
  private updateMothSheet(ritual: RitualState): void {
    const kit = this.engine?.mothSheet;
    if (!kit) return;
    const { mothSheet: sheet, torch, presence, weather } = ritual;
    const stood = torch.stood !== null;
    if (this.sheetOf !== ritual) {
      this.sheetOf = ritual;
      this.torchStood = stood;
      kit.place(sheet && inTheSheet(sheet, SHEET.middle.x, SHEET.middle.up));
    }
    if (!sheet) return;
    if (stood !== this.torchStood) kit.stand(stood);
    this.torchStood = stood;

    const { x, z } = intoFrame(sheet.rotation, presence.position.x - sheet.x, presence.position.z - sheet.z);
    const { sheetHeard: heard } = this;
    heard.hung = sheet.hung;
    heard.wind = weather.windSpeed;
    heard.metres = Math.hypot(Math.max(0, Math.abs(x) - SHEET.halfM), z - SHEET.z);
    kit.setState(heard);

    // Whoever is in the air: the nearest two of them, and the beetle.
    const near: [Visitor | null, Visitor | null] = [null, null];
    const off = (one: Visitor): number => Math.hypot(one.x - x, one.up - presence.position.y, one.z + SHEET.z - z);
    let beetle: Visitor | null = null;
    for (const one of sheet.visitors) {
      if (one.doing !== 'flying' && one.doing !== 'leaving') continue;
      if (one.kind === 'beetle') beetle = one;
      else if (off(one) > FLUTTERS_WITHIN_M) continue;
      else if (!near[0] || off(one) < off(near[0])) [near[0], near[1]] = [one, near[0]];
      else if (!near[1] || off(one) < off(near[1])) near[1] = one;
    }
    // Whichever of the two each of them was, it still is.
    if (near[0] === this.flying[1] || near[1] === this.flying[0]) near.reverse();
    near.forEach((one, i) => {
      this.flying[i] = one;
      if (one) kit.fly(i, one.kind, ...inTheSheet(sheet, one.x, one.up, one.z));
      else kit.fly(i, null);
    });
    kit.drone(beetle && inTheSheet(sheet, beetle.x, beetle.up, beetle.z));

    for (const event of this.sheetEvents.take(ritual.mothSheetEvents, this.sheetScratch)) {
      if (event.kind === 'hung') kit.hang();
      else if (event.kind === 'landed') kit.land(event.who, inTheSheet(sheet, event.on.x, event.on.up));
      else if (event.kind === 'touched' && event.did === 'hissed') kit.hiss(inTheSheet(sheet, event.on.x, event.on.up));
    }
  }
  private readonly sheetHeard = { hung: 0, wind: 0, metres: 0 };
  private readonly flying: (Visitor | null)[] = [null, null];

  /** After a flash, by as long as the sound of it takes to get here. */
  thunder(seconds: number, far?: number): void {
    if (this.started) this.engine?.falling?.thunder(seconds, far);
  }

  /** A page, a button, a slider or the next line of something. */
  page(sound: PageSound): void {
    if (this.started) this.engine?.pages?.play(sound);
  }

  /* ----------------------------------------------------------------- radio */

  /**
   * Continuous reception, edge-triggered power and band, and one programme
   * block per station slot.
   *
   * The same pattern as `compressorStart`/`compressorStop` above: the
   * simulation exposes state, not transitions, so the transitions are found by
   * comparing against what was last pushed into the kit.
   */
  private updateRadio(ritual: RitualState): AudioCue | null {
    const kit = this.engine?.radio;
    if (!kit) return null;
    const radio = ritual.radio;
    this.updateOtherSet(ritual);

    // Band first: changing band invalidates everything the receiver was hearing.
    if (radio.band !== this.radioBand) {
      if (this.radioBand !== null) kit.bandChange();
      this.radioBand = radio.band;
      forget(this.tuned);
      forget(this.bled);
    }

    if (radio.on !== this.radioOn) {
      kit.setPower(radio.on);
      this.radioOn = radio.on;
      if (!radio.on) {
        forget(this.tuned);
        forget(this.bled);
        this.radioEvents.reset();
      }
    }

    // The step has already computed exactly this reception, weather and
    // compressor noise included, so reading it costs nothing. Calling
    // `radioReadout` here allocated a fresh readout sixty times a second
    // against ARCHITECTURE §10.
    const readout = currentReception(ritual);
    kit.setReception({
      clarity: readout.clarity,
      hiss: readout.hiss,
      lift: readout.lift,
      bleed: readout.bleed,
      // The SM-01's compressor is already folded into this by the simulation.
      hum: readout.hum,
      detune: readout.detune,
      halfWidth: radio.bands[radio.band].halfWidth,
      volume: radio.volume,
      band: radio.band,
    });

    if (radio.on) {
      this.syncStation(kit, 'primary', this.tuned, radio, readout.stationId);
      // Only bother synthesising the neighbour when it is actually audible.
      this.syncStation(kit, 'bleed', this.bled, radio, readout.bleed > 0.08 ? readout.bleedFromId : null);
      kit.hearBehind(this.behind(ritual, readout.stationId));
    }

    let cue: AudioCue | null = null;
    for (const event of this.radioEvents.take(ritual.radioEvents, this.radioScratch)) {
      // `locked` and `segment` are the two moments where what you are hearing
      // changes into something else describable. A pause is not.
      if (event.kind === 'locked' || (event.kind === 'segment' && radio.reception.segmentLabel)) {
        const line = describeReception(radio);
        if (line) cue = { kind: 'radio', text: line };
      }
    }
    return cue;
  }

  /** The one that somebody left on, which stands where it gets one station well and is never touched but to be switched off. */
  private updateOtherSet({ otherSet, radio }: RitualState): void {
    const kit = this.engine?.otherRadio;
    if (!kit) return;
    // At another campsite there is none, and the one before had one.
    const on = otherSet?.on ?? false;
    if (kit.powered !== on) {
      forget(this.onTheOther);
      if (on) kit.setReception({ ...LEFT_ON, hiss: 1 - LEFT_ON.clarity, hum: 0.2, band: radio.stations.find(({ spec }) => spec.id === otherSet!.station)?.spec.band ?? 'fm' });
      kit.setPower(on);
    }
    if (on) this.syncStation(kit, 'primary', this.onTheOther, radio, otherSet!.station);
  }

  /** Push a station's current block into one of a receiver's two slots, from where the station has got to. */
  private syncStation(kit: RadioKit, slot: 'primary' | 'bleed', has: HasOn, radio: RadioState, stationId: string | null): void {
    if (!stationId) {
      if (has.station !== null) {
        kit.playSegment(slot, null);
        forget(has);
      }
      return;
    }

    const segment = currentSegment(radio, stationId);
    if (!segment) return;
    const into = segmentProgress(radio, stationId);
    if (stationId === has.station && segment.index === has.index) {
      // A page that nobody was looking at stands still, and what is heard from it does not.
      const heard = kit.intoIt(slot);
      if (heard === null || Math.abs(heard - into) < OUT_OF_STEP_S) return;
    }

    kit.playSegment(slot, {
      kind: segment.kind,
      // Straight from the simulation: this is the whole reason it hands one over.
      seed: segment.seed >>> 0,
      // Stable per station, so an ident is the same sting every time it airs.
      stationSeed: hashSeed(`station:${stationId}`),
      intensity: segment.intensity,
      durationSeconds: segment.durationSeconds,
      sounds: segment.sounds,
      what: particularsOf(segment),
      into,
    });
    has.station = stationId;
    has.index = segment.index;
  }

  /** What is taking place on the station that they have on, if anything is, and how far into it that is. */
  private behind(ritual: RitualState, stationId: string | null): Behind | null {
    for (const one of ritual.discovery.happenings) {
      if (one.waits || !one.onAir || one.onAir.station !== stationId) continue;
      if (one.onAir.during) return { score: IN_THE_ROOM, into: one.seconds, loud: 1, upToHz: 1300 };
      if (!one.onAir.besides) continue;
      // The other station is on over there too, and it takes that long to get here.
      const then = segmentAgo(ritual.radio, one.onAir.besides, SECONDS_LATE);
      if (!then?.segment.sounds) continue;
      const { segment, into } = then;
      if (this.late?.index !== segment.index) this.late = { index: segment.index, score: SCORES[segment.sounds!](segment.seed >>> 0, segment.durationSeconds, { ...particularsOf(segment), station: hashSeed(`station:${one.onAir.besides}`) }) };
      return { score: this.late.score, into, loud: 0.8, upToHz: 1900 };
    }
    return null;
  }

  /* -------------------------------------------------------------- wildlife */

  private updateWildlife(ritual: RitualState): AudioCue | null {
    const kit = this.engine?.wildlife;
    if (!kit) return null;

    // Continuous: where everything is, and what it is doing.
    const animals = animalsPresentInto(ritual, this.presentScratch);
    const floor = inWeather(floorOf(this.campsite?.spec.ground), ritual.weather);
    this.animalScratch.length = 0;
    for (const animal of animals) {
      this.animalScratch.push({
        id: animal.individual.id,
        speciesId: animal.species.id,
        shyness: animal.species.shyness,
        curiosity: animal.species.curiosity,
        x: animal.position.x,
        y: animal.position.y,
        z: animal.position.z,
        distanceM: animal.distanceM,
        phase: animal.phase,
        alarm: animal.alarm,
        interest: animal.interest,
        on: goesOn(animal, floor),
        moving: (animal.way?.stretches.length ?? 0) > 0,
      });
    }
    // Nobody else has anything to say while one of them is answering.
    kit.setAnimals(this.animalScratch, hushIn(ritual), ritual.presence.position);

    // The machine stopped a moment ago, and somebody up in the pine had been listening.
    let cue: AudioCue | null = null;
    if (this.finishedAt !== null && (this.engine?.context?.currentTime ?? 0) > this.finishedAt + THINKS_ABOUT_IT_S) {
      this.finishedAt = null;
      const mimic = this.animalScratch.find(({ speciesId, alarm }) => creatureOf(speciesId).afterMachine && alarm < 0.6);
      if (mimic && kit.call(mimic, undefined, creatureOf(mimic.speciesId).afterMachine) > 0) cue = { kind: 'wildlife', text: '[a tap dripping, where there is no tap]' };
    }

    const signals = wildlifeSignals(ritual.wildlife);
    if (signals.watched !== this.watchedNow || signals.watched) {
      const watcher = animals.find((animal) => animal.phase === 'watching' && animal.species.shyness > 0.6);
      kit.setWatched(
        signals.watched,
        watcher?.position.x ?? 0,
        watcher?.position.y ?? 0,
        watcher?.position.z ?? -5,
      );
      this.watchedNow = signals.watched;
    }

    // Edge-triggered: the log is a rolling readout, so only what is new plays.
    for (const event of this.wildlifeEvents.take(ritual.wildlifeEvents, this.wildlifeScratch)) {
      const animal = animals.find((candidate) => candidate.individual.id === event.individualId);
      const x = animal?.position.x ?? event.position.x;
      const y = animal?.position.y ?? event.position.y;
      const z = animal?.position.z ?? event.position.z;
      const distanceM = animal?.distanceM ?? Math.hypot(x, z);
      const it = { id: event.individualId, speciesId: event.speciesId, x, y, z, distanceM, on: animal ? goesOn(animal, floor) : ('nothing' as const), alarm: animal?.alarm ?? 0 };

      switch (event.kind) {
        case 'appeared': {
          // Announcing itself, once, from wherever it came out of the dark, or being heard to come.
          const said = kit.call(it) > 0;
          /*
           * Not named yet. It appeared twenty metres out in the dark and its
           * eyeshine is a pixel at most; a species subtitle at this moment was
           * a label on an empty picture. What you get is what you heard, and
           * nobody heard a glider land, or the first of the fireflies.
           */
          if (said || kit.move(it, 0.7) > 0) cue = { kind: 'wildlife', text: `[${(said && creatureOf(it.speciesId).heard) || 'something'}, out past the firelight]` };
          break;
        }
        case 'startled':
          kit.startle(it);
          break;
        case 'took-object':
          kit.tookObject(it, floor);
          break;
        case 'brought-object':
          // What it was is there to be looked at.
          if (kit.putDown(it) > 0) cue = { kind: 'wildlife', text: '[something small, put down on wood]' };
          break;
        case 'investigated':
          kit.move(it, 0.45);
          break;
        case 'settled':
          // Now it has come in and stayed long enough to be looked at, it
          // has a name.
          cue = { kind: 'wildlife', text: describeSighting(event) };
          break;
        case 'left-trace':
        case 'departed':
        default:
          // Nothing of their own: settling is the *absence* of noise, a trace is
          // a mark rather than a sound, and a departure is already covered by
          // the movement the animal makes on its way out.
          break;
      }
    }
    return cue;
  }

  private playMachineEvent(event: MachineEvent): void {
    const kit = this.engine?.machine;
    if (!kit) return;
    switch (event) {
      case 'latch-clunk':
      case 'latch-release':
        kit.latchClunk();
        break;
      case 'switch-detent':
        kit.switchDetent();
        break;
      case 'lever-throw':
        kit.leverThrow();
        break;
      // It is what is at the bottom of the lever.
      case 'relay-1':
        kit.relayClick(0, (this.engine?.context?.currentTime ?? 0) + LEVER_TRAVEL_S);
        break;
      case 'relay-2':
        kit.relayClick(1);
        break;
      case 'relay-3':
        kit.relayClick(2);
        break;
      case 'refrigerant-flow':
        kit.refrigerantFlow();
        break;
      // The pull-down beats. A stage thermostat clicking out is a relay by any
      // other name, and a bleed-down before changeover is refrigerant moving —
      // so both are voiced from the existing kit rather than waiting on their
      // own synthesis. They are distinct *events* in the model, which is what
      // matters; giving them their own voices later changes nothing here.
      case 'thermostat-click':
        kit.relayClick(1);
        break;
      case 'pressure-equalise':
        kit.refrigerantFlow();
        break;
      case 'completion-tone':
        kit.completionTone();
        break;
      case 'door-seal':
        kit.doorShut();
        break;
      case 'door-open':
        kit.doorOpen();
        break;
      case 'vapour-release':
        kit.vaporRelease();
        break;
      case 'beep-confirm':
        kit.beep('confirm');
        break;
      case 'beep-reject':
        kit.beep('deny');
        break;
      default:
        break;
    }
  }

  /**
   * A footstep, which the game has been computing and not playing.
   *
   * `FoleyKit.footstep` has always existed, with five materials and their own
   * grain specs, and nothing ever called it. `cameraMotion.ts` reports a
   * `footfall` on the frame a stride bottoms out, under a comment reading
   * "Reported rather than acted on, so the audio layer can put a footstep
   * exactly there" — and no code outside that file read the flag. Measured
   * before this: a fifteen-second render of a player walking at 1.4 m/s put
   * the foley bus at exact digital silence and the whole mix within 0.01 dB of
   * standing still.
   *
   * Separate from `playFoley` rather than another member of its union, because
   * a footstep is the one foley sound that takes arguments: what you are
   * walking on and how hard you landed. Flattening those into a name would
   * have meant five names and no intensity.
   */
  playFootstep(material: FootstepMaterial, intensity = 1, creaks = false): void {
    this.engine?.foley?.footstep(material, intensity);
    if (creaks) this.engine?.foley?.creak(intensity);
  }

  /** Something going into the water, `size` 0..1, so many metres away. */
  playPlop(size: number, metres = 0): void {
    this.engine?.foley?.plop(size, 1 / (1 + metres / 9));
  }

  /** A stone out over the water, so many metres away: it has touched it at that speed and gone on, or it has gone in. There is nothing in the way of it. */
  playStone(went: 'on' | 'in', speedMs: number, metres: number, ruffled = 0): void {
    const loud = 1 / (1 + metres / 16);
    if (went === 'on') this.engine?.foley?.skip((speedMs - 3) / 13, loud, ruffled);
    else this.engine?.foley?.plop(0.55, 1.6 * loud);
  }

  playFoley(sound: FoleySound): void {
    const foley = this.engine?.foley;
    if (!foley) return;
    switch (sound) {
      case 'blow-out':
        foley.blowOut();
        break;
      case 'graham-snap':
      case 'bite':
        foley.grahamSnap();
        break;
      case 'chocolate-fracture':
        foley.chocolateFracture();
        break;
      case 'squish':
        foley.squish();
        break;
      case 'stick':
        foley.stickHandling();
        break;
      case 'drips':
        foley.drips();
        break;
      case 'flick':
        foley.flick();
        break;
      case 'bottle-cap':
        foley.bottleCap();
        break;
      default:
        break;
    }
  }

  dispose(): void {
    void this.engineValue?.close();
    this.engineValue = null;
    this.started = false;
    this.radioOn = false;
    this.radioBand = null;
    forget(this.tuned);
    forget(this.bled);
    forget(this.onTheOther);
    this.late = null;
    this.watchedNow = false;
    this.finishedAt = null;
    this.radioEvents.reset();
    this.wildlifeEvents.reset();
    this.soakEvents.reset();
    this.airOf = null;
    this.wasSeated = false;
    this.soakOf = null;
    this.railOf = null;
    this.sheetEvents.reset();
    this.shadowEvents.reset();
    this.registerEvents.reset();
    this.listeningEvents.reset();
    this.whistleEvents.reset();
    this.railEvents.reset();
    this.sheetOf = null;
  }
}
