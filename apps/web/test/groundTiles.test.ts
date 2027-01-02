import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { smoothstep } from '@somemore/sim';
import { GROUND_TILE_MEAN, TRODDEN_LIFT, paintGround, type PaintedGround } from '../src/render/groundTiles.js';
import { GLINTS } from '../src/render/ps1.js';

const linear = (byte: number): number => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const light = ({ data }: PaintedGround, texel: number): number =>
  0.2126 * linear(data[texel * 4]!) + 0.7152 * linear(data[texel * 4 + 1]!) + 0.0722 * linear(data[texel * 4 + 2]!);
const lights = (tile: PaintedGround): number[] => Array.from({ length: tile.size ** 2 }, (_, i) => light(tile, i));
const mean = (all: readonly number[]): number => all.reduce((sum, one) => sum + one, 0) / all.length;

const FLOORS = [...new Set(ENVIRONMENTS.map((environment) => environment.scene.ground))];
const EVERY = [...FLOORS, 'trodden', 'blown'] as const;

describe('what lies on the ground', () => {
  it('is what each campsite says it is, and no two of them are the same', () => {
    expect(FLOORS, 'a campsite shares its ground, and nothing here would show it').toHaveLength(ENVIRONMENTS.length);
    // Compared by how rough they are and which way they run, and not only by
    // what colour, because the colour is taken out again.
    const looks = FLOORS.map((kind) => {
      const tile = paintGround(kind, 9);
      const all = lights(tile);
      const step = (dx: number, dy: number): number =>
        mean(all.map((one, i) => {
          const [x, y] = [i % tile.size, Math.floor(i / tile.size)];
          return Math.abs(one - all[((y + dy) % tile.size) * tile.size + ((x + dx) % tile.size)]!);
        })) / GROUND_TILE_MEAN;
      return [step(1, 0), step(0, 1), step(4, 0), step(0, 4)];
    });
    for (const [i, one] of looks.entries()) {
      for (const [j, other] of looks.entries()) {
        if (j <= i) continue;
        const apart = Math.hypot(...one.map((n, k) => n - other[k]!));
        expect(apart, `${FLOORS[i]} and ${FLOORS[j]}`).toBeGreaterThan(0.02);
      }
    }
  });

  it('has some of it that stands up and shines in the wet, and more that does not', () => {
    const shining = (kind: (typeof EVERY)[number], wanted: number): number =>
      mean(lights(paintGround(kind, 9)).map((one) => smoothstep(GLINTS.from, GLINTS.full, one / wanted)));
    const shares = FLOORS.map((kind) => ({ kind, share: shining(kind, GROUND_TILE_MEAN) }));
    expect(shares.filter(({ share }) => share < 0.15 || share > 0.45)).toEqual([]);
    // And from a way off there is as much of it as there is of them, one with another.
    expect(Math.abs(mean(shares.map(({ share }) => share)) - GLINTS.farOff)).toBeLessThan(0.04);
    const trodden = shining('trodden', GROUND_TILE_MEAN * TRODDEN_LIFT);
    expect(trodden).toBeGreaterThan(0.08);
    expect(trodden).toBeLessThan(0.45);
  });

  it.each(EVERY)('%s carries its grain and leaves the light alone', (kind) => {
    const wanted = GROUND_TILE_MEAN * (kind === 'trodden' ? TRODDEN_LIFT : 1);
    for (const seed of [1, 77, 4242]) {
      const tile = paintGround(kind, seed);
      const all = lights(tile);
      const middle = mean(all);
      expect(middle / wanted).toBeCloseTo(1, 1);
      const spread = Math.sqrt(mean(all.map((one) => (one - middle) ** 2))) / middle;
      expect(spread, 'it is one flat colour').toBeGreaterThan(0.15);
      // Taking its own colour out of it leaves grey.
      const left = [0, 1, 2].map((k) => tile.undone[k]! * mean(Array.from({ length: tile.size ** 2 }, (_, i) => linear(tile.data[i * 4 + k]!))));
      for (const channel of left) expect(channel / mean(all)).toBeCloseTo(1, 2);
    }
  });

  it.each(EVERY)('%s has no confetti on it, and no line where it meets itself', (kind) => {
    for (const seed of [1, 77, 4242]) {
      const tile = paintGround(kind, seed);
      const { size } = tile;
      const all = lights(tile);
      const at = (x: number, y: number): number => all[((y + size) % size) * size + ((x + size) % size)]!;
      let alone = 0;
      let [seam, inside] = [0, 0];
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const around = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1), at(x - 1, y - 1), at(x + 1, y + 1), at(x - 1, y + 1), at(x + 1, y - 1)];
          // Half as bright again as the brightest thing it touches is a dot.
          if (at(x, y) > 1.5 * Math.max(...around) && at(x, y) > 1.6 * mean(all)) alone += 1;
          const step = Math.abs(at(x, y) - at(x + 1, y)) + Math.abs(at(x, y) - at(x, y + 1));
          if (x === size - 1 || y === size - 1) seam += step / (2 * size);
          else inside += step / (size - 1) ** 2;
        }
      }
      // Two in a hundred of the litter this replaced.
      expect(alone / size ** 2, 'one texel in how many is a dot').toBeLessThan(0.004);
      expect(seam / inside, 'its edge can be seen').toBeLessThan(1.5);
    }
  });

  it('is the same ground every time somebody comes back', () => {
    expect(paintGround('red-dust', 77).data).toEqual(paintGround('red-dust', 77).data);
    expect(paintGround('red-dust', 77).data).not.toEqual(paintGround('red-dust', 78).data);
  });
});
