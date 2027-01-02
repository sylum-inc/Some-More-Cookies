/**
 * The light on the point at Longlight Shore, as something that goes round.
 *
 * "A slow sweep every nine seconds, low on the horizon. It never fails and it
 * never explains itself." Where it stands is in `skyline.test.ts`, with the
 * rest of what is out there.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BEAM_PARTS, beamIn, brightAt, comesThrough, glowsTo, halfAt, inTheFog, onYou, partAt, pointing } from '../src/scene/sweep.js';

/** How much air there is in a metre, and between here and the point, on a clear night and in the thickest fog there is. */
const CLEAR = 0.0004;
const FOG = 0.03;
const AWAY_M = 750;

describe('a light that goes round', () => {
  it('is on somebody once in nine seconds, and for most of one of them', () => {
    const out = new THREE.Vector2();
    for (const way of [0, 1.3, 2.9, 4.4, 6]) {
      const on = Array.from({ length: 9 * 60 }, (_, i) => {
        const { x, y } = pointing(i / 60, 9, out);
        return onYou(x * Math.cos(way) + y * Math.sin(way));
      });
      const comes = on.filter((now, i) => now > 0 && on[(i + on.length - 1) % on.length] === 0);
      expect(comes, 'times in one turn').toHaveLength(1);
      const seconds = on.filter((now) => now > 0).length / 60;
      expect(seconds).toBeGreaterThan(0.5);
      expect(seconds).toBeLessThan(1);
      expect(Math.max(...on)).toBeGreaterThan(0.98);
    }
  });

  it('is there in any weather, and bigger when it is on you', () => {
    expect(comesThrough(CLEAR * AWAY_M)).toBeGreaterThan(0.95);
    for (const air of [1, 5, 20, 100, 1000]) expect(comesThrough(air)).toBeGreaterThan(0.4);
    expect(glowsTo(0.05, 1)).toBeGreaterThan(glowsTo(0.05, 0) * 1.5);
  });

  it('has the fog lit up between you and it, when there is any, and never quite goes out in it', () => {
    expect(inTheFog(CLEAR * AWAY_M, 1)).toBe(0);
    expect(inTheFog(FOG * AWAY_M, 1)).toBe(1);
    expect(inTheFog(FOG * AWAY_M, 0)).toBeGreaterThan(0.1);
  });

  it('is a beam through clean air and a cone in fog', () => {
    const [clear, fog] = [beamIn(CLEAR, 0.2), beamIn(FOG, 1)];
    const halfway = ({ longM, ...beam }: typeof clear): number => halfAt({ longM, ...beam }, longM / 2) / longM;
    expect(clear.longM).toBeGreaterThan(fog.longM * 1.5);
    expect(halfway(clear), 'a beam is long and thin').toBeLessThan(0.02);
    expect(halfway(fog), 'and a cone is not').toBeGreaterThan(0.08);
    expect(fog.bright).toBeGreaterThan(clear.bright * 2);
  });

  it('blazes as it comes at you and is next to nothing going away, and is gone before it stops', () => {
    const beam = beamIn(CLEAR, 0.2);
    expect(brightAt(beam, 60, 0.95)).toBeGreaterThan(brightAt(beam, 60, -0.95) * 2.5);
    expect(partAt(beam, 0)).toBe(0);
    expect(partAt(beam, BEAM_PARTS)).toBe(beam.longM);
    let before = Infinity;
    for (let i = 0; i <= BEAM_PARTS; i++) {
      const bright = brightAt(beam, partAt(beam, i), 0);
      expect(bright).toBeLessThan(before);
      before = bright;
    }
    expect(before, 'where it ends there is no end to see').toBe(0);
  });
});
