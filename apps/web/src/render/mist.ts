/**
 * Being in a cloud.
 *
 * Distance has always faded to the colour of the sky behind it, and for a foggy
 * evening that only came nearer. Overhead it was as clear as on any other: every
 * cloud had its edges, stars came through, and a tree that ought to have been
 * going out of sight stood up dark against all of that. The fire was a few bright
 * dots in the middle of it and lit none of it.
 *
 * So past a certain thickness this takes over from the sky and from the air, and
 * it is one thing, whichever way somebody looks: what it does not let through,
 * the fire and the torch light up. It goes by. Everything that fades to the air
 * fades to this, and the dome is this, so what has gone has gone.
 *
 * All of it is in the framebuffer's own space, which is the one that distance is
 * mixed in.
 */

import * as THREE from 'three';
import { clamp01, smoothstep } from '@somemore/sim';
import { SUNWARD } from './daylight.js';

export const MIST = {
  /** How much of what is over them is behind it, 0..1, and how far it has gone by, x and z. */
  uMist: { value: new THREE.Vector3(0, 0, 0) },
  /** Its colour on the sun's side and on the other, and which way the sun is. */
  uMistToward: { value: new THREE.Vector3() },
  uMistAway: { value: new THREE.Vector3() },
  uMistSun: { value: new THREE.Vector2(0, 1) },
  /** Which way the sun or the moon is, behind it, and what there is of that in it. */
  uMistOrb: { value: new THREE.Vector3(0, 1, 0) },
  uMistOrbLit: { value: new THREE.Vector3() },
  /** The fire: where it is, and how soon the light of it is lost, per metre. And what it gives. */
  uMistFire: { value: new THREE.Vector4(0, 0.6, 0, 0.25) },
  uMistFireLit: { value: new THREE.Vector3() },
  /** The torch: where, and how much of it there is. And which way, and how much wider it is for each metre that it has gone. */
  uMistBeam: { value: new THREE.Vector4(0, 0, 0, 0) },
  uMistBeamWay: { value: new THREE.Vector4(1, 0, 0, 0.1) },
  uMistBeamLit: { value: new THREE.Vector3() },
  /** From where to where things are going out of sight in it, metres. Three's own fog has the same two, for what has that. */
  uMistReach: { value: new THREE.Vector2(0, 1e4) },
} as const;

/** How thick the weather's own fog has to be before anybody is in it, and when they are in nothing else. */
const IN_IT = { from: 0.45, to: 0.85 } as const;
export const inTheMist = (fog: number): number => smoothstep(IN_IT.from, IN_IT.to, fog);

/**
 * What is in it, in a direction. Written out once for everything that has the
 * sky in it or the air, and some of those have both.
 */
export const MIST_GLSL = /* glsl */ `
#ifndef IN_THE_MIST
#define IN_THE_MIST
/* Further into it than any of its light comes from. */
#define MIST_ENDS 80.0
uniform vec3 uMist;
uniform vec3 uMistToward;
uniform vec3 uMistAway;
uniform vec2 uMistSun;
uniform vec3 uMistOrb;
uniform vec3 uMistOrbLit;
uniform vec4 uMistFire;
uniform vec3 uMistFireLit;
uniform vec4 uMistBeam;
uniform vec4 uMistBeamWay;
uniform vec3 uMistBeamLit;
uniform vec2 uMistReach;

float mistHash(vec2 p) {
  return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
}

float mistNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 g = fract(p);
  vec2 u = g * g * (3.0 - 2.0 * g);
  return mix(mix(mistHash(i), mistHash(i + vec2(1.0, 0.0)), u.x), mix(mistHash(i + vec2(0.0, 1.0)), mistHash(i + vec2(1.0, 1.0)), u.x), u.y);
}

/*
 * It comes in banks, with the wind. How thick it is that way, from -1 to 1:
 * by the direction and not by the place, because what goes by is between them
 * and whatever that is.
 */
float mistBanks(vec3 dir) {
  vec2 p = dir.xz / (0.3 + abs(dir.y)) + uMist.yz;
  return (mistNoise(p) + 0.5 * mistNoise(p * 2.6 + 11.0) - 0.75) * 1.33;
}

vec3 mistColour(vec3 dir) {
  float across = dot(dir.xz, uMistSun) / max(length(dir.xz), 1e-4);
  vec3 lit = mix(uMistAway, uMistToward, smoothstep(${SUNWARD.from.toFixed(3)}, ${SUNWARD.to.toFixed(3)}, across));
  lit += uMistOrbLit * pow(max(dot(dir, uMistOrb), 0.0), 8.0);
  return lit * (1.0 + 0.08 * mistBanks(dir));
}

/*
 * What the fire makes of it, as far as something that far off. There is a sum
 * for that: how much of its light comes by, all along the way there, off every
 * bit of it. So a thing that stands between an eye and the fire is a dark shape
 * in a glow, and what is near has none in front of it. And as much of it as has
 * gone in the fog keeps none of the light behind it from getting here, or what
 * nobody can see would stand there in outline.
 */
vec3 mistFire(vec3 air, vec3 dir, float far, float gone) {
  vec3 from = cameraPosition - uMistFire.xyz;
  float nearest = -dot(dir, from);
  float aside = max(dot(from, from) - nearest * nearest, 0.0);
  float by = sqrt(aside + 2.0);
  /* Softer where something cuts it off, for what comes back off the rest of it. */
  float soft = by * 2.5;
  float passed = (mix(atan((far - nearest) / soft), atan((MIST_ENDS - nearest) / soft), gone) + atan(nearest / by)) / by;
  vec3 lit = 1.0 - exp(-uMistFireLit * passed * exp(-uMistFire.w * (sqrt(aside) + 0.4 * max(nearest, 0.0))));
  /* As light goes together, near enough, and not as numbers on a screen do: it does far more to the dark than to the day. */
  return sqrt(air * air + lit * lit);
}

/*
 * And the torch, which is a cone of it that ends. Nobody has to go looking for
 * it along the line of sight: there is one place where that and the beam pass
 * each other, and all there is to know is how far along the beam that is, how
 * far from the eye, and by how much they miss. Nearer than that there may be
 * something in the way, and then the beam has ended on it already.
 */
vec3 mistBeam(vec3 seen, vec3 dir, float far) {
  vec3 way = uMistBeamWay.xyz;
  vec3 from = uMistBeam.xyz - cameraPosition;
  float begins = dot(from, way);
  vec3 aside = from - way * begins;
  float apart = max(length(aside), 1e-3);
  aside /= apart;
  float there = apart / max(dot(dir, aside), 1e-3);
  float along = there * dot(dir, way) - begins;
  if (along < 0.0) return seen;
  float wide = 0.022 + uMistBeamWay.w * along;
  float miss = there * abs(dot(dir, cross(way, aside)));
  miss /= wide;
  float lit = uMistBeamWay.w * there / wide * exp(-along * 0.36 - 2.0 * miss * miss)
    * smoothstep(0.0, 0.04, along) * (1.0 - smoothstep(far * 0.9, far * 1.05, there));
  vec3 beam = 1.0 - exp(-uMistBeamLit * uMistBeam.w * lit);
  return sqrt(seen * seen + beam * beam);
}
#endif
`;

/** How much of something that far off there still is, 0..1, for what is drawn without any air in front of it. */
export const seenThroughIt = (awayM: number): number => {
  const { x: from, y: to } = MIST.uMistReach.value;
  return 1 - clamp01(MIST.uMist.value.x) * smoothstep(from, to, awayM);
};

const SCRATCH = { r: 0, g: 0, b: 0 };
const asSeen = (colour: THREE.Color, out: THREE.Vector3, by = 1): void => {
  colour.getRGB(SCRATCH, THREE.SRGBColorSpace);
  out.set(SCRATCH.r, SCRATCH.g, SCRATCH.b).multiplyScalar(by);
};

/** This frame's. */
export function settleMist(now: {
  /** How much of it there is. */
  readonly much: number;
  readonly toward: THREE.Color;
  readonly away: THREE.Color;
  readonly sun: { readonly x: number; readonly z: number };
  readonly orb: THREE.Vector3;
  readonly orbColour: THREE.Color;
  /** How much paler it is right in front of that, 0..1. */
  readonly orbMuch: number;
  readonly nearM: number;
  readonly farM: number;
  /** The wind in it, m/s, which way that is going, and how long it has been since the last one of these. */
  readonly wind: number;
  readonly windWay: number;
  readonly dt: number;
}): void {
  const { uMist, uMistToward, uMistAway, uMistSun, uMistOrb, uMistOrbLit, uMistReach } = MIST;
  const by = now.wind * GOES_BY * now.dt;
  uMist.value.set(now.much, uMist.value.y - Math.cos(now.windWay) * by, uMist.value.z - Math.sin(now.windWay) * by);
  asSeen(now.toward, uMistToward.value);
  asSeen(now.away, uMistAway.value);
  const level = Math.hypot(now.sun.x, now.sun.z);
  if (level > 1e-4) uMistSun.value.set(now.sun.x / level, now.sun.z / level);
  uMistOrb.value.copy(now.orb);
  asSeen(now.orbColour, uMistOrbLit.value, now.orbMuch);
  uMistReach.value.set(now.nearM, now.farM);
}

/** How much of one of its banks goes past in a second for each metre a second of wind. */
const GOES_BY = 0.05;

/** What the fire gives to it: from there, in that colour, and how much. */
export function fireInTheMist(at: THREE.Vector3, colour: THREE.Color, much: number): void {
  MIST.uMistFire.value.set(at.x, at.y, at.z, LOST_PER_M);
  asSeen(colour, MIST.uMistFireLit.value, much);
}
/** How soon the light of the fire is lost in it. Past ten metres it is a glow and not a fire. */
const LOST_PER_M = 0.12;

/** How much of a beam's width is bright enough to be seen from beside it. */
const CORE = 0.4;

/** And the torch: out of the glass of it, that way, opening that wide. `much` is 0 where there is none. */
export function beamInTheMist(at: THREE.Vector3 | null, way: { readonly x: number; readonly y: number; readonly z: number }, opens: number, colour: THREE.Color, much: number): void {
  const { uMistBeam, uMistBeamWay, uMistBeamLit } = MIST;
  if (!at || much <= 0) {
    uMistBeam.value.w = 0;
    return;
  }
  uMistBeam.value.set(at.x, at.y, at.z, MIST.uMist.value.x);
  uMistBeamWay.value.set(way.x, way.y, way.z, CORE * Math.tan(opens));
  asSeen(colour, uMistBeamLit.value, much);
}

/** Adds how far off it is to a material of three's own, whatever has been added to that already, and has `gone` (0..1, by then) do something with it. */
function farOff<M extends THREE.Material>(material: M, name: string, closer: number, does: string): M {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uMist: MIST.uMist, uMistReach: MIST.uMistReach });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFromEye;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFromEye = mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uMist;\nuniform vec2 uMistReach;\nvarying vec3 vFromEye;')
      .replace('#include <fog_fragment>', `float gone = uMist.x * smoothstep(uMistReach.x, uMistReach.y * ${closer.toFixed(2)}, length(vFromEye));\n${does}`);
  };
  material.customProgramCacheKey = () => name;
  return material;
}

/**
 * For a soft shadow, which is multiplied into what it lies on. That cannot fade
 * to the colour of the air as other things do, and while it did not fade at all
 * there were dark places hanging in the fog with nothing over them. White is no
 * shadow. Gone a little before what it lies on is, so that there is never more
 * of it than of that.
 */
export const shadeInTheMist = <M extends THREE.Material>(material: M): M => farOff(material, 'shade-in-the-mist', 0.7, 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), gone);');

/** For what has a colour of its own and no air in front of it, such as a wire, the line on a rod, or a light on the water: there is less of it. `name` is what the program it makes goes by. */
export const fadesInTheMist = <M extends THREE.Material>(material: M, name = 'fades-in-the-mist'): M => farOff(material, name, 1, 'gl_FragColor.a *= 1.0 - gone;');
