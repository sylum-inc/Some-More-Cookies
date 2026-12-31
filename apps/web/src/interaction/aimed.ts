/**
 * What a press is on.
 *
 * A browser says that a finger came up, and then, once it has made up its mind
 * what that was, that there was a click. In between there can be a picture. By
 * then the first of the two has them walking over to whatever it was, and the
 * click was aimed from wherever that had got them to: somebody who had pressed
 * the torch on the log had pressed the log.
 *
 * So a click is where the press was, looked at from where they pressed it from.
 */

import type { ComputeFunction } from '@react-three/fiber';
import { Ray } from 'three';

/** Moved further than this in between, pixels, and it was not a press on any one thing. */
const STILL_PX = 11;

export function aimedWhenPressed(): ComputeFunction {
  const ray = new Ray();
  let pressed: { readonly x: number; readonly y: number } | null = null;
  return (event, { pointer, raycaster, camera, size }) => {
    const { offsetX: x, offsetY: y, type } = event;
    pointer.set((x / size.width) * 2 - 1, 1 - (y / size.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    if (type === 'pointerdown') {
      ray.copy(raycaster.ray);
      pressed = { x, y };
    } else if (type === 'click' && pressed && Math.hypot(x - pressed.x, y - pressed.y) <= STILL_PX) raycaster.ray.copy(ray);
  };
}
