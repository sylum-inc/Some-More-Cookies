/**
 * The aurora, the far storm, the moonbow and the shower.
 *
 * All four were described and never drawn, and nothing asked when they came: a
 * campsite could be having an aurora at noon. These hold what the campsites
 * say of them: never by day, up slowly and away slowly, and the radio first.
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEATHER_PROFILE,
  SIM_DT,
  alongMeteor,
  createPlace,
  createRadio,
  createRng,
  createStargazing,
  createWeather,
  drainStargazingEvents,
  farLightning,
  moonForABow,
  moonState,
  receptionAt,
  setRadioPower,
  skyEventSeen,
  stepPlace,
  stepStargazing,
  stepWeather,
  type MeteorWay,
  type SkyEvent,
  type WeatherProfile,
  type WeatherState,
} from '../src/index.js';

const NEW_ENGLAND = [44, -73] as const;

const clearWith = (...skyEvents: SkyEvent[]): WeatherProfile => ({ ...DEFAULT_WEATHER_PROFILE, weights: { clear: 1 }, skyEventChance: 1, skyEvents });

/** One of them from beginning to end, a tick at a time. */
function having(event: SkyEvent, onTick: (weather: WeatherState, seconds: number) => void, over: Partial<WeatherState> = {}): number {
  const weather = createWeather(clearWith(event), createRng(4));
  const rng = createRng(9);
  Object.assign(weather, { skyEvent: event, skyEventAge: 0, skyEventSeconds: 240 }, over);
  let t = 0;
  for (; weather.skyEvent !== 'none' && t < 900; t += SIM_DT) {
    stepWeather(weather, SIM_DT, rng);
    onTick(weather, t);
  }
  return t;
}

describe('when there is something in the sky', () => {
  it('is never by day', () => {
    const rng = createRng(12);
    const weather = createWeather(clearWith('aurora', 'heat-lightning', 'meteor-shower'), rng);
    weather.darkness = 0;
    for (let t = 0; t < 3600; t += 0.25) {
      stepWeather(weather, 0.25, rng);
      expect(weather.skyEvent).toBe('none');
    }
    weather.darkness = 1;
    let came = 0;
    for (let t = 0; t < 3600; t += 0.25) {
      stepWeather(weather, 0.25, rng);
      if (weather.skyEvent !== 'none') came++;
    }
    expect(came, 'and it does come by night').toBeGreaterThan(400);
  });

  it('is only a moonbow with a moon to make it', () => {
    const rng = createRng(3);
    const weather = createWeather(clearWith('moonbow', 'aurora'), rng);
    weather.bowMoon = 0;
    const seen = new Set<SkyEvent>();
    for (let t = 0; t < 20_000; t += 0.25) {
      stepWeather(weather, 0.25, rng);
      seen.add(weather.skyEvent);
    }
    expect([...seen].sort()).toEqual(['aurora', 'none']);
  });

  it.each(['aurora', 'heat-lightning', 'moonbow', 'meteor-shower'] as const)('comes up and goes, and never just starts: %s', (event) => {
    let last = 0;
    let most = 0;
    const lasted = having(event, ({ skyShow }) => {
      expect(Math.abs(skyShow - last)).toBeLessThan(0.004);
      last = skyShow;
      most = Math.max(most, skyShow);
    });
    expect(last).toBeLessThan(0.01);
    expect(most).toBeGreaterThan(0.75);
    expect(lasted).toBeCloseTo(240, 0);
  });

  it('is gone within a minute of the morning', () => {
    for (const event of ['aurora', 'heat-lightning', 'meteor-shower'] as const) {
      expect(having(event, (weather, t) => (weather.darkness = t > 100 ? 0.4 : 1)), event).toBeLessThan(145);
    }
  });

  it('is not anything to remark on until there is enough of it to see', () => {
    let first: number | null = null;
    having('aurora', (weather, t) => {
      if (first === null && skyEventSeen(weather) === 'aurora') first = t;
    });
    expect(first).toBeGreaterThan(25);
    expect(first).toBeLessThan(70);
  });
});

describe('an aurora on the radio', () => {
  it('is heard before it is seen, and the two rise and fall together', () => {
    let heard: number | null = null;
    let seen: number | null = null;
    const both: [number, number][] = [];
    having('aurora', ({ skyNoise, skyShow }, t) => {
      if (heard === null && skyNoise > 0.1) heard = t;
      if (seen === null && skyShow > 0.02) seen = t;
      if (t > 70 && t < 190) both.push([skyNoise, skyShow]);
    });
    expect(seen! - heard!).toBeGreaterThan(12);
    // "Slow rising and falling swells that track the aurora exactly."
    for (const [noise, show] of both) expect(noise).toBeCloseTo(show, 6);
    const levels = both.map(([noise]) => noise);
    expect(Math.max(...levels) - Math.min(...levels), 'and there are swells').toBeGreaterThan(0.2);
  });

  const listening = (band: 'fm' | 'shortwave') => {
    const radio = createRadio({ stations: [], baseReception: 0.5, receptionNote: '', betweenStations: '' }, { campsiteSeed: 'sky' });
    setRadioPower(radio, true);
    radio.band = band;
    return radio;
  };
  const quiet = { precipitation: 0, windSpeed: 1, fog: 0, cloudCover: 0 };

  it('goes on top of a dial that is hissing as hard as it can', () => {
    const radio = listening('shortwave');
    const before = receptionAt(radio, { weather: quiet });
    const during = receptionAt(radio, { weather: { ...quiet, skyEvent: 'aurora', skyNoise: 0.9 } });
    expect(before.lift).toBe(0);
    expect(during.hiss).toBe(before.hiss);
    expect(during.lift).toBeGreaterThan(0.55);
    expect(receptionAt(listening('fm'), { weather: { ...quiet, skyEvent: 'aurora', skyNoise: 0.9 } }).lift).toBeLessThan(0.4);
  });

  it('crackles when a far storm flickers, and at no other time', () => {
    const flashes: number[] = [];
    having('heat-lightning', (weather) => {
      if (weather.skyEventAge < 40 || weather.skyEventSeconds < 40) return;
      const { bright } = farLightning(weather.elapsed);
      expect(weather.skyNoise > 0.05).toBe(bright * weather.skyShow > 0.05);
      flashes.push(weather.skyNoise);
    });
    expect(Math.max(...flashes)).toBeGreaterThan(0.6);
    // "Whenever the horizon flickers", and most of the time it does not.
    expect(flashes.filter((noise) => noise < 0.05).length / flashes.length).toBeGreaterThan(0.75);
  });
});

describe('a storm eighty kilometres off', () => {
  it('never flashes more than three times in a second', () => {
    const at: number[] = [];
    let was = 0;
    let odd = 0;
    for (let t = 0; t < 3600; t += SIM_DT) {
      const { bright, where } = farLightning(t);
      if (!(bright >= 0 && bright <= 1 && Math.abs(where) <= 1)) odd++;
      if (bright > was + 0.1) at.push(t);
      was = bright;
    }
    expect(odd).toBe(0);
    expect(at.length, 'it hardly ever does').toBeGreaterThan(900);
    for (let i = 3; i < at.length; i++) expect(at[i]! - at[i - 3]!).toBeGreaterThan(1);
  });

  it('is what the thunder at the coulee comes from', () => {
    const thunder = { id: 'far_thunder', label: 'Thunder', weight: 5, minGapSeconds: 60, note: 'After the flash.', during: 'heat-lightning' } as const;
    const heardWith = (skyEvent: SkyEvent): number => {
      const place = createPlace();
      const rng = createRng(6);
      let heard = 0;
      for (let t = 0; t < 1800; t += 0.25) {
        const now = { elapsed: t, deepNight: false, temperatureC: 14, windSpeed: 1, precipitation: 0, fireHarried: false, skyEvent };
        stepPlace(place, { distant: [thunder] }, now, 0.25, rng);
        if (place.heard) heard++;
      }
      return heard;
    };
    expect(heardWith('none')).toBe(0);
    expect(heardWith('heat-lightning')).toBeGreaterThan(3);
  });
});

describe('a moon for a bow', () => {
  const on = (day: number, utcHour: number) => moonState(new Date(Date.UTC(2026, 11, day) + utcHour * 3600e3), ...NEW_ENGLAND);

  it('is full, or nearly, and low', () => {
    // Full on the 24th. An hour after it comes up, and then in the middle of the night.
    expect(moonForABow(on(23, 22.8))).toBeGreaterThan(0.9);
    expect(moonForABow(on(24, 5)), 'high up').toBe(0);
    expect(moonForABow(on(23, 18)), 'not up yet').toBe(0);
    expect(moonForABow(on(9, 22)), 'new').toBe(0);
  });
});

describe('a shower', () => {
  const MIDNIGHT = Date.UTC(2026, 2, 18, 5);

  /** Ten minutes of sky with that much of a shower in it, and every meteor there was, as it lit. */
  const watch = (meteorShowerBoost: number) => {
    const state = createStargazing({ epochMs: MIDNIGHT, latitudeDeg: 44, longitudeDeg: -73, skyOpenness: 0.95 });
    const rng = createRng(77);
    const lit: { azimuth: number; altitude: number; heading: number }[] = [];
    for (let t = 0; t < 600; t += SIM_DT) {
      stepStargazing(state, SIM_DT, { cloudCover: 0.05, meteorShowerBoost }, rng);
      for (const meteor of state.meteors) if (meteor.age <= SIM_DT * 1.5) lit.push({ ...meteor });
    }
    drainStargazingEvents(state);
    return lit;
  };

  it('is a great many more than an ordinary night has', () => {
    const [ordinary, shower] = [watch(0).length, watch(1).length];
    expect(ordinary).toBeLessThan(12);
    expect(shower).toBeGreaterThan(90);
  });

  const way = ({ azimuth, altitude }: { azimuth: number; altitude: number }): [number, number, number] => [Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), Math.cos(azimuth) * Math.cos(altitude)];
  const apart = (a: readonly number[], b: readonly number[]): number => Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!));

  it('all comes away from one point', () => {
    const from = way({ azimuth: (Math.floor(MIDNIGHT / 864e5) * 2.399) % (Math.PI * 2), altitude: 0.9 });
    for (const meteor of watch(1)) {
      expect(apart(way(alongMeteor(meteor, 0.01)), from)).toBeGreaterThan(apart(way(meteor), from) + 0.0095);
    }
  });

  it('goes straight, however high up it is', () => {
    // It went along on one bearing, which bends, and near the top of the sky it went round in a hoop.
    for (const [azimuth, altitude, heading] of [[0.4, 0.2, 0.3], [2, 1.2, 0.1], [-1, 1.45, 1.4], [3, 0.7, -2.2]] as const) {
      const start = { azimuth, altitude, heading };
      const [a, b, c] = [way(start), way(alongMeteor(start, 0.6)), way(alongMeteor(start, 1.2))];
      expect(apart(a, b)).toBeCloseTo(0.6, 6);
      expect(apart(a, c), 'and not back round').toBeCloseTo(1.2, 6);
      // A step at a time is the same way as all at once, and back again is where it was.
      let at: MeteorWay = start;
      for (let i = 0; i < 60; i++) at = alongMeteor(at, 0.02);
      expect(apart(way(at), c)).toBeLessThan(1e-6);
      expect(apart(way(alongMeteor(at, -1.2)), a)).toBeLessThan(1e-6);
    }
  });

  it('is still one under a full moon', () => {
    const state = createStargazing({ epochMs: Date.UTC(2026, 11, 24, 5), latitudeDeg: 44, longitudeDeg: -73, skyOpenness: 0.95 });
    const rng = createRng(8);
    let lit = 0;
    for (let t = 0; t < 600; t += SIM_DT) {
      stepStargazing(state, SIM_DT, { cloudCover: 0.05, meteorShowerBoost: 1 }, rng);
      lit += state.meteors.filter(({ age }) => age <= SIM_DT * 1.5).length;
    }
    expect(state.sky.starVisibility).toBeLessThan(0.5);
    // The moon came off it twice, and there were five a minute in the whole of the sky.
    expect(lit).toBeGreaterThan(110);
  });
});
