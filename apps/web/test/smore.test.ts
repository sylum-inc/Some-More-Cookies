import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BITE_POSITIONS,
  createBiteState,
  createPlayer,
  deriveMachineIdentity,
  deriveSandwich,
  PROGRAMS,
  Rng,
  takeBite,
  type BiteState,
} from '@somemore/sim';
import { HELD_TURN } from '../src/render/hand.js';
import { buildSandwichGeometry, sandwichShell, sideAt, SMORE_HALF, type SandwichLayerMesh } from '../src/render/smore.js';
import { asideFor, holdPointFor } from '../src/scene/hold.js';

/**
 * The thing the whole evening is for was drawn inside out for as long as it had
 * been drawn, in every picture anybody took of it, and every test there was
 * passed. So these ask what a solid is asked: that it has no hole in it, and
 * that its outside is on the outside.
 */

const SMORE = deriveSandwich({
  roast: {
    brown: 0.6, char: 0.05, blister: 0.2, evenness: 0.8, sidedness: 0.1,
    peakTempC: 194, melt: 0.3, fallen: false, ignitionCount: 0, flameSeconds: 0,
    seconds: 74.2, rotationTravel: 40, descriptors: ['evenly-golden'], label: 'Evenly golden',
  },
  assembly: {
    misalignment: 0.004, maxMisalignment: 0.006, lean: 0.02, squish: 0.4,
    crumbs: 0.3, smear: 0.2, seconds: 20, tidiness: 0.8, label: 'Neatly stacked',
  },
  machine: {
    serial: deriveMachineIdentity('camp-smore', 'pine_hollow').serial,
    program: 'standard', durationSeconds: 50, peakFrost: 0.7,
    minChamberTempC: -28, quirkIds: [], firmness: PROGRAMS.standard.firmness,
  },
  environmentId: 'pine_hollow',
  campsiteSeed: 'camp-smore',
  createdAt: Date.UTC(2026, 0, 1),
  index: 1,
});

function eaten(...sides: number[]): BiteState {
  const bite = createBiteState();
  const rng = new Rng('bites');
  for (const side of sides) takeBite(bite, SMORE, side, rng);
  return bite;
}

const STATES: [string, BiteState | null][] = [
  ['whole', null],
  ...Array.from({ length: BITE_POSITIONS }, (_, side): [string, BiteState] => [`bitten once, on side ${side}`, eaten(side)]),
  ['bitten twice in one place', eaten(0, 0)],
  ['bitten all along one side', eaten(7, 0, 1)],
  ['bitten from both sides', eaten(0, 4)],
  ['bitten round three sides', eaten(0, 0, 1, 7, 2, 6)],
  ['down to what is in the fingers', eaten(0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 4)],
];

type Corner = [x: number, y: number, z: number];

/** Every triangle of a layer, and the way it says it faces. */
function triangles({ geometry }: SandwichLayerMesh): { corners: [Corner, Corner, Corner]; normal: Corner }[] {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const at = (of: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): Corner => [of.getX(i), of.getY(i), of.getZ(i)];
  return Array.from({ length: position.count / 3 }, (_, t) => ({
    corners: [at(position, t * 3), at(position, t * 3 + 1), at(position, t * 3 + 2)],
    normal: at(normal, t * 3),
  }));
}

const cross = ([ax, ay, az]: Corner, [bx, by, bz]: Corner): Corner => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const dot = ([ax, ay, az]: Corner, [bx, by, bz]: Corner): number => ax * bx + ay * by + az * bz;
const less = ([ax, ay, az]: Corner, [bx, by, bz]: Corner): Corner => [ax - bx, ay - by, az - bz];

/** What it encloses. Less than nothing, if it is inside out. */
const volume = (layer: SandwichLayerMesh): number =>
  triangles(layer).reduce((sum, { corners: [a, b, c] }) => sum + dot(a, cross(b, c)) / 6, 0);

/** Whether a place on the table is under what is left of a layer. */
function over(layer: SandwichLayerMesh, x: number, z: number): boolean {
  return triangles(layer).some(({ corners: [a, b, c], normal }) => {
    if (normal[1] < 0.5) return false;
    const side = (p: Corner, q: Corner): number => (q[0] - p[0]) * (z - layer.offsetZ - p[2]) - (q[2] - p[2]) * (x - layer.offsetX - p[0]);
    const [u, v, w] = [side(a, b), side(b, c), side(c, a)];
    return (u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0);
  });
}

/** How far out from the middle of the stack a layer still goes, in this direction. */
function reaches(layer: SandwichLayerMesh, angle: number): number {
  for (let r = SMORE_HALF * 1.6; r > 0; r -= 0.0002) {
    if (over(layer, Math.cos(angle) * r, Math.sin(angle) * r)) return r;
  }
  return 0;
}

describe('the finished s’more', () => {
  it.each(STATES)('is a solid with its outside on the outside, %s', (_, bite) => {
    for (const layer of buildSandwichGeometry(SMORE, bite)) {
      const edges = new Map<string, number>();
      const name = (p: Corner): string => p.map((v) => Math.round(v * 1e7)).join();
      let flat = 0;
      for (const { corners: [a, b, c], normal } of triangles(layer)) {
        const faces = cross(less(b, a), less(c, a));
        if (Math.hypot(...faces) > 1e-12) expect(dot(faces, normal), `a face of the ${layer.kind}`).toBeGreaterThan(0);
        if (normal[1] > 0.5) flat += Math.hypot(...faces) / 2;
        for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
          const [from, to] = [name(p), name(q)];
          if (from === to) continue;
          // There and back again: a face on either side of every edge.
          edges.set(`${from} ${to}`, (edges.get(`${from} ${to}`) ?? 0) + 1);
          edges.set(`${to} ${from}`, (edges.get(`${to} ${from}`) ?? 0) - 1);
        }
      }
      expect([...edges.values()].filter((left) => left !== 0), `edges of the ${layer.kind} with nothing on one side`).toEqual([]);
      expect(volume(layer)).toBeGreaterThan(0);
      expect(volume(layer) / (flat * layer.thickness), `the ${layer.kind}`).toBeCloseTo(1, 4);
    }
  });

  it('has a bite taken out of it, and is not only narrower', () => {
    const whole = buildSandwichGeometry(SMORE, null);
    for (let side = 0; side < BITE_POSITIONS; side++) {
      const angle = (side / BITE_POSITIONS) * Math.PI * 2;
      buildSandwichGeometry(SMORE, eaten(side)).forEach((layer, i) => {
        const left = (turn: number): number => reaches(layer, angle + turn) / reaches(whole[i]!, angle + turn);
        expect(left(0), `the ${layer.kind}, where it was bitten`).toBeLessThan(0.65);
        // The edge of it still stands to either side, so what is between is a hollow.
        for (const way of [1, -1]) {
          const beside = Math.max(...[0.5, 0.6, 0.7, 0.8, 0.9].map((turn) => left(way * turn)));
          expect(beside, `the ${layer.kind}, beside side ${side}`).toBeGreaterThan(0.94);
        }
      });
    }
  });

  it('is bitten in the same place through all five layers of it', () => {
    for (const side of [0, 1, 3, 6]) {
      const angle = (side / BITE_POSITIONS) * Math.PI * 2;
      const deep = buildSandwichGeometry(SMORE, eaten(side)).map((layer) => reaches(layer, angle));
      expect(Math.max(...deep) - Math.min(...deep), `side ${side}`).toBeLessThan(0.0025);
    }
  });

  it('gets smaller with every bite, and there is something in the fingers until it is finished', () => {
    const bite = createBiteState();
    const rng = new Rng('all of it');
    const size = (): number => buildSandwichGeometry(SMORE, bite).reduce((sum, layer) => sum + volume(layer), 0);
    let was = size();
    for (let n = 0; n < 60 && !bite.finished; n++) {
      takeBite(bite, SMORE, (n * 3) % BITE_POSITIONS, rng);
      const now = size();
      expect(now, `after ${n + 1}`).toBeLessThan(was);
      for (const layer of buildSandwichGeometry(SMORE, bite)) expect(over(layer, 0, 0), `the ${layer.kind} after ${n + 1}`).toBe(true);
      was = now;
    }
    expect(bite.finished).toBe(true);
  });

  it('is bitten on the side that is touched', () => {
    const facing = 0.7;
    const player = { ...createPlayer({ x: 0, y: 0, z: 0 }), facing } as ReturnType<typeof createPlayer>;
    const eye = new THREE.Vector3(...holdPointFor(player, undefined, { reach: 0, below: 0, aside: 0 }));
    // As `World` holds it, and `Sandwich` stacks it.
    const held = new THREE.Group();
    held.position.set(...holdPointFor(player, undefined, { reach: 0.3, below: 0.112, aside: asideFor(68, 16 / 9) }));
    held.rotation.y = -facing + Math.PI / 2;
    const quarter = new THREE.Group();
    quarter.rotation.y = Math.PI / 2;
    const stack = new THREE.Group();
    stack.rotation.y = -HELD_TURN;
    held.add(quarter.add(stack));
    for (const { geometry, offsetX, offsetZ, y } of buildSandwichGeometry(SMORE, null)) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
      mesh.position.set(offsetX, y, offsetZ);
      stack.add(mesh);
    }
    held.updateMatrixWorld(true);
    const middle = stack.localToWorld(new THREE.Vector3(0, 0.022, 0));
    const [hit] = new THREE.Raycaster(eye, middle.clone().sub(eye).normalize()).intersectObject(stack);
    expect(hit!.point.distanceTo(eye), 'the near side of it').toBeLessThan(middle.distanceTo(eye));
    const local = stack.worldToLocal(hit!.point.clone());
    expect([7, 0, 1]).toContain(sideAt(local.x, local.z));
    expect(Array.from({ length: BITE_POSITIONS }, (_, side) => {
      const angle = (side / BITE_POSITIONS) * Math.PI * 2;
      return sideAt(Math.cos(angle) * 0.02, Math.sin(angle) * 0.02);
    })).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('wears its frost over what is left of it and nothing else', () => {
    const layers = buildSandwichGeometry(SMORE, eaten(0, 0));
    const frost = sandwichShell(layers, 0.0007);
    const count = layers.reduce((sum, { geometry }) => sum + geometry.getAttribute('position').count, 0);
    expect(frost.getAttribute('position').count).toBe(count);
    frost.computeBoundingBox();
    const top = layers.reduce((sum, { thickness }) => sum + thickness, 0);
    expect(frost.boundingBox!.max.y).toBeCloseTo(top + 0.0007, 5);
    expect(frost.boundingBox!.min.y).toBeCloseTo(-0.0007, 5);
  });
});
