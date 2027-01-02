/**
 * What is heard a long way off.
 *
 * Every campsite has four or five of these and a sentence about what each one is
 * like, and fifty-two of the fifty-four were the sentence and nothing else: a
 * foghorn in square brackets, over the same quiet as before. So the first thing
 * asked here is whether there is anything to hear, of all of them, as the game
 * asks for it. The rest is the sentences.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { LINE_LASTS, SIM_DT, arrive, createRitual, setPresence, stepRitual, type DistantSoundSpec, type RitualState } from '@somemore/sim';

import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import type { AudioEngine } from '../src/audio/engine.js';
import { DOES_TO_THE_BEDS, FAR, FELT_MS, FarKit, WHEEL_TURNS_S, hasSound, type Whence } from '../src/audio/far.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderChannelRms, renderOffline, renderPeak, renderRms, spectrumOf, type RenderedAudio } from '../src/audio/offline.js';
import { TUBE_HZ } from '../src/audio/rail.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { gateSwung } from '../src/scene/Landmarks.js';
import { PLANE, ROUND_FROM_THE_WATER, stormNow, whence } from '../src/scene/whence.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const EVERY = ENVIRONMENTS.flatMap((environment) => environment.ambience.distantEvents.map((heard) => [heard.id, environment.id, heard as DistantSoundSpec] as const));
/** The ones that go on for minutes. There is nothing in any of them over two kilohertz. */
const LONG = ['freight_train', 'distant_truck', 'plane_high'];
/** Ahead of whoever is listening, and a little to the right. */
const THERE: Whence = { at: [30, 2, -18] };

interface Heard {
  readonly audio: RenderedAudio;
  /** When it said that it would be over, seconds after it began. */
  readonly over: number;
}

const BEGINS = 0.05;
const kept = new Map<string, Heard>();
/** One of them, by itself, from over there. The same one is not made twice. It need not be all of it. */
function heard(id: string, { from = THERE, reduced = false, only = Infinity }: { from?: Whence; reduced?: boolean; only?: number } = {}): Heard {
  const key = JSON.stringify([id, from, reduced, only]);
  const was = kept.get(key);
  if (was) return was;
  const ctx = createFakeAudioContext({ sampleRate: LONG.includes(id) ? 4000 : 16000, state: 'running' });
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  const deps = { ctx, destination: ctx.destination, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(0x77), mixer };
  const over = new FarKit(deps as never, 'equalpower').play(id, from, BEGINS)! - BEGINS;
  const it = { audio: renderOffline(ctx, BEGINS + Math.min(only, over + 0.8)), over };
  kept.set(key, it);
  return it;
}

/** How loud it is, so often. */
function shape({ audio }: Heard, step: number): number[] {
  return Array.from({ length: Math.floor(audio.durationSeconds / step) }, (_, i) => renderRms(audio, i * step, (i + 1) * step));
}
/** Every stretch that is louder than so much of the loudest of it, with at least so long between any two: when, and for how long. */
function stretches(one: Heard, over: number, apart: number, step = 0.02): { at: number; long: number }[] {
  const loud = shape(one, step);
  const most = Math.max(...loud);
  const found: { at: number; long: number }[] = [];
  loud.forEach((much, i) => {
    if (much < over * most) return;
    const last = found[found.length - 1];
    if (last && i * step - (last.at + last.long) < apart) last.long = (i + 1) * step - last.at;
    else found.push({ at: i * step, long: step });
  });
  return found.map(({ at, long }) => ({ at: at - BEGINS, long }));
}
const note = ({ audio }: Heard, from: number, to: number, low = 40, high = 4000): number => dominantFrequency(audio, BEGINS + from, BEGINS + to, low, high);
/** How much there is at exactly that, beside how much there is either side of it. */
function rings({ audio }: Heard, from: number, to: number, hz: number): number {
  const { magnitudes, binHz } = spectrumOf(audio, BEGINS + from, BEGINS + to);
  const most = (low: number, high: number): number => Math.max(...magnitudes.slice(Math.floor(low / binHz), Math.ceil(high / binHz)));
  return most(hz * 0.985, hz * 1.015) / Math.max(most(hz * 0.9, hz * 0.955), most(hz * 1.045, hz * 1.1));
}

/** An evening with the sound on, and everything that was asked for because something was heard. */
async function evening(environmentId: string): Promise<{ ritual: RitualState; asked: { what: string; with: readonly unknown[]; gave: unknown }[]; hear: (heard: DistantSoundSpec) => void; engine: AudioEngine }> {
  const environment = getEnvironment(environmentId)!;
  const ctx = createFakeAudioContext({ sampleRate: 16000, state: 'running' });
  const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 }, noiseBank: { loopSeconds: 1 } });
  bridge.setCampsite(environmentId, { ...environment.ambience, wind: { ...environment.ambience.wind, usualMs: environment.weather.baseWind }, ground: environment.scene.ground });
  await bridge.unlock();
  const ritual = createRitual({ campsiteSeed: 'camp-night', environmentId, weatherProfile: environment.weather, world: worldContentFor(environment), walkableRadiusM: campsiteRadiusM(environment) });
  arrive(ritual);
  // Nothing else is to be heard but what is asked for.
  ritual.place.untilDistant = 1e6;
  const engine = bridge.engine!;
  const asked: { what: string; with: readonly unknown[]; gave: unknown }[] = [];
  const watch = (name: string, kit: object, ...ways: string[]): void => {
    for (const way of ways) {
      const real = (kit as Record<string, (...args: unknown[]) => unknown>)[way]!.bind(kit);
      Object.assign(kit, { [way]: (...args: unknown[]) => {
        const gave = real(...args);
        asked.push({ what: `${name}.${way}`, with: args, gave });
        return gave;
      } });
    }
  };
  watch('far', engine.far!, 'play');
  watch('calling', engine.calling!, 'loon');
  watch('listening', engine.listening!, 'curlew');
  watch('shadowPlay', engine.shadowPlay!, 'coyotes');
  watch('whistle', engine.whistle!, 'moo');
  watch('falling', engine.falling!, 'thunder');
  watch('water', engine.water!, 'turn', 'hurry', 'hold', 'stop');
  watch('insects', engine.insects!, 'hush');
  watch('ambience', engine.ambience!, 'hold');
  const step = (spec: DistantSoundSpec | null): void => {
    stepRitual(ritual, SIM_DT);
    ritual.place.heard = spec;
    bridge.update(ritual);
    ctx.advance(SIM_DT);
  };
  for (let i = 0; i < 3; i++) step(null);
  asked.length = 0;
  return { ritual, asked, hear: step, engine };
}

describe('something a long way off', () => {
  it('has a sound, or does something to one, or is wind, all of them', async () => {
    const silent: string[] = [];
    for (const { id, ambience } of ENVIRONMENTS) {
      const { ritual, asked, hear } = await evening(id);
      for (const spec of ambience.distantEvents as readonly DistantSoundSpec[]) {
        asked.length = 0;
        const { bearing } = ritual.place;
        hear(spec);
        // What a line of wind does is in the wind.
        if (!spec.line && !asked.some(({ what, gave }) => what !== 'far.play' || gave !== null)) silent.push(`${id}: ${spec.id}`);
        // And it is from where the campsite says that it is.
        const played = asked.find(({ what, gave }) => what === 'far.play' && gave !== null);
        if (played) expect(played.with[1], spec.id).toEqual(whence(spec, { ...ritual, place: { ...ritual.place, bearing } }));
      }
    }
    expect(silent).toEqual([]);
    expect(EVERY.length).toBe(54);
  });

  it('is somewhere: there is nothing here that no campsite has', () => {
    const happens = ENVIRONMENTS.flatMap(({ secrets }) => secrets.flatMap((secret) => (secret.happens ? [secret.id, ...(secret.happens.later ?? []).map(({ sounds }) => sounds)] : [])));
    const ids = new Set([...EVERY.map(([id]) => id), ...happens]);
    for (const id of [...Object.keys(FAR), ...Object.keys(DOES_TO_THE_BEDS), ...Object.keys(FELT_MS)]) expect(ids, id).toContain(id);
    expect(hasSound('nothing_of_the_kind')).toBe(false);
  });

  it.each([
    // "The wrong way for a car, and too steady for a person. It passes, and the crickets pick up again."
    ['pine_hollow', 'ph_lantern_on_the_road', 'insects.hush', 100, true],
    // "The hiss stops, and you can hear the fire from here."
    ['ashfall_barrens', 'ab_the_ground_breathes', 'water.stop', 90, undefined],
  ] as const)('is done by what takes place as well, once, from when that began (%s)', async (id, secretId, what, lasts, more) => {
    const { happens } = getEnvironment(id)!.secrets.find((secret) => secret.id === secretId)!;
    for (const seconds of [0, 60]) {
      const { ritual, asked, hear } = await evening(id);
      // Waiting for somebody to look that way, who does not.
      setPresence(ritual, { inSight: [] });
      const going = (secretId: string) => ({ secretId, spec: { ...happens!, begins: 'in-sight' as const }, waits: true, waitedS: 0, seconds, staysS: Infinity, seenS: 0, told: false, came: 0, unseenS: 0 });
      // And something else has been going on since before that, all night, which does nothing to any of it.
      ritual.discovery.happenings.push({ ...going('the_lamp'), waits: false });
      const one = going(secretId);
      ritual.discovery.happenings.push(one);
      // They are asked for a sound of their own as well, and have none.
      const did = (): typeof asked => asked.filter(({ gave }) => gave !== null);
      hear(null as never);
      expect(did()).toEqual([]);
      one.waits = false;
      for (let i = 0; i < 30; i++) hear(null as never);
      expect(did().map((ask) => ask.what)).toEqual([what]);
      const [forS, together] = did()[0]!.with as [number, boolean | undefined];
      expect(forS).toBeCloseTo(lasts - seconds, 1);
      expect(together).toBe(more);
    }
  });

  it('is heard to happen by whoever was here then, from over there, and by nobody who came later', async () => {
    const { happens } = getEnvironment('meltwater_cirque')!.secrets.find(({ id }) => id === 'mc_the_thaw')!;
    for (const seconds of [0, 20]) {
      const { ritual, asked, hear } = await evening('meltwater_cirque');
      ritual.discovery.happenings.push({ secretId: 'mc_the_thaw', spec: happens!, waits: false, waitedS: 0, seconds, staysS: Infinity, seenS: 0, told: false, came: 0, unseenS: 0 });
      for (let i = 0; i < 30; i++) hear(null as never);
      expect(asked.map(({ what, with: [id] }) => `${what} ${id}`)).toEqual(seconds === 0 ? ['far.play mc_the_thaw'] : []);
      if (seconds > 0) continue;
      // From the middle one of the three, and it comes down.
      const { at, to } = asked[0]!.with[1] as Whence;
      for (const [x, , z] of [at, to!]) expect(Math.cos(Math.atan2(z, x) - ritual.water!.shore!.bearing - ROUND_FROM_THE_WATER.middleSnow)).toBeCloseTo(1, 4);
      expect(at[1]).toBeGreaterThan(to![1] * 2);
    }
  });

  it('is what comes of it further on as well, each from wherever that is by then: the storm that goes by', async () => {
    const { happens } = getEnvironment('sweetgrass_coulee')!.secrets.find(({ id }) => id === 'sg_storm_that_misses')!;
    const later = happens!.later!;
    const { ritual, asked, hear } = await evening('sweetgrass_coulee');
    const storm = { secretId: 'sg_storm_that_misses', spec: happens!, waits: false, waitedS: 0, seconds: 0, staysS: Infinity, seenS: 0, told: false, came: 0, unseenS: 0 };
    ritual.discovery.happenings.push(storm);
    hear(null as never);
    asked.length = 0;
    const ways: number[] = [];
    for (const { atS, sounds } of later.filter((each) => each.sounds)) {
      // On to just before it, with nothing to hear of it yet, and over that.
      storm.seconds = atS - 2 * SIM_DT;
      storm.came = later.findIndex((each) => each.atS === atS);
      hear(null as never);
      expect(asked, sounds).toEqual([]);
      for (let i = 0; i < 20; i++) hear(null as never);
      const [played, ...others] = asked.splice(0);
      expect([played!.what, played!.with[0]]).toEqual(['far.play', sounds]);
      expect(played!.gave).not.toBeNull();
      const { at } = played!.with[1] as Whence;
      if (sounds === 'storm_rolls') {
        expect(others).toEqual([]);
        // Out of the storm, which is a long way off, and not where it was the last time.
        ways.push(Math.atan2(at[2], at[0]));
        expect(Math.hypot(at[0], at[2])).toBeGreaterThan(300);
        expect(Math.cos(ways[ways.length - 1]! - stormNow(ritual)!.way)).toBeGreaterThan(0.99999);
      } else {
        // Off the top wire, and nothing sings again until that has gone by and it has been dead still for a while, and then all of it does.
        const fence = ritual.landmarks.find(({ id }) => id === 'fence_line')!;
        expect(Math.hypot(at[0] - fence.x, at[2] - fence.z)).toBeLessThan(0.1);
        const { wind } = later.find((each) => each.wind)!;
        const calm = later.find((each) => each.wind)!.atS + wind!.inS + LINE_LASTS.goneS + wind!.stillS;
        expect(others).toEqual([{ what: 'insects.hush', with: [calm - atS, true], gave: undefined }]);
      }
    }
    expect(ways).toHaveLength(4);
    for (let i = 1; i < ways.length; i++) expect(Math.cos(ways[i]! - ways[i - 1]!)).toBeLessThan(0.9999);
  });

  it('is not there twice for one time that it was heard', async () => {
    const { asked, hear } = await evening('longlight_shore');
    const [foghorn] = getEnvironment('longlight_shore')!.ambience.distantEvents as readonly DistantSoundSpec[];
    hear(foghorn!);
    for (let i = 0; i < 120; i++) hear(null as never);
    expect(asked.map(({ what }) => what)).toEqual(['far.play']);
  });

  it.each(Object.keys(FAR))('%s: can be heard, is over when it says, and is where it is', (id) => {
    const one = heard(id);
    const { audio, over } = one;
    const step = Math.min(0.25, over / 8);
    const loud = shape(one, step);
    const most = Math.max(...loud);
    // There is something of it, if it is only a tick, and it is not so loud that there is no more room.
    expect(most).toBeGreaterThan(0.005);
    expect(renderPeak(audio)).toBeGreaterThan(0.06);
    expect(renderPeak(audio)).toBeLessThan(1.4);
    // It is not there before it begins, and there is nothing left of it once it is over.
    expect(renderRms(audio, 0, BEGINS - 0.01)).toBe(0);
    expect(renderRms(audio, BEGINS + over + 0.15, BEGINS + over + 0.75)).toBeLessThan(most * 0.05);
    // Nothing in it is a click that was not meant.
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.45);
    // Over there is over there. One that is from all round is not anywhere.
    const [left, right] = [renderChannelRms(audio, 0), renderChannelRms(audio, 1)];
    if (id === 'salt_tick') expect(Math.max(left, right) / Math.min(left, right)).toBeLessThan(2);
    else expect(right).toBeGreaterThan(left * 1.25);
  });

  it.each(Object.entries(FAR).filter(([id, { air }]) => air * 2.6 < (LONG.includes(id) ? 2000 : 8000)))('%s: has lost the top of it on the way', (id, { air }) => {
    const { audio, over } = heard(id);
    // From the loudest quarter of a second to the end: the first of a knock is all of them at once.
    expect(bandFraction(audio, BEGINS + (over > 60 ? 80 : 0), BEGINS + Math.min(over, over > 60 ? 84 : over), air * 2.6, audio.sampleRate / 2)).toBeLessThan(0.03);
  });

  it('is taken down for somebody who has asked for that, all of it', () => {
    // The first second and a half of each says as much as the rest of it would.
    const only = 1.5;
    const louder = Object.keys(FAR)
      .filter((id) => !LONG.includes(id))
      .filter((id) => renderRms(heard(id, { reduced: true, only }).audio, 0, BEGINS + only) > renderRms(heard(id).audio, 0, BEGINS + only) * 0.75);
    expect(louder).toEqual([]);
  });

  it('goes on being where it is while there is a train going past as well', () => {
    const ctx = createFakeAudioContext({ sampleRate: 16000, state: 'running' });
    const deps = { ctx, destination: ctx.destination, bank: new NoiseBank(ctx as never, { loopSeconds: 1, seed: 1 }), rng: createRng(3), mixer: new MixerState() };
    const kit = new FarKit(deps as never, 'equalpower');
    // The train is over on the left. It is very quiet for the first twenty seconds.
    kit.play('freight_train', { at: [-40, 2, 0] }, 0.05);
    kit.play('fence_hum', { at: [40, 2, 0] }, 0.05);
    const audio = renderOffline(ctx, 8);
    expect(renderChannelRms(audio, 1, 2, 7)).toBeGreaterThan(renderChannelRms(audio, 0, 2, 7) * 4);
  });

  it('stops when they are not there any more', () => {
    const ctx = createFakeAudioContext({ sampleRate: 8000, state: 'running' });
    const deps = { ctx, destination: ctx.destination, bank: new NoiseBank(ctx as never, { loopSeconds: 1, seed: 1 }), rng: createRng(3), mixer: new MixerState() };
    const kit = new FarKit(deps as never, 'equalpower');
    kit.play('fence_hum', THERE, 0.05);
    ctx.advance(3);
    kit.stop();
    const audio = renderOffline(ctx, 8);
    expect(renderRms(audio, 2, 3)).toBeGreaterThan(0.01);
    expect(renderRms(audio, 5, 8)).toBeLessThan(0.0005);
  });
});

/* --- The sentences -------------------------------------------------------- */

describe('what each of them is like', () => {
  it('two notes, low: the foghorn', () => {
    const one = heard('foghorn');
    const [high, low] = [note(one, 0.6, 2.2, 60, 400), note(one, 3.4, 4.8, 60, 400)];
    expect(high).toBeLessThan(330);
    expect(low / high).toBeCloseTo(2 / 3, 1);
  });

  it('you feel it before you hear it: the log in the surf', () => {
    const { audio } = heard('log_boom');
    // There is nothing in the first of it that is a sound, and then there is the knock.
    const sound = (from: number, to: number): number => bandFraction(audio, BEGINS + from, BEGINS + to, 160, 1200) * renderRms(audio, BEGINS + from, BEGINS + to) ** 2;
    expect(bandFraction(audio, BEGINS, BEGINS + 0.11, 0, 90)).toBeGreaterThan(0.85);
    expect(sound(0.13, 0.25)).toBeGreaterThan(1e-3);
    expect(sound(0.13, 0.25)).toBeGreaterThan(sound(0, 0.11) * 1000);
    expect(FELT_MS['log_boom']).toBeGreaterThan(0);
  });

  it('left to right, and never getting closer: the boat', async () => {
    const { ritual, asked, hear } = await evening('longlight_shore');
    hear(getEnvironment('longlight_shore')!.ambience.distantEvents.find(({ id }) => id === 'boat_engine') as DistantSoundSpec);
    const { at, to } = asked[0]!.with[1] as Whence;
    // To whoever is facing the sea.
    const { bearing } = ritual.water!.shore;
    const across = ([x, , z]: readonly [number, number, number]): number => -x * Math.sin(bearing) + z * Math.cos(bearing);
    expect(across(at)).toBeLessThan(-100);
    expect(across(to!)).toBeGreaterThan(100);
    // And it is heard going, with their back to the fire and the sea in front of them.
    const { audio } = heard('boat_engine', { from: { at: [-280, 2, -280], to: [280, 2, -280] } });
    expect(renderChannelRms(audio, 0, 6, 12)).toBeGreaterThan(renderChannelRms(audio, 1, 6, 12) * 1.3);
    expect(renderChannelRms(audio, 1, 32, 38)).toBeGreaterThan(renderChannelRms(audio, 0, 32, 38) * 1.3);
  });

  it('one knock, then a small cascade: the rock in the wash', () => {
    const one = heard('rockfall');
    const [knock, ...rest] = stretches(one, 0.12, 0.2);
    expect(knock!.at).toBeLessThan(0.05);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest[0]!.at).toBeGreaterThan(0.4);
    // It dies away.
    expect(renderRms(one.audio, 0.7, 1.4)).toBeGreaterThan(renderRms(one.audio, 2, 2.7) * 1.5);
  });

  it('a clatter high up, then the sound of it arriving: the headwall', () => {
    const one = heard('rockfall_headwall');
    const [up, down] = [renderRms(one.audio, 0.1, 1.6), renderRms(one.audio, 3.4, 4.8)];
    expect(renderRms(one.audio, 2.5, 3.3)).toBeLessThan(Math.min(up, down) * 0.3);
    // Lower when it gets to the bottom than when it set off.
    const low = (from: number, to: number): number => bandFraction(one.audio, BEGINS + from, BEGINS + to, 0, 400);
    expect(low(3.4, 4.6)).toBeGreaterThan(low(0, 1.6));
  });

  it('a long grinding, for eleven seconds, and then the talus: the night the snow lets go', () => {
    const one = heard('mc_the_thaw');
    const much = (from: number, to: number): number => renderRms(one.audio, BEGINS + from, BEGINS + to);
    // It can be seen to go before there is anything to hear.
    expect(much(0, 1.15)).toBe(0);
    const all = much(1.2, 12.2);
    // There is never a second in it with nothing going on.
    for (let s = 1.2; s < 11.2; s += 1) expect(much(s, s + 1), `${s.toFixed(1)}`).toBeGreaterThan(all * 0.4);
    expect(much(12.6, 14.2)).toBeLessThan(all * 0.25);
    // The worst of it is when it lands, and by then that is most of the way down.
    expect(much(8, 9.8)).toBeGreaterThan(much(3, 7.5) * 1.3);
    // It is rock, and a long way up: low, and no note in it.
    expect(bandFraction(one.audio, BEGINS + 2, BEGINS + 11, 0, 600)).toBeGreaterThan(0.9);
    // And there is enough of it over what a telephone has none of.
    expect(bandFraction(one.audio, BEGINS + 2, BEGINS + 11, 150, 1200)).toBeGreaterThan(0.3);
    // There is nothing louder in that valley.
    const loudest = (id: string): number => Math.max(...shape(heard(id), 0.25));
    for (const id of ['rockfall_headwall', 'ice_groan']) expect(loudest('mc_the_thaw'), id).toBeGreaterThan(loudest(id));
  });

  it('long after it has passed: the aircraft', () => {
    const one = heard('plane_high');
    expect(one.over).toBeCloseTo(PLANE.behindS + PLANE.heardS, 1);
    const loud = shape(one, 4);
    // There is nothing for half a minute, and it is loudest when the light has been over the top for as long.
    expect(Math.max(...loud.slice(0, 7))).toBe(0);
    const loudest = 4 * loud.indexOf(Math.max(...loud));
    expect(loudest).toBeGreaterThan(PLANE.overS / 2 + PLANE.behindS * 0.6);
    expect(loudest).toBeLessThan(PLANE.overS / 2 + PLANE.behindS * 1.6);
  });

  it('four minutes of it, and two horn notes at a crossing: the train', () => {
    const one = heard('freight_train');
    expect(one.over).toBeCloseTo(240, 0);
    // There are five notes in the horn, and none of them in the wagons.
    for (const hz of [311, 370, 415]) {
      expect(rings(one, 88.6, 91.4, hz), `${hz}`).toBeGreaterThan(3);
      expect(rings(one, 94, 97, hz), `${hz}`).toBeLessThan(3);
    }
    const loud = shape(one, 6);
    expect(loud[17]!).toBeGreaterThan(loud[3]! * 3);
    expect(loud[17]!).toBeGreaterThan(loud[36]! * 3);
  });

  it('audible for four minutes, gone: the truck', () => {
    const one = heard('distant_truck');
    expect(one.over).toBeCloseTo(240, 0);
    // Nobody is startled by it.
    const loud = shape(one, 4);
    for (let i = 1; i < loud.length; i++) expect(Math.abs(loud[i]! - loud[i - 1]!)).toBeLessThan(Math.max(...loud) * 0.3);
  });

  it('one revolution, and then it stops: the windmill', () => {
    const one = heard('windmill_squeal');
    expect(one.over).toBeGreaterThan(WHEEL_TURNS_S);
    expect(one.over).toBeLessThan(WHEEL_TURNS_S + 1);
  });

  it('a single sustained note: the fence', () => {
    const one = heard('fence_hum');
    const notes = [1, 2.4, 3.8, 5.2].map((at) => note(one, at, at + 1.3, 100, 1000));
    for (const hz of notes) expect(hz).toBeCloseTo(294, -1);
    expect(one.over).toBeGreaterThan(5);
  });

  it('a fourth higher, with a storm behind it: the fence', () => {
    const [usual, high] = [note(heard('fence_hum'), 2.4, 4.6, 100, 1000), note(heard('fence_hums_high'), 1.4, 5.2, 100, 1000)];
    expect(high / usual).toBeCloseTo(4 / 3, 2);
  });

  it('goes on and on, and is enormous, and is nowhere near: the storm', () => {
    const one = heard('storm_rolls');
    const loud = shape(one, 0.5);
    const most = Math.max(...loud);
    // No crack in front of it. It comes up over a second or two and it is most of ten before that is the last of it.
    expect(loud[0]!).toBeLessThan(most * 0.3);
    expect(loud.filter((much) => much > most * 0.12).length * 0.5).toBeGreaterThan(7);
    // There is more than one roll in it.
    const peaks = loud.filter((much, i) => much > most * 0.35 && much >= (loud[i - 1] ?? 0) && much > (loud[i + 1] ?? 0));
    expect(peaks.length).toBeGreaterThan(1);
    // Low, and a good part of it where a telephone has something to play it with.
    expect(bandFraction(one.audio, BEGINS, BEGINS + one.over, 0, 620)).toBeGreaterThan(0.93);
    expect(bandFraction(one.audio, BEGINS, BEGINS + one.over, 150, 620)).toBeGreaterThan(0.4);
  });

  it('two of them, and then somebody calls them in: the dogs', () => {
    const one = heard('far_dogs');
    // A big one, and a small one with nothing down there.
    const low = (from: number): number => bandFraction(one.audio, BEGINS + from, BEGINS + from + 0.12, 150, 450);
    expect(low(0)).toBeGreaterThan(0.15);
    expect(low(0.62)).toBeLessThan(low(0) * 0.3);
    // And a whistle over the top of them, once they have been at it for a while.
    expect(note(one, 4, 4.25, 900, 4000)).toBeGreaterThan(1200);
    expect(bandFraction(one.audio, 0.05, 3, 1300, 4000)).toBeLessThan(0.2);
  });

  it('a held chord: the horn through the humidity', () => {
    const one = heard('train_horn');
    for (const hz of [233, 277, 311, 370]) expect(rings(one, 3.5, 6.5, hz), `${hz}`).toBeGreaterThan(2);
    // It comes up out of nothing and goes back there.
    const loud = shape(one, 0.5);
    expect(loud[1]!).toBeLessThan(Math.max(...loud) * 0.6);
    expect(loud[17]!).toBeLessThan(Math.max(...loud) * 0.6);
  });

  it('one, never two: the thump under Ashfall', () => {
    const one = heard('ground_thump');
    expect(stretches(one, 0.1, 0.08)).toHaveLength(1);
    expect(bandFraction(one.audio, 0, 1, 0, 130)).toBeGreaterThan(0.85);
    expect(FELT_MS['ground_thump']).toBeGreaterThan(0);
  });

  it('three knocks: the raven, elsewhere', () => {
    expect(stretches(heard('raven_far'), 0.25, 0.05, 0.01)).toHaveLength(3);
  });

  it('one clack and a small settle: the stone off the wall', () => {
    const one = heard('stone_falls');
    const [clack, ...settles] = stretches(one, 0.06, 0.1, 0.01);
    expect(clack!.at).toBeLessThan(0.03);
    expect(settles.length).toBeGreaterThan(0);
    expect(renderPeak(one.audio)).toBeGreaterThan(4 * renderRms(one.audio, 0.3, 1.4));
  });

  it('a rusted hinge, twice, and then stopping: the gate', () => {
    // Open, and to, and then the stone.
    const [open, to, shut, ...more] = stretches(heard('gate_swing'), 0.1, 0.06, 0.01);
    expect(more).toEqual([]);
    expect(to!.at - (open!.at + open!.long)).toBeGreaterThan(0.4);
    // It is drawn getting there at the same moment.
    expect(gateSwung(shut!.at)).toBeGreaterThan(gateSwung(shut!.at - 0.12));
    expect(gateSwung(shut!.at + 0.12)).toBeLessThan(gateSwung(shut!.at) + 0.01);
    expect(shut!.long).toBeLessThan(0.3);
  });

  it('a series of impacts: the limb', () => {
    const one = heard('limb_fall');
    // It tears, more and more of it, and lets go.
    expect(renderRms(one.audio, 1.3, 1.9)).toBeGreaterThan(renderRms(one.audio, 0.1, 0.7) * 1.5);
    const down = stretches({ ...one, audio: { ...one.audio, channels: one.audio.channels.map((side) => side.map((v, i) => (i / one.audio.sampleRate < 2.6 ? 0 : v))) as never } }, 0.2, 0.06, 0.01);
    expect(down.length).toBeGreaterThan(3);
  });

  it('one note, and its echo, arriving as a chord: the thrush, further along', () => {
    const one = heard('thrush_far');
    const { magnitudes, binHz } = spectrumOf(one.audio, BEGINS + 1.9, BEGINS + 2.6);
    const most = Math.max(...magnitudes);
    // Two of them at once, and not at the same height.
    const notes = [...magnitudes.keys()].filter((i) => i > 2 && magnitudes[i]! > most * 0.25 && magnitudes[i]! >= magnitudes[i - 1]! && magnitudes[i]! > magnitudes[i + 1]!).map((i) => i * binHz);
    expect(Math.max(...notes) / Math.min(...notes)).toBeGreaterThan(1.2);
    // It was one before that, and it is one again.
    expect(rings(one, 0.4, 1.1, 1960)).toBeLessThan(2);
    expect(rings(one, 3.2, 3.8, 2480)).toBeLessThan(2);
  });

  it('a long way up the line, and travelling toward you: the rails', () => {
    const one = heard('rail_tick');
    const taps = stretches(one, 0.03, 0.08, 0.01);
    expect(taps.length).toBeGreaterThan(8);
    const [first, last] = [taps[1]!.at - taps[0]!.at, taps[taps.length - 1]!.at - taps[taps.length - 2]!.at];
    expect(last).toBeLessThan(first);
    expect(renderPeak(heard('rail_tick').audio)).toBeGreaterThan(0.05);
    expect(renderRms(one.audio, one.over - 1, one.over)).toBeGreaterThan(renderRms(one.audio, 0, 1) * 1.8);
  });

  it('is the one note that there is in the gantry, whoever plays it', () => {
    const one = heard('gantry_moan');
    expect(note(one, 2.5, 5.5, 100, 1500)).toBeCloseTo(TUBE_HZ, -1);
    // "And holds it, and stops."
    expect(renderRms(one.audio, 5, 5.9)).toBeGreaterThan(renderRms(one.audio, 2.5, 3.5) * 0.7);
    expect(renderRms(one.audio, 6.6, 7)).toBeLessThan(0.002);
  });

  it('a bang and a rattle, twice: the sheet on the hut', () => {
    const one = heard('iron_sheet');
    const loud = stretches(one, 0.12, 0.7);
    expect(loud).toHaveLength(2);
    expect(loud[1]!.at - loud[0]!.at).toBeCloseTo(2.6, 1);
  });

  it('two long, one short, one long: the horn that means nothing', () => {
    const blown = stretches(heard('far_horn'), 0.2, 0.25);
    expect(blown.map(({ long }) => (long > 1.5 ? 'long' : 'short'))).toEqual(['long', 'long', 'short', 'long']);
  });

  it('exactly like heavy rain arriving, for four seconds: the aspens', () => {
    const one = heard('aspen_rush');
    expect(one.over).toBeCloseTo(4, 1);
    // All of it at once, up where rain is.
    expect(bandFraction(one.audio, 1, 3, 2000, 8000)).toBeGreaterThan(0.8);
    const { magnitudes } = spectrumOf(one.audio, 1, 3);
    const upper = [...magnitudes.slice(magnitudes.length / 3, magnitudes.length * 0.8)];
    expect(Math.max(...upper)).toBeLessThan(upper.reduce((sum, v) => sum + v, 0) / upper.length * 12);
  });

  it('three or four voices, for about twenty seconds: the wolves', () => {
    const one = heard('wolf_far');
    expect(one.over).toBeGreaterThan(15);
    expect(one.over).toBeLessThan(25);
    // There is more than one of them at once for most of it.
    const { magnitudes, binHz } = spectrumOf(one.audio, 10.5, 12.5);
    const most = Math.max(...magnitudes);
    const notes = [...magnitudes.keys()].filter((i) => i * binHz > 100 && i * binHz < 900 && magnitudes[i]! > most * 0.3);
    expect((Math.max(...notes) - Math.min(...notes)) * binHz).toBeGreaterThan(60);
  });

  it('one hard sound, not repeated: the island', () => {
    const one = heard('ice_or_rock');
    expect(stretches(one, 0.08, 0.08, 0.01)).toHaveLength(1);
    expect(one.over).toBeLessThan(1.2);
  });

  it('a tearing, a splash, a knock and a cough are all of them different', () => {
    // How low, how high and how long: no two of them come out the same.
    const seen = new Map<string, string>();
    for (const id of Object.keys(FAR)) {
      if (LONG.includes(id)) continue;
      const { audio, over } = heard(id);
      const { magnitudes, binHz } = spectrumOf(audio, BEGINS, BEGINS + over);
      const all = magnitudes.reduce((sum, v) => sum + v * v, 0);
      let [sum, i] = [0, 0];
      while (sum < all / 2) sum += magnitudes[i++]! ** 2;
      const what = `${Math.round(Math.log2(i * binHz) * 6)}/${Math.round(Math.log2(over) * 4)}/${stretches({ audio, over }, 0.15, 0.06).length}`;
      expect(seen.get(what), `${id} is ${seen.get(what)} over again`).toBeUndefined();
      seen.set(what, id);
    }
  });
});
