/** What the sheet at Pine Hollow and whoever is on it sound like, and when. */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  SIM_DT,
  arrive,
  createRitual,
  hangSheet,
  leanIn,
  outOfFrame,
  putFingerTo,
  setPresence,
  standTorchBehindSheet,
  stepRitual,
  takeTorchFromLog,
  vec3,
  type RitualState,
  type VisitorKind,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { FireBed } from '../src/audio/fire.js';
import type { LayerDeps } from '../src/audio/layer.js';
import { MothSheetKit, WINGS, type SheetHeard } from '../src/audio/mothsheet.js';
import { bandFraction, dominantFrequency, largestDiscontinuity, renderOffline, renderPeak, renderRms, type RenderedAudio } from '../src/audio/offline.js';
import { createRng } from '../src/audio/rng.js';
import { updateListener } from '../src/audio/spatial.js';
import { createFakeAudioContext } from '../src/audio/testing.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const RATE = 24000;
const MOTHS = (Object.keys(WINGS) as VisitorKind[]).filter((kind) => kind !== 'beetle');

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

/** So many seconds of it with somebody this far in front of it. */
function sheet(seconds: number, then: (kit: MothSheetKit) => void, { off = 0.6, reduced = false, ...state }: Partial<SheetHeard> & { off?: number; reduced?: boolean } = {}): RenderedAudio {
  const { ctx, deps, hear } = bench(reduced);
  updateListener(ctx as never, { x: 0, y: 1.4, z: off }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
  const kit = new MothSheetKit(deps, ctx.destination as never);
  kit.place([0, 1.16, 0]);
  kit.setState({ hung: 1, wind: 0, metres: off, ...state });
  then(kit);
  for (let t = 0; t < seconds; t += 0.05) kit.pump(t);
  return hear(seconds);
}
const flying = (who: VisitorKind, off = 0.6): RenderedAudio => sheet(2, (kit) => (who === 'beetle' ? kit.drone([0, 1.4, 0]) : kit.fly(0, who, 0.1, 1.4, 0.1)), { off });
const loud = (audio: RenderedAudio, from = 0.5, to = 1.9): number => renderRms(audio, from, to);

function fire(): number {
  const { deps, hear } = bench();
  const bed = new FireBed(deps);
  bed.start();
  bed.setState({ intensity: 0.6, emberHeat: 0.5, fuelLoad: 0.6, windSpeed: 0.3, crackleRate: 0.4 });
  for (let t = 0; t < 3; t += 0.05) bed.pump(t);
  return renderRms(hear(3), 1.5, 3);
}

describe('wings', () => {
  it.each(MOTHS)('are heard beside an ear and not from the fire: %s', (who) => {
    expect(loud(flying(who))).toBeGreaterThan(5e-4);
    expect(loud(flying(who, 5))).toBeLessThan(loud(flying(who)) * 0.3);
  });

  it('are louder and lower the larger they are', () => {
    const [small, middling, large] = (['carpet', 'underwing', 'polyphemus'] as const).map((who) => flying(who));
    expect(loud(middling!)).toBeGreaterThan(loud(small!) * 1.5);
    expect(loud(large!)).toBeGreaterThan(loud(middling!) * 1.5);
    expect(bandFraction(large!, 0.5, 1.9, 40, 500)).toBeGreaterThan(bandFraction(small!, 0.5, 1.9, 40, 500) * 1.5);
  });

  it('stop when it has come down', () => {
    const { ctx, deps, hear } = bench();
    updateListener(ctx as never, { x: 0, y: 1.4, z: 0.6 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    const kit = new MothSheetKit(deps, ctx.destination as never);
    kit.place([0, 1.16, 0]);
    kit.setState({ hung: 1, wind: 0, metres: 0.6 });
    kit.fly(0, 'underwing', 0, 1.4, 0);
    for (let t = 0; t < 1; t += 0.05) kit.pump(t);
    kit.fly(0, null);
    for (let t = 1; t < 2.5; t += 0.05) kit.pump(t);
    const audio = hear(2.5);
    expect(renderRms(audio, 0.3, 1)).toBeGreaterThan(1e-3);
    expect(renderRms(audio, 1.6, 2.5)).toBeLessThan(1e-5);
  });
});

describe('the beetle', () => {
  it('drones, low down, and can be heard coming from the fire', () => {
    const near = flying('beetle');
    expect(dominantFrequency(near, 0.5, 1.9, 30, 2000)).toBeGreaterThan(40);
    expect(dominantFrequency(near, 0.5, 1.9, 30, 2000)).toBeLessThan(110);
    // Enough of it is high enough to come out of a telephone.
    expect(bandFraction(near, 0.5, 1.9, 250, 1600)).toBeGreaterThan(0.12);
    expect(loud(flying('beetle', 5))).toBeGreaterThan(0.01);
    expect(loud(near), 'and is not louder than what they came to sit at').toBeLessThan(fire() * 0.8);
  });

  it('stops when it hits the sheet, and does not start again', () => {
    const { ctx, deps, hear } = bench();
    updateListener(ctx as never, { x: 0, y: 1.4, z: 0.6 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    const kit = new MothSheetKit(deps, ctx.destination as never);
    kit.place([0, 1.16, 0]);
    kit.drone([0, 1.4, 0]);
    ctx.advance(1);
    kit.drone([0, 1.3, 0]);
    kit.drone(null);
    kit.drone(null);
    const audio = hear(2);
    expect(renderRms(audio, 0.4, 0.95)).toBeGreaterThan(0.02);
    expect(renderRms(audio, 1.3, 2)).toBeLessThan(1e-4);
    kit.dispose();
  });
});

describe('what happens once', () => {
  const ONCE: readonly [name: string, seconds: number, play: (kit: MothSheetKit) => number][] = [
    ['being hung', 2.4, (kit) => kit.hang(0.1)],
    ['a torch put down on wood', 0.6, (kit) => kit.stand(true, 0.1)],
    ['and picked up off it', 0.5, (kit) => kit.stand(false, 0.1)],
    ['a hiss', 1.4, (kit) => kit.hiss([0, 1.2, 0], 0.1)],
    ...(Object.keys(WINGS) as VisitorKind[]).map((who) => [`a ${who} coming down`, 0.8, (kit: MothSheetKit) => kit.land(who, [0, 1.2, 0], 0.1)] as [string, number, (kit: MothSheetKit) => number]),
  ];

  it.each(ONCE)('is %s, and then it is over', (_, seconds, play) => {
    const audio = sheet(seconds + 0.5, play);
    expect(renderPeak(audio)).toBeGreaterThan(0.012);
    expect(renderPeak(audio)).toBeLessThan(0.6);
    expect(renderRms(audio, seconds + 0.35, seconds + 0.5)).toBeLessThan(1.5e-3);
    // Nothing that starts or stops with a click.
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.35);
  });

  it.each(ONCE)('is taken down for somebody who has asked for that: %s', (_, seconds, play) => {
    expect(renderPeak(sheet(seconds, play, { reduced: true }))).toBeLessThan(renderPeak(sheet(seconds, play)) * 0.85);
  });

  it('is a pat for a moth and a knock for a beetle', () => {
    const down = (who: VisitorKind): RenderedAudio => sheet(0.8, (kit) => kit.land(who, [0, 1.2, 0], 0.1));
    expect(renderPeak(down('beetle'))).toBeGreaterThan(renderPeak(down('polyphemus')) * 2);
    expect(renderPeak(down('polyphemus'))).toBeGreaterThan(renderPeak(down('carpet')) * 2);
    expect(dominantFrequency(down('polyphemus'), 0.1, 0.3, 40, 2000)).toBeLessThan(dominantFrequency(down('carpet'), 0.1, 0.3, 40, 2000));
  });

  it('is where it is: a hiss at the left of the sheet is on the left', () => {
    const at = (x: number): number => {
      const { channels } = sheet(1.2, (kit) => kit.hiss([x, 1.2, 0], 0.1));
      const power = (side: Float32Array): number => side.reduce((sum, value) => sum + value * value, 0);
      return power(channels[0]!) / power(channels[1]!);
    };
    expect(at(-0.8)).toBeGreaterThan(1.3);
    expect(at(0.8)).toBeLessThan(0.77);
  });
});

describe('the cloth', () => {
  it('goes in a wind, the harder the more, and only once there is some of it to', () => {
    const blown = (wind: number, hung = 1): number => renderRms(sheet(6, () => undefined, { wind, hung }), 0.5, 6);
    expect(blown(5)).toBeGreaterThan(blown(2.5) * 1.5);
    expect(blown(0.4)).toBe(0);
    expect(blown(5, 0)).toBe(0);
  });

  it('is nothing at all where there is not one', () => {
    const { ctx, deps, hear } = bench();
    const kit = new MothSheetKit(deps, ctx.destination as never);
    kit.place(null);
    kit.setState({ hung: 1, wind: 6, metres: 1 });
    for (let t = 0; t < 2; t += 0.05) kit.pump(t);
    expect(renderPeak(hear(2))).toBe(0);
    kit.dispose();
  });
});

describe('an evening of it, as the game plays it', () => {
  async function evening() {
    const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
    const bridge = new AudioBridge({ contextFactory: () => ctx as unknown as AudioContext, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 } });
    expect(await bridge.unlock()).toBe(true);
    const environment = getEnvironment('pine_hollow')!;
    const ritual: RitualState = createRitual({
      campsiteSeed: 'camp-night',
      environmentId: 'pine_hollow',
      now: Date.parse('2026-12-21T22:30:00Z'),
      weatherProfile: environment.weather,
      world: worldContentFor(environment),
      walkableRadiusM: campsiteRadiusM(environment),
    });
    arrive(ritual);
    const sheet = ritual.mothSheet!;
    const kit = bridge.engine!.mothSheet!;
    // Everything it is asked for, and what with.
    const asked: string[] = [];
    for (const name of ['hang', 'stand', 'land', 'hiss', 'fly', 'drone'] as const) {
      const real = (kit[name] as (...given: never[]) => unknown).bind(kit);
      Object.assign(kit, {
        [name]: (...given: never[]) => {
          const what = given[0] as unknown;
          if (name === 'drone' ? what !== null : name === 'fly' ? given[1] !== null : true) asked.push(name === 'hang' || name === 'drone' || name === 'hiss' ? name : `${name} ${String(name === 'fly' ? given[1] : what)}`);
          return real(...given);
        },
      });
    }
    const run = (seconds: number, until: () => boolean = () => false): void => {
      for (let t = 0; t < seconds && !until(); t += SIM_DT) {
        ritual.weather.precipitation = 0;
        stepRitual(ritual);
        bridge.update(ritual);
        ctx.advance(SIM_DT);
      }
    };
    const stand = (x: number, z: number): void => {
      const at = outOfFrame(sheet, x, z);
      setPresence(ritual, { position: vec3(at.x, 1.5, at.z) });
    };
    return { ritual, sheet, asked, run, stand };
  }

  it('is heard being hung, having a torch stood behind it, and having it taken away', async () => {
    const { ritual, sheet, asked, run, stand } = await evening();
    stand(0, 1.2);
    run(0.2);
    expect(asked).toEqual([]);
    hangSheet(sheet);
    run(2);
    expect(asked).toEqual(['hang']);
    takeTorchFromLog(ritual);
    run(0.2);
    expect(asked, 'off the log is not off the stump').toEqual(['hang']);
    standTorchBehindSheet(ritual);
    run(0.2);
    takeTorchFromLog(ritual);
    run(0.2);
    expect(asked).toEqual(['hang', 'stand true', 'stand false']);
  });

  it('is heard as they come down on it, and the beetle before that', async () => {
    const { ritual, sheet, asked, run, stand } = await evening();
    stand(0, 0.5);
    hangSheet(sheet);
    takeTorchFromLog(ritual);
    standTorchBehindSheet(ritual);
    run(2);
    asked.length = 0;
    const beetle = sheet.visitors.find(({ kind }) => kind === 'beetle')!;
    sheet.litS = beetle.comesS - 0.5;
    run(30, () => asked.includes('land beetle'));
    expect(asked).toContain('land beetle');
    expect(asked.indexOf('drone')).toBeGreaterThanOrEqual(0);
    expect(asked.indexOf('drone')).toBeLessThan(asked.indexOf('land beetle'));
    // The others are about as well, and heard on the wing from here.
    expect(asked.some((what) => what.startsWith('fly '))).toBe(true);
    // No longer in the air, no longer heard to be.
    asked.length = 0;
    run(0.5);
    expect(asked).not.toContain('drone');

    // A finger to it, and it says so.
    leanIn(sheet, true);
    putFingerTo(sheet, { x: beetle.x, up: beetle.up });
    run(0.5);
    expect(asked).toContain('hiss');
  });

  it('is quiet to somebody at the fire, but for the beetle', async () => {
    const { ritual, sheet, asked, run } = await evening();
    setPresence(ritual, { position: vec3(-1.5, 1.2, 0.9) });
    hangSheet(sheet);
    takeTorchFromLog(ritual);
    standTorchBehindSheet(ritual);
    run(2);
    sheet.litS = 120;
    run(12);
    expect(sheet.visitors.some(({ doing }) => doing !== 'away')).toBe(true);
    expect(asked.filter((what) => what.startsWith('fly '))).toEqual([]);
  });
});
