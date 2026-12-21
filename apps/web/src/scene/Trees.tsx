/**
 * Draws the wood that `wood.ts` planted.
 *
 * One material a species and one instanced mesh a shape, so a hundred and
 * fifty trees are four to six draw calls. Everything that happens to all of
 * them at once -- the wind, the snow, the colour of the air -- is one set of
 * uniforms they share.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clamp01 } from '@somemore/sim';
import { createSpeciesGeometries } from '../render/flora.js';
import { createFloraMaterial, createFloraUniforms, type FloraUniforms } from '../render/floraMaterial.js';
import { SPECIES, SPECIES_SPEC, type SpeciesId } from '../render/floraSpecies.js';
import { releasePs1Material, setSheen, type RenderSettings } from '../render/ps1.js';
import type { Wood, WoodTree } from './wood.js';

/** The state of the evening, as far as a tree is concerned. */
export interface WoodWeather {
  /** 0 at night, 1 with the sun well up. */
  lift: number;
  /** 0 for a cold key light, 1 for a low red one. */
  warmth: number;
  wet: number;
  chill: number;
  /** Snow settled so far, 0..1. */
  snow: number;
  /** Metres a second, and the bearing it blows toward. */
  windSpeed: number;
  windBearing: number;
  /** Seconds since the last frame, or zero to hold the trees still. */
  delta: number;
  /** The air above the treeline, as a packed sRGB colour. */
  aloft: number;
}

interface WoodLayer {
  readonly species: SpeciesId;
  readonly material: THREE.MeshStandardMaterial;
  readonly shapes: readonly { readonly geometry: THREE.BufferGeometry; readonly items: readonly WoodTree[] }[];
}

/**
 * How bright foliage is, in linear light, at night and by day.
 *
 * The manifest's foliage colours are near-blacks picked for a treeline in fog,
 * and they range over a factor of two. Only their hue is taken. What a wood
 * reflects does not vary like that from place to place, and at the values as
 * written there was less light coming back off the leaves than off the grey
 * reflection three puts on top of everything.
 */
const FOLIAGE_NIGHT = 0.062;
const FOLIAGE_DAY = 0.072;
/** How hard a wind has to blow before a tree is bent as far as it goes, m/s. */
const FULL_WIND_MS = 9;

const CHILL = new THREE.Color(0x6a7686);

/** The manifest's hue at a brightness we choose, with its colour pushed a little. */
function foliageAt(hex: string, value: number, chroma: number): THREE.Color {
  const colour = new THREE.Color(hex);
  const luma = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  colour.multiplyScalar(1 / Math.max(1e-4, luma(colour)));
  colour.r = Math.max(0.05, 1 + (colour.r - 1) * chroma);
  colour.g = Math.max(0.05, 1 + (colour.g - 1) * chroma);
  colour.b = Math.max(0.05, 1 + (colour.b - 1) * chroma);
  return colour.multiplyScalar(value / luma(colour));
}

export interface WoodScene {
  readonly element: React.ReactElement;
  /** Called once a frame, before anything is drawn. */
  readonly update: (weather: WoodWeather) => void;
  readonly uniforms: FloraUniforms;
}

export function useWood(
  wood: Wood | undefined,
  { seed, settings, foliage }: { seed: number; settings: RenderSettings; foliage: string },
): WoodScene {
  const uniforms = useMemo(() => createFloraUniforms(), []);

  const layers = useMemo<WoodLayer[]>(() => {
    if (!wood) return [];
    const out: WoodLayer[] = [];
    for (const species of SPECIES) {
      const own = wood.trees.filter((tree) => tree.species === species);
      if (own.length === 0) continue;
      const spec = SPECIES_SPEC[species];
      const geometries = createSpeciesGeometries(species, seed);
      out.push({
        species,
        material: createFloraMaterial({ bark: spec.bark, leaf: spec.leaf, seed, settings, shared: uniforms }),
        shapes: geometries
          .map((geometry, variant) => ({ geometry, items: own.filter((tree) => tree.variant === variant) }))
          .filter((shape) => shape.items.length > 0),
      });
    }
    return out;
  }, [wood, seed, settings, uniforms]);

  useEffect(
    () => () => {
      for (const layer of layers) {
        for (const shape of layer.shapes) shape.geometry.dispose();
        releasePs1Material(layer.material);
        layer.material.dispose();
      }
    },
    [layers],
  );

  const tones = useMemo(
    () => ({
      night: foliageAt(foliage, FOLIAGE_NIGHT, 1.25),
      // High sun: the sky is the fill, and the sky is blue.
      day: foliageAt(foliage, FOLIAGE_DAY, 1.5).lerp(new THREE.Color(0.036, 0.088, 0.062), 0.35),
      // Low sun: the same leaves under a red key go olive.
      golden: foliageAt(foliage, FOLIAGE_DAY, 1.45).lerp(new THREE.Color(0.11, 0.088, 0.03), 0.3),
    }),
    [foliage],
  );

  const update = useMemo(() => {
    const base = new THREE.Color();
    const air = new THREE.Color();
    return (weather: WoodWeather): void => {
      base.copy(tones.golden).lerp(tones.day, 1 - weather.warmth);
      base.lerpColors(tones.night, base, clamp01(weather.lift));
      if (weather.chill > 0) base.lerp(air.copy(CHILL).multiplyScalar(0.3), weather.chill * 0.3);
      base.multiplyScalar(1 - weather.wet * 0.22);
      for (const layer of layers) {
        const tint = SPECIES_SPEC[layer.species].leafTint;
        layer.material.color.setRGB(base.r * tint[0], base.g * tint[1], base.b * tint[2]);
        // Wet bark goes nearly black and picks the fire up along one edge.
        const gain = layer.material.userData['uBarkGain'] as THREE.IUniform<number> | undefined;
        if (gain) gain.value = 1 - weather.wet * 0.38;
        setSheen(layer.material, 0.22 + weather.wet * 0.5);
      }
      const strength = clamp01(weather.windSpeed / FULL_WIND_MS);
      uniforms.uWind.value.set(Math.cos(weather.windBearing), Math.sin(weather.windBearing), strength);
      uniforms.uFloraTime.value += weather.delta;
      uniforms.uFloraSnow.value = weather.snow;
      // Already in the space the fog is mixed in, which is after the output
      // conversion: these are the numbers the screen gets.
      uniforms.uFloraAloft.value.set(
        ((weather.aloft >> 16) & 0xff) / 255,
        ((weather.aloft >> 8) & 0xff) / 255,
        (weather.aloft & 0xff) / 255,
      );
    };
  }, [layers, tones, uniforms]);

  const element = (
    <group name="wood">
      {layers.map((layer) =>
        layer.shapes.map((shape, i) => (
          <TreeMesh key={`${layer.species}-${i}-${shape.geometry.uuid}`} species={layer.species} geometry={shape.geometry} material={layer.material} items={shape.items} />
        )),
      )}
    </group>
  );

  return { element, update, uniforms };
}

/** One shape, wherever it stands. */
function TreeMesh({
  species,
  geometry,
  material,
  items,
}: {
  species: SpeciesId;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: readonly WoodTree[];
}): React.ReactElement {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const place = new THREE.Object3D();
    const shade = new THREE.Color();
    // Yaw last, so a tilt is a tilt in the tree's own frame and then turned.
    place.rotation.order = 'YXZ';
    items.forEach((tree, i) => {
      place.position.set(tree.x, tree.y, tree.z);
      place.rotation.set(0, tree.rotation, tree.tilt);
      place.scale.setScalar(tree.scale);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      // Its own shade among its neighbours: lighter or darker by a sixth, and a
      // little toward yellow or toward blue.
      const value = 0.84 + tree.tone * 0.32;
      const hue = ((tree.tone * 7.31) % 1) - 0.5;
      mesh.setColorAt(i, shade.setRGB(value * (1 + hue * 0.16), value, value * (1 - hue * 0.18)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, geometry, material]);

  // Receives shadow and casts none: see `Scatter` in `Campsite.tsx`.
  return <instancedMesh ref={ref} name={`tree-${species}`} args={[geometry, material, items.length]} receiveShadow />;
}
