/**
 * The line at Copperline Halt, for whichever suite is out on it.
 *
 * Balancing is a matter of seeing which way it is going and doing something
 * about it, so that is what these do, by whatever they have for it. Nothing
 * here reaches in and holds anybody up.
 */

import { expect, type Page } from '@playwright/test';
import * as THREE from 'three';
import { offLine, terrainHeight } from '@somemore/sim';
import { LINE, railTop } from '../apps/web/src/scene/line.js';
import type {} from '../apps/web/src/testHandle.js';

/** So far along it, and so far to the side of the middle, looking out along it or back or any other way. */
export async function onTheLine(page: Page, along: number, aside: number, facing: 'out' | 'back' | number = 'out', pitch = -0.2): Promise<void> {
  const at = offLine(LINE, along, aside);
  const way = facing === 'out' ? LINE.bearing : facing === 'back' ? LINE.bearing + Math.PI : facing;
  await page.evaluate(
    ({ at, way, pitch }) => {
      const { player } = window.__someMore!;
      Object.assign(player!.position, at);
      Object.assign(player!, { facing: way, pitch, moveTarget: null, seated: false });
    },
    { at, way, pitch },
  );
}

export interface OnTheRail {
  readonly up: boolean;
  readonly along: number;
  readonly speed: number;
  /** How far over they are, and which way that is to them: to the right is more than nothing. */
  readonly over: number;
  readonly wants: { readonly on: number; readonly weight: number };
  readonly farM: number;
  readonly joints: number;
  readonly arms: boolean;
}
export const onTheRail = (page: Page): Promise<OnTheRail> =>
  page.evaluate(() => {
    const { store, three } = window.__someMore!;
    const { on, coming, along, speed, lean, tips, way, wants, farM, joints } = store.state.ritual.rail!;
    return { up: on !== null && !coming, along, speed, over: (lean + tips * 0.35) * way, wants: { ...wants }, farM, joints, arms: three!.scene.getObjectByName('arms-out')?.visible ?? false };
  });

/** What somebody has to do it with. `weight` is -1 to the left, 1 to the right. */
export interface Balancer {
  on(going: boolean): Promise<void>;
  weight(way: -1 | 0 | 1): Promise<void>;
}

/**
 * On along it until they have gone that far or they are off it: weight to the
 * other side when it is going, and standing still when that has not been
 * enough, which is all that anybody is ever told about it.
 */
export async function walkIt(page: Page, by: Balancer, farM: number, seconds = 90): Promise<OnTheRail> {
  let [going, way] = [false, 0 as -1 | 0 | 1];
  const until = Date.now() + seconds * 1000;
  let now = await onTheRail(page);
  while (now.up && now.farM < farM && Date.now() < until) {
    const waits = Math.abs(now.over) > (going ? 0.5 : 0.12);
    if (going === waits) await by.on((going = !waits));
    const wants = Math.abs(now.over) > 0.16 ? (-Math.sign(now.over) as -1 | 1) : 0;
    if (going && wants !== way) await by.weight((way = wants));
    if (!going) way = 0;
    now = await onTheRail(page);
  }
  if (going) await by.on(false);
  return now;
}

/** Where a place on one of the rails is on the page, which is right in the middle of the top of it. */
export async function onTheTop(page: Page, along: number, side: 1 | -1): Promise<{ x: number; y: number }> {
  const { ground, view, picture } = await page.evaluate(() => {
    const { three, walkable } = window.__someMore!;
    const { camera, gl } = three!;
    camera.updateMatrixWorld();
    const { left, top, width, height } = gl.domElement.getBoundingClientRect();
    const { seed, amplitude, basin } = walkable!;
    return { ground: { seed, amplitude, basin }, view: [camera.projectionMatrix.toArray(), camera.matrixWorldInverse.toArray()] as const, picture: { left, top, width, height } };
  });
  const { x, z } = offLine(LINE, along, (side * LINE.gaugeM) / 2);
  const y = railTop((x, z) => terrainHeight(x, z, ground.seed, ground.amplitude, ground.basin), along);
  const at = new THREE.Vector3(x, y, z).applyMatrix4(new THREE.Matrix4().fromArray(view[0]).multiply(new THREE.Matrix4().fromArray(view[1])));
  const spot = { x: picture.left + ((at.x + 1) / 2) * picture.width, y: picture.top + ((1 - at.y) / 2) * picture.height };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, spot), 'nothing of the interface over it').toBe('CANVAS');
  return spot;
}
