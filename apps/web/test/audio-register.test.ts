/** The tin at Meltwater Cirque, the book in it, and a pencil. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  SIM_DT,
  WRITTEN_S,
  arrive,
  createRitual,
  liftPencil,
  pagesOf,
  putBackRegister,
  seePages,
  setPresence,
  stepRitual,
  takeOutRegister,
  turnPage,
  vec3,
  writeInRegister,
  type RitualState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { RegisterKit } from '../src/audio/register.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;

type FakeContext = ReturnType<typeof createFakeAudioContext>;
function heard(seconds: number, play: (kit: RegisterKit, ctx: FakeContext) => void, { reduced = false, seed = 0x50a } = {}): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const kit = new RegisterKit({ ctx: ctx as never, destination: ctx.destination as never, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(seed), mixer });
  play(kit, ctx);
  return renderOffline(ctx as never, seconds);
}
/** A line drawn at each of those, dots a second, for so long. */
const drawing = (seconds: number, quickAt: (t: number) => number, options: Parameters<typeof heard>[2] = {}): RenderedAudio =>
  heard(seconds, (kit, ctx) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      ctx.currentTime = t;
      kit.pencil(quickAt(t));
    }
    ctx.currentTime = 0;
  }, options);

describe('the lid', () => {
  const [off, on] = [heard(1.2, (kit) => kit.lid(true, 0.05)), heard(1.2, (kit) => kit.lid(false, 0.05))];

  it('squeaks, and goes up as it lets go, and then it is off', () => {
    // Up to there it is thin, and all of it is high. After it there is a tin.
    expect(bandFraction(off, 0.08, 0.28, 1500, 7000)).toBeGreaterThan(0.8);
    expect(dominantFrequency(off, 0.22, 0.3, 1200, 6000)).toBeGreaterThan(dominantFrequency(off, 0.08, 0.16, 1200, 6000) * 1.05);
    expect(renderRms(off, 0.2, 0.31)).toBeGreaterThan(renderRms(off, 0.05, 0.12) * 1.5);
    expect(renderRms(off, 1, 1.2)).toBeLessThan(1e-3);
  });

  it('is pushed on at one end and then at the other, after the book has gone in', () => {
    const lots = Array.from({ length: 60 }, (_, i) => renderRms(on, i * 0.02, (i + 1) * 0.02) > 0.022);
    expect(lots.filter((is, i) => is && !lots[i - 1]).length).toBe(3);
    expect(renderRms(on, 0.55, 0.62)).toBeGreaterThan(renderRms(on, 0.25, 0.35) * 5);
  });

  it('is no louder than it is, and less for whoever would rather', () => {
    for (const [audio, isOff] of [[off, true], [on, false]] as const) {
      expect(renderPeak(audio)).toBeGreaterThan(0.1);
      expect(renderPeak(audio)).toBeLessThan(0.4);
      expect(renderPeak(heard(1.2, (kit) => kit.lid(isOff, 0.05), { reduced: true }))).toBeLessThan(renderPeak(audio) * 0.85);
      expect(largestDiscontinuity(audio).delta).toBeLessThan(0.35);
    }
  });
});

describe('a leaf', () => {
  it('goes over, and comes down on the rest', () => {
    const one = heard(0.8, (kit) => kit.leaf(1, 0.05));
    expect(renderRms(one, 0.1, 0.3)).toBeGreaterThan(0.025);
    expect(renderRms(one, 0.6, 0.8)).toBeLessThan(2e-3);
    // Paper, and not a drum.
    expect(bandFraction(one, 0.05, 0.3, 500, 7000)).toBeGreaterThan(0.6);
    expect(renderPeak(one)).toBeLessThan(0.4);
  });

  it('is more than one of them for a lot of pages, and never a flood', () => {
    // How many times there is an edge under a thumb, which is the highest thing there is in it.
    const edges = (many: number): number => {
      let begun = 0;
      heard(1, (kit, ctx) => {
        const before = ctx.countOf('bufferSource');
        kit.leaf(many, 0.05);
        begun = ctx.countOf('bufferSource') - before;
      });
      return begun / 3;
    };
    expect([1, 2, 3, 8].map(edges)).toEqual([1, 2, 3, 3]);
  });
});

describe('a pencil', () => {
  it('is heard while it is going, and not at all when it is not', () => {
    const audio = drawing(2, (t) => (t > 0.3 && t < 1 ? 120 : 0));
    expect(renderRms(audio, 0, 0.28)).toBe(0);
    expect(renderRms(audio, 0.4, 0.95)).toBeGreaterThan(0.012);
    expect(renderRms(audio, 1.12, 2)).toBeLessThan(5e-4);
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.2);
  });

  it('is louder the quicker it is, and higher', () => {
    const [slow, quick] = [drawing(1.2, () => 30), drawing(1.2, () => 240)];
    expect(renderRms(quick, 0.2, 1.2)).toBeGreaterThan(renderRms(slow, 0.2, 1.2) * 1.4);
    expect(bandFraction(quick, 0.2, 1.2, 3500, 7900)).toBeGreaterThan(bandFraction(slow, 0.2, 1.2, 3500, 7900));
    expect(renderPeak(drawing(1.2, () => 5000)), 'and there is as loud as it gets').toBeLessThan(0.3);
  });

  it('is one of them, however long they are at it', () => {
    heard(3, (kit, ctx) => {
      for (let i = 0; i < 180; i++) kit.pencil(i % 20 < 10 ? 100 : 0);
      expect(ctx.countOf('bufferSource')).toBe(1);
      kit.dispose();
      kit.dispose();
    });
  });

  it('puts down the day and the sky in a lot of short ones, for as long as that takes to see', () => {
    const audio = heard(2, (kit) => kit.writing(WRITTEN_S, 0.05));
    const loud = Array.from({ length: 100 }, (_, i) => renderRms(audio, i * 0.02, (i + 1) * 0.02) > 0.006);
    expect(loud.filter((is, i) => is && !loud[i - 1]).length).toBeGreaterThan(5);
    expect(renderRms(audio, WRITTEN_S - 0.2, WRITTEN_S + 0.05)).toBeGreaterThan(0.004);
    expect(renderRms(audio, WRITTEN_S + 0.25, 2)).toBeLessThan(1e-3);
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening(id = 'meltwater_cirque') {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const bridge = new AudioBridge({ contextFactory: () => ctx as unknown as AudioContext, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 } });
    expect(await bridge.unlock()).toBe(true);
    const environment = getEnvironment(id)!;
    const ritual: RitualState = createRitual({
      campsiteSeed: 'camp-night',
      environmentId: id,
      startWindow: 'deep-night',
      weatherProfile: environment.weather,
      world: worldContentFor(environment),
      walkableRadiusM: campsiteRadiusM(environment),
    });
    arrive(ritual);
    ritual.stage = 'at-fire';
    const tin = ritual.landmarks.find((one) => one.id === ritual.options.world.register?.at);
    if (tin) setPresence(ritual, { position: vec3(tin.x, 0.9, tin.z) });
    const asked: string[] = [];
    let quickest = 0;
    Object.assign(bridge.engine!.register!, {
      lid: (off: boolean) => asked.push(off ? 'lid off' : 'lid on'),
      leaf: (many: number) => asked.push(`${many} over`),
      writing: (seconds: number) => asked.push(`${seconds}s of writing`),
      pencil: (quick: number) => (quickest = Math.max(quickest, quick)),
    });
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    const since = (): string[] => asked.splice(0);
    return { ritual, run, since, scratched: () => [quickest, (quickest = 0)][0]! };
  }

  it('is a lid, and leaves, and a pencil, and a lid', async () => {
    const { ritual, run, since, scratched } = await evening();
    run(0.1);
    expect(since()).toEqual([]);
    takeOutRegister(ritual);
    run(0.1);
    expect(since()).toEqual(['lid off']);
    const { register } = ritual;
    seePages(register!, 2);
    turnPage(register!, -1);
    run(0.1);
    turnPage(register!, -4);
    run(0.1);
    expect(since()).toEqual(['1 over', '4 over']);
    turnPage(register!, pagesOf(register!));
    run(0.1);
    since();
    expect(scratched(), 'and nothing drawn yet').toBe(0);
    for (let i = 0; i < 30; i++) {
      writeInRegister(ritual, 10 + i * 2, 60, true);
      run(SIM_DT);
    }
    expect(scratched()).toBeGreaterThan(40);
    expect(since()).toEqual([`${WRITTEN_S}s of writing`]);
    liftPencil(register!);
    run(0.6);
    scratched();
    run(0.3);
    expect(scratched()).toBeLessThan(0.5);
    putBackRegister(ritual);
    run(0.1);
    expect(since()).toEqual(['lid on']);
  });

  it('is no leaf at all from one side of the book to the other, with room for only the one', async () => {
    const { ritual, run, since } = await evening();
    takeOutRegister(ritual);
    run(0.1);
    since();
    const { register } = ritual;
    seePages(register!, 1);
    turnPage(register!, pagesOf(register!));
    run(0.1);
    since();
    // Across to the left of it, and then it is over, and then across again.
    const heardOf = [0, 1, 2, 3].map(() => {
      turnPage(register!, -1);
      run(0.05);
      return since().length;
    });
    expect(heardOf).toEqual([0, 1, 0, 1]);
  });

  it('is nothing at a campsite with no such thing', async () => {
    const { run, since, scratched } = await evening('pine_hollow');
    run(0.5);
    expect(since()).toEqual([]);
    expect(scratched()).toBe(0);
  });
});
