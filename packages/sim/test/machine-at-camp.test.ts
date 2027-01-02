import { describe, expect, it } from 'vitest';
import {
  arrive,
  beginRoasting,
  bite,
  createRitual,
  finishRoasting,
  holdComponent,
  operateMachine,
  placeComponent,
  stepRitual,
  takeSandwich,
  worldCues,
  type RitualState,
} from '../src/ritual.js';
import type { MachineAction, MachineEvent } from '../src/machine.js';
import { SIM_DT } from '../src/types.js';

/*
 * The SM-01 at a campsite, from one s'more to the next.
 *
 * What the machine does by itself is in `machine.test.ts`. This is about the
 * evening round it. For four months a campsite had one s'more in it: the second
 * was roasted, built and frozen, and then the door opened on nothing.
 */

function pass(ritual: RitualState, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds / SIM_DT && !until?.(); i += 1) stepRitual(ritual);
}

function camp(seed: string): RitualState {
  const ritual = createRitual({ campsiteSeed: seed, environmentId: 'pine_hollow' });
  arrive(ritual);
  pass(ritual, 5);
  return ritual;
}

/** From the fire to where the machine is waiting for it. */
function build(ritual: RitualState): void {
  beginRoasting(ritual);
  pass(ritual, 3);
  finishRoasting(ritual);
  for (let i = 0; i < 4; i += 1) {
    holdComponent(ritual);
    pass(ritual, 0.3);
    placeComponent(ritual);
  }
  pass(ritual, 4);
}

function must(ritual: RitualState, action: MachineAction): void {
  expect(operateMachine(ritual, action), action.type).toBe(true);
}

/** And from there to when it can be taken. */
function freeze(ritual: RitualState): void {
  must(ritual, { type: 'load' });
  must(ritual, { type: 'close-door' });
  pass(ritual, 6, () => ritual.machine.stage === 'door-closed');
  must(ritual, { type: 'engage-latch' });
  must(ritual, { type: 'set-program', program: 'soft-set' });
  must(ritual, { type: 'confirm' });
  must(ritual, { type: 'pull-lever' });
  pass(ritual, 90, () => ritual.machine.stage === 'complete');
  must(ritual, { type: 'release-latch' });
  must(ritual, { type: 'open-door' });
  pass(ritual, 4);
}

function eat(ritual: RitualState): void {
  for (let side = 0; !ritual.bite.finished && side < 60; side += 1) bite(ritual, side % 8);
}

describe('one s’more after another', () => {
  it('all come out of the machine, and each is its own', () => {
    const ritual = camp('one-after-another');
    const made = [];
    for (let n = 1; n <= 3; n += 1) {
      build(ritual);
      expect(ritual.stage, `number ${n}, built`).toBe('machine');
      freeze(ritual);
      expect(ritual.stage, `number ${n}, frozen`).toBe('reveal');
      const waiting = ritual.onTray;
      expect(waiting, `number ${n}, on the tray`).not.toBeNull();
      // Until it is taken, what they have had is still the one before.
      expect(ritual.sandwich).toBe(made[made.length - 1] ?? null);

      expect(takeSandwich(ritual)).toBe(waiting);
      expect(ritual.stage).toBe('eating');
      expect(ritual.sandwich).toBe(waiting);
      expect(ritual.onTray, 'taken, and still on the tray').toBeNull();
      expect(ritual.bite.bites, 'somebody has been at it').toBe(0);
      expect(ritual.sandwichAge).toBe(0);
      made.push(ritual.sandwich!);

      eat(ritual);
      expect(ritual.stage, `number ${n}, eaten`).toBe('after');
      pass(ritual, 10);
    }
    expect(new Set(made.map(({ id }) => id)).size).toBe(3);
  });

  it('is pulled down from the same warmth as the first', () => {
    const ritual = camp('as-cold');
    const coldest = [];
    for (let n = 0; n < 2; n += 1) {
      build(ritual);
      freeze(ritual);
      coldest.push(ritual.onTray!.machine.minChamberTempC);
      takeSandwich(ritual);
      eat(ritual);
      pass(ritual, 120);
    }
    expect(coldest[1]).toBeCloseTo(coldest[0]!, 1);
  });
});

describe('the machine, when nobody has anything for it', () => {
  it('is empty when somebody opens it to look', () => {
    const ritual = camp('nosy');
    expect(ritual.machine.door, 'it was open already').toBe(0);
    must(ritual, { type: 'open-door' });
    pass(ritual, 10);
    expect(ritual.machine.door).toBeGreaterThan(0.95);
    // It had a finished s'more in it after three seconds, that nobody had made.
    expect(ritual.onTray).toBeNull();
    expect(ritual.sandwich).toBeNull();
    expect(ritual.stage, 'looking in it is not making one').toBe('at-fire');
    expect(ritual.machine.vapour, 'there is nothing cold in there').toBe(0);
    expect(takeSandwich(ritual)).toBeNull();
  });

  it('is left the way they leave it', () => {
    const ritual = camp('manners');
    must(ritual, { type: 'open-door' });
    pass(ritual, 60);
    expect(ritual.machine.door).toBeGreaterThan(0.95);
    must(ritual, { type: 'close-door' });
    pass(ritual, 60);
    expect(ritual.machine.door).toBe(0);
    expect(ritual.machine.stage).toBe('idle');
    must(ritual, { type: 'open-door' });
    pass(ritual, 10);
    expect(ritual.machine.door).toBeGreaterThan(0.95);
  });

  it('takes nothing that is not a s’more', () => {
    const ritual = camp('nothing');
    must(ritual, { type: 'open-door' });
    pass(ritual, 10);
    expect(operateMachine(ritual, { type: 'load' })).toBe(false);
    expect(ritual.machine.loaded).toBe(false);
    expect(ritual.stage).toBe('at-fire');
  });

  it('opens for one that is on its way, however it was left', () => {
    const ritual = camp('manners again');
    must(ritual, { type: 'open-door' });
    pass(ritual, 10);
    must(ritual, { type: 'close-door' });
    pass(ritual, 10);
    build(ritual);
    expect(ritual.machine.door).toBeGreaterThan(0.95);
    // And again, for somebody who shuts it in their own face.
    must(ritual, { type: 'close-door' });
    pass(ritual, 10);
    expect(ritual.machine.door).toBeGreaterThan(0.95);
    must(ritual, { type: 'load' });
  });

  it('warms up once theirs has been taken, and its door can be shut', () => {
    const ritual = camp('and rest');
    build(ritual);
    freeze(ritual);
    expect(ritual.machine.frost).toBeGreaterThan(0.2);
    takeSandwich(ritual);
    pass(ritual, 5);
    // The cold went on pouring out of it for the rest of the night.
    expect(ritual.machine.vapour).toBeLessThan(0.01);
    expect(ritual.machine.blue).toBeLessThan(0.01);
    expect(ritual.machine.door, 'nobody has shut it').toBeGreaterThan(0.95);
    pass(ritual, 175);
    expect(ritual.machine.frost).toBeLessThan(0.01);
    expect(worldCues(ritual)['vapour-plume'] ?? 0).toBeLessThan(0.01);
    must(ritual, { type: 'close-door' });
    pass(ritual, 10);
    expect(ritual.machine.stage).toBe('idle');
    expect(ritual.machine.door).toBe(0);
  });
});

describe('the one that is in it', () => {
  it('is still there when its door has been shut and opened again', () => {
    const ritual = camp('peek');
    build(ritual);
    freeze(ritual);
    const waiting = ritual.onTray;
    must(ritual, { type: 'close-door' });
    pass(ritual, 10);
    expect(ritual.machine.door).toBe(0);
    expect(takeSandwich(ritual), 'through a shut door').toBeNull();
    // It does not want freezing twice.
    must(ritual, { type: 'open-door' });
    pass(ritual, 5);
    expect(ritual.onTray).toBe(waiting);
    expect(ritual.sandwichCount).toBe(1);
    expect(takeSandwich(ritual)).toBe(waiting);
  });

  it('is not lost to anything that is done to the machine', () => {
    const ritual = camp('reset');
    build(ritual);
    must(ritual, { type: 'load' });
    expect(operateMachine(ritual, { type: 'reset' })).toBe(false);
    expect(ritual.machine.loaded).toBe(true);
    must(ritual, { type: 'close-door' });
    pass(ritual, 6);
    must(ritual, { type: 'engage-latch' });
    must(ritual, { type: 'confirm' });
    must(ritual, { type: 'pull-lever' });
    pass(ritual, 90, () => ritual.machine.stage === 'complete');
    must(ritual, { type: 'release-latch' });
    must(ritual, { type: 'open-door' });
    pass(ritual, 4);
    expect(operateMachine(ritual, { type: 'reset' })).toBe(false);
    expect(takeSandwich(ritual)).not.toBeNull();
    expect(operateMachine(ritual, { type: 'reset' })).toBe(true);
  });
});

describe('what a hand on it sounds like', () => {
  /** What there is to hear on the steps after this is done to it. */
  const heard = (ritual: RitualState, action: MachineAction): MachineEvent[][] => {
    must(ritual, action);
    return Array.from({ length: 3 }, () => {
      stepRitual(ritual);
      return [...ritual.machine.events];
    });
  };

  /*
   * Everything that listens to the machine listens after a step. What hands had
   * done to it was thrown away at the start of one.
   */
  it('is there after the next step, and gone after the one after that', () => {
    const ritual = camp('clunk');
    build(ritual);
    must(ritual, { type: 'load' });
    must(ritual, { type: 'close-door' });
    pass(ritual, 6, () => ritual.machine.stage === 'door-closed');
    const presses: readonly [MachineAction, MachineEvent][] = [
      [{ type: 'engage-latch' }, 'latch-clunk'],
      [{ type: 'set-program', program: 'soft-set' }, 'switch-detent'],
      [{ type: 'confirm' }, 'beep-confirm'],
      [{ type: 'pull-lever' }, 'lever-throw'],
    ];
    for (const [action, sound] of presses) {
      const [first, then, last] = heard(ritual, action);
      expect(first, action.type).toContain(sound);
      expect(then, `${action.type}, still`).not.toContain(sound);
      expect(last).not.toContain(sound);
    }
    pass(ritual, 90, () => ritual.machine.stage === 'complete');
    expect(heard(ritual, { type: 'release-latch' })[0]).toContain('latch-release');
    expect(heard(ritual, { type: 'open-door' })[0]).toContain('door-open');
  });

  it('is a low beep for what it will not do, when it is doing nothing as well', () => {
    const ritual = camp('no');
    expect(operateMachine(ritual, { type: 'pull-lever' })).toBe(false);
    stepRitual(ritual);
    expect(ritual.machine.events).toEqual(['beep-reject']);
    stepRitual(ritual);
    expect(ritual.machine.events).toEqual([]);
  });

  it('says once what it does by itself', () => {
    const ritual = camp('by itself');
    build(ritual);
    const all: MachineEvent[] = [];
    const listen = (seconds: number, until?: () => boolean): void => {
      for (let i = 0; i < seconds / SIM_DT && !until?.(); i += 1) {
        stepRitual(ritual);
        all.push(...ritual.machine.events);
      }
    };
    must(ritual, { type: 'load' });
    must(ritual, { type: 'close-door' });
    listen(6);
    must(ritual, { type: 'engage-latch' });
    must(ritual, { type: 'confirm' });
    must(ritual, { type: 'pull-lever' });
    listen(90, () => ritual.machine.stage === 'complete');
    listen(1);
    for (const once of ['door-seal', 'latch-clunk', 'beep-confirm', 'lever-throw', 'relay-1', 'compressor-start', 'stage-blue', 'completion-tone'] as const) {
      expect(all.filter((event) => event === once), once).toHaveLength(1);
    }
  });
});
