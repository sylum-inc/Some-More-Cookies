/**
 * What the stations play: as it is written down, as it is played by whoever
 * comes upon it in the middle, and as it comes out of a set beside a fire.
 *
 * Nobody here can listen to it. So what makes it music, and what makes it
 * something that anybody would hear, is asked in numbers.
 */

import { describe, expect, it } from 'vitest';

import { ENVIRONMENTS, requireEnvironment } from '@somemore/content';
import {
  RADIO_SOUNDS,
  SIM_DT,
  arrive,
  createPlayer,
  currentSegment,
  indoorsAt,
  segmentProgress,
  setPresence,
  setRadioVolume,
  stepRitual,
  toggleRadio,
  tuneToStation,
  vec3,
  type RadioSound,
} from '@somemore/sim';

import { Bandstand } from '../src/audio/bandstand.js';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { bandFraction, largestDiscontinuity, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { PLAYERS, isMade, nearestNote } from '../src/audio/players.js';
import { DEFAULT_RADIO_STATE, RadioKit, type RadioAudioState, type RadioProgramme } from '../src/audio/radio.js';
import { createRng } from '../src/audio/rng.js';
import { ITS_NAME, FOUR_WORDS, lastsToSay } from '../src/audio/saying.js';
import { IN_THE_ROOM, SCORES, type Played, type Score } from '../src/audio/stations.js';
import { createFakeAudioContext, type FakeAudioContext, type FakeBufferSourceNode } from '../src/audio/testing.js';
import { LAYOUT } from '../src/scene/layout.js';
import { heardFrom } from '../src/scene/radios.js';
import { camp } from './camp.js';

const SOUNDS = Object.keys(RADIO_SOUNDS) as RadioSound[];
/** How long each of them goes on for, as the campsites' files have it: the shortest and the longest. */
const GOES_ON = Object.fromEntries(
  SOUNDS.map((sound) => {
    const blocks = ENVIRONMENTS.flatMap(({ radio }) => radio.stations).flatMap(({ plays }) => plays ?? []).filter(({ sounds }) => sounds === sound);
    return [sound, [Math.min(...blocks.map(({ forS }) => forS[0])), Math.max(...blocks.map(({ forS }) => forS[1]))]];
  }),
) as unknown as Readonly<Record<RadioSound, readonly [number, number]>>;

const note = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
const decibels = (amplitude: number): number => 20 * Math.log10(Math.max(1e-9, amplitude));

describe('what is written down', () => {
  it('is something for every sound that a station can have, and some station has each', () => {
    expect(Object.keys(SCORES).sort()).toEqual([...SOUNDS].sort());
    for (const sound of SOUNDS) expect(GOES_ON[sound][0], sound).toBeLessThan(Infinity);
  });

  it.each(SOUNDS)('is in order and inside its block, and something that they can play: %s', (sound) => {
    for (const seconds of GOES_ON[sound]) {
      for (const seed of [3, 1071, 88_213]) {
        const { notes } = SCORES[sound](seed, seconds);
        expect(notes.length).toBeGreaterThan(0);
        let last = 0;
        for (const { at, lasts, by, hz, loud } of notes) {
          expect(at).toBeGreaterThanOrEqual(last);
          expect(at).toBeLessThan(seconds);
          expect(lasts).toBeGreaterThan(0);
          expect(loud).toBeGreaterThan(0);
          expect(loud).toBeLessThanOrEqual(1);
          // Played at twice its height or half of it, a note is another instrument.
          const rate = hz / PLAYERS[by].notes[nearestNote(by, hz)]!.hz;
          expect(rate, `${by} at ${hz.toFixed(0)}`).toBeGreaterThan(0.45);
          expect(rate, `${by} at ${hz.toFixed(0)}`).toBeLessThan(2.4);
          last = at;
        }
        expect(SCORES[sound](seed, seconds)).toEqual({ ...SCORES[sound](seed, seconds) });
      }
    }
  });

  it('is another piece every time it is on, and the same one at two sets', () => {
    for (const sound of ['slow-trio', 'dance-band'] as const) {
      const written = [5, 6, 7, 8].map((seed) => JSON.stringify(SCORES[sound](seed, 160)));
      expect(new Set(written).size).toBe(4);
      expect(JSON.stringify(SCORES[sound](5, 160))).toBe(written[0]);
    }
  });

  /** Whoever has the tune is the one that is loudest. */
  const tuneOf = ({ notes }: Score): readonly Played[] => notes.filter(({ by, loud }) => by === 'piano' && loud > 0.6);

  it('comes back: the trio plays its tune twice, something else, and the tune', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const sung = tuneOf(SCORES['slow-trio'](seed * 977, 155)).map(({ hz }) => Math.round(note(hz)));
      const same = (a: number, b: number, many: number): boolean => sung.slice(a, a + many).join() === sung.slice(b, b + many).join();
      const many = Array.from({ length: sung.length >> 1 }, (_, i) => i + 12).find((n) => same(0, n, n) && same(0, sung.length - n, n));
      expect(many, `seed ${seed}: ${sung.join(' ')}`).toBeDefined();
      // And what is in between is not that.
      expect(sung.length - 3 * many!).toBeGreaterThan(8);
      expect(same(0, 2 * many!, Math.min(many!, sung.length - 3 * many!))).toBe(false);
    }
  });

  it('does not rub: what the left hand holds is never half a step under what the tune does', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const score = SCORES['slow-trio'](seed * 977, 155);
      const hand = score.notes.filter(({ by, loud }) => by === 'piano' && loud < 0.35);
      for (const one of tuneOf(score)) {
        for (const under of hand) {
          const together = Math.min(one.at + one.lasts, under.at + under.lasts) - Math.max(one.at, under.at);
          if (together < 0.35 || under.hz > one.hz) continue;
          expect(Math.round(note(one.hz) - note(under.hz)) % 12, `seed ${seed} at ${one.at.toFixed(1)}`).not.toBe(1);
        }
      }
    }
  });

  it('is four notes, over and over, and slower each time', () => {
    const tines = SCORES['four-notes'](1, 250).notes.filter(({ by }) => by === 'tine');
    const rounds = Array.from({ length: tines.length / 4 }, (_, i) => tines.slice(i * 4, i * 4 + 4));
    expect(rounds.length).toBeGreaterThan(20);
    const heights = (round: readonly Played[]): string => round.map(({ hz }) => Math.round(note(hz))).join();
    for (const round of rounds) expect(heights(round)).toBe(heights(rounds[0]!));
    expect(new Set(rounds[0]!.map(({ hz }) => hz)).size).toBe(4);
    const turns = rounds.slice(1).map((round, i) => round[0]!.at - rounds[i]![0]!.at);
    for (let i = 1; i < turns.length; i += 1) expect(turns[i]).toBeGreaterThan(turns[i - 1]!);
  });

  it('has room for what is said: a station’s whole name, and a chair and four words before the record is over', () => {
    const name = SCORES['station-name'](1, GOES_ON['station-name'][0]).notes.find(({ by }) => by === 'name')!;
    expect(name.at + lastsToSay(ITS_NAME)).toBeLessThan(GOES_ON['station-name'][0]);

    const { happens } = requireEnvironment('foxglove_fells').secrets.find(({ id }) => id === 'ff_the_dance_band')!;
    const words = IN_THE_ROOM.notes.find(({ by }) => by === 'words')!;
    const over = words.at + lastsToSay(FOUR_WORDS);
    // It is told once it has been heard, and heard before somebody takes the needle off.
    expect(over).toBeLessThan(happens!.toldAtS);
    expect(happens!.forS!).toBeLessThan(GOES_ON['run-out'][0] - 2.5);
  });
});

/* -------------------------------------------------------------------------- */

const RATE = 16000;

interface Stand {
  readonly ctx: FakeAudioContext;
  readonly bank: NoiseBank;
  readonly stand: Bandstand;
}

function stand(): Stand {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const bank = new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 1, seed: 5 });
  return { ctx, bank, stand: new Bandstand({ ctx: ctx as never, bank, mixer: new MixerState() }, ctx.destination as never) };
}

/** Let it play for so long, a sixtieth at a time as the engine does it every so often. */
function goOn({ ctx, stand: band }: Stand, seconds: number): void {
  for (let t = 0; t < seconds - 1e-6; t += 0.05) {
    band.pump(ctx.currentTime);
    ctx.advance(0.05);
  }
}

describe('whoever plays it', () => {
  const PIECE = SCORES['dance-band'](41, 165);
  /** What was struck, by when in the piece that was, how fast and with what. */
  const struck = ({ ctx }: Stand, into: number, from: number, to: number): string[] =>
    (ctx.startedSources as FakeBufferSourceNode[])
      .filter(({ loop }) => !loop)
      .map((one) => ({ at: one.startedAt! + into, rate: one.playbackRate.assignedValue, many: one.buffer!.length }))
      .filter(({ at }) => at >= from && at < to)
      .map(({ at, rate, many }) => `${at.toFixed(3)} ${rate.toFixed(4)} ${many}`)
      .sort();

  it('is wherever they have got to, for somebody who finds the station then', () => {
    const [whole, late] = [stand(), stand()];
    whole.stand.play(PIECE, 0);
    goOn(whole, 30);
    late.stand.play(PIECE, 21.37);
    expect(late.stand.into).toBeCloseTo(21.37, 6);
    goOn(late, 30 - 21.37);
    const [a, b] = [struck(whole, 0, 21.5, 29.5), struck(late, 21.37, 21.5, 29.5)];
    expect(a.length).toBeGreaterThan(40);
    expect(b).toEqual(a);
  });

  it('is come in on in the middle where something is being held', () => {
    const late = stand();
    late.stand.play(SCORES['run-out'](1, 14), 5);
    goOn(late, 0.2);
    const [groove] = late.ctx.startedSources as FakeBufferSourceNode[];
    expect(groove!.loop).toBe(true);
    expect(groove!.startOffset).toBeCloseTo(5 % PLAYERS.groove.notes[0]!.seconds, 3);
    // And nothing that was over is played now.
    const gone = stand();
    gone.stand.play(PIECE, 400);
    goOn(gone, 1);
    expect(gone.ctx.startedSources).toHaveLength(0);
  });

  it('gets out one instrument at a time: each has to be made, and a picture is drawn meanwhile', () => {
    const one = stand();
    const made = (): number =>
      Object.entries(PLAYERS).reduce((sum, [by, { notes }]) => sum + notes.filter((_, which) => isMade(one.bank, by as keyof typeof PLAYERS, which)).length, 0);
    one.stand.play(PIECE, 0);
    let before = 0;
    for (let t = 0; t < 12; t += 0.06) {
      one.stand.pump(one.ctx.currentTime);
      one.ctx.advance(0.06);
      expect(made() - before).toBeLessThanOrEqual(1);
      before = made();
    }
    expect(before).toBeGreaterThan(6);
  });

  it('is turned to and away from, and neither is a click', () => {
    const one = stand();
    // Something that holds still, and has no edges of its own for one to be lost in.
    one.stand.play(SCORES['hum-in-a-room'](1, 200), 60);
    goOn(one, 1.5);
    one.stand.play(null);
    expect(one.stand.into).toBeNull();
    goOn(one, 1);
    one.ctx.currentTime = 0;
    const audio = renderOffline(one.ctx as never, 2.4);
    const steady = largestDiscontinuity(audio, 0.8, 1.4).delta;
    expect(steady).toBeGreaterThan(0);
    expect(largestDiscontinuity(audio, 0, 0.8).delta).toBeLessThan(steady * 1.05);
    expect(largestDiscontinuity(audio, 1.4, 2.4).delta).toBeLessThan(steady * 1.05);
    expect(renderRms(audio, 2.1, 2.4)).toBeLessThan(renderRms(audio, 0.8, 1.4) * 0.01);
  });
});

/* -------------------------------------------------------------------------- */

/** How loud it is to an ear, which makes little of what is low: each band by what it counts for. */
const TO_AN_EAR = [[60, 150, 0.03], [150, 400, 0.14], [400, 1000, 0.63], [1000, 2500, 1.26], [2500, 7800, 1.2]] as const;
const toAnEar = (audio: RenderedAudio, from: number, to: number): number =>
  renderRms(audio, from, to) * Math.sqrt(TO_AN_EAR.reduce((sum, [low, high, counts]) => sum + counts * bandFraction(audio, from, to, low, high), 0));
const inBand = (audio: RenderedAudio, from: number, to: number, low: number, high: number): number => renderRms(audio, from, to) * Math.sqrt(bandFraction(audio, from, to, low, high));

/** What comes out of a set that is on that for so long. */
function throughTheSet(state: Partial<RadioAudioState>, programme: Partial<RadioProgramme> | null, seconds: number, behind?: { readonly score: Score; readonly into: number }): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const kit = new RadioKit({ ctx, destination: ctx.destination, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 5 }), rng: createRng(4), mixer: new MixerState() } as never, {});
  kit.setPower(true);
  kit.setReception({ ...DEFAULT_RADIO_STATE, hum: 0.2, ...state });
  if (programme) kit.playSegment('primary', { kind: 'music-bed', seed: 41, stationSeed: 3, intensity: 0.5, durationSeconds: 160, ...programme });
  if (behind) kit.hearBehind({ ...behind, loud: 1, upToHz: 1300 });
  for (let t = 0; t < seconds; t += 0.05) {
    kit.pump(ctx.currentTime);
    ctx.advance(0.05);
  }
  ctx.currentTime = 0;
  return renderOffline(ctx as never, seconds - 0.05);
}

describe('out of the set', () => {
  it('is no louder between two stations than on one', () => {
    const between = throughTheSet({ hiss: 1, clarity: 0, detune: 3, band: 'fm' }, null, 3);
    const trio = throughTheSet({ hiss: 0.2, clarity: 0.8, band: 'fm' }, { sounds: 'slow-trio', into: 40 }, 8);
    const off = decibels(toAnEar(between, 1, 2.9)) - decibels(toAnEar(trio, 1, 7.9));
    expect(off).toBeLessThan(3);
    expect(off).toBeGreaterThan(-9);
  });

  it('is somebody in the room, over the end of a record', { timeout: 20_000 }, () => {
    const play = (behind: boolean): RenderedAudio =>
      throughTheSet({ hiss: 0.45, clarity: 0.53, band: 'am' }, { kind: 'silence', sounds: 'run-out', durationSeconds: 14, into: 1 }, 8.5, behind ? { score: IN_THE_ROOM, into: 0 } : undefined);
    const [alone, somebody] = [play(false), play(true)];
    const over = (from: number, to: number, low: number, high: number): number => decibels(inBand(somebody, from, to, low, high)) - decibels(inBand(alone, from, to, low, high));
    // A chair, then four words, and nothing before them or in between.
    expect(over(1, 2, 200, 500)).toBeGreaterThan(5);
    const words = IN_THE_ROOM.notes.find(({ by }) => by === 'words')!;
    expect(over(words.at, words.at + lastsToSay(FOUR_WORDS), 200, 1300)).toBeGreaterThan(5);
    expect(Math.abs(over(0.2, 0.95, 200, 1300))).toBeLessThan(0.5);
    expect(Math.abs(over(2.4, 3.2, 200, 1300))).toBeLessThan(0.5);
  });
});

/* -------------------------------------------------------------------------- */

const HALT = 'copperline_halt';

/** An evening at the halt as it is heard from somewhere, and what of that is one of the two sets: the same evening with that one unplugged. */
async function evening({ x, y, z, facing, which, seconds = 5, own }: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: number;
  readonly which: 'ownSet' | 'otherSet';
  readonly seconds?: number;
  readonly own?: number;
}): Promise<{ readonly set: RenderedAudio; readonly rest: RenderedAudio; readonly bridge: AudioBridge }> {
  const environment = requireEnvironment(HALT);
  const { ritual, world, otherSet } = camp(HALT, 'heard');
  ritual.otherSet!.on = own === undefined;
  ritual.place.untilDistant = 1e6;
  arrive(ritual);
  if (own !== undefined) {
    toggleRadio(ritual, true);
    tuneToStation(ritual.radio, 'kchl_1073');
    setRadioVolume(ritual, own);
  } else toggleRadio(ritual, false);
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 } });
  bridge.setCampsite(HALT, { ...environment.ambience, ground: environment.scene.ground } as never);
  await bridge.unlock();
  bridge.placeEmitters({ fire: [0, 0.2, 0], machine: LAYOUT.machine });
  const under = indoorsAt(world.indoors, x, z)?.of ?? null;
  const set = heardFrom(ritual.radio, createPlayer(vec3(x, 0, z), facing));
  const at = otherSet!.at;
  for (let t = 0; t < seconds; t += SIM_DT) {
    Object.assign(ritual.weather, { kind: 'clear', windSpeed: 1.5, precipitation: 0 });
    setPresence(ritual, { position: vec3(x, 0, z), places: [] });
    stepRitual(ritual, SIM_DT);
    bridge.listener(vec3(x, y, z), vec3(Math.cos(facing), 0, Math.sin(facing)));
    bridge.indoors(under);
    bridge.placeRadio('own', set.x, set.y, set.z, null);
    bridge.placeRadio('other', at.x, at.y, at.z, 'hut');
    bridge.update(ritual);
    bridge.engine!.pump(ctx.currentTime);
    ctx.advance(SIM_DT);
  }
  const play = (): RenderedAudio => {
    ctx.currentTime = 0;
    return renderOffline(ctx as never, seconds - 0.1);
  };
  const all = play();
  (bridge.engine as unknown as Record<typeof which, { readonly wall: AudioNode }>)[which].wall.disconnect();
  const rest = play();
  const channels = all.channels.map((channel, i) => channel.map((value, n) => value - rest.channels[i]![n]!)) as unknown as RenderedAudio['channels'];
  return { set: { ...all, channels }, rest, bridge };
}

describe('beside a fire', () => {
  const SEAT = { x: LAYOUT.logSeat[0], y: 0.98, z: LAYOUT.logSeat[2], facing: -0.54 };

  it('is theirs, and can be heard over it from the seat beside it', { timeout: 60_000 }, async () => {
    const { set, rest } = await evening({ ...SEAT, which: 'ownSet', own: 0.6 });
    const under = decibels(renderRms(rest, 1, 4.8)) - decibels(renderRms(set, 1, 4.8));
    // Until this was asked it was twenty-four under, and that turned right up.
    expect(under).toBeLessThan(10);
    expect(under).toBeGreaterThan(-3);
    expect(renderPeak(set)).toBeLessThan(0.9);
  });

  it('is a radio that somebody left on, a long way off in the hut: very faint, and there', { timeout: 60_000 }, async () => {
    const { set, rest } = await evening({ ...SEAT, which: 'otherSet' });
    const under = decibels(renderRms(rest, 1, 4.8)) - decibels(renderRms(set, 1, 4.8));
    expect(under).toBeGreaterThan(10);
    expect(under).toBeLessThan(26);
  });

  it('is what there is to hear in the hut, and has not come in by the door', { timeout: 60_000 }, async () => {
    const { world, otherSet } = camp(HALT, 'heard');
    const room = world.indoors!.find(({ of }) => of === 'hut')!;
    const { at } = otherSet!;
    const { set, rest } = await evening({ x: room.x, y: 1.6, z: room.z, facing: Math.atan2(at.z - room.z, at.x - room.x), which: 'otherSet' });
    expect(decibels(renderRms(set, 1, 4.8)) - decibels(renderRms(rest, 1, 4.8))).toBeGreaterThan(6);
    // From by the fire there is hardly any top to it, and in here there is.
    const far = await evening({ ...SEAT, which: 'otherSet' });
    const top = (audio: RenderedAudio): number => bandFraction(audio, 1, 4.8, 1000, 4000) / bandFraction(audio, 1, 4.8, 150, 500);
    expect(top(set)).toBeGreaterThan(top(far.set) * 4);
  });
});

describe('from one step to the next', () => {
  async function unlocked(ritual: ReturnType<typeof camp>['ritual']): Promise<{ readonly bridge: AudioBridge; step(seconds: number, heard?: boolean): void }> {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 } });
    await bridge.unlock();
    return {
      bridge,
      step(seconds, heard = true) {
        for (let t = 0; t < seconds; t += SIM_DT) {
          stepRitual(ritual, SIM_DT);
          bridge.update(ritual);
          if (heard) ctx.advance(SIM_DT);
        }
      },
    };
  }

  it('is where the station is, also after the page has stood still, or has been caught up with', async () => {
    const { ritual } = camp(HALT, 'stood still');
    arrive(ritual);
    toggleRadio(ritual, true);
    tuneToStation(ritual.radio, 'kchl_1073');
    const { bridge, step } = await unlocked(ritual);
    const kit = (): RadioKit => bridge.engine!.radio!;
    const off = (): number => Math.abs(kit().intoIt('primary')! - segmentProgress(ritual.radio, 'kchl_1073'));
    step(3);
    expect(currentSegment(ritual.radio, 'kchl_1073')!.sounds).toBe(kit().segmentOf('primary')!.sounds);
    expect(off()).toBeLessThan(0.2);
    // Twenty seconds go by in one, as they do for whoever comes late to a fire.
    step(20, false);
    step(0.1);
    expect(off()).toBeLessThan(1.1);
  });

  it('is left on at that campsite, and not taken along to the next one', async () => {
    const { ritual, otherSet } = camp(HALT, 'and on');
    arrive(ritual);
    const { bridge, step } = await unlocked(ritual);
    const { x, y, z } = otherSet!.at;
    bridge.placeRadio('other', x, y, z, 'hut');
    step(1);
    expect(bridge.engine!.otherRadio!.powered).toBe(true);
    ritual.otherSet!.on = false;
    step(0.1);
    expect(bridge.engine!.otherRadio!.powered).toBe(false);
    ritual.otherSet!.on = true;
    step(0.1);
    expect(bridge.engine!.otherRadio!.powered).toBe(true);
    const elsewhere = camp('pine_hollow', 'and on').ritual;
    arrive(elsewhere);
    stepRitual(elsewhere, SIM_DT);
    bridge.update(elsewhere);
    expect(bridge.engine!.otherRadio!.powered).toBe(false);
  });
});
