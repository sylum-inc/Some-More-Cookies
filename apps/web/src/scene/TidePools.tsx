/**
 * The three pools at Longlight, on a night when the sea is off them.
 *
 * What is in them is `tidepools.ts` in the simulation, what it looks like is
 * `render/tidepools.ts`, and the rock they are in is a landmark like any other.
 * This is the three of them where they are, with the water in them, and what a
 * press on that water does: from beside one it gets them down to it, and from
 * down there it is the end of a finger, for as long as it is held.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Rng, SHELF, mixSeeds, putFingerIn, type RitualState } from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { PoolSheet, PoolView, makePools, poolSurface } from '../render/tidepools.js';
import { createWaterMaterial, type WaterUniforms } from '../render/water.js';
import { nearestIn, poolId, seenInPool } from './pools.js';

/** Nearer than this and there is something to see in them besides the sky. */
const LIFE_SHOWS_M = 7;

export interface TidePoolsProps {
  ritual: RitualState;
  settings: RenderSettings;
  /** The campsite's water by night, which is what these were left by. */
  water: string;
  seed: number;
  /** One of them has been pressed by somebody who is not down beside it. */
  onTouch: (id: string) => void;
  /** Whether there is a hand to put in. */
  canTouch: () => boolean;
  /** What is holding a finger in that is not a finger. It goes where they are looking. */
  dippingRef?: React.RefObject<number | 'key' | null>;
  /** Written here, so that a finger moved about in the water does not turn their head. */
  grabbedRef?: React.RefObject<string | null>;
}

export function TidePools({ ritual, settings, water, seed, onTouch, canTouch, dippingRef, grabbedRef }: TidePoolsProps): React.ReactElement | null {
  const { tidepools } = ritual;
  const pools = tidepools?.pools ?? [];

  const { sheet, views, surfaces } = useMemo(() => {
    const makings = makePools();
    return {
      sheet: new PoolSheet(),
      views: pools.map((pool, i) => new PoolView(pool, makings, new Rng(mixSeeds(seed, 0x9001 + i)))),
      surfaces: pools.map(({ radiusM }) => poolSurface(radiusM)),
    };
  }, [pools, seed]);
  useEffect(
    () => () => {
      sheet.texture.dispose();
      for (const view of views) view.dispose();
      for (const surface of surfaces) surface.dispose();
    },
    [sheet, views, surfaces],
  );

  const material = useMemo(() => createPs1Material({ settings, map: sheet.texture, roughness: 1, vertexColors: true }), [settings, sheet]);
  /** The sea is thirty metres long and these are one across: they have their own ripples, and nearly none. */
  const ripple = useMemo(() => ({ value: new THREE.Vector4(0.02, 0, 0, 0) }), []);
  const top = useMemo(() => {
    const made = createWaterMaterial(settings, 'tarn', 0.94, water, ripple);
    // Seen from this near and this far above, there would be no sky in it, and nothing to say that it was there.
    (made.userData['water'] as WaterUniforms).uGlaze.value = 0.62;
    return made;
  }, [settings, water, ripple]);
  useEffect(
    () => () => {
      for (const own of [material, top]) {
        releasePs1Material(own);
        own.dispose();
      }
    },
    [material, top],
  );

  /** The finger that is in one of them, and whether it is a key that has it there. */
  const finger = useRef<number | null>(null);
  const byKey = useRef(false);
  const ahead = useMemo(() => new THREE.Vector3(), []);
  /** To whatever is seen along this line, if that is in the pool they are down beside. */
  const reachIn = (from: THREE.Vector3, along: THREE.Vector3, aimed = true): boolean => {
    const pool = pools[tidepools?.over ?? -1];
    if (!pool || !canTouch()) return false;
    const at = seenInPool(pool, from, along);
    if (aimed && !at) return false;
    return putFingerIn(tidepools!, aimed ? at : nearestIn(pool, at));
  };
  const takeOut = (): void => {
    if (finger.current === null) return;
    finger.current = null;
    if (grabbedRef) grabbedRef.current = null;
    if (tidepools) putFingerIn(tidepools, null);
  };
  useEffect(() => takeOut, []);
  const handlers = (i: number): Partial<Record<`on${string}`, (event: ThreeEvent<PointerEvent>) => void>> => ({
    onPointerDown: (event) => {
      if (tidepools?.over !== i || finger.current !== null) return;
      event.stopPropagation();
      if (!reachIn(event.ray.origin, event.ray.direction)) return;
      finger.current = event.pointerId;
      if (grabbedRef) grabbedRef.current = poolId(i);
      try {
        (event.target as Element | null)?.setPointerCapture(event.pointerId);
      } catch {
        /* Older Safari. It still follows while it is over the water. */
      }
    },
    onPointerMove: (event) => {
      if (finger.current !== event.pointerId) return;
      event.stopPropagation();
      // Let go of somewhere this never heard about.
      if (event.buttons === 0 && event.pointerType === 'mouse') takeOut();
      else reachIn(event.ray.origin, event.ray.direction);
    },
    onPointerUp: (event) => {
      if (finger.current !== event.pointerId) return;
      event.stopPropagation();
      takeOut();
    },
    onLostPointerCapture: takeOut,
    onClick: (event) => {
      event.stopPropagation();
      if (tidepools?.over !== i) onTouch(poolId(i));
    },
    onPointerOver: () => {
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      document.body.style.cursor = 'auto';
    },
  });

  useFrame(({ camera, clock }) => {
    if (tidepools && finger.current === null) {
      if ((dippingRef?.current ?? null) !== null) {
        byKey.current = true;
        reachIn(camera.position, camera.getWorldDirection(ahead), false);
      } else if (byKey.current) {
        byKey.current = false;
        putFingerIn(tidepools, null);
      }
    }
    const { weather } = ritual;
    const seconds = settings.reducedMotion ? 0 : clock.elapsedTime;
    ripple.value.set(0.03 + 0.012 * Math.max(0, weather.windSpeed - 1), 0, Math.floor(seconds * 12) / 12, Math.min(1, weather.precipitation * 1.3));
    const { uFireOn, uFlame } = top.userData['water'] as WaterUniforms;
    uFlame.value.w = 0;
    uFireOn.value.set(0, 1);
    const near = views.map(({ pool }) => Math.hypot(pool.x - camera.position.x, pool.z - camera.position.z) < LIFE_SHOWS_M);
    if (near.includes(true)) sheet.play(seconds, 1 - 0.8 * weather.cloudCover);
    views.forEach((view, i) => view.stir(seconds, near[i]!));
  });

  if (!tidepools || pools.length === 0) return null;
  return (
    <>
      {views.map((view, i) => (
        <group key={i} position={[view.pool.x, 0, view.pool.z]} rotation={[0, Math.PI / 2 - tidepools.rotation, 0]}>
          <mesh name={`tide-pool-${i}`} geometry={view.geometry} material={material} receiveShadow />
          <mesh name={`tide-pool-${i}-water`} geometry={surfaces[i]!} material={top} position={[0, SHELF.waterM, 0]} renderOrder={1} {...handlers(i)} />
        </group>
      ))}
    </>
  );
}
