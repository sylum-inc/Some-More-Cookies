/**
 * What there is to find: that there is a place for each of them, that somebody
 * who sets off for it gets to where it is looked at from, that they can see it
 * from there, and that going on looking opens it.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import { LOCOMOTION, WATER_Y, createPlayer, createRitual, footing, intoFrame, isLookedAt, lerp, offered, outOfFrame, overTo, standingOn, stepPlayer, vec3, wayTo } from '@somemore/sim';
import { makeFinds, type MadeFind } from '../src/render/findMaker.js';
import { FINDS, LEFT } from '../src/render/findModels.js';
import { PUT_DOWN } from '../src/render/found/longlightShore.js';
import { terrainGridFor } from '../src/render/geometry.js';
import { GAUGE, LEDGE, TUB_BENCH } from '../src/render/measures.js';
import { murkOf } from '../src/render/water.js';
import { Seen, aimAt, awayFrom, downTo, findsOn, hasLeftFind, leftOn, lensOn, stanceFor, takes, upIt, type Free, type PlacedFind } from '../src/scene/finds.js';
import { feetOn, stepLadder, type OnLadder } from '../src/scene/ladder.js';
import { asDrawn, highWaterBy, standLandmarks, type StandingLandmark } from '../src/scene/landmarks.js';
import { dugOut } from '../src/scene/line.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { EVERY_CAMP, SEEDS, camp, groundOf, models, seenOfTree, standing } from './camp.js';

/** What lies on the top of something, until it is found; and what was left lying there when it had been. */
const LIES_ON_IT = new Set(['ch_the_trade', 'cb_coffee_can_tackle']);
const LEFT_ON_IT = new Set(['ph_creek_tin', 'sg_the_rub_stone', 'ff_turves_that_never_dried/cloth', 'ln_the_answer']);

/** How far over what is under it the lowest of something is, metres; less than nothing if it is in it. */
function overWhatIsUnder(one: MadeFind, lies: THREE.Matrix4, standing: readonly THREE.Object3D[]): number {
  one.pose(0);
  const corners = one.geometry.getAttribute('position') as THREE.BufferAttribute;
  const down = new THREE.Vector3(0, -1, 0);
  let least = Infinity;
  for (let i = 0; i < corners.count; i += 1) {
    const at = new THREE.Vector3().fromBufferAttribute(corners, i).applyMatrix4(lies);
    const [hit] = new THREE.Raycaster(at.clone().setY(at.y + 0.4), down).intersectObjects([...standing]);
    if (hit) least = Math.min(least, at.y - hit.point.y);
  }
  return least;
}

/** Some pages there are, and what is left of each while somebody looks at something: `leftBetween` in `Hud.tsx`, measured. */
const PAGES: readonly (readonly [string, { readonly width: number; readonly height: number }, Free])[] = [
  ['a phone', { width: 390, height: 844 }, { left: 9, right: 381, top: 155, bottom: 669 }],
  ['a small phone', { width: 320, height: 568 }, { left: 9, right: 311, top: 179, bottom: 393 }],
  ['a phone on its side', { width: 844, height: 390 }, { left: 144, right: 701, top: 18, bottom: 298 }],
  ['a laptop', { width: 1280, height: 720 }, { left: 144, right: 1137, top: 18, bottom: 628 }],
];

/** Somebody with their head at it, and looking at it as they do by the end: where on the page each of these comes. */
function onPage(find: PlacedFind, page: { readonly width: number; readonly height: number }, free: Free, points: readonly THREE.Vector3[], upTo = 1): { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } {
  const camera = new THREE.PerspectiveCamera(lensOn(find, page, free, 1, false), page.width / page.height, 0.01, 50);
  camera.position.set(find.eye.x, find.eye.y, find.eye.z);
  camera.lookAt(new THREE.Vector3(...aimAt(find, page, free, upTo)));
  camera.updateMatrixWorld();
  const on = points.map((point) => point.clone().project(camera));
  const [x, y] = [on.map((p) => ((p.x + 1) / 2) * page.width), on.map((p) => ((1 - p.y) / 2) * page.height)];
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
}

const WHEN = { year: 2026, ago: 1, visit: 2 };
/** All of them, each off the sheet that its own campsite has. */
const every = (models: typeof FINDS): ReadonlyMap<string, MadeFind> =>
  new Map(ENVIRONMENTS.flatMap(({ secrets }) => [...makeFinds(Object.fromEntries(Object.entries(models).filter(([id]) => secrets.some((secret) => secret.id === id.split('/')[0]))), () => WHEN).made]));
const [made, left] = [every(FINDS), every(LEFT)];
const shots = (find: PlacedFind): THREE.Vector3[] => [find.at, find.eye].map(({ x, y, z }) => new THREE.Vector3(x, y, z));

const box = (one: MadeFind, open: number): THREE.Box3 => {
  one.pose(open);
  return new THREE.Box3().setFromBufferAttribute(one.geometry.getAttribute('position') as THREE.BufferAttribute);
};
/** The named things as they stand, to ask what is where. */
const meshed = (landmarks: readonly StandingLandmark[]): THREE.Mesh[] =>
  landmarks.flatMap((one) =>
    [one.made, ...(one.made.inside ? [one.made.inside] : [])].map((made) => {
      const mesh = new THREE.Mesh(made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      mesh.position.set(one.x, one.y, one.z);
      mesh.rotation.y = Math.PI / 2 - one.rotation;
      mesh.updateMatrixWorld();
      return mesh;
    }),
  );

/** What is no thing at all, but the sky in some water. Nobody has made a model of it, and there cannot be too much of it. */
const SKY = new Set(ENVIRONMENTS.flatMap(({ secrets }) => secrets.filter(({ mirroredIn }) => mirroredIn !== undefined).map(({ id }) => id)));
/** What is only ever found once, at each of them, and which of those leave something behind to be read. */
const ONCE = new Map(ENVIRONMENTS.map(({ id, secrets }) => [id, secrets.filter(({ oneTime }) => oneTime)]));
const once = (id: string): string[] => ONCE.get(id)!.map((secret) => secret.id);
const toRead = (id: string): string[] => ONCE.get(id)!.filter(({ leaves }) => leaves).map((secret) => secret.id);
/** And those, as they are on another evening. */
const readLater = (id: string, seed: string): readonly PlacedFind[] => (toRead(id).length > 0 ? camp(id, seed, once(id)).finds.filter((find) => toRead(id).includes(find.id)) : []);

describe.each(EVERY_CAMP)('what there is to find at %s, seed "%s"', (id, seed) => {
  const { world, ritual, finds } = camp(id, seed);
  const all = [...finds.map((find) => [find, world] as const), ...readLater(id, seed).map((find) => [find, camp(id, seed, once(id)).world] as const)];
  const landmarks = models(id, seed);
  const placed = findsOn(landmarks, ritual.curios);
  const standingIn = meshed(landmarks);

  it('is somewhere, all of it, and is in one place', () => {
    expect(finds.map((find) => find.id).sort()).toEqual(ritual.curios.map(({ secretId }) => secretId).sort());
    // The plan of a campsite has them where the one that is drawn does, but for those on a tree, which both have from the one wood.
    expect(finds.filter(({ onATree }) => !onATree).map(({ id: of, at, eye, stand }) => ({ of, at, eye, stand }))).toEqual(placed.map(({ id: of, at, eye, stand }) => ({ of, at, eye, stand })));
  });

  it('can be got to, and is looked at from there', () => {
    for (const [find, world] of all) {
      const thing = world.interactables.find((one) => one.id === `look:${find.id}`)!;
      for (const bearing of [0, 2.1, 4.2]) {
        const player = createPlayer(vec3(Math.cos(bearing) * 3, 0, Math.sin(bearing) * 3), bearing);
        const goal = overTo(thing, player, world);
        expect(Math.hypot(goal.x - find.stand.x, goal.z - find.stand.z)).toBeLessThan(1e-6);
        for (const target of wayTo(world, player.position, goal)) {
          for (let t = 0; t < 40 && Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.12; t += 1 / 60) stepPlayer(player, world, { target: vec3(target.x, 0, target.z) }, 1 / 60);
        }
        expect(Math.hypot(player.position.x - find.stand.x, player.position.z - find.stand.z), `${find.id}: they never got there`).toBeLessThan(0.3);
        // And up to it, if it is up a ladder.
        if (find.rungs) {
          expect(downTo(find, player), find.id).toBe(0);
          const on: OnLadder = { id: find.id, rungs: find.rungs, from: { ...player.position }, up: 0 };
          while (on.up < find.rungs.many) {
            stepLadder(on, true, 1 / 60);
            stepPlayer(player, world, { carried: feetOn(on) }, 1 / 60);
          }
        }
        expect(downTo(find, player), find.id).toBe(1);
        expect(hasLeftFind(find, player)).toBe(false);
      }
    }
  });

  it('is within reach of somebody leaning over from there, and has their head above the ground', () => {
    for (const [find] of all) {
      const { eye } = find;
      const stand = find.rungs?.top ?? { ...find.stand, y: groundOf(id, seed)(find.stand.x, find.stand.z) };
      // As far as anybody leans with their feet where they are.
      expect(Math.hypot(eye.x - stand.x, eye.z - stand.z), `${find.id}: their head is nowhere near their feet`).toBeLessThan(1.15);
      expect(eye.y - groundOf(id, seed)(eye.x, eye.z), `${find.id}: their head is in the ground`).toBeGreaterThan(0.16);
      expect(eye.y, `${find.id}: nobody is as tall as that`).toBeLessThan(stand.y + LOCOMOTION.eyeHeight + 0.75);
      expect(awayFrom(find), find.id).toBeGreaterThan(0.25);
      // Nobody can get any nearer to the boat than that.
      expect(awayFrom(find), find.id).toBeLessThan(find.id === 'cb_boat_name' ? 12 : 4.5);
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
    for (const [find] of all) {
      const [at, eye] = shots(find);
      const ray = new THREE.Raycaster(eye, at!.clone().sub(eye!).normalize(), 0.01, at!.distanceTo(eye!) - 0.03);
      expect(ray.intersectObjects(standingIn).map(({ distance }) => distance.toFixed(2)), `${find.id} is behind something`).toEqual([]);
      const [dx, dz] = [at!.x - eye!.x, at!.z - eye!.z];
      for (const { x, z, trunk } of standing(id, seed)) {
        // Inside one is not behind it.
        if (Math.hypot(at!.x - x, at!.z - z) < trunk) continue;
        const t = Math.max(0, Math.min(1, ((x - eye!.x) * dx + (z - eye!.z) * dz) / (dx * dx + dz * dz)));
        expect(Math.hypot(eye!.x + dx * t - x, eye!.z + dz * t - z), `${find.id} is behind a tree`).toBeGreaterThan(trunk * 0.9);
      }
    }
  });

  if (placed.some((one) => LIES_ON_IT.has(one.id))) it('lies on what it is on, by the plan of the ground and by the ground as it is drawn', () => {
    const grid = terrainGridFor(world.seed, world.radius, world.basin);
    const drawn = standLandmarks({ environmentId: id, seed: world.seed, radius: world.radius, basin: world.basin, ...asDrawn(world.line ? dugOut(grid) : grid), landmarks: ritual.landmarks, leftHere: ritual.leftHere });
    for (const [find, on] of [...placed.map((one) => [one, standingIn] as const), ...findsOn(drawn, ritual.curios).map((one) => [one, meshed(drawn)] as const)]) {
      if (!LIES_ON_IT.has(find.id)) continue;
      const over = overWhatIsUnder(made.get(find.id)!, find.lies, on);
      expect(over, `${find.id} is not on anything`).toBeLessThan(0.004);
      expect(over, `${find.id} is in it`).toBeGreaterThan(-0.004);
    }
  });

  it('has nothing to find again of what is only ever found once, and has what that left', () => {
    const [found, read] = [once(id), toRead(id)];
    const later = camp(id, seed, found);
    // All the rest of it is where it was, but for how high the water stands on a gauge.
    const places = (of: typeof finds) => of.filter((find) => !found.includes(find.id)).map(({ id: one, at, eye, stand }) => ({ one, x: at.x, z: at.z, eye, stand }));
    expect(places(later.finds)).toEqual(places(finds));
    // But for what is written on what it left.
    expect(later.ritual.curios.filter(({ secretId }) => found.includes(secretId)).map(({ secretId, reads }) => [secretId, reads !== undefined])).toEqual(read.map((one) => [one, true]));
    expect(later.world.interactables.filter((one) => found.includes(one.id.replace('look:', ''))).map((one) => one.id)).toEqual(read.map((one) => `look:${one}`));
    expect(finds.filter((find) => read.includes(find.id))).toEqual([]);
    const there = leftOn(landmarks, later.ritual).filter((one) => LEFT[one.id]);
    expect(there.map((one) => one.id).sort()).toEqual(Object.keys(LEFT).filter((one) => found.includes(one.split('/')[0]!)).sort());
    // It was drawn as well as what was left behind, which nobody can pick up, and so was put back for as long as they looked at it.
    expect(leftOn(landmarks, later.ritual).filter((one) => read.includes(one.id))).toEqual([]);
    expect(later.ritual.leftHere.every(({ ago }) => ago === 2)).toBe(true);
    // What lies on something lies on it, and not over it or in it.
    for (const one of there.filter((each) => LEFT_ON_IT.has(each.id))) {
      const over = overWhatIsUnder(left.get(one.id)!, one.lies, standingIn);
      expect(over, `${one.id} is not on anything`).toBeLessThan(0.02);
      expect(over, `${one.id} is in it`).toBeGreaterThan(-0.03);
    }
  });
});

describe('each of them', () => {
  it('is one that a campsite has, and there is one for each that is found by looking at it', () => {
    // But for the one that is a book, which is taken out and read, and the one that is the sky.
    const all = ENVIRONMENTS.flatMap((one) => {
      const { register } = worldContentFor(one);
      return one.secrets.filter((secret) => isLookedAt(secret) && !SKY.has(secret.id) && secret.id !== register?.tells).map((secret) => secret.id);
    });
    expect([...SKY]).toEqual(['lm_pothole_sky']);
    // And one for each that leaves something to be read.
    expect(Object.keys(FINDS).sort()).toEqual([...all, ...ENVIRONMENTS.flatMap((one) => toRead(one.id))].sort());
  });

  it('leaves something behind only if that is the one time it is found', () => {
    const every = ENVIRONMENTS.flatMap(({ id }) => once(id));
    for (const id of Object.keys(LEFT)) expect(every).toContain(id.split('/')[0]);
  });

  /** Where not all of it is to be looked at: it is a part of something larger, or something that was over it is put to one side. */
  const SOME_OF_IT = new Set([
    ...['ph_carved_initials', 'mf_the_table_carving', 'mf_the_pole_mark', 'lm_survey_marker', 'lm_sixth_cairn', 'ab_thirty_second_stake', 'ff_lintel_date', 'ln_the_rods'],
    ...['ph_squirrel_hoard', 'ls_boot_in_the_planks', 'ls_fox_brings_something', 'cb_coffee_can_tackle', 'cb_gauge_reading', 'cs_cache_logbook', 'ff_turves_that_never_dried', 'ch_the_hut_shelf', 'sg_windmill_plate'],
  ]);

  it.each(PAGES)('can all be seen by the time it has been looked at, with nothing over it and as large as that leaves room for, on %s', (_, page, free) => {
    for (const find of EVERY_CAMP.filter(([, seed]) => seed === SEEDS[0]).flatMap(([id, seed]) => [...camp(id, seed).finds, ...readLater(id, seed)])) {
      if (SKY.has(find.id)) continue;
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
      // The lens goes no narrower than that, however far off it is.
      if (lensOn(find, page, free, 1, false) > 8.5) expect(Math.max(wide / (free.right - free.left), high / (free.bottom - free.top)), `${find.id} could be larger`).toBeGreaterThan(0.8);
    }
  });

  it('is still looked at whole where the letters are so large that there is no room left', () => {
    // A small phone with every button's name on it, the text at its largest and a torch in the hand, measured.
    const [page, free] = [{ width: 320, height: 568 }, { left: 0, right: 320, top: 232, bottom: 228 }];
    for (const find of EVERY_CAMP.filter(([, seed]) => seed === SEEDS[0]).flatMap(([id, seed]) => camp(id, seed).finds)) {
      if (SKY.has(find.id)) continue;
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
    for (const [id, { geometry }] of [...made, ...left]) expect(geometry.getAttribute('position').count / 3, id).toBeLessThan(420);
  });
});

describe('what is at the bottom of the water', () => {
  const sunken = EVERY_CAMP.flatMap(([id, seed]) => camp(id, seed).finds.filter(({ at }) => at.y < WATER_Y).map((find) => ({ id, seed, find })));

  it('is what has been made to waver, and is the two that there are', () => {
    const waver = Object.keys(FINDS).filter((one) => FINDS[one]!.wavers);
    expect(waver.sort()).toEqual(['ln_the_quartz_seam', 'mc_thing_in_the_tarn']);
    expect([...new Set(sunken.map(({ find }) => find.id))].sort()).toEqual(waver);
  });

  it('is further down than anybody can wade, and not so far that it cannot be made out', () => {
    for (const { id, seed, find } of sunken) {
      const ground = groundOf(id, seed);
      expect(WATER_Y - ground(find.at.x, find.at.z), `${find.id}, ${seed}: they could stand there`).toBeGreaterThan(0.85);
      // As `render/water.ts` has it: by how deep it is where they look through it, and how far down they look.
      const { at, eye } = find;
      const t = (eye.y - WATER_Y) / (eye.y - at.y);
      const deep = WATER_Y - ground(eye.x + (at.x - eye.x) * t, eye.z + (at.z - eye.z) * t);
      const straight = (eye.y - at.y) / awayFrom(find);
      const { clarity } = ENVIRONMENTS.find((one) => one.id === id)!.scene.water!;
      expect(Math.exp(-deep * murkOf(clarity) * (1 + 0.8 / Math.max(straight, 0.3))), `${find.id}, ${seed}: it is lost in it`).toBeGreaterThan(0.3);
    }
  });

  it('does not keep still until somebody has looked at it for a while, and then it does', () => {
    for (const one of [made.get('ln_the_quartz_seam')!, left.get('ln_the_quartz_seam')!, made.get('mc_thing_in_the_tarn')!]) {
      const corners = (open: number, seconds: number): number[] => {
        one.pose(open, seconds);
        return [...(one.geometry.getAttribute('position') as THREE.BufferAttribute).array];
      };
      const furthest = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
      expect(furthest(corners(0, 1), corners(0, 1.5))).toBeGreaterThan(0.005);
      // Never further than keeps it the shape it is.
      expect(furthest(corners(0, 1), corners(1, 1))).toBeLessThan(0.03);
      expect(furthest(corners(1, 1), corners(1, 1.5))).toBe(0);
      // For somebody who has asked for things to keep still it is always the same moment.
      expect(furthest(corners(0, 0), corners(0, 0))).toBe(0);
      one.pose(0);
    }
  });
});

describe('the board on the piling at Cicada Bottoms', () => {
  const HERE = 'cicada_bottoms';
  const gaugeOf = (finds: readonly PlacedFind[]): PlacedFind => finds.find(({ id }) => id === 'cb_gauge_reading')!;
  /** What it says at so high up, feet: it was nailed on by its own figures. */
  const reads = (find: PlacedFind, y: number): number => GAUGE.looked + (y - find.at.y) / GAUGE.footM;
  const campsite = ENVIRONMENTS.find(({ id }) => id === HERE)!;

  it('stands where there is always water to be read off it', () => {
    for (const seed of [...SEEDS, 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']) {
      const find = gaugeOf(camp(HERE, seed).finds);
      expect(WATER_Y - groundOf(HERE, seed)(find.at.x, find.at.z), seed).toBeGreaterThan(0.15);
    }
  });

  it('is never quite the same number twice', () => {
    const said = [1, 2, 3, 4, 5, 6].map((visitIndex) => {
      const { landmarks, curios, variations } = createRitual({ campsiteSeed: 'hollow', environmentId: HERE, world: worldContentFor(campsite), visitIndex });
      const { world } = camp(HERE, 'hollow');
      const standing = standLandmarks({ environmentId: HERE, seed: world.seed, radius: world.radius, basin: world.basin, ground: groundOf(HERE, 'hollow'), landmarks, leftHere: [], planOnly: true });
      const number = reads(gaugeOf(findsOn(standing, curios)), WATER_Y);
      // And it is higher on a night when the water is.
      expect(number).toBeCloseTo(lerp(...GAUGE.tonight, variations.role('water-level')!), 5);
      return number.toFixed(2);
    });
    expect(new Set(said).size).toBe(6);
  });

  it('has the mark on it at the height that it is at on every tree, and that is three metres up', () => {
    const { made: here, sheet } = makeFinds(Object.fromEntries(Object.entries(FINDS).filter(([id]) => campsite.secrets.some((secret) => secret.id === id))), () => WHEN);
    const { width, data } = sheet.image as unknown as { width: number; data: Uint8Array };
    for (const seed of SEEDS) {
      const find = gaugeOf(camp(HERE, seed).finds);
      const mesh = new THREE.Mesh(here.get(find.id)!.geometry, new THREE.MeshBasicMaterial());
      mesh.applyMatrix4(find.lies);
      mesh.updateMatrixWorld();
      const [across, , out] = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(find.lies, i));
      /** The palest there is of it so high up, which is never a figure or the line that one stands on. */
      const bright = (y: number): number =>
        Math.max(
          ...Array.from({ length: 13 }, (_, i) => {
            const from = new THREE.Vector3(find.at.x, y, find.at.z).addScaledVector(across!, (i - 6) * 0.02).addScaledVector(out!, 0.5);
            const { uv } = new THREE.Raycaster(from, out!.clone().negate()).intersectObject(mesh)[0]!;
            const at = (Math.floor(uv!.y * width) * width + Math.floor(uv!.x * width)) * 4;
            return data[at]! + data[at + 1]! + data[at + 2]!;
          }),
        );
      const flood = highWaterBy(models(HERE, seed))!;
      expect(flood - WATER_Y).toBeGreaterThan(2.75);
      expect(flood - WATER_Y).toBeLessThan(3.25);
      for (const down of [0.02, 0.05, 0.08]) {
        expect(bright(flood - down), `${seed}, under it`).toBeLessThan(240);
        expect(bright(flood + down), `${seed}, over it`).toBeGreaterThan(400);
      }
    }
  });

  it('is looked at from the water up, and is not for somebody who has asked for things to keep still', () => {
    const [seed] = SEEDS as [string];
    const find = gaugeOf(camp(HERE, seed).finds);
    expect([0, 0.1, 0.8, 1].map((seen) => upIt(find, seen, false))).toEqual([0, 0, 1, 1]);
    expect(upIt(find, 0, true)).toBe(1);
    // Nothing else is so tall that it has to be.
    expect(upIt({ ...find, first: undefined } as unknown as PlacedFind, 0, false)).toBe(1);
    for (const [name, page, free] of PAGES) {
      const at = (y: number): THREE.Vector3[] => [new THREE.Vector3(find.at.x, y, find.at.z)];
      // Where the water is to begin with, and where it was by the end: each of them with nothing of the page over it.
      for (const [y, upTo] of [[WATER_Y, 0], [highWaterBy(models(HERE, seed))!, 1]] as const) {
        const { left: x, top } = onPage(find, page, free, at(y), upTo);
        expect(x, name).toBeGreaterThan(free.left);
        expect(x, name).toBeLessThan(free.right);
        expect(top, `${name}, ${upTo}`).toBeGreaterThan(free.top);
        expect(top, `${name}, ${upTo}`).toBeLessThan(free.bottom);
      }
    }
  });

  it('has a tree with the mark on it in the same look', () => {
    for (const seed of SEEDS) {
      const find = gaugeOf(camp(HERE, seed).finds);
      const flood = highWaterBy(models(HERE, seed))!;
      for (const [name, page, free] of PAGES) {
        const beside = standing(HERE, seed).filter(({ x, z }) => {
          const ahead = (x - find.eye.x) * (find.at.x - find.eye.x) + (z - find.eye.z) * (find.at.z - find.eye.z) > 0;
          if (!ahead) return false;
          const on = onPage(find, page, free, [new THREE.Vector3(x, flood, z)]);
          return on.left > free.left && on.left < free.right && on.top > free.top && on.top < free.bottom;
        });
        expect(beside.length, `${seed}, on ${name}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('the ledge in the bent pine at Ashfall', () => {
  const HERE = 'ashfall_barrens';
  const here = (seed: string) => {
    const { finds, landmarks, wood, world } = camp(HERE, seed);
    return {
      find: finds.find(({ id }) => id === 'ab_ravens_shelf')!,
      tub: landmarks.find(({ id }) => id === 'the_tub')!,
      pine: wood!.trees.find(({ landmarkId }) => landmarkId === 'bent_pine')!,
      world,
    };
  };
  const MANY = [...SEEDS, 'four', 'five', 'six', 'seven', 'eight'];

  it('is over the head of anybody on the ground, and not of somebody on the bench', () => {
    for (const seed of MANY) {
      const { find } = here(seed);
      // What lies there lies a little lower than the middle of what they look at.
      const floor = find.at.y - groundOf(HERE, seed)(find.stand.x, find.stand.z) - 0.045;
      expect(floor, seed).toBeGreaterThan(LOCOMOTION.eyeHeight + 0.15);
      expect(floor, seed).toBeLessThan(TUB_BENCH.high + LOCOMOTION.eyeHeight - 0.05);
    }
  });

  it('has them up on the bench for it, from whichever side they come', () => {
    for (const seed of MANY) {
      const { find, tub, world } = here(seed);
      const thing = world.interactables.find(({ id }) => id === `look:${find.id}`)!;
      for (const [aside, out] of [[1.2, 2.5], [-3.5, 0.2], [-1.6, -2.6], [-1.6, 2.2], [1.6, -0.9]] as const) {
        const from = outOfFrame(tub, aside, out);
        const player = createPlayer(vec3(from.x, footing(world, from.x, from.z), from.z), 0);
        for (let t = 0; t < 12; t += 1 / 60) {
          const { x, z } = overTo(thing, player, world);
          stepPlayer(player, world, { target: vec3(x, 0, z) }, 1 / 60);
        }
        const { x, y, z } = player.position;
        expect(standingOn(world, x, z, y)?.of, `${seed}, from ${aside}, ${out}`).toBe('boards');
        expect(y - groundOf(HERE, seed)(x, z), `${seed}, from ${aside}, ${out}`).toBeGreaterThan(TUB_BENCH.high - 0.08);
      }
    }
  });

  it('is in the same place to the tub whatever else there is at the campsite', () => {
    const environment = ENVIRONMENTS.find(({ id }) => id === HERE)!;
    const world = worldContentFor(environment);
    const places = Array.from({ length: 60 }, (_, i) => {
      const { landmarks } = createRitual({ campsiteSeed: `camp ${i}`, environmentId: HERE, world, walkableRadiusM: campsiteRadiusM(environment) });
      const [tub, pine] = ['the_tub', 'bent_pine'].map((id) => landmarks.find((one) => one.id === id)!) as [(typeof landmarks)[number], (typeof landmarks)[number]];
      // And nothing else has been put down where it stands.
      for (const other of landmarks) if (other !== pine && other !== tub) expect(Math.hypot(other.x - pine.x, other.z - pine.z), `${other.id}, camp ${i}`).toBeGreaterThan(1.6);
      const { x, z } = intoFrame(tub.rotation, pine.x - tub.x, pine.z - tub.z);
      return [x.toFixed(3), z.toFixed(3)].join(' ');
    });
    expect(new Set(places).size).toBe(1);
  });

  it('has none of the tree growing through it, or hanging in front of it', () => {
    for (const seed of MANY) {
      const { find, pine, world } = here(seed);
      const into = find.lies.clone().invert();
      const away = awayFrom(find);
      const over = seenOfTree(pine, world.seed).filter((point) => {
        const { x, y, z } = point.applyMatrix4(into);
        // Off the top of what lies there and up to their eyes, no wider than what they see of it.
        return z > 0 && z < away && Math.abs(x) < (find.wide / 2) * (1 - z / away) && Math.abs(y) < (find.high / 2) * (1 - z / away);
      });
      expect(over, seed).toHaveLength(0);
      expect(LEDGE.out, 'it is on the trunk, and not in it').toBeGreaterThan(LEDGE.thick);
    }
  });
});

describe('the hoard in the snag', () => {
  it('has something in it that was on the stump, for whoever has been here before', () => {
    const on = (visit: number): number => makeFinds({ ph_squirrel_hoard: FINDS.ph_squirrel_hoard! }, () => ({ ...WHEN, visit })).made.get('ph_squirrel_hoard')!.geometry.getAttribute('position').count / 3;
    expect(on(2)).toBe(on(3));
    // One flat thing: its top, its sides and its ends.
    expect(on(2) - on(1)).toBeGreaterThan(5);
    expect(on(2) - on(1)).toBeLessThanOrEqual(12);
  });
});

describe('what the fox has put on the log', () => {
  const ID = 'ls_fox_brings_something';
  const spec = ENVIRONMENTS.flatMap(({ secrets }) => secrets).find(({ id }) => id === ID)!.brought!;
  const one = makeFinds({ [ID]: FINDS[ID]! }, () => WHEN).made.get(ID)!;
  const position = one.geometry.getAttribute('position') as THREE.BufferAttribute;
  /** Where every corner of it is, with so many of them there, and the newest looked at for so long. */
  const corners = (many: number, open = 0): readonly THREE.Vector3[] => {
    one.pose(open, 0, many);
    return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
  };
  /** Which corners there is anything to see of. */
  const there = (many: number): readonly number[] => corners(many).flatMap((at, i) => (at.length() > 1e-6 ? [i] : []));

  it('is what its file says it brings, one more of them each time', () => {
    expect(PUT_DOWN.map(({ what }) => what)).toEqual(spec.things);
    const many = [0, ...spec.things.map((_, i) => i + 1)].map((n) => there(n).length);
    for (let n = 1; n < many.length; n++) expect(many[n]! - many[n - 1]!, `the ${spec.things[n - 1]}`).toBeGreaterThan(60);
    // The top of the log, which there is always.
    expect(many[0]).toBeLessThan(60);
  });

  it('lies on the log, each of them, and none of them on another', () => {
    const before = new Set(there(0));
    const lies = spec.things.map((_, i) => {
      const earlier = new Set(there(i));
      const now = corners(i + 1);
      return there(i + 1).filter((at) => !earlier.has(at) && !before.has(at)).map((at) => now[at]!);
    });
    for (const [i, points] of lies.entries()) {
      const low = Math.min(...points.map(({ z }) => z));
      expect(low, `${spec.things[i]} ${i + 1} is in the log`).toBeGreaterThan(0);
      expect(low, `${spec.things[i]} ${i + 1} is not on anything`).toBeLessThan(0.006);
      // And there is log under the whole of it.
      for (const { x, y } of points) expect(Math.max(Math.abs(x) - 0.24, Math.abs(y) - 0.18)).toBeLessThan(0);
      for (const [k, others] of lies.entries()) if (k > i) for (const a of points) for (const b of others) expect(Math.hypot(a.x - b.x, a.y - b.y), `${i + 1} and ${k + 1}`).toBeGreaterThan(0.006);
    }
  });

  it('has the last of them taken up to be looked at, and the others left where they are', () => {
    for (let many = 1; many <= spec.things.length; many++) {
      const older = new Set(there(many - 1));
      const [lying, held] = [corners(many), corners(many, 1)];
      lying.forEach((at, i) => {
        if (at.length() < 1e-6) return;
        if (older.has(i)) expect(held[i]!.distanceTo(at)).toBeLessThan(1e-6);
        else expect(held[i]!.z, `${many}`).toBeGreaterThan(0.06);
      });
    }
  });

  it.each(PAGES)('has all of them where nothing is over them, however many there are, on %s', (_, page, free) => {
    const wood = new Set(there(0));
    for (const seed of SEEDS) {
      const find = camp('longlight_shore', seed).finds.find(({ id }) => id === ID)!;
      for (let many = 1; many <= spec.things.length; many++) {
        const mine = there(many).filter((i) => !wood.has(i));
        const held = corners(many, 1);
        const is = onPage(find, page, free, mine.map((i) => held[i]!.clone().applyMatrix4(find.lies)));
        for (const [side, gone] of Object.entries({ left: free.left - is.left, right: is.right - free.right, top: free.top - is.top, bottom: is.bottom - free.bottom })) expect(gone, `${many} of them, past the ${side}`).toBeLessThan(0);
      }
    }
  });
});

describe('going up to what one of them is on', () => {
  // Two of these were a hand's breadth out of reach from there, or were not, by how the last step of the way came out.
  it.each([
    ['lantern_mesa', 'pothole', 'lm_pothole_sky'],
    ['sweetgrass_coulee', 'buffalo_rub', 'sg_the_rub_stone'],
    ['cedar_switchback', 'the_cache_box', 'cs_cache_logbook'],
    ['pine_hollow', 'leaning_snag', 'ph_squirrel_hoard'],
  ] as const)('has it there to be looked at as soon as that has said what it is: at %s, %s', (id, landmark, secret) => {
    for (const seed of SEEDS) {
      const { world, ritual, landmarks } = camp(id, seed);
      const [thing, curio] = [world.interactables.find((one) => one.id === landmark)!, ritual.curios.find(({ secretId }) => secretId === secret)!];
      const was = { there: curio.there, introduced: landmarks.map(({ introduced }) => introduced) };
      // From the fire, or near it.
      for (const by of [-0.2, 0, 0.2]) {
        const from = Math.atan2(thing.z, thing.x) + by;
        const player = createPlayer(vec3(Math.cos(from) * 3, 0, Math.sin(from) * 3), from);
        for (const target of wayTo(world, player.position, overTo(thing, player, world))) {
          for (let t = 0; t < 40 && Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.19; t += 1 / 60) stepPlayer(player, world, { target: vec3(target.x, 0, target.z) }, 1 / 60);
        }
        player.facing = Math.atan2(thing.z - player.position.z, thing.x - player.position.x);
        curio.there = true;
        expect(offered(ritual, player, world)?.id, `${seed}: what it is comes first`).toBe(landmark);
        for (const one of landmarks) one.introduced = true;
        expect(offered(ritual, player, world)?.id, seed).toBe(`look:${secret}`);
        landmarks.forEach((one, i) => (one.introduced = was.introduced[i]!));
      }
      curio.there = was.there;
    }
  });
});

describe('looking at one', () => {
  const find: PlacedFind = { id: 'x', label: 'X', at: vec3(5, 0.5, 0), eye: vec3(4.4, 1, 0), stand: { x: 4, z: 0 }, wide: 0.3, high: 0.2, lies: new THREE.Matrix4() };

  it('opens it in as long as it takes to find, and puts it back when they have gone', () => {
    const seen = new Seen();
    const long = 9;
    for (let t = 0; t < long * 0.5; t += 1 / 60) seen.step(1 / 60, 'x', long);
    expect(seen.of('x')).toBeGreaterThan(0.5);
    expect(seen.of('x')).toBeLessThan(0.7);
    for (let t = 0; t < long * 0.4; t += 1 / 60) seen.step(1 / 60, 'x', long);
    // All there is to see of it is there to be seen before anything is said about it.
    expect(seen.of('x')).toBe(1);
    for (let t = 0; t < 1; t += 1 / 60) seen.step(1 / 60, null, long);
    expect(seen.of('x')).toBeGreaterThan(0);
    expect(seen.of('x')).toBeLessThan(0.5);
    for (let t = 0; t < 1; t += 1 / 60) seen.step(1 / 60, 'y', long);
    expect(seen.of('x')).toBe(0);
  });

  it('has what there is only to read up in front of them in a few seconds, and not in as long as it takes to sit and wait for it to happen', () => {
    const { ritual } = camp('longlight_shore', SEEDS[0]!, once('longlight_shore'));
    expect(takes(ritual, 'ls_light_stutters')).toBeLessThan(8);
    expect(ritual.discovery.secrets.find(({ secret }) => secret.id === 'ls_light_stutters')!.requiredSeconds).toBeGreaterThan(15);
    const float = ritual.discovery.secrets.find(({ secret }) => secret.id === 'ls_float_with_a_name')!;
    expect(takes(ritual, 'ls_float_with_a_name')).toBe(float.requiredSeconds);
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
