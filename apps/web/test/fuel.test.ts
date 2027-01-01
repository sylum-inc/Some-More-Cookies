/**
 * The firewood at a campsite: that it is the wood its file says it is, kept
 * where that says it is kept, lying as wood does, and there to be taken.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import { Rng, SIM_DT, WATER_Y, bankDistance, createPlayer, gatherFuel, offered, overTo, reachable, setPresence, stepPlayer, vec3, wayTo } from '@somemore/sim';
import { BARK, SPLIT, WOOD_SHEET } from '../src/render/firewood.js';
import { KIT_SPECIES, trunkOf } from '../src/render/floraSpecies.js';
import { bundled, crosswise, fallen, inRows, onEnd, piled, these, type Laid, type Lay, type Lump } from '../src/render/laid.js';
import { SHAPES, WOODS, heapGeometry, woodSheet } from '../src/render/woods.js';
import { terrainGridFor } from '../src/render/geometry.js';
import { heapOf } from '../src/scene/heaps.js';
import { asDrawn, standLandmarks } from '../src/scene/landmarks.js';
import { TRAIL_BEARING } from '../src/scene/wood.js';
import { EVERY_CAMP, camp, groundOf, lots, models, type Lot } from './camp.js';

const along = (piece: THREE.Matrix4, s: number): THREE.Vector3 => new THREE.Vector3(s, 0, 0).applyMatrix4(piece);
const DOWN = new THREE.Vector3(0, -1, 0);
/** From one end of a piece to the other. */
const OVER_IT = [-0.9, -0.45, 0, 0.45, 0.9];

/** Whatever keeps it, as it is drawn. */
function keeperOf(id: string, seed: string, { patch }: Lot): THREE.Mesh[] {
  const one = models(id, seed).find(({ made }) => made.woods.has(patch.id));
  if (!one) return [];
  return [one.made.finish(), ...(one.made.inside ? [one.made.inside.finish()] : [])].map((geometry) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.position.set(one.x, one.y, one.z);
    mesh.rotation.y = Math.PI / 2 - one.rotation;
    mesh.updateMatrixWorld();
    return mesh;
  });
}

describe.each(EVERY_CAMP)('the wood at %s / %s', (id, seed) => {
  const { world, ritual, fuel, wood, standing } = camp(id, seed);
  const all = lots(id, seed);
  const ground = groundOf(id, seed);

  it('is all somewhere, and something to look at', () => {
    expect(fuel.map((place) => place.id).sort()).toEqual(ritual.gathering.patches.map((patch) => patch.id).sort());
    for (const { patch, place, sort, heap } of all) {
      expect(sort, patch.id).toBeDefined();
      expect(heap.pieces, patch.id).toHaveLength(patch.stock);
      for (const piece of heap.pieces) for (const n of piece.elements) expect(Number.isFinite(n), patch.id).toBe(true);
      // And where it is to be taken from is where it is to be seen.
      const middle = heap.pieces.reduce((sum, piece) => sum.add(along(piece, 0)), new THREE.Vector3()).divideScalar(patch.stock);
      expect(Math.hypot(middle.x - place.x, middle.z - place.z), patch.id).toBeLessThan(0.4);
    }
  });

  it('lies on what is there, and neither in it nor over it', () => {
    for (const lot of all) {
      const { patch, sort, heap } = lot;
      const solid = keeperOf(id, seed, lot);
      const deep = sort.highM * 0.46;
      // Against the posts of a platform, and so under the edge of it.
      const isCaught = patch.called === 'cypress';
      heap.pieces.forEach((piece, i) => {
        let [over, showing] = [Infinity, 0];
        for (const t of OVER_IT) {
          const { x, y, z } = along(piece, (t * sort.longM) / 2);
          // Not the roof over it.
          const [hit] = new THREE.Raycaster(new THREE.Vector3(x, y + (heap.roofed ? deep + 0.02 : 0.4), z), DOWN).intersectObjects(solid);
          const floor = Math.max(ground(x, z), hit?.point.y ?? -Infinity);
          if (y + deep > (isCaught ? ground(x, z) : floor) + 0.003) showing++;
          let under = floor;
          for (const other of heap.pieces.slice(0, i)) {
            const inIt = new THREE.Vector3(x, along(other, 0).y, z).applyMatrix4(other.clone().invert());
            if (Math.abs(inIt.x) < sort.longM / 2 + 0.01 && Math.abs(inIt.z) < sort.wideM) under = Math.max(under, along(other, inIt.x).y + deep * 0.6);
          }
          over = Math.min(over, y - deep - under);
        }
        if (!heap.corded) expect(over, `${patch.id}, ${i}: in the air`).toBeLessThan(0.05);
        expect(showing, `${patch.id}, ${i}: in the ground`).toBeGreaterThan(1);
      });
    }
  });

  it('is in nobody’s way, and in nothing else', () => {
    for (const { patch, place, heap } of all) {
      const aside = place.z * Math.cos(TRAIL_BEARING) - place.x * Math.sin(TRAIL_BEARING);
      const out = place.x * Math.cos(TRAIL_BEARING) + place.z * Math.sin(TRAIL_BEARING);
      expect(out < 0 || Math.abs(aside) > 1, `${patch.id} is across the way in`).toBe(true);
      for (const piece of heap.pieces) {
        const { x, y, z } = along(piece, 0);
        // Cypress does lie in the water: that is what the file says of it. And then it is afloat.
        const inIt = world.basin !== undefined && bankDistance(world.basin, x, z) < 0 && ground(x, z) < WATER_Y;
        if (inIt) expect([patch.called, y > WATER_Y - 0.08], patch.id).toEqual(['cypress', true]);
      }
      for (const thing of world.interactables) {
        if (thing.id === patch.id || fuel.some((other) => other.id === thing.id) || thing.id === patch.by) continue;
        expect(Math.hypot(thing.x - place.x, thing.z - place.z), `${patch.id} and ${thing.id}`).toBeGreaterThan(0.55);
      }
    }
  });

  it('is under one of the trees it came down from, if that is what it is', () => {
    for (const { patch, place } of all) {
      // What is kept inside of one is kept, and not fallen.
      if (patch.by === undefined || standing.some(({ made }) => made.woods.has(patch.id))) continue;
      const species = KIT_SPECIES[patch.by];
      const nearest = Math.min(...wood!.trees.filter((tree) => tree.species === species || tree.landmarkId === patch.by).map((tree) => Math.hypot(tree.x - place.x, tree.z - place.z) - trunkOf(tree)));
      expect(nearest, patch.id).toBeLessThan(1.35);
      expect(nearest, patch.id).toBeGreaterThan(0.5);
    }
  });

  it('is there to be taken by whoever walks up to it, once whatever it is beside has said what that is', () => {
    setPresence(ritual, { places: [] });
    const unsaid = ritual.landmarks.filter(({ introduced }) => !introduced);
    for (const landmark of unsaid) landmark.introduced = true;
    for (const { patch, place } of all) {
      const thing = world.interactables.find((one) => one.id === patch.id)!;
      const player = createPlayer(vec3(2.2, 0, 1), 0);
      for (const target of wayTo(world, player.position, overTo(thing, player, world))) {
        for (let t = 0; t < 40 && Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.12; t += SIM_DT) stepPlayer(player, world, { target: vec3(target.x, 0, target.z) }, SIM_DT);
      }
      player.facing = Math.atan2(place.z - player.position.z, place.x - player.position.x);
      expect(reachable(player, world).map(({ interactable }) => interactable.id), patch.id).toContain(patch.id);
      expect(offered(ritual, player, world)?.id).toBe(patch.id);
    }
    for (const landmark of unsaid) landmark.introduced = false;
  });

  it('is not so much that there is no more to be drawn', () => {
    const triangles = all.map(({ sort, heap }) => heapGeometry(sort, heap.pieces, ground, { corded: heap.corded }).getAttribute('position').count / 3);
    for (const [i, { patch }] of all.entries()) expect(triangles[i], patch.id).toBeLessThan(1000);
    // There is more of everything else at Cedar Switchback than anywhere.
    expect(triangles.reduce((sum, n) => sum + n, 0)).toBeLessThan(id === 'cedar_switchback' ? 4300 : 6000);
  });
});

describe('each of the woods', () => {
  const sources = ENVIRONMENTS.flatMap(({ id, fuel }) => fuel.sources.map((source) => ({ id, source })));

  it('is as much as its sentence says, where that is a number', () => {
    const MANY: Readonly<Record<string, number>> = { 'A single': 1, Two: 2 };
    const counted = sources.flatMap(({ id, source }) => {
      const said = Object.keys(MANY).find((words) => source.foundAs.startsWith(words));
      return said ? [[id, source.woodId, MANY[said], source.sorts] as const] : [];
    });
    expect(counted).toHaveLength(5);
    for (const [id, woodId, many, sorts] of counted) expect(sorts, `${id} ${woodId}`).toEqual({ log: many });
  });

  it('is kept by whatever its campsite’s file says it is, every sort of it, and nothing keeps any that is not there', () => {
    for (const { id, fuel } of ENVIRONMENTS) {
      const standing = models(id, 'hollow');
      const kept = standing.flatMap(({ id: by, made }) => [...made.woods.keys()].map((lot) => `${lot} by ${by}`));
      const said = camp(id, 'hollow').ritual.gathering.patches.filter(({ by }) => standing.some((one) => one.id === by)).map((patch) => `${patch.id} by ${patch.by}`);
      // The one birch under the cottonwood is under a tree, and a tree keeps nothing.
      expect(kept.sort(), id).toEqual(said.sort());
      expect(fuel.sources.length).toBeGreaterThan(0);
    }
  });

  it('is a wood to look at: no two at one campsite are the same, and none of it is one brown', () => {
    const mean = (data: ArrayLike<number>, { x, y, w, h }: { x: number; y: number; w: number; h: number }): [number, number, number] => {
      const sum: [number, number, number] = [0, 0, 0];
      // The first row of it is the bottom one.
      for (let row = y; row < y + h; row++) for (let k = x; k < x + w; k++) for (const c of [0, 1, 2] as const) sum[c] += data[((WOOD_SHEET - 1 - row) * WOOD_SHEET + k) * 4 + c]! / (w * h);
      return sum;
    };
    const apart = (a: number[], b: number[]): number => Math.hypot(...a.map((n, i) => n - b[i]!));
    const barks: number[][] = [];
    for (const { id, fuel } of ENVIRONMENTS) {
      const looks = fuel.sources.map(({ woodId }) => {
        const { data } = woodSheet(id, woodId)!.image as { data: Uint8Array };
        return [mean(data, BARK), mean(data, SPLIT)] as const;
      });
      for (const [i, [bark, split]] of looks.entries()) {
        for (const [other, inside] of looks.slice(i + 1)) expect(Math.max(apart(bark, other), apart(split, inside)), `${id}: ${fuel.sources[i]!.woodId}`).toBeGreaterThan(14);
        barks.push([...bark]);
      }
    }
    const bright = barks.map(([r, g, b]) => (r! + g! + b!) / 3);
    expect(Math.min(...bright), 'there is no bog oak').toBeLessThan(45);
    expect(Math.max(...bright), 'there is no birch').toBeGreaterThan(150);
  });

  it('is cut into three shapes of every sort, as big as it is said to be, and the right way out', () => {
    for (const [id, woods] of Object.entries(WOODS)) {
      for (const [woodId, wood] of Object.entries(woods)) {
        for (const grade of ['log', 'kindling', 'tinder'] as const) {
          const sort = wood[grade];
          if (!sort) continue;
          for (let which = 0; which < SHAPES; which++) {
            const made = sort.make(which);
            made.computeBoundingBox();
            const size = made.boundingBox!.getSize(new THREE.Vector3());
            const name = `${id} ${woodId} ${grade} ${which}`;
            expect(size.x, name).toBeGreaterThan(sort.longM * 0.8);
            expect(size.x, name).toBeLessThan(sort.longM * 1.25);
            // A branch of it may stand out from it. It is still no thicker than that.
            expect(size.y, name).toBeGreaterThan(sort.highM * 0.55);
            const [position, uv] = [made.getAttribute('position'), made.getAttribute('uv')];
            for (let i = 0; i < uv.count; i++) expect(Math.min(uv.getX(i), uv.getY(i), 1 - uv.getX(i), 1 - uv.getY(i)), name).toBeGreaterThanOrEqual(0);
            let volume = 0;
            const at = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(position, made.index ? made.index.getX(i) : i);
            for (let i = 0; i < (made.index ?? position).count; i += 3) volume += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
            // (A curl of bark is the two sides of a sheet, and comes to nothing.)
            expect(volume, `${name} is inside out`).toBeGreaterThan(-1e-7);
          }
        }
      }
    }
  });
});

it('draws the wood where the rules have it to be taken', () => {
  // What is drawn stands on the ground as that is drawn, and what is walked to goes by the plan.
  for (const [id, seed] of EVERY_CAMP) {
    const { world, ritual, fuel, standing } = camp(id, seed);
    const grid = terrainGridFor(world.seed, world.radius, world.basin);
    const drawn = { environmentId: id, seed: world.seed, standing: standLandmarks({ environmentId: id, seed: world.seed, radius: world.radius, basin: world.basin, landmarks: ritual.landmarks, leftHere: ritual.leftHere, ...asDrawn(grid) }), ground: asDrawn(grid).ground };
    const plan = { ...drawn, standing, ground: groundOf(id, seed) };
    for (const patch of ritual.gathering.patches) {
      const place = fuel.find((one) => one.id === patch.id)!;
      const [a, b] = [heapOf(patch, place, drawn), heapOf(patch, place, plan)].map(({ pieces }) => pieces.reduce((sum, piece) => sum.add(along(piece, 0)), new THREE.Vector3()).divideScalar(patch.stock));
      // A centimetre of ground can put one of them somewhere else, where they have only come down. It is still well in reach of whoever has walked up to it.
      expect(Math.hypot(a!.x - b!.x, a!.z - b!.z), `${id} / ${seed}: ${patch.id}`).toBeLessThan(0.4);
    }
  }
});

it('takes the last piece first, and moves none of the others', () => {
  // A camp of its own, because this takes something from it.
  const { ritual, world } = camp('pine_hollow', 'taken from');
  const before = lots('pine_hollow', 'taken from');
  const { patch, sort, heap } = before.find(({ patch: { id } }) => id === 'fuel-pine-log')!;
  const ground = groundOf('pine_hollow', 'taken from');
  const all = heapGeometry(sort, heap.pieces, ground).getAttribute('position');
  expect(world.interactables.some(({ id }) => id === patch.id)).toBe(true);
  for (let taken = 1; taken <= 3; taken++) {
    gatherFuel(ritual, patch.id);
    expect(patch.remaining).toBe(patch.stock - taken);
    const left = heapGeometry(sort, heap.pieces.slice(0, patch.remaining), ground, { all: heap.pieces }).getAttribute('position');
    expect(left.count).toBeLessThan(all.count);
    for (let i = 0; i < left.count; i += 7) expect(new THREE.Vector3().fromBufferAttribute(left, i).distanceTo(new THREE.Vector3().fromBufferAttribute(all, i))).toBeLessThan(1e-5);
  }
});

describe('how it lies', () => {
  const ROUND: Lump = { longM: 0.4, wideM: 0.12, highM: 0.12, rolls: [0] };
  const level = { ground: () => 0, rng: new Rng('how it lies') };
  const lay = (how: Lay, many: number, lump = ROUND, under: Parameters<Lay>[2] = { ...level, rng: new Rng('how it lies') }): Laid[] => how(many, lump, under);
  const WAYS: Readonly<Record<string, Lay>> = { inRows: inRows(4), crosswise: crosswise(3, 2), piled: piled(3), bundled, onEnd: onEnd(0.3, 0.3), fallen: fallen(0.7) };

  it.each(Object.keys(WAYS))('is %s, with no two in the same place, and nothing under the ground', (name) => {
    for (const many of [1, 2, 5, 11, 16]) {
      const laid = lay(WAYS[name]!, many);
      expect(laid).toHaveLength(many);
      for (const [i, { at, yaw, tilt, roll }] of laid.entries()) {
        for (const n of [...at, yaw, tilt, roll]) expect(Number.isFinite(n)).toBe(true);
        expect(at[1]).toBeGreaterThan(0.03);
        for (const other of laid.slice(i + 1)) expect(Math.hypot(at[0] - other.at[0], at[1] - other.at[1], at[2] - other.at[2])).toBeGreaterThan(name === 'onEnd' ? 0.005 : 0.02);
      }
    }
  });

  it('has every one of a stack in the dip between two that were there before it', () => {
    for (const many of [3, 8, 14]) {
      const laid = lay(inRows(4), many);
      for (const [i, one] of laid.entries()) {
        if (one.at[1] < 0.1) continue;
        const under = laid.slice(0, i).filter((other) => Math.abs(one.at[1] - other.at[1] - ROUND.highM * 0.8) < 1e-6 && Math.abs(one.at[0] - other.at[0]) < ROUND.wideM * 0.66);
        expect(under, `${i} of ${many} lies on nothing`).toHaveLength(2);
      }
    }
  });

  it('goes with the slope of the ground that it is stacked on', () => {
    const hill = { ground: (x: number, z: number) => x * 0.2 - z * 0.1, rng: new Rng(1) };
    for (const { at, yaw, tilt } of inRows(1)(3, ROUND, hill)) {
      expect(at[1] - hill.ground(at[0], at[2])).toBeCloseTo(ROUND.highM * 0.44, 6);
      // And each of them lies along it from end to end.
      const end = [at[0] + Math.cos(yaw) * 0.2, at[2] - Math.sin(yaw) * 0.2] as const;
      expect(at[1] + Math.tan(tilt) * 0.2 - hill.ground(...end)).toBeCloseTo(ROUND.highM * 0.44, 6);
    }
  });

  it('can be as short as a curl of bark', () => {
    // Half of one is shorter than what holds most things up is apart, and that was nowhere at all, which is nearer to everybody than anything else.
    const curl: Lump = { longM: 0.13, wideM: 0.05, highM: 0.02, rolls: [0] };
    for (const { at, tilt } of lay(fallen(0.26), 32, curl)) for (const n of [...at, tilt]) expect(Number.isFinite(n)).toBe(true);
  });

  it('comes down beside a rock, and not in it', () => {
    const inIt = (x: number, z: number): boolean => Math.hypot(x - 0.3, z) < 0.3;
    const ends = (laid: Laid[]): number => laid.flatMap(({ at, yaw }) => [-1, 0, 1].map((t) => inIt(at[0] + Math.cos(yaw) * t * 0.2, at[2] - Math.sin(yaw) * t * 0.2))).filter(Boolean).length;
    expect(ends(lay(fallen(0.7, { tries: 8 }), 24))).toBeGreaterThan(5);
    expect(ends(lay(fallen(0.7, { tries: 8 }), 24, ROUND, { ground: () => 0, solid: inIt, rng: new Rng('how it lies') }))).toBe(0);
  });

  it('lies just where it is said to, and as deep', () => {
    const [one, other] = lay(these({ x: 0.1, z: 0.2, yaw: 0.5, sunkM: 0.03 }, { x: -0.3 }), 2);
    expect(one).toMatchObject({ at: [0.1, expect.closeTo(ROUND.highM * 0.46 - 0.03, 6), 0.2], yaw: 0.5 });
    expect(other).toMatchObject({ at: [-0.3, expect.closeTo(ROUND.highM * 0.46, 6), 0], yaw: 0 });
  });
});
