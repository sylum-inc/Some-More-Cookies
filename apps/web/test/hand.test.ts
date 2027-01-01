import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BITE_POSITIONS, createPlayer, createWorld, stepPlayer, takeBite, createBiteState } from '@somemore/sim';
import type { BiteState, Rng, SandwichRecord } from '@somemore/sim';
import {
  createHandGeometry,
  HAND_SHEET,
  heldSide,
  nextMouthful,
  HELD_TURN,
  paintHand,
  sideAsSeen,
  turnInFingers,
} from '../src/render/hand.js';
import { SMORE_HALF as HALF } from '../src/render/smore.js';
import { asideFor, holdPointFor } from '../src/scene/hold.js';
import { atMouth, createArm, stepArm } from '../src/scene/arm.js';
import { rightOf } from '../src/scene/cameraMotion.js';
import { look, patches } from './raster.js';

/**
 * The hand is the only thing in this game that is always within half a metre
 * of the camera, and it is there for the shot the whole ritual builds to. Three
 * of them have shipped that passed their own measurements and were boxes. So
 * most of this asks what is seen from the eye, through the game's own lens,
 * and not what the vertices are.
 */

/** The shortest and tallest a s'more comes out, and an ordinary one. */
const HEIGHTS = [0.036, 0.043, 0.052];
const EXPLORE_FOV = 68;

const player = (facing: number) =>
  ({ ...createPlayer({ x: 0, y: 0, z: 0 }), facing }) as ReturnType<typeof createPlayer>;

/** The geometry's points as (right, up, away) from the middle of the underside. */
function points(geometry: THREE.BufferGeometry): [number, number, number][] {
  const position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => [
    -position.getX(i),
    position.getY(i),
    position.getZ(i),
  ]);
}

/** The same, square to the s'more it is holding. */
function squareToIt([right, up, away]: [number, number, number]): [number, number, number] {
  const c = Math.cos(HELD_TURN);
  const s = Math.sin(HELD_TURN);
  return [right * c - away * s, up, away * c + right * s];
}

/** What the player sees of the hand, as texels of its sheet, or -1 where there is none. */
function seen(height: number, width: number, tall: number, pitch: number): Int32Array {
  const geometry = createHandGeometry(height);
  const aspect = width / tall;
  const camera = new THREE.PerspectiveCamera(EXPLORE_FOV, aspect, 0.05, 10);
  const facing = 0.7;
  const eye = holdPointFor(player(facing), undefined, { reach: 0, below: 0, aside: 0 });
  camera.position.set(...eye);
  camera.lookAt(
    eye[0] + Math.cos(facing) * Math.cos(pitch),
    eye[1] + Math.sin(pitch),
    eye[2] + Math.sin(facing) * Math.cos(pitch),
  );
  const held = new THREE.Group();
  held.position.set(
    ...holdPointFor(player(facing), undefined, { reach: 0.3, below: 0.112, aside: asideFor(EXPLORE_FOV, aspect) }),
  );
  held.rotation.y = -facing + Math.PI / 2;
  held.updateMatrixWorld(true);

  return look(camera, width, tall, [{ geometry, world: held.matrixWorld, sheet: [HAND_SHEET, HAND_SHEET] }]).texel;
}

const sheet = paintHand();
const brightness = (texel: number): number => sheet[texel * 4]!;

describe('the hand holds the s’more', () => {
  it.each(HEIGHTS)('touches it above and below and goes through none of it, %f m tall', (height) => {
    let above = Infinity;
    let below = -Infinity;
    let deepest = 0;
    for (const point of points(createHandGeometry(height))) {
      const [right, up, away] = squareToIt(point);
      if (Math.abs(right) > HALF || Math.abs(away) > HALF) continue;
      if (up > height / 2) above = Math.min(above, up - height);
      else below = Math.max(below, up);
      const inside = Math.min(HALF - Math.abs(right), HALF - Math.abs(away), up, height - up);
      deepest = Math.max(deepest, inside);
    }
    expect(Math.abs(above), 'the fingers on the top').toBeLessThan(0.0025);
    expect(Math.abs(below), 'the thumb underneath').toBeLessThan(0.0045);
    // A cracker gives a little under a finger. It does not have one in it.
    expect(deepest, 'how far into it any corner of the hand is').toBeLessThan(0.0025);
  });

  it('is the size of a hand', () => {
    const across = points(createHandGeometry()).map(squareToIt);
    // The knuckles run away from the player, so the width of the hand does too.
    const knuckles = across.filter(([right, up]) => right > 0.06 && right < 0.075 && up > 0.035);
    const span = Math.max(...knuckles.map((p) => p[2])) - Math.min(...knuckles.map((p) => p[2]));
    expect(span).toBeGreaterThan(0.07);
    expect(span).toBeLessThan(0.1);
  });

  it('is turned round in the fingers when the side they were on has gone', () => {
    const smore = { appearance: { crumbs: 0.4, firmness: 0.6 } } as SandwichRecord;
    const rng = { range: () => 0.1, chance: () => false } as unknown as Rng;
    const bite: BiteState = createBiteState();
    expect(turnInFingers(bite.depths)).toBe(0);
    // Every side in turn, as long as there is any of it left.
    for (let n = 0; n < 40 && !bite.finished; n++) {
      const bitten = (n * 3) % BITE_POSITIONS;
      takeBite(bite, smore, bitten, rng);
      const least = Math.min(...bite.depths);
      expect(bite.depths[heldSide(bite.depths)]! - least).toBeLessThan(0.09);
      expect(Math.abs(turnInFingers(bite.depths))).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
    expect(bite.finished).toBe(true);
  });

  it('is bitten from the front, for whoever does it with one key', () => {
    const smore = { appearance: { crumbs: 0.4, firmness: 0.6 } } as SandwichRecord;
    const rng = { range: () => 0.1, chance: () => false } as unknown as Rng;
    const bite: BiteState = createBiteState();
    const seen: number[] = [];
    for (let n = 0; n < 40 && !bite.finished; n++) {
      const side = nextMouthful(bite.depths);
      expect(bite.depths[side], `bite ${n + 1} is out of something`).toBeLessThan(1);
      seen.push(sideAsSeen(side, bite.depths));
      takeBite(bite, smore, side, rng);
    }
    expect(bite.finished).toBe(true);
    // In front of them, then to either side of that, and it is gone in about as many as anybody takes.
    expect(seen[0]).toBe(0);
    expect([...seen.slice(1, 3)].sort()).toEqual([1, 7]);
    expect(seen.length).toBeGreaterThan(6);
    expect(seen.length).toBeLessThan(15);
  });

  it('puts each target of the keyboard’s ring on the side it bites', () => {
    /*
     * Asked of the scene's own nesting: where a side of the stack ends up,
     * against where the ring draws its target. They were laid out the opposite
     * way round from each other, and nobody saw because the s'more was always
     * turning.
     */
    for (const depths of [[], [0, 0, 0, 0, 0, 0.2, 0.7, 0.2], [0.7, 0.4, 0.2, 0, 0.2, 0.6, 0.8, 0.8]]) {
      const held = new THREE.Group();
      const facing = 1.9;
      held.rotation.y = -facing + Math.PI / 2;
      const quarter = new THREE.Group();
      quarter.rotation.y = Math.PI / 2;
      const stack = new THREE.Group();
      stack.rotation.y = turnInFingers(depths) - HELD_TURN;
      held.add(quarter);
      quarter.add(stack);
      held.updateMatrixWorld(true);
      const right = rightOf(Math.cos(facing), Math.sin(facing));
      for (let side = 0; side < BITE_POSITIONS; side++) {
        const angle = (side / BITE_POSITIONS) * Math.PI * 2;
        const at = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).applyMatrix4(stack.matrixWorld);
        const toRight = at.x * right.x + at.z * right.z;
        const away = at.x * Math.cos(facing) + at.z * Math.sin(facing);
        // The ring: a quarter turn past the bottom of the screen is its left.
        const drawn = Math.PI / 2 + (sideAsSeen(side, depths) / BITE_POSITIONS) * Math.PI * 2;
        const agree = Math.cos(drawn) * toRight - Math.sin(drawn) * away;
        expect(agree, `side ${side} with ${JSON.stringify(depths)}`).toBeGreaterThan(0.9);
      }
    }
  });
});

describe('the hand reads as one from the eye', () => {
  const FRAMES: [string, number, number][] = [
    ['4:3', 320, 240],
    ['16:9', 428, 240],
    ['a phone held upright', 112, 240],
  ];

  it.each(FRAMES)('has no way through it and no end to it, %s', (_, width, tall) => {
    for (const pitch of [-0.7, -0.35, 0]) {
      const texel = seen(0.043, width, tall, pitch);
      const [hand, ...bits] = patches([width, tall], (i) => texel[i]! >= 0);
      expect(hand, 'the hand is not in the picture').toBeDefined();
      expect(hand!.count, 'too little of it to see').toBeGreaterThan(width * tall * 0.03);
      expect(hand!.edge, 'an arm that ends in mid-air').toBe(true);
      expect(bits.filter((bit) => bit.count > 2), 'pieces that are not joined on').toEqual([]);
      // With the s'more gone the hand is a C, and nothing is shut inside a C.
      // The second one here had a hole between the thumb and the palm.
      const holes = patches([width, tall], (i) => texel[i]! < 0).filter((gap) => !gap.edge && gap.count > 2);
      expect(holes, 'holes through the hand').toEqual([]);
    }
  });

  it('shows fingernails and a shirt cuff', () => {
    const size: [number, number] = [320, 240];
    const texel = seen(0.043, ...size, -0.35);
    // The nails are the only things on the sheet this pale.
    const nails = patches(size, (i) => texel[i]! >= 0 && brightness(texel[i]!) > 126).filter((p) => p.count > 5);
    expect(nails.length, 'nails that can be seen: the thumb’s, and at least one finger’s').toBeGreaterThanOrEqual(2);
    // The cloth is the rows below the skin.
    const cloth = texel.filter((at) => at >= 0 && Math.floor(at / HAND_SHEET) < HAND_SHEET - 52).length;
    const all = texel.filter((at) => at >= 0).length;
    expect(cloth / all).toBeGreaterThan(0.12);
    expect(cloth / all).toBeLessThan(0.55);
  });

  it('is darker between the fingers than on them', () => {
    const color = createHandGeometry().getAttribute('color');
    let least = 1;
    let most = 0;
    for (let i = 0; i < color.count; i++) {
      least = Math.min(least, color.getX(i));
      most = Math.max(most, color.getX(i));
      // Light, not a colour: what the hand is painted with is the sheet's.
      expect(color.getY(i)).toBe(color.getX(i));
      expect(color.getZ(i)).toBe(color.getX(i));
    }
    expect(most).toBeGreaterThan(0.95);
    expect(least).toBeLessThan(0.5);
  });

  it('is wound the way it faces, and is cheap', () => {
    // A box wound inside out is not drawn, and a hand that is not drawn looks
    // like a hand that was never mounted.
    const geometry = createHandGeometry();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3()) as [
      THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3,
    ];
    let wrong = 0;
    for (let t = 0; t < position.count; t += 3) {
      a.fromBufferAttribute(position, t);
      b.fromBufferAttribute(position, t + 1).sub(a);
      c.fromBufferAttribute(position, t + 2).sub(a);
      if (b.cross(c).dot(n.fromBufferAttribute(normal, t)) <= 0) wrong++;
    }
    expect(wrong).toBe(0);
    expect(position.count / 3).toBeLessThanOrEqual(900);
  });
});

describe('the arm', () => {
  const whole = { bites: 0, depths: new Array<number>(8).fill(0), finished: false };
  const once = { bites: 1, depths: [0.55, 0.1, 0, 0, 0, 0, 0, 0.1], finished: false };

  it('shows a bite at the mouth, and not before', () => {
    const arm = createArm();
    stepArm(arm, whole, false, 1 / 60);
    let furthest = 0;
    for (let t = 0; t < 1; t += 1 / 60) {
      stepArm(arm, once, false, 1 / 60);
      const near = atMouth(arm);
      if (arm.drawn === 0) expect(near).toBeLessThan(1);
      else if (furthest === 0) expect(near, 'where the bite appeared').toBeGreaterThan(0.9);
      if (arm.drawn === 1) furthest = 1;
    }
    expect(arm.drawn).toBe(1);
    expect(atMouth(arm), 'and it comes back down').toBe(0);
  });

  it('does not travel with reduced motion, and shows the bite at once', () => {
    const arm = createArm();
    stepArm(arm, whole, true, 1 / 60);
    stepArm(arm, once, true, 1 / 60);
    expect(arm.drawn).toBe(1);
    expect(atMouth(arm)).toBe(0);
    stepArm(arm, { ...once, bites: 2, finished: true }, true, 1 / 60);
    expect(arm.lowered, 'an empty hand is gone, not leaving').toBe(1);
  });

  it('goes when there is nothing left, and is there for the next one', () => {
    const arm = createArm();
    const last = { bites: 9, depths: new Array<number>(8).fill(0.95), finished: true };
    stepArm(arm, last, false, 1 / 60);
    expect(arm.lowered, 'before the last bite has been seen').toBe(0);
    for (let t = 0; t < 2; t += 1 / 60) stepArm(arm, last, false, 1 / 60);
    expect(arm.lowered).toBe(1);
    stepArm(arm, whole, false, 1 / 60);
    expect(arm).toMatchObject({ lowered: 0, taken: 0, drawn: 0, turn: 0 });
  });
});

describe('the camera and the body', () => {
  it('agree about which way is right', () => {
    const world = createWorld({ seed: 1, amplitude: 0, radius: 30 });
    for (const facing of [0, 0.8, 2.4, -1.3]) {
      const walker = createPlayer({ x: 6, y: 0, z: 6 });
      walker.facing = facing;
      const from = { ...walker.position };
      for (let i = 0; i < 30; i++) stepPlayer(walker, world, { move: { forward: 0, strafe: 1 } }, 1 / 60);
      const went = { x: walker.position.x - from.x, z: walker.position.z - from.z };
      const right = rightOf(Math.cos(facing), Math.sin(facing));
      const along = (went.x * right.x + went.z * right.z) / Math.hypot(went.x, went.z);
      expect(along, `facing ${facing}`).toBeGreaterThan(0.99);
    }
  });
});
