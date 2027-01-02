/**
 * The storm that goes by to the north of everybody.
 *
 * "Forty minutes" of it, and it was one sentence. What is asked here is whether
 * it builds, whether it goes the way that it is said to, whether what it sends
 * over the grass comes out of it, and whether it is quiet then.
 */
import { describe, expect, it } from 'vitest';
import { createDiscovery, createObservation, drainDiscoveryEvents, sinceBegan, stepDiscovery, type DiscoveryEvent, type SecretDefinition } from '../src/discovery.js';
import { begin, begunAgo, comesOf, stepHappening, type HappeningSpec, type Later } from '../src/happening.js';
import { angleDelta } from '../src/math.js';
import { createRitual, setPresence, stepRitual } from '../src/ritual.js';
import { Rng } from '../src/rng.js';
import { STORM_S, farStorm, insideTheStorm, stormWay } from '../src/storm.js';
import { SIM_DT } from '../src/types.js';
import { LINE_LASTS, bringTheWind, createWeather, stepWeather, windAt, type WeatherProfile, type WeatherState } from '../src/weather.js';

const NORTH = -Math.PI / 2;
const EVERY_WAY = Array.from({ length: 24 }, (_, i) => -Math.PI + (i * Math.PI) / 12 + 0.05);
const ALL_OF_IT = Array.from({ length: STORM_S + 1 }, (_, i) => i);
/** Where nobody draws it, and for somebody who has their back to it. */
const [NOBODY, LOOKING_AWAY] = [createObservation(), createObservation({ inSight: [] })];

describe('a storm that goes by', () => {
  it('goes north from wherever it came up, and not past it', () => {
    for (const from of EVERY_WAY) {
      const off = ALL_OF_IT.map((seconds) => Math.abs(angleDelta(farStorm(from, seconds).way, NORTH)));
      expect(Math.abs(angleDelta(farStorm(from, 0).way, from))).toBeLessThan(1e-9);
      for (let i = 1; i < off.length; i++) expect(off[i]!).toBeLessThanOrEqual(off[i - 1]! + 1e-9);
      // A storm is not quick. It is most of the sky by the time that it has got anywhere.
      const gone = Math.abs(angleDelta(from, farStorm(from, STORM_S).way));
      expect(gone).toBeLessThan(0.55);
      if (Math.abs(angleDelta(from, NORTH)) > 0.6) expect(gone).toBeGreaterThan(0.4);
      // And it leans, and sheds what it sheds, the way it is going.
      const { going } = farStorm(from, 60);
      if (gone > 0.01) expect(Math.sign(angleDelta(from, farStorm(from, STORM_S).way))).toBe(going);
    }
  });

  it('comes up, and is as big as it gets, and goes off without ever having been here', () => {
    const big = ALL_OF_IT.map((seconds) => {
      const { tall, near, there } = farStorm(2, seconds);
      return tall * near * there;
    });
    const most = big.indexOf(Math.max(...big));
    expect(most).toBeGreaterThan(120);
    expect(most).toBeLessThan(185);
    for (let i = 1; i <= most; i++) expect(big[i]!).toBeGreaterThanOrEqual(big[i - 1]!);
    for (let i = most + 1; i < big.length; i++) expect(big[i]!).toBeLessThanOrEqual(big[i - 1]!);
    expect(big[0]).toBe(0);
    expect(big[STORM_S]).toBe(0);
    // Nobody ever sees it jump.
    for (let i = 1; i < big.length; i++) expect(Math.abs(big[i]! - big[i - 1]!)).toBeLessThan(0.05);
  });

  it('lights up from inside, oftener than one that is further off, and never more than three times in a second', () => {
    const flashes: number[] = [];
    let was = 0;
    for (let t = 0; t < 900; t += 1 / 240) {
      const { bright, where, up } = insideTheStorm(t);
      // All at once, and then it dies away.
      if (bright > was + 0.05) flashes.push(t);
      was = bright;
      expect(Math.abs(where)).toBeLessThanOrEqual(1);
      expect(up).toBeGreaterThanOrEqual(0);
      expect(up).toBeLessThanOrEqual(1);
    }
    expect(flashes.length).toBeGreaterThan(900 / 2.9);
    for (let i = 3; i < flashes.length; i++) expect(flashes[i]! - flashes[i - 3]!, `${flashes[i]}`).toBeGreaterThan(1);
  });

  it('is behind what the campsite says it is behind, or over the water, or north', () => {
    const weather = (lightningBehind?: string) => ({ profile: { lightningBehind } as unknown as WeatherProfile });
    const landmarks = [{ id: 'windmill', x: -20, z: 5 }];
    const water = { shore: { bearing: 1.2 } };
    expect(stormWay({ weather: weather('windmill'), landmarks, water })).toBeCloseTo(Math.atan2(5, -20), 9);
    expect(stormWay({ weather: weather(), landmarks, water })).toBe(1.2);
    expect(stormWay({ weather: weather('a mill that is not here'), landmarks, water: null })).toBe(NORTH);
  });
});

/* --- What it sends over --------------------------------------------------- */

const OPEN: WeatherProfile = { id: 'open', weights: { clear: 1 }, baseTempC: 8, baseWind: 2, exposure: 0.7, skyEventChance: 0, skyEvents: [], transitionSeconds: 9999 };
const GUST = { inS: 6, strongMs: 7, stillS: 12 };

/** An evening with one of those on its way, out of there, and what there is of the wind at each tenth of a second from when it is at the fire. */
function afterIt(from: number): { weather: WeatherState; at: (seconds: number) => number; going: (seconds: number) => number } {
  const weather = createWeather(OPEN, new Rng(4));
  const rng = new Rng(5);
  for (let i = 0; i < 20 / SIM_DT; i++) stepWeather(weather, SIM_DT, rng);
  bringTheWind(weather, GUST, from);
  const [winds, ways]: [number[], number[]] = [[], []];
  for (let i = 0; i < 60 / SIM_DT; i++) {
    stepWeather(weather, SIM_DT, rng);
    if (i % 6 === 0) {
      winds.push(weather.windSpeed);
      ways.push(weather.windDirection);
    }
  }
  const of = (list: readonly number[]) => (seconds: number): number => list[Math.round((seconds + GUST.inS) * 10)]!;
  return { weather, at: of(winds), going: of(ways) };
}

describe('the wind that comes out of it', () => {
  it('comes from over there, whichever way the wind was, and everything that goes by the wind has come round to it by then', () => {
    for (const from of [0.4, 2, 3.9, 5.5]) {
      const { at, going } = afterIt(from);
      expect(at(-0.2)).toBeLessThan(3.5);
      expect(at(2)).toBeGreaterThan(GUST.strongMs);
      for (const seconds of [0, 2, 8]) expect(Math.abs(angleDelta(going(seconds), from + Math.PI)), `${from}, ${seconds} s`).toBeLessThan(0.3);
    }
  });

  it('leaves it dead still behind it, for as long as it says, and then the night goes on', () => {
    const { weather, at } = afterIt(2);
    const usual = at(-3);
    for (let s = LINE_LASTS.goneS; s < LINE_LASTS.goneS + GUST.stillS; s += 0.5) expect(at(s), `${s} s after`).toBeLessThan(usual * 0.25);
    expect(at(LINE_LASTS.goneS + GUST.stillS + 12)).toBeGreaterThan(usual * 0.5);
    expect(weather.line).toBeNull();
    expect(windAt(weather, 30, 30)).toBe(weather.windSpeed);
  });
});

/* --- And how that comes of it --------------------------------------------- */

const LATER: readonly Later[] = [
  { atS: 10, sounds: 'thunder', heard: 'Thunder' },
  { atS: 20, wind: GUST },
  { atS: 26, sounds: 'hum', from: 'the_fence', heard: 'A hum' },
];
const STORM: HappeningSpec = { forS: 60, toldAtS: 50, later: LATER, heard: 'Something' };
const secret = (happens: HappeningSpec): SecretDefinition => ({
  id: 'the_storm',
  title: 'The storm that misses',
  discovery: 'It goes by.',
  telling: 'And then it is quiet.',
  channels: ['recurring-figures'],
  oneTime: false,
  leavesEvidence: null,
  rarity: 1,
  optional: true,
  gatesNothing: true,
  happens,
});

describe('what comes of something later on', () => {
  it('comes when it is due, each of it once, and in order', () => {
    const one = begin('the_storm', STORM);
    const came: [number, Later][] = [];
    for (let i = 0; i < 60 / SIM_DT; i++) {
      stepHappening(one, NOBODY, SIM_DT);
      for (let later = comesOf(one); later; later = comesOf(one)) came.push([one.seconds, later]);
    }
    expect(came.map(([, later]) => later)).toEqual(LATER);
    for (const [at, { atS }] of came) expect(at).toBeCloseTo(atS, 1);
  });

  it('does not come of what has not begun, or to somebody who came after it', () => {
    const waits = begin('the_storm', { ...STORM, begins: 'in-sight' });
    for (let i = 0; i < 100 / SIM_DT; i++) {
      stepHappening(waits, LOOKING_AWAY, SIM_DT);
      expect(comesOf(waits)).toBeNull();
    }
    const late = begunAgo('the_storm', STORM, 22);
    expect(comesOf(late)).toBeNull();
    for (let i = 0; i < 5 / SIM_DT; i++) stepHappening(late, NOBODY, SIM_DT);
    expect(comesOf(late)).toEqual(LATER[2]);
    expect(comesOf(late)).toBeNull();
  });

  it('is said as it comes, with what there is to hear of that and not of how it began', () => {
    const state = createDiscovery({ campsiteSeed: 1, secrets: [secret(STORM)], visitIndex: 3 });
    const rng = new Rng(7);
    const events: DiscoveryEvent[] = [];
    for (let i = 0; i < 200 / SIM_DT && events[events.length - 1]?.kind !== 'discovered'; i++) {
      stepDiscovery(state, createObservation({ stillnessSeconds: 200 }), SIM_DT, rng);
      events.push(...drainDiscoveryEvents(state));
    }
    expect(events.map(({ kind, heard }) => [kind, heard])).toEqual([
      ['noticing', 'Something'],
      ['began', 'Something'],
      ['went-on', 'Thunder'],
      ['went-on', null],
      ['went-on', 'A hum'],
      ['discovered', 'Something'],
    ]);
    expect(events.filter(({ kind }) => kind === 'went-on').map(({ later }) => later)).toEqual(LATER);
    expect(events.filter(({ later }) => later)).toHaveLength(3);
  });

  it('is a gust out of the storm, and not out of wherever the wind was', () => {
    const ritual = createRitual({ campsiteSeed: 'a storm', environmentId: 'sweetgrass_coulee', world: { secrets: [secret(STORM)] } });
    ritual.stage = 'at-fire';
    setPresence(ritual, { seated: true });
    while (sinceBegan(ritual.discovery, 'the_storm') === null) stepRitual(ritual, SIM_DT);
    while (!ritual.weather.line) stepRitual(ritual, SIM_DT);
    expect(sinceBegan(ritual.discovery, 'the_storm')).toBeCloseTo(20, 1);
    const { from, strongMs, stillS } = ritual.weather.line;
    expect(Math.abs(angleDelta(from, farStorm(stormWay(ritual), 20).way))).toBeLessThan(1e-6);
    expect([strongMs, stillS]).toEqual([GUST.strongMs, GUST.stillS]);
  });

  it('has the night to itself: nothing else is heard from a long way off until it has gone', () => {
    const train = { id: 'a_train', label: 'A train', weight: 1, minGapSeconds: 60 };
    const ritual = createRitual({ campsiteSeed: 'a storm', environmentId: 'sweetgrass_coulee', world: { secrets: [secret(STORM)], place: { distant: [train] } } });
    ritual.stage = 'at-fire';
    setPresence(ritual, { seated: true });
    while (sinceBegan(ritual.discovery, 'the_storm') === null) stepRitual(ritual, SIM_DT);
    ritual.place.untilDistant = 5;
    while (sinceBegan(ritual.discovery, 'the_storm') !== null) {
      stepRitual(ritual, SIM_DT);
      expect(ritual.place.heard).toBe(null);
    }
    let after = 0;
    for (; !ritual.place.heard && after < 60; after += SIM_DT) stepRitual(ritual, SIM_DT);
    expect(after).toBeGreaterThan(20);
    expect(after).toBeLessThan(30);
  });
});
