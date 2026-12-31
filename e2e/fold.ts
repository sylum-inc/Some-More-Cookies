/**
 * The wall of the sheepfold at Foxglove Fells, for whichever suite has an ear
 * to it.
 *
 * Every gap in it is somewhere on the picture, so a finger can be put there.
 */

import type { Page } from '@playwright/test';
import * as THREE from 'three';
import { besideWall, terrainHeight, type PlacedLandmark } from '@somemore/sim';
import { onTheFace } from '../apps/web/src/scene/listening.js';
import type {} from '../apps/web/src/testHandle.js';

const theFold = (page: Page): Promise<PlacedLandmark> =>
  page.evaluate(() => {
    const { landmarks, options } = window.__someMore!.store.state.ritual;
    return JSON.parse(JSON.stringify(landmarks.find(({ id }) => id === options.world.listening!.at))) as never;
  });

/** Beside it, so far along and so far out from the stones, and looking at them. */
export async function besideTheFold(page: Page, along = 1.4, out = 1.1): Promise<void> {
  const fold = await theFold(page);
  const [at, wall] = [besideWall(fold, along, out), besideWall(fold, along, 0)];
  await page.evaluate(({ at, wall }) => {
    const { player } = window.__someMore!;
    Object.assign(player!.position, at);
    Object.assign(player!, { facing: Math.atan2(wall.z - at.z, wall.x - at.x), pitch: -0.3, moveTarget: null, seated: false });
  }, { at, wall });
}

/** Where places on the face of it are on the page of the browser: metres along the wall and up it. */
export async function onTheStones(page: Page, places: readonly (readonly [along: number, up: number])[]): Promise<{ x: number; y: number }[]> {
  const fold = await theFold(page);
  const { ground, view, picture } = await page.evaluate(() => {
    const { three, walkable } = window.__someMore!;
    const { camera, gl } = three!;
    camera.updateMatrixWorld();
    const { left, top, width, height } = gl.domElement.getBoundingClientRect();
    const { seed, amplitude, basin } = walkable!;
    return { ground: { seed, amplitude, basin }, view: [camera.projectionMatrix.toArray(), camera.matrixWorldInverse.toArray()] as const, picture: { left, top, width, height } };
  });
  const through = new THREE.Matrix4().fromArray(view[0]).multiply(new THREE.Matrix4().fromArray(view[1]));
  const face = onTheFace(fold, (x, z) => terrainHeight(x, z, ground.seed, ground.amplitude, ground.basin));
  return places.map(([along, up]) => {
    const { x, y } = new THREE.Vector3(...face(along, up, 0)).applyMatrix4(through);
    return { x: picture.left + ((x + 1) / 2) * picture.width, y: picture.top + ((1 - y) / 2) * picture.height };
  });
}
