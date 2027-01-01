/**
 * Where tonight's aurora, far storm or moonbow is, and how much of it there is.
 *
 * Asked by the sky, which draws it, and by a camera, which wants to know
 * whether it got it.
 */

import { TAU, farLightning, hashToUnit, lerp, type RitualState } from '@somemore/sim';
import { SKY, skyDirection } from '../render/sky.js';
import { LIGHTS } from '../render/skyLights.js';

const NORTH = -TAU / 4;

/** A curtain: which way its foot is, how far off, in its own heights, and how bright. */
export interface Curtain {
  readonly way: number;
  readonly farM: number;
  readonly bright: number;
}

/**
 * The aurora, as this campsite has it.
 *
 * Low along the north, for most of them. Where it comes high up it is strong
 * enough to be on more than one side of you, and the other side is over the
 * water: "the lake doubles it" is what Loonwater is for.
 */
export function curtains({ weather, water }: RitualState): Curtain[] {
  const { auroraHigh: high = 0.3 } = weather.profile;
  const bright = lerp(0.45, 1, high);
  const north = { way: NORTH, farM: lerp(6.4, 2.5, high), bright };
  if (high <= 0.5 || !water) return [north];
  return [north, { way: water.shore.bearing, farM: 5.4, bright: bright * 0.95 }];
}

/** Which way the far storm is: behind what the campsite says it is behind, or else over the water. */
export function stormWay({ weather, landmarks, water }: RitualState): number {
  const front = landmarks.find(({ id }) => id === weather.profile.lightningBehind);
  if (front) return Math.atan2(front.z, front.x);
  return water ? water.shore.bearing : NORTH;
}

/** Puts it in the sky, for this frame. */
export function showTheSky(ritual: RitualState, { seconds, still, flicker }: { seconds: number; still: boolean; flicker: number }): void {
  const { weather } = ritual;
  const show = weather.skyShow;

  const [first, second] = weather.skyEvent === 'aurora' && show > 0 ? curtains(ritual) : [];
  for (const [hung, curtain] of [[LIGHTS.uCurtain, first], [LIGHTS.uCurtainToo, second]] as const) {
    if (curtain) hung.value.set(Math.cos(curtain.way), Math.sin(curtain.way), curtain.farM, curtain.bright * show);
    else hung.value.w = 0;
  }

  if (weather.skyEvent === 'heat-lightning' && show > 0) {
    const way = stormWay(ritual);
    const { bright, where } = farLightning(weather.elapsed);
    // Or the same cloud glowing and fading, for somebody who has asked for no flashes.
    const swell = 0.3 + 0.18 * Math.sin(seconds * 0.6);
    const flashes = still ? 0 : flicker;
    LIGHTS.uFarStorm.value.set(
      Math.cos(way),
      Math.sin(way),
      show * lerp(swell, bright, flashes),
      lerp(0.5 * Math.sin(seconds * 0.11), where, flashes),
    );
  } else LIGHTS.uFarStorm.value.z = 0;

  LIGHTS.uBow.value = weather.skyEvent === 'moonbow' ? show * 0.17 : 0;
  // The high cloud of this evening, and not of the last one. How much there is of it is the weather's.
  SKY.uWisps.value.y = 50 * hashToUnit(ritual.seed, ritual.options.visitIndex ?? 1);
}

/** Some of the places it is, as directions, for a camera to have in its picture or not. */
export function whereItIs(ritual: RitualState): (readonly [number, number, number])[] {
  const level = (way: number, up: number): readonly [number, number, number] => [Math.cos(way) * Math.cos(up), Math.sin(up), Math.sin(way) * Math.cos(up)];
  const { moon } = ritual.stargazing.sky;
  switch (ritual.weather.skyEvent) {
    case 'aurora':
      return curtains(ritual).flatMap(({ way, farM }) => [-0.6, -0.3, 0, 0.3, 0.6].map((off) => level(way + off, Math.atan((1.4 * Math.cos(off)) / farM))));
    case 'heat-lightning':
      return [-0.25, 0, 0.25].map((off) => level(stormWay(ritual) + off, 0.07));
    case 'moonbow': {
      // Up over the point opposite the moon, and down either side of it.
      const [x, , z] = skyDirection(moon.azimuth, 0);
      const across = Math.atan2(-z, -x);
      const wide = (42 / 360) * TAU;
      return [
        level(across, wide - moon.altitude),
        ...[-1, 1].map((side) => level(across + side * wide * 0.8, Math.max(0.05, wide * 0.6 - moon.altitude))),
      ];
    }
    default:
      return [];
  }
}
