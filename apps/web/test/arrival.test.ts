import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';

import { saidOnTheWay, walkMs } from '../src/state/arrival.js';

const words = (line: string): number => line.split(/\s+/).filter(Boolean).length;
/** Words a second to ask of somebody who is also looking at where they are going. */
const WORDS_A_SECOND = 3.6;

describe('what is said on the way in', () => {
  it('can be read in the time the walk takes, by everybody, at every campsite', () => {
    for (const { id, arrival, says } of ENVIRONMENTS) {
      for (const reduced of [false, true]) {
        for (let visit = 1; visit <= 5; visit += 1) {
          const line = saidOnTheWay(says.way, visit);
          expect(line, `${id}, visit ${visit}: nothing was said`).not.toBe('');
          expect(words(line), `${id}, visit ${visit}: "${line}"`).toBeLessThanOrEqual((walkMs(arrival, reduced) / 1000) * WORDS_A_SECOND);
        }
      }
    }
  });

  it('is something else the next time, until all five have been said', () => {
    for (const { id, says } of ENVIRONMENTS) {
      const said = [1, 2, 3, 4, 5].map((visit) => saidOnTheWay(says.way, visit));
      expect(new Set(said).size, `${id}: ${JSON.stringify(said)}`).toBe(5);
      expect(saidOnTheWay(says.way, 6)).toBe(said[0]);
      // The first time, it is what you hear before there is anything to see.
      expect(said[0], id).toBe(says.way.heard);
    }
  });
});
