/**
 * The windmill at Sweetgrass Coulee: that whoever is at the fire sees it against
 * the sky with nothing in front of it, whatever else grows or runs there, and
 * that what goes round on top of it is never shown to them edge on.
 *
 * How it goes by the wind is in `whence.test.ts`, with what is heard of it, and
 * how it is climbed is in `ladder.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { createRitual, outOfFrame } from '@somemore/sim';
import { millHalf } from '../src/render/windmill.js';
import { MILL } from '../src/render/measures.js';
import { buildCampground } from '../src/scene/campground.js';
import { headTurns } from '../src/scene/Windmill.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, models, seenOfTree } from './camp.js';

const HERE = 'sweetgrass_coulee';
const environment = ENVIRONMENTS.find(({ id }) => id === HERE)!;
/** As good as anybody's campsite: with the trees, and nothing drawn. */
const anywhere = (seed: string): ReturnType<typeof buildCampground> & { landmarks: ReturnType<typeof createRitual>['landmarks'] } => {
  const ritual = createRitual({ campsiteSeed: seed, environmentId: HERE, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment) });
  return { ...buildCampground(HERE, seed, ritual), landmarks: ritual.landmarks };
};
const MANY = Array.from({ length: 80 }, (_, i) => `mill ${i}`);
const turned = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

describe('where the windmill stands', () => {
  it('has nothing that grows in front of it, seen from the fire, and nothing behind it', () => {
    for (const seed of [...SEEDS, 'four', 'five', 'six', 'seven']) {
      const { landmarks, wood, world } = camp(HERE, seed);
      const mill = landmarks.find(({ id }) => id === 'windmill')!;
      const way = Math.atan2(mill.z, mill.x);
      const over: string[] = [];
      for (const tree of wood!.trees) {
        const hidden = seenOfTree(tree, world.seed).filter(({ x, y, z }) => {
          const up = Math.atan2(y - 1.5, Math.hypot(x, z));
          // From over the heads of the grass and the bushes to over the top of it, and as far to either side as the wheel is wide.
          return Math.abs(turned(way, Math.atan2(z, x))) < 0.075 && up > 0.07 && up < 0.42;
        });
        if (hidden.length) over.push(`${tree.species} at ${tree.x.toFixed(0)}, ${tree.z.toFixed(0)}: ${hidden.length}`);
      }
      expect(over, seed).toEqual([]);
    }
  });

  it('has the fence go by it and not through it, and through nothing else either', () => {
    for (const seed of MANY) {
      const { landmarks } = anywhere(seed);
      const fence = landmarks.find(({ id }) => id === 'fence_line')!;
      /** How far something is from the line of it, which goes on to either side right across the campsite. */
      const off = ({ x, z }: { readonly x: number; readonly z: number }): number => Math.abs((x - fence.x) * Math.cos(fence.rotation) + (z - fence.z) * Math.sin(fence.rotation));
      const mill = landmarks.find(({ id }) => id === 'windmill')!;
      expect(off(outOfFrame(mill, 0, -MILL.back)), `${seed}: through the middle of it`).toBeGreaterThan(millHalf(0) * Math.SQRT2 + 0.5);
      for (const one of landmarks) if (one !== fence) expect(off(one), `${seed}: ${one.id}`).toBeGreaterThan(0.5);
    }
  });

  it('leaves the bend all three of its cottonwoods, whichever way round the shore is', () => {
    for (const seed of MANY) expect(anywhere(seed).wood!.trees.filter(({ species }) => species === 'cottonwood'), seed).toHaveLength(3);
  });
});

describe('what goes round on top of it', () => {
  const ROUND = Array.from({ length: 72 }, (_, i) => -Math.PI + (i * Math.PI) / 36);

  it('comes round to the wind, as far as it can without being edge on to the fire', () => {
    let into = 0;
    for (const faces of [0, 1.1, -2.4, 3]) {
      for (const wind of ROUND) {
        const head = headTurns(wind, faces);
        // Square to the fire, or with its back square to it, is as wide as it comes, and a quarter of the way round from that is a stick.
        expect(Math.abs(Math.sin(head)), `${wind.toFixed(2)} at ${faces}`).toBeLessThanOrEqual(Math.sin(0.75) + 1e-9);
        // What is that much round from the way the front of it faces is facing this way in the world.
        const from = wind + Math.PI;
        const off = Math.abs(turned(from, faces - head));
        if (off < 1e-9) into += 1;
        // And it is never turned away from the wind: as near to it as that leaves it.
        expect(off, `${wind.toFixed(2)} at ${faces}`).toBeLessThan(Math.PI / 2 - 0.75 + 1e-9);
      }
    }
    expect(into / (4 * ROUND.length)).toBeGreaterThan(0.4);
  });

  it('is in three parts that turn on one another, and every bar of the rest is a line as well', () => {
    for (const seed of SEEDS) {
      const { made } = models(HERE, seed).find(({ id }) => id === 'windmill')!;
      const { at, head, wheel, rod } = made.mill!;
      // That high over the ground it stands on, which is not that under its own front.
      expect(Math.abs(at[1] - MILL.hub)).toBeLessThan(0.6);
      expect([at[0], at[2]]).toEqual([0, -MILL.back]);
      // From the fire there is nothing else of it: thinner than a dot, it would come and go.
      expect(made.wires.length / 2).toBeGreaterThan(60);
      const reach = (corners: ArrayLike<number>): number => Math.max(...Array.from({ length: corners.length / 3 }, (_, i) => Math.hypot(corners[i * 3]!, corners[i * 3 + 1]!)));
      expect(reach(wheel.standing().getAttribute('position').array)).toBeCloseTo(MILL.wheel, 1);
      // Nothing of what goes round meets what it goes round on: the tail of it is over the top of the tower, and the wheel is in front.
      expect(Math.min(...Array.from(head.standing().getAttribute('position').array).filter((_, i) => i % 3 === 1)) + MILL.hub).toBeGreaterThan(MILL.top);
      expect(MILL.hub - MILL.wheel).toBeGreaterThan(MILL.deck);
      expect(rod.wires.length).toBeGreaterThan(0);
    }
  });
});
