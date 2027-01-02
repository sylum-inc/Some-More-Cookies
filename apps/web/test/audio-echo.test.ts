/**
 * What each campsite hands back.
 *
 * Nobody had ever listened to that: whatever measured the sound without a browser
 * took a convolver for silence. So for as long as there had been an echo, a fire
 * at Cedar Switchback came back ten decibels louder than it was, and nothing else
 * could be heard over it. These go through the whole of the engine, echo and all.
 */

import { requireEnvironment, ENVIRONMENTS } from '@somemore/content';
import { SIM_DT, arrive, callOut, createThrow, setPresence, skipStone, stepRitual, stopCalling, takeStone, toggleRadio, vec3, type RitualState } from '@somemore/sim';
import { describe, expect, it } from 'vitest';

import { AudioBridge } from '../src/audio/bridge.js';
import { bandFraction, dominantFrequency, renderOffline, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createFakeAudioContext, type FakeAudioContext } from '../src/audio/testing.js';
import { LAYOUT } from '../src/scene/layout.js';
import { soundOf } from '../src/state/worldContent.js';
import { camp } from './camp.js';

const RATE = 24000;
const decibels = (amplitude: number): number => 20 * Math.log10(Math.max(1e-9, amplitude));

/** All of it, the same with something unplugged, and only that. */
interface Heard {
  readonly whole: RenderedAudio;
  readonly rest: RenderedAudio;
  readonly only: RenderedAudio;
}

interface Listening {
  readonly bridge: AudioBridge;
  readonly ctx: FakeAudioContext;
  readonly ritual: RitualState;
  readonly on: (seconds: number, each?: () => void) => void;
  readonly apart: (seconds: number, unplug: () => void) => Heard;
}

type Spot = readonly [x: number, z: number, faces: readonly [x: number, z: number]];

/** Somebody at a campsite on a still evening, on the log if it is not said where, with the radio off. */
async function listening(id: string, where?: (ritual: RitualState) => Spot, places: string[] = []): Promise<Listening> {
  const { ritual } = camp(id, 'echo');
  arrive(ritual);
  toggleRadio(ritual, false);
  ritual.place.untilDistant = 1e6;
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower' });
  bridge.setCampsite(id, soundOf(requireEnvironment(id), 'echo'));
  await bridge.unlock();
  bridge.placeEmitters({ fire: [0, 0.2, 0], machine: LAYOUT.machine });
  const [x, z, [fx, fz]] = where?.(ritual) ?? [LAYOUT.logSeat[0], LAYOUT.logSeat[2], [0.86, -0.51]];
  const on = (seconds: number, each?: () => void): void => {
    for (let t = 0; t < seconds; t += SIM_DT) {
      Object.assign(ritual.weather, { kind: 'clear', windSpeed: 1.5, precipitation: 0 });
      setPresence(ritual, { position: vec3(x, 0, z), places });
      stepRitual(ritual, SIM_DT);
      each?.();
      bridge.listener(vec3(x, where ? 1.58 : 0.98, z), vec3(fx, 0, fz));
      bridge.update(ritual);
      bridge.engine!.pump(ctx.currentTime);
      ctx.advance(SIM_DT);
    }
  };
  const play = (seconds: number): RenderedAudio => {
    ctx.currentTime = 0;
    return renderOffline(ctx as never, seconds);
  };
  const apart = (seconds: number, unplug: () => void): Heard => {
    const whole = play(seconds);
    unplug();
    const rest = play(seconds);
    const channels = whole.channels.map((channel, c) => channel.map((value, i) => value - rest.channels[c]![i]!)) as unknown as RenderedAudio['channels'];
    return { whole, rest, only: { ...whole, channels } };
  };
  return { bridge, ctx, ritual, on, apart };
}

/** What comes round the place is gone, and nothing else is. */
const theEcho = ({ ctx }: Listening) => (): void => {
  for (const node of ctx.nodes) if (node.kind === 'convolver') node.disconnect();
};

describe('a fire, and what comes back of it', () => {
  /** How far under it that is, and the least and the most it ought to be, by what each file says of its place. */
  const UNDER: Readonly<Record<string, readonly [number, number]>> = { canyon: [9, 17], indoorSmall: [5, 13], openForest: [14, 24], clearing: [18, 36], snowfield: [24, 60] };

  it.each(ENVIRONMENTS.map(({ id }) => id))('is well under it, and as far as its file has it: %s', { timeout: 30_000 }, async (id) => {
    const here = await listening(id);
    here.on(5);
    const { whole, rest, only } = here.apart(5, theEcho(here));
    const under = decibels(renderRms(rest, 2, 4.9)) - decibels(renderRms(only, 2, 4.9));
    const [least, most] = UNDER[requireEnvironment(id).ambience.reverb]!;
    expect(under).toBeGreaterThan(least);
    expect(under).toBeLessThan(most);
    // And none of them is a great deal louder than the next one.
    expect(decibels(renderRms(whole, 2, 4.9))).toBeGreaterThan(-34);
    expect(decibels(renderRms(whole, 2, 4.9))).toBeLessThan(-24);
  });
});

describe('something a long way off', () => {
  /** How loud what comes back of an owl is next to the owl. */
  async function owl(id: string, indoors = false): Promise<number> {
    const here = await listening(id);
    const { bridge, ctx } = here;
    bridge.indoors(indoors ? 'hut' : null);
    // A note, where an owl would be.
    const source = ctx.createOscillator();
    source.frequency.value = 480;
    const gain = ctx.createGain();
    gain.gain.value = 0.2;
    source.connect(gain as never);
    gain.connect((bridge.engine!.wildlife as unknown as { readonly deps: { readonly destination: AudioNode } }).deps.destination as never);
    source.start(0);
    const { rest, only } = here.apart(4, theEcho(here));
    return decibels(renderRms(only, 2.5, 4)) - decibels(renderRms(rest, 2.5, 4));
  }

  it('goes round the place before it gets here: far more of it than of the fire, and still less than comes straight here', { timeout: 30_000 }, async () => {
    const [wood, wall, moor] = [await owl('pine_hollow'), await owl('meltwater_cirque'), await owl('foxglove_fells')];
    expect(wood).toBeGreaterThan(-20);
    expect(wood).toBeLessThan(-5);
    expect(wall).toBeGreaterThan(wood + 4);
    expect(wall).toBeLessThan(3);
    expect(moor).toBeLessThan(-20);
  });
});

describe('what comes back whole', () => {
  it('is what each place has of it, and nothing of the last one comes along', { timeout: 30_000 }, async () => {
    const { bridge } = await listening('cedar_switchback');
    const at = (id: string): number => {
      bridge.setCampsite(id, soundOf(requireEnvironment(id), 'echo'));
      const { ritual } = camp(id, 'echo');
      arrive(ritual);
      bridge.update(ritual);
      return bridge.engine!.echoes!.count;
    };
    expect(at('cedar_switchback')).toBe(2);
    expect(at('pine_hollow')).toBe(0);
    // Nobody calls out there, and a stone comes back all the same.
    expect(at('meltwater_cirque')).toBe(1);
    expect(at('loonwater_narrows')).toBe(1);
    expect(at('ashfall_barrens')).toBe(0);
    for (const { id, ambience } of ENVIRONMENTS) expect(at(id), id).toBe(ambience.echoes?.length ?? 0);
  });
});

/* --- What somebody sends out themselves ----------------------------------- */

const BANDS = [[170, 400], [400, 900], [900, 1800], [1800, 4000]] as const;

/** How far over everything else there is something is, where it is furthest over it, dB. */
function over({ rest, only }: Heard, at: number, lasts: number, [from, to]: readonly [number, number]): number {
  const loud = (one: RenderedAudio, t: number, [low, high]: (typeof BANDS)[number]): number => renderRms(one, t, t + lasts) * Math.sqrt(bandFraction(one, t, t + lasts, low, high));
  return Math.max(
    ...BANDS.map((band) => {
      const others = Array.from({ length: 12 }, (_, i) => loud(rest, from + ((to - from - lasts) * i) / 11, band)).sort((a, b) => a - b);
      return decibels(loud(only, at, band)) - decibels(others[6]!);
    }),
  );
}
const unplug = (kit: unknown, output: string): void => (kit as Record<string, { disconnect(): void }>)[output]!.disconnect();

describe('somebody calling out', () => {
  /** Where that is done at each of them, and their back to the fire. */
  const whereOneCalls = ({ calling, landmarks, water }: RitualState): Spot => {
    const mark = landmarks.find(({ id }) => id === calling.place!.at);
    const { bearing, distanceM } = water?.shore ?? { bearing: 0, distanceM: 0 };
    const [x, z] = mark ? [mark.x, mark.z] : [Math.cos(bearing) * (distanceM - 0.9), Math.sin(bearing) * (distanceM - 0.9)];
    return [x, z, [x / Math.hypot(x, z), z / Math.hypot(x, z)]];
  };
  const PLACES = ENVIRONMENTS.filter(({ ambience }) => ambience.echoes?.at(-1)!.clap).map(({ id }) => id);

  it.each(PLACES)('is heard over everything else there is, and so is each thing that the page says comes back: %s', { timeout: 30_000 }, async (id) => {
    const { at } = camp(id, 'echo').ritual.calling.place!;
    const here = await listening(id, whereOneCalls, [at]);
    const { ritual, on, bridge } = here;
    const { echoes } = requireEnvironment(id).ambience;
    on(2);
    expect(callOut(ritual)).toBe(true);
    on(0.1);
    stopCalling(ritual);
    on(3);
    expect(callOut(ritual)).toBe(true);
    on(1);
    stopCalling(ritual);
    on(3);
    const heard = here.apart(9, () => unplug(bridge.engine!.calling, 'output'));
    const whenOf = (kind: string): number => ritual.callingEvents.find((event) => event.kind === kind)!.at - ritual.callingEvents[0]!.at;
    // The rules' clock has been going for as long as this one.
    const clap = 2.1;
    const voice = clap + whenOf('note') + 0.25;
    expect(over(heard, clap, 0.06, [0.5, 8.5])).toBeGreaterThan(6);
    expect(over(heard, voice, 0.4, [0.5, 8.5])).toBeGreaterThan(6);
    for (const { afterS, clap: ofAClap, voice: ofAVoice } of echoes!) {
      // What is over the second wall at Cedar Switchback has a creek in front of it.
      expect(over(heard, clap + afterS, 0.06, [0.5, 8.5]), `${ofAClap}, after ${afterS} s`).toBeGreaterThan(3);
      expect(over(heard, voice + afterS, 0.4, [0.5, 8.5]), `${ofAVoice}, after ${afterS} s`).toBeGreaterThan(4);
    }
  });
});

describe('a stone across the tarn', () => {
  it('goes down a note at a time, and the headwall says every one of them back', { timeout: 30_000 }, async () => {
    const bank = ({ water }: RitualState): Spot => {
      const { bearing, distanceM } = water!.shore;
      const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
      return [cos * (distanceM - 0.4), sin * (distanceM - 0.4), [cos, sin]];
    };
    const here = await listening('meltwater_cirque', bank, ['water-edge']);
    const { ritual, on, bridge } = here;
    on(1.5);
    expect(takeStone(ritual)).not.toBeNull();
    const [x, z] = bank(ritual);
    expect(skipStone(ritual, createThrow({ power: 0.85, tilt: 0.34, spin: 0.85, bearing: ritual.water!.shore.bearing }), vec3(x, 1.3, z))).toBe(true);
    const hops: number[] = [];
    let [now, seen] = [1.5, ritual.skipEvents.length];
    on(4.5, () => {
      for (const { kind, speedMs, distanceM } of ritual.skipEvents.slice(seen)) {
        if (kind !== 'skip' && kind !== 'sunk') continue;
        bridge.playStone(kind === 'skip' ? 'on' : 'in', speedMs, distanceM, ritual.water!.chop);
        if (kind === 'skip') hops.push(now);
      }
      seen = ritual.skipEvents.length;
      now += SIM_DT;
    });
    expect(hops.length).toBeGreaterThan(3);
    const heard = here.apart(6, () => unplug((bridge.engine!.foley as unknown as { readonly carried: unknown }).carried, 'output'));
    const notes = hops.map((at) => dominantFrequency(heard.only, at, at + 0.05, 400, 4000));
    notes.slice(1).forEach((hz, i) => expect(hz, `the ${i + 2}. of ${notes.map(Math.round).join(', ')}`).toBeLessThan(notes[i]!));
    const { afterS } = requireEnvironment('meltwater_cirque').ambience.echoes![0]!;
    for (const at of hops) {
      expect(over(heard, at, 0.05, [0.5, 1.9])).toBeGreaterThan(12);
      expect(over(heard, at + afterS, 0.05, [0.5, 1.9])).toBeGreaterThan(6);
    }
  });
});
