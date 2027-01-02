/**
 * What water looks like: mostly, whatever is on the other side of it.
 *
 * Seen along its surface water is a mirror, and seen from above it is a window,
 * and at any campsite you do both at once. So nothing here has a colour of its
 * own beyond the little that peat or silt gives it. For every pixel the surface
 * leans the way its ripples lean it, the line of sight goes off it, and what
 * that line meets is what is drawn: the sky with its moon in it (`SKY_GLSL`,
 * the dome's own words), the hills (`LAND_GLSL`, the horizon's), the trees that
 * are really planted here (`WOODS`), or the fire.
 *
 * It used to be a colour out of the palette at a brightness that followed the
 * moon. By day that was a black band across the picture, and it was the same
 * black band whatever stood behind it.
 */

import * as THREE from 'three';
import { CREEK_WANDERS, type WaterKind, type WaterState } from '@somemore/sim';
import { GUST, GUST_GLSL } from './gust.js';
import { PS1_FOG, createPs1Material, type RenderSettings } from './ps1.js';
import { SKY, SKY_GLSL } from './sky.js';
import { EYE, LAND, LAND_EXPOSURE, LAND_GLSL, LAND_LIGHT_GLSL, LAND_THERE_GLSL } from './skyline.js';
import { WOODS, WOODS_GLSL } from './woodMap.js';

/** The state of the surface this frame. One lake, so one of each. */
export const WATER = {
  /** The way out to the water as x and z, metres to its edge, and how wide it is, 0 for no far bank. */
  uShore: { value: new THREE.Vector4(1, 0, 1e6, 0) } as THREE.IUniform<THREE.Vector4>,
  /** How high it lies. */
  uSurface: { value: 0 } as THREE.IUniform<number>,
  /** How steep the ripples are, how fast they go along the bank, seconds, and how hard it is raining. */
  uRipple: { value: new THREE.Vector4(0, 0, 0, 0) } as THREE.IUniform<THREE.Vector4>,
  /** How much smaller they are than a lake's, across and along. */
  uFine: { value: 1 } as THREE.IUniform<number>,
  /** Where there is no lake, the one basin of it that there is: x, z, and how far across from the middle. */
  uBasin: { value: new THREE.Vector3(0, 0, 0) } as THREE.IUniform<THREE.Vector3>,
  /** The one lamp there is a long way off across it: which way that is, and how bright it is now. */
  uLamp: { value: new THREE.Vector4(1, 0, 0, 0) } as THREE.IUniform<THREE.Vector4>,
  uLampColour: { value: new THREE.Color(0, 0, 0) } as THREE.IUniform<THREE.Color>,
};

/**
 * How pale each kind of water goes when there is nothing in it to reflect:
 * silt is a brown wall and tannin is a hole. The hue comes off the campsite's
 * own palette, and how deep it is comes off the bed.
 */
const SCATTER: Readonly<Record<WaterKind, number>> = {
  none: 0,
  creek: 0.03,
  river: 0.15,
  lake: 0.02,
  tarn: 0.05,
  sea: 0.05,
  blackwater: 0.004,
  'hot-spring': 0.09,
  'ephemeral-sheet': 0.04,
};

/** How quickly the bottom goes out of sight, per metre of water. */
export const murkOf = (clarity: number): number => 0.35 + 12 * (1 - clarity) ** 3;

/** The palette's night water, as the colour of the stuff by daylight. */
export function bodyOf(kind: WaterKind, palette: string, out: THREE.Color): THREE.Color {
  out.set(palette);
  const value = Math.max(1e-4, out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722);
  return out.multiplyScalar((SCATTER[kind] * LAND_EXPOSURE) / value);
}

/** How much steeper the ripples are for every metre a second that a line of wind brings with it. */
const RUFFLES = 0.011;
/**
 * And how much less nearly edge on it is seen, wherever you see it from, because
 * the side of a wavelet that you can see is the side that is turned to you. That
 * is what a line of wind on water looks like from a long way off: it is dark.
 */
const FACES = 0.034;

/**
 * `waterLean(at, foot)`: which way the surface leans there, as its slope in
 * world x and z, and `overWater(at)`. Needs `skyHash` out of `SKY_GLSL`.
 *
 * `foot` is how many metres of water one pixel covers. The wavelets are never
 * smaller than that. Forty metres out a pixel covers six, and ripples a hand
 * across were noise there, so they get longer with distance instead and stay
 * what they are up close, which is lines.
 */
export const WATER_GLSL = /* glsl */ `
${GUST_GLSL}
uniform vec4 uShore;
uniform float uSurface;
uniform vec4 uRipple;
uniform float uFine;
uniform vec3 uBasin;

vec3 waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = skyHash(i);
  float b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0));
  float d = skyHash(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}

/* Along the bank, and out from it. A creek does not go straight: creekWander, in the simulation. */
vec2 waterFrame(vec2 at) {
  float down = dot(at, vec2(-uShore.y, uShore.x));
  float wander = uShore.w > 0.0 ? ${CREEK_WANDERS.map(([metres, perMetre]) => `${metres.toFixed(4)} * sin(down * ${perMetre.toFixed(4)})`).join(' + ')} : 0.0;
  return vec2(down, dot(at, uShore.xy) - uShore.z - wander);
}

/* Two lots of wavelets that cross, both longer along the bank than across it. */
vec2 rippleAt(vec2 q, float size) {
  float t = uRipple.z;
  vec3 one = waterNoise((q + vec2(uRipple.y * t, 0.24 * t)) / (size * vec2(0.92, 0.36)));
  vec3 two = waterNoise((q + vec2(uRipple.y * t * 1.4, -0.17 * t)) / (size * vec2(0.5, 0.27)) + 31.7);
  return vec2(one.y * 0.39 + two.y * 0.38, one.z + two.z * 0.7);
}

/* How steep they are there: a line of wind breaks the part of it that it has got to. */
float steepAt(vec2 at) {
  return uRipple.x + ${RUFFLES.toFixed(4)} * gustAt(at);
}
/* And what is left of a star in that part of it. */
float unbroken(vec2 at) {
  return 1.0 - smoothstep(0.010, 0.032, ${RUFFLES.toFixed(4)} * gustAt(at));
}

vec2 waterLean(vec2 at, float foot) {
  vec2 q = waterFrame(at);
  float level = max(0.0, log2(max(foot, 1e-4) * 5.0 * uFine));
  float whole = floor(level);
  vec2 lean = mix(rippleAt(q * uFine, exp2(whole)), rippleAt(q * uFine, exp2(whole + 1.0)), level - whole);
  lean *= steepAt(at) / (1.0 + level * 0.22);
  /* Rain: a ring in every hand's breadth, one after another. */
  if (uRipple.w > 0.0 && foot < 0.5) {
    vec2 cell = floor(q * 2.4);
    float chance = skyHash(cell);
    float age = fract(uRipple.z * 0.8 + chance * 9.0);
    vec2 from = q * 2.4 - cell - 0.32 - 0.36 * vec2(fract(chance * 57.0), fract(chance * 91.0));
    float out1 = length(from);
    float ring = (1.0 - smoothstep(0.0, 0.09, abs(out1 - age * 0.32))) * (1.0 - age) * step(chance, uRipple.w);
    lean += from / max(out1, 1e-3) * ring * 0.3 * (1.0 - smoothstep(0.2, 0.5, foot));
  }
  /* Out of the bank's frame and back into the world's. */
  return vec2(-uShore.y, uShore.x) * lean.x + uShore.xy * lean.y;
}

bool overWater(vec2 at) {
  if (uBasin.z > 0.0) return length(at - uBasin.xy) < uBasin.z;
  float past = waterFrame(at).y;
  return past > 0.0 && (uShore.w <= 0.0 || past < uShore.w);
}

/*
 * Something lying on the water, brought clear of it. The water's corners are
 * snapped to whole pixels like everything else's, and seen along itself a
 * pixel of water is metres. Nearer the eye on the same line is the same place
 * on the screen.
 */
vec3 clearOfIt(vec3 at) {
  vec3 off = at - cameraPosition;
  return cameraPosition + off * (1.0 - min(0.3, 0.007 * length(off) / max(cameraPosition.y - uSurface, 0.3)));
}

/* Water looked at along itself is all mirror, and from straight above it is nearly none. */
float waterMirror(float straight) {
  return 0.04 + 0.96 * pow(1.0 - clamp(straight, 0.0, 1.0), 5.0);
}

/*
 * How much of a star there is in it. More than there really would be: up here
 * that is what eyes are for. And nearly all of it in a hole in the rock, which
 * is only ever leant over, and which is there to have stars in.
 */
float starInIt(float straight) {
  return mix(waterMirror(straight), 1.0, uBasin.z > 0.0 ? 0.85 : 0.3);
}
`;

/** The same, for whoever draws something in it that it does not know about. */
export const waterMirror = (straight: number): number => 0.04 + 0.96 * (1 - Math.min(1, Math.max(0, straight))) ** 5;

export interface WaterUniforms {
  /** How quickly the bottom goes out of sight, how much surf, how much white water. */
  uDepths: THREE.IUniform<THREE.Vector3>;
  /** The fire, which stands at the middle of everything: its foot, its height, its width, how bright. */
  uFlame: THREE.IUniform<THREE.Vector4>;
  /** How much of its light on the water there is to see, and how much the bed sends back. */
  uFireOn: THREE.IUniform<THREE.Vector2>;
  /** How much more of the sky is in it than there would be. 0 is how it is. */
  uGlaze: THREE.IUniform<number>;
}

/**
 * How much of a campfire's light on water anybody could see, 0..1.
 *
 * By day there is a great deal of other light on that water. The pool the fire
 * lays was the same strength at noon as at midnight, and in the middle of the
 * day the creek was orange.
 */
export function showsBeside(land: Pick<typeof LAND, 'uLandSun' | 'uLandSunWay' | 'uLandAbove'>): number {
  const daylight = land.uLandSun.value.g * Math.max(0, land.uLandSunWay.value.y) + land.uLandAbove.value.g;
  return 1 / (1 + 14 * daylight);
}

/**
 * The surface. Its geometry needs `aBed`: metres of water over the bed.
 *
 * `ripple` is for water with the weather of its own: what has been left in a
 * hole in the rock does not have the sea's waves on it. And `fine` for water
 * there is so little of that a lake's would not fit on it.
 */
export function createWaterMaterial(settings: RenderSettings, kind: WaterKind, clarity: number, palette: string, ripple?: THREE.IUniform<THREE.Vector4>, fine = 1): THREE.MeshStandardMaterial {
  const material = createPs1Material({
    settings,
    color: bodyOf(kind, palette, new THREE.Color()),
    // Never a hole: what somebody whose eyes are used to the dark still makes out.
    emissive: palette,
    emissiveIntensity: 0.16,
    roughness: 1,
    metalness: 0,
    // Everything that shines off it is worked out below.
    sheen: 0,
    transparent: true,
    flatShading: true,
  });
  const own: WaterUniforms = {
    uDepths: { value: new THREE.Vector3(murkOf(clarity), kind === 'sea' ? 1 : 0, 0) },
    uFlame: { value: new THREE.Vector4(0.1, 1, 0.3, 0) },
    uFireOn: { value: new THREE.Vector2(0, 1) },
    uGlaze: { value: 0 },
  };
  material.userData['water'] = own;

  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, SKY, LAND, WOODS, WATER, GUST, own, ripple ? { uRipple: ripple, uFine: { value: fine } } : {});
    shader.vertexShader = swap(shader.vertexShader, 'void main() {', 'attribute float aBed;\nvarying vec3 vWaterAt;\nvarying float vBed;\nvoid main() {');
    shader.vertexShader = swap(
      shader.vertexShader,
      '#include <project_vertex>',
      `#include <project_vertex>
      vWaterAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vBed = aBed + transformed.y;`,
    );
    shader.fragmentShader = swap(
      shader.fragmentShader,
      'void main() {',
      `varying vec3 vWaterAt;
      varying float vBed;
      uniform vec3 uDepths;
      uniform vec4 uFlame;
      uniform vec2 uFireOn;
      uniform float uGlaze;
      uniform vec4 uLamp;
      uniform vec3 uLampColour;
      ${SKY_GLSL}
      ${LAND_GLSL}
      ${WATER_GLSL}
      ${WOODS_GLSL}
      ${SEEN_IN_IT}
      void main() {`,
    );
    shader.fragmentShader = swap(shader.fragmentShader, PS1_FOG, `${SURFACE}\n${PS1_FOG}`);
  };
  material.customProgramCacheKey = () => 'ps1-water';
  return material;
}

/** What is in the water, from this point of it, going that way. Ready for the screen. */
const SEEN_IN_IT = /* glsl */ `
vec3 inTheWater(vec3 at, vec3 way) {
  vec3 seen = linearToOutputTexel(vec4(skyColour(way), 1.0)).rgb;
  /*
   * The hills are painted as they look from the fire, and this is not the fire.
   * So: how far off is what is that way, and which way is that from there? It
   * is what brings a wall and its reflection together at the waterline.
   */
  float run = max(length(way.xz), 1e-4);
  float ahead = (landAway(way) - dot(at.xz, way.xz) / run) / run;
  vec4 land = landSeen(normalize(at + way * max(ahead, 1.0) - vec3(0.0, ${EYE.toFixed(2)}, 0.0)));
  seen = mix(seen, land.rgb, land.a);

  float reach = 1e6;
  vec4 wood = woodSeen(at, way, reach);
  #ifdef TONE_MAPPING
    wood.rgb = toneMapping(wood.rgb);
  #endif
  seen = mix(seen, linearToOutputTexel(vec4(wood.rgb, 1.0)).rgb, wood.a);

  /* The fire, for anybody who has gone round to the far side to look for it. */
  float past = -dot(at.xz, way.xz) / run;
  if (uFlame.w > 0.0 && past > 0.0 && past < reach) {
    float up = (at.y + way.y / run * past - uFlame.x) / uFlame.y;
    float aside = abs(dot(at.xz, vec2(-way.z, way.x)) / run) / uFlame.z;
    float flame = step(0.0, up) * step(up, 1.0) * (1.0 - smoothstep(0.55, 1.0, aside / max(1.0 - up, 0.05)));
    seen = mix(seen, mix(vec3(1.0, 0.80, 0.36), vec3(1.0, 0.38, 0.09), clamp(up * 1.2 + aside * 0.4, 0.0, 1.0)), flame * uFlame.w);
  }
  /* In thick fog it has that in it, and nothing else. */
  if (uMist.x > 0.0) seen = mix(seen, mistColour(way), uMist.x);
  return seen;
}

/*
 * The sun or the moon, on it. Still water is one mirror, and shows one of it.
 * Any other is a great many, and each that is turned to you both shows you all
 * of it, as bright as it is. So what you get is a road of them, from under the
 * light to your feet, and the rougher the water the longer and the wider.
 */
float glitter(vec3 at, vec3 along, vec2 lean, float steep, vec3 light) {
  if (light.y < 0.0) return 0.0;
  vec3 between = light - along;
  vec2 miss = between.xz / between.y + lean;
  float rough = 0.012 + 0.25 * steep;
  float there = exp(-dot(miss, miss) / (rough * rough));
  if (there < 0.004 || landThere(light)) return 0.0;
  float reach = 1e6;
  return there * min(60.0, 0.03 / (rough * rough)) * (1.0 - woodSeen(at, light, reach).a) * smoothstep(0.0, 0.03, light.y);
}

/*
 * Its road, no brighter than what is at the other end of it, and then as much
 * less as there is cloud in front of that. The other way round, a sun that was
 * all but gone still laid a white one.
 */
vec3 roadOf(vec3 bright, vec3 brightest, vec3 light) {
  if (max(bright.r, bright.g) <= 0.0) return vec3(0.0);
  float clear = 1.0 - skyClouds(light).a;
  return min(bright, min(brightest, vec3(1.0))) * clear * clear;
}
`;

const SURFACE = /* glsl */ `{
  vec3 along = vWaterAt - cameraPosition;
  float off = length(along);
  along /= off;
  float foot = max(length(dFdx(vWaterAt.xz)), length(dFdy(vWaterAt.xz)));
  vec2 lean = waterLean(vWaterAt.xz, foot);
  float steep = steepAt(vWaterAt.xz);
  vec3 up = normalize(vec3(-lean.x, 1.0, -lean.y));
  vec3 way = reflect(along, up);
  /* What would have gone on down is the back of a wavelet, and the one in front of it is what you see. */
  way = normalize(vec3(way.x, abs(way.y) + 0.0015, way.z));
  /* A rough surface is never seen quite edge on. */
  float straight = max(dot(-along, up), steep * 0.3 + ${FACES.toFixed(3)} * gustAt(vWaterAt.xz));
  float mirror = max(waterMirror(straight), uGlaze * (1.0 - straight) * (1.0 - straight));

  vec2 q = waterFrame(vWaterAt.xz);
  float deep = max(0.0, vBed);
  float body = 1.0 - exp(-deep * uDepths.x * (1.0 + 0.8 / max(straight, 0.3)));

  vec3 seen = inTheWater(vWaterAt, way);
  float thick = mirror + (1.0 - mirror) * body;
  vec3 water = (mirror * seen + (1.0 - mirror) * body * gl_FragColor.rgb) / max(thick, 1e-3);

  /*
   * The fire on it, which is not a picture of the fire: with both of you on the
   * same bank there is no such picture to see. It is light falling on the water
   * and on the bed under it. It comes in almost flat, so it finds only the
   * faces of the ripples that are turned to it, and that is why firelight on
   * water is a lot of separate bright lines. The other part is the glint, off
   * the few of them that are turned to you as well.
   */
  if (uFireOn.x > 0.0) {
    vec3 fire = vec3(0.0, uFlame.x + uFlame.y * 0.45, 0.0) - vWaterAt;
    float range = length(fire);
    fire /= range;
    float lit = clamp(0.42 - dot(lean, fire.xz) / (steep * 2.2 + 0.004), 0.0, 1.0);
    float pool = lit * lit * (1.0 - mirror) * uFireOn.y * smoothstep(0.002, 0.03, steep + 0.004);
    float glint = pow(max(dot(way, fire), 0.0), mix(420.0, 40.0, clamp(steep * 6.0, 0.0, 1.0))) * mirror;
    float level = (pool * 0.62 + glint * 1.6) * uFireOn.x * 36.0 / (36.0 + range * range);
    thick = max(thick, min(1.0, level));
    water += vec3(1.0, 0.50, 0.17) * level / max(thick, 0.12);
  }

  /* And a lamp a long way off, which is a mark on still water and a road on any other. */
  if (uLamp.w > 0.0) {
    float glint = pow(max(dot(way, uLamp.xyz), 0.0), mix(6000.0, 700.0, clamp(steep * 9.0, 0.0, 1.0))) * mirror * uLamp.w;
    thick = max(thick, min(1.0, glint));
    water += uLampColour * glint / max(thick, 0.12);
  }

  /* The sun and the moon. */
  vec3 disc = linearToOutputTexel(vec4(uSunDisc, 1.0)).rgb;
  vec3 bright = roadOf(mirror * disc * glitter(vWaterAt, along, lean, steep, uSunWay), disc, uSunWay)
    + roadOf(mirror * vec3(0.86, 0.91, 1.0) * uMoonLight * (0.5 - 0.5 * dot(uSunWay, uMoonWay)) * 0.5 * glitter(vWaterAt, along, lean, steep, uMoonWay), vec3(1.0), uMoonWay);
  float brightest = min(1.0, max(bright.r, bright.g));
  if (brightest > 0.0) {
    thick = max(thick, brightest);
    water += bright / max(thick, 0.12);
  }

  /* White water: in a creek where it goes over stones, and on a beach where it comes in. */
  float t = uRipple.z;
  float white = 0.0;
  if (uDepths.z > 0.0) {
    float torn = waterNoise(vec2(q.x * 0.9 + uRipple.y * t, q.y * 3.4)).x * 0.62
      + waterNoise(vec2(q.x * 3.1 + uRipple.y * t * 2.6, q.y * 8.0 + 9.0)).x * 0.38;
    white = smoothstep(0.66, 0.78, torn) * uDepths.z;
  }
  if (uDepths.y > 0.0) {
    float wander = waterNoise(vec2(q.x * 0.09, t * 0.04)).x * 5.0 + waterNoise(vec2(q.x * 0.6, t * 0.11 + 5.0)).x * 0.9;
    float torn = waterNoise(vec2(q.x * 1.7, q.y * 2.6 + t * 0.5)).x;
    float crest = smoothstep(0.80, 0.98, sin(q.y * 0.72 + t * 0.62 + wander));
    white = crest * smoothstep(17.0, 6.0, q.y) * smoothstep(0.3, 0.62, torn + 0.25 * crest);
    /* And the last of it, running up and drawing back. */
    white = max(white, 0.85 * smoothstep(0.075, 0.03, vBed - 0.035 * sin(t * 0.5 + wander)) * smoothstep(0.25, 0.5, torn));
  }
  if (white > 0.0) {
    vec3 froth = vec3(0.24) * (uLandSun * max(0.0, uLandSunWay.y) + uLandMoon * max(0.0, uLandMoonWay.y) + uLandFill + uLandAbove);
    #ifdef TONE_MAPPING
      froth = toneMapping(froth);
    #endif
    water = mix(water, max(linearToOutputTexel(vec4(froth, 1.0)).rgb, water + 0.05), white);
    thick = mix(thick, 1.0, white);
  }
  gl_FragColor = vec4(water, thick);
}`;

/**
 * Stars, in the water.
 *
 * The same points, moved to where on the surface you would see each of them:
 * down at the angle it stands up at. Hidden by the bank and by whatever stands
 * on it, because that is where they are drawn; hidden by whatever is between
 * the water and the star, because this looks.
 */
export function drownPoints(material: THREE.PointsMaterial): THREE.PointsMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SKY, LAND, WOODS, WATER, GUST);
    shader.vertexShader = swap(
      shader.vertexShader,
      'void main() {',
      `${SKY_GLSL}\n${LAND_THERE_GLSL}\n${LAND_LIGHT_GLSL}\n${WATER_GLSL}\n${WOODS_GLSL}\nvoid main() {`,
    );
    shader.vertexShader = swap(
      shader.vertexShader,
      '#include <project_vertex>',
      `vec3 star = normalize((modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition);
      float drop = cameraPosition.y - uSurface;
      float slant = drop / max(star.y, 1e-3);
      vec3 inIt = cameraPosition + vec3(star.x, -star.y, star.z) * slant;
      vec2 lean = waterLean(inIt.xz, slant * slant * 0.004 / max(drop, 0.2));
      inIt.xz += lean * min(slant, 30.0) * 1.6;
      inIt.y = uSurface;
      vec4 mvPosition = viewMatrix * vec4(clearOfIt(inIt), 1.0);
      gl_Position = projectionMatrix * mvPosition;
      vColor.rgb *= starInIt(star.y) * unbroken(inIt.xz);
      float reach = 1e6;
      if (star.y < 0.02 || slant > 160.0 || !overWater(inIt.xz) || landThere(star) || woodSeen(inIt, star, reach).a > 0.5)
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
    );
  };
  material.customProgramCacheKey = () => 'stars-in-water';
  return material;
}

/**
 * And the Milky Way, which is a wash and not a point. Its corners go to where
 * on the surface you would see each of them, and a flat thing seen in a flat
 * mirror is still flat, so what is between them comes out right. What hides it
 * is asked at every pixel, because it is too big to be either there or not. A
 * meteor is the same, with two corners.
 */
export function drownWash<Of extends THREE.MeshBasicMaterial | THREE.LineBasicMaterial>(material: Of): Of {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SKY, LAND, WOODS, WATER, GUST);
    shader.vertexShader = swap(shader.vertexShader, 'void main() {', `${SKY_GLSL}\n${WATER_GLSL}\nvarying vec3 vOnIt;\nvoid main() {`);
    shader.vertexShader = swap(
      shader.vertexShader,
      '#include <project_vertex>',
      `vec3 star = normalize((modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition);
      star.y = max(star.y, 0.012);
      vOnIt = clearOfIt(cameraPosition + vec3(star.x, -star.y, star.z) * (cameraPosition.y - uSurface) / star.y);
      vec4 mvPosition = viewMatrix * vec4(vOnIt, 1.0);
      gl_Position = projectionMatrix * mvPosition;`,
    );
    shader.fragmentShader = swap(
      shader.fragmentShader,
      'void main() {',
      `varying vec3 vOnIt;\n${SKY_GLSL}\n${LAND_THERE_GLSL}\n${LAND_LIGHT_GLSL}\n${WATER_GLSL}\n${WOODS_GLSL}\nvoid main() {`,
    );
    shader.fragmentShader = swap(
      shader.fragmentShader,
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 star = normalize(vOnIt - cameraPosition);
      vec3 inIt = cameraPosition + star * (uSurface - cameraPosition.y) / min(star.y, -1e-3);
      star.y = -star.y;
      float reach = 1e6;
      if (!overWater(inIt.xz) || landThere(star) || woodSeen(inIt, star, reach).a > 0.5) discard;
      diffuseColor.rgb *= starInIt(star.y) * unbroken(inIt.xz);`,
    );
  };
  material.customProgramCacheKey = () => 'milky-way-in-water';
  return material;
}

/** Sets the surface for this frame, out of the simulation's own water. */
export function stirWater(water: WaterState, rain: number, still: boolean): void {
  const { shore, spec } = water;
  WATER.uShore.value.set(Math.cos(shore.bearing), Math.sin(shore.bearing), shore.distanceM, spec.widthM < 8 ? spec.widthM : 0);
  WATER.uSurface.value = shore.surfaceY;
  WATER.uRipple.value.set(
    steepness(water),
    water.currentMs * (still ? 0.15 : 1),
    still ? 0 : steppedSeconds(water.elapsed),
    Math.min(1, rain * 1.3),
  );
  WATER.uBasin.value.z = 0;
}

/** The middle of the top of it, in the world, and how far that goes. */
export interface Basin {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radiusM: number;
}

/**
 * The same, at a campsite with no lake. What is lying in a hole in the rock has
 * the sky in it as much as a lake does, and lies stiller, down out of the wind.
 */
export function stirBasin(basin: Basin | null, { windSpeed, rain, seconds }: { windSpeed: number; rain: number; seconds: number }): void {
  WATER.uShore.value.set(1, 0, 1e3, 0);
  WATER.uSurface.value = basin?.y ?? 0;
  WATER.uBasin.value.set(basin?.x ?? 0, basin?.z ?? 0, basin?.radiusM ?? 0);
  WATER.uRipple.value.set(0.0035 + 0.0045 * Math.max(0, windSpeed - 2), 0, steppedSeconds(seconds), Math.min(1, rain * 1.3));
}

/** How near a basin somebody has to be for there to be anything to see in it. */
const LOOK_IN_M = 9;

/** 0..1: how well the water here holds a star. What breaks them up is the wind. */
export function holdsStars(water: Pick<WaterState, 'chop' | 'currentMs'> | null, from: { readonly x: number; readonly z: number }): number {
  const { x, y, z } = WATER.uBasin.value;
  if (!water && !(z > 0 && Math.hypot(from.x - x, from.z - y) < LOOK_IN_M)) return 0;
  return 1 - THREE.MathUtils.smoothstep(water ? steepness(water) : WATER.uRipple.value.x, 0.02, 0.055);
}

/** How steep the ripples are: flat on a still night, and never past what a pond can do. */
export function steepness(water: Pick<WaterState, 'chop' | 'currentMs'>): number {
  return 0.0035 + 0.2 * water.chop + 0.02 * Math.min(1, Math.abs(water.currentMs));
}

/** Twelve pictures a second, which is how often anything this machine animated was drawn. */
const steppedSeconds = (seconds: number): number => Math.floor(seconds * 12) / 12;

/** Replaces one piece of a shader, or says that it was not there to replace. */
function swap(source: string, find: string, put: string): string {
  if (!source.includes(find)) throw new Error(`water: nothing to patch at "${find.slice(0, 40)}"`);
  return source.replace(find, () => put);
}
