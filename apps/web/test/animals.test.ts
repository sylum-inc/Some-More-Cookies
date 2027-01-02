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
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import {
  Rng,
  WATER_Y,
  angleDelta,
  animalFooting,
  bringIn,
  createWildlife,
  createWildlifeInput,
  drainWildlifeEvents,
  dryBy,
  inItsMouth,
  noseDown,
  offTheWater,
  sendFor,
  speciesAppearanceRate,
  stepWildlife,
  terrainHeight,
  vec3,
  type Vec3,
  type WildlifeAnimal,
  type WildlifeCountry,
  type WildlifeSpecies,
  type WildlifeState,
} from '@somemore/sim';
import { ANIMALS } from '../src/render/animalModels.js';
import { Body, Pose, type AnimalModel, type Doing } from '../src/render/animalMaker.js';
import { AnimalSheet } from '../src/render/animalSheet.js';
import { SPLIT_PINE } from '../src/render/floraSpecies.js';
import { WET } from '../src/render/geometry.js';
import { countryOf } from '../src/scene/country.js';
import { Party, largerThanLife } from '../src/scene/party.js';
import { treeStands } from '../src/scene/wood.js';
import { EVERY_CAMP, SEEDS, camp, undergrowth } from './camp.js';

const KINDS = ENVIRONMENTS.flatMap(({ id, wildlife }) => wildlife.map((species) => [species.id, species as WildlifeSpecies, id] as const));
/** Clouds of something, which are lights or specks and not bodies, and the two there is only ever a sign of. */
const NOT_BODIES = ['firefly', 'thermal_midge', 'brine_fly', 'curlew', 'black_bear_sign'];
const BODIES = KINDS.filter(([id]) => !NOT_BODIES.includes(id));
/** Whatever comes as itself, and not as a cloud. Those are in `clouds.test.ts`. */
const GOERS = KINDS.filter(([, { haunt }]) => !haunt!.swarms);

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
  const country = countryOf(rest, landmarks, undergrowth(id, seed));
  const state = createWildlife({ campsiteSeed: 11, roster: ritual.wildlife.roster });
  state.country = country;
  return { country, state };
}

const STEP = 1 / 30;
/** How high the ground is over the water there, whatever there is on it, metres. */
const overTheWater = ({ seed, amplitude, basin }: WildlifeCountry['world'], { x, z }: { x: number; z: number }): number => terrainHeight(x, z, seed, amplitude, basin) - WATER_Y;

/** Has it come, and hands back everywhere it was on the way. */
function comes(state: WildlifeState, id: string, { seconds = 120, by = NOBODY } = {}, rng = new Rng(5)): { animal: WildlifeAnimal; been: { x: number; y: number; z: number; fast: number }[] } {
  // Nobody else, so that this is about this one.
  const animal = bringIn(state, id, rng)!;
  const been = [{ ...animal.position, fast: 0 }];
  for (let t = 0; t < seconds; t += STEP) {
    state.animals.splice(0, Infinity, animal);
    animal.patienceSeconds = Infinity;
    const { x, y, z } = animal.position;
    stepWildlife(state, { ...by, cues: { ...by.cues } }, STEP, rng);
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

  it.each(GOERS)('%s goes where its note says and gets there on its own feet', (id, species, at) => {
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
      // In it as deep as it likes, or just clear of it, and never up on the dry ground: the bank is half a metre over the water in places.
      expect(p.y).toBeGreaterThan(-0.17 - (haunt.wadesM ?? 0));
      if (!haunt.by) for (const spot of been) expect(overTheWater(world, spot), 'high and dry').toBeLessThan((haunt.upM ?? 0) + 0.05);
    }
    if (haunt.on === 'air' && haunt.pace >= 0.3) expect(p.y).toBeGreaterThan(0.6);
    if (onLand && haunt.offM) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(haunt.offM - 2.5);
  });

  it.each(EVERY_CAMP)('%s (%s) has nobody settle where they are lost in what grows there', (id, seed) => {
    const { country, state } = place(id, seed);
    for (const { id: species, haunt } of state.roster) {
      if (haunt!.on !== 'ground' || haunt!.passes || haunt!.swarms) continue;
      const tries = 25;
      let lost = 0;
      for (let k = 0; k < tries; k++) {
        state.animals.length = 0;
        const { x, z } = bringIn(state, species, new Rng(100 + k))!.way!.post;
        const far = Math.hypot(x, z) || 1;
        // Where it is, or a step in front of it for somebody looking from the fire.
        if (Math.max(country.cover!(x, z), country.cover!(x - (x / far) * 0.3, z - (z / far) * 0.3)) > 0.2) lost++;
      }
      // The frogs are in the thick of it, and there is not much of the bank that is not.
      expect(lost / tries, species).toBeLessThanOrEqual(species === 'moor_frog' ? 0.4 : 0.1);
    }
  });

  it('does not have a fire frighten what never comes near one', () => {
    const farOff = KINDS.filter(([, { haunt }]) => (haunt!.offM ?? 0) >= 30);
    expect(farOff.map(([id]) => id).sort()).toEqual(['coyote', 'moose_sign', 'pronghorn']);
    // A good fire, and somebody going to and fro beside it and talking.
    const by = { ...NOBODY, playerSpeed: 0.8, cues: { firelight: 1, voices: 0.6, footsteps: 0.6, quiet: 0.6 } };
    for (const [id, species, at] of farOff) {
      const { state } = place(at, SEEDS[1]!);
      stepWildlife(state, { ...by, cues: { ...by.cues } }, STEP, new Rng(1));
      state.calm = 1;
      expect(speciesAppearanceRate(state, species, { ...by, window: species.window[0]! }), id).toBeGreaterThan(0);
      const { animal, been } = comes(state, id, { by });
      expect(animal.spooked, id).toBe(false);
      expect(animal.phase, id).toBe('watching');
      // And it did not get there by way of the fire.
      expect(Math.min(...been.map(({ x, z }) => Math.hypot(x, z))), id).toBeGreaterThan(species.haunt!.offM! - 3);
    }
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

describe('the fox that brings something', () => {
  const FOX = 'shore_fox';
  const SEAT = vec3(-1.5, 0, 0.9);
  const SITTING = createWildlifeInput({ playerSpeed: 0, noise: 0, startle: 0, playerPosition: SEAT });
  const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const spec = getEnvironment('longlight_shore')!.secrets.find(({ brought }) => brought)!.brought!;
  /** More of them than anything else is asked about, because how it gets there is another way at each. */
  const SHORES = [...SEEDS, 'noon', 'place', 'hud'];

  /** One that has been sent for something, and something that lets it get on with it. */
  function itsErrand(seed: string) {
    const { country, state } = place('longlight_shore', seed);
    const rng = new Rng(5);
    const animal = bringIn(state, FOX, rng)!;
    const been: (Vec3 & { readonly does: string | undefined; readonly holds: string | null; readonly nose: number; readonly facing: number })[] = [];
    const until = (is: () => boolean, by = SITTING, most = 120): void => {
      for (let t = 0; t < most && !is(); t += STEP) {
        state.animals.splice(0, Infinity, animal);
        if (!animal.way?.errand) animal.patienceSeconds = Infinity;
        stepWildlife(state, { ...by, cues: { ...by.cues } }, STEP, rng);
        been.push({ ...animal.position, does: animal.way?.errand?.does, holds: inItsMouth(animal), nose: noseDown(animal), facing: animal.facing });
      }
    };
    until(() => animal.phase === 'watching' && animal.phaseSeconds > 3);
    been.length = 0;
    drainWildlifeEvents(state);
    const went = sendFor(state, animal, { what: 'spoon', from: spec.from, to: spec.to }, SEAT, rng);
    const upBy = country.places.find(({ of, upBy: way }) => of === spec.to && way)!.upBy!;
    return { country, state, animal, been, until, went, upBy };
  }
  const groundUnder = ({ world }: WildlifeCountry, { x, z }: Vec3): number => terrainHeight(x, z, world.seed, world.amplitude, world.basin);

  it.each(SHORES)('looks for it along the wrack, goes up on to the log with it, and puts it where the things are (%s)', (seed) => {
    const { country, state, animal, been, until, went, upBy } = itsErrand(seed);
    expect(went).toBe(true);
    until(() => animal.way?.errand?.does === 'sitting');
    expect(animal.way?.errand?.does).toBe('sitting');
    expect(drainWildlifeEvents(state)).toContainEqual(expect.objectContaining({ kind: 'brought-object', objectId: 'spoon', speciesId: FOX }));
    // Three places with its nose down, every one of them on the ground, and nothing in its mouth until the last.
    const nosed = been.filter(({ does, nose }) => does === 'looking' && nose === 1);
    expect(nosed.length * STEP).toBeGreaterThan(4);
    for (const spot of nosed) expect(Math.abs(spot.y - groundUnder(country, spot))).toBeLessThan(0.05);
    expect(been.every(({ does, holds }) => (holds !== null) === (does === 'bringing'))).toBe(true);
    // Well up from the water the whole of the way, and never in the sand or in the log.
    for (const { x, z } of been) expect(offTheWater(country.world, x, z)).toBeGreaterThan(1);
    for (const spot of been) expect(spot.y - groundUnder(country, spot)).toBeGreaterThan(-0.05);
    expect(Math.max(...been.slice(1).map((spot, i) => apart(spot, been[i]!) / STEP)), 'it jumped').toBeLessThan(3);
    // And there it stands, with its nose where the last of them was put down.
    expect(apart(animal.position, upBy.at(-1)!)).toBeLessThan(0.02);
    const find = camp('longlight_shore', seed).finds.find(({ id }) => id === 'ls_fox_brings_something')!;
    const [ahead, down] = [been.at(-1)!, been.filter(({ does, nose }) => does === 'bringing' && nose === 1)];
    expect(down.length * STEP).toBeGreaterThan(1);
    const mouth = { x: ahead.x + Math.cos(ahead.facing) * 0.28, z: ahead.z + Math.sin(ahead.facing) * 0.28 };
    expect(Math.hypot(mouth.x - find.at.x, mouth.z - find.at.z)).toBeLessThan(0.06);
    expect(Math.abs(ahead.y - find.at.y)).toBeLessThan(0.03);
  });

  it.each(SHORES)('sits there and looks at whoever it is, and goes the way it came (%s)', (seed) => {
    const { country, animal, been, until, upBy } = itsErrand(seed);
    until(() => animal.way?.errand?.does === 'sitting');
    until(() => animal.way?.errand?.does !== 'sitting');
    expect(Math.abs(angleDelta(animal.facing, Math.atan2(SEAT.z - animal.position.z, SEAT.x - animal.position.x)))).toBeLessThan(0.6);
    const from = been.length;
    until(() => animal.phase === 'gone');
    expect(animal.phase).toBe('gone');
    expect(animal.spooked).toBe(false);
    const off = been.slice(from);
    const steps = [...upBy].reverse().map((there) => off.findIndex((spot) => apart(spot, there) < 0.05));
    expect(steps.every((step, i) => step > (steps[i - 1] ?? -1)), steps.join(', ')).toBe(true);
    for (const spot of off) expect(spot.y - groundUnder(country, spot)).toBeGreaterThan(-0.05);
    expect(Math.max(...off.slice(1).map((spot, i) => apart(spot, off[i]!) / STEP)), 'it jumped').toBeLessThan(5);
  });

  it.each(SHORES)('gets down off it again and is away with whatever it has, if somebody frightens it (%s)', (seed) => {
    const { country, state, animal, been, until } = itsErrand(seed);
    until(() => animal.way?.errand?.does === 'bringing' && animal.position.y > groundUnder(country, animal.position) + 0.5);
    const from = been.length;
    until(() => animal.phase === 'fleeing', { ...SITTING, startle: 1 }, 3);
    until(() => animal.phase === 'gone');
    expect(animal.phase).toBe('gone');
    expect(animal.spooked).toBe(true);
    expect(drainWildlifeEvents(state).some(({ kind }) => kind === 'brought-object')).toBe(false);
    const off = been.slice(from);
    // It has not let go of it, and it has not gone through the log or off through the air.
    expect(off.at(-2)!.holds).toBe('spoon');
    for (const spot of off) expect(spot.y - groundUnder(country, spot)).toBeGreaterThan(-0.05);
    expect(Math.max(...off.slice(1).map((spot, i) => apart(spot, off[i]!) / STEP)), 'it jumped').toBeLessThan(7);
  });

  it('is drawn with whatever that is in its mouth, and with its nose to the ground where it puts it', () => {
    const { hide, at, pose } = one(FOX);
    const spoon = hide.named['spoon']!;
    const mouth = (): readonly number[] => pose.at(spoon, hide.joints[spoon]!.at);
    const shown = (name: string): number => {
      const corners = at({ carries: name, rest: 0, interest: 0 });
      const mine = Array.from({ length: hide.goesWith.length }, (_, i) => i).filter((i) => hide.goesWith[i] === hide.named[name]);
      return Math.max(...mine.map((i) => Math.hypot(corners[i * 3]! - mouth()[0]!, corners[i * 3 + 1]! - mouth()[1]!, corners[i * 3 + 2]! - mouth()[2]!)));
    };
    // Each of them has a shape of its own, which is nothing at all while it has one of the others.
    for (const name of new Set(spec.things)) {
      expect(shown(name), name).toBeGreaterThan(0.02);
      const other = spec.things.find((thing) => thing !== name)!;
      at({ carries: other });
      const corners = at({ carries: other });
      const mine = Array.from({ length: hide.goesWith.length }, (_, i) => i).filter((i) => hide.goesWith[i] === hide.named[name]);
      for (const i of mine) expect(Math.hypot(corners[i * 3]! - mouth()[0]!, corners[i * 3 + 1]! - mouth()[1]!)).toBeLessThan(1e-6);
    }
    // Standing there with its head up, and then with it down.
    at({ rest: 0, interest: 0, nose: 0 });
    expect(mouth()[1]).toBeGreaterThan(0.2);
    at({ rest: 1, nose: 1 });
    expect(mouth()[1]).toBeLessThan(0.06);
    expect(mouth()[1]).toBeGreaterThan(0.01);
    expect(mouth()[0]).toBeGreaterThan(0.24);
    // None of it is in the ground, and the spoon is not stuck into it either.
    expect(Math.min(...heights(at({ rest: 1, nose: 1, carries: 'spoon' })))).toBeGreaterThan(-0.03);
  });
});

/* -------------------------------------------------------------------------- */

describe('the squirrel with a hoard in the snag', () => {
  const SQUIRREL = 'douglas_squirrel';
  const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  /** One that has just come, where it lives, and something that lets it get on with things until it has gone somewhere or that long is up. */
  function itsWay(seed: string) {
    const { country, state } = place('pine_hollow', seed);
    const [foot, beside, mouth, inside] = country.places.find(({ inBy }) => inBy)!.inBy as [Vec3, Vec3, Vec3, Vec3];
    const rng = new Rng(5);
    const animal = bringIn(state, SQUIRREL, rng)!;
    animal.patienceSeconds = Infinity;
    const been: (Vec3 & { readonly facing: number; readonly steep: number })[] = [{ ...animal.position, facing: animal.facing, steep: animal.steep }];
    const until = (is: () => boolean, by = NOBODY, most = 120): void => {
      for (let t = 0; t < most && !is(); t += STEP) {
        state.animals.splice(0, Infinity, animal);
        stepWildlife(state, { ...by, cues: { ...by.cues } }, STEP, rng);
        been.push({ ...animal.position, facing: animal.facing, steep: animal.steep });
      }
    };
    return { country, state, animal, been, until, foot, beside, mouth, inside };
  }
  /** How long it was as near as that to there, seconds. */
  const at = (been: readonly Vec3[], there: Vec3, near = 0.06): number => been.filter((spot) => apart(spot, there) < near).length * STEP;

  it.each(SEEDS)('comes out of the split in it, with a look round first, and goes up another tree (%s)', (seed) => {
    const { animal, been, until, foot, beside, mouth, inside } = itsWay(seed);
    expect(apart(been[0]!, inside)).toBeLessThan(1e-6);
    until(() => animal.phase === 'watching');
    expect(animal.phase).toBe('watching');
    expect(at(been, mouth)).toBeGreaterThan(1);
    // Looking out, and not back in.
    const looksOut = been.filter((spot) => apart(spot, mouth) < 0.01)[10]!;
    expect(Math.cos(looksOut.facing - Math.atan2(mouth.z - inside.z, mouth.x - inside.x))).toBeGreaterThan(0.95);
    // Down the outside of that, head first, and not through it or through the air.
    const [out, down] = [been.findIndex((spot) => apart(spot, beside) < 0.02), been.findIndex((spot) => apart(spot, foot) < 0.02)];
    expect(out).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(out);
    expect(Math.min(...been.slice(out, down).map(({ steep }) => steep))).toBeLessThan(-1);
    // And what it goes to is a good way off, and not the one it lives in.
    expect(apart(animal.position, mouth)).toBeGreaterThan(4);
  });

  it.each(SEEDS)('goes home over the ground when it has had enough, and is not gone until there is none of it to be seen (%s)', (seed) => {
    const { country, animal, been, until, foot, beside, mouth, inside } = itsWay(seed);
    until(() => animal.phase === 'watching');
    const [from, high] = [been.length, animal.position.y];
    animal.patienceSeconds = 0;
    until(() => animal.phase === 'gone');
    expect(animal.phase).toBe('gone');
    expect(apart(animal.position, inside)).toBeLessThan(1e-6);
    const home = been.slice(from);
    // Down its tree, over the ground, up the snag, half in at the split, and in.
    const steps = [home.findIndex(({ x, y, z }) => y < high - 0.4 && y < animalFooting(country.world, animal.species.haunt!, { x, z }).y + 0.05), ...[foot, beside, mouth, inside].map((there) => home.findIndex((spot) => apart(spot, there) < 0.03))];
    expect(steps.every((step, i) => step > (steps[i - 1] ?? -1)), steps.join(', ')).toBe(true);
    expect(at(home, mouth, 0.08)).toBeGreaterThan(0.5);
    expect(Math.max(...home.slice(1).map((spot, i) => apart(spot, home[i]!) / STEP)), 'it jumped').toBeLessThan(7);
    // Head first: the last that there is to be seen of it is its tail.
    const last = home[home.length - 1]!;
    expect(Math.cos(last.facing - Math.atan2(inside.z - mouth.z, inside.x - mouth.x))).toBeGreaterThan(0.95);
    // And what it is drawn as is in the trunk by then, which is a quarter of a metre from the middle of it to the bark.
    const snag = treeStands(camp('pine_hollow', seed).wood!.trees.find(({ variant, species }) => species === 'lodgepole' && variant === SPLIT_PINE)!);
    const [root, up] = [new THREE.Vector3().setFromMatrixPosition(snag), new THREE.Vector3().setFromMatrixColumn(snag, 1).normalize()];
    const party = new Party(animal, SQUIRREL, ANIMALS[SQUIRREL]!, new AnimalSheet(1), new Map(), country);
    party.follow(STEP, { x: 0, y: 1.6, z: 0 });
    const corner = new THREE.Vector3();
    const corners = party.geometry.getAttribute('position');
    for (let i = 0; i < corners.count; i++) expect(corner.fromBufferAttribute(corners, i).sub(root).cross(up).length()).toBeLessThan(0.25);
  });

  it.each(SEEDS)('goes up into the crown in place of that when somebody has frightened it (%s)', (seed) => {
    const { animal, been, until, mouth } = itsWay(seed);
    until(() => animal.phase === 'watching');
    const [from, high] = [been.length, animal.position.y];
    until(() => animal.phase === 'gone', { ...NOBODY, startle: 1 });
    expect(animal.phase).toBe('gone');
    expect(animal.spooked).toBe(true);
    expect(animal.position.y).toBeGreaterThan(high + 2);
    expect(Math.min(...been.slice(from).map((spot) => apart(spot, mouth)))).toBeGreaterThan(3);
  });

  it('has that to itself: the owl sits on the limbs', () => {
    for (const seed of SEEDS) {
      const { country, state } = place('pine_hollow', seed);
      const { inBy } = country.places.find((spot) => spot.inBy)!;
      for (let k = 0; k < 20; k++) {
        state.animals.length = 0;
        const { way } = bringIn(state, 'saw_whet_owl', new Rng(k))!;
        for (const there of inBy!) expect(apart(way!.post, there)).toBeGreaterThan(0.5);
      }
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

/* -------------------------------------------------------------------------- */

/** One party of them, where it lives, some seconds after it got there. */
function settled(id: string, at: string): Party {
  const { country, state } = place(at, SEEDS[1]!);
  const { animal } = comes(state, id);
  const party = new Party(animal, id, ANIMALS[id]!, new AnimalSheet(1), new Map(), country);
  for (let t = 0; t < 1; t += STEP) party.follow(STEP, { x: 0, y: 1.6, z: 0 });
  return party;
}

const AFLOAT_HERE = BODIES.filter(([, { haunt }]) => (haunt!.on === 'water' || haunt!.on === 'shallows') && !haunt!.by && !haunt!.passes);

describe('and the water they are in', () => {
  it('is not empty', () => {
    expect(AFLOAT_HERE.length).toBeGreaterThan(4);
  });

  it.each(SEEDS)('has a whole flock run along the edge of it, and none of them up the beach or out of their depth: %s', (seed) => {
    const { country, state } = place('longlight_shore', seed);
    const rng = new Rng(5);
    const { animal } = comes(state, 'sanderling', {}, rng);
    const party = new Party(animal, 'sanderling', ANIMALS['sanderling']!, new AnimalSheet(1), new Map(), country);
    let [low, high, gone] = [Infinity, -Infinity, 0];
    for (let t = 0; t < 40; t += STEP) {
      const { x, z } = animal.position;
      animal.patienceSeconds = Infinity;
      stepWildlife(state, { ...NOBODY, cues: { ...NOBODY.cues } }, STEP, rng);
      gone += Math.hypot(animal.position.x - x, animal.position.z - z);
      party.follow(STEP, { x: 0, y: 1.6, z: 0 });
      for (const { at } of party.members) [low, high] = [Math.min(low, at.y), Math.max(high, overTheWater(country.world, at))];
    }
    expect(gone, 'it runs').toBeGreaterThan(20);
    expect(low).toBeGreaterThan(WATER_Y - 0.01);
    // No higher than where the sand is wet.
    expect(high).toBeLessThan(WET.dryM + 0.01);
  });

  it.each(AFLOAT_HERE)('has %s in it, upside down, where it would be seen', (id, _species, at) => {
    const party = settled(id, at);
    const p = party.animal.position;
    const [from, to] = [new THREE.Vector3(), new THREE.Vector3()];
    for (const [round, off] of [[0, 3], [1.9, 7], [4, 14]] as const) {
      const eye = new THREE.Vector3(p.x + Math.cos(round) * off, 1.55, p.z + Math.sin(round) * off);
      // What it is that is seen by way of the water, seen without it.
      const below = new THREE.Vector3(eye.x, 2 * WATER_Y - eye.y, eye.z);
      const above = party.geometry.getAttribute('position');
      const seen = party.mirror(eye, 0, 0)!.getAttribute('position');
      const face = (corners: typeof seen, i: number, by: THREE.Vector3): number => {
        const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(corners, i + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        const across = b.sub(a).cross(c.sub(a));
        return across.normalize().dot(by.clone().sub(a).normalize());
      };
      let [turned, looked] = [0, 0];
      for (let i = 0; i < above.count; i += 3) {
        const dry = [0, 1, 2].every((k) => above.getY(i + k) > WATER_Y);
        for (const [k, j] of [[0, 0], [1, 2], [2, 1]] as const) {
          to.fromBufferAttribute(seen, i + j);
          from.fromBufferAttribute(above, i + k);
          from.y = 2 * WATER_Y - from.y;
          // Lying on the water, and as near it as makes no difference.
          expect(to.y).toBeGreaterThan(WATER_Y - 1e-3);
          expect(to.y).toBeLessThan(WATER_Y + 0.01 * from.distanceTo(eye) + 0.02);
          if (!dry) continue;
          expect(from.sub(eye).normalize().angleTo(to.sub(eye).normalize())).toBeLessThan(1e-3);
        }
        const [there, here] = [face(above, i, below), face(seen, i, eye)];
        if (!dry || Math.abs(there) < 0.05) continue;
        looked++;
        if (Math.sign(there) !== Math.sign(here)) turned++;
      }
      // The outside of it is still the outside, or it is drawn from the back.
      expect(looked).toBeGreaterThan(20);
      expect(turned).toBe(0);
    }
  });

  it.each(AFLOAT_HERE)('goes in rings round %s if it is on it and moving', (id, species, at) => {
    const party = settled(id, at);
    const rings: { x: number; z: number; strength: number }[] = [];
    for (const member of party.members) member.speed = 0.4;
    party.stir(rings);
    expect(rings.length).toBeLessThanOrEqual(species.haunt!.many ?? 1);
    if (species.haunt!.on === 'water') expect(rings.length).toBeGreaterThan(0);
    for (const { x, z, strength } of rings) {
      expect(dryBy(camp(at, SEEDS[1]!).world, x, z)).toBeLessThanOrEqual(0);
      expect(strength).toBeGreaterThan(0);
      expect(strength).toBeLessThanOrEqual(0.7);
    }
  });

  it('has nothing in it that is not by it', () => {
    for (const [id, at] of [['hill_sheep', 'foxglove_fells'], ['pronghorn', 'copperline_halt'], ['kangaroo_rat', 'lantern_mesa']] as const) {
      const party = settled(id, at);
      const rings: { x: number; z: number; strength: number }[] = [];
      party.stir(rings);
      expect(rings, id).toHaveLength(0);
      if (id !== 'hill_sheep') expect(party.mirror({ x: 0, y: 1.6, z: 0 }, 0, 0), id).toBeNull();
    }
  });
});

describe('scorpions', () => {
  it('light up one at a time, and only the ones the light is on', () => {
    const party = settled('bark_scorpion_glow', 'lantern_mesa');
    const { geometry, members } = party;
    expect(members).toHaveLength(6);
    const [one] = members as [(typeof members)[0]];
    expect(party.lightUp((at) => at === one.at)).toEqual([one.at]);
    expect(geometry.groups.map(({ materialIndex }) => materialIndex)).toEqual([1, 0, 0, 0, 0, 0]);
    // All of all six of them, once.
    expect(geometry.groups.reduce((sum, { count }) => sum + count, 0)).toBe(geometry.getAttribute('position').count);
    expect(party.lightUp(() => false)).toEqual([]);
  });
});
