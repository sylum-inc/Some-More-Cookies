/**
 * The environment content schema (spec §5.4, architecture §9).
 *
 * An environment is **data**. Adding one requires no engine change: the
 * renderer, the audio engine, the wildlife system and the radio all read from
 * the shapes below. Nothing in this file imports a renderer, touches the DOM,
 * or knows what a frame is.
 *
 * Two rules from the spec are encoded structurally rather than left to
 * discipline:
 *
 * 1. **Region never locks content** (§5.4). A `DiscoveryRule` carries a
 *    strictly positive base weight and regional *multipliers* clamped into
 *    `[MIN_REGION_AFFINITY, MAX_REGION_AFFINITY]`, both above zero — so the
 *    effective weight of every environment in every region is always positive.
 *    There is no representation for "unavailable here".
 * 2. **Mystery is optional** (§8). `SecretEntry.optional` and
 *    `SecretEntry.gatesNothing` are literal `true`; a secret that gates
 *    something is not expressible, and the validator rejects any attempt.
 */

import type { ActivityWindow, ComesIn, FrostWays, GiftSpec, HappeningSpec, OnAir, RadioBlock, SkyEvent, SortsOfWood, WeatherKind, WeatherProfile, WildlifeHaunt } from '@somemore/sim';

/* -------------------------------------------------------------------------- */
/* Small shared shapes                                                        */
/* -------------------------------------------------------------------------- */

/** An inclusive numeric range. Used for seeded variation and soft bounds. */
export interface Range {
  readonly min: number;
  readonly max: number;
}

/** `#rrggbb`. Palettes are authored as hex because artists read hex. */
export type Hex = string;

/** Linear-space RGB, 0..1 — what a shader actually wants. */
export type LinearRgb = readonly [number, number, number];

/** sRGB hex → linear RGB triple, for renderers that work in linear space. */
export function hexToLinearRgb(hex: Hex): LinearRgb {
  const clean = hex.replace('#', '');
  const toLinear = (byte: number): number => {
    const s = byte / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [
    toLinear(parseInt(clean.slice(0, 2), 16)),
    toLinear(parseInt(clean.slice(2, 4), 16)),
    toLinear(parseInt(clean.slice(4, 6), 16)),
  ];
}

/* -------------------------------------------------------------------------- */
/* Character axes — what makes the launch set *varied*                        */
/* -------------------------------------------------------------------------- */

export type TemperatureBand = 'hot' | 'warm' | 'mild' | 'cool' | 'cold' | 'freezing';
export type MoistureBand = 'arid' | 'dry' | 'balanced' | 'damp' | 'wet';
export type AltitudeBand = 'sea-level' | 'lowland' | 'upland' | 'montane' | 'alpine';
export type TreeCover = 'none' | 'sparse' | 'open' | 'moderate' | 'dense' | 'canopy';

export type WaterKind =
  | 'none'
  | 'creek'
  | 'river'
  | 'lake'
  | 'tarn'
  | 'sea'
  | 'blackwater'
  | 'hot-spring'
  | 'ephemeral-sheet';

/**
 * How liminal the place feels, 1 (homely) to 5 (deeply strange).
 *
 * Calibration rule (§2.2): this axis never reaches *threatening*. 5 means
 * "a salt flat at 2am that reflects the whole sky", never "something is out
 * there". Nothing stalks, chases or endangers the player at any value.
 */
export type Eeriness = 1 | 2 | 3 | 4 | 5;

export interface EnvironmentCharacter {
  readonly temperature: TemperatureBand;
  readonly moisture: MoistureBand;
  readonly altitude: AltitudeBand;
  readonly treeCover: TreeCover;
  readonly water: WaterKind;
  readonly eeriness: Eeriness;
}

/* -------------------------------------------------------------------------- */
/* Arrival — the walk in the dark toward the fire (§5.1)                      */
/* -------------------------------------------------------------------------- */

export interface ArrivalSequence {
  /** The path in: surface, width, what the player is walking through. */
  readonly approach: string;
  /** The very first thing audible, before anything is visible. */
  readonly firstHeard: string;
  /** The first thing that resolves out of the fog/dark. */
  readonly firstSeen: string;
  /** What the ground does underfoot on the way in. */
  readonly underfoot: string;
  /** The beat where the campsite is finally *there*. */
  readonly arrivalBeat: string;
  /** Seconds of unhurried walking before the fire is reachable. */
  readonly walkSeconds: Range;
}

/* -------------------------------------------------------------------------- */
/* What is said here — every line of it that comes up on the screen           */
/* -------------------------------------------------------------------------- */

/**
 * Everything a campsite says, word for word.
 *
 * The rest of the file is notes, for whoever draws the place and makes it
 * sound. None of them is ever on the screen (`voice.ts` has how that went).
 * These are, and they are held to being short: two rows of a plate at a time,
 * and no more than two such times about any one thing. A line is worth having
 * when it says what cannot be seen from where it comes up, and it is true
 * whenever it does.
 */
export interface SaidHere {
  /** On the walk in: one of them a visit, in this order. */
  readonly way: {
    readonly heard: string;
    readonly seen: string;
    readonly underfoot: string;
    readonly there: string;
    readonly trail: string;
  };
  /**
   * About itself. The first three are for somebody who asks what is around
   * them and has it read out. Each of the others comes up once, ever, on the
   * first night that it is so: a wind, the cold, weather getting at the fire.
   */
  readonly place: {
    readonly ground: string;
    readonly lie: string;
    readonly echo: string;
    readonly wind: string;
    readonly cold: string;
    readonly exposure: string;
    readonly insects: string;
    /** Where there are rock pools: that the sea is off them. */
    readonly tide?: string;
  };
  /** About each landmark, to whoever goes up to it. */
  readonly things: Readonly<Record<string, string>>;
  /** And about one of them while the tide is over it. */
  readonly covered?: Readonly<Record<string, string>>;
  /** And from the night on that one of the secrets has happened, where that is there to be seen on one of them: by the secret, and then by the landmark. */
  readonly since?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** About each secret, as it is found. */
  readonly finds: Readonly<Record<string, string>>;
  /** About each wood, the first time somebody picks some of it up. */
  readonly wood: Readonly<Record<string, string>>;
  /** About its SM-01. */
  readonly machine: string;
  /** And what there is on its radio where there is no station. */
  readonly radio: string;
  /** Something to try that nobody would guess, to somebody who has just taken that up. */
  readonly tips?: Readonly<Partial<Record<ActivityId, string>>>;
}

/* -------------------------------------------------------------------------- */
/* Scene manifest — everything the renderer composes a place from             */
/* -------------------------------------------------------------------------- */

export type GroundMaterial =
  | 'pine-duff'
  | 'moss-duff'
  | 'granite-slab'
  | 'shield-rock'
  | 'river-cobble'
  | 'fine-sand'
  | 'red-dust'
  | 'packed-snow'
  | 'peat-moss'
  | 'volcanic-ash'
  | 'grass-thatch'
  | 'gravel-pad'
  | 'salt-crust'
  | 'boardwalk-plank'
  | 'cracked-clay';

export type ElevationCharacter = 'flat' | 'gentle' | 'rolling' | 'terraced' | 'basin' | 'bench' | 'ridge' | 'steep';

/** One entry of a modular biome kit (§5.4 "modular biome kits"). */
export interface VegetationKit {
  readonly kitId: string;
  readonly label: string;
  /** Instances per 100 m², 0 = absent. Drives scatter density. */
  readonly density: number;
  /** Metres. */
  readonly heightRange: Range;
  /** Which tier drops this kit first. */
  readonly lowTierDrop: boolean;
  readonly note: string;
}

export type LandmarkKind = 'natural' | 'built' | 'abandoned' | 'signage' | 'water' | 'sky' | 'camp';

/** What a landmark's distances are measured from. */
export type LandmarkFrom = 'trail' | 'shore' | 'machine' | 'beside' | 'across' | 'north' | 'west' | 'anywhere';

/**
 * Where a landmark stands, where that is part of what it is.
 *
 * Written against the things every campsite has, because which way the water
 * is from the fire is decided by the campsite's own seed. `trail`: out from the
 * fire along the way in, or behind the fire if less than nothing. `shore`: back
 * from the edge of the water. `machine`: on past it, from the fire. `beside`:
 * out in front of another landmark. The rest are a side of the fire, and the
 * nearest place to it with room.
 */
export interface LandmarkPlace {
  readonly from: LandmarkFrom;
  /** Another landmark's id, for `beside`. */
  readonly beside?: string;
  readonly outM: number;
  /** To the right of that, looking out; along the shore, away from the way in. */
  readonly asideM?: number;
  /** Along the shore, `asideM` is to the north instead, whichever way that is. */
  readonly northward?: boolean;
  /** How far it reaches from its middle, and how far behind its front its middle is. */
  readonly roomM?: number;
  readonly behindM?: number;
  /** One of these to each side of it as well, as far out as that and as big, for a thing that is really two. */
  readonly wings?: { readonly asideM: number; readonly roomM: number };
  /** Nobody gets to it from here. This is where it is looked at from. */
  readonly afar?: true;
  /** It is to be seen from the fire in outline, so nothing with any height to it stands or grows in front of it, or right behind. */
  readonly outlined?: true;
  /** It goes on dead straight to either side of where it is, right across the campsite, so nothing else with a size to it stands on that line. */
  readonly runs?: true;
}

export interface LandmarkProp {
  readonly id: string;
  readonly label: string;
  readonly kind: LandmarkKind;
  /** True for the one or two shapes that *are* this place and never vary. */
  readonly handcrafted: boolean;
  /** Left out, the simulation finds it room by what kind of thing it is. */
  readonly stands?: LandmarkPlace;
  readonly note: string;
}

export type WaterFlow = 'still' | 'slow' | 'lapping' | 'running' | 'rushing' | 'tidal' | 'seeping';

export interface WaterFeature {
  readonly kind: WaterKind;
  readonly label: string;
  /** Approximate width/extent in metres. */
  readonly widthM: number;
  readonly flow: WaterFlow;
  /** 0 = opaque, 1 = glass. Drives reflection and fishing sightlines. */
  readonly clarity: number;
  readonly fishable: boolean;
  readonly skippable: boolean;
  readonly note: string;
}

export interface FogSettings {
  readonly colour: Hex;
  /** Exponential fog density coefficient. */
  readonly density: number;
  readonly note: string;
}

export interface NightPalette {
  readonly zenith: Hex;
  readonly horizon: Hex;
  readonly ground: Hex;
  readonly foliage: Hex;
  readonly rock: Hex;
  /** Null where the environment has no water surface to tint. */
  readonly water: Hex | null;
  readonly fireGlow: Hex;
  readonly moonlight: Hex;
  readonly shadow: Hex;
}

export interface SceneManifest {
  readonly ground: GroundMaterial;
  readonly groundNote: string;
  readonly vegetation: readonly VegetationKit[];
  readonly landmarks: readonly LandmarkProp[];
  readonly elevation: ElevationCharacter;
  readonly elevationNote: string;
  /** Omitted entirely for dry sites. */
  readonly water?: WaterFeature;
  /** Base draw distance in metres before weather shortens it. */
  readonly drawDistanceM: number;
  readonly fog: FogSettings;
  readonly nightPalette: NightPalette;
  /** 0..1 fraction of sky visible from the fire — drives stargazing quality. */
  readonly skyOpenness: number;
  /** Walkable radius in metres. Compact but with real corners (§5.1). */
  readonly walkableRadiusM: number;
}

/* -------------------------------------------------------------------------- */
/* Weather character                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Prose and bounds that sit alongside the simulation's `WeatherProfile`.
 * The profile drives the model; this drives subtitles, Passport lines and
 * the fire's exposure feel.
 */
export interface WeatherCharacter {
  readonly temperatureNote: string;
  readonly windNote: string;
  readonly exposureNote: string;
  /** Typical overnight low/high in °C, for wardrobe and breath vapour. */
  readonly nightRangeC: Range;
}

/* -------------------------------------------------------------------------- */
/* Fuels                                                                      */
/* -------------------------------------------------------------------------- */

/** A wood found here. `woodId` must exist in `WOOD_TYPES` from `@somemore/sim`. */
export interface FuelSource {
  readonly woodId: string;
  /** What it is called here, where that is not the name of the wood it burns like: "split maple". */
  readonly called?: string;
  /** Relative availability at this campsite. Positive. */
  readonly weight: number;
  /** How the player finds it — a stack, a drift line, a fallen limb. */
  readonly foundAs: string;
  /** Added to the wood's default moisture. Negative = drier than usual. */
  readonly moistureBias: number;
  /** What it is kept by: one of the landmarks, or one of the kits that there are trees of, for what came down off those. Anything else lies where there is room. */
  readonly by?: string;
  /** Which sorts of it there are, and how many pieces of each where `foundAs` says so: "two heavy pieces". Otherwise that goes by its weight. */
  readonly sorts?: SortsOfWood;
}

export interface FuelProfile {
  readonly sources: readonly FuelSource[];
  /** What burning here smells, sounds and looks like. */
  readonly note: string;
}

/* -------------------------------------------------------------------------- */
/* Wildlife (§7)                                                              */
/* -------------------------------------------------------------------------- */

/*
 * Re-exported rather than declared.
 *
 * This was a hand-written copy of the simulation's own union, which is exactly
 * the drift this file otherwise avoids — it already imports `WeatherKind` and
 * `SkyEvent` from the same package. The copy went stale the moment the sky
 * started going all the way round: the sim grew `morning`, `midday` and
 * `afternoon`, and twelve manifests could not name an hour that the model they
 * feed understands.
 */
export type { ActivityWindow };

export type WildlifeCue =
  | 'stillness'
  | 'quiet'
  | 'firelight'
  | 'ember-glow'
  | 'smoke'
  | 'food-smell'
  | 'marshmallow-smell'
  | 'crumbs'
  | 'flashlight'
  | 'camera-flash'
  | 'radio-music'
  | 'voices'
  | 'footsteps'
  | 'sudden-movement'
  | 'machine-hum'
  | 'compressor-noise'
  | 'vapour-plume'
  | 'warmth'
  | 'rain'
  | 'wind'
  | 'moonlight'
  | 'open-sky'
  | 'water-edge'
  | 'splashing'
  | 'singing'
  | 'shelter'
  | 'cold-air';

/**
 * A species roster entry. Not a collectible (§7): there is no taming meter,
 * no feeding quest and no compendium. `canPersist` marks the species whose
 * *individuals* the world may remember and the player may come to recognise.
 */
export interface WildlifeEntry {
  readonly id: string;
  readonly label: string;
  /** 0 = walks up to you, 1 = you will only ever hear it. */
  readonly shyness: number;
  /** 0 = ignores the camp, 1 = investigates everything. */
  readonly curiosity: number;
  readonly window: readonly ActivityWindow[];
  readonly attractedBy: readonly WildlifeCue[];
  readonly repelledBy: readonly WildlifeCue[];
  /** May recur as a recognisable individual across visits. */
  readonly canPersist: boolean;
  /** May pick up and move (never destroy) an unattended object. */
  readonly investigatesObjects: boolean;
  /** Evidence left behind — tracks, scat, feathers, a moved cup. */
  readonly traces: readonly string[];
  readonly note: string;
  /** Where the note says it is to be found and how it goes about, in numbers. */
  readonly haunt: WildlifeHaunt;
}

/* -------------------------------------------------------------------------- */
/* Audio / ambience (§2.3, architecture §5)                                   */
/* -------------------------------------------------------------------------- */

/** Procedural impulse-response space types the audio engine can build. */
export type ReverbSpace = 'openForest' | 'clearing' | 'canyon' | 'snowfield' | 'indoorSmall';

export const REVERB_SPACES: readonly ReverbSpace[] = [
  'openForest',
  'clearing',
  'canyon',
  'snowfield',
  'indoorSmall',
];

export type WindCharacter =
  | 'still'
  | 'breathing'
  | 'steady'
  | 'gusting'
  | 'onshore'
  | 'channelled'
  | 'katabatic'
  | 'buffeting';

export interface WindAmbience {
  readonly character: WindCharacter;
  /** 0..1 resting level of wind in the mix. */
  readonly baseLevel: number;
  /** 0..1 how much the level swings. */
  readonly gustiness: number;
  /** What the wind is moving *through* — needles, grass, tin, nothing. */
  readonly material: string;
}

/** The ways that there are everywhere. `anywhere` is out there somewhere, and never the same way twice running. */
export type SoundsFromAnywhere = 'anywhere' | 'overhead' | 'underfoot' | 'all-round' | 'the-water' | 'the-trail' | 'the-wind' | 'the-line' | 'the-grove';
/** One of those, or one of this campsite's own landmarks. */
export type SoundsFrom = SoundsFromAnywhere | (string & {});

export interface DistantSound {
  readonly id: string;
  readonly label: string;
  /** Relative likelihood among this site's distant events. Positive. */
  readonly weight: number;
  /** Minimum seconds between two firings, so it stays rare. */
  readonly minGapSeconds: number;
  /** Where it comes from. */
  readonly from: SoundsFrom;
  readonly note: string;
  /** Only while there is one of these in the sky. Thunder needs a storm. */
  readonly during?: SkyEvent;
  /** The wind does it, and no less wind than this, metres a second. */
  readonly windMs?: number;
  /** For what comes from `the-wind`: how long it takes to get here, seconds, and how much more of it there is then. */
  readonly line?: { readonly inS: number; readonly strongMs: number };
}

/** One way a sound comes back here, after it has been somewhere. */
export interface Echo {
  /** Seconds after it went. */
  readonly afterS: number;
  /** 0..1 — how much of it is left. */
  readonly level: number;
  /** 0..1 — how much of its top it has lost. */
  readonly darker: number;
  /** 0..1 — how far it is from what went out. Left out where it is the same. */
  readonly changed?: number;
  /** The landmark it comes back off. */
  readonly off?: string;
  /**
   * What somebody would say had come back, of a voice and of a pair of hands.
   * Left out where it runs into the one after it and there is one thing to say,
   * and where there is nowhere to call from: what comes back then is a stone, or
   * the machine, and they can hear that.
   */
  readonly voice?: string;
  readonly clap?: string;
}

export interface AmbienceProfile {
  readonly wind: WindAmbience;
  /** 0..1 — drives the insect layer's voice count. */
  readonly insectDensity: number;
  readonly insectNote: string;
  /** What comes to a light left on, how many of it, and which light. Left out where nothing here would. */
  readonly atALight?: { readonly of: 'moth' | 'cranefly' | 'fly'; readonly many: number; readonly by?: 'fire' };
  /** 0..1 — how much of the bed is moving water. */
  readonly waterPresence: number;
  readonly reverb: ReverbSpace;
  readonly reverbNote: string;
  /** What comes back whole, soonest first. Left out where nothing does. */
  readonly echoes?: readonly Echo[];
  readonly distantEvents: readonly DistantSound[];
  /** Approx dBFS of the quiet floor. Silence is used deliberately (§2.3). */
  readonly nightFloorDb: number;
}

/* -------------------------------------------------------------------------- */
/* Secondary activities (§5.2)                                                */
/* -------------------------------------------------------------------------- */

export type ActivityId =
  | 'fire-tending'
  | 'fishing'
  | 'stone-skipping'
  | 'stargazing'
  | 'binoculars'
  | 'telescope'
  | 'photography'
  | 'radio'
  | 'flashlight'
  | 'wildlife-watching'
  | 'strange-objects'
  | 'foraging'
  | 'wading'
  | 'swimming'
  | 'tide-pooling'
  | 'driftwood-gathering'
  | 'snow-tracking'
  | 'cairn-reading'
  | 'boardwalk-walk'
  | 'firefly-watching'
  | 'hot-spring-soak'
  | 'echo-calling'
  | 'rail-walking'
  | 'moth-sheet'
  | 'shadow-puppets'
  | 'grass-whistle'
  | 'sky-mirror-walking'
  | 'wind-listening'
  | 'loon-answering';

/**
 * `signature` marks the one activity that only exists here.
 *
 * No activity generates currency, XP or obligation (§5.2) — there is no field
 * on this shape for a reward, and there never will be.
 */
export type ActivityProminence = 'available' | 'notable' | 'signature';

/** What somebody wrote in a book that is left out for people to write in. */
export interface SignedPage {
  /** The day, as they put it, or only the year. */
  readonly when: string;
  readonly says: string;
  /** Left out for somebody who did not say. */
  readonly by?: string;
  /** Whose writing it is in. `yours` is the writing of whoever is playing. */
  readonly hand: 'pencil' | 'pen' | 'ink' | 'capitals' | 'yours';
  /** They drew what there is in front of them as well: 0..1 how well. */
  readonly drew?: number;
}

export interface SignedBook {
  /** The secret that this is, which is found by reading it and not by coming across it somewhere else. */
  readonly tells: string;
  /** Everybody who had been, the oldest first. */
  readonly pages: readonly SignedPage[];
  /** Whoever may have been between one visit and the next. When that was is not up to them. */
  readonly since: readonly (Omit<SignedPage, 'when'> & { readonly id: string })[];
  /** What is written there, once, for somebody who has drawn in it. */
  readonly answer: Omit<SignedPage, 'when'>;
}

export interface LineEndEntry {
  readonly found: string;
  readonly kept: string;
}

export interface ActivityEntry {
  readonly id: ActivityId;
  readonly label: string;
  readonly prominence: ActivityProminence;
  readonly note: string;
  /** Of a flashlight: it has an ultraviolet setting, past the narrow one. */
  readonly ultraviolet?: true;
  /** Where it is done, if not anywhere: a landmark here, or `water-edge`. Of shadow puppets, what the fire throws them towards. */
  readonly at?: string;
  /** Of tide pools: what somebody says afterwards about who lives in the third. */
  readonly resident?: string;
  /** Of a soak, a moth sheet, a shadow, a wall, a book, a blade of grass or a rail: what somebody says afterwards about having had one. */
  readonly kept?: string;
  /** Of a line of rails: what there is where it stops, out past the way in and back the other way. As they get to it, and afterwards. */
  readonly ends?: { readonly out: LineEndEntry; readonly back: LineEndEntry };
  /** Of a blade of grass: which of the species here comes to see what that was, and what somebody would say they had seen. */
  readonly brings?: { readonly species: string; readonly seen: string };
  /** A book there is to sign there, and everything that is in it. */
  readonly book?: SignedBook;
  /** Of calling out: what answers. */
  readonly answered?: {
    /** One of the species here. */
    readonly by: string;
    /** The distant sound that asks to be answered. */
    readonly asks: string;
    /** What somebody would say they had heard, from one out of sight and from one that is not. */
    readonly far: string;
    readonly near: string;
  };
}

/* -------------------------------------------------------------------------- */
/* Radio (§8)                                                                 */
/* -------------------------------------------------------------------------- */

export type RadioBand = 'fm' | 'am' | 'shortwave';

export type StationCharacter =
  | 'lofi'
  | 'ambient'
  | 'environmental'
  | 'strange'
  | 'community'
  | 'weather-service';

export interface RadioStation {
  readonly id: string;
  /** Dial position. MHz on FM, kHz on AM and shortwave. */
  readonly dial: number;
  readonly band: RadioBand;
  readonly name: string;
  readonly character: StationCharacter;
  /** 0..1 signal quality here. Low is atmosphere, not punishment. */
  readonly reception: number;
  readonly note: string;
  /** What is on it, one thing after another and then round again, as the note has it. Left out, it is something like what its character would have. */
  readonly plays?: readonly RadioBlock[];
  /** Where and when it is there at all. Left out, it always is. */
  readonly comesIn?: ComesIn;
}

export interface RadioProfile {
  readonly stations: readonly RadioStation[];
  /** 0..1 baseline reception before per-station quality. */
  readonly baseReception: number;
  readonly receptionNote: string;
  /** What the empty dial sounds like between stations. */
  readonly betweenStations: string;
  /** Another set here, that somebody left on: which of the stations it is on, and which landmark it is in, whose model has to have somewhere for it to stand. */
  readonly leftOn?: { readonly station: string; readonly at: string };
  /**
   * Where here the set hears everything best: how near to which landmark, or to
   * 'the-trail', which is where the way in comes to the edge of the campsite;
   * and how much of it there is anywhere else, 0..1.
   */
  readonly bestAt?: { readonly what: string; readonly m: readonly [none: number, all: number]; readonly elsewhere: number };
}

/* -------------------------------------------------------------------------- */
/* Secrets and mystery (§8)                                                   */
/* -------------------------------------------------------------------------- */

export type MysteryChannel =
  | 'radio'
  | 'notes'
  | 'serial-numbers'
  | 'diagnostics'
  | 'strange-objects'
  | 'distant-sounds'
  | 'wildlife-behaviour'
  | 'recurring-figures'
  | 'campsite-changes';

/**
 * An optional discovery, told environmentally.
 *
 * `optional` and `gatesNothing` are literal `true` by type: the schema has no
 * way to express a secret that blocks essential functionality or a major
 * reward (§8). A one-time discovery must name the evidence it leaves behind,
 * so a player who was elsewhere still finds the story.
 */
/**
 * What of it is between two pages of their Passport from then on. A permit is
 * for a night at another campsite, and has lain in the sand. A station is the
 * one that `onAir` names, listed with where it is on the dial as they wrote that
 * down, and a sprig of heather is laid in beside it. What `reads` says is for
 * somebody who cannot see that.
 */
export type PressedEntry =
  | { readonly of: 'permit'; readonly to: string; readonly reads: string }
  | { readonly of: 'station'; readonly reads: string };

export interface SecretEntry {
  readonly id: string;
  readonly title: string;
  /** What there is to look at, when the title does not say: under the table is somewhere to look, and the underside of it is something. */
  readonly called?: string;
  /** How a player stumbles into it. */
  readonly discovery: string;
  /** What it says, without saying it. */
  readonly telling: string;
  readonly channels: readonly MysteryChannel[];
  /** An animal that has to be called to until it comes. Nothing else finds this. */
  readonly calledIn?: string;
  /** The landmark that has water in it with the sky in that, where the sky is what there is to look at. It is found by getting down to it, and is only there when there are stars in it: by night, with no cloud over it and no wind on it, and not on a visit when it is dry. */
  readonly mirroredIn?: string;
  /**
   * What an animal here brings, one thing at a time, and where it puts that, where what it has put there is
   * what there is to look at. It does so once in an evening at the most, when it has been here with them on an
   * evening before this one and they are sitting still. So there is nothing there at first, and after that there
   * is whatever it has brought so far. Where it puts them has to have a way up for it in its landmark's model.
   */
  readonly brought?: GiftSpec;
  /**
   * It is on the radio: to have this station on, clearly enough to make it out, is what finds it, and nothing
   * else does. Where it takes place as well, it is on that station that it does.
   */
  readonly onAir?: OnAir;
  /**
   * How it goes, for something that takes place while they are there: a light
   * that crosses, or goes out, or the vents all stopping at once. What it says
   * is said when they have had that to see, and not before. One of these that
   * is drawn by nobody is a sentence about something that did not happen, so
   * there is a test that wants each of them drawn.
   */
  readonly happens?: HappeningSpec;
  /** Fires at most once per campsite per player. */
  readonly oneTime: boolean;
  /** Required when `oneTime`: what remains afterward for everyone else. */
  readonly leavesEvidence: string | null;
  /** When that is something to get down to and read: what it is called, and what is on it, for somebody who cannot see that. */
  readonly leaves?: { readonly called: string; readonly reads: string };
  /** When that is in their Passport. */
  readonly pressed?: PressedEntry;
  /** 0..1 how often it surfaces at all. */
  readonly rarity: number;
  readonly optional: true;
  readonly gatesNothing: true;
}

/* -------------------------------------------------------------------------- */
/* SM-01 flavour (§3.3)                                                       */
/* -------------------------------------------------------------------------- */

/** What the machine at a campsite stands on, or what has gathered round the foot of it. Each campsite has its own. */
export type MachineStand = 'pad' | 'slates' | 'bedrock' | 'deck' | 'gravel' | 'sleepers' | 'sand' | 'dust' | 'ice' | 'grass' | 'crust' | 'moss';
/** What the weather of a place has done to the paint. */
export interface Weathered {
  /** How much of the side that faces the fire the sun has bleached, 0..1. Under trees, and on a north side, that is hardly any. */
  readonly sun: number;
  /** How far the rust has run, 0..2, where 1 is what it does in an ordinary wood. */
  readonly rust: number;
}
/** What the place has done to its machine, and whoever comes there, that can be seen on it. */
export type MachineMark = 'bleached' | 'dusty' | 'rusted' | 'tally' | 'fuse' | 'puddle';

/**
 * The machine is not a mystery (§3.5) — this is *recognition* data. Quirk
 * weights bias which quirks a local unit tends to have; they never change how
 * hard the machine is to operate.
 */
export interface MachineFlavour {
  /** Quirk id (from `QUIRK_POOL`) → relative weight here. */
  readonly quirkWeights: Readonly<Record<string, number>>;
  /** One line about *this site's* unit. */
  readonly flavourNote: string;
  /** The sticker or stamp the local unit tends to carry. */
  readonly stickerHint: string;
  /** How frost comes and goes on it in this environment's air. Not said to anybody: `frost` is this, done. */
  readonly frostNote: string;
  /** And the same as the machine does it: what it looks like, when it comes, when it goes and what to. */
  readonly frost: FrostWays;
  /** What it stands on, or what has gathered round the foot of it. Drawn by `render/settled.ts` in the web app. */
  readonly stands: MachineStand;
  /** What sun and damp have done to its paint. */
  readonly weathered: Weathered;
  /** And what else of `flavourNote` there is to see on it. */
  readonly shows?: readonly MachineMark[];
}

/* -------------------------------------------------------------------------- */
/* Procedural rules (§5.4)                                                    */
/* -------------------------------------------------------------------------- */

export interface SeededVariation {
  readonly id: string;
  readonly label: string;
  readonly range: Range;
  readonly unit: string;
  readonly note: string;
}

export interface ProceduralRules {
  /** Named RNG streams so one system's rolls cannot shift another's. */
  readonly seedStreams: readonly string[];
  readonly variations: readonly SeededVariation[];
  /** What is identical on every visit — the anchors that make it *this* place. */
  readonly invariants: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* Discovery weighting — the no-lock guarantee (§5.4)                         */
/* -------------------------------------------------------------------------- */

/**
 * Coarse regional buckets. Deliberately continental-scale: precise location is
 * never required (§5.5), and `unknown` is a first-class value used whenever
 * permission is denied or lookup fails.
 */
export type RegionId =
  | 'boreal'
  | 'maritime-west'
  | 'maritime-east'
  | 'continental-interior'
  | 'arid-interior'
  | 'highland'
  | 'humid-subtropical'
  | 'mediterranean'
  | 'unknown';

export const REGIONS: readonly RegionId[] = [
  'boreal',
  'maritime-west',
  'maritime-east',
  'continental-interior',
  'arid-interior',
  'highland',
  'humid-subtropical',
  'mediterranean',
  'unknown',
];

/**
 * Affinity multipliers are clamped into this band. Both ends are strictly
 * positive, which is *the* mechanism behind "region never locks content":
 * an environment's effective weight can be nudged down to a quarter, never
 * to nothing.
 */
export const MIN_REGION_AFFINITY = 0.25;
export const MAX_REGION_AFFINITY = 4;

export interface DiscoveryRule {
  /** Base likelihood of surfacing. Strictly positive — always discoverable. */
  readonly weight: number;
  /** Region → multiplier. Omitted regions use 1. */
  readonly affinities: Partial<Record<RegionId, number>>;
  readonly note: string;
}

/* -------------------------------------------------------------------------- */
/* Performance hints (§13, architecture §10)                                  */
/* -------------------------------------------------------------------------- */

export type PerformanceCost = 'light' | 'moderate' | 'heavy';

export interface PerformanceHints {
  readonly cost: PerformanceCost;
  /** Expected draw calls at the mid tier. Budget: ≤ 120. */
  readonly midTierDrawCalls: number;
  /** Expected visible triangles at the mid tier. Budget: ≤ 60000. */
  readonly midTierTriangles: number;
  /** Dynamic lights including the fire. Budget: ≤ 6. */
  readonly dynamicLights: number;
  /** What the low tier drops first, in order. */
  readonly lowTierCuts: readonly string[];
  readonly note: string;
}

/* -------------------------------------------------------------------------- */
/* The manifest                                                               */
/* -------------------------------------------------------------------------- */

/**
 * A complete campsite environment.
 *
 * `id` matches the protocol's `environmentId` pattern (`^[a-z0-9_]+$`) so a
 * manifest id can be persisted on a campsite record without translation.
 */
export interface EnvironmentManifest {
  readonly id: string;
  readonly name: string;
  /** One evocative line. Shows up on the Passport page for the site. */
  readonly tagline: string;
  /** Fictional, but honest about what it is standing near. */
  readonly inspiration: string;
  readonly biomeTags: readonly string[];
  readonly character: EnvironmentCharacter;
  readonly arrival: ArrivalSequence;
  readonly says: SaidHere;
  readonly scene: SceneManifest;
  readonly weather: WeatherProfile;
  readonly weatherCharacter: WeatherCharacter;
  readonly fuel: FuelProfile;
  readonly wildlife: readonly WildlifeEntry[];
  readonly ambience: AmbienceProfile;
  readonly activities: readonly ActivityEntry[];
  readonly radio: RadioProfile;
  readonly secrets: readonly SecretEntry[];
  readonly machine: MachineFlavour;
  readonly procedural: ProceduralRules;
  readonly discovery: DiscoveryRule;
  readonly performance: PerformanceHints;
}

/* -------------------------------------------------------------------------- */
/* Live-ops content (§14)                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Content that arrives after ship.
 *
 * These two shapes are deliberately *small*. An environment is a large authored
 * thing that belongs in the build; a meteor-shower weekend is four fields and a
 * date range, and shipping a client update for it would be absurd. Everything
 * here is an **overlay** on the compiled catalogue: an event names environments
 * it applies to, and adds to them. It can never remove one, because a player
 * mid-session in an environment that vanished is not a state worth having.
 *
 * The activation window itself lives in the protocol's content document
 * envelope, not here — the same window mechanism serves every kind, and the
 * server is the only thing that gets to decide what time it is.
 */

export type SeasonalEventKind = 'sky-event' | 'weather' | 'campsite' | 'flavour' | 'station';

export const SEASONAL_EVENT_KINDS: readonly SeasonalEventKind[] = [
  'sky-event',
  'weather',
  'campsite',
  'flavour',
  'station',
];

/** `['*']` means every environment in the catalogue, present and future. */
export const ALL_ENVIRONMENTS = '*';

export interface SeasonalEventManifest {
  readonly id: string;
  readonly name: string;
  /** One line, shown on the Passport page and in the arrival card. */
  readonly tagline: string;
  readonly kind: SeasonalEventKind;
  /** Environment ids this applies to, or `['*']`. Never subtractive. */
  readonly environments: readonly string[];
  /** For `sky-event`: which one. Rare sky is a gift, never a gate (spec §5.5). */
  readonly skyEvent?: SkyEvent;
  /** For `weather`: which kind becomes more likely while the window is open. */
  readonly weather?: WeatherKind;
  /** How strongly it leans on the world. 0 is a rumour, 1 is unmistakable. */
  readonly intensity: number;
  /** Reward codes the event makes claimable. The rewards themselves are protocol. */
  readonly rewardCodes: readonly string[];
  /** Extra dial content while the event runs. */
  readonly stations: readonly RadioStation[];
  readonly performanceCost: PerformanceCost;
  readonly note: string;
}

export interface StationProgrammingManifest {
  readonly id: string;
  readonly name: string;
  readonly environments: readonly string[];
  readonly stations: readonly RadioStation[];
  readonly note: string;
}
