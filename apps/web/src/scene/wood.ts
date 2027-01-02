/**
 * Where every tree at a campsite stands.
 *
 * The catalogue says what grows somewhere, how tall and how thick. It does not
 * say where, because where depends on the campsite the seed built: which side
 * the water is on, which way the trail comes in, what has already been put
 * down. So the trees are planted here, by rules that differ by species, because
 * the difference between a lodgepole stand and an aspen clone is mostly where
 * the trunks are.
 *
 * Pure and seeded, with no renderer in it. The scene draws the result and the
 * walkable world bumps into it, and they call the same function, so a trunk is
 * never somewhere you can see and walk through. For the same reason nothing in
 * here may ask what quality tier the device is on.
 */

import * as THREE from 'three';
import { Rng, mixSeeds, outOfFrame, terrainHeight, type Obstacle, type WaterBasin } from '@somemore/sim';
import { CANOE_REST_M } from '../render/landmarkModels.js';
import { BOWED_PINE, HOLLOW_CEDAR, KITS_WITHIN_TREES, KIT_SPECIES, LONE_BIRCH, SPECIES_SPEC, SPLIT_PINE, commonShapes, trunkOf, type SpeciesId } from '../render/floraSpecies.js';
import { GAUGE, HOLLOW, LEDGE, SNAG } from '../render/measures.js';
import { LAYOUT, floods, treesForCover, type TreeCover } from './layout.js';

/** One of the manifest's vegetation kits, as much of it as planting needs. */
export interface WoodKit {
  readonly kitId: string;
  /** Per hundred square metres, which is the unit the catalogue is written in. */
  readonly density: number;
  readonly minHeight: number;
  readonly maxHeight: number;
}

export interface WoodTree {
  readonly species: SpeciesId;
  readonly variant: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Yaw. The shape's own +X ends up pointing along (cos, -sin) of this. */
  readonly rotation: number;
  /** Tip about the shape's own Z, before the yaw. Positive lifts +X. */
  readonly tilt: number;
  /** Height over the species' nominal height. */
  readonly scale: number;
  /** 0..1, this tree's own shade among its neighbours. */
  readonly tone: number;
  readonly landmarkId?: string;
}

/** Its own frame, for where anything on it is. */
export const treeStands = ({ x, y, z, rotation, tilt, scale }: WoodTree): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, rotation, tilt, 'YXZ')).scale(new THREE.Vector3().setScalar(scale)).setPosition(x, y, z);

/** A gap in the wood with nothing big in it, so there is somewhere to look out. */
export interface WoodWindow {
  readonly bearing: number;
  readonly halfWidth: number;
}

export interface Wood {
  readonly trees: readonly WoodTree[];
  /** The trunks, for the walkable world. */
  readonly obstacles: readonly Obstacle[];
  readonly windows: readonly WoodWindow[];
}

export interface WoodOptions {
  readonly seed: number;
  /** The walkable radius. */
  readonly radius: number;
  readonly cover: TreeCover;
  /** 0..1 from the manifest: how much sky is left. */
  readonly skyOpenness: number;
  readonly kits: readonly WoodKit[];
  readonly basin?: WaterBasin;
  /** Things already standing here, and how much room each needs. */
  readonly keepOut?: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** Named places. The ones that are trees are planted as trees, and nothing tall is planted in front of one that is to be seen in outline. */
  readonly landmarks?: readonly { readonly id: string; readonly x: number; readonly z: number; readonly rotation: number; readonly outlined?: true }[];
}

/** What is to be seen from the fire against the sky has that much of it to either side, radians. What grows lower than this does not count, and the longest limb of what does is that many times as long as the rest of them. */
const OUTLINE = { half: 0.08, lowM: 3, limbs: 1.5 } as const;

/** Nothing with a trunk grows nearer the fire than this. */
export const CLEARING_M = 6.6;
/** How far past the fence the wood goes on. Stopped at the fence, it is a fence. */
const BEYOND_FENCE_M = 5;
/** Half the width of the way in. */
const TRAIL_HALF_WIDTH_M = 1.7;
/** The reach the per-species shares were set at: the largest campsite's. */
const REFERENCE_REACH_M = 39;

const TAU = Math.PI * 2;

/** The way in, as a bearing from the fire. */
export const TRAIL_BEARING = Math.atan2(LAYOUT.trailStart[2], LAYOUT.trailStart[0]);

/** Landmarks from the catalogue that are, in so many words, trees. */
export const TREE_LANDMARKS: ReadonlySet<string> = new Set([
  'leaning_snag',
  'the_two_cedars',
  'the_cottonwood',
  'bent_pine',
]);

/**
 * How many of each species, as a share of what the campsite's cover allows.
 *
 * `treesForCover` is the authority on how closed a wood is (see `layout.ts`).
 * These turn its answer into trunks: a redcedar closes as much sky as twenty
 * lodgepoles, and a birch here is three stems.
 */
const SHARE: Partial<Record<SpeciesId, number>> = {
  lodgepole: 1.95,
  hemlock: 0.78,
  redcedar: 0.18,
  paper_birch: 0.5,
  black_spruce: 1.5,
  cypress: 0.7,
  aspen: 3.7,
  flagged_spruce: 5.2,
};

/** Whether the wood plants this kit, in which case the undergrowth must not. */
export function isPlantedAsWood(kitId: string): boolean {
  return kitId in KIT_SPECIES || KITS_WITHIN_TREES.has(kitId);
}

function angleBetween(a: number, b: number): number {
  let d = Math.abs(a - b) % TAU;
  if (d > Math.PI) d = TAU - d;
  return d;
}

/** The trees among what grows here, and what its file says of each. */
function speciesOf(kits: readonly WoodKit[]): Map<SpeciesId, WoodKit> {
  const wanted = new Map<SpeciesId, WoodKit>();
  for (const kit of kits) {
    const species = KIT_SPECIES[kit.kitId];
    if (species) wanted.set(species, kit);
  }
  return wanted;
}

/** What there is to walk into of the trees that have names: those are where they are before there is any other. */
export function namedTrunks({ seed, basin, kits, landmarks = [] }: Pick<WoodOptions, 'seed' | 'basin' | 'kits' | 'landmarks'>): { readonly x: number; readonly z: number; readonly radius: number }[] {
  const trunks: { x: number; z: number; radius: number }[] = [];
  const tools: LandmarkTools = {
    stand: (species, x, z, heightM, { variant = 0, trunk } = {}) => {
      if (species !== 'redcedar' || variant !== HOLLOW_CEDAR) trunks.push({ x, z, radius: trunk ?? trunkOf({ species, variant, scale: heightM / SPECIES_SPEC[species].nominalM }) });
    },
    ground: (x, z) => terrainHeight(x, z, seed, 0.7, basin),
    wanted: speciesOf(kits),
    other: (id) => landmarks.find((one) => one.id === id),
  };
  for (const landmark of landmarks) plantLandmark(landmark, tools);
  return trunks;
}

export function plantWood(options: WoodOptions): Wood {
  const { seed, radius, basin, kits } = options;
  const keepOut = options.keepOut ?? [];
  const reach = radius + BEYOND_FENCE_M;
  const rng = new Rng(mixSeeds(seed, 0x51ed));
  const trees: WoodTree[] = [];
  /** Trunk radius of each planted tree, alongside `trees`. */
  const trunks: number[] = [];

  const wanted = speciesOf(kits);

  const cover = treesForCover(
    options.cover,
    [...wanted.values()].reduce((total, kit) => total + kit.density, 0),
  );
  const area = (reach ** 2 - CLEARING_M ** 2) / (REFERENCE_REACH_M ** 2 - CLEARING_M ** 2);
  const countOf = (species: SpeciesId): number => Math.round(cover * (SHARE[species] ?? 0) * area);

  const ground = (x: number, z: number): number => terrainHeight(x, z, seed, 0.7, basin);
  /** Open water has no far bank; a creek does, and trees on it. */
  const openWater = basin !== undefined && basin.halfWidthM === undefined;

  /* --- The gaps ------------------------------------------------------------ */

  const windows: WoodWindow[] = [];
  if (openWater && basin) windows.push({ bearing: basin.bearing, halfWidth: 0.7 });
  const gaps = 2 + Math.round(options.skyOpenness * 2);
  const first = rng.range(0, TAU);
  for (let i = 0; i < gaps; i++) {
    windows.push({
      bearing: first + (i / gaps) * TAU + rng.range(-0.4, 0.4),
      halfWidth: 0.07 + options.skyOpenness * 0.2 + rng.range(0, 0.06),
    });
  }
  const inWindow = (x: number, z: number): boolean => {
    const bearing = Math.atan2(z, x);
    return windows.some((w) => angleBetween(bearing, w.bearing) < w.halfWidth);
  };
  const outlines = (options.landmarks ?? []).filter(({ outlined }) => outlined).map(({ x, z }) => Math.atan2(z, x));
  /** Whether any of the head of a tree here would be seen from the fire in front of one of those, or behind it. */
  const inOutline = (species: SpeciesId, x: number, z: number): boolean => {
    const { nominalM, crownM } = SPECIES_SPEC[species];
    if (nominalM < OUTLINE.lowM) return false;
    return outlines.some((bearing) => angleBetween(Math.atan2(z, x), bearing) < OUTLINE.half + Math.asin(Math.min(1, (crownM * OUTLINE.limbs) / Math.hypot(x, z))));
  };

  /* --- Whether something can stand somewhere ------------------------------- */

  interface Need {
    /** Trunk radius, in metres as it will stand. */
    trunk: number;
    /** Room between it and another of its own kind. */
    spacing: number;
    /** How low and wide it is: brush needs to be kept off the path as well. */
    brush?: number;
    wade?: boolean;
    from?: number;
    /** Allowed to stand in a gap. */
    closesGap?: boolean;
  }

  const fits = (species: SpeciesId, x: number, z: number, need: Need): boolean => {
    const distance = Math.hypot(x, z);
    if (distance > reach || distance < (need.from ?? CLEARING_M) + need.trunk) return false;
    // The way in, and for a little way past the start of it, so that nobody
    // arrives inside a tree.
    const along = x * Math.cos(TRAIL_BEARING) + z * Math.sin(TRAIL_BEARING);
    const aside = Math.abs(-x * Math.sin(TRAIL_BEARING) + z * Math.cos(TRAIL_BEARING));
    if (along > 0 && aside < TRAIL_HALF_WIDTH_M + need.trunk + (need.brush ?? 0)) return false;
    for (const thing of keepOut) {
      if (Math.hypot(thing.x - x, thing.z - z) < thing.radius + need.trunk + (need.brush ?? 0) * 0.6 + 0.35) return false;
    }
    if (!need.wade && floods(basin, x, z, ground(x, z))) return false;
    if (inOutline(species, x, z)) return false;
    if (!need.closesGap && distance < reach * 0.72 && inWindow(x, z)) return false;
    for (let i = 0; i < trees.length; i++) {
      const other = trees[i] as WoodTree;
      const apart = Math.hypot(other.x - x, other.z - z);
      const room = other.species === species ? need.spacing : need.trunk + (trunks[i] as number) + 0.7;
      if (apart < room) return false;
    }
    return true;
  };

  /**
   * Puts one down.
   *
   * Sunk to the lowest ground under its own foot: a trunk two metres through
   * set at the height of its middle hangs in the air on the downhill side.
   */
  const stand = (
    species: SpeciesId,
    x: number,
    z: number,
    heightM: number,
    extra: Extra = {},
  ): void => {
    const spec = SPECIES_SPEC[species];
    const scale = heightM / spec.nominalM;
    const variant = extra.variant ?? rng.int(0, commonShapes(species) - 1);
    const trunk = extra.trunk ?? trunkOf({ species, variant, scale });
    let y = extra.floor ?? ground(x, z);
    if (trunk > 0.3 && extra.floor === undefined) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        y = Math.min(y, ground(x + Math.cos(a) * trunk, z + Math.sin(a) * trunk));
      }
    }
    trees.push({
      species,
      variant,
      x,
      y: extra.floor ?? y - 0.06,
      z,
      rotation: extra.rotation ?? rng.range(0, TAU),
      tilt: extra.tilt ?? rng.range(-0.03, 0.03),
      scale,
      tone: rng.next(),
      ...(extra.landmarkId ? { landmarkId: extra.landmarkId } : {}),
    });
    trunks.push(trunk);
  };

  /** A distance from the fire. `pull` under a half crowds the edge of the clearing. */
  const outward = (from: number, to: number, pull: number): number => from + (to - from) * Math.pow(rng.next(), pull);

  /** Tries for `count` trees, giving up on any one after a few goes. */
  const scatter = (count: number, tries: number, attempt: () => boolean): void => {
    for (let i = 0; i < count; i++) {
      for (let t = 0; t < tries; t++) if (attempt()) break;
    }
  };

  const heightIn = (kit: WoodKit, low = 0, high = 1): number =>
    kit.minHeight + (kit.maxHeight - kit.minHeight) * rng.range(low, high);

  /* --- The named ones, which everything else keeps clear of ---------------- */

  for (const landmark of options.landmarks ?? []) {
    plantLandmark(landmark, { stand, ground, wanted, other: (id) => options.landmarks?.find((one) => one.id === id) });
  }

  /* --- The big ones first --------------------------------------------------- */

  const cedar = wanted.get('redcedar');
  if (cedar) {
    scatter(countOf('redcedar'), 40, () => {
      const height = heightIn(cedar);
      const trunk = SPECIES_SPEC.redcedar.trunkM * (height / SPECIES_SPEC.redcedar.nominalM);
      const bearing = rng.range(0, TAU);
      const at = outward(9, reach, 0.6);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('redcedar', x, z, { trunk, spacing: 8.5, from: CLEARING_M + 0.4 })) return false;
      stand('redcedar', x, z, height, { variant: rng.chance(0.3) ? 1 : 0, tilt: rng.range(-0.012, 0.012) });
      return true;
    });
  }

  const cottonwood = wanted.get('cottonwood');
  if (cottonwood && basin) {
    // "Three of them along the bend." The one the camp is built round is a
    // landmark and is already down; these are the others.
    const standing = trees.filter((tree) => tree.species === 'cottonwood').length;
    const sides = [-1, 1, 0].slice(0, 3 - standing);
    for (const side of sides) {
      // Further along it, if there is something on that side to be seen past, and
      // on the other side if there is no seeing past it from anywhere on this one.
      // And then, for want of anywhere else, further back from the water.
      let tries = 0;
      scatter(1, 120, () => {
        const way = tries % 60 < 30 ? side : -side;
        const [x, z] = shorePoint(basin, way * rng.range(12, Math.min(36, 22 + (tries % 30))), -rng.range(2, tries < 60 ? 6 : 16));
        tries += 1;
        const height = heightIn(cottonwood, 0.3);
        const trunk = SPECIES_SPEC.cottonwood.trunkM * (height / SPECIES_SPEC.cottonwood.nominalM);
        if (!fits('cottonwood', x, z, { trunk, spacing: 10, closesGap: true })) return false;
        stand('cottonwood', x, z, height);
        return true;
      });
    }
  }

  const cypress = wanted.get('cypress');
  if (cypress) {
    scatter(countOf('cypress'), 24, () => {
      const height = heightIn(cypress);
      const trunk = SPECIES_SPEC.cypress.trunkM * (height / SPECIES_SPEC.cypress.nominalM);
      const bearing = rng.range(0, TAU);
      const at = outward(CLEARING_M + 0.6, reach, 0.62);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      // In the water as readily as out of it: "going straight into the water".
      if (!fits('cypress', x, z, { trunk, spacing: 4, wade: true, closesGap: floods(basin, x, z, ground(x, z)) && at > 13 })) return false;
      stand('cypress', x, z, height, { tilt: rng.range(-0.02, 0.02) });
      return true;
    });
  }

  /* --- The wood itself ------------------------------------------------------ */

  const nurse = wanted.get('nurse_log');
  if (nurse) {
    scatter(6, 40, () => {
      const scale = rng.range(0.8, 1.2);
      const bearing = rng.range(0, TAU);
      const at = outward(9.5, reach - 2, 0.7);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('nurse_log', x, z, { trunk: 2.6 * scale, spacing: 9, closesGap: true })) return false;
      // Lying across the view rather than along it, so its length can be seen.
      const rotation = -bearing + Math.PI / 2 + rng.range(-0.55, 0.55);
      const half = 4.4 * scale;
      const rise = ground(x + Math.cos(rotation) * half, z - Math.sin(rotation) * half) - ground(x - Math.cos(rotation) * half, z + Math.sin(rotation) * half);
      stand('nurse_log', x, z, SPECIES_SPEC.nurse_log.nominalM * scale, { rotation, tilt: Math.atan2(rise, half * 2), trunk: 0 });
      return true;
    });
  }

  const hemlock = wanted.get('hemlock');
  if (hemlock) {
    scatter(countOf('hemlock'), 16, () => {
      const bearing = rng.range(0, TAU);
      const at = outward(CLEARING_M + 1, reach, 0.6);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('hemlock', x, z, { trunk: 0.35, spacing: 2.8 })) return false;
      stand('hemlock', x, z, heightIn(hemlock));
      return true;
    });
  }

  const lodgepole = wanted.get('lodgepole');
  if (lodgepole) {
    scatter(countOf('lodgepole'), 14, () => {
      const bearing = rng.range(0, TAU);
      const at = outward(CLEARING_M, reach, 0.6);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('lodgepole', x, z, { trunk: 0.25, spacing: 1.7 })) return false;
      // The last shape of them is the standing dead one. One tree in nine.
      const dead = commonShapes('lodgepole') - 1;
      const variant = rng.chance(0.11) ? dead : rng.int(0, dead - 1);
      stand('lodgepole', x, z, heightIn(lodgepole), { variant });
      return true;
    });
  }

  const birch = wanted.get('paper_birch');
  if (birch) {
    scatter(Math.ceil(countOf('paper_birch') / 2), 14, () => {
      const bearing = rng.range(0, TAU);
      const at = outward(CLEARING_M + 0.6, reach, 0.6);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('paper_birch', x, z, { trunk: 0.5, spacing: 5 })) return false;
      stand('paper_birch', x, z, heightIn(birch));
      // Mostly in pairs: where one came up, so did its neighbour.
      if (rng.chance(0.7)) {
        const b = rng.range(0, TAU);
        const nx = x + Math.cos(b) * rng.range(2.6, 4.2);
        const nz = z + Math.sin(b) * rng.range(2.6, 4.2);
        if (fits('paper_birch', nx, nz, { trunk: 0.5, spacing: 2.4 })) stand('paper_birch', nx, nz, heightIn(birch));
      }
      return true;
    });
  }

  const spruce = wanted.get('black_spruce');
  if (spruce) {
    // In knots, tallest in the middle, because that is how it comes up in a bog.
    const total = countOf('black_spruce');
    let planted = 0;
    for (let knot = 0; knot < 40 && planted < total; knot++) {
      const bearing = rng.range(0, TAU);
      const at = outward(CLEARING_M + 1, reach, 0.6);
      const cx = Math.cos(bearing) * at;
      const cz = Math.sin(bearing) * at;
      const size = rng.int(3, 7);
      const tall = rng.range(0.45, 1);
      for (let i = 0; i < size && planted < total; i++) {
        const out = i === 0 ? 0 : rng.range(1.1, 3.4);
        const b = i * 2.4 + rng.range(-0.4, 0.4);
        const x = cx + Math.cos(b) * out;
        const z = cz + Math.sin(b) * out;
        if (!fits('black_spruce', x, z, { trunk: 0.16, spacing: 1.05 })) continue;
        stand('black_spruce', x, z, spruce.minHeight + (spruce.maxHeight - spruce.minHeight) * tall * (1 - out * 0.16) * rng.range(0.85, 1.05));
        planted++;
      }
    }
  }

  const aspen = wanted.get('aspen');
  if (aspen) {
    // One root, many stems: each grove is a dome, tallest in the middle.
    const total = countOf('aspen');
    const groves = 6;
    const start = rng.range(0, TAU);
    for (let g = 0; g < groves; g++) {
      const bearing = start + (g / groves) * TAU + rng.range(-0.3, 0.3);
      const at = g % 2 === 0 ? rng.range(12, 17) : rng.range(18, Math.max(19, reach - 8));
      const spread = rng.range(3.6, 6);
      const share = Math.round(total / groves);
      scatter(share, 10, () => {
        const out = spread * Math.sqrt(rng.next());
        const b = rng.range(0, TAU);
        const x = Math.cos(bearing) * at + Math.cos(b) * out * 1.3;
        const z = Math.sin(bearing) * at + Math.sin(b) * out;
        if (!fits('aspen', x, z, { trunk: 0.14, spacing: 0.9, closesGap: true })) return false;
        const dome = 1 - 0.62 * (out / spread) ** 2;
        stand('aspen', x, z, aspen.minHeight + (aspen.maxHeight - aspen.minHeight) * dome * rng.range(0.8, 1.05));
        return true;
      });
    }
  }

  const flagged = wanted.get('flagged_spruce');
  if (flagged) {
    const sea = basin?.bearing ?? 0;
    scatter(countOf('flagged_spruce'), 20, () => {
      const bearing = sea + Math.PI + rng.range(-1.75, 1.75);
      const at = outward(CLEARING_M + 1, reach, 0.6);
      const x = Math.cos(bearing) * at;
      const z = Math.sin(bearing) * at;
      if (!fits('flagged_spruce', x, z, { trunk: 0.24, spacing: 2.6 })) return false;
      // Built leaning along its own +X, and turned so that is away from the sea.
      const rotation = Math.atan2(Math.sin(sea), -Math.cos(sea)) + rng.range(-0.22, 0.22);
      stand('flagged_spruce', x, z, heightIn(flagged), { rotation, tilt: 0 });
      return true;
    });
  }

  const solitary = (species: SpeciesId, total: number, from: number, spacing: number): void => {
    const kit = wanted.get(species);
    if (!kit) return;
    // Spread by the golden angle and then moved a little. Rolled freely, eight
    // of anything arrive as a clump and a gap, and each of these was "placed".
    const start = rng.range(0, TAU);
    for (let i = trees.filter((tree) => tree.species === species).length; i < total; i++) {
      scatter(1, 24, () => {
        const bearing = start + i * 2.4 + rng.range(-0.3, 0.3);
        const at = from + (radius - 2 - from) * Math.sqrt((i + 0.6) / total) + rng.range(-2, 2);
        const x = Math.cos(bearing) * at;
        const z = Math.sin(bearing) * at;
        if (!fits(species, x, z, { trunk: 0.3, spacing, closesGap: true })) return false;
        stand(species, x, z, heightIn(kit, 0.15));
        return true;
      });
    }
  };
  // "There are nine of them within the site's radius and each one is
  // individually placed."
  solitary('survivor_pine', 9, 8, 5);
  solitary('dead_juniper', 8, 7.5, 7);

  /* --- And what grows low ---------------------------------------------------- */

  const fir = wanted.get('young_fir');
  if (fir) {
    // "Their only job is to hide the edges of the walkable area without a
    // wall." So most of them stand at the edge, and the rest come up where a
    // gap lets the light in.
    const total = Math.round(78 * area);
    let planted = 0;
    for (let patch = 0; patch < 60 && planted < total; patch++) {
      const bearing = rng.range(0, TAU);
      const at = rng.chance(0.55) ? rng.range(radius - 7, reach - 1) : outward(9, radius - 4, 0.7);
      const size = rng.int(2, 5);
      for (let i = 0; i < size && planted < total; i++) {
        const b = rng.range(0, TAU);
        const out = i === 0 ? 0 : rng.range(0.9, 2.4);
        const x = Math.cos(bearing) * at + Math.cos(b) * out;
        const z = Math.sin(bearing) * at + Math.sin(b) * out;
        if (!fits('young_fir', x, z, { trunk: 0, spacing: 0.8, brush: 0.8, from: 8, closesGap: true })) continue;
        stand('young_fir', x, z, heightIn(fir));
        planted++;
      }
    }
  }

  const fringe = (species: SpeciesId, count: number, inland: readonly [number, number], opening: number): void => {
    const kit = wanted.get(species);
    if (!kit || !basin) return;
    scatter(count, 12, () => {
      // Left open where the player walks down to the water, and where the fire
      // looks out over it: "a room with one wall missing".
      const across = rng.range(opening, reach) * (rng.chance(0.5) ? 1 : -1);
      const [x, z] = shorePoint(basin, across, rng.range(inland[0], inland[1]));
      if (!fits(species, x, z, { trunk: 0, spacing: 0.9, brush: 0.9, from: 6, closesGap: true })) return false;
      stand(species, x, z, heightIn(kit));
      return true;
    });
  };
  fringe('alder', 38, [-2.4, 0.8], 5.5);
  fringe('willow', 40, [-2.8, 0.8], 4.5);

  /* --- What the walkable world bumps into ----------------------------------- */

  const obstacles: Obstacle[] = [];
  trees.forEach((tree, i) => {
    if (Math.hypot(tree.x, tree.z) > radius + 3) return;
    if (tree.species === 'nurse_log') {
      // A log is not a circle. Five of them in a row is near enough to one.
      for (let k = -2; k <= 2; k++) {
        const along = k * 1.9 * tree.scale;
        obstacles.push({
          id: `log-${i}-${k + 2}`,
          x: tree.x + Math.cos(tree.rotation) * along,
          z: tree.z - Math.sin(tree.rotation) * along,
          radius: 0.72 * tree.scale,
        });
      }
      return;
    }
    // What there is to walk into of the hollow one is in `landmarkModels.ts`, with what there is not.
    if (tree.species === 'redcedar' && tree.variant === HOLLOW_CEDAR) return;
    const trunk = trunks[i] as number;
    if (trunk > 0) obstacles.push({ id: `trunk-${i}`, x: tree.x, z: tree.z, radius: trunk });
  });

  return { trees, obstacles, windows };
}

/** A point by the water: `across` along the shore, `out` past the edge of it. */
function shorePoint(basin: WaterBasin, across: number, out: number): [number, number] {
  const c = Math.cos(basin.bearing);
  const s = Math.sin(basin.bearing);
  const along = basin.distanceM + out;
  return [c * along - s * across, s * along + c * across];
}

/** Whatever there is to say about one of them that is not as the rest of its kind are. */
interface Extra {
  readonly variant?: number;
  readonly rotation?: number;
  readonly tilt?: number;
  readonly landmarkId?: string;
  readonly trunk?: number;
  /** How high it stands, for one that is not sunk to the lowest ground there is under it. */
  readonly floor?: number;
}

interface LandmarkTools {
  stand: (species: SpeciesId, x: number, z: number, heightM: number, extra?: Extra) => void;
  ground: (x: number, z: number) => number;
  wanted: ReadonlyMap<SpeciesId, WoodKit>;
  /** Another of them, for one that has to be so high over what that is on. */
  other: (id: string) => { readonly x: number; readonly z: number } | undefined;
}

/** The trees the catalogue gives names to. */
function plantLandmark(
  landmark: { readonly id: string; readonly x: number; readonly z: number; readonly rotation: number },
  { stand, ground, wanted, other }: LandmarkTools,
): void {
  const { id, x, z } = landmark;
  // The landmark faces the fire. In a shape's own terms that is a yaw that
  // takes its +X there.
  const towardFire = -landmark.rotation;
  switch (id) {
    case 'leaning_snag': {
      // "A dead pine caught in the crotch of a living one, at maybe fifteen
      // degrees. It creaks in wind and never falls."
      const across = landmark.rotation + Math.PI / 2;
      const from = outOfFrame(landmark, SNAG.aside, 0);
      stand('lodgepole', x, z, 17, { variant: 0, landmarkId: id });
      stand('lodgepole', from.x, from.z, SNAG.tallM, {
        variant: SPLIT_PINE,
        rotation: -across,
        // Tipping +X down, toward the tree that caught it.
        tilt: -SNAG.leans,
        landmarkId: id,
      });
      return;
    }
    case 'the_two_cedars': {
      // "The bench sits between them. One is hollow at the base."
      const kit = wanted.get('redcedar');
      const across = landmark.rotation + Math.PI / 2;
      const apart = HOLLOW.aside;
      stand('redcedar', x + Math.cos(across) * apart, z + Math.sin(across) * apart, kit?.maxHeight ?? 58, { variant: 0, rotation: towardFire, tilt: 0, landmarkId: id });
      const north = outOfFrame(landmark, apart, 0);
      const inIt = outOfFrame(landmark, apart, HOLLOW.middle);
      stand('redcedar', north.x, north.z, HOLLOW.tallM, { variant: HOLLOW_CEDAR, rotation: towardFire, tilt: 0, landmarkId: id, floor: ground(inIt.x, inIt.z) });
      return;
    }
    case 'the_cottonwood':
      // "Three metres through, with a limb reaching out over the fire ring."
      stand('cottonwood', x, z, wanted.get('cottonwood')?.maxHeight ?? 26, { variant: 0, rotation: towardFire, tilt: 0, landmarkId: id });
      return;
    case 'bent_pine': {
      // "Standing over both": the fire, and the box that is to this side of it.
      // What is on it has to be as high over the bench there whatever it is rooted in.
      const tub = other('the_tub');
      const floor = tub ? { floor: ground(tub.x, tub.z) + LEDGE.high - LEDGE.at[1] - LEDGE.over } : {};
      stand('survivor_pine', x, z, SPECIES_SPEC.survivor_pine.nominalM, { variant: BOWED_PINE, rotation: towardFire + LEDGE.turned, tilt: 0, landmarkId: id, ...floor });
      return;
    }
    case 'gauge_board': {
      // One of them right behind it, for what is on the one to be seen on the
      // other. Not on the side that the platform is, or it is in front of the boat.
      const beside = outOfFrame(landmark, 0.72 * Math.sign(Math.sin(landmark.rotation - TRAIL_BEARING)), -GAUGE.outM - 1.25);
      stand('cypress', beside.x, beside.z, 15.5, { variant: 1, tilt: 0 });
      return;
    }
    case 'portage_sign':
      // "Nailed to a birch": the birch, which the sign is on the front of.
      stand('paper_birch', x - Math.cos(landmark.rotation) * 0.15, z - Math.sin(landmark.rotation) * 0.15, 9.5, { variant: LONE_BIRCH, tilt: 0 });
      return;
    case 'canoe_rest':
      // "Two poles lashed between two birches."
      for (const side of [-1, 1]) {
        const across = landmark.rotation + Math.PI / 2;
        const back = 0.305;
        stand('paper_birch', x + Math.cos(across) * side * (CANOE_REST_M / 2) - Math.cos(landmark.rotation) * back, z + Math.sin(across) * side * (CANOE_REST_M / 2) - Math.sin(landmark.rotation) * back, side < 0 ? 10.4 : 8.8, { variant: LONE_BIRCH, tilt: 0 });
      }
      return;
    default:
  }
}
