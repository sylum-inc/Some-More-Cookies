/**
 * Looking at the sky is looking at the sky.
 *
 * The stargazing model reads an azimuth and an altitude, and the only thing
 * that supplies them is the player's own head: facing, pitch, and the tip that
 * lying back adds. `World.tsx` writes that aim on every step, so nothing else
 * can steer it — a hook that wrote an aim straight into the model was
 * overwritten by the next frame, and whether a constellation was ever
 * recognised came down to where the body happened to be looking and what the
 * real clock said. Both directions of the conversion live here so the frame
 * loop and anything that turns the head cannot disagree about what "up" is.
 */

import { LOCOMOTION, type RitualState } from '@somemore/sim';

/** How far lying back tips the head up, radians. About fifty degrees. */
export const RECLINE_LIFT = 0.9;

export function reclineLift(ritual: RitualState): number {
  return ritual.stargazing.posture === 'reclined' ? RECLINE_LIFT : 0;
}

/**
 * The player's facing as a sky azimuth.
 *
 * The inverse of `skyDirection` in `render/sky.ts`, which is where the
 * convention is written down: azimuth runs from the south toward the west,
 * south is +Z and west is -X, and a yaw of 0 looks along +X.
 */
export function skyAzimuth(facing: number): number {
  return Math.atan2(-Math.cos(facing), Math.sin(facing));
}

/** The facing that puts a sky azimuth straight ahead. */
export function facingForSkyAzimuth(azimuth: number): number {
  return Math.atan2(Math.cos(azimuth), -Math.sin(azimuth));
}

/**
 * The pitch that puts a sky altitude in view, given how far the head is
 * already tipped by lying back. Clamped to what a neck can do: aiming at the
 * zenith standing up gets as close as standing up can, which is the model's
 * own rule about craning.
 */
export function pitchForSkyAltitude(altitude: number, lift: number): number {
  return Math.min(LOCOMOTION.maxPitch, Math.max(LOCOMOTION.minPitch, altitude - lift));
}
