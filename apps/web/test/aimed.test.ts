/**
 * What a press is on, when the view of it has moved by the time it counts as one.
 */

import type { RootState } from '@react-three/fiber';
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';

import { aimedWhenPressed } from '../src/interaction/aimed.js';

function looking(): { at(type: string, x: number, y: number): Vector3; camera: PerspectiveCamera } {
  const camera = new PerspectiveCamera(60, 1, 0.05, 200);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 0.4, -1.2);
  camera.updateMatrixWorld();
  const state = { pointer: new Vector2(), raycaster: new Raycaster(), camera, size: { width: 400, height: 400 } } as unknown as RootState;
  const compute = aimedWhenPressed();
  return {
    camera,
    at: (type, offsetX, offsetY) => {
      compute({ type, offsetX, offsetY } as never, state);
      return state.raycaster.ray.at(1, new Vector3());
    },
  };
}

describe('what a press is on', () => {
  it('is what was under the finger when it went down, however far they had gone by the time it was a click', () => {
    const { at, camera } = looking();
    const pressed = at('pointerdown', 210, 180);
    at('pointerup', 210, 180);
    // The press had them walking, and a picture went by.
    camera.position.x += 0.09;
    camera.rotateY(-0.05);
    camera.updateMatrixWorld();
    expect(at('click', 211, 180).distanceTo(pressed)).toBeLessThan(1e-9);
    // Which is not where that is on the screen any more.
    expect(at('pointermove', 211, 180).distanceTo(pressed)).toBeGreaterThan(0.05);
  });

  it('is wherever it ended up, if it went anywhere', () => {
    const { at } = looking();
    const pressed = at('pointerdown', 100, 180);
    const there = at('pointermove', 300, 180);
    expect(at('click', 300, 180).distanceTo(there)).toBeLessThan(1e-9);
    expect(there.distanceTo(pressed)).toBeGreaterThan(0.3);
  });

  it('is aimed like any other with no press before it, which is what a screen reader sends', () => {
    const { at } = looking();
    expect(at('click', 300, 180).distanceTo(at('pointermove', 300, 180))).toBeLessThan(1e-9);
  });
});
