import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';

import { WORDS_A_SECOND, saidOnTheWay, walkMs } from '../src/state/arrival.js';

const words = (line: string): number => line.split(/\s+/).filter(Boolean).length;

describe('what is said on the way in', () => {
  it('can be read in the time the walk takes, by everybody, at every campsite', () => {
    for (const { id, arrival } of ENVIRONMENTS) {
      for (const reduced of [false, true]) {
        const ms = walkMs(arrival, reduced);
        for (let visit = 1; visit <= 4; visit += 1) {
          const line = saidOnTheWay(arrival, visit, ms);
          expect(line, `${id}, visit ${visit}: nothing was said`).not.toBe('');
          expect(words(line), `${id}, visit ${visit}: "${line}"`).toBeLessThanOrEqual((ms / 1000) * WORDS_A_SECOND);
        }
      }
    }
  });

  it('is something else the next time, until all four have been said', () => {
    for (const { id, arrival } of ENVIRONMENTS) {
      const ms = walkMs(arrival, false);
      const said = [1, 2, 3, 4].map((visit) => saidOnTheWay(arrival, visit, ms));
      expect(new Set(said).size, `${id}: ${JSON.stringify(said)}`).toBe(4);
      expect(saidOnTheWay(arrival, 5, ms)).toBe(said[0]);
      // The first time, it is what you hear before there is anything to see.
      expect(arrival.firstHeard.startsWith(said[0]!), id).toBe(true);
    }
  });
});
