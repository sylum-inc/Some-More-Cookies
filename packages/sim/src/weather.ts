/**
 * Weather (spec §5.5).
 *
 * Weather evolves during a session and affects fire, visibility, sound,
 * wildlife, exploration and roasting. Real local weather may drive it when the
 * player grants permission, but the curated simulation is the *default* path
 * and must be just as good — a player who declines permission is not getting a
 * degraded world.
 */

import { angleDelta, approach, clamp01, lerp, smoothstep, wrapAngle } from './math.js';
import { fbm1D, hashToUnit, type Rng } from './rng.js';

/**
 * Exported as data as well as a type, for the same reason `ACTIVITY_WINDOWS`
 * is: anything downstream that needs to cover every kind — the icon set, a
 * validator — should read this list rather than keep a copy that goes stale.
 */
export const WEATHER_KINDS = [
  'clear',
  'high-cloud',
  'overcast',
  'light-rain',
  'rain',
  'storm',
  'fog',
  'snow',
  'snow-squall',
  'wind',
] as const;

export type WeatherKind = (typeof WEATHER_KINDS)[number];

/** Rare, memorable events. Gifts, never gates (spec §5.5). */
export type SkyEvent = 'meteor-shower' | 'heat-lightning' | 'aurora' | 'moonbow' | 'none';

/** A campsite's weather personality — content data. */
export interface WeatherProfile {
  readonly id: string;
  /** Relative likelihood of each weather kind at this campsite. */
  readonly weights: Partial<Record<WeatherKind, number>>;
  /** Baseline temperature in °C. */
  readonly baseTempC: number;
  /** Typical wind, m/s. */
  readonly baseWind: number;
  /** How exposed the pit is to wind, 0..1. */
  readonly exposure: number;
  /** How likely rare sky events are here, 0..1. */
  readonly skyEventChance: number;
  /** Sky events this campsite can produce. */
  readonly skyEvents: readonly SkyEvent[];
  /** 0..1, how far up the sky an aurora comes here: a glow along the north, or right over you. */
  readonly auroraHigh?: number;
  /** The landmark a far storm is behind, seen from the fire. Over the water where none is named. */
  readonly lightningBehind?: string;
  /** How near thick fog comes, metres: what is further off than that is all but gone. `FOG_CLOSES_TO_M` where it does not say. */
  readonly fogClosesToM?: number;
  /** Mean seconds between weather transitions. */
  readonly transitionSeconds: number;
}

/** How near it comes at a campsite that is not known for it, metres. */
export const FOG_CLOSES_TO_M = 13;

export const DEFAULT_WEATHER_PROFILE: WeatherProfile = {
  id: 'temperate',
  weights: { clear: 4, 'high-cloud': 3, overcast: 2, 'light-rain': 1, fog: 1, wind: 1 },
  baseTempC: 14,
  baseWind: 1.1,
  exposure: 0.5,
  skyEventChance: 0.08,
  skyEvents: ['meteor-shower', 'heat-lightning'],
  transitionSeconds: 210,
};

/**
 * Wind that comes over all at once, with an edge to it.
 *
 * On open ground somebody can watch it on its way: the steam goes over one
 * column after another, or the mirror breaks further off and then nearer. So it
 * is somewhere, and gets here when it gets here, and what it does to anything it
 * does to that when it is there (`windAt`).
 */
export interface WindLine {
  /** Where it is coming from, radians. */
  readonly from: number;
  /** How fast, and how much more of it there is behind the edge than in front, metres a second. */
  readonly paceMs: number;
  readonly strongMs: number;
  /** For how long there is next to none at all when all of it has gone by, seconds. */
  readonly stillS: number;
  /** How far the edge of it still has to come to the fire, metres. Less than nothing is past it. */
  awayM: number;
}

/** Seconds: how long after the edge of one there is all of it, how long there is, and when there is no more. */
export const LINE_LASTS = { riseS: 0.7, holdsS: 5, goneS: 17 } as const;
/** How fast one goes, metres a second. */
export const LINE_PACE_MS = 9;

export interface WeatherState {
  kind: WeatherKind;
  /** The kind being transitioned toward. */
  nextKind: WeatherKind;
  /** 0..1 blend between kind and nextKind. */
  transition: number;
  temperatureC: number;
  windSpeed: number;
  windDirection: number;
  /** A line of it on its way over, and how much of the wind at the fire is that. */
  line: WindLine | null;
  gustMs: number;
  /** Precipitation intensity, 0..1. */
  precipitation: number;
  /** Fog density, 0..1 — shortens draw distance. */
  fog: number;
  /** Cloud cover, 0..1 — hides stars. */
  cloudCover: number;
  /** Humidity, 0..1 — affects how wet found firewood is. */
  humidity: number;
  skyEvent: SkyEvent;
  /** How long it has left, and how long it has been going, in seconds. */
  skyEventSeconds: number;
  skyEventAge: number;
  /** 0..1, how much of it there is to see just now. */
  skyShow: number;
  /** 0..1, what a radio makes of it just now. */
  skyNoise: number;
  /**
   * 0..1, how dark the sky is, and how good a moon there is for a bow. Written
   * by the caller, as the chill is.
   */
  darkness: number;
  bowMoon: number;
  /**
   * The kind the weather started turning toward on this step, or null.
   *
   * Set for exactly one step, the way `windowChangedTo` is, and it is the whole
   * of the warning system: weather takes the best part of a minute to arrive,
   * so knowing it has *started* is knowing it is coming. Everything a player
   * needs to do about rain — bank the fire, bring the wood in off the stones —
   * fits comfortably inside that minute, which is what makes weather a thing
   * you respond to rather than a thing that happens to you.
   */
  changedTo: WeatherKind | null;
  /**
   * Degrees the night itself has taken off the temperature, written by the
   * caller. Nothing here decides it: the weather does not know what time it is.
   */
  nightChill: number;
  elapsed: number;
  secondsUntilTransition: number;
  profile: WeatherProfile;
}

interface KindCharacter {
  wind: number;
  precipitation: number;
  fog: number;
  cloud: number;
  humidity: number;
  tempOffset: number;
}

const CHARACTER: Record<WeatherKind, KindCharacter> = {
  clear: { wind: 0.6, precipitation: 0, fog: 0.04, cloud: 0.05, humidity: 0.35, tempOffset: -1 },
  'high-cloud': { wind: 0.9, precipitation: 0, fog: 0.06, cloud: 0.4, humidity: 0.45, tempOffset: 0 },
  overcast: { wind: 1.2, precipitation: 0, fog: 0.12, cloud: 0.92, humidity: 0.6, tempOffset: 1 },
  'light-rain': { wind: 1.4, precipitation: 0.3, fog: 0.2, cloud: 0.95, humidity: 0.82, tempOffset: 0 },
  rain: { wind: 2.2, precipitation: 0.7, fog: 0.3, cloud: 1, humidity: 0.95, tempOffset: -1 },
  storm: { wind: 4.4, precipitation: 1, fog: 0.35, cloud: 1, humidity: 1, tempOffset: -2 },
  fog: { wind: 0.35, precipitation: 0.02, fog: 0.9, cloud: 0.7, humidity: 0.95, tempOffset: -1.5 },
  snow: { wind: 1.3, precipitation: 0.5, fog: 0.45, cloud: 0.95, humidity: 0.7, tempOffset: -8 },
  'snow-squall': { wind: 4.8, precipitation: 0.9, fog: 0.75, cloud: 1, humidity: 0.75, tempOffset: -10 },
  wind: { wind: 4.2, precipitation: 0, fog: 0.03, cloud: 0.3, humidity: 0.3, tempOffset: -2 },
};

export function createWeather(profile: WeatherProfile, rng: Rng): WeatherState {
  const kind = pickKind(profile, rng);
  const character = CHARACTER[kind];
  return {
    kind,
    nextKind: kind,
    transition: 1,
    temperatureC: profile.baseTempC + character.tempOffset,
    windSpeed: profile.baseWind * character.wind,
    windDirection: rng.range(0, Math.PI * 2),
    line: null,
    gustMs: 0,
    precipitation: character.precipitation,
    fog: character.fog,
    cloudCover: character.cloud,
    humidity: character.humidity,
    skyEvent: 'none',
    skyEventSeconds: 0,
    skyEventAge: 0,
    skyShow: 0,
    skyNoise: 0,
    darkness: 1,
    bowMoon: 1,
    changedTo: null,
    nightChill: 0,
    elapsed: 0,
    secondsUntilTransition: profile.transitionSeconds * rng.range(0.6, 1.4),
    profile,
  };
}

/** Sends one over, from where the wind is coming from, or from something that has sent it, to be at the fire in so many seconds. */
export function bringTheWind(
  weather: WeatherState,
  { inS, strongMs, stillS = 0 }: { readonly inS: number; readonly strongMs: number; readonly stillS?: number },
  from: number = weather.windDirection + Math.PI,
): WindLine {
  return (weather.line = { from: wrapAngle(from), paceMs: LINE_PACE_MS, strongMs, stillS, awayM: inS * LINE_PACE_MS });
}

/** How much of one there is somewhere, metres a second. */
function gustAt({ from, paceMs, strongMs, awayM }: WindLine, x: number, z: number): number {
  const since = (x * Math.cos(from) + z * Math.sin(from) - awayM) / paceMs;
  return strongMs * smoothstep(0, LINE_LASTS.riseS, since) * (1 - smoothstep(LINE_LASTS.holdsS, LINE_LASTS.goneS, since));
}

/** How hard it is blowing there, metres a second. With no line of it about that is the same everywhere. */
export const windAt = ({ windSpeed, gustMs, line }: Pick<WeatherState, 'windSpeed' | 'gustMs' | 'line'>, x: number, z: number): number =>
  windSpeed - gustMs + (line ? gustAt(line, x, z) : 0);

function stepTheLine(weather: WeatherState, dt: number): void {
  const { line } = weather;
  if (line) line.awayM -= line.paceMs * dt;
  weather.gustMs = line ? gustAt(line, 0, 0) : 0;
  weather.windSpeed += weather.gustMs;
  // As far past the fire as anybody can walk, and gone from there as well.
  if (line && line.awayM < -line.paceMs * (LINE_LASTS.goneS + line.stillS) - 40) weather.line = null;
}

/** How much there is of the wind there always is, 0..1: what one of them leaves behind it can be next to none. */
function windLeft(line: WindLine | null): number {
  if (!line || line.stillS === 0) return 1;
  const since = -line.awayM / line.paceMs;
  const { holdsS, goneS } = LINE_LASTS;
  return 1 - 0.94 * smoothstep(holdsS, goneS - 5, since) * (1 - smoothstep(goneS + line.stillS, goneS + line.stillS + 3, since));
}

/** How fast the wind comes round to where one that something has sent is coming from, a second. */
const COMES_ROUND = 0.5;

function pickKind(profile: WeatherProfile, rng: Rng): WeatherKind {
  const entries = Object.entries(profile.weights) as [WeatherKind, number][];
  const picked = rng.weightedPick(entries, ([, weight]) => weight);
  return picked ? picked[0] : 'clear';
}

export function stepWeather(weather: WeatherState, dt: number, rng: Rng): void {
  weather.elapsed += dt;
  weather.changedTo = null;

  // Transition scheduling.
  weather.secondsUntilTransition -= dt;
  if (weather.secondsUntilTransition <= 0 && weather.transition >= 1) {
    weather.nextKind = pickKind(weather.profile, rng);
    if (weather.nextKind !== weather.kind) {
      weather.transition = 0;
      weather.changedTo = weather.nextKind;
    }
    weather.secondsUntilTransition = weather.profile.transitionSeconds * rng.range(0.7, 1.5);
  }

  if (weather.transition < 1) {
    // Weather changes over a minute or so, never instantly.
    weather.transition = clamp01(weather.transition + dt / 55);
    if (weather.transition >= 1) weather.kind = weather.nextKind;
  }

  const from = CHARACTER[weather.kind];
  const to = CHARACTER[weather.nextKind];
  const t = weather.transition;

  const targetWind = lerp(from.wind, to.wind, t) * weather.profile.baseWind * windLeft(weather.line);
  // Gusts on top of the base, so wind has texture rather than a flat value.
  const gust = fbm1D(0x3d21, weather.elapsed * 0.22, 3);
  weather.windSpeed = approach(weather.windSpeed - weather.gustMs, targetWind * lerp(0.55, 1.55, gust), 0.35, dt);
  stepTheLine(weather, dt);
  weather.windDirection += (fbm1D(0x9c4a, weather.elapsed * 0.04, 2) - 0.5) * 0.22 * dt;
  if (weather.line) weather.windDirection += angleDelta(weather.windDirection, weather.line.from + Math.PI) * (1 - Math.exp(-COMES_ROUND * dt));

  weather.precipitation = approach(weather.precipitation, lerp(from.precipitation, to.precipitation, t), 0.3, dt);
  weather.fog = approach(weather.fog, lerp(from.fog, to.fog, t), 0.16, dt);
  weather.cloudCover = approach(weather.cloudCover, lerp(from.cloud, to.cloud, t), 0.2, dt);
  weather.humidity = approach(weather.humidity, lerp(from.humidity, to.humidity, t), 0.25, dt);
  weather.temperatureC = approach(
    weather.temperatureC,
    weather.profile.baseTempC + lerp(from.tempOffset, to.tempOffset, t) + weather.nightChill,
    0.08,
    dt,
  );

  stepSkyEvent(weather, dt, rng);
}

/** How long each of them goes on, and how long it takes to come up and to go again, in seconds. */
const SHOWINGS: Readonly<Record<Exclude<SkyEvent, 'none'>, { lasts: readonly [number, number]; eases: number }>> = {
  'meteor-shower': { lasts: [110, 260], eases: 25 },
  'heat-lightning': { lasts: [140, 320], eases: 30 },
  aurora: { lasts: [190, 380], eases: 40 },
  moonbow: { lasts: [90, 190], eases: 30 },
};

/** "When the aurora shows, the radio hears it first." By this many seconds. */
const HEARD_FIRST_S = 22;

/** Whether the sky is any good for one of them. None of the four is a thing anybody sees by day. */
function skyAllows({ darkness, bowMoon }: WeatherState, event: SkyEvent): boolean {
  return darkness > 0.5 && (event !== 'moonbow' || bowMoon > 0.3);
}

function stepSkyEvent(weather: WeatherState, dt: number, rng: Rng): void {
  if (weather.skyEvent !== 'none') {
    weather.skyEventAge += dt;
    weather.skyEventSeconds -= dt;
    // Morning, or the moon going down. It goes the way it would have gone anyway.
    if (!skyAllows(weather, weather.skyEvent)) {
      weather.skyEventSeconds = Math.min(weather.skyEventSeconds, SHOWINGS[weather.skyEvent].eases);
    }
    if (weather.skyEventSeconds <= 0) weather.skyEvent = 'none';
  } else if (weather.cloudCover < 0.35 && weather.profile.skyEvents.length > 0) {
    // Checked rarely and only under clear sky, so an event is a genuine gift.
    const chancePerSecond = (weather.profile.skyEventChance / 600) * dt;
    if (rng.chance(chancePerSecond)) {
      const event = rng.pick(weather.profile.skyEvents.filter((could) => skyAllows(weather, could)));
      if (event !== undefined && event !== 'none') {
        weather.skyEvent = event;
        weather.skyEventAge = 0;
        weather.skyEventSeconds = rng.range(...SHOWINGS[event].lasts);
      }
    }
  }

  const { skyEvent: event, skyEventAge: age, skyEventSeconds: left } = weather;
  weather.skyShow = 0;
  weather.skyNoise = 0;
  if (event === 'none') return;
  const { eases } = SHOWINGS[event];
  const going = smoothstep(0, eases, left);
  if (event === 'aurora') {
    // It swells and sinks for as long as it lasts, and the static with it.
    const swell = lerp(0.42, 1, smoothstep(0.32, 0.66, fbm1D(0x71c3, weather.elapsed * 0.05, 3)));
    weather.skyNoise = smoothstep(0, HEARD_FIRST_S * 0.7, age) * going * swell;
    weather.skyShow = smoothstep(HEARD_FIRST_S, HEARD_FIRST_S + eases, age) * going * swell;
    return;
  }
  weather.skyShow = smoothstep(0, eases, age) * going * (event === 'moonbow' ? weather.bowMoon : 1);
  if (event === 'heat-lightning') weather.skyNoise = weather.skyShow * farLightning(weather.elapsed).bright;
}

/** What there is in the sky that anybody would notice. The start of one is not, and nor is the end. */
export function skyEventSeen({ skyEvent, skyShow }: WeatherState): SkyEvent {
  return skyShow > 0.2 ? skyEvent : 'none';
}

/** How often a far storm may flicker, in seconds, and how late in its turn it can. */
const FLICKER_EVERY_S = 4.3;
const FLICKER_LATE_S = 2.2;

/**
 * A storm eighty kilometres away. One flicker, or two or three together, from
 * somewhere inside it, and then nothing for a few seconds.
 *
 * `bright` is 0..1, `where` is -1..1 from one end of it to the other and `up` is
 * 0..1 from the bottom of it to the top. Never more than three in a second, which
 * is as many as anybody should be shown: so there is at least a second between
 * how late the last of one turn can be, 0.8 s after the first, and the next turn.
 */
export function farLightning(seconds: number, everyS = FLICKER_EVERY_S, lateS = FLICKER_LATE_S): { bright: number; where: number; up: number } {
  const turn = Math.floor(seconds / everyS);
  const lot = (k: number): number => hashToUnit(0x2f6b + k * 977, turn);
  const where = lot(0) * 2 - 1;
  const up = lot(11);
  // One turn in five goes by with nothing in it.
  if (lot(1) < 0.2) return { bright: 0, where, up };
  const many = 1 + Math.floor(lot(2) * 3);
  let since = seconds - turn * everyS - lot(3) * lateS;
  let bright = 0;
  for (let i = 0; i < many && since >= 0; i++) {
    bright = Math.max(bright, (i === 0 ? 1 : 0.55 + 0.45 * lot(4 + i)) * Math.exp(-since / 0.1));
    since -= 0.2 + 0.2 * lot(7 + i);
  }
  return { bright: bright * lerp(0.5, 1, lot(10)), where, up };
}

/**
 * How long until the change that is on its way has fully arrived, and what it
 * is. Null when the weather is settled.
 */
export function incomingWeather(weather: WeatherState): { kind: WeatherKind; seconds: number } | null {
  if (weather.transition >= 1 || weather.nextKind === weather.kind) return null;
  // The blend takes 55 seconds end to end; see `stepWeather`.
  return { kind: weather.nextKind, seconds: Math.max(0, (1 - weather.transition) * 55) };
}

/** Whether there is rain in what is falling or in what is coming. */
export function rainIsComing(weather: WeatherState): boolean {
  if (weather.precipitation > 0.12) return true;
  const next = incomingWeather(weather);
  return next !== null && CHARACTER[next.kind].precipitation > 0.25;
}

/**
 * What the change feels like, said once, as it starts.
 *
 * Sensory rather than a forecast, and never a countdown: the point is that a
 * person sitting by a fire notices the wind turn and knows what it means,
 * which is a thing worth knowing rather than a number worth reading. Null when
 * the change is not the sort anybody would remark on.
 *
 * `daylight` is the sun model's own 0..1 term, and two of these lines need it:
 * the sky clearing and the sky closing over were both written about stars,
 * because the world was always night. With the sun going round, "the cloud
 * tears open and the stars are all still there" is what the world said at noon
 * — observed, not hypothesised. It defaults to nought, so a caller with no sun
 * to hand gets exactly the night lines it always got.
 */
export function describeWeatherChange(
  from: WeatherKind,
  to: WeatherKind,
  daylight = 0,
): string | null {
  if (from === to) return null;
  const wetter = CHARACTER[to].precipitation - CHARACTER[from].precipitation;
  const windier = CHARACTER[to].wind - CHARACTER[from].wind;
  const colder = CHARACTER[to].tempOffset - CHARACTER[from].tempOffset;

  if (to === 'storm') return 'The wind comes round hard. This one means it.';
  if (to === 'snow-squall') return 'The air goes white at the edges. Something is coming.';
  if (to === 'fog') return 'Everything far off has gone. It is closing in.';
  if (to === 'snow') return 'The first of it is coming down, slow and enormous.';
  if (wetter > 0.4) return 'The wind has turned around, and there is rain in it.';
  if (wetter > 0.1) return 'Something fine is starting to fall.';
  if (wetter < -0.25) return 'It is easing off.';
  if (windier > 2) return 'The wind gets up, and the sparks go sideways with it.';
  if (colder < -3) return 'The cold arrives all at once, the way it does out here.';
  const day = daylight > 0.5;
  if (to === 'clear' && CHARACTER[from].cloud > 0.6) {
    return day
      ? 'The cloud tears open, and the sun comes straight down.'
      : 'The cloud tears open and the stars are all still there.';
  }
  if (CHARACTER[to].cloud - CHARACTER[from].cloud > 0.4) {
    return day
      ? 'The light goes flat, and every shadow disappears.'
      : 'The stars go out one patch at a time.';
  }
  return null;
}

/** How weather modifies fire behaviour. */
export interface WeatherFireEffect {
  /** Multiplier on wind reaching the pit. */
  windMultiplier: number;
  /** Extra moisture added to newly gathered fuel, 0..1. */
  fuelMoisture: number;
  /** Direct suppression of flame from falling precipitation, 0..1. */
  suppression: number;
  ambientC: number;
}

export function weatherFireEffect(weather: WeatherState): WeatherFireEffect {
  return {
    windMultiplier: 1 + weather.windSpeed * 0.12,
    fuelMoisture: clamp01(weather.humidity * 0.5 + weather.precipitation * 0.45),
    // Kept gentle on purpose: rain should change the mood of a fire, not end
    // the session. This is not a survival game.
    suppression: clamp01(weather.precipitation * 0.35),
    ambientC: weather.temperatureC,
  };
}

/** Draw distance in metres, shortened by fog and precipitation. */
export function visibilityDistance(weather: WeatherState, baseDistance: number): number {
  const reduction = clamp01(weather.fog * 0.8 + weather.precipitation * 0.3);
  return lerp(baseDistance, baseDistance * 0.22, reduction);
}

/** How audible the night is — rain and wind mask insects and distant sound. */
export function ambienceMasking(weather: WeatherState): number {
  return clamp01(weather.precipitation * 0.7 + smoothstep(1.5, 6, weather.windSpeed) * 0.5);
}

/** A short, human phrase for the Passport and subtitles. */
export function describeWeather(weather: WeatherState): string {
  const labels: Record<WeatherKind, string> = {
    clear: 'Clear',
    'high-cloud': 'High cloud',
    overcast: 'Overcast',
    'light-rain': 'Light rain',
    rain: 'Rain',
    storm: 'Storm',
    fog: 'Fog',
    snow: 'Snow',
    'snow-squall': 'Snow squall',
    wind: 'Windy',
  };
  const base = labels[weather.kind];
  const seen = skyEventSeen(weather);
  if (seen === 'meteor-shower') return `${base}, meteors`;
  if (seen === 'heat-lightning') return `${base}, heat lightning`;
  if (seen === 'aurora') return `${base}, aurora`;
  if (seen === 'moonbow') return `${base}, moonbow`;
  return base;
}
