import { describe, expect, it } from 'vitest';

import { FRAMES, logotype, logotypeFrame } from '../src/ui/pixel/logotype.js';

describe('the name of the game', () => {
  it('fits a telephone on two lines and a desk on one', () => {
    const [across, down] = [logotype(false), logotype(true)];
    expect(across.width).toBeGreaterThan(across.height * 5);
    expect(down.width).toBeLessThan(across.width / 2);
    expect(down.height).toBeGreaterThan(across.height * 1.6);
  });

  it('has chocolate all the way round every letter', () => {
    for (const stacked of [false, true]) {
      const { width, height, kind } = logotype(stacked);
      for (let i = 0; i < kind.length; i += 1) {
        if (kind[i] !== 1) continue;
        const [x, y] = [i % width, Math.floor(i / width)];
        expect(x > 0 && y > 0 && x < width - 1 && y < height - 1).toBe(true);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          expect(kind[(y + dy) * width + x + dx]).toBeGreaterThan(0);
          expect(kind[(y + dy) * width + x + dx]).toBeLessThan(3);
        }
      }
    }
  });

  it('is whiter at the top than it is at the bottom, on both lines', () => {
    const logo = logotype(true);
    const picture = logotypeFrame(logo, 0);
    const light = (from: number, to: number): number => {
      const seen: number[] = [];
      for (let i = from * logo.width; i < (to + 1) * logo.width; i += 1) {
        if (logo.kind[i] === 1) seen.push(picture[i * 4]! + picture[i * 4 + 1]! + picture[i * 4 + 2]!);
      }
      return seen.reduce((a, b) => a + b, 0) / seen.length;
    };
    expect(light(2, 7)).toBeGreaterThan(light(12, 17) + 150);
    expect(light(23, 28)).toBeGreaterThan(light(33, 38) + 150);
  });

  it('smoulders along the bottom, goes round without a seam, and a light goes across it', () => {
    const logo = logotype(false);
    const frames = Array.from({ length: FRAMES + 1 }, (_, f) => logotypeFrame(logo, f));
    const differs = (a: number, b: number): number => {
      let n = 0;
      for (let i = 0; i < logo.kind.length; i += 1) if (frames[a]![i * 4 + 1] !== frames[b]![i * 4 + 1]) n += 1;
      return n;
    };
    for (let f = 1; f < 34; f += 1) expect(differs(f, f + 1), `flicker ${f}`).toBeGreaterThan(8);
    // Nothing above the edge moves until the light does.
    expect(differs(0, 20)).toBeLessThan(90);
    expect(Math.max(...Array.from({ length: 12 }, (_, i) => differs(0, FRAMES - 12 + i)))).toBeGreaterThan(100);
    // The one that would come after the last is the first, but for that light.
    const edge = (f: number): number[] => [...logo.kind].flatMap((k, i) => (k === 1 && logo.kind[i + logo.width] !== 1 ? [frames[f]![i * 4 + 1]!] : []));
    expect(edge(FRAMES).filter((g, i) => g !== edge(0)[i]).length).toBeLessThan(6);
  });
});
