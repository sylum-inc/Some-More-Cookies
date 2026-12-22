/**
 * Rain falls round whoever is looking, and they can walk through it.
 */
import { describe, expect, it } from 'vitest';
import { BOX_M, COLUMN_M, GALE_M, HANDFUL, LEAVES_TOP_M, leavesBlow, rainFalls, snowFalls, type Eye } from '../src/scene/falling.js';

const STEADY = { fall: 12, drift: 1.4, length: 0.5, lean: 0.4 };
const camp = (stride: number): Float32Array =>
  Float32Array.from({ length: 300 * stride }, (_, i) =>
    i % 3 === 1 ? ((i * 0.37) % 1) * COLUMN_M : (((i * 0.731) % 1) - 0.5) * BOX_M,
  );
const at = (positions: Float32Array, stride: number, axis: number): number[] =>
  Array.from({ length: positions.length / stride }, (_, i) => positions[i * stride + axis]!);

describe.each([
  ['rain', 6, (p: Float32Array, eye: Eye, dt: number) => rainFalls(p, eye, dt, STEADY)],
  ['snow', 3, (p: Float32Array, eye: Eye, dt: number) => snowFalls(p, eye, dt, 0.3, 10)],
] as const)('%s', (_name, stride, fall) => {
  it('is all round somebody at the far edge of the clearing', () => {
    const drops = camp(stride);
    const eye = { x: 26, y: 1.6, z: 19 };
    for (let i = 0; i < 20; i++) fall(drops, eye, 1 / 60);
    for (const [axis, middle] of [[0, eye.x], [2, eye.z]] as const) {
      const across = at(drops, stride, axis).map((v) => v - middle);
      expect(Math.max(...across.map(Math.abs))).toBeLessThanOrEqual(BOX_M / 2 + 0.01);
      // On every side of them, and not in a heap on one.
      for (const quarter of [-0.5, -0.25, 0, 0.25]) {
        const here = across.filter((v) => v >= quarter * BOX_M && v < (quarter + 0.25) * BOX_M);
        expect(here.length / across.length, `quarter ${quarter}`).toBeGreaterThan(0.12);
      }
    }
  });

  it('stays where it is in the world when they take a step', () => {
    const [still, walked] = [camp(stride), camp(stride)];
    const eye = { x: 0, y: 1.6, z: 0 };
    fall(still, eye, 0.001);
    fall(walked, { ...eye, x: 0.5 }, 0.001);
    const [a, b] = [at(still, stride, 0), at(walked, stride, 0)];
    const kept = a.filter((x, i) => Math.abs(x - b[i]!) < 0.01);
    expect(kept.length / a.length).toBeGreaterThan(0.95);
  });
});

describe('a streak', () => {
  const eye = { x: 0, y: 1.6, z: 0 };

  it('lies along the way it is going', () => {
    // Every one of them leaned the other way, so that the rain blew one way and fell the other.
    const drops = camp(6);
    rainFalls(drops, eye, 1 / 60, STEADY);
    const before = Float32Array.from(drops);
    rainFalls(drops, eye, 1 / 60, STEADY);
    let checked = 0;
    for (let i = 0; i < drops.length; i += 6) {
      const went = [drops[i]! - before[i]!, drops[i + 1]! - before[i + 1]!];
      if (went[1]! > 0 || Math.abs(went[0]!) > 1) continue; // Come round again.
      const drawn = [drops[i + 3]! - drops[i]!, drops[i + 4]! - drops[i + 1]!];
      const along = (went[0]! * drawn[0]! + went[1]! * drawn[1]!) / Math.hypot(went[0]!, went[1]!) / Math.hypot(drawn[0]!, drawn[1]!);
      expect(along).toBeGreaterThan(0.9);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(200);
  });
});

describe('a leaf in a gale', () => {
  const eye = { x: 4, y: 1.6, z: -3 };
  const HOW = { speed: 5, bearing: 0.7, seconds: 0, over: (_x: number, _z: number): boolean => true };
  const some = (): [Float32Array, Float32Array] => [
    Float32Array.from({ length: 40 * 2 }, (_, i) => (((i * 0.7548) % 1) - 0.5) * GALE_M),
    new Float32Array(40 * HANDFUL * 4),
  ];
  const blow = ([flurries, leaves]: [Float32Array, Float32Array], how: Partial<typeof HOW>, steps: number): void => {
    for (let i = 0; i < steps; i += 1) leavesBlow(flurries, leaves, eye, 1 / 60, { ...HOW, ...how, seconds: i / 60 });
  };

  it('goes the way the wind is going', () => {
    const all = some();
    const before = Float32Array.from(all[0]);
    blow(all, {}, 30);
    const went: number[] = [];
    for (let i = 0; i < before.length; i += 2) {
      const [x, z] = [all[0][i]! - before[i]!, all[0][i + 1]! - before[i + 1]!];
      if (Math.hypot(x, z) < 5) went.push(x * Math.cos(0.7) + z * Math.sin(0.7));
    }
    expect(went.length).toBeGreaterThan(20);
    expect(Math.min(...went)).toBeGreaterThan(0);
  });

  it('is about knee height, and never over the trees', () => {
    const all = some();
    for (const steps of [1, 200, 600]) {
      blow(all, {}, steps);
      const up = at(all[1], 4, 1);
      expect(Math.max(...up)).toBeLessThanOrEqual(LEAVES_TOP_M);
      expect(Math.min(...up)).toBeGreaterThan(-0.2);
      // Two in five along the ground.
      expect(up.filter((y) => y < 0.2).length / up.length).toBeGreaterThan(0.3);
    }
  });

  it('goes by in a handful', () => {
    const all = some();
    blow(all, {}, 120);
    for (let f = 0; f < 40; f += 1) {
      for (let k = 0; k < HANDFUL; k += 1) {
        const i = (f * HANDFUL + k) * 4;
        expect(Math.hypot(all[1][i]! - all[0][f * 2]!, all[1][i + 2]! - all[0][f * 2 + 1]!)).toBeLessThan(2.4);
      }
    }
  });

  it('is over the land, and there are none out on the water', () => {
    const all = some();
    blow(all, { over: (x) => x < 3 }, 60);
    let water = 0;
    for (let i = 0; i < all[1].length; i += 4) {
      if (all[1][i]! < 3) continue;
      water += 1;
      expect(all[1][i + 3]).toBe(0);
    }
    expect(water).toBeGreaterThan(40);
  });

  it('is no bigger to look at beside them than it is across the fire', () => {
    const all = some();
    blow(all, {}, 200);
    for (let i = 0; i < all[1].length; i += 4) {
      const off = Math.hypot(all[1][i]! - eye.x, all[1][i + 1]! - eye.y, all[1][i + 2]! - eye.z);
      // A fifth of a metre from end to end at its full size.
      if (all[1][i + 3]! > 0) expect((all[1][i + 3]! * 0.2) / off, `${off.toFixed(2)} m off`).toBeLessThan(0.1);
    }
  });

  it('is not drawn in front of anybody’s nose', () => {
    const all = some();
    blow(all, {}, 300);
    let near = 0;
    for (let i = 0; i < all[1].length; i += 4) {
      const off = Math.hypot(all[1][i]! - eye.x, all[1][i + 1]! - eye.y, all[1][i + 2]! - eye.z);
      if (off < 0.9) near += 1;
      expect(all[1][i + 3]! > 0, `${off.toFixed(2)} m off`).toBe(off >= 0.9);
    }
    expect(near).toBeGreaterThan(0);
  });
});
