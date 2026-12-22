/**
 * Building a s'more with a finger or a mouse.
 *
 * Press on the stump and the next piece is in the hand, under the pointer. Let
 * go of it over the plate and it is down; let go anywhere else and it is still
 * in the hand. So one drag from the packet to the stack does it, and so does a
 * tap to pick up and a tap on the plate, which is all some people can do.
 */

import type { AssemblyState } from '@somemore/sim';
import { overPlate, setDown } from '../scene/bench.js';

/** A place on the stump, in its own frame: right, and toward the player. */
export interface OnStump {
  readonly x: number;
  readonly z: number;
}
/**
 * What is under this point of the page, or null if it is not the stump.
 *
 * `held` is whether the pointer has hold of a piece, which is in the air, or is
 * on what is already down, 0..1. It is 4 cm of difference, seen from a chair.
 */
export type FindOnStump = (clientX: number, clientY: number, held?: number) => OnStump | null;

/** Pixels a press can wander and still be a tap. */
const TAP_PX = 8;
/** Pixels a dragged piece is held above a fingertip, so it can be seen. */
const CLEAR_OF_FINGER_PX = 48;
/** Metres of travel over which a piece comes back under the pointer. */
const CATCHES_UP_M = 0.03;

interface Press {
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  readonly touch: boolean;
  /** It is what picked the piece up. */
  readonly took: boolean;
  /** The furthest it has been from where it started, in pixels. */
  travelled: number;
}

export class BenchController {
  private press: Press | null = null;
  /** Where the pointer was last seen on the stump, and where that would have which piece. */
  private at: OnStump | null = null;
  private wanted: OnStump | null = null;
  private moving: AssemblyState['heldKind'] = null;

  get pressed(): boolean {
    return this.press !== null;
  }

  /** Whether this is a second finger, which is not what is holding anything. */
  isOther(pointer: number): boolean {
    return this.press !== null && this.press.pointer !== pointer;
  }

  /** A press. False if it is not on the stump, and so is somebody else's. */
  begin(
    pointer: number,
    clientX: number,
    clientY: number,
    touch: boolean,
    holding: boolean,
    find: FindOnStump,
  ): boolean {
    if (!find(clientX, clientY)) return false;
    this.press = { pointer, x: clientX, y: clientY, touch, took: !holding, travelled: 0 };
    // It comes to where it is wanted, wherever it had been left.
    this.at = null;
    this.wanted = null;
    return true;
  }

  /**
   * Where the pointer has the piece now, or null for no change.
   *
   * The model draws a piece in toward the stack while it is held still over
   * it. That is kept, and given back over the next few centimetres: put
   * straight back under the pointer, the piece shivers.
   */
  move(clientX: number, clientY: number, assembly: AssemblyState, find: FindOnStump): OnStump | null {
    const { press } = this;
    if (press) press.travelled = Math.max(press.travelled, Math.hypot(clientX - press.x, clientY - press.y));
    const clear = press?.touch ? Math.min(1, Math.max(0, press.travelled - TAP_PX) / CLEAR_OF_FINGER_PX) : 0;
    // A mouse has been carrying it. A finger that has not moved is a finger on
    // the place where it goes.
    const at = find(clientX, clientY - clear * CLEAR_OF_FINGER_PX, press?.touch ? clear : 1);
    if (!at) return null;

    const wanted = setDown(assembly, at) ?? at;
    let { x, z } = wanted;
    if (this.at && this.wanted && this.moving === assembly.heldKind) {
      const slack = Math.exp(-Math.hypot(at.x - this.at.x, at.z - this.at.z) / CATCHES_UP_M);
      x += (assembly.heldOffset.x - this.wanted.x) * slack;
      z += (assembly.heldOffset.z - this.wanted.z) * slack;
    }
    this.at = at;
    this.wanted = wanted;
    this.moving = assembly.heldKind;
    return { x, z };
  }

  /** The end of a press. True if what is in the hand goes down here. */
  end(): boolean {
    const { press, at } = this;
    this.press = null;
    if (!press || !at) return false;
    return (!press.took || press.travelled > TAP_PX) && overPlate(at);
  }

  /** The press has been taken away. Nothing is let go of. */
  cancel(): void {
    this.press = null;
    this.at = null;
    this.wanted = null;
  }
}
