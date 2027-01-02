/**
 * What water does to the colour of whatever is in it: greener and darker, the
 * further down. The red in it goes first.
 *
 * What lies in a pool for good is painted that way once, when it is made. What
 * goes in and comes out again has to be asked every frame how much of it is in.
 */

import type * as THREE from 'three';
import { clamp01 } from '@somemore/sim';
import type { Ink } from './sheet.js';

/** What is left of each colour as deep down as it gets. */
const AS_DEEP_AS_IT_GETS: Ink = [0.6, 0.8, 0.78];
/** How much of that there is as soon as a thing is in at all: it is wet, and it is looked at through the top of the water. */
const AT_ONCE = 0.4;

/** How much of each colour is left, this far down as a share of that. */
export const leftOf = (channel: 0 | 1 | 2, down: number): number => 1 - (1 - AS_DEEP_AS_IT_GETS[channel]) * clamp01(down);

/** Something that is put in the water, and its own colours, which it has again once it is out. */
export class Dipped {
  private readonly own: Float32Array;
  private wet = false;

  constructor(private readonly geometry: THREE.BufferGeometry) {
    this.own = Float32Array.from(geometry.getAttribute('color').array);
  }

  /** Colours as much of it as is under `top`, where `world` has it. `deepM` is how far down it is as deep as it gets. */
  in(world: THREE.Matrix4, top: number, deepM: number): void {
    const at = this.geometry.getAttribute('position');
    const color = this.geometry.getAttribute('color');
    const { elements: m } = world;
    let wet = false;
    for (let i = 0; i < at.count; i++) {
      const down = (top - (m[1]! * at.getX(i) + m[5]! * at.getY(i) + m[9]! * at.getZ(i) + m[13]!)) / deepM;
      wet ||= down > 0;
      const much = down > 0 ? AT_ONCE + (1 - AT_ONCE) * down : 0;
      color.setXYZ(i, this.own[i * 3]! * leftOf(0, much), this.own[i * 3 + 1]! * leftOf(1, much), this.own[i * 3 + 2]! * leftOf(2, much));
    }
    // Dry, and it was dry before: there is nothing to tell the card.
    if (wet || this.wet) color.needsUpdate = true;
    this.wet = wet;
  }
}
