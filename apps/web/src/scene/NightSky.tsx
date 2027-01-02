/**
 * The night sky: every star, the galaxy, the meteors and the light round the
 * moon.
 *
 * All of it is where it really is. The stars and the galaxy are fixed in their
 * own frame, with the pole up, and one rotation worked out from the date and
 * the place carries the lot. So the Plough wheels round the north, Orion rises
 * on his side and sets on the other, and nothing drifts against anything else.
 *
 * Two rules from the spec are the whole design:
 *
 * - **Findable, not labelled.** A constellation is drawn as stars and nothing
 *   else. Once a player has held it in view long enough for it to resolve, its
 *   lines are drawn in faintly -- which is what recognising a constellation
 *   actually feels like, and is as close to a label as this ever gets. There
 *   is no marker, no name floating in the sky and no list (§5.3).
 * - **Rare sky is a gift, never a gate.** Meteors are drawn when there are
 *   meteors. An ordinary night is a complete night.
 *
 * Six draw calls. The anonymous stars used to be two more, in `Campsite.tsx`,
 * turning about a different axis from these. The moon itself is part of the
 * dome (`render/moon.ts`), where a cloud can go in front of it.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CONSTELLATIONS,
  alongMeteor,
  clamp01,
  createRng,
  horizonPositionOf,
  skyTargets,
  type RitualState,
} from '@somemore/sim';
import { inTheMist } from '../render/mist.js';
import { MOON_APPARENT_RADIUS } from '../render/moon.js';
import { aroundTheEye, hangMoon, skyDirection } from '../render/sky.js';
import { LIGHTS, behindTheStorm } from '../render/skyLights.js';
import { showTheSky } from './skyShow.js';
import { drownPoints, drownWash, holdsStars } from '../render/water.js';

/** Radius of the celestial dome, metres. Behind the hills (`SKYLINE_DISTANCE`), so that they hide it. */
export const DOME = 180;

/** How many line segments the streaks may use. */
const METEOR_SEGMENTS = 8;
/** How long what a meteor leaves behind it glows. */
const STREAK_S = 0.26;

export interface NightSkyProps {
  ritual: RitualState;
  /** Reduced motion: the stars hold still instead of twinkling. */
  still?: boolean;
  /** 0..1, how much anything may flash. */
  flicker?: number;
}

const DEG = Math.PI / 180;

/** A unit vector among the stars: +X at 0h on the equator, +Y at 6h, +Z at the pole. */
function equatorialVector(raHours: number, decDeg: number): [number, number, number] {
  const ra = (raHours / 24) * Math.PI * 2;
  const dec = decDeg * DEG;
  const cosDec = Math.cos(dec);
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec)];
}

/* -------------------------------------------------------------------------- */
/* Star tiers                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Three tiers, chosen by the star's real magnitude.
 *
 * The direction asked for "1px #6a7080, 1px #c8cede, 2px #ffffff for a dozen"
 * after grading the old sky as "uniformly sized, uniformly bright 1px dots —
 * sensor noise, not a sky". The catalogue already carries a magnitude for
 * every named star, so which tier a star lands in is not a decorative roll:
 * Rigel and Betelgeuse are in the top tier because they are the two brightest
 * things in Orion.
 *
 * The cuts fall at 1.8 and 2.4, which over the catalogue's thirty-five named
 * stars gives ten in the bright tier -- the "dozen" -- twelve in the middle and
 * thirteen at the bottom.
 */
const TIER_BRIGHT_MAGNITUDE = 1.8;
const TIER_MID_MAGNITUDE = 2.4;

/** Point sizes are in *internal* pixels: the buffer is 320x240 (ADR-0003). */
const SIZE_SOFT = 1;
const SIZE_BRIGHT = 2;

const TINT_FAINT = new THREE.Color(0x6a7080);
const TINT_MID = new THREE.Color(0xc8cede);
const TINT_BRIGHT = new THREE.Color(0xffffff);

/**
 * The handful of stars in the catalogue that are visibly not white.
 *
 * "A few genuinely bright stars with a warm or blue cast." These are not
 * decoration rolled from a seed: Betelgeuse and Antares are red supergiants
 * and look it, and the rest of Orion is a nursery of hot blue B-type stars,
 * which is why Orion is the constellation everyone can see is two colours.
 * Keyed by catalogue position.
 *
 * Every cast is normalised to unit luminance before use (see `castOf`), so a
 * star's *colour* changes and its *value* does not. That is both correct — a
 * blue star is not a dim white one — and the thing that keeps the three
 * magnitude tiers three clean steps apart instead of a smeared ramp.
 */
const SPECTRAL_CAST: Record<string, string> = {
  'orion:0': '#ffb083', // Betelgeuse, M1: the red shoulder
  'orion:1': '#c6d6ff', // Bellatrix, B2
  'orion:2': '#bfd0ff', // the belt, all three hot and blue
  'orion:3': '#bfd0ff',
  'orion:4': '#bfd0ff',
  'orion:5': '#c2d4ff', // Saiph, B0
  'orion:6': '#cedcff', // Rigel, B8: the blue foot
  'scorpius:0': '#ffa878', // Antares, M1: the red heart
  'ursa-major:6': '#ffdcb0', // Dubhe, K0: the one of the seven that is not white
  'cassiopeia:3': '#ffd6a6', // Schedar, K0
  'cygnus:3': '#ffcf8c', // Albireo, K3: gold
};

const WHITE = new THREE.Color(1, 1, 1);

/** Relative luminance, the same weights the sky's own tests measure with. */
function luminanceOf(colour: THREE.Color): number {
  return 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
}

/** A cast, renormalised so it can only move hue and never value. */
function castOf(constellationId: string, index: number): THREE.Color {
  const hex = SPECTRAL_CAST[`${constellationId}:${index}`];
  if (hex === undefined) return WHITE;
  const colour = new THREE.Color(hex);
  const level = luminanceOf(colour);
  return level > 0 ? colour.multiplyScalar(1 / level) : WHITE;
}

export type StarTier = 'faint' | 'mid' | 'bright';

/** Which tier a magnitude lands in. Lower magnitudes are brighter stars. */
export function starTier(magnitude: number): StarTier {
  if (magnitude <= TIER_BRIGHT_MAGNITUDE) return 'bright';
  return magnitude <= TIER_MID_MAGNITUDE ? 'mid' : 'faint';
}

/** The colour a tier is drawn in, for the named stars and the rest alike. */
const TIER_TINT: Record<StarTier, THREE.Color> = {
  faint: TINT_FAINT,
  mid: TINT_MID,
  bright: TINT_BRIGHT,
};

/** The magnitude a tier's own nudge range is measured against. */
const TIER_SPAN: Record<StarTier, number> = { bright: 1.8, mid: 2.4, faint: 3.6 };

export interface StarSlot {
  /** Where it is, as a unit vector among the stars. */
  readonly at: readonly [number, number, number];
  /** Which of the two point clouds this star lives in. */
  readonly bright: boolean;
  /** Its index within that cloud. */
  readonly index: number;
  readonly tier: StarTier;
  readonly tint: THREE.Color;
  /**
   * The star's own colour, as a unit-luminance multiplier on its tier's tint.
   *
   * White for all but the ones in `SPECTRAL_CAST`. Kept apart from `tint`
   * rather than folded into it so that the tier a star is drawn at stays a
   * pure function of its magnitude — the separation between the three tiers is
   * the fix that made the sky a sky, and a hue must not be able to erode it.
   */
  readonly cast: THREE.Color;
  /**
   * A small per-star nudge off the tier's own value, from the magnitude.
   *
   * The tiers are meant to be discrete — that discreteness is the fix — but
   * three literally identical values is the same failure at a coarser grain.
   * +/-12% off the tier keeps the three steps readable and stops the sky
   * being three colours.
   */
  readonly nudge: number;
}

/**
 * Which slot every catalogue star occupies, worked out once.
 *
 * The old loop walked the visible targets with a running counter, so a star's
 * buffer index depended on how many constellations happened to be up. That is
 * fine while every star is the same colour and fatal the moment they are not.
 */
export const STAR_SLOTS: ReadonlyMap<string, readonly StarSlot[]> = (() => {
  const slots = new Map<string, StarSlot[]>();
  let bright = 0;
  let soft = 0;
  for (const constellation of CONSTELLATIONS) {
    const row: StarSlot[] = [];
    for (let index = 0; index < constellation.stars.length; index++) {
      const star = constellation.stars[index]!;
      const magnitude = star[2];
      const tier = starTier(magnitude);
      const isBright = tier === 'bright';
      row.push({
        at: equatorialVector(star[0], star[1]),
        bright: isBright,
        index: isBright ? bright++ : soft++,
        tier,
        tint: TIER_TINT[tier],
        cast: castOf(constellation.id, index),
        // Within a tier, brighter is nearer the top of the nudge range.
        nudge: 1.12 - 0.24 * Math.min(1, Math.max(0, magnitude / TIER_SPAN[tier])),
      });
    }
    slots.set(constellation.id, row);
  }
  return slots;
})();

/** The figures' lines, all of them. */
const JOIN_COUNT = CONSTELLATIONS.reduce((total, c) => total + c.joins.length, 0);

/* -------------------------------------------------------------------------- */
/* The rest of the stars                                                      */
/* -------------------------------------------------------------------------- */

/** How many anonymous stars there are over the whole sphere. Half are up. */
const FIELD_COUNT = 1100;

/**
 * How thick the stars are in a direction, 0..1.
 *
 * Placed evenly they are a scanner's noise floor: "uniformly sized, uniformly
 * bright 1px dots, sensor noise, not a sky". A real sky thickens toward the
 * galaxy, has lumps and thin places in it, and the eye reads that long before
 * it reads any one star. So this is the real galactic latitude, with two long
 * waves over it.
 *
 * Never zero. The thin places are thin, not empty: a sky with clean holes in it
 * reads as torn.
 */
export function starDrift(x: number, y: number, z: number): number {
  const fromPlane = Math.abs(x * NGP[0] + y * NGP[1] + z * NGP[2]);
  const band = Math.exp(-((fromPlane / 0.34) ** 2));
  const lumps = Math.sin(x * 7.3 + z * 4.4) * 0.5 + Math.sin(z * 11.3 - y * 6.2) * 0.5;
  return clamp01(0.32 + band * 0.55 + lumps * 0.17);
}

export interface FieldStar {
  readonly at: readonly [number, number, number];
  readonly magnitude: number;
}

/**
 * The stars nobody has named.
 *
 * Each gets a magnitude rather than a brightness, and the count climbs steeply
 * toward the faint end, as it does up there: a handful you could name, a few
 * dozen you can see plainly, and a haze you only catch with the corner of your
 * eye. A flat roll gives as many bright ones as dim ones.
 */
export function fieldStars(): FieldStar[] {
  const rng = createRng('field-stars');
  const out: FieldStar[] = [];
  for (let attempt = 0; attempt < FIELD_COUNT * 8 && out.length < FIELD_COUNT; attempt++) {
    const z = rng.next() * 2 - 1;
    const around = rng.next() * Math.PI * 2;
    const level = Math.sqrt(1 - z * z);
    const at = [level * Math.cos(around), level * Math.sin(around), z] as const;
    const kept = rng.next();
    const magnitude = 1.5 + Math.pow(rng.next(), 0.35) * 3.4;
    if (kept <= starDrift(...at)) out.push({ at, magnitude });
  }
  return out;
}

/**
 * How much of a star there is to see, 0..1, on a night this clear.
 *
 * `visibility` is the sky's own answer, dusk and moonlight and cloud together.
 * It used to be a volume knob on the lot. What a brighter sky really does is
 * put a floor under them: the faint ones go and the bright ones stay. So they
 * come out one at a time at dusk, brightest first, and a full moon leaves you
 * the constellations and takes the dust.
 */
export function starShows(magnitude: number, visibility: number): number {
  const faintest = -1.6 + 7.8 * Math.pow(clamp01(visibility), 0.4);
  return clamp01((faintest - magnitude) / 1.5);
}

/** Every star there is, in the two clouds they are drawn as. */
export function buildStars(): { bright: THREE.BufferGeometry; soft: THREE.BufferGeometry } {
  interface Entry {
    at: readonly [number, number, number];
    magnitude: number;
    colour: readonly [number, number, number];
  }
  const bright: Entry[] = [];
  const soft: Entry[] = [];
  // The named ones first, in the slots the catalogue gave them.
  for (const constellation of CONSTELLATIONS) {
    STAR_SLOTS.get(constellation.id)?.forEach((slot, i) => {
      const { tint, cast, nudge } = slot;
      (slot.bright ? bright : soft)[slot.index] = {
        at: slot.at,
        magnitude: constellation.stars[i]![2],
        colour: [tint.r * cast.r * nudge, tint.g * cast.g * nudge, tint.b * cast.b * nudge],
      };
    });
  }
  for (const { at, magnitude } of fieldStars()) {
    const tier = starTier(magnitude);
    const tint = TIER_TINT[tier];
    // The faint tier is nine in ten of them and goes on down from its own tint,
    // or the whole background is one grey.
    const level = tier === 'faint' ? 1.1 - 0.26 * (magnitude - TIER_MID_MAGNITUDE) : 1;
    (tier === 'bright' ? bright : soft).push({
      at,
      magnitude,
      colour: [tint.r * level, tint.g * level, tint.b * level],
    });
  }
  const cloud = (stars: readonly Entry[]): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry();
    const attribute = (name: string, size: number, of: (star: Entry) => readonly number[]): void => {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(stars.flatMap(of), size));
    };
    attribute('position', 3, ({ at }) => at.map((n) => n * DOME));
    attribute('baked', 3, ({ colour }) => colour);
    attribute('magnitude', 1, ({ magnitude }) => [magnitude]);
    attribute('color', 3, () => [0, 0, 0]);
    return geometry;
  };
  return { bright: cloud(bright), soft: cloud(soft) };
}

/** How far up a star is out of the thick air along the ground, as a sine. */
const CLEAR_OF_THE_AIR = Math.sin(16 * DEG);

/**
 * Lights every star for this moment.
 *
 * `time` drives the twinkling, or is null to hold them still. A star twinkles
 * because of the air it is seen through, so one overhead is steady and one just
 * over the trees is not.
 */
export function lightStars(
  geometry: THREE.BufferGeometry,
  basis: THREE.Matrix4,
  visibility: number,
  time: number | null,
  moonward: THREE.Vector3 | null,
  behind: Behind | null = null,
): void {
  const at = geometry.getAttribute('position').array;
  const baked = geometry.getAttribute('baked').array;
  const magnitude = geometry.getAttribute('magnitude').array;
  const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
  const out = colour.array;
  const e = basis.elements;
  for (let i = 0; i < magnitude.length; i++) {
    const x = (at[i * 3] as number) / DOME;
    const y = (at[i * 3 + 1] as number) / DOME;
    const z = (at[i * 3 + 2] as number) / DOME;
    const height = e[1] * x + e[5] * y + e[9] * z;
    let level = 0;
    if (height > 0) {
      const clear = clamp01(height / CLEAR_OF_THE_AIR);
      level = starShows(magnitude[i] as number, visibility) * clear * (2 - clear);
      if (level > 0 && time !== null) {
        const restless = 0.1 + 0.4 * (1 - Math.min(1, height * 1.6)) ** 2;
        level *= 1 - restless * (0.5 + 0.5 * Math.sin(time * (4 + (i % 7) * 0.8) + i * 2.4));
      }
      // Nothing shines through the moon, or through a storm.
      if (level > 0 && (moonward || behind)) {
        const east = e[0] * x + e[4] * y + e[8] * z;
        const south = e[2] * x + e[6] * y + e[10] * z;
        if (moonward && east * moonward.x + height * moonward.y + south * moonward.z > MOON_EDGE) level = 0;
        if (behind) level *= 1 - behind(east, height, south);
      }
    }
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (baked[i * 3 + k] as number) * level;
  }
  colour.needsUpdate = true;
}

const MOON_EDGE = Math.cos(MOON_APPARENT_RADIUS * 1.05);

/** How much there is in front of what is that way, 0..1, one long. */
type Behind = (x: number, y: number, z: number) => number;

/* -------------------------------------------------------------------------- */
/* The galaxy                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The galactic pole, J2000. This is where the Milky Way actually is.
 *
 * The band is a real object with a real position, so it is placed like one:
 * the galactic equator is converted to right ascension and declination here
 * and then handed to the same `horizonPositionOf` the constellations use. It
 * rises and sets, it lies across the sky at the angle it lies at, and in
 * summer the bright half through Sagittarius is up while in winter it is the
 * faint anticentre — none of which is decoration that had to be authored.
 */
const NGP_RA_DEG = 192.85948;
const NGP_DEC_DEG = 27.12825;
/** The same pole as a direction, for asking how far off the plane something is. */
const NGP = equatorialVector(NGP_RA_DEG / 15, NGP_DEC_DEG);
/** Galactic longitude of the north celestial pole. */
const NCP_GALACTIC_LON_DEG = 122.93192;

/** Galactic (l, b) to equatorial, both in degrees in and hours/degrees out. */
export function galacticToEquatorial(lDeg: number, bDeg: number): { raHours: number; decDeg: number } {
  const l = lDeg * DEG;
  const b = bDeg * DEG;
  const decNgp = NGP_DEC_DEG * DEG;
  const lNcp = NCP_GALACTIC_LON_DEG * DEG;
  const sinDec = Math.sin(decNgp) * Math.sin(b) + Math.cos(decNgp) * Math.cos(b) * Math.cos(lNcp - l);
  const dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const y = Math.cos(b) * Math.sin(lNcp - l);
  const x = Math.cos(decNgp) * Math.sin(b) - Math.sin(decNgp) * Math.cos(b) * Math.cos(lNcp - l);
  const ra = NGP_RA_DEG * DEG + Math.atan2(y, x);
  return { raHours: (((ra / (Math.PI * 2)) % 1) + 1) * 24 % 24, decDeg: dec / DEG };
}

/**
 * Half-width of the visible band, degrees, by galactic longitude.
 *
 * The direction asked for a 40px smear. At the world camera's 62 degree field
 * over a 240-line buffer that is 3.87 pixels per degree, so 40px is 10.3
 * degrees across — which is also about what the naked-eye band measures. It
 * is widest through the bulge and narrows towards the anticentre, so this is
 * not a constant.
 */
export function bandHalfWidth(lDeg: number): number {
  const towardCentre = Math.cos(lDeg * DEG) * 0.5 + 0.5;
  return 4.1 + towardCentre * 2.4;
}

/**
 * How bright the band is at a galactic longitude.
 *
 * Overwhelmingly a function of looking towards the centre or away from it —
 * the Sagittarius half is the one people mean when they say they have seen
 * the Milky Way — with the Great Rift cut into it, the dust lane that splits
 * the band in two from Cygnus down to Centaurus. Without the rift a band this
 * wide reads as an airbrush stroke.
 */
export function bandBrightness(lDeg: number): number {
  const l = ((lDeg % 360) + 360) % 360;
  const towardCentre = Math.cos(l * DEG) * 0.5 + 0.5;
  const core = 0.28 + 0.72 * Math.pow(towardCentre, 1.7);
  /*
   * The rift runs roughly l = 25 to l = 75, deepest near the middle of that.
   *
   * It takes 55% out at its deepest, which sounds enormous and is roughly
   * what it does: the Great Rift genuinely halves the band. A first pass took
   * 42% over a wider Gaussian and measured as no dark lane at all — the
   * brightest point of the rift was still brighter than the band at Cygnus,
   * so the dust read as a slight unevenness rather than as the thing that
   * splits the Milky Way in two.
   */
  const rift = Math.exp(-(((l - 50) / 22) ** 2)) * 0.55;
  return Math.max(0.06, core * (1 - rift));
}

/** The band's own colour, from the direction: #2a3040. */
const BAND_COLOUR = new THREE.Color(0x2a3040);

/** Samples along the galactic equator, and rows across it. */
const BAND_SAMPLES = 72;
const BAND_ROWS = [-1, -0.5, 0, 0.5, 1] as const;
/** Unresolved stars in the band: the grain that makes it read as a smear. */
const GRAIN_COUNT = 820;
/**
 * Star clouds the grain is dealt into, so the band is lumpy rather than even.
 *
 * The real thing is drifts and voids at every scale; a uniform sprinkle over a
 * ten-degree strip is an airbrush stroke with noise on it.
 */
const GRAIN_DRIFTS = 11;

/**
 * How far above the horizon the band has faded fully in.
 *
 * A hard cut at zero puts a straight edge across the bottom of the galaxy,
 * which no sky has. Fading over the last twelve degrees is also what actually
 * happens: there is a lot more air in the way down there.
 */
const HORIZON_FADE = Math.sin(12 * DEG) * DOME;

/* -------------------------------------------------------------------------- */
/* The moon's halo                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Two steps, not a gradient.
 *
 * "A moon with a two-step halo rather than a hard disc." The hardware this is
 * pretending to be could not have drawn a smooth glow, and a stepped ring is
 * what its games did instead. The inner step covers the moon as well as going
 * round it: the light is in the air on this side of it, and a ring that stopped
 * at the rim left the dark part of a half moon looking like a bite.
 */
const HALO_STEPS = [
  // Nearly flat across the step, then a hard drop to the next one. A halo that
  // ramps smoothly to nothing is a glow, which is what this was asked not to be.
  { inner: 0, outer: 1.85, innerLevel: 0.15, outerLevel: 0.13 },
  // The outer one fades out. A hard rim at this brightness draws a circle in
  // the sky, and that is a weather effect.
  { inner: 1.85, outer: 3.1, innerLevel: 0.05, outerLevel: 0 },
] as const;
const HALO_SEGMENTS = 18;
/** How far off it hangs, which is also behind the hills, and the size of the moon it goes round there. */
export const HALO_DISTANCE = 175;
const HALO_UNIT = Math.sin(MOON_APPARENT_RADIUS) * HALO_DISTANCE;

/* -------------------------------------------------------------------------- */

const LINE_OPACITY = 0.85;

export interface SkyMaterials {
  bright: THREE.PointsMaterial;
  soft: THREE.PointsMaterial;
  /** The same again, in the water, and the Milky Way with them. */
  drownedBright: THREE.PointsMaterial;
  drownedSoft: THREE.PointsMaterial;
  drownedBand: THREE.MeshBasicMaterial;
  drownedLine: THREE.LineBasicMaterial;
  grain: THREE.PointsMaterial;
  line: THREE.LineBasicMaterial;
  band: THREE.MeshBasicMaterial;
  halo: THREE.MeshBasicMaterial;
}

/**
 * Every material the sky draws with.
 *
 * Built out here rather than inside the component so a test can assert on it,
 * which is not an abstract nicety — see `fog` below.
 */
export function createSkyMaterials(): SkyMaterials {
  /*
   * `fog: false` on every one of these, and that flag is the bug that made
   * the sky look the way it was graded.
   *
   * The scene carries a linear `THREE.Fog` whose far plane is at most the
   * campsite's draw distance — under fifty metres. Everything here is on a
   * dome far past that, so the fog factor is a hard 1, and Three's fog stage
   * replaces the fragment colour *entirely* with the fog colour at factor 1.
   * Every star was therefore drawn at exactly `look.fog`, whatever magnitude
   * it had. "Uniformly sized, uniformly bright 1px dots — sensor noise, not a
   * sky" is not what this code asked for; it is what one defaulted boolean
   * did to it one stage after the magnitudes were computed. A screenshot
   * cannot tell that apart from a deliberately flat sky, which is why
   * `nightsky.test.ts` now asserts the flag rather than trusting the look.
   */
  /*
   * Everything up here is light added to the sky, so everything up here is
   * additive. It is the only blending that cannot darken what is behind it.
   *
   * The band and the halo were; the stars, the galaxy's grain and the lines
   * were not, and all three fade by having their colour go to zero. A faded
   * star was therefore a black pixel at 95% opacity: a hundred or so of them
   * lay along the low end of the Milky Way like pepper, darkest exactly where
   * the galaxy was meant to be going out.
   */
  const point = (size: number): THREE.PointsMaterial =>
    new THREE.PointsMaterial({
      size,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
  const wash = (): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Added light comes to the same in any order. three draws the backs and
      // then the fronts of anything see-through, with a shader for each.
      forceSinglePass: true,
      fog: false,
      toneMapped: false,
    });
  const line = (): THREE.LineBasicMaterial =>
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      opacity: LINE_OPACITY,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
  return {
    bright: point(SIZE_BRIGHT),
    soft: point(SIZE_SOFT),
    drownedBright: drownPoints(point(SIZE_BRIGHT)),
    drownedSoft: drownPoints(point(SIZE_SOFT)),
    drownedBand: drownWash(wash()),
    drownedLine: drownWash(line()),
    grain: point(SIZE_SOFT),
    line: line(),
    band: wash(),
    // Its own instance, not the band's: the halo drives its own opacity from
    // the moon's phase, and sharing one material had the Milky Way brightening
    // and fading with the moon.
    halo: wash(),
  };
}

export function NightSky({ ritual, still = false, flicker = 1 }: NightSkyProps): React.ReactElement {
  const turningRef = useRef<THREE.Group>(null);
  const drownedRef = useRef<THREE.Group>(null);
  const linesRef = useRef<THREE.LineSegments>(null);
  const drownedLinesRef = useRef<THREE.LineSegments>(null);
  const haloRef = useRef<THREE.Mesh>(null);

  const built = useMemo(
    () => ({ stars: buildStars(), galaxy: buildGalaxy(), halo: buildHalo(), lines: segments(JOIN_COUNT + METEOR_SEGMENTS) }),
    [],
  );
  const materials = useMemo(() => createSkyMaterials(), []);
  useEffect(
    () => () => {
      const { stars, galaxy, halo, lines } = built;
      for (const part of [stars.bright, stars.soft, galaxy.band, galaxy.grain, halo, lines]) part.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
    [built, materials],
  );

  useFrame(({ clock, camera }) => {
    const { stars, galaxy, lines } = built;
    const stargazing = ritual.stargazing;
    const { moon } = stargazing.sky;
    const cloud = ritual.weather.cloudCover;
    showTheSky(ritual, { seconds: clock.elapsedTime, still, flicker });
    const behind = LIGHTS.uStorm.value.w > 0 ? behindTheStorm : null;

    /*
     * The sky is rigid, so it is turned rather than recomputed. Everything that
     * is fixed among the stars hangs under one group, and that group's matrix is
     * where the whole of it is tonight.
     */
    const date = new Date(stargazing.epochMs + stargazing.elapsed * 1000 * stargazing.timeScale);
    skyBasis(date, stargazing.latitudeDeg, stargazing.longitudeDeg, BASIS);
    if (turningRef.current) {
      turningRef.current.matrix.copy(BASIS);
      turningRef.current.matrixWorldNeedsUpdate = true;
    }

    // --- The moon -----------------------------------------------------------
    MOONWARD.set(...skyDirection(moon.azimuth, moon.altitude));
    hangMoon([MOONWARD.x, MOONWARD.y, MOONWARD.z], POLE.setFromMatrixColumn(BASIS, 2));
    if (haloRef.current) {
      /*
       * A thin moon has a small halo and a full one has a large one, because
       * the halo is the moon's own light scattered in the air.
       */
      const above = Math.max(0, MOONWARD.y);
      const level = moon.illumination * (0.35 + above * 0.65) * (1 - cloud * 0.6) * (1 - inTheMist(ritual.weather.fog)) * clamp01(above * 12) * (1 - (behind?.(MOONWARD.x, MOONWARD.y, MOONWARD.z) ?? 0));
      haloRef.current.visible = level > 0.02;
      haloRef.current.position.copy(MOONWARD).multiplyScalar(HALO_DISTANCE);
      // Flat, and turned to face the eye, which is always at the middle.
      haloRef.current.lookAt(0, 0, 0);
      materials.halo.opacity = level;
    }

    // --- The stars, and the galaxy behind them ------------------------------
    /*
     * One number for how clear a night it is. It is the same one the simulation
     * uses to decide whether you could pick a constellation out, cloud and
     * canopy and moonlight and dusk together, so what is drawn and what can be
     * found are the same sky. Binoculars gather more of it.
     */
    const visibility = clamp01(
      stargazing.sky.starVisibility * (1 - cloud * 0.95) * (1 - inTheMist(ritual.weather.fog)) * stargazing.skyOpenness * (stargazing.binoculars ? 1.5 : 1),
    );
    const time = still ? null : clock.elapsedTime;
    const moonward = moon.altitude > -MOON_APPARENT_RADIUS ? MOONWARD : null;
    lightStars(stars.bright, BASIS, visibility, time, moonward, behind);
    lightStars(stars.soft, BASIS, visibility, time, moonward, behind);
    // Squared, because the band is a low-contrast thing and is the first a hazy
    // sky takes away, long before it takes the stars.
    fadeAtHorizon(galaxy.band, BASIS, visibility ** 2, behind);
    fadeAtHorizon(galaxy.grain, BASIS, visibility ** 2, behind);
    if (turningRef.current) turningRef.current.visible = visibility > 0.001;
    /*
     * And on the water, if it is lying still enough. The files promise it at
     * two campsites in so many words, and what breaks it up is the wind.
     */
    const held = holdsStars(ritual.water, camera.position);
    if (drownedRef.current) {
      drownedRef.current.visible = visibility * held > 0.01;
      drownedRef.current.matrix.copy(BASIS);
      drownedRef.current.matrixWorldNeedsUpdate = true;
      materials.drownedBright.opacity = 0.95 * held;
      materials.drownedSoft.opacity = 0.95 * held;
      materials.drownedBand.opacity = held;
      materials.drownedLine.opacity = LINE_OPACITY * held;
    }

    // --- Lines: the figures you know, and the meteors ------------------------
    const positions = lines.getAttribute('position') as THREE.BufferAttribute;
    const colours = lines.getAttribute('color') as THREE.BufferAttribute;
    let segment = 0;
    const draw = (from: THREE.Vector3, to: THREE.Vector3, head: number, tail: number): void => {
      positions.setXYZ(segment * 2, from.x * DOME, from.y * DOME, from.z * DOME);
      positions.setXYZ(segment * 2 + 1, to.x * DOME, to.y * DOME, to.z * DOME);
      colours.setXYZ(segment * 2, head * 0.95, head * 0.97, head);
      colours.setXYZ(segment * 2 + 1, tail * 0.95, tail * 0.97, tail);
      segment++;
    };
    for (const target of skyTargets(stargazing, cloud)) {
      // The joins only exist once a player has picked this one out. That is as
      // close to a label as a constellation ever gets here.
      const slots = target.known ? STAR_SLOTS.get(target.id) : undefined;
      const joins = CONSTELLATIONS.find((candidate) => candidate.id === target.id)?.joins;
      if (!slots || !joins) continue;
      for (const [a, b] of joins) {
        FROM.set(...slots[a]!.at).applyMatrix4(BASIS);
        TO.set(...slots[b]!.at).applyMatrix4(BASIS);
        const lit = ({ x, y, z }: THREE.Vector3): number => 0.17 * visibility * clamp01(y / CLEAR_OF_THE_AIR) * (1 - (behind?.(x, y, z) ?? 0));
        draw(FROM, TO, lit(FROM), lit(TO));
      }
    }
    for (const meteor of stargazing.meteors.slice(0, METEOR_SEGMENTS)) {
      // The streak is where it has been, not where it is: a meteor is a line.
      const tail = alongMeteor(meteor, -meteor.speed * Math.min(meteor.age, STREAK_S));
      const bright = meteor.brightness * Math.max(0, 1 - (meteor.age / meteor.lifeSeconds) ** 2) * (1 - inTheMist(ritual.weather.fog));
      FROM.set(...skyDirection(meteor.azimuth, meteor.altitude));
      TO.set(...skyDirection(tail.azimuth, tail.altitude));
      // The tail fades to nothing, which is what makes it read as motion.
      draw(FROM, TO, bright * (1 - (behind?.(FROM.x, FROM.y, FROM.z) ?? 0)), 0);
    }
    lines.setDrawRange(0, segment * 2);
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    if (linesRef.current) linesRef.current.visible = segment > 0;
    if (drownedLinesRef.current) drownedLinesRef.current.visible = segment > 0 && held > 0.01;
  });

  /*
   * All of it is light added to the sky, so the order it goes on in does not
   * matter, and none of it writes depth: it is one surface, behind everything.
   */
  const { stars, galaxy, halo, lines } = built;
  return (
    <group name="night-sky">
      <group ref={turningRef} name="fixed-stars" renderOrder={-2} matrixAutoUpdate={false}>
        <mesh name="milky-way" geometry={galaxy.band} material={materials.band} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={galaxy.grain} material={materials.grain} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={stars.soft} material={materials.soft} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={stars.bright} material={materials.bright} frustumCulled={false} onBeforeRender={aroundTheEye} />
      </group>
      {/* After the water they are on, so not in with the ones they are of. */}
      <group ref={drownedRef} name="drowned-stars" renderOrder={2} matrixAutoUpdate={false} visible={false}>
        <mesh geometry={galaxy.band} material={materials.drownedBand} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={galaxy.grain} material={materials.drownedSoft} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={stars.soft} material={materials.drownedSoft} frustumCulled={false} onBeforeRender={aroundTheEye} />
        <points geometry={stars.bright} material={materials.drownedBright} frustumCulled={false} onBeforeRender={aroundTheEye} />
      </group>
      <lineSegments ref={linesRef} geometry={lines} material={materials.line} frustumCulled={false} renderOrder={-1} onBeforeRender={aroundTheEye} />
      <lineSegments
        ref={drownedLinesRef}
        name="drowned-lines"
        geometry={lines}
        material={materials.drownedLine}
        frustumCulled={false}
        renderOrder={2}
        visible={false}
        onBeforeRender={aroundTheEye}
      />
      <mesh ref={haloRef} geometry={halo} material={materials.halo} frustumCulled={false} renderOrder={-1} onBeforeRender={aroundTheEye} />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Building                                                                   */
/* -------------------------------------------------------------------------- */

/** Scratch, so a frame allocates next to nothing. */
const BASIS = new THREE.Matrix4();
const AXIS_A = new THREE.Vector3();
const AXIS_B = new THREE.Vector3();
const AXIS_C = new THREE.Vector3();
const POLE = new THREE.Vector3();
const MOONWARD = new THREE.Vector3();
const FROM = new THREE.Vector3();
const TO = new THREE.Vector3();

/** Room for so many separate lines. How many are drawn is the draw range. */
function segments(count: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  return geometry;
}

/**
 * The rotation that takes the stars' own frame to this place and moment.
 *
 * Measured rather than derived: the images of two points on the celestial
 * equator, through the same `horizonPositionOf` everything else in the sky goes
 * through, and the pole from their cross product. It is never asked for the
 * pole itself, because the sim's azimuth has a `tan(declination)` in it and the
 * pole is exactly where that blows up.
 *
 * It is a rotation. For a long time it had to be built as a reflection to agree
 * with where the stars were being drawn, and a comment here explained why, at
 * length. It was the stars that were wrong: see `skyDirection`.
 */
export function skyBasis(
  date: Date,
  latitudeDeg: number,
  longitudeDeg: number,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  const first = horizonPositionOf(0, 0, date, latitudeDeg, longitudeDeg);
  const second = horizonPositionOf(6, 0, date, latitudeDeg, longitudeDeg);
  AXIS_A.set(...skyDirection(first.azimuth, first.altitude));
  AXIS_B.set(...skyDirection(second.azimuth, second.altitude));
  AXIS_C.crossVectors(AXIS_A, AXIS_B).normalize();
  return out.makeBasis(AXIS_A, AXIS_B, AXIS_C);
}

/**
 * Dims a static sky object towards the horizon and by tonight's clarity.
 *
 * The positions never change — the group's matrix moves them — so the only
 * thing that has to be recomputed per frame is how much of each vertex is
 * left, which is one dot product against the matrix's up row. That is about
 * a thousand multiplies for the whole galaxy.
 */
export function fadeAtHorizon(
  geometry: THREE.BufferGeometry,
  basis: THREE.Matrix4,
  visibility: number,
  behind: Behind | null = null,
): void {
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const colours = geometry.getAttribute('color') as THREE.BufferAttribute;
  const baked = geometry.getAttribute('baked') as THREE.BufferAttribute;
  const e = basis.elements;
  for (let i = 0; i < positions.count; i++) {
    const height =
      (e[1] as number) * positions.getX(i) +
      (e[5] as number) * positions.getY(i) +
      (e[9] as number) * positions.getZ(i);
    const t = Math.max(0, Math.min(1, height / HORIZON_FADE));
    let level = t * t * (3 - 2 * t) * visibility;
    if (behind && level > 0) {
      AXIS_A.fromBufferAttribute(positions, i).applyMatrix4(basis).normalize();
      level *= 1 - behind(AXIS_A.x, AXIS_A.y, AXIS_A.z);
    }
    colours.setXYZ(i, baked.getX(i) * level, baked.getY(i) * level, baked.getZ(i) * level);
  }
  colours.needsUpdate = true;
}

/**
 * The band and its grain, in the equatorial frame.
 *
 * `baked` holds the colour the vertex would have at the zenith on a perfect
 * night; `color` is that, dimmed, and is rewritten each frame. Keeping the
 * two apart is what lets the fade be a multiply rather than a rebuild.
 */
export function buildGalaxy(): { band: THREE.BufferGeometry; grain: THREE.BufferGeometry } {
  const positions: number[] = [];
  const baked: number[] = [];
  const indices: number[] = [];
  const rng = createRng('milky-way');

  for (let s = 0; s < BAND_SAMPLES; s++) {
    const lon = (s / BAND_SAMPLES) * 360;
    const halfWidth = bandHalfWidth(lon);
    const brightness = bandBrightness(lon);
    /*
     * Mottle, per sample, seeded.
     *
     * A band whose only variation is a smooth function of longitude is an
     * airbrush stroke; the real thing is lumpy at every scale, and the lumps
     * are what stop a 40-pixel smear reading as a gradient the dither will
     * band. ADR-0001 does not reach this file, but "the same sky twice" does,
     * so it is seeded rather than random.
     */
    const mottle = 0.72 + rng.next() * 0.56;
    for (let r = 0; r < BAND_ROWS.length; r++) {
      const across = BAND_ROWS[r] as number;
      const { raHours, decDeg } = galacticToEquatorial(lon, across * halfWidth);
      const [x, y, z] = equatorialVector(raHours, decDeg);
      // Just outside the star dome, so a star is never inside the galaxy.
      positions.push(x * DOME * 1.01, y * DOME * 1.01, z * DOME * 1.01);
      // Across the band: brightest on the axis, gone at the edge. Squared
      // rather than linear because the edge of the Milky Way is not an edge.
      const profile = (1 - Math.abs(across)) ** 2;
      const level = brightness * mottle * profile;
      baked.push(BAND_COLOUR.r * level, BAND_COLOUR.g * level, BAND_COLOUR.b * level);
    }
  }
  for (let s = 0; s < BAND_SAMPLES; s++) {
    const next = (s + 1) % BAND_SAMPLES;
    for (let r = 0; r < BAND_ROWS.length - 1; r++) {
      const a = s * BAND_ROWS.length + r;
      const b = next * BAND_ROWS.length + r;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  band.setAttribute('baked', new THREE.Float32BufferAttribute(baked, 3));
  band.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(baked.length), 3));
  band.setIndex(indices);

  /*
   * The grain: unresolved stars, which is what the Milky Way is made of.
   *
   * Also the dither. The direction asked for a "dithered smear" and the
   * ordered dither in `ps1.ts` is per-material and does not reach a mesh that
   * is not a PS1 material; a few hundred single-pixel points scattered
   * through the band is a stochastic dither instead, costs one draw call, and
   * is the honest thing to draw besides.
   *
   * Capped below the faintest star tier on purpose. The band is made of stars
   * you cannot separate — if a grain point were as bright as a catalogue star
   * the hierarchy the three tiers just bought would go straight back out.
   *
   * **Clumped, not scattered.** A uniform sprinkle is what the review called a
   * "faint diagonal smear", and it is also wrong: the naked-eye Milky Way is
   * lumpy at every scale, made of star clouds with dark lanes between them.
   * Two thirds of the grain is dealt into {@link GRAIN_DRIFTS} clouds of
   * varying size and the rest is left as a wash, which gives the dense drifts
   * and the empty voids the direction asked for without a second draw call or
   * a second material.
   */
  const grainPositions: number[] = [];
  const grainBaked: number[] = [];
  const grainRng = createRng('milky-way-grain');
  const drifts = Array.from({ length: GRAIN_DRIFTS }, () => ({
    lon: grainRng.next() * 360,
    // Wider clouds near the bulge, tight knots out towards the anticentre.
    spreadLon: 6 + grainRng.next() * 16,
    across: (grainRng.next() * 2 - 1) * 0.55,
    spreadAcross: 0.2 + grainRng.next() * 0.5,
    // How much brighter this cloud is than the wash it sits in.
    gain: 0.6 + grainRng.next() * 1.1,
  }));
  for (let i = 0; i < GRAIN_COUNT; i++) {
    const drift = i % 3 === 0 ? undefined : drifts[i % GRAIN_DRIFTS];
    // Two uniforms averaged is a triangle distribution: concentrated towards
    // the middle of whatever it is spread over, and free.
    const spreadLon = (grainRng.next() + grainRng.next() - 1);
    const lon = drift ? drift.lon + spreadLon * drift.spreadLon : grainRng.next() * 360;
    const halfWidth = bandHalfWidth(lon);
    const acrossUnit = drift
      ? drift.across + (grainRng.next() + grainRng.next() - 1) * drift.spreadAcross
      : grainRng.next() + grainRng.next() - 1;
    const across = Math.max(-1, Math.min(1, acrossUnit)) * halfWidth;
    const { raHours, decDeg } = galacticToEquatorial(lon, across);
    const [x, y, z] = equatorialVector(raHours, decDeg);
    grainPositions.push(x * DOME * 1.005, y * DOME * 1.005, z * DOME * 1.005);
    const level =
      bandBrightness(lon) * (0.3 + grainRng.next() * 0.7) * 0.42 * (drift ? drift.gain : 0.7);
    grainBaked.push(TINT_FAINT.r * level, TINT_FAINT.g * level, TINT_FAINT.b * level);
  }
  const grain = new THREE.BufferGeometry();
  grain.setAttribute('position', new THREE.Float32BufferAttribute(grainPositions, 3));
  grain.setAttribute('baked', new THREE.Float32BufferAttribute(grainBaked, 3));
  grain.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(grainBaked.length), 3));

  return { band, grain };
}

/** Two flat annuli, brightest inside, sharing one draw call with the band. */
export function buildHalo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const step of HALO_STEPS) {
    const base = positions.length / 3;
    const [inner, outer] = [step.inner * HALO_UNIT, step.outer * HALO_UNIT];
    for (let i = 0; i <= HALO_SEGMENTS; i++) {
      const angle = (i / HALO_SEGMENTS) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(cos * inner, sin * inner, 0, cos * outer, sin * outer, 0);
      // Faintly cold, the way moonlight scattered through air actually is.
      colours.push(step.innerLevel, step.innerLevel, step.innerLevel * 1.06);
      colours.push(step.outerLevel, step.outerLevel, step.outerLevel * 1.06);
    }
    for (let i = 0; i < HALO_SEGMENTS; i++) {
      const a = base + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  return geometry;
}
