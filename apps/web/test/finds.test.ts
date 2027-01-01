/**
 * What there is to find: that there is a place for each of them, that somebody
 * who sets off for it gets to where it is looked at from, that they can see it
 * from there, and that going on looking opens it.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import { LOCOMOTION, createPlayer, isLookedAt, overTo, stepPlayer, vec3, wayTo } from '@somemore/sim';
import { makeFinds, type MadeFind } from '../src/render/findMaker.js';
import { FINDS } from '../src/render/findModels.js';
import { Seen, aimAt, awayFrom, downTo, findsOn, hasLeftFind, lensOn, stanceFor, type Free, type PlacedFind } from '../src/scene/finds.js';
import { EVERY_CAMP, SEEDS, camp, groundOf, models } from './camp.js';

/** Some pages there are, and what is left of each while somebody looks at something: `leftBetween` in `Hud.tsx`, measured. */
const PAGES: readonly (readonly [string, { readonly width: number; readonly height: number }, Free])[] = [
  ['a phone', { width: 390, height: 844 }, { left: 9, right: 381, top: 155, bottom: 669 }],
  ['a small phone', { width: 320, height: 568 }, { left: 9, right: 311, top: 179, bottom: 393 }],
  ['a phone on its side', { width: 844, height: 390 }, { left: 144, right: 701, top: 18, bottom: 298 }],
  ['a laptop', { width: 1280, height: 720 }, { left: 144, right: 1137, top: 18, bottom: 628 }],
];

/** Somebody with their head at it, and looking at it as they do by the end: where on the page each of these comes. */
function onPage(find: PlacedFind, page: { readonly width: number; readonly height: number }, free: Free, points: readonly THREE.Vector3[]): { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } {
  const camera = new THREE.PerspectiveCamera(lensOn(find, page, free, 1, false), page.width / page.height, 0.01, 50);
  camera.position.set(find.eye.x, find.eye.y, find.eye.z);
  camera.lookAt(new THREE.Vector3(...aimAt(find, page, free)));
  camera.updateMatrixWorld();
  const on = points.map((point) => point.clone().project(camera));
  const [x, y] = [on.map((p) => ((p.x + 1) / 2) * page.width), on.map((p) => ((1 - p.y) / 2) * page.height)];
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
}

const WHEN = { year: 2026, ago: 1 };
const { made } = makeFinds(FINDS, () => WHEN);
const shots = (find: PlacedFind): THREE.Vector3[] => [find.at, find.eye].map(({ x, y, z }) => new THREE.Vector3(x, y, z));

describe.each(EVERY_CAMP)('what there is to find at %s, seed "%s"', (id, seed) => {
  const { world, ritual, finds } = camp(id, seed);
  const landmarks = models(id, seed);
  const placed = findsOn(landmarks, ritual.curios);

  it('is somewhere, if it has been made, and is in one place', () => {
    const wanted = ritual.curios.map(({ secretId }) => secretId).filter((one) => FINDS[one]);
    expect(placed.map((find) => find.id).sort()).toEqual(wanted.sort());
    // The plan of a campsite has them where the one that is drawn does.
    expect(finds.map(({ id: of, at, eye, stand }) => ({ of, at, eye, stand }))).toEqual(placed.map(({ id: of, at, eye, stand }) => ({ of, at, eye, stand })));
  });

  it('can be got to, and is looked at from there', () => {
    for (const find of finds) {
      const thing = world.interactables.find((one) => one.id === `look:${find.id}`)!;
      for (const bearing of [0, 2.1, 4.2]) {
        const player = createPlayer(vec3(Math.cos(bearing) * 3, 0, Math.sin(bearing) * 3), bearing);
        const goal = overTo(thing, player, world);
        expect(Math.hypot(goal.x - find.stand.x, goal.z - find.stand.z)).toBeLessThan(1e-6);
        for (const target of wayTo(world, player.position, goal)) {
          for (let t = 0; t < 40 && Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.12; t += 1 / 60) stepPlayer(player, world, { target: vec3(target.x, 0, target.z) }, 1 / 60);
        }
        expect(Math.hypot(player.position.x - find.stand.x, player.position.z - find.stand.z), `${find.id}: they never got there`).toBeLessThan(0.3);
        expect(downTo(find, player), find.id).toBe(1);
        expect(hasLeftFind(find, player)).toBe(false);
      }
    }
  });

  it('is within reach of somebody leaning over from there, and has their head above the ground', () => {
    for (const find of finds) {
      const { eye, stand } = find;
      // As far as anybody leans with their feet where they are.
      expect(Math.hypot(eye.x - stand.x, eye.z - stand.z), `${find.id}: their head is nowhere near their feet`).toBeLessThan(1.15);
      expect(eye.y - groundOf(id, seed)(eye.x, eye.z), `${find.id}: their head is in the ground`).toBeGreaterThan(0.16);
      expect(eye.y, `${find.id}: nobody is as tall as that`).toBeLessThan(groundOf(id, seed)(stand.x, stand.z) + LOCOMOTION.eyeHeight + 0.75);
      expect(awayFrom(find), find.id).toBeGreaterThan(0.25);
      expect(awayFrom(find), find.id).toBeLessThan(4.5);
      // No steeper down than a neck goes, nor up, wherever on the page it has to be.
      for (const [page, size, free] of PAGES) {
        const [x, y, z] = aimAt(find, size, free);
        const pitch = Math.atan2(y - eye.y, Math.hypot(x - eye.x, z - eye.z));
        expect(pitch, `${find.id} on ${page}`).toBeGreaterThan(LOCOMOTION.minPitch);
        expect(pitch, `${find.id} on ${page}`).toBeLessThan(LOCOMOTION.maxPitch);
      }
    }
  });

  it('has nothing in front of it', () => {
    const around = landmarks.map((one) => {
      const mesh = new THREE.Mesh(one.made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      mesh.position.set(one.x, one.y, one.z);
      mesh.rotation.y = Math.PI / 2 - one.rotation;
      mesh.updateMatrixWorld();
      return mesh;
    });
    for (const find of placed) {
      const [at, eye] = shots(find);
      const ray = new THREE.Raycaster(eye, at!.clone().sub(eye!).normalize(), 0.01, at!.distanceTo(eye!) - 0.03);
      expect(ray.intersectObjects(around).map(({ distance }) => distance.toFixed(2)), `${find.id} is behind something`).toEqual([]);
    }
  });
});

describe('each of them', () => {
  it('is one that a campsite has, and that is found by looking at it', () => {
    const all = ENVIRONMENTS.flatMap(({ secrets }) => secrets.filter(isLookedAt).map((secret) => secret.id));
    for (const id of Object.keys(FINDS)) expect(all).toContain(id);
  });

  const box = (one: MadeFind, open: number): THREE.Box3 => {
    one.pose(open);
    return new THREE.Box3().setFromBufferAttribute(one.geometry.getAttribute('position') as THREE.BufferAttribute);
  };

  /** Where not all of it is to be looked at: it is a part of something larger, or something that was over it is put to one side. */
  const SOME_OF_IT = new Set(['ph_carved_initials', 'mf_the_table_carving', 'mf_the_pole_mark', 'ls_boot_in_the_planks']);

  it.each(PAGES)('can all be seen by the time it has been looked at, with nothing over it and as large as that leaves room for, on %s', (_, page, free) => {
    for (const find of EVERY_CAMP.filter(([, seed]) => seed === SEEDS[0]).flatMap(([id, seed]) => camp(id, seed).finds)) {
      const one = made.get(find.id)!;
      one.pose(1);
      const corners = one.geometry.getAttribute('position') as THREE.BufferAttribute;
      const all = Array.from({ length: corners.count }, (_each, i) => new THREE.Vector3().fromBufferAttribute(corners, i).applyMatrix4(find.lies));
      const is = onPage(find, page, free, all);
      const [wide, high] = [is.right - is.left, is.bottom - is.top];
      if (!SOME_OF_IT.has(find.id)) {
        expect(is.left, `${find.id}, its left`).toBeGreaterThan(free.left);
        expect(is.right, `${find.id}, its right`).toBeLessThan(free.right);
        expect(is.top, `${find.id}, its top`).toBeGreaterThan(free.top);
        expect(is.bottom, `${find.id}, the foot of it`).toBeLessThan(free.bottom);
      }
      expect(Math.max(wide / (free.right - free.left), high / (free.bottom - free.top)), `${find.id} could be larger`).toBeGreaterThan(0.8);
    }
  });

  it('is still looked at whole where the letters are so large that there is no room left', () => {
    // A small phone with every button's name on it, the text at its largest and a torch in the hand, measured.
    const [page, free] = [{ width: 320, height: 568 }, { left: 0, right: 320, top: 232, bottom: 228 }];
    for (const find of EVERY_CAMP.filter(([, seed]) => seed === SEEDS[0]).flatMap(([id, seed]) => camp(id, seed).finds)) {
      const high = page.height * (find.high / (2 * Math.tan((lensOn(find, page, free, 1, false) * Math.PI) / 360) * awayFrom(find)));
      expect(high, `${find.id} is right up against their eye`).toBeLessThan(page.height * 0.31);
      expect(Math.max(high / (page.height * 0.3), ((high / find.high) * find.wide) / page.width), `${find.id} is a speck`).toBeGreaterThan(0.6);
    }
  });

  it('is drawn no larger than it is ever going to be, so that it is never left out while it opens', () => {
    for (const [id, one] of made) {
      const all = one.geometry.boundingBox!.clone().expandByScalar(0.03);
      for (let open = 0; open <= 1; open += 0.05) expect(all.containsBox(box(one, open)), `${id} at ${open.toFixed(2)}`).toBe(true);
      one.pose(0);
    }
  });

  it('costs next to nothing', () => {
    for (const [id, { geometry }] of made) expect(geometry.getAttribute('position').count / 3, id).toBeLessThan(420);
  });
});

describe('looking at one', () => {
  const find: PlacedFind = { id: 'x', label: 'X', at: vec3(5, 0.5, 0), eye: vec3(4.4, 1, 0), stand: { x: 4, z: 0 }, wide: 0.3, high: 0.2, lies: new THREE.Matrix4() };

  it('opens it in as long as it takes to find, and puts it back when they have gone', () => {
    const seen = new Seen();
    const takes = 9;
    for (let t = 0; t < takes * 0.5; t += 1 / 60) seen.step(1 / 60, 'x', takes);
    expect(seen.of('x')).toBeGreaterThan(0.5);
    expect(seen.of('x')).toBeLessThan(0.7);
    for (let t = 0; t < takes * 0.4; t += 1 / 60) seen.step(1 / 60, 'x', takes);
    // All there is to see of it is there to be seen before anything is said about it.
    expect(seen.of('x')).toBe(1);
    for (let t = 0; t < 1; t += 1 / 60) seen.step(1 / 60, null, takes);
    expect(seen.of('x')).toBeGreaterThan(0);
    expect(seen.of('x')).toBeLessThan(0.5);
    for (let t = 0; t < 1; t += 1 / 60) seen.step(1 / 60, 'y', takes);
    expect(seen.of('x')).toBe(0);
  });

  it.each(PAGES)('closes in on it, until it is as large as there is room for with nothing over it, on %s', (_, page, free) => {
    const [from, to] = [lensOn(find, page, free, 0, false), lensOn(find, page, free, 1, false)];
    expect(from).toBeGreaterThan(to * 1.3);
    // And somebody who is not to be moved about is not.
    expect(lensOn(find, page, free, 0, true)).toBe(to);
    const [at, eye] = shots(find);
    const look = at!.clone().sub(eye!).normalize();
    const right = new THREE.Vector3().crossVectors(look, THREE.Object3D.DEFAULT_UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, look);
    const corners = [-0.5, 0.5].flatMap((a) => [-0.5, 0.5].map((b) => at!.clone().addScaledVector(right, a * find.wide).addScaledVector(up, b * find.high)));
    const is = onPage(find, page, free, corners);
    expect(is.left).toBeGreaterThan(free.left);
    expect(is.right).toBeLessThan(free.right);
    expect(is.top).toBeGreaterThan(free.top);
    expect(is.bottom).toBeLessThan(free.bottom);
    expect(Math.max((is.right - is.left) / (free.right - free.left), (is.bottom - is.top) / (free.bottom - free.top))).toBeGreaterThan(0.9);
    // In the middle of the picture, if there is nothing there to keep clear of.
    const mid = onPage(find, page, { left: 0, right: page.width, top: 0, bottom: page.height }, [at!]);
    expect(mid.left).toBeCloseTo(page.width / 2, 3);
    expect(mid.top).toBeCloseTo(page.height / 2, 3);
  });

  it('has them kneel, crouch or stand for it, by how high up it is', () => {
    const from = (y: number) => stanceFor({ ...find, eye: vec3(4.4, y, 0) }, 0);
    expect([from(0.4), from(0.9), from(1.5)]).toEqual(['kneel', 'crouch', 'stand']);
  });

  it('is left by walking off, and not by standing where they were put', () => {
    const at = (x: number) => createPlayer(vec3(x, 0, 0), 0);
    expect(downTo(find, at(4))).toBe(1);
    expect(hasLeftFind(find, at(4.2))).toBe(false);
    expect(downTo(find, at(2.9))).toBe(0);
    expect(hasLeftFind(find, at(2.8))).toBe(true);
  });
});
