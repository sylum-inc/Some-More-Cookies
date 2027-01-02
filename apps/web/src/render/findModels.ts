/**
 * The small things there are to find, by what each campsite's own file says of
 * them: what is cut into the underside of a table, and what is in a tin.
 *
 * Where each of them is, is in the landmark that it is on (`Made.find`). What is
 * in `found/` is only the thing, made for somebody with their nose to it.
 */

import type { FindModel } from './findMaker.js';
import { ASHFALL_BARRENS } from './found/ashfallBarrens.js';
import { CEDAR_SWITCHBACK, LEFT_AT_CEDAR_SWITCHBACK } from './found/cedarSwitchback.js';
import { CICADA_BOTTOMS, LEFT_AT_CICADA_BOTTOMS } from './found/cicadaBottoms.js';
import { COPPERLINE_HALT } from './found/copperlineHalt.js';
import { FOXGLOVE_FELLS, LEFT_AT_FOXGLOVE_FELLS } from './found/foxgloveFells.js';
import { LANTERN_MESA, LEFT_AT_LANTERN_MESA } from './found/lanternMesa.js';
import { LONGLIGHT_SHORE } from './found/longlightShore.js';
import { LOONWATER_NARROWS, LEFT_AT_LOONWATER_NARROWS } from './found/loonwaterNarrows.js';
import { MELTWATER_CIRQUE } from './found/meltwaterCirque.js';
import { MIRROR_FLATS, LEFT_AT_MIRROR_FLATS } from './found/mirrorFlats.js';
import { PINE_HOLLOW, LEFT_AT_PINE_HOLLOW } from './found/pineHollow.js';
import { SWEETGRASS_COULEE, LEFT_AT_SWEETGRASS_COULEE } from './found/sweetgrassCoulee.js';

/** By what its campsite's file calls it. */
export const FINDS: Readonly<Record<string, FindModel>> = {
  ...PINE_HOLLOW,
  ...LONGLIGHT_SHORE,
  ...MIRROR_FLATS,
  ...LANTERN_MESA,
  ...SWEETGRASS_COULEE,
  ...CICADA_BOTTOMS,
  ...ASHFALL_BARRENS,
  ...FOXGLOVE_FELLS,
  ...CEDAR_SWITCHBACK,
  ...COPPERLINE_HALT,
  ...LOONWATER_NARROWS,
  ...MELTWATER_CIRQUE,
};

/**
 * And what there is instead, on every evening after that, of the ones that are
 * only ever found once. Where that is is in a landmark as well (`Made.keeps`),
 * if it is not where the thing was; and if it is in two places, then what is in
 * the second of them is named for both.
 */
export const LEFT: Readonly<Record<string, FindModel>> = {
  ...LEFT_AT_PINE_HOLLOW,
  ...LEFT_AT_MIRROR_FLATS,
  ...LEFT_AT_LANTERN_MESA,
  ...LEFT_AT_SWEETGRASS_COULEE,
  ...LEFT_AT_CICADA_BOTTOMS,
  ...LEFT_AT_FOXGLOVE_FELLS,
  ...LEFT_AT_CEDAR_SWITCHBACK,
  ...LEFT_AT_LOONWATER_NARROWS,
};
