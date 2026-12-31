import { describe, expect, it } from 'vitest';
import {
  arrive,
  beginRoasting,
  belongsTo,
  bite,
  createRitual,
  finishRoasting,
  holdComponent,
  isLeftInIt,
  leaveSandwich,
  operateMachine,
  placeComponent,
  stepRitual,
  takeSandwich,
  worldCues,
  type Making,
  type RitualState,
  type Whose,
} from '../src/ritual.js';
import type { MachineAction } from '../src/machine.js';
import { switchTorch, takeTorch } from '../src/torch.js';
import { SIM_DT } from '../src/types.js';

/*
 * Whose s'more it is.
 *
 * There is one stick, one stump and one machine at a fire, and by yourself
 * whatever is on them is yours. With a friend there it can be theirs, and
 * everybody used to be put through all of it: down on their knees for a roast
 * that was somebody else's, over to the machine for the last cracker, and with
 * the finished s'more in every hand there was.
 */

type Seen = (ritual: RitualState) => void;

const MAKING: readonly string[] = ['roasting', 'assembling', 'machine', 'reveal'] satisfies readonly Making[];

function camp(seed: string): RitualState {
  const ritual = createRitual({ campsiteSeed: seed, environmentId: 'pine_hollow' });
  arrive(ritual);
  return ritual;
}

function pass(ritual: RitualState, seconds: number, until?: () => boolean, seen?: Seen): void {
  for (let i = 0; i < seconds / SIM_DT && !until?.(); i += 1) {
    stepRitual(ritual);
    seen?.(ritual);
  }
}

/** Off the bag, over the coals, and on to the stump. */
function roast(ritual: RitualState, whose: Whose, seen?: Seen): void {
  expect(beginRoasting(ritual, whose)).toBe(true);
  pass(ritual, 3, undefined, seen);
  expect(finishRoasting(ritual)).toBe(true);
  seen?.(ritual);
}

/** All four pieces, and the door open for it. */
function build(ritual: RitualState, seen?: Seen): void {
  for (let i = 0; i < 4; i += 1) {
    holdComponent(ritual);
    pass(ritual, 0.3, undefined, seen);
    expect(placeComponent(ritual)).toBe(true);
    seen?.(ritual);
  }
  pass(ritual, 4, undefined, seen);
}

/** Into the machine, and out on its tray. */
function freeze(ritual: RitualState, seen?: Seen): void {
  const must = (action: MachineAction): void => expect(operateMachine(ritual, action), action.type).toBe(true);
  must({ type: 'load' });
  must({ type: 'close-door' });
  pass(ritual, 6, () => ritual.machine.stage === 'door-closed', seen);
  must({ type: 'engage-latch' });
  must({ type: 'set-program', program: 'soft-set' });
  must({ type: 'confirm' });
  must({ type: 'pull-lever' });
  pass(ritual, 90, () => ritual.machine.stage === 'complete', seen);
  must({ type: 'release-latch' });
  must({ type: 'open-door' });
  pass(ritual, 4, undefined, seen);
  expect(ritual.onTray).not.toBeNull();
}

/** One of ours, made and taken. */
function ours(ritual: RitualState): void {
  roast(ritual, 'ours');
  build(ritual);
  freeze(ritual);
  takeSandwich(ritual);
}

describe('at a fire of your own', () => {
  it('is always yours, and how far along it is is what you are doing', () => {
    const ritual = camp('by-yourself');
    const been = new Set<string>();
    const agree: Seen = ({ stage, making, whose }) => {
      expect(whose).toBe('ours');
      expect(making).toBe(MAKING.includes(stage) ? stage : null);
      been.add(stage);
    };
    pass(ritual, 1, undefined, agree);
    for (let n = 0; n < 2; n += 1) {
      roast(ritual, 'ours', agree);
      build(ritual, agree);
      freeze(ritual, agree);
      takeSandwich(ritual);
      pass(ritual, 1, undefined, agree);
      for (let side = 0; !ritual.bite.finished; side += 1) bite(ritual, side % 8);
      pass(ritual, 1, undefined, agree);
    }
    expect([...been].sort()).toEqual(['after', 'assembling', 'at-fire', 'eating', 'machine', 'reveal', 'roasting']);
  });
});

describe('a friend’s', () => {
  it('goes by, from the bag to their hand, and we are on our own feet all through it', () => {
    const ritual = camp('looking-on');
    takeTorch(ritual.torch);
    switchTorch(ritual.torch, true);
    const how: (Making | null)[] = [];
    const looking: Seen = ({ stage, making, whose, sandwich, torch }) => {
      expect(stage).toBe('at-fire');
      expect(whose).toBe('theirs');
      expect(sandwich).toBeNull();
      expect(torch, 'our torch was put away for it').toMatchObject({ held: true, on: true });
      if (how[how.length - 1] !== making) how.push(making);
    };
    roast(ritual, 'theirs', looking);
    build(ritual, looking);
    freeze(ritual, looking);
    const made = ritual.onTray;
    expect(takeSandwich(ritual, false)).toBe(made);
    expect(how).toEqual(MAKING);
    expect(ritual).toMatchObject({ stage: 'at-fire', making: null, onTray: null, sandwich: null });
    // And then it is anybody's turn.
    expect(beginRoasting(ritual)).toBe(true);
    expect(ritual).toMatchObject({ stage: 'roasting', making: 'roasting', whose: 'ours' });
  });

  it('is made while we are still at ours, and is not swapped for it', () => {
    const ritual = camp('still-at-ours');
    ours(ritual);
    const { sandwich } = ritual;
    for (let side = 0; side < 3; side += 1) bite(ritual, side);
    const { bites, eaten } = ritual.bite;
    const stillOurs: Seen = () => {
      expect(ritual.stage).toBe('eating');
      expect(ritual.sandwich).toBe(sandwich);
      expect(ritual.bite).toMatchObject({ bites, eaten });
    };
    roast(ritual, 'theirs', stillOurs);
    build(ritual, stillOurs);
    freeze(ritual, stillOurs);
    // Ours is the one we have, whatever is on the tray.
    expect(ritual.onTray).not.toBe(sandwich);
    takeSandwich(ritual, false);
    stillOurs(ritual);
    for (let side = 0; !ritual.bite.finished; side += 1) bite(ritual, side % 8);
    expect(ritual.stage).toBe('after');
  });

  it('can be put on the ground by them, with ours still in our hand', () => {
    const ritual = camp('two-of-them');
    roast(ritual, 'theirs');
    build(ritual);
    freeze(ritual);
    const theirs = takeSandwich(ritual, false)!;
    ours(ritual);
    const { sandwich } = ritual;
    bite(ritual, 0);

    expect(leaveSandwich(ritual, 1.6, 1.2, theirs)).toBe(true);
    expect(ritual.offering?.sandwich).toBe(theirs);
    expect(ritual.sandwich).toBe(sandwich);
    expect(ritual.stage).toBe('eating');
    expect(ritual.bite.bites).toBe(1);
    // One at a time, whoever it is from.
    expect(leaveSandwich(ritual, 2, 2, theirs)).toBe(false);
  });
});

describe('one that changes hands', () => {
  it('takes one of them up from it, and puts the other down to it', () => {
    const ritual = camp('here-you-are');
    beginRoasting(ritual);
    pass(ritual, 2);
    const { marshmallow } = ritual;
    belongsTo(ritual, 'theirs');
    expect(ritual).toMatchObject({ stage: 'at-fire', making: 'roasting', whose: 'theirs' });
    pass(ritual, 2);
    belongsTo(ritual, 'ours');
    expect(ritual).toMatchObject({ stage: 'roasting', making: 'roasting', whose: 'ours' });
    // It is the same one, and it has been cooking all along.
    expect(ritual.marshmallow).toBe(marshmallow);
    expect(marshmallow.elapsed).toBeCloseTo(4, 1);
  });

  it('leaves whoever had one in their hand with that', () => {
    const ritual = camp('and-back');
    ours(ritual);
    const { sandwich } = ritual;
    beginRoasting(ritual, 'theirs');
    belongsTo(ritual, 'ours');
    expect(ritual.stage).toBe('roasting');
    belongsTo(ritual, 'theirs');
    expect(ritual.stage).toBe('eating');
    expect(ritual.sandwich).toBe(sandwich);
  });

  it('does not walk anybody in who is still on the trail', () => {
    const ritual = createRitual({ campsiteSeed: 'on-the-way', environmentId: 'pine_hollow' });
    beginRoasting(ritual, 'theirs');
    expect(ritual.stage).toBe('arriving');
    belongsTo(ritual, 'ours');
    expect(ritual.stage).toBe('arriving');
    // It is waiting for them when they get there.
    arrive(ritual);
    expect(ritual.stage).toBe('roasting');
  });

  it('is what somebody walks in to who has been here already tonight', () => {
    const come = (set: Partial<RitualState>): string => {
      const ritual = createRitual({ campsiteSeed: 'back-again', environmentId: 'pine_hollow' });
      const { sandwich } = made;
      Object.assign(ritual, { sandwich, ...set });
      arrive(ritual);
      return ritual.stage;
    };
    const made = camp('back-again');
    ours(made);
    expect(come({ sandwich: null })).toBe('at-fire');
    expect(come({})).toBe('eating');
    expect(come({ bite: { ...made.bite, finished: true } })).toBe('after');
    expect(come({ making: 'machine' })).toBe('machine');
    expect(come({ making: 'machine', whose: 'theirs' })).toBe('eating');
  });
});

describe('one that nobody is keeping', () => {
  it('smells of nothing, and is no more than a stick', () => {
    const ritual = camp('and-off-they-went');
    beginRoasting(ritual, 'theirs');
    for (const patch of ritual.marshmallow.patches) patch.brown = 0.5;
    expect(worldCues(ritual)['marshmallow-smell'], 'theirs smells as good as ours').toBeGreaterThan(0);
    belongsTo(ritual, 'nobodys');
    expect(worldCues(ritual)['marshmallow-smell']).toBe(0);
    expect(ritual.stage).toBe('at-fire');
  });

  it.each(['roasting', 'assembling', 'machine'] as const)('makes way for another, when it was left at %s', (where) => {
    const ritual = camp('makes-way');
    if (where === 'roasting') beginRoasting(ritual, 'theirs');
    else roast(ritual, 'theirs');
    if (where === 'machine') build(ritual);
    expect(ritual.making).toBe(where);
    belongsTo(ritual, 'nobodys');
    expect(isLeftInIt(ritual)).toBe(false);

    ours(ritual);
    expect(ritual.stage).toBe('eating');
    expect(ritual.sandwich).not.toBeNull();
  });

  it('is for whoever puts a hand to it, once it is in the machine', () => {
    const ritual = camp('for-whoever');
    roast(ritual, 'theirs');
    build(ritual);
    expect(operateMachine(ritual, { type: 'load' })).toBe(true);
    // Theirs, and not left at all: they have only turned round.
    expect(isLeftInIt(ritual)).toBe(false);
    belongsTo(ritual, 'nobodys');
    expect(isLeftInIt(ritual)).toBe(true);
    // There is no room in there for another.
    expect(beginRoasting(ritual)).toBe(false);
    expect(ritual).toMatchObject({ making: 'machine', whose: 'nobodys', stage: 'at-fire' });

    belongsTo(ritual, 'ours');
    expect(ritual.stage).toBe('machine');
    expect(isLeftInIt(ritual)).toBe(false);
    operateMachine(ritual, { type: 'close-door' });
    pass(ritual, 6, () => ritual.machine.stage === 'door-closed');
    for (const action of [{ type: 'engage-latch' }, { type: 'set-program', program: 'soft-set' }, { type: 'confirm' }, { type: 'pull-lever' }] as const) {
      expect(operateMachine(ritual, action), action.type).toBe(true);
    }
    pass(ritual, 90, () => ritual.machine.stage === 'complete');
    operateMachine(ritual, { type: 'release-latch' });
    operateMachine(ritual, { type: 'open-door' });
    pass(ritual, 4);
    expect(ritual.stage).toBe('reveal');
    // And on the tray it can be left as well.
    belongsTo(ritual, 'nobodys');
    expect(isLeftInIt(ritual)).toBe(true);
    expect(beginRoasting(ritual)).toBe(false);
    belongsTo(ritual, 'ours');
    expect(takeSandwich(ritual)).toBe(ritual.sandwich);
    expect(ritual.stage).toBe('eating');
  });
});

describe('one that falls in the ashes after daybreak', () => {
  it('is the last of them, and they get up', () => {
    const ritual = camp('last-one');
    beginRoasting(ritual);
    ritual.marshmallow.fallen = true;
    ritual.nightOver = true;
    expect(finishRoasting(ritual)).toBe(false);
    expect(ritual).toMatchObject({ stage: 'at-fire', making: null });
  });

  it('is followed by another for as long as it is dark, for the same person', () => {
    for (const whose of ['ours', 'theirs'] as const) {
      const ritual = camp('another-one');
      beginRoasting(ritual, whose);
      const { marshmallow } = ritual;
      marshmallow.fallen = true;
      expect(finishRoasting(ritual)).toBe(false);
      expect(ritual.marshmallow).not.toBe(marshmallow);
      expect(ritual).toMatchObject({ making: 'roasting', whose, stage: whose === 'ours' ? 'roasting' : 'at-fire' });
    }
  });
});
