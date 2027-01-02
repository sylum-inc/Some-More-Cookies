/**
 * The camp radio, where it stands, and the other one, where somebody left it on.
 *
 * Nothing here is a control. The needle moves because the dial is turned, and
 * the lamp is lit because the set is on. What one looks like is in
 * `render/radioSet.ts`, and where each of them is in `radios.ts`.
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hashString, type RadioState } from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { nowOf, type SetNow } from '../render/radioDial.js';
import { LAMP_IS, SetPaint, createSetGeometry } from '../render/radioSet.js';
import { LEFT_ON, OTHER_SET, type OtherSet } from './radios.js';

/** What there is of one: its body, and everything that is on the front of it now. */
function useSet(settings: RenderSettings, seed: string, outdoors: boolean): { readonly geometry: THREE.BufferGeometry; readonly material: THREE.Material; readonly show: (now: SetNow, elapsed: number) => void } {
  const geometry = useMemo(createSetGeometry, []);
  const paint = useMemo(() => new SetPaint(hashString(seed)), [seed]);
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
        holdsSnow: outdoors ? 1 : 0,
      }),
    [settings, paint, outdoors],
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
  const show = (now: SetNow, elapsed: number): void => {
    paint.show(now);
    // One small bulb, and dry cells that have been in there a while.
    const unsteady = settings.reducedMotion ? 0 : settings.flicker * (Math.sin(elapsed * 7.3) + Math.sin(elapsed * 2.1));
    material.emissiveIntensity = now.on ? LAMP_IS * (0.96 + 0.02 * unsteady) : 0;
  };
  return { geometry, material, show };
}

export interface RadioProps {
  radio: RadioState;
  settings: RenderSettings;
  campsiteSeed: string;
  /** What it stands on, under the middle of it, or null while somebody has it with them. */
  position: readonly [number, number, number] | null;
  /** Radians. Which way its front is. */
  rotationY: number;
  /** Tapped. Gated by reach in the world, not here. */
  onTouch?: (id: 'radio') => void;
}

export function Radio({ radio, settings, campsiteSeed, position, rotationY, onTouch }: RadioProps): React.ReactElement | null {
  const { geometry, material, show } = useSet(settings, `radio:${campsiteSeed}`, true);
  useFrame(() => show(nowOf(radio), radio.elapsed));
  if (!position) return null;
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

export interface OtherRadioProps extends Pick<RadioProps, 'radio' | 'settings' | 'campsiteSeed'> {
  readonly on: boolean;
  readonly station: string;
  readonly stands: OtherSet;
  readonly onTouch: (id: typeof OTHER_SET) => void;
}

export function OtherRadio({ radio, settings, campsiteSeed, on, station, stands, onTouch }: OtherRadioProps): React.ReactElement {
  const { geometry, material, show } = useSet(settings, `other radio:${campsiteSeed}`, false);
  const [position, turned] = useMemo(() => {
    const [at, by] = [new THREE.Vector3(), new THREE.Quaternion()];
    stands.lies.decompose(at, by, new THREE.Vector3());
    return [at, by] as const;
  }, [stands]);
  // It is as good a set as theirs, and there is the same to be had on it.
  const { stations } = radio.profile;
  const { band, dial } = stations.find(({ id }) => id === station)!;
  useFrame(() => show({ on, band, plan: radio.bands[band], stations, dial, ...LEFT_ON }, radio.elapsed + 3));
  return (
    <mesh
      name={OTHER_SET}
      geometry={geometry}
      material={material}
      position={position}
      quaternion={turned}
      receiveShadow
      onClick={(event) => {
        event.stopPropagation();
        onTouch(OTHER_SET);
      }}
    />
  );
}
