import { describe, expect, it } from 'vitest';

import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { FallingBed } from '../src/audio/falling.js';
import type { LayerDeps } from '../src/audio/layer.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { SoakKit, boxHz, type SoakHeard } from '../src/audio/soak.js';
import { updateListener } from '../src/audio/spatial.js';
import { createFakeAudioContext } from '../src/audio/testing.js';

const RATE = 24000;
const BOX = { pipe: [-0.35, 0.74, -1], hole: [0.42, 0.05, -0.6] } as const;

function bench(reduced = false) {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const deps: LayerDeps = {
    ctx: ctx as unknown as BaseAudioContext,
    destination: ctx.destination as never,
    bank: new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 2, seed: 0x51 }),
    rng: createRng(0x50a),
    mixer,
  };
  return { deps, ctx, hear: (seconds: number): RenderedAudio => renderOffline(ctx as never, seconds) };
}

/** Three seconds of the box from so far in front of it, heard from half way through, when it has settled. */
function box(state: Partial<SoakHeard>, metres = 0.4, place: typeof BOX | null = BOX): RenderedAudio {
  const { ctx, deps, hear } = bench();
  updateListener(ctx as never, { x: 0, y: 1.3, z: metres - 0.5 }, { x: 0, y: -0.3, z: -1 }, { x: 0, y: 1, z: 0 });
  const kit = new SoakKit(deps, ctx.destination as never);
  kit.place(place);
  kit.setState({ level: 1, plugged: true, stir: 0, ...state, metres });
  for (let t = 0; t < 3; t += 0.05) kit.pump(t);
  return hear(3);
}
const loud = (audio: RenderedAudio): number => renderRms(audio, 1.5, 3);

describe('the pipe', () => {
  it('has a note under it that goes up as the box fills', () => {
    const notes = [0, 0.3, 0.6, 1].map((level) => dominantFrequency(box({ level }), 1.5, 3, 150, 900));
    for (let i = 1; i < notes.length; i++) expect(notes[i], `${notes}`).toBeGreaterThan(notes[i - 1]! * 1.05);
    // Better than an octave from the boards to the brim.
    expect(notes[3]! / notes[0]!).toBeGreaterThan(2);
    expect(boxHz(1) / boxHz(0)).toBeGreaterThan(2);
  });

  it('is louder into an empty box than into a full one, and is there all night in either', () => {
    expect(loud(box({ level: 0.3 }))).toBeGreaterThan(loud(box({ level: 1 })) * 1.3);
    expect(loud(box({ level: 1 }))).toBeGreaterThan(0.006);
  });

  it('is about as loud as rain to somebody beside it, and hardly anything from the fire', () => {
    const { deps, hear } = bench();
    const rain = new FallingBed(deps);
    rain.start();
    rain.setState({ rain: 0.6 });
    for (let t = 0; t < 3; t += 0.05) rain.pump(t);
    const beside = loud(box({ level: 1 }));
    expect(beside).toBeLessThan(loud(hear(3)) * 1.6);
    expect(loud(box({ level: 1 }, 5.6))).toBeLessThan(beside * 0.45);
    expect(loud(box({ level: 1 }, 30))).toBeLessThan(1e-4);
  });

  it('is nothing at all where there is no box', () => {
    expect(renderPeak(box({ level: 1 }, 0.4, null))).toBe(0);
  });

  it('stops when the box is somewhere else', () => {
    const { ctx, deps, hear } = bench();
    const kit = new SoakKit(deps, ctx.destination as never);
    kit.place(BOX);
    kit.place(null);
    for (let t = 0; t < 2; t += 0.05) kit.pump(t);
    expect(renderRms(hear(2), 0.6, 2)).toBeLessThan(1e-4);
    kit.dispose();
  });
});

describe('the hole', () => {
  it('gulps with the plug out, low down, and not with it in', () => {
    const [out, shut] = [box({ level: 0.5, plugged: false }), box({ level: 0.5 })];
    expect(loud(out)).toBeGreaterThan(loud(shut) * 1.1);
    expect(bandFraction(out, 1.5, 3, 80, 330)).toBeGreaterThan(bandFraction(shut, 1.5, 3, 80, 330) * 1.5);
  });
});

describe('what hands do', () => {
  const DOING: readonly [name: string, seconds: number, play: (kit: SoakKit) => number][] = [
    ['getting in', 2.6, (kit) => kit.getIn(0.1)],
    ['getting out', 3, (kit) => kit.getOut(0.1)],
    ['a hand through it', 0.6, (kit) => kit.swish(0.8, 0.1)],
    ['the plug out', 1, (kit) => kit.plug(true, 0.1)],
    ['the plug in', 1, (kit) => kit.plug(false, 0.1)],
    ['the last of it', 2.4, (kit) => kit.slurp(0.1)],
  ];
  const once = (play: (kit: SoakKit) => number, seconds: number, reduced = false, level = 1): RenderedAudio => {
    const { ctx, deps, hear } = bench(reduced);
    const kit = new SoakKit(deps, ctx.destination as never);
    kit.setState({ level, plugged: true, stir: 0, metres: 0 });
    play(kit);
    return hear(seconds + 0.5);
  };

  it.each(DOING)('is %s, once, and then it is over', (_, seconds, play) => {
    const audio = once(play, seconds);
    expect(renderPeak(audio)).toBeGreaterThan(0.03);
    expect(renderPeak(audio)).toBeLessThan(0.6);
    expect(renderRms(audio, seconds + 0.35, seconds + 0.5)).toBeLessThan(1.5e-3);
    // Nothing that starts or stops with a click.
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.35);
  });

  it.each(DOING)('is taken down for somebody who has asked for that: %s', (_, seconds, play) => {
    expect(renderPeak(once(play, seconds, true))).toBeLessThan(renderPeak(once(play, seconds)) * 0.85);
  });

  it('is more of a splash the more of it there is to get into', () => {
    const splash = (level: number): number => renderRms(once((kit) => kit.getIn(0.1), 2.6, false, level), 0.3, 1.6);
    expect(splash(1)).toBeGreaterThan(splash(0.1) * 1.4);
  });

  it('is more of a sound the harder it is done', () => {
    const swish = (hard: number): number => renderRms(once((kit) => kit.swish(hard, 0.1), 0.6), 0.1, 0.5);
    expect(swish(1)).toBeGreaterThan(swish(0.2) * 1.4);
  });
});
