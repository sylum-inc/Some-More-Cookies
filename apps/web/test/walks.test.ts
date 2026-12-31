import { ENVIRONMENTS } from '@somemore/content';
import { LOCOMOTION, createPlayer, overTo, reachable, stepPlayer, vec3, type MoveIntent } from '@somemore/sim';
import { describe, expect, it } from 'vitest';
import { EVERY_CAMP, camp } from './camp.js';

/**
 * Whatever is pressed is got to.
 *
 * One press in twenty was not. People were walked straight at a thing and slid
 * along what was in between, and stood in the corner of a log and a freezer, or
 * against the wall of a sheepfold, with their feet going.
 */
describe('pressing a thing from over by the fire', () => {
  const DT = 1 / 30;

  it.each(EVERY_CAMP)('walks them up to it, whatever is in the way: %s, on the visit called %s', (id, seed) => {
    const { world } = camp(id, seed);
    for (const thing of world.interactables) {
      for (const bearing of [0.42, 2.0, 3.6, 5.1]) {
        const player = createPlayer(vec3(Math.cos(bearing) * 2.4, 0, Math.sin(bearing) * 2.4), bearing + Math.PI);
        if (world.obstacles.some((o) => Math.hypot(o.x - player.position.x, o.z - player.position.z) < o.radius + LOCOMOTION.bodyRadius)) continue;
        // As the game does it: over to beside it.
        const intent: MoveIntent = { target: overTo(thing, player, world) };
        let seconds = 0;
        for (; seconds < 40 && (seconds === 0 || player.moveTarget || player.goingTo); seconds += DT) stepPlayer(player, world, intent, DT);
        const said = `${thing.id} from ${bearing}, after ${seconds.toFixed(1)} s`;
        expect(player.moveTarget, said).toBeNull();
        // Near enough to use, and looking at it.
        expect(reachable(player, world).map((near) => near.interactable.id), said).toContain(thing.id);
      }
    }
  });

  it('finds nothing shut up inside a tree', () => {
    // Eleven visits in forty, something was: a logbook in the trunk of a cedar.
    const theirs = new Set(['fire', 'woodpile', 'machine', 'log-seat', 'the_cottonwood', 'tide_pools']);
    for (const { id } of ENVIRONMENTS) {
      for (let visit = 0; visit < (id === 'cedar_switchback' ? 40 : 4); visit++) {
        const { world } = camp(id, `visit ${visit}`);
        for (const thing of world.interactables) {
          if (theirs.has(thing.id) || thing.id.startsWith('pool:')) continue;
          const inside = world.obstacles.filter((o) => Math.hypot(o.x - thing.x, o.z - thing.z) < o.radius - 0.35).map((o) => o.id);
          expect(inside, `${thing.id} at ${id}, visit ${visit}`).toEqual([]);
        }
      }
    }
  });
});
