/**
 * How the roast is held: which way the stick lies, where the hand is on it,
 * and how far in the player leans to look.
 *
 * The marshmallow is where the model says it is, on the line from the middle of
 * the fire to whoever is holding it. Everything here follows from that and from
 * the shape of the frame.
 */

import * as THREE from 'three';
import type { Vec3 } from '@somemore/sim';

/** From the middle of the marshmallow to the middle of the grip, in metres. */
export const STICK_REACH = 0.27;

/**
 * Where the eyes go while something is over the coals: how far from the middle
 * of the fire, and how high.
 *
 * The body stops a good metre out, because the fire is hot and is walked round
 * and not into, and from there a marshmallow is thirteen pixels across. Anybody
 * who has done this has their elbows on their knees and their face in it.
 */
export const ROAST_EYE = { out: 0.9, up: 0.47 } as const;
/**
 * What they are looking at: the heart of the fire, a couple of hands above the
 * coals. Lower on a phone held upright, where anything said goes right across
 * the bottom of the picture, and went across the marshmallow.
 */
export const roastLookUp = (aspect: number): number => (aspect < 1 ? 0.08 : 0.22);
export const ROAST_FOV = 44;
/** A phone held upright has no width to spare, so it gets its height back. */
export const ROAST_FOV_PORTRAIT = 50;

/**
 * Which way the stick lies from the marshmallow back to the hand: out from the
 * fire, to the player's right, and up. Not a unit vector.
 *
 * Across the picture from the corner to the middle, as far as there is picture:
 * at the hand's distance an upright phone has seven centimetres either side of
 * the middle, and the arm has to come up from below instead.
 */
export function stickLie(aspect: number): { out: number; right: number; up: number } {
  const right = Math.max(0.14, Math.min(0.5, 0.42 * aspect - 0.06));
  return { out: 0.86, right, up: 0.12 + (0.5 - right) * 0.16 };
}

const AWAY = new THREE.Vector3();
const LEFT = new THREE.Vector3();
const UP = new THREE.Vector3();
const BASIS = new THREE.Matrix4();

/**
 * Lays a group along the stick: its origin at the marshmallow, +Z away from
 * the hand, +Y up and +X to the left of whoever is holding it.
 *
 * `bearing` is which side of the fire they are on.
 */
export function placeStick(
  group: THREE.Object3D,
  marshmallow: Readonly<Vec3>,
  bearing: number,
  lie: { out: number; right: number; up: number },
): void {
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  // Facing the fire from there, right is (sin, -cos).
  AWAY.set(-(cos * lie.out + sin * lie.right), -lie.up, -(sin * lie.out - cos * lie.right)).normalize();
  LEFT.set(0, 1, 0).cross(AWAY).normalize();
  UP.copy(AWAY).cross(LEFT);
  group.position.set(marshmallow.x, marshmallow.y, marshmallow.z);
  group.quaternion.setFromRotationMatrix(BASIS.makeBasis(LEFT, UP, AWAY));
}

/** The same, for a stick in somebody else's hand: it goes from the middle of their fist, wherever that is. Says how far that is. */
export function layStick(group: THREE.Object3D, marshmallow: Readonly<Vec3>, hand: Readonly<Vec3>): number {
  AWAY.set(marshmallow.x - hand.x, marshmallow.y - hand.y, marshmallow.z - hand.z);
  const far = AWAY.length() || 1;
  AWAY.divideScalar(far);
  LEFT.set(0, 1, 0).cross(AWAY).normalize();
  UP.copy(AWAY).cross(LEFT);
  group.position.set(marshmallow.x, marshmallow.y, marshmallow.z);
  group.quaternion.setFromRotationMatrix(BASIS.makeBasis(LEFT, UP, AWAY));
  return far;
}

/** Which side of the fire a marshmallow is being held from. */
export function heldFrom(marshmallow: Readonly<Vec3>): number {
  return Math.atan2(marshmallow.z, marshmallow.x);
}

const SAMPLE = { x: 0, y: 0, z: 0 };

/** Where the eyes are with the head all the way in, for somebody on this side of the fire. */
export function roastEye(bearing: number, out: { x: number; y: number; z: number } = SAMPLE): { x: number; y: number; z: number } {
  out.x = Math.cos(bearing) * ROAST_EYE.out;
  out.y = ROAST_EYE.up;
  out.z = Math.sin(bearing) * ROAST_EYE.out;
  return out;
}
