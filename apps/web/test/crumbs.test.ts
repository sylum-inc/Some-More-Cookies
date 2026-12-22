import { describe, expect, it } from 'vitest';

import { createCrumbs, crumbsFall, MOST_CRUMBS, shed } from '../src/scene/crumbs.js';

const MOUTH = { x: 1, y: 1.5, z: 2 };
const AHEAD = { x: 0, z: -1 };
const bitten = (crumbsThisBite: number, fracturedThisBite = false) => ({ crumbsThisBite, fracturedThisBite });

describe('what comes off a bite', () => {
  it('is more, the drier the biscuit, and has chocolate in it only if that snapped', () => {
    const [soft, baked, snapped] = [createCrumbs(), createCrumbs(), createCrumbs()];
    shed(soft, MOUTH, AHEAD, bitten(0.2));
    shed(baked, MOUTH, AHEAD, bitten(1));
    shed(snapped, MOUTH, AHEAD, bitten(0.2, true));
    expect(baked.shed).toBeGreaterThan(soft.shed * 2);
    expect([...soft.dark].some(Boolean)).toBe(false);
    expect([...snapped.dark].filter(Boolean)).toHaveLength(4);
  });

  it('starts at the mouth, goes the way they are facing, and is on the ground inside two seconds', () => {
    const crumbs = createCrumbs();
    shed(crumbs, MOUTH, AHEAD, bitten(0.8, true));
    crumbsFall(crumbs, 0.2, 1 / 60);
    for (let i = 0; i < crumbs.shed; i += 1) {
      expect(Math.hypot(crumbs.at[i * 4]! - 1, crumbs.at[i * 4 + 1]! - 1.5, crumbs.at[i * 4 + 2]! - 2)).toBeLessThan(0.06);
    }
    for (let t = 0; t < 2; t += 1 / 30) crumbsFall(crumbs, 0.2, 1 / 30);
    expect(crumbs.falling).toBe(false);
    for (let i = 0; i < crumbs.shed; i += 1) {
      expect(crumbs.at[i * 4 + 1]!).toBeCloseTo(0.2, 1);
      expect(crumbs.at[i * 4 + 2]!, 'behind them').toBeLessThan(2.02);
    }
  });

  it('is on the ground already for somebody who has asked for less motion', () => {
    const crumbs = createCrumbs();
    shed(crumbs, MOUTH, AHEAD, bitten(0.8));
    crumbsFall(crumbs, 0.2, 1 / 60, true);
    for (let i = 0; i < crumbs.shed; i += 1) expect(crumbs.at[i * 4 + 1]!).toBeLessThan(0.21);
  });

  it('is only ever so many, however many s’mores there have been', () => {
    const crumbs = createCrumbs();
    for (let n = 0; n < 30; n += 1) shed(crumbs, MOUTH, AHEAD, bitten(1, true));
    expect(crumbs.shed).toBe(MOST_CRUMBS);
  });
});
