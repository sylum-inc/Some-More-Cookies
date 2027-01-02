import { describe, expect, it } from 'vitest';
import {
  RADIO_BANDS,
  availableBands,
  createRadio,
  currentSegment,
  describeReception,
  dialAt,
  drainRadioEvents,
  drawnByLot,
  isAlwaysThere,
  placeOnDial,
  planBands,
  programmeSegment,
  receptionAt,
  segmentAgo,
  segmentProgress,
  selectivity,
  setBand,
  setRadioPower,
  stationSignals,
  stepRadio,
  tuneTo,
  tuneToStation,
  turnDial,
  upcomingSegments,
  type RadioBlock,
  type RadioCode,
  type RadioConditions,
  type RadioProfileSpec,
  type RadioState,
  type RadioStationSpec,
  type RadioWeather,
} from '../src/radio.js';
import { Rng } from '../src/rng.js';
import { SIM_DT } from '../src/types.js';

/**
 * A dial in the shape the content package emits — `RadioProfile` from
 * `@somemore/content` has exactly these fields, including the wide-band
 * oddities the catalogue actually uses (a weather station up at 162 MHz "on
 * FM", a beacon down at 310 "on AM", shortwave in kHz).
 */
const PROFILE: RadioProfileSpec = {
  stations: [
    { id: 'khol_887', dial: 88.7, band: 'fm', name: 'KHOL — Night Service', character: 'lofi', reception: 0.82, note: '' },
    { id: 'forest_net', dial: 91.3, band: 'fm', name: 'Forest Net Repeater', character: 'environmental', reception: 0.64, note: '' },
    { id: 'neighbour', dial: 91.55, band: 'fm', name: 'A very large transmitter', character: 'community', reception: 0.95, note: '' },
    { id: 'gap_signal', dial: 104.1, band: 'fm', name: 'Unlabelled carrier', character: 'strange', reception: 0.42, note: '' },
    { id: 'noaa', dial: 162.475, band: 'fm', name: 'Mountain Forecast', character: 'weather-service', reception: 0.8, note: '' },
    { id: 'wcrk_1490', dial: 1490, band: 'am', name: 'WCRK 1490', character: 'community', reception: 0.4, note: '' },
    { id: 'ndb_310', dial: 310, band: 'am', name: 'NDB — three letters', character: 'environmental', reception: 0.85, note: '' },
    { id: 'sw_6840', dial: 6840, band: 'shortwave', name: '6840 kHz', character: 'strange', reception: 0.28, note: '' },
  ],
  baseReception: 0.7,
  receptionNote: '',
  betweenStations: 'Soft pink hiss with a faint 60-cycle hum.',
};

const CODES: Readonly<Record<string, readonly RadioCode[]>> = {
  gap_signal: [
    { id: 'five_groups', kind: 'numbers', text: 'four seven nine one two', frequency: 0.6 },
    { id: 'callsign', kind: 'callsign', text: 'a callsign, once', frequency: 0.3 },
  ],
};

const CLEAR: RadioWeather = { precipitation: 0, windSpeed: 0.6, fog: 0.05, cloudCover: 0.1 };
const STORM: RadioWeather = { precipitation: 1, windSpeed: 7.5, fog: 0.3, cloudCover: 1 };

function radio(overrides: Parameters<typeof createRadio>[1] = { campsiteSeed: 7 }): RadioState {
  const state = createRadio(PROFILE, overrides);
  setRadioPower(state, true);
  return state;
}

function advance(state: RadioState, seconds: number, conditions: RadioConditions = {}): void {
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) stepRadio(state, SIM_DT, conditions);
}

describe('band plans', () => {
  it('widens each band to hold every station the content places on it', () => {
    const plans = planBands(PROFILE);
    expect(plans.fm.max).toBeGreaterThanOrEqual(162.475);
    expect(plans.am.min).toBeLessThanOrEqual(310);
    expect(plans.shortwave.max).toBeGreaterThanOrEqual(6840);
    expect(availableBands(PROFILE)).toEqual(['fm', 'am', 'shortwave']);
  });

  it('clamps the dial to the band and moves it by knob turns', () => {
    const state = radio();
    tuneTo(state, -500);
    expect(state.dial).toBeCloseTo(state.bands.fm.min, 6);
    tuneTo(state, 1e9);
    expect(state.dial).toBeCloseTo(state.bands.fm.max, 6);
    const before = state.dial;
    turnDial(state, -1);
    expect(state.dial).toBeLessThan(before);
  });
});

describe('the dial', () => {
  const plans = planBands(PROFILE);

  it('has a scale for what there is, and none for what lies between', () => {
    // The one at home, and a stretch of it round the forecast at 162 megahertz. Not the fifty between them.
    expect(plans.fm.parts.map(({ from, to }) => [from, to])).toEqual([[87.5, 108], [expect.closeTo(161.515, 3), expect.closeTo(163.435, 3)]]);
    expect(plans.am.parts.map(({ from, to }) => [from, to])).toEqual([[274, 346], [520, 1710]]);
    // And shortwave is not from one end of the world to the other.
    expect(plans.shortwave.max - plans.shortwave.min).toBeLessThan(500);
    for (const band of RADIO_BANDS) {
      const { parts, min, max } = plans[band];
      expect([parts[0]!.left, parts[parts.length - 1]!.right, parts[0]!.from, parts[parts.length - 1]!.to]).toEqual([0, 1, min, max]);
      // Side by side, and each of them wide enough to have a number on it.
      parts.forEach(({ left, right }, i) => {
        expect(right - left).toBeGreaterThan(0.1);
        if (i > 0) expect(left).toBe(parts[i - 1]!.right);
      });
    }
  });

  it('is one stretch where two of them are close together', () => {
    const near = { ...PROFILE, stations: [...PROFILE.stations, { ...PROFILE.stations[4]!, id: 'next_door', dial: 162.55 }] };
    expect(planBands(near).fm.parts).toHaveLength(2);
  });

  it('knows where on the glass everything is, and what is at each place on it', () => {
    for (const band of RADIO_BANDS) {
      for (const { from, to } of plans[band].parts) {
        for (const dial of [from + 0.001, (from + to) / 2, to]) expect(dialAt(plans[band], placeOnDial(plans[band], dial))).toBeCloseTo(dial, 6);
      }
      for (let place = 0; place < 1; place += 0.07) expect(placeOnDial(plans[band], dialAt(plans[band], place))).toBeCloseTo(place, 6);
    }
  });

  it('turns as far on one band as on another: by the width of a station', () => {
    for (const band of RADIO_BANDS) {
      const state = radio();
      setBand(state, band);
      const { halfWidth } = state.bands[band];
      const before = state.dial;
      turnDial(state, 1);
      expect(state.dial - before, band).toBeCloseTo(halfWidth, 6);
      turnDial(state, -2.5);
      expect(state.dial - before, band).toBeCloseTo(halfWidth * -1.5, 6);
    }
  });

  it('goes from the end of one scale to the beginning of the next, and back', () => {
    const state = radio();
    const [home, forecast] = plans.fm.parts;
    tuneTo(state, 107.9);
    turnDial(state, 2);
    expect(state.dial).toBeCloseTo(forecast!.from + 2 * 0.16 - 0.1, 6);
    turnDial(state, -2);
    expect(state.dial).toBeCloseTo(107.9, 6);
    turnDial(state, 1e6);
    expect(state.dial).toBe(forecast!.to);
    turnDial(state, -1e6);
    expect(state.dial).toBe(home!.from);
    // And nobody can be where there is no scale.
    tuneTo(state, 130);
    expect(state.dial).toBe(108);
    tuneTo(state, 150);
    expect(state.dial).toBe(forecast!.from);
  });

  it('leaves the needle where it is when another band is pressed', () => {
    const state = radio();
    for (const place of [0.1, 0.5, 0.93]) {
      tuneTo(state, dialAt(plans.fm, place));
      for (const band of ['am', 'shortwave', 'fm'] as const) {
        setBand(state, band);
        expect(placeOnDial(state.bands[band], state.dial), `${band} at ${place}`).toBeCloseTo(place, 6);
      }
    }
  });
});

describe('a set that is on to something', () => {
  const offBy = (state: RadioState, dial: number): number => Math.abs(state.dial + state.drift - dial) / state.bands[state.band].halfWidth;

  it('eases itself the rest of the way, once nobody is turning it', () => {
    const state = radio();
    tuneTo(state, 88.7 + 0.18);
    advance(state, 0.2);
    expect(offBy(state, 88.7)).toBeGreaterThan(1);
    advance(state, 2);
    expect(offBy(state, 88.7)).toBeLessThan(0.02);
    // And stays with them, though the set wanders.
    for (let minute = 0; minute < 20; minute++) {
      advance(state, 60);
      expect(offBy(state, 88.7)).toBeLessThan(0.05);
    }
    expect(state.reception.stationId).toBe('khol_887');
  });

  it('does not go looking', () => {
    const state = radio();
    for (const off of [-2, 2]) {
      tuneTo(state, 88.7 + off * 0.16);
      const before = state.dial;
      advance(state, 10);
      expect(state.dial).toBe(before);
    }
  });

  it('is not in anybody\u2019s way while they are turning it', () => {
    const state = radio();
    tuneTo(state, 88.3);
    for (let i = 0; i < 40; i++) {
      const before = state.dial;
      turnDial(state, 0.1);
      advance(state, 0.1);
      expect(state.dial - before).toBeCloseTo(0.016, 6);
    }
  });

  it('has nobody to hold on to when it is off', () => {
    const state = radio();
    tuneTo(state, 88.8);
    advance(state, 0.1);
    setRadioPower(state, false);
    advance(state, 5);
    expect(state.dial).toBe(88.8);
  });
});

describe('analogue tuning', () => {
  it('falls off with distance from the centre frequency', () => {
    const centre = selectivity(0, 0.16);
    const edge = selectivity(0.16, 0.16);
    const far = selectivity(0.8, 0.16);
    expect(centre).toBeGreaterThan(edge);
    expect(edge).toBeGreaterThan(far);
    expect(centre).toBeCloseTo(1, 1);
    expect(far).toBeLessThan(0.1);
  });

  it('is selective: half a channel off already costs you the station', () => {
    const state = radio();
    tuneToStation(state, 'khol_887');
    stepRadio(state, SIM_DT);
    const onStation = receptionAt(state);
    expect(onStation.stationId).toBe('khol_887');
    expect(onStation.clarity).toBeGreaterThan(0.4);
    expect(onStation.hiss).toBeLessThan(0.5);

    tuneTo(state, 88.7 + 0.5);
    const offStation = receptionAt(state);
    expect(offStation.clarity).toBeLessThan(onStation.clarity * 0.35);
    expect(offStation.hiss).toBeGreaterThan(onStation.hiss);
    expect(offStation.betweenStations).toBe(true);
  });

  it('is nothing but hiss in an empty stretch of dial', () => {
    const state = radio();
    tuneTo(state, 98.4);
    stepRadio(state, SIM_DT);
    expect(state.reception.stationId).toBeNull();
    expect(state.reception.hiss).toBeGreaterThan(0.6);
    expect(describeReception(state)).toBe(PROFILE.betweenStations);
  });

  it('lets a strong neighbour bleed into a weaker station', () => {
    const state = radio();
    tuneToStation(state, 'forest_net');
    stepRadio(state, SIM_DT);
    const crowded = receptionAt(state);
    expect(crowded.bleed).toBeGreaterThan(0.05);
    expect(crowded.bleedFromId).toBe('neighbour');

    // The same station quality, alone on the dial, comes through cleaner.
    const isolated = createRadio(
      { ...PROFILE, stations: PROFILE.stations.filter((s) => s.id !== 'neighbour') },
      { campsiteSeed: 7 },
    );
    setRadioPower(isolated, true);
    tuneToStation(isolated, 'forest_net');
    stepRadio(isolated, SIM_DT);
    const alone = receptionAt(isolated);
    expect(alone.bleed).toBeLessThan(crowded.bleed);
    expect(alone.clarity).toBeGreaterThan(crowded.clarity);
  });

  it('reports detune so the dial can whistle', () => {
    const state = radio();
    tuneTo(state, 88.6);
    const low = receptionAt(state);
    tuneTo(state, 88.8);
    const high = receptionAt(state);
    expect(Math.sign(low.detune)).toBe(-Math.sign(high.detune));
  });

  it('carries no signal at all when it is switched off', () => {
    const state = radio();
    tuneToStation(state, 'khol_887');
    stepRadio(state, SIM_DT);
    expect(state.reception.stationId).toBe('khol_887');
    setRadioPower(state, false);
    stepRadio(state, SIM_DT);
    expect(state.reception.stationId).toBeNull();
    expect(describeReception(state)).toBe('');
  });

  it('keeps bands separate', () => {
    const state = radio();
    setBand(state, 'am');
    tuneTo(state, 1490);
    stepRadio(state, SIM_DT);
    expect(state.reception.stationId).toBe('wcrk_1490');
    expect(stationSignals(state).every((signal) => signal.station.band === 'am')).toBe(true);
  });
});

describe('weather', () => {
  it('degrades reception and raises the noise floor', () => {
    const clear = radio();
    tuneToStation(clear, 'khol_887');
    advance(clear, 5, { weather: CLEAR });
    const stormy = radio();
    tuneToStation(stormy, 'khol_887');
    advance(stormy, 5, { weather: STORM });

    expect(stormy.reception.clarity).toBeLessThan(clear.reception.clarity);
    expect(stormy.reception.hiss).toBeGreaterThan(clear.reception.hiss);
  });

  it('hurts line-of-sight FM more than ground-wave AM', () => {
    const fm = radio();
    tuneToStation(fm, 'khol_887');
    advance(fm, 3, { weather: CLEAR });
    const fmClear = fm.reception.strength;
    advance(fm, 3, { weather: STORM });
    const fmStorm = fm.reception.strength;

    const am = radio();
    setBand(am, 'am');
    tuneToStation(am, 'ndb_310');
    advance(am, 3, { weather: CLEAR });
    const amClear = am.reception.strength;
    advance(am, 3, { weather: STORM });
    const amStorm = am.reception.strength;

    expect(fmStorm / fmClear).toBeLessThan(amStorm / amClear);
  });

  it('lets machinery hum ride on the signal without killing it', () => {
    const state = radio();
    tuneToStation(state, 'khol_887');
    advance(state, 2, { machineNoise: 0.9 });
    expect(state.reception.hum).toBeGreaterThan(0.5);
    expect(state.reception.stationId).toBe('khol_887');
  });
});

describe('procedural programming', () => {
  it('generates the same schedule for the same seed and a different one otherwise', () => {
    const a = createRadio(PROFILE, { campsiteSeed: 'pine_hollow' });
    const b = createRadio(PROFILE, { campsiteSeed: 'pine_hollow' });
    const c = createRadio(PROFILE, { campsiteSeed: 'lantern_mesa' });
    setRadioPower(a, true);
    setRadioPower(b, true);
    setRadioPower(c, true);
    advance(a, 600);
    advance(b, 600);
    advance(c, 600);
    expect(currentSegment(a, 'khol_887')).toEqual(currentSegment(b, 'khol_887'));
    expect(segmentProgress(a, 'khol_887')).toBeCloseTo(segmentProgress(b, 'khol_887'), 9);
    expect(currentSegment(a, 'khol_887')).not.toEqual(currentSegment(c, 'khol_887'));
  });

  it('keeps broadcasting while you are tuned elsewhere — it has moved on, not restarted', () => {
    const listener = radio();
    const control = radio();
    tuneToStation(listener, 'khol_887');
    tuneToStation(control, 'khol_887');

    advance(listener, 60);
    advance(control, 60);
    const early = currentSegment(listener, 'khol_887');
    expect(early).not.toBeNull();

    // Wander off down the dial for five minutes.
    tuneTo(listener, 98.4);
    advance(listener, 300);
    advance(control, 300);
    tuneToStation(listener, 'khol_887');
    stepRadio(listener, SIM_DT);
    stepRadio(control, SIM_DT);

    const late = currentSegment(listener, 'khol_887');
    expect(late).not.toBeNull();
    // Same place in the broadcast as if you had never left...
    expect(late).toEqual(currentSegment(control, 'khol_887'));
    expect(segmentProgress(listener, 'khol_887')).toBeCloseTo(segmentProgress(control, 'khol_887'), 9);
    // ...and definitely not back at the start.
    expect((late as { index: number }).index).toBeGreaterThan((early as { index: number }).index);
  });

  it('starts stations mid-programme when the player switches on', () => {
    const fresh = createRadio(PROFILE, { campsiteSeed: 7 });
    const late = createRadio(PROFILE, { campsiteSeed: 7, startOffsetSeconds: 5400 });
    const a = currentSegment(fresh, 'khol_887');
    const b = currentSegment(late, 'khol_887');
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect((b as { index: number }).index).toBeGreaterThan((a as { index: number }).index);
  });

  it('gives each character its own kind of night', () => {
    const kinds = (stationId: string): Record<string, number> => {
      const station = PROFILE.stations.find((s) => s.id === stationId);
      expect(station).toBeDefined();
      const counts: Record<string, number> = {};
      for (let i = 0; i < 200; i++) {
        const segment = programmeSegment(station as (typeof PROFILE.stations)[number], 1234, i);
        counts[segment.kind] = (counts[segment.kind] ?? 0) + 1;
      }
      return counts;
    };
    const lofi = kinds('khol_887');
    const service = kinds('noaa');
    const strange = kinds('gap_signal');
    // Music station is mostly music; the weather service never plays any.
    expect(lofi['music-bed'] ?? 0).toBeGreaterThan(100);
    expect(service['music-bed'] ?? 0).toBe(0);
    expect(service['spoken'] ?? 0).toBeGreaterThan(100);
    // The strange one is mostly dead air and carrier.
    expect((strange['carrier'] ?? 0) + (strange['silence'] ?? 0)).toBeGreaterThan(60);
    expect(lofi['ident'] ?? 0).toBeGreaterThan(0);
  });

  it('announces segments to the audio engine, and can look ahead for it', () => {
    const state = radio();
    tuneToStation(state, 'khol_887');
    let segments = 0;
    let locked = 0;
    for (let i = 0; i < Math.round(1800 / SIM_DT); i++) {
      stepRadio(state, SIM_DT);
      for (const event of drainRadioEvents(state)) {
        if (event.kind === 'segment') segments++;
        if (event.kind === 'locked') locked++;
      }
    }
    expect(locked).toBe(1);
    expect(segments).toBeGreaterThan(3);
    const upcoming = upcomingSegments(state, 'khol_887', 3);
    expect(upcoming).toHaveLength(3);
    const current = currentSegment(state, 'khol_887');
    expect(upcoming[0]?.index).toBe((current as { index: number }).index + 1);
  });

  it('fires locked and lost as the player tunes across a station', () => {
    const state = radio();
    tuneToStation(state, 'khol_887');
    advance(state, 2);
    let events = drainRadioEvents(state);
    expect(events.some((event) => event.kind === 'locked')).toBe(true);
    tuneTo(state, 96);
    advance(state, 1);
    events = drainRadioEvents(state);
    expect(events.some((event) => event.kind === 'lost')).toBe(true);
  });
});

describe('codes and clues', () => {
  it('are optional: a station with no codes never carries one', () => {
    const state = radio();
    tuneToStation(state, 'gap_signal');
    let codes = 0;
    for (let i = 0; i < Math.round(7200 / SIM_DT); i++) {
      stepRadio(state, SIM_DT);
      codes += drainRadioEvents(state).filter((event) => event.kind === 'code').length;
    }
    expect(codes).toBe(0);
    // And the station behaved perfectly normally without them.
    expect(currentSegment(state, 'gap_signal')).not.toBeNull();
  });

  it('ride on a broadcast when the campsite has them', () => {
    const state = createRadio(PROFILE, { campsiteSeed: 7, codes: CODES });
    setRadioPower(state, true);
    tuneToStation(state, 'gap_signal');
    const heard: string[] = [];
    for (let i = 0; i < Math.round(7200 / SIM_DT); i++) {
      stepRadio(state, SIM_DT);
      for (const event of drainRadioEvents(state)) {
        if (event.kind === 'code' && event.code) heard.push(event.code.id);
      }
    }
    expect(heard.length).toBeGreaterThan(0);
    for (const id of heard) expect(['five_groups', 'callsign']).toContain(id);
  });

  it('is not heard when the station is not actually coming through', () => {
    const state = createRadio(PROFILE, { campsiteSeed: 7, codes: CODES });
    setRadioPower(state, true);
    tuneTo(state, 104.1 + 1.2);
    let codes = 0;
    for (let i = 0; i < Math.round(3600 / SIM_DT); i++) {
      stepRadio(state, SIM_DT);
      codes += drainRadioEvents(state).filter((event) => event.kind === 'code').length;
    }
    expect(codes).toBe(0);
  });
});

describe('a station that says what it plays', () => {
  const night = {
    id: 'the_long_night', dial: 107.3, band: 'fm', name: 'The Long Night', character: 'lofi', reception: 0.9, note: '',
    plays: [
      { sounds: 'slow-trio', forS: [150, 220], said: 'a slow trio' },
      { sounds: 'between-records', forS: [4, 7], said: 'the next record being put on' },
      { sounds: 'talk', forS: [5, 7], said: 'its name, once', says: [['pleased', 'The Long Night.']] },
    ],
  } as const;
  const profile: RadioProfileSpec = { ...PROFILE, stations: [...PROFILE.stations, night] };

  it('plays those one after the other, and then begins again, each time with another record', () => {
    const programme = [...Array(9).keys()].map((index) => programmeSegment(night, 5, index));
    expect(programme.map(({ sounds }) => sounds)).toEqual(Array(3).fill(['slow-trio', 'between-records', 'talk']).flat());
    expect(programme.map(({ label }) => label).slice(0, 3)).toEqual(night.plays.map(({ said }) => said));
    programme.forEach(({ durationSeconds }, i) => {
      const [least, most] = night.plays[i % 3]!.forS;
      expect(durationSeconds).toBeGreaterThanOrEqual(least);
      expect(durationSeconds).toBeLessThanOrEqual(most);
    });
    expect(new Set(programme.map(({ seed }) => seed)).size).toBe(9);
    // And one that does not say goes by what it is like, as it always has.
    expect(programmeSegment(PROFILE.stations[0]!, 5, 1).sounds).toBeNull();
  });

  it('can be asked what it was playing a while ago, and how far into that it was', () => {
    const state = createRadio(profile, { campsiteSeed: 3, startOffsetSeconds: 900 });
    const then = { index: currentSegment(state, night.id)!.index, into: segmentProgress(state, night.id) };
    for (const seconds of [4, 200]) {
      advance(state, seconds === 4 ? 4 : 196);
      const was = segmentAgo(state, night.id, seconds)!;
      expect(was.segment.index).toBe(then.index);
      expect(was.into).toBeCloseTo(then.into, 3);
    }
    // And no further back than the beginning.
    expect(segmentAgo(state, night.id, 1e6)).toMatchObject({ segment: { index: 0 }, into: 0 });
    expect(segmentAgo(state, 'nobody', 4)).toBeNull();
  });
});

describe('what somebody says on the radio', () => {
  const talks = (more: Partial<RadioBlock> = {}): RadioStationSpec => ({
    id: 'gauges', dial: 162.5, band: 'fm', name: 'River stage', character: 'weather-service', reception: 0.6, note: '',
    plays: [
      { sounds: 'talk', forS: [5, 7], said: 'how high it is', says: [['machine', 'Landing {2..14} feet, {falling|steady|rising {slowly|fast}}.', 0.5], ['clerk', 'Fine.']], ...more },
      { sounds: 'between-records', forS: [4, 4] },
    ],
  });
  /** What is said the first so many times it comes round. */
  const said = (station: RadioStationSpec, many = 40, seed = 5, night = seed): string[] =>
    Array.from({ length: many }, (_, n) => programmeSegment(station, seed, n * 2, [], night).says!.map(([, words]) => words).join(' '));

  it('is drawn by lot where it says so, the one inside the other, and there is nothing left of how that is written', () => {
    const all = said(talks(), 400);
    for (const one of all) expect(one).toMatch(/^Landing ([2-9]|1[0-4]) feet, (falling|steady|rising slowly|rising fast)\. Fine\.$/);
    expect(new Set(all.map((one) => /\d+/.exec(one)![0])).size).toBe(13);
    expect(new Set(all.map((one) => /feet, (.*?)\./.exec(one)![1])).size).toBe(4);
    // And whoever says it, and for how long there is nothing after that, is as it was written.
    expect(programmeSegment(talks(), 5, 0).says!.map(([who, , restS]) => [who, restS])).toEqual([['machine', 0.5], ['clerk', undefined]]);
    // It is for everybody the same: two people at two sets are told the same thing.
    expect(said(talks())).toEqual(said(talks()));
    expect(drawnByLot('None of it is.', new Rng(1))).toBe('None of it is.');
  });

  it('is the same each time it comes round where it is about tonight, and another evening it is not', () => {
    const report = talks({ tonights: true });
    const evenings = Array.from({ length: 12 }, (_, n) => said(report, 9, 5, 100 + n));
    for (const evening of evenings) expect(new Set(evening).size).toBe(1);
    expect(new Set(evenings.map(([first]) => first)).size).toBeGreaterThan(6);
    // Two such reports of one station are not the same two lots.
    const both: RadioStationSpec = { ...report, plays: [report.plays![0]!, report.plays![0]!] };
    const pairs = Array.from({ length: 12 }, (_, n) => [0, 1].map((turn) => programmeSegment(both, 5, turn, [], n).says![0]![1]));
    expect(pairs.some(([one, other]) => one !== other)).toBe(true);
  });

  it('goes by the evening in the game: what is said is what the night has drawn', () => {
    const of = (night: number): string => {
      const state = createRadio({ ...PROFILE, stations: [talks({ tonights: true })] }, { campsiteSeed: 3, night });
      return currentSegment(state, 'gauges')!.says![0]![1];
    };
    expect(of(8)).toBe(of(8));
    expect(new Set(Array.from({ length: 12 }, (_, n) => of(n))).size).toBeGreaterThan(5);
  });

  it('can be the one that was on so many blocks ago, and then it is that one and not another like it', () => {
    const station: RadioStationSpec = {
      ...talks(),
      plays: [{ sounds: 'quiet-guitar', forS: [120, 170], said: 'a guitar' }, { sounds: 'talk', forS: [4, 6], says: [['host', 'That was {one|two|three|four|five}.']] }, { sounds: 'quiet-guitar', forS: [120, 170], again: 2, said: 'the same again' }],
    };
    for (const turn of [0, 3, 30]) {
      const [first, , once] = [0, 1, 2].map((n) => programmeSegment(station, 9, turn + n));
      expect(once).toMatchObject({ seed: first!.seed, durationSeconds: first!.durationSeconds, index: turn + 2 });
      expect(programmeSegment(station, 9, turn + 3).seed).not.toBe(first!.seed);
    }
  });
});

describe('a station that is not everywhere', () => {
  const only = (comesIn: RadioStationSpec['comesIn']): RadioState => {
    const spec: RadioStationSpec = { id: 'there', dial: 1710, band: 'am', name: 'Only there', character: 'strange', reception: 0.3, note: '', ...(comesIn ? { comesIn } : {}) };
    const state = createRadio({ ...PROFILE, stations: [...PROFILE.stations, spec] }, { campsiteSeed: 3 });
    setRadioPower(state, true);
    tuneToStation(state, 'there');
    return state;
  };
  const clarityAfter = (state: RadioState, conditions: RadioConditions, seconds = 6): number => {
    advance(state, seconds, conditions);
    return state.reception.clarity;
  };

  it('comes up as the set is carried over to where it is, and goes again', () => {
    const state = only({ near: { what: 'plank_bridge', overM: 6.7, m: [8, 4] } });
    const from = (metres: number): RadioConditions => ({ awayFrom: (id, overM) => (id === 'plank_bridge' && overM === 6.7 ? metres : Infinity) });
    expect(clarityAfter(state, from(9))).toBeLessThan(0.05);
    expect(state.reception.stationId).toBeNull();
    const half = clarityAfter(state, from(6));
    const all = clarityAfter(state, from(1));
    expect(all).toBeGreaterThan(0.4);
    expect(half).toBeGreaterThan(0.1);
    expect(half).toBeLessThan(all - 0.1);
    expect(state.reception.stationId).toBe('there');
    // Not all at once: they hear it come, and they hear it go.
    expect(clarityAfter(state, from(20), 0.3)).toBeGreaterThan(0.2);
    expect(clarityAfter(state, from(20))).toBeLessThan(0.05);
    // And where nobody says how far it is, it is not there.
    expect(clarityAfter(state, {})).toBeLessThan(0.05);
  });

  it('is there for as long as the fog is', () => {
    const state = only({ fog: [0.4, 0.8] });
    expect(clarityAfter(state, { weather: CLEAR })).toBeLessThan(0.05);
    expect(clarityAfter(state, { weather: { ...CLEAR, fog: 0.9 } })).toBeGreaterThan(0.4);
    expect(clarityAfter(state, { weather: CLEAR })).toBeLessThan(0.05);
  });

  it('goes when the wind gets up, and is back when it drops', () => {
    const state = only({ wind: [5.6, 3.4] });
    const blows = (windSpeed: number): RadioConditions => ({ weather: { ...CLEAR, windSpeed } });
    expect(clarityAfter(state, blows(2))).toBeGreaterThan(0.4);
    expect(clarityAfter(state, blows(9))).toBeLessThan(0.05);
    expect(clarityAfter(state, blows(4.5))).toBeGreaterThan(0.1);
    expect(clarityAfter(state, blows(3))).toBeGreaterThan(0.4);
  });

  it('is clearer when the fire is high, and there is some of it without one', () => {
    const state = only({ fire: [-0.9, 0.75] });
    const without = clarityAfter(state, { fire: 0 });
    const high = clarityAfter(state, { fire: 0.9 });
    expect(without).toBeGreaterThan(0.25);
    expect(high).toBeGreaterThan(without + 0.05);
    expect(state.reception.hiss).toBeLessThan(0.75);
  });

  it('comes in after midnight', () => {
    const state = only({ pastMidnight: [-1.5, 0.5] });
    expect(clarityAfter(state, { pastMidnight: -3.6 })).toBeLessThan(0.05);
    const coming = clarityAfter(state, { pastMidnight: -0.5 });
    expect(coming).toBeGreaterThan(0.1);
    expect(clarityAfter(state, { pastMidnight: 1 })).toBeGreaterThan(coming);
    // And where nobody says what time it is, it is not.
    expect(clarityAfter(state, {})).toBeLessThan(0.05);
  });

  it('is there for as long as that is in the sky, which takes nothing from it', () => {
    const shines: RadioConditions = { weather: { ...CLEAR, skyEvent: 'aurora', skyNoise: 0.8 } };
    const state = only({ sky: 'aurora' });
    expect(clarityAfter(state, { weather: CLEAR })).toBeLessThan(0.05);
    expect(clarityAfter(state, { weather: { ...CLEAR, skyEvent: 'meteor-shower', skyNoise: 0.8 } })).toBeLessThan(0.05);
    const caught = clarityAfter(state, shines);
    expect(caught).toBeGreaterThan(0.4);
    // Anybody else who is as far off has the whole sky between them.
    expect(clarityAfter(only(undefined), shines)).toBeLessThan(caught - 0.02);
  });

  it('swells and sinks where it comes a long way, and never goes altogether', () => {
    const state = only({ fades: [0.4, 40] });
    const all = clarityAfter(only(undefined), {});
    const over: number[] = [];
    for (let s = 0; s < 400; s += 1) over.push(clarityAfter(state, {}, 1));
    expect(Math.max(...over)).toBeGreaterThan(all - 0.02);
    expect(Math.min(...over)).toBeLessThan(all - 0.1);
    expect(Math.min(...over)).toBeGreaterThan(0.2);
    // Slowly: a second of it is next to nothing.
    for (let s = 1; s < over.length; s += 1) expect(Math.abs(over[s]! - over[s - 1]!)).toBeLessThan(0.06);
    // And up and down more than once in that time.
    const middle = (Math.max(...over) + Math.min(...over)) / 2;
    expect(over.filter((much, s) => s > 0 && much > middle !== over[s - 1]! > middle).length).toBeGreaterThan(3);
  });

  it('comes in like any other where nothing is said about that', () => {
    expect(clarityAfter(only(undefined), {}, 0.1)).toBeGreaterThan(0.3);
  });

  it('is always there if all that is said about it is that it fades', () => {
    const one = (comesIn?: RadioStationSpec['comesIn']): RadioStationSpec => ({ id: 'there', dial: 1710, band: 'am', name: '', character: 'strange', reception: 0.3, note: '', ...(comesIn ? { comesIn } : {}) });
    expect([one(), one({ fades: [0.4, 40] }), one({ fades: [0.4, 40], fog: [0.2, 0.8] }), one({ pastMidnight: [0, 1] })].map(isAlwaysThere)).toEqual([true, true, false, false]);
  });
});

describe('a campsite where the radio is best in one place', () => {
  const best: RadioProfileSpec = { ...PROFILE, bestAt: { what: 'the_point', m: [12, 3], elsewhere: 0.5 } };
  const at = (profile: RadioProfileSpec, metres: number, id = 'khol_887'): RadioState => {
    const state = createRadio(profile, { campsiteSeed: 3 });
    setRadioPower(state, true);
    tuneToStation(state, id);
    advance(state, 6, { awayFrom: (what) => (what === 'the_point' ? metres : Infinity) });
    return state;
  };

  it('has half of everything anywhere else, and more and more of it on the way there', () => {
    for (const { id } of PROFILE.stations) {
      const [there, halfway, off] = [1, 7.5, 30].map((metres) => at(best, metres, id).reception);
      expect(there!.strength, id).toBeCloseTo(at(PROFILE, 30, id).reception.strength, 2);
      expect(off!.strength / there!.strength, id).toBeCloseTo(0.5, 1);
      expect(halfway!.strength, id).toBeGreaterThan(off!.strength);
      expect(halfway!.strength, id).toBeLessThan(there!.strength);
      // There is somebody to be heard all the same.
      expect(off!.stationId, id).toBe(id);
      expect(off!.hiss, id).toBeGreaterThan(there!.hiss);
    }
  });
});
