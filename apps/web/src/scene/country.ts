/**
 * The campsite, as far as an animal is concerned.
 *
 * What there is to sit on, to keep beside and to come in past, out of the same
 * trees and stones and landmarks everybody else sees, because a bird a hand's
 * breadth off the end of its branch is worse than no bird. `haunts.ts` in the
 * simulation says which of it each kind of animal is after.
 */

import * as THREE from 'three';
import { terrainHeight, type Place, type PlacedLandmark, type WildlifeCountry } from '@somemore/sim';
import { BRUSH_SPEC } from '../render/brush.js';
import { limbsOf } from '../render/flora.js';
import { trunkOf } from '../render/floraSpecies.js';
import type { Campground } from './campground.js';
import { intoTheSplit } from './findsInTheWood.js';
import { outOf } from './landmarks.js';
import { LAYOUT } from './layout.js';
import { STONE_RADIUS_M } from './stones.js';
import { ventsOf, type Planting } from './undergrowth.js';
import { TRAIL_BEARING, treeStands, type WoodTree } from './wood.js';

/** How low and how high a branch can be and somebody still see what is sitting on it, metres. */
const LOW_M = 0.5;
const HIGH_M = 8.5;
/** Thinner than this and nothing goes up it. */
const A_TRUNK_M = 0.09;
/** The top of a stone, against how high it was made. */
const STONE_TOP = 0.92;
/** Lower than this and it is not somewhere to look round from. */
const A_STONE_M = 0.2;

/** The branches of a tree that somebody could see a bird on, lowest first, and its trunk. */
function inTree(tree: WoodTree, seed: number, of: string): Place[] {
  const trunk = trunkOf(tree);
  const places: Place[] = trunk > A_TRUNK_M ? [{ of, x: tree.x, y: tree.y, z: tree.z, trunk }] : [];
  const stands = treeStands(tree);
  const put = (at: readonly number[]): THREE.Vector3 => new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(stands);
  return places.concat(
    (limbsOf(tree.species, seed)[tree.variant] ?? [])
      .map((limb) => ({ at: put(limb.at), fork: put(limb.fork) }))
      .filter(({ at }) => at.y - tree.y > LOW_M && at.y - tree.y < HIGH_M)
      .sort((a, b) => a.at.y - b.at.y)
      .slice(0, 6)
      .map(({ at, fork }) => ({ of, x: at.x, y: at.y, z: at.z, fork: { x: fork.x, z: fork.z } })),
  );
}

/** How far out from its middle a plant hides anything, against how high it is. */
const SPREADS = 0.45;
const CELL_M = 0.25;

/** How high what grows here is, anywhere: a map of it, a hand's breadth to the square. */
function coverOf(plantings: readonly Planting[], reach: number): (x: number, z: number) => number {
  const across = Math.ceil((reach * 2) / CELL_M);
  const high = new Float32Array(across * across);
  const cell = (m: number): number => Math.floor((m + reach) / CELL_M);
  for (const { kind, plants } of plantings) {
    for (const { x, z, scale } of plants) {
      const tall = BRUSH_SPEC[kind].nominalM * scale;
      const wide = tall * SPREADS;
      for (let row = Math.max(0, cell(z - wide)); row <= Math.min(across - 1, cell(z + wide)); row++) {
        for (let column = Math.max(0, cell(x - wide)); column <= Math.min(across - 1, cell(x + wide)); column++) {
          high[row * across + column] = Math.max(high[row * across + column]!, tall);
        }
      }
    }
  }
  return (x, z) => {
    const [column, row] = [cell(x), cell(z)];
    return column < 0 || row < 0 || column >= across || row >= across ? 0 : high[row * across + column]!;
  };
}

export function countryOf({ world, wood, stones, standing }: Campground, landmarks: readonly PlacedLandmark[], plantings: readonly Planting[] = []): WildlifeCountry {
  const { seed, radius, basin } = world;
  const ground = (x: number, z: number): number => terrainHeight(x, z, seed, world.amplitude, basin);
  const places: Place[] = [];

  for (const tree of wood?.trees ?? []) places.push(...inTree(tree, seed, 'tree'), ...(tree.landmarkId ? inTree(tree, seed, tree.landmarkId) : []));
  const inBy = intoTheSplit(wood?.trees ?? [], ground);
  if (inBy) places.push({ of: 'leaning_snag', ...inBy[0]!, inBy });
  for (const { x, y, z, scale } of stones) {
    const top = y + STONE_RADIUS_M * 0.7 * scale * STONE_TOP;
    if (top - ground(x, z) > A_STONE_M) places.push({ of: 'rock', x, y: top, z });
  }

  for (const one of standing) {
    for (const { at, faces, wet } of one.made.perches) {
      const [x, z] = outOf(one, [at[0], at[2]]);
      const place = { of: one.id, x, y: one.y + at[1], z, ...(wet ? { wet: true as const } : {}) };
      if (!faces) {
        places.push(place);
        continue;
      }
      const [ax, az] = outOf({ x: 0, z: 0, rotation: one.rotation }, [faces[0], faces[2]]);
      places.push({ ...place, along: Math.atan2(az, ax) });
    }
    const upBy = one.made.wayUp.map(([x, y, z]) => {
      const [wx, wz] = outOf(one, [x, z]);
      return { x: wx, y: one.y + y, z: wz };
    });
    if (upBy.length > 0) places.push({ of: one.id, ...upBy[upBy.length - 1]!, upBy });
  }
  // Whatever nothing sits on is still something to come out from behind.
  for (const { id, x, z } of landmarks) if (!places.some((place) => place.of === id && !place.wet && !place.upBy)) places.push({ of: id, x, y: ground(x, z), z });

  if (landmarks.some(({ id }) => id === 'steam_vents')) for (const { x, z } of ventsOf({ landmarks, seed })) places.push({ of: 'vent', x, y: ground(x, z), z });
  const [lx, , lz] = LAYOUT.logSeat;
  places.push({ of: 'log', x: lx, y: ground(lx, lz), z: lz });
  for (let out = 3; out < Math.min(radius - 2, 14); out += 1.5) {
    const [x, z] = [Math.cos(TRAIL_BEARING) * out, Math.sin(TRAIL_BEARING) * out];
    places.push({ of: 'trail', x, y: ground(x, z), z });
  }
  return { world, places, cover: coverOf(plantings, radius + 6) };
}
