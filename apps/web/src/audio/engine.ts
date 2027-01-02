/**
 * `AudioEngine` — the single entry point for the game.
 *
 * Lifecycle: constructing an engine touches nothing. No AudioContext exists
 * until `resume()` is called from a real user gesture, which is both what
 * browsers require and what makes the whole module importable in Node. Volumes,
 * mute, the reduced-intensity flag and the ambience profile can all be set
 * before the context exists and are applied when the graph is built.
 *
 * Graph:
 *
 *   layer -> [spatial emitter] -> bus gain -+-> master gain -> limiter -> out
 *                                           |
 *                                           +-> reverb send -> convolver ---^
 *
 * The limiter is a safety net, not a mix tool: it exists so that no combination
 * of simulation state can produce a painful peak.
 */

import type { Indoors } from '@somemore/sim';
import type { AmbienceProfile, ReverbCharacter } from './ambience.js';
import { DEFAULT_AMBIENCE_PROFILE, NightAmbience } from './ambience.js';
import { FarKit } from './far.js';
import { InsectChorus } from './insects.js';
import { WaterBed } from './water.js';
import type { NoiseBankOptions } from './buffers.js';
import { NoiseBank } from './buffers.js';
import type { BusName, MixerSnapshot } from './buses.js';
import { BUS_NAMES, MixerState } from './buses.js';
import type { AudioContextFactory } from './context.js';
import { createAudioContext, isAudioContextSupported, safeDisconnect } from './context.js';
import type { FireAudioState, FireBedOptions } from './fire.js';
import { FireBed } from './fire.js';
import type { FoleyOptions, SizzleState } from './foley.js';
import { CallingKit, Echoes } from './calling.js';
import { FallingBed, type FallingState } from './falling.js';
import { FoleyKit } from './foley.js';
import { ImpulseCache, type SpaceType } from './impulse.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import type { MachineKitOptions } from './machine.js';
import { MachineKit } from './machine.js';
import type { RadioKitOptions } from './radio.js';
import { PagesKit } from './pages.js';
import { MothSheetKit } from './mothsheet.js';
import { ShadowPlayKit } from './shadowplay.js';
import { RegisterKit } from './register.js';
import { ListeningKit } from './listening.js';
import { WhistleKit } from './whistle.js';
import { RailKit } from './rail.js';
import { SoakKit } from './soak.js';
import { RadioKit } from './radio.js';
import type { ReverbOptions } from './reverb.js';
import { DEFAULT_REVERB_SENDS, ReverbBus } from './reverb.js';
import type { Rng } from './rng.js';
import { createRng, hashSeed } from './rng.js';
import type { SpatialOptions, SpatialQuality, Vec3 } from './spatial.js';
import { SpatialEmitter, updateListener } from './spatial.js';
import type { WildlifeKitOptions } from './wildlife.js';
import { WildlifeKit } from './wildlife.js';

export type EngineStatus = 'idle' | 'running' | 'suspended' | 'closed' | 'unsupported';

export interface AudioEngineOptions {
  /** Injected for tests, or to pin a sample rate. Defaults to the platform constructor. */
  contextFactory?: AudioContextFactory;
  sampleRate?: number;
  /** Number or string; strings are hashed. Makes a campsite sound identical everywhere. */
  seed?: number | string;
  spatialQuality?: SpatialQuality;
  /** Place the fire and the machine in 3D rather than connecting them dry to their bus. */
  spatialiseLayers?: boolean;
  ambienceProfile?: AmbienceProfile;
  reverb?: Partial<ReverbOptions>;
  mixer?: Partial<MixerSnapshot>;
  noiseBank?: Partial<NoiseBankOptions>;
  fire?: Partial<FireBedOptions>;
  machine?: Partial<MachineKitOptions>;
  foley?: Partial<FoleyOptions>;
  radio?: Partial<RadioKitOptions>;
  wildlife?: Partial<WildlifeKitOptions>;
  /** Internal scheduling timer, in ms. 0 disables it so a host can drive `pump` itself. */
  pumpIntervalMs?: number;
}

/** Limiter settings. The reduced-intensity variant clamps harder and earlier. */
/** Default RNG seed when the host does not supply one. */
const DEFAULT_SEED = hashSeed('some-more');

/**
 * Somewhere with a roof on: how much of its own ring it has, how much is taken
 * off the top of what comes in from outside, and whether the rain is heard on it.
 */
export type Under = Indoors['of'];
const IN_A: Readonly<Record<Under, { readonly wet: number; readonly doorDb: number; readonly roof: number }>> = {
  hut: { wet: 0.44, doorDb: -15, roof: 1 },
  // Charcoal and rot, which ring about as much as a coat does, and a hundred and fifty feet of roof.
  tree: { wet: 0.2, doorDb: -10, roof: 0 },
};
const BY_THE_DOOR_HZ = 700;
/** And by so much of that the other way, for something in there that has its face to the door. */
const OUT_BY_THE_DOOR = 0.6;
/**
 * How many times as loud a set is as its own circuit, which is what somebody
 * has put down beside them to listen to. Without it the one on the log was
 * twenty-four decibels under the fire, turned right up, and nobody had heard it.
 */
const SET_IS_LOUD = 10;
/** What is not in there with them. */
const OUT_THERE: readonly BusName[] = ['ambience', 'fire', 'machine'];

/** A set somewhere: what comes out of it, where that is, and what there is between it and whoever is listening. */
interface ASet {
  readonly kit: RadioKit;
  readonly emitter: SpatialEmitter | null;
  readonly wall: BiquadFilterNode;
  readonly at: [x: number, y: number, z: number];
  under: Under | null;
}

const LIMITER_NORMAL = { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.25 };
const LIMITER_REDUCED = { threshold: -16, knee: 12, ratio: 20, attack: 0.001, release: 0.4 };

export class AudioEngine {
  readonly mixer: MixerState;
  private readonly options: AudioEngineOptions;
  private readonly seed: number;
  private readonly impulses = new ImpulseCache();

  private ctx: AudioContext | null = null;
  private rngValue: Rng;
  private bank: NoiseBank | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private busGains: Partial<Record<BusName, GainNode>> = {};
  /** What each of those out there comes in by. */
  private doors: Partial<Record<BusName, BiquadFilterNode>> = {};
  private under: Under | null = null;
  private reverbBus: ReverbBus | null = null;
  /** What goes straight into that of whatever is a long way off. */
  private fromAfar: GainNode | null = null;
  private fireLayer: FireBed | null = null;
  private ambienceLayer: NightAmbience | null = null;
  private waterLayer: WaterBed | null = null;
  private insectLayer: InsectChorus | null = null;
  private farLayer: FarKit | null = null;
  private machineLayer: MachineKit | null = null;
  private foleyLayer: FoleyKit | null = null;
  /** Theirs, and one that somebody else left on. */
  private ownSet: ASet | null = null;
  private otherSet: ASet | null = null;
  private depsTo: ((destination: AudioNode) => LayerDeps) | null = null;
  private wildlifeLayer: WildlifeKit | null = null;
  private fallingLayer: FallingBed | null = null;
  private soakLayer: SoakKit | null = null;
  private mothSheetLayer: MothSheetKit | null = null;
  private shadowPlayLayer: ShadowPlayKit | null = null;
  private registerLayer: RegisterKit | null = null;
  private listeningLayer: ListeningKit | null = null;
  private callingLayer: CallingKit | null = null;
  private whistleLayer: WhistleKit | null = null;
  private railLayer: RailKit | null = null;
  private echoesValue: Echoes | null = null;
  private pagesLayer: PagesKit | null = null;
  private fireEmitterValue: SpatialEmitter | null = null;
  private machineEmitterValue: SpatialEmitter | null = null;
  private readonly emitters = new Set<SpatialEmitter>();
  private readonly pumpables: PumpableLayer[] = [];
  private pumpTimer: ReturnType<typeof setInterval> | null = null;
  private statusValue: EngineStatus = 'idle';
  private ambienceProfileValue: AmbienceProfile;
  private unsubscribeMixer: (() => void) | null = null;

  constructor(options: AudioEngineOptions = {}) {
    this.options = options;
    this.seed = typeof options.seed === 'string' ? hashSeed(options.seed) : (options.seed ?? DEFAULT_SEED);
    this.rngValue = createRng(this.seed);
    this.mixer = new MixerState(options.mixer);
    this.ambienceProfileValue = options.ambienceProfile ?? DEFAULT_AMBIENCE_PROFILE;
  }

  /* ------------------------------------------------------------ inspection */

  get status(): EngineStatus {
    return this.statusValue;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get initialized(): boolean {
    return this.ctx !== null;
  }

  static get supported(): boolean {
    return isAudioContextSupported();
  }

  get fire(): FireBed | null {
    return this.fireLayer;
  }

  /** The wind, and what it is in. */
  get ambience(): NightAmbience | null {
    return this.ambienceLayer;
  }

  /** The creek, or the sea, or whatever it is, from where that is. */
  get water(): WaterBed | null {
    return this.waterLayer;
  }

  /** Whatever sings all night. */
  get insects(): InsectChorus | null {
    return this.insectLayer;
  }

  /** What is heard a long way off, once in a while. All three of these are on the `ambience` bus with the wind. */
  get far(): FarKit | null {
    return this.farLayer;
  }

  get machine(): MachineKit | null {
    return this.machineLayer;
  }

  get foley(): FoleyKit | null {
    return this.foleyLayer;
  }

  /**
   * The camp radio.
   *
   * It shares the `ambience` bus rather than owning one: the radio is part of
   * the campsite's soundscape, it already has a diegetic volume knob of its
   * own (`RadioState.volume`), and one more fader in the settings screen would
   * be a knob to explain rather than a knob anyone wants.
   */
  get radio(): RadioKit | null {
    return this.ownSet?.kit ?? null;
  }

  /** And the one that somebody left on, where there is one. */
  get otherRadio(): RadioKit | null {
    return this.otherSet?.kit ?? null;
  }

  /** Calls, movement and the watched presence. Also on the `ambience` bus. */
  get wildlife(): WildlifeKit | null {
    return this.wildlifeLayer;
  }

  /** Somebody's own voice, let go of. */
  get calling(): CallingKit | null {
    return this.callingLayer;
  }

  /** A blade of grass between two thumbs, and the cow. */
  get whistle(): WhistleKit | null {
    return this.whistleLayer;
  }

  get rail(): RailKit | null {
    return this.railLayer;
  }

  /** What this place sends back whole. */
  get echoes(): Echoes | null {
    return this.echoesValue;
  }

  /** Rain, snow and thunder. On the `ambience` bus with the wind they come on. */
  get falling(): FallingBed | null {
    return this.fallingLayer;
  }

  /** The box at Ashfall. The pipe is on the `ambience` bus, and what is done to it on `foley`. */
  get soak(): SoakKit | null {
    return this.soakLayer;
  }

  /** The sheet at Pine Hollow. Who is on it is on the `ambience` bus, and hanging it is on `foley`. */
  get mothSheet(): MothSheetKit | null {
    return this.mothSheetLayer;
  }

  /** What answers a shadow at Lantern Mesa. All of it is out there, on the `ambience` bus. */
  get shadowPlay(): ShadowPlayKit | null {
    return this.shadowPlayLayer;
  }

  /** The tin at Meltwater Cirque, and the book in it, on `foley`: all of it is in their hands. */
  get register(): RegisterKit | null {
    return this.registerLayer;
  }

  /** The wall at Foxglove Fells, and what is out on the moor. It is all the wind's doing, and on the `ambience` bus with that. */
  get listening(): ListeningKit | null {
    return this.listeningLayer;
  }

  /** Paper and keys, and the only thing on the `ui` bus. */
  get pages(): PagesKit | null {
    return this.pagesLayer;
  }

  get reverb(): ReverbBus | null {
    return this.reverbBus;
  }

  get rng(): Rng {
    return this.rngValue;
  }

  /** The `GainNode` for a bus, or null before the graph exists. */
  busInput(bus: BusName): GainNode | null {
    return this.busGains[bus] ?? null;
  }

  get fireEmitter(): SpatialEmitter | null {
    return this.fireEmitterValue;
  }

  get machineEmitter(): SpatialEmitter | null {
    return this.machineEmitterValue;
  }

  get radioEmitter(): SpatialEmitter | null {
    return this.ownSet?.emitter ?? null;
  }

  /* -------------------------------------------------------------- lifecycle */

  /**
   * Create the context if needed and start (or restart) audio. Must be called
   * from a user gesture the first time. Returns false when WebAudio is
   * unavailable — the game must remain fully playable in that case.
   */
  async resume(): Promise<boolean> {
    if (!this.ctx) {
      const factory = this.options.contextFactory ?? createAudioContext;
      const created = factory(this.options.sampleRate ? { sampleRate: this.options.sampleRate } : undefined);
      if (!created) {
        this.statusValue = 'unsupported';
        return false;
      }
      this.ctx = created;
      this.build(created);
    }
    const ctx = this.ctx;
    if (typeof ctx.resume === 'function' && ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        /* the browser may still be waiting for a gesture */
      }
    }
    this.statusValue = ctx.state === 'suspended' ? 'suspended' : 'running';
    this.startPumpTimer();
    return this.statusValue === 'running';
  }

  async suspend(): Promise<void> {
    this.stopPumpTimer();
    const ctx = this.ctx;
    if (!ctx) return;
    if (typeof ctx.suspend === 'function' && ctx.state === 'running') {
      try {
        await ctx.suspend();
      } catch {
        /* ignore */
      }
    }
    this.statusValue = 'suspended';
  }

  /** Tear everything down. The engine can be `resume()`d again afterwards. */
  async close(): Promise<void> {
    this.stopPumpTimer();
    this.unsubscribeMixer?.();
    this.unsubscribeMixer = null;
    this.fireLayer?.dispose();
    this.ambienceLayer?.dispose();
    this.waterLayer?.dispose();
    this.insectLayer?.dispose();
    this.farLayer?.dispose();
    this.machineLayer?.dispose();
    this.foleyLayer?.dispose();
    this.ownSet?.kit.dispose();
    this.otherSet?.kit.dispose();
    this.wildlifeLayer?.dispose();
    this.fallingLayer?.dispose();
    this.soakLayer?.dispose();
    this.mothSheetLayer?.dispose();
    this.shadowPlayLayer?.dispose();
    this.registerLayer?.dispose();
    this.listeningLayer?.dispose();
    this.callingLayer?.dispose();
    this.whistleLayer?.dispose();
    this.railLayer?.dispose();
    this.echoesValue?.dispose();
    for (const emitter of this.emitters) emitter.dispose();
    this.emitters.clear();
    this.reverbBus?.dispose();
    for (const bus of BUS_NAMES) {
      safeDisconnect(this.busGains[bus]);
      safeDisconnect(this.doors[bus]);
    }
    safeDisconnect(this.masterGain);
    safeDisconnect(this.limiter);
    this.bank?.dispose();

    this.fireLayer = null;
    this.ambienceLayer = null;
    this.waterLayer = null;
    this.insectLayer = null;
    this.farLayer = null;
    this.machineLayer = null;
    this.foleyLayer = null;
    this.ownSet = null;
    this.otherSet = null;
    this.depsTo = null;
    this.wildlifeLayer = null;
    this.fallingLayer = null;
    this.soakLayer = null;
    this.mothSheetLayer = null;
    this.shadowPlayLayer = null;
    this.registerLayer = null;
    this.listeningLayer = null;
    this.callingLayer = null;
    this.whistleLayer = null;
    this.railLayer = null;
    this.echoesValue = null;
    this.pagesLayer = null;
    this.fireEmitterValue = null;
    this.machineEmitterValue = null;
    this.reverbBus = null;
    this.fromAfar = null;
    this.busGains = {};
    this.doors = {};
    this.masterGain = null;
    this.limiter = null;
    this.bank = null;
    this.pumpables.length = 0;

    const ctx = this.ctx;
    this.ctx = null;
    this.statusValue = 'closed';
    if (ctx && typeof ctx.close === 'function') {
      try {
        await ctx.close();
      } catch {
        /* already closed */
      }
    }
  }

  private build(ctx: AudioContext): void {
    this.rngValue = createRng(this.seed);
    this.bank = new NoiseBank(ctx, this.options.noiseBank);

    this.limiter = ctx.createDynamicsCompressor();
    this.applyLimiterSettings();
    this.limiter.connect(ctx.destination);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.mixer.masterGain();
    this.masterGain.connect(this.limiter);

    for (const bus of BUS_NAMES) {
      const gain = ctx.createGain();
      gain.gain.value = this.mixer.busGain(bus);
      this.busGains[bus] = gain;
      if (OUT_THERE.includes(bus)) {
        // Level, this does nothing at all to what goes through it.
        const door = ctx.createBiquadFilter();
        door.type = 'highshelf';
        door.frequency.value = BY_THE_DOOR_HZ;
        door.gain.value = this.under ? IN_A[this.under].doorDb : 0;
        gain.connect(door);
        door.connect(this.masterGain);
        this.doors[bus] = door;
      } else gain.connect(this.masterGain);
    }

    this.reverbBus = new ReverbBus(
      ctx,
      this.masterGain,
      { ...this.ring, ...this.options.reverb },
      this.impulses,
    );
    for (const bus of BUS_NAMES) {
      const from = this.doors[bus] ?? this.busGains[bus];
      if (from) this.reverbBus.createSend(bus, from, DEFAULT_REVERB_SENDS[bus]);
    }

    const spatialise = this.options.spatialiseLayers !== false;
    const spatialOptions: Partial<SpatialOptions> = { panningModel: this.options.spatialQuality ?? 'auto' };

    const fireBusInput = this.busGains.fire;
    const machineBusInput = this.busGains.machine;
    let fireDestination: AudioNode | undefined = fireBusInput;
    let machineDestination: AudioNode | undefined = machineBusInput;

    if (spatialise && fireBusInput) {
      this.fireEmitterValue = new SpatialEmitter(ctx, fireBusInput, { ...spatialOptions, refDistance: 1.5, maxDistance: 40 });
      this.emitters.add(this.fireEmitterValue);
      fireDestination = this.fireEmitterValue.input;
    }
    if (spatialise && machineBusInput) {
      this.machineEmitterValue = new SpatialEmitter(ctx, machineBusInput, { ...spatialOptions, refDistance: 2, maxDistance: 55 });
      this.emitters.add(this.machineEmitterValue);
      machineDestination = this.machineEmitterValue.input;
    }

    const ambienceBus = this.busGains.ambience;
    if (ambienceBus) this.echoesValue = new Echoes(ctx, ambienceBus, this.options.spatialQuality ?? 'auto');
    /*
     * However far off something is, it goes round the place as much as it ever
     * did, and it is only what comes straight here that there is less of.
     */
    const away = ctx.createGain();
    if (ambienceBus) away.connect(ambienceBus);
    this.fromAfar = this.reverbBus.createSend('ambience', away, 1);
    if (this.fromAfar) this.fromAfar.gain.value = this.afar;
    const deps = (destination: AudioNode): LayerDeps => ({
      ctx,
      destination,
      bank: this.bank as NoiseBank,
      rng: this.rngValue,
      mixer: this.mixer,
      ...(this.echoesValue ? { carries: this.echoesValue.input } : {}),
    });
    this.depsTo = deps;

    if (fireDestination) {
      this.fireLayer = new FireBed(deps(fireDestination), this.options.fire);
      this.pumpables.push(this.fireLayer);
    }
    if (ambienceBus) {
      this.ambienceLayer = new NightAmbience(deps(ambienceBus), this.ambienceProfileValue);
      this.waterLayer = new WaterBed(deps(ambienceBus));
      this.insectLayer = new InsectChorus(deps(ambienceBus));
      this.farLayer = new FarKit(deps(away), this.options.spatialQuality ?? 'auto');
      this.pumpables.push(this.waterLayer, this.insectLayer);
    }
    if (machineDestination) {
      this.machineLayer = new MachineKit(deps(machineDestination), this.options.machine);
      this.pumpables.push(this.machineLayer);
    }
    const foleyBus = this.busGains.foley;
    if (foleyBus) {
      this.foleyLayer = new FoleyKit(deps(foleyBus), this.options.foley);
      this.pumpables.push(this.foleyLayer);
      if (ambienceBus) {
        this.callingLayer = new CallingKit(deps(foleyBus), away, { panningModel: this.options.spatialQuality ?? 'auto' });
        this.whistleLayer = new WhistleKit(deps(foleyBus), away, this.options.spatialQuality ?? 'auto');
        this.railLayer = new RailKit(deps(foleyBus), ambienceBus, this.options.spatialQuality ?? 'auto');
      }
    }

    if (ambienceBus) {
      this.ownSet = this.aSet(1.2);

      // Wildlife owns its own emitters — every animal is somewhere different —
      // so it is handed the bus directly.
      this.wildlifeLayer = new WildlifeKit(deps(away), {
        panningModel: this.options.spatialQuality ?? 'auto',
        ...this.options.wildlife,
      });
      this.pumpables.push(this.wildlifeLayer);

      this.shadowPlayLayer = new ShadowPlayKit(deps(away), this.options.spatialQuality ?? 'auto');
      this.listeningLayer = new ListeningKit(deps(ambienceBus), this.options.spatialQuality ?? 'auto');

      this.fallingLayer = new FallingBed(deps(ambienceBus), foleyBus);
      this.fallingLayer.setState({ roof: this.under ? IN_A[this.under].roof : 0 });
      this.pumpables.push(this.fallingLayer);

      if (foleyBus) {
        this.soakLayer = new SoakKit(deps(ambienceBus), foleyBus, this.options.spatialQuality ?? 'auto');
        this.mothSheetLayer = new MothSheetKit(deps(ambienceBus), foleyBus, this.options.spatialQuality ?? 'auto');
        this.pumpables.push(this.soakLayer, this.mothSheetLayer);
        this.registerLayer = new RegisterKit(deps(foleyBus));
      }
    }
    const uiBus = this.busGains.ui;
    if (uiBus) this.pagesLayer = new PagesKit(deps(uiBus));

    this.unsubscribeMixer = this.mixer.subscribe((change) => this.onMixerChange(change));
  }

  /**
   * The radio is an object in the world, so it is placed like one. `fillsM` is
   * how far it is from it to where it begins to be less loud: a small room that
   * it is in the corner of is full of it, and it comes out of the door as that.
   */
  private aSet(fillsM: number): ASet | null {
    const { ctx, depsTo } = this;
    const bus = this.busGains.ambience;
    if (!ctx || !bus || !depsTo) return null;
    const wall = ctx.createBiquadFilter();
    wall.type = 'highshelf';
    wall.frequency.value = BY_THE_DOOR_HZ;
    wall.gain.value = 0;
    let emitter: SpatialEmitter | null = null;
    if (this.options.spatialiseLayers !== false) {
      emitter = new SpatialEmitter(ctx, bus, { panningModel: this.options.spatialQuality ?? 'auto', refDistance: fillsM, maxDistance: 30 });
      this.emitters.add(emitter);
    }
    const loud = ctx.createGain();
    loud.gain.value = SET_IS_LOUD;
    wall.connect(loud);
    loud.connect(emitter?.input ?? bus);
    const kit = new RadioKit(depsTo(wall), this.options.radio);
    this.pumpables.push(kit);
    return { kit, emitter, wall, at: [NaN, NaN, NaN], under: null };
  }

  /**
   * All that is out there has the top taken off it as it comes in by the door.
   * A set that is in here with them has not come in by any door, and one that is
   * in there when they are not has had to come out by it.
   */
  private hearThroughWalls(): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const set of [this.ownSet, this.otherSet]) {
      if (!set) continue;
      const { under } = set;
      const db = under === this.under ? (under ? -IN_A[under].doorDb : 0) : under ? IN_A[under].doorDb * OUT_BY_THE_DOOR : 0;
      set.wall.gain.setTargetAtTime(db, now, 0.1);
    }
  }

  private onMixerChange(change: BusName | 'master' | 'mute' | 'reducedIntensity'): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (change === 'reducedIntensity') {
      this.applyLimiterSettings();
      return;
    }
    if (change === 'master' || change === 'mute') {
      this.masterGain?.gain.setTargetAtTime(this.mixer.masterGain(), now, 0.02);
      // A restore() can change every bus at once, so refresh them all.
      for (const bus of BUS_NAMES) {
        this.busGains[bus]?.gain.setTargetAtTime(this.mixer.busGain(bus), now, 0.02);
      }
      this.fromAfar?.gain.setTargetAtTime(this.afar, now, 0.02);
      return;
    }
    this.busGains[change]?.gain.setTargetAtTime(this.mixer.busGain(change), now, 0.02);
    if (change === 'ambience') this.fromAfar?.gain.setTargetAtTime(this.afar, now, 0.02);
  }

  private applyLimiterSettings(): void {
    const limiter = this.limiter;
    if (!limiter) return;
    const settings = this.mixer.reducedAudioIntensity ? LIMITER_REDUCED : LIMITER_NORMAL;
    limiter.threshold.value = settings.threshold;
    limiter.knee.value = settings.knee;
    limiter.ratio.value = settings.ratio;
    limiter.attack.value = settings.attack;
    limiter.release.value = settings.release;
  }

  /* ------------------------------------------------------------------ mixer */

  setBusVolume(bus: BusName, volume: number): void {
    this.mixer.setBusVolume(bus, volume);
  }

  getBusVolume(bus: BusName): number {
    return this.mixer.getBusVolume(bus);
  }

  setMasterVolume(volume: number): void {
    this.mixer.setMasterVolume(volume);
  }

  getMasterVolume(): number {
    return this.mixer.getMasterVolume();
  }

  setMuted(muted: boolean): void {
    this.mixer.setMuted(muted);
  }

  toggleMute(): boolean {
    return this.mixer.toggleMute();
  }

  get muted(): boolean {
    return this.mixer.muted;
  }

  /**
   * Accessibility: tames sudden loud transients. Peaks are scaled, attacks are
   * stretched, and the safety limiter clamps earlier and harder.
   */
  setReducedAudioIntensity(reduced: boolean): void {
    this.mixer.setReducedAudioIntensity(reduced);
  }

  get reducedAudioIntensity(): boolean {
    return this.mixer.reducedAudioIntensity;
  }

  snapshot(): MixerSnapshot {
    return this.mixer.snapshot();
  }

  /* --------------------------------------------------------------- content */

  get ambienceProfile(): Readonly<AmbienceProfile> {
    return this.ambienceProfileValue;
  }

  /** Swap campsite. Applies the profile's reverb space too. */
  setAmbienceProfile(profile: AmbienceProfile): void {
    this.ambienceProfileValue = profile;
    this.ambienceLayer?.setProfile(profile);
    this.rings();
  }

  /**
   * In under a roof, or out again. What is out there comes in by the door with
   * the top taken off it, and what anybody does in here has walls round it.
   */
  setIndoors(under: Under | null): void {
    if (under === this.under) return;
    this.under = under;
    const now = this.ctx?.currentTime ?? 0;
    for (const bus of OUT_THERE) this.doors[bus]?.gain.setTargetAtTime(under ? IN_A[under].doorDb : 0, now, 0.1);
    this.fallingLayer?.setState({ roof: under ? IN_A[under].roof : 0 });
    this.hearThroughWalls();
    this.rings();
  }

  /** What is round them, and how much of it there is to be heard. */
  private get ring(): Readonly<ReverbCharacter> {
    // What is a long way off rings out there, and in here it comes in by the door with everything else.
    return this.under ? { space: 'indoorSmall', wet: IN_A[this.under].wet, afar: 0 } : this.ambienceProfileValue.reverb;
  }

  /** As loud as the rest of what is out there has been turned up. */
  private get afar(): number {
    return this.ring.afar * this.mixer.busGain('ambience');
  }

  private rings(): void {
    const { space, wet } = this.ring;
    this.reverbBus?.setSpace(space);
    this.reverbBus?.setWet(wet);
    this.fromAfar?.gain.setTargetAtTime(this.afar, this.ctx?.currentTime ?? 0, 0.1);
  }

  setSpace(space: SpaceType, wet?: number): void {
    this.reverbBus?.setSpace(space);
    if (wet !== undefined) this.reverbBus?.setWet(wet);
  }

  /** Convenience passthrough; no-op before `resume()`. */
  setFireState(state: Partial<FireAudioState>): void {
    this.fireLayer?.setState(state);
  }

  setFallingState(state: Partial<FallingState>): void {
    this.fallingLayer?.setState(state);
  }

  setSizzleState(state: Partial<SizzleState>): void {
    this.foleyLayer?.setSizzleState(state);
  }

  /** Start the continuous beds. Safe to call repeatedly. */
  startBeds(): void {
    this.fireLayer?.start();
    this.ambienceLayer?.start();
    this.wildlifeLayer?.start();
    this.fallingLayer?.start();
  }

  stopBeds(): void {
    this.fireLayer?.stop();
    this.ambienceLayer?.stop();
    this.waterLayer?.place(null);
    this.insectLayer?.stop();
    this.farLayer?.stop();
    this.fallingLayer?.stop();
  }

  /* -------------------------------------------------------------- spatial */

  /** Move the listener. `forward`/`up` need not be orthonormal. */
  listenerUpdate(position: Vec3, forward: Vec3, up: Vec3): void {
    if (!this.ctx) return;
    updateListener(this.ctx, position, forward, up);
  }

  setFirePosition(x: number, y: number, z: number): void {
    this.fireEmitterValue?.setPosition(x, y, z);
  }

  setMachinePosition(x: number, y: number, z: number): void {
    this.machineEmitterValue?.setPosition(x, y, z);
  }

  /** Where a set is, and what it is in there under, if it is in anything. The other one is there from when it is first put somewhere. */
  placeRadio(which: 'own' | 'other', x: number, y: number, z: number, under: Under | null): void {
    if (which === 'other') this.otherSet ??= this.aSet(2.4);
    const set = which === 'own' ? this.ownSet : this.otherSet;
    if (!set) return;
    // Asked at every step there is, and it stands still for nearly all of them.
    if (set.at[0] !== x || set.at[1] !== y || set.at[2] !== z) {
      set.at.splice(0, 3, x, y, z);
      set.emitter?.setPosition(x, y, z);
    }
    if (set.under === under) return;
    set.under = under;
    this.hearThroughWalls();
  }

  /**
   * A positioned source on `bus`. Anything can be connected to `emitter.input`,
   * including a remote player's `MediaStream` via `attachMediaStream` — which is
   * how multiplayer spatial voice will attach to this same panner path.
   */
  createEmitter(bus: BusName, options: Partial<SpatialOptions> = {}): SpatialEmitter | null {
    const ctx = this.ctx;
    const target = this.busGains[bus];
    if (!ctx || !target) return null;
    const emitter = new SpatialEmitter(
      ctx,
      target,
      { panningModel: this.options.spatialQuality ?? 'auto', ...options },
      this.emitters.size,
    );
    this.emitters.add(emitter);
    return emitter;
  }

  releaseEmitter(emitter: SpatialEmitter): void {
    if (!this.emitters.delete(emitter)) return;
    emitter.dispose();
  }

  get emitterCount(): number {
    return this.emitters.size;
  }

  /* --------------------------------------------------------------- pumping */

  /**
   * Drive every stochastic layer's look-ahead scheduling. Called automatically
   * on a timer; a host that prefers to own the loop can pass
   * `pumpIntervalMs: 0` and call this itself. Returns the number of events
   * scheduled across all layers.
   */
  pump(now?: number): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const time = now ?? ctx.currentTime;
    let total = 0;
    for (let i = 0; i < this.pumpables.length; i += 1) {
      const layer = this.pumpables[i];
      if (layer) total += layer.pump(time);
    }
    this.reverbBus?.tidy(time);
    return total;
  }

  private startPumpTimer(): void {
    if (this.pumpTimer !== null) return;
    const interval = this.options.pumpIntervalMs ?? 60;
    if (interval <= 0) return;
    const timer = (globalThis as { setInterval?: typeof setInterval }).setInterval;
    if (typeof timer !== 'function') return;
    this.pumpTimer = timer(() => {
      this.pump();
    }, interval);
  }

  private stopPumpTimer(): void {
    if (this.pumpTimer === null) return;
    const clear = (globalThis as { clearInterval?: typeof clearInterval }).clearInterval;
    if (typeof clear === 'function') clear(this.pumpTimer);
    this.pumpTimer = null;
  }
}
