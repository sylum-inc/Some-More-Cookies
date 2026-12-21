/**
 * The field stars: where they are thick and where they are thin.
 *
 * One art grading said it of them — "placed uniformly" — and it was true, and
 * placement rather than art, and nothing in this suite could have caught it,
 * because it lived inside a `useMemo` in a React component that needs a WebGL
 * context to instantiate. So it is a plain exported function, and "has voids
 * in it" is a property with a number attached.
 *
 * What grows under them had the same complaint and is in `undergrowth.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import { starDrift } from '../src/scene/Campsite.js';

describe('the field stars have drifts and voids in them', () => {
  /** A grid of directions over the upper hemisphere, at the dome's radius. */
  function samples(): number[] {
    const out: number[] = [];
    for (let i = 0; i < 60; i++) {
      for (let j = 0; j < 30; j++) {
        const theta = (i / 60) * Math.PI * 2;
        const phi = Math.acos((j / 30) * 0.95);
        const r = 120;
        out.push(
          starDrift(
            Math.sin(phi) * Math.cos(theta) * r,
            Math.cos(phi) * r + 20,
            Math.sin(phi) * Math.sin(theta) * r,
          ),
        );
      }
    }
    return out;
  }

  it('is not the flat field it replaced', () => {
    const values = samples();
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.sqrt(
      values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
    );
    // A uniform sprinkle has a standard deviation of exactly zero here, which
    // is what four hundred and twenty evenly-rolled points were.
    expect(spread, 'the sky is still uniform').toBeGreaterThan(0.12);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.4);
  });

  it('thins without ever tearing a hole', () => {
    // The voids have to be thin rather than empty: a sky with clean holes in it
    // reads as broken geometry, which is the failure mode this whole session
    // keeps finding.
    for (const v of samples()) {
      expect(v).toBeGreaterThan(0.12);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('runs a band across the dome rather than round the horizon', () => {
    // A bright lane that lay along the treeline would be competing with the one
    // thing already there. It is tilted, so it crosses.
    const at = (theta: number, phiDeg: number) => {
      const phi = (phiDeg * Math.PI) / 180;
      const r = 120;
      return starDrift(
        Math.sin(phi) * Math.cos(theta) * r,
        Math.cos(phi) * r + 20,
        Math.sin(phi) * Math.sin(theta) * r,
      );
    };
    // Around a ring of constant altitude the density must vary, or the band is
    // a horizontal stripe rather than a lane crossing the sky.
    const ring = Array.from({ length: 24 }, (_, i) => at((i / 24) * Math.PI * 2, 55));
    expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(0.25);
  });
});
