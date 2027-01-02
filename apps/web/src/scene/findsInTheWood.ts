/**
 * Where the things to find are that are on a tree, and not on anything that
 * somebody built: which of the trees, which side of it, and where somebody
 * stands to look at it.
 *
 * No two campsites have the same wood, so this is worked out from the one that
 * has been planted, and not written down.
 */

import * as THREE from 'three';
import { angleDelta, bankDistance, outOfFrame, vec3, type Curio, type Obstacle, type Vec3, type WaterBasin } from '@somemore/sim';
import { trunkAt } from '../render/flora.js';
import { SPLIT_PINE } from '../render/floraSpecies.js';
import { LEDGE, SNAG } from '../render/measures.js';
import type { PlacedFind } from './finds.js';
import { TRAIL_BEARING, treeStands, type WoodTree } from './wood.js';

/** The wood, and what else there is to walk into in it. */
export interface Grown {
  readonly seed: number;
  readonly radius: number;
  readonly basin?: WaterBasin;
  readonly trees: readonly WoodTree[];
  readonly obstacles: readonly Obstacle[];
  readonly ground: (x: number, z: number) => number;
}

type Where = Omit<PlacedFind, 'id' | 'label'>;

/** As near as anybody can stand to the edge of a campsite, and to a tree, metres. */
const INSIDE_M = 0.6;
const ROOM_M = 0.42;
/** Where a thing is that has been put up for somebody to see, over the ground that they are on. */
const AT_EYE_HEIGHT_M = 1.46;

/** The frame of something flat against a trunk: facing out from it, and the right way along. */
function against([x, y, z]: readonly [number, number, number], [nx, nz]: readonly [number, number], up: 1 | -1): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(up * nz, 0, -up * nx), new THREE.Vector3(0, up, 0), new THREE.Vector3(nx, 0, nz)).setPosition(x, y, z);
}

/**
 * "Nailed to a tree, a long way up the wrong side": as far off as there is, on
 * neither of the ways anybody goes; and on the side of the trunk that has it
 * pointing back at the bench.
 */
function prisedOff({ seed, radius, basin, trees, obstacles, ground }: Grown): Where | null {
  let [best, most]: [Where | null, number] = [null, -Infinity];
  for (const tree of trees) {
    if (tree.species !== 'hemlock') continue;
    const [far, bearing] = [Math.hypot(tree.x, tree.z), Math.atan2(tree.z, tree.x)];
    const wrong = Math.abs(angleDelta(bearing, TRAIL_BEARING));
    if (far < radius * 0.66 || wrong < 1.2) continue;
    const girth = trunkAt(tree.species, seed, tree.variant, AT_EYE_HEIGHT_M / tree.scale);
    const middle = new THREE.Vector3(...girth.at).applyMatrix4(treeStands(tree));
    const thick = girth.radius * tree.scale;
    if (thick < 0.24) continue;
    for (const side of [1, -1] as const) {
      const n = [-Math.sin(bearing) * side, Math.cos(bearing) * side] as const;
      const [x, z] = [middle.x + n[0] * (thick + 0.012), middle.z + n[1] * (thick + 0.012)];
      const stand = { x: x + n[0] * 0.7, z: z + n[1] * 0.7 };
      if (Math.hypot(stand.x, stand.z) > radius - INSIDE_M || (basin && bankDistance(basin, stand.x, stand.z) < 1)) continue;
      if (obstacles.some((thing) => Math.hypot(thing.x - stand.x, thing.z - stand.z) < thing.radius + ROOM_M)) continue;
      const score = far + 3 * wrong;
      if (score <= most) continue;
      most = score;
      const y = ground(stand.x, stand.z) + AT_EYE_HEIGHT_M;
      best = {
        at: vec3(x, y, z),
        eye: vec3(x + n[0] * 0.5, y + 0.05, z + n[1] * 0.5),
        stand,
        wide: 0.22,
        high: 0.13,
        // It was made to point to the right, so on the one side of a tree it is the other way up.
        lies: against([x, y, z], n, side === 1 ? -1 : 1),
      };
    }
  }
  return best;
}

/**
 * "A ledge in the bent pine, above head height, reachable if you stand on the
 * tub bench." On the side of it that the fire is, and somebody up on the bench
 * has that behind them.
 */
function overTheBench({ trees }: Grown): Where | null {
  const pine = trees.find(({ landmarkId }) => landmarkId === 'bent_pine');
  if (!pine) return null;
  const stands = treeStands(pine);
  const [across, up, out] = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(stands, i).normalize()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const at = new THREE.Vector3(...LEDGE.at).applyMatrix4(stands).addScaledVector(out, LEDGE.out).addScaledVector(up, LEDGE.over);
  const faces = out.clone().multiplyScalar(Math.cos(LEDGE.down)).addScaledVector(up, Math.sin(LEDGE.down));
  const eye = at.clone().addScaledVector(faces, LEDGE.away);
  return {
    at: vec3(at.x, at.y, at.z),
    eye: vec3(eye.x, eye.y, eye.z),
    stand: { x: eye.x + out.x * 0.03, z: eye.z + out.z * 0.03 },
    wide: 0.352,
    high: 0.235,
    lies: new THREE.Matrix4().makeBasis(across, faces.clone().cross(across), faces).setPosition(at),
  };
}

/** How far out from the middle of the dead one the side of it is that has split, at the split. */
const SPLIT_OUT_M = (SNAG.rings[1][1] + (SNAG.rings[2][1] - SNAG.rings[1][1]) * ((SNAG.split.up - SNAG.rings[1][0]) / (SNAG.rings[2][0] - SNAG.rings[1][0]))) * Math.cos(Math.PI / 6);
/** How far off it a person is who is looking in, and how far off the snag's name is said from, which is from in front of the other tree. */
const LOOKS_IN_M = 0.66;
const FROM_THE_OTHER_M = 2.8;

interface Split {
  /** The middle of it, which way it faces and which way up the trunk is. */
  readonly at: THREE.Vector3;
  readonly out: THREE.Vector3;
  readonly up: THREE.Vector3;
  /** Something so far up the trunk, so far towards the other tree from the middle of that, and so far out to the front. */
  readonly on: (up: number, over: number, out: number) => THREE.Vector3;
}

/** "A split in the leaning snag": on the side of the dead one of the two that the fire is on, and leaning with it. */
function splitIn(trees: readonly WoodTree[]): Split | null {
  const snag = trees.find(({ species, variant }) => species === 'lodgepole' && variant === SPLIT_PINE);
  if (!snag) return null;
  const stands = treeStands(snag);
  const [over, up, back] = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(stands, i).normalize()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const out = back.negate();
  const foot = new THREE.Vector3().setFromMatrixPosition(stands);
  const on: Split['on'] = (high, aside, front) => foot.clone().addScaledVector(up, high).addScaledVector(over, aside).addScaledVector(out, front);
  return { at: on(SNAG.split.up, 0, SPLIT_OUT_M), out, up, on };
}

/**
 * The way into that for something with four feet: from the ground on the upper side
 * of it, up that, round to the front and in, until there is none of it to be seen.
 */
export function intoTheSplit(trees: readonly WoodTree[], ground: (x: number, z: number) => number): readonly Vec3[] | null {
  const split = splitIn(trees);
  if (!split) return null;
  const { up, down } = { up: SNAG.split.up + 0.03, down: SNAG.rings[0][1] + 0.03 };
  const [foot, beside, mouth, inside] = [split.on(0, -down * 0.87, down * 0.5), split.on(up, -0.21, 0.12), split.on(up, 0, SPLIT_OUT_M + 0.01), split.on(up, 0, SPLIT_OUT_M - 0.27)].map(({ x, y, z }) => vec3(x, y, z)) as [Vec3, Vec3, Vec3, Vec3];
  foot.y = ground(foot.x, foot.z);
  return [foot, beside, mouth, inside];
}

/** What a squirrel has in there. */
function inTheSplit({ trees }: Grown): Where | null {
  const split = splitIn(trees);
  if (!split) return null;
  const { out, up } = split;
  const { down, away, under } = SNAG.split;
  const at = split.on(SNAG.split.up - under, 0, SPLIT_OUT_M);
  const eye = at.clone().addScaledVector(out, away * Math.cos(down)).setY(at.y + away * Math.sin(down));
  return {
    at: vec3(at.x, at.y, at.z),
    eye: vec3(eye.x, eye.y, eye.z),
    stand: { x: at.x + out.x * LOOKS_IN_M, z: at.z + out.z * LOOKS_IN_M },
    wide: 0.16,
    high: 0.22,
    reach: FROM_THE_OTHER_M,
    lies: new THREE.Matrix4().makeBasis(up.clone().cross(out), up, out).setPosition(split.at),
  };
}

/** Where somebody is going to stand for one of these, as far as that is known before there is a tree: nothing is to grow there. */
export const roomBeforeTrees = (landmarks: readonly { readonly id: string; readonly x: number; readonly z: number; readonly rotation: number }[]): { readonly x: number; readonly z: number; readonly radius: number }[] =>
  landmarks.filter(({ id }) => id === 'leaning_snag').map((snag) => ({ ...outOfFrame(snag, SNAG.aside - Math.sin(SNAG.leans) * SNAG.split.up, SPLIT_OUT_M + LOOKS_IN_M), radius: 0.6 }));

const ON_A_TREE: Readonly<Record<string, (grown: Grown) => Where | null>> = {
  cs_missing_arrow: prisedOff,
  ab_ravens_shelf: overTheBench,
  ph_squirrel_hoard: inTheSplit,
};

export const isOnATree = (secretId: string): boolean => secretId in ON_A_TREE;

/** All of those there are, at any campsite. */
export const ON_TREES: readonly Pick<Curio, 'secretId' | 'label'>[] = Object.keys(ON_A_TREE).map((secretId) => ({ secretId, label: '' }));

/** Each of the things there is to find tonight that is on a tree. */
export function findsInTheWood(curios: readonly Pick<Curio, 'secretId' | 'label'>[], grown: Grown): PlacedFind[] {
  return curios.flatMap(({ secretId, label }): PlacedFind[] => {
    const where = ON_A_TREE[secretId]?.(grown);
    return where ? [{ id: secretId, label, ...where, onATree: true }] : [];
  });
}
