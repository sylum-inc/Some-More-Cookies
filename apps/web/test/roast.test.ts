import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEstablishedFire, createMarshmallow, Rng, stepRoast, type MarshmallowState } from '@somemore/sim';
import { createGripGeometry, createStickGeometry, HAND_SHEET, STICK_RADIUS } from '../src/render/hand.js';
import { createMarshmallowMesh, SKIN_ALONG, SKIN_AROUND, turnOverFire } from '../src/render/marshmallow.js';
import {
  heldFrom, placeStick, ROAST_FOV, ROAST_FOV_PORTRAIT, roastEye, roastLookUp, STICK_REACH, stickLie,
} from '../src/scene/roast.js';
import { rightOf } from '../src/scene/cameraMotion.js';
import { flaws, look, patches } from './raster.js';

/**
 * The longest thing anybody does in this game is hold a marshmallow over a
 * fire and turn it. It shipped with the stick lying across the player's view
 * and nobody holding it, a marshmallow thirteen pixels wide, and the brown
 * coming out on a side that was not the one over the coals.
 */

/** Where the marshmallow is at some way along the band, held from one side of the fire. */
const over = (bearing: number, band: number) => {
  const r = 0.07 + 0.48 * band;
  return { x: Math.cos(bearing) * r, y: 0.06 + 0.24 * band, z: Math.sin(bearing) * r };
};

const BEARINGS = [0.42, 1.9, 3.3, 5.1];
const FRAMES: [string, number, number][] = [
  ['4:3', 320, 240],
  ['16:9', 428, 240],
  ['a phone held upright', 112, 240],
];

/**
 * Held still over a real fire until it has some colour.
 *
 * It is hot all round a fire this size, so one side of it is only a shade ahead
 * of the other. That shade is stretched to all there is, which leaves which side
 * it is exactly as the model had it.
 */
function toasted(bearing: number, rotation: number): MarshmallowState {
  const marshmallow = createMarshmallow();
  const fire = createEstablishedFire();
  const rng = new Rng('roast');
  for (let t = 0; t < 40; t += 1 / 30) stepRoast(marshmallow, fire, { position: over(bearing, 0.75), rotation }, 1 / 30, rng);
  const least = Math.min(...marshmallow.patches.map((patch) => patch.brown));
  const most = Math.max(...marshmallow.patches.map((patch) => patch.brown));
  expect(most - least, 'the model browned every side alike').toBeGreaterThan(0.002);
  for (const patch of marshmallow.patches) Object.assign(patch, { brown: (patch.brown - least) / (most - least), char: 0 });
  return marshmallow;
}

/** Which way the brownest side of it faces as drawn: (to the player's left, up). */
function brownest(marshmallow: MarshmallowState): { x: number; y: number; much: number } {
  const mesh = createMarshmallowMesh(marshmallow);
  mesh.update(marshmallow);
  const skin = mesh.skin.image.data as Uint8Array;
  const position = mesh.geometry.getAttribute('position');
  const uv = mesh.geometry.getAttribute('uv');
  const sides: { x: number; y: number; brown: number }[] = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getZ(i)) > marshmallow.halfLength * 0.5) continue;
    const row = Math.floor(uv.getY(i) * SKIN_ALONG);
    const column = Math.floor(uv.getX(i) * SKIN_AROUND) % SKIN_AROUND;
    const far = Math.hypot(position.getX(i), position.getY(i)) || 1;
    // Browning takes the blue out of it first.
    const blue = skin[(row * SKIN_AROUND + column) * 4 + 2]!;
    sides.push({ x: position.getX(i) / far, y: position.getY(i) / far, brown: 255 - blue });
  }
  const mean = sides.reduce((sum, side) => sum + side.brown, 0) / sides.length;
  const x = sides.reduce((sum, side) => sum + side.x * (side.brown - mean), 0);
  const y = sides.reduce((sum, side) => sum + side.y * (side.brown - mean), 0);
  const size = Math.hypot(x, y) || 1;
  return { x: x / size, y: y / size, much: size / sides.length };
}

describe('the marshmallow is drawn the way round it is being cooked', () => {
  it.each(BEARINGS)('browns underneath, held from bearing %f', (bearing) => {
    for (const rotation of [0, 1.3, 2.9, 4.6, -2.2]) {
      const side = brownest(toasted(bearing, rotation));
      expect(side.much, 'nothing browned more than anything else').toBeGreaterThan(1);
      expect(side.y, `turned ${rotation}, the brown side faces (${side.x.toFixed(2)}, ${side.y.toFixed(2)})`).toBeLessThan(-0.9);
    }
  });

  it('comes round to the right when it is turned to the right', () => {
    for (const bearing of BEARINGS) {
      const marshmallow = toasted(bearing, 0.4);
      const before = brownest(marshmallow);
      marshmallow.rotation += Math.PI / 2;
      const after = brownest(marshmallow);
      // What was underneath goes to the player's left, which is +X, and the top
      // of it to their right. That is a thing being rolled to the right.
      expect(before.y).toBeLessThan(-0.9);
      expect(after.x, 'a quarter turn').toBeGreaterThan(0.9);
      marshmallow.rotation += Math.PI / 2;
      expect(brownest(marshmallow).y, 'a half').toBeGreaterThan(0.9);
    }
  });

  it('turns the stick with it', () => {
    // The stick is turned about its own length by the same amount.
    const marshmallow = createMarshmallow();
    marshmallow.position = over(1.1, 0.4);
    const mesh = createMarshmallowMesh(marshmallow);
    const at = (): THREE.Vector3 => {
      mesh.update(marshmallow);
      return new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), 6 * 17);
    };
    const start = turnOverFire(marshmallow);
    const from = at();
    marshmallow.rotation += 0.6;
    const to = at();
    const stick = from.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), turnOverFire(marshmallow) - start);
    expect(to.distanceTo(stick)).toBeLessThan(0.0015);
  });

  it('is shut, faces outwards, and stays cheap', () => {
    const marshmallow = createMarshmallow();
    marshmallow.position = over(0, 0.4);
    marshmallow.melt = 0.7;
    marshmallow.sag = 0.8;
    const mesh = createMarshmallowMesh(marshmallow);
    mesh.update(marshmallow);
    expect(flaws(mesh.geometry)).toEqual({ inside: 0, open: 0 });
    expect(mesh.geometry.getIndex()!.count / 3).toBeLessThan(500);
  });

  it('goes from white through gold to black, and glows only where it burns', () => {
    const marshmallow = createMarshmallow();
    marshmallow.position = over(0, 0.4);
    const mesh = createMarshmallowMesh(marshmallow);
    const paint = (brown: number, char: number, temperatureC: number): { skin: number[]; glow: number[] } => {
      for (const patch of marshmallow.patches) Object.assign(patch, { brown, char, temperatureC });
      mesh.update(marshmallow);
      const mean = (data: Uint8Array): number[] =>
        [0, 1, 2].map((c) => {
          let sum = 0;
          for (let i = c; i < data.length; i += 4) sum += data[i]!;
          return sum / (data.length / 4);
        });
      return { skin: mean(mesh.skin.image.data as Uint8Array), glow: mean(mesh.glow.image.data as Uint8Array) };
    };
    const raw = paint(0, 0, 40);
    const gold = paint(0.55, 0, 160);
    const burnt = paint(1, 0.95, 320);
    const cold = paint(1, 0.95, 40);
    expect(Math.min(...raw.skin), 'raw is nearly white').toBeGreaterThan(205);
    expect(gold.skin[0]! - gold.skin[2]!, 'gold is not grey').toBeGreaterThan(60);
    expect(gold.skin[0]!).toBeLessThan(raw.skin[0]!);
    expect(Math.max(...burnt.skin)).toBeLessThan(60);
    // Embers in the cracks while it is hot, and nothing once it is not.
    expect(burnt.glow[0]!).toBeGreaterThan(cold.glow[0]! + 12);
  });
});

/** Everything in the player's hands over the fire, in the world. */
function held(bearing: number, band: number, aspect: number) {
  const at = over(bearing, band);
  const group = new THREE.Group();
  placeStick(group, at, heldFrom(at), stickLie(aspect));
  const grip = new THREE.Group();
  grip.position.z = -STICK_REACH;
  group.add(grip);
  group.updateMatrixWorld(true);
  return { at, onStick: group.matrixWorld, grip: grip.matrixWorld };
}

function eyeAt(bearing: number, aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(aspect < 1 ? ROAST_FOV_PORTRAIT : ROAST_FOV, aspect, 0.05, 50);
  const eye = roastEye(bearing);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(0, roastLookUp(aspect), 0);
  camera.updateMatrixWorld(true);
  return camera;
}

describe('the stick is held out over the fire by whoever is roasting', () => {
  it('comes to the marshmallow from the right hand, whichever side of the fire that is', () => {
    for (const bearing of BEARINGS) {
      for (const [, width, tall] of FRAMES) {
        const { at, grip } = held(bearing, 0.4, width / tall);
        const hand = new THREE.Vector3().setFromMatrixPosition(grip);
        const back = { x: hand.x - at.x, y: hand.y - at.y, z: hand.z - at.z };
        const right = rightOf(-Math.cos(bearing), -Math.sin(bearing));
        expect(back.x * right.x + back.z * right.z, 'to their right').toBeGreaterThan(0.03);
        expect(back.x * Math.cos(bearing) + back.z * Math.sin(bearing), 'back towards them').toBeGreaterThan(0.18);
        expect(back.y, 'and up').toBeGreaterThan(0.02);
        expect(Math.hypot(back.x, back.y, back.z)).toBeCloseTo(STICK_REACH, 5);
      }
    }
  });

  it('runs through the middle of the marshmallow and out of the far end', () => {
    const stick = createStickGeometry(STICK_REACH).getAttribute('position');
    const marshmallow = createMarshmallow();
    let furthest = -Infinity;
    for (let i = 0; i < stick.count; i++) {
      const away = stick.getZ(i) - STICK_REACH;
      furthest = Math.max(furthest, away);
      if (Math.abs(away) > marshmallow.halfLength) continue;
      expect(Math.hypot(stick.getX(i), stick.getY(i))).toBeLessThan(marshmallow.radius * 0.4);
    }
    expect(furthest, 'a point past the end of it').toBeGreaterThan(marshmallow.halfLength * 1.1);
  });

  it('is in the fingers, and not through them', () => {
    const grip = createGripGeometry().getAttribute('position');
    const near = { above: Infinity, below: Infinity };
    let deepest = Infinity;
    for (let i = 0; i < grip.count; i++) {
      // Along the stretch of stick the fingers are on, which lies on the axis.
      if (grip.getZ(i) < -0.05 || grip.getZ(i) > 0.07) continue;
      const off = Math.hypot(grip.getX(i), grip.getY(i));
      deepest = Math.min(deepest, off);
      if (grip.getY(i) > 0) near.above = Math.min(near.above, off);
      else near.below = Math.min(near.below, off);
    }
    // Fingers are soft and these ones have six sides, so they go in a little.
    expect(deepest, 'a corner of the hand inside the stick').toBeGreaterThan(STICK_RADIUS - 0.003);
    expect(near.above, 'something on top of it').toBeLessThan(STICK_RADIUS + 0.0035);
    expect(near.below, 'something under it').toBeLessThan(STICK_RADIUS + 0.0035);
  });
});

describe('what the player sees of it', () => {
  it.each(FRAMES)('is a marshmallow, a stick, and a hand that belongs to somebody, %s', (_, width, tall) => {
    const size: [number, number] = [width, tall];
    const marshmallow = createMarshmallow();
    const hand = createGripGeometry();
    const stick = createStickGeometry(STICK_REACH);
    for (const bearing of [0.42, 3.3]) {
      for (const band of [0.1, 0.4, 0.75]) {
        const { at, onStick, grip } = held(bearing, band, width / tall);
        marshmallow.position = at;
        const mesh = createMarshmallowMesh(marshmallow);
        mesh.update(marshmallow);
        const camera = eyeAt(bearing, width / tall);
        const white = { geometry: mesh.geometry, world: onStick, sheet: [SKIN_AROUND, SKIN_ALONG] as const };
        const skin = { geometry: hand, world: grip, sheet: [HAND_SHEET, HAND_SHEET] as const };
        const wood = { geometry: stick, world: grip, sheet: [HAND_SHEET, HAND_SHEET] as const };
        const alone = look(camera, width, tall, [white]).what.filter((w) => w === 0).length;
        const { what } = look(camera, width, tall, [white, skin, wood]);
        const where = `held from ${bearing} at ${band}`;

        const [shown] = patches(size, (i) => what[i] === 0);
        expect(shown, `no marshmallow, ${where}`).toBeDefined();
        expect(shown!.count, `too small to watch, ${where}`).toBeGreaterThan(200);
        expect(shown!.edge, `off the edge of the picture, ${where}`).toBe(false);
        expect(shown!.count, `something in the way of it, ${where}`).toBeGreaterThan(alone * 0.82);

        // One thing from the marshmallow to the edge of the picture.
        const [arm, ...bits] = patches(size, (i) => what[i] !== -1);
        expect(arm!.edge, `an arm that ends in mid-air, ${where}`).toBe(true);
        expect(bits.filter((bit) => bit.count > 2), `loose pieces, ${where}`).toEqual([]);
        const fingers = what.filter((w) => w === 1).length;
        expect(fingers, `no hand to speak of, ${where}`).toBeGreaterThan(width * tall * 0.018);
        expect(fingers, `nothing but hand, ${where}`).toBeLessThan(width * tall * 0.3);
        expect(what.filter((w) => w === 2).length, `no stick, ${where}`).toBeGreaterThan(40);
      }
    }
  });

  it('is clear of what is being said, on a phone held upright', () => {
    // On a small one, four lines of it and what is under them come to 38% of the way up.
    for (const aspect of [360 / 640, 390 / 844]) {
      const camera = eyeAt(0.42, aspect);
      for (const band of [0, 0.25, 0.5, 0.75, 1]) {
        const { x, y, z } = over(0.42, band);
        const under = new THREE.Vector3(x, y - 0.02, z).project(camera);
        expect((1 - under.y) / 2, `pulled back ${band}`).toBeLessThan(0.62);
        expect((1 - under.y) / 2, `pulled back ${band}`).toBeGreaterThan(0.45);
      }
    }
  });
});
