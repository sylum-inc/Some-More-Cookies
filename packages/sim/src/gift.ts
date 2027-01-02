/**
 * Something put down in the same place every time, by an animal, for nobody
 * can say what reason.
 *
 * It wants an animal that has been here with them before and had no cause to
 * run from it, and somebody who is sitting still. Then once in an evening, at
 * the most, it goes off to where things are washed up, looks for one, and comes
 * back with that in its mouth. It is there from then on, and on every evening
 * after, beside whatever it brought the last time.
 *
 * Nobody is told of it. It is there to be found, as anything else is that there
 * is to look at (`curios.ts`), and that is when they are.
 */

import type { Familiarity } from './familiarity.js';
import type { Rng } from './rng.js';
import type { Vec3 } from './types.js';
import { sendFor, type WildlifeState } from './wildlife.js';

/** What there is to bring, and every one of these has a shape: in its mouth, and where it is put down. */
export type GiftKind = 'spoon' | 'bottle-cap' | 'key';

export interface GiftSpec {
  /** Who brings them: one of the animals here. */
  readonly by: string;
  /** The landmark where it finds them, and the one that it puts them on, which has to have a way up. */
  readonly from: string;
  readonly to: string;
  /** What it brings, the first time and each time after. When there are no more of these it has done. */
  readonly things: readonly GiftKind[];
}

export interface Gift {
  /** What it is called in the campsite's file, and in the Passport. */
  readonly secretId: string;
  readonly spec: GiftSpec;
  /** How many of them there are. */
  there: number;
  /** Whether tonight's has been brought. */
  tonight: boolean;
  /** Those of them that knew somebody before they came tonight. */
  readonly knew: ReadonlySet<string>;
}

/** What somebody is doing, as far as any of that matters to it. */
export interface SittingThere {
  readonly position: Vec3;
  /** How long they have been still, seconds. */
  readonly stillS: number;
  /** Whether there is something else going on. */
  readonly busy: boolean;
}

/** How long they have to have been still for. */
const STILL_S = 25;
/** How often it makes up its mind to, in a second, with one that hardly ever happens. */
const MAKES_UP_ITS_MIND = 0.22;

export function createGift(
  secrets: readonly { readonly id: string; readonly brought?: GiftSpec }[],
  already: number,
  familiarity: Familiarity | undefined,
): Gift | null {
  const secret = secrets.find(({ brought }) => brought);
  if (!secret?.brought) return null;
  const spec = secret.brought;
  const there = Math.max(0, Math.min(spec.things.length, Math.floor(already) || 0));
  const knew = new Set(Object.entries(familiarity?.individuals ?? {}).flatMap(([id, bond]) => (bond > 0 ? [id] : [])));
  return { secretId: secret.id, spec, there, tonight: false, knew };
}

/** Has whichever of them is sitting there get up and go for the next one, if this is a moment for that. True if it has just gone. */
export function stepGift(gift: Gift, wildlife: WildlifeState, { position, stillS, busy }: SittingThere, rarity: number, dt: number, rng: Rng): boolean {
  const { spec, there, tonight, knew } = gift;
  const what = spec.things[there];
  if (tonight || what === undefined || busy || stillS < STILL_S) return false;
  const one = wildlife.animals.find(({ species, individual, phase, way }) => species.id === spec.by && phase === 'watching' && !way?.called && !way?.errand && knew.has(individual.id));
  if (!one || !rng.chance(MAKES_UP_ITS_MIND * rarity * dt)) return false;
  return sendFor(wildlife, one, { what, from: spec.from, to: spec.to }, position, rng);
}

/** It has put it down. */
export function isBrought(gift: Gift): void {
  gift.there = Math.min(gift.spec.things.length, gift.there + 1);
  gift.tonight = true;
}
