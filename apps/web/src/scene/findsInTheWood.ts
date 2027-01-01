/**
 * Where the things to find are that are on a tree, and not on anything that
 * somebody built: which of the trees, which side of it, and where somebody
 * stands to look at it.
 *
 * No two campsites have the same wood, so this is worked out from the one that
 * has been planted, and not written down.
 */

import * as THREE from 'three';
import { angleDelta, bankDistance, vec3, type Curio, type Obstacle, type WaterBasin } from '@somemore/sim';
import { trunkAt } from '../render/flora.js';
import { LEDGE } from '../render/measures.js';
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

const ON_A_TREE: Readonly<Record<string, (grown: Grown) => Where | null>> = {
  cs_missing_arrow: prisedOff,
  ab_ravens_shelf: overTheBench,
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
