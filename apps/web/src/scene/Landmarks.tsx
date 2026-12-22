/**
 * The named things, drawn: what they are made of, the water standing in them,
 * the steam coming off them, the wire between them, and the gate that swings.
 *
 * Where they are and what they are is `landmarks.ts` and
 * `render/landmarkModels.ts`. They are all painted from one sheet, so all of
 * them are one material, and each of them is one draw call.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { landmarkTextures } from '../render/landmarkSheet.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { STEAM, createSteamGeometry, createSteamMaterial } from '../render/steam.js';
import { createWaterMaterial, type WaterUniforms } from '../render/water.js';
import type { Pool } from '../render/landmarkMaker.js';
import type { StandingLandmark } from './landmarks.js';

/** Something this low lies on the ground, and what lies on the ground casts nothing. */
const CASTS_FROM_M = 0.34;

export interface LandmarksProps {
  readonly standing: readonly StandingLandmark[];
  readonly settings: RenderSettings;
  /** The campsite's water by night, which is the colour of the water in a trough here too. */
  readonly water: string;
  /** Metres a second, and which way it is going. */
  readonly wind: { readonly windSpeed: number; readonly windDirection: number };
  /** 0..1: how wet everything is and how much snow is lying, kept up by the campsite. */
  readonly weathered: { readonly wet: number; readonly snow: number };
  readonly onVisit?: ((id: string) => void) | undefined;
}

/** A sheet of water the size of what is holding it. */
function poolGeometry({ wide, deep }: Pool): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(wide * 2, deep * 2).rotateX(-Math.PI / 2);
  geometry.setAttribute('aBed', new THREE.Float32BufferAttribute(new Float32Array(4).fill(0.42), 1));
  return geometry;
}

interface Drawn {
  readonly one: StandingLandmark;
  readonly geometry: THREE.BufferGeometry;
  readonly casts: boolean;
  readonly wires: THREE.BufferGeometry | null;
  readonly pools: readonly { readonly geometry: THREE.BufferGeometry; readonly at: readonly [number, number, number] }[];
  readonly steam: THREE.BufferGeometry | null;
  readonly gate: THREE.BufferGeometry | null;
}

function draw(one: StandingLandmark): Drawn {
  const { made } = one;
  const geometry = made.standing();
  const position = geometry.getAttribute('position');
  let tall = 0;
  for (let i = 0; i < position.count; i++) tall = Math.max(tall, position.getY(i) - made.spot.ground(position.getX(i), position.getZ(i)));
  return {
    one,
    geometry,
    casts: tall > CASTS_FROM_M,
    wires: made.wires.length > 0 ? new THREE.BufferGeometry().setFromPoints(made.wires.map((at) => new THREE.Vector3(...at))) : null,
    pools: made.pools.map((pool) => ({ geometry: poolGeometry(pool), at: pool.at })),
    steam: made.steam.length > 0 ? createSteamGeometry(made.steam) : null,
    gate: made.swings?.made.standing() ?? null,
  };
}

const SNOW = new THREE.Color(1.5, 1.56, 1.66);

export function Landmarks({ standing, settings, water, wind, weathered, onVisit }: LandmarksProps): React.ReactElement {
  const drawn = useMemo(() => standing.map(draw), [standing]);
  useEffect(
    () => () => {
      for (const { geometry, wires, pools, steam, gate } of drawn) {
        for (const each of [geometry, wires, steam, gate, ...pools.map((pool) => pool.geometry)]) each?.dispose();
      }
    },
    [drawn],
  );

  const material = useMemo(() => {
    const { map, glow } = landmarkTextures();
    return createPs1Material({ settings, map, emissiveMap: glow, emissive: 0xffffff, roughness: 1, vertexColors: true });
  }, [settings]);
  const poolMaterial = useMemo(() => createWaterMaterial(settings, 'tarn', 0.72, water), [settings, water]);
  // Nothing shows through it. It is drawn the way the fishing line is, and the two are got ready once.
  const wireMaterial = useMemo(() => new THREE.LineBasicMaterial({ color: 0x8a8f90, transparent: true, fog: false, toneMapped: false }), []);
  const steamMaterial = useMemo(() => createSteamMaterial(), []);
  useEffect(
    () => () => {
      for (const own of [material, poolMaterial]) releasePs1Material(own);
      for (const own of [material, poolMaterial, wireMaterial, steamMaterial]) own.dispose();
    },
    [material, poolMaterial, wireMaterial, steamMaterial],
  );

  const gateRef = useRef<THREE.Group>(null);
  useFrame(({ clock, scene }) => {
    const { wet: damp, snow: lying } = weathered;
    // Darker and shinier in the rain, and paler under snow, by as much as the rocks are.
    material.color.setScalar(1 - 0.34 * damp).lerp(SNOW, lying * 0.4);
    material.roughness = 1 - damp * 0.55;
    const { uFireOn, uFlame } = poolMaterial.userData['water'] as WaterUniforms;
    uFlame.value.w = 0;
    uFireOn.value.set(0, 1);

    const time = settings.reducedMotion ? 0 : clock.elapsedTime;
    const air = scene.fog?.color;
    if (air) {
      // Neither has a light on it. Each is a little paler than the air behind it, whatever the hour.
      wireMaterial.color.copy(air).multiplyScalar(0.62).addScalar(0.02);
      STEAM.uSteamTint.value.copy(air).multiplyScalar(1.5).addScalar(0.035);
    }
    STEAM.uSteamTime.value = time;
    STEAM.uSteamWind.value.set(Math.cos(wind.windDirection) * wind.windSpeed, Math.sin(wind.windDirection) * wind.windSpeed);
    if (gateRef.current) {
      // "Still hung, still swinging": more of it in more wind, and never quite none.
      const push = 0.05 + Math.min(0.34, wind.windSpeed * 0.055);
      gateRef.current.rotation.y = Math.sin(time * 0.9) * push * (0.72 + 0.28 * Math.sin(time * 0.23));
    }
  });

  return (
    <>
      {drawn.map(({ one, geometry, casts, wires, pools, steam, gate }) => (
        <group key={one.id} position={[one.x, one.y, one.z]} rotation={[0, Math.PI / 2 - one.rotation, 0]}>
          <mesh name={one.id} geometry={geometry} material={material} castShadow={casts} receiveShadow {...(onVisit ? touch(() => onVisit(one.id)) : {})} />
          {wires && <lineSegments name={`${one.id}-wire`} geometry={wires} material={wireMaterial} />}
          {pools.map((pool, i) => (
            <mesh key={i} name={`${one.id}-water`} geometry={pool.geometry} material={poolMaterial} position={[...pool.at]} renderOrder={1} />
          ))}
          {steam && <mesh name={`${one.id}-steam`} geometry={steam} material={steamMaterial} frustumCulled={false} renderOrder={3} />}
          {gate && one.made.swings && (
            <group position={[...one.made.swings.at]} rotation={[0, one.made.swings.yaw, 0]}>
              <group ref={gateRef}>
                <mesh name={`${one.id}-hung`} geometry={gate} material={material} castShadow receiveShadow />
              </group>
            </group>
          )}
        </group>
      ))}
    </>
  );
}

/** What a thing you can walk up to does when it is tapped, and what the pointer turns into over it. */
export function touch(visit: () => void): {
  onClick: () => void;
  onPointerOver: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut: () => void;
} {
  const cursor = (to: string): void => {
    if (typeof document !== 'undefined') document.body.style.cursor = to;
  };
  return {
    // Not stopped: out of reach this is a tap on a thing across the clearing,
    // which means walk me over there, and the movement layer has to get it.
    onClick: visit,
    onPointerOver: (event) => {
      event.stopPropagation();
      cursor('pointer');
    },
    onPointerOut: () => cursor('auto'),
  };
}
