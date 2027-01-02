/**
 * Where the radio is put down, by somebody who has it with them.
 *
 * At several campsites what comes in goes by where the set is: "reception is a
 * place you walk to rather than a thing you tune for". For as long as it stood
 * on the log and nowhere else, there was nowhere to walk to.
 */

import { offTheWater } from './haunts.js';
import { footing, standingOn, type PlayerState, type WalkableWorld } from './locomotion.js';
import { wrapAngle } from './math.js';
import type { RadioPlace } from './radio.js';

/** As near as this to where it was when they came, it goes back there, metres. */
const HOME_AGAIN_M = 1.6;
/** Half of it, from side to side and with a little round it. */
const HALF_M = 0.15;
/** In front of their feet, and then a bit to either side of that. */
const TRIES = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3].flatMap((aside) => [0.7, 0.5].map((out) => [aside, out] as const));

/**
 * In front of them and turned to them, where it stands level and dry. Null where
 * there is no room for that, and then they keep it.
 */
export function placeForRadio({ position, facing }: PlayerState, world: WalkableWorld, home: RadioPlace): RadioPlace | null {
  if (Math.hypot(home.x - position.x, home.z - position.z) < HOME_AGAIN_M) return home;
  const feet = footing(world, position.x, position.z, position.y);
  for (const [aside, out] of TRIES) {
    const bearing = facing + aside;
    const [cx, cz] = [Math.cos(bearing), Math.sin(bearing)];
    const [x, z] = [position.x + cx * out, position.z + cz * out];
    const y = footing(world, x, z, feet);
    const corners = [-HALF_M, HALF_M].map((k) => footing(world, x - cz * k, z + cx * k, feet));
    const isLevel = Math.abs(y - feet) < 0.3 && corners.every((corner) => Math.abs(corner - y) < 0.05);
    const isDry = standingOn(world, x, z, feet) !== null || !world.basin || offTheWater(world, x, z) > 0.2;
    const isClear = world.obstacles.every((thing) => Math.hypot(thing.x - x, thing.z - z) > thing.radius + HALF_M);
    if (isLevel && isDry && isClear) return { x, y, z, facing: wrapAngle(bearing + Math.PI) };
  }
  return null;
}
