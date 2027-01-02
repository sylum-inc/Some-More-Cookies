import { describe, expect, it } from 'vitest';

import { SAME, checkFrameHealth } from './rules.mjs';
import { ASSERT_AT, KNOWN_DEVIATIONS, STATIC_BUDGETS } from '../budgets.mjs';

/**
 * Tests for the checks themselves.
 *
 * A frame-health rule that cannot fail is worse than no rule: it produces a
 * green tick for a black screen. These drive the rules with the *actual*
 * defect shapes from `IMPLEMENTATION_PLAN.md`'s defect table and confirm each
 * one is caught, and drive them with a measured healthy frame and confirm it
 * is not.
 */

/** Real numbers, taken from a passing run's `artifacts/visual/frame-metrics.json`. */
const HEALTHY_ARRIVAL = {
  stage: 'arrival',
  meanLuminance: 0.016,
  luminanceStdDev: 0.033,
  blackFraction: 0.694,
  whiteFraction: 0,
  colourVariety: 0.0035,
};

const HEALTHY_REVEAL = {
  stage: 'reveal',
  meanLuminance: 0.389,
  luminanceStdDev: 0.24,
  blackFraction: 0.051,
  whiteFraction: 0.001,
  colourVariety: 0.0156,
};

describe('frame health', () => {
  it('passes the darkest and the brightest real stages', () => {
    expect(checkFrameHealth(HEALTHY_ARRIVAL)).toEqual([]);
    expect(checkFrameHealth(HEALTHY_REVEAL)).toEqual([]);
  });

  it('catches a stage that renders entirely black (defect #6)', () => {
    const problems = checkFrameHealth({
      stage: 'assembling',
      meanLuminance: 0.0005,
      luminanceStdDev: 0.0002,
      blackFraction: 1,
      whiteFraction: 0,
      colourVariety: 0.00002,
    });
    expect(problems.length).toBeGreaterThanOrEqual(3);
    expect(problems.join(' ')).toMatch(/black/i);
  });

  it('catches a whiteout (the reveal defect)', () => {
    const problems = checkFrameHealth({
      stage: 'reveal',
      meanLuminance: 0.95,
      luminanceStdDev: 0.05,
      blackFraction: 0,
      whiteFraction: 0.8,
      colourVariety: 0.0005,
    });
    expect(problems.join(' ')).toMatch(/whiteout/i);
  });

  it('catches a flat fill — the clear colour with nothing drawn on it (defect #10)', () => {
    const problems = checkFrameHealth({
      // The clear colour 0x070a0f measures 0.038, comfortably above the mean
      // luminance floor, which is exactly why the standard deviation rule has
      // to exist.
      stage: 'reveal',
      meanLuminance: 0.038,
      luminanceStdDev: 0.0001,
      blackFraction: 0,
      whiteFraction: 0,
      colourVariety: 0.00001,
    });
    expect(problems.join(' ')).toMatch(/flat fill/i);
    expect(problems.join(' ')).toMatch(/distinct colours/i);
  });

  it('catches a world that lost its textures', () => {
    const problems = checkFrameHealth({ ...HEALTHY_REVEAL, colourVariety: 0.00005 });
    expect(problems.join(' ')).toMatch(/distinct colours/i);
  });
});

describe('what counts as the same picture', () => {
  /** How far apart two colours are to Playwright, which has it from pixelmatch. The most there can be is 35,215. */
  const apart = (red, green, blue) => {
    const y = 0.29889531 * red + 0.58662247 * green + 0.11448223 * blue;
    const i = 0.59597799 * red - 0.2741761 * green - 0.32180189 * blue;
    const q = 0.21147017 * red - 0.52261711 * green + 0.31114694 * blue;
    return Math.sqrt((0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q) / 35215);
  };
  /** One of the thirty-two steps the game has of each. */
  const STEP = 255 / 31;

  it('counts a dot that is one step of any colour away', () => {
    for (const [name, colour] of Object.entries({ red: [STEP, 0, 0], green: [0, STEP, 0], blue: [0, 0, STEP], grey: [STEP, STEP, STEP] })) {
      expect(apart(...colour), `one step of ${name}`).toBeGreaterThan(SAME.threshold);
    }
  });

  it('and not one that has only been rounded the other way', () => {
    // The worn plastic of the handheld is laid over the game by the browser, and two browsers round it differently.
    expect(apart(2, 2, 2)).toBeLessThan(SAME.threshold);
  });

  it('lets through what another browser makes of it, and little more', () => {
    expect(SAME.ratio).toBeGreaterThanOrEqual(0.0023 * 2);
    expect(SAME.ratio).toBeLessThanOrEqual(0.02);
  });
});

describe('budgets', () => {
  it('never asserts above the architecture budget', () => {
    expect(ASSERT_AT.simulationMeanMs).toBeLessThanOrEqual(1.5);
    expect(ASSERT_AT.drawCalls).toBeLessThanOrEqual(STATIC_BUDGETS.drawCalls);
    expect(ASSERT_AT.triangles).toBeLessThanOrEqual(STATIC_BUDGETS.triangles);
    expect(ASSERT_AT.textureMegabytes).toBeLessThanOrEqual(STATIC_BUDGETS.textureMegabytes);
  });

  it('records every known deviation with a budget, a ceiling, the stages, and a reason', () => {
    for (const [name, deviation] of Object.entries(KNOWN_DEVIATIONS)) {
      expect(deviation.ceiling, `${name} ceiling`).toBeGreaterThan(deviation.budget);
      expect(deviation.measured, `${name} measured`).toBeLessThanOrEqual(deviation.ceiling);
      expect(deviation.stages.length, `${name} must name the stages it happens in`).toBeGreaterThan(0);
      // A pinned deviation without a written reason becomes permanent.
      expect(deviation.why.length, `${name} needs an explanation`).toBeGreaterThan(80);
      // And it must say how to get rid of it, not just why it is there.
      expect(deviation.why, `${name} needs a route out`).toMatch(/fix|bake|delete|remove|Owned by/i);
    }
  });

  it('never pins a ceiling more than double the budget', () => {
    // A pin exists to stop drift, not to redefine the budget. A ceiling more
    // than twice §10 is not a deviation any more, it is a different budget,
    // and that decision belongs in the architecture document.
    for (const [name, deviation] of Object.entries(KNOWN_DEVIATIONS)) {
      expect(deviation.ceiling / deviation.budget, `${name} pin is too generous`).toBeLessThanOrEqual(2);
    }
  });
});
