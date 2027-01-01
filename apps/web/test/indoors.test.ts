/**
 * Somewhere at a campsite with a roof on it: that somebody can walk in at the
 * door and nowhere else, that it is shut all round but there, that nobody
 * reaches through the wall of it, and that it does not rain in there.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LOCOMOTION, SIM_DT, createPlayer, indoorsAt, reachable, stepPlayer, vec3, type Indoors } from '@somemore/sim';
import { rainFalls, snowFalls } from '../src/scene/falling.js';
import type { StandingLandmark } from '../src/scene/landmarks.js';
import { EVERY_CAMP, camp, models } from './camp.js';

const WITH_ROOFS = EVERY_CAMP.filter(([id, seed]) => (camp(id, seed).world.indoors ?? []).length > 0);

/** All there is of it, outside and in, as something to look at. */
function solid(one: StandingLandmark): THREE.Mesh[] {
  return [one.made.finish(), ...(one.made.inside ? [one.made.inside.finish()] : [])].map((geometry) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.position.set(one.x, one.y, one.z);
    mesh.rotation.y = Math.PI / 2 - one.rotation;
    mesh.updateMatrixWorld();
    return mesh;
  });
}

it('is somewhere', () => {
  expect(WITH_ROOFS.map(([id]) => id)).toContain('copperline_halt');
});

describe.each(WITH_ROOFS)('under a roof at %s, seed "%s"', (id, seed) => {
  const { world, finds } = camp(id, seed);
  const rooms = world.indoors!;
  const within = (room: Indoors): THREE.Mesh[] => models(id, seed).filter((one) => one.made.rooms.length > 0 && Math.hypot(one.x - room.x, one.z - room.z) < 6).flatMap(solid);

  it('is got into by the door, and by nowhere else', () => {
    for (const room of rooms) {
      const out: number[] = [];
      for (let i = 0; i < 72; i++) {
        const bearing = (i / 72) * Math.PI * 2;
        const player = createPlayer(vec3(room.x, 0, room.z), bearing);
        // Straight at it, and along it if it will not give.
        for (let t = 0; t < 4; t += SIM_DT) stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
        if (!indoorsAt(rooms, player.position.x, player.position.z)) out.push(bearing);
      }
      expect(out.length, 'there is no way out of it').toBeGreaterThan(1);
      // All of them by the one way: what lies between the furthest two of them is not most of the way round.
      const middle = Math.atan2(out.reduce((sum, b) => sum + Math.sin(b), 0), out.reduce((sum, b) => sum + Math.cos(b), 0));
      for (const bearing of out) expect(Math.cos(bearing - middle), 'somebody has walked through the wall').toBeGreaterThan(Math.cos(1));
    }
  });

  it('keeps what is in it to whoever is in it', () => {
    const inside = finds.filter(({ at }) => indoorsAt(rooms, at.x, at.z));
    expect(inside.length).toBeGreaterThan(0);
    for (const find of inside) {
      const offered = (x: number, z: number): boolean => {
        const player = createPlayer(vec3(x, 0, z), Math.atan2(find.at.z - z, find.at.x - x));
        return reachable(player, world).some(({ interactable }) => interactable.id === `look:${find.id}`);
      };
      expect(offered(find.stand.x, find.stand.z), `${find.id} cannot be reached from where it is looked at`).toBe(true);
      // As near to it as anybody can be, with the wall between.
      const through = Math.atan2(find.at.z - find.stand.z, find.at.x - find.stand.x);
      let past = 0;
      while (indoorsAt(rooms, find.at.x + Math.cos(through) * past, find.at.z + Math.sin(through) * past)) past += 0.05;
      expect(past).toBeLessThan(1);
      expect(offered(find.at.x + Math.cos(through) * (past + LOCOMOTION.bodyRadius), find.at.z + Math.sin(through) * (past + LOCOMOTION.bodyRadius)), `${find.id} is reached through the wall`).toBe(false);
    }
  });

  it('is shut all round and overhead, but for the door', () => {
    for (const room of rooms) {
      const walls = within(room);
      const from = new THREE.Vector3(room.x, room.top - 1.3, room.z);
      const open: THREE.Vector3[] = [];
      let looked = 0;
      // From the middle of it, every way there is but down, evenly.
      for (let i = 0; i < 900; i++) {
        const up = (i + 0.5) / 900;
        const way = i * Math.PI * (3 - Math.sqrt(5));
        const ray = new THREE.Vector3(Math.cos(way) * Math.sqrt(1 - up * up), up, Math.sin(way) * Math.sqrt(1 - up * up));
        looked += 1;
        if (new THREE.Raycaster(from, ray, 0, 8).intersectObjects(walls).length === 0) open.push(ray);
      }
      expect(open.length, 'there is no light in it at all').toBeGreaterThan(0);
      expect(open.length / looked, 'it is open to the sky').toBeLessThan(0.09);
      // And it is one hole.
      const middle = open.reduce((sum, ray) => sum.add(ray), new THREE.Vector3()).normalize();
      for (const ray of open) expect(ray.dot(middle), `there is a gap at ${ray.toArray().map((v) => v.toFixed(2)).join(', ')}`).toBeGreaterThan(0.6);
    }
  });

  it('is dry, whatever it is doing outside', () => {
    for (const room of rooms) {
      const eye = { x: room.x, y: room.top - 1.1, z: room.z };
      const box = (stride: number): Float32Array => Float32Array.from({ length: 2400 * stride }, (_, i) => (i % 3 === 1 ? eye.y - 1.6 + ((i * 0.37) % 1) * 12 : (i % 3 === 0 ? eye.x : eye.z) + (((i * 0.731) % 1) - 0.5) * 26));
      const [rain, snow] = [box(6), box(3)];
      const wet = { rain: 0, snow: 0, over: 0 };
      for (let i = 0; i < 240; i++) {
        rainFalls(rain, eye, 1 / 60, { fall: 12, drift: 2, length: 0.4, lean: 0.17 }, rooms);
        snowFalls(snow, eye, 1 / 60, 0.3, i / 60, rooms);
        if (i < 2) continue;
        for (let k = 3; k < rain.length; k += 6) if (indoorsAt([room], rain[k]!, rain[k + 2]!, rain[k + 1]!)) wet.rain += 1;
        for (let k = 0; k < snow.length; k += 3) {
          if (indoorsAt([room], snow[k]!, snow[k + 2]!, snow[k + 1]!)) wet.snow += 1;
          if (indoorsAt([room], snow[k]!, snow[k + 2]!) && snow[k + 1]! > room.top) wet.over += 1;
        }
      }
      expect(wet.rain).toBe(0);
      expect(wet.snow).toBe(0);
      expect(wet.over, 'it comes down on the roof').toBeGreaterThan(100);
    }
  });
});
