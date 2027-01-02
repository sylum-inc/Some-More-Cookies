/**
 * Hands in front of the fire at Lantern Mesa: what each of them is by the time
 * it is lying across the rock, what it is lying on, and where they sit for it.
 *
 * "The fire throws hard-edged shadows forty feet across bare rock. A hand
 * becomes a two-storey animal."
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import {
  HELD_WITHIN,
  LOCOMOTION,
  PUPPETS,
  SIM_DT,
  arrive,
  createPlayer,
  createRitual,
  putHandsUp,
  setPresence,
  stepPlayer,
  stopWorking,
  terrainHeight,
  vec3,
  workHands,
  type Puppet,
  type RitualState,
  type ShadowPlayState,
} from '@somemore/sim';
import { FIRELIGHT, LOOKING_IN, LOOKING_OUT, reachOf } from '../src/render/firelight.js';
import { drawnTerrainHeight, terrainGridFor } from '../src/render/geometry.js';
import { ALL_ROUND, FALLS, LIGHT_M, PuppetHands, SHADE, Shade, createShadowGround, createThrownShadow, fromTheLight, puppetHand, throwOf, type Pose } from '../src/render/puppets.js';
import { SHADOW_FOV, lensFor } from '../src/scene/framing.js';
import { bareRockBefore, draggedBy, hasLeftShadows, headBefore, heldBefore, hintAtShadows, lookBefore, risen, saidOfShadows, seatFor, settledAt } from '../src/scene/shadowplay.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, groundOf, inWords, undergrowth } from './camp.js';

const MESA = 'lantern_mesa';
const SHAPES = [
  ['wide', 1.6],
  ['upright', 390 / 844],
] as const;
const POSED: readonly (readonly [Pose, Puppet])[] = [
  ['hand', 'hand'],
  ['hand-shut', 'hand'],
  ['coyote', 'coyote'],
  ['coyote-open', 'coyote'],
  ['hare', 'hare'],
  ['hare-back', 'hare'],
  ['wing-up', 'bird'],
  ['wing-down', 'bird'],
];

/** Every corner of that pose, by which way from the light it is. The left hand as well, if there is one. */
function corners(pose: Pose, being: Puppet, aspect = 1.6, across = 0, up = 0): { x: number; y: number }[] {
  const sides = being === 'bird' ? (['right', 'left'] as const) : (['right'] as const);
  return sides.flatMap((side) => {
    const position = puppetHand(pose, side).getAttribute('position');
    return Array.from({ length: position.count }, (_, i) => fromTheLight([position.getX(i), position.getY(i), position.getZ(i)], throwOf(being, aspect < 1), { across, up }));
  });
}
function cast(pose: Pose, being: Puppet, aspect = 1.6, across = 0, up = 0): Shade {
  const shade = new Shade();
  for (const side of being === 'bird' ? (['right', 'left'] as const) : (['right'] as const)) {
    shade.cast(puppetHand(pose, side).getAttribute('position').array, (x, y, z, into) => fromTheLight([x, y, z], throwOf(being, aspect < 1), { across, up }, into));
  }
  return shade;
}
/** Where on their picture that is, -1 to 1 each way, or null if it is over their heads. */
const EYE_M = LOCOMOTION.eyeHeight * 0.55;
function onPicture({ x, y }: { x: number; y: number }, aspect: number): { x: number; y: number } | null {
  if (y >= -0.001) return null;
  const out = LIGHT_M / -y;
  const camera = new THREE.PerspectiveCamera(SHADOW_FOV[aspect < 1 ? 1 : 0], aspect, 0.05, 200);
  const play = { toward: 0, being: 'hand' } as ShadowPlayState;
  const eye = headBefore(play, 0);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(...lookBefore(play, eye.y, aspect));
  camera.updateMatrixWorld();
  const { x: px, y: py, z } = new THREE.Vector3(out, 0, x * out).project(camera);
  return z < 1 ? { x: px, y: py } : null;
}

describe('what it is by the time it gets there', () => {
  it('has the same corners whatever it is, so that any of them can turn into any other', () => {
    for (const side of ['right', 'left'] as const) {
      const first = puppetHand('hand', side);
      for (const [pose] of POSED) {
        const other = puppetHand(pose, side);
        expect(other.getAttribute('position').count, pose).toBe(first.getAttribute('position').count);
        // And the same creases on them, near enough: they are drawn with the first one's.
        const [was, is] = [first.getAttribute('uv').array, other.getAttribute('uv').array];
        expect(Array.from(was, (v, i) => Math.abs(v - is[i]!)).filter((off) => off > 0.03).length, pose).toBeLessThan(was.length * 0.01);
      }
    }
  });

  it.each(SHAPES)('goes forty feet, is all of it in the picture, and stops where the rock does: %s', (_, aspect) => {
    const farthest = (pose: Pose, being: Puppet): number => LIGHT_M / -Math.max(...corners(pose, being, aspect).map(({ y }) => y));
    for (const being of PUPPETS) {
      const far = POSED.filter((posed) => posed[1] === being).map(([pose]) => farthest(pose, being));
      expect(Math.max(...far), `${being} runs off the end of the rock`).toBeLessThan(FALLS.toM - 0.2);
      // Forty feet is twelve metres.
      expect(Math.max(...far), being).toBeGreaterThan(16);
    }
    for (const [pose, being] of POSED) {
      // The arm goes out of the bottom of it, and all that is not arm is inside.
      const position = puppetHand(pose).getAttribute('position');
      const seen = corners(pose, being, aspect)
        .slice(0, position.count)
        .flatMap((corner, i) => (position.getY(i) > -0.03 ? [{ ...onPicture(corner, aspect)!, palm: position.getY(i) < 0.01 }] : []));
      expect(Math.max(...seen.map(({ x }) => Math.abs(x))), `${pose} across`).toBeLessThan(0.97);
      expect(Math.min(...seen.filter(({ palm }) => !palm).map(({ y }) => y)), `${pose} down`).toBeGreaterThan(-1);
    }
  });

  it('is as big as a house, next to the hand that makes it', () => {
    for (const being of ['hand', 'coyote', 'hare'] as const) {
      const seen = corners(being, being).map(({ y }) => LIGHT_M / Math.max(-y, 0.01));
      const position = puppetHand(being).getAttribute('position');
      const wrist = Math.min(...seen.filter((__, i) => Math.abs(position.getY(i) + 0.03) < 0.02));
      expect(Math.max(...seen) - wrist, being).toBeGreaterThan(9);
    }
  });

  it.each(SHAPES)('goes away in one piece when it is lifted, and does not run off the end: %s', (_, aspect) => {
    for (const [pose, being] of POSED) {
      const rest = corners(pose, being, aspect);
      const lifted = corners(pose, being, aspect, 0, HELD_WITHIN.up);
      const top = (all: typeof rest): number => Math.max(...all.map(({ y }) => y));
      expect(LIGHT_M / -top(lifted), pose).toBeLessThan(FALLS.toM - 0.2);
      expect(top(lifted), pose).toBeGreaterThan(top(rest) - 0.0002);
      const position = puppetHand(pose).getAttribute('position');
      const animal = (all: typeof rest): { x: number; y: number }[] => all.slice(0, position.count).filter((__, i) => position.getY(i) > -0.03);
      const wide = (all: typeof rest): number => Math.max(...all.map(({ x }) => x)) - Math.min(...all.map(({ x }) => x));
      expect(wide(animal(lifted)) / wide(animal(rest)), pose).toBeLessThan(0.75);
      expect(wide(animal(lifted)) / wide(animal(rest)), pose).toBeGreaterThan(0.5);
      // Still out of the bottom of the picture, with no end of an arm to be seen.
      const elbow = lifted.reduce((low, each) => (each.y < low.y ? each : low));
      expect(onPicture({ x: 0, y: elbow.y }, aspect)?.y ?? -9, pose).toBeLessThan(-1.05);
    }
  });

  it('is somewhere that the light looks, however far it is dragged', () => {
    for (const [across, up] of ALL_ROUND) {
      for (const [pose, being] of POSED) {
        const position = puppetHand(pose).getAttribute('position');
        const all = corners(pose, being, 1.6, across, up).slice(0, position.count);
        const animal = all.filter((__, i) => position.getY(i) > -0.03);
        expect(Math.min(...animal.map(({ x }) => x)), `${pose} ${across}`).toBeGreaterThan(SHADE.left);
        expect(Math.max(...animal.map(({ x }) => x)), `${pose} ${across}`).toBeLessThan(SHADE.right);
        expect(Math.max(...animal.map(({ y }) => y)), `${pose} ${up}`).toBeLessThan(SHADE.high);
      }
    }
  });
});

describe('what each of them is a shadow of', () => {
  /** How many separate pieces of dark there are from the one end of a line to the other. */
  const pieces = (shade: Shade, from: readonly [number, number], to: readonly [number, number]): number => {
    let [count, dark] = [0, false];
    for (let i = 0; i <= 400; i++) {
      const is = shade.at(from[0] + ((to[0] - from[0]) * i) / 400, from[1] + ((to[1] - from[1]) * i) / 400);
      if (is && !dark) count += 1;
      dark = is;
    }
    return count;
  };
  const most = (shade: Shade, line: (t: number) => readonly [readonly [number, number], readonly [number, number]]): number =>
    Math.max(...Array.from({ length: 41 }, (_, i) => pieces(shade, ...line(i / 40))));

  it('is five fingers, and then one hand', () => {
    const above = (t: number) => [[-0.6, -0.12 + 0.1 * t], [0.6, -0.12 + 0.1 * t]] as const;
    expect(most(cast('hand', 'hand'), above)).toBeGreaterThanOrEqual(4);
    // The thumb and the little finger are not as long as the rest.
    expect(most(cast('hand-shut', 'hand'), above)).toBeLessThanOrEqual(3);
  });

  it('is a mouth that opens', () => {
    // Down through the jaws, a little behind the nose.
    const down = (shade: Shade): number => {
      const nose = Math.min(...corners('coyote', 'coyote').map(({ x }) => x));
      return Math.max(...[0.05, 0.08, 0.11].map((back) => pieces(shade, [nose + back, 0], [nose + back, -0.4])));
    };
    expect(down(cast('coyote-open', 'coyote'))).toBeGreaterThan(down(cast('coyote', 'coyote')));
  });

  it('is two ears, which go back', () => {
    const [up, back] = [corners('hare', 'hare'), corners('hare-back', 'hare')];
    const above = (t: number) => [[-0.6, -0.1 + 0.07 * t], [0.6, -0.1 + 0.07 * t]] as const;
    expect(most(cast('hare', 'hare'), above)).toBe(2);
    const tip = (all: typeof up): { x: number; y: number } => all.reduce((best, each) => (each.y > best.y ? each : best));
    expect(tip(back).y).toBeLessThan(tip(up).y - 0.004);
    expect(tip(back).x).toBeGreaterThan(tip(up).x + 0.04);
  });

  it('is two wings with something between them, that beat', () => {
    for (const pose of ['wing-up', 'wing-down'] as const) {
      const all = corners(pose, 'bird');
      const [left, right] = [Math.min(...all.map(({ x }) => x)), Math.max(...all.map(({ x }) => x))];
      expect(Math.abs(left + right) / (right - left), `${pose} is lopsided`).toBeLessThan(0.08);
      expect(right - left, `${pose} is not much of a bird`).toBeGreaterThan(0.45);
    }
    const tip = (pose: Pose): number => corners(pose, 'bird').reduce((far, each) => (each.x > far.x ? each : far)).y;
    expect(tip('wing-up') - tip('wing-down')).toBeGreaterThan(0.1);
  });

  it('is black or it is not', () => {
    const { data } = cast('coyote', 'coyote');
    expect(new Set(data)).toEqual(new Set([0, 255]));
    const shade = cast('hand', 'hand');
    expect(shade.at(-0.65, 0.05)).toBe(false);
    expect(shade.at(0, 9), 'off the edge of it').toBe(false);
    shade.clear();
    expect(shade.data.some(Boolean)).toBe(false);
  });
});

describe('two hands on their way from one thing to another', () => {
  it('starts as whatever it is, and gets to anything else in under half a second', () => {
    const hands = new PuppetHands();
    const is = (pose: Pose): number => {
      const [now, there] = [hands.right.getAttribute('position').array, puppetHand(pose).getAttribute('position').array];
      return Math.max(...Array.from(now, (v, i) => Math.abs(v - there[i]!)));
    };
    hands.step('coyote', 0, 1 / 60);
    expect(is('coyote')).toBeLessThan(1e-6);
    expect(hands.other).toBe(0);
    for (const [being, pose] of [['hare', 'hare'], ['bird', 'wing-up'], ['hand', 'hand']] as const) {
      hands.step(being, 0, 1 / 60);
      expect(is(pose), 'not all at once').toBeGreaterThan(0.005);
      for (let t = 0; t < 0.45; t += 1 / 60) hands.step(being, 0, 1 / 60);
      expect(is(pose), pose).toBeLessThan(0.001);
      expect(hands.other > 0.9, `the other hand, for ${being}`).toBe(being === 'bird');
      for (const [part, wanted] of Object.entries(throwOf(being, false))) expect(hands.thrown[part as 'top'], `${being} ${part}`).toBeCloseTo(wanted, 2);
    }
    // Or all at once, for somebody who would rather.
    hands.step('bird', 1, 1 / 60, { atOnce: true });
    expect(is('wing-down')).toBeLessThan(1e-6);
    expect(hands).toMatchObject({ other: 1, downM: 0 });
    hands.dispose();
  });
});

describe('the light it is thrown by', () => {
  it('is the fire that there always was, for anybody who is looking at it', () => {
    expect(reachOf(0)).toEqual(LOOKING_IN);
    expect(LOOKING_IN).toEqual({ much: 1, falls: 1.35, endsM: 70, upM: 0 });
    for (const [part, much] of Object.entries(LOOKING_OUT)) expect(reachOf(1)[part as 'much'], part).toBeCloseTo(much, 9);
    expect(FIRELIGHT.uFireFalls.value).toBe(LOOKING_IN.falls);
  });

  it('goes forty feet, for somebody with their back to it, and hardly any brighter beside them', () => {
    const at = ({ much, falls, endsM }: typeof LOOKING_IN, metres: number): number => much * metres ** -falls * (1 - (metres / endsM) ** 4) ** 2;
    expect(at(LOOKING_OUT, 12) / at(LOOKING_IN, 12)).toBeGreaterThan(8);
    expect(at(LOOKING_OUT, 1) / at(LOOKING_IN, 1)).toBeLessThan(1.6);
  });

  it('is taken away and not painted over: nothing is any brighter for a shadow', () => {
    const material = createThrownShadow(new Shade().texture);
    expect(material).toMatchObject({ blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, depthWrite: false });
    expect(material.fragmentShader).toContain('min(stays, vec3(1.0))');
    // The same lamp that `Fire.tsx` writes, and not one of its own.
    expect((material.uniforms as Record<string, unknown>).uFireLamp).toBe(FIRELIGHT.uFireLamp);
    material.dispose();
  });
});

describe('the rock that it is thrown across', () => {
  it.each(SEEDS)('has nothing on it for a shadow to climb: %s', (seed) => {
    const { ritual, stones, fallen, wood, landmarks } = camp(MESA, seed);
    const play = ritual.shadowPlay!;
    const bare = bareRockBefore(play);
    const within = ({ x, z }: { x: number; z: number }): boolean => bare.some((clear) => Math.hypot(clear.x - x, clear.z - z) < clear.radius);
    const butte = landmarks.find(({ id }) => id === 'the_butte')!;
    expect(play.toward).toBeCloseTo(Math.atan2(butte.z, butte.x), 6);
    for (const { kitId, plants } of undergrowth(MESA, seed)) expect(plants.filter(within), kitId).toEqual([]);
    expect(stones.filter(within)).toEqual([]);
    expect(fallen.filter(within)).toEqual([]);
    expect(wood!.trees.filter(within)).toEqual([]);
    expect(landmarks.filter(within)).toEqual([]);
    // It is not that there is nothing anywhere.
    expect(undergrowth(MESA, seed).reduce((sum, { plants }) => sum + plants.length, 0)).toBeGreaterThan(60);
  });

  it.each(SEEDS)('has the shadow lying on it, with none of it coming through: %s', (seed) => {
    const { ritual, world } = camp(MESA, seed);
    const { toward } = ritual.shadowPlay!;
    const grid = terrainGridFor(world.seed, Math.max(32, world.radius), world.basin);
    const ground = createShadowGround(toward, grid);
    const position = ground.getAttribute('position');
    const index = ground.getIndex()!;
    const corner = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(position, index.getX(i));
    let [lowest, highest] = [Infinity, -Infinity];
    for (let i = 0; i < index.count; i += 3) {
      const middle = corner(i).add(corner(i + 1)).add(corner(i + 2)).divideScalar(3);
      const over = middle.y - drawnTerrainHeight(middle.x, middle.z, grid);
      [lowest, highest] = [Math.min(lowest, over), Math.max(highest, over)];
      const far = Math.hypot(middle.x, middle.z);
      expect(far).toBeGreaterThan(FALLS.fromM - 0.01);
      expect(far).toBeLessThan(FALLS.toM);
    }
    expect(lowest, 'under the ground').toBeGreaterThan(0.012);
    expect(highest, 'over it').toBeLessThan(0.12);
    expect(index.count / 3).toBeLessThan(1400);
    // Every triangle of it faces up, or there is a hole in the shadow.
    ground.computeVertexNormals();
    expect(Math.min(...Array.from({ length: position.count }, (_, i) => ground.getAttribute('normal').getY(i)))).toBeGreaterThan(0.9);
    // And as wide as the picture is.
    expect(Math.tan(FALLS.halfAngle)).toBeGreaterThan(SHADE.right);
  });

  it('is only at the one campsite', () => {
    for (const id of ['pine_hollow', 'loonwater_narrows', 'copperline_halt']) expect(camp(id, SEEDS[0]!).ritual.shadowPlay, id).toBeNull();
  });
});

/** One of its own, because what these do to it the next one would find done. */
function mesa(seed: string): RitualState {
  const environment = getEnvironment(MESA)!;
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: MESA,
    startWindow: 'deep-night',
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  arrive(ritual);
  setPresence(ritual, { position: vec3(2.19, 0, 0.98) });
  return ritual;
}

describe('where they sit for it', () => {
  it.each(SEEDS)('is got to from where they land, and is just clear of the stones: %s', (seed) => {
    const ritual = mesa(seed);
    const { world } = camp(MESA, seed);
    const player = createPlayer(vec3(2.19, 0, 0.98), 3.56);
    expect(putHandsUp(ritual)).toBe(true);
    const play = ritual.shadowPlay!;
    const seat = seatFor(play);
    expect(settledAt(play, player)).toBe(0);
    expect(hasLeftShadows(play, player), 'before they have set off').toBe(true);
    player.moveTarget = vec3(seat.x, 0, seat.z);
    let nearest = Infinity;
    let t = 0;
    for (; t < 9 && player.moveTarget; t += SIM_DT) {
      expect(hasLeftShadows(play, player), 'on the way there').toBe(false);
      stepPlayer(player, world, {}, SIM_DT);
      nearest = Math.min(nearest, Math.hypot(player.position.x, player.position.z));
    }
    expect(t, 'a walk round the fire').toBeLessThan(7);
    expect(nearest, 'and not through it').toBeGreaterThan(0.85);
    expect(Math.hypot(player.position.x - seat.x, player.position.z - seat.z)).toBeLessThan(0.3);
    player.facing = play.toward;
    expect(settledAt(play, player)).toBeGreaterThan(0.95);
    expect(hasLeftShadows(play, player)).toBe(false);
    player.facing = play.toward + 1;
    expect(settledAt(play, player), 'looking somewhere else').toBeLessThan(0.05);
  });

  it('is as low as anybody at a fire is, looking along the ground at it', () => {
    const { toward } = camp(MESA, SEEDS[0]!).ritual.shadowPlay!;
    const play = { toward, being: 'hand' } as ShadowPlayState;
    const seat = seatFor(play);
    const ground = groundOf(MESA, SEEDS[0]!)(seat.x, seat.z);
    const head = headBefore(play, ground);
    expect(head.y - ground).toBeCloseTo(EYE_M, 5);
    for (const [, aspect] of SHAPES) {
      const [x, y, z] = lookBefore(play, head.y, aspect);
      expect(Math.cos(Math.atan2(z - head.z, x - head.x) - toward)).toBeGreaterThan(0.9999);
      // The horizon is in it, with some sky, and most of it is rock.
      const down = Math.atan2(head.y - y, Math.hypot(x - head.x, z - head.z));
      const half = (SHADOW_FOV[aspect < 1 ? 1 : 0] * Math.PI) / 360;
      const horizon = Math.tan(down) / Math.tan(half);
      expect(horizon).toBeGreaterThan(0.4);
      expect(horizon).toBeLessThan(0.62);
      expect(lensFor('at-fire', aspect, false, SHADOW_FOV)).toBe(SHADOW_FOV[aspect < 1 ? 1 : 0]);
    }
  });

  it.each(SHAPES)('has their hand in the picture and clear of the buttons, as far as it can be dragged: %s', (_, aspect) => {
    const fov = SHADOW_FOV[aspect < 1 ? 1 : 0];
    for (const being of PUPPETS) {
      for (const [across, up] of ALL_ROUND) {
        const { reach, below, aside } = heldBefore({ being, across, up } as ShadowPlayState, fov, aspect);
        const half = reach * Math.tan((fov * Math.PI) / 360);
        const widest = being === 'bird' ? 0.18 : 0.14;
        // An upright picture is not as wide as two hands are.
        if (aspect > 1) expect(Math.abs(aside) + widest * 0.8, `${being} ${across}`).toBeLessThan(half * aspect * 1.05);
        expect(below, `${being} ${up}`).toBeGreaterThan(0);
        expect(below, `${being} ${up}`).toBeLessThan(half + 0.12);
      }
    }
    // Lifted, it is further off as well as higher.
    const [rest, lifted] = [0, HELD_WITHIN.up].map((up) => heldBefore({ being: 'bird', across: 0, up } as ShadowPlayState, fov, aspect));
    expect(lifted!.reach).toBeGreaterThan(rest!.reach + 0.05);
    expect(lifted!.below).toBeLessThan(rest!.below - 0.05);
  });

  it('goes as far as a finger does', () => {
    // From the middle of the picture to the edge of it is half of what there is to see.
    expect(draggedBy(422, 844, 390 / 844)).toBeCloseTo(Math.tan((SHADOW_FOV[1] * Math.PI) / 360), 6);
    expect(draggedBy(-400, 800, 1.6)).toBeCloseTo(-Math.tan((SHADOW_FOV[0] * Math.PI) / 360), 6);
    expect([risen(0), risen(1), risen(2)]).toEqual([0, 1, 1]);
    expect(risen(0.5)).toBeGreaterThan(0.5);
  });
});

describe('what is said about it', () => {
  it('says what to do a thing at a time, and then nothing', () => {
    const ritual = mesa('camp-night');
    const play = ritual.shadowPlay!;
    const says = (keys = false, onFoot = true): string | null => hintAtShadows(ritual, keys, onFoot);
    expect(says()).toBe('Put a hand up to the fire.');
    expect(says(true)).toBe('{H} put a hand up to the fire');
    expect(says(false, false), 'before they can walk').toBeNull();
    putHandsUp(ritual);
    expect(says()).toBe('{tap} make another {slide} move it');
    expect(says(true)).toBe('{H} make another {arrows} move it');
    workHands(play);
    stopWorking(play);
    expect(play.being).toBe('coyote');
    expect(says()).toBe('{hold} bring it to life');
    expect(says(true)).toBe('{hold H} bring it to life');
    ritual.shadowPlayEvents.push({ kind: 'worked', at: 1, who: 'coyote', forS: 1 });
    expect(says()).toBe('');
    play.being = null;
    expect(says(), 'and nobody is told twice').toBeNull();
  });

  it('says what is missing, if that is only a flame, and nothing at all by day', () => {
    const ritual = mesa('camp-night');
    ritual.fire.flame = 0.1;
    expect(hintAtShadows(ritual, false, true)).toMatch(/some flame/);
    ritual.fire.flame = 1;
    setPresence(ritual, { position: vec3(8, 0, 2) });
    expect(hintAtShadows(ritual, false, true)).toBeNull();
  });

  it('names what they are, and what answers', () => {
    const said = PUPPETS.map((who) => inWords(saidOfShadows({ kind: 'became', at: 0, who, first: true }))!);
    expect(new Set(said).size).toBe(PUPPETS.length);
    for (const kind of ['answered', 'hid', 'dark', 'down'] as const) expect(inWords(saidOfShadows({ kind, at: 0, first: true } as never)), kind).toMatch(/\w/);
    expect(saidOfShadows({ kind: 'up', at: 0 })).toBeNull();
    // A row of it, with its brackets on.
    for (const line of said) expect(line.length).toBeLessThan(33);
  });
});

it('is the same ground that they walk on', () => {
  // `headBefore` is given the height of the one and `createShadowGround` draws on the other.
  const { world, ritual } = camp(MESA, SEEDS[1]!);
  const { x, z } = seatFor(ritual.shadowPlay!);
  const grid = terrainGridFor(world.seed, Math.max(32, world.radius), world.basin);
  expect(Math.abs(terrainHeight(x, z, world.seed, world.amplitude, world.basin) - drawnTerrainHeight(x, z, grid))).toBeLessThan(0.05);
});
