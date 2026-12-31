/**
 * The book in the tin at Meltwater Cirque, for whichever suite has it open.
 *
 * What is drawn in it is drawn on the picture as well, dot for dot, so whether
 * a pencil has left a mark is something that can be looked at.
 */

import type { Page } from '@playwright/test';
import { PAGE, ROOM } from '@somemore/sim';
import { DOT_M } from '../apps/web/src/render/register.js';
import type {} from '../apps/web/src/testHandle.js';

/** Beside the tin, and facing it. */
export async function besideTheTin(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { store, player } = window.__someMore!;
    const { landmarks, options } = store.state.ritual;
    const tin = landmarks.find(({ id }) => id === options.world.register!.at)!;
    const from = Math.hypot(tin.x, tin.z);
    // On the side of it that the fire is on.
    Object.assign(player!.position, { x: tin.x - (tin.x / from) * 0.85, z: tin.z - (tin.z / from) * 0.85 });
    Object.assign(player!, { facing: Math.atan2(tin.z, tin.x), pitch: -0.5, moveTarget: null, seated: false });
  });
}

/**
 * Where a place on the right-hand page is on the page of the browser: dots from
 * the left of what there is to draw on, and down from the top of it.
 */
export async function onThePaper(page: Page, places: readonly (readonly [x: number, y: number])[]): Promise<{ x: number; y: number }[]> {
  return page.evaluate(
    ([places, { left, top, tall, dot }]) => {
      const { scene, camera, gl } = window.__someMore!.three!;
      const lap = scene.getObjectByName('open-register')!.children[0]!;
      lap.updateWorldMatrix(true, false);
      const { left: from, top: down, width, height } = gl.domElement.getBoundingClientRect();
      return places.map(([x, y]) => {
        const at = camera.position.clone().set((left + x + 0.5) * dot, (tall - top - y - 0.5) * dot, 0).applyMatrix4(lap.matrixWorld).project(camera);
        return { x: from + ((at.x + 1) / 2) * width, y: down + ((1 - at.y) / 2) * height };
      });
    },
    [places, { left: ROOM.left, top: ROOM.top, tall: PAGE.tall, dot: DOT_M }] as const,
  );
}

/** How light the picture is at each of those, 0 to 255. A dot of the paper is one of the picture. */
export async function lightOnThePaper(page: Page, places: readonly (readonly [x: number, y: number])[]): Promise<number[]> {
  const spots = await onThePaper(page, places);
  return page.evaluate((spots) => {
    const { gl, scene, camera } = window.__someMore!.three!;
    const { left, top, width, height } = gl.domElement.getBoundingClientRect();
    gl.render(scene, camera);
    const context = gl.getContext();
    return spots.map(({ x, y }) => {
      const seen = new Uint8Array(4);
      context.readPixels(Math.floor(((x - left) / width) * context.drawingBufferWidth), Math.floor((1 - (y - top) / height) * context.drawingBufferHeight), 1, 1, context.RGBA, context.UNSIGNED_BYTE, seen);
      return (seen[0]! + seen[1]! + seen[2]!) / 3;
    });
  }, spots);
}
