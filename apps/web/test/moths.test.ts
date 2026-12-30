/** What comes to a light: as many as the campsite says, round it and not through it. */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { CORNERS, FIRE, LANTERN, SORTS, drawMoth, roundIt, type Drawn } from '../src/scene/moths.js';

const TIMES = Array.from({ length: 6000 }, (_, i) => i / 30);

describe('what comes to a light', () => {
  it('is one where the campsite says there is one, and nothing where it says there is nothing', () => {
    const drawn = Object.fromEntries(ENVIRONMENTS.map(({ id, ambience }) => [id, ambience.atALight?.many ?? 0]));
    for (const { id, ambience } of ENVIRONMENTS) if (/a single (moth|sand fly|cranefly)/i.test(ambience.insectNote)) expect(drawn[id], id).toBe(1);
    expect(drawn).toMatchObject({ mirror_flats: 0, ashfall_barrens: 0, foxglove_fells: 0 });
    expect(drawn['cicada_bottoms']).toBe(Math.max(...Object.values(drawn)));
    // "A single moth working the firelight, badly."
    expect(ENVIRONMENTS.filter(({ ambience }) => ambience.atALight?.by === 'fire').map(({ id }) => id)).toEqual(['meltwater_cirque']);
  });

  it.each([
    ['the lantern', LANTERN],
    ['the fire', FIRE],
  ])('goes round %s and never through it', (_, lamp) => {
    for (let i = 0; i < 7; i++) {
      for (const t of TIMES) {
        const { x, y, z, flying } = roundIt(i, t, lamp);
        const out = Math.hypot(x, z);
        if (flying === 1) expect(out).toBeGreaterThanOrEqual(lamp.nearM - 1e-6);
        expect(out).toBeLessThan(lamp.farM * 1.25);
        expect(Math.abs(y)).toBeLessThan(lamp.upM);
      }
    }
  });

  it('flies about and does not jump about', () => {
    for (let i = 0; i < 7; i++) {
      for (const t of TIMES) {
        const [a, b] = [roundIt(i, t, LANTERN), roundIt(i, t + 1 / 60, LANTERN)];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.075);
      }
    }
  });

  it('stops on the lantern now and then, and never on the fire', () => {
    for (let i = 0; i < 7; i++) {
      const still = TIMES.filter((t) => roundIt(i, t, LANTERN).flying < 0.01);
      expect(still.length / TIMES.length).toBeGreaterThan(0.03);
      expect(still.length / TIMES.length).toBeLessThan(0.3);
      expect(roundIt(i, still[0]!, LANTERN).y).toBeCloseTo(LANTERN.restM!, 2);
      expect(TIMES.every((t) => roundIt(i, t, FIRE).flying === 1)).toBe(true);
    }
  });

  it.each(Object.keys(SORTS) as Drawn[])('is a %s with both its wings, facing the light', (sort) => {
    const out = { at: new Float32Array(CORNERS * 3), facing: new Float32Array(CORNERS * 3), tone: new Float32Array(CORNERS * 3) };
    let widest = 0;
    for (const t of TIMES.slice(0, 200)) {
      drawMoth(out, 0, sort, 2, t, LANTERN, { much: 1, slow: false });
      const at = roundIt(2, t, LANTERN);
      for (let k = 0; k < CORNERS; k++) {
        const [x, y, z] = [out.at[k * 3]!, out.at[k * 3 + 1]!, out.at[k * 3 + 2]!];
        const off = Math.hypot(x - at.x, y - at.y, z - at.z);
        widest = Math.max(widest, off * 2);
        expect(off).toBeLessThan(SORTS[sort].acrossM);
        expect(out.facing[k * 3]! * at.x + out.facing[k * 3 + 1]! * at.y + out.facing[k * 3 + 2]! * at.z).toBeLessThan(0);
      }
    }
    expect(widest).toBeGreaterThan(SORTS[sort].acrossM * 0.85);
  });
});
