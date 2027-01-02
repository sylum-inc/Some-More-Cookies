/**
 * The frost on the outside of the machine.
 *
 * It was the same at all twelve campsites, and all of it was there after nine
 * seconds of fifty. Each campsite's file says how it comes and goes there, and
 * these are the things they say.
 */

import { describe, expect, it } from 'vitest';
import { PROGRAMS, USUAL_FROST, createFrost, createMachine, describeFrost, frostBy, performAction, stepMachine, type FrostWays, type MachineProgram, type MachineState } from '../src/index.js';

const DT = 1 / 60;
const ways = (own: Partial<FrostWays>): FrostWays => ({ ...USUAL_FROST, ...own });

/** One machine with a s'more in it and its lever down. */
function started(own?: Partial<FrostWays>, program: MachineProgram = 'standard', machine: MachineState = createMachine('camp', 'somewhere', { frost: own ? ways(own) : undefined })): MachineState {
  const until = (done: () => boolean): void => {
    for (let i = 0; i < 6000 && !done(); i++) stepMachine(machine, DT);
  };
  if (machine.door < 0.9) performAction(machine, { type: 'open-door' });
  until(() => machine.door > 0.9);
  performAction(machine, { type: 'load' });
  performAction(machine, { type: 'close-door' });
  until(() => machine.stage === 'door-closed');
  performAction(machine, { type: 'engage-latch' });
  performAction(machine, { type: 'set-program', program });
  performAction(machine, { type: 'confirm' });
  performAction(machine, { type: 'pull-lever' });
  expect(machine.stage).toBe('processing');
  return machine;
}

/** What is on it at every step until it gets to that. */
function watch(machine: MachineState, stage: MachineState['stage'], outsideC?: number): { into: number; come: number; gone: number }[] {
  const seen: { into: number; come: number; gone: number }[] = [];
  for (let i = 0; i < 12000 && machine.stage !== stage; i++) {
    stepMachine(machine, DT, outsideC);
    const { come, gone } = machine.outside;
    const into = machine.stage === 'freezing' ? machine.stageElapsed / PROGRAMS[machine.program].freezeSeconds : machine.stage === 'processing' ? -1 : 2;
    seen.push({ into, come, gone });
  }
  expect(machine.stage).toBe(stage);
  return seen;
}

/** The door opened, and then so many seconds. */
function opened(machine: MachineState, seconds: number): MachineState {
  performAction(machine, { type: 'release-latch' });
  for (let i = 0; i < 12; i++) stepMachine(machine, DT);
  performAction(machine, { type: 'open-door' });
  for (let i = 0; i < seconds * 60; i++) stepMachine(machine, DT);
  return machine;
}

describe('the frost on the outside of the machine', () => {
  it('has nothing to do with what comes out of it', () => {
    const [one, other] = [started(), started({ heavy: 1.4, comes: [[0, 0], [0.2, 1]], stays: 1, goes: 5, to: 'sheets' })];
    for (let i = 0; i < 60 * 60; i++) {
      stepMachine(one, DT, 20);
      stepMachine(other, DT, -12);
      const { outside: _, ...rest } = one;
      const { outside: __, ...others } = other;
      expect(others).toEqual(rest);
    }
    expect(one.frost).toBeGreaterThan(0.5);
  });

  it('is still coming for as long as the freeze goes on, on most machines', () => {
    const seen = watch(started(), 'complete').filter(({ into }) => into >= 0);
    for (let second = 2; second < 22; second += 3) expect(seen[(second + 3) * 60]!.come).toBeGreaterThan(seen[second * 60]!.come + 0.04);
    expect(seen.at(-1)!.come).toBeCloseTo(PROGRAMS.standard.frostTarget, 1);
    expect(seen.every(({ gone }) => gone === 0)).toBe(true);
  });

  it('is there at once and gone before the door is opened, in the desert', () => {
    const seen = watch(started({ comes: [[0, 0], [0.28, 1]], stays: 2, goes: 26 }), 'complete');
    expect(Math.max(...seen.map(({ come }) => come))).toBeCloseTo(0.7, 2);
    const last = seen.at(-1)!;
    expect(last.come * (1 - last.gone)).toBeLessThan(0.1);
  });

  it('comes, gives way, and comes again, where the air is against it', () => {
    const come = watch(started({ comes: [[0, 0], [0.2, 0.4], [0.35, 0.1], [1, 1]] }), 'transforming').map((each) => each.come);
    const first = Math.max(...come.slice(0, come.length / 2));
    const after = come.slice(come.indexOf(first));
    expect(Math.min(...after)).toBeLessThan(first / 2);
    expect(after.at(-1)).toBeGreaterThan(first * 1.5);
  });

  it('has gone as far by the time it is done on one programme as on another', () => {
    const left = (['soft-set', 'standard', 'deep-freeze'] as const).map((program) => watch(started({ comes: [[0, 0], [0.5, 1]], stays: 1, goes: 34 }, program), 'complete').at(-1)!.gone);
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(0.08);
    expect(Math.min(...left)).toBeGreaterThan(0.5);
  });

  it('is over the whole of it before the blue, on a night that is cold enough', () => {
    const cold = { belowC: 4, comes: [[-0.6, 0], [-0.1, 1]] as const };
    const amber = (outsideC: number): number => watch(started({ cold }), 'freezing', outsideC).at(-1)!.come;
    expect(amber(2)).toBeCloseTo(0.7, 2);
    expect(amber(9)).toBe(0);
  });

  it('never leaves one that keeps some, which has more of it after a run and the same again in the end', () => {
    const frost = { keeps: 0.5, comes: [[0, 0], [1.5, 1]] as const, goes: 100 };
    const machine = started(frost);
    expect(createFrost(ways(frost))).toMatchObject({ come: 1, gone: 0.5 });
    const gone = watch(machine, 'complete').map((each) => each.gone);
    for (let i = 1; i < gone.length; i++) expect(gone[i]).toBeLessThanOrEqual(gone[i - 1]!);
    expect(gone[Math.floor(gone.length / 2)]).toBeGreaterThan(0.1);
    expect(gone.at(-1)).toBeLessThan(0.02);
    opened(machine, 400);
    expect(machine.outside).toMatchObject({ come: 1, gone: 0.5 });
  });

  it('starts from what is left of the last one', () => {
    const machine = started({ stays: 'shut', goes: 300 });
    watch(machine, 'complete');
    opened(machine, 60);
    expect(performAction(machine, { type: 'take-sandwich' })).toBe(true);
    const { come, gone } = machine.outside;
    expect(come * (1 - gone)).toBeGreaterThan(0.3);
    started(undefined, 'standard', machine);
    const seen = watch(machine, 'complete').map((each) => each.come * (1 - each.gone));
    expect(seen[0]).toBeGreaterThan(0.3);
    expect(seen.at(-1)).toBeCloseTo(0.7, 1);
  });

  it('takes what was on the machine with it, for the rest of the evening', () => {
    const machine = started({ goes: 20, to: 'drops', on: 'chalk' });
    watch(machine, 'complete');
    expect(machine.outside.washed).toBe(0);
    opened(machine, 90);
    expect(machine.outside).toMatchObject({ come: 0, gone: 0 });
    expect(machine.outside.washed).toBeGreaterThan(0.98);
    // Where it only goes into the air, it takes nothing.
    const dry = started({ goes: 20, to: 'air', on: 'bloom' });
    watch(dry, 'complete');
    expect(opened(dry, 90).outside.washed).toBe(0);
  });

  it('leaves the ground in front of it wet for a while, where it slides off', () => {
    const machine = started({ goes: 4, to: 'sheets' });
    watch(machine, 'complete');
    expect(machine.outside.wet).toBe(0);
    expect(opened(machine, 4).outside.wet).toBeGreaterThan(0.9);
    for (let i = 0; i < 40 * 60; i++) stepMachine(machine, DT);
    expect(machine.outside.wet).toBe(0);
  });

  it('comes by the marks in the file, and by a straight line from one to the next', () => {
    const marks = [[0, 0], [0.5, 0.8], [1, 0.2]] as const;
    expect([-1, 0, 0.25, 0.5, 0.75, 1, 3].map((into) => +frostBy(marks, into).toFixed(6))).toEqual([0, 0, 0.4, 0.8, 0.5, 0.2, 0.2]);
  });
});

describe('the frost, read out', () => {
  /** Everything it says in a run and the minutes after that, in order. */
  const told = (own: Partial<FrostWays>): string[] => {
    const machine = started(own);
    const said: string[] = [];
    const listen = (): void => {
      const now = describeFrost(machine.outside);
      if (now && now !== said.at(-1)) said.push(now);
    };
    listen();
    for (let i = 0; i < 12000 && machine.stage !== 'complete'; i++) {
      stepMachine(machine, DT);
      listen();
    }
    opened(machine, 0);
    for (let i = 0; i < 600 * 60; i++) {
      stepMachine(machine, DT);
      listen();
    }
    return said;
  };

  it('says what it looks like as it comes and what becomes of it, once each', () => {
    expect(told({})).toEqual(['frost grows over the window in ferns', 'the frost is going again']);
    expect(told({ ink: 'blue', to: 'drops' })).toEqual(['frost grows over the window in ferns, grey-blue', 'the frost turns to drops']);
    expect(told({ spreads: 'evenly', to: 'runs', on: 'salt', panels: ['front'] })).toEqual(['frost comes over the window like breath, and out over the front of it', 'the frost runs down the door, and leaves tracks in the salt']);
    expect(told({ to: 'sheets', goes: 4 }).at(-1)).toBe('the frost slides off the door in sheets, and the deck steams');
    expect(told({ to: 'drops', on: 'chalk' }).at(-1)).toBe('the frost turns to drops, and takes the chalk mark with it');
  });

  it('says nothing about one that always has some on it, until there is more', () => {
    expect(describeFrost(createFrost(ways({ keeps: 0.5 })))).toBeNull();
    expect(describeFrost(createFrost())).toBeNull();
    expect(told({ keeps: 0.5, goes: 100 })).toEqual(['frost grows over the window in ferns', 'the frost is going again']);
  });
});
