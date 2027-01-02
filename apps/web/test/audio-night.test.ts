/**
 * What is always there: the wind, the water, and whoever sings.
 *
 * It was one bed for all twelve campsites. The sea, a beck and a tarn that nobody
 * has ever heard move were the same low noise at three volumes, the desert and
 * the swamp had the same cricket, and every one of them had a loon, an owl or a
 * nightjar every forty seconds. So what is asked here is mostly whether they are
 * different, whether they come from somewhere, and whether they do what each file
 * says that they do.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { SIM_DT, arrive, bringTheWind, createRitual, setPresence, sitOnSeat, standFromSeat, stepRitual, vec3, windAt, type RitualState } from '@somemore/sim';

import { NightAmbience, ambienceFromCampsite, windLevel, type AmbienceProfile, type Front } from '../src/audio/ambience.js';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import type { AudioEngine } from '../src/audio/engine.js';
import { InsectChorus, WHO_SINGS, type Evening, type Perches } from '../src/audio/insects.js';
import { after, turnOf } from '../src/audio/noise.js';
import { bandFraction, dominantFrequency, renderChannelRms, renderOffline, renderRms, spectrumOf, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { FakeBufferSourceNode, createFakeAudioContext, type FakeAudioContext } from '../src/audio/testing.js';
import { WaterBed, type WaterThere } from '../src/audio/water.js';
import { waterHere } from '../src/scene/whence.js';
import { campsiteRadiusM, soundOf, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;
const depsOf = (ctx: FakeAudioContext, seed = 0x77) => ({ ctx, destination: ctx.destination, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(seed), mixer: new MixerState() }) as never;
/** Halfway up everything there is in it, by how much of it there is, hertz. */
function middle(audio: RenderedAudio, from: number, to: number): number {
  const { magnitudes, binHz } = spectrumOf(audio, from, to);
  const all = magnitudes.reduce((sum, v) => sum + v * v, 0);
  let [sum, i] = [0, 0];
  while (sum < all / 2) sum += magnitudes[i++]! ** 2;
  return i * binHz;
}
const profileOf = (id: string): AmbienceProfile => ambienceFromCampsite(id, soundOf(getEnvironment(id)!, 'camp-night'));

/* --- The wind -------------------------------------------------------------- */

/** So hard for so long, at each of those, and nothing else. It does not come and go, so that they can be told apart. */
function blowing(id: string, winds: readonly number[], seconds = 4, front?: (t: number) => Front | null): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const profile = profileOf(id);
  const night = new NightAmbience(depsOf(ctx), { ...profile, wind: { ...profile.wind, gustiness: 0 } });
  night.start();
  for (let t = 0; t < winds.length * seconds; t += 0.05) {
    night.setWind(winds[Math.floor(t / seconds)]!, front?.(t) ?? null);
    ctx.advance(0.05);
  }
  return renderOffline(ctx, winds.length * seconds);
}

describe('the wind', () => {
  it('is more of it and higher, the harder it blows', () => {
    const audio = blowing('pine_hollow', [0.3, 0.9, 3, 6]);
    const loud = [0, 1, 2, 3].map((i) => renderRms(audio, i * 4 + 1.5, i * 4 + 4));
    const high = [0, 1, 2, 3].map((i) => middle(audio, i * 4 + 1.5, i * 4 + 4));
    for (const i of [1, 2, 3]) expect(loud[i]!, `${i}`).toBeGreaterThan(loud[i - 1]! * 1.2);
    expect(high[3]!).toBeGreaterThan(high[1]! * 1.2);
  });

  it('is in whatever is there for it to be in', () => {
    // How much of it is up where grass is, where needles are, and lower than either.
    const blow = (id: string): RenderedAudio => blowing(id, [getEnvironment(id)!.weather.baseWind * 1.6]);
    const [grass, needles, rock] = ['sweetgrass_coulee', 'pine_hollow', 'meltwater_cirque'].map(blow);
    const over2k = (audio: RenderedAudio): number => bandFraction(audio, 1.5, 4, 2000, 8000);
    expect(over2k(grass!)).toBeGreaterThan(over2k(needles!) * 1.15);
    expect(over2k(needles!)).toBeGreaterThan(over2k(rock!) * 3);
  });

  it('finds the note in the gantry once there is enough of it, and not before', () => {
    const audio = blowing('copperline_halt', [0.2, 3.5]);
    const at331 = (from: number): number => bandFraction(audio, from, from + 2.4, 318, 344) / bandFraction(audio, from, from + 2.4, 380, 460);
    expect(at331(1.5)).toBeLessThan(1.5);
    expect(at331(5.5)).toBeGreaterThan(5);
    expect(dominantFrequency(audio, 5.5, 8, 200, 900)).toBeCloseTo(331, -1);
  });

  it('can be stopped dead, and then goes on as it was', () => {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const night = new NightAmbience(depsOf(ctx), profileOf('foxglove_fells'));
    night.start();
    night.setWind(4, null);
    ctx.advance(4);
    night.hold(2);
    ctx.advance(6);
    const audio = renderOffline(ctx, 10);
    const was = renderRms(audio, 2, 4);
    // "Two seconds of total silence, then it all resumes."
    expect(renderRms(audio, 4.3, 5.9)).toBeLessThan(was * 0.02);
    expect(renderRms(audio, 7, 10)).toBeGreaterThan(was * 0.6);
  });

  it('is heard coming, from where it is coming from, and goes over', () => {
    // It is on its way from the right, and is there after five seconds.
    const audio = blowing('mirror_flats', [0.5], 10, (t) => ({ from: 0, awayM: (5 - t) * 9, x: 0, z: 0 }));
    const nobody = blowing('mirror_flats', [0.5], 10);
    const side = (channel: 0 | 1, from: number, to: number): number => renderChannelRms(audio, channel, from, to);
    // Nothing of it yet, and then more and more of it, and it is over there.
    expect(renderRms(audio, 0.2, 0.7)).toBeLessThan(renderRms(nobody, 0.2, 0.7) * 1.3);
    expect(renderRms(audio, 4, 4.8)).toBeGreaterThan(renderRms(audio, 2, 2.8) * 1.5);
    expect(side(1, 3.6, 4.6)).toBeGreaterThan(side(0, 3.6, 4.6) * 1.8);
    // And off over the other side of them.
    expect(side(0, 6.2, 7.2)).toBeGreaterThan(side(1, 6.2, 7.2) * 1.4);
    // Then there is nothing left of it but wind.
    expect(renderRms(audio, 9.3, 10)).toBeLessThan(renderRms(nobody, 9.3, 10) * 1.3);
  });

  it('is another night at another campsite, without a gap and without the last one under it', () => {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const night = new NightAmbience(depsOf(ctx), profileOf('sweetgrass_coulee'));
    night.start();
    night.setWind(5, null);
    const going = () => ctx.startedSources.filter((source) => source.stoppedAt === null || source.stoppedAt > ctx.currentTime + 0.01).length;
    ctx.advance(3);
    const before = going();
    night.setProfile(profileOf('copperline_halt'));
    night.setWind(2, null);
    expect(night.running).toBe(true);
    // What the grass was made of is not still going.
    expect(going()).toBeLessThanOrEqual(before + 2);
    ctx.advance(3);
    const audio = renderOffline(ctx, 6);
    expect(renderRms(audio, 3.4, 6)).toBeGreaterThan(0.001);
    night.dispose();
    expect(night.running).toBe(false);
    expect(() => night.start()).not.toThrow();
    expect(night.running).toBe(false);
  });
});

/* --- The water ------------------------------------------------------------- */

const CREEK: WaterThere = { kind: 'creek', flow: 'running', bearing: 0, distanceM: 4, widthM: 2.4, presence: 0.6 };
interface Bed {
  readonly water: WaterBed;
  readonly ctx: FakeAudioContext;
  /** So many seconds of it, and whatever is done at each moment of that. */
  readonly run: (seconds: number, each?: (t: number) => void) => void;
  readonly audio: () => RenderedAudio;
}
function bed(there: WaterThere | null, seed?: number): Bed {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const water = new WaterBed(depsOf(ctx, seed));
  water.place(there);
  water.setState(0, 0, 0.2);
  return {
    water,
    ctx,
    run: (seconds, each) => {
      for (let t = 0; t < seconds; t += 0.1) {
        each?.(t);
        water.pump(ctx.currentTime);
        ctx.advance(0.1);
      }
    },
    audio: () => renderOffline(ctx, ctx.currentTime),
  };
}
/** Everything that was put there one at a time, seconds. */
const onceOnly = (ctx: FakeAudioContext): number[] =>
  ctx.startedSources.filter((source): source is FakeBufferSourceNode => source instanceof FakeBufferSourceNode && !source.loop).map((source) => source.startedAt!).sort((a, b) => a - b);

/** The water at a campsite, as the bridge finds it there. */
function waterAt(id: string, visitIndex = 1): WaterThere | null {
  const environment = getEnvironment(id)!;
  const ritual = createRitual({ campsiteSeed: 'camp-night', environmentId: id, weatherProfile: environment.weather, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment), visitIndex });
  return waterHere(ritual, environment.ambience.waterPresence);
}

describe('the water', () => {
  it('makes no noise where it does not move, and some everywhere that it does', () => {
    const heard = Object.fromEntries(ENVIRONMENTS.map(({ id }) => [id, bed(waterAt(id)).water.heard]));
    expect(heard).toEqual({
      pine_hollow: true,
      longlight_shore: true,
      lantern_mesa: false,
      // The tarn is still. What fills it runs under the stones.
      meltwater_cirque: true,
      sweetgrass_coulee: true,
      // Black, and flat, and it has never moved.
      cicada_bottoms: false,
      ashfall_barrens: true,
      mirror_flats: false,
      foxglove_fells: true,
      cedar_switchback: true,
      copperline_halt: false,
      loonwater_narrows: true,
    });
  });

  it('comes from where it is', () => {
    // The creek is to the right of them, and then they have walked over it.
    const { run, audio } = bed(CREEK);
    run(3);
    const there = audio();
    expect(renderChannelRms(there, 1, 1, 3)).toBeGreaterThan(renderChannelRms(there, 0, 1, 3) * 3);
    const far = bed({ ...CREEK, distanceM: 24 });
    far.run(3);
    expect(renderRms(far.audio(), 1, 3)).toBeLessThan(renderRms(there, 1, 3) * 0.5);
  });

  it('is as loud as it is high, where it is a creek, and with little in it there is nothing that falls', () => {
    /** All of it, and how much of that is the falls: what goes over something has a great deal of low in it, and the sheet of it has not. */
    const heard = (id: string, high: number): { readonly loud: number; readonly falls: number } => {
      const { run, audio } = bed({ ...waterAt(id)!, high });
      run(5);
      const all = audio();
      return { loud: renderRms(all, 1, 5), falls: bandFraction(all, 1, 5, 200, 420) };
    };
    for (const id of ['pine_hollow', 'foxglove_fells', 'cedar_switchback']) {
      const [low, usual, high] = [0, 0.5, 1].map((level) => heard(id, level));
      expect(usual!.loud / low!.loud, id).toBeGreaterThan(1.6);
      expect(high!.loud / usual!.loud, id).toBeGreaterThan(1.35);
      expect(high!.falls, id).toBeGreaterThan(low!.falls * 1.15);
    }
    // It is the one evening's and not the next one's, and the sea and the lake have no such thing.
    const evenings = Array.from({ length: 6 }, (_, i) => waterAt('foxglove_fells', i + 1)!.high!);
    expect(Math.max(...evenings) - Math.min(...evenings)).toBeGreaterThan(0.3);
    for (const id of ['longlight_shore', 'loonwater_narrows', 'sweetgrass_coulee', 'ashfall_barrens']) expect(waterAt(id), id).not.toHaveProperty('high');
  });

  it('is beside whoever walks along it', () => {
    // A long way along the bank, and as near to it as they were.
    const heard = [0, 30].map((there) => {
      const { water, ctx, run, audio } = bed(CREEK);
      ctx.listener.positionZ.value = 30;
      water.setState(0, there, 0.2);
      run(4);
      return audio();
    });
    // One of them has been told that they have gone there.
    expect(renderRms(heard[1]!, 1, 4)).toBeGreaterThan(renderRms(heard[0]!, 1, 4) * 2);
    expect(renderChannelRms(heard[1]!, 1, 1, 4)).toBeGreaterThan(renderChannelRms(heard[1]!, 0, 1, 4) * 3);
  });

  it('is not the same thing at any two of them', () => {
    const seen = new Map<string, string>();
    for (const { id } of ENVIRONMENTS) {
      const there = waterAt(id);
      const { water, run, audio } = bed(there && { ...there, bearing: 0, distanceM: 4 });
      if (!water.heard) continue;
      run(9);
      const all = audio();
      // How high it is, and how much it comes and goes.
      const loud = Array.from({ length: 16 }, (_, i) => renderRms(all, 1 + i / 2, 1.5 + i / 2));
      const what = `${Math.round(Math.log2(middle(all, 1, 9)) * 3)}/${Math.round(Math.log2(Math.max(...loud) / (Math.min(...loud) + 1e-5)) * 1.5)}/${there!.presence}`;
      expect(seen.get(what), `${id} is ${seen.get(what)} over again`).toBeUndefined();
      seen.set(what, id);
    }
    expect(seen.size).toBe(8);
  });

  it('breathes, at the sea: in, and over, and back down the sand, and then nothing for a moment', () => {
    const { run, audio } = bed({ kind: 'sea', flow: 'tidal', bearing: 0, distanceM: 6, widthM: 400, presence: 0.95 });
    run(44);
    const all = audio();
    const loud = Array.from({ length: 80 }, (_, i) => renderRms(all, 4 + i / 2, 4.5 + i / 2));
    const most = Math.max(...loud);
    expect(Math.min(...loud)).toBeLessThan(most * 0.2);
    // "An enormous slow inhale and release": eight or twelve seconds from one to the next, and there are two places that it breaks.
    const breaks = loud.filter((v, i) => i > 0 && i < 79 && v > most * 0.45 && v >= loud[i - 1]! && v > loud[i + 1]!).length;
    expect(breaks).toBeGreaterThanOrEqual(4);
    expect(breaks).toBeLessThanOrEqual(12);
  });

  it('laps, at the lake, and it never becomes a rhythm until something has gone by', () => {
    const lake: WaterThere = { kind: 'lake', flow: 'lapping', bearing: 0, distanceM: 5, widthM: 700, presence: 0.85 };
    /** How much longer the longest wait is than the shortest, leaving out the ends of it. */
    const uneven = (times: readonly number[]): number => {
      const waits = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
      return waits[Math.floor(waits.length * 0.9)]! / waits[Math.floor(waits.length * 0.1)]!;
    };
    const quiet = bed(lake);
    quiet.run(60);
    const laps = onceOnly(quiet.ctx);
    expect(laps.length).toBeGreaterThan(25);
    expect(uneven(laps)).toBeGreaterThan(4);
    // The wake of a boat that they have not seen.
    const wake = bed(lake);
    wake.water.hurry(70);
    wake.run(60);
    const hurried = onceOnly(wake.ctx);
    expect(uneven(hurried)).toBeLessThan(1.5);
    expect(hurried.length).toBeGreaterThan(laps.length * 1.3);
    // And there is more of it in a wind.
    const rough = bed(lake);
    rough.run(60, () => rough.water.setState(0, 0, 0.9));
    expect(onceOnly(rough.ctx).length).toBeGreaterThan(laps.length * 1.2);
  });

  it('goes to another note for as long as it says, and then comes back to the one it was', () => {
    // "The hiss drops a fifth for thirty seconds and comes back."
    const vents: WaterThere = { kind: 'hot-spring', flow: 'seeping', bearing: 0, distanceM: 5, widthM: 2.2, presence: 0.7, vents: [[4, 0.1, 0]] };
    const { water, run, audio } = bed(vents);
    run(5, (t) => t === 0 && undefined);
    water.turn(-7, 6);
    run(18);
    const all = audio();
    const high = (from: number, to: number): number => middle({ ...all, channels: all.channels }, from, to);
    const [was, then, now] = [high(1, 5), high(8, 11), high(18, 23)];
    expect(then / was).toBeGreaterThan(0.55);
    expect(then / was).toBeLessThan(0.8);
    expect(now / was).toBeGreaterThan(0.9);
    expect(now / was).toBeLessThan(1.1);
  });

  it('stops coming out of the ground, all three of them together, and is back with all of that behind it', () => {
    // "The hiss that lay over everything is gone. Then it comes back on, all three at once."
    const vents: WaterThere = { kind: 'hot-spring', flow: 'seeping', bearing: 0, distanceM: 5, widthM: 2.2, presence: 0.5, vents: [[7, 0.1, 0], [-4, 0.1, 6], [-4, 0.1, -6]] };
    const { water, run, audio } = bed(vents);
    run(4);
    water.stop(6);
    run(14);
    const all = audio();
    const hiss = (from: number, to: number): number => renderRms(all, from, to) * Math.sqrt(bandFraction(all, from, to, 2500, 8000));
    expect(hiss(6.5, 9.5)).toBeLessThan(hiss(1, 4) * 0.02);
    expect(hiss(10.2, 10.8)).toBeGreaterThan(hiss(1, 4) * 1.35);
    expect(hiss(15, 18) / hiss(1, 4)).toBeGreaterThan(0.75);
    expect(hiss(15, 18) / hiss(1, 4)).toBeLessThan(1.35);
    // There is water moving underneath all the while, and now there is that to hear.
    expect(renderRms(all, 6.5, 9.5)).toBeGreaterThan(1e-4);

    // Whoever has gone somewhere else in the middle of it has not taken that with them.
    const left = bed(vents);
    left.run(1);
    left.water.stop(60);
    left.run(3);
    left.water.place(vents);
    left.run(3);
    const after = left.audio();
    expect(renderRms(after, 4.5, 7)).toBeGreaterThan(renderRms(after, 2.5, 4) * 3);
  });

  it('comes out of each of them where that is', () => {
    const sides = [6, -6].map((x) => {
      const { run, audio } = bed({ kind: 'hot-spring', flow: 'seeping', bearing: 0, distanceM: 5, widthM: 2.2, presence: 0.5, vents: [[x, 0.1, 0]] });
      run(3);
      const all = audio();
      return renderChannelRms(all, 1, 1, 3) / renderChannelRms(all, 0, 1, 3);
    });
    expect(sides[0]).toBeGreaterThan(1.5);
    expect(sides[1]).toBeLessThan(1 / 1.5);
  });

  it('is nothing much from a thin one, until somebody is beside it', () => {
    const thin = { kind: 'hot-spring', flow: 'seeping', bearing: 0, distanceM: 5, widthM: 2.2, presence: 0.35 } as const;
    const heard = [1.2, 9].map((x) => {
      const { run, audio } = bed({ ...thin, newVent: [x, 0.05, 0] });
      run(3);
      return renderRms(audio(), 1, 3);
    });
    expect(heard[0]).toBeGreaterThan(heard[1]! * 3);
    expect(heard[1]).toBeGreaterThan(0);
  });

  it('stays changed when a stone has moved, and a hundred stones later it is still a creek', () => {
    const { water, ctx, run } = bed({ ...CREEK, flow: 'rushing', widthM: 4 });
    run(1);
    const [tuned] = ctx.startedSources.filter((source): source is FakeBufferSourceNode => source instanceof FakeBufferSourceNode && source.loop && (source.buffer?.duration ?? 0) > 3);
    const made = tuned!.playbackRate.value;
    const notes: number[] = [];
    for (let i = 0; i < 100; i++) {
      water.turn(-0.8);
      run(4);
      notes.push(12 * Math.log2(tuned!.playbackRate.value / made));
    }
    // It is never the note that it was a moment ago, and never far from the first of them.
    for (let i = 1; i < notes.length; i++) expect(Math.abs(notes[i]! - notes[i - 1]!), `${i}`).toBeGreaterThan(0.5);
    expect(Math.max(...notes.map(Math.abs))).toBeLessThan(2);
  });

  it('is not there any more at the next campsite', () => {
    const { water, ctx, run, audio } = bed(CREEK);
    run(2);
    water.place(null);
    expect(water.heard).toBe(false);
    run(2);
    expect(renderRms(audio(), 2.2, 4)).toBe(0);
    for (const source of ctx.startedSources) expect(source.stoppedAt).not.toBeNull();
    water.dispose();
    expect(() => water.place(CREEK)).not.toThrow();
    expect(water.heard).toBe(false);
  });
});

/* --- Whoever sings --------------------------------------------------------- */

const SUMMER: Evening = { temperatureC: 19, windMs: 0.4, wetness: 0.1, dark: 1, sinceSunsetH: 3, x: 0, z: 0, speed: 0, loud: 0 };
const PERCHES: Perches = { turned: 0.4, lamp: [0.8, 0.6, 1.8], platform: [-14, 0.15, 6] };
interface Chorus {
  readonly insects: InsectChorus;
  readonly ctx: FakeAudioContext;
  readonly run: (seconds: number, evening?: Partial<Evening>, each?: () => void) => void;
}
function chorus(id: string, evening: Partial<Evening> = {}, seed?: number): Chorus {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const insects = new InsectChorus(depsOf(ctx, seed));
  insects.place(id, PERCHES);
  let now: Evening = { ...SUMMER, ...evening };
  return {
    insects,
    ctx,
    run: (seconds, more = {}, each) => {
      now = { ...now, ...more };
      for (let t = 0; t < seconds; t += 0.1) {
        insects.setState(now);
        insects.pump(ctx.currentTime);
        each?.();
        ctx.advance(0.1);
      }
    },
  };
}

describe('whoever sings', () => {
  it('is somebody at every campsite but the ones where it says that there is nobody', () => {
    expect(Object.keys(WHO_SINGS).sort()).toEqual(ENVIRONMENTS.map(({ id }) => id).sort());
    expect(WHO_SINGS['ashfall_barrens']).toEqual([]);
    // Two of them, at Lantern Mesa, and that is all the insects there are.
    expect(chorus('lantern_mesa').insects.many).toBe(2);
    expect(chorus('longlight_shore').insects.many).toBe(1);
  });

  it('is as many as each of them says, and most of all in the swamp', () => {
    // "You see them rather than hear them": there are plenty at Ashfall.
    const there = ENVIRONMENTS.filter(({ id }) => id !== 'ashfall_barrens').map(({ id, ambience }) => ({ id, says: ambience.insectDensity, many: WHO_SINGS[id]!.length }));
    // Whoever says more has more, however two of them are taken, if it is by enough to matter.
    for (const one of there) for (const other of there) {
      if (one.says > other.says * 1.5) expect(one.many, `${one.id} and ${other.id}`).toBeGreaterThanOrEqual(other.many);
    }
    // "At a volume that is genuinely hard to talk over."
    const [swamp, prairie] = ['cicada_bottoms', 'sweetgrass_coulee'].map((id) => {
      const { ctx, run } = chorus(id, { temperatureC: 24 });
      run(11);
      return renderRms(renderOffline(ctx, 11));
    });
    expect(swamp!).toBeGreaterThan(prairie! * 2);
  });

  it('is nobody in the cold, and nobody by day but the ones that sing by day', () => {
    for (const { id } of ENVIRONMENTS) {
      const freezing = chorus(id, { temperatureC: -2 });
      freezing.run(2);
      if (!['longlight_shore', 'cedar_switchback', 'meltwater_cirque'].includes(id)) expect(freezing.insects.singing, `${id}, freezing`).toBe(0);
      const noon = chorus(id, { dark: 0, sinceSunsetH: -5 });
      noon.run(2);
      if (id !== 'foxglove_fells') expect(noon.insects.singing > 0, `${id}, at noon`).toBe(id === 'cicada_bottoms');
    }
  });

  it('stops at the same moment when somebody makes a noise, and nobody wants to be the first to start again', () => {
    // "Stops dead if you stand up too fast, then restarts one voice at a time."
    const { insects, run } = chorus('pine_hollow');
    run(3);
    expect(insects.singing).toBe(insects.many);
    run(0.1, { loud: 1 });
    expect(insects.singing).toBe(0);
    run(4);
    expect(insects.singing).toBe(0);
    const back: number[] = [];
    let since = 0;
    run(18, { loud: 0 }, () => {
      while (back.length < insects.singing) back.push(since);
      since += 0.1;
    });
    expect(back).toHaveLength(insects.many);
    expect(back[0]!).toBeGreaterThan(3);
    // One at a time: there is a wait between any of them and the next.
    for (let i = 1; i < back.length; i++) expect(back[i]! - back[i - 1]!, `${i}`).toBeGreaterThan(0.3);
    expect(back[back.length - 1]!).toBeLessThan(16);
  });

  it('is heard to stop', () => {
    const { insects, ctx, run } = chorus('pine_hollow');
    run(4);
    insects.hush(3);
    run(4);
    const audio = renderOffline(ctx, 8);
    expect(renderRms(audio, 1, 4)).toBeGreaterThan(0.002);
    expect(renderRms(audio, 4.15, 7)).toBeLessThan(renderRms(audio, 1, 4) * 0.02);
  });

  it('all comes back at once when nothing caused it', () => {
    // "Two seconds of total silence, then it all resumes. Nothing caused it. Nothing follows it."
    const { insects, run } = chorus('cicada_bottoms');
    run(1);
    const all = insects.singing;
    insects.hush(2, true);
    expect(insects.singing).toBe(0);
    run(1.8);
    expect(insects.singing).toBe(0);
    run(0.4);
    expect(insects.singing).toBe(all);
  });

  it('minds somebody walking up to it, and only the one of them that it is', () => {
    const { insects, run } = chorus('pine_hollow');
    run(2);
    const all = insects.singing;
    // Up to the first of them, at a walk, and then standing there.
    const [turn, metres] = WHO_SINGS['pine_hollow']![0]!.at as readonly [number, number];
    const bearing = PERCHES.turned + turn * 2 * Math.PI;
    const there = { x: Math.cos(bearing) * (metres - 1), z: Math.sin(bearing) * (metres - 1) };
    run(1, { ...there, speed: 1.4 });
    expect(insects.singing).toBe(all - 1);
    run(12, { speed: 0 });
    expect(insects.singing).toBe(all);
    // Somebody who takes their time about it is no trouble to anybody.
    const slowly = chorus('pine_hollow');
    slowly.run(2, { ...there, speed: 0.3 });
    expect(slowly.insects.singing).toBe(all);
  });

  it('is one, and then a second one answering, and long true silences: Lantern Mesa', () => {
    const { ctx, run } = chorus('lantern_mesa');
    run(400);
    const sung = onceOnly(ctx);
    expect(sung.length).toBeGreaterThan(8);
    const waits = sung.slice(1).map((t, i) => t - sung[i]!);
    // First the one at forty metres, and the other eleven seconds after it, every time.
    for (let i = 0; i < waits.length; i += 2) expect(waits[i]!).toBeCloseTo(11.5, 1);
    for (let i = 1; i < waits.length; i += 2) expect(waits[i]!).toBeGreaterThan(20);
    // And between them there is nothing at all.
    const audio = renderOffline(ctx, sung[2]!);
    expect(renderRms(audio, sung[0]!, sung[0]! + 8)).toBeGreaterThan(0.001);
    expect(renderRms(audio, sung[1]! + 11, sung[2]!)).toBe(0);
  });

  it('pulses about every eleven seconds: the cicadas', () => {
    const { ctx, run } = chorus('cicada_bottoms', { temperatureC: 26 });
    // Only the band of them, which is what goes on by day.
    run(30, { dark: 0 });
    const audio = renderOffline(ctx, 30);
    const loud = Array.from({ length: 56 }, (_, i) => renderRms(audio, 1 + i / 2, 1.5 + i / 2));
    // It is that long between one and the next, whoever's they are.
    const like = (lag: number): number => {
      const mean = loud.reduce((sum, v) => sum + v, 0) / loud.length;
      let [both, all] = [0, 0];
      for (let i = 0; i + lag < loud.length; i++) both += (loud[i]! - mean) * (loud[i + lag]! - mean);
      for (const v of loud) all += (v - mean) ** 2;
      return both / all;
    };
    expect(Math.max(like(20), like(21), like(22))).toBeGreaterThan(0.3);
    expect(like(11)).toBeLessThan(0);
  });

  it('finds their ear about once a minute, and goes past it: the mosquito', () => {
    const { ctx, run } = chorus('meltwater_cirque', { temperatureC: 6, sinceSunsetH: 0.5 });
    run(300);
    const bites = onceOnly(ctx);
    expect(bites.length).toBeGreaterThanOrEqual(3);
    expect(bites.length).toBeLessThanOrEqual(8);
    // It is there and gone: loudest in the middle of it.
    const audio = renderOffline(ctx, 4.5, { startTime: bites[0]! });
    expect(renderRms(audio, 1.4, 2.2)).toBeGreaterThan(Math.max(renderRms(audio, 0, 0.4), renderRms(audio, 4, 4.4)) * 6);
    // "Only in the first hour after dusk", and never in any wind.
    for (const [why, evening] of [['two hours after', { sinceSunsetH: 2 }], ['in a wind', { sinceSunsetH: 0.5, windMs: 4 }]] as const) {
      const none = chorus('meltwater_cirque', { temperatureC: 6, ...evening });
      none.run(200);
      expect(onceOnly(none.ctx), why).toEqual([]);
    }
  });

  it('hates smoke: the midges are not at the fire, and are out past it', () => {
    const { insects, run } = chorus('foxglove_fells', { temperatureC: 10, x: 1, z: 0 });
    run(1);
    expect(insects.singing).toBe(0);
    run(1, { x: 5 });
    expect(insects.singing).toBe(1);
  });

  it('is gone from the flats after dark: the flies', () => {
    const { insects, run } = chorus('mirror_flats', { sinceSunsetH: -0.2, dark: 0.3 });
    run(1);
    expect(insects.singing).toBe(1);
    run(6, { sinceSunsetH: 1.4, dark: 1 });
    expect(insects.singing).toBe(0);
  });

  it('is slower and lower on a cold night, which is how to tell what sort of a night it is', () => {
    const rate = (temperatureC: number): number => {
      const { ctx, run } = chorus('copperline_halt', { temperatureC });
      run(1);
      return ctx.startedSources.filter((source): source is FakeBufferSourceNode => source instanceof FakeBufferSourceNode)[0]!.playbackRate.value;
    };
    expect(rate(8)).toBeLessThan(rate(16));
    expect(rate(16)).toBeLessThan(rate(26));
  });

  it('is taken down for somebody who has asked for that', () => {
    const loud = [false, true].map((reduced) => {
      const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
      const mixer = new MixerState();
      mixer.setReducedAudioIntensity(reduced);
      const insects = new InsectChorus({ ...(depsOf(ctx) as object), mixer } as never);
      insects.place('sweetgrass_coulee', PERCHES);
      insects.setState(SUMMER);
      ctx.advance(5);
      return renderRms(renderOffline(ctx, 5), 2, 5);
    });
    expect(loud[1]!).toBeLessThan(loud[0]! * 0.7);
    expect(loud[1]!).toBeGreaterThan(0);
  });
});

/* --- What goes round ------------------------------------------------------- */

describe('what goes round and round', () => {
  it('has no place in it where it does', () => {
    // Everything that is made once and then loops, at every campsite.
    const seen = new Map<string, Float32Array>();
    for (const { id } of ENVIRONMENTS) {
      for (const { ctx } of [chorus(id, { sinceSunsetH: -0.2, temperatureC: 20 }), bed(waterAt(id))]) {
        ctx.advance(0.1);
      }
      const one = chorus(id, { sinceSunsetH: -0.2, dark: 0.9, temperatureC: 20, x: 4 });
      one.run(0.2);
      for (const { ctx } of [one, bed(waterAt(id))]) {
        for (const source of ctx.startedSources) {
          if (!(source instanceof FakeBufferSourceNode) || !source.loop || !source.buffer) continue;
          // The beds of plain noise are asked about by themselves, and go round before the end of what they are in.
          if (source.loopEnd > 0) continue;
          seen.set(`${id} ${source.buffer.duration.toFixed(2)}`, source.buffer.getChannelData(0));
        }
      }
    }
    expect(seen.size).toBeGreaterThan(8);
    const jumps: string[] = [];
    for (const [name, out] of seen) {
      let most = 0;
      for (let i = 1; i < out.length; i++) most = Math.max(most, Math.abs(out[i]! - out[i - 1]!));
      if (Math.abs(out[0]! - out[out.length - 1]!) > most) jumps.push(name);
    }
    expect(jumps).toEqual([]);
  });

  it('is what it would have been the long way round', () => {
    const shape = (x: number): number => Math.sin(x) + 0.4 * Math.cos(3 * x);
    const turn = turnOf(shape);
    let worst = 0;
    for (let turns = -3; turns < 40; turns += 0.0137) worst = Math.max(worst, Math.abs(after(turns, turn) - shape(turns * 2 * Math.PI)));
    expect(worst).toBeLessThan(1e-4);
    // A shape that has a corner in it is right at the corner as well.
    expect(after(7, turnOf((x) => (x < Math.PI ? 1 : 0)))).toBe(1);
  });
});

/* --- As the game has them -------------------------------------------------- */

interface Night {
  readonly ritual: RitualState;
  readonly engine: AudioEngine;
  readonly ctx: FakeAudioContext;
  readonly run: (seconds: number, each?: () => void) => void;
}
async function night(id: string): Promise<Night> {
  const environment = getEnvironment(id)!;
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 }, noiseBank: { loopSeconds: 1 } });
  bridge.setCampsite(id, soundOf(environment, 'camp-night'));
  await bridge.unlock();
  const ritual = createRitual({ campsiteSeed: 'camp-night', environmentId: id, startWindow: 'deep-night', weatherProfile: { ...environment.weather, weights: { clear: 1 }, transitionSeconds: 99999 }, world: { ...worldContentFor(environment), wildlife: [] }, walkableRadiusM: campsiteRadiusM(environment) });
  arrive(ritual);
  ritual.stage = 'at-fire';
  ritual.place.untilDistant = 1e6;
  const engine = bridge.engine!;
  const run = (seconds: number, each?: () => void): void => {
    for (let t = 0; t < seconds; t += SIM_DT) {
      stepRitual(ritual, SIM_DT);
      each?.();
      bridge.update(ritual);
      engine.pump(ctx.currentTime);
      ctx.advance(SIM_DT);
    }
  };
  return { ritual, engine, ctx, run };
}
/** What one of them was last told. */
function told<K extends object, M extends keyof K>(kit: K, way: M): { last: () => K[M] extends (...args: infer A) => unknown ? A : never } {
  let last: unknown[] = [];
  const real = (kit[way] as (...args: unknown[]) => unknown).bind(kit);
  Object.assign(kit, { [way]: (...args: unknown[]) => ((last = args), real(...args)) });
  return { last: () => last as never };
}

describe('a night, as the game has it', () => {
  it('has the water where the water is, and whoever sings there, from the first of it', async () => {
    const { ritual, engine, run } = await night('foxglove_fells');
    expect(engine.water!.heard).toBe(false);
    run(0.05);
    expect(engine.water!.heard).toBe(true);
    expect(engine.insects!.many).toBe(1);
    // It is the wind that is blowing, and it is the wind that they are standing in.
    const wind = told(engine.ambience!, 'setWind');
    setPresence(ritual, { position: vec3(3, 0, -2) });
    run(1);
    const [windMs, front] = wind.last();
    expect(windMs).toBeCloseTo(windAt(ritual.weather, 3, -2), 6);
    expect(front).toBeNull();
    expect(windLevel(engine.ambience!.profile as AmbienceProfile, windMs)).toBeGreaterThan(0);
  });

  it('is another place when it is another place', async () => {
    const { ritual, engine, run } = await night('pine_hollow');
    run(0.05);
    const [placed, sang] = [told(engine.water!, 'place'), told(engine.insects!, 'place')];
    run(1);
    // Once a visit, and not sixty times a second.
    expect(placed.last()).toEqual([]);
    expect(sang.last()).toEqual([]);
    expect(ritual.water!.spec.kind).toBe('creek');
  });

  it('hears a line of wind coming from where they are and not from where the fire is', async () => {
    const { ritual, engine, run } = await night('mirror_flats');
    run(0.1);
    const wind = told(engine.ambience!, 'setWind');
    const line = bringTheWind(ritual.weather, { inS: 6, strongMs: 4 });
    // Eighteen metres out to meet it.
    const at = vec3(Math.cos(line.from) * 18, 0, Math.sin(line.from) * 18);
    setPresence(ritual, { position: at });
    let [felt, heard] = [NaN, NaN];
    let t = 0;
    const calm = windAt({ ...ritual.weather, line: null }, 0, 0);
    run(9, () => {
      t += SIM_DT;
      const [windMs, front] = wind.last() as [number | undefined, Front | null | undefined];
      if (Number.isNaN(felt) && (windMs ?? 0) > calm + 1.5) felt = t;
      if (Number.isNaN(heard) && front && front.awayM < 40) heard = t;
    });
    // Two seconds before it would have been at the fire, and they have heard it for some time.
    expect(felt).toBeGreaterThan(3.6);
    expect(felt).toBeLessThan(5.2);
    expect(heard).toBeLessThan(felt - 2);
  });

  it('goes quiet for somebody getting up off a log, and not for one sitting down on it', async () => {
    const { ritual, engine, run } = await night('pine_hollow');
    ritual.weather.temperatureC = 18;
    const warm = (): void => void (ritual.weather.temperatureC = 18);
    run(2, warm);
    const all = engine.insects!.singing;
    expect(all).toBeGreaterThan(2);
    sitOnSeat(ritual);
    run(3, warm);
    expect(engine.insects!.singing).toBe(all);
    standFromSeat(ritual);
    run(0.1, warm);
    expect(engine.insects!.singing).toBe(0);
    run(18, warm);
    expect(engine.insects!.singing).toBe(all);
  });

  it('goes quiet for a camera, which is a flash and a bang', async () => {
    const { ritual, engine, run } = await night('pine_hollow');
    const warm = (): void => void (ritual.weather.temperatureC = 18);
    run(2, warm);
    expect(engine.insects!.singing).toBeGreaterThan(2);
    setPresence(ritual, { startle: 1 });
    run(0.1, warm);
    expect(engine.insects!.singing).toBe(0);
  });

  it('has none of the old calls in it: nothing speaks up for ten minutes that nobody put there', async () => {
    // The desert, on a night that is too cold for either cricket, with the fire out.
    const { ritual, engine, ctx, run } = await night('lantern_mesa');
    const cold = (): void => void (ritual.weather.temperatureC = -3);
    run(1, cold);
    engine.setFireState({ intensity: 0, emberHeat: 0, crackleRate: 0 });
    const calls = [told(engine.calling!, 'loon'), told(engine.wildlife!, 'call'), told(engine.far!, 'play')];
    run(60, cold);
    expect(calls.map((one) => one.last())).toEqual([[], [], []]);
    expect(ctx.currentTime).toBeGreaterThan(60);
  });
});
