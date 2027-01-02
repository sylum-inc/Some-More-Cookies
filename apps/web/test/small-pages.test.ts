/**
 * What gives way on a page that is small for the letters that are on it.
 *
 * Where everything ends up is measured in a browser: see "the largest letters" in
 * `e2e/mobile.spec.ts`. This is when it is done.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCramped, isLow, roomFor } from '../src/ui/styles.js';

const LARGEST = 1.8;
const on = (innerWidth: number, innerHeight: number): void => {
  vi.stubGlobal('innerWidth', innerWidth);
  vi.stubGlobal('innerHeight', innerHeight);
};
type Size = readonly [number, number];
const SMALLEST: Size = [320, 568];
const PHONES: readonly Size[] = [[375, 667], [390, 844], [412, 915]];
const OTHERS: readonly Size[] = [[768, 1024], [1024, 768], [1280, 720], [1920, 1080]];
/** Held upright, and sideways. */
const bothWays = ([width, height]: Size): readonly Size[] => [[width, height], [height, width]];

afterEach(() => vi.unstubAllGlobals());

describe('the room round a thing', () => {
  it('grows with the letters where there is page for it, and is taken by them where there is not', () => {
    for (const size of OTHERS) {
      on(...size);
      expect(roomFor(LARGEST), size.join('x')).toBe(LARGEST);
    }
    for (const size of PHONES.flatMap(bothWays)) {
      on(...size);
      expect(roomFor(LARGEST), size.join('x')).toBeLessThan(1.1);
    }
  });

  it('is what it was drawn with at the size the letters were drawn at, on all but the smallest there are', () => {
    for (const size of [...PHONES.slice(1), ...OTHERS]) {
      on(...size);
      expect(roomFor(1), size.join('x')).toBeGreaterThan(0.95);
      expect(roomFor(1), size.join('x')).toBeLessThanOrEqual(1);
    }
    // And never so little there that a button is too small for a finger.
    on(200, 300);
    expect(roomFor(1)).toBe(0.75);
  });

  it('is never more than is asked for', () => {
    for (const size of [...PHONES, ...OTHERS]) {
      on(...size);
      expect(roomFor(0.85), size.join('x')).toBeLessThanOrEqual(0.85);
    }
  });
});

describe('a page that is small for its letters', () => {
  it('is a small telephone with large letters, and no page at all with the ones it came with', () => {
    for (const size of bothWays(SMALLEST)) {
      on(...size);
      expect(isCramped(LARGEST), size.join('x')).toBe(true);
    }
    for (const names of [false, true]) for (const size of [SMALLEST, ...PHONES, ...OTHERS].flatMap(bothWays)) {
      on(...size);
      expect(isCramped(1, names), size.join('x')).toBe(false);
    }
    for (const size of OTHERS) {
      on(...size);
      expect(isCramped(LARGEST, true), size.join('x')).toBe(false);
    }
  });

  it('is one a little sooner with the names on the buttons', () => {
    on(390, 844);
    expect([isCramped(LARGEST), isCramped(LARGEST, true)]).toEqual([false, true]);
  });

  it('is a low one on any telephone held sideways, and on none held upright but the smallest', () => {
    for (const [width, height] of PHONES) {
      on(height, width);
      expect(isLow(), `${height}x${width}`).toBe(true);
      on(width, height);
      expect(isLow(), `${width}x${height}`).toBe(false);
    }
    on(...SMALLEST);
    expect(isLow()).toBe(true);
  });
});
