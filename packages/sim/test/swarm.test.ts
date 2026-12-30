import { describe, expect, it } from 'vitest';

import { createSwarm, glow, lotsOf, showing, stepSwarm, type Swarm, type SwarmEvening } from '../src/swarm.js';
import { createWildlife, createWildlifeInput, drainWildlifeEvents, stepWildlife, type ActivityWindow, type WildlifeSpecies } from '../src/wildlife.js';
import type { WildlifeCountry, WildlifeHaunt } from '../src/haunts.js';
import { Rng } from '../src/rng.js';
import { varyRoster } from '../src/tonight.js';
import { rollVariations } from '../src/variation.js';

const LIGHTS: WildlifeHaunt = { on: 'air', upM: 0.5, flies: true, pace: 0.2, many: 240, swarms: 'lights' };
const FIREFLY: WildlifeSpecies = {
  id: 'firefly',
  label: 'Fireflies',
  shyness: 0.05,
  curiosity: 0.2,
  window: ['dusk', 'early-night'],
  attractedBy: ['stillness'],
  repelledBy: ['flashlight'],
  canPersist: false,
  investigatesObjects: false,
  traces: ['none'],
  note: 'Hundreds, at knee height.',
  haunt: LIGHTS,
};
const ALONE: SwarmEvening = { hour: 1, minds: 0, still: 1 };
const DT = 1 / 20;

const go = (swarm: Swarm, evening: SwarmEvening, seconds: number, each?: (at: number) => void): void => {
  for (let t = 0; t < seconds; t += DT) {
    stepSwarm(swarm, evening, DT);
    each?.(t);
  }
};
/** How much of a wood of them is lit at once. */
const lit = (swarm: Swarm): number => {
  let on = 0;
  for (let i = 0; i < 240; i++) if (glow(swarm, i, Math.sin(i) * 12, Math.cos(i * 1.7) * 12).bright > 0.3) on++;
  return on / 240;
};
/** The most that are lit at once in each few seconds of it. */
const peaks = (evening: SwarmEvening, seconds: number): number[] => {
  const swarm = createSwarm('firefly', LIGHTS);
  const most: number[] = [];
  go(swarm, evening, seconds, (t) => {
    const window = Math.floor(t / 3);
    most[window] = Math.max(most[window] ?? 0, lit(swarm));
  });
  return most;
};

describe('fireflies', () => {
  it('very nearly all go at once, over and over, and never quite', () => {
    const most = peaks(ALONE, 240);
    expect(Math.max(...most)).toBeGreaterThan(0.78);
    expect(Math.max(...most)).toBeLessThan(0.97);
    // It comes and it goes: more than one good stretch, with a bad one between.
    const turns = most.map((m) => (m > 0.65 ? 'together' : m < 0.45 ? 'apart' : '')).filter(Boolean);
    const changes = turns.filter((turn, i) => i > 0 && turn !== turns[i - 1]);
    expect(changes.length).toBeGreaterThanOrEqual(4);
  });

  it('hardly get started with somebody walking about', () => {
    expect(Math.max(...peaks({ ...ALONE, still: 0 }, 180))).toBeLessThan(0.55);
  });

  it('fall apart quicker than they come together', () => {
    const swarm = createSwarm('firefly', LIGHTS);
    let [coming, going] = [0, 0];
    go(swarm, ALONE, 300, () => (swarm.gathering ? coming++ : going++));
    expect(going).toBeGreaterThan(0);
    expect(coming).toBeGreaterThan(going * 2);
  });

  it('go out when a light comes on, and come back a few at a time when it is put away', () => {
    const swarm = createSwarm('firefly', LIGHTS);
    go(swarm, ALONE, 5);
    expect(showing(swarm)).toBeGreaterThan(0.95);
    // A torch held still, which is as little as a torch can be.
    go(swarm, { ...ALONE, minds: 0.26 }, 3);
    expect(showing(swarm)).toBeLessThan(0.12);
    go(swarm, ALONE, 3);
    expect(showing(swarm)).toBeLessThan(0.45);
    go(swarm, ALONE, 40);
    expect(showing(swarm)).toBeGreaterThan(0.9);
  });

  it('are there when you arrive, and take their time over an hour that changes', () => {
    const swarm = createSwarm('firefly', LIGHTS);
    stepSwarm(swarm, ALONE, DT);
    expect(showing(swarm)).toBe(1);
    go(swarm, { ...ALONE, hour: 0.3 }, 10);
    expect(showing(swarm)).toBeGreaterThan(0.7);
    go(swarm, { ...ALONE, hour: 0.3 }, 200);
    expect(showing(swarm)).toBeCloseTo(0.3, 1);
  });
});

describe('a swarm at a campsite', () => {
  const evening = (window: ActivityWindow, seconds = 1, cues = {}) => {
    const state = createWildlife({ campsiteSeed: 3, roster: [FIREFLY] });
    const input = createWildlifeInput({ window, cues });
    const rng = new Rng(4);
    for (let t = 0; t < seconds; t += DT) stepWildlife(state, input, DT, rng);
    return state;
  };

  it('is fewer as the night goes on, never none of it at night, and none of it by day', () => {
    const [dusk, early, deep, before, noon] = (['dusk', 'early-night', 'deep-night', 'pre-dawn', 'midday'] as const).map((hour) => showing(evening(hour).swarms[0]!));
    expect([dusk, early]).toEqual([1, 1]);
    expect(deep).toBeLessThan(early!);
    expect(before).toBeLessThan(deep!);
    expect(before).toBeGreaterThan(0);
    expect(noon).toBe(0);
  });

  it('is nobody in particular, and is noticed once', () => {
    const state = evening('early-night', 120);
    expect(state.animals).toHaveLength(0);
    expect(drainWildlifeEvents(state).map(({ kind, speciesLabel }) => `${kind} ${speciesLabel}`)).toEqual(['appeared Fireflies']);
  });

  it('that has no light keeps to its own hours and no later', () => {
    const state = createWildlife({ campsiteSeed: 3, roster: [{ ...FIREFLY, id: 'brine_fly', window: ['dusk'], haunt: { ...LIGHTS, on: 'ground', by: 'shore', swarms: 'carpet' } }] });
    stepWildlife(state, createWildlifeInput({ window: 'early-night' }), DT, new Rng(1));
    expect(showing(state.swarms[0]!)).toBe(0);
  });

  it('is as many as tonight says there are', () => {
    const spec = { id: 'firefly_count', label: 'Firefly population', range: { min: 40, max: 400 }, unit: 'individuals', note: '' };
    const counts = Array.from({ length: 20 }, (_, seed) => {
      const set = rollVariations([spec], seed);
      const [{ haunt }] = varyRoster([FIREFLY], set) as [WildlifeSpecies];
      expect(haunt!.many).toBe(Math.round(set.at('firefly_count')!.value));
      return haunt!.many!;
    });
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(40);
    expect(Math.max(...counts) - Math.min(...counts)).toBeGreaterThan(150);
  });
});

describe('where they are', () => {
  const world = { radius: 20, obstacles: [], seed: 3, amplitude: 0.7, basin: { bearing: 0, distanceM: 9, slope: 0.1, depthM: 1 } } as unknown as WildlifeCountry['world'];
  const country: WildlifeCountry = {
    world,
    places: [
      { of: 'tree', x: 7, y: 0, z: 3, trunk: 0.3 },
      { of: 'tree', x: -8, y: 0, z: -2, trunk: 0.3 },
      { of: 'vent', x: 5, y: 0.1, z: 5 },
      { of: 'vent', x: -5, y: 0.1, z: 6 },
    ],
  };

  it('is under the trees and all round the clearing, and not in the fire', () => {
    const lots = lotsOf(LIGHTS, country, new Rng(2));
    expect(lots.length).toBeGreaterThan(8);
    for (const { x, z } of lots) {
      expect(Math.hypot(x, z)).toBeGreaterThan(4.5);
      expect(Math.hypot(x, z)).toBeLessThan(17);
    }
    for (const tree of country.places.slice(0, 2)) expect(lots.some(({ x, z }) => Math.hypot(x - tree.x, z - tree.z) < 2.3)).toBe(true);
  });

  it('is over each of the vents', () => {
    expect(lotsOf({ ...LIGHTS, by: 'vent', upM: 0.9, swarms: 'column' }, country, new Rng(2))).toEqual([
      { x: 5, y: 1, z: 5 },
      { x: -5, y: 1, z: 6 },
    ]);
  });

  it('is along the edge of the water', () => {
    const lots = lotsOf({ ...LIGHTS, on: 'ground', by: 'shore', offM: 9, swarms: 'carpet' }, country, new Rng(2));
    expect(lots.length).toBeGreaterThan(10);
    for (const { x } of lots) expect(x).toBeCloseTo(8.6, 5);
  });
});
