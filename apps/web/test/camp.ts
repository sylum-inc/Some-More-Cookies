/**
 * A campsite, built the way the game builds one.
 *
 * For tests that ask where things are. Kept between tests, because planting a
 * whole wood for every assertion is most of what they would otherwise do.
 */

import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { createRitual, terrainHeight, type FuelPatch, type RitualState } from '@somemore/sim';
import { createSpeciesGeometries } from '../src/render/flora.js';
import { ATLAS_SIZE, paintFloraAtlas } from '../src/render/floraAtlas.js';
import { SPECIES_SPEC, trunkOf } from '../src/render/floraSpecies.js';
import { WOODS, type SortOfWood } from '../src/render/woods.js';
import { buildCampground, type Campground } from '../src/scene/campground.js';
import { heapOf, type FuelPlace, type Heap } from '../src/scene/heaps.js';
import { earthOver, landmarksCover, standLandmarks, type StandingLandmark } from '../src/scene/landmarks.js';
import { HALT } from '../src/scene/line.js';
import { plantUndergrowth, type Planting, type UndergrowthOptions } from '../src/scene/undergrowth.js';
import type { Said } from '../src/scene/said.js';
import { isPlantedAsWood, treeStands, type WoodTree } from '../src/scene/wood.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

export const SEEDS = ['hollow', 'camp-night', 'a third place'];

/** What is said, whether that is on the screen or only read out. */
export const inWords = (said: Said | null): string | null => (said === null || typeof said === 'string' ? said : said.seen);

/** Every campsite in the catalogue, on three different visits. */
export const EVERY_CAMP = ENVIRONMENTS.flatMap((e) => SEEDS.map((seed) => [e.id, seed] as const));

export interface Camp extends Campground {
  readonly ritual: RitualState;
  readonly landmarks: RitualState['landmarks'];
}

const camps = new Map<string, Camp>();

/** One of them: for the first time, or two visits after each of these was found, or on whichever visit that is said to be. */
export function camp(id: string, seed: string, found: readonly string[] = [], visitIndex = found.length > 0 ? 4 : 1): Camp {
  const key = [id, seed, visitIndex, ...found].join('/');
  const known = camps.get(key);
  if (known) return known;
  const environment = getEnvironment(id)!;
  const knownSecrets = environment.secrets
    .filter((secret) => found.includes(secret.id))
    .map(({ id: secretId, oneTime, leavesEvidence }) => ({ secretId, at: 60, visitIndex: 2, oneTime, evidence: oneTime ? leavesEvidence : null }));
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: id,
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    // The size it really is. Left out, everything was put where it would go in
    // a clearing thirteen metres across, and that was the campsite tested.
    walkableRadiusM: campsiteRadiusM(environment),
    ...(visitIndex > 1 ? { visitIndex, knownSecrets } : {}),
  });
  const made = { ...buildCampground(id, seed, ritual), ritual, landmarks: ritual.landmarks };
  camps.set(key, made);
  return made;
}

const gardens = new Map<string, Planting[]>();

export function undergrowth(id: string, seed: string): Planting[] {
  const key = `${id}/${seed}`;
  const known = gardens.get(key);
  if (known) return known;
  const made = growUndergrowth(id, seed);
  gardens.set(key, made);
  return made;
}

/** The same, planted again rather than remembered, or as it is on that visit if there is as much of it. */
export const growUndergrowth = (id: string, seed: string, visitIndex = 1): Planting[] => plantUndergrowth(gardenOf(id, seed, visitIndex));

/** What whoever plants it is told. */
export function gardenOf(id: string, seed: string, visitIndex = 1): UndergrowthOptions {
  const { world, wood, keepOut, landmarks, astray } = camp(id, seed, [], visitIndex);
  return {
    seed: world.seed,
    radius: world.radius,
    kits: getEnvironment(id)!
      .scene.vegetation.filter((kit) => !isPlantedAsWood(kit.kitId))
      .map((kit) => ({ kitId: kit.kitId, density: kit.density, minHeight: kit.heightRange.min, maxHeight: kit.heightRange.max })),
    ground: earthOver(models(id, seed), groundOf(id, seed)),
    ...(world.basin ? { basin: world.basin } : {}),
    trees: standing(id, seed),
    keepOut,
    ...(astray ? { bare: landmarksCover([astray.then]) } : {}),
    landmarks,
    line: id === HALT,
  };
}

const made = new Map<string, StandingLandmark[]>();

/** The landmarks, modelled. `buildCampground` has only the plan of them. */
export function models(id: string, seed: string): StandingLandmark[] {
  const key = `${id}/${seed}`;
  const known = made.get(key);
  if (known) return known;
  const { world, landmarks } = camp(id, seed);
  const built = standLandmarks({ environmentId: id, seed: world.seed, radius: world.radius, basin: world.basin, ground: groundOf(id, seed), landmarks, leftHere: [] });
  made.set(key, built);
  return built;
}

export function groundOf(id: string, seed: string): (x: number, z: number) => number {
  const { world } = camp(id, seed);
  return (x, z) => terrainHeight(x, z, world.seed, 0.7, world.basin);
}

/** Some of one sort of one wood: what the rules have of it, where that is, what a piece of it is like, and every one that there was. */
export interface Lot {
  readonly patch: FuelPatch;
  readonly place: FuelPlace;
  readonly sort: SortOfWood;
  readonly heap: Heap;
}

/** All the wood there is at one of them but the pile by the fire. */
export function lots(id: string, seed: string): Lot[] {
  const { ritual, fuel, world } = camp(id, seed);
  const site = { environmentId: id, seed: world.seed, standing: models(id, seed), ground: groundOf(id, seed) };
  return ritual.gathering.patches.map((patch) => {
    const place = fuel.find((one) => one.id === patch.id)!;
    return { patch, place, sort: WOODS[id]![patch.woodId]![patch.grade]!, heap: heapOf(patch, place, site) };
  });
}

/** What the undergrowth is told about the trees. */
export function standing(id: string, seed: string): { x: number; z: number; trunk: number; crown: number }[] {
  return camp(id, seed).wood!.trees.map((tree) => ({
    x: tree.x,
    z: tree.z,
    trunk: trunkOf(tree),
    crown: SPECIES_SPEC[tree.species].crownM * tree.scale,
  }));
}

/** How finely each of its pieces is gone over. */
const OVER_IT = 16;

/**
 * What there is to see of a tree where it stands, as a lot of points on it: its
 * bark, and of each bough what is painted of it. A bough is a card, and a good
 * third of every card is clear.
 */
export function seenOfTree(tree: WoodTree, seed: number): THREE.Vector3[] {
  const { bark, leaf } = SPECIES_SPEC[tree.species];
  const { data } = paintFloraAtlas(bark, leaf, seed);
  const geometry = createSpeciesGeometries(tree.species, seed)[tree.variant]!;
  const [position, uv, index] = [geometry.getAttribute('position'), geometry.getAttribute('uv'), geometry.index!];
  const stands = treeStands(tree);
  const texel = (t: number): number => Math.min(ATLAS_SIZE - 1, Math.floor((t - Math.floor(t)) * ATLAS_SIZE));
  const seen: THREE.Vector3[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(i + k));
    for (let a = 0; a <= OVER_IT; a++) {
      for (let b = 0; a + b <= OVER_IT; b++) {
        const shares = [a / OVER_IT, b / OVER_IT, 1 - (a + b) / OVER_IT];
        const at = (of: (corner: number) => number): number => shares.reduce((sum, share, k) => sum + share * of(corners[k]!), 0);
        if (data[(texel(at((c) => uv.getY(c))) * ATLAS_SIZE + texel(at((c) => uv.getX(c)))) * 4 + 3]! < 128) continue;
        seen.push(new THREE.Vector3(at((c) => position.getX(c)), at((c) => position.getY(c)), at((c) => position.getZ(c))).applyMatrix4(stands));
      }
    }
  }
  geometry.dispose();
  return seen;
}
