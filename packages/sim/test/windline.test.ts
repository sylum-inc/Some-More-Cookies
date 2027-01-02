/**
 * A line of wind, which is somewhere before it is here.
 *
 * Three campsites say that it can be watched on its way, and one of them that it
 * can be heard for exactly two seconds first. None of that means anything unless
 * the wind is in one place and not yet in another.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/rng.js';
import { SIM_DT } from '../src/types.js';
import { LINE_LASTS, bringTheWind, createWeather, stepWeather, windAt, type WeatherProfile, type WeatherState } from '../src/weather.js';

const OPEN: WeatherProfile = { id: 'open', weights: { clear: 1 }, baseTempC: 8, baseWind: 2, exposure: 0.7, skyEventChance: 0, skyEvents: [], transitionSeconds: 9999 };

/** An evening, and so many seconds of it. */
function evening(): { weather: WeatherState; after: (seconds: number, each?: (t: number) => void) => void } {
  const weather = createWeather(OPEN, new Rng(4));
  const rng = new Rng(5);
  return {
    weather,
    after: (seconds, each) => {
      for (let t = SIM_DT; t <= seconds; t += SIM_DT) {
        stepWeather(weather, SIM_DT, rng);
        each?.(t);
      }
    },
  };
}

describe('a line of wind', () => {
  it('gets to the fire when it said it would, and to anywhere on its way before that', () => {
    const { weather, after } = evening();
    const { from } = bringTheWind(weather, { inS: 6, strongMs: 6 });
    // Forty metres out to meet it, the fire, and forty metres behind that.
    const places = [40, 0, -40].map((metres) => ({ x: Math.cos(from) * metres, z: Math.sin(from) * metres, metres, there: NaN }));
    after(16, (t) => {
      for (const place of places) {
        const gust = windAt(weather, place.x, place.z) - (weather.windSpeed - weather.gustMs);
        if (Number.isNaN(place.there) && gust > 0.02) place.there = t;
      }
    });
    for (const { metres, there } of places) expect(there, `${metres} m out`).toBeCloseTo(6 - metres / 9, 1);
  });

  it('is as strong as it is meant to be once it is there, and gone when it has gone', () => {
    const [one, other] = [evening(), evening()];
    bringTheWind(one.weather, { inS: 2, strongMs: 5.5 });
    let most = 0;
    one.after(2 + LINE_LASTS.goneS + 8, () => (most = Math.max(most, one.weather.gustMs)));
    other.after(2 + LINE_LASTS.goneS + 8);
    expect(most).toBeCloseTo(5.5, 6);
    expect(one.weather.gustMs).toBe(0);
    expect(one.weather.line).toBeNull();
    // And it has left nothing behind it: this is the night it would have been.
    expect(one.weather.windSpeed).toBeCloseTo(other.weather.windSpeed, 9);
    expect(windAt(other.weather, 30, -12)).toBe(other.weather.windSpeed);
  });

  it('comes from where the wind is coming from', () => {
    const { weather } = evening();
    weather.windDirection = 1;
    const { from } = bringTheWind(weather, { inS: 3, strongMs: 4 });
    expect(Math.cos(from - 1)).toBeCloseTo(-1, 9);
  });
});
