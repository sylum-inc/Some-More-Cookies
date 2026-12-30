/**
 * Sky state (spec §5.5).
 *
 * Real astronomy may drive the moon, stars, planets and meteor showers, all
 * rendered through the PS1 art direction. The maths here is the standard
 * low-precision astronomical approximation — accurate to about a degree, which
 * is far beyond what a dithered 320×240 night sky can show, and cheap enough
 * to run without a dependency.
 *
 * Nothing important is ever locked behind waiting for a real sky event.
 */

import { clamp01, smoothstep, TAU } from './math.js';

const DEG = Math.PI / 180;
const J2000 = Date.UTC(2000, 0, 1, 12, 0, 0);

/** Days since the J2000.0 epoch. */
export function daysSinceJ2000(date: Date): number {
  return (date.getTime() - J2000) / 86400000;
}

export interface MoonState {
  /** 0 = new, 0.5 = full, approaching 1 = new again. */
  phase: number;
  /** Illuminated fraction, 0..1. */
  illumination: number;
  /** Altitude above the horizon, radians (negative = below). */
  altitude: number;
  /** Azimuth from the south, increasing westward, radians. */
  azimuth: number;
  /** Whether the moon is up. */
  visible: boolean;
  /** Phase name for the Passport. */
  label: string;
}

/**
 * 0..1, how good a moon it is for a rainbow by night: most of a full one, up,
 * and lower than the bow is wide, or the whole of the bow is under the ground.
 */
export function moonForABow({ illumination, altitude }: MoonState): number {
  const up = altitude / DEG;
  return smoothstep(0.6, 0.85, illumination) * smoothstep(1.5, 5, up) * (1 - smoothstep(30, 38, up));
}

/** Mean synodic month in days. */
const SYNODIC_MONTH = 29.530588853;

export function moonState(date: Date, latitudeDeg: number, longitudeDeg: number): MoonState {
  const d = daysSinceJ2000(date);

  // Phase from the mean elongation — plenty for a low-poly moon.
  const phase = ((d - 5.597661) / SYNODIC_MONTH) % 1;
  const normalisedPhase = phase < 0 ? phase + 1 : phase;
  const illumination = (1 - Math.cos(normalisedPhase * TAU)) / 2;

  // Low-precision lunar position.
  const L = (218.316 + 13.176396 * d) * DEG;
  const M = (134.963 + 13.064993 * d) * DEG;
  const F = (93.272 + 13.22935 * d) * DEG;
  const lambda = L + 6.289 * DEG * Math.sin(M);
  const beta = 5.128 * DEG * Math.sin(F);

  const obliquity = 23.4397 * DEG;
  const rightAscension = Math.atan2(
    Math.sin(lambda) * Math.cos(obliquity) - Math.tan(beta) * Math.sin(obliquity),
    Math.cos(lambda),
  );
  const declination = Math.asin(
    Math.sin(beta) * Math.cos(obliquity) + Math.cos(beta) * Math.sin(obliquity) * Math.sin(lambda),
  );

  const { altitude, azimuth } = equatorialToHorizontal(
    rightAscension,
    declination,
    date,
    latitudeDeg,
    longitudeDeg,
  );

  return {
    phase: normalisedPhase,
    illumination,
    altitude,
    azimuth,
    visible: altitude > -0.05,
    label: moonPhaseLabel(normalisedPhase),
  };
}

export function moonPhaseLabel(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p > 0.97) return 'New moon';
  if (p < 0.22) return 'Waxing crescent';
  if (p < 0.28) return 'First quarter';
  if (p < 0.47) return 'Waxing gibbous';
  if (p < 0.53) return 'Full moon';
  if (p < 0.72) return 'Waning gibbous';
  if (p < 0.78) return 'Last quarter';
  return 'Waning crescent';
}

export interface SunState {
  altitude: number;
  /** From the south, increasing westward: negative while it is climbing. */
  azimuth: number;
  /** 0 = full night, 1 = full day. */
  daylight: number;
  /** True during civil twilight — the campsite's best-looking hour. */
  twilight: boolean;
}

export function sunState(date: Date, latitudeDeg: number, longitudeDeg: number): SunState {
  const d = daysSinceJ2000(date);
  const meanAnomaly = (357.5291 + 0.98560028 * d) * DEG;
  const eclipticLongitude =
    meanAnomaly +
    (1.9148 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * DEG +
    102.9372 * DEG +
    Math.PI;
  const obliquity = 23.4397 * DEG;
  const rightAscension = Math.atan2(Math.sin(eclipticLongitude) * Math.cos(obliquity), Math.cos(eclipticLongitude));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const { altitude, azimuth } = equatorialToHorizontal(
    rightAscension,
    declination,
    date,
    latitudeDeg,
    longitudeDeg,
  );
  const altitudeDeg = altitude / DEG;
  return {
    altitude,
    azimuth,
    daylight: clamp01((altitudeDeg + 6) / 12),
    twilight: altitudeDeg < 0 && altitudeDeg > -6,
  };
}

/**
 * Where an object with these catalogue coordinates is in the sky right now.
 *
 * Public so the stargazing model can place the constellation list on the
 * actual dome for the actual date, rather than scattering it decoratively:
 * Orion has to be where Orion is, or "findable" means nothing.
 */
export function horizonPositionOf(
  raHours: number,
  decDeg: number,
  date: Date,
  latitudeDeg: number,
  longitudeDeg: number,
): { altitude: number; azimuth: number } {
  return equatorialToHorizontal(
    (raHours / 24) * TAU,
    decDeg * DEG,
    date,
    latitudeDeg,
    longitudeDeg,
  );
}

function equatorialToHorizontal(
  rightAscension: number,
  declination: number,
  date: Date,
  latitudeDeg: number,
  longitudeDeg: number,
): { altitude: number; azimuth: number } {
  const d = daysSinceJ2000(date);
  // Greenwich mean sidereal time, then local hour angle.
  const gmst = (280.16 + 360.9856235 * d) * DEG;
  const hourAngle = gmst + longitudeDeg * DEG - rightAscension;
  const lat = latitudeDeg * DEG;
  const altitude = Math.asin(
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat),
  );
  return { altitude, azimuth };
}

/** Annual meteor showers worth showing. Dates are approximate peaks. */
export interface MeteorShower {
  readonly id: string;
  readonly label: string;
  /** Month (1-12) and day of the peak. */
  readonly peakMonth: number;
  readonly peakDay: number;
  /** Days either side during which it is active. */
  readonly window: number;
  /** Peak rate, used only to scale the visual density. */
  readonly intensity: number;
}

export const METEOR_SHOWERS: readonly MeteorShower[] = [
  { id: 'quadrantids', label: 'Quadrantids', peakMonth: 1, peakDay: 3, window: 3, intensity: 0.7 },
  { id: 'lyrids', label: 'Lyrids', peakMonth: 4, peakDay: 22, window: 4, intensity: 0.4 },
  { id: 'eta-aquariids', label: 'Eta Aquariids', peakMonth: 5, peakDay: 6, window: 5, intensity: 0.5 },
  { id: 'perseids', label: 'Perseids', peakMonth: 8, peakDay: 12, window: 8, intensity: 1 },
  { id: 'orionids', label: 'Orionids', peakMonth: 10, peakDay: 21, window: 6, intensity: 0.45 },
  { id: 'leonids', label: 'Leonids', peakMonth: 11, peakDay: 17, window: 4, intensity: 0.5 },
  { id: 'geminids', label: 'Geminids', peakMonth: 12, peakDay: 14, window: 6, intensity: 0.95 },
];

/** Returns the active shower and its strength (0..1) for a date, if any. */
export function activeMeteorShower(date: Date): { shower: MeteorShower; strength: number } | null {
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  let best: { shower: MeteorShower; strength: number } | null = null;
  for (const shower of METEOR_SHOWERS) {
    // Compare within a month-neighbourhood so a window can straddle a boundary.
    const dayDiff = approximateDayDifference(month, day, shower.peakMonth, shower.peakDay);
    if (Math.abs(dayDiff) <= shower.window) {
      const strength = clamp01(1 - Math.abs(dayDiff) / shower.window) * shower.intensity;
      if (!best || strength > best.strength) best = { shower, strength };
    }
  }
  return best;
}

function approximateDayDifference(m1: number, d1: number, m2: number, d2: number): number {
  const dayOfYear = (m: number, d: number) => (m - 1) * 30.44 + d;
  let diff = dayOfYear(m1, d1) - dayOfYear(m2, d2);
  if (diff > 182) diff -= 365;
  if (diff < -182) diff += 365;
  return diff;
}

/**
 * A constellation, as the stars that are actually in it.
 *
 * Right ascension in hours, declination in degrees, magnitude: J2000, to about
 * a hundredth of a degree. These were hand-drawn shapes on a little grid,
 * pinned to the sky at one point and held upright, so Orion rose standing and
 * set standing, the Plough was squashed flat overhead, and Scorpius was drawn
 * the wrong way round.
 */
export interface Constellation {
  readonly id: string;
  readonly label: string;
  /** The middle of it, which is what looking at it is measured against. */
  readonly raHours: number;
  readonly decDeg: number;
  readonly stars: readonly (readonly [raHours: number, decDeg: number, magnitude: number])[];
  /** Which stars the figure's lines run between, by index. */
  readonly joins: readonly (readonly [number, number])[];
}

export const CONSTELLATIONS: readonly Constellation[] = [
  {
    id: 'ursa-major',
    label: 'The Plough',
    raHours: 12.35,
    decDeg: 55.8,
    // Handle first: Alkaid, Mizar, Alioth, then the bowl, ending on Dubhe.
    // Merak to Dubhe and on again five times finds north.
    stars: [
      [13.792, 49.31, 1.86],
      [13.399, 54.93, 2.23],
      [12.9, 55.96, 1.77],
      [12.257, 57.03, 3.31],
      [11.897, 53.69, 2.44],
      [11.031, 56.38, 2.37],
      [11.062, 61.75, 1.79],
    ],
    joins: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
  },
  {
    id: 'cassiopeia',
    label: 'Cassiopeia',
    raHours: 0.98,
    decDeg: 60.1,
    stars: [
      [1.907, 63.67, 3.38],
      [1.43, 60.24, 2.68],
      [0.945, 60.72, 2.47],
      [0.675, 56.54, 2.24],
      [0.153, 59.15, 2.28],
    ],
    joins: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  {
    id: 'orion',
    label: 'Orion',
    raHours: 5.58,
    decDeg: -1.1,
    // Betelgeuse, Bellatrix, the belt from east to west, Saiph, Rigel.
    stars: [
      [5.919, 7.41, 0.5],
      [5.419, 6.35, 1.64],
      [5.679, -1.94, 1.77],
      [5.604, -1.2, 1.69],
      [5.533, -0.3, 2.23],
      [5.796, -9.67, 2.06],
      [5.242, -8.2, 0.13],
    ],
    joins: [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [5, 6]],
  },
  {
    id: 'cygnus',
    label: 'Cygnus',
    raHours: 20.2,
    decDeg: 38.2,
    // Deneb at the tail, Sadr, the head at Albireo, then a wing each side.
    stars: [
      [20.69, 45.28, 1.25],
      [20.371, 40.26, 2.23],
      [19.938, 35.08, 3.89],
      [19.512, 27.96, 3.08],
      [19.75, 45.13, 2.87],
      [20.77, 33.97, 2.48],
    ],
    joins: [[0, 1], [1, 2], [2, 3], [4, 1], [1, 5]],
  },
  {
    id: 'scorpius',
    label: 'Scorpius',
    raHours: 16.8,
    decDeg: -33.5,
    // Antares, the three of the claws, then down the tail to the sting.
    stars: [
      [16.49, -26.43, 1.06],
      [16.091, -19.81, 2.56],
      [16.006, -22.62, 2.29],
      [15.981, -26.11, 2.89],
      [16.836, -34.29, 2.29],
      [16.91, -42.36, 3.62],
      [17.203, -43.24, 3.32],
      [17.622, -43, 1.86],
      [17.708, -39.03, 2.39],
      [17.56, -37.1, 1.62],
    ],
    joins: [[1, 2], [2, 3], [2, 0], [0, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9]],
  },
];

export interface SkyState {
  sun: SunState;
  moon: MoonState;
  /** 0..1, how far the dusk has gone: 0 with the first star out and 1 with the last. */
  dark: number;
  /** Star brightness, 0..1, after moonlight and cloud. */
  starVisibility: number;
  meteorShower: { shower: MeteorShower; strength: number } | null;
  /** Meteors per minute to render. */
  meteorRate: number;
  /** Ambient night light level, 0..1. */
  ambientLight: number;
}

/**
 * Full sky state for a moment and place.
 *
 * `cloudCover` comes from the weather system so the sky and the weather never
 * disagree — a common failure in games where the two are separate systems.
 */
export function skyState(
  date: Date,
  latitudeDeg: number,
  longitudeDeg: number,
  cloudCover: number,
): SkyState {
  const sun = sunState(date, latitudeDeg, longitudeDeg);
  const moon = moonState(date, latitudeDeg, longitudeDeg);
  const shower = activeMeteorShower(date);

  const moonWash = moon.visible ? moon.illumination * 0.55 : 0;
  /*
   * Twilight, for stars, is not the end of daylight. It goes on for an hour
   * after the ground is dark: the first of them shows with the sun four degrees
   * down and the last at about fourteen. Taken from `daylight`, half the stars
   * were still out when the sun was on the horizon.
   */
  const dark = clamp01((-4 - sun.altitude / DEG) / 10);
  const starVisibility = clamp01(dark * (1 - cloudCover * 0.95) * (1 - moonWash));
  const meteorRate = shower ? shower.strength * 8 * starVisibility : starVisibility * 0.35;
  const ambientLight = clamp01(
    sun.daylight * 0.9 + (moon.visible ? moon.illumination * 0.22 : 0) + 0.05,
  );

  return { sun, moon, dark, starVisibility, meteorShower: shower, meteorRate, ambientLight };
}

/**
 * The epoch of the campsite's own night on a given date.
 *
 * The world is always night — the fire, the dark, the whole mood — but the
 * player's clock is whatever it happens to be, and a session at five in the
 * afternoon would put a blazing sun over a campfire and no stars at all in the
 * sky. That is not a hypothetical: it is what a real clock does for most of
 * the hours anybody plays.
 *
 * So the *date* is real, which is what makes real astronomy worth having —
 * tonight's real moon phase, tonight's real meteor shower, the constellations
 * that are genuinely up in this month — and the *hour* is the campsite's,
 * around two in the morning. Spec §5.5 asks for real astronomy and for a
 * fallback as good as the real thing; this is both at once.
 */
export function nightEpoch(date: Date, longitudeDeg: number, localHour = 2): number {
  const utcHour = localHour - (longitudeDeg / 180) * 12;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + utcHour * 3600_000;
}

/**
 * Fallback sky for when the player has not granted time/region access.
 *
 * Spec §5.5 requires this to be as good as the real thing, so it is a
 * deliberately excellent night: late, clear, a modest moon, and mid-Perseids.
 *
 * `localHour` is *local* solar-ish time at the reference longitude, converted
 * to UTC here — passing it straight to `Date.UTC` would put the campsite in
 * late afternoon daylight.
 */
export function curatedSky(localHour = 22): SkyState {
  const latitude = 44;
  const longitude = -73;
  const utcHour = localHour - (longitude / 180) * 12;
  const date = new Date(Date.UTC(2024, 7, 12, 0, 0, 0) + utcHour * 3600_000);
  return skyState(date, latitude, longitude, 0.12);
}
