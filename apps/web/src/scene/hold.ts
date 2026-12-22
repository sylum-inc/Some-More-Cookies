/**
 * Where a thing in the player's hand is.
 *
 * From the eye and not from the world: the machine is finished standing at the
 * machine, a s'more is eaten wherever they happen to be, and both have to keep
 * up with their feet.
 */

import { eyePosition, vec3, type PlayerState } from '@somemore/sim';
import { NO_SWING, type HeldSwing } from './cameraMotion.js';

/** Reused so holding a sandwich allocates nothing per frame. */
const holdScratch = vec3(0, 0, 0);

/** Where a thing in your hand is, from the eye: metres out, down and to the right. */
export interface Hold {
  readonly reach: number;
  readonly below: number;
  readonly aside: number;
}
/** Held up to be looked at. Below the eye and to one side: hands are not on your forehead. */
export const HELD_OUT: Hold = { reach: 0.3, below: 0.112, aside: 0.062 };
/** And at the mouth, which is as close as it gets. */
export const HELD_TO_EAT: Hold = { reach: 0.165, below: 0.078, aside: 0.008 };

/**
 * How far to the side to hold it in a frame this shape.
 *
 * A phone held upright shows nine centimetres either side of the middle at
 * arm's length, and six of those to the right put half the s'more and all of
 * the hand off the edge of the glass. So it is held where there are eleven
 * left on that side, which is a s'more and the hand as far as the palm.
 */
export function asideFor(fov: number, aspect: number): number {
  const half = HELD_OUT.reach * Math.tan((fov * Math.PI) / 360) * aspect;
  return Math.max(-0.03, Math.min(HELD_OUT.aside, half - 0.115));
}

/**
 * Where the sandwich is held while being inspected and eaten.
 *
 * In your hands, which sounds obvious and was not the case. It used to be a
 * fixed point in the world, a metre and a third out from the pit on a fixed
 * bearing — chosen when the camera was flown to a composed shot that framed
 * exactly that spot. The camera is the player's eyes now, and the player
 * finishes the machine standing at the machine: so the finished sandwich, the
 * whole point of the product, was hanging in the air across the clearing
 * behind them while they stood looking into an empty freezer.
 *
 * It goes in front of the person holding it, a little below the eye and a
 * little to one side, which is where a thing you are holding and looking at
 * actually is. Eating then happens wherever you happen to be standing, which
 * is what the design always said it did.
 */
export function holdPointFor(
  player: PlayerState,
  swing: HeldSwing = NO_SWING,
  hold: Hold = HELD_OUT,
  /** How far up the head is that it goes with, for a thing kept in one corner of the picture. */
  pitch = 0,
): [number, number, number] {
  const eye = eyePosition(player, holdScratch);
  const reach = hold.reach * Math.cos(pitch) + hold.below * Math.sin(pitch);
  const below = hold.below * Math.cos(pitch) - hold.reach * Math.sin(pitch);
  /*
   * The bearing the hand is on, which is not the bearing the head is on.
   *
   * An arm hangs off a body and a body has mass, so when the head snaps round
   * the hand arrives late and goes slightly too far. Modelling that as a lag
   * on the *bearing* — rather than as a wobble applied to the finished
   * position — is what makes it read as an arm: the hand keeps its distance
   * from the eye throughout and simply orbits, exactly as a hand on the end of
   * a forearm does. A positional wobble would slide it toward and away from
   * the lens instead, which reads as a lens fault, not a body.
   */
  const bearing = player.facing + swing.yaw;
  const forward = Math.cos(bearing);
  const forwardZ = Math.sin(bearing);
  return [
    eye.x + forward * reach - forwardZ * hold.aside + swing.right * -forwardZ,
    eye.y - below + swing.up,
    eye.z + forwardZ * reach + forward * hold.aside + swing.right * forward,
  ];
}
