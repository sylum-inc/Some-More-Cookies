import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';

import { NoiseBank } from '../src/audio/buffers.js';
import { DEFAULT_BUS_VOLUMES, MixerState, volumeToGain } from '../src/audio/buses.js';
import { CallingKit, Echoes, voiceHz, type HeardEcho } from '../src/audio/calling.js';
import { FoleyKit } from '../src/audio/foley.js';
import { MachineKit } from '../src/audio/machine.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderChannelRms, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import type { LayerDeps } from '../src/audio/layer.js';

const RATE = 24000;

/** What a campsite sends back, from straight ahead unless it is said. */
const echoesAt = (id: string, from: HeardEcho['from'] = [0, 0, -40]): HeardEcho[] =>
  getEnvironment(id)!.ambience.echoes!.map(({ afterS, level, darker, changed }) => ({ afterS, level, darker, from, ...(changed === undefined ? {} : { changed }) }));

function bench(echoes: readonly HeardEcho[] = [], reduced = false) {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const out = ctx.destination as never;
  const back = new Echoes(ctx as unknown as BaseAudioContext, out, 'equalpower');
  back.set(echoes);
  const deps: LayerDeps = {
    ctx: ctx as unknown as BaseAudioContext,
    destination: out,
    bank: new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 2, seed: 0x51 }),
    rng: createRng(0xca11),
    mixer,
    carries: back.input,
  };
  const kit = new CallingKit(deps, out, { panningModel: 'equalpower' });
  /** Hold a note from one time to another, pushing it however it is pushed. */
  const hold = (from: number, to: number, bend: (seconds: number) => number): void => {
    for (let t = from; t < to; t += 1 / 60) {
      ctx.currentTime = t;
      kit.voice(bend(t - from));
    }
    ctx.currentTime = to;
    kit.voice(null);
    ctx.currentTime = 0;
  };
  return { ctx, deps, kit, back, hold, hear: (seconds: number): RenderedAudio => renderOffline(ctx as never, seconds) };
}

/** When it is loud, to the nearest hundredth, as the start of each stretch of it. */
function starts(audio: RenderedAudio, over: number): number[] {
  const found: number[] = [];
  let last = -1;
  for (let t = 0; t < audio.durationSeconds; t += 0.01) {
    if (renderRms(audio, t, t + 0.01) < over) continue;
    if (t - last > 0.12) found.push(t);
    last = t;
  }
  return found;
}

describe('a clap', () => {
  it('is over at once, and there is only the one where nothing sends it back', () => {
    const { kit, hear } = bench();
    kit.clap(0.1);
    const audio = hear(1.5);
    expect(starts(audio, 0.004)).toHaveLength(1);
    // As loud as it goes out, and that is with everything else at its loudest still to come.
    const out = renderPeak(audio) * volumeToGain(DEFAULT_BUS_VOLUMES.foley);
    expect(out).toBeGreaterThan(0.1);
    expect(out).toBeLessThan(0.7);
    expect(renderRms(audio, 0.35, 1.5)).toBeLessThan(1e-3);
  });

  it('comes back in the slot twice, when the slot says, in two tones', () => {
    const { kit, hear } = bench(echoesAt('cedar_switchback'));
    kit.clap(0.1);
    const audio = hear(2.4);
    const heard = starts(audio, 0.0025);
    expect(heard).toHaveLength(3);
    expect(heard[1]! - heard[0]!).toBeCloseTo(0.4, 1);
    expect(heard[2]! - heard[0]!).toBeCloseTo(1.6, 1);
    // The first is off rock an arm's length away, and has all its edge.
    const top = (at: number): number => bandFraction(audio, at, at + 0.09, 1800, 9000);
    expect(top(heard[1]!)).toBeGreaterThan(top(heard[2]!) * 1.4);
    expect(renderRms(audio, heard[1]!, heard[1]! + 0.08)).toBeGreaterThan(renderRms(audio, heard[2]!, heard[2]! + 0.08));
  });

  it('comes back up out of the wash two seconds later, and from there', () => {
    const { kit, hear } = bench(echoesAt('lantern_mesa', [40, 0, 0]));
    kit.clap(0.1);
    const audio = hear(3);
    expect(starts(audio, 0.002).at(-1)! - 0.1).toBeCloseTo(2, 1);
    expect(renderChannelRms(audio, 1, 2.05, 2.3)).toBeGreaterThan(renderChannelRms(audio, 0, 2.05, 2.3) * 3);
  });
});

describe('your own voice', () => {
  it('goes up when it is pushed, and breaks rather than slides', () => {
    expect(voiceHz(1) / voiceHz(0)).toBeGreaterThan(1.8);
    const steps = Array.from({ length: 20 }, (_, i) => voiceHz((i + 1) / 20) / voiceHz(i / 20));
    expect(Math.max(...steps)).toBeGreaterThan(1.06);
    expect(Math.max(...steps)).toBeGreaterThan([...steps].sort((a, b) => a - b)[10]! * 1.03);

    const { hold, hear } = bench();
    hold(0.1, 2.1, (t) => (t < 1 ? 0 : 1));
    const audio = hear(2.6);
    expect(dominantFrequency(audio, 0.5, 1, 200, 1500)).toBeCloseTo(voiceHz(0), -2);
    expect(dominantFrequency(audio, 1.4, 2, 200, 1500)).toBeGreaterThan(voiceHz(0) * 1.6);
  });

  it('starts and stops without a click, and is gone when it is let go of', () => {
    const { hold, hear, kit } = bench();
    hold(0.1, 1.1, () => 0.2);
    const audio = hear(2);
    expect(kit.singing).toBe(false);
    expect(renderRms(audio, 0.4, 1)).toBeGreaterThan(0.02);
    expect(renderRms(audio, 1.6, 2)).toBeLessThan(1e-3);
    expect(largestDiscontinuity(audio, 0, 2).delta).toBeLessThan(0.2);
  });

  it('comes back off the island once, two and a half seconds on, with its top gone', () => {
    const { hold, hear } = bench(echoesAt('loonwater_narrows'));
    hold(0.1, 0.9, () => 0.1);
    const audio = hear(4.2);
    expect(renderRms(audio, 1.6, 2.5)).toBeLessThan(1e-3);
    const back = renderRms(audio, 2.8, 3.3);
    expect(back).toBeGreaterThan(0.004);
    expect(back).toBeLessThan(renderRms(audio, 0.3, 0.8) * 0.5);
    expect(renderRms(audio, 3.9, 4.2)).toBeLessThan(2e-3);
  });

  it('is not quite the same voice, out of the wash', () => {
    const wash = echoesAt('lantern_mesa');
    const back = (echoes: readonly HeardEcho[]): number => {
      const { hold, hear } = bench(echoes);
      hold(0.1, 1.5, () => 0);
      const audio = hear(3.8);
      return dominantFrequency(audio, 2.3, 3.3, 200, 900) / dominantFrequency(audio, 0.4, 1.4, 200, 900);
    };
    expect(wash.some(({ changed }) => changed)).toBe(true);
    expect(Math.abs(back(wash) - back(wash.map(({ changed: _, ...echo }) => echo)))).toBeGreaterThan(0.001);
  });
});

describe('a loon', () => {
  const heard = (metres: number, both = false): RenderedAudio => {
    const { kit, hear } = bench();
    kit.loon({ x: 0, y: 0, z: -metres }, metres, both, 0.1);
    return hear(4.6);
  };

  it('is three notes, with the middle one a good way up', () => {
    const audio = heard(12);
    const low = dominantFrequency(audio, 0.3, 0.65, 250, 1200);
    const high = dominantFrequency(audio, 1, 1.5, 250, 1200);
    const last = dominantFrequency(audio, 1.95, 2.4, 250, 1200);
    expect(high / low).toBeGreaterThan(1.45);
    expect(last).toBeLessThan(high * 0.8);
    expect(last).toBeGreaterThan(low);
    expect(largestDiscontinuity(audio, 0, 4).delta).toBeLessThan(0.15);
  });

  it('is quieter and has nothing on top from down the lake, and is still there', () => {
    const near = heard(12);
    const far = heard(400);
    expect(renderRms(far, 1, 1.5)).toBeGreaterThan(0.004);
    expect(renderRms(far, 1, 1.5)).toBeLessThan(renderRms(near, 1, 1.5) * 0.6);
    expect(bandFraction(far, 1, 1.5, 1100, 6000)).toBeLessThan(bandFraction(near, 1, 1.5, 1100, 6000));
  });

  it('has the other one over the end of it when they are close', () => {
    expect(renderRms(heard(12, true), 3.05, 3.6)).toBeGreaterThan(renderRms(heard(12), 3.05, 3.6) * 5);
  });
});

describe('what else they say comes back', () => {
  /** The same sound twice: with a place that sends it back, and without. */
  const back = (id: string, make: (deps: LayerDeps) => void, [from, to]: readonly [number, number]): number => {
    const [there, not] = [echoesAt(id), []].map((echoes) => {
      const { deps, hear } = bench(echoes);
      make(deps);
      return renderRms(hear(to), from, to);
    });
    return there! / Math.max(not!, 1e-5);
  };

  it('is the finishing tone, off the island', () => {
    expect(back('loonwater_narrows', (deps) => new MachineKit(deps).completionTone(0.1), [2.65, 3.6])).toBeGreaterThan(3);
  });

  it('is a stone going across the water', () => {
    expect(back('loonwater_narrows', (deps) => new FoleyKit(deps).skip(0.7, 1, 0, 0.1), [2.55, 2.9])).toBeGreaterThan(3);
    expect(back('loonwater_narrows', (deps) => new FoleyKit(deps).plop(0.7, 1, 0.1), [2.55, 2.9])).toBeGreaterThan(3);
  });
});
