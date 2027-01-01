/**
 * What is under somebody's feet, as far as the sound of it goes.
 *
 * It was needles, wet grass or snow, by the weather, at every campsite: a mesa,
 * a salt flat and a railway platform were all the floor of the same wood.
 */

import { bankDistance, indoorsAt, lerp, standingOn, WATER_Y, type RitualState, type WalkableWorld } from '@somemore/sim';
import { floorOf, inWeather, type FootstepMaterial } from '../audio/foley.js';
import { onTheBallast } from './line.js';

/** Any less than this and it is wet, and not in the water. */
const IN_IT_M = 0.02;

export function underfoot(ground: string | undefined, { weather, rail }: Pick<RitualState, 'weather' | 'rail'>, world: WalkableWorld, { x, y, z }: { readonly x: number; readonly y: number; readonly z: number }): FootstepMaterial {
  const { basin } = world;
  if (basin && y < WATER_Y - IN_IT_M && bankDistance(basin, x, z) < 0.4) return 'water';
  const deck = standingOn(world, x, z, y + 0.05);
  const under = indoorsAt(world.indoors, x, z, y);
  // What has crumbled off the inside of a tree is dust, whatever there is outside it.
  const floor = deck?.of === 'boards' ? 'woodDeck' : deck?.of === 'snow' ? 'snow' : deck && deck.of !== 'earth' ? 'rock' : under?.of === 'tree' ? 'dust' : rail && onTheBallast(x, z) ? 'gravel' : floorOf(ground);
  return under ? floor : inWeather(floor, weather);
}

type Spot = { readonly x: number; readonly y: number; readonly z: number };

/** A step is the length of a leg, and a board is the width of a hand. */
const LOOKED_AT_M = 0.07;
/** And this is no step: they were put there. */
const NO_STEP_M = 1.5;

/** Whether that step was over a board that creaks, whether or not a foot came down on it. One that did was heard then, and not again on the way off it. */
export function creaksUnder(world: WalkableWorld, from: Spot, to: Spot): boolean {
  const long = Math.hypot(to.x - from.x, to.z - from.z);
  if (long > NO_STEP_M || !world.decks?.some(({ creaks }) => creaks)) return false;
  const loose = (t: number): boolean => standingOn(world, lerp(from.x, to.x, t), lerp(from.z, to.z, t), lerp(from.y, to.y, t) + 0.05)?.creaks === true;
  const pieces = Math.ceil(long / LOOKED_AT_M) + 1;
  return !loose(0) && Array.from({ length: pieces }, (_, i) => (i + 1) / pieces).some(loose);
}
