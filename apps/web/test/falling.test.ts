/**
 * Rain falls round whoever is looking, and they can walk through it.
 */
import { describe, expect, it } from 'vitest';
import { BOX_M, COLUMN_M, rainFalls, snowFalls, type Eye } from '../src/scene/falling.js';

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

  it('of blown leaf is over the land, and there are none out on the water', () => {
    const drops = camp(6);
    rainFalls(drops, eye, 1 / 60, { ...STEADY, ceiling: 2.6, over: (x) => x < 3 });
    const long = (i: number): number => Math.hypot(drops[i + 3]! - drops[i]!, drops[i + 4]! - drops[i + 1]!);
    const [land, water] = [[] as number[], [] as number[]];
    for (let i = 0; i < drops.length; i += 6) (drops[i]! < 3 ? land : water).push(long(i));
    expect(Math.min(...land)).toBeGreaterThan(0.3);
    expect(Math.max(...water)).toBe(0);
    expect(water.length).toBeGreaterThan(40);
  });
});
