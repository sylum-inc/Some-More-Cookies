import { describe, expect, it } from 'vitest';
import {
  ROCK_POOLS,
  Rng,
  SHELF,
  bedAt,
  createTidepools,
  isLowWater,
  lookInto,
  outOfFrame,
  putFingerIn,
  stepTidepools,
  type LightOn,
  type TidepoolEvent,
  type TidepoolState,
} from '../src/index.js';

const DT = 1 / 60;
const DARK: LightOn = () => 0;
const TORCH: LightOn = () => 1;
const FRONT = { x: -14, z: 3, rotation: 2.4 };

const shelf = (seed = 1, low = true): TidepoolState => createTidepools(FRONT, low, { place: new Rng(seed), night: new Rng(seed + 1000) });

function run(state: TidepoolState, seconds: number, light: LightOn = DARK, rng = new Rng(5)): TidepoolEvent[] {
  for (let t = 0; t < seconds; t += DT) stepTidepools(state, light, DT, rng);
  return state.events;
}

/** The end of a finger on this, whichever pool it is that they are kneeling over. */
function touch(state: TidepoolState, at: { x: number; z: number }): boolean {
  const pool = state.pools[state.over!]!;
  return putFingerIn(state, outOfFrame({ ...pool, rotation: state.rotation }, at.x, at.z));
}

const kinds = (events: readonly TidepoolEvent[]): string[] => events.map((event) => (event.kind === 'shut' ? `shut by a ${event.by}` : event.kind === 'crab' ? event.did : event.kind));

describe('what lives in the rock pools', () => {
  it('is three pools with somebody in all of them, and a crab in the third you come to', () => {
    for (let seed = 1; seed < 30; seed++) {
      const { pools } = shelf(seed);
      expect(pools).toHaveLength(3);
      for (const { anemones, radiusM } of pools) {
        expect(anemones.length).toBeGreaterThanOrEqual(5);
        for (const { x, z, up } of anemones) {
          const out = Math.hypot(x, z) / radiusM;
          expect(out).toBeLessThan(0.9);
          expect(up).toBeCloseTo(bedAt(out), 6);
          expect(up, 'under the water').toBeLessThan(SHELF.waterM);
        }
      }
      const far = pools.map(({ x, z }) => Math.hypot(x, z));
      expect([...far].sort((a, b) => a - b), 'nearest first').toEqual(far);
      expect(pools.map(({ crab }) => crab !== null)).toEqual([false, false, true]);
      expect(new Set(pools.map(({ hollow }) => hollow)).size).toBe(ROCK_POOLS.length);
    }
  });

  it('has settled where it is for good, and moves about from one night to another', () => {
    const night = (place: number, night: number) => createTidepools(FRONT, true, { place: new Rng(place), night: new Rng(night) }).pools;
    expect(night(1, 2)).toEqual(night(1, 2));
    expect(night(1, 2)[0]!.anemones).toEqual(night(1, 3)[0]!.anemones);
    expect(night(1, 2)[2]!.crab).not.toEqual(night(1, 3)[2]!.crab);
    expect(night(1, 2)[0]!.anemones).not.toEqual(night(4, 2)[0]!.anemones);
  });

  it('is not there with the sea over it', () => {
    const covered = shelf(1, false);
    expect(covered.pools).toEqual([]);
    lookInto(covered, 0);
    expect(covered.over).toBeNull();
    expect(putFingerIn(covered, { x: -14, z: 3 })).toBe(false);
    expect(run(covered, 1, TORCH)).toEqual([]);
    expect([0.05, 0.4, 0.8, 1].map(isLowWater)).toEqual([true, true, false, false]);
    expect(isLowWater(null), 'where nobody has said anything about a tide').toBe(true);
  });

  it('has nobody underneath an anemone, to begin with or on the way anywhere', () => {
    let under = 0;
    let looked = 0;
    for (let seed = 1; seed < 25; seed++) {
      const state = shelf(seed);
      const { anemones, crab } = state.pools[2]!;
      const rng = new Rng(seed);
      for (let i = 0; i < 60; i++) {
        run(state, 2, DARK, rng);
        looked++;
        if (anemones.some((one) => Math.hypot(one.x - crab!.x, one.z - crab!.z) < one.sizeM * 0.5)) under++;
      }
    }
    // Hemmed in by them it takes the widest way there is.
    expect(under / looked).toBeLessThan(0.02);
  });
});

describe('a light on them', () => {
  it('shuts them one after another, and leaves them shut for a bit after it has gone', () => {
    const state = shelf();
    const { anemones } = state.pools[0]!;
    run(state, 1.2, TORCH);
    expect(anemones.every(({ open }) => open === 0)).toBe(true);
    expect(state.events.every((event) => event.kind === 'shut' && event.by === 'light')).toBe(true);
    expect(state.events.filter((event) => event.kind === 'shut' && event.pool === 0)).toHaveLength(anemones.length);
    run(state, 0.8);
    expect(anemones.every(({ open }) => open === 0)).toBe(true);
    run(state, 12);
    expect(anemones.every(({ open }) => open === 1)).toBe(true);
  });

  it('is only a light, if it keeps still', () => {
    const state = shelf();
    const { anemones } = state.pools[0]!;
    run(state, 32, TORCH);
    expect(anemones.every(({ open }) => open === 1)).toBe(true);
    const before = state.events.length;
    run(state, 10, TORCH);
    expect(state.events).toHaveLength(before);
    // And is a surprise again once they have had some dark.
    run(state, 5);
    run(state, 1, TORCH);
    expect(state.events.length).toBeGreaterThan(before);
  });

  it('is felt by the ones it is on', () => {
    const state = shelf();
    const [here] = state.pools;
    run(state, 1, (at) => (Math.hypot(at.x - here!.x, at.z - here!.z) < 0.7 ? 1 : 0));
    expect(new Set(state.events.map((event) => (event.kind === 'shut' ? event.pool : -1)))).toEqual(new Set([0]));
  });
});

describe('a finger in one', () => {
  it('is shut on by the one it touches, which lets go in its own time', () => {
    const state = shelf();
    lookInto(state, 0);
    const { anemones } = state.pools[0]!;
    const [first] = anemones;
    expect(touch(state, first!)).toBe(true);
    run(state, 0.4);
    expect(first!.open).toBe(0);
    expect(kinds(state.events).slice(0, 2)).toEqual(['dipped', 'shut by a finger']);
    expect(anemones.filter(({ open }) => open < 0.5).length, 'and not by the rest').toBeLessThan(3);
    putFingerIn(state, null);
    run(state, 2);
    expect(first!.open).toBe(0);
    run(state, 14);
    expect(first!.open).toBe(1);
  });

  it('has to be put in the water, and then goes round the edge of it and not over it', () => {
    const state = shelf();
    lookInto(state, 1);
    const { radiusM } = state.pools[1]!;
    expect(touch(state, { x: radiusM * 1.1, z: 0 }), 'on the rock').toBe(false);
    expect(state.finger).toBeNull();
    expect(touch(state, { x: 0, z: 0 })).toBe(true);
    expect(touch(state, { x: radiusM * 3, z: 0 })).toBe(true);
    expect(state.finger!.x).toBeCloseTo(radiusM * 0.93, 6);
    expect(state.finger!.z).toBeCloseTo(0, 6);
    expect(kinds(state.events)).toEqual(['dipped']);
  });

  it('comes out when it is taken out, and when they get up', () => {
    const state = shelf();
    lookInto(state, 0);
    touch(state, { x: 0, z: 0 });
    putFingerIn(state, null);
    putFingerIn(state, null);
    touch(state, { x: 0, z: 0 });
    lookInto(state, 0);
    expect(state.finger).not.toBeNull();
    lookInto(state, null);
    expect(state.finger).toBeNull();
    expect(kinds(state.events)).toEqual(['dipped', 'lifted', 'dipped', 'lifted']);
    expect(touch({ ...state, over: 0 }, { x: 0, z: 0 })).toBe(true);
  });

  it('has the crab in its bottle cap, and out again when it has gone', () => {
    const state = shelf();
    lookInto(state, 2);
    run(state, 2);
    expect(kinds(state.events)).toEqual(['was met']);
    const { crab } = state.pools[2]!;
    touch(state, crab!);
    run(state, 0.3);
    expect(crab!.tucked).toBe(1);
    const { x, z } = crab!;
    run(state, 1);
    expect([crab!.x, crab!.z], 'nobody walks about in there').toEqual([x, z]);
    putFingerIn(state, null);
    run(state, 9);
    expect(crab!.tucked).toBe(0);
    expect(kinds(state.events).filter((kind) => !kind.startsWith('shut'))).toEqual(['was met', 'dipped', 'went in', 'lifted', 'came out']);
  });

  it('sends the fish to the other side of the pool', () => {
    const state = shelf();
    lookInto(state, 0);
    const [fish] = state.pools[0]!.fish;
    const before = { x: fish!.x, z: fish!.z };
    touch(state, { x: before.x * 1.05, z: before.z * 1.05 });
    run(state, 0.7);
    expect(kinds(state.events)).toContain('darted');
    expect(Math.hypot(fish!.x - before.x, fish!.z - before.z)).toBeGreaterThan(0.08);
    expect(Math.hypot(fish!.x, fish!.z)).toBeLessThan(state.pools[0]!.radiusM * 0.7);
  });
});
