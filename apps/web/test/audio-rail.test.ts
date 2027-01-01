/** A boot on a rail, both of them in the gravel, a board that gives, a rung, and the one note that there is in the gantry. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  SIM_DT,
  arrive,
  createRitual,
  offLine,
  setPresence,
  stepOffRail,
  stepRitual,
  stepUpOnRail,
  vec3,
  walkTheRail,
  type RitualState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { FoleyKit } from '../src/audio/foley.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { RailKit } from '../src/audio/rail.js';
import { createRng } from '../src/audio/rng.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { RUNG_S } from '../src/scene/ladder.js';
import { HALT, LINE } from '../src/scene/line.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 16000;
type FakeContext = ReturnType<typeof createFakeAudioContext>;

function depsOf(ctx: FakeContext, reduced = false) {
  const mixer = new MixerState();
  mixer.setReducedAudioIntensity(reduced);
  return { ctx: ctx as never, destination: ctx.destination as never, bank: new NoiseBank(ctx as never, { loopSeconds: 2, seed: 0x51 }), rng: createRng(0x77), mixer };
}
function heard(seconds: number, play: (kit: RailKit, ctx: FakeContext) => void, { reduced = false } = {}): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  play(new RailKit(depsOf(ctx, reduced), ctx.destination as never, 'equalpower'), ctx);
  ctx.currentTime = 0;
  return renderOffline(ctx as never, seconds);
}
/** The last moment that there is anything to be heard. */
function over(audio: RenderedAudio, seconds: number, quiet = 0.002): number {
  for (let t = seconds - 0.02; t > 0; t -= 0.02) if (renderRms(audio, t, t + 0.02) > quiet) return t + 0.02;
  return 0;
}

const step = heard(1.5, (kit) => void kit.step(false, 0.5, 0.05));
const joint = heard(2.5, (kit) => void kit.step(true, 0.5, 0.05));

function played(play: (kit: FoleyKit) => void): RenderedAudio {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  play(new FoleyKit(depsOf(ctx)));
  ctx.currentTime = 0;
  return renderOffline(ctx as never, 1.5);
}

describe('a board that always creaks', () => {
  const [tread, creak] = [played((kit) => void kit.footstep('woodDeck', 0.8, 0.02)), played((kit) => void kit.creak(0.8, 0.02))];

  it('can be heard over the step that it is under, and is heard again when they are off it', () => {
    // A boot on boards is all low down, and this is over that.
    const wood = (audio: RenderedAudio): number => renderRms(audio, 0, 0.3) * Math.sqrt(bandFraction(audio, 0, 0.3, 200, 1800));
    expect(wood(creak)).toBeGreaterThan(wood(tread) * 2);
    expect(renderPeak(creak)).toBeLessThan(renderPeak(tread) * 1.2);
    expect(renderRms(creak, 0.52, 0.68)).toBeGreaterThan(0.004);
    expect(renderRms(creak, 0.36, 0.48)).toBeLessThan(0.001);
    expect(over(creak, 1.5)).toBeLessThan(0.9);
  });
});

describe('a rung of an iron ladder', () => {
  const [rung, board] = (['iron', 'woodDeck'] as const).map((floor) => played((kit) => void kit.footstep(floor, 0.75, 0.02))) as [RenderedAudio, RenderedAudio];

  it('rings, where a board is a knock', () => {
    // The most of it is a note or two in the middle, and the most of a board is what is under that.
    const middle = (audio: RenderedAudio): number => bandFraction(audio, 0, 0.6, 200, 1700);
    expect(middle(rung)).toBeGreaterThan(0.5);
    expect(middle(rung)).toBeGreaterThan(middle(board) * 1.6);
    // And a tenth of a second on, where a boot on a board has been and gone, that is still there.
    const after = (audio: RenderedAudio): number => renderRms(audio, 0.09, 0.15) * Math.sqrt(bandFraction(audio, 0.09, 0.15, 200, 1700));
    expect(after(rung)).toBeGreaterThan(after(board) * 8);
  });

  it('is no louder than a boot on anything else, and over before the next one', () => {
    expect(renderPeak(rung)).toBeGreaterThan(renderPeak(board) * 0.4);
    expect(renderPeak(rung)).toBeLessThan(renderPeak(board) * 1.2);
    expect(over(rung, 1.5, 0.004)).toBeLessThan(RUNG_S);
  });

  it('is not the same note every time, as no two rungs are', () => {
    const notes = Array.from({ length: 6 }, (_, before) =>
      dominantFrequency(
        played((kit) => {
          for (let n = 0; n < before; n++) kit.footstep('iron', 0.75, 5);
          kit.footstep('iron', 0.75, 0.02);
        }),
        0.03,
        0.2,
      ),
    );
    expect(Math.max(...notes) / Math.min(...notes)).toBeGreaterThan(1.02);
  });
});

describe('a boot on a rail', () => {
  it('is a small hard sound with steel in it, and none of what there is underfoot anywhere else', () => {
    expect(renderPeak(step)).toBeGreaterThan(0.06);
    expect(renderPeak(step)).toBeLessThan(0.3);
    expect(over(step, 1.5)).toBeLessThan(0.7);
    // A note, where gravel is all of them at once.
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    new FoleyKit(depsOf(ctx)).footstep('gravel', 0.8, 0.05);
    ctx.currentTime = 0;
    const gravel = renderOffline(ctx as never, 1.5);
    const rings = (audio: RenderedAudio): number => bandFraction(audio, 0.12, 0.3, 1080, 1300);
    expect(rings(step)).toBeGreaterThan(rings(gravel) * 2.5);
  });

  it('is louder the surer they are of it', () => {
    const at = (sure: number): number => {
      let sum = 0;
      for (let i = 0; i < 6; i++) sum += renderRms(heard(0.6, (kit) => { for (let k = 0; k < i; k++) kit.step(false, sure, 5); kit.step(false, sure, 0.05); }), 0, 0.5);
      return sum / 6;
    };
    expect(at(1)).toBeGreaterThan(at(0) * 1.15);
  });

  it('is two knocks on a joint, and goes a good way off along it after', () => {
    expect(renderPeak(joint)).toBeGreaterThan(renderPeak(step) * 1.5);
    expect(renderPeak(joint)).toBeLessThan(0.6);
    const levels = Array.from({ length: 60 }, (_, i) => renderRms(joint, i * 0.005, i * 0.005 + 0.01));
    const [first] = [levels.indexOf(Math.max(...levels.slice(0, 22)))];
    const second = levels.indexOf(Math.max(...levels.slice(first + 9, first + 34)));
    // The second of them, over whatever the first has come down to by then.
    expect((second - first) * 0.005).toBeGreaterThan(0.05);
    expect((second - first) * 0.005).toBeLessThan(0.13);
    expect(levels[second]!).toBeGreaterThan(Math.min(...levels.slice(first, second)) * 1.3);
    expect(renderRms(joint, 0.5, 0.8)).toBeGreaterThan(renderRms(step, 0.5, 0.8) * 3);
    expect(over(joint, 2.5)).toBeGreaterThan(over(step, 1.5) + 0.15);
    // And it is a clank as well to somebody with only a phone to hear it on, which has nothing under that.
    const onAPhone = (audio: RenderedAudio): number => renderRms(audio, 0.05, 0.45) * Math.sqrt(bandFraction(audio, 0.05, 0.45, 500, 6000));
    expect(onAPhone(joint)).toBeGreaterThan(onAPhone(step) * 2);
  });

  it('squeaks as it slips, on the side that it slips', () => {
    for (const way of [1, -1] as const) {
      const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
      new RailKit(depsOf(ctx), ctx.destination as never, 'equalpower').scuff(way, 0.05);
      const pans = ctx.nodesOf('stereoPanner') as unknown as { pan: { value: number } }[];
      expect(pans.map(({ pan }) => Math.sign(pan.value))).toContain(way);
      ctx.currentTime = 0;
      const audio = renderOffline(ctx as never, 0.6);
      expect(renderPeak(audio)).toBeGreaterThan(0.05);
      expect(renderPeak(audio)).toBeLessThan(0.4);
      expect(bandFraction(audio, 0.05, 0.3, 500, 6000)).toBeGreaterThan(0.7);
    }
  });

  it('is both feet in the gravel when they come off it, and harder when they did not mean to', () => {
    const [fell, off] = [heard(2.5, (kit) => void kit.down(true, 0.05)), heard(2.5, (kit) => void kit.down(false, 0.05))];
    for (const audio of [fell, off]) {
      // They have to get there first.
      expect(renderRms(audio, 0, 0.18)).toBeLessThan(0.002);
      expect(renderPeak(audio)).toBeGreaterThan(0.12);
      expect(renderPeak(audio)).toBeLessThan(0.7);
      expect(over(audio, 2.5)).toBeLessThan(2);
    }
    expect(renderRms(fell, 0.2, 0.8)).toBeGreaterThan(renderRms(off, 0.2, 0.8) * 1.3);
    // And what that sends down the bank goes on for longer.
    expect(over(fell, 2.5)).toBeGreaterThan(over(off, 2.5) + 0.25);
  });

  it('is quieter for somebody who has asked for that, and leaves nothing behind it', () => {
    const quiet = heard(2.5, (kit) => void kit.step(true, 0.5, 0.05), { reduced: true });
    expect(renderPeak(quiet)).toBeLessThan(renderPeak(joint) * 0.9);
    for (const audio of [step, joint, quiet]) expect(renderRms(audio, audio === step ? 1.2 : 2.2, audio === step ? 1.5 : 2.5)).toBeLessThan(0.002);
  });
});

describe('the gantry', () => {
  const near = (kit: RailKit): void => kit.place([0, 6, 0]);
  const HOLDS = 4;
  const moan = heard(9, (kit) => {
    near(kit);
    kit.moan(HOLDS, 1, 0.1);
  });

  it('finds the note, and holds it, and lets go', () => {
    const pitch = (from: number): number => dominantFrequency(moan, from, from + 0.4, 200, 900);
    for (const at of [2, 3, 4, 5]) expect(Math.abs(12 * Math.log2(pitch(at) / 331)), `${at}`).toBeLessThan(0.7);
    const at = (from: number): number => renderRms(moan, from, from + 0.4);
    // The air first, and then it.
    const tone = (from: number): number => bandFraction(moan, from, from + 0.35, 300, 365);
    expect(tone(2.5)).toBeGreaterThan(tone(0.15) + 0.2);
    for (const held of [2, 3, 4, 5]) expect(at(held) / at(3)).toBeGreaterThan(0.6);
    expect(at(7.6)).toBeLessThan(at(3) * 0.1);
    expect(at(3)).toBeGreaterThan(0.02);
    expect(renderPeak(moan)).toBeLessThan(0.4);
    // It comes and it goes, and neither of those is a click.
    expect(largestDiscontinuity(moan).delta).toBeLessThan(0.08);
  });

  it('is hollow, which is having the third of it and not the second', () => {
    const at = (times: number): number => bandFraction(moan, 2, 5, 331 * times * 0.96, 331 * times * 1.04);
    expect(at(3)).toBeGreaterThan(at(2) * 1.5);
  });

  it('is not to be told from the wind from further off than that, and is found again and again from nearer', () => {
    const many = (metres: number, seconds: number): number[] => {
      const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
      const kit = new RailKit(depsOf(ctx), ctx.destination as never, 'equalpower');
      const began: number[] = [];
      const find = kit.moan.bind(kit);
      Object.assign(kit, { moan: (holds: number, loud?: number) => (began.push(ctx.currentTime), find(holds, loud)) });
      for (let t = 0; t < seconds; t += 0.25) {
        kit.blow(3, metres);
        ctx.advance(0.25);
      }
      return began;
    };
    expect(many(300, 120)).toEqual([]);
    const near = many(20, 240);
    expect(near.length).toBeGreaterThan(10);
    // Never two of them at once.
    for (let i = 1; i < near.length; i++) expect(near[i]! - near[i - 1]!).toBeGreaterThan(7);
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening(id = HALT) {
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
    const kit = bridge.engine!.rail!;
    const did: string[] = [];
    const placed: (readonly [number, number, number])[] = [];
    const [step_, scuff, down, moan_, place] = [kit.step.bind(kit), kit.scuff.bind(kit), kit.down.bind(kit), kit.moan.bind(kit), kit.place.bind(kit)];
    Object.assign(kit, {
      step: (joint_: boolean, sure: number) => (did.push(joint_ ? 'joint' : 'step'), step_(joint_, sure)),
      scuff: (way: -1 | 1) => (did.push(way > 0 ? 'right' : 'left'), scuff(way)),
      down: (fell: boolean) => (did.push(fell ? 'fell' : 'off'), down(fell)),
      moan: (holds: number, loud: number) => (did.push('moan'), moan_(holds, loud)),
      place: (at: readonly [number, number, number]) => (placed.push(at), place(at)),
    });
    const goTo = (along: number, aside: number): void => {
      const { x, z } = offLine(LINE, along, aside);
      setPresence(ritual, { position: vec3(x, 0, z), facing: LINE.bearing, pitch: -0.1 });
    };
    const run = (seconds: number, on = 0): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        if (on) walkTheRail(ritual, on, 0);
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    return { ritual, run, goTo, did, placed };
  }

  it('has a boot in it for every step, and a clank where the rail is joined, and the gravel at the end of it', async () => {
    const { ritual, run, goTo, did } = await evening();
    goTo(4.4, 1.1);
    run(0.3);
    expect(did).toEqual([]);
    expect(stepUpOnRail(ritual)).toBe(true);
    run(0.8);
    // Once, for getting up on it.
    expect(did).toEqual(['step']);
    const { rail } = ritual;
    for (let i = 0; i < 16; i++) {
      // Held up by the scruff of the neck.
      rail!.lean = rail!.tips = 0;
      run(0.5, 1);
    }
    const [went, steps] = [Math.abs(rail!.along - rail!.from), did.filter((what) => what === 'step' || what === 'joint').length - 1];
    expect(went).toBeGreaterThan(4);
    expect(steps).toBeGreaterThanOrEqual(Math.floor(went / 0.6));
    expect(steps).toBeLessThanOrEqual(Math.ceil(went / 0.45));
    expect(did.filter((what) => what === 'joint').length).toBe(rail!.joints);
    did.length = 0;
    rail!.lean = 0.6;
    run(0.6);
    expect(did).toContain('right');
    stepOffRail(ritual);
    run(0.5);
    expect(did.at(-1)).toBe('off');
  });

  it('has the gantry in it for whoever has walked out to that, from where it stands, and for nobody by the fire', async () => {
    const { run, goTo, did, placed } = await evening();
    goTo(5, 3);
    run(20);
    expect(did).toEqual([]);
    expect(placed).toHaveLength(1);
    const at = offLine(LINE, 392, 0);
    expect(placed[0]![0]).toBeCloseTo(at.x, 3);
    expect(placed[0]![2]).toBeCloseTo(at.z, 3);
    // Up in the lattice, and not at the foot of it.
    expect(placed[0]![1]).toBeGreaterThan(5);
    goTo(385, 1.2);
    run(30);
    expect(did.filter((what) => what === 'moan').length).toBeGreaterThanOrEqual(2);
  });

  it('is nothing at all where there are no rails', async () => {
    const { ritual, run, goTo, did, placed } = await evening('pine_hollow');
    goTo(4.4, 1.1);
    expect(stepUpOnRail(ritual)).toBe(false);
    run(5);
    expect(did).toEqual([]);
    expect(placed).toEqual([]);
  });
});
