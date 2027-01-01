/**
 * A storm that builds a long way off and goes by to the north of everybody.
 *
 * "A full supercell builds on the horizon over about forty minutes, lit from
 * the inside, and passes north without a single drop reaching the coulee." It
 * was told, to somebody who had sat still for a minute under an empty sky.
 *
 * Here is where it has got to. What it looks like is the sky's to say, and the
 * wind that comes out of it goes by the same numbers, so that the grass goes
 * over away from what they are looking at.
 */

import { angleDelta, clamp, smoothstep, wrapAngle } from './math.js';
import type { PlacedLandmark } from './landmarks.js';
import { farLightning, type WeatherState } from './weather.js';

/** North, as everything here has it. */
const NORTH = -Math.PI / 2;

/** How long there is of it, seconds: forty minutes, as this sky goes. */
export const STORM_S = 235;
/** It is as tall as it ever gets this far into it, seconds, and from then on it is going away. */
const GROWN_S = 140;
const GOES_S = 176;
/** How far along the horizon it gets, radians: thirty kilometres an hour, forty kilometres off. Any further, and the best of it is behind the one tree there is. */
const GOES_BY = 0.5;

export interface FarStorm {
  /** Which way the middle of it is, and which way along the horizon it is going, 1 or -1. */
  readonly way: number;
  readonly going: 1 | -1;
  /** 0..1: how much of it there is, how high it has got, and how far what it runs out into at the top has spread. */
  readonly there: number;
  readonly tall: number;
  readonly spread: number;
  /** And how big all of that looks, which is how near it is: 1 at its nearest. */
  readonly near: number;
}

/** Which way a far storm is: behind what the campsite says it is behind, or else over the water. */
export function stormWay({ weather, landmarks, water }: {
  readonly weather: Pick<WeatherState, 'profile'>;
  readonly landmarks: readonly Pick<PlacedLandmark, 'id' | 'x' | 'z'>[];
  readonly water: { readonly shore: { readonly bearing: number } } | null;
}): number {
  const front = landmarks.find(({ id }) => id === weather.profile.lightningBehind);
  if (front) return Math.atan2(front.z, front.x);
  return water ? water.shore.bearing : NORTH;
}

/** One that began behind there so many seconds ago. */
export function farStorm(from: number, seconds: number): FarStorm {
  const round = angleDelta(from, NORTH);
  const going = round < 0 ? -1 : 1;
  const gone = clamp(seconds / STORM_S, 0, 1);
  return {
    way: wrapAngle(from + going * Math.min(GOES_BY, Math.abs(round)) * gone),
    going,
    there: smoothstep(0, 26, seconds) * (1 - smoothstep(STORM_S - 16, STORM_S, seconds)),
    // Nobody sees it grow. They look up, and there is more of it.
    tall: smoothstep(-20, GROWN_S, seconds),
    spread: smoothstep(64, GROWN_S + 30, seconds),
    near: (0.62 + 0.38 * smoothstep(0, GROWN_S, seconds)) * (1 - 0.66 * smoothstep(GOES_S, STORM_S, seconds)),
  };
}

/** How often one that is as near as that lights up, seconds, and how late in its turn it can. */
const LIT_EVERY_S = 2.9;
const LIT_LATE_S = 1;

/** Where in it there is light, just now, and how much. As many as three in a second, and never more. */
export const insideTheStorm = (seconds: number): { bright: number; where: number; up: number } => farLightning(seconds, LIT_EVERY_S, LIT_LATE_S);
