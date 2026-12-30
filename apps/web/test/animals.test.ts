/**
 * The animals: that each has a body, and is where its campsite says it lives.
 *
 * For a long time all sixty-five were the same black box on a straight line in
 * from the dark, so the loon stood on the bank and the seal came up the beach.
 * Nothing here says what one should look like, which is what looking is for. It
 * says the things that would be wrong with any of them: feet that are not on
 * the ground, a bird beside its branch, a fox that walks into the sea.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import {
  Rng,
  animalFooting,
  bringIn,
  createWildlife,
  createWildlifeInput,
  drainWildlifeEvents,
  dryBy,
  stepWildlife,
  vec3,
  type WildlifeAnimal,
  type WildlifeCountry,
  type WildlifeSpecies,
  type WildlifeState,
} from '@somemore/sim';
import { ANIMALS } from '../src/render/animalModels.js';
import { Body, Pose, type AnimalModel, type Doing } from '../src/render/animalMaker.js';
import { AnimalSheet } from '../src/render/animalSheet.js';
import { countryOf } from '../src/scene/country.js';
import { Party, largerThanLife } from '../src/scene/party.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

const KINDS = ENVIRONMENTS.flatMap(({ id, wildlife }) => wildlife.map((species) => [species.id, species as WildlifeSpecies, id] as const));
/** Clouds of something, which are lights or specks and not bodies, and the two there is only ever a sign of. */
const NOT_BODIES = ['firefly', 'thermal_midge', 'brine_fly', 'curlew', 'black_bear_sign'];
const BODIES = KINDS.filter(([id]) => !NOT_BODIES.includes(id));

const STANDING: Doing = { time: 3, own: 0.4, speed: 0, beat: 0, aloft: 0, rest: 1, look: [0, 0], alarm: 0, interest: 0.5, slope: 0, lean: 0 };

function one(id: string, which = 0): { model: AnimalModel; hide: ReturnType<Body['hide']>; at: (doing?: Partial<Doing>) => Float32Array; pose: Pose } {
  const model = ANIMALS[id]!;
  const sheet = new AnimalSheet(1);
  const body = new Body(sheet.page);
  model.build(body, sheet.cells(id, model), which);
  const hide = body.hide();
  const pose = new Pose(hide);
  const out = new Float32Array(hide.goesWith.length * 3);
  return {
    model,
    hide,
    pose,
    at(doing = {}) {
      model.pose(pose, { ...STANDING, ...doing });
      pose.write(out);
      return out;
    },
  };
}

const heights = (corners: Float32Array): number[] => Array.from({ length: corners.length / 3 }, (_, i) => corners[i * 3 + 1]!);

describe('a body for each of them', () => {
  it('is there for every kind that can be seen', () => {
    for (const [id, species] of KINDS) {
      const { on, flies, pace } = species.haunt!;
      const none = on === 'unseen' || (flies === true && pace < 0.3);
      expect(NOT_BODIES.includes(id), id).toBe(none);
      expect(ANIMALS[id] === undefined, id).toBe(none);
    }
  });

  it.each(BODIES)('%s stands on what it stands on', (id, species) => {
    const { model, hide, at } = one(id);
    const { on, passes, hides } = species.haunt!;
    if (on === 'air' || (passes && on !== 'ground')) return;
    const corners = at();
    // What hangs down behind a branch is meant to.
    const hangs = Object.entries(hide.named).flatMap(([name, joint]) => (on === 'perch' && /^(tail|fold|root|wing)/.test(name) ? [joint] : []));
    const lowest = Math.min(...heights(corners).filter((_, i) => !hangs.includes(hide.goesWith[i]!)));
    if (on === 'water' || hides) expect(lowest).toBeLessThan(0.005);
    else {
      expect(lowest).toBeGreaterThan(-0.045 * model.longM);
      expect(lowest).toBeLessThan(0.045 * model.longM);
    }
  });

  it.each(BODIES)('%s has its outside on the outside', (id) => {
    const { hide } = one(id);
    let inside = 0;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < hide.position.length; i += 9) {
      inside += a.fromArray(hide.position, i).dot(b.fromArray(hide.position, i + 3).cross(c.fromArray(hide.position, i + 6)));
    }
    expect(inside).toBeGreaterThan(0);
  });

  it.each(BODIES)('%s has two eyes, or none, and they are on it and look out of it', (id) => {
    const { hide, model } = one(id);
    expect([0, 2]).toContain(hide.eyes.length);
    if (model.shine) expect(hide.eyes).toHaveLength(2);
    for (const { at, out } of hide.eyes) {
      let near = Infinity;
      for (let i = 0; i < hide.position.length; i += 3) near = Math.min(near, Math.hypot(hide.position[i]! - at[0], hide.position[i + 1]! - at[1], hide.position[i + 2]! - at[2]));
      expect(near).toBeLessThan(0.06 * model.longM + 0.004);
      expect(Math.hypot(...out)).toBeCloseTo(1, 3);
    }
  });

  it.each(BODIES)('%s keeps itself together, whatever it is doing', (id) => {
    const { model, at } = one(id);
    for (const doing of [
      {},
      { alarm: 1, look: [1.35, 0.7] as [number, number] },
      { speed: 3, beat: 0.3, rest: 0 },
      { speed: 9, beat: 0.8, aloft: 1, rest: 0, lean: 1.1, slope: 0.5 },
      { speed: 9, beat: 0.35, aloft: 1, rest: 0, lean: -1.1, slope: -0.9 },
      { time: 41.7, own: 0.9 },
    ]) {
      const corners = at(doing);
      for (let i = 0; i < corners.length; i += 3) expect(Math.hypot(corners[i]!, corners[i + 1]!, corners[i + 2]!)).toBeLessThan(1.6 * model.longM);
    }
  });

  it.each(BODIES)('%s is not more than there is room for, however many come', (id, species) => {
    const { hide } = one(id);
    const each = hide.goesWith.length / 3;
    expect(each).toBeLessThanOrEqual(620);
    expect(each * (species.haunt!.many ?? 1)).toBeLessThanOrEqual(2500);
  });

  it('makes the small ones larger than life, and nobody else', () => {
    expect(largerThanLife(1.2)).toBe(1);
    expect(largerThanLife(0.5)).toBe(1);
    expect(largerThanLife(0.12)).toBeGreaterThan(1.5);
    expect(largerThanLife(0.02)).toBe(1.75);
  });
});

/* -------------------------------------------------------------------------- */

const NOBODY = createWildlifeInput({ playerSpeed: 0, noise: 0, startle: 0, playerPosition: vec3(1.6, 0, 1.2) });

function place(id: string, seed: string): { country: WildlifeCountry; state: WildlifeState } {
  const { ritual, landmarks, ...rest } = camp(id, seed);
  const country = countryOf(rest, landmarks);
  const state = createWildlife({ campsiteSeed: 11, roster: ritual.wildlife.roster });
  state.country = country;
  return { country, state };
}

const STEP = 1 / 30;

/** Has it come, and hands back everywhere it was on the way. */
function comes(state: WildlifeState, id: string, seconds = 120, rng = new Rng(5)): { animal: WildlifeAnimal; been: { x: number; y: number; z: number; fast: number }[] } {
  // Nobody else, so that this is about this one.
  const animal = bringIn(state, id, rng)!;
  const been = [{ ...animal.position, fast: 0 }];
  const quiet = { ...NOBODY, cues: {} };
  for (let t = 0; t < seconds; t += STEP) {
    state.animals.splice(0, Infinity, animal);
    animal.patienceSeconds = Infinity;
    const { x, y, z } = animal.position;
    stepWildlife(state, quiet, STEP, rng);
    const p = animal.position;
    been.push({ ...p, fast: Math.hypot(p.x - x, p.y - y, p.z - z) / STEP });
    if (animal.phase === 'gone') break;
    // Going by is all that some of them do, and halfway is where that is.
    if (animal.species.haunt!.passes ? animal.phase !== 'approaching' : animal.phase === 'watching' && animal.phaseSeconds > 6) break;
  }
  return { animal, been };
}

describe('where each of them is to be found', () => {
  it.each(EVERY_CAMP)('%s (%s) has somewhere for everything that is particular about it', (id, seed) => {
    const { country, state } = place(id, seed);
    for (const { id: species, haunt } of state.roster) {
      if (!haunt?.by || haunt.by === 'shore') continue;
      const own = country.places.filter((spot) => spot.of === haunt.by && (spot.trunk !== undefined) === (haunt.on === 'trunk'));
      expect(own.length, species).toBeGreaterThan(0);
      if (haunt.on === 'perch') expect(own.length, species).toBeGreaterThanOrEqual(haunt.many ?? 1);
    }
  });

  it.each(KINDS)('%s goes where its note says and gets there on its own feet', (id, species, at) => {
    const { country, state } = place(at, SEEDS[1]!);
    const { world, places } = country;
    const haunt = species.haunt!;
    const { animal, been } = comes(state, id);
    const { position: p } = animal;
    const onLand = haunt.on === 'ground' || haunt.on === 'perch' || haunt.on === 'trunk';

    // It got somewhere, and it did not jump.
    expect(haunt.on === 'unseen' || haunt.always || animal.phase === 'watching' || animal.phase === 'gone' || animal.phase === 'fleeing', `${id} is still ${animal.phase}`).toBe(true);
    const most = Math.max(...been.map(({ fast }) => fast));
    expect(most).toBeLessThan(haunt.flies || haunt.on === 'air' ? haunt.pace * 1.8 + 1 : Math.max(3, haunt.pace * 4));

    if (haunt.on === 'water') {
      // The frog's water is in a tank.
      if (!haunt.by) expect(dryBy(world, p.x, p.z)).toBeLessThan(0);
      for (const spot of been) expect(haunt.by ? 0 : dryBy(world, spot.x, spot.z)).toBeLessThan(0.6);
    }
    if (haunt.on === 'ground' && !haunt.flies) {
      for (const spot of been) expect(dryBy(world, spot.x, spot.z), 'wet feet').toBeGreaterThan(-0.05);
      if (!haunt.hides && !haunt.passes) expect(p.y).toBeCloseTo(animalFooting(world, haunt, p, p.y + 0.1).y, 1);
    }
    if (haunt.on === 'perch' || haunt.on === 'trunk') {
      const near = places.filter(({ of }) => of === haunt.by).map((spot) => (spot.trunk === undefined ? Math.hypot(spot.x - p.x, spot.y - p.y, spot.z - p.z) : Math.abs(Math.hypot(spot.x - p.x, spot.z - p.z) - spot.trunk)));
      expect(Math.min(...near)).toBeLessThan(0.05);
    }
    if (haunt.on === 'shallows') {
      // At the edge of it, on one side or the other, and no deeper than its legs.
      expect(dryBy(world, p.x, p.z)).toBeLessThan(4);
      expect(p.y).toBeGreaterThan(-0.17 - (haunt.wadesM ?? 0));
    }
    if (haunt.on === 'air' && haunt.pace >= 0.3) expect(p.y).toBeGreaterThan(0.6);
    if (onLand && haunt.offM) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(haunt.offM - 2.5);
  });

  it('always has the frog in the stock tank, and says so once', () => {
    for (const seed of SEEDS) {
      const { country, state } = place('copperline_halt', seed);
      const water = country.places.find(({ of, wet }) => of === 'stock_tank' && wet)!;
      const rng = new Rng(3);
      const by = { ...NOBODY, cues: {}, playerPosition: vec3(water.x + 1.5, 0, water.z) };
      let said = 0;
      let down = 0;
      for (let t = 0; t < 240; t += STEP) {
        // Somebody stamps about twice.
        stepWildlife(state, t % 100 > 60 && t % 100 < 60.3 ? { ...by, startle: 1 } : by, STEP, rng);
        const frogs = state.animals.filter(({ species }) => species.id === 'stock_tank_frog');
        expect(frogs).toHaveLength(1);
        const [{ position: p }] = frogs as [WildlifeAnimal];
        expect(Math.hypot(p.x - water.x, p.z - water.z)).toBeLessThan(1);
        if (p.y < water.y - 0.2) down += STEP;
        said += drainWildlifeEvents(state).filter(({ kind, speciesId }) => kind === 'appeared' && speciesId === 'stock_tank_frog').length;
      }
      expect(said).toBe(1);
      // Frightened, it goes under, and is not gone for long.
      expect(down).toBeGreaterThan(20);
      expect(down).toBeLessThan(120);
    }
  });
});

/* -------------------------------------------------------------------------- */

describe('however many there are of it', () => {
  it.each(BODIES)('%s has a place each, and all of it is where the picture thinks it is', (id, species, at) => {
    const { country, state } = place(at, SEEDS[1]!);
    const haunt = species.haunt!;
    const { animal } = comes(state, id);
    const sheet = new AnimalSheet(1);
    const party = new Party(animal, id, ANIMALS[id]!, sheet, new Map(), country);
    const viewer = { x: 0, y: 1.6, z: 0 };
    const rng = new Rng(5);
    for (let t = 0; t < 8; t += STEP) {
      state.animals.splice(0, Infinity, animal);
      stepWildlife(state, { ...NOBODY, cues: {} }, STEP, rng);
      if (animal.phase === 'gone') break;
      party.follow(STEP, viewer);
    }
    const { geometry, members } = party;
    expect(members).toHaveLength(haunt.many ?? 1);
    const { center, radius } = geometry.boundingSphere!;
    const corner = new THREE.Vector3();
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) expect(corner.fromBufferAttribute(position, i).distanceTo(center)).toBeLessThan(radius);

    members.forEach((one, i) => {
      for (const other of members.slice(i + 1)) {
        // They run through one another, and stop apart.
        if (Math.max(one.speed, other.speed) > 0.1) continue;
        const between = Math.hypot(one.at.x - other.at.x, one.at.y - other.at.y, one.at.z - other.at.z);
        expect(between, `${i} of ${members.length}`).toBeGreaterThan(Math.min(0.1, party.model.longM * 0.5));
      }
      if (haunt.on === 'ground' && !haunt.hides && !haunt.flies && one.aloft < 0.1) {
        expect(one.at.y).toBeCloseTo(animalFooting(country.world, haunt, one.at, one.at.y + 0.1).y, 1);
        expect(dryBy(country.world, one.at.x, one.at.z)).toBeGreaterThan(-0.05);
      }
    });
  });
});
