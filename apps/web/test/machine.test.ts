import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, requireEnvironment } from '@somemore/content';
import {
  PROGRAMS, USUAL_FROST, createFrost, createMachine, displayText, stepFrost, type FrostWays, type MachineProgram, type MachineState,
} from '@somemore/sim';
import {
  CONFIRM, DESK, DESK_AT, DESK_LEAN, KEY, LAMP, PROGRAM_KEYS, READOUT, createConfirmGeometry, createKeyGeometry,
  createWedgeGeometry, onCabinet,
} from '../src/render/controlDesk.js';
import {
  CHAMBER_SHEET, LINER, ON_THE_TRAY, RIME_SHEET, TRAY, createLinerGeometry, createRimeGeometry, createTrayGeometry, paintChamber,
} from '../src/render/chamber.js';
import {
  PLATE_SIZE, READOUT_CELLS, READOUT_SIZE, SMALL, createReadoutTexture, paintPlate, paintReadout, smallWidth, stickerWord,
} from '../src/render/machinePrint.js';
import {
  BODY, CHAMBER, DOOR, DOOR_HINGE, LEVER_AT, LEVER_BALL, PANEL, TUBE, WINDOW, buildAluminiumTrim, buildDoorHandle,
  buildDoorLeaf, buildEnamelShell, buildLatch, buildLever,
} from '../src/render/machineShell.js';
import { QUALITY, internalRenderSize, DEFAULT_RENDER_SETTINGS } from '../src/render/ps1.js';
import { Rime, Scraps, cabinetRime, doorRime, type RimeSheet } from '../src/render/rime.js';
import { focusFor, lensFor } from '../src/scene/framing.js';
import { machineStand, machineToWorld, LAYOUT } from '../src/scene/layout.js';
import {
  GO_TARGET, LATCH_AT, LATCH_TARGET, LEVER_TARGET, MOUTH_TARGET, PROGRAM_TARGET, nextControl, type PressTarget,
} from '../src/scene/machineControls.js';
import { worldContentFor } from '../src/state/worldContent.js';
import { flaws, look } from './raster.js';

/** Somebody standing where the machine is worked from, looking at it. */
function worker(aspect: number): THREE.PerspectiveCamera {
  const [x, , z] = machineStand(aspect);
  const camera = new THREE.PerspectiveCamera(lensFor('machine', aspect, false), aspect, 0.05, 50);
  camera.position.set(x, 1.58, z);
  camera.lookAt(new THREE.Vector3(...focusFor('machine', aspect)!));
  camera.updateMatrixWorld(true);
  return camera;
}

const UPRIGHT = { width: 390, height: 844 };
const WIDE = { width: 1280, height: 720 };

/** Where somewhere on the machine comes out on the screen, in CSS pixels. */
function onScreen(corners: readonly THREE.Vector3[], { width, height }: { width: number; height: number }) {
  const camera = worker(width / height);
  const at = corners.map((corner) => {
    const [x, y, z] = machineToWorld([corner.x, corner.y, corner.z]);
    const seen = new THREE.Vector3(x, y, z).project(camera);
    return { x: (seen.x * 0.5 + 0.5) * width, y: (0.5 - seen.y * 0.5) * height };
  });
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** The machine's own frame, where it stands. */
const STANDS = new THREE.Matrix4().compose(
  new THREE.Vector3(...LAYOUT.machine),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), LAYOUT.machineRotation),
  new THREE.Vector3(1, 1, 1),
);
const placed = (x: number, y: number, z: number, lean = 0, turn = 0): THREE.Matrix4 =>
  STANDS.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, turn, 0)),
      new THREE.Vector3(1, 1, 1),
    ),
  );

/** Everything that is pressed: what is drawn of it, what answers, and the frame they are both in. */
const CONTROLS: readonly {
  readonly name: string;
  readonly drawn: readonly THREE.BufferGeometry[];
  readonly target: PressTarget;
  readonly world: THREE.Matrix4;
}[] = [
  { name: 'latch', drawn: [buildLatch()], target: LATCH_TARGET, world: placed(...LATCH_AT) },
  {
    name: 'lever',
    drawn: [buildLever(), new THREE.SphereGeometry(0.032, 8, 6).translate(0, LEVER_BALL.y, LEVER_BALL.z)],
    target: LEVER_TARGET,
    world: placed(LEVER_AT.x, LEVER_AT.y, LEVER_AT.z),
  },
  ...PROGRAM_KEYS.map(({ program, x }, i) => ({
    name: program,
    drawn: [createKeyGeometry(i as 0 | 1 | 2)],
    target: PROGRAM_TARGET,
    world: placed(...onCabinet(x, KEY.y), DESK_LEAN),
  })),
  { name: 'confirm', drawn: [createConfirmGeometry()], target: GO_TARGET, world: placed(...onCabinet(CONFIRM.x, CONFIRM.y, 0.006), DESK_LEAN) },
];

/** What is seen of the machine from there, with its door this far open: which control each pixel is, or none. */
function seen(camera: THREE.PerspectiveCamera, across: number, down: number, door: number) {
  const sheet = [8, 8] as const;
  const hung = placed(...DOOR_HINGE.at, 0, -door * DOOR_HINGE.swing);
  const cabinet = [
    { geometry: buildEnamelShell(), world: STANDS, sheet },
    { geometry: buildAluminiumTrim(), world: STANDS, sheet },
    { geometry: buildDoorLeaf(), world: hung, sheet },
    { geometry: new THREE.BoxGeometry(WINDOW.width, WINDOW.height, 0.048).translate(WINDOW.x, WINDOW.y, 0.024), world: hung, sheet },
  ];
  const controls = CONTROLS.flatMap(({ name, drawn, world }) => drawn.map((geometry) => ({ name, geometry, world, sheet })));
  const extra = [{ name: 'tray', geometry: createTrayGeometry(), world: STANDS, sheet }];
  const { what } = look(camera, across, down, [...cabinet, ...controls, ...extra]);
  const names = [...cabinet.map(() => null), ...controls.map(({ name }) => name), ...extra.map(({ name }) => name)];
  return { at: (i: number): string | null => names[what[i]!] ?? null, count: (name: string): number => what.reduce((n, w) => n + (names[w] === name ? 1 : 0), 0) };
}

/** Which control answers to a press at a pixel: the first of their boxes along the way. */
function answers(camera: THREE.PerspectiveCamera, across: number, down: number, controls: readonly Pick<(typeof CONTROLS)[number], 'name' | 'target' | 'world'>[] = CONTROLS): (i: number) => string | null {
  const boxes = controls.map(({ name, target, world }) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...target.size).translate(...target.at));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(world);
    mesh.matrixWorld.copy(world);
    mesh.name = name;
    return mesh;
  });
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector2();
  return (i) => {
    point.set((((i % across) + 0.5) / across) * 2 - 1, 1 - ((Math.floor(i / across) + 0.5) / down) * 2);
    ray.setFromCamera(point, camera);
    return ray.intersectObjects(boxes)[0]?.object.name ?? null;
  };
}

describe('the desk the SM-01 is worked from', () => {
  it('is on the front of the cabinet, clear of the plate and of the shut door', () => {
    expect(DESK_AT[2] - DESK.out / 2).toBeCloseTo(BODY.depth / 2, 9);
    expect(DESK.x - DESK.width / 2).toBeGreaterThan(PANEL.plate.x + PANEL.plate.width / 2);
    expect(DESK.x + DESK.width / 2).toBeLessThan(BODY.width / 2);
    // This is the fault it was built for: everything on it was behind the door.
    const doorTop = CHAMBER.centreY + DOOR.y + DOOR.height / 2;
    expect(DESK.bottom).toBeGreaterThan(doorTop);
    const plateBottom = PANEL.plate.y - PANEL.plate.height / 2;
    expect(plateBottom).toBeGreaterThan(doorTop);
  });

  it('has everything on it on it, and nothing on top of anything else', () => {
    const slope = Math.hypot(DESK.out, DESK.top - DESK.bottom);
    /** A round thing is a point with a reach; the rest have a width and none. */
    const things = [
      { ...READOUT, width: READOUT.width + 0.014, height: READOUT.height + 0.014, radius: 0 },
      ...PROGRAM_KEYS.map(({ x }) => ({ x, y: KEY.y, width: KEY.width, height: KEY.height, radius: 0 })),
      ...[LAMP, CONFIRM].map(({ x, y, radius }) => ({ x, y, width: 0, height: 0, radius: radius + 0.007 })),
    ];
    for (const [i, a] of things.entries()) {
      expect(Math.abs(a.x) + a.width / 2 + a.radius).toBeLessThanOrEqual(DESK.width / 2);
      expect(Math.abs(a.y) + a.height / 2 + a.radius).toBeLessThanOrEqual(slope / 2);
      for (const b of things.slice(i + 1)) {
        const across = Math.max(0, Math.abs(a.x - b.x) - (a.width + b.width) / 2);
        const down = Math.max(0, Math.abs(a.y - b.y) - (a.height + b.height) / 2);
        expect(Math.hypot(across, down) - a.radius - b.radius, JSON.stringify([a, b])).toBeGreaterThan(0);
      }
    }
  });

  it('leans back towards whoever is standing over it', () => {
    const face = new THREE.Vector3(0, Math.sin(DESK_LEAN), Math.cos(DESK_LEAN));
    const camera = worker(16 / 9);
    const [x, y, z] = machineToWorld([...DESK_AT]);
    const toEye = camera.position.clone().sub(new THREE.Vector3(x, y, z));
    // Into the machine's own frame, which is only turned about the vertical.
    toEye.applyAxisAngle(new THREE.Vector3(0, 1, 0), -LAYOUT.machineRotation).normalize();
    expect(face.dot(toEye)).toBeGreaterThan(0.98);
    // And it is a wedge: nothing at the top, all of it at the bottom.
    const wedge = createWedgeGeometry(1, 1, 0.4);
    const position = wedge.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) > 0) expect(position.getY(i)).toBeLessThan(0);
    }
  });
});

describe('pressing it', () => {
  type Size = { readonly width: number; readonly height: number };
  const SCREENS: readonly (readonly [string, Size, readonly [number, number]])[] = [
    ['a phone held upright', UPRIGHT, [188, 408]],
    ['a wide screen', WIDE, [428, 240]],
    ['a square one', { width: 1024, height: 768 }, [320, 240]],
  ];

  it.each(SCREENS)('shows every control with the door shut, and each answers to a press on it, on %s', (_, size, [across, down]) => {
    const camera = worker(size.width / size.height);
    const view = seen(camera, across, down, 0);
    const pressed = answers(camera, across, down);
    const drawn = new Map(CONTROLS.map(({ name }) => [name, 0]));
    for (let i = 0; i < across * down; i++) {
      const name = view.at(i);
      if (name === null || !drawn.has(name)) continue;
      drawn.set(name, drawn.get(name)! + 1);
      expect(pressed(i), `pressing the ${name}`).toBe(name);
    }
    // A program key is about as small as anything here gets.
    for (const [name, pixels] of drawn) expect(pixels, name).toBeGreaterThan(40);
    expect(view.count('tray'), 'the tray, through a shut door').toBe(0);
  });

  it.each(SCREENS)('leaves room for a fingertip round every one of them on %s', (_, size, [across, down]) => {
    const pressed = answers(worker(size.width / size.height), across, down);
    const extent = new Map(CONTROLS.map(({ name }) => [name, { left: across, right: -1, top: down, bottom: -1 }]));
    for (let i = 0; i < across * down; i++) {
      const box = extent.get(pressed(i) ?? '');
      if (!box) continue;
      const [x, y] = [i % across, Math.floor(i / across)];
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
    for (const [name, { left, right, top, bottom }] of extent) {
      // 24 is the least WCAG 2.2 asks of anything (2.5.8).
      expect(((right - left + 1) / across) * size.width, `${name}, across`).toBeGreaterThanOrEqual(24);
      expect(((bottom - top + 1) / down) * size.height, `${name}, down`).toBeGreaterThanOrEqual(24);
    }
  });

  it.each(SCREENS)('shows the tray with the door open, and has not put the door in front of anything else, on %s', (_, size, [across, down]) => {
    const view = seen(worker(size.width / size.height), across, down, 1);
    expect(view.count('tray')).toBeGreaterThan(150);
    for (const { name } of CONTROLS) expect(view.count(name), name).toBeGreaterThan(40);
  });

  it.each(SCREENS)('takes a s\u2019more anywhere in the open mouth, and nowhere that something else is, on %s', (_, size, [across, down]) => {
    const camera = worker(size.width / size.height);
    const view = seen(camera, across, down, 1);
    const pressed = answers(camera, across, down, [...CONTROLS, { name: 'mouth', target: MOUTH_TARGET, world: STANDS }]);
    let [left, right, top, bottom] = [across, -1, down, -1];
    for (let i = 0; i < across * down; i++) {
      if (view.at(i) === 'tray') expect(pressed(i), 'pressing the tray').toBe('mouth');
      else if (view.at(i) !== null) expect(pressed(i), 'pressing a control').toBe(view.at(i));
      if (pressed(i) !== 'mouth') continue;
      [left, right] = [Math.min(left, i % across), Math.max(right, i % across)];
      [top, bottom] = [Math.min(top, Math.floor(i / across)), Math.max(bottom, Math.floor(i / across))];
    }
    // The shelf by itself was twenty-odd pixels deep, with the ground just under it.
    expect(((right - left + 1) / across) * size.width).toBeGreaterThan(88);
    expect(((bottom - top + 1) / down) * size.height).toBeGreaterThan(88);
  });

  it('has the whole machine in the picture, sign and all, and the ground it stands on', () => {
    const extent = [
      new THREE.Vector3(-BODY.width / 2, 0, BODY.depth / 2),
      new THREE.Vector3(LEVER_AT.x + 0.03, LEVER_AT.y + LEVER_BALL.y, LEVER_AT.z + LEVER_BALL.z),
      new THREE.Vector3(-0.37, 1.38, TUBE.z),
      new THREE.Vector3(0.37, 1.38, TUBE.z),
    ];
    for (const size of [UPRIGHT, WIDE, { width: 1024, height: 768 }]) {
      const box = onScreen(extent, size);
      expect(box.left / size.width).toBeGreaterThan(0.02);
      expect(box.right / size.width).toBeLessThan(0.98);
      expect(box.top / size.height).toBeGreaterThan(0.02);
      expect(box.bottom / size.height).toBeLessThan(0.96);
    }
  });

  it('asks for one thing at a time, and for the thing that is next', () => {
    const machine = createMachine('next', 'pine_hollow');
    const seen: (string | null)[] = [];
    const step = (stage: MachineState['stage'], door: number) => {
      machine.stage = stage;
      machine.door = door;
      seen.push(nextControl(machine));
    };
    step('idle', 0);
    step('idle', 1);
    step('loaded', 1);
    step('door-closed', 0);
    step('latched', 0);
    step('armed', 0);
    step('processing', 0);
    step('freezing', 0);
    step('complete', 0);
    step('unlatched', 0);
    step('revealed', 1);
    expect(seen).toEqual(['door', 'tray', 'door', 'latch', 'confirm', 'lever', null, null, 'latch', 'door', null]);
  });
});

/** How many of these texels there are that are this colour, near enough. */
function count(data: Uint8Array, test: (r: number, g: number, b: number) => boolean): number {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (test(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
  return n;
}

const STAGES: readonly MachineState['stage'][] = [
  'idle', 'loaded', 'door-closing', 'door-closed', 'latched', 'armed', 'processing', 'freezing', 'transforming',
  'complete', 'unlatched', 'opening', 'revealed', 'fault',
];

describe('what is written on it', () => {
  it('has a place and a letter for everything the readout can say', () => {
    const machine = createMachine('says', 'pine_hollow');
    for (const stage of STAGES) {
      for (const program of Object.keys(PROGRAMS) as MachineProgram[]) {
        for (const elapsed of [0, 5, 999]) {
          Object.assign(machine, { stage, program, stageElapsed: elapsed });
          const text = displayText(machine);
          expect(text.length, text).toBeLessThanOrEqual(READOUT_CELLS);
          for (const character of text) expect(SMALL[character], `"${character}" in ${text}`).toBeDefined();
        }
      }
    }
  });

  it('lights the readout, and loses one bar of one letter on a machine that does', () => {
    const texture = createReadoutTexture();
    const lit = (text: string, dropped = false): number => {
      paintReadout(texture, text, dropped);
      return count(texture.image.data as Uint8Array, (_, g) => g > 200);
    };
    expect(lit('')).toBe(0);
    expect(lit('DEEP FREEZE')).toBeGreaterThan(90);
    expect(lit('DEEP FREEZE') - lit('DEEP FREEZE', true)).toBeGreaterThan(0);
    expect(lit('DEEP FREEZE') - lit('DEEP FREEZE', true)).toBeLessThanOrEqual(3);
  });

  it('paints none of it finer than it is seen, on an ordinary device', () => {
    // Nearest sampling keeps a row of dots or throws it away. Half as fine
    // again as the screen, and ARMED came out as ARNED.
    for (const size of [UPRIGHT, WIDE]) {
      const drawn = internalRenderSize(size.width, size.height, QUALITY.mid, DEFAULT_RENDER_SETTINGS);
      const across = (corner: (x: number, y: number) => [number, number, number], width: number, height: number) => {
        const box = onScreen([-1, 1].flatMap((x) => [-1, 1].map((y) => new THREE.Vector3(...corner((x * width) / 2, (y * height) / 2)))), size);
        return { w: ((box.right - box.left) / size.width) * drawn.width, h: ((box.bottom - box.top) / size.height) * drawn.height };
      };
      const readout = across((x, y) => onCabinet(READOUT.x + x, READOUT.y + y), READOUT.width, READOUT.height);
      expect(readout.w / READOUT_SIZE.across, `readout, ${size.width} across`).toBeGreaterThan(0.98);
      expect(readout.h / READOUT_SIZE.down, `readout, ${size.width} across`).toBeGreaterThan(0.98);
      const plate = across((x, y) => [PANEL.plate.x + x, PANEL.plate.y + y, BODY.depth / 2 + PANEL.plate.depth], PANEL.decal.width, PANEL.decal.height);
      expect(plate.w / PLATE_SIZE.across, `plate, ${size.width} across`).toBeGreaterThan(0.98);
      expect(plate.h / PLATE_SIZE.down, `plate, ${size.width} across`).toBeGreaterThan(0.98);
    }
  });

  it('gives every unit its own serial, its own wear, and a sticker that can be read', () => {
    const fresh = { serial: 'SM01-1998B-34705-5', wear: 0, decalFade: 0, stickers: [] as string[] };
    const plain = paintPlate(fresh);
    const print = (data: Uint8Array): number => count(data, (r, g, b) => r < 90 && g < 90 && b < 90);
    expect(print(plain)).toBeGreaterThan(110);
    expect(paintPlate({ ...fresh, serial: 'SM01-1997C-11111-1' })).not.toEqual(plain);
    // The sun gets to the ink, and it can still be read.
    const ink = (data: Uint8Array): number => {
      const [x, y] = [4, 13];
      return data[((PLATE_SIZE.down - 1 - y) * PLATE_SIZE.across + x) * 4]!;
    };
    expect(ink(paintPlate({ ...fresh, decalFade: 1 }))).toBeGreaterThan(ink(plain) + 30);
    expect(ink(paintPlate({ ...fresh, decalFade: 1 }))).toBeLessThan(100);
    // Stuck on, with an edge to it, and clear of the number beside it. Without
    // the edge, 2002D and HANDLE were read as one word.
    const stuck = paintPlate({ ...fresh, stickers: ['TESTED · PASSED'] });
    expect(stuck).not.toEqual(plain);
    const red = (data: Uint8Array, x: number, y: number): number => data[((PLATE_SIZE.down - 1 - y) * PLATE_SIZE.across + x) * 4]!;
    const row = (data: Uint8Array, y: number, to: number): string =>
      Array.from({ length: to - 2 }, (_, x) => (red(data, x + 2, y) < 80 ? '#' : '.')).join('');
    const year = 3 + smallWidth('1998B');
    for (let y = 11; y < 16; y++) {
      expect(row(stuck, y, year), `row ${y}`).toBe(row(plain, y, year));
      expect(red(stuck, year, y), `the edge, row ${y}`).toBeLessThan(red(plain, year, y) * 0.6);
      expect(red(stuck, year + 1, y), `the paper, row ${y}`).toBeGreaterThan(190);
    }
    for (let y = 18; y < 22; y++) expect(row(stuck, y, 32), `row ${y}`).toBe(row(plain, y, 32));
  });

  it('comes down to one word off a sticker, in letters it has', () => {
    const said = [
      'CAMPGROUND INSPECTION 08', 'SERVICE — DO NOT PAINT', 'DEPT. OF PARKS · CLEARED', 'PROPERTY OF SOME MORE',
      'HANDLE COLD SURFACES WITH CARE', 'LOT 14', 'RETURN TO DEPOT IF FOUND', 'TESTED · PASSED',
      'THIS UNIT RUNS QUIET', 'NIGHT USE PERMITTED', 'LOT 14, and something about the campsite',
    ].map(stickerWord);
    expect(said).toContain('LOT 14');
    expect(said[0]).toMatch(/08$/);
    for (const word of said) {
      expect(word.length).toBeGreaterThan(1);
      expect(smallWidth(word) + 2, word).toBeLessThanOrEqual(PLATE_SIZE.across / 2 + 2);
      for (const character of word) expect(SMALL[character], word).toBeDefined();
    }
  });
});

describe('the inside of it', () => {
  it('fits in the hole in the front, and the s\'more is on the tray', () => {
    expect(LINER.x * 2).toBeLessThanOrEqual(CHAMBER.width);
    expect(LINER.bottom).toBeGreaterThanOrEqual(CHAMBER.centreY - CHAMBER.height / 2);
    expect(LINER.top).toBeLessThanOrEqual(CHAMBER.centreY + CHAMBER.height / 2);
    expect(LINER.back).toBeGreaterThan(-BODY.depth / 2 + CHAMBER.shell);
    expect(TRAY.x).toBeLessThan(LINER.x);
    const [x, y, z] = ON_THE_TRAY;
    expect(y - TRAY.top).toBeGreaterThan(0);
    expect(y - TRAY.top).toBeLessThan(0.004);
    // In the ring, which is drawn on the sheet and not on the tray.
    const sheet = paintChamber();
    const texel = (u: number, v: number): number => sheet[((CHAMBER_SHEET - 1 - v) * CHAMBER_SHEET + u) * 4]!;
    const pan = { x: 0, y: 104, w: 116, h: 76 };
    const across = TRAY.x - TRAY.lip;
    const [u, v] = [
      Math.round(pan.x + ((x + across) / (across * 2)) * pan.w),
      Math.round(pan.y + ((z - TRAY.back - TRAY.lip) / (TRAY.front - TRAY.back - TRAY.lip * 2)) * pan.h),
    ];
    const ring = (dx: number, dy: number): number => {
      for (let step = 1; step < 20; step++) if (texel(u + dx * step, v + dy * step) < 60) return step;
      return 0;
    };
    const reach = [ring(1, 0), ring(-1, 0), ring(0, 1), ring(0, -1)];
    expect(Math.min(...reach)).toBeGreaterThan(9);
    expect(Math.max(...reach) - Math.min(...reach)).toBeLessThanOrEqual(2);
  });

  it('faces inwards, every wall of it, and the tray faces up', () => {
    const middle = new THREE.Vector3(0, (LINER.bottom + LINER.top) / 2, (LINER.back + LINER.front) / 2);
    for (const geometry of [createLinerGeometry(), createRimeGeometry()]) {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const index = geometry.getIndex()!;
      const [a, b, c, n] = [0, 0, 0, 0].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      for (let t = 0; t < index.count; t += 3) {
        a.fromBufferAttribute(position, index.getX(t));
        b.fromBufferAttribute(position, index.getX(t + 1));
        c.fromBufferAttribute(position, index.getX(t + 2));
        n.fromBufferAttribute(normal, index.getX(t));
        // The way it is wound is the way it is lit, and both are the way in.
        const wound = b.clone().sub(a).cross(c.clone().sub(a));
        expect(wound.dot(n)).toBeGreaterThan(0);
        expect(n.dot(middle.clone().sub(a))).toBeGreaterThan(0);
      }
    }
    const tray = createTrayGeometry();
    const up = tray.getAttribute('normal');
    expect([0, 1, 2, 3].every((i) => up.getY(i) > 0.99)).toBe(true);
  });
});

describe('the frost', () => {
  const usual = (own: Partial<FrostWays> = {}): FrostWays => ({ ...USUAL_FROST, ...own });
  const on = ({ across, down, panes, runs }: RimeSheet, ways: FrostWays, seed = 'SM01-1998B-34705-5'): Rime => new Rime(across, down, ways, seed, panes, runs);
  /** Whether there is anything at a place, counted from the top left. */
  const at = (rime: Rime, x: number, y: number): boolean => x >= 0 && y >= 0 && x < rime.across && y < rime.down && rime.painted[((rime.down - 1 - y) * rime.across + x) * 4 + 3]! > 127;
  const everywhere = (rime: Rime): [number, number][] => Array.from({ length: rime.across * rime.down }, (_, i) => [i % rime.across, Math.floor(i / rime.across)]);
  const share = (rime: Rime, where: (x: number, y: number) => boolean = () => true): number => {
    const places = everywhere(rime).filter(([x, y]) => where(x, y));
    return places.filter(([x, y]) => at(rime, x, y)).length / places.length;
  };
  const inside = ({ x: x0, y: y0, w, h }: { x: number; y: number; w: number; h: number }) => (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h;
  const WAYS: readonly Partial<FrostWays>[] = [{}, { size: 1.7 }, { spreads: 'evenly' }, { spreads: 'middle' }, { to: 'runs' }, { to: 'drops' }, { to: 'sheets' }];

  it.each(WAYS)('is not there, and then is, and only ever grows; and then goes, all of it: %o', (own) => {
    const ways = usual(own);
    const rime = on(doorRime(ways), ways);
    rime.show(0);
    expect(share(rime)).toBe(0);
    let before = 0;
    for (let come = 0.05; come < 1.001; come += 0.05) {
      rime.show(come);
      expect(share(rime)).toBeGreaterThanOrEqual(before);
      before = share(rime);
    }
    expect(before).toBeGreaterThan(own.spreads === 'middle' ? 0.2 : 0.8);
    rime.show(1, 0.5, 0.5);
    expect(share(rime)).toBeLessThan(before);
    rime.show(1, 1, 1);
    expect(share(rime)).toBeLessThan(0.02);
  });

  it('grows from the edges in, and in branches rather than in specks', () => {
    const ways = usual();
    const { across, down } = RIME_SHEET;
    const rime = new Rime(across, down, ways, 'SM01-1998B-34705-5');
    rime.show(0.4);
    const there = everywhere(rime).filter(([x, y]) => at(rime, x, y));
    const edge = there.filter(([x, y]) => Math.min(x, y, across - 1 - x, down - 1 - y) < across / 5).length;
    const middle = there.filter(([x, y]) => Math.hypot(x - across / 2, y - down / 2) < down / 7).length;
    const alone = there.filter(([x, y]) => ![-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => (dx || dy) && at(rime, x + dx, y + dy)))).length;
    expect(there.length / (across * down)).toBeGreaterThan(0.12);
    expect(edge / there.length).toBeGreaterThan(0.6);
    expect(middle / there.length).toBeLessThan(0.05);
    // Specks were what it used to be: a starry night, on dark glass.
    expect(alone / there.length).toBeLessThan(0.01);
  });

  it('comes to the glass before the door it is in, and is in front of both', () => {
    const ways = usual();
    const sheet = doorRime(ways);
    const { glass, across, down, geometry } = sheet;
    // Half a texel, over a sheet as wide as the door.
    const near = DOOR.width / across;
    expect(Math.abs((glass.x / across) * DOOR.width - (WINDOW.x - WINDOW.width / 2 - DOOR.x + DOOR.width / 2))).toBeLessThan(near);
    expect(Math.abs((glass.y / down) * DOOR.height - (DOOR.height / 2 - WINDOW.y - WINDOW.height / 2))).toBeLessThan(near);
    expect(Math.abs((glass.w / across) * DOOR.width - WINDOW.width)).toBeLessThan(near);
    const rime = on(sheet, ways);
    const [window, enamel] = [inside(glass), (x: number, y: number) => !inside(glass)(x, y)];
    // The gentlest programme leaves it on the glass and at the seam round the
    // door, and the coldest goes over the lot.
    rime.show(PROGRAMS['soft-set'].frostTarget);
    expect(share(rime, window)).toBeGreaterThan(0.25);
    expect(share(rime, enamel)).toBeLessThan(0.05);
    rime.show(PROGRAMS['deep-freeze'].frostTarget);
    expect(share(rime, enamel)).toBeGreaterThan(0.6);

    // It was behind the glass, where most of it is, and the glass is smoked.
    const leaf = buildDoorLeaf();
    leaf.computeBoundingBox();
    const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
    let [onGlass, onEnamel] = [0, 0];
    for (let i = 0; i < position.count; i += 3) {
      const [x, y] = [0, 1].map((axis) => ([0, 1, 2].reduce((sum, k) => sum + (axis ? 1 - uv.getY(i + k) : uv.getX(i + k)), 0) / 3) * (axis ? down : across)) as [number, number];
      const z = [0, 1, 2].map((k) => position.getZ(i + k));
      if (Math.max(...z) - Math.min(...z) > 1e-6) continue;
      if (window(x, y)) {
        onGlass++;
        expect(z[0]).toBeGreaterThan(0.048);
      } else {
        onEnamel++;
        expect(z[0]).toBeGreaterThan(DOOR.z + DOOR.depth / 2);
      }
    }
    expect([onGlass, onEnamel]).toEqual([2, 8]);
  });

  it('goes round the door on the front of the cabinet, and over the sides it gets to', () => {
    const plain = cabinetRime(usual());
    const both = cabinetRime(usual({ panels: ['left', 'right'] }));
    const sides = (geometry: THREE.BufferGeometry): { left: boolean; right: boolean; front: boolean } => {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const found = { left: false, right: false, front: false };
      for (let i = 0; i < position.count; i++) {
        const side = normal.getX(i) < -0.9 ? 'left' : normal.getX(i) > 0.9 ? 'right' : 'front';
        found[side] = true;
        // In front of what it is on, and not by so much that it hangs in the air.
        const proud = side === 'front' ? position.getZ(i) - BODY.depth / 2 : Math.abs(position.getX(i)) - BODY.width / 2;
        expect(proud).toBeGreaterThan(0.0005);
        expect(proud).toBeLessThan(0.004);
        // And none of it over the mouth of the chamber, which the door shuts.
        if (side === 'front') expect(Math.abs(position.getX(i)) < CHAMBER.width / 2 && position.getY(i) > CHAMBER.centreY - CHAMBER.height / 2).toBe(false);
      }
      return found;
    };
    expect(sides(plain.geometry)).toEqual({ left: false, right: false, front: true });
    expect(sides(both.geometry)).toEqual({ left: true, right: true, front: true });
    // A machine with a bad left panel has it there first, whatever campsite it is at.
    const bad = cabinetRime(usual(), true);
    expect(sides(bad.geometry)).toEqual({ left: true, right: false, front: true });
    const [front, left] = bad.panes;
    expect(left!.comes[0]).toBeLessThan(front!.comes[0]);
    const rime = on(bad, usual());
    rime.show(0.3);
    expect(share(rime, inside(left!))).toBeGreaterThan(0.1);
    expect(share(rime, inside(front!))).toBe(0);
  });

  it('runs down where it turns to water, and takes the salt with it there', () => {
    const ways = usual({ spreads: 'evenly', to: 'runs', on: 'salt' });
    const sheet = cabinetRime(ways);
    const rime = on(sheet, ways);
    expect(rime.marked).toBe(true);
    const [front] = sheet.panes;
    const low = (x: number, y: number): boolean => inside(front!)(x, y) && !inside(front!.round!)(x, y) && y > front!.h * 0.75;
    rime.show(0);
    const before = everywhere(rime).filter(([x, y]) => low(x, y) && at(rime, x, y));
    expect(before.length).toBeGreaterThan(400);
    rime.show(0, 0, 1);
    const washed = new Set(before.filter(([x, y]) => !at(rime, x, y)).map(([x, y]) => `${x},${y}`));
    expect(washed.size / before.length).toBeGreaterThan(0.2);
    expect(washed.size / before.length).toBeLessThan(0.8);
    // Tracks: where it is clean, it is clean above and below and not to either side.
    const alike = (dx: number, dy: number): number => before.filter(([x, y]) => washed.has(`${x},${y}`) && washed.has(`${x + dx},${y + dy}`)).length / washed.size;
    expect(alike(0, 4)).toBeGreaterThan(alike(4, 0) * 1.3);
  });

  it('comes off in pieces where it slides, and what falls is off the door by then', () => {
    const ways = usual({ to: 'sheets' });
    const door = on(doorRime(ways), ways);
    const falls = new Scraps(door, 'camp');
    const swings = new THREE.Group();
    swings.position.set(...DOOR_HINGE.at);
    const heights = (): number[] => {
      const position = falls.geometry.getAttribute('position');
      return Array.from({ length: position.count / 4 }, (_, i) => Math.max(...[0, 1, 2, 3].map((k) => position.getY(i * 4 + k))) - Math.min(...[0, 1, 2, 3].map((k) => position.getY(i * 4 + k))));
    };
    // Somebody who comes back to the page when it has all gone sees none of it fall.
    expect(falls.step(0, swings, 1 / 60)).toBe(false);
    expect(falls.step(0.9, swings, 1 / 60)).toBe(false);
    falls.step(0, swings, 1 / 60);
    let [most, least] = [0, 9];
    for (let t = 0; t < 4; t += 1 / 60) {
      swings.rotation.y = -Math.min(1, t) * DOOR_HINGE.swing;
      if (!falls.step(Math.min(1, t / 3), swings, 1 / 60)) continue;
      const position = falls.geometry.getAttribute('position');
      const normal = falls.geometry.getAttribute('normal');
      const falling = heights().filter((h) => h > 1e-4).length;
      most = Math.max(most, falling);
      for (let i = 0; i < position.count; i++) {
        least = Math.min(least, position.getY(i));
        expect(Number.isFinite(position.getX(i) + position.getZ(i) + normal.getX(i) + normal.getY(i) + normal.getZ(i))).toBe(true);
      }
    }
    expect(most).toBeGreaterThan(1);
    expect(least).toBeGreaterThan(0.01);
    for (let t = 0; t < 2; t += 1 / 60) falls.step(1, swings, 1 / 60);
    expect(falls.step(1, swings, 1 / 60)).toBe(false);
  });

  it('has the bloom on the side that the weather comes from, for good, and the chalk where the frost is round it', () => {
    const bloom = usual({ on: 'bloom', panels: ['front', 'right'] });
    const door = on(doorRime(bloom), bloom);
    door.show(0);
    expect(share(door, (x) => x > door.across * 0.8)).toBeGreaterThan(0.25);
    expect(share(door, (x) => x < door.across / 2)).toBe(0);
    const glass = doorRime(bloom).glass;
    expect(share(door, inside(glass))).toBe(0);
    door.show(0, 0, 1);
    expect(share(door, (x) => x > door.across * 0.8)).toBeGreaterThan(0.25);

    const chalk = usual({ on: 'chalk', to: 'drops', panels: ['right'] });
    const sheet = cabinetRime(chalk);
    const side = on(sheet, chalk);
    const light = (x: number, y: number): number => side.painted[((side.down - 1 - y) * side.across + x) * 4 + 1]!;
    side.show(0);
    const mark = everywhere(side).filter(([x, y]) => at(side, x, y));
    expect(mark.length).toBeGreaterThan(120);
    expect(mark.every(([x, y]) => inside(sheet.panes[1]!)(x, y) && light(x, y) > 180)).toBe(true);
    // A dark line in the white, and then no line at all.
    side.show(1);
    expect(mark.filter(([x, y]) => light(x, y) < 90).length / mark.length).toBeGreaterThan(0.9);
    side.show(0, 0, 1);
    expect(share(side)).toBe(0);
  });
});

describe("each campsite's own frost", () => {
  /** What is on the door, the glass and the front at a few moments of the usual programme. */
  const looks = ENVIRONMENTS.map((environment) => {
    const world = worldContentFor(environment);
    const machine = createMachine('camp', environment.id, world.machine);
    const { ways } = machine.outside;
    const sheets = [doorRime(ways), cabinetRime(ways)].map(({ across, down, panes, runs }) => new Rime(across, down, ways, 'one and the same', panes, runs));
    const { freezeSeconds, frostTarget } = PROGRAMS.standard;
    const frost = createFrost(ways);
    const moments: Uint8Array[][] = [];
    for (let step = 0; step < 36 * 60; step++) {
      stepFrost(frost, { into: step / 60 / freezeSeconds, freezeSeconds, most: frostTarget, shut: true, outsideC: environment.weather.baseTempC }, 1 / 60);
      if (step % (6 * 60) !== 5 * 60) continue;
      moments.push(sheets.map((sheet) => {
        sheet.show(frost.come, frost.gone, frost.washed);
        return sheet.painted.slice(0, 90 * 74 * 4);
      }));
    }
    return { id: environment.id, ways, moments };
  });

  it('is the one in its file', () => {
    for (const { id, ways } of looks) expect(ways, id).toEqual(requireEnvironment(id).machine.frost);
  });

  it('looks like no other one', () => {
    for (const one of looks) for (const other of looks) {
      if (one.id >= other.id) continue;
      const apart = one.moments.map((sheets, i) => {
        const [a, b] = [sheets[0]!, other.moments[i]![0]!];
        let different = 0;
        for (let k = 0; k < a.length; k += 4) if (a[k + 3] !== b[k + 3] || (a[k + 3] && Math.abs(a[k]! - b[k]!) + Math.abs(a[k + 2]! - b[k + 2]!) > 24)) different++;
        return different / (a.length / 4);
      });
      expect(Math.max(...apart), `${one.id} and ${other.id}`).toBeGreaterThan(0.12);
    }
  });

  it('leaves something to watch for the whole of a run, everywhere', () => {
    for (const { id, moments } of looks) {
      let still = 0;
      for (let i = 1; i < moments.length; i++) {
        const [a, b] = [moments[i - 1]!, moments[i]!].map((sheets) => sheets[0]!) as [Uint8Array, Uint8Array];
        let moved = 0;
        for (let k = 0; k < a.length; k += 4) if (a[k] !== b[k] || a[k + 3] !== b[k + 3]) moved++;
        if (moved / (a.length / 4) < 0.02) still++;
      }
      // All of it was there after nine seconds of fifty, once, and then there was nothing.
      expect(still, id).toBeLessThanOrEqual(1);
    }
  });
});

describe('what a hand takes hold of', () => {
  it.each([
    ['the door handle', buildDoorHandle()],
    ['the latch', buildLatch()],
    ['the lever', buildLever()],
  ])('%s is a shape and not a box, with no holes in it', (_, geometry) => {
    const triangles = (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;
    expect(triangles).toBeGreaterThan(24);
    expect(triangles).toBeLessThan(260);
    expect(flaws(geometry).inside).toBe(0);
  });

  it('is the only thing on the cabinet anybody has to find by feel', () => {
    // The lever stands clear of the side of the cabinet, where there is nothing
    // in front of it from anywhere somebody would work it.
    expect(LEVER_AT.x).toBeGreaterThan(BODY.width / 2);
    const shell = buildEnamelShell();
    shell.computeBoundingBox();
    expect(shell.boundingBox!.max.x).toBeLessThan(LEVER_AT.x);
  });
});
