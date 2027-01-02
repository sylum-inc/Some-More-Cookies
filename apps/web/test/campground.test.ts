/**
 * What is at a campsite every evening is where it was the evening before.
 *
 * How much water there is in a creek changes from one visit to the next, and
 * so do how much wood there is and what is still to be found. None of that may
 * move a tree: all of them come out of one run of random numbers, and one that
 * is not let stand where it was going to moves every one after it. At the two
 * creeks with a wood round them about half the trees stood somewhere else each
 * time that anybody came back.
 */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import { EVERY_CAMP, camp, growUndergrowth, type Camp } from './camp.js';

const at = ({ x, z }: { readonly x: number; readonly z: number }): string => `${x.toFixed(3)}, ${z.toFixed(3)}`;

/** Everything there that nobody has put there since, and that no tide goes over. */
const standsIn = ({ landmarks, standing: all, wood, stones, fallen, astray }: Camp, standing = all.filter((one) => one.id !== 'tide_pools')): Record<string, string[]> => ({
  landmarks: landmarks.map((one) => `${one.id} at ${at(one)}, turned ${one.rotation.toFixed(3)}`),
  trees: wood!.trees.map((tree) => `${tree.species} ${tree.variant} at ${at(tree)}, ${tree.scale.toFixed(3)} and turned ${tree.rotation.toFixed(3)}`),
  stones: stones.map((stone) => `${stone.shape} at ${at(stone)}`),
  fallen: fallen.map(at),
  // What can be walked on and into, which for a bridge is the whole of it.
  underfoot: standing.flatMap(({ id, made }) => made.treads.map(({ from, to, wide }) => `${id} from ${from[0].toFixed(2)}, ${from[2].toFixed(2)} to ${to[0].toFixed(2)}, ${to[2].toFixed(2)}, ${wide.toFixed(2)} wide`)),
  inTheWay: standing.flatMap(({ id, made }) => made.stops.map((stop) => `${id} at ${stop.x.toFixed(2)}, ${stop.z.toFixed(2)}`)),
  // And where one of them is in a fog, which is the same place in every one.
  furtherOn: astray ? [`${astray.then.id} at ${at(astray.then)}`] : [],
});

describe.each(EVERY_CAMP)('%s (%s), on another evening', (id, seed) => {
  const once = getEnvironment(id)!.secrets.filter(({ oneTime }) => oneTime).map((secret) => secret.id);
  const first = camp(id, seed);
  /** That many visits later, and the last of them with nothing left to be found that is only found once. */
  const later = [camp(id, seed, [], 2), camp(id, seed, [], 3), camp(id, seed, once, 4)];

  it('has everything that stands there where it was', () => {
    for (const [i, evening] of later.entries()) expect(standsIn(evening), `visit ${i + 2}`).toEqual(standsIn(first));
  });

  it('has whatever is still to be found where it was', () => {
    const seenFrom = ({ at: thing, stand }: Camp['finds'][number]): string => `${at(thing)} from ${at(stand)}`;
    const where = new Map(first.finds.map((find) => [find.id, seenFrom(find)]));
    // But for what has been left there by finding something.
    for (const evening of later) for (const find of evening.finds) expect(seenFrom(find), find.id).toBe(where.get(find.id) ?? (once.includes(find.id) ? seenFrom(find) : 'nowhere'));
  });

  it('keeps its wood for the fire in the same places', () => {
    for (const evening of later) {
      for (const lot of evening.fuel) {
        const before = first.fuel.find((one) => one.id === lot.id)!;
        expect(lot.which ?? 0, lot.id).toBe(before.which ?? 0);
        // More of it or less is another heap, and has its middle a hand further on.
        expect(Math.hypot(lot.x - before.x, lot.z - before.z), lot.id).toBeLessThan(0.45);
      }
    }
  });
});

describe('what grows low', () => {
  it.each(EVERY_CAMP.filter(([, seed]) => seed === 'camp-night'))('is where it was at %s (%s), as long as there is as much of it', (id, seed) => {
    const grown = (visit: number): string[] => growUndergrowth(id, seed, visit).map(({ kind, plants }) => `${kind}: ${plants.map(at).join('; ')}`);
    expect(grown(3)).toEqual(grown(1));
  });
});
