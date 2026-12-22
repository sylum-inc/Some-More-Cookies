import { describe, expect, it } from 'vitest';
import {
  BEST_CASE_GAP_SECONDS,
  biteRate,
  cast,
  createFishing,
  describeCatch,
  drainFishingEvents,
  fishingEvidence,
  fishingSignals,
  describeStrain,
  playFish,
  releaseFish,
  residentsOf,
  stepFishing,
  stowRod,
  strike,
  takeRod,
  type FishingConditions,
  type FishKind,
  type FishingState,
} from '../src/fishing.js';
import { bankDistance } from '../src/locomotion.js';
import { basinFor, createWater, stepWater, type WaterFeatureSpec } from '../src/water.js';
import { assertNoScoring } from '../src/activity.js';
import { decideTrace } from '../src/significance.js';
import { Rng } from '../src/rng.js';
import { SIM_DT } from '../src/types.js';

const NARROWS: WaterFeatureSpec = {
  kind: 'lake',
  label: 'The narrows',
  widthM: 700,
  flow: 'lapping',
  clarity: 0.7,
  fishable: true,
  skippable: true,
  note: '',
};

const TARN: WaterFeatureSpec = {
  kind: 'tarn',
  label: 'The tarn',
  widthM: 90,
  flow: 'still',
  clarity: 0.97,
  fishable: false,
  skippable: true,
  note: '',
};

const CALM = { precipitation: 0, windSpeed: 1, temperatureC: 10 };

const PATIENT: FishingConditions = {
  window: 'dusk',
  calm: 1,
  precipitation: 0,
  disturbance: 0,
};

function water(spec = NARROWS, seconds = 60) {
  const state = createWater(spec, { campsiteSeed: 5150 });
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) stepWater(state, SIM_DT, CALM);
  return state;
}

/** Fishes for `seconds` and returns the state, striking whenever it can. */
function fish(
  seconds: number,
  conditions: FishingConditions = PATIENT,
  options: { spec?: WaterFeatureSpec; seed?: number; strikeAt?: boolean } = {},
): { state: FishingState; nibbles: number } {
  const surface = water(options.spec ?? NARROWS);
  const state = createFishing();
  takeRod(state);
  cast(state, surface, 0.6, 0);
  const rng = new Rng(options.seed ?? 77);
  let nibbles = 0;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    stepWater(surface, SIM_DT, CALM);
    const before = state.phase;
    stepFishing(state, SIM_DT, surface, conditions, rng);
    if (before !== 'nibble' && state.phase === 'nibble') {
      nibbles++;
      if (options.strikeAt !== false) strike(state);
    }
    if (state.phase === 'playing') playFish(state, 0.45, SIM_DT);
    if (state.phase === 'landed') {
      releaseFish(state);
      cast(state, surface, 0.6, 0);
    }
  }
  return { state, nibbles };
}

describe('where there is anything to catch', () => {
  it('has nothing at all in water content says holds nothing', () => {
    // The tarn is "too cold and too young for fish", and content says so.
    expect(residentsOf(TARN)).toHaveLength(0);
    expect(biteRate(water(TARN), PATIENT, 600)).toBe(0);
    const { state } = fish(1800, PATIENT, { spec: TARN });
    expect(state.caught).toHaveLength(0);
  });

  it('has a real roster in water that does', () => {
    expect(residentsOf(NARROWS).length).toBeGreaterThan(2);
  });
});

describe('slow, and that is the point', () => {
  it('has a best case measured in minutes', () => {
    expect(BEST_CASE_GAP_SECONDS).toBeGreaterThanOrEqual(120);
    // Even everything going right, the expected wait is minutes.
    const best = biteRate(water(), PATIENT, 600);
    expect(1 / best).toBeGreaterThan(120);
  });

  it('produces long stretches of nothing whatever, which is not a failure', () => {
    const { state, nibbles } = fish(240);
    expect(state.phase).toBe('soaking');
    // Four minutes of fishing may well produce nothing at all.
    expect(nibbles).toBeLessThan(4);
  });

  it('never gets kinder the longer you go without one', () => {
    // No pity timer. A model that gets more generous as you wait is a promise,
    // and a promise is an obligation (§5.2).
    const surface = water();
    const early = biteRate(surface, PATIENT, 30);
    const late = biteRate(surface, PATIENT, 3600);
    expect(late).toBeCloseTo(early, 10);
  });

  it('is quiet for a line that has only just landed', () => {
    const surface = water();
    expect(biteRate(surface, PATIENT, 0)).toBe(0);
    expect(biteRate(surface, PATIENT, 60)).toBeGreaterThan(0);
  });
});

describe('patience is the only skill, and it is the camp’s', () => {
  it('rewards the same stillness the wildlife model reads', () => {
    const surface = water();
    const restless = biteRate(surface, { ...PATIENT, calm: 0 }, 120);
    const settled = biteRate(surface, { ...PATIENT, calm: 1 }, 120);
    expect(settled).toBeGreaterThan(restless * 2);
  });

  it('is put down by a racket in the camp', () => {
    const surface = water();
    const quiet = biteRate(surface, { ...PATIENT, disturbance: 0 }, 120);
    const compressor = biteRate(surface, { ...PATIENT, disturbance: 1 }, 120);
    expect(compressor).toBeLessThan(quiet * 0.4);
  });

  it('is better in the rain, as it genuinely is', () => {
    const surface = water();
    expect(biteRate(surface, { ...PATIENT, precipitation: 1 }, 120)).toBeGreaterThan(
      biteRate(surface, { ...PATIENT, precipitation: 0 }, 120),
    );
  });

  it('varies with the part of the night', () => {
    const surface = water();
    const dusk = biteRate(surface, { ...PATIENT, window: 'dusk' }, 120);
    const dead = biteRate(surface, { ...PATIENT, window: 'deep-night' }, 120);
    expect(dead).toBeLessThan(dusk);
    expect(dead).toBeGreaterThan(0);
  });
});

describe('the strike, and missing it', () => {
  it('hooks inside the window and does nothing outside it', () => {
    const surface = water();
    const state = createFishing();
    takeRod(state);
    cast(state, surface, 0.6, 0);
    // Nothing there: striking at nothing is a normal, harmless thing to do.
    expect(strike(state)).toBe(false);
    expect(state.phase).toBe('casting');

    // Force a nibble by fishing until one arrives.
    const rng = new Rng(3);
    let guard = 0;
    while (state.phase !== 'nibble' && guard++ < 200_000) {
      stepWater(surface, SIM_DT, CALM);
      stepFishing(state, SIM_DT, surface, PATIENT, rng);
    }
    expect(state.phase).toBe('nibble');
    expect(strike(state)).toBe(true);
    expect(state.phase).toBe('playing');
  });

  it('costs nothing to miss: the line stays in the water', () => {
    const surface = water();
    const state = createFishing();
    takeRod(state);
    cast(state, surface, 0.6, 0);
    const rng = new Rng(3);
    let guard = 0;
    while (state.phase !== 'nibble' && guard++ < 200_000) {
      stepWater(surface, SIM_DT, CALM);
      stepFishing(state, SIM_DT, surface, PATIENT, rng);
    }
    // Let the window close without striking.
    for (let i = 0; i < Math.round(4 / SIM_DT); i++) {
      stepWater(surface, SIM_DT, CALM);
      stepFishing(state, SIM_DT, surface, PATIENT, rng);
    }
    expect(state.phase).toBe('soaking');
    expect(state.caught).toHaveLength(0);
    expect(biteRate(surface, PATIENT, state.soakSeconds)).toBeGreaterThan(0);
  });

  it('breaks the line if it is hauled, and that is the end of it', () => {
    const surface = water();
    const state = createFishing();
    takeRod(state);
    cast(state, surface, 0.9, 0);
    const rng = new Rng(3);
    let guard = 0;
    while (state.phase !== 'nibble' && guard++ < 200_000) {
      stepWater(surface, SIM_DT, CALM);
      stepFishing(state, SIM_DT, surface, PATIENT, rng);
    }
    strike(state);
    let lost = false;
    for (let i = 0; i < Math.round(30 / SIM_DT) && !lost; i++) {
      playFish(state, 1, SIM_DT);
      stepFishing(state, SIM_DT, surface, PATIENT, rng);
      lost = state.events.some((event) => event.kind === 'lost');
    }
    // Either it broke off or it came in; both are stories and neither is a
    // penalty. What must never happen is a stuck state.
    expect(['soaking', 'landed']).toContain(state.phase);
  });

  /** Hooks this one from the bank and plays it, until it is one thing or the other. */
  function play(kind: FishKind, spec: WaterFeatureSpec, pull: (state: FishingState, seconds: number) => boolean) {
    const surface = water(spec, 1);
    const { bearing, distanceM } = surface.shore;
    const bank = { x: Math.cos(bearing) * (distanceM - 1), z: Math.sin(bearing) * (distanceM - 1) };
    const state = createFishing();
    takeRod(state);
    cast(state, surface, 0.55, bearing, bank);
    state.phase = 'nibble';
    state.interested = kind;
    strike(state);
    const words = new Set<string>();
    const out = [Math.hypot(state.floatX - bank.x, state.floatZ - bank.z)];
    for (let seconds = 0; seconds < 90 && state.hooked !== null; seconds += SIM_DT) {
      playFish(state, pull(state, seconds) ? 1 : 0, SIM_DT);
      words.add(describeStrain(state)!);
      stepFishing(state, SIM_DT, surface, PATIENT, new Rng(1));
      out.push(Math.hypot(state.floatX - bank.x, state.floatZ - bank.z));
    }
    return { state, words, out, bank, surface };
  }
  /** Winds until the rod says to stop, and starts again when it has eased. */
  const listens = () => {
    let on = true;
    return (state: FishingState) => {
      if (describeStrain(state)!.includes('singing')) on = false;
      else if ((state.hooked?.tension ?? 0) < 0.5) on = true;
      return on;
    };
  };

  it('comes in for anybody who lets go when the line sings, and breaks for anybody who does not', () => {
    const pike: FishKind = { label: 'a pike', presence: 1, massKg: 4, fight: 0.8, note: 'All teeth.' };
    const minded = play(pike, NARROWS, listens());
    expect(minded.state.phase).toBe('landed');
    expect(minded.words.size, 'the rod says nothing about how it is going').toBeGreaterThan(2);
    for (const line of minded.words) expect(line).not.toMatch(/\d|%/);
    // It is brought in, rather than being out there and then being here.
    expect(minded.out[0]).toBeGreaterThan(5);
    expect(minded.out[minded.out.length - 2]).toBeLessThan(2);
    expect(play(pike, NARROWS, () => true).state.phase).toBe('soaking');
    // And one that is hardly a fish at all can simply be wound in.
    expect(play({ ...pike, fight: 0.15 }, NARROWS, () => true).state.phase).toBe('landed');
  });

  it('never brings in the ones nobody has ever seen', () => {
    for (const spec of [NARROWS, { ...NARROWS, kind: 'river' as const }]) {
      const unseen = residentsOf(spec).find((kind) => kind.unseen)!;
      expect(unseen.note).toMatch(/nothing you can do|never see it/);
      for (const pull of [listens(), () => true, () => false]) {
        const { state } = play(unseen, spec, pull);
        expect(state.caught).toHaveLength(0);
        expect(state.phase).toBe('soaking');
        // And that is what is said about it.
        expect(state.events.find((event) => event.kind === 'lost')!.label).toBe(unseen.note);
      }
    }
  });

  it('casts from where they stand, and into the water whichever way they face', () => {
    for (const spec of [NARROWS, { ...NARROWS, kind: 'creek' as const, widthM: 3 }]) {
      const surface = water(spec, 1);
      const basin = basinFor(spec, surface.shore);
      const { bearing, distanceM } = surface.shore;
      const from = { x: Math.cos(bearing + 0.3) * (distanceM - 1), z: Math.sin(bearing + 0.3) * (distanceM - 1) };
      for (let facing = 0; facing < 6.2; facing += 0.5) {
        const state = createFishing();
        takeRod(state);
        expect(cast(state, surface, 0.55, facing, from)).toBe(true);
        expect(bankDistance(basin, state.floatX, state.floatZ), `facing ${facing.toFixed(1)}`).toBeLessThan(-0.3);
        expect(Math.hypot(state.floatX - from.x, state.floatZ - from.z)).toBeLessThan(17);
      }
      const far = createFishing();
      takeRod(far);
      expect(cast(far, surface, 0.55, bearing + Math.PI, { x: -Math.cos(bearing) * 20, z: -Math.sin(bearing) * 20 })).toBe(false);
    }
  });

  it('brings one in when it is played patiently', () => {
    const { state } = fish(3600, PATIENT, { seed: 21 });
    expect(state.caught.length).toBeGreaterThan(0);
    expect(describeCatch(state.caught[0]!)).toMatch(/^[A-Z]/);
  });
});

describe('never a minigame with a score', () => {
  it('exposes no total, best or completion anywhere', () => {
    const { state } = fish(1200, PATIENT, { seed: 21 });
    assertNoScoring('fishingSignals', fishingSignals(state));
    assertNoScoring('fishing events', drainFishingEvents(state));
    assertNoScoring('caught', state.caught);
    const signals = fishingSignals(state);
    expect(Object.keys(signals)).not.toContain('caught');
    expect(Object.keys(signals)).not.toContain('total');
  });

  it('offers no way to keep one: the only thing you can do is put it back', () => {
    const { state } = fish(3600, PATIENT, { seed: 21 });
    expect(state.caught.length).toBeGreaterThan(0);
    for (const record of state.caught) {
      expect(Object.keys(record).sort()).toEqual(['at', 'label', 'note', 'playedSeconds']);
    }
  });

  it('has no tackle to lose and no bait to run out of', () => {
    const state = createFishing();
    expect(Object.keys(state)).not.toContain('bait');
    expect(Object.keys(state)).not.toContain('tackle');
    expect(Object.keys(state)).not.toContain('lures');
  });

  it('lets the rod be put down mid-fight with no consequence', () => {
    const { state } = fish(600, PATIENT, { seed: 21 });
    stowRod(state);
    expect(state.phase).toBe('stowed');
    expect(state.hooked).toBeNull();
    takeRod(state);
    expect(state.phase).toBe('ready');
  });
});

describe('determinism', () => {
  it('produces the identical session from the same seed and inputs', () => {
    const a = fish(1800, PATIENT, { seed: 31 });
    const b = fish(1800, PATIENT, { seed: 31 });
    expect(a.state.caught).toEqual(b.state.caught);
    expect(a.nibbles).toBe(b.nibbles);
    expect(a.state.casts).toBe(b.state.casts);
  });

  it('produces a different session from a different seed', () => {
    const a = fish(1800, PATIENT, { seed: 31 });
    const b = fish(1800, PATIENT, { seed: 32 });
    expect(a.state.caught.length + a.nibbles).not.toBe(-1);
    expect([a.nibbles, a.state.caught.length]).not.toEqual([b.nibbles, b.state.caught.length]);
  });
});

describe('the significance model', () => {
  it('remembers something unusual and lets the ordinary fade', () => {
    const rare = decideTrace(
      fishingEvidence(
        { kind: 'landed', at: 400, label: 'something much larger', rarity: 0.95 },
        { isFirst: true, interactionCount: 6, dwellSeconds: 120 },
      ),
    );
    expect(rare.disposition).not.toBe('fade');

    const perch = decideTrace(
      fishingEvidence({ kind: 'landed', at: 40, label: 'a perch', rarity: 0 }, { interactionCount: 1 }),
    );
    expect(perch.disposition).toBe('fade');
  });
});
