import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { A_CUT, createSwing, drawOnly, lookedFrom, LONGEST, MEMORY_S, swingGeometry, swingOn, type Swing } from '../src/render/swing.js';

const UP = new THREE.Vector3(0, 1, 0);
const facing = (yaw: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(UP, yaw);

/** Turns at `rate` radians a second for `seconds`, so many frames to each. */
function turnAt(rate: number, seconds: number, fps: number): { swing: Swing; much: number; yaw: number } {
  const swing = createSwing();
  swingOn(swing, facing(0), 1 / fps);
  let much = 0;
  const frames = Math.round(seconds * fps);
  for (let i = 1; i <= frames; i += 1) much = swingOn(swing, facing((rate * i) / fps), 1 / fps);
  return { swing, much, yaw: (rate * frames) / fps };
}

describe('the streaks a turn leaves', () => {
  it('are not there for somebody standing still, or looking slowly about', () => {
    expect(turnAt(0, 1, 60).much).toBe(0);
    expect(turnAt(0.2, 1, 60).much).toBe(0);
    expect(turnAt(1.5, 1, 60).much).toBeGreaterThan(0.9);
  });

  it('are as long on a slow machine as on a fast one', () => {
    for (const fps of [12, 30, 60, 144]) {
      expect(turnAt(2.5, 1, fps).swing.behind.length(), `${fps} frames a second`).toBeCloseTo(2.5 * MEMORY_S, 2);
    }
  });

  it('do not get any longer than the picture can carry, and are gone soon after', () => {
    const { swing, yaw } = turnAt(9, 0.6, 60);
    expect(swing.behind.length()).toBeCloseTo(LONGEST, 5);
    let much = 1;
    for (let i = 0; i < 24; i += 1) much = swingOn(swing, facing(yaw), 1 / 60);
    expect(much).toBe(0);
  });

  it('do not join two pictures that have a cut between them', () => {
    const { swing, yaw } = turnAt(2, 1, 60);
    expect(swingOn(swing, facing(yaw + A_CUT + 0.2), 1 / 60)).toBe(0);
    expect(swingOn(swing, facing(yaw + A_CUT + 0.2), 1 / 60)).toBe(0);
  });

  it('lie on the side a thing has come from', () => {
    // Turning left, which is up in three's terms, everything goes across to the
    // right. The middle of the picture was over what is now to the right of it.
    const { swing } = turnAt(2.5, 1, 60);
    const was = new THREE.Vector3(0, 0, -1).applyMatrix3(lookedFrom(swing, new THREE.Matrix3()));
    expect(was.x).toBeCloseTo(Math.sin(2.5 * MEMORY_S), 2);
    expect(Math.abs(was.y)).toBeLessThan(1e-6);
    // And looking straight up there is nowhere for it to have come from: it is
    // what they are turning about.
    const overhead = new THREE.Vector3(0, 1, 0).applyMatrix3(lookedFrom(swing, new THREE.Matrix3()));
    expect(overhead.distanceTo(UP)).toBeLessThan(1e-6);
  });
});

describe('what there is to draw', () => {
  it('is only the half that is wanted', () => {
    const geometry = swingGeometry();
    const range = (streaks: boolean, flare: boolean): readonly [number, number] => {
      drawOnly(geometry, streaks, flare);
      return [geometry.drawRange.start, geometry.drawRange.count];
    };
    const all = geometry.index!.count;
    expect(range(true, false)).toEqual([0, 6]);
    expect(range(false, true)).toEqual([6, all - 6]);
    expect(range(true, true)).toEqual([0, all]);
    expect(range(false, false)[1]).toBe(0);
  });
});
