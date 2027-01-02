import { describe, expect, it } from 'vitest';
import { closeEyes, createBlink, holdsStill, standsOnTheWay, stepBlink, type Blink } from '../src/scene/blink.js';

/** Every picture of one, from the press to when their eyes are open again. */
function pictures(blink: Blink, dt: number): { shut: number; put: boolean; held: boolean }[] {
  const seen: { shut: number; put: boolean; held: boolean }[] = [];
  for (let i = 0; i < 400 && blink.doing !== 'open'; i += 1) {
    const put = stepBlink(blink, dt);
    seen.push({ shut: blink.shut, put, held: holdsStill(blink) });
  }
  return seen;
}

describe('a blink', () => {
  it('is nothing at all until they are sent somewhere', () => {
    const blink = createBlink();
    for (let i = 0; i < 60; i += 1) expect(stepBlink(blink, 1 / 60)).toBe(false);
    expect(blink).toEqual(createBlink());
    expect(holdsStill(blink)).toBe(false);
  });

  for (const [on, dt] of [['a quick machine', 1 / 144], ['most of them', 1 / 60], ['a slow one', 1 / 11], ['one that has stalled', 1.4]] as const) {
    it(`puts them there once, with nothing to be seen before or after it: on ${on}`, () => {
      const blink = createBlink();
      closeEyes(blink);
      const seen = pictures(blink, dt);
      const when = seen.findIndex(({ put }) => put);
      expect(seen.filter(({ put }) => put)).toHaveLength(1);
      // The picture they are moved in is black, and so was the one before.
      expect(seen[when]!.shut).toBe(1);
      expect(seen[when - 1]!.shut).toBe(1);
      // Up to then nothing about where they are has changed, and from then on it is their own.
      expect(seen.slice(0, when).every(({ held }) => held)).toBe(true);
      expect(seen.slice(when).some(({ held }) => held)).toBe(false);
      expect(seen.at(-1)!.shut).toBe(0);
    });
  }

  it('is over in less than half a second', () => {
    const blink = createBlink();
    closeEyes(blink);
    expect(pictures(blink, 1 / 60).length / 60).toBeLessThan(0.5);
  });

  it('closes again from where it had got to, for somebody who is off again already', () => {
    const blink = createBlink();
    closeEyes(blink);
    while (!stepBlink(blink, 1 / 60));
    for (let i = 0; i < 6; i += 1) stepBlink(blink, 1 / 60);
    const half = blink.shut;
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.8);
    closeEyes(blink);
    stepBlink(blink, 1 / 60);
    expect(blink.shut).toBeGreaterThan(half);
    expect(pictures(blink, 1 / 60).filter(({ put }) => put)).toHaveLength(1);
  });

  it('is not begun again while it is closing', () => {
    const [once, twice] = [createBlink(), createBlink()];
    closeEyes(once);
    closeEyes(twice);
    for (let i = 0; i < 5; i += 1) {
      stepBlink(once, 1 / 60);
      stepBlink(twice, 1 / 60);
      closeEyes(twice);
    }
    expect(twice).toEqual(once);
  });
});

describe('the way in, for somebody who is not to be moved along it', () => {
  it('is three places, each of them for as long as it takes to look, and further in each time', () => {
    const at = Array.from({ length: 101 }, (_, i) => standsOnTheWay(i / 100));
    const places = [...new Set(at)];
    expect(places).toHaveLength(3);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[0]).toBe(0);
    // Not the fireside: they have still to step into that.
    expect(places.at(-1)).toBeLessThan(0.9);
    for (const place of places.slice(1)) expect(at.filter((one) => one === place).length).toBeGreaterThan(40);
  });
});
