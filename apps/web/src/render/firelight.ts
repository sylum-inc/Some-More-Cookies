/**
 * The campfire's lamp, for everybody who has to know what it is giving.
 *
 * `scene/Fire.tsx` works it out once a frame and three does the lighting. This
 * is the same lamp written down, for a shader that has to take some of it away
 * again.
 */

import * as THREE from 'three';
import { smoothstep } from '@somemore/sim';

export const FIRELIGHT = {
  /** Its colour, times how strong it is. */
  uFireLamp: { value: new THREE.Color(0, 0, 0) } as THREE.IUniform<THREE.Color>,
  uFireAt: { value: new THREE.Vector3(0, 0.6, 0) } as THREE.IUniform<THREE.Vector3>,
  /** How steeply it falls off, and where the last of it is, metres. */
  uFireFalls: { value: 1.35 } as THREE.IUniform<number>,
  uFireEnds: { value: 70 } as THREE.IUniform<number>,
};

/** Further off than this nobody can see the shadows round the fire, metres. */
const SHADOWS_SEEN_M = 40;
/**
 * Whether they are worth drawing again. What throws them is all within twenty
 * metres of it, and from out along the line at Copperline, which is the only
 * way to get so far from one, they were half of all that there was to draw.
 */
export const shadowsSeenFrom = ({ x, z }: { readonly x: number; readonly z: number }): boolean => Math.hypot(x, z) < SHADOWS_SEEN_M;

/**
 * How much there is to see of the ones the fire throws, against this much
 * daylight, 0..1. At noon there is no telling whether there are any, and they
 * are a third of what a campsite costs on the only setting that has them.
 */
export const shadowsAgainst = (daylight: number): number => 1 - smoothstep(0.5, 0.85, daylight);

export interface FireReach {
  readonly much: number;
  readonly falls: number;
  readonly endsM: number;
  /** How much further up it comes from, metres. More of it lies on level ground from there. */
  readonly upM: number;
}

/**
 * How far it reaches, for somebody who is looking at it and for somebody who
 * has their back to it.
 *
 * Nobody sees by a fire while they are looking into one: the clearing ends four
 * or five metres out. Turn round, and after a moment it goes forty feet.
 */
export const LOOKING_IN: FireReach = { much: 1, falls: 1.35, endsM: 70, upM: 0 };
export const LOOKING_OUT: FireReach = { much: 1.5, falls: 0.3, endsM: 27, upM: 0.3 };

/** As far on the way from the one to the other as their eyes are. */
export function reachOf(outward: number): FireReach {
  const between = (from: number, to: number): number => from + (to - from) * outward;
  return {
    much: between(LOOKING_IN.much, LOOKING_OUT.much),
    falls: between(LOOKING_IN.falls, LOOKING_OUT.falls),
    endsM: between(LOOKING_IN.endsM, LOOKING_OUT.endsM),
    upM: between(LOOKING_IN.upM, LOOKING_OUT.upM),
  };
}

/** What of the lamp comes to level ground, `from` it: three's own sum, written out. */
export const FIRELIGHT_GLSL = /* glsl */ `
uniform vec3 uFireLamp;
uniform vec3 uFireAt;
uniform float uFireFalls;
uniform float uFireEnds;

vec3 fireOnLevel(vec3 from) {
  float far = max(length(from), 0.05);
  float ends = clamp(1.0 - pow(far / uFireEnds, 4.0), 0.0, 1.0);
  return uFireLamp * max(0.0, -from.y / far) * pow(far, -uFireFalls) * ends * ends;
}
`;
