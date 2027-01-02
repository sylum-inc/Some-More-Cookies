/**
 * Hand-rolled runtime validation for the environment catalogue.
 *
 * No schema library here on purpose. `packages/content` sits below the client
 * in the dependency graph (architecture §2) and is loaded on the boot path of
 * a product whose first requirement is that the world starts fast; a validator
 * for a fixed, hand-authored catalogue is a few hundred lines of plain
 * predicates and costs nothing at runtime. `packages/protocol` owns the Zod
 * contracts for anything crossing the wire.
 *
 * The validator is exhaustive on purpose: live ops will eventually push
 * environment data (spec §14), and this is the gate that data has to pass.
 */

import {
  ACTIVITY_WINDOWS as SIM_ACTIVITY_WINDOWS,
  HAUNTS_ANYWHERE,
  QUIRK_POOL,
  RADIO_SOUNDS,
  RADIO_VOICES,
  WOOD_TYPES,
  type FrostWays,
  type FuelGrade,
  type GiftKind,
  type SkyEvent,
  type WeatherKind,
  type WildlifeHaunt,
} from '@somemore/sim';

import {
  ALL_ENVIRONMENTS,
  MAX_REGION_AFFINITY,
  MIN_REGION_AFFINITY,
  REGIONS,
  REVERB_SPACES,
  SEASONAL_EVENT_KINDS,
  type EnvironmentManifest,
  type LandmarkFrom,
  type LandmarkProp,
  type MachineMark,
  type MachineStand,
  type SeasonalEventManifest,
  type SoundsFromAnywhere,
  type StationProgrammingManifest,
} from './schema.js';
import { inTurns, isOfTheGame, PLATE, rowsOf } from './voice.js';

/* -------------------------------------------------------------------------- */
/* Issue reporting                                                            */
/* -------------------------------------------------------------------------- */

export interface ValidationIssue {
  /** Dotted path to the offending value, e.g. `pine_hollow.secrets[2].rarity`. */
  readonly path: string;
  readonly message: string;
}

class Issues {
  readonly list: ValidationIssue[] = [];

  add(path: string, message: string): void {
    this.list.push({ path, message });
  }
}

/* -------------------------------------------------------------------------- */
/* Allowed-value sets                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Written as exhaustive `Record`s so that adding a member to a union in
 * `@somemore/sim` or `./schema.ts` is a *compile* error here rather than a
 * validator that silently accepts or rejects the wrong thing.
 */
function keysOf<K extends string>(record: Record<K, true>): readonly K[] {
  return Object.keys(record) as K[];
}

const FROST_SPREADS = keysOf<FrostWays['spreads']>({ ferns: true, evenly: true, middle: true });
const FROST_INKS = keysOf<FrostWays['ink']>({ white: true, blue: true, gold: true });
const FROST_TO = keysOf<FrostWays['to']>({ air: true, drops: true, runs: true, sheets: true });
const FROST_PANELS = keysOf<NonNullable<FrostWays['panels']>[number]>({ front: true, left: true, right: true });
const FROST_ON = keysOf<NonNullable<FrostWays['on']>>({ bloom: true, salt: true, chalk: true });
const STANDS = keysOf<MachineStand>({ pad: true, slates: true, bedrock: true, deck: true, gravel: true, sleepers: true, sand: true, dust: true, ice: true, grass: true, crust: true, moss: true });
const MARKS = keysOf<MachineMark>({ bleached: true, dusty: true, rusted: true, tally: true, fuse: true, puddle: true });

export const WEATHER_KINDS = keysOf<WeatherKind>({
  clear: true,
  'high-cloud': true,
  overcast: true,
  'light-rain': true,
  rain: true,
  storm: true,
  fog: true,
  snow: true,
  'snow-squall': true,
  wind: true,
});

export const SKY_EVENTS = keysOf<SkyEvent>({
  'meteor-shower': true,
  'heat-lightning': true,
  aurora: true,
  moonbow: true,
  none: true,
});

const TEMPERATURE_BANDS = ['hot', 'warm', 'mild', 'cool', 'cold', 'freezing'];
const MOISTURE_BANDS = ['arid', 'dry', 'balanced', 'damp', 'wet'];
const ALTITUDE_BANDS = ['sea-level', 'lowland', 'upland', 'montane', 'alpine'];
const TREE_COVERS = ['none', 'sparse', 'open', 'moderate', 'dense', 'canopy'];
const WATER_KINDS = [
  'none',
  'creek',
  'river',
  'lake',
  'tarn',
  'sea',
  'blackwater',
  'hot-spring',
  'ephemeral-sheet',
];
const GROUND_MATERIALS = [
  'pine-duff',
  'moss-duff',
  'granite-slab',
  'shield-rock',
  'river-cobble',
  'fine-sand',
  'red-dust',
  'packed-snow',
  'peat-moss',
  'volcanic-ash',
  'grass-thatch',
  'gravel-pad',
  'salt-crust',
  'boardwalk-plank',
  'cracked-clay',
];
const ELEVATIONS = ['flat', 'gentle', 'rolling', 'terraced', 'basin', 'bench', 'ridge', 'steep'];
const LANDMARK_FROM: readonly LandmarkFrom[] = ['trail', 'shore', 'machine', 'beside', 'across', 'north', 'west', 'anywhere'];
const LANDMARK_KINDS = ['natural', 'built', 'abandoned', 'signage', 'water', 'sky', 'camp'];
const WATER_FLOWS = ['still', 'slow', 'lapping', 'running', 'rushing', 'tidal', 'seeping'];
/* The simulation's own list, not a copy of it. See `ActivityWindow`. */
const ACTIVITY_WINDOWS: readonly string[] = SIM_ACTIVITY_WINDOWS;
const WILDLIFE_CUES = [
  'stillness',
  'quiet',
  'firelight',
  'ember-glow',
  'smoke',
  'food-smell',
  'marshmallow-smell',
  'crumbs',
  'flashlight',
  'camera-flash',
  'radio-music',
  'voices',
  'footsteps',
  'sudden-movement',
  'machine-hum',
  'compressor-noise',
  'vapour-plume',
  'warmth',
  'rain',
  'wind',
  'moonlight',
  'open-sky',
  'water-edge',
  'splashing',
  'singing',
  'shelter',
  'cold-air',
];
const WIND_CHARACTERS = [
  'still',
  'breathing',
  'steady',
  'gusting',
  'onshore',
  'channelled',
  'katabatic',
  'buffeting',
];
const ACTIVITY_IDS = [
  'fire-tending',
  'fishing',
  'stone-skipping',
  'stargazing',
  'binoculars',
  'telescope',
  'photography',
  'radio',
  'flashlight',
  'wildlife-watching',
  'strange-objects',
  'foraging',
  'wading',
  'swimming',
  'tide-pooling',
  'driftwood-gathering',
  'snow-tracking',
  'cairn-reading',
  'boardwalk-walk',
  'firefly-watching',
  'hot-spring-soak',
  'echo-calling',
  'rail-walking',
  'moth-sheet',
  'shadow-puppets',
  'grass-whistle',
  'sky-mirror-walking',
  'wind-listening',
  'loon-answering',
];
const ACTIVITY_PROMINENCE = ['available', 'notable', 'signature'];
const RADIO_BANDS = ['fm', 'am', 'shortwave'];
/**
 * How far each goes, in what it is counted in. Two stations were at 27.185 on
 * shortwave, which is kilohertz: that is not a radio any more but a hum.
 */
const ON_THE_BAND: Readonly<Record<string, readonly [number, number]>> = { fm: [30, 300], am: [140, 1800], shortwave: [1800, 30_000] };
const STATION_CHARACTERS = ['lofi', 'ambient', 'environmental', 'strange', 'community', 'weather-service'];
const MYSTERY_CHANNELS = [
  'radio',
  'notes',
  'serial-numbers',
  'diagnostics',
  'strange-objects',
  'distant-sounds',
  'wildlife-behaviour',
  'recurring-figures',
  'campsite-changes',
];
const PERFORMANCE_COSTS = ['light', 'moderate', 'heavy'];

const QUIRK_IDS: readonly string[] = QUIRK_POOL.map((q) => q.id);

/* -------------------------------------------------------------------------- */
/* Budgets (architecture §10)                                                 */
/* -------------------------------------------------------------------------- */

export const MID_TIER_DRAW_CALL_BUDGET = 120;
export const MID_TIER_TRIANGLE_BUDGET = 60_000;
export const DYNAMIC_LIGHT_BUDGET = 6;

/** The catalogue size the spec commits to (§5.4). */
export const MIN_CATALOGUE_SIZE = 10;
export const MAX_CATALOGUE_SIZE = 12;

const ID_PATTERN = /^[a-z0-9_]+$/;
const KEY_PATTERN = /^[a-z0-9_]+$/;
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

/* -------------------------------------------------------------------------- */
/* Primitive predicates                                                       */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(issues: Issues, path: string, value: unknown, maxLength = 4000): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.add(path, 'must be a non-empty string');
    return null;
  }
  if (value.length > maxLength) issues.add(path, `must be at most ${maxLength} characters`);
  return value;
}

function num(issues: Issues, path: string, value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.add(path, 'must be a finite number');
    return null;
  }
  if (value < min || value > max) issues.add(path, `must be within [${min}, ${max}] (got ${value})`);
  return value;
}

function unit(issues: Issues, path: string, value: unknown): number | null {
  return num(issues, path, value, 0, 1);
}

function oneOf(issues: Issues, path: string, value: unknown, allowed: readonly string[]): void {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    issues.add(path, `must be one of: ${allowed.join(', ')}`);
  }
}

function hex(issues: Issues, path: string, value: unknown): void {
  if (typeof value !== 'string' || !HEX_PATTERN.test(value)) {
    issues.add(path, 'must be a #rrggbb colour');
  }
}

function range(issues: Issues, path: string, value: unknown, min = -1e9, max = 1e9): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be a { min, max } range');
    return;
  }
  const lo = num(issues, `${path}.min`, value['min'], min, max);
  const hi = num(issues, `${path}.max`, value['max'], min, max);
  if (lo !== null && hi !== null && lo > hi) issues.add(path, `min (${lo}) must not exceed max (${hi})`);
}

function arrayOf(issues: Issues, path: string, value: unknown, minLength: number, maxLength = 512): unknown[] | null {
  if (!Array.isArray(value)) {
    issues.add(path, 'must be an array');
    return null;
  }
  if (value.length < minLength) issues.add(path, `must contain at least ${minLength} item(s)`);
  if (value.length > maxLength) issues.add(path, `must contain at most ${maxLength} items`);
  return value;
}

function stringsFrom(issues: Issues, path: string, value: unknown, allowed: readonly string[], minLength: number): void {
  const items = arrayOf(issues, path, value, minLength);
  if (!items) return;
  items.forEach((item, i) => oneOf(issues, `${path}[${i}]`, item, allowed));
}

function prose(issues: Issues, path: string, value: unknown, keys: readonly string[]): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  for (const key of keys) str(issues, `${path}.${key}`, value[key]);
}

/* -------------------------------------------------------------------------- */
/* Section validators                                                         */
/* -------------------------------------------------------------------------- */

function validateCharacter(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  oneOf(issues, `${path}.temperature`, value['temperature'], TEMPERATURE_BANDS);
  oneOf(issues, `${path}.moisture`, value['moisture'], MOISTURE_BANDS);
  oneOf(issues, `${path}.altitude`, value['altitude'], ALTITUDE_BANDS);
  oneOf(issues, `${path}.treeCover`, value['treeCover'], TREE_COVERS);
  oneOf(issues, `${path}.water`, value['water'], WATER_KINDS);
  const eeriness = num(issues, `${path}.eeriness`, value['eeriness'], 1, 5);
  if (eeriness !== null && !Number.isInteger(eeriness)) {
    issues.add(`${path}.eeriness`, 'must be an integer 1..5');
  }
}

function validateArrival(issues: Issues, path: string, value: unknown): void {
  prose(issues, path, value, ['approach', 'firstHeard', 'firstSeen', 'underfoot', 'arrivalBeat']);
  if (!isRecord(value)) return;
  range(issues, `${path}.walkSeconds`, value['walkSeconds'], 1, 300);
}

/** One line, on one plate. */
function line(issues: Issues, path: string, value: unknown): void {
  const said = str(issues, path, value);
  if (said === null) return;
  if (rowsOf(said) > PLATE.rows) issues.add(path, `must fit on ${PLATE.rows} rows of ${PLATE.letters} letters`);
  if (isOfTheGame(said)) issues.add(path, 'must be about the place, and not about the game');
}

/** A line that is told in turns, each of which has a plate to itself. */
function turns(issues: Issues, path: string, value: unknown, most = 2): void {
  const said = str(issues, path, value);
  if (said === null) return;
  const told = inTurns(said);
  if (told.length > most) issues.add(path, `must be told in no more than ${most} turns`);
  for (const turn of told) line(issues, path, turn);
}

/** What there is of something here, by what it goes by. */
const idsOf = (list: unknown, key = 'id'): readonly string[] => (Array.isArray(list) ? list.filter(isRecord).map((one) => String(one[key])) : []);

/** Everything that has something to say has a line, and no line is about something that is not here. */
function validateSays(issues: Issues, path: string, value: unknown, { scene, secrets, fuel, activities }: Record<string, unknown>): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const things = landmarkIds(scene);
  const pools = Array.isArray(activities) ? activities.filter(isRecord).find(({ id }) => id === 'tide-pooling') : undefined;

  /** A line for each of `all`, and for nothing that is not one of `any`. */
  const each = (key: string, all: readonly string[], any: readonly string[], check: typeof line): void => {
    const said = value[key];
    if (said === undefined && all.length === 0) return;
    if (!isRecord(said)) {
      issues.add(`${path}.${key}`, 'must be an object');
      return;
    }
    for (const id of new Set([...all, ...Object.keys(said)])) {
      if (any.includes(id)) check(issues, `${path}.${key}.${id}`, said[id]);
      else issues.add(`${path}.${key}.${id}`, 'there is no such thing here');
    }
  };

  const way = ['heard', 'seen', 'underfoot', 'there', 'trail'];
  each('way', way, way, line);
  const place = ['ground', 'lie', 'echo', 'wind', 'cold', 'exposure', 'insects', ...(pools ? ['tide'] : [])];
  each('place', place, place, line);
  each('things', things, things, turns);
  each('covered', pools && typeof pools['at'] === 'string' ? [pools['at']] : [], things, turns);
  each('finds', idsOf(secrets), idsOf(secrets), turns);
  each('since', [], idsOf(secrets), (all, where, said) => {
    if (!isRecord(said)) all.add(where, 'must be an object');
    else for (const [id, one] of Object.entries(said)) if (things.includes(id)) turns(all, `${where}.${id}`, one); else all.add(`${where}.${id}`, 'there is no such thing here');
  });
  const woods = isRecord(fuel) ? idsOf(fuel['sources'], 'woodId') : [];
  each('wood', woods, woods, line);
  turns(issues, `${path}.machine`, value['machine']);
  line(issues, `${path}.radio`, value['radio']);
  // A rail is walked again and again, and there is one for each of the first three goes at it.
  each('tips', [], idsOf(activities), (all, where, said) => turns(all, where, said, where.endsWith('.rail-walking') ? 3 : 2));
}

function validateScene(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  oneOf(issues, `${path}.ground`, value['ground'], GROUND_MATERIALS);
  str(issues, `${path}.groundNote`, value['groundNote']);
  oneOf(issues, `${path}.elevation`, value['elevation'], ELEVATIONS);
  str(issues, `${path}.elevationNote`, value['elevationNote']);
  num(issues, `${path}.drawDistanceM`, value['drawDistanceM'], 10, 1000);
  unit(issues, `${path}.skyOpenness`, value['skyOpenness']);
  num(issues, `${path}.walkableRadiusM`, value['walkableRadiusM'], 12, 200);

  const kits = arrayOf(issues, `${path}.vegetation`, value['vegetation'], 1, 12);
  kits?.forEach((kit, i) => {
    const kitPath = `${path}.vegetation[${i}]`;
    if (!isRecord(kit)) {
      issues.add(kitPath, 'must be an object');
      return;
    }
    const kitId = str(issues, `${kitPath}.kitId`, kit['kitId'], 64);
    if (kitId !== null && !KEY_PATTERN.test(kitId)) issues.add(`${kitPath}.kitId`, 'must match ^[a-z0-9_]+$');
    str(issues, `${kitPath}.label`, kit['label']);
    num(issues, `${kitPath}.density`, kit['density'], 0, 1000);
    range(issues, `${kitPath}.heightRange`, kit['heightRange'], 0, 120);
    if (typeof kit['lowTierDrop'] !== 'boolean') issues.add(`${kitPath}.lowTierDrop`, 'must be a boolean');
    str(issues, `${kitPath}.note`, kit['note']);
  });

  const landmarks = arrayOf(issues, `${path}.landmarks`, value['landmarks'], 2, 16);
  landmarks?.forEach((landmark, i) => {
    const lmPath = `${path}.landmarks[${i}]`;
    if (!isRecord(landmark)) {
      issues.add(lmPath, 'must be an object');
      return;
    }
    const lmId = str(issues, `${lmPath}.id`, landmark['id'], 64);
    if (lmId !== null && !KEY_PATTERN.test(lmId)) issues.add(`${lmPath}.id`, 'must match ^[a-z0-9_]+$');
    str(issues, `${lmPath}.label`, landmark['label']);
    oneOf(issues, `${lmPath}.kind`, landmark['kind'], LANDMARK_KINDS);
    if (typeof landmark['handcrafted'] !== 'boolean') issues.add(`${lmPath}.handcrafted`, 'must be a boolean');
    const { stands } = landmark;
    if (stands !== undefined) {
      if (!isRecord(stands)) issues.add(`${lmPath}.stands`, 'must be an object when present');
      else {
        oneOf(issues, `${lmPath}.stands.from`, stands['from'], LANDMARK_FROM);
        num(issues, `${lmPath}.stands.outM`, stands['outM'], -40, 70);
        if (stands['asideM'] !== undefined) num(issues, `${lmPath}.stands.asideM`, stands['asideM'], -40, 40);
        if (stands['northward'] !== undefined && (typeof stands['northward'] !== 'boolean' || stands['from'] !== 'shore')) issues.add(`${lmPath}.stands.northward`, 'must be a boolean, along the shore');
        if (stands['roomM'] !== undefined) num(issues, `${lmPath}.stands.roomM`, stands['roomM'], 0.2, 12);
        if (stands['behindM'] !== undefined) num(issues, `${lmPath}.stands.behindM`, stands['behindM'], 0, 12);
        for (const key of ['afar', 'outlined', 'runs']) if (stands[key] !== undefined && stands[key] !== true) issues.add(`${lmPath}.stands.${key}`, 'must be true, or not there');
        if (stands['wings'] !== undefined) {
          const { wings } = stands;
          if (!isRecord(wings)) issues.add(`${lmPath}.stands.wings`, 'must be an object when present');
          else for (const key of ['asideM', 'roomM']) num(issues, `${lmPath}.stands.wings.${key}`, wings[key], 0.2, 12);
        }
        const others = landmarks.filter((other) => isRecord(other) && other['id'] !== landmark['id']).map((other) => (other as Record<string, unknown>)['id']);
        if (stands['from'] === 'beside' && !others.includes(stands['beside'])) issues.add(`${lmPath}.stands.beside`, 'must be the id of another landmark here');
        if (stands['from'] === 'shore' && value['water'] === undefined) issues.add(`${lmPath}.stands.from`, 'there is no water here');
      }
    }
    str(issues, `${lmPath}.note`, landmark['note']);
  });

  const water = value['water'];
  if (water !== undefined) {
    const wPath = `${path}.water`;
    if (!isRecord(water)) {
      issues.add(wPath, 'must be an object when present');
    } else {
      oneOf(issues, `${wPath}.kind`, water['kind'], WATER_KINDS);
      if (water['kind'] === 'none') issues.add(`${wPath}.kind`, 'omit the water feature entirely instead of using "none"');
      str(issues, `${wPath}.label`, water['label']);
      num(issues, `${wPath}.widthM`, water['widthM'], 0.1, 100_000);
      oneOf(issues, `${wPath}.flow`, water['flow'], WATER_FLOWS);
      unit(issues, `${wPath}.clarity`, water['clarity']);
      if (typeof water['fishable'] !== 'boolean') issues.add(`${wPath}.fishable`, 'must be a boolean');
      if (typeof water['skippable'] !== 'boolean') issues.add(`${wPath}.skippable`, 'must be a boolean');
      str(issues, `${wPath}.note`, water['note']);
    }
  }

  const fog = value['fog'];
  if (!isRecord(fog)) {
    issues.add(`${path}.fog`, 'must be an object');
  } else {
    hex(issues, `${path}.fog.colour`, fog['colour']);
    num(issues, `${path}.fog.density`, fog['density'], 0, 1);
    str(issues, `${path}.fog.note`, fog['note']);
  }

  const palette = value['nightPalette'];
  if (!isRecord(palette)) {
    issues.add(`${path}.nightPalette`, 'must be an object');
  } else {
    for (const key of ['zenith', 'horizon', 'ground', 'foliage', 'rock', 'fireGlow', 'moonlight', 'shadow']) {
      hex(issues, `${path}.nightPalette.${key}`, palette[key]);
    }
    const water2 = palette['water'];
    if (water2 !== null) hex(issues, `${path}.nightPalette.water`, water2);
  }
}

function validateWeather(issues: Issues, path: string, value: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  str(issues, `${path}.id`, value['id'], 64);

  const weights = value['weights'];
  if (!isRecord(weights)) {
    issues.add(`${path}.weights`, 'must be an object');
  } else {
    const entries = Object.entries(weights);
    if (entries.length === 0) issues.add(`${path}.weights`, 'must weight at least one weather kind');
    for (const [kind, weight] of entries) {
      if (!WEATHER_KINDS.includes(kind as WeatherKind)) {
        issues.add(`${path}.weights.${kind}`, `is not a WeatherKind (one of: ${WEATHER_KINDS.join(', ')})`);
        continue;
      }
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
        issues.add(`${path}.weights.${kind}`, 'must be a finite weight greater than zero');
      }
    }
  }

  num(issues, `${path}.baseTempC`, value['baseTempC'], -60, 55);
  num(issues, `${path}.baseWind`, value['baseWind'], 0, 30);
  unit(issues, `${path}.exposure`, value['exposure']);
  unit(issues, `${path}.skyEventChance`, value['skyEventChance']);
  num(issues, `${path}.transitionSeconds`, value['transitionSeconds'], 10, 3600);

  const events = arrayOf(issues, `${path}.skyEvents`, value['skyEvents'], 0, 8);
  events?.forEach((event, i) => {
    const ePath = `${path}.skyEvents[${i}]`;
    if (typeof event !== 'string' || !SKY_EVENTS.includes(event as SkyEvent)) {
      issues.add(ePath, `must be a SkyEvent (one of: ${SKY_EVENTS.join(', ')})`);
    } else if (event === 'none') {
      issues.add(ePath, '"none" is the absence of an event and must not be listed');
    }
  });

  // Where in the sky to look for the two that are somewhere. Neither has to be
  // said: a live event can bring an aurora to a campsite that never had one.
  if (value['auroraHigh'] !== undefined) unit(issues, `${path}.auroraHigh`, value['auroraHigh']);
  if (value['fogClosesToM'] !== undefined) num(issues, `${path}.fogClosesToM`, value['fogClosesToM'], 4, 40);
  const behind = value['lightningBehind'];
  const known = landmarkIds(scene);
  if (behind !== undefined && !known.includes(behind as string)) {
    issues.add(`${path}.lightningBehind`, `must be a landmark here (one of: ${known.join(', ')})`);
  }
}

/** Where a sound comes from, where that is not one of the landmarks. */
const SOUNDS_FROM: readonly string[] = ['anywhere', 'overhead', 'underfoot', 'all-round', 'the-water', 'the-trail', 'the-wind', 'the-line', 'the-grove'] satisfies SoundsFromAnywhere[];

/** The ids of a scene's landmarks, for whatever else has to name one; or of those of them that are of that kind. */
function landmarkIds(scene: unknown, kind?: LandmarkProp['kind']): string[] {
  const landmarks = isRecord(scene) && Array.isArray(scene['landmarks']) ? scene['landmarks'] : [];
  return landmarks.flatMap((landmark) => (isRecord(landmark) && typeof landmark['id'] === 'string' && (kind === undefined || landmark['kind'] === kind) ? [landmark['id']] : []));
}

const FUEL_SORTS = keysOf<FuelGrade>({ tinder: true, kindling: true, log: true });

/** As many pieces as a campsite can say that there are of anything: after that it is "a stack". */
const PIECES = [1, 12] as const;

/** Which sorts of a wood there are: at least one of them, and how many where that is known. */
function validateSorts(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  if (Object.keys(value).length === 0) issues.add(path, 'must have at least one sort of it in it');
  for (const [sort, many] of Object.entries(value)) {
    oneOf(issues, `${path}.${sort}`, sort, FUEL_SORTS);
    if (many === true) continue;
    const pieces = num(issues, `${path}.${sort}`, many, ...PIECES);
    if (pieces !== null && !Number.isInteger(pieces)) issues.add(`${path}.${sort}`, `must be a whole number of pieces (got ${pieces})`);
  }
}

/** What grows here, by the kits that it is planted from. */
function kitIds(scene: unknown): string[] {
  const kits = isRecord(scene) && Array.isArray(scene['vegetation']) ? scene['vegetation'] : [];
  return kits.flatMap((kit) => (isRecord(kit) && typeof kit['kitId'] === 'string' ? [kit['kitId']] : []));
}

function validateFuel(issues: Issues, path: string, value: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  str(issues, `${path}.note`, value['note']);
  const sources = arrayOf(issues, `${path}.sources`, value['sources'], 1, 8);
  sources?.forEach((source, i) => {
    const sPath = `${path}.sources[${i}]`;
    if (!isRecord(source)) {
      issues.add(sPath, 'must be an object');
      return;
    }
    const woodId = source['woodId'];
    if (typeof woodId !== 'string' || WOOD_TYPES[woodId] === undefined) {
      issues.add(
        `${sPath}.woodId`,
        `must be a WOOD_TYPES id (one of: ${Object.keys(WOOD_TYPES).join(', ')})`,
      );
    }
    const weight = source['weight'];
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
      issues.add(`${sPath}.weight`, 'must be a finite availability weight greater than zero');
    }
    str(issues, `${sPath}.foundAs`, source['foundAs']);
    num(issues, `${sPath}.moistureBias`, source['moistureBias'], -1, 1);
    if (source['called'] !== undefined) str(issues, `${sPath}.called`, source['called'], 24);
    if (source['by'] !== undefined) oneOf(issues, `${sPath}.by`, source['by'], [...landmarkIds(scene), ...kitIds(scene)]);
    if (source['sorts'] !== undefined) validateSorts(issues, `${sPath}.sorts`, source['sorts']);
  });
}

const HAUNT_ON = keysOf<WildlifeHaunt['on']>({ ground: true, perch: true, trunk: true, shallows: true, water: true, air: true, unseen: true });

const SWARMS = keysOf<NonNullable<WildlifeHaunt['swarms']>>({ lights: true, column: true, carpet: true });

/** Each of a haunt's numbers, and the least and most of it there could be. */
const HAUNT_NUMBERS = {
  offM: [0, 120],
  upM: [0, 40],
  wadesM: [0, 1],
  roamsM: [0, 30],
  many: [1, 600],
} as const;

/** Where an animal is to be found: somewhere there is, at this campsite. */
function validateHaunt(issues: Issues, path: string, value: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  oneOf(issues, `${path}.on`, value['on'], HAUNT_ON);
  num(issues, `${path}.pace`, value['pace'], 0.01, 12);
  for (const [name, [least, most]] of Object.entries(HAUNT_NUMBERS)) if (value[name] !== undefined) num(issues, `${path}.${name}`, value[name], least, most);
  if (value['swarms'] !== undefined) oneOf(issues, `${path}.swarms`, value['swarms'], SWARMS);
  for (const name of ['flies', 'darts', 'passes', 'hides', 'always']) if (value[name] !== undefined && typeof value[name] !== 'boolean') issues.add(`${path}.${name}`, 'must be a boolean');
  const places = [...HAUNTS_ANYWHERE, ...landmarkIds(scene)];
  for (const name of ['by', 'from']) if (value[name] !== undefined) oneOf(issues, `${path}.${name}`, value[name], places);
  if (value['home'] !== undefined) oneOf(issues, `${path}.home`, value['home'], landmarkIds(scene));
  // In the water, unless it is water that something here is holding.
  const wet = value['by'] === 'shore' || ((value['on'] === 'water' || value['on'] === 'shallows') && value['by'] === undefined);
  if (wet && isRecord(scene) && scene['water'] === undefined) issues.add(path, 'needs water, and there is none here');
}

function validateWildlife(issues: Issues, path: string, value: unknown, scene: unknown): void {
  const roster = arrayOf(issues, path, value, 1, 12);
  if (!roster) return;
  const seen = new Set<string>();
  roster.forEach((entry, i) => {
    const ePath = `${path}[${i}]`;
    if (!isRecord(entry)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    const id = str(issues, `${ePath}.id`, entry['id'], 64);
    if (id !== null) {
      if (!KEY_PATTERN.test(id)) issues.add(`${ePath}.id`, 'must match ^[a-z0-9_]+$');
      if (seen.has(id)) issues.add(`${ePath}.id`, `duplicate wildlife id "${id}"`);
      seen.add(id);
    }
    str(issues, `${ePath}.label`, entry['label']);
    unit(issues, `${ePath}.shyness`, entry['shyness']);
    unit(issues, `${ePath}.curiosity`, entry['curiosity']);
    stringsFrom(issues, `${ePath}.window`, entry['window'], ACTIVITY_WINDOWS, 1);
    stringsFrom(issues, `${ePath}.attractedBy`, entry['attractedBy'], WILDLIFE_CUES, 1);
    stringsFrom(issues, `${ePath}.repelledBy`, entry['repelledBy'], WILDLIFE_CUES, 0);
    if (typeof entry['canPersist'] !== 'boolean') issues.add(`${ePath}.canPersist`, 'must be a boolean');
    if (typeof entry['investigatesObjects'] !== 'boolean') {
      issues.add(`${ePath}.investigatesObjects`, 'must be a boolean');
    }
    const traces = arrayOf(issues, `${ePath}.traces`, entry['traces'], 1, 8);
    traces?.forEach((trace, t) => str(issues, `${ePath}.traces[${t}]`, trace));
    str(issues, `${ePath}.note`, entry['note']);
    validateHaunt(issues, `${ePath}.haunt`, entry['haunt'], scene);
    if (isRecord(entry['haunt']) && entry['haunt']['always'] === true && entry['canPersist'] !== true) issues.add(`${ePath}.haunt.always`, 'is always the same one, so it has to be one that can persist');
  });
}

/** What comes back. Something has to be said of it, and it is said of the last. */
function validateEchoes(issues: Issues, path: string, value: unknown, landmarks: readonly string[]): void {
  const list = arrayOf(issues, path, value, 1, 3);
  let after = 0;
  list?.forEach((echo, i) => {
    const ePath = `${path}[${i}]`;
    if (!isRecord(echo)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    num(issues, `${ePath}.afterS`, echo['afterS'], 0.05, 4);
    if (typeof echo['afterS'] === 'number') {
      if (echo['afterS'] <= after) issues.add(`${ePath}.afterS`, 'must be later than the one before it');
      after = echo['afterS'];
    }
    unit(issues, `${ePath}.level`, echo['level']);
    unit(issues, `${ePath}.darker`, echo['darker']);
    if (echo['changed'] !== undefined) unit(issues, `${ePath}.changed`, echo['changed']);
    if (echo['off'] !== undefined && !landmarks.includes(echo['off'] as string)) issues.add(`${ePath}.off`, 'must be a landmark here');
    for (const said of ['voice', 'clap']) if (echo[said] !== undefined) str(issues, `${ePath}.${said}`, echo[said]);
  });
}

function validateAmbience(issues: Issues, path: string, value: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const wind = value['wind'];
  if (!isRecord(wind)) {
    issues.add(`${path}.wind`, 'must be an object');
  } else {
    oneOf(issues, `${path}.wind.character`, wind['character'], WIND_CHARACTERS);
    unit(issues, `${path}.wind.baseLevel`, wind['baseLevel']);
    unit(issues, `${path}.wind.gustiness`, wind['gustiness']);
    str(issues, `${path}.wind.material`, wind['material']);
  }
  unit(issues, `${path}.insectDensity`, value['insectDensity']);
  str(issues, `${path}.insectNote`, value['insectNote']);
  const drawn = value['atALight'];
  if (drawn !== undefined) {
    if (!isRecord(drawn)) issues.add(`${path}.atALight`, 'must be an object');
    else {
      oneOf(issues, `${path}.atALight.of`, drawn['of'], ['moth', 'cranefly', 'fly']);
      num(issues, `${path}.atALight.many`, drawn['many'], 1, 12);
      if (drawn['by'] !== undefined) oneOf(issues, `${path}.atALight.by`, drawn['by'], ['fire']);
    }
  }
  unit(issues, `${path}.waterPresence`, value['waterPresence']);
  oneOf(issues, `${path}.reverb`, value['reverb'], REVERB_SPACES);
  str(issues, `${path}.reverbNote`, value['reverbNote']);
  if (value['echoes'] !== undefined) validateEchoes(issues, `${path}.echoes`, value['echoes'], landmarkIds(scene));
  num(issues, `${path}.nightFloorDb`, value['nightFloorDb'], -90, -10);

  const events = arrayOf(issues, `${path}.distantEvents`, value['distantEvents'], 1, 10);
  const seen = new Set<string>();
  events?.forEach((event, i) => {
    const ePath = `${path}.distantEvents[${i}]`;
    if (!isRecord(event)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    const id = str(issues, `${ePath}.id`, event['id'], 64);
    if (id !== null) {
      if (!KEY_PATTERN.test(id)) issues.add(`${ePath}.id`, 'must match ^[a-z0-9_]+$');
      if (seen.has(id)) issues.add(`${ePath}.id`, `duplicate distant sound id "${id}"`);
      seen.add(id);
    }
    str(issues, `${ePath}.label`, event['label']);
    const weight = event['weight'];
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
      issues.add(`${ePath}.weight`, 'must be a finite weight greater than zero');
    }
    num(issues, `${ePath}.minGapSeconds`, event['minGapSeconds'], 1, 3600);
    str(issues, `${ePath}.note`, event['note']);
    if (![...SOUNDS_FROM, ...landmarkIds(scene)].includes(event['from'] as string)) issues.add(`${ePath}.from`, `must be one of ${SOUNDS_FROM.join(', ')}, or a landmark here`);
    if (event['windMs'] !== undefined) num(issues, `${ePath}.windMs`, event['windMs'], 0.5, 9);
    const line = event['line'];
    if ((event['from'] === 'the-wind') !== isRecord(line)) issues.add(`${ePath}.line`, 'is what comes from the wind, and only that');
    if (isRecord(line)) {
      num(issues, `${ePath}.line.inS`, line['inS'], 1, 60);
      num(issues, `${ePath}.line.strongMs`, line['strongMs'], 1, 9);
    }
    const during = event['during'];
    if (during !== undefined && !SKY_EVENTS.includes(during as SkyEvent)) {
      issues.add(`${ePath}.during`, `must be a SkyEvent (one of: ${SKY_EVENTS.join(', ')})`);
    }
  });
}

/** The ones that are done with your own voice, and are nothing without something to send it back. */
const CALLING: readonly unknown[] = ['echo-calling', 'loon-answering'];
/** And the ones that are something to have done, at the one thing there is to do them with. */
const KEEPS: readonly unknown[] = ['hot-spring-soak', 'moth-sheet', 'shadow-puppets', 'wind-listening'];
/** And the one that is done anywhere there is grass, and is something to have learned. */
const WHISTLE = 'grass-whistle';
/** And the one that is done along a line with two ends to it. */
const RAIL = 'rail-walking';

const HANDWRITING = ['pencil', 'pen', 'ink', 'capitals', 'yours'] as const;

/** One page of a book people sign. `dated` is that they wrote the day down themselves. */
function validatePage(issues: Issues, path: string, page: unknown, dated: boolean): void {
  if (!isRecord(page)) {
    issues.add(path, 'must be an object');
    return;
  }
  if (dated) str(issues, `${path}.when`, page['when'], 24);
  else if (page['when'] !== undefined) issues.add(`${path}.when`, 'is whenever they came, which is not known here');
  oneOf(issues, `${path}.hand`, page['hand'], HANDWRITING);
  if (page['by'] !== undefined) str(issues, `${path}.by`, page['by'], 24);
  if (page['drew'] !== undefined) unit(issues, `${path}.drew`, page['drew']);
  // Whoever has drawn something need not have said anything.
  if (page['says'] !== '' || page['drew'] === undefined) str(issues, `${path}.says`, page['says'], 110);
}

function validateBook(issues: Issues, path: string, book: unknown, isSecret: (id: unknown) => boolean): void {
  if (!isRecord(book)) {
    issues.add(path, 'must be an object');
    return;
  }
  if (!isSecret(book['tells'])) issues.add(`${path}.tells`, 'must be a secret here');
  arrayOf(issues, `${path}.pages`, book['pages'], 6, 40)?.forEach((page, i) => validatePage(issues, `${path}.pages[${i}]`, page, true));
  const seen = new Set<unknown>();
  arrayOf(issues, `${path}.since`, book['since'], 4, 40)?.forEach((page, i) => {
    validatePage(issues, `${path}.since[${i}]`, page, false);
    const id = isRecord(page) ? page['id'] : undefined;
    if (typeof id !== 'string' || !KEY_PATTERN.test(id) || seen.has(id)) issues.add(`${path}.since[${i}].id`, 'must match ^[a-z0-9_]+$, and be nobody else');
    seen.add(id);
  });
  validatePage(issues, `${path}.answer`, book['answer'], false);
}

function validateActivities(issues: Issues, path: string, value: unknown, { scene, ambience, wildlife, secrets }: Record<string, unknown>): void {
  const has = (list: unknown, id: unknown): boolean => Array.isArray(list) && list.some((entry) => isRecord(entry) && entry['id'] === id);
  const list = arrayOf(issues, path, value, 3, 16);
  if (!list) return;
  const seen = new Set<string>();
  list.forEach((entry, i) => {
    const ePath = `${path}[${i}]`;
    if (!isRecord(entry)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    const id = entry['id'];
    oneOf(issues, `${ePath}.id`, id, ACTIVITY_IDS);
    if (typeof id === 'string') {
      if (seen.has(id)) issues.add(`${ePath}.id`, `duplicate activity "${id}"`);
      seen.add(id);
    }
    str(issues, `${ePath}.label`, entry['label']);
    oneOf(issues, `${ePath}.prominence`, entry['prominence'], ACTIVITY_PROMINENCE);
    str(issues, `${ePath}.note`, entry['note']);
    if (entry['ultraviolet'] !== undefined && (entry['ultraviolet'] !== true || id !== 'flashlight')) {
      issues.add(`${ePath}.ultraviolet`, 'must be true, on a flashlight, or left out');
    }
    const at = entry['at'];
    const water = isRecord(scene) && scene['water'] !== undefined;
    if (at !== undefined && !(at === 'water-edge' ? water : landmarkIds(scene).includes(at as string))) {
      issues.add(`${ePath}.at`, 'must be a landmark here, or water-edge where there is water');
    }
    if (CALLING.includes(id)) {
      const echoes = isRecord(ambience) ? ambience['echoes'] : undefined;
      if (at === undefined || echoes === undefined) issues.add(ePath, 'must say where it is done from, and the ambience must say what comes back');
      // Whoever has called is told what came back. Where nobody can, there is nothing to say: a stone comes back, and that is heard.
      const last = Array.isArray(echoes) ? echoes[echoes.length - 1] : undefined;
      if (isRecord(last)) for (const said of ['voice', 'clap']) if (last[said] === undefined) issues.add(`${ePath}.at`, `the last of what comes back there must have a \`${said}\``);
    }
    const pools = id === 'tide-pooling';
    if (pools) {
      str(issues, `${ePath}.resident`, entry['resident']);
      if (at === undefined || at === 'water-edge') issues.add(`${ePath}.at`, 'must be the shelf they are in');
    } else if (entry['resident'] !== undefined) issues.add(ePath, 'only tide pools are lived in');
    const book = entry['book'];
    if (book !== undefined) validateBook(issues, `${ePath}.book`, book, (secret) => has(secrets, secret));
    if (KEEPS.includes(id) || book !== undefined) {
      str(issues, `${ePath}.kept`, entry['kept']);
      if (at === undefined || at === 'water-edge') issues.add(`${ePath}.at`, 'must be what there is to sit in, to hang it on, to throw it towards, to listen to, or to find it under');
    } else if (id === WHISTLE) {
      str(issues, `${ePath}.kept`, entry['kept']);
      const brings = isRecord(entry['brings']) ? entry['brings'] : {};
      if (!has(wildlife, brings['species'])) issues.add(`${ePath}.brings.species`, 'must be a species here');
      str(issues, `${ePath}.brings.seen`, brings['seen']);
    } else if (id === RAIL) {
      str(issues, `${ePath}.kept`, entry['kept']);
      for (const way of ['out', 'back'] as const) {
        const end = isRecord(entry['ends']) ? entry['ends'][way] : undefined;
        for (const word of ['found', 'kept'] as const) str(issues, `${ePath}.ends.${way}.${word}`, isRecord(end) ? end[word] : undefined);
      }
    } else if (entry['kept'] !== undefined) issues.add(`${ePath}.kept`, 'is of a soak, a moth sheet, a shadow, a wall, a book, a blade of grass or a rail');
    if (entry['brings'] !== undefined && id !== WHISTLE) issues.add(`${ePath}.brings`, 'is of a blade of grass');
    if (entry['ends'] !== undefined && id !== RAIL) issues.add(`${ePath}.ends`, 'is of a line of rails');
    const answered = entry['answered'];
    if (answered !== undefined) {
      if (!CALLING.includes(id) || !isRecord(answered)) issues.add(`${ePath}.answered`, 'must be an object, on an activity that is calling out');
      else {
        if (!has(wildlife, answered['by'])) issues.add(`${ePath}.answered.by`, 'must be a species here');
        if (!has(isRecord(ambience) && ambience['distantEvents'], answered['asks'])) issues.add(`${ePath}.answered.asks`, 'must be a distant sound here');
        str(issues, `${ePath}.answered.far`, answered['far']);
        str(issues, `${ePath}.answered.near`, answered['near']);
      }
    }
  });
  if (!list.some((entry) => isRecord(entry) && entry['prominence'] === 'signature')) {
    issues.add(path, 'must include at least one signature activity — every environment needs something only it has');
  }
}

function validateRadio(issues: Issues, path: string, value: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  unit(issues, `${path}.baseReception`, value['baseReception']);
  str(issues, `${path}.receptionNote`, value['receptionNote']);
  str(issues, `${path}.betweenStations`, value['betweenStations']);

  validateStationList(issues, `${path}.stations`, value['stations'], 1, 12, landmarkIds(scene));
  const { leftOn: left, bestAt: best } = value;
  if (isRecord(left)) {
    oneOf(issues, `${path}.leftOn.station`, left['station'], stationIds(value));
    oneOf(issues, `${path}.leftOn.at`, left['at'], landmarkIds(scene));
  } else if (left !== undefined) issues.add(`${path}.leftOn`, 'must be an object');
  if (isRecord(best)) {
    oneOf(issues, `${path}.bestAt.what`, best['what'], ['the-trail', ...landmarkIds(scene)]);
    fromTo(issues, `${path}.bestAt.m`, best['m'], 0, 60, 'down');
    unit(issues, `${path}.bestAt.elsewhere`, best['elsewhere']);
  } else if (best !== undefined) issues.add(`${path}.bestAt`, 'must be an object');
}

const stationIds = (radio: unknown): readonly string[] =>
  isRecord(radio) && Array.isArray(radio['stations']) ? radio['stations'].flatMap((station) => (isRecord(station) && typeof station['id'] === 'string' ? [station['id']] : [])) : [];

/** Where on the dial something is that is on the radio: on one of the stations here, and in something that station plays. */
function validateOnAir(issues: Issues, path: string, value: unknown, radio: unknown): void {
  if (!isRecord(value) || !isRecord(radio)) {
    issues.add(path, 'must be an object');
    return;
  }
  const { station, during, besides } = value;
  oneOf(issues, `${path}.station`, station, stationIds(radio));
  const plays = (radio['stations'] as readonly unknown[]).find((one) => isRecord(one) && one['id'] === station);
  const blocks = isRecord(plays) && Array.isArray(plays['plays']) ? plays['plays'] : [];
  if (during !== undefined) oneOf(issues, `${path}.during`, during, blocks.flatMap((block) => (isRecord(block) ? [block['sounds'] as string] : [])));
  if (besides !== undefined) oneOf(issues, `${path}.besides`, besides, isRecord(radio['leftOn']) ? [radio['leftOn']['station'] as string] : []);
}

/** What of it goes into the Passport, and what is on that. To be listed as a station it has to be on the radio. */
function validatePressed(issues: Issues, path: string, value: unknown, onAir: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const { of } = value;
  oneOf(issues, `${path}.of`, of, ['permit', 'station']);
  if (of === 'permit') str(issues, `${path}.to`, value['to'], 64);
  if (of === 'station' && onAir === undefined) issues.add(`${path}.of`, 'must be a permit, or be on the radio');
  str(issues, `${path}.reads`, value['reads'], 100);
}

/** How they are found that there is something to look at, and nothing that has to happen first. */
const LOOKED_AT: readonly string[] = ['notes', 'strange-objects', 'serial-numbers', 'diagnostics'];

/**
 * How one that is witnessed goes. What would never be said is an error, because
 * it looks exactly like one that only has not happened yet: to be told after the
 * end of it, or to wait for them to have seen some of it and not say how much.
 */
function validateHappens(issues: Issues, path: string, value: unknown, channels: unknown, scene: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  if (Array.isArray(channels) && channels.some((channel) => LOOKED_AT.includes(channel as string))) issues.add(path, 'is for what takes place, and this is something to look at');
  const told = num(issues, `${path}.toldAtS`, value['toldAtS'], 0, 1200);
  const { inWeather, forS, seenS, staysAtS, begins, ends, strays, stopsFor, later, heard, shows } = value;
  if (inWeather !== undefined) stringsFrom(issues, `${path}.inWeather`, inWeather, WEATHER_KINDS, 1);
  if (ends !== undefined) {
    oneOf(issues, `${path}.ends`, ends, ['unseen']);
    if (inWeather === undefined) issues.add(`${path}.inWeather`, 'must say what weather it is over with, if it ends with that');
    if (forS !== undefined) issues.add(`${path}.forS`, 'is for what ends by itself, and this ends with the weather');
  }
  if (strays !== undefined) {
    if (isRecord(strays)) {
      oneOf(issues, `${path}.strays.what`, strays['what'], landmarkIds(scene));
      num(issues, `${path}.strays.onM`, strays['onM'], 4, 12);
    } else issues.add(`${path}.strays`, 'must be an object');
    if (begins !== 'unseen' || ends !== 'unseen') issues.add(`${path}.strays`, 'is never to be seen going, so it must begin and end unseen');
  }
  if (forS !== undefined) {
    const long = num(issues, `${path}.forS`, forS, 1, 1200);
    if (long !== null && told !== null && told > long) issues.add(`${path}.toldAtS`, 'must not be after the end of it');
  }
  if (seenS !== undefined) num(issues, `${path}.seenS`, seenS, 0.5, 60);
  if (staysAtS !== undefined) {
    const stays = num(issues, `${path}.staysAtS`, staysAtS, 0, 1200);
    if (stays !== null && told !== null && stays > told) issues.add(`${path}.staysAtS`, 'must be before it is told');
    if (seenS === undefined) issues.add(`${path}.seenS`, 'must say how much of it they have to see, if it waits for that');
  }
  if (begins !== undefined) oneOf(issues, `${path}.begins`, begins, ['in-sight', 'out-of-sight', 'unseen']);
  if (stopsFor !== undefined) oneOf(issues, `${path}.stopsFor`, stopsFor, ['torch']);
  if (later !== undefined) validateLater(issues, `${path}.later`, later, forS, scene);
  if (heard !== undefined) str(issues, `${path}.heard`, heard, 40);
  if (shows !== undefined) str(issues, `${path}.shows`, shows, 60);
}

/** What comes of something further on: each of them a gust, or something to hear, and one after another. */
function validateLater(issues: Issues, path: string, value: unknown, forS: unknown, scene: unknown): void {
  let before = 0;
  arrayOf(issues, path, value, 1, 12)?.forEach((entry, i) => {
    const ePath = `${path}[${i}]`;
    if (!isRecord(entry)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    const at = num(issues, `${ePath}.atS`, entry['atS'], 0, typeof forS === 'number' ? forS : 1200);
    if (at !== null && at < before) issues.add(`${ePath}.atS`, 'must not be before the one in front of it');
    before = at ?? before;
    const { wind, sounds, from, heard } = entry;
    if (wind === undefined && sounds === undefined) issues.add(ePath, 'must be a gust or something to hear');
    if (isRecord(wind)) {
      num(issues, `${ePath}.wind.inS`, wind['inS'], 1, 60);
      num(issues, `${ePath}.wind.strongMs`, wind['strongMs'], 1, 9);
      num(issues, `${ePath}.wind.stillS`, wind['stillS'], 0, 60);
    } else if (wind !== undefined) issues.add(`${ePath}.wind`, 'must be an object');
    if (sounds !== undefined) str(issues, `${ePath}.sounds`, sounds, 64);
    if (from !== undefined) oneOf(issues, `${ePath}.from`, from, landmarkIds(scene));
    if (heard !== undefined) str(issues, `${ePath}.heard`, heard, 40);
  });
}

const GIFTS = keysOf<GiftKind>({ spoon: true, 'bottle-cap': true, key: true });
/** As many as there is room for where it puts them. */
const MOST_BROUGHT = 5;

function validateBrought(issues: Issues, path: string, value: unknown, scene: unknown, wildlife: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const { by, from, to, things } = value;
  const one = Array.isArray(wildlife) ? wildlife.find((animal: unknown) => isRecord(animal) && animal['id'] === by) : undefined;
  if (!isRecord(one)) issues.add(`${path}.by`, 'must be one of the animals here');
  // One that is somebody else the next evening does not know anybody from the last one.
  else if (one['canPersist'] !== true || !isRecord(one['haunt']) || one['haunt']['on'] !== 'ground') issues.add(`${path}.by`, 'must be one that goes about on the ground, and is the same one every evening');
  for (const [name, landmark] of Object.entries({ from, to })) if (!landmarkIds(scene).includes(landmark as string)) issues.add(`${path}.${name}`, 'must be one of the landmarks here');
  arrayOf(issues, `${path}.things`, things, 1, MOST_BROUGHT)?.forEach((thing, i) => oneOf(issues, `${path}.things[${i}]`, thing, GIFTS));
}

function validateSecrets(issues: Issues, path: string, value: unknown, activities: unknown, scene: unknown, wildlife: unknown, radio: unknown): void {
  // Spec §8: two to four optional discoveries per environment.
  const list = arrayOf(issues, path, value, 2, 4);
  if (!list) return;
  const seen = new Set<string>();
  list.forEach((entry, i) => {
    const ePath = `${path}[${i}]`;
    if (!isRecord(entry)) {
      issues.add(ePath, 'must be an object');
      return;
    }
    const id = str(issues, `${ePath}.id`, entry['id'], 64);
    if (id !== null) {
      if (!KEY_PATTERN.test(id)) issues.add(`${ePath}.id`, 'must match ^[a-z0-9_]+$');
      if (seen.has(id)) issues.add(`${ePath}.id`, `duplicate secret id "${id}"`);
      seen.add(id);
    }
    str(issues, `${ePath}.title`, entry['title']);
    if (entry['called'] !== undefined) str(issues, `${ePath}.called`, entry['called'], 40);
    str(issues, `${ePath}.discovery`, entry['discovery']);
    str(issues, `${ePath}.telling`, entry['telling']);
    stringsFrom(issues, `${ePath}.channels`, entry['channels'], MYSTERY_CHANNELS, 1);
    unit(issues, `${ePath}.rarity`, entry['rarity']);
    const called = entry['calledIn'];
    const answers = (activity: unknown): boolean => isRecord(activity) && isRecord(activity['answered']) && activity['answered']['by'] === called;
    if (called !== undefined && !(Array.isArray(activities) && activities.some(answers))) {
      issues.add(`${ePath}.calledIn`, 'must be the species that answers one of the activities here');
    }
    const mirror = entry['mirroredIn'];
    if (mirror !== undefined && !landmarkIds(scene, 'water').includes(mirror as string)) {
      issues.add(`${ePath}.mirroredIn`, 'must be one of the landmarks here that is water');
    }
    if (entry['brought'] !== undefined) validateBrought(issues, `${ePath}.brought`, entry['brought'], scene, wildlife);
    if (entry['happens'] !== undefined) validateHappens(issues, `${ePath}.happens`, entry['happens'], entry['channels'], scene);
    if (entry['onAir'] !== undefined) validateOnAir(issues, `${ePath}.onAir`, entry['onAir'], radio);

    // The two rules that are not negotiable (spec §8).
    if (entry['optional'] !== true) {
      issues.add(`${ePath}.optional`, 'must be literally true — all mystery is optional');
    }
    if (entry['gatesNothing'] !== true) {
      issues.add(
        `${ePath}.gatesNothing`,
        'must be literally true — a discovery may never gate essential functionality or a major reward',
      );
    }

    const oneTime = entry['oneTime'];
    if (typeof oneTime !== 'boolean') {
      issues.add(`${ePath}.oneTime`, 'must be a boolean');
      return;
    }
    const evidence = entry['leavesEvidence'];
    if (oneTime) {
      if (typeof evidence !== 'string' || evidence.trim().length === 0) {
        issues.add(
          `${ePath}.leavesEvidence`,
          'a one-time discovery must leave evidence afterward — a missed event never strands anyone (spec §8)',
        );
      }
    } else if (evidence !== null) {
      issues.add(`${ePath}.leavesEvidence`, 'must be null for a repeatable discovery');
    }
    if (entry['pressed'] !== undefined) {
      if (!oneTime) issues.add(`${ePath}.pressed`, 'must be what is left of a one-time discovery');
      validatePressed(issues, `${ePath}.pressed`, entry['pressed'], entry['onAir']);
    }
    const leaves = entry['leaves'];
    if (leaves === undefined) return;
    if (!oneTime || !isRecord(leaves)) {
      issues.add(`${ePath}.leaves`, 'must be something to read, left behind by a one-time discovery');
      return;
    }
    str(issues, `${ePath}.leaves.called`, leaves['called'], 40);
    str(issues, `${ePath}.leaves.reads`, leaves['reads'], 80);
  });
}

/** When it comes: later and later, from none of it at all. */
function validateFrostComes(issues: Issues, path: string, value: unknown): void {
  let before = -Infinity;
  (arrayOf(issues, path, value, 2, 8) ?? []).forEach((mark, i) => {
    const [into, come] = arrayOf(issues, `${path}[${i}]`, mark, 2, 2) ?? [];
    // Before the lever there is nothing to make any, and after a run and a half it is over on every programme.
    const at = num(issues, `${path}[${i}][0]`, into, -0.8, 1.6);
    unit(issues, `${path}[${i}][1]`, come);
    if (i === 0 && come !== 0) issues.add(`${path}[0][1]`, 'must begin with none of it: what is always there is `keeps`');
    if (at !== null && at <= before) issues.add(`${path}[${i}][0]`, 'must be later than the one before it');
    before = at ?? before;
  });
}

function validateFrost(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  oneOf(issues, `${path}.spreads`, value['spreads'], FROST_SPREADS);
  oneOf(issues, `${path}.ink`, value['ink'], FROST_INKS);
  oneOf(issues, `${path}.to`, value['to'], FROST_TO);
  if (value['size'] !== undefined) num(issues, `${path}.size`, value['size'], 0.5, 2);
  if (value['heavy'] !== undefined) num(issues, `${path}.heavy`, value['heavy'], 0.5, 2.5);
  validateFrostComes(issues, `${path}.comes`, value['comes']);
  const cold = value['cold'];
  if (isRecord(cold)) {
    num(issues, `${path}.cold.belowC`, cold['belowC'], -40, 30);
    validateFrostComes(issues, `${path}.cold.comes`, cold['comes']);
  } else if (cold !== undefined) issues.add(`${path}.cold`, 'must be an object');
  if (value['stays'] !== 'shut') num(issues, `${path}.stays`, value['stays'], 0, 900);
  num(issues, `${path}.goes`, value['goes'], 1, 900);
  if (value['keeps'] !== undefined) num(issues, `${path}.keeps`, value['keeps'], 0.05, 0.95);
  if (value['panels'] !== undefined) stringsFrom(issues, `${path}.panels`, value['panels'], FROST_PANELS, 1);
  if (value['on'] !== undefined) oneOf(issues, `${path}.on`, value['on'], FROST_ON);
}

function validateMachine(issues: Issues, path: string, value: unknown): void {
  prose(issues, path, value, ['flavourNote', 'stickerHint', 'frostNote']);
  if (!isRecord(value)) return;
  validateFrost(issues, `${path}.frost`, value['frost']);
  oneOf(issues, `${path}.stands`, value['stands'], STANDS);
  if (!isRecord(value['weathered'])) issues.add(`${path}.weathered`, 'expected an object');
  else {
    num(issues, `${path}.weathered.sun`, value['weathered']['sun'], 0, 1);
    num(issues, `${path}.weathered.rust`, value['weathered']['rust'], 0, 2);
  }
  if (value['shows'] !== undefined) stringsFrom(issues, `${path}.shows`, value['shows'], MARKS, 1);
  const weights = value['quirkWeights'];
  if (!isRecord(weights)) {
    issues.add(`${path}.quirkWeights`, 'must be an object');
    return;
  }
  const entries = Object.entries(weights);
  if (entries.length === 0) issues.add(`${path}.quirkWeights`, 'must weight at least one quirk');
  for (const [quirkId, weight] of entries) {
    if (!QUIRK_IDS.includes(quirkId)) {
      issues.add(`${path}.quirkWeights.${quirkId}`, `is not a QUIRK_POOL id (one of: ${QUIRK_IDS.join(', ')})`);
      continue;
    }
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
      issues.add(`${path}.quirkWeights.${quirkId}`, 'must be a finite weight greater than zero');
    }
  }
}

function validateProcedural(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const streams = arrayOf(issues, `${path}.seedStreams`, value['seedStreams'], 1, 16);
  streams?.forEach((stream, i) => {
    const sPath = `${path}.seedStreams[${i}]`;
    const name = str(issues, sPath, stream, 64);
    if (name !== null && !KEY_PATTERN.test(name)) issues.add(sPath, 'must match ^[a-z0-9_]+$');
  });

  const variations = arrayOf(issues, `${path}.variations`, value['variations'], 2, 12);
  const seen = new Set<string>();
  variations?.forEach((variation, i) => {
    const vPath = `${path}.variations[${i}]`;
    if (!isRecord(variation)) {
      issues.add(vPath, 'must be an object');
      return;
    }
    const id = str(issues, `${vPath}.id`, variation['id'], 64);
    if (id !== null) {
      if (!KEY_PATTERN.test(id)) issues.add(`${vPath}.id`, 'must match ^[a-z0-9_]+$');
      if (seen.has(id)) issues.add(`${vPath}.id`, `duplicate variation id "${id}"`);
      seen.add(id);
    }
    str(issues, `${vPath}.label`, variation['label']);
    range(issues, `${vPath}.range`, variation['range']);
    str(issues, `${vPath}.unit`, variation['unit']);
    str(issues, `${vPath}.note`, variation['note']);
  });

  const invariants = arrayOf(issues, `${path}.invariants`, value['invariants'], 2, 12);
  invariants?.forEach((item, i) => str(issues, `${path}.invariants[${i}]`, item));
}

function validateDiscovery(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  const weight = value['weight'];
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
    issues.add(
      `${path}.weight`,
      'must be a finite weight greater than zero — every core environment must remain discoverable (spec §5.4)',
    );
  }
  str(issues, `${path}.note`, value['note']);

  const affinities = value['affinities'];
  if (!isRecord(affinities)) {
    issues.add(`${path}.affinities`, 'must be an object (an empty one is fine)');
    return;
  }
  for (const [region, multiplier] of Object.entries(affinities)) {
    const aPath = `${path}.affinities.${region}`;
    if (!REGIONS.includes(region as (typeof REGIONS)[number])) {
      issues.add(aPath, `is not a RegionId (one of: ${REGIONS.join(', ')})`);
      continue;
    }
    if (typeof multiplier !== 'number' || !Number.isFinite(multiplier)) {
      issues.add(aPath, 'must be a finite multiplier');
      continue;
    }
    if (multiplier < MIN_REGION_AFFINITY || multiplier > MAX_REGION_AFFINITY) {
      issues.add(
        aPath,
        `must be within [${MIN_REGION_AFFINITY}, ${MAX_REGION_AFFINITY}] — region weights early appearance and may never lock an environment out`,
      );
    }
  }
}

function validatePerformance(issues: Issues, path: string, value: unknown): void {
  if (!isRecord(value)) {
    issues.add(path, 'must be an object');
    return;
  }
  oneOf(issues, `${path}.cost`, value['cost'], PERFORMANCE_COSTS);
  num(issues, `${path}.midTierDrawCalls`, value['midTierDrawCalls'], 1, MID_TIER_DRAW_CALL_BUDGET);
  num(issues, `${path}.midTierTriangles`, value['midTierTriangles'], 1, MID_TIER_TRIANGLE_BUDGET);
  num(issues, `${path}.dynamicLights`, value['dynamicLights'], 1, DYNAMIC_LIGHT_BUDGET);
  str(issues, `${path}.note`, value['note']);
  const cuts = arrayOf(issues, `${path}.lowTierCuts`, value['lowTierCuts'], 2, 10);
  cuts?.forEach((cut, i) => str(issues, `${path}.lowTierCuts[${i}]`, cut));
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/** Validates one manifest. Returns every problem found, not just the first. */
export function validateEnvironment(value: unknown, pathPrefix?: string): readonly ValidationIssue[] {
  const issues = new Issues();
  if (!isRecord(value)) {
    issues.add(pathPrefix ?? '<environment>', 'must be an object');
    return issues.list;
  }

  const rawId = value['id'];
  const path = pathPrefix ?? (typeof rawId === 'string' && rawId.length > 0 ? rawId : '<environment>');

  const id = str(issues, `${path}.id`, rawId, 64);
  if (id !== null && !ID_PATTERN.test(id)) {
    issues.add(`${path}.id`, 'must match ^[a-z0-9_]+$ so it can be persisted as a protocol environmentId');
  }
  str(issues, `${path}.name`, value['name'], 60);
  str(issues, `${path}.tagline`, value['tagline'], 240);
  str(issues, `${path}.inspiration`, value['inspiration']);

  const tags = arrayOf(issues, `${path}.biomeTags`, value['biomeTags'], 1, 8);
  tags?.forEach((tag, i) => {
    const tPath = `${path}.biomeTags[${i}]`;
    const text = str(issues, tPath, tag, 48);
    if (text !== null && !/^[a-z0-9-]+$/.test(text)) issues.add(tPath, 'must match ^[a-z0-9-]+$');
  });

  validateCharacter(issues, `${path}.character`, value['character']);
  validateArrival(issues, `${path}.arrival`, value['arrival']);
  validateSays(issues, `${path}.says`, value['says'], value);
  validateScene(issues, `${path}.scene`, value['scene']);
  validateWeather(issues, `${path}.weather`, value['weather'], value['scene']);
  prose(issues, `${path}.weatherCharacter`, value['weatherCharacter'], [
    'temperatureNote',
    'windNote',
    'exposureNote',
  ]);
  if (isRecord(value['weatherCharacter'])) {
    range(issues, `${path}.weatherCharacter.nightRangeC`, value['weatherCharacter']['nightRangeC'], -60, 55);
  }
  validateFuel(issues, `${path}.fuel`, value['fuel'], value['scene']);
  validateWildlife(issues, `${path}.wildlife`, value['wildlife'], value['scene']);
  validateAmbience(issues, `${path}.ambience`, value['ambience'], value['scene']);
  validateActivities(issues, `${path}.activities`, value['activities'], value);
  validateRadio(issues, `${path}.radio`, value['radio'], value['scene']);
  validateSecrets(issues, `${path}.secrets`, value['secrets'], value['activities'], value['scene'], value['wildlife'], value['radio']);
  validateMachine(issues, `${path}.machine`, value['machine']);
  validateProcedural(issues, `${path}.procedural`, value['procedural']);
  validateDiscovery(issues, `${path}.discovery`, value['discovery']);
  validatePerformance(issues, `${path}.performance`, value['performance']);

  // Cross-field coherence: a site whose character says it has water must have
  // the feature, and vice versa. This is the check that stops a copy-paste
  // producing a lake with no water in the scene manifest.
  const character = value['character'];
  const scene = value['scene'];
  if (isRecord(character) && isRecord(scene)) {
    const declared = character['water'];
    const feature = scene['water'];
    if (declared === 'none' && feature !== undefined) {
      issues.add(`${path}.scene.water`, 'character.water is "none" but the scene declares a water feature');
    }
    if (declared !== 'none' && feature === undefined) {
      issues.add(`${path}.scene.water`, `character.water is "${String(declared)}" but the scene has no water feature`);
    }
    if (isRecord(feature) && declared !== 'none' && feature['kind'] !== declared) {
      issues.add(
        `${path}.scene.water.kind`,
        `must match character.water ("${String(declared)}"), got "${String(feature['kind'])}"`,
      );
    }
    if (isRecord(scene['nightPalette'])) {
      const paletteWater = (scene['nightPalette'] as Record<string, unknown>)['water'];
      if (declared === 'none' && paletteWater !== null) {
        issues.add(`${path}.scene.nightPalette.water`, 'must be null where the environment has no water surface');
      }
      if (declared !== 'none' && paletteWater === null) {
        issues.add(`${path}.scene.nightPalette.water`, 'must be a colour where the environment has water');
      }
    }
  }

  return issues.list;
}

/** Validates the whole catalogue, including catalogue-level invariants. */
export function validateCatalogue(value: unknown): readonly ValidationIssue[] {
  const issues = new Issues();
  const list = arrayOf(issues, 'catalogue', value, MIN_CATALOGUE_SIZE, MAX_CATALOGUE_SIZE);
  if (!list) return issues.list;

  const seen = new Set<string>();
  list.forEach((entry, i) => {
    for (const issue of validateEnvironment(entry, `catalogue[${i}]`)) issues.list.push(issue);
    if (isRecord(entry) && typeof entry['id'] === 'string') {
      const id = entry['id'];
      if (seen.has(id)) issues.add(`catalogue[${i}].id`, `duplicate environment id "${id}"`);
      seen.add(id);
    }
  });

  return issues.list;
}

/** Throws with every problem listed. Used by tests and by content tooling. */
export function assertValidCatalogue(value: unknown): asserts value is readonly EnvironmentManifest[] {
  const issues = validateCatalogue(value);
  if (issues.length > 0) {
    const lines = issues.map((issue) => `  ${issue.path}: ${issue.message}`).join('\n');
    throw new Error(`Environment catalogue failed validation (${issues.length} issue(s)):\n${lines}`);
  }
}

/** Convenience for one manifest. */
export function assertValidEnvironment(value: unknown): asserts value is EnvironmentManifest {
  const issues = validateEnvironment(value);
  if (issues.length > 0) {
    const lines = issues.map((issue) => `  ${issue.path}: ${issue.message}`).join('\n');
    throw new Error(`Environment failed validation (${issues.length} issue(s)):\n${lines}`);
  }
}

/* -------------------------------------------------------------------------- */
/* Live-ops documents (§14)                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The same predicates, pointed at the small shapes live ops publishes.
 *
 * These run **before** a document is published, on our machine, against the
 * operator's request — never on a player's phone at render time. The whole
 * reason the CMS reuses this file rather than growing its own validator is that
 * an environment pushed by live ops must pass exactly the checks an environment
 * compiled into the client passes. Two validators is two answers to the same
 * question, and one of them would be wrong.
 */

/** Shared by both live-ops shapes: a list of environment ids, or `['*']`. */
function validateEnvironmentTargets(issues: Issues, path: string, value: unknown): void {
  const list = arrayOf(issues, path, value, 1, 64);
  if (!list) return;
  const seen = new Set<string>();
  list.forEach((entry, i) => {
    const ePath = `${path}[${i}]`;
    const id = str(issues, ePath, entry, 64);
    if (id === null) return;
    if (id !== ALL_ENVIRONMENTS && !ID_PATTERN.test(id)) {
      issues.add(ePath, `must be an environment id matching ^[a-z0-9_]+$, or "${ALL_ENVIRONMENTS}"`);
    }
    if (seen.has(id)) issues.add(ePath, `duplicate environment target "${id}"`);
    seen.add(id);
  });
  if (list.includes(ALL_ENVIRONMENTS) && list.length > 1) {
    issues.add(path, `"${ALL_ENVIRONMENTS}" already means every environment; list nothing beside it`);
  }
}

/** Stations, wherever they appear: in an environment's radio profile or an event's. */
function validateStationList(
  issues: Issues,
  path: string,
  value: unknown,
  minLength: number,
  maxLength: number,
  /** The landmarks there are, where that is known. */
  landmarks: readonly string[] | null = null,
): void {
  const stations = arrayOf(issues, path, value, minLength, maxLength);
  if (!stations) return;
  const seen = new Set<string>();
  stations.forEach((station, i) => {
    const sPath = `${path}[${i}]`;
    if (!isRecord(station)) {
      issues.add(sPath, 'must be an object');
      return;
    }
    const id = str(issues, `${sPath}.id`, station['id'], 64);
    if (id !== null) {
      if (!KEY_PATTERN.test(id)) issues.add(`${sPath}.id`, 'must match ^[a-z0-9_]+$');
      if (seen.has(id)) issues.add(`${sPath}.id`, `duplicate station id "${id}"`);
      seen.add(id);
    }
    const band = station['band'];
    oneOf(issues, `${sPath}.band`, band, RADIO_BANDS);
    const [least, most] = (typeof band === 'string' && ON_THE_BAND[band]) || [0.1, 30_000];
    num(issues, `${sPath}.dial`, station['dial'], least, most);
    str(issues, `${sPath}.name`, station['name']);
    oneOf(issues, `${sPath}.character`, station['character'], STATION_CHARACTERS);
    unit(issues, `${sPath}.reception`, station['reception']);
    str(issues, `${sPath}.note`, station['note']);
    if (station['plays'] !== undefined) validatePlays(issues, `${sPath}.plays`, station['plays']);
    if (station['comesIn'] !== undefined) validateComesIn(issues, `${sPath}.comesIn`, station['comesIn'], landmarks);
  });
}

/** What a station plays. Of something there is no way to make the sound of, there would be nothing on the dial but a name. */
function validatePlays(issues: Issues, path: string, value: unknown): void {
  arrayOf(issues, path, value, 1, 12)?.forEach((block, i) => {
    const bPath = `${path}[${i}]`;
    if (!isRecord(block)) {
      issues.add(bPath, 'must be an object');
      return;
    }
    const { sounds, says, by, over, sends, again, tonights } = block;
    oneOf(issues, `${bPath}.sounds`, sounds, Object.keys(RADIO_SOUNDS));
    fromTo(issues, `${bPath}.forS`, block['forS'], 2, 1200, 'up');
    if (block['said'] !== undefined) str(issues, `${bPath}.said`, block['said'], 40);
    if ((says !== undefined) !== (sounds === 'talk')) issues.add(`${bPath}.says`, 'is for somebody who talks, and who is nobody without it');
    if (says !== undefined) validateSaying(issues, `${bPath}.says`, says);
    if ((by !== undefined) !== (sounds === 'another-tongue')) issues.add(`${bPath}.by`, 'is whoever it is that nobody understands, and nobody else');
    if (by !== undefined) oneOf(issues, `${bPath}.by`, by, RADIO_VOICES);
    if (tonights !== undefined && (tonights !== true || says === undefined)) issues.add(`${bPath}.tonights`, 'is only ever true, and of something that is said');
    if (over !== undefined) oneOf(issues, `${bPath}.over`, over, ['two-way', 'repeater']);
    if ((sends !== undefined) !== (sounds === 'morse')) issues.add(`${bPath}.sends`, 'is what there is in Morse, and nothing else');
    if (sends !== undefined && !/^[A-Z0-9]{1,8}$/.test(String(sends))) issues.add(`${bPath}.sends`, 'must be capitals and figures, eight of them at the most');
    if (again !== undefined) {
      const back = num(issues, `${bPath}.again`, again, 1, 11);
      if (back !== null && (!Number.isInteger(back) || back > i)) issues.add(`${bPath}.again`, 'must be one that there has been by then');
    }
  });
}

/** Who says what. Whether everybody can say all of it is for the audio to know, which has the dictionary. */
function validateSaying(issues: Issues, path: string, value: unknown): void {
  arrayOf(issues, path, value, 1, 32)?.forEach((line, i) => {
    const lPath = `${path}[${i}]`;
    const [who, words, restS] = arrayOf(issues, lPath, line, 2, 3) ?? [];
    oneOf(issues, `${lPath}[0]`, who, RADIO_VOICES);
    const text = str(issues, `${lPath}[1]`, words, 400);
    if (text !== null && !/^[^{}]*$/.test(text.replace(/\{[^{}]*\}/g, '').replace(/\{[^{}]*\}/g, ''))) issues.add(`${lPath}[1]`, 'has a brace in it that is not shut, or not opened');
    if (restS !== undefined) num(issues, `${lPath}[2]`, restS, 0, 60);
  });
}

/** Where and when it is there. Each goes from where there is none of it to where there is all of it, either way round, and not in no distance at all. */
function validateComesIn(issues: Issues, path: string, value: unknown, landmarks: readonly string[] | null): void {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    issues.add(path, 'must say where or when');
    return;
  }
  const { near, fog, wind, fire, pastMidnight, sky, fades } = value;
  if (near !== undefined) {
    if (isRecord(near)) {
      if (landmarks) oneOf(issues, `${path}.near.what`, near['what'], ['the-trail', ...landmarks]);
      else str(issues, `${path}.near.what`, near['what'], 64);
      if (near['overM'] !== undefined) num(issues, `${path}.near.overM`, near['overM'], 0, 40);
      fromTo(issues, `${path}.near.m`, near['m'], 0, 60, 'down');
    } else issues.add(`${path}.near`, 'must be an object');
  }
  if (fog !== undefined) fromTo(issues, `${path}.fog`, fog, 0, 1);
  if (wind !== undefined) fromTo(issues, `${path}.wind`, wind, 0, 20);
  if (fire !== undefined) fromTo(issues, `${path}.fire`, fire, -4, 1);
  if (pastMidnight !== undefined) fromTo(issues, `${path}.pastMidnight`, pastMidnight, -12, 12);
  if (sky !== undefined) oneOf(issues, `${path}.sky`, sky, ['aurora', 'meteor-shower', 'heat-lightning']);
  if (fades !== undefined) {
    const [least, overS] = arrayOf(issues, `${path}.fades`, fades, 2, 2) ?? [];
    num(issues, `${path}.fades[0]`, least, 0, 0.95);
    num(issues, `${path}.fades[1]`, overS, 5, 600);
  }
}

/** Two numbers, and which of them is the greater where that matters. */
function fromTo(issues: Issues, path: string, value: unknown, min: number, max: number, goes?: 'up' | 'down'): void {
  const [from, to] = (arrayOf(issues, path, value, 2, 2) ?? []).map((each, i) => num(issues, `${path}[${i}]`, each, min, max));
  if (from === null || to === null || from === undefined || to === undefined) return;
  if (goes === 'up' ? from > to : goes === 'down' ? from <= to : from === to) issues.add(path, goes === 'up' ? 'must be the least and then the most' : 'must be from where there is none of it to where there is all of it');
}

/**
 * A seasonal event: a meteor-shower weekend, a winter campsite, a limited
 * flavour. Time-bounded content that leans on the world without replacing it.
 */
export function validateSeasonalEvent(value: unknown, pathPrefix?: string): readonly ValidationIssue[] {
  const issues = new Issues();
  if (!isRecord(value)) {
    issues.add(pathPrefix ?? '<event>', 'must be an object');
    return issues.list;
  }
  const rawId = value['id'];
  const path = pathPrefix ?? (typeof rawId === 'string' && rawId.length > 0 ? rawId : '<event>');

  const id = str(issues, `${path}.id`, rawId, 64);
  if (id !== null && !ID_PATTERN.test(id)) {
    issues.add(`${path}.id`, 'must match ^[a-z0-9_]+$ so it can be persisted as a content slug');
  }
  str(issues, `${path}.name`, value['name'], 80);
  str(issues, `${path}.tagline`, value['tagline'], 240);
  str(issues, `${path}.note`, value['note']);
  oneOf(issues, `${path}.kind`, value['kind'], SEASONAL_EVENT_KINDS);
  validateEnvironmentTargets(issues, `${path}.environments`, value['environments']);
  unit(issues, `${path}.intensity`, value['intensity']);
  oneOf(issues, `${path}.performanceCost`, value['performanceCost'], PERFORMANCE_COSTS);

  const rewardCodes = arrayOf(issues, `${path}.rewardCodes`, value['rewardCodes'], 0, 16);
  rewardCodes?.forEach((code, i) => {
    const cPath = `${path}.rewardCodes[${i}]`;
    const text = str(issues, cPath, code, 64);
    if (text !== null && !KEY_PATTERN.test(text)) issues.add(cPath, 'must match ^[a-z0-9_]+$');
  });

  validateStationList(issues, `${path}.stations`, value['stations'], 0, 8);

  // Kind-specific requirements. A `sky-event` with no sky event is a document
  // that would publish cleanly and then do nothing at all, which is worse than
  // a rejection because nobody would notice for a week.
  const kind = value['kind'];
  if (kind === 'sky-event') {
    oneOf(issues, `${path}.skyEvent`, value['skyEvent'], SKY_EVENTS);
    if (value['skyEvent'] === 'none') {
      issues.add(`${path}.skyEvent`, 'a sky-event with skyEvent "none" would change nothing');
    }
  } else if (value['skyEvent'] !== undefined) {
    issues.add(`${path}.skyEvent`, `is only meaningful when kind is "sky-event" (kind is "${String(kind)}")`);
  }

  if (kind === 'weather') {
    oneOf(issues, `${path}.weather`, value['weather'], WEATHER_KINDS);
  } else if (value['weather'] !== undefined) {
    issues.add(`${path}.weather`, `is only meaningful when kind is "weather" (kind is "${String(kind)}")`);
  }

  if (kind === 'station' && (!Array.isArray(value['stations']) || value['stations'].length === 0)) {
    issues.add(`${path}.stations`, 'a station event must carry at least one station');
  }

  // Spec §5.5 and §8: rare events are gifts, not gates. An event may add reward
  // codes, and the reward definitions themselves decide reachability — but an
  // event that is the *only* path to something is a design error we can catch
  // here cheaply, so `exclusive` is simply not expressible.
  if (value['exclusive'] !== undefined || value['gates'] !== undefined) {
    issues.add(
      `${path}.exclusive`,
      'seasonal content may never gate anything; a missed window must strand nobody (spec §5.5, §8)',
    );
  }

  return issues.list;
}

/** A block of radio programming pushed at one or more environments. */
export function validateStationProgramming(value: unknown, pathPrefix?: string): readonly ValidationIssue[] {
  const issues = new Issues();
  if (!isRecord(value)) {
    issues.add(pathPrefix ?? '<programming>', 'must be an object');
    return issues.list;
  }
  const rawId = value['id'];
  const path = pathPrefix ?? (typeof rawId === 'string' && rawId.length > 0 ? rawId : '<programming>');

  const id = str(issues, `${path}.id`, rawId, 64);
  if (id !== null && !ID_PATTERN.test(id)) {
    issues.add(`${path}.id`, 'must match ^[a-z0-9_]+$ so it can be persisted as a content slug');
  }
  str(issues, `${path}.name`, value['name'], 80);
  str(issues, `${path}.note`, value['note']);
  validateEnvironmentTargets(issues, `${path}.environments`, value['environments']);
  validateStationList(issues, `${path}.stations`, value['stations'], 1, 12);
  return issues.list;
}

/** Throws with every problem listed. Mirrors `assertValidEnvironment`. */
export function assertValidSeasonalEvent(value: unknown): asserts value is SeasonalEventManifest {
  const issues = validateSeasonalEvent(value);
  if (issues.length > 0) {
    const lines = issues.map((issue) => `  ${issue.path}: ${issue.message}`).join('\n');
    throw new Error(`Seasonal event failed validation (${issues.length} issue(s)):\n${lines}`);
  }
}

/** Throws with every problem listed. Mirrors `assertValidEnvironment`. */
export function assertValidStationProgramming(value: unknown): asserts value is StationProgrammingManifest {
  const issues = validateStationProgramming(value);
  if (issues.length > 0) {
    const lines = issues.map((issue) => `  ${issue.path}: ${issue.message}`).join('\n');
    throw new Error(`Station programming failed validation (${issues.length} issue(s)):\n${lines}`);
  }
}
