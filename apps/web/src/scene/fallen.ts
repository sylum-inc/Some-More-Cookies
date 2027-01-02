/**
 * The trees that have come down, out where there is nothing else.
 *
 * Between the log you sit on and the treeline there is flat ground and a few
 * rocks, and the eye went fire, then nothing, then trees. A wood this old has
 * trees down in it, and a trunk is the ideal thing to put there: it lies across
 * the view rather than along it, and it is the one object in a forest whose
 * length tells you how far away it is.
 *
 * Only where there is a wood for them to have fallen out of. There were seven
 * at every campsite, the salt flat among them.
 */

import { Rng, hashString, mixSeeds, type Obstacle } from '@somemore/sim';
import type { Wood } from './wood.js';

/** The one trunk that is drawn, at a scale of one. */
export const TRUNK = { lengthM: 2.6, radiusM: 0.19 } as const;

/** Higher than somebody steps over without looking, metres. */
export const A_STEP_M = 0.4;

export interface Trunk {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY: number;
  readonly scale: number;
}

export interface FallenOptions {
  readonly seed: number;
  readonly wood: Wood | null;
  readonly ground: (x: number, z: number) => number;
  /** Whether something this wide could lie there: not in the water, not on the path. */
  readonly free: (x: number, z: number, radius: number) => boolean;
}

/** As far out as they lie: past where people sit, and short of the trees nobody walks to. */
const NEAREST_M = 18.7;
const FARTHEST_M = 32.3;

/** Points along a trunk, its middle first. */
function along({ x, z, rotationY, scale }: Omit<Trunk, 'y'>, every: number): { x: number; z: number }[] {
  const half = (TRUNK.lengthM * scale) / 2;
  const each = Math.ceil(half / every);
  return Array.from({ length: each * 2 + 1 }, (_, i) => {
    const out = ((i - each) / each) * half;
    return { x: x + Math.cos(rotationY) * out, z: z - Math.sin(rotationY) * out };
  });
}

export function layTrunks({ seed, wood, ground, free }: FallenOptions): Trunk[] {
  const standing = wood?.trees.length ?? 0;
  if (!wood || standing < 12) return [];
  // The rainforest's own fallen giants are planted with its trees, and leave
  // less room for these.
  const wanted = wood.trees.some((tree) => tree.species === 'nurse_log') ? 2 : Math.min(7, Math.ceil(standing / 14));
  const rng = new Rng(mixSeeds(seed, hashString('fallen')));
  const down: Trunk[] = [];
  for (let attempt = 0; attempt < wanted * 16 && down.length < wanted; attempt++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(NEAREST_M, FARTHEST_M);
    const trunk = {
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      // Across the view, plus a wide wobble: exactly across it seven times
      // reads as a fence. A turn about +Y takes +X towards -Z, hence the minus.
      rotationY: -(angle + Math.PI / 2) + rng.range(-0.75, 0.75),
      scale: rng.range(0.8, 2.3),
    };
    const thick = TRUNK.radiusM * trunk.scale;
    const clear = along(trunk, 0.6).every(
      (at) =>
        free(at.x, at.z, thick + 0.2) &&
        wood.obstacles.every((tree) => Math.hypot(tree.x - at.x, tree.z - at.z) > tree.radius + thick),
    );
    // Sunk slightly: one that has lain there for years is into the duff.
    if (clear) down.push({ ...trunk, y: ground(trunk.x, trunk.z) - 0.06 });
  }
  return down;
}

/** What you walk into: a row of circles, near enough to a log, if it is too big to step over. */
export function trunksInTheWay(trunks: readonly Trunk[]): Obstacle[] {
  return trunks.flatMap((trunk, i) => {
    const radius = TRUNK.radiusM * trunk.scale;
    if (radius * 2 - 0.06 < A_STEP_M) return [];
    return along(trunk, 0.4).map(({ x, z }, k) => ({ id: `fallen-${i}-${k}`, x, z, radius }));
  });
}
