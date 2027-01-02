/**
 * Secrets and environmental storytelling (spec §8).
 *
 * Mystery here is told by the world, never by a quest: a secret surfaces
 * because a player happened to be in a place, or was quiet long enough, or had
 * the radio on the right frequency when the fog came down. This module tracks
 * those conditions and decides when a secret has been *noticed*.
 *
 * Three spec rules are structural rather than aspirational:
 *
 * 1. **All mystery is optional.** `SecretDefinition.optional` and
 *    `gatesNothing` are literal `true`, exactly as in the content schema, so a
 *    gating secret cannot be constructed. {@link assertNoGating} enforces the
 *    same thing at runtime for data arriving from untyped sources, and
 *    {@link DiscoveryOutcome} has no field for a reward, an unlock, a key or a
 *    flag — there is nowhere to put one.
 * 2. **Some events happen once and leave evidence.** A `oneTime` secret fires
 *    at most once per campsite per player and then contributes a permanent
 *    evidence mark, so a player who was elsewhere still finds the story.
 * 3. **Nothing is a checklist.** The readouts here exist to feed the
 *    significance model and the audio engine. There is no completion
 *    percentage, and `discoverySignals` deliberately reports no total.
 *
 * `SecretDefinition` is structurally identical to `SecretEntry` in
 * `@somemore/content`'s schema, so `EnvironmentManifest.secrets` can be passed
 * straight to {@link createDiscovery}. This package does not import content:
 * content depends on `sim`, and that dependency must not invert.
 *
 * This module decides and emits. It never persists: evidence for the
 * significance model comes out through {@link discoveryEvidence}.
 */

import { MADE_OUT, begin, begunAgo, canBeTold, comesOf, isOver, stepHappening, type Happening, type HappeningSpec, type Later, type OnAir, type OnTheirRadio } from './happening.js';
import { clamp01, lerp } from './math.js';
import { Rng, hashString, mixSeeds } from './rng.js';
import { createEvidence, type SignificanceEvidence } from './significance.js';
import type { SkyEvent, WeatherKind } from './weather.js';
import type { GiftSpec } from './gift.js';
import type { RadioBand } from './radio.js';
import type { ActivityWindow } from './wildlife.js';

/* -------------------------------------------------------------------------- */
/* Content-shaped input                                                       */
/* -------------------------------------------------------------------------- */

/** How a secret reaches the player. Mirrors the content schema exactly. */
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
 * An optional discovery.
 *
 * `optional` and `gatesNothing` are literal `true`: a secret that blocks
 * essential functionality or a major reward is not expressible in this type,
 * which is the runtime half of the guarantee the content schema makes.
 */
export interface SecretDefinition {
  readonly id: string;
  readonly title: string;
  /** What there is to look at, when the title does not say: under the table is somewhere to look, and the underside of it is something. */
  readonly called?: string;
  /** How a player stumbles into it. */
  readonly discovery: string;
  /** What it says, without saying it. */
  readonly telling: string;
  readonly channels: readonly MysteryChannel[];
  /** An animal that has to be called to until it comes, and it is found by nothing else. */
  readonly calledIn?: string;
  /** What there is to look at is the sky, in the water that this landmark has in it: so it is only there by night, when that is clear and still, and with any water to have it in. */
  readonly mirroredIn?: string;
  /** What there is to look at is what an animal brings, one thing at a time, when it knows them: so there is none of it to begin with (see `gift.ts`). */
  readonly brought?: GiftSpec;
  /** It is on the radio, and to have that station on is what finds it. */
  readonly onAir?: OnAir;
  /** What takes place, for one that is there to be witnessed. What it says is said when they have had that to see, and not before. */
  readonly happens?: HappeningSpec;
  /** Fires at most once per campsite per player. */
  readonly oneTime: boolean;
  /** Required when `oneTime`: what remains afterward for everyone else. */
  readonly leavesEvidence: string | null;
  /** When that is something to get down to and read: what it is called, and what is on it. */
  readonly leaves?: { readonly called: string; readonly reads: string };
  /** 0..1 how often it surfaces at all. Higher surfaces more readily. */
  readonly rarity: number;
  readonly optional: true;
  readonly gatesNothing: true;
}

/**
 * Everything a discovery can produce.
 *
 * There is no `unlocks`, no `reward`, no `grants` and no `flag`. Adding one
 * would be adding a gate, and the spec forbids it, so the shape simply has
 * nowhere to put it.
 */
export interface DiscoveryOutcome {
  readonly telling: string;
  readonly evidence: string | null;
}

/**
 * Throws if data arriving from an untyped source (JSON, a network payload, a
 * cast) claims to gate something. The type system covers TypeScript callers;
 * this covers everyone else.
 */
export function assertNoGating(secrets: readonly SecretDefinition[]): void {
  for (const secret of secrets) {
    if (secret.optional !== true || secret.gatesNothing !== true) {
      throw new Error(
        `Secret "${secret.id}" is not optional or claims to gate something. ` +
          'Essential functionality and major rewards must remain reachable by other paths (spec §8).',
      );
    }
    if (secret.oneTime && !secret.leavesEvidence) {
      throw new Error(
        `One-time secret "${secret.id}" leaves no evidence. A missed one-time event must never strand anyone (spec §8).`,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Conditions                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * What has to be true for a secret to be noticeable.
 *
 * All the conditions attached to a secret must hold together, and hold for a
 * while, before it can surface. None of them is ever *told* to the player.
 */
export type DiscoveryCondition =
  /** Standing somewhere in particular. */
  | { readonly kind: 'at-place'; readonly placeId: string }
  /** Genuinely still and quiet for this long, in seconds. */
  | { readonly kind: 'quiet'; readonly seconds: number }
  /** The weather is doing one of these. */
  | { readonly kind: 'weather'; readonly kinds: readonly WeatherKind[] }
  /** A rare sky event is happening. Gifts, not gates — see below. */
  | { readonly kind: 'sky-event'; readonly event: SkyEvent }
  /** The radio is on a frequency, clearly enough to hear it. */
  | {
      readonly kind: 'tuned';
      readonly stationId?: string;
      readonly dial?: number;
      readonly band?: RadioBand;
      /** Dial units of tolerance around `dial`. */
      readonly tolerance?: number;
      readonly clarity?: number;
    }
  /** There is another set here, and it is on, and on this station. */
  | { readonly kind: 'other-set'; readonly stationId: string }
  /** Something has been photographed at some point this session. */
  | { readonly kind: 'photographed'; readonly subjectId: string }
  /** Looking closely at a prop — crouched with a flashlight, binoculars up. */
  | { readonly kind: 'inspecting'; readonly targetId: string }
  /** An animal is present, optionally a particular one. */
  | { readonly kind: 'wildlife'; readonly speciesId?: string; readonly persistentOnly?: boolean }
  /** One of these came because it was called to, and is looking at whoever called. */
  | { readonly kind: 'called-in'; readonly speciesId: string }
  /** This is at least the nth visit to the campsite. */
  | { readonly kind: 'visits'; readonly count: number }
  /** The right part of the night. */
  | { readonly kind: 'time-of-night'; readonly window: ActivityWindow }
  /** The fire is at least this alive. */
  | { readonly kind: 'fire'; readonly minIntensity: number };

/** Extra or replacement conditions for a secret, supplied by the integrator. */
export interface SecretConditions {
  readonly secretId: string;
  readonly conditions: readonly DiscoveryCondition[];
}

/**
 * Default conditions inferred from a secret's channels.
 *
 * Content authors write prose, not predicates, so a secret with no explicit
 * conditions still behaves sensibly: a radio secret needs the radio on, a
 * distant-sounds secret needs quiet, a campsite-changes secret needs a return
 * visit. An integrator overrides any of it with {@link SecretConditions}.
 *
 * A thing there is to look at is found by looking at it, whatever else it is
 * about. Initials cut in a table can be read on the first night as well as on
 * the second, and nobody crouched over them should have to wait for an animal
 * to go by. Nine of them asked for both at once, and said nothing to anybody
 * who only looked.
 */
export function defaultConditions(secret: SecretDefinition): readonly DiscoveryCondition[] {
  if (secret.calledIn !== undefined) return [{ kind: 'called-in', speciesId: secret.calledIn }];
  if (secret.mirroredIn !== undefined || secret.brought !== undefined) return [{ kind: 'inspecting', targetId: secret.id }];
  if (secret.onAir) {
    // Where and when that station comes in is for the station to say. And there is no being quiet with a radio on.
    const { station, besides } = secret.onAir;
    return [{ kind: 'tuned', stationId: station, clarity: MADE_OUT }, ...(besides === undefined ? [] : [{ kind: 'other-set', stationId: besides } as const])];
  }
  const conditions: DiscoveryCondition[] = [];
  for (const channel of secret.channels) {
    switch (channel) {
      case 'radio':
        conditions.push({ kind: 'tuned', clarity: MADE_OUT });
        break;
      case 'notes':
      case 'strange-objects':
      case 'serial-numbers':
      case 'diagnostics':
        conditions.push({ kind: 'inspecting', targetId: secret.id });
        break;
      case 'distant-sounds':
        conditions.push({ kind: 'quiet', seconds: 40 });
        break;
      case 'recurring-figures':
        conditions.push({ kind: 'quiet', seconds: 25 });
        break;
      case 'wildlife-behaviour':
        conditions.push({ kind: 'wildlife' });
        break;
      case 'campsite-changes':
        conditions.push({ kind: 'visits', count: 2 });
        break;
      default:
        break;
    }
  }
  const look = conditions.find(({ kind }) => kind === 'inspecting');
  if (look) return [look];
  if (secret.happens?.inWeather) conditions.push({ kind: 'weather', kinds: secret.happens.inWeather });
  return conditions;
}

/* -------------------------------------------------------------------------- */
/* Observation                                                                */
/* -------------------------------------------------------------------------- */

/** What the world looks like this step, as far as noticing things goes. */
export interface DiscoveryObservation {
  /** Named places the player is currently inside. */
  places: readonly string[];
  /** Seconds of genuine stillness — `WildlifeState.stillnessSeconds` fits. */
  stillnessSeconds: number;
  weatherKind: WeatherKind;
  /** What the weather is on its way to, if it is on its way to anything. */
  weatherNext: WeatherKind | null;
  skyEvent: SkyEvent;
  /** What the radio is receiving, or null when it is off, or nowhere near them. */
  radio: (OnTheirRadio & { readonly dial: number; readonly band: RadioBand }) | null;
  /** And what the other one here is on, if there is one, and it is on. */
  otherSet: string | null;
  /** Subjects photographed during this step. */
  photographed: readonly string[];
  /** Animals present right now. */
  wildlife: readonly { speciesId: string; persistent: boolean }[];
  /** What the player is looking at closely, if anything. */
  inspecting: string | null;
  /** What has come in because it was called to, and is still there. */
  calledIn: string | null;
  window: ActivityWindow;
  /** 0..1. */
  fireIntensity: number;
  /** Which of what is taking place they have in sight. Null where nobody is drawing it, and then it waits for nobody. */
  inSight: readonly string[] | null;
  /** And which of it would come or go in front of them, whether or not they know what they are looking at. */
  watched: readonly string[];
  /** And which of it their torch is on. */
  lit: readonly string[];
  /** Seconds since the night began, which at a shared fire is the one thing that is the same for everybody. */
  clock: number;
}

export function createObservation(overrides: Partial<DiscoveryObservation> = {}): DiscoveryObservation {
  return {
    places: [],
    stillnessSeconds: 0,
    weatherKind: 'clear',
    weatherNext: null,
    skyEvent: 'none',
    radio: null,
    otherSet: null,
    photographed: [],
    wildlife: [],
    inspecting: null,
    calledIn: null,
    window: 'early-night',
    fireIntensity: 0.5,
    inSight: null,
    watched: [],
    lit: [],
    clock: 0,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Records and events                                                         */
/* -------------------------------------------------------------------------- */

export interface DiscoveryRecord {
  readonly secretId: string;
  /** Seconds into the session it surfaced. */
  readonly at: number;
  /** Which visit to the campsite this was. */
  readonly visitIndex: number;
  readonly oneTime: boolean;
  /** What it left behind. Null for secrets that leave nothing. */
  readonly evidence: string | null;
}

/**
 * A permanent mark left by a one-time event.
 *
 * This is the mechanism behind "a missed one-time event never strands anyone":
 * the tin has been opened, so on every later visit it simply sits closed on
 * the table where anyone can see it.
 */
export interface EvidenceMark {
  readonly secretId: string;
  readonly title: string;
  readonly evidence: string;
  readonly visitIndex: number;
}

/** `went-on`: something more has come of what is taking place. */
export type DiscoveryEventKind = 'discovered' | 'noticing' | 'began' | 'went-on';

export interface DiscoveryEvent {
  readonly kind: DiscoveryEventKind;
  readonly at: number;
  readonly secretId: string;
  readonly title: string;
  /** What it says, without saying it. */
  readonly telling: string;
  readonly channels: readonly MysteryChannel[];
  readonly oneTime: boolean;
  readonly evidence: string | null;
  /** 0..1 how unusual this is — the inverse of the content's surfacing rate. */
  readonly unusualness: number;
  /** It is something that happens, and they were told what it was on an earlier visit. */
  readonly again: boolean;
  /** What there is to hear of it as it begins, or as it goes on, and to see. */
  readonly heard: string | null;
  readonly shows: string | null;
  /** What has come of it, when that is what this is. */
  readonly later: Later | null;
}

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

interface SecretRuntime {
  readonly secret: SecretDefinition;
  readonly conditions: readonly DiscoveryCondition[];
  /** Seconds the conditions have held continuously. */
  heldSeconds: number;
  /** Found by crouching over a thing rather than by being there when it happens. */
  deliberate: boolean;
  /** Seconds they must hold before it can surface. */
  readonly requiredSeconds: number;
  /** True once the player is close enough that the world starts to hint. */
  noticing: boolean;
  discovered: boolean;
  /** Found on a visit before this one. */
  readonly before: boolean;
  /** When tonight it begins, at a shared fire, by the clock. Null where it is somebody sitting still that has it begin. */
  readonly startsAt: number | null;
}

export interface DiscoveryConfig {
  readonly campsiteSeed: number | string;
  readonly secrets: readonly SecretDefinition[];
  /** Explicit conditions, replacing the channel-derived defaults. */
  readonly conditions?: readonly SecretConditions[];
  /** Which visit to this campsite this is. 1 is the first. */
  readonly visitIndex?: number;
  /** What this player already found here, on this or an earlier visit. */
  readonly known?: readonly DiscoveryRecord[];
  /** Subjects already photographed, if the caller is restoring a session. */
  readonly photographed?: readonly string[];
  /** Several people are there, each with a copy of this night, and what takes place has to be the same for all of them. */
  readonly together?: boolean;
}

export interface DiscoveryState {
  readonly seed: number;
  readonly visitIndex: number;
  readonly secrets: readonly SecretRuntime[];
  /** Everything found, earliest first — this visit's finds appended. */
  readonly records: DiscoveryRecord[];
  /** Subjects photographed this session, latched. */
  readonly photographed: string[];
  /** What is taking place, or is only waiting for them to look that way. What goes on all night is in here all night. */
  happenings: Happening[];
  /** Nothing else begins before this, seconds. */
  quietUntil: number;
  elapsed: number;
  events: DiscoveryEvent[];
}

/** Base chance per second once the conditions have been held long enough. */
const SURFACE_RATE = 0.22;
/** And for something they have seen happen on another visit, this much of that. */
const AGAIN = 0.35;
/** How long there is between one thing that happens and the next, seconds. */
const REST_S = 150;
/** At a shared fire: no earlier than this in the evening, and no later, seconds. */
const TOGETHER_S = [240, 1200] as const;

export function createDiscovery(config: DiscoveryConfig): DiscoveryState {
  assertNoGating(config.secrets);
  const seed =
    typeof config.campsiteSeed === 'string' ? hashString(config.campsiteSeed) : config.campsiteSeed >>> 0;
  const known = config.known ?? [];
  const overrides = new Map<string, readonly DiscoveryCondition[]>();
  for (const entry of config.conditions ?? []) overrides.set(entry.secretId, entry.conditions);

  const secrets: SecretRuntime[] = config.secrets.map((secret) => {
    const alreadyFound = known.some((record) => record.secretId === secret.id);
    const conditions = overrides.get(secret.id) ?? defaultConditions(secret);
    /*
     * Two kinds of finding, on two clocks.
     *
     * Most secrets are *witnessed*: a lantern crossing the road, a sound a
     * long way off, the camp being different from how you left it. You are
     * not doing anything — you are there, and it happens — so the wait is
     * long and the surfacing is a chance, because the same evening should not
     * reliably produce the same event.
     *
     * A secret with an `inspecting` condition is not witnessed, it is
     * *examined*. You have walked out to a thing and crouched over it on
     * purpose. Twenty-six seconds of holding still and then a dice roll is
     * the wrong shape for that: it turns care into a stakeout, and a player
     * who does everything right can hold a perfect crouch and get nothing.
     * So a deliberate look is shorter, and once it is held it surfaces —
     * rarity decides how long you have to look, not whether looking works.
     */
    const deliberate = conditions.some((condition) => condition.kind === 'inspecting' || condition.kind === 'called-in');
    /*
     * Everybody at a fire has a copy of the same night, and a light on the road
     * that only one of them could see would be a different night. So there it
     * goes by the clock, which they have in common, and not by who sat still.
     */
    const byTheClock = config.together === true && secret.happens !== undefined && conditions.every(({ kind }) => kind === 'quiet' || kind === 'weather');
    return {
      secret,
      conditions,
      heldSeconds: 0,
      deliberate,
      // A common secret asks for a few seconds of the right conditions; a rare
      // one asks for a real stretch of them.
      // And something that has come all this way does not stay to be waited out.
      requiredSeconds: secret.calledIn !== undefined ? 3 : deliberate ? lerp(12, 5, clamp01(secret.rarity)) : lerp(26, 5, clamp01(secret.rarity)),
      noticing: false,
      // A one-time secret that has already happened never happens again.
      discovered: alreadyFound && secret.oneTime,
      before: alreadyFound,
      startsAt: byTheClock ? new Rng(mixSeeds(seed, hashString(`when:${secret.id}`))).range(...TOGETHER_S) : null,
    };
  });

  return {
    seed,
    visitIndex: config.visitIndex ?? 1,
    secrets,
    records: [...known],
    photographed: [...(config.photographed ?? [])],
    happenings: [],
    quietUntil: 0,
    elapsed: 0,
    events: [],
  };
}

/* -------------------------------------------------------------------------- */
/* Evaluation                                                                 */
/* -------------------------------------------------------------------------- */

function conditionMet(
  condition: DiscoveryCondition,
  observation: DiscoveryObservation,
  state: DiscoveryState,
): boolean {
  switch (condition.kind) {
    case 'at-place':
      return observation.places.includes(condition.placeId);
    case 'quiet':
      return observation.stillnessSeconds >= condition.seconds;
    case 'weather':
      return condition.kinds.includes(observation.weatherKind);
    case 'sky-event':
      return observation.skyEvent === condition.event;
    case 'tuned': {
      const radio = observation.radio;
      if (!radio) return false;
      if (radio.clarity < (condition.clarity ?? MADE_OUT)) return false;
      if (condition.band !== undefined && radio.band !== condition.band) return false;
      if (condition.stationId !== undefined && radio.stationId !== condition.stationId) return false;
      if (condition.dial !== undefined) {
        const tolerance = condition.tolerance ?? 0.05;
        if (Math.abs(radio.dial - condition.dial) > tolerance) return false;
      }
      return true;
    }
    case 'other-set':
      return observation.otherSet === condition.stationId;
    case 'photographed':
      return state.photographed.includes(condition.subjectId);
    case 'inspecting':
      return observation.inspecting === condition.targetId;
    case 'wildlife': {
      return observation.wildlife.some((animal) => {
        if (condition.speciesId !== undefined && animal.speciesId !== condition.speciesId) return false;
        if (condition.persistentOnly === true && !animal.persistent) return false;
        return true;
      });
    }
    case 'called-in':
      return observation.calledIn === condition.speciesId;
    case 'visits':
      return state.visitIndex >= condition.count;
    case 'time-of-night':
      return observation.window === condition.window;
    case 'fire':
      return observation.fireIntensity >= condition.minIntensity;
    default:
      return false;
  }
}

/** True when every condition on a secret currently holds. */
export function conditionsHold(
  state: DiscoveryState,
  secretId: string,
  observation: DiscoveryObservation,
): boolean {
  const runtime = state.secrets.find((candidate) => candidate.secret.id === secretId);
  if (!runtime) return false;
  return runtime.conditions.every((condition) => conditionMet(condition, observation, state));
}

/* -------------------------------------------------------------------------- */
/* Stepping                                                                   */
/* -------------------------------------------------------------------------- */

/** What there is to say about one of them now, and it goes down as found. */
function find(state: DiscoveryState, runtime: SecretRuntime): void {
  runtime.discovered = true;
  state.records.push({
    secretId: runtime.secret.id,
    at: state.elapsed,
    visitIndex: state.visitIndex,
    oneTime: runtime.secret.oneTime,
    evidence: runtime.secret.oneTime ? runtime.secret.leavesEvidence : null,
  });
  state.events.push(buildEvent('discovered', runtime, state));
}

/** One of them begins, or is at least ready to. */
function start(state: DiscoveryState, runtime: SecretRuntime, one: Happening): void {
  state.happenings.push(one);
  if (!one.waits) state.events.push(buildEvent('began', runtime, state));
}

/** And whatever is taking place has got a step further. */
function goOn(state: DiscoveryState, observation: DiscoveryObservation, dt: number): void {
  for (const runtime of state.secrets) {
    const { startsAt, secret } = runtime;
    if (startsAt === null || runtime.discovered || state.happenings.some(({ secretId }) => secretId === secret.id)) continue;
    // Somebody may have come when it was half over.
    const since = observation.clock - startsAt;
    if (since < 0) continue;
    const one = begunAgo(secret.id, secret.happens!, since);
    if (!isOver(one)) start(state, runtime, one);
  }
  if (state.happenings.length === 0) return;
  // One that is only waiting to be looked at goes on waiting for as long as there is something else to see.
  const taken = state.elapsed < state.quietUntil || isTakingPlace(state);
  for (const one of state.happenings) {
    const { waits } = one;
    if (waits && taken) continue;
    stepHappening(one, observation, dt);
    const runtime = state.secrets.find(({ secret }) => secret.id === one.secretId)!;
    if (waits && !one.waits) state.events.push(buildEvent('began', runtime, state));
    for (let later = comesOf(one); later; later = comesOf(one)) state.events.push(buildEvent('went-on', runtime, state, later));
    if (!one.told && canBeTold(one)) {
      one.told = true;
      find(state, runtime);
    }
  }
  const over = state.happenings.filter(isOver);
  if (over.length === 0) return;
  if (over.some(({ waits }) => !waits)) state.quietUntil = state.elapsed + REST_S;
  state.happenings = state.happenings.filter((one) => !isOver(one));
  for (const { secretId, told } of over) {
    // It happened, and nobody was looking. So there is nothing to say about it, and it may happen again.
    const runtime = state.secrets.find(({ secret }) => secret.id === secretId)!;
    if (!told) runtime.heldSeconds = 0;
    runtime.noticing = false;
  }
}

/** It has begun, and it will be over. What goes on all night is part of the night. */
const hasAnEnd = ({ waits, spec }: Happening): boolean => !waits && spec.forS !== undefined;

/** Something is taking place now, and it will be over. Whatever else there is to say about the night can wait for that. */
export const isTakingPlace = ({ happenings }: DiscoveryState): boolean => happenings.some(hasAnEnd);

/** What is so wherever they are and whatever they do. */
const BY_ITSELF: readonly DiscoveryCondition['kind'][] = ['visits', 'weather', 'time-of-night', 'sky-event'];

/** It is staying where they are that brings it on, or a part of what does. */
const comesOfStaying = ({ conditions }: SecretRuntime): boolean => conditions.some(({ kind }) => !BY_ITSELF.includes(kind));

/**
 * Whether the evening has enough in it for now. One that has an end has the
 * night to itself until it gets there, and so has one that begins as soon as
 * they look away. One that only begins if they look that way may never do.
 */
const isBusy = ({ elapsed, quietUntil, happenings }: DiscoveryState): boolean =>
  elapsed < quietUntil || happenings.some((one) => hasAnEnd(one) || (one.waits && one.spec.begins === 'out-of-sight'));

/**
 * Advances the discovery model by one fixed timestep.
 *
 * A secret surfaces when its conditions have held long enough and a seeded
 * roll against its surfacing rate comes up. Nothing is ever forced on the
 * player, and nothing is ever withheld from them either: a secret that never
 * surfaces costs a player nothing at all.
 *
 * For one that is there to be witnessed, that is when it begins to happen, and
 * it has surfaced once they have seen it.
 */
export function stepDiscovery(
  state: DiscoveryState,
  observation: DiscoveryObservation,
  dt: number,
  rng: Rng,
): void {
  state.elapsed += dt;

  for (const subject of observation.photographed) {
    if (!state.photographed.includes(subject)) state.photographed.push(subject);
  }

  goOn(state, observation, dt);

  for (const runtime of state.secrets) {
    if (runtime.discovered) continue;
    const { happens } = runtime.secret;
    if (happens && (runtime.startsAt !== null || isBusy(state) || state.happenings.some(({ secretId }) => secretId === runtime.secret.id))) continue;
    // A secret with no conditions at all never surfaces: an environment that
    // forgot to say how something is found should stay quiet, not fire at
    // random. Every content channel maps to a default, so this is only ever
    // reached by a secret with no channels.
    const holds =
      runtime.conditions.length > 0 &&
      runtime.conditions.every((condition) => conditionMet(condition, observation, state));

    if (!holds) {
      // Attention lapses faster than it accumulates, but not instantly — a
      // moment's distraction does not cost the whole approach.
      runtime.heldSeconds = Math.max(0, runtime.heldSeconds - dt * 1.5);
      runtime.noticing = false;
      continue;
    }

    runtime.heldSeconds += dt;
    if (!runtime.noticing && runtime.heldSeconds >= runtime.requiredSeconds * 0.6) {
      runtime.noticing = true;
      // The world leans in slightly. Sound design, not a marker. Somebody who has seen it happen knows what staying does, and for some of them it does nothing.
      if ((!happens || !runtime.before) && comesOfStaying(runtime)) state.events.push(buildEvent('noticing', runtime, state));
    }
    if (runtime.heldSeconds < runtime.requiredSeconds) continue;

    /*
     * A look that is held is a look that finds it. The roll is what keeps a
     * witnessed secret from being a scheduled event; there is nothing for it
     * to protect when the player is already crouched over the thing.
     */
    if (!runtime.deliberate) {
      const chance = SURFACE_RATE * clamp01(runtime.secret.rarity) * (happens && runtime.before ? AGAIN : 1) * dt;
      if (!rng.chance(chance)) continue;
    }

    if (happens) start(state, runtime, begin(runtime.secret.id, happens, runtime.secret.onAir));
    else find(state, runtime);
  }
}

/**
 * How far into it something that takes place has got, seconds, and nothing if
 * it is not taking place. For whoever draws it, or makes the noise of it.
 */
export function sinceBegan({ happenings }: DiscoveryState, secretId: string): number | null {
  const one = happenings.find((happening) => happening.secretId === secretId);
  return one && !one.waits ? one.seconds : null;
}

function buildEvent(kind: DiscoveryEventKind, runtime: SecretRuntime, state: DiscoveryState, later: Later | null = null): DiscoveryEvent {
  const { happens } = runtime.secret;
  return {
    kind,
    at: state.elapsed,
    secretId: runtime.secret.id,
    title: runtime.secret.title,
    telling: runtime.secret.telling,
    channels: runtime.secret.channels,
    oneTime: runtime.secret.oneTime,
    evidence: runtime.secret.oneTime ? runtime.secret.leavesEvidence : null,
    unusualness: clamp01(1 - runtime.secret.rarity),
    again: runtime.before && happens !== undefined,
    heard: (later ?? happens)?.heard ?? null,
    shows: later ? null : (happens?.shows ?? null),
    later,
  };
}

/* -------------------------------------------------------------------------- */
/* Readouts                                                                   */
/* -------------------------------------------------------------------------- */

export function drainDiscoveryEvents(state: DiscoveryState): DiscoveryEvent[] {
  const events = state.events;
  state.events = [];
  return events;
}

/** Everything found here, this visit and before. */
export function discoveredSecrets(state: DiscoveryState): readonly DiscoveryRecord[] {
  return state.records;
}

export function hasDiscovered(state: DiscoveryState, secretId: string): boolean {
  return state.records.some((record) => record.secretId === secretId);
}

/**
 * The permanent marks left by one-time events, tonight's among them.
 *
 * Those from before tonight are the ones there is something to see of
 * (`RitualState.leftHere`). That is why nobody is ever stranded by a missed
 * event: the story is still standing in the world.
 */
export function permanentEvidence(state: DiscoveryState): readonly EvidenceMark[] {
  const marks: EvidenceMark[] = [];
  for (const record of state.records) {
    if (!record.oneTime || !record.evidence) continue;
    const runtime = state.secrets.find((candidate) => candidate.secret.id === record.secretId);
    marks.push({
      secretId: record.secretId,
      title: runtime ? runtime.secret.title : record.secretId,
      evidence: record.evidence,
      visitIndex: record.visitIndex,
    });
  }
  return marks;
}

/**
 * The outcome of a discovery: what it says and what it leaves.
 *
 * Note what is absent. There is no unlock, and there is no path from here to
 * one — which is the guarantee, expressed as a type (§8).
 */
export function outcomeOf(secret: SecretDefinition): DiscoveryOutcome {
  return { telling: secret.telling, evidence: secret.oneTime ? secret.leavesEvidence : null };
}

export interface DiscoverySignals {
  /** How many things this player has noticed here. Never shown as a total. */
  found: number;
  /** True while the world is leaning in toward something. */
  noticing: boolean;
  /** Permanent marks currently standing in the world. */
  evidenceMarks: number;
}

/**
 * Signals for audio and the significance model.
 *
 * Deliberately reports no denominator: there is no "3 of 7" anywhere in this
 * product, because that would turn a place into a checklist (§5.3).
 */
export function discoverySignals(state: DiscoveryState): DiscoverySignals {
  return {
    found: state.records.length,
    noticing: state.secrets.some((runtime) => runtime.noticing && !runtime.discovered),
    evidenceMarks: permanentEvidence(state).length,
  };
}

/**
 * Turns a discovery into evidence for the significance model.
 *
 * The rarity handed over is the *inverse* of the content's surfacing rate: a
 * secret that rarely surfaces is a rare thing to have seen. A one-time event
 * always counts as a first.
 */
export function discoveryEvidence(
  event: DiscoveryEvent,
  overrides: Partial<SignificanceEvidence> = {},
): SignificanceEvidence {
  return createEvidence('discovery', {
    rarity: event.unusualness,
    isFirst: true,
    interactionCount: 1,
    ...overrides,
  });
}

/**
 * A stable per-secret RNG stream.
 *
 * Handed out so a caller can vary the *presentation* of a discovery — which
 * of three ways the lantern crosses the road tonight — without disturbing the
 * discovery model's own sequence.
 */
export function secretStream(state: DiscoveryState, secretId: string): Rng {
  return new Rng(mixSeeds(state.seed, hashString(`secret:${secretId}`)));
}
