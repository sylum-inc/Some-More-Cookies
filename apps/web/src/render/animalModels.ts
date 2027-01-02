/**
 * All of the animals, by the name their campsite calls them.
 */

import { FOUR_LEGGED } from './animalBeasts.js';
import { FEATHERED } from './animalFeathers.js';
import type { AnimalModel } from './animalMaker.js';
import { NEITHER } from './animalOthers.js';

export const ANIMALS: Readonly<Record<string, AnimalModel>> = { ...FOUR_LEGGED, ...FEATHERED, ...NEITHER };
