/**
 * Client store.
 *
 * Deliberately tiny and dependency-free. The simulation owns gameplay state
 * and is advanced in the render loop; React only needs to know when
 * *presentation-relevant* things change (stage, settings, Passport), so a
 * full reactive binding over 32 marshmallow patches at 60 Hz would be pure
 * waste. Scene components read simulation state directly each frame.
 */

import {
  activeTraces,
  createRitual,
  nightEpoch,
  describeSighting,
  eachOnce,
  discoveredSecrets,
  residents,
  type DiscoveryRecord,
  type RitualStage,
  type RitualState,
  type RitualWorldContent,
  type SandwichRecord,
  type Trace,
  type WayTo,
  type WeatherProfile,
  bankHearth,
  bankRegister,
  mergeFamiliarity,
  WHISTLING,
  type Hearth,
  type RegisterMemory,
} from '@somemore/sim';
import { DEFAULT_RENDER_SETTINGS, type QualityTier, type RenderSettings } from '../render/ps1.js';
import type { Said } from '../scene/said.js';

export interface AccessibilitySettings {
  /** Automatic marshmallow rotation, rad/s. 0 = manual. */
  autoRotate: number;
  /** Assembly magnetic assist, 0..1. */
  assemblyAssist: number;
  /** Subtitles for audio events. */
  subtitles: boolean;
  /** UI text scale multiplier. */
  textScale: number;
  /** Haptics on capable devices. */
  haptics: boolean;
  /** Simplified single-tap gestures. */
  simplifiedGestures: boolean;
  /**
   * Use a virtual joystick instead of tap-to-move.
   * An alternate control scheme (spec §12), not a preference for its own sake:
   * tap-to-move needs an accurate tap, which a joystick does not.
   */
  virtualJoystick: boolean;
  /** High-contrast UI. */
  highContrast: boolean;
  /** Leave the hints up, for somebody who would sooner not have to remember. */
  keepHints: boolean;
}

export const DEFAULT_ACCESSIBILITY: AccessibilitySettings = {
  autoRotate: 0,
  assemblyAssist: 0.5,
  subtitles: true,
  textScale: 1,
  haptics: true,
  simplifiedGestures: false,
  virtualJoystick: false,
  highContrast: false,
  keepHints: false,
};

export interface AudioSettings {
  master: number;
  ambience: number;
  fire: number;
  machine: number;
  foley: number;
  ui: number;
  voice: number;
  muted: boolean;
  reducedIntensity: boolean;
}

export const DEFAULT_AUDIO: AudioSettings = {
  master: 0.8,
  ambience: 0.7,
  fire: 0.8,
  machine: 0.9,
  foley: 0.8,
  ui: 0.6,
  voice: 1,
  muted: false,
  reducedIntensity: false,
};

/**
 * A saved photo.
 *
 * `dataUrl` is the local copy and the source of truth until an upload lands.
 * Once `remoteId` is set the bytes are safely in object storage, `url` points
 * at them, and the data URL is dropped — which is what lets the Passport keep
 * more photographs than `localStorage` could ever have held.
 */
export interface PassportPhoto {
  id: string;
  /** The local copy. Empty once the bytes live somewhere better. */
  dataUrl: string;
  caption: string;
  takenAt: number;
  environmentId: string;
  stage: RitualStage;
  /** Server-side photo id, once the upload succeeded. */
  remoteId?: string;
  /** Where to fetch it. Relative to the API today; a CDN origin later. */
  url?: string;
}

export interface PassportEntry {
  id: string;
  sandwich: SandwichRecord;
  photoId?: string;
  note?: string;
  savedAt: number;
}

/** How many of them came out of this one machine. Each has the number on it of the one that made it. */
export const madeBy = (serial: string, entries: readonly PassportEntry[]): number => entries.filter(({ sandwich }) => sandwich.machine.serial === serial).length;

/**
 * What a campsite remembers about a player, and a player about a campsite.
 *
 * This is the local half of the significance model (spec §6): the world does
 * not reset between visits, so the fourth time you come back to Pine Hollow
 * the fox that has seen you three times before behaves like it has. Nothing
 * here is a score or a completion state — `visits` is an ordinal, `secrets`
 * is what you happened to notice, and `traces` carry only the disposition the
 * significance model chose, never the value behind it (§6.4).
 */
export interface CampsiteMemory {
  campsiteSeed: string;
  environmentId: string;
  /** How many times this player has arrived here. 1 on the first night. */
  visits: number;
  lastVisitAt: number;
  /**
   * The pit as this player left it.
   *
   * The one piece of campsite memory that is a *physical* thing rather than a
   * record of what happened: coals, the ash raked over them, the wood not
   * burnt. Absent on a campsite last visited before this existed, which reads
   * as a pit nobody has used — the right answer, and the reason it is optional
   * rather than backfilled with a guess.
   */
  hearth?: Hearth;
  /**
   * What has been put in the book in the tin, by them and by whoever has been
   * since. Only where there is one, and only on this device: it is a drawing.
   */
  register?: RegisterMemory;
  /**
   * Where their own feet went, where the ground keeps that from one visit to the
   * next: see `Tracks.kept`. Only on this device, and only where it shows.
   */
  trodden?: readonly number[];
  /** How many things an animal has brought here and left: see `Gift`. Only on this device. */
  brought?: number;
  /**
   * How well the animals that live here know this player.
   *
   * Per individual, and it stays with the campsite: the fox at Pine Hollow
   * getting used to you is not a thing you can carry to a lake shore. The
   * species half of the same model lives on the Passport, because being good
   * with foxes does travel.
   */
  bonds?: Readonly<Record<string, number>>;
  /** Secrets noticed here, this visit and every earlier one. */
  secrets: DiscoveryRecord[];
  /** Visits each recognisable resident has been seen on, by individual id. */
  residents: Record<string, number>;
  /** Traces the significance model kept. Faded ones are dropped on load. */
  traces: Trace[];
  /** Lines worth reading back, newest first. Never a count, never a total. */
  sightings: string[];
  /**
   * Constellations this player has picked out from here.
   *
   * Not a set to complete: there is no total anywhere, and a player who never
   * looks up loses nothing. It is remembered for the same reason a resident
   * fox's visits are — so the world behaves as though it has met you.
   */
  constellations: string[];
}

function createCampsiteMemory(campsiteSeed: string, environmentId: string): CampsiteMemory {
  return {
    campsiteSeed,
    environmentId,
    visits: 0,
    lastVisitAt: 0,
    secrets: [],
    residents: {},
    traces: [],
    sightings: [],
    constellations: [],
  };
}

export interface PassportState {
  /** Anonymous device identity until an account is linked. */
  playerId: string;
  createdAt: number;
  displayName: string;
  entries: PassportEntry[];
  photos: PassportPhoto[];
  stamps: string[];
  visitedEnvironments: string[];
  /** Per-campsite memory, keyed by campsite seed. */
  campsites: Record<string, CampsiteMemory>;
  /**
   * How used to being around each species this player is, everywhere.
   *
   * The shallow half of recognition, and the only half that belongs on the
   * Passport rather than on a campsite: you get better at being around foxes,
   * and that is true at a fire you have never sat at.
   */
  species?: Readonly<Record<string, number>>;
  /**
   * What they have the knack of: the ids of the activities it was learned at.
   *
   * There is one so far. "Once you can, you can do it every time, forever", so
   * it goes wherever they do and nothing ever takes it away.
   */
  knacks?: readonly string[];
  /**
   * What they have been told: every hint that has had its time on the screen,
   * and whatever a campsite has said for itself.
   *
   * Nobody is told twice. It was all of it said again every evening, to
   * somebody who has been putting marshmallows in that machine for a month.
   */
  told?: readonly string[];
  /** Total sandwiches made, all time. */
  sandwichCount: number;
  linkedProvider: 'none' | 'apple' | 'google' | 'email';
  /**
   * Codes redeemed off a wrapper or an event card (spec §14, ADR-0008).
   *
   * The grant itself is the service's — it was server-validated when it was
   * issued, which is what keeps a high-value reward from being something you
   * can guess. What is kept here is the *ticket stub*: what it was, when, and
   * which print run it came off, so the Passport can show it on a device that
   * is offline and so the memory survives a service it cannot reach. It is a
   * memento, never the entitlement.
   */
  redeemedCodes: RedeemedCodeStub[];
}

/** A ticket stub for something scanned. Never the reward itself. */
export interface RedeemedCodeStub {
  id: string;
  /** The service's own sentence: "free_kit added to your Passport." */
  awarded: string;
  batchId: string;
  redeemedAt: number;
}

/**
 * A live-ops event that is running tonight (spec §14, ADR-0007).
 *
 * Deliberately a *description*, not a mechanism: the mechanism already landed
 * on the environment manifest before the world was built. This is what the
 * arrival card and the Passport read so the player is told, in words, that the
 * sky is doing something unusual this weekend — because §12 says nothing may
 * be delivered through a single channel, and "there are more meteors than
 * usual" is otherwise a thing you have to notice.
 */
export interface ActiveContentEvent {
  slug: string;
  name: string;
  tagline: string;
  /** What it did to this campsite, in plain words. */
  effect: string;
}

/**
 * Whether what is open is a page over the whole of it. The face of the radio is
 * not one: it is along the bottom, and the campsite goes on above it, to be
 * looked at, listened to and walked off into.
 */
export const isAPage = (overlay: AppState['overlay']): boolean => overlay !== 'none' && overlay !== 'radio';

export interface AppState {
  ritual: RitualState;
  stage: RitualStage;
  render: RenderSettings;
  accessibility: AccessibilitySettings;
  audio: AudioSettings;
  quality: QualityTier;
  passport: PassportState;
  /** Which overlay is open, if any. */
  overlay: 'none' | 'passport' | 'settings' | 'photo' | 'hero' | 'terminal' | 'service' | 'radio' | 'scan' | 'campfire';
  /** What there was to hear, for a moment. */
  subtitle: string | null;
  /** And what there was to see. In the page, for anybody it is read to, and not in the picture. */
  seen: string | null;
  /**
   * A report the player must not miss, whether or not subtitles are on.
   *
   * Subtitles are the text channel for something *audible*, and they sit behind
   * a setting (spec §12). Some of what the client has to say is neither — "this
   * campsite cannot sign you in yet" is not a transcript of a sound, and
   * routing it through subtitles meant it vanished silently for anybody who had
   * switched them off. This channel is never optional.
   */
  notice: string | null;
  /** Whether asking again would be told more than `notice` says. */
  noticeMore: boolean;
  /** Whether audio has been unlocked by a user gesture. */
  audioReady: boolean;
  environmentId: string;
  campsiteSeed: string;
  /** Live-ops events in force tonight. Empty is the ordinary case. */
  liveEvents: ActiveContentEvent[];
  /**
   * Where the content overlay came from.
   *
   * `'none'` is not a failure and is never shown as one: it is what a first
   * launch, an offline device and a deployment with nothing published all look
   * like, and all three are complete campsites.
   */
  overlaySource: 'network' | 'cache' | 'none';
  /**
   * Which way this player is actually playing.
   *
   * Not a setting and never shown as one — it follows whatever they last
   * touched. Its only job is to keep the guidance line honest: a line reading
   * "drag sideways to turn it" tells a keyboard player nothing, and the
   * non-gestural path (spec §12) is worth very little if nobody can find out
   * that it is there.
   */
  controls: 'pointer' | 'keyboard';
  /**
   * The last survey the player asked for, or null.
   *
   * Asked for and never volunteered — a campsite that describes itself
   * unprompted is a campsite nobody is standing in. See `surveySurroundings`
   * and audit A5.
   */
  survey: readonly string[] | null;
  /** And the way to each thing, for as long as that is up. It goes with them as they turn and walk. */
  ways: readonly WayTo[];
}

type Listener = () => void;

const STORAGE_KEY = 'some-more/passport/v1';
const SETTINGS_KEY = 'some-more/settings/v1';

function createPassport(): PassportState {
  return {
    playerId: `anon-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: Date.now(),
    displayName: 'Camper',
    entries: [],
    photos: [],
    stamps: [],
    visitedEnvironments: [],
    campsites: {},
    species: {},
    sandwichCount: 0,
    linkedProvider: 'none',
    redeemedCodes: [],
  };
}

function loadPassport(): PassportState {
  if (typeof localStorage === 'undefined') return createPassport();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createPassport();
    const parsed = JSON.parse(raw) as Partial<PassportState>;
    return { ...createPassport(), ...parsed };
  } catch {
    // A corrupt Passport must never block the world (ARCHITECTURE §1.5).
    return createPassport();
  }
}

const strings = (all: unknown): readonly string[] => (Array.isArray(all) ? all.filter((one): one is string => typeof one === 'string') : []);
/** What they have the knack of, out of whatever is written there. */
const knacksOf = ({ knacks }: PassportState): readonly string[] => strings(knacks);
/** And what they have been told. */
export const toldOf = ({ told }: PassportState): readonly string[] => strings(told);

/**
 * Settings arrive from `localStorage`, which is to say from a *file* — an old
 * build's shape, a half-written record, a synced profile from a version that
 * has not shipped yet, or something a person edited in a console. A spread
 * merge trusts every field in it.
 *
 * That mattered more than it looks: `accessibility.autoRotate` is handed
 * straight to `createRitual`, so `"fast"` from a corrupt record put a `NaN`
 * into the marshmallow's rotation and the roast never turned again. And
 * `textScale` multiplies every font size in the interface, so a string there
 * renders `NaNpx` and silently un-scales the text for exactly the person who
 * asked for it to be larger.
 *
 * So: numbers are numbers or they are the default, and they are clamped to the
 * range the settings screen offers. Nothing here rejects a record — a settings
 * file must never be a reason the campsite does not open.
 */
function num(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Only a plain object can contribute fields; anything else is ignored whole. */
function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function sanitizeSettings(raw: unknown): {
  render: RenderSettings;
  accessibility: AccessibilitySettings;
  audio: AudioSettings;
} {
  const document = fields(raw);
  const render = fields(document['render']);
  const accessibility = fields(document['accessibility']);
  const audio = fields(document['audio']);
  const d = DEFAULT_RENDER_SETTINGS;
  const a = DEFAULT_ACCESSIBILITY;
  const s = DEFAULT_AUDIO;
  return {
    render: {
      dither: num(render['dither'], d.dither, 0, 1),
      jitter: num(render['jitter'], d.jitter, 0, 1),
      affine: num(render['affine'], d.affine, 0, 1),
      colorDepth: Math.round(num(render['colorDepth'], d.colorDepth, 3, 8)),
      fireBrightness: num(render['fireBrightness'], d.fireBrightness, 0.35, 1.5),
      flicker: num(render['flicker'], d.flicker, 0, 1),
      contrast: num(render['contrast'], d.contrast, 0.5, 2),
      reducedMotion: bool(render['reducedMotion'], d.reducedMotion),
      resolutionScale: num(render['resolutionScale'], d.resolutionScale, 0.5, 2),
    },
    accessibility: {
      autoRotate: num(accessibility['autoRotate'], a.autoRotate, 0, 2),
      assemblyAssist: num(accessibility['assemblyAssist'], a.assemblyAssist, 0, 1),
      subtitles: bool(accessibility['subtitles'], a.subtitles),
      textScale: num(accessibility['textScale'], a.textScale, 0.85, 1.8),
      haptics: bool(accessibility['haptics'], a.haptics),
      simplifiedGestures: bool(accessibility['simplifiedGestures'], a.simplifiedGestures),
      virtualJoystick: bool(accessibility['virtualJoystick'], a.virtualJoystick),
      highContrast: bool(accessibility['highContrast'], a.highContrast),
      keepHints: bool(accessibility['keepHints'], a.keepHints),
    },
    audio: {
      master: num(audio['master'], s.master, 0, 1),
      ambience: num(audio['ambience'], s.ambience, 0, 1),
      fire: num(audio['fire'], s.fire, 0, 1),
      machine: num(audio['machine'], s.machine, 0, 1),
      foley: num(audio['foley'], s.foley, 0, 1),
      ui: num(audio['ui'], s.ui, 0, 1),
      voice: num(audio['voice'], s.voice, 0, 1),
      muted: bool(audio['muted'], s.muted),
      reducedIntensity: bool(audio['reducedIntensity'], s.reducedIntensity),
    },
  };
}

function loadSettings(): {
  render: RenderSettings;
  accessibility: AccessibilitySettings;
  audio: AudioSettings;
} {
  const fallback = sanitizeSettings({});
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/** Honours the OS reduced-motion preference on first run. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class Store {
  private listeners = new Set<Listener>();
  state: AppState;

  /**
   * The shared fire, when a link brought this session to one.
   *
   * Deliberately not in `AppState`: it changes many times a second and nothing
   * in React should re-render for it. The scene reads it inside the frame loop
   * and the interface reads it through the campfire's own `onChange`.
   */
  campfire: import('../net/campfire.js').Campfire | null = null;

  /** Where their feet have been tonight that will show next time. The page knows, and says so here. */
  trodden: (() => readonly number[]) | null = null;
  /** The campsite they walked in to, as they had left it. */
  private readonly asItWas: CampsiteMemory;
  private readonly walkedInAt: number;

  constructor(options: {
    environmentId: string;
    campsiteSeed: string;
    weatherProfile?: WeatherProfile;
    /** The manifest slice the world systems read. */
    world?: RitualWorldContent;
    /** From the scene manifest, so the shore lands inside the campsite. */
    walkableRadiusM?: number;
    /** Live-ops events the overlay applied before the world was built. */
    liveEvents?: readonly ActiveContentEvent[];
    overlaySource?: 'network' | 'cache' | 'none';
  }) {
    const settings = loadSettings();
    if (prefersReducedMotion()) {
      settings.render.reducedMotion = true;
      settings.render.jitter = Math.min(settings.render.jitter, 0.35);
    }
    const passport = loadPassport();
    const now = Date.now();

    // The campsite remembers. A returning player arrives at a place that has
    // already met them, which is the whole of the significance model's
    // outward behaviour (spec §6.2).
    const remembered =
      passport.campsites[options.campsiteSeed] ??
      createCampsiteMemory(options.campsiteSeed, options.environmentId);
    this.asItWas = remembered;
    this.walkedInAt = now;
    const memory: CampsiteMemory = {
      ...createCampsiteMemory(options.campsiteSeed, options.environmentId),
      ...remembered,
      environmentId: options.environmentId,
      visits: remembered.visits + 1,
      lastVisitAt: now,
      // Traces that have fully faded are gone; the world does not hoard.
      traces: activeTraces(remembered.traces, now, 96),
    };
    passport.campsites = { ...passport.campsites, [options.campsiteSeed]: memory };

    this.state = {
      ritual: createRitual({
        campsiteSeed: options.campsiteSeed,
        environmentId: options.environmentId,
        weatherProfile: options.weatherProfile,
        assemblyAssist: settings.accessibility.assemblyAssist,
        autoRotate: settings.accessibility.autoRotate,
        now,
        ...(options.world ? { world: options.world } : {}),
        visitIndex: memory.visits,
        /*
         * The fire you left, and how long ago you left it.
         *
         * `hoursAway` is the one wall-clock reading the simulation gets, and it
         * is taken here rather than inside it for ADR-0001: it is handed a
         * number. `remembered.lastVisitAt` is 0 on a first night, which would
         * be fifty-odd years of absence, so a hearth without one is treated as
         * no hearth at all. The book in the tin goes by the same number.
         */
        ...(remembered.lastVisitAt > 0
          ? {
              ...(remembered.hearth ? { hearth: remembered.hearth } : {}),
              ...(Array.isArray(remembered.register) ? { register: remembered.register } : {}),
              hoursAway: Math.max(0, (now - remembered.lastVisitAt) / 3_600_000),
            }
          : {}),
        priorVisits: memory.residents,
        /*
         * What the animals here already know of this player, from the two
         * places the two layers live.
         */
        familiarity: {
          species: passport.species ?? {},
          individuals: remembered.bonds ?? {},
        },
        knownSecrets: memory.secrets,
        ...(remembered.brought ? { brought: remembered.brought } : {}),
        knacks: knacksOf(passport),
        knownConstellations: memory.constellations,
        // Tonight's real date at the campsite's own small hours. The date is
        // real — the moon phase and any shower on are genuinely tonight's —
        // and the hour is two in the morning, because that is when the world
        // is (spec §5.5, and `nightEpoch`).
        skyEpochMs: nightEpoch(new Date(now), -73),
        ...(options.walkableRadiusM ? { walkableRadiusM: options.walkableRadiusM } : {}),
      }),
      stage: 'arriving',
      render: settings.render,
      accessibility: settings.accessibility,
      audio: settings.audio,
      quality: 'mid',
      passport,
      overlay: 'none',
      subtitle: null,
      seen: null,
      notice: null,
      noticeMore: false,
      audioReady: false,
      environmentId: options.environmentId,
      campsiteSeed: options.campsiteSeed,
      liveEvents: options.liveEvents ? [...options.liveEvents] : [],
      overlaySource: options.overlaySource ?? 'none',
      controls: 'pointer',
      survey: null,
      ways: [],
    };

    // Written immediately, not at the end of the session: the visit happened
    // the moment somebody walked in, and a tab that closes on the trail must
    // still count as having been here.
    this.persistPassport();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppState => this.state;

  /** Replaces state and notifies. Only for presentation-relevant changes. */
  set(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener();
  }

  /** Notifies without changing the object — used after in-place sim mutation. */
  touch(): void {
    this.state = { ...this.state };
    for (const listener of this.listeners) listener();
  }

  /**
   * What was around you is about where you were, so it goes with the stage.
   *
   * Except when the stage is the walk in ending. This runs a frame after it
   * has, and that is just when anybody first asks: on a slow machine the
   * answer was wiped off before it had been drawn.
   */
  setStageFromRitual(): void {
    const { ritual, stage: was, survey } = this.state;
    if (ritual.stage === was) return;
    this.set({ stage: ritual.stage, survey: was === 'arriving' ? survey : null });
  }

  /**
   * Take the shared world in place of the local one.
   *
   * Arriving at somebody else's fire means arriving at *their* campsite: their
   * seed, their environment, their SM-01 with its own serial. The shared world
   * is rebuilt from the snapshot (ADR-0006) and swapped in here, which is the
   * only moment in a session when the ritual object is replaced.
   *
   * The campsite seed becomes the numeric one the session was opened with,
   * stringified, so every client derives the same terrain, the same trees and
   * the same machine wear from it — a per-device seed here would put everybody
   * at a differently shaped campsite while agreeing perfectly about the fire.
   */
  adoptRitual(ritual: RitualState, seed: number, environmentId: string): void {
    // It is somebody else's fire. What they can do with their own two thumbs they have brought with them.
    if (ritual.whistle && knacksOf(this.state.passport).includes(WHISTLING)) ritual.whistle.can = true;
    this.set({
      ritual,
      stage: ritual.stage,
      environmentId,
      campsiteSeed: String(seed),
    });
  }

  updateRender(partial: Partial<RenderSettings>): void {
    const render = { ...this.state.render, ...partial };
    this.set({ render });
    this.persistSettings();
  }

  updateAccessibility(partial: Partial<AccessibilitySettings>): void {
    const accessibility = { ...this.state.accessibility, ...partial };
    // Assists are applied to the live simulation immediately.
    this.state.ritual.options.assemblyAssist = accessibility.assemblyAssist;
    this.state.ritual.options.autoRotate = accessibility.autoRotate;
    this.state.ritual.assembly.assist = accessibility.assemblyAssist;
    this.set({ accessibility });
    this.persistSettings();
  }

  updateAudio(partial: Partial<AudioSettings>): void {
    this.set({ audio: { ...this.state.audio, ...partial } });
    this.persistSettings();
  }

  /** What there was to hear, or to feel, for somebody who did not. See `setSeen` for what there was to see. */
  setSubtitle(line: string | null): void {
    if (this.state.subtitle === line) return;
    this.set({ subtitle: line });
  }

  /**
   * What there was to see. Read out, and never drawn.
   *
   * "[you pick up the rod]" was written across the bottom of the picture, over
   * the rod. It is only news to somebody who has the picture read to them.
   */
  setSeen(line: string | null): void {
    if (this.state.seen === line) return;
    this.set({ seen: line });
  }

  /** What has just happened, wherever it belongs: on the screen, or only read out. */
  report(said: Said | null): void {
    if (said === null) return;
    if (typeof said === 'string') this.setSubtitle(`[${said}]`);
    else this.setSeen(said.seen);
  }

  /** What came of something they did, the first time it does. After that they know, and it is only read out. */
  explain(what: string, words: string): void {
    if (this.hasTold(what)) return this.setSeen(words);
    this.setNotice(words);
    this.tellOnce(what);
  }

  /** Whether they have been told that already, on this evening or another. */
  hasTold(what: string): boolean {
    return toldOf(this.state.passport).includes(what);
  }

  /** They have been told, and are not told again. */
  tellOnce(what: string): void {
    if (this.hasTold(what)) return;
    this.set({ passport: { ...this.state.passport, told: [...toldOf(this.state.passport), what] } });
    this.persistPassport();
  }

  /**
   * A report that is not a transcript. See `AppState.notice`.
   *
   * It goes away again, which it did not used to. `setNotice` has always taken
   * a `string | null` and **nothing ever passed null**: the first notice of a
   * session went up and stayed up, replaced only by the next one, so a line
   * about how the ground rises on three sides was still sitting over the SM-01
   * ten minutes later when the door opened. Almost every screenshot in
   * `artifacts/` has one of these camped on it.
   *
   * That is an over-correction with a traceable history. The notice channel
   * exists because reports used to go out as subtitles and vanished without
   * trace for anybody who had subtitles turned off — and the fix for
   * "it disappeared too fast" became "it never leaves".
   *
   * The dwell is a reading speed rather than a constant, because these range
   * from "Nothing left here worth carrying." to two lines of a campsite
   * describing its own topography, and a fixed timer is either too short for
   * the long ones or too long for the short ones.
   */
  setNotice(line: string | null, more = false, then: readonly string[] = []): void {
    if (this.noticeTimer !== null) {
      clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    if (this.state.notice !== line || this.state.noticeMore !== more) this.set({ notice: line, noticeMore: more });
    if (line === null) return;
    // Roughly 12 characters a second with a floor of four seconds, capped so
    // the longest note in the catalogue cannot camp on the screen either.
    const dwell = Math.min(11_000, Math.max(4_000, line.length * 85));
    this.noticeTimer = setTimeout(() => {
      this.noticeTimer = null;
      if (this.state.notice !== line) return;
      if (then.length > 0) this.recount(then);
      else this.set({ notice: null, noticeMore: false });
    }, dwell);
  }

  /**
   * Something there is no asking for the rest of, a line at a time.
   *
   * What a place has kept is told once, when it is found, and some of it is
   * four sentences: a third of a phone, over the thing it is about. Each comes
   * by itself after the one before has been read. Whatever else is said while
   * they are coming is said instead of what is left.
   */
  recount([line, ...then]: readonly string[]): void {
    if (line !== undefined) this.setNotice(line, false, then);
  }

  /**
   * The next thing there is to say about something, for somebody who has gone
   * up to it and asked. False once it has all been said.
   *
   * The SM-01's own note is up to sixty-five words and it used to arrive in one
   * piece. It is told the way a handheld tells it: a line, a mark that there is
   * another, and the same press again.
   */
  tell(about: string, turns: readonly string[]): boolean {
    const [line, ...rest] = this.untold.get(about) ?? turns;
    this.untold.set(about, rest);
    if (line === undefined) return false;
    this.setNotice(line, rest.length > 0);
    return true;
  }

  /** What is left to say, by what it is about. For this visit only. */
  private readonly untold = new Map<string, readonly string[]>();

  /** Cleared when the notice's dwell expires, so a report does not camp. */
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  /** What is around you, on request. Null puts it away. */
  setSurvey(survey: readonly string[] | null, ways: readonly WayTo[] = []): void {
    this.set({ survey, ways });
  }

  /** The same ways from where they have got to. */
  setWays(ways: readonly WayTo[]): void {
    const { ways: was } = this.state;
    const same = was.length === ways.length && ways.every(({ id, eighth, paces }, i) => was[i]!.id === id && was[i]!.eighth === eighth && was[i]!.paces === paces);
    if (!same) this.set({ ways });
  }

  /**
   * Records how the player just did something.
   *
   * Guarded, because this is called from a key and pointer handler: without
   * the early return every keystroke would notify every subscriber.
   */
  setControls(controls: AppState['controls']): void {
    if (this.state.controls === controls) return;
    this.set({ controls });
  }

  setOverlay(overlay: AppState['overlay']): void {
    this.set({ overlay });
  }

  /**
   * A content overlay that landed *after* the world was built.
   *
   * Only the weather profile is applied to a session already in progress, and
   * only because it is a plain data field the model rolls against: swapping it
   * changes what might happen next and disturbs nothing that already happened.
   * A meteor shower that turns on while you are sitting there is the best
   * version of this feature.
   *
   * The dial and the environment itself are deliberately *not* applied live —
   * rebuilding the radio would yank the tuning away from somebody listening to
   * a station, and swapping the environment would change the ground under
   * somebody standing on it. Those wait for the next arrival, which is at most
   * one night away. See `net/overlay.ts` (`liveApplicable`).
   */
  applyLiveContent(options: {
    events: readonly ActiveContentEvent[];
    source: AppState['overlaySource'];
    weather?: WeatherProfile;
  }): void {
    if (options.weather) this.state.ritual.weather.profile = options.weather;
    this.set({ liveEvents: [...options.events], overlaySource: options.source });
  }

  /**
   * Folds what happened tonight back into this campsite's memory.
   *
   * Safe to call as often as you like: everything it merges is idempotent, so
   * the render loop can call it on a slow cadence and the unload handler can
   * call it once more without producing duplicates.
   */
  /**
   * Every environment this device has actually camped in.
   *
   * Read off the campsite memories rather than kept as its own counter,
   * because the record of where you have been already exists and a second
   * one would be a second thing to keep true. It is passed to
   * `selectEnvironment` as `discoveredIds`, so the trail out draws from the
   * places you have not seen. It is never shown as a set to complete: §5.3
   * forbids checklists, and this is a filter, not a score.
   */
  foundEnvironments(): readonly string[] {
    return [...new Set(Object.values(this.state.passport.campsites).map((camp) => camp.environmentId))];
  }

  rememberCampsite(): CampsiteMemory {
    const ritual = this.state.ritual;
    const seed = this.state.campsiteSeed;
    const previous =
      this.state.passport.campsites[seed] ?? createCampsiteMemory(seed, this.state.environmentId);

    const residentVisits: Record<string, number> = { ...previous.residents };
    for (const individual of residents(ritual.wildlife)) {
      const seen = individual.visits;
      if (seen > (residentVisits[individual.id] ?? 0)) residentVisits[individual.id] = seen;
    }

    const secrets = [...previous.secrets];
    const knownSecretIds = new Set(secrets.map((record) => record.secretId));
    for (const record of discoveredSecrets(ritual.discovery)) {
      if (knownSecretIds.has(record.secretId)) continue;
      knownSecretIds.add(record.secretId);
      secrets.push(record);
    }

    const traces = [...previous.traces];
    const knownTraceIds = new Set(traces.map((trace) => trace.id));
    for (const trace of ritual.traces) {
      // A trace the model decided should fade is real in the world tonight,
      // but it is not something the Passport carries forward.
      if (trace.disposition === 'fade') continue;
      if (knownTraceIds.has(trace.id)) continue;
      knownTraceIds.add(trace.id);
      traces.push(trace);
    }

    // Whoever came last is the first of them. All of tonight's are gone through each time, so all but the new ones are in there already.
    const came = ritual.wildlifeEvents.filter(({ kind }) => kind === 'appeared').map(describeSighting).reverse();
    const sightings = eachOnce([...came, ...previous.sightings]);

    // Anything picked out of the sky tonight, folded in without duplicates.
    const constellations = [...(previous.constellations ?? [])];
    for (const id of ritual.stargazing.recognised) {
      if (!constellations.includes(id)) constellations.push(id);
    }

    const trodden = this.trodden?.() ?? previous.trodden ?? [];

    const memory: CampsiteMemory = {
      campsiteSeed: seed,
      environmentId: this.state.environmentId,
      visits: Math.max(previous.visits, ritual.options.visitIndex),
      lastVisitAt: Date.now(),
      /*
       * The pit exactly as it stands right now.
       *
       * This runs on a timer as well as on the way out, which is what makes it
       * right rather than merely convenient: there is no "leave" button on a
       * browser tab, so the fire you left is whatever the fire was when you
       * stopped playing. Banking the coals and then closing the laptop is a
       * player doing the thing the mechanic is about; walking away from open
       * flame is too.
       */
      hearth: bankHearth(ritual.fire, ritual.hearth),
      ...(ritual.register ? { register: bankRegister(ritual.register) } : {}),
      ...(trodden.length > 0 ? { trodden } : {}),
      ...(ritual.gift?.there ? { brought: ritual.gift.there } : {}),
      /*
       * And what the animals here learned tonight, merged rather than
       * replaced — this runs on a timer, so an evening must not be worth more
       * to somebody who left the tab open.
       */
      bonds: mergeFamiliarity(
        { species: {}, individuals: previous.bonds ?? {} },
        ritual.wildlife.familiarity,
      ).individuals,
      secrets,
      residents: residentVisits,
      traces: activeTraces(traces, Date.now(), 96),
      sightings: sightings.slice(0, 40),
      constellations,
    };

    const passport: PassportState = {
      ...this.state.passport,
      campsites: { ...this.state.passport.campsites, [seed]: memory },
      // The species floor is the half that travels, so it goes on the Passport
      // rather than with the campsite that happened to teach it.
      species: mergeFamiliarity(
        { species: this.state.passport.species ?? {}, individuals: {} },
        ritual.wildlife.familiarity,
      ).species,
      ...(ritual.whistle?.can ? { knacks: [...new Set([...knacksOf(this.state.passport), WHISTLING])] } : {}),
    };
    this.set({ passport });
    this.persistPassport();
    return memory;
  }

  /** Where their feet had been when they were last here, and how long ago that is. Nothing at somebody else's fire. */
  lastTime(): { readonly trodden: readonly number[]; readonly hoursAway: number } | null {
    const { campsiteSeed, lastVisitAt, trodden } = this.asItWas;
    if (lastVisitAt <= 0 || campsiteSeed !== this.state.campsiteSeed) return null;
    return { trodden: Array.isArray(trodden) ? trodden : [], hoursAway: Math.max(0, (this.walkedInAt - lastVisitAt) / 3_600_000) };
  }

  /** This campsite's memory, for the Passport's campsite page. */
  campsiteMemory(): CampsiteMemory {
    return (
      this.state.passport.campsites[this.state.campsiteSeed] ??
      createCampsiteMemory(this.state.campsiteSeed, this.state.environmentId)
    );
  }

  /**
   * Saves a sandwich to the Passport, with its stamp.
   *
   * Once for each of them, however often it is asked. When it was made is part
   * of which one it is: there are Passports in which the first of one evening
   * and the first of another at the same fire go by the same name.
   */
  saveSandwich(sandwich: SandwichRecord, note?: string, photoId?: string): PassportEntry {
    const had = this.state.passport.entries.find(({ id, sandwich: other }) => id === sandwich.id && other.createdAt === sandwich.createdAt);
    if (had) return had;
    const entry: PassportEntry = {
      id: sandwich.id,
      sandwich,
      savedAt: Date.now(),
      ...(note ? { note } : {}),
      ...(photoId ? { photoId } : {}),
    };
    const stamp = `stamp-${sandwich.class.toLowerCase()}`;
    const passport: PassportState = {
      ...this.state.passport,
      entries: [entry, ...this.state.passport.entries].slice(0, 200),
      stamps: this.state.passport.stamps.includes(stamp)
        ? this.state.passport.stamps
        : [...this.state.passport.stamps, stamp],
      visitedEnvironments: this.state.passport.visitedEnvironments.includes(sandwich.environmentId)
        ? this.state.passport.visitedEnvironments
        : [...this.state.passport.visitedEnvironments, sandwich.environmentId],
      sandwichCount: this.state.passport.sandwichCount + 1,
    };
    this.set({ passport });
    this.persistPassport();
    return entry;
  }

  /**
   * Files a redeemed code in the Passport.
   *
   * Called after the service has already said yes: the reward lives in the
   * account, and this is the stub that makes it visible at a campsite with no
   * signal. Idempotent by redemption id, because a retried tap must not put two
   * stubs on the page.
   */
  recordRedeemedCode(stub: RedeemedCodeStub): void {
    const existing = this.state.passport.redeemedCodes ?? [];
    if (existing.some((entry) => entry.id === stub.id)) return;
    const passport: PassportState = {
      ...this.state.passport,
      redeemedCodes: [stub, ...existing].slice(0, 60),
    };
    this.set({ passport });
    this.persistPassport();
  }

  /**
   * How many photographs may still be carrying their own bytes.
   *
   * Not a cap on the album. A data URL is a quarter of a megabyte of base64 in
   * a five-megabyte quota, so there is a hard limit on how many of *those* a
   * device can hold — but a photo whose bytes are in object storage costs a
   * URL, and there is no reason to throw one of those away.
   */
  private static readonly LOCAL_PHOTO_BYTES_CAP = 24;

  addPhoto(photo: PassportPhoto): void {
    /*
     * The cap applies to un-uploaded photos only.
     *
     * It used to apply to the album, with a comment saying "until object
     * storage exists" — so a twenty-fifth photograph deleted the first, and a
     * player who took a lot of pictures lost last week to make room for
     * tonight. Now the oldest photo whose bytes have safely landed simply
     * stops carrying them, and the entry stays.
     */
    const photos = [photo, ...this.state.passport.photos];
    let carrying = 0;
    const trimmed = photos.map((entry) => {
      if (!entry.dataUrl) return entry;
      carrying += 1;
      if (carrying <= Store.LOCAL_PHOTO_BYTES_CAP) return entry;
      // Past the cap and still un-uploaded: this one has to go, bytes and all.
      return entry.remoteId ? { ...entry, dataUrl: '' } : null;
    });

    const passport = {
      ...this.state.passport,
      photos: trimmed.filter((entry): entry is PassportPhoto => entry !== null).slice(0, 400),
    };
    this.set({ passport });
    this.persistPassport();
  }

  /**
   * The bytes reached object storage, so the device does not have to hold them.
   *
   * Called by the sync queue, never by the ritual. Dropping the data URL is the
   * whole player-visible payoff of the upload path: the Passport stops being an
   * album that forgets.
   */
  markPhotoUploaded(localPhotoId: string, remoteId: string, url: string): void {
    const photos = this.state.passport.photos.map((entry) =>
      entry.id === localPhotoId ? { ...entry, remoteId, url, dataUrl: '' } : entry,
    );
    if (photos.every((entry, index) => entry === this.state.passport.photos[index])) return;
    this.set({ passport: { ...this.state.passport, photos } });
    this.persistPassport();
  }

  /**
   * Replace this campsite's memory with the one the service merged.
   *
   * Local-first: only ever called with the *result* of a successful sync, so a
   * service that cannot be reached leaves everything here untouched and the
   * player never notices. The merge itself happened server-side — a second one
   * here, with its own rules, is how two devices come to disagree about a place
   * they both went to.
   */
  applyCampsiteMemory(memory: CampsiteMemory): void {
    if (memory.campsiteSeed !== this.state.campsiteSeed) return;
    const passport: PassportState = {
      ...this.state.passport,
      campsites: { ...this.state.passport.campsites, [memory.campsiteSeed]: memory },
    };
    this.set({ passport });
    this.persistPassport();
  }

  private persistPassport(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state.passport));
    } catch {
      // Quota exceeded: drop the oldest photos and try once more, then give up
      // silently. Losing a photo must never interrupt the ritual. Uploaded
      // photos survive this — they cost a URL, and it is the data URLs that
      // filled the quota in the first place.
      try {
        let kept = 0;
        const trimmed = {
          ...this.state.passport,
          photos: this.state.passport.photos
            .map((entry) => {
              if (!entry.dataUrl) return entry;
              kept += 1;
              return kept <= 4 ? entry : entry.remoteId ? { ...entry, dataUrl: '' } : null;
            })
            .filter((entry): entry is PassportPhoto => entry !== null),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
        this.state.passport = trimmed;
      } catch {
        /* ignore */
      }
    }
  }

  private persistSettings(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          render: this.state.render,
          accessibility: this.state.accessibility,
          audio: this.state.audio,
        }),
      );
    } catch {
      /* ignore */
    }
  }
}
