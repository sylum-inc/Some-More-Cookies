/**
 * The cedar that somebody can stand inside: that there is a hole in the bark of it
 * and a room behind that, that the room is in the tree and not out through the back
 * of it, and that what is told to be kept dry in there is in there.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { requireEnvironment } from '@somemore/content';
import { LOCOMOTION, SIM_DT, createPlayer, gatherFuel, indoorsAt, overTo, reachable, stepPlayer, vec3, wayTo } from '@somemore/sim';
import { createSpeciesGeometries } from '../src/render/flora.js';
import { HOLLOW_CEDAR } from '../src/render/floraSpecies.js';
import { HOLLOW } from '../src/render/measures.js';
import { outOf } from '../src/scene/landmarks.js';
import { STACKED_M, stackOf, stacked } from '../src/scene/stacks.js';
import { treeStands } from '../src/scene/wood.js';
import { SEEDS, camp, groundOf, models } from './camp.js';

const CEDAR = 'cedar_switchback';
const seenFromBothSides = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

describe.each(SEEDS)('the hollow cedar, on the visit called %s', (seed) => {
  const { world, wood, ritual } = camp(CEDAR, seed);
  const one = models(CEDAR, seed).find(({ id }) => id === 'the_two_cedars')!;
  const tree = wood!.trees.filter(({ species, variant }) => species === 'redcedar' && variant === HOLLOW_CEDAR);
  const bark = new THREE.Mesh(createSpeciesGeometries('redcedar', world.seed)[HOLLOW_CEDAR]!, seenFromBothSides);
  bark.applyMatrix4(treeStands(tree[0]!));
  bark.updateMatrixWorld();
  const inside = new THREE.Mesh(one.made.inside!.finish(), seenFromBothSides);
  inside.position.set(one.x, one.y, one.z);
  inside.rotation.y = Math.PI / 2 - one.rotation;
  inside.updateMatrixWorld();
  const patches = ritual.gathering.patches.filter(({ stacked: how }) => how);
  const [room] = world.indoors!;
  const [fx, fz] = outOf(one, [HOLLOW.aside, HOLLOW.middle]);
  const floor = groundOf(CEDAR, seed)(fx, fz);
  /** From well out from the tree, this far round from the way in, to a hand's breadth beside the middle of it. */
  const towards = (round: number, up: number): THREE.Raycaster => {
    const way = one.rotation + round;
    const [dx, dz] = [Math.cos(way), Math.sin(way)];
    return new THREE.Raycaster(new THREE.Vector3(tree[0]!.x + dx * 7 + dz * 0.08, floor + up, tree[0]!.z + dz * 7 - dx * 0.08), new THREE.Vector3(-dx, 0, -dz), 0, 7);
  };

  it('is one of the two, and there is no other like it', () => {
    expect(tree).toHaveLength(1);
    const [x, z] = outOf(one, [HOLLOW.aside, 0]);
    expect(Math.hypot(tree[0]!.x - x, tree[0]!.z - z)).toBeLessThan(1e-6);
  });

  it('has a hole in the front of it that somebody can walk in at, and none anywhere else', () => {
    // Under the shelf that there is in the back of it, and over that.
    for (const up of [0.4, 0.9, 1.7]) {
      expect(towards(0, up).intersectObject(bark), `there is bark over the way in, ${up} m up`).toEqual([]);
      const [hit] = towards(0, up).intersectObject(inside);
      expect(hit!.distance, 'there is nothing behind the hole').toBeGreaterThan(5.5);
      for (let round = 0.5; round < Math.PI * 2 - 0.5; round += 0.1) {
        expect(towards(round, up).intersectObject(bark).length, `there is a gap ${round.toFixed(1)} rad round from it`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps all of its inside in the tree', () => {
    const at = one.made.inside!.finish().getAttribute('position');
    const middle = new THREE.Vector3(tree[0]!.x, 0, tree[0]!.z);
    let out = 0;
    for (let i = 0; i < at.count; i++) {
      const corner = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(inside.matrixWorld);
      if (corner.y < floor + 0.3) continue;
      const way = corner.clone().setY(0).sub(middle);
      const far = way.length();
      const from = middle.clone().setY(corner.y).add(way.clone().setLength(9));
      const [skin] = new THREE.Raycaster(from, way.clone().negate().normalize(), 0, 9).intersectObject(bark);
      // Nothing of it between them and the bark, but for where there is none.
      if (skin && far > 9 - skin.distance) out += 1;
    }
    expect(out).toBe(0);
  });

  it('has the split maple in it, and the sticks, in rows that lie in one another, and no more of it than there is', () => {
    expect(patches.map(({ id }) => id).sort()).toEqual(['fuel-oak-kindling', 'fuel-oak-log']);
    const ground = groundOf(CEDAR, seed);
    for (const patch of patches) {
      expect(indoorsAt(world.indoors!, patch.x, patch.z), `${patch.id} is out in the rain`).not.toBeNull();
      const pieces = stackOf(patch, ground(patch.x, patch.z));
      expect(pieces).toHaveLength(patch.stock);
      const [long, thick] = STACKED_M[patch.grade];
      for (const [i, a] of pieces.entries()) {
        for (const b of pieces.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 'two of them in one place').toBeGreaterThan(thick * 1.7);
        // No end of it, nor either side, out through the wall of the tree.
        for (const end of [-1, 1]) {
          for (const side of [-1, 1]) {
            const [cos, sin] = [Math.cos(a.rotationY), Math.sin(a.rotationY)];
            const [x, z] = [(end * long) / 2, side * thick * 0.8];
            const from = new THREE.Vector3(room!.x, a.y, room!.z);
            const to = new THREE.Vector3(a.x + cos * x + sin * z, a.y, a.z - sin * x + cos * z);
            const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
            // The floor is a wall to nobody.
            expect(ray.intersectObject(inside).filter(({ face }) => Math.abs(face!.normal.y) < 0.7).length, `a piece of ${patch.id} is in the wall`).toBe(0);
          }
        }
      }
    }
  });

  it('gives up what is in it to whoever walks in, from wherever they were', () => {
    for (const patch of patches) {
      const thing = world.interactables.find(({ id }) => id === patch.id)!;
      for (let k = 0; k < 8; k++) {
        const bearing = one.rotation + (k / 8) * Math.PI * 2;
        const [x, z] = [tree[0]!.x + Math.cos(bearing) * 4.6, tree[0]!.z + Math.sin(bearing) * 4.6];
        // Not from outside the fence, nor from inside the other of the two.
        if (Math.hypot(x, z) > world.radius - 0.5 || world.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + LOCOMOTION.bodyRadius)) continue;
        const player = createPlayer(vec3(x, 0, z), bearing + Math.PI);
        for (const target of wayTo(world, player.position, overTo(thing, player, world))) {
          for (let t = 0; t < 30 && Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.12; t += SIM_DT) stepPlayer(player, world, { target: vec3(target.x, 0, target.z) }, SIM_DT);
        }
        player.facing = Math.atan2(patch.z - player.position.z, patch.x - player.position.x);
        expect(reachable(player, world).map(({ interactable }) => interactable.id), `${patch.id}, from ${k} eighths of the way round`).toContain(patch.id);
      }
    }
  });

  it('cannot be walked into anywhere but at the hole', () => {
    let [went, kept] = [0, 0];
    for (let k = 0; k < 36; k++) {
      const bearing = one.rotation + (k / 36) * Math.PI * 2;
      const [x, z] = [tree[0]!.x + Math.cos(bearing) * 4, tree[0]!.z + Math.sin(bearing) * 4];
      if (world.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + LOCOMOTION.bodyRadius)) continue;
      const player = createPlayer(vec3(x, 0, z), bearing + Math.PI);
      for (let t = 0; t < 3; t += SIM_DT) stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
      if (indoorsAt(world.indoors!, player.position.x, player.position.z)) {
        went += 1;
        expect(Math.cos(bearing - one.rotation), 'somebody has walked in through the bark').toBeGreaterThan(0.75);
        continue;
      }
      kept += 1;
      // And their eye is not inside the wood.
      const eye = new THREE.Vector3(player.position.x, floor + LOCOMOTION.eyeHeight, player.position.z);
      const back = new THREE.Vector3(Math.cos(bearing), 0, Math.sin(bearing));
      expect(new THREE.Raycaster(eye, back, 0, 6).intersectObject(bark).length, `their head is in the tree, ${k * 10} degrees round`).toBe(0);
    }
    expect(went).toBeGreaterThan(1);
    expect(kept).toBeGreaterThan(12);
  });
});

it('is what its file says of it, and is taken from the top', () => {
  const { fuel, says } = requireEnvironment(CEDAR);
  const maple = fuel.sources.find(({ woodId }) => woodId === 'oak')!;
  expect(maple.stacked?.by).toBe('the_two_cedars');
  expect(maple.called).toBe('split maple');
  expect(says.wood['oak']).toMatch(/^Split maple, kept dry/);

  const all = stacked({ x: 0, y: 0, z: 0, rotation: 0.4 }, 'log', 14);
  for (let left = 14; left >= 0; left--) expect(stacked({ x: 0, y: 0, z: 0, rotation: 0.4 }, 'log', 14, left)).toEqual(all.slice(0, left));
  // Nothing is in the air over where there is no longer anything.
  for (const [i, piece] of all.entries()) if (piece.y > 0.1) expect(all.slice(0, i).filter((under) => Math.abs(piece.y - under.y - 0.112) < 1e-6 && Math.hypot(piece.x - under.x, piece.z - under.z) < 0.14).length, `${i} lies on nothing`).toBe(2);
});

it('has less to see of it with every armful', () => {
  // A camp of its own, because this takes something from it.
  const { ritual } = camp(CEDAR, 'taken from');
  const log = ritual.gathering.patches.find(({ id }) => id === 'fuel-oak-log')!;
  const before = stackOf(log, 0).length;
  gatherFuel(ritual, log.id);
  expect(stackOf(log, 0)).toHaveLength(before - 1);
});
