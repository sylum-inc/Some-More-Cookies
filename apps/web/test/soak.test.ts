/**
 * The box of hot water at Ashfall, and getting into it.
 *
 * "There is the fire, a wooden tub steaming beside it, and a single bent pine
 * standing over both." These have somebody walk up to it on three different
 * nights, get in, and look at the fire.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment, PLATE, rowsOf } from '@somemore/content';
import {
  LOCOMOTION,
  SIM_DT,
  TUB,
  arrive,
  climbIn,
  createPlayer,
  createRitual,
  createSoak,
  fromTheTub,
  inTheTub,
  intoFrame,
  offered,
  pullPlug,
  putHandIn,
  seatOf,
  setPresence,
  stepPlayer,
  stepRitual,
  stepSoak,
  vec3,
  waterAt,
  type PlayerState,
  type RitualState,
  type SoakEvent,
  type SoakState,
  type Warmth,
} from '@somemore/sim';
import { BOWED_PINE, trunkOf } from '../src/render/floraSpecies.js';
import { ARM_FROM_THE_PALM, createOpenHandGeometry } from '../src/render/hand.js';
import { SmallRings } from '../src/render/rings.js';
import { OFF_THE_WATER, Plumbing, createKnees, createTubWater, fillTub } from '../src/render/soak.js';
import { LAYOUT } from '../src/scene/layout.js';
import { countryOf } from '../src/scene/country.js';
import { besideTub, canReachTub, headOverTub, roomInTub, saidOfSoak, seatInTub, seenInTub, sitsIn, toTheSide, tubId, upToTub, whyNotGetIn } from '../src/scene/soak.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, groundOf, inWords, models, seenOfTree } from './camp.js';

const ASHFALL = 'ashfall_barrens';
const soakOf = (seed: string): SoakState => camp(ASHFALL, seed).ritual.soak!;
const groundAt = (seed: string): number => groundOf(ASHFALL, seed)(soakOf(seed).x, soakOf(seed).z);

/** The boards of it, in its own frame and from the middle of it. */
function wood(seed: string): { x: number; y: number; z: number }[] {
  const { made } = models(ASHFALL, seed).find(({ id }) => id === 'the_tub')!;
  const position = made.finish().getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) + TUB.behindM }));
}

/** Somebody who has pressed it from over there, this far round from the front of it, and walked. */
function walkToIt(seed: string, round = 0, metres = 2.2): PlayerState {
  const { world } = camp(ASHFALL, seed);
  const soak = soakOf(seed);
  const from = inTheTub(soak, Math.sin(round) * metres, Math.cos(round) * metres);
  const player = createPlayer(vec3(from.x, 0, from.z), soak.rotation + Math.PI);
  const to = besideTub(soak, player);
  player.moveTarget = vec3(to.x, 0, to.z);
  for (let t = 0; t < 12 && player.moveTarget; t += SIM_DT) {
    stepPlayer(player, world, {}, SIM_DT);
  }
  return player;
}

function getIn(seed: string): PlayerState {
  const { world } = camp(ASHFALL, seed);
  const player = walkToIt(seed);
  climbIn(player, 'the_tub', seatInTub(soakOf(seed), groundAt(seed)));
  for (let t = 0; t < 4; t += SIM_DT) stepPlayer(player, world, {}, SIM_DT);
  return player;
}

describe('where it is', () => {
  it.each(SEEDS)('is beside the fire and not in it, off the path, with its front to the warm: %s', (seed) => {
    const soak = soakOf(seed);
    const middle = inTheTub(soak, 0, 0);
    // "The fire ten feet away."
    const near = fromTheTub(soak, { x: 0, z: 0 }) - 0.62;
    expect(near).toBeGreaterThan(1.9);
    expect(near).toBeLessThan(3.6);
    const [toFire, toFront] = [Math.atan2(-middle.z, -middle.x), soak.rotation];
    expect(Math.cos(toFire - toFront), 'its long side to it').toBeGreaterThan(0.75);
    const { world } = camp(ASHFALL, seed);
    // Nothing else is standing in it.
    for (const { x, z, radius } of world.obstacles.filter((one) => Math.hypot(one.x - middle.x, one.z - middle.z) > 1.3)) {
      expect(fromTheTub(soak, { x, z }), `something at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(radius * 0.5);
    }
  });

  it('is a hot thing at one campsite, and nowhere else has one', () => {
    for (const id of ['pine_hollow', 'longlight_shore', 'mirror_flats']) expect(camp(id, SEEDS[0]!).ritual.soak, id).toBeNull();
    expect(tubId(camp(ASHFALL, SEEDS[0]!).ritual)).toBe('the_tub');
    expect(tubId(camp('pine_hollow', SEEDS[0]!).ritual)).toBeNull();
  });

  it('is as hot as the night it is, which is what the catalogue rolled', () => {
    for (const seed of SEEDS) {
      const { ritual } = camp(ASHFALL, seed);
      const rolled = ritual.variations.rolled.find(({ role }) => role === 'water-heat')!;
      expect(rolled.spec.id).toBe('tub_temperature');
      expect(rolled.value).toBeGreaterThanOrEqual(34);
      expect(rolled.value).toBeLessThanOrEqual(44);
    }
    expect(new Set(SEEDS.map((seed) => camp(ASHFALL, seed).ritual.variations.rolled.find(({ role }) => role === 'water-heat')!.value)).size).toBeGreaterThan(1);
  });
});

describe('the box', () => {
  it.each(SEEDS)('is built round the water: %s', (seed) => {
    const boards = wood(seed);
    const box = boards.filter(({ x, z }) => Math.abs(x) < TUB.wideM / 2 + 0.06 && Math.abs(z) < TUB.deepM / 2 + 0.06);
    // Its top is where the water would go over it, and the water is under that.
    const top = Math.max(...box.filter(({ x, z }) => Math.abs(x) > TUB.wideM / 2 - 0.1 || Math.abs(z) > TUB.deepM / 2 - 0.1).filter(({ y }) => y < TUB.highM + 0.08).map(({ y }) => y));
    expect(top).toBeGreaterThan(waterAt(1) + 0.03);
    expect(top).toBeLessThan(TUB.highM + 0.06);
    // Nothing stands in the water but what is meant to: the pipe over it, and the hole under it.
    const within = boards.filter(({ x, y, z }) => Math.abs(x) < TUB.wideM / 2 - 0.09 && Math.abs(z) < TUB.deepM / 2 - 0.09 && y > TUB.floorM + 0.02 && y < waterAt(1));
    expect(within).toEqual([]);
  });

  it('holds its water inside the boards however full it is and whatever is done to it', () => {
    const top = createTubWater();
    const position = top.getAttribute('position');
    const heights = (level: number, stir: number, seconds: number): number[] => {
      fillTub(top, level, stir, seconds);
      return Array.from({ length: position.count }, (_, i) => TUB.floorM + position.getY(i));
    };
    for (let i = 0; i < position.count; i++) {
      expect(Math.abs(position.getX(i))).toBeLessThanOrEqual(TUB.wideM / 2 - TUB.sideM + 1e-6);
      expect(Math.abs(position.getZ(i))).toBeLessThanOrEqual(TUB.deepM / 2 - TUB.sideM + 1e-6);
    }
    for (let seconds = 0; seconds < 4; seconds += 0.13) {
      const all = heights(1, 1, seconds);
      expect(Math.max(...all), 'not over the side').toBeLessThan(TUB.highM + 0.02);
      expect(Math.min(...heights(0, 1, seconds)), 'nor through the bottom').toBeGreaterThan(TUB.floorM);
    }
    expect(Math.max(...heights(1, 1, 0.4)) - Math.min(...heights(1, 1, 0.4)), 'but it does go from end to end').toBeGreaterThan(0.02);
    expect(new Set(heights(0.5, 0, 2).map((y) => y.toFixed(4))).size, 'and lies flat when it is left alone').toBe(1);
    top.dispose();
  });

  it('has its plug in the hole, or over the side on the same chain', () => {
    const plumbing = new Plumbing();
    const position = plumbing.geometry.getAttribute('position');
    const at = (out: number): { x: number; y: number; z: number }[] => {
      plumbing.set(out, waterAt(1), 0);
      return Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) }));
    };
    const inHole = at(0).filter(({ x, y, z }) => Math.hypot(x - TUB.drain.x, z - TUB.drain.z) < 0.06 && y < TUB.floorM + 0.09);
    expect(inHole.length).toBeGreaterThan(20);
    const hung = at(1);
    expect(hung.filter(({ y, z }) => y < TUB.highM - 0.1 && z > 0 && z < TUB.deepM / 2), 'none of it is left inside').toEqual([]);
    expect(hung.filter(({ y, z }) => z > TUB.deepM / 2 && y < TUB.highM).length).toBeGreaterThan(40);
    // On the way from the one to the other it goes over the top.
    const over = at(0.5).filter(({ x, y, z }) => Math.hypot(x - TUB.drain.x, 0) < 0.06 && y > TUB.highM && z > 0.2);
    expect(over.length).toBeGreaterThan(20);
    // And the water falls as far as there is for it to fall, and no further.
    const falls = (waterM: number): number => {
      plumbing.set(0, waterM, 3);
      return Math.min(...Array.from({ length: position.count }, (_, i) => i).filter((i) => Math.hypot(position.getX(i) - TUB.pipe.x, position.getZ(i) - TUB.pipe.z) < 0.04).map((i) => position.getY(i)));
    };
    expect(falls(waterAt(1))).toBeCloseTo(waterAt(1), 1);
    expect(falls(waterAt(0))).toBeCloseTo(waterAt(0), 1);
    plumbing.dispose();
  });

  it('steams off the water and nowhere outside it', () => {
    for (const { at: [x, , z] } of OFF_THE_WATER) {
      expect(Math.abs(x)).toBeLessThan(TUB.wideM / 2 - 0.1);
      expect(Math.abs(z)).toBeLessThan(TUB.deepM / 2 - 0.1);
    }
  });

  it('keeps its rings to itself', () => {
    const rings = new SmallRings('some', 4);
    const soak = createSoak({ x: 2, z: -3, rotation: 0.8 });
    const at = inTheTub(soak, 0.7, 0.4);
    rings.drop(at.x, at.z, 1, roomInTub(soak, at.x, at.z));
    const [matrix, scale] = [new THREE.Matrix4(), new THREE.Vector3()];
    let widest = 0;
    let steps = 0;
    for (; steps < 60; steps++) {
      rings.step(0.03, 0.5, 0);
      if (!rings.mesh.visible) break;
      rings.mesh.getMatrixAt(0, matrix);
      widest = Math.max(widest, scale.setFromMatrixScale(matrix).x * rings.mesh.scale.x);
    }
    expect(widest).toBeGreaterThan(0.05);
    expect(widest).toBeLessThanOrEqual(roomInTub(soak, at.x, at.z) + 1e-6);
    expect(steps, 'and then there are none, and none are drawn').toBeLessThan(60);
    expect(rings.mesh.count).toBe(0);
    // Two at once are two.
    rings.drop(at.x, at.z);
    rings.step(0.1, 0.5, 0);
    rings.drop(at.x, at.z);
    rings.step(0.1, 0.5, 0);
    expect(rings.mesh.count).toBe(2);
    rings.dispose();
  });
});

describe('getting into it', () => {
  it.each(SEEDS)('is a walk up to the front of it, and over the side: %s', (seed) => {
    const { world, ritual } = camp(ASHFALL, seed);
    const soak = soakOf(seed);
    const player = walkToIt(seed);
    expect(fromTheTub(soak, player.position)).toBeGreaterThan(0.1);
    expect(fromTheTub(soak, player.position)).toBeLessThan(1);
    expect(canReachTub(soak, player)).toBe(true);
    expect(offered(ritual, player, world)?.id).toBe('the_tub');
    expect(sitsIn(ritual, player)).toBe(false);

    const sat = getIn(seed);
    expect(seatOf(sat)).toBe('the_tub');
    expect(sitsIn(ritual, sat)).toBe(true);
    expect(canReachTub(soak, sat)).toBe(true);
    expect(fromTheTub(soak, sat.position)).toBe(0);
    const eye = sat.position.y + LOCOMOTION.eyeHeight * sat.stance;
    expect(eye - groundAt(seed)).toBeCloseTo(TUB.seat.eyeM, 2);
  });

  it.each(SEEDS)('is from the front of it, whichever side of it they were on: %s', (seed) => {
    const { world, ritual } = camp(ASHFALL, seed);
    const soak = soakOf(seed);
    for (const round of [0, 0.8, 1.6, 2.4, 3.1, -2.4, -1.6, -0.8]) {
      const player = walkToIt(seed, round, 2.6);
      expect(player.moveTarget, `from ${round}`).toBeNull();
      expect(offered(ritual, player, world)?.id, `from ${round}`).toBe('the_tub');
      const middle = inTheTub(soak, 0, 0);
      expect(intoFrame(soak.rotation, player.position.x - middle.x, player.position.z - middle.z).z, `from ${round}`).toBeGreaterThan(TUB.deepM / 2);
    }
    // And a hand in it from the end of it does not send anybody round.
    const end = inTheTub(soak, -TUB.wideM / 2 - 1, 0.1);
    const nearer = upToTub(soak, createPlayer(vec3(end.x, 0, end.z)));
    expect(fromTheTub(soak, nearer)).toBeCloseTo(0.5, 6);
    expect(Math.hypot(nearer.x - end.x, nearer.z - end.z)).toBeCloseTo(0.5, 6);
  });

  it.each(SEEDS)('leaves them looking over the edge of it at the fire: %s', (seed) => {
    const player = getIn(seed);
    const soak = soakOf(seed);
    const eye = { x: player.position.x, y: player.position.y + LOCOMOTION.eyeHeight * player.stance, z: player.position.z };
    // Down the line to the foot of the flames, where it goes over the front of the box.
    const far = Math.hypot(eye.x, eye.z);
    const edge = toTheSide(soak, eye.x, eye.z, -eye.x / far, -eye.z / far)!;
    const height = eye.y + (0.25 - eye.y) * (edge / far);
    expect(height - groundAt(seed)).toBeGreaterThan(TUB.highM + 0.03);
  });

  it('is said no to when it is too hot, or there is nothing in it', () => {
    expect(whyNotGetIn({ level: 1, waterC: 43.5 })).toMatch(/too hot/);
    expect(whyNotGetIn({ level: 0.1, waterC: 40 })).toMatch(/not enough/);
    expect(whyNotGetIn({ level: 0.4, waterC: 40 })).toBeNull();
    // Hardly any of it and scalding is a matter of there being hardly any of it.
    expect(whyNotGetIn({ level: 0.1, waterC: 43.5 })).toMatch(/not enough/);
  });

  it('is remembered, once, in the words the campsite has for it', () => {
    const environment = getEnvironment(ASHFALL)!;
    const ritual: RitualState = createRitual({ campsiteSeed: SEEDS[0]!, environmentId: ASHFALL, weatherProfile: environment.weather, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment) });
    arrive(ritual);
    Object.assign(ritual.soak!, { waterC: 39.5 });
    const seat = inTheTub(ritual.soak!, TUB.seat.x, TUB.seat.z);
    setPresence(ritual, { position: vec3(seat.x, 0, seat.z), seated: true, seatId: 'the_tub' });
    for (let t = 0; t < 100; t += SIM_DT) stepRitual(ritual);
    const kept = ritual.traces.filter(({ id }) => id === 'soaked:the_tub');
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept[0])).toContain('until your fingers went soft');
    expect(ritual.soakEvents.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['got in', 'soaked']));
  });

  it('has them see their own knees, out of the water and inside the box', () => {
    const position = createKnees().getAttribute('position');
    const all = Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) }));
    const out = all.filter(({ y }) => y > waterAt(1));
    expect(out.length).toBeGreaterThan(30);
    expect(Math.max(...all.map(({ y }) => y)), 'an island and not a mountain').toBeLessThan(TUB.highM + 0.02);
    for (const { x, z } of all) {
      expect(Math.abs(x)).toBeLessThan(TUB.wideM / 2 - TUB.sideM);
      expect(Math.abs(z)).toBeLessThan(TUB.deepM / 2 - TUB.sideM);
    }
    // Two of them, with water between, either side of where they are sitting.
    const [left, right] = [out.filter(({ x }) => x < TUB.seat.x), out.filter(({ x }) => x > TUB.seat.x)];
    expect(Math.min(...right.map(({ x }) => x)) - Math.max(...left.map(({ x }) => x))).toBeGreaterThan(0.12);
    expect(Math.min(...out.map(({ z }) => z)), 'and in front of them').toBeGreaterThan(TUB.seat.z + 0.15);
  });
});

describe('a hand in it', () => {
  it.each(SEEDS)('goes where they are looking, as far as an arm goes: %s', (seed) => {
    const soak = soakOf(seed);
    const groundY = groundAt(seed);
    for (const player of [walkToIt(seed), getIn(seed)]) {
      const head = player.climb ? vec3(player.position.x, groundY + TUB.seat.eyeM, player.position.z) : headOverTub(player, soak);
      const target = inTheTub(soak, 0.25, 0.12);
      const [dx, dy, dz] = [target.x - head.x, groundY + waterAt(soak.level) - head.y, target.z - head.z];
      const far = Math.hypot(dx, dy, dz);
      const seen = seenInTub(soak, player, groundY, head, vec3(dx / far, dy / far, dz / far))!;
      const reach = Math.hypot(seen.x - player.position.x, seen.z - player.position.z);
      expect(reach).toBeLessThan(1.05);
      if (Math.hypot(target.x - player.position.x, target.z - player.position.z) < 0.75) expect(Math.hypot(seen.x - target.x, seen.z - target.z)).toBeLessThan(0.01);
      // At the sky there is no water, unless it is a key that wants some, which nobody aims.
      expect(seenInTub(soak, player, groundY, head, vec3(0.1, 0.9, 0.1))).toBeNull();
      const asked = seenInTub(soak, player, groundY, head, vec3(Math.cos(player.facing) * 0.6, 0.8, Math.sin(player.facing) * 0.6), false)!;
      expect(Math.hypot(asked.x - player.position.x, asked.z - player.position.z)).toBeLessThan(1.05);
    }
  });

  it.each(SEEDS)('has their head over the side of it and not in it: %s', (seed) => {
    const soak = soakOf(seed);
    const player = walkToIt(seed);
    const head = headOverTub(player, soak);
    expect(fromTheTub(soak, head)).toBeLessThan(fromTheTub(soak, player.position));
    expect(head.y - groundAt(seed)).toBeGreaterThan(TUB.highM + 0.45);
    expect(head.y - groundAt(seed)).toBeLessThan(LOCOMOTION.eyeHeight);
  });

  it('is not put in from across the campsite', () => {
    const soak = createSoak({ x: 0, z: 0, rotation: 0 });
    expect(canReachTub(soak, createPlayer(vec3(4, 0, 0)))).toBe(false);
    expect(toTheSide(soak, 4, 0, 1, 0)).toBeNull();
    const inside = inTheTub(soak, 0, 0);
    expect(toTheSide(soak, inside.x, inside.z, 1, 0)).toBeCloseTo(TUB.deepM / 2, 6);
  });

  it('is flat, with a bare arm on it long enough to leave the picture', () => {
    const [right, up, away] = ARM_FROM_THE_PALM;
    expect(Math.hypot(right, up, away)).toBeCloseTo(1, 6);
    for (const [bare, most] of [[0.24, 0.95], [0.62, 0.95]] as const) {
      const geometry = createOpenHandGeometry(bare);
      const position = geometry.getAttribute('position');
      let [furthest, lowest] = [0, 0];
      for (let i = 0; i < position.count; i++) {
        const at = [-position.getX(i), position.getY(i), position.getZ(i)] as const;
        furthest = Math.max(furthest, at[0] * right + at[1] * up + at[2] * away);
        if (Math.hypot(...at) < 0.12) lowest = Math.min(lowest, at[1]);
      }
      expect(furthest).toBeGreaterThan(most);
      expect(lowest, 'the fingers go down into it').toBeLessThan(-0.012);
      expect(lowest).toBeGreaterThan(-0.05);
      geometry.dispose();
    }
  });
});

describe('the bent pine', () => {
  it.each(SEEDS)('stands over the fire and the box, over the heads of anybody at either: %s', (seed) => {
    const { wood: trees, world } = camp(ASHFALL, seed);
    const pine = trees!.trees.find(({ landmarkId }) => landmarkId === 'bent_pine')!;
    expect(pine).toMatchObject({ species: 'survivor_pine', variant: BOWED_PINE });
    const soak = soakOf(seed);
    expect(fromTheTub(soak, pine), 'rooted clear of the box').toBeGreaterThan(trunkOf(pine) + 0.6);
    expect(Math.hypot(pine.x, pine.z), 'and of the fire').toBeGreaterThan(4.5);
    expect(world.obstacles.some(({ x, z }) => Math.hypot(x - pine.x, z - pine.z) < 0.01), 'and is walked round').toBe(true);

    let [lowest, towardFire, highest] = [Infinity, 0, 0];
    for (const at of seenOfTree(pine, world.seed)) {
      const out = Math.hypot(at.x - pine.x, at.z - pine.z);
      // Past the bend of it, where people are.
      if (out > 2.2) lowest = Math.min(lowest, at.y - groundOf(ASHFALL, seed)(at.x, at.z));
      towardFire = Math.max(towardFire, Math.hypot(pine.x, pine.z) - Math.hypot(at.x, at.z));
      highest = Math.max(highest, at.y - pine.y);
    }
    expect(lowest, 'somebody standing up under it').toBeGreaterThan(1.75);
    expect(towardFire, 'most of the way there').toBeGreaterThan(3.4);
    expect(highest, '"taller than a person", and bowed for all that').toBeLessThan(4);
  });

  it.each(SEEDS)('has somewhere on the top of it for the raven to watch from, with nothing of it in front: %s', (seed) => {
    const here = camp(ASHFALL, seed);
    const pine = here.wood!.trees.find(({ landmarkId }) => landmarkId === 'bent_pine')!;
    const places = countryOf(here, here.landmarks).places.filter(({ of, trunk }) => of === 'bent_pine' && trunk === undefined);
    expect(places.length).toBeGreaterThan(3);
    const seen = seenOfTree(pine, here.world.seed);
    // From the log, which is where most of it is watched from.
    const [lx, , lz] = LAYOUT.logSeat;
    const eye = new THREE.Vector3(lx, groundOf(ASHFALL, seed)(lx, lz) + LOCOMOTION.eyeHeight * LOCOMOTION.seatedStance, lz);
    for (const { x, y, z } of places) {
      expect(y - groundOf(ASHFALL, seed)(x, z), 'over the head of anybody').toBeGreaterThan(2);
      const way = new THREE.Line3(new THREE.Vector3(x, y + 0.24, z), eye);
      const near = new THREE.Vector3();
      expect(seen.filter((point) => way.closestPointToPoint(point, true, near).distanceTo(point) < 0.1)).toHaveLength(0);
    }
  });

  it('is the only one like it', () => {
    for (const seed of SEEDS) {
      const { trees } = camp(ASHFALL, seed).wood!;
      expect(trees.filter(({ species, variant }) => species === 'survivor_pine' && variant === BOWED_PINE)).toHaveLength(1);
    }
  });
});

describe('what is said about it', () => {
  const WARMTHS: readonly Warmth[] = ['lukewarm', 'warm', 'right', 'hot', 'too hot'];
  const at = (waterC: number, within = true): SoakState => Object.assign(createSoak({ x: 0, z: 0, rotation: 0 }, waterC), { within });
  const every: readonly SoakEvent[] = [
    ...WARMTHS.map((as) => ({ kind: 'felt', at: 0, as }) as const), { kind: 'felt', at: 0, as: 'empty' },
    { kind: 'got in', at: 0 }, { kind: 'got out', at: 0 }, { kind: 'unplugged', at: 0 }, { kind: 'plugged', at: 0 },
    { kind: 'empty', at: 0 }, { kind: 'full', at: 0 }, { kind: 'bared', at: 0 }, { kind: 'soaked', at: 0 },
    ...WARMTHS.slice(0, 4).map((to) => ({ kind: 'turned', at: 0, to }) as const),
  ];

  it('is one line each, in small letters, and never the same line for two things', () => {
    const lines = every.map((event) => inWords(saidOfSoak(event, at(39.5)))!);
    for (const line of lines) {
      expect(line).toMatch(/^[a-z]/);
      expect(rowsOf(`[${line}]`), line).toBeLessThanOrEqual(PLATE.rows);
      expect(line).not.toMatch(/[.!]$/);
    }
    expect(new Set(lines).size).toBe(lines.length);
    for (const waterC of [35, 37, 39.5, 41.5]) expect(inWords(saidOfSoak({ kind: 'got in', at: 0 }, at(waterC)))).toMatch(/^(you|not)/);
  });

  it('leaves what can be heard to be heard, and what only a body in it would know to them', () => {
    for (const kind of ['dipped', 'lifted'] as const) expect(saidOfSoak({ kind, at: 0 }, at(39.5))).toBeNull();
    expect(saidOfSoak({ kind: 'swept', at: 0, hard: 1 }, at(39.5))).toBeNull();
    expect(saidOfSoak({ kind: 'turned', at: 0, to: 'right' }, at(39.5, false))).toBeNull();
  });

  it('says a thing where it happened: all of an evening in it is a dozen lines', () => {
    const soak = createSoak({ x: 0, z: 0, rotation: 0 }, 43);
    const said: string[] = [];
    let within = false;
    for (let t = 0; t < 600; t += 0.05) {
      if (Math.abs(t - 5) < 0.02) putHandIn(soak, inTheTub(soak, 0, 0.4));
      if (Math.abs(t - 8) < 0.02) putHandIn(soak, null);
      if (t > 260) within = true;
      if (Math.abs(t - 400) < 0.02 || Math.abs(t - 440) < 0.02) pullPlug(soak);
      stepSoak(soak, { airC: 2, within }, 0.05);
      for (const event of soak.events.splice(0)) {
        const line = inWords(saidOfSoak(event, soak));
        if (line) said.push(line);
      }
    }
    expect(said[0]).toBe('too hot to keep a hand in');
    expect(said).toContain('your fingers have gone soft');
    expect(said.length).toBeLessThan(13);
    for (let i = 1; i < said.length; i++) expect(said[i]).not.toBe(said[i - 1]);
  });
});

it('has its own frame the same way round as everything that stands in it', () => {
  const soak = createSoak({ x: 3, z: -1, rotation: 2.1 });
  const there = inTheTub(soak, 0.4, 0.3);
  const middle = inTheTub(soak, 0, 0);
  const back = intoFrame(soak.rotation, there.x - middle.x, there.z - middle.z);
  expect(back.x).toBeCloseTo(0.4, 9);
  expect(back.z).toBeCloseTo(0.3, 9);
});
