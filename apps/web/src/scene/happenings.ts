/**
 * Where what takes place is, as whoever draws it last had it.
 *
 * A light comes on near the top of the far butte. The rules know how long it
 * has been on and not where it is, and they have to know whether anybody has
 * seen it, because it is not told to somebody who has not. What draws it knows
 * where it is. So it says so in here, in every picture, for each of the things
 * that could happen, and World asks which of them are in the picture.
 *
 * Which way, and not where: all of these are further off than anybody can go.
 */

import * as THREE from 'three';
import { relativeBearing, type PlayerState } from '@somemore/sim';

interface Place {
  /** Which way it is from the eye, one long. */
  readonly way: THREE.Vector3;
  /** There is none of it to see: too much air, or daylight, or a hill. */
  hidden: boolean;
  /** How near the middle of the picture it has to be for anybody to notice it, radians. */
  within: number;
}

const places = new Map<string, Place>();

/** It is over there, and nobody could see it if it is hidden. */
export function isOverThere(secretId: string, way: THREE.Vector3, hidden: boolean, within = Math.PI): void {
  let place = places.get(secretId);
  if (!place) places.set(secretId, (place = { way: new THREE.Vector3(), hidden, within }));
  place.way.copy(way);
  place.hidden = hidden;
  place.within = within;
}

/** There is nobody to draw it any more. */
export const isNowhere = (secretId: string): void => void places.delete(secretId);

/** Which way somebody has to turn for it, as anybody would say that, if there is any of it to see. */
export function turnFor(secretId: string, player: PlayerState): string | null {
  const place = places.get(secretId);
  if (!place || place.hidden) return null;
  const { x, z } = player.position;
  return relativeBearing(player, x + place.way.x * 1000, z + place.way.z * 1000);
}

/** Somebody can be told to look over there, and it is not in front of them already. */
export const isWorthTurningFor = (secretId: string, player: PlayerState): boolean => ![null, 'straight ahead'].includes(turnFor(secretId, player));

/** What is at the very edge of a picture has not been seen. */
const IN_THE_PICTURE = 0.92;
/** A lens like this one is somebody looking hard at something, degrees. */
const GLASSES = 30;
const AT = new THREE.Vector3();
const AHEAD = new THREE.Vector3();

/** Which of them somebody has in front of them, in `out`. What `isBehind` something that is really there is not. */
export function seenBy(camera: THREE.PerspectiveCamera, isBehind: (way: THREE.Vector3) => boolean, out: string[]): string[] {
  out.length = 0;
  if (places.size === 0) return out;
  camera.getWorldDirection(AHEAD);
  for (const [secretId, { way, hidden, within }] of places) {
    if (hidden || way.dot(AHEAD) <= Math.cos(camera.fov < GLASSES ? Math.PI / 2 : Math.min(within, Math.PI / 2))) continue;
    AT.copy(way).multiplyScalar(50).add(camera.position).project(camera);
    if (Math.abs(AT.x) < IN_THE_PICTURE && Math.abs(AT.y) < IN_THE_PICTURE && !isBehind(way)) out.push(secretId);
  }
  return out;
}

/** As near to where a torch is pointing as this and it is on it, radians. */
const AIMED_AT = 0.16;

/** Which of them a torch that points that way is on, in `out`. */
export function litBy({ yaw, pitch }: { readonly yaw: number; readonly pitch: number }, out: string[]): string[] {
  out.length = 0;
  AHEAD.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
  for (const [secretId, { way, hidden }] of places) if (!hidden && way.dot(AHEAD) > Math.cos(AIMED_AT)) out.push(secretId);
  return out;
}

/** Whether a trunk is between an eye and something a long way off in that direction. */
export function isBehindATrunk(
  trunks: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
  eye: { readonly x: number; readonly z: number },
  way: { readonly x: number; readonly z: number },
): boolean {
  const long = Math.hypot(way.x, way.z) || 1;
  return trunks.some(({ x, z, radius }) => {
    const [dx, dz] = [x - eye.x, z - eye.z];
    return dx * way.x + dz * way.z > 0 && Math.abs(dx * way.z - dz * way.x) / long < radius;
  });
}
