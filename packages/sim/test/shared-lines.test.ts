/**
 * What is said at every campsite has to be true at every campsite.
 *
 * "The sky has gone grey behind the trees" was said on a beach, on a moor and
 * on a field of lava. What is particular to a place is in that place's file;
 * what is written in this package is said at all twelve of them.
 */

import { describe, expect, it } from 'vitest';

import { describeDaybreak, describeWindow } from '../src/ritual.js';
import { describeReturn } from '../src/significance.js';
import { describeTorch } from '../src/torch.js';
import { describeWeatherChange, WEATHER_KINDS } from '../src/weather.js';
import { ACTIVITY_WINDOWS } from '../src/wildlife.js';

const ONLY_SOMEWHERE =
  /\b(trees?|tree-?tops?|tree-?line|pines?|cedars?|woods?|forest|canopy|branch(es)?|leaves|needles|valley|hills?|ridge|beach|dunes?|creek|river|lake|pond|water|sea|surf|sand|salt|grass)\b/i;

const said: [string, string | null][] = [
  ['daybreak', describeDaybreak()],
  ...ACTIVITY_WINDOWS.map((window): [string, string | null] => [window, describeWindow(window)]),
  ...WEATHER_KINDS.flatMap((from) =>
    WEATHER_KINDS.flatMap((to) =>
      [0, 1].map((day): [string, string | null] => [`${from} to ${to}, ${day ? 'by day' : 'at night'}`, describeWeatherChange(from, to, day)]),
    ),
  ),
  ...describeReturn(100 * 3600, [], 0).map(({ id, line }): [string, string] => [`coming back: ${id}`, line]),
  ...[0, 1].map((focus): [string, string] => [
    `the torch, focus ${focus}`,
    describeTorch({ held: true, on: true, focus } as Parameters<typeof describeTorch>[0]),
  ]),
];

describe('what is said at every campsite', () => {
  it('is said at all', () => {
    expect(said.filter(([, line]) => line !== null).length).toBeGreaterThan(60);
  });

  it('names nothing that only some of them have', () => {
    const wrong = said.filter(([, line]) => line !== null && ONLY_SOMEWHERE.test(line)).map(([when, line]) => `${when}: ${line}`);
    expect([...new Set(wrong)]).toEqual([]);
  });
});
