/** A blade of grass between two thumbs, and what a cow has to say about it. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  JUST_RIGHT,
  PICK_S,
  Rng,
  SIM_DT,
  WHISTLING,
  arrive,
  blowOn,
  blowOnGrass,
  createRitual,
  createWhistle,
  noteOf,
  pullBlade,
  setPresence,
  stepRitual,
  stepWhistle,
  stopBlowing,
  stopWhistling,
  vec3,
  type RitualState,
  type WhistleState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { bandFraction, dominantFrequency, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { WhistleKit } from '../src/audio/whistle.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;
type FakeContext = ReturnType<typeof createFakeAudioContext>;

function heard(seconds: number, play: (kit: WhistleKit, ctx: FakeContext) => void, { reduced = false } = {}): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const deps = { ctx: ctx as never, destination: ctx.destination as never, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(0x77), mixer };
  play(new WhistleKit(deps, ctx.destination as never, 'equalpower'), ctx);
  ctx.currentTime = 0;
  return renderOffline(ctx as never, seconds);
}

/** One breath from the start of it to so long before the end, as tight as that all the way or as it goes. */
function breath(tight: number | ((t: number) => number), { can = true, seconds = 1.6, lets = 0.3, reduced = false }: { can?: boolean; seconds?: number; lets?: number; reduced?: boolean } = {}): RenderedAudio {
  const at = typeof tight === 'number' ? () => tight : tight;
  return heard(
    seconds,
    (kit, ctx) => {
      const whistle: WhistleState = createWhistle(can);
      blowOn(whistle);
      Object.assign(whistle, { readyS: 0, tight: at(0), pulledTo: at(0), heldAt: at(0) });
      const rng = new Rng(5);
      for (let t = 0; t < seconds; t += SIM_DT) {
        ctx.currentTime = t;
        if (t >= seconds - lets) stopBlowing(whistle);
        else if (typeof tight !== 'number') pullBlade(whistle, at(t) - at(0));
        stepWhistle(whistle, { free: true, speed: 0, mightCome: false, looking: null, noise: 0 }, SIM_DT, rng);
        kit.blow(whistle);
      }
    },
    { reduced },
  );
}

/** How much louder it is at its loudest than at its quietest, for stretches this long. */
function chops(audio: RenderedAudio, from: number, to: number, every = 0.004): number {
  const levels: number[] = [];
  for (let t = from; t < to; t += every) levels.push(renderRms(audio, t, t + every));
  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length * 0.92)]! / Math.max(1e-6, levels[Math.floor(levels.length * 0.08)]!);
}
const semitones = (a: number, b: number): number => Math.abs(12 * Math.log2(a / b));

describe('before it is a note', () => {
  it('flaps when it is too slack, and hisses when it is too tight', () => {
    const [slack, tight] = [breath(0.1, { can: false }), breath(0.98, { can: false })];
    expect(bandFraction(slack, 0.3, 1.2, 80, 900)).toBeGreaterThan(0.6);
    expect(bandFraction(tight, 0.3, 1.2, 2500, 7500)).toBeGreaterThan(0.6);
    // One of them comes and goes, and the other is all the same.
    expect(chops(slack, 0.3, 1.2)).toBeGreaterThan(chops(tight, 0.3, 1.2) * 1.5);
    for (const audio of [slack, tight]) {
      expect(renderRms(audio, 0.3, 1.2)).toBeGreaterThan(0.012);
      expect(renderRms(audio, 0.3, 1.2)).toBeLessThan(0.06);
    }
  });

  it('has some of the note in it when it is nearly right, and more the nearer it is', () => {
    const at = (tight: number): number => {
      const audio = breath(tight, { can: false });
      const hz = noteOf(tight);
      return bandFraction(audio, 0.3, 1.2, hz * 0.94, hz * 1.06);
    };
    const [far, nearer, nearly] = [at(0.28), at(0.44), at(0.56)];
    expect(nearer).toBeGreaterThan(far);
    expect(nearly).toBeGreaterThan(nearer);
    expect(nearly).toBeGreaterThan(0.25);
  });

  it('is a squawk the first time it is just right, and then it has gone', () => {
    const audio = breath(JUST_RIGHT, { can: false });
    const [loud, after] = [renderRms(audio, 0.12, 0.28), renderRms(audio, 0.6, 1.2)];
    expect(loud).toBeGreaterThan(after * 2);
    // Down, as it goes.
    expect(dominantFrequency(audio, 0.3, 0.38, 300, 2500)).toBeLessThan(noteOf(JUST_RIGHT) * 0.92);
  });
});

describe('a note', () => {
  it('is as high as the blade is tight, and there is nothing else to it', () => {
    for (const tight of [0.1, 0.35, 0.64, 0.9]) {
      const top = dominantFrequency(breath(tight), 0.4, 1.2, 200, 6000);
      // It may ring harder at twice that. It is the same note.
      const [once, twice] = [semitones(top, noteOf(tight)), semitones(top, noteOf(tight) * 2)];
      expect(Math.min(once, twice), String(tight)).toBeLessThan(0.7);
    }
  });

  it('goes up as it is pulled, without a break in it', () => {
    const audio = breath((t) => 0.1 + t * 0.5, { seconds: 1.9 });
    const heights = [0.4, 0.7, 1, 1.3].map((t) => dominantFrequency(audio, t, t + 0.12, 300, 1700));
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]! * 1.05);
    for (let t = 0.3; t < 1.5; t += 0.05) expect(renderRms(audio, t, t + 0.05), t.toFixed(2)).toBeGreaterThan(0.03);
  });

  it('breaks as it starts, which is what is so rude about it', () => {
    const audio = breath(0.4);
    const speaks = [...Array(60).keys()].map((i) => i * 0.005).find((t) => renderRms(audio, t, t + 0.02) > 0.05)!;
    const heights = [0, 0.03, 0.2].map((after) => dominantFrequency(audio, speaks + after, speaks + after + 0.03, 300, 1300));
    expect(heights[0]! / heights[2]!).toBeGreaterThan(1.12);
    expect(heights[1]).toBeLessThan(heights[0]!);
    expect(semitones(heights[2]!, noteOf(0.4))).toBeLessThan(0.7);
  });

  it('does not come and go while it is held', () => {
    // It shakes. It is there the whole time that it is shaking.
    for (const tight of [0.1, 0.4, 0.64, 1]) expect(chops(breath(tight), 0.4, 1.2, 0.02), String(tight)).toBeLessThan(3);
  });

  it('is the loudest thing there is to do here, and no louder than that', () => {
    const levels = [0.1, 0.5, 1].map((tight) => renderRms(breath(tight), 0.4, 1.2));
    for (const level of levels) {
      expect(level).toBeGreaterThan(0.045);
      expect(level).toBeLessThan(0.16);
    }
    // And less of it where an ear is sorest.
    expect(levels[2]).toBeLessThan(levels[1]!);
    for (const tight of [0, 0.3, 0.64, 1]) expect(renderPeak(breath(tight)), String(tight)).toBeLessThan(0.6);
    expect(renderRms(breath(0.5, { reduced: true }), 0.4, 1.2)).toBeLessThan(levels[1]! * 0.85);
  });

  it('stops when they do, and leaves nothing going round', () => {
    const audio = breath(0.5, { lets: 0.6 });
    expect(renderRms(audio, 1.35, 1.6)).toBeLessThan(0.002);
    heard(0.1, (kit, ctx) => {
      expect(kit.blowing).toBe(false);
      const none = { breath: 0, tight: 0.3, shakes: 0, speaks: 0, slipped: false };
      kit.blow(none);
      expect(ctx.countOf('oscillator')).toBe(0);
      kit.blow({ ...none, breath: 0.5 });
      expect(kit.blowing).toBe(true);
      kit.blow(none);
      expect(kit.blowing).toBe(false);
    });
  });
});

describe('the rest of it', () => {
  it('squeaks and gives as one is picked, before it is up between their thumbs', () => {
    const audio = heard(0.8, (kit) => void kit.pick(0.02));
    const squeak = bandFraction(audio, 0.22, 0.32, 1400, 3000);
    expect(squeak).toBeGreaterThan(0.5);
    expect(renderPeak(audio)).toBeLessThan(0.5);
    expect(renderRms(audio, PICK_S, 0.8)).toBeLessThan(0.003);
  });

  it('is answered by a cow, low, and from a very long way off', () => {
    let over = 0;
    const audio = heard(4, (kit) => void (over = kit.moo(0.6, 0.1)));
    expect(over).toBeGreaterThan(1.8);
    expect(over).toBeLessThan(3.4);
    expect(bandFraction(audio, 0.3, 2, 80, 800)).toBeGreaterThan(0.95);
    expect(dominantFrequency(audio, 0.9, 1.4, 60, 1000)).toBeLessThan(400);
    const cow = renderRms(audio, 0.3, 2);
    expect(cow).toBeGreaterThan(0.01);
    expect(cow).toBeLessThan(renderRms(breath(0.5), 0.4, 1.2) * 0.4);
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening(id = 'sweetgrass_coulee', knacks: readonly string[] = [WHISTLING]) {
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
      knacks,
    });
    arrive(ritual);
    ritual.stage = 'at-fire';
    setPresence(ritual, { position: vec3(5, 0, 2), facing: 0 });
    const engine = bridge.engine!;
    const kit = engine.whistle!;
    const did: string[] = [];
    const [pick, moo] = [kit.pick.bind(kit), kit.moo.bind(kit)];
    Object.assign(kit, { pick: () => (did.push('picked'), pick()), moo: (bearing: number) => (did.push('moo'), moo(bearing)) });
    const told = { loud: 0 };
    const ambience = engine.setAmbienceConditions.bind(engine);
    engine.setAmbienceConditions = (conditions) => ((told.loud = conditions.playerLoudness ?? 0), ambience(conditions));
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    return { ritual, run, kit, did, told };
  }

  it('picks one, sounds for as long as they blow, is answered, and everything small goes quiet for it', async () => {
    const { ritual, run, kit, did, told } = await evening();
    run(0.3);
    expect(kit.blowing).toBe(false);
    expect(told.loud).toBe(0);
    expect(blowOnGrass(ritual)).toBe(true);
    run(0.3);
    expect(did).toEqual(['picked']);
    expect(kit.blowing).toBe(false);
    run(1.4);
    expect(kit.blowing).toBe(true);
    expect(told.loud).toBe(1);
    stopWhistling(ritual);
    run(0.6);
    expect(kit.blowing).toBe(false);
    run(2.4);
    expect(did).toEqual(['picked', 'moo']);
    run(8);
    expect(told.loud).toBeLessThan(0.1);
  });

  it('is nothing at all where there is no grass to blow on', async () => {
    const { ritual, run, kit, did } = await evening('pine_hollow');
    expect(blowOnGrass(ritual)).toBe(false);
    run(1);
    expect([kit.blowing, ...did]).toEqual([false]);
  });
});
