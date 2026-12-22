import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  LOCOMOTION, Rng, STACK_ORDER, createAssembly, createPlayer, moveHeld, pickUp, place, stepAssembly, stepPlayer, vec3,
  wayRound, type AssemblyState,
} from '@somemore/sim';
import { BenchController, type FindOnStump } from '../src/interaction/benchControl.js';
import {
  BENCH_SHEET, PLATE_RADIUS, PLATE_WELL, STUMP_RADIUS, createBagGeometry, createBenchGeometry, createCrumbsGeometry,
  createGlobeGeometry, createPieceGeometry,
} from '../src/render/bench.js';
import { createLinerGeometry, createTrayGeometry, ON_THE_TRAY } from '../src/render/chamber.js';
import { HAND_SHEET, createGripGeometry, createSettingGeometry, createStickGeometry } from '../src/render/hand.js';
import { DOOR_HINGE, buildDoorLeaf, buildEnamelShell } from '../src/render/machineShell.js';
import {
  BENCH_LOOK, CARRIED_UP, LOWERED, PIECE_SIZE, benchEye, benchEyeInWorld, createBenchHand, handAway, layStick, onBench,
  overBench, overPlate, setDown, stackOf, stackTop, stepBenchHand, stepOnBench,
} from '../src/scene/bench.js';
import { createCameraMotion, stepCameraMotion } from '../src/scene/cameraMotion.js';
import { armPitch, carriedAt, createCarry, handOff, stepCarry, type Place } from '../src/scene/carry.js';
import { EXPLORE_FOV, STAGE_STANCE, approachFor, focusFor, lensFor, nearEnough } from '../src/scene/framing.js';
import { holdPointFor } from '../src/scene/hold.js';
import {
  BAG_AT, BENCH_FACING, BENCH_STAND, BENCH_YAW, LANTERN_AT, LAYOUT, benchToWorld, machineStand, machineToWorld, worldToBench,
} from '../src/scene/layout.js';
import { STICK_REACH } from '../src/scene/roast.js';
import { EVERY_CAMP, camp } from './camp.js';
import { flaws, look, patches, type Drawn } from './raster.js';

/** The three shapes of picture there are, in the pixels each is drawn at. */
const SCREENS: readonly (readonly [string, readonly [number, number]])[] = [
  ['a square one', [320, 240]],
  ['a wide one', [428, 240]],
  ['a phone held upright', [188, 408]],
];

/** Somebody sat at the stump with their head over it. */
function builder(aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(lensFor('assembling', aspect, false), aspect, 0.05, 50);
  camera.position.set(...benchEyeInWorld(aspect));
  camera.lookAt(new THREE.Vector3(...benchToWorld(BENCH_LOOK)));
  camera.updateMatrixWorld(true);
  return camera;
}

const STUMP = new THREE.Object3D();
STUMP.position.set(...LAYOUT.assemblyTable);
STUMP.rotation.y = BENCH_YAW;
STUMP.updateMatrixWorld(true);

function on(x: number, y: number, z: number, yaw = 0): THREE.Matrix4 {
  const at = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  return at.premultiply(STUMP.matrixWorld);
}

/** An assembly with this many of its pieces down, each where a person might put it. */
function built(count: number): AssemblyState {
  const assembly = createAssembly();
  const rng = new Rng('bench-test');
  for (const [i, [x, z]] of ([[0.004, -0.003], [-0.006, 0.004], [0.005, 0.006], [-0.004, 0.002]] as const).entries()) {
    if (i >= count) break;
    pickUp(assembly);
    moveHeld(assembly, vec3(x, LOWERED, z), 0);
    place(assembly, rng);
  }
  return assembly;
}

const pieceGeometry = (kind: (typeof STACK_ORDER)[number]): THREE.BufferGeometry =>
  kind === 'marshmallow'
    ? new THREE.SphereGeometry(0.026, 12, 8).scale(1, 0.6, 1)
    : createPieceGeometry(kind === 'chocolate' ? 'chocolate' : 'cracker', PIECE_SIZE[kind]);

/** The stump and everything on it, with this many pieces down and the next in the hand over the plate. */
function table(aspect: number, count: number, holding: boolean): { names: string[]; things: Drawn[] } {
  const names: string[] = [];
  const things: Drawn[] = [];
  const add = (name: string, geometry: THREE.BufferGeometry, world: THREE.Matrix4, sheet: number): void => {
    names.push(name);
    things.push({ geometry, world, sheet: [sheet, sheet] });
  };
  const assembly = built(count);
  add('stump', createBenchGeometry(), STUMP.matrixWorld, BENCH_SHEET);
  add('lantern', createGlobeGeometry(), on(...LANTERN_AT), BENCH_SHEET);
  add('bag', createBagGeometry(), on(...BAG_AT), BENCH_SHEET);
  for (const { piece, y } of stackOf(assembly.components)) {
    add(`${piece.kind} down`, pieceGeometry(piece.kind), on(piece.offset.x, y, piece.offset.z), BENCH_SHEET);
  }
  const hand = createBenchHand();
  if (holding) {
    pickUp(assembly);
    moveHeld(assembly, vec3(0.01, LOWERED, 0.004), 0);
    for (let i = 0; i < 60; i++) stepBenchHand(hand, assembly, false, 1 / 60);
  }
  if (hand.holding && hand.kind !== 'marshmallow') {
    const kind = hand.kind!;
    add('held', pieceGeometry(kind), on(hand.x, hand.y + PIECE_SIZE[kind][1] / 2, hand.z), BENCH_SHEET);
    add('hand', createSettingGeometry(PIECE_SIZE['graham-top'][1]), on(hand.x + 0.012, hand.y, hand.z, Math.PI), HAND_SHEET);
  }
  // The stick, and what is on it, until that is on the stack.
  if (count < 3) {
    const stick = new THREE.Object3D();
    layStick(stick, hand, hand.holding && hand.kind === 'marshmallow', aspect);
    stick.updateMatrix();
    const world = stick.matrix.clone().premultiply(STUMP.matrixWorld);
    const back = world.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -STICK_REACH));
    add('wood', createStickGeometry(STICK_REACH), back, HAND_SHEET);
    add('toasted', new THREE.CylinderGeometry(0.026, 0.026, 0.048, 12).rotateX(Math.PI / 2), world, BENCH_SHEET);
    if (hand.holding && hand.kind === 'marshmallow') add('hand', createGripGeometry(), back, HAND_SHEET);
  }
  return { names, things };
}

describe('the stump’s own frame', () => {
  it('is the one everything on it is drawn in, and goes there and back', () => {
    for (const [x, y, z] of [[0, 0, 0], [0.1, 0.02, 0], [0, 0, -0.1], [-0.15, 0.3, 0.21]] as const) {
      const world = benchToWorld([x, y, z]);
      const drawn = new THREE.Vector3(x, y, z).applyMatrix4(STUMP.matrixWorld);
      expect(drawn.distanceTo(new THREE.Vector3(...world))).toBeLessThan(1e-9);
      const back = worldToBench(world[0], world[2]);
      expect(back.x).toBeCloseTo(x, 9);
      expect(back.z).toBeCloseTo(z, 9);
    }
  });

  it('puts whoever works at it on the far side from the fire, facing it', () => {
    const toFire = Math.atan2(-BENCH_STAND[2], -BENCH_STAND[0]);
    expect(Math.abs(toFire - BENCH_FACING)).toBeLessThan(0.01);
    expect(Math.hypot(BENCH_STAND[0], BENCH_STAND[2])).toBeGreaterThan(Math.hypot(LAYOUT.assemblyTable[0], LAYOUT.assemblyTable[2]));
  });

  it('goes right when they press right, wherever they have walked round to', () => {
    // It was the world's axes, so Right moved the cracker towards them.
    for (let i = 0; i < 12; i++) {
      const bearing = (i / 12) * Math.PI * 2;
      const [tx, ty, tz] = LAYOUT.assemblyTable;
      const camera = new THREE.PerspectiveCamera(46, 1.5, 0.05, 10);
      camera.position.set(tx - Math.cos(bearing) * 0.6, ty + 0.4, tz - Math.sin(bearing) * 0.6);
      camera.lookAt(tx, ty, tz);
      camera.updateMatrixWorld(true);
      const screen = ({ x, z }: { x: number; z: number }) => new THREE.Vector3(...benchToWorld([x, 0, z])).project(camera);
      const middle = screen({ x: 0, z: 0 });
      const right = screen(stepOnBench(bearing, 0.03, 0));
      const away = screen(stepOnBench(bearing, 0, 0.03));
      expect(right.x - middle.x).toBeGreaterThan(0.03);
      expect(Math.abs(right.y - middle.y)).toBeLessThan(0.004);
      expect(away.y - middle.y).toBeGreaterThan(0.03);
      expect(Math.abs(away.x - middle.x)).toBeLessThan(0.004);
    }
  });
});

describe('what they see of it', () => {
  it.each(SCREENS)('is the plate, all of it, with the fire beyond it, on %s', (_, [across, down]) => {
    const camera = builder(across / down);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rim = new THREE.Vector3(...benchToWorld([Math.cos(a) * PLATE_RADIUS, 0.01, Math.sin(a) * PLATE_RADIUS])).project(camera);
      expect(Math.abs(rim.x)).toBeLessThan(0.97);
      expect(Math.abs(rim.y)).toBeLessThan(0.97);
    }
    const fire = new THREE.Vector3(0, 0.12, 0).project(camera);
    expect(Math.abs(fire.x)).toBeLessThan(0.4);
    expect(fire.y).toBeGreaterThan(0.2);
    expect(fire.y).toBeLessThan(0.98);
  });

  it.each(SCREENS)('is the s’more, big enough to be worth building and with nothing in front of it, on %s', (_, [across, down]) => {
    const aspect = across / down;
    for (const count of [1, 2, 3, 4]) {
      const { names, things } = table(aspect, count, false);
      const { what } = look(builder(aspect), across, down, things);
      const alone = look(builder(aspect), across, down, things.filter((_thing, i) => names[i]!.endsWith('down')));
      const shown = what.reduce((n, w) => n + (names[w]?.endsWith('down') ? 1 : 0), 0);
      const whole = alone.what.reduce((n, w) => n + (w >= 0 ? 1 : 0), 0);
      expect(shown / whole, `${count} down`).toBeGreaterThan(0.97);
      // In pixels, because that is what there is to draw it with.
      expect(whole, `${count} down`).toBeGreaterThan(count === 4 ? 1000 : 550);
    }
  });

  it.each(SCREENS)('is a hand with an arm on it, and not one that stops short, on %s', (_, [across, down]) => {
    const aspect = across / down;
    for (const count of [0, 1, 2, 3]) {
      const { names, things } = table(aspect, count, true);
      const { what } = look(builder(aspect), across, down, things);
      const [hand] = patches([across, down], (i) => names[what[i]!] === 'hand');
      expect(hand, `with ${STACK_ORDER[count]} in it`).toBeDefined();
      expect(hand!.count / (across * down)).toBeGreaterThan(0.012);
      expect(hand!.edge, `with ${STACK_ORDER[count]} in it`).toBe(true);
      // And what is in it is not behind it.
      const held = STACK_ORDER[count] === 'marshmallow' ? 'toasted' : 'held';
      const of = what.reduce((n, w) => n + (names[w] === held ? 1 : 0), 0);
      expect(of, `the ${STACK_ORDER[count]}`).toBeGreaterThan(340);
    }
  });

  it.each(SCREENS)('is the marshmallow, waiting on its stick clear of the plate, on %s', (_, [across, down]) => {
    const aspect = across / down;
    const { names, things } = table(aspect, 2, false);
    const { what } = look(builder(aspect), across, down, things);
    const waiting = what.reduce((n, w) => n + (names[w] === 'toasted' ? 1 : 0), 0);
    expect(waiting / (across * down)).toBeGreaterThan(0.004);
    const stick = new THREE.Object3D();
    layStick(stick, createBenchHand(), false, aspect);
    expect(Math.hypot(stick.position.x, stick.position.z) - 0.026).toBeGreaterThan(PLATE_RADIUS * 0.95 - 0.012);
    expect(stick.position.y).toBeLessThan(0.05);
  });

  it('gets there on foot: the head goes over it only close by, and never all at once', () => {
    expect(overBench(BENCH_STAND[0], BENCH_STAND[2])).toBe(1);
    let before = overBench(4, 4);
    expect(before).toBe(0);
    for (let step = 0; step <= 200; step++) {
      const k = step / 200;
      const now = overBench(4 + (BENCH_STAND[0] - 4) * k, 4 + (BENCH_STAND[2] - 4) * k);
      expect(now - before).toBeGreaterThanOrEqual(0);
      expect(now - before).toBeLessThan(0.07);
      before = now;
    }
    // Not from between the stump and the fire, which is the far side of it.
    const [x, , z] = benchToWorld([0, 0, -0.66]);
    expect(overBench(x, z)).toBe(0);
    // An upright phone sits up, by degrees.
    expect(benchEye(0.46)[1]).toBeGreaterThan(benchEye(1.6)[1]);
    expect(Math.abs(benchEye(1.151)[1] - benchEye(1.149)[1])).toBeLessThan(0.001);
  });
});

describe('a finger on the stump', () => {
  it.each(SCREENS)('is where it looks to be, however high the piece is held, on %s', (_, [across, down]) => {
    const camera = builder(across / down);
    for (const up of [0, CARRIED_UP, 0.06]) {
      for (const [x, z] of [[0, 0], [0.09, 0.02], [-0.12, -0.05], [0.03, 0.14], [0, -0.2]] as const) {
        const { x: ndcX, y: ndcY } = new THREE.Vector3(...benchToWorld([x, up, z])).project(camera);
        const at = onBench(camera, ndcX, ndcY, up)!;
        expect(at.x).toBeCloseTo(x, 6);
        expect(at.z).toBeCloseTo(z, 6);
      }
    }
    // The trees are not the stump, and neither is the ground beside it.
    expect(onBench(camera, 0, 0.99)).toBeNull();
    const beside = new THREE.Vector3(...benchToWorld([STUMP_RADIUS + 0.09, 0, 0])).project(camera);
    expect(onBench(camera, beside.x, beside.y)).toBeNull();
  });

  it('keeps the plate where it was under a pointer that has not moved, while they breathe', () => {
    for (const [, [width, height]] of SCREENS) {
      const camera = builder(width / height);
      const { y } = camera.position;
      const breath = createCameraMotion();
      const under: { x: number; z: number }[] = [];
      for (let i = 0; i < 60 * 12; i++) {
        const { up } = stepCameraMotion(breath, { speed: 0, turnRate: 0, strafe: 0, settled: false, braced: 1, scale: 1 }, 1 / 60);
        camera.position.y = y + up;
        camera.updateMatrixWorld(true);
        // Once they are down to it.
        if (i > 120) under.push(onBench(camera, 0, 0, stackTop(built(3)))!);
      }
      const along = (axis: 'x' | 'z'): number => Math.max(...under.map((at) => at[axis])) - Math.min(...under.map((at) => at[axis]));
      expect(Math.hypot(along('x'), along('z'))).toBeLessThan(0.006);
    }
  });

  it('puts a piece down as crooked as it is let go of, and always on something', () => {
    const { components } = built(1);
    const under = components[0]!.offset;
    expect(setDown({ components }, { x: under.x + 0.02, z: under.z })).toEqual({ x: under.x + 0.02, z: under.z });
    for (let i = 0; i < 40; i++) {
      const [a, r] = [i * 0.7, (i / 40) * PLATE_RADIUS * 0.94];
      const at = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      const down = setDown({ components }, at)!;
      expect(Math.hypot(down.x - under.x, down.z - under.z)).toBeLessThanOrEqual(0.03 + 1e-9);
      // On the side it was let go of.
      expect((down.x - under.x) * (at.x - under.x) + (down.z - under.z) * (at.z - under.z)).toBeGreaterThanOrEqual(0);
    }
    expect(setDown({ components }, { x: PLATE_RADIUS, z: 0 })).toBeNull();
    expect(overPlate({ x: 0.1, z: 0 })).toBe(true);
    expect(overPlate({ x: 0.15, z: -0.1 })).toBe(false);
  });

  /**
   * A page on which a pixel is half a millimetre of stump, with the plate in
   * the middle of it, seen from somewhere that puts what is held 4 cm nearer.
   */
  const find: FindOnStump = (px, py, held = 1) => {
    const at = { x: (px - 500) * 0.0005, z: (py - 500 + held * 80 - 80) * 0.0005 };
    return Math.hypot(at.x, at.z) < 0.3 ? at : null;
  };
  /** What the app does with each thing that happens. */
  function player(assembly = createAssembly()) {
    const control = new BenchController();
    const rng = new Rng('pointer');
    const page = {
      assembly,
      control,
      move(px: number, py: number): void {
        if (!assembly.heldKind) return;
        const to = control.move(px, py, assembly, find);
        if (to) moveHeld(assembly, vec3(to.x, LOWERED, to.z), assembly.heldRotation);
      },
      down(px: number, py: number, touch = false, pointer = 1): boolean {
        if (control.isOther(pointer)) return false;
        const holding = assembly.heldKind !== null;
        if (!control.begin(pointer, px, py, touch, holding, find)) return false;
        if (!holding) pickUp(assembly);
        page.move(px, py);
        return true;
      },
      up(): void {
        if (control.end() && assembly.heldKind && setDown(assembly, assembly.heldOffset)) place(assembly, rng);
      },
      wait(seconds: number): void {
        for (let i = 0; i < seconds * 60; i++) stepAssembly(assembly, 1 / 60, rng);
      },
      drag(from: readonly [number, number], to: readonly [number, number], touch = false): void {
        page.down(...from, touch);
        for (let k = 1; k <= 12; k++) {
          page.move(from[0] + ((to[0] - from[0]) * k) / 12, from[1] + ((to[1] - from[1]) * k) / 12);
          page.wait(1 / 60);
        }
      },
    };
    return page;
  }

  it.each([['a mouse', false], ['a finger', true]] as const)('builds all of it in four drags, with %s', (_, touch) => {
    const page = player();
    for (const [i, kind] of STACK_ORDER.entries()) {
      page.drag([760, 300], [505, 495 + (touch ? 48 : 0)], touch);
      expect(page.assembly.heldKind).toBe(kind);
      page.up();
      expect(page.assembly.components.length).toBe(i + 1);
    }
    for (const { offset } of page.assembly.components) expect(Math.hypot(offset.x, offset.z)).toBeLessThan(0.02);
  });

  it('or in taps: one to pick it up, and one where it goes', () => {
    const page = player();
    page.down(500, 500);
    page.up();
    // Picked up over the plate, and not dropped again by the same tap.
    expect(page.assembly.heldKind).toBe('graham-bottom');
    page.down(520, 500);
    page.up();
    expect(page.assembly.components.length).toBe(1);
    expect(page.assembly.components[0]!.offset.x).toBeCloseTo(0.01, 6);
  });

  it('keeps hold of it off the plate, and when the press is taken away', () => {
    const page = player();
    page.drag([500, 500], [820, 500]);
    page.up();
    expect(page.assembly.heldKind).toBe('graham-bottom');
    page.drag([820, 500], [500, 500]);
    page.control.cancel();
    expect(page.control.pressed).toBe(false);
    page.up();
    expect(page.assembly.heldKind).toBe('graham-bottom');
    expect(page.assembly.components.length).toBe(0);
  });

  it('holds it where a finger is not on top of it', () => {
    const page = player();
    page.drag([800, 560], [520, 560], true);
    // 48 pixels is 24 millimetres of this page.
    expect(Math.abs(page.assembly.heldOffset.z - (560 - 48 - 500) * 0.0005)).toBeLessThan(0.001);
    const mouse = player();
    mouse.drag([800, 560], [520, 560]);
    expect(mouse.assembly.heldOffset.z).toBeGreaterThan(0.024);
  });

  it('puts it where a finger taps, and not where it would be if the finger were carrying it', () => {
    const page = player();
    page.down(500, 500, true);
    page.up();
    // The plate, seen past nothing: 80 pixels up from where a piece over it is.
    page.down(504, 580, true);
    page.up();
    expect(page.assembly.components.length).toBe(1);
    expect(page.assembly.components[0]!.offset.x).toBeCloseTo(0.002, 6);
    expect(page.assembly.components[0]!.offset.z).toBeCloseTo(0, 6);
  });

  it('has no use for a second finger', () => {
    const page = player();
    page.down(600, 500, true, 1);
    expect(page.control.isOther(2)).toBe(true);
    expect(page.down(300, 500, true, 2)).toBe(false);
    page.move(540, 500);
    expect(page.assembly.heldOffset.x).toBeGreaterThan(0);
  });

  it('does not fight what is already pulling it in', () => {
    const page = player(built(1));
    page.drag([800, 500], [560, 500]);
    const before = page.assembly.heldOffset.x;
    page.wait(0.5);
    const drawn = page.assembly.heldOffset.x;
    expect(before - drawn).toBeGreaterThan(0.002);
    // A hand is never still. A pixel either way is not a reason to jump back.
    let last = drawn;
    for (let i = 0; i < 20; i++) {
      page.move(560 + (i % 2), 500);
      expect(Math.abs(page.assembly.heldOffset.x - last)).toBeLessThan(0.0009);
      last = page.assembly.heldOffset.x;
    }
    // And by the far side of the plate it is where it is being held.
    for (let px = 560; px >= 430; px -= 5) page.move(px, 500);
    expect(Math.abs(page.assembly.heldOffset.x - setDown(page.assembly, { x: -0.035, z: 0 })!.x)).toBeLessThan(0.003);
  });

  it('never carries it past the pointer, however seldom it hears where that is', () => {
    for (const seconds of [1 / 60, 0.1, 0.35]) {
      for (const from of [[760, 520], [240, 480], [520, 760], [330, 300]] as const) {
        for (const to of [[508, 504], [492, 503], [516, 496], [500, 500]] as const) {
          const page = player(built(1));
          page.down(from[0], from[1]);
          for (let k = 1; k <= 8; k++) {
            page.wait(seconds);
            page.move(from[0] + ((to[0] - from[0]) * k) / 8, from[1] + ((to[1] - from[1]) * k) / 8);
          }
          const { heldOffset } = page.assembly;
          const wanted = setDown(page.assembly, find(to[0], to[1])!)!;
          // Drawn in toward the middle, or not at all.
          const label = `${seconds.toFixed(2)} s apart, ${from} to ${to}`;
          expect(Math.hypot(heldOffset.x, heldOffset.z), label).toBeLessThanOrEqual(Math.hypot(wanted.x, wanted.z) + 1e-9);
          expect(heldOffset.x * wanted.x + heldOffset.z * wanted.z, label).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('starts each piece from where the pointer is and not from where the last one was', () => {
    const page = player(built(1));
    page.drag([800, 500], [560, 500]);
    page.wait(1);
    page.up();
    expect(page.assembly.components.length).toBe(2);
    page.down(450, 520);
    const { x, z } = setDown(page.assembly, { x: -0.025, z: 0.01 })!;
    expect(page.assembly.heldOffset.x).toBeCloseTo(x, 9);
    expect(page.assembly.heldOffset.z).toBeCloseTo(z, 9);

    // The same with the next one picked up from the keyboard, over a mouse that is lying there.
    page.up();
    page.down(450, 520);
    page.up();
    expect(page.assembly.components.length).toBe(3);
    pickUp(page.assembly);
    page.move(452, 520);
    const next = setDown(page.assembly, { x: -0.024, z: 0.01 })!;
    expect(page.assembly.heldOffset.x).toBeCloseTo(next.x, 9);
  });
});

describe('the stack', () => {
  it('has each of them lying on the one before, and gets as tall as they are', () => {
    const { components } = built(4);
    let top = PLATE_WELL;
    for (const { y, height, drop } of stackOf(components)) {
      expect(y - height / 2).toBeCloseTo(top, 9);
      expect(drop).toBe(0);
      top = y + height / 2;
    }
    expect(stackTop({ components })).toBeCloseTo(top, 9);
    expect(top).toBeGreaterThan(0.036);
    expect(top).toBeLessThan(0.056);
  });

  it('comes down the last of the way, and the marshmallow gives', () => {
    const { components } = built(4);
    const at = (since: number) => stackOf(components, 0, false, since);
    expect(at(0)[3]!.drop).toBeGreaterThan(0.02);
    expect(at(0.13)[3]!.drop).toBe(0);
    let before = at(0)[2]!.height;
    for (let since = 0.02; since < 1.2; since += 0.02) {
      const now = at(since)[2]!.height;
      expect(now).toBeLessThanOrEqual(before + 1e-9);
      before = now;
    }
    // However long it takes, it ends up as it would have been without the motion.
    expect(before).toBeCloseTo(stackOf(components, 0)[2]!.height, 6);
  });

  it('has the hand over it and never in it', () => {
    const assembly = built(3);
    const hand = createBenchHand();
    pickUp(assembly);
    moveHeld(assembly, vec3(0.004, LOWERED, 0), 0);
    for (let i = 0; i < 40; i++) {
      stepBenchHand(hand, assembly, false, 1 / 60);
      expect(hand.y).toBeGreaterThan(stackTop(assembly) + 0.015);
    }
    expect(handAway(hand).map(Math.abs).every((off) => off < 1e-9)).toBe(true);
    // Gone when it has put it down, by the way it came and not at once.
    place(assembly, new Rng('down'));
    stepBenchHand(hand, assembly, false, 1 / 60);
    expect(hand.out).toBeGreaterThan(0.9);
    for (let i = 0; i < 40; i++) stepBenchHand(hand, assembly, false, 1 / 60);
    expect(hand.out).toBe(0);
    // Reduced motion does the same things without the travelling.
    const still = createBenchHand();
    const again = built(3);
    pickUp(again);
    stepBenchHand(still, again, true, 1 / 60);
    expect(still.out).toBe(1);
    place(again, new Rng('down'));
    stepBenchHand(still, again, true, 1 / 60);
    expect(still.out).toBe(0);
  });
});

describe('how it is made', () => {
  it.each([
    ['the stump, plate, packets and lantern', createBenchGeometry(), 1700],
    ['the lantern’s glass', createGlobeGeometry(), 120],
    ['the bag', createBagGeometry(), 420],
    ['a cracker', createPieceGeometry('cracker', PIECE_SIZE['graham-top']), 220],
    ['a square of chocolate', createPieceGeometry('chocolate', PIECE_SIZE.chocolate), 220],
    ['crumbs', createCrumbsGeometry(12), 220],
  ])('%s has no inside showing, and costs what it should', (_, geometry, most) => {
    const triangles = (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;
    expect(triangles).toBeGreaterThan(8);
    expect(triangles).toBeLessThan(most);
    expect(flaws(geometry).inside).toBe(0);
  });
});

describe('from the plate to the machine', () => {
  const plate: Place = { x: 1.42, y: 0.345, z: 1.32, yaw: 0.4, size: 1 };
  const hand: Place = { x: 1.1, y: 1.2, z: 1.0, yaw: 2.9, size: 1 };
  const tray: Place = { x: -0.7, y: 0.4, z: 1.2, yaw: 1.03, size: 1 };

  it('is somewhere the whole way, and gets there', () => {
    const carry = createCarry();
    stepCarry(carry, 'plate', plate, false, 1 / 60);
    expect(carry.at).toMatchObject(plate);
    expect(carry.away).toBe(1);
    const legs: readonly (readonly [('hand' | 'tray'), Place])[] = [['hand', hand], ['tray', tray]];
    for (const [where, to] of legs) {
      let last = { ...carry.at };
      for (let i = 0; i < 60; i++) {
        stepCarry(carry, where, to, false, 1 / 60);
        const step = Math.hypot(carry.at.x - last.x, carry.at.y - last.y, carry.at.z - last.z);
        // An arm's speed, and not a jump: it used to be gone from one place and in the other.
        expect(step).toBeLessThan(0.17);
        last = { ...carry.at };
      }
      expect(carry.at.x).toBeCloseTo(to.x, 9);
      expect(carry.at.y).toBeCloseTo(to.y, 9);
      expect(carry.at.z).toBeCloseTo(to.z, 9);
      expect(Math.cos(carry.at.yaw - to.yaw)).toBeCloseTo(1, 9);
    }
    expect(carry.away).toBe(1);
  });

  it('is met by the hand before it leaves the plate', () => {
    const carry = createCarry();
    stepCarry(carry, 'plate', plate, false, 1 / 60);
    for (let i = 0; i < 60; i++) {
      stepCarry(carry, 'hand', hand, false, 1 / 60);
      const moved = Math.hypot(carry.at.x - plate.x, carry.at.y - plate.y, carry.at.z - plate.z);
      if (moved > 0.02) expect(carry.away).toBeLessThan(0.45);
    }
    expect(carry.away).toBe(0);
    expect(handOff(carry)).toEqual({ right: 0, down: 0, back: 0 });
  });

  it('is simply there with reduced motion, and when it did not come from anywhere near', () => {
    for (const [still, from] of [[true, plate], [false, { ...plate, x: 9 }]] as const) {
      const carry = createCarry();
      stepCarry(carry, 'plate', from, still, 1 / 60);
      stepCarry(carry, 'hand', hand, still, 1 / 60);
      for (const key of ['x', 'y', 'z', 'yaw', 'size'] as const) expect(carry.at[key]).toBeCloseTo(hand[key], 9);
      expect(carry.away).toBe(0);
    }
  });

  it('is carried low on the right, out of the way, wherever they look', () => {
    for (const [, [across, down]] of SCREENS) {
      const aspect = across / down;
      const camera = new THREE.PerspectiveCamera(EXPLORE_FOV, aspect, 0.05, 10);
      for (let pitch = -0.7; pitch <= 0.151; pitch += 0.05) {
        const person = { ...createPlayer(vec3(), 0.9), pitch };
        const [ex, ey, ez] = holdPointFor(person, undefined, { reach: 0, below: 0, aside: 0 });
        camera.position.set(ex, ey, ez);
        camera.lookAt(ex + Math.cos(0.9) * Math.cos(pitch), ey + Math.sin(pitch), ez + Math.sin(0.9) * Math.cos(pitch));
        camera.updateMatrixWorld(true);
        const at = new THREE.Vector3(...holdPointFor(person, undefined, carriedAt(EXPLORE_FOV, aspect), armPitch(pitch))).project(camera);
        expect(at.y).toBeLessThan(-0.5);
        expect(at.y).toBeGreaterThan(-0.95);
        expect(at.x).toBeGreaterThan(aspect < 1 ? -0.1 : 0.2);
        expect(at.x).toBeLessThan(0.75);
      }
    }
    // Looking up at the stars does not lift it into them.
    expect(armPitch(0.7)).toBeLessThan(0.2);
  });
});

describe('getting to where each thing is done', () => {
  const clear = (id: string, seed: string, x: number, z: number): number => {
    const { world } = camp(id, seed);
    return Math.min(...world.obstacles.map((o) => Math.hypot(x - o.x, z - o.z) - o.radius - LOCOMOTION.bodyRadius));
  };

  it.each(EVERY_CAMP)('leaves room to stand at both of them at %s, on the visit called %s', (id, seed) => {
    for (const [x, , z] of [BENCH_STAND, machineStand(1.6), machineStand(0.46), machineToWorld([0.34, 0, 1.1])]) {
      expect(clear(id, seed, x, z)).toBeGreaterThan(0);
    }
  });

  it('can be walked, from the coals to the stump to the machine to the open door', () => {
    for (const [id, seed] of EVERY_CAMP.filter((_, i) => i % 3 === 0)) {
      const { world } = camp(id, seed);
      for (const aspect of [1.6, 0.46]) {
        for (let b = 0; b < 8; b++) {
          const start = approachFor('roasting', (b / 8) * Math.PI * 2, aspect)!;
          if (clear(id, seed, start.x, start.z) < 0) continue;
          const person = createPlayer(vec3(start.x, 0, start.z));
          for (const stage of ['assembling', 'machine', 'reveal'] as const) {
            const goal = approachFor(stage, 0, aspect)!;
            person.moveTarget = vec3(goal.x, 0, goal.z);
            let steps = 0;
            while (person.moveTarget && steps < 900) {
              wayRound(person.position, goal, world.obstacles, person.moveTarget);
              stepPlayer(person, world, {}, 1 / 60);
              steps++;
            }
            const off = Math.hypot(person.position.x - goal.x, person.position.z - goal.z);
            expect(off, `${stage} at ${id}, from ${b * 45}°, after ${(steps / 60).toFixed(1)} s`).toBeLessThan(0.3);
          }
        }
      }
    }
  });
});

describe('the shot it all builds to', () => {
  it.each(SCREENS)('has the s’more in the middle of it, with nothing in the way, on %s', (_, [across, down]) => {
    const aspect = across / down;
    const at = approachFor('reveal', 0, aspect)!;
    const stoop = STAGE_STANCE.reveal === 'crouch' ? LOCOMOTION.crouchingStance : 1;
    const camera = new THREE.PerspectiveCamera(lensFor('reveal', aspect, false), aspect, 0.05, 50);
    camera.position.set(at.x, LOCOMOTION.eyeHeight * stoop, at.z);
    camera.lookAt(new THREE.Vector3(...focusFor('reveal', aspect)!));
    camera.updateMatrixWorld(true);

    const machine = new THREE.Object3D();
    machine.position.set(...LAYOUT.machine);
    machine.rotation.y = LAYOUT.machineRotation;
    machine.updateMatrixWorld(true);
    const hung = new THREE.Matrix4().makeRotationY(-DOOR_HINGE.swing).setPosition(...DOOR_HINGE.at).premultiply(machine.matrixWorld);
    const sheet = [8, 8] as const;
    const smore = {
      geometry: new THREE.BoxGeometry(0.064, 0.045, 0.064).translate(ON_THE_TRAY[0], ON_THE_TRAY[1] + 0.0225, ON_THE_TRAY[2]),
      world: machine.matrixWorld,
      sheet,
    };
    const things = [
      smore,
      { geometry: buildEnamelShell(), world: machine.matrixWorld, sheet },
      { geometry: createLinerGeometry(), world: machine.matrixWorld, sheet },
      { geometry: createTrayGeometry(), world: machine.matrixWorld, sheet },
      { geometry: buildDoorLeaf(), world: hung, sheet },
    ];
    const count = (list: readonly Drawn[]): number => look(camera, across, down, list).what.reduce((n, w) => n + (w === 0 ? 1 : 0), 0);
    expect(count(things)).toBe(count([smore]));

    // The head stops when it is near enough, from whichever side it came. This
    // used to look straight at it, which is a thing the game never did.
    for (const side of [-1, 0, 1]) {
      const eyes = camera.clone();
      eyes.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), side * nearEnough('reveal', aspect));
      const { what } = look(eyes, across, down, [smore]);
      let [left, right, top, bottom] = [across, -1, down, -1];
      what.forEach((w, i) => {
        if (w !== 0) return;
        const [x, y] = [i % across, Math.floor(i / across)];
        [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
      });
      // 3.4% of the frame's width is what it was once, and 8% was called a defect.
      expect((right - left + 1) / across).toBeGreaterThan(aspect < 1 ? 0.3 : 0.12);
      expect(Math.abs((left + right) / 2 / across - 0.5)).toBeLessThan(0.03);
      expect(Math.abs((top + bottom) / 2 / down - 0.5)).toBeLessThan(0.16);
    }
  });

  it.each(SCREENS)('is looked at as squarely as the lens can show, all through the evening, on %s', (_, [across, down]) => {
    const aspect = across / down;
    for (const stage of ['at-fire', 'roasting', 'assembling', 'machine', 'reveal', 'eating'] as const) {
      const tall = Math.tan((lensFor(stage, aspect, false) * Math.PI) / 360);
      const off = Math.tan(nearEnough(stage, aspect));
      expect(off / (tall * aspect), `${stage}, across`).toBeLessThan(0.067);
      expect(off / tall, `${stage}, up and down`).toBeLessThan(0.067);
    }
  });
});
