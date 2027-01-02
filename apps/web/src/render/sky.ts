/**
 * The sky, as one function with several readers.
 *
 * The dome draws it, the water mirrors it and the far hills stand in its air,
 * so what the sky looks like in a direction is written once here and shared,
 * uniforms and all. `daylight.ts` decides the colours for an hour; this decides
 * where in the sky each of them goes.
 */

import * as THREE from 'three';
import { DOME_ALOFT, DOME_BAND, SUNWARD } from './daylight.js';
import { MOON_GLSL } from './moon.js';
import { MIST, MIST_GLSL } from './mist.js';
import { DEFAULT_RENDER_SETTINGS, QUANTISE_GLSL, followDither, type RenderSettings } from './ps1.js';
import { LIGHTS, SKY_LIGHTS_GLSL } from './skyLights.js';

/**
 * The direction of something in the sky, as a unit vector in the scene.
 *
 * East is +X, up is +Y and south is +Z: a map laid flat with north at the far
 * edge. The simulation measures azimuth from the south, increasing westward.
 *
 * Everything that puts something in the sky goes through here. It used to be
 * written out in five places, all with the same sign wrong, and the whole sky
 * was a mirror image: the sun crossed it backwards and Orion had his red
 * shoulder on the wrong side.
 */
export function skyDirection(azimuth: number, altitude: number): [number, number, number] {
  const level = Math.cos(altitude);
  return [-Math.sin(azimuth) * level, Math.sin(altitude), Math.cos(azimuth) * level];
}

/**
 * Keeps something as far away as the sky, by drawing it round whichever eye is
 * looking. Set it as an object's `onBeforeRender`.
 *
 * The dome and the stars were fixed to the middle of the campsite, so walking
 * thirty metres moved the Plough. Done here rather than in a frame loop because
 * this runs for every picture, a photograph included, with the camera that is
 * taking it.
 */
export function aroundTheEye(
  this: THREE.Object3D,
  _renderer: THREE.WebGLRenderer,
  _scene: THREE.Scene,
  camera: THREE.Camera,
): void {
  const mine = this.matrixWorld.elements;
  const eye = camera.matrixWorld.elements;
  mine[12] = eye[12] + this.position.x;
  mine[13] = eye[13] + this.position.y;
  mine[14] = eye[14] + this.position.z;
}

const colour = (hex: number): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color(hex) });
const way = (x: number, y: number, z: number): THREE.IUniform<THREE.Vector3> => ({ value: new THREE.Vector3(x, y, z) });

/**
 * The sky, now. One of them, shared by everything that draws or mirrors it, and
 * written once a frame by `Campsite.tsx`.
 */
export const SKY = {
  /** The strip along the horizon, and the air above it, on the sun's side. */
  uHorizon: colour(0x0c1119),
  uHaze: colour(0x0b1016),
  /** The same two with your back to the sun. */
  uHorizonAway: colour(0x0c1119),
  uHazeAway: colour(0x0b1016),
  uZenith: colour(0x070a0f),
  /** Light scattered round the sun. Added, and already scaled by how much. */
  uGlow: colour(0x000000),
  /** Unit vector to the sun, below the horizon included. */
  uSunWay: way(0, -1, 0),
  /** The sun's own disc: its colour, scaled by how much of it gets through. */
  uSunDisc: colour(0x000000),
  /** Where the moon is, and which way up it is hanging. */
  uMoonWay: way(0, -1, 0),
  uMoonRight: way(1, 0, 0),
  uMoonUp: way(0, 0, 1),
  uMoonLight: { value: 0 } as THREE.IUniform<number>,
  /** The cloud deck's shaded side and its lit one. */
  uCloud: colour(0x4a4f58),
  uCloudLit: colour(0x4a4f58),
  /** Whatever is lighting it: the sun, or by night the moon. */
  uLitFrom: way(0, 1, 0),
  /** 0..1 cover, and a clock for it to drift on. */
  uCover: { value: 0 } as THREE.IUniform<number>,
  /** The same for the cloud that is a long way above it: how much, and which stretch of it is over them. And what is lighting that. */
  uWisps: { value: new THREE.Vector2(0, 0) },
  uWispsLit: colour(0x4a4f58),
  uSkyTime: { value: 0 } as THREE.IUniform<number>,
  /** Full-frame lightning, 0..1. Zero whenever motion is reduced. */
  uFlash: { value: 0 } as THREE.IUniform<number>,
  ...LIGHTS,
  ...MIST,
};

/**
 * Hangs the moon where it is and the right way up.
 *
 * `pole` is the direction of the north celestial pole, which is the moon's own
 * up, near enough: it leans over as it rises and again as it sets.
 */
export function hangMoon(toward: readonly [number, number, number], pole: THREE.Vector3): void {
  const moon = SKY.uMoonWay.value.set(toward[0], toward[1], toward[2]);
  const right = SKY.uMoonRight.value.crossVectors(moon, pole).normalize();
  SKY.uMoonUp.value.crossVectors(right, moon);
}

/** How big the sun's disc is drawn, radians across half of it. */
const SUN_APPARENT_RADIUS = 0.029;

const f = (value: number): string => value.toFixed(3);

/**
 * What the sky is in a direction, in linear light.
 *
 * `skyGradient` is the air alone and `skyColour` has the sun, the moon and the
 * clouds in it. Both take a unit vector and neither cares who is asking.
 */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uHorizonAway;
uniform vec3 uHazeAway;
uniform vec3 uZenith;
uniform vec3 uGlow;
uniform vec3 uSunWay;
uniform vec3 uSunDisc;
uniform vec3 uCloud;
uniform vec3 uCloudLit;
uniform vec3 uLitFrom;
uniform float uCover;
uniform vec2 uWisps;
uniform vec3 uWispsLit;
uniform float uSkyTime;
uniform float uFlash;
${MIST_GLSL}
${MOON_GLSL}
/* 1 facing that way, 0 with your back to it. The same curve the fog uses. */
float skyToward(vec3 dir, vec3 way) {
  float across = dot(dir.xz, way.xz) / max(length(dir.xz) * length(way.xz), 1e-4);
  return smoothstep(${f(SUNWARD.from)}, ${f(SUNWARD.to)}, across);
}

/*
 * Two ramps going up and one going round.
 *
 * The strip along the horizon is narrow on purpose: a sunset is a red strip
 * under a violet sky, and ramped over twenty-five degrees it was a red dome.
 * Above it the air runs up to the zenith, starting at the top of the treeline.
 * Both edges come from daylight.ts, which derives the fog from them too.
 *
 * And round: one colour looking at the sun, another looking away. Without it
 * there was a dawn in this sky and no east.
 */
vec3 skyGradient(vec3 dir) {
  float h = clamp(dir.y, 0.0, 1.0);
  float band = smoothstep(${f(DOME_BAND.from)}, ${f(DOME_BAND.to)}, h);
  float aloft = smoothstep(${f(DOME_ALOFT.from)}, ${f(DOME_ALOFT.to)}, h);
  float sunward = skyToward(dir, uSunWay);
  vec3 low = mix(uHorizonAway, uHorizon, sunward);
  vec3 air = mix(uHazeAway, uHaze, sunward);
  vec3 sky = mix(low, mix(air, uZenith, aloft), band);
  /*
   * The glow: a wide lobe lying along the horizon where the sun is or is
   * about to be, and a round one about the sun itself. The wide one belongs
   * to a low sun and goes as it climbs.
   */
  float across = dot(dir.xz, uSunWay.xz) / max(length(dir.xz) * length(uSunWay.xz), 1e-4);
  float lying = pow(max(across, 0.0), 5.0) * exp(-h * 8.0) * (1.0 - smoothstep(0.1, 0.4, uSunWay.y));
  float round = pow(max(dot(dir, normalize(vec3(uSunWay.x, max(uSunWay.y, -0.03), uSunWay.z))), 0.0), 60.0);
  return sky + uGlow * (0.8 * lying + 0.5 * round);
}

float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 g = fract(p);
  vec2 u = g * g * (3.0 - 2.0 * g);
  return mix(
    mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
    mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float skyThickness(vec2 p) {
  return skyNoise(p * 0.55) * 0.55 + skyNoise(p * 1.3) * 0.28 + skyNoise(p * 2.9) * 0.17;
}

/*
 * A cloud deck: noise on a plane overhead, seen in perspective, so the cells
 * crowd together toward the horizon as real cloud does. Cover opens and closes
 * the gaps rather than fading the deck, which is the difference between broken
 * cloud and a lid.
 *
 * Each cloud has a bright side and a dark one. Thickness is sampled again a
 * step toward the light: where it falls away in that direction, the light gets
 * in.
 */
vec4 skyClouds(vec3 dir) {
  if (dir.y < 0.02 || uCover <= 0.0) return vec4(0.0);
  vec2 p = dir.xz / dir.y;
  p += vec2(uSkyTime * 0.004, uSkyTime * 0.0015);
  float thick = skyThickness(p);
  float edge = mix(0.86, 0.12, uCover);
  float there = smoothstep(edge, edge + 0.34, thick) * smoothstep(0.02, 0.30, dir.y);
  if (there <= 0.0) return vec4(0.0);
  vec2 lightward = normalize(uLitFrom.xz + vec2(1e-4));
  float open = clamp(0.5 + (thick - skyThickness(p + lightward * 0.4)) * 2.4, 0.0, 1.0);
  return vec4(mix(uCloud, uCloudLit, open * (0.3 + 0.7 * skyToward(dir, uLitFrom))), there);
}

/*
 * Mares' tails: ice, five miles over the rest of it and combed out by the wind
 * up there. They all lie one way, so they run together toward two ends of the
 * sky, and each of them bends a little. Thin enough for a star to come through.
 *
 * On a shell and not on a plane, or most of them would be in the last degree.
 */
float skyWisps(vec3 dir) {
  if (dir.y < 0.0 || uWisps.x <= 0.0) return 0.0;
  vec2 p = dir.xz / (dir.y + 0.16);
  vec2 q = vec2(0.8 * p.x + 0.6 * p.y + uWisps.y + uSkyTime * 0.002, 0.8 * p.y - 0.6 * p.x);
  q.y += 0.45 * skyNoise(q * vec2(0.55, 0.9));
  float bank = 0.65 * skyNoise(q * vec2(0.5, 1.1) + 7.0) + 0.35 * skyNoise(q * vec2(1.3, 3.1) + 5.0);
  // Low down the finest of them are finer than a line of the picture, and only make it paler there.
  float fine = mix(0.5, skyNoise(q * vec2(1.9, 27.0)), smoothstep(0.06, 0.26, dir.y));
  float hair = 0.45 * skyNoise(q * vec2(0.7, 6.0)) + 0.3 * skyNoise(q * vec2(1.1, 13.0)) + 0.25 * fine;
  return uWisps.x * smoothstep(0.34, 0.64, bank) * smoothstep(0.32, 0.80, hair) * smoothstep(0.0, 0.08, dir.y);
}

/*
 * The sun and the moon, which are behind the cloud and in front of the stars.
 * The sun has a glare round it. Without one, at noon, it is another moon.
 */
vec3 skyDiscs(vec3 dir) {
  float near = max(dot(dir, uSunWay), 0.0);
  float sun = 0.5 * pow(near, 700.0) + smoothstep(${Math.cos(SUN_APPARENT_RADIUS * 1.06).toFixed(6)}, ${Math.cos(SUN_APPARENT_RADIUS * 0.94).toFixed(6)}, near);
  return uSunDisc * sun + skyMoon(dir);
}

${SKY_LIGHTS_GLSL}
/*
 * Lightning, as the sky rather than as a filter: for two frames it is the
 * brightest thing there is and every tree in front of it is a cut-out. The
 * ground stays as legible as it was, which a white flash over the whole screen
 * would not leave it.
 */
vec3 skyBehind(vec3 dir, vec3 discs) {
  vec4 deck = skyClouds(dir);
  vec3 far = skyGradient(dir) + discs + skyCurtain(dir, uCurtain, 0.0) + skyCurtain(dir, uCurtainToo, 2.7) + skyFarStorm(dir);
  far = skyStorm(dir, far);
  far = mix(far, uWispsLit * (0.6 + 0.4 * skyToward(dir, uLitFrom)), 0.7 * skyWisps(dir));
  return mix(mix(far, deck.rgb, deck.a) + skyBow(dir), vec3(0.86, 0.90, 1.0), uFlash);
}

vec3 skyColour(vec3 dir) {
  return skyBehind(dir, skyDiscs(dir));
}
`;

/**
 * The dome.
 *
 * It neither writes depth nor tests it: it is drawn first and everything else
 * paints over it, so its radius only has to fit inside the far plane.
 *
 * `colorspace_fragment` is not optional. A `ShaderMaterial` that writes its own
 * colour gets no conversion unless it asks, and this one went out as linear
 * light in an sRGB buffer, at half the value asked for, through two rounds of
 * art direction tuned against it.
 */
export function createDomeMaterial(settings: RenderSettings = DEFAULT_RENDER_SETTINGS): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...SKY },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${QUANTISE_GLSL}
      ${SKY_GLSL}
      varying vec3 vDirection;
      void main() {
        vec3 dir = normalize(vDirection);
        gl_FragColor = vec4(uMist.x < 1.0 ? skyColour(dir) : vec3(0.0), 1.0);
        #include <colorspace_fragment>
        /* What is going out of sight in it has to come to this, to the dot. */
        if (uMist.x > 0.0) {
          vec3 mist = mix(gl_FragColor.rgb, mistColour(dir), uMist.x);
          mist = mix(mist, mistFire(mist, dir, MIST_ENDS, 1.0), uMist.x);
          if (uMistBeam.w > 0.0) mist = mistBeam(mist, dir, MIST_ENDS);
          gl_FragColor.rgb = mix(mist, ps1Quantise(mist, gl_FragCoord.xy), uMist.x);
        }
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: false,
  });
  followDither(material, settings);
  return material;
}
