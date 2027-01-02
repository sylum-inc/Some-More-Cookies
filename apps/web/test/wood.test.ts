/**
 * Where the trees are.
 *
 * Every number here is one the catalogue wrote down: nine survivor pines,
 * three cottonwoods along the bend, spruce that all lean away from the sea. A
 * wood that ignores them still looks like a wood, which is why they are pinned
 * by count and by angle and not by eye.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { LOCOMOTION, createRitual, terrainHeight } from '@somemore/sim';
import { BOWED_PINE, HOLLOW_CEDAR, KIT_SPECIES, SPECIES_SPEC, SPLIT_PINE, commonShapes, goesAlong, trunkOf } from '../src/render/floraSpecies.js';
import { buildCampground } from '../src/scene/campground.js';
import { LAYOUT, isWater } from '../src/scene/layout.js';
import { CLEARING_M, TRAIL_BEARING, TREE_LANDMARKS, isPlantedAsWood, treeStands, type WoodTree } from '../src/scene/wood.js';
import { worldContentFor } from '../src/state/worldContent.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

const trees = (id: string, seed: string) => camp(id, seed).wood!.trees;

const turn = (a: number, b: number): number => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

describe('the wood a campsite is described as having', () => {
  // And on another evening, with more water in the creek or less: `campground.test.ts`.
  it('is the same wood however often it is planted', () => {
    const environment = getEnvironment('pine_hollow')!;
    const again = () =>
      buildCampground('pine_hollow', 'x', createRitual({ campsiteSeed: 'x', environmentId: 'pine_hollow', world: worldContentFor(environment) })).wood;
    expect(again()).toEqual(again());
  });

  it.each(EVERY_CAMP)('%s (%s) grows its trees at the heights written', (id, seed) => {
    const kits = getEnvironment(id)!.scene.vegetation;
    for (const tree of trees(id, seed)) {
      if (tree.species === 'nurse_log') continue;
      const kit = kits.find((k) => KIT_SPECIES[k.kitId] === tree.species);
      expect(kit, `${tree.species} does not grow at ${id}`).toBeDefined();
      const height = tree.scale * SPECIES_SPEC[tree.species].nominalM;
      expect(height).toBeGreaterThanOrEqual(kit!.heightRange.min * 0.99);
      expect(height).toBeLessThanOrEqual(kit!.heightRange.max * 1.05);
    }
  });

  it('has the one pine with a split in it, which is the dead one of the two that are the leaning snag', () => {
    expect(commonShapes('lodgepole')).toBe(SPLIT_PINE);
    const isSplit = ({ species, variant }: WoodTree): boolean => species === 'lodgepole' && variant === SPLIT_PINE;
    for (const [id, seed] of EVERY_CAMP) {
      const split = trees(id, seed).filter(isSplit);
      expect(split.map(({ landmarkId }) => landmarkId), `${id} (${seed})`).toEqual(id === 'pine_hollow' ? ['leaning_snag'] : []);
      if (!split[0]) continue;
      // And it has come to rest on the live one, which is what holds it up.
      const [live] = trees(id, seed).filter((tree) => tree.landmarkId === 'leaning_snag' && !isSplit(tree));
      const [dead, up] = [new THREE.Vector3().setFromMatrixPosition(treeStands(split[0])), new THREE.Vector3().setFromMatrixColumn(treeStands(split[0]), 1).normalize()];
      const near = Math.min(...Array.from({ length: 120 }, (_, i) => dead.clone().addScaledVector(up, 1 + i * 0.1)).map(({ x, z }) => Math.hypot(x - live!.x, z - live!.z)));
      expect(near, seed).toBeLessThan(0.3);
    }
  });

  it('has the one pine that is bowed over, and no other that is anything like it', () => {
    expect(commonShapes('survivor_pine')).toBe(BOWED_PINE);
    expect(commonShapes('survivor_pine')).toBeLessThan(SPECIES_SPEC.survivor_pine.variants);
    expect(commonShapes('paper_birch')).toBe(SPECIES_SPEC.paper_birch.variants);
    for (const seed of SEEDS) {
      const bowed = trees('ashfall_barrens', seed).filter(goesAlong);
      expect(bowed.map(({ landmarkId }) => landmarkId), seed).toEqual(['bent_pine']);
    }
    for (const [id, seed] of EVERY_CAMP) if (id !== 'ashfall_barrens') expect(trees(id, seed).some(goesAlong), `${id} (${seed})`).toBe(false);
  });

  it.each(EVERY_CAMP)('%s (%s) plants every tall kit it lists', (id, seed) => {
    const present = new Set(trees(id, seed).map((tree) => tree.species));
    for (const kit of getEnvironment(id)!.scene.vegetation) {
      const species = KIT_SPECIES[kit.kitId];
      if (species) expect(present, `${kit.label} was described and never drawn`).toContain(species);
      else expect(kit.heightRange.max > 3 && !isPlantedAsWood(kit.kitId), `${kit.kitId} is tall and is nobody's`).toBe(false);
    }
  });

  it('counts the ones the catalogue counts', () => {
    for (const seed of SEEDS) {
      // "There are nine of them in the whole environment."
      expect(trees('ashfall_barrens', seed).filter((t) => t.species === 'survivor_pine')).toHaveLength(9);
      // "Three of them along the bend."
      expect(trees('sweetgrass_coulee', seed).filter((t) => t.species === 'cottonwood')).toHaveLength(3);
      for (const id of ['mirror_flats', 'meltwater_cirque', 'foxglove_fells']) expect(trees(id, seed), id).toHaveLength(0);
    }
  });

  it('leans every shore spruce away from the sea', () => {
    for (const seed of SEEDS) {
      const sea = camp('longlight_shore', seed).world.basin!.bearing;
      for (const tree of trees('longlight_shore', seed)) {
        // The shape leans along its own +X, which a yaw takes to (cos, -sin).
        const leans = Math.atan2(-Math.sin(tree.rotation), Math.cos(tree.rotation));
        expect(turn(leans, sea + Math.PI)).toBeLessThan(0.25);
      }
    }
  });

  it('closes in the horizon in the order the catalogue grades its campsites', () => {
    // What share of the horizon has something standing on it that comes higher
    // than ten degrees, from the log by the fire.
    const closed = (id: string): number => {
      let hit = 0;
      for (const seed of SEEDS) {
        const wood = trees(id, seed);
        for (let i = 0; i < 180; i++) {
          const bearing = (i / 180) * Math.PI * 2;
          if (
            wood.some((tree) => {
              const spec = SPECIES_SPEC[tree.species];
              const distance = Math.hypot(tree.x, tree.z);
              if (Math.atan2(tree.scale * spec.nominalM - 1.6, distance) < 0.175) return false;
              return turn(bearing, Math.atan2(tree.z, tree.x)) < Math.atan2(spec.crownM * tree.scale, distance);
            })
          ) hit++;
        }
      }
      return hit / (180 * SEEDS.length);
    };
    const share = Object.fromEntries(ENVIRONMENTS.map((e) => [e.id, closed(e.id)])) as Record<string, number>;
    for (const id of ['pine_hollow', 'cedar_switchback', 'cicada_bottoms']) expect(share[id], `${id} ${share[id]}`).toBeGreaterThan(0.8);
    expect(share['loonwater_narrows'], `${share['loonwater_narrows']}`).toBeGreaterThan(0.4);
    // Its own words: "a room with one wall missing".
    expect(share['loonwater_narrows']).toBeLessThan(0.85);
    for (const id of ['copperline_halt', 'longlight_shore']) {
      expect(share[id], `${id} ${share[id]}`).toBeGreaterThan(0.08);
      expect(share[id], `${id} ${share[id]}`).toBeLessThan(0.7);
    }
    for (const id of ['mirror_flats', 'meltwater_cirque', 'foxglove_fells', 'lantern_mesa']) expect(share[id], id).toBeLessThan(0.05);
  });
});

describe('what a tree may not stand in', () => {
  it.each(EVERY_CAMP)('%s (%s): the clearing, the trail, the water', (id, seed) => {
    const { world, wood } = camp(id, seed);
    for (const tree of wood!.trees) {
      if (tree.landmarkId) continue;
      const spec = SPECIES_SPEC[tree.species];
      const distance = Math.hypot(tree.x, tree.z);
      expect(distance).toBeGreaterThanOrEqual(spec.trunkM > 0 ? CLEARING_M : 6);
      const along = tree.x * Math.cos(TRAIL_BEARING) + tree.z * Math.sin(TRAIL_BEARING);
      const aside = Math.abs(-tree.x * Math.sin(TRAIL_BEARING) + tree.z * Math.cos(TRAIL_BEARING));
      if (along > 0) expect(aside, `${tree.species} in the way in`).toBeGreaterThan(1.7);
      if (tree.species !== 'cypress') {
        expect(isWater(world.basin, tree.x, tree.z, terrainHeight(tree.x, tree.z, world.seed, 0.7, world.basin)), `${tree.species} in the water`).toBe(false);
      }
    }
  });

  it('puts the cypress in the water, which is where they grow', () => {
    for (const seed of SEEDS) {
      const { world, wood } = camp('cicada_bottoms', seed);
      const wet = wood!.trees.filter((t) => isWater(world.basin, t.x, t.z, terrainHeight(t.x, t.z, world.seed, 0.7, world.basin)));
      expect(wet.length).toBeGreaterThan(3);
    }
  });
});

describe('the trees you can bump into', () => {
  it.each(EVERY_CAMP)('%s (%s): a trunk you can see is a trunk in the way', (id, seed) => {
    const { world, wood } = camp(id, seed);
    for (const tree of wood!.trees) {
      const trunk = trunkOf(tree);
      if (trunk === 0 || tree.species === 'nurse_log' || Math.hypot(tree.x, tree.z) > world.radius) continue;
      // All but one, which somebody can walk into: see `hollow.test.ts`.
      if (tree.species === 'redcedar' && tree.variant === HOLLOW_CEDAR) continue;
      const solid = world.obstacles.find((o) => o.x === tree.x && o.z === tree.z);
      expect(solid, `${tree.species} is a hologram`).toBeDefined();
      expect(solid!.radius).toBeCloseTo(trunk, 6);
    }
  });

  it.each(EVERY_CAMP)('%s (%s): everything can still be walked to', (id, seed) => {
    /*
     * Flooded from the trail, a step at a time, by a body as wide as the
     * player's. A stand of trees that walls something in would otherwise be
     * found by whoever had that seed.
     */
    const { world } = camp(id, seed);
    const step = 0.25;
    const reach = world.radius - LOCOMOTION.bodyRadius;
    const half = Math.ceil(reach / step);
    const width = half * 2 + 1;
    const blocked = new Uint8Array(width * width);
    for (const o of world.obstacles) {
      if (o.soft) continue;
      const r = o.radius + LOCOMOTION.bodyRadius;
      for (let i = Math.floor((o.x - r) / step); i <= Math.ceil((o.x + r) / step); i++) {
        for (let j = Math.floor((o.z - r) / step); j <= Math.ceil((o.z + r) / step); j++) {
          if (Math.abs(i) > half || Math.abs(j) > half) continue;
          if (Math.hypot(i * step - o.x, j * step - o.z) < r) blocked[(j + half) * width + i + half] = 1;
        }
      }
    }
    const seen = new Uint8Array(width * width);
    const queue: [number, number][] = [[Math.round(LAYOUT.trailStart[0] / step), Math.round(LAYOUT.trailStart[2] / step)]];
    while (queue.length > 0) {
      const [i, j] = queue.pop()!;
      if (Math.abs(i) > half || Math.abs(j) > half || Math.hypot(i, j) * step > reach) continue;
      const at = (j + half) * width + i + half;
      if (seen[at] || blocked[at]) continue;
      seen[at] = 1;
      queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    for (const thing of world.interactables) {
      // Along the line at Copperline there is a chair, four hundred metres out, and no trees. `walks.test.ts` goes to it.
      if (Math.hypot(thing.x, thing.z) > world.radius + 2) continue;
      let near = false;
      const r = thing.reach * 0.95;
      for (let i = Math.floor((thing.x - r) / step); i <= Math.ceil((thing.x + r) / step) && !near; i++) {
        for (let j = Math.floor((thing.z - r) / step); j <= Math.ceil((thing.z + r) / step) && !near; j++) {
          if (Math.abs(i) > half || Math.abs(j) > half) continue;
          near = Math.hypot(i * step - thing.x, j * step - thing.z) <= r && seen[(j + half) * width + i + half] === 1;
        }
      }
      expect(near, `${thing.id} cannot be reached`).toBe(true);
    }
  });

  it('grows the named trees as trees', () => {
    for (const environment of ENVIRONMENTS) {
      for (const landmark of environment.scene.landmarks.filter((l) => TREE_LANDMARKS.has(l.id))) {
        for (const seed of SEEDS) {
          const { landmarks } = camp(environment.id, seed);
          const placed = landmarks.find((l) => l.id === landmark.id)!;
          const grown = trees(environment.id, seed).filter((t) => t.landmarkId === landmark.id);
          expect(grown.length, `${landmark.id} was never grown`).toBeGreaterThan(0);
          for (const tree of grown) expect(Math.hypot(tree.x - placed.x, tree.z - placed.z)).toBeLessThan(5);
        }
      }
    }
  });
});
