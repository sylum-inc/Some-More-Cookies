/**
 * Whether a hand on the SM-01 is heard.
 *
 * Every one of its sounds had a test, and was drawn as a picture, and was
 * listened to by itself. And the page never played the ones that it makes for
 * being touched: they were thrown away between the press and the next step, and
 * what listens to it listens after a step. So this works it the way the page
 * does, with the presses in between, and asks what was played.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  SIM_DT,
  arrive,
  beginRoasting,
  createRitual,
  finishRoasting,
  holdComponent,
  operateMachine,
  placeComponent,
  stepRitual,
  takeSandwich,
  type MachineAction,
  type RitualState,
} from '@somemore/sim';
import { AudioBridge } from '../src/audio/bridge.js';
import { createFakeAudioContext } from '../src/audio/testing.js';

const SOUNDS = [
  'latchClunk',
  'switchDetent',
  'leverThrow',
  'relayClick',
  'doorOpen',
  'doorShut',
  'beep',
  'vaporRelease',
  'completionTone',
] as const;

async function rig() {
  const ctx = createFakeAudioContext({ sampleRate: 24_000, state: 'running' });
  const bridge = new AudioBridge({
    contextFactory: () => ctx as unknown as AudioContext,
    pumpIntervalMs: 0,
    spatialQuality: 'equalpower',
    reverb: { wet: 0 },
  });
  expect(await bridge.unlock()).toBe(true);
  const kit = bridge.engine!.machine!;
  const played: string[] = [];
  const listen = (name: (typeof SOUNDS)[number]): void => {
    const real = kit[name].bind(kit) as (...args: unknown[]) => unknown;
    vi.spyOn(kit, name).mockImplementation(((...args: unknown[]) => {
      played.push(args[0] === undefined ? name : `${name} ${String(args[0])}`);
      return real(...args);
    }) as never);
  };
  for (const name of SOUNDS) listen(name);

  const ritual: RitualState = createRitual({ campsiteSeed: 'heard', environmentId: 'pine_hollow' });
  const pass = (seconds: number, until?: () => boolean): void => {
    for (let i = 0; i < seconds / SIM_DT && !until?.(); i += 1) {
      stepRitual(ritual);
      bridge.update(ritual);
      bridge.engine!.pump(ctx.currentTime);
      ctx.advance(SIM_DT);
    }
  };
  /** Everything that is played in the half second after this is pressed. */
  const press = (action: MachineAction): string[] => {
    played.length = 0;
    operateMachine(ritual, action);
    pass(0.5);
    return [...played];
  };
  return { ritual, pass, press, played };
}

describe('a hand on the SM-01', () => {
  it('is heard, every press of it, and once', async () => {
    const { ritual, pass, press, played } = await rig();
    arrive(ritual);
    beginRoasting(ritual);
    finishRoasting(ritual);
    for (let i = 0; i < 4; i += 1) {
      holdComponent(ritual);
      placeComponent(ritual);
    }
    pass(4);
    expect(press({ type: 'load' })).toEqual([]);
    operateMachine(ritual, { type: 'close-door' });
    pass(6, () => ritual.machine.stage === 'door-closed');
    expect(played, 'the door going home').toEqual(['doorShut']);

    expect(press({ type: 'engage-latch' })).toEqual(['latchClunk']);
    expect(press({ type: 'set-program', program: 'soft-set' })).toEqual(['switchDetent']);
    expect(press({ type: 'load' }), 'what it will not do').toEqual(['beep deny']);
    expect(press({ type: 'confirm' })).toEqual(['beep confirm']);
    expect(press({ type: 'pull-lever' })).toEqual(['leverThrow', 'relayClick 0']);

    // The second relay, and then the big one that the motor hangs on, when the captions say so.
    played.length = 0;
    pass(0.7);
    expect(played).toEqual(['relayClick 1']);
    played.length = 0;
    pass(2, () => ritual.machine.events.includes('compressor-start'));
    pass(0.1);
    expect(played).toEqual(['relayClick 0']);

    played.length = 0;
    pass(90, () => ritual.machine.stage === 'complete');
    pass(0.1);
    expect(played.filter((sound) => sound === 'completionTone')).toHaveLength(1);
    // The motor runs down, and lets go of what it hangs on when it has.
    played.length = 0;
    pass(5);
    expect(played).toEqual(['relayClick 0']);

    expect(press({ type: 'release-latch' })).toEqual(['latchClunk']);
    expect(press({ type: 'open-door' })).toEqual(['doorOpen']);
    played.length = 0;
    pass(4);
    expect(played).toEqual(['vaporRelease']);

    // And quiet, once it is empty.
    takeSandwich(ritual);
    played.length = 0;
    pass(20);
    expect(played).toEqual([]);
  });
});
