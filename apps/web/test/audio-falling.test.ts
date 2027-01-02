import { describe, expect, it } from 'vitest';

import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { FallingBed, type FallingState } from '../src/audio/falling.js';
import { bandFraction, largestDiscontinuity, renderChannelRms, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { PagesKit, type PageSound } from '../src/audio/pages.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import type { LayerDeps } from '../src/audio/layer.js';

const RATE = 24000;

function bench(reduced = false): { deps: LayerDeps; ctx: ReturnType<typeof createFakeAudioContext>; hear: (seconds: number) => RenderedAudio } {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const deps: LayerDeps = {
    ctx: ctx as unknown as BaseAudioContext,
    destination: ctx.destination as never,
    bank: new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 2, seed: 0x51 }),
    rng: createRng(0xfa11),
    mixer,
  };
  return { deps, ctx, hear: (seconds) => renderOffline(ctx as never, seconds) };
}

/** Four seconds of weather, heard from the third on, when it has settled in. */
function weather(state: Partial<FallingState>): RenderedAudio {
  const { deps, hear } = bench();
  const bed = new FallingBed(deps);
  bed.start();
  bed.setState(state);
  for (let t = 0; t < 4; t += 0.05) bed.pump(t);
  return hear(4);
}

describe('rain', () => {
  it('is not there on a clear night, and is a good deal of the sound of a wet one', () => {
    expect(renderRms(weather({ rain: 0, snow: 0 }), 2, 4)).toBeLessThan(1e-4);
    const light = renderRms(weather({ rain: 0.3 }), 2, 4);
    const heavy = renderRms(weather({ rain: 0.95 }), 2, 4);
    expect(light).toBeGreaterThan(0.004);
    expect(heavy).toBeGreaterThan(light * 1.8);
    // Weather, and not the loudest thing at the campsite.
    expect(heavy).toBeLessThan(0.12);
  });

  it('has more weight under it the harder it comes down', () => {
    const under = (rain: number): number => bandFraction(weather({ rain }), 2, 4, 80, 900);
    expect(under(0.95)).toBeGreaterThan(under(0.3) * 1.3);
  });

  it('falls on both sides of them', () => {
    const audio = weather({ rain: 0.8 });
    const [left, right] = [renderChannelRms(audio, 0, 2, 4), renderChannelRms(audio, 1, 2, 4)];
    expect(Math.abs(left - right) / Math.max(left, right)).toBeLessThan(0.35);
  });
});

describe('an iron roof', () => {
  /** What is heard overhead by somebody who is in under it, or is not, and nothing else. */
  const overhead = (state: Partial<FallingState>): RenderedAudio => {
    const { deps, ctx, hear } = bench();
    const bed = new FallingBed({ ...deps, destination: ctx.createGain() as never }, deps.destination);
    bed.start();
    bed.setState(state);
    for (let t = 0; t < 4; t += 0.05) bed.pump(t);
    return hear(4);
  };

  it('is the loudest thing there is for whoever is in under it when it rains, and is not there for anybody else', () => {
    expect(renderRms(overhead({ rain: 0.95, roof: 0 }), 2, 4)).toBeLessThan(1e-5);
    expect(renderRms(overhead({ rain: 0, roof: 1 }), 2, 4)).toBeLessThan(1e-5);
    expect(renderRms(overhead({ snow: 0.9, roof: 1 }), 2, 4)).toBeLessThan(1e-3);
    for (const rain of [0.3, 0.95]) expect(renderRms(overhead({ rain, roof: 1 }), 2, 4), `rain ${rain}`).toBeGreaterThan(renderRms(weather({ rain }), 2, 4) * 1.2);
    expect(renderPeak(overhead({ rain: 0.95, roof: 1 }))).toBeLessThan(0.4);
  });

  it('is struck, and not hissed at', () => {
    const drum = overhead({ rain: 0.6, roof: 1 });
    expect(bandFraction(drum, 2, 4, 300, 3000)).toBeGreaterThan(0.75);
    expect(bandFraction(drum, 2, 4, 300, 3000)).toBeGreaterThan(bandFraction(weather({ rain: 0.6 }), 2, 4, 300, 3000) * 1.3);
  });
});

describe('snow', () => {
  it('is only just there, and nothing like rain', () => {
    const snow = weather({ snow: 0.9 });
    const rms = renderRms(snow, 2, 4);
    expect(rms).toBeGreaterThan(2e-4);
    expect(rms).toBeLessThan(renderRms(weather({ rain: 0.9 }), 2, 4) / 6);
    expect(bandFraction(snow, 2, 4, 3000, 11000)).toBeGreaterThan(0.7);
  });
});

describe('thunder', () => {
  const roll = (after: number, reduced = false): RenderedAudio => {
    const { deps, hear } = bench(reduced);
    const bed = new FallingBed(deps);
    bed.start();
    bed.thunder(after);
    return hear(after + 5.5);
  };

  it('comes after the light by as long as it takes, and rolls', () => {
    const audio = roll(2);
    expect(renderRms(audio, 0, 1.95)).toBeLessThan(1e-4);
    expect(renderRms(audio, 2, 3.5)).toBeGreaterThan(0.02);
    expect(renderRms(audio, 3.5, 5)).toBeGreaterThan(0.004);
    expect(bandFraction(audio, 2, 4, 20, 400)).toBeGreaterThan(0.85);
  });

  it('is louder nearer, and is taken down for somebody who has asked for that', () => {
    expect(renderPeak(roll(1.2))).toBeGreaterThan(renderPeak(roll(5.5)) * 1.3);
    expect(renderPeak(roll(1.2, true))).toBeLessThan(renderPeak(roll(1.2)) * 0.75);
  });
});

describe('pages and buttons', () => {
  const play = (sound: PageSound): RenderedAudio => {
    const { deps, hear } = bench();
    new PagesKit(deps).play(sound);
    return hear(0.5);
  };

  it('all make a sound, and it is over before the next one', () => {
    for (const sound of ['open', 'shut', 'press', 'notch', 'next'] as const) {
      const audio = play(sound);
      expect(renderPeak(audio), sound).toBeGreaterThan(0.004);
      expect(renderPeak(audio), sound).toBeLessThan(0.35);
      expect(renderRms(audio, 0.35, 0.5), sound).toBeLessThan(1e-3);
    }
  });

  it('turns the page one way to open it and the other to shut it', () => {
    const tilt = (sound: PageSound): number => {
      const audio = play(sound);
      return bandFraction(audio, 0.09, 0.17, 2500, 9000) - bandFraction(audio, 0.01, 0.06, 2500, 9000);
    };
    expect(tilt('open')).toBeGreaterThan(0);
    expect(tilt('shut')).toBeLessThan(0);
    expect(largestDiscontinuity(play('open')).delta).toBeLessThan(0.35);
  });

  it('is quieter for a notch than for a press', () => {
    expect(renderPeak(play('notch'))).toBeLessThan(renderPeak(play('press')) / 2);
  });
});
