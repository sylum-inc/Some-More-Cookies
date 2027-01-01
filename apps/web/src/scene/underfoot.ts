/**
 * What is under somebody's feet, as far as the sound of it goes.
 *
 * It was needles, wet grass or snow, by the weather, at every campsite: a mesa,
 * a salt flat and a railway platform were all the floor of the same wood.
 */

import { bankDistance, indoorsAt, standingOn, WATER_Y, type RitualState, type WalkableWorld } from '@somemore/sim';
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
