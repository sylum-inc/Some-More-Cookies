/** What answers the shadows at Lantern Mesa, and when it is heard. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  CHORUS_S,
  SIM_DT,
  arrive,
  createRitual,
  putHandsUp,
  setPresence,
  stepRitual,
  stopWorking,
  vec3,
  workHands,
  type RitualState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { Echoes } from '../src/audio/calling.js';
import { FireBed } from '../src/audio/fire.js';
import type { LayerDeps } from '../src/audio/layer.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderChannelRms, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { CHORUS_ENDS_S, ShadowPlayKit, howManyAt } from '../src/audio/shadowplay.js';
import { updateListener } from '../src/audio/spatial.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;

/** Somebody by the fire looking down -Z, so that their right is +X, and so many seconds of whatever that is. */
function heard(seconds: number, play: (kit: ShadowPlayKit) => unknown, { reduced = false, echo = false, seed = 0x50a } = {}): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const echoes = echo ? new Echoes(ctx as never, ctx.destination as never) : null;
  echoes?.set([{ afterS: 2, level: 0.3, darker: 0.6, from: [8, 0, 0] }]);
  const deps: LayerDeps = {
    ctx: ctx as unknown as BaseAudioContext,
    destination: ctx.destination as never,
    bank: new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 2, seed: 0x51 }),
    rng: createRng(seed),
    mixer,
    ...(echoes ? { carries: echoes.input } : {}),
  };
  updateListener(ctx as never, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
  const kit = new ShadowPlayKit(deps);
  play(kit);
  return renderOffline(ctx as never, seconds);
}
/** How much more of it is on the left than on the right. */
const leftward = (audio: RenderedAudio, from: number, to: number): number => renderChannelRms(audio, 0, from, to) / renderChannelRms(audio, 1, from, to);
const RIDGES = [0, 0, -900] as const;
const coyotes = (options: Parameters<typeof heard>[2] = {}, seconds = CHORUS_ENDS_S + 1.2): RenderedAudio => heard(seconds, (kit) => kit.coyotes(RIDGES, 0), options);

function fire(): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const bed = new FireBed({ ctx: ctx as never, destination: ctx.destination as never, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(1), mixer: new MixerState() });
  bed.start();
  bed.setState({ intensity: 0.6, emberHeat: 0.5, fuelLoad: 0.6, windSpeed: 0.3, crackleRate: 0.4 });
  for (let t = 0; t < 3; t += 0.05) bed.pump(t);
  return renderOffline(ctx as never, 3);
}
/** How much of it there is between those. */
const within = (audio: RenderedAudio, from: number, to: number, low: number, high: number): number => renderRms(audio, from, to) * Math.sqrt(bandFraction(audio, from, to, low, high));

describe('several ridges over', () => {
  it('is one of them, and then six', () => {
    for (let t = 0.1; t < 1.8; t += 0.1) expect(howManyAt(t), `at ${t.toFixed(1)}`).toBe(1);
    const counted = Array.from({ length: 80 }, (_, i) => howManyAt(i * 0.1));
    expect(Math.max(...counted)).toBe(6);
    expect(howManyAt(CHORUS_ENDS_S - 0.05), 'and they have not finished').toBeGreaterThanOrEqual(4);
    expect(howManyAt(CHORUS_ENDS_S)).toBe(0);
    // Everything else is quiet for as long as they are at it.
    expect(CHORUS_ENDS_S * 1.06).toBeLessThan(CHORUS_S);
  });

  it.each([1, 2, 3])('stops in the middle of a note: %i', (seed) => {
    let ends = 0;
    const audio = heard(10, (kit) => (ends = kit.coyotes(RIDGES, 0)), { seed });
    const last = renderRms(audio, ends - 0.35, ends - 0.05);
    expect(last).toBeGreaterThan(renderRms(audio, 0.5, 1.5) * 0.6);
    expect(renderRms(audio, ends + 0.03, 10)).toBeLessThan(last * 0.01);
    // Which is not the same as a click.
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.2);
  });

  it('goes up, and has nothing on top of it by the time it gets here', () => {
    const audio = coyotes();
    expect(dominantFrequency(audio, 0, 0.2, 200, 4000)).toBeLessThan(700);
    const top = dominantFrequency(audio, 0.8, 1.4, 200, 4000);
    expect(top).toBeGreaterThan(780);
    expect(top).toBeLessThan(1050);
    expect(bandFraction(audio, 5, 7.5, 3000, 8000)).toBeLessThan(0.02);
    expect(bandFraction(audio, 5, 7.5, 0, 350)).toBeLessThan(0.02);
  });

  it('is heard over the fire, and is a long way behind it', () => {
    const [all, by] = [coyotes(), fire()];
    expect(within(all, 0.6, 1.6, 700, 1300)).toBeGreaterThan(within(by, 1, 3, 700, 1300));
    expect(renderRms(all, 6.8, 7.6)).toBeLessThan(renderRms(by, 1, 3) * 0.6);
  });

  it('comes from where it is, however far that is, and from more than one place', () => {
    const side = (x: number, z: number): number => leftward(heard(2, (kit) => kit.coyotes([x, 0, z], 0)), 0.3, 1.8);
    expect(side(-900, -200)).toBeGreaterThan(1.4);
    expect(side(900, -200)).toBeLessThan(0.7);
    const near = renderRms(heard(2, (kit) => kit.coyotes([0, 0, -300], 0)), 0.3, 1.8);
    expect(near).toBeCloseTo(renderRms(coyotes({}, 2), 0.3, 1.8), 3);
    // Straight ahead, and one end of them is to the left and the other to the right.
    const all = coyotes();
    expect(Math.abs(Math.log(leftward(all, 2.5, 2.7) / leftward(all, 0.4, 1.6))), 'the second of them').toBeGreaterThan(0.05);
  });

  it('comes back off the far side of the wash after they have stopped', () => {
    const [dry, wet] = [coyotes({}, 11), coyotes({ echo: true }, 11)];
    expect(renderRms(dry, 9, 9.8)).toBeLessThan(1e-4);
    const after = renderRms(wet, 9, 9.8);
    expect(after).toBeGreaterThan(0.002);
    expect(after).toBeLessThan(renderRms(wet, 7, 7.8) * 0.4);
  });

  it('is taken down for somebody who has asked for that', () => {
    expect(renderPeak(coyotes({ reduced: true }))).toBeLessThan(renderPeak(coyotes()) * 0.85);
    expect(renderPeak(coyotes())).toBeLessThan(0.4);
  });
});

describe('something small, with both feet', () => {
  const feet = (at: readonly [number, number, number] = [3, 0.1, -5], reduced = false): RenderedAudio => heard(3, (kit) => kit.feet(at, 0.1), { reduced });

  it('is three lots of drumming and then it has gone', () => {
    const audio = feet();
    const loud = Array.from({ length: 50 }, (_, i) => renderRms(audio, i * 0.05, (i + 1) * 0.05) > 0.01);
    const lots = loud.filter((is, i) => is && !loud[i - 1]).length;
    expect(lots).toBe(3);
    expect(renderRms(audio, 2.5, 3)).toBeLessThan(1e-4);
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.3);
  });

  it('is low, and has enough on top to come out of a telephone', () => {
    const audio = feet();
    expect(dominantFrequency(audio, 0.1, 0.5, 40, 3000)).toBeLessThan(230);
    expect(bandFraction(audio, 0.1, 0.5, 300, 2000)).toBeGreaterThan(0.08);
    expect(within(audio, 0.1, 0.45, 100, 1500)).toBeGreaterThan(0.02);
    expect(renderPeak(audio)).toBeLessThan(0.45);
    expect(renderPeak(feet([3, 0.1, -5], true))).toBeLessThan(renderPeak(audio) * 0.85);
  });

  it('is over there', () => {
    expect(leftward(feet([5, 0.1, -3]), 0.1, 2.3)).toBeLessThan(0.77);
    expect(renderRms(feet([12, 0.1, -16]), 0.1, 2.3)).toBeLessThan(renderRms(feet(), 0.1, 2.3) * 0.5);
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening(id = 'lantern_mesa') {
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
    setPresence(ritual, { position: vec3(-0.63, 0.9, -0.75) });
    const engine = bridge.engine!;
    const asked: [name: string, at: readonly [number, number, number]][] = [];
    for (const name of ['coyotes', 'feet'] as const) {
      Object.assign(engine.shadowPlay!, { [name]: (at: readonly [number, number, number]) => (asked.push([name, at]), 0) });
    }
    /** What the crickets and the animals were last told about how quiet it is. */
    const told = { crickets: 0, animals: 0 };
    const [ambience, wildlife] = [engine.setAmbienceConditions.bind(engine), engine.wildlife!.setAnimals.bind(engine.wildlife!)];
    engine.setAmbienceConditions = (conditions) => ((told.crickets = conditions.playerLoudness ?? 0), ambience(conditions));
    engine.wildlife!.setAnimals = (animals, hush) => ((told.animals = hush ?? 0), wildlife(animals, hush));
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        ritual.weather.precipitation = 0;
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    const press = (): void => {
      workHands(ritual.shadowPlay!);
      run(0.05);
      stopWorking(ritual.shadowPlay!);
      run(0.05);
    };
    const hold = (seconds: number): void => {
      workHands(ritual.shadowPlay!);
      run(seconds);
      stopWorking(ritual.shadowPlay!);
    };
    return { ritual, asked, told, run, press, hold };
  }

  it('is them, once, from the far side of the rock, with everything else gone quiet', async () => {
    const { ritual, asked, told, run, press, hold } = await evening();
    putHandsUp(ritual);
    press();
    hold(1.2);
    expect(asked).toEqual([]);
    run(3.2);
    expect(asked.map(([name]) => name)).toEqual(['coyotes']);
    const [x, , z] = asked[0]![1];
    expect(Math.hypot(x, z), 'never closer than very far').toBeGreaterThan(500);
    expect(Math.cos(Math.atan2(z, x) - ritual.shadowPlay!.toward), 'where they are looking').toBeGreaterThan(0.6);
    expect(told).toEqual({ crickets: expect.closeTo(1, 1), animals: expect.closeTo(1, 1) });
    run(20);
    expect(asked).toHaveLength(1);
    expect(told.animals).toBeLessThan(0.1);
  });

  it('is somebody else, in the brush, when a bird goes over', async () => {
    const { ritual, asked, told, run, press, hold } = await evening();
    putHandsUp(ritual);
    [1, 2, 3].forEach(press);
    expect(ritual.shadowPlay!.being).toBe('bird');
    hold(2);
    run(0.2);
    expect(asked.map(([name]) => name)).toEqual(['feet']);
    const [x, , z] = asked[0]![1];
    expect(Math.hypot(x, z)).toBeGreaterThan(4);
    expect(Math.hypot(x, z)).toBeLessThan(10);
    expect(told.crickets).toBeGreaterThan(0.5);
  });

  it('is nobody, anywhere else', async () => {
    const { ritual, asked, told, run } = await evening('pine_hollow');
    expect(ritual.shadowPlay).toBeNull();
    run(1);
    expect(asked).toEqual([]);
    expect(told).toEqual({ crickets: 0, animals: 0 });
  });
});
