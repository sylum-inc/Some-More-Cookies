/** What comes through the wall at Foxglove Fells, and what is out on the moor. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  SIM_DT,
  Rng,
  arrive,
  bentTo,
  closeness,
  createListening,
  createRitual,
  fingerOverGap,
  layWall,
  leaveTheWall,
  listenAtWall,
  setPresence,
  standsAt,
  stepRitual,
  vec3,
  type ListeningState,
  type RitualState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { CURLEW, CURLEW_FAR, lasts, type Line } from '../src/audio/calls.js';
import { ListeningKit } from '../src/audio/listening.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderChannelRms, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;
type FakeContext = ReturnType<typeof createFakeAudioContext>;

function heard(seconds: number, play: (kit: ListeningKit, ctx: FakeContext) => void, { reduced = false, seed = 0x77 } = {}): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const kit = new ListeningKit({ ctx: ctx as never, destination: ctx.destination as never, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(seed), mixer }, 'equalpower');
  play(kit, ctx);
  return renderOffline(ctx as never, seconds);
}

/** An ear to it, wherever that is by then, in so much of a wind. */
function listening(seconds: number, how: (state: ListeningState, t: number) => void, { windMs = 3, ...options }: { windMs?: number; reduced?: boolean } = {}): RenderedAudio {
  const state = createListening(layWall(new Rng('hollow').split('wall')));
  return heard(
    seconds,
    (kit, ctx) => {
      Object.assign(state, { there: true, windMs });
      for (let t = 0; t < seconds; t += 1 / 60) {
        ctx.currentTime = t;
        how(state, t);
        if (state.ear) state.gap = state.wall.gaps.reduce((best, _, i, gaps) => (Math.hypot(gaps[i]!.along - state.ear!.along, gaps[i]!.up - state.ear!.up) < Math.hypot(gaps[best]!.along - state.ear!.along, gaps[best]!.up - state.ear!.up) ? i : best), 0);
        kit.hear(state);
      }
      ctx.currentTime = 0;
    },
    options,
  );
}
const wall = layWall(new Rng('hollow').split('wall'));
const goTo = (gap: number) => (state: ListeningState): void => {
  const { along, up } = wall.gaps[gap]!;
  state.ear = { along, up };
};
/** Out of the whistler's way, with the note of one of the courses in each of them. */
const alone = wall.gaps
  .map((gap, i) => ({ i, hz: gap.hz, whistle: closeness(wall, wall.whistler, gap), along: gap.along, up: gap.up }))
  .filter(({ i, whistle, along, up }) => i !== wall.whistler && whistle < 0.01 && along > 1.4 && along < 2.7 && up > 0.25 && up < 1)
  .sort((a, b) => a.hz - b.hz);

describe('the wind in the wall', () => {
  it('is the note of whichever of them there is an ear to', () => {
    const some = [0, 0.3, 0.6, 0.95].map((share) => alone[Math.floor(share * (alone.length - 1))]!);
    expect(some.at(-1)!.hz).toBeGreaterThan(some[0]!.hz * 2.5);
    for (const { i, hz } of some) {
      const audio = listening(1.6, goTo(i), { windMs: 5 });
      const most = dominantFrequency(audio, 0.6, 1.6, 90, 1200);
      expect(Math.abs(12 * Math.log2(most / hz)), `${hz.toFixed(0)} Hz, and ${most.toFixed(0)} is heard`).toBeLessThan(0.6);
      expect(renderRms(audio, 0.6, 1.6)).toBeGreaterThan(0.012);
      expect(renderPeak(audio)).toBeLessThan(0.5);
    }
  });

  it('goes from one of them to the next with nothing in between but both of them', () => {
    const [a, b] = [alone[4]!, alone.at(-4)!];
    const audio = listening(3, (state, t) => {
      const much = Math.min(1, Math.max(0, (t - 1) / 0.8));
      state.ear = { along: a.along + (b.along - a.along) * much, up: a.up + (b.up - a.up) * much };
    }, { windMs: 5 });
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.12);
    expect(Math.abs(12 * Math.log2(dominantFrequency(audio, 0.4, 1, 90, 1200) / a.hz))).toBeLessThan(0.6);
    expect(Math.abs(12 * Math.log2(dominantFrequency(audio, 2.3, 3, 90, 1200) / b.hz))).toBeLessThan(0.6);
  });

  it('is more of it in more of a wind, and there is something to hear in none at all', () => {
    const { i } = alone[Math.floor(alone.length / 2)]!;
    const [calm, blowing] = [listening(1.6, goTo(i), { windMs: 0.1 }), listening(1.6, goTo(i), { windMs: 6 })];
    expect(renderRms(blowing, 0.6, 1.6)).toBeGreaterThan(renderRms(calm, 0.6, 1.6) * 3);
    expect(renderRms(calm, 0.6, 1.6)).toBeGreaterThan(1e-3);
  });

  it('is nothing until they are there, and nothing once they are not, and then none of it is going round', () => {
    // Before it is all taken down again, as what is played back here is what is left standing at the end.
    const audio = listening(3.2, (state, t) => {
      goTo(alone[6]!.i)(state);
      state.there = t > 0.5;
      if (t > 1.8) state.ear = null;
    });
    expect(renderRms(audio, 0, 0.48)).toBe(0);
    expect(renderRms(audio, 0.9, 1.7)).toBeGreaterThan(0.008);
    expect(renderRms(audio, 3, 3.2)).toBeLessThan(1e-4);
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.12);
    heard(1, (kit, ctx) => {
      const state: ListeningState = Object.assign(createListening(wall), { there: true, windMs: 3 });
      state.ear = { along: 1, up: 0.5 };
      expect(kit.listening).toBe(false);
      for (let i = 0; i < 90; i++) kit.hear(state);
      expect(kit.listening).toBe(true);
      // Five of them, the whistle, and the wind.
      expect(ctx.countOf('bufferSource')).toBe(7);
      expect(ctx.countOf('oscillator')).toBe(12);
      state.ear = null;
      for (let i = 0; i < 120; i++) {
        kit.hear(state);
        ctx.advance(1 / 60);
      }
      expect(kit.listening).toBe(false);
      kit.dispose();
      kit.dispose();
    });
  });

  it('is less for whoever would rather', () => {
    const { i } = alone[8]!;
    expect(renderRms(listening(1.6, goTo(i), { reduced: true }), 0.6, 1.6)).toBeLessThan(renderRms(listening(1.6, goTo(i)), 0.6, 1.6) * 0.85);
  });
});

describe('the one that whistles', () => {
  const gap = wall.gaps[wall.whistler]!;
  /** A finger comes over it from one second in, and is right over it a second later. */
  const audio = listening(3.4, (state, t) => {
    goTo(wall.whistler)(state);
    state.covered = Math.min(1, Math.max(0, t - 1));
  });

  it('is over all the rest of them', () => {
    const most = dominantFrequency(audio, 0.4, 1, 90, 3500);
    expect(Math.abs(12 * Math.log2(most / gap.hz))).toBeLessThan(0.3);
  });

  it('goes up as a finger comes over it, and stops', () => {
    for (const covered of [0.4, 0.7]) {
      const most = dominantFrequency(audio, 1 + covered - 0.02, 1 + covered + 0.08, 900, 3500);
      expect(Math.abs(12 * Math.log2(most / bentTo(gap, covered + 0.03))), `${covered} of it covered, ${most.toFixed(0)} Hz`).toBeLessThan(1);
    }
    expect(bandFraction(audio, 2.6, 3.3, 1200, 3000), 'there is only the wall').toBeLessThan(0.05);
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.2);
  });

  it('can be made out from beside it, under the one that they are at', () => {
    const next = wall.gaps
      .map((other, i) => ({ i, off: Math.hypot(other.along - gap.along, other.up - gap.up) }))
      .filter(({ i, off }) => i !== wall.whistler && off > 0.22 && off < 0.4)[0]!;
    const from = listening(1.6, goTo(next.i));
    const whistle = bandFraction(from, 0.6, 1.6, gap.hz * 0.94, gap.hz * 1.06);
    expect(whistle).toBeGreaterThan(0.003);
    expect(whistle).toBeLessThan(0.5);
  });
});

describe('a curlew', () => {
  const [near, far] = [heard(7, (kit) => kit.curlew(0, 55, false, 0.05)), heard(7, (kit) => kit.curlew(Math.PI / 2, 120, true, 0.05))];

  it('says what it is called after, going up, three times, and then runs away with itself', () => {
    const cur = CURLEW.slice(0, 3);
    for (const [at, line, slow] of cur) {
      const [low, high] = [dominantFrequency(near, 0.05 + at + 0.06 * slow, 0.05 + at + 0.18 * slow, 900, 3000), dominantFrequency(near, 0.05 + at + 0.4 * slow, 0.05 + at + 0.5 * slow, 900, 3000)];
      expect(high, `${at}`).toBeGreaterThan(low * 1.35);
      expect(lasts(line) * slow).toBeLessThan(0.7);
    }
    const [bubbling] = CURLEW.slice(-1);
    const from = 0.05 + bubbling![0];
    // How many times it comes and goes: twenty-four of them in three or four seconds.
    const steps = Array.from({ length: Math.floor((lasts(bubbling![1]) - 0.05) / 0.01) }, (_, i) => renderRms(near, from + i * 0.01, from + (i + 1) * 0.01));
    const loudest = Math.max(...steps);
    const up = steps.filter((is, i) => is > loudest * 0.2 && (steps[i - 1] ?? 0) <= loudest * 0.2).length;
    expect(up).toBeGreaterThan(18);
    expect(up).toBeLessThan(30);
  });

  it('is somewhere out there, and there is another a long way behind it', () => {
    expect(renderPeak(near)).toBeGreaterThan(0.08);
    expect(renderPeak(near)).toBeLessThan(0.3);
    expect(renderRms(far, 0, 5)).toBeLessThan(renderRms(near, 0, 5) * 0.6);
    // One of them is off to the east of them and the other to the south, and they are looking north.
    const [left, right] = [renderChannelRms(near, 0, 0, 5), renderChannelRms(near, 1, 0, 5)];
    expect(right).toBeGreaterThan(left * 1.5);
    const both = [renderChannelRms(far, 0, 0, 5), renderChannelRms(far, 1, 0, 5)];
    expect(Math.abs(both[0]! - both[1]!)).toBeLessThan(both[0]! * 0.25);
    for (const audio of [near, far]) expect(largestDiscontinuity(audio).delta).toBeLessThan(0.25);
  });

  it('is written down in order, and starts and ends with nothing', () => {
    for (const [, line] of [...CURLEW, ...CURLEW_FAR] as readonly (readonly [number, Line, number])[]) {
      const ats = line.map(([at]) => at);
      expect(ats).toEqual([...ats].sort((a, b) => a - b));
      expect(line[0]![2]).toBe(0);
      expect(line.at(-1)![2]).toBe(0);
      for (const [, hz, loud] of line) {
        expect(hz).toBeGreaterThan(900);
        expect(hz).toBeLessThan(3200);
        expect(loud).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening(id = 'foxglove_fells') {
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
    const kit = bridge.engine!.listening!;
    const called: boolean[] = [];
    const real = kit.curlew.bind(kit);
    Object.assign(kit, { curlew: (bearing: number, farM: number, second: boolean) => (called.push(second), real(bearing, farM, second)) });
    const fold = ritual.landmarks.find((one) => one.id === ritual.options.world.listening?.at);
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        const { listening: state } = ritual;
        if (fold && state) {
          const { x, z } = standsAt(fold, state.ear?.along ?? 1.4);
          setPresence(ritual, { position: vec3(x, 0, z) });
        }
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    return { ritual, run, kit, called };
  }

  it('is there with an ear to it and not without, and is answered twice', async () => {
    const { ritual, run, kit, called } = await evening();
    run(0.3);
    expect(kit.listening).toBe(false);
    expect(listenAtWall(ritual)).toBe(true);
    run(0.3);
    expect(kit.listening).toBe(true);
    const { listening: state } = ritual;
    const { along, up } = state!.wall.gaps[state!.wall.whistler]!;
    state!.ear = { along, up };
    run(1);
    expect(called).toEqual([]);
    fingerOverGap(ritual, true);
    run(1.4);
    fingerOverGap(ritual, false);
    run(8);
    expect(called).toEqual([false, true]);
    leaveTheWall(ritual);
    run(2.2);
    expect(kit.listening).toBe(false);
  });

  it('is nothing at a campsite with no such thing', async () => {
    const { ritual, run, kit, called } = await evening('pine_hollow');
    expect(listenAtWall(ritual)).toBe(false);
    run(0.3);
    expect(kit.listening).toBe(false);
    expect(called).toEqual([]);
  });
});
