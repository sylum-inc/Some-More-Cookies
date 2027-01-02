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
import { clamp01, type WindLine } from '@somemore/sim';
import { createSpeciesGeometries } from '../render/flora.js';
import { FULL_WIND_MS, createFloraMaterial, createFloraUniforms, getFloraTile, type FloraUniforms } from '../render/floraMaterial.js';
import { setGust } from '../render/gust.js';
import { SPECIES, SPECIES_SPEC, type SpeciesId } from '../render/floraSpecies.js';
import { buildField, type InView } from '../render/inView.js';
import { releasePs1Material, setSheen, type RenderSettings } from '../render/ps1.js';
import { WOODS, paintWoodMap, woodMapTexture } from '../render/woodMap.js';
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
  /** Metres a second, and the bearing it blows toward. The same everywhere: what there is of a line of it on its way over is not in that. */
  windSpeed: number;
  windBearing: number;
  line: WindLine | null;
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

const CHILL = new THREE.Color(0x6a7686);

/** A campsite's green, by night, by day and in the hour between. */
export interface FoliageTones {
  readonly night: THREE.Color;
  readonly day: THREE.Color;
  readonly golden: THREE.Color;
}

export function foliageTones(foliage: string): FoliageTones {
  return {
    night: foliageAt(foliage, FOLIAGE_NIGHT, 1.25),
    // High sun: the sky is the fill, and the sky is blue.
    day: foliageAt(foliage, FOLIAGE_DAY, 1.5).lerp(new THREE.Color(0.036, 0.088, 0.062), 0.35),
    // Low sun: the same leaves under a red key go olive.
    golden: foliageAt(foliage, FOLIAGE_DAY, 1.45).lerp(new THREE.Color(0.11, 0.088, 0.03), 0.3),
  };
}

const COLD_AIR = new THREE.Color();

/** What colour leaves are right now. Written into `out`. */
export function foliageNow(tones: FoliageTones, weather: Pick<WoodWeather, 'lift' | 'warmth' | 'wet' | 'chill'>, out: THREE.Color): THREE.Color {
  out.copy(tones.golden).lerp(tones.day, 1 - weather.warmth);
  out.lerpColors(tones.night, out, clamp01(weather.lift));
  if (weather.chill > 0) out.lerp(COLD_AIR.copy(CHILL).multiplyScalar(0.3), weather.chill * 0.3);
  return out.multiplyScalar(1 - weather.wet * 0.22);
}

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

/** How bright a leaf's tile is, on average: what the tint is multiplied by on a tree. */
const TILE_IN_WATER = 0.62;

export interface WoodScene {
  readonly element: React.ReactElement;
  /** Called once a frame, before anything is drawn. */
  readonly update: (weather: WoodWeather) => void;
  readonly uniforms: FloraUniforms;
}

export function useWood(
  wood: Wood | undefined,
  { seed, settings, foliage, inView, mirrored }: {
    seed: number;
    settings: RenderSettings;
    foliage: string;
    inView: InView;
    /** The ground, where there is water here to see the wood in. */
    mirrored?: ((x: number, z: number) => number) | undefined;
  },
): WoodScene {
  const uniforms = useMemo(() => createFloraUniforms(), []);

  /** The same trees again, from above, for the water. See `render/woodMap.ts`. */
  useLayoutEffect(() => {
    if (!mirrored) return undefined;
    const before = WOODS.uWoods.value;
    const map = woodMapTexture(paintWoodMap(wood, seed, mirrored));
    WOODS.uWoods.value = map;
    return () => {
      WOODS.uWoods.value = before;
      map.dispose();
    };
  }, [wood, seed, mirrored]);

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
        material: createFloraMaterial({ tile: getFloraTile(spec.bark, spec.leaf, seed), settings, shared: uniforms }),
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

  const tones = useMemo(() => foliageTones(foliage), [foliage]);

  const update = useMemo(() => {
    const base = new THREE.Color();
    return (weather: WoodWeather): void => {
      foliageNow(tones, weather, base);
      WOODS.uWoodsLeaf.value.copy(base).multiplyScalar(TILE_IN_WATER);
      WOODS.uWoodsBark.value.setRGB(0.026, 0.021, 0.017).multiplyScalar(1 - weather.wet * 0.38);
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
      setGust(weather.line);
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
          <TreeMesh key={`${layer.species}-${i}-${shape.geometry.uuid}`} species={layer.species} geometry={shape.geometry} material={layer.material} items={shape.items} inView={inView} />
        )),
      )}
    </group>
  );

  return { element, update, uniforms };
}

/** How far the top of a tree goes over in a gale. See `floraWind`. */
const TREE_SWAY_M = 0.8;

/** One shape, wherever it stands. */
function TreeMesh({
  species,
  geometry,
  material,
  items,
  inView,
}: {
  species: SpeciesId;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: readonly WoodTree[];
  inView: InView;
}): React.ReactElement {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return undefined;
    const field = buildField(geometry, items, TREE_SWAY_M, (tree, place, shade) => {
      // Yaw last, so a tilt is a tilt in the tree's own frame and then turned.
      place.rotation.order = 'YXZ';
      place.position.set(tree.x, tree.y, tree.z);
      place.rotation.set(0, tree.rotation, tree.tilt);
      place.scale.setScalar(tree.scale);
      ownShade(tree.tone, 0.32, shade);
    });
    return inView.add(mesh, field);
  }, [items, geometry, material, inView]);

  // Receives shadow and casts none: see `Scatter` in `Campsite.tsx`.
  return <instancedMesh ref={ref} name={`tree-${species}`} args={[geometry, material, items.length]} receiveShadow />;
}

/** A plant's shade among its neighbours: lighter or darker, and yellower or bluer. */
export function ownShade(tone: number, range: number, out: THREE.Color): THREE.Color {
  const value = 1 - range / 2 + tone * range;
  const hue = ((tone * 7.31) % 1) - 0.5;
  return out.setRGB(value * (1 + hue * 0.16), value, value * (1 - hue * 0.18));
}
