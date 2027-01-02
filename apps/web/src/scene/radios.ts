/**
 * Where the radios are.
 *
 * Theirs is on the log when they come. After that it is wherever they have put
 * it down, or else it is with them, on its strap. And at one campsite there is
 * another, that somebody left on. It stands where it gets one station well, and
 * all that there is to do to it is to switch it off, and on again.
 */

import * as THREE from 'three';
import { vec3, type Interactable, type PlayerState, type RadioState, type RitualState, type Vec3 } from '@somemore/sim';
import { frameOf, type StandingLandmark } from './landmarks.js';

/** What the other one is reached for as. */
export const OTHER_SET = 'other-set';
/** How clear that one station is on it, and how far up it is, 0..1. */
export const LEFT_ON = { clarity: 0.9, volume: 0.5 } as const;

export interface OtherSet {
  /** From a set on its own feet, with its front to +Z, to where this one is. */
  readonly lies: THREE.Matrix4;
  readonly at: Vec3;
}

/** The other one, where it was left: nothing, where there is none. */
export function otherSetOn(standing: readonly StandingLandmark[], { otherSet }: Pick<RitualState, 'otherSet'>): OtherSet | null {
  const on = otherSet && standing.find(({ id }) => id === otherSet.at);
  if (!on?.made.radioLies) return null;
  const lies = frameOf(on).multiply(on.made.radioLies);
  const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(lies);
  return { lies, at: vec3(x, y, z) };
}

/** As far off as nobody can reach. */
const NOWHERE_M = 1e6;
/** How far up the middle of one is, when it is on the ground. */
const MIDDLE_UP_M = 0.07;

/** Theirs is to be reached for wherever it has been put, and nowhere at all while they have it with them. */
export const toReach = (radio: RadioState): Interactable => ({
  id: 'radio',
  reach: 0.95,
  get x() {
    return radio.stands?.x ?? NOWHERE_M;
  },
  get z() {
    return radio.stands?.z ?? NOWHERE_M;
  },
  get up() {
    return radio.stands === radio.home ? undefined : MIDDLE_UP_M;
  },
});

export const otherToReach = ({ at }: OtherSet): Interactable => ({ id: OTHER_SET, x: at.x, z: at.z, reach: 1.3, arc: 1.3, up: 1.05, label: 'the other radio' });

/** Out of the speaker and not out of its feet. */
const SPEAKER_UP_M = 0.08;
/** And in front of whoever has it on its strap. Straight under somebody's ears is in no direction at all. */
const WITH_THEM = { up: 0.95, ahead: 0.2 } as const;

/** Where it is heard from. */
export function heardFrom({ stands }: RadioState, { position: { x, y, z }, facing }: PlayerState): Vec3 {
  return stands ? vec3(stands.x, stands.y + SPEAKER_UP_M, stands.z) : vec3(x + Math.cos(facing) * WITH_THEM.ahead, y + WITH_THEM.up, z + Math.sin(facing) * WITH_THEM.ahead);
}
