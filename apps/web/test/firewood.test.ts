import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEstablishedFire, spotFrom, type FuelGrade } from '@somemore/sim';
import {
  BARK, createFuelGeometry, createSplitLogGeometry, createWholeLogGeometry, layWood, lieOf, overWood,
  paintCracks, paintWood, SAWN, SPLIT, TWIG, WOOD_SHEET,
} from '../src/render/firewood.js';
import type { Cell } from '../src/render/tubes.js';
import { flaws } from './raster.js';

/**
 * Two things were wrong with the wood in the fire and both of them were a sign.
 * Each piece was drawn at its heading and not at minus it, so the end the model
 * had propped up over the coals was sticking out over the stones; and the seams
 * it glowed through were painted round it and not along it.
 */

const GRADES: FuelGrade[] = ['log', 'kindling', 'tinder'];
const texel = (data: Uint8Array, x: number, y: number): [number, number, number] => {
  const at = ((WOOD_SHEET - 1 - y) * WOOD_SHEET + x) * 4;
  return [data[at]!, data[at + 1]!, data[at + 2]!];
};
const each = (cell: Cell, visit: (x: number, y: number) => void): void => {
  for (let y = cell.y; y < cell.y + cell.h; y++) for (let x = cell.x; x < cell.x + cell.w; x++) visit(x, y);
};

describe('wood in the pit lies the way the simulation says', () => {
  const ends = (log: { spot: ReturnType<typeof spotFrom>; grade: FuelGrade; mass: number }, slot = 0) => {
    const piece = new THREE.Object3D();
    layWood(piece, log, slot);
    piece.updateMatrixWorld(true);
    const half = lieOf(log).half / lieOf(log).length;
    return {
      inner: new THREE.Vector3(half, 0, 0).applyMatrix4(piece.matrixWorld),
      outer: new THREE.Vector3(-half, 0, 0).applyMatrix4(piece.matrixWorld),
    };
  };
  const out = (at: THREE.Vector3): number => Math.hypot(at.x, at.z);

  it('has the raised end over the coals, all the way round the pit', () => {
    for (let bearing = 0; bearing < Math.PI * 2; bearing += 0.7) {
      for (const grade of GRADES) {
        for (const lean of [0.45, 0.7, 1]) {
          const { inner, outer } = ends({ spot: spotFrom(0.12, bearing, lean), grade, mass: 0.6 }, 3);
          const where = `${grade} at ${bearing.toFixed(1)}, leaning ${lean}`;
          expect(inner.y, `the end that is lifted, ${where}`).toBeGreaterThan(outer.y + 0.02);
          expect(out(inner), `and which end that is, ${where}`).toBeLessThan(out(outer) - 0.05);
        }
      }
    }
  });

  it('lies across the pit when it is flat on the bed', () => {
    for (let bearing = 0; bearing < Math.PI * 2; bearing += 0.7) {
      const { inner, outer } = ends({ spot: spotFrom(0.2, bearing, 0), grade: 'log', mass: 1 });
      expect(out(inner)).toBeCloseTo(out(outer), 4);
      expect(inner.y).toBeCloseTo(outer.y, 6);
    }
  });

  it('opens on two pieces leaning on each other, across the view of whoever walks up', () => {
    const { logs } = createEstablishedFire();
    // Where everybody is put down when they arrive.
    const toPlayer = new THREE.Vector3(0.82, 0, 0.37).normalize();
    const laid = logs.map((log, slot) => ends(log, slot));
    expect(laid).toHaveLength(2);
    for (const { inner, outer } of laid) {
      const along = outer.clone().sub(inner).setY(0).normalize();
      expect(Math.abs(along.dot(toPlayer)), 'end on to the player').toBeLessThan(0.5);
    }
    expect(laid[0]!.inner.distanceTo(laid[1]!.inner), 'the raised ends meet').toBeLessThan(
      laid[0]!.outer.distanceTo(laid[1]!.outer) * 0.5,
    );
  });

  it('burns thinner sooner than it burns shorter', () => {
    const spot = spotFrom(0.12, 1, 0.5);
    const whole = lieOf({ spot, grade: 'log', mass: 1 });
    const nearlyGone = lieOf({ spot, grade: 'log', mass: 0.1 });
    expect(nearlyGone.radius / whole.radius).toBeLessThan(0.7);
    expect(nearlyGone.half / whole.half).toBeGreaterThan(nearlyGone.radius / whole.radius);
    expect(nearlyGone.radius, 'and is still there to see').toBeGreaterThan(0.02);
  });
});

describe('something held over the wood is over it', () => {
  const logs = [
    { spot: spotFrom(0.12, 0.4, 0.5), grade: 'log' as const, mass: 1 },
    { spot: spotFrom(0.16, 2.6, 0), grade: 'log' as const, mass: 0.5 },
    { spot: spotFrom(0.1, 4.4, 0.8), grade: 'kindling' as const, mass: 1 },
  ];
  const SIZE = 0.026;

  it('clears every piece, wherever it is held', () => {
    // Asked of the drawn wood itself, corner by corner and edge by edge.
    const corners: THREE.Vector3[] = [];
    logs.forEach((log, slot) => {
      const piece = new THREE.Object3D();
      layWood(piece, log, slot);
      piece.updateMatrixWorld(true);
      const position = createFuelGeometry(log.grade, slot).getAttribute('position');
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      for (let t = 0; t < position.count; t += 3) {
        for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
          a.fromBufferAttribute(position, t + i);
          b.fromBufferAttribute(position, t + j);
          for (let k = 0; k < 1; k += 0.2) corners.push(a.clone().lerp(b, k).applyMatrix4(piece.matrixWorld));
        }
      }
    });
    let lifted = 0;
    for (let x = -0.42; x <= 0.42; x += 0.03) {
      for (let z = -0.42; z <= 0.42; z += 0.03) {
        const y = overWood(logs, x, z, SIZE);
        if (y === 0) continue;
        lifted++;
        const middle = new THREE.Vector3(x, y, z);
        const nearest = Math.min(...corners.map((corner) => corner.distanceTo(middle)));
        // A split log is not a cylinder: its corner stands a little proud of one.
        expect(nearest, `held at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeGreaterThan(SIZE * 0.55);
      }
    }
    expect(lifted).toBeGreaterThan(40);
  });

  it('is left where it is when there is nothing under it', () => {
    expect(overWood([], 0.1, 0, SIZE)).toBe(0);
    expect(overWood(logs, -0.4, -0.4, SIZE)).toBe(0);
  });

  it('goes up and over smoothly, so it never jumps in the hand', () => {
    let last = overWood(logs, 0.55, 0.23, SIZE);
    for (let r = 0.55; r > 0.05; r -= 0.002) {
      const at = Math.max(0.06, overWood(logs, r * 0.92, r * 0.39, SIZE));
      expect(Math.abs(at - Math.max(0.06, last))).toBeLessThan(0.02);
      last = at;
    }
  });
});

describe('a piece of wood', () => {
  const pieces: [string, THREE.BufferGeometry][] = [
    ['a split log', createSplitLogGeometry(0.55, 0.07)],
    ['a seat', createWholeLogGeometry(1.9, 0.19)],
    ['something that came down', createWholeLogGeometry(2.6, 0.19, { broken: true, stubs: 4 })],
    ['a stick', createWholeLogGeometry(0.32, 0.024, { broken: true, sides: 4 })],
    ...GRADES.flatMap((grade) => [0, 1, 2].map((seed): [string, THREE.BufferGeometry] => [`${grade} ${seed}`, createFuelGeometry(grade, seed)])),
  ];

  it.each(pieces)('is shut, faces outwards and is cheap: %s', (_, geometry) => {
    expect(flaws(geometry)).toEqual({ inside: 0, open: 0 });
    expect(geometry.getAttribute('position').count / 3).toBeLessThan(260);
  });

  it('has bark round it, grain where it was split and rings where it was sawn', () => {
    const cells = (geometry: THREE.BufferGeometry): Map<string, THREE.Vector3[]> => {
      const uv = geometry.getAttribute('uv');
      const normal = geometry.getAttribute('normal');
      const found = new Map<string, THREE.Vector3[]>();
      for (let t = 0; t < uv.count; t += 3) {
        const x = ((uv.getX(t) + uv.getX(t + 1) + uv.getX(t + 2)) / 3) * WOOD_SHEET;
        const y = (1 - (uv.getY(t) + uv.getY(t + 1) + uv.getY(t + 2)) / 3) * WOOD_SHEET;
        const named = Object.entries({ BARK, SPLIT, SAWN, TWIG }).find(
          ([, cell]) => x >= cell.x && x <= cell.x + cell.w && y >= cell.y && y <= cell.y + cell.h,
        );
        expect(named, `a face painted from nowhere, ${x}, ${y}`).toBeDefined();
        found.set(named![0], [...(found.get(named![0]) ?? []), new THREE.Vector3().fromBufferAttribute(normal, t)]);
      }
      return found;
    };
    const split = cells(createSplitLogGeometry());
    expect([...split.keys()].sort()).toEqual(['BARK', 'SAWN', 'SPLIT']);
    // It lies along X, so it was sawn on the faces that look along X.
    for (const face of split.get('SAWN')!) expect(Math.abs(face.x)).toBeGreaterThan(0.9);
    for (const face of [...split.get('BARK')!, ...split.get('SPLIT')!]) expect(Math.abs(face.x)).toBeLessThan(0.35);
    expect([...cells(createWholeLogGeometry()).keys()].sort()).toEqual(['BARK', 'SAWN']);
  });

  it('is paler inside than out', () => {
    const wood = paintWood();
    const mean = (cell: Cell): number => {
      let sum = 0;
      each(cell, (x, y) => (sum += texel(wood, x, y).reduce((a, b) => a + b, 0) / 3));
      return sum / (cell.w * cell.h);
    };
    expect(mean(SPLIT)).toBeGreaterThan(mean(BARK) * 1.5);
    expect(mean(SAWN)).toBeGreaterThan(mean(BARK) * 1.3);
  });
});

describe('what it glows through', () => {
  const sheet = paintCracks(3);
  const hot = (x: number, y: number): boolean => texel(sheet, x, y)[0] > 150;

  it('runs along the grain, not round the log', () => {
    // The brightest seams, by how long they are each way.
    const longest = (cell: Cell, down: boolean): number => {
      let best = 0;
      for (let i = 0; i < (down ? cell.w : cell.h); i++) {
        let run = 0;
        let missed = 0;
        for (let j = 0; j < (down ? cell.h : cell.w); j++) {
          const at = (off: number): boolean => {
            const x = cell.x + (down ? i + off : j);
            const y = cell.y + (down ? j : i + off);
            return x >= cell.x && y >= cell.y && x < cell.x + cell.w && y < cell.y + cell.h && hot(x, y);
          };
          // Seams wander, so a texel either side still counts as the same one.
          if (at(0) || at(1) || at(-1)) run += 1;
          else if (++missed > 1) run = missed = 0;
          best = Math.max(best, run);
        }
      }
      return best;
    };
    for (const cell of [BARK, SPLIT]) expect(longest(cell, true)).toBeGreaterThan(longest(cell, false) * 1.5);
  });

  it('is at the end that is in the fire', () => {
    for (const cell of [BARK, SPLIT, TWIG]) {
      const third = Math.floor(cell.h / 3);
      const lit = (from: number): number => {
        let count = 0;
        each({ ...cell, y: cell.y + from, h: third }, (x, y) => (count += hot(x, y) ? 1 : 0));
        return count / (cell.w * third);
      };
      expect(lit(0), 'glowing out over the stones').toBeLessThan(0.01);
      expect(lit(cell.h - third), 'and not in the coals').toBeGreaterThan(0.05);
      expect(lit(cell.h - third), 'seams, not a wash').toBeLessThan(0.5);
    }
  });
});
