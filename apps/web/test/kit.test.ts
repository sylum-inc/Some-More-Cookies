/** What is carried: the torch, the rod, and what comes up on the end of the line. */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAST_SECONDS, cast, createFishing, createWater, drainFishingEvents, residentsOf, Rng, stepFishing, takeRod, type WaterKind } from '@somemore/sim';
import {
  FISH_LOOKS,
  ROD_BUTT_M,
  ROD_TIP_M,
  bendRod,
  bentTo,
  createFishGeometry,
  createRodGeometry,
  createTorchGeometry,
  createWeedGeometry,
} from '../src/render/kit.js';
import { createRingsGeometry } from '../src/render/rings.js';
import { castSwing } from '../src/scene/Rod.js';

const spec = (kind: WaterKind) =>
  ({ kind, label: 'x', widthM: 200, flow: 'lapping', clarity: 0.7, fishable: true, skippable: true, note: '' }) as const;
const EVERY_WATER: readonly WaterKind[] = ['creek', 'river', 'lake', 'tarn', 'sea', 'blackwater', 'hot-spring', 'ephemeral-sheet'];

describe('what comes up on the line', () => {
  it('has something to look at for everything that can be landed', () => {
    const landed = EVERY_WATER.flatMap((kind) => residentsOf(spec(kind))).filter((fish) => !fish.unseen);
    expect(landed.length).toBeGreaterThan(8);
    // Kelp is the one thing in the catalogue that is not a fish.
    expect(landed.map(({ label }) => label).filter((label) => !(label in FISH_LOOKS) && !label.includes('kelp'))).toEqual([]);
  });

  it.each(Object.entries(FISH_LOOKS))('hangs %s by the mouth, at its own length', (_, look) => {
    const box = new THREE.Box3().setFromBufferAttribute(createFishGeometry(look).getAttribute('position') as THREE.BufferAttribute);
    expect(box.max.y).toBeLessThan(0.02);
    expect(-box.min.y).toBeGreaterThan(look.longM * 0.95);
    expect(-box.min.y).toBeLessThan(look.longM * 1.35);
  });

  it('is lit, and is on the sheet', () => {
    for (const made of [createWeedGeometry(), createRodGeometry(), createTorchGeometry(), createFishGeometry(FISH_LOOKS['a perch']!)]) {
      const uv = made.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
        expect(uv.getX(i)).toBeLessThanOrEqual(1);
        expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
        expect(uv.getY(i)).toBeLessThanOrEqual(1);
      }
      expect(made.getAttribute('color')).toBeDefined();
      expect(made.getAttribute('normal')).toBeDefined();
    }
  });
});

describe('the rod', () => {
  it('bends at the tip and not at the hand, and is as long as it was', () => {
    const by = [0.3, -0.4] as const;
    expect(bentTo([0, 0, 0], by)).toEqual([0, 0, 0]);
    expect(bentTo([0, 0, -ROD_BUTT_M], by)).toEqual([0, 0, -ROD_BUTT_M]);
    const tip = bentTo([0, 0, ROD_TIP_M], by);
    expect(tip[0]).toBeCloseTo(0.3, 5);
    expect(tip[1]).toBeCloseTo(-0.4, 5);
    let long = 0;
    let was = new THREE.Vector3();
    for (let i = 1; i <= 40; i++) {
      const at = new THREE.Vector3(...bentTo([0, 0, (ROD_TIP_M * i) / 40], by));
      long += at.distanceTo(was);
      was = at;
    }
    expect(long).toBeGreaterThan(ROD_TIP_M * 0.97);
    expect(long).toBeLessThan(ROD_TIP_M * 1.03);
  });

  it('is straight again when it is let go of', () => {
    const rod = createRodGeometry();
    const straight = Float32Array.from(rod.getAttribute('position').array);
    bendRod(rod, straight, [0.5, -0.2]);
    expect(Array.from(rod.getAttribute('position').array)).not.toEqual(Array.from(straight));
    bendRod(rod, straight, [0, 0]);
    const back = rod.getAttribute('position').array;
    expect(straight.every((at, i) => Math.abs(at - back[i]!) < 1e-6)).toBe(true);
  });

  it('goes back over the shoulder before it comes forward', () => {
    expect(castSwing(0)).toBeCloseTo(0);
    expect(castSwing(0.42)).toBeCloseTo(-1);
    expect(castSwing(0.7)).toBeCloseTo(1);
    expect(castSwing(1)).toBeCloseTo(1);
  });
});

describe('a cast', () => {
  it('makes its ring when the float lands, not when it is thrown', () => {
    const water = createWater(spec('lake'), { campsiteSeed: 5150 });
    const fishing = createFishing();
    takeRod(fishing);
    const { bearing, distanceM } = water.shore;
    const from = { x: Math.cos(bearing) * (distanceM - 1), z: Math.sin(bearing) * (distanceM - 1) };
    expect(cast(fishing, water, 0.6, bearing, from)).toBe(true);
    const calm = { window: 'dusk', calm: 1, precipitation: 0, disturbance: 0 } as const;
    const rng = new Rng(4);
    const step = 1 / 60;
    let flew = 0;
    while (fishing.phase === 'casting' && flew < 3) {
      expect(water.ripples).toHaveLength(0);
      expect(drainFishingEvents(fishing).some(({ kind }) => kind === 'cast')).toBe(false);
      stepFishing(fishing, step, water, calm, rng);
      flew += step;
    }
    expect(flew).toBeCloseTo(CAST_SECONDS, 1);
    expect(water.ripples).toHaveLength(1);
    expect(drainFishingEvents(fishing).map(({ kind }) => kind)).toEqual(['cast']);
  });
});

describe('a ring on the water', () => {
  it('fades to nothing at both edges of each crest', () => {
    const rings = createRingsGeometry();
    const color = rings.getAttribute('color');
    const inside = rings.getAttribute('aIn');
    const lit = new Set<number>();
    for (let i = 0; i < color.count; i++) if (color.getX(i) > 0) lit.add(Number(inside.getX(i).toFixed(3)));
    expect([...lit]).toEqual([0, 0.26, 0.5]);
  });
});
