/**
 * The fireflies, the midges over the vents and the flies along the water.
 *
 * Told apart from the animals because nobody meets one. See `clouds.ts`.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { Rng, clamp01, hashString, illumination, sinceBegan, type RitualState, type Vec3, type WildlifeCountry } from '@somemore/sim';
import { pointSize, type RenderSettings } from '../render/ps1.js';
import { WATER } from '../render/water.js';
import { Cloud, ROUND_IT_M, midgesScattered } from './clouds.js';

export interface SwarmsProps {
  ritual: RitualState;
  settings: RenderSettings;
  country: WildlifeCountry;
  /** The most of anything small that there may be. */
  most: number;
}

export function Swarms({ ritual, settings, country, most }: SwarmsProps): React.ReactElement {
  const root = useRef<THREE.Group>(null);
  const clouds = useMemo(() => new Map<string, Cloud>(), []);
  useEffect(
    () => () => {
      for (const cloud of clouds.values()) cloud.dispose();
      clouds.clear();
    },
    [clouds, ritual, country, most],
  );

  useFrame(({ camera, clock }, delta) => {
    if (!root.current) return;
    const { daylight } = ritual.stargazing.sky.sun;
    const { torch, fire } = ritual;
    const look = {
      eye: camera.position,
      seconds: clock.elapsedTime,
      dt: Math.min(delta, 0.1),
      dark: 1 - daylight,
      ripple: WATER.uRipple.value.x * 2.4,
      daylight,
      lightAt: (at: Vec3) => (clamp01(fire.flame) * 5) / (3 + at.x ** 2 + at.z ** 2) + illumination(torch, camera.position, at) * 1.2,
      still: settings.reducedMotion,
      flicker: settings.flicker,
      scattered: midgesScattered(sinceBegan(ritual.discovery, 'ab_the_ground_breathes')),
    };
    for (const swarm of ritual.wildlife.swarms) {
      let cloud = clouds.get(swarm.speciesId);
      if (!cloud && swarm.about.length > 0) {
        cloud = new Cloud(swarm, country, most, new Rng(hashString(swarm.speciesId)));
        clouds.set(swarm.speciesId, cloud);
        root.current.add(...[cloud.points, cloud.halo].flatMap((each) => each ?? []));
      }
      if (!cloud) continue;
      cloud.follow(look);
      cloud.points.material.size = pointSize(cloud.acrossM, camera);
      if (cloud.halo) cloud.halo.material.size = pointSize(ROUND_IT_M, camera);
    }
  });

  return <group ref={root} name="swarms" />;
}
