/**
 * The camp radio, where it stands.
 *
 * Nothing here is a control. The needle moves because the dial is turned, and
 * the lamp is lit because the set is on. What it looks like is in
 * `render/radioSet.ts`.
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { hashString, type RadioState } from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { nowOf } from '../render/radioDial.js';
import { LAMP_IS, SetPaint, createSetGeometry } from '../render/radioSet.js';

export interface RadioProps {
  radio: RadioState;
  settings: RenderSettings;
  campsiteSeed: string;
  /** What it stands on, under the middle of it. */
  position: readonly [number, number, number];
  /** Radians. Which way its front is. */
  rotationY?: number;
  /** Tapped. Gated by reach in the world, not here. */
  onTouch?: (id: 'radio') => void;
}

export function Radio({ radio, settings, campsiteSeed, position, rotationY = 0, onTouch }: RadioProps): React.ReactElement {
  const geometry = useMemo(createSetGeometry, []);
  const paint = useMemo(() => new SetPaint(hashString(`radio:${campsiteSeed}`)), [campsiteSeed]);
  const material = useMemo(
    () =>
      createPs1Material({
        settings,
        // Something that is worked has to be steady at arm's length.
        tier: 'ps1Plus',
        map: paint.map,
        emissiveMap: paint.glow,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        roughness: 1,
        vertexColors: true,
        holdsSnow: 1,
      }),
    [settings, paint],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => paint.dispose(), [paint]);
  useEffect(
    () => () => {
      releasePs1Material(material);
      material.dispose();
    },
    [material],
  );

  useFrame(() => {
    paint.show(nowOf(radio));
    // One small bulb, and dry cells that have been in there a while.
    const unsteady = settings.reducedMotion ? 0 : settings.flicker * (Math.sin(radio.elapsed * 7.3) + Math.sin(radio.elapsed * 2.1));
    material.emissiveIntensity = radio.on ? LAMP_IS * (0.96 + 0.02 * unsteady) : 0;
  });

  return (
    <mesh
      name="radio"
      geometry={geometry}
      material={material}
      position={position as unknown as THREE.Vector3Tuple}
      rotation={[0, rotationY, 0]}
      castShadow
      receiveShadow
      onClick={(event) => {
        event.stopPropagation();
        onTouch?.('radio');
      }}
    />
  );
}
