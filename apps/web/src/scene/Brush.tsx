/**
 * Draws what `undergrowth.ts` planted.
 *
 * One material and one painted tile for everything low at a campsite, and two
 * shapes a kind, so four kinds of plant are eight draw calls however many
 * thousand of them there are. Only what is in front of the camera is sent; see
 * `render/inView.ts`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BRUSH_VARIANTS, createBrushGeometries } from '../render/brush.js';
import { createFloraMaterial, getBrushTile, type FloraUniforms } from '../render/floraMaterial.js';
import { buildField, type InView } from '../render/inView.js';
import { releasePs1Material, setSheen, type RenderSettings } from '../render/ps1.js';
import { foliageNow, foliageTones, ownShade, type WoodWeather } from './Trees.js';
import type { Plant, Planting } from './undergrowth.js';

/**
 * How much brighter than the wood the same green is at your feet.
 *
 * A treeline is seen through thirty metres of night. This is a metre from the
 * player's knee, and at the wood's own value it is a black cut-out at the one
 * distance it is supposed to catch the fire.
 */
const NEARER = 1.35;
/** How far a plant leans out of its own space in wind, metres. */
const BRUSH_SWAY_M = 0.4;

const UP = new THREE.Vector3(0, 1, 0);

export interface BrushScene {
  readonly element: React.ReactElement;
  /** Called once a frame. `x` and `z` are where the player's feet are. */
  readonly update: (weather: WoodWeather, x: number, z: number) => void;
}

export function useBrush(
  plantings: readonly Planting[],
  { seed, settings, foliage, shared, inView, reach }: {
    seed: number;
    settings: RenderSettings;
    foliage: string;
    /** The wood's own uniforms: it is the same wind. */
    shared: FloraUniforms;
    inView: InView;
    /** Metres from the eye that plants are drawn to. */
    reach: number;
  },
): BrushScene {
  const layers = useMemo(() => {
    const growing = plantings.filter((planting) => planting.plants.length > 0);
    if (growing.length === 0) return null;
    const material = createFloraMaterial({
      tile: getBrushTile(growing.map((planting) => planting.kind), seed),
      settings,
      shared,
      thin: [0.45, 0.85],
      field: true,
      reach,
      // White ground with dark stems standing out of it is a snowed-in field.
      // White ground with white grass on it is a bank of fog.
      snowHold: 0.45,
    });
    // Mats lie on the ground and stems come out of it: where the two are the
    // same distance away, the plant is the one that shows.
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -2;
    const shapes = growing.flatMap((planting, row) => {
      const geometries = createBrushGeometries(planting.kind, row, seed);
      return Array.from({ length: BRUSH_VARIANTS }, (_, variant) => ({
        key: `${planting.kitId}-${variant}`,
        geometry: geometries[variant] as THREE.BufferGeometry,
        plants: planting.plants.filter((plant) => plant.variant === variant),
      })).filter((shape) => shape.plants.length > 0);
    });
    return { material, shapes };
  }, [plantings, seed, settings, shared, reach]);

  useEffect(
    () => () => {
      if (!layers) return;
      for (const shape of layers.shapes) shape.geometry.dispose();
      releasePs1Material(layers.material);
      layers.material.dispose();
    },
    [layers],
  );

  const tones = useMemo(() => foliageTones(foliage), [foliage]);

  const update = useMemo(
    () => (weather: WoodWeather, x: number, z: number): void => {
      shared.uWalker.value.set(x, z);
      if (!layers) return;
      foliageNow(tones, weather, layers.material.color).multiplyScalar(NEARER);
      const gain = layers.material.userData['uBarkGain'] as THREE.IUniform<number> | undefined;
      if (gain) gain.value = 1 - weather.wet * 0.25;
      setSheen(layers.material, 0.25 + weather.wet * 0.55);
    },
    [layers, tones, shared],
  );

  const element = (
    <group name="undergrowth">
      {layers?.shapes.map((shape) => (
        <BrushMesh key={`${shape.key}-${shape.geometry.uuid}`} name={shape.key} geometry={shape.geometry} material={layers.material} plants={shape.plants} inView={inView} reach={reach} />
      ))}
    </group>
  );

  return { element, update };
}

function BrushMesh({ name, geometry, material, plants, inView, reach }: {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  plants: readonly Plant[];
  inView: InView;
  reach: number;
}): React.ReactElement {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return undefined;
    const up = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const field = buildField(geometry, plants, BRUSH_SWAY_M, (plant, place, shade) => {
      up.set(plant.leanX, Math.sqrt(Math.max(0, 1 - plant.leanX ** 2 - plant.leanZ ** 2)), plant.leanZ);
      place.position.set(plant.x, plant.y, plant.z);
      place.quaternion.setFromUnitVectors(UP, up).multiply(turn.setFromAxisAngle(UP, plant.rotation));
      place.scale.setScalar(plant.scale);
      ownShade(plant.tone, 0.4, shade);
    });
    return inView.add(mesh, field, reach);
  }, [plants, geometry, material, inView, reach]);

  return <instancedMesh ref={ref} name={`brush-${name}`} args={[geometry, material, plants.length]} receiveShadow />;
}
