/**
 * Whose s'more it is, as one page at a shared fire has it.
 *
 * `test/integration/turns.test.ts` puts real pages at a real fire and asks what
 * each of them is in the middle of. This is what one of them has to get right
 * for that by itself, with no service there: who it was that did what, how fast
 * the world goes by, what is drawn over it and taken off again, and what the
 * screen says about it all.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { InputIntent, MachineControl, Participant, StampedInput } from '@somemore/protocol';
import {
  SIM_DT,
  arrive,
  createRitual,
  stepRitual,
  type RitualState,
  type SandwichRecord,
} from '@somemore/sim';
import { Roster } from '../src/net/roster.js';
import { SharedTimeline } from '../src/net/timeline.js';
import { Store } from '../src/state/store.js';
import { changesByItself, guidanceFor } from '../src/ui/Hud.js';

const US = 'acct_us';
const THEM = 'acct_them';
const OVER_THE_COALS = { position: { x: 0.06, y: 0.36, z: -0.12 }, blow: 0 };

/** A shared fire as our page has it, and whatever anybody does at it, on the tick it is done. */
class Fire {
  readonly timeline = new SharedTimeline({ seed: 7, environmentId: 'pine_hollow', isUs: (id) => id === US });
  /** Every step that was given to the page. */
  readonly seen: number[] = [];
  private seq = 0;

  constructor() {
    arrive(this.ritual);
  }

  get ritual(): RitualState {
    return this.timeline.ritual;
  }

  /** How it stands: what we are doing, how far along it is, and whose it is. */
  get stands(): string {
    const { stage, making, whose } = this.ritual;
    return `${stage}, ${making ?? 'none'} ${whose}`;
  }

  does(accountId: string, ...intents: InputIntent[]): this {
    for (const intent of intents) {
      const { appliedTick: tick } = this.timeline;
      this.timeline.enqueue({ tick, accountId, serverSeq: (this.seq += 1), clientSeq: this.seq, intent });
      this.goes(1);
    }
    return this;
  }

  /** So many steps go by, and all of them are taken. */
  goes(steps: number, until?: () => boolean): this {
    for (let i = 0; i < steps && !until?.(); i += 1) {
      this.timeline.observe(this.timeline.appliedTick + 1);
      this.timeline.pump(1, false, ({ tick }) => this.seen.push(tick));
    }
    return this;
  }

  roasts(who: string): this {
    this.does(who, { kind: 'begin_roast', objectId: 'stick' }, { kind: 'move_marshmallow', objectId: 'stick', ...OVER_THE_COALS, rotation: 0 });
    return this.goes(60);
  }

  builds(who: string): this {
    this.does(who, { kind: 'finish_roast', objectId: 'stick' });
    for (let i = 0; i < 4; i += 1) this.does(who, { kind: 'hold_component', component: null }, { kind: 'place_component' });
    return this.goes(600, () => this.ritual.machine.door > 0.95);
  }

  works(who: string, ...controls: MachineControl[]): this {
    return this.does(
      who,
      ...controls.map((control): InputIntent => ({ kind: 'machine_control', objectId: 'sm01', control, ...(control === 'set_program' ? { program: 'soft-set' } : {}) })),
    );
  }

  freezes(who: string): this {
    this.works(who, 'load', 'close_door');
    this.goes(600, () => this.ritual.machine.stage === 'door-closed');
    this.works(who, 'engage_latch', 'set_program', 'confirm', 'pull_lever');
    this.goes(6000, () => this.ritual.machine.stage === 'complete');
    this.works(who, 'release_latch', 'open_door');
    return this.goes(600, () => this.ritual.onTray !== null);
  }

  /** The whole of one, and it in their hand. */
  makes(who: string): this {
    return this.roasts(who).builds(who).freezes(who).works(who, 'take_sandwich');
  }
}

describe('who it is that is making one', () => {
  it('is whoever has the stick, and then whoever is at the machine with it', () => {
    const fire = new Fire();
    expect(fire.ritual.making).toBeNull();
    expect(fire.roasts(THEM).stands).toBe('at-fire, roasting theirs');
    // Handed over. The first thing done with it is a hand on it.
    expect(fire.does(US, { kind: 'move_marshmallow', objectId: 'stick', ...OVER_THE_COALS, rotation: 1 }).stands).toBe('roasting, roasting ours');
    expect(fire.builds(US).stands).toBe('machine, machine ours');
    // And gone home from. Whoever puts a hand to it has it.
    expect(fire.works(THEM, 'load').stands).toBe('at-fire, machine theirs');
    expect(fire.timeline.maker).toBe(THEM);
  });

  it('is not somebody who has raked the fire, or picked a cracker up, or looked in the door', () => {
    const fire = new Fire().roasts(US);
    fire.does(THEM, { kind: 'tend_fire', action: { action: 'rake' } }, { kind: 'blow_out', objectId: 'stick' });
    // They had the stick to blow it out with. We have it back.
    fire.does(US, { kind: 'finish_roast', objectId: 'stick' });
    expect(fire.stands).toBe('assembling, assembling ours');
    fire.does(THEM, { kind: 'tend_fire', action: { action: 'rake' } }, { kind: 'hold_component', component: null }, { kind: 'gesture', gesture: 'wave', targetAccountId: null });
    expect(fire.stands).toBe('assembling, assembling ours');
    for (let i = 0; i < 4; i += 1) fire.does(US, { kind: 'hold_component', component: null }, { kind: 'place_component' });
    fire.goes(400);
    fire.works(THEM, 'close_door').goes(10).works(THEM, 'open_door');
    expect(fire.stands).toBe('machine, machine ours');
  });

  it('is nobody, once it is in somebody’s hand', () => {
    const fire = new Fire().makes(THEM);
    expect(fire.stands).toBe('at-fire, none nobodys');
    expect(fire.timeline.maker).toBeNull();
    expect(fire.ritual.sandwich).toBeNull();
    expect(fire.roasts(US).stands).toBe('roasting, roasting ours');
  });

  it('is asked of whoever knows who is still here', () => {
    let here = true;
    const timeline = new SharedTimeline({ seed: 7, environmentId: 'pine_hollow', isUs: () => false, whose: (maker) => (maker !== null && here ? 'theirs' : 'nobodys') });
    arrive(timeline.ritual);
    timeline.enqueue({ tick: 0, accountId: THEM, serverSeq: 1, clientSeq: 1, intent: { kind: 'begin_roast', objectId: 'stick' } });
    timeline.observe(3);
    timeline.pump();
    expect(timeline.ritual.whose).toBe('theirs');
    here = false;
    timeline.settle();
    expect(timeline.ritual).toMatchObject({ making: 'roasting', whose: 'nobodys', stage: 'at-fire' });
  });
});

describe('what each of them has in their hand', () => {
  it('is what they took, and is what they put down', () => {
    const fire = new Fire().makes(THEM);
    fire.makes(US);
    const mine = fire.ritual.sandwich!;
    expect(fire.stands).toBe('eating, none nobodys');
    fire.does(THEM, { kind: 'leave_offering', position: { x: 1.8, y: 0, z: 1.1 } });
    const { offering } = fire.ritual;
    expect(offering?.sandwich.id).not.toBe(mine.id);
    expect(fire.ritual.sandwich).toBe(mine);
    expect(fire.ritual.stage).toBe('eating');

    // They have not another, and saying so again puts nothing down.
    fire.ritual.offering = null;
    fire.does(THEM, { kind: 'leave_offering', position: { x: 1.8, y: 0, z: 1.1 } });
    expect(fire.ritual.offering).toBeNull();
    fire.does(US, { kind: 'leave_offering', position: { x: 1.2, y: 0, z: 1.9 } });
    expect(fire.ritual.offering!.sandwich).toBe(mine);
    expect(fire.ritual.stage).toBe('after');
  });
});

describe('how the world goes by', () => {
  /** A world this many steps behind, with these still to come. */
  const far = (backlog: number, ...queued: [who: string, tick: number, intent: InputIntent][]): SharedTimeline => {
    const timeline = new SharedTimeline({ seed: 7, environmentId: 'pine_hollow', isUs: (id) => id === US });
    timeline.enqueue(...queued.map(([accountId, tick, intent], n): StampedInput => ({ accountId, tick, intent, serverSeq: n + 1, clientSeq: n + 1 })));
    timeline.observe(backlog);
    return timeline;
  };
  const press: InputIntent = { kind: 'place_component' };

  it('is a step for a step, until it is further behind than a message is late', () => {
    expect([1, 6, 9].map((n) => far(n).pace)).toEqual([1, 1, 1]);
    expect(far(10).pace).toBe(2);
    expect(far(90).pace).toBe(10);
    expect(far(0).pace, 'with nothing to step to').toBe(1);
  });

  it('goes straight on to what we have pressed, and to nothing else', () => {
    expect(far(9, [US, 5, press]).pace).toBe(6);
    expect(far(9, [THEM, 5, press]).pace).toBe(1);
    // It is not safe to be there yet.
    expect(far(4, [US, 5, press]).pace).toBe(1);
    // A hand that is moving says so all the time, and is drawn where it is.
    expect(far(9, [US, 5, { kind: 'move_component', offset: { x: 0, y: 0, z: 0 }, rotation: 0 }]).pace).toBe(1);
  });

  it('is given to the page a step at a time, each of them once', () => {
    const { timeline, seen } = new Fire();
    timeline.observe(40);
    timeline.pump(25, false, ({ tick }) => seen.push(tick));
    timeline.pump(25, false, ({ tick }) => seen.push(tick));
    timeline.stepAlone(SIM_DT, ({ tick }) => seen.push(tick));
    expect(seen).toEqual(Array.from({ length: 41 }, (_, i) => i + 1));
  });

  it('knows what of ours is still to come', () => {
    const timeline = far(3, [US, 5, press], [THEM, 6, { kind: 'begin_roast', objectId: 'stick' }]);
    expect(timeline.awaits(({ kind }) => kind === 'place_component')).toBe(true);
    expect(timeline.awaits(({ kind }) => kind === 'begin_roast'), 'that one is theirs').toBe(false);
    timeline.observe(8);
    timeline.pump();
    expect(timeline.awaits(() => true)).toBe(false);
  });
});

describe('a hand that is drawn before the world has it', () => {
  it('leaves the world as it would have been', () => {
    const [drawn, plain] = [new Fire(), new Fire()];
    for (const fire of [drawn, plain]) {
      fire.roasts(US);
      for (let i = 0; i < 200; i += 1) {
        // Where it really is, which is some way on from the last that was said of it.
        // And there can be two pictures to a step.
        for (let k = 0; fire === drawn && k < 2; k += 1) fire.timeline.predict({ marshmallow: { position: { x: 0.1, y: 0.5, z: 0.4 }, rotation: i / 3 + k } });
        if (i % 20 === 0) fire.does(US, { kind: 'move_marshmallow', objectId: 'stick', ...OVER_THE_COALS, rotation: i / 40 });
        else fire.goes(1);
      }
    }
    // It was turned eleven times as often, by whoever had it, as by anybody who was watching.
    const { marshmallow } = drawn.ritual;
    expect(marshmallow.rotationTravel).toBe(plain.ritual.marshmallow.rotationTravel);
    expect(marshmallow).toEqual(plain.ritual.marshmallow);
  });

  it('is where they have it, on the picture', () => {
    const fire = new Fire().roasts(US);
    fire.timeline.predict({ marshmallow: { position: { x: 0.1, y: 0.5, z: 0.4 }, rotation: 2 } });
    fire.timeline.predict({ marshmallow: { position: { x: 0.2, y: 0.6, z: 0.5 }, rotation: 3 } });
    expect(fire.ritual.marshmallow).toMatchObject({ position: { x: 0.2, y: 0.6, z: 0.5 }, rotation: 3 });
    fire.does(US, { kind: 'finish_roast', objectId: 'stick' }, { kind: 'hold_component', component: null });
    const was = { ...fire.ritual.assembly.heldOffset };
    fire.timeline.predict({ component: { offset: { x: 0.03, y: 0.02, z: -0.05 }, rotation: 0.4 } });
    expect(fire.ritual.assembly).toMatchObject({ heldOffset: { x: 0.03, y: 0.02, z: -0.05 }, heldRotation: 0.4 });
    fire.does(US, { kind: 'place_component' });
    const [placed] = fire.ritual.assembly.components;
    expect(placed!.offset.x).toBeCloseTo(was.x, 1);
    expect(Math.hypot(placed!.offset.x - 0.03, placed!.offset.z + 0.05), 'it was put down where it had been drawn').toBeGreaterThan(0.02);
  });
});

describe('a world that has to be put together again', () => {
  const snapshot = { seed: 7, environmentId: 'pine_hollow', inputs: [], tick: 100, truncated: false };

  it('says so, and starts with nobody’s hands on anything', () => {
    const fire = new Fire().makes(THEM).roasts(THEM);
    const { ritual } = fire;
    // Only what was missed: it is the same world.
    expect(fire.timeline.reset({ ...snapshot, fromTick: fire.timeline.appliedTick })).toBe(false);
    expect(fire.ritual).toBe(ritual);
    expect(fire.timeline.maker).toBe(THEM);
    expect(fire.timeline.reset({ ...snapshot, fromTick: 0 })).toBe(true);
    expect(fire.ritual).not.toBe(ritual);
    expect(fire.timeline.maker).toBeNull();
    // What they had taken is not in a hand in this one.
    fire.does(THEM, { kind: 'leave_offering', position: { x: 1.8, y: 0, z: 1.1 } });
    expect(fire.ritual.offering).toBeNull();
  });

  it('has nobody in it who went while we were away', () => {
    const roster = new Roster(() => US);
    const participant = (accountId: string): Participant => ({
      accountId,
      role: 'guest',
      presence: {
        accountId, sessionId: 'ses_1', connection: 'connected', joinedAt: '2026-08-29T12:00:00.000Z', lastHeartbeatAt: '2026-08-29T12:00:00.000Z',
        role: 'guest', position: { x: 1, y: 0, z: 1 }, facingY: 0, activity: 'idle', posture: 'standing', micMuted: true,
      },
      joinedAtTick: 0,
      arrival: null,
      settled: true,
    });
    roster.seed([participant(US), participant(THEM), participant('acct_other')], 0);
    roster.seed([participant(US), participant('acct_other')], 500);
    expect(roster.get(THEM)?.phase ?? 'gone').toBe('gone');
    expect(roster.get('acct_other')?.phase).toBe('here');
  });
});

/** The bit of a browser that the store wants. */
class Kept {
  private readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

describe('the page in the Passport', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = new Kept();
  });

  it('is one for each of them, however often it is put there', () => {
    const { ritual } = new Fire().makes(US);
    const smore = ritual.sandwich!;
    const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'kept' });
    const first = store.saveSandwich(smore);
    expect(store.saveSandwich(smore)).toBe(first);
    // The same one, out of a world that was put together again.
    expect(store.saveSandwich(structuredClone(smore) as SandwichRecord)).toBe(first);
    expect(store.state.passport.entries).toHaveLength(1);
    // The first of another evening at the same fire has the same name.
    store.saveSandwich({ ...smore, createdAt: smore.createdAt + 86_400_000 });
    expect(store.state.passport.entries).toHaveLength(2);
    expect(store.state.passport.sandwichCount).toBe(2);
  });
});

describe('what the screen says of it', () => {
  const camp = (): RitualState => {
    const ritual = createRitual({ campsiteSeed: 'says', environmentId: 'pine_hollow' });
    arrive(ritual);
    return ritual;
  };
  const line = (ritual: RitualState, stickHolder: string | null = null, controls: 'pointer' | 'keyboard' = 'pointer'): string => guidanceFor(ritual, ritual.stage, controls, 0, stickHolder);

  it('is who has the stick, to somebody with nothing else to do', () => {
    const ritual = camp();
    const usually = line(ritual);
    expect(line(ritual, 'Low Kettle')).toBe('Low Kettle has the stick.');
    // Not over what is in their own hands.
    ritual.torch.held = true;
    expect(line(ritual, 'Low Kettle', 'keyboard')).toMatch(/twist the head/);
    // A finger has nothing to be told about a torch: that goes where it goes.
    expect(line(ritual, 'Low Kettle')).toBe('Low Kettle has the stick.');
    ritual.skipping.held = { massG: 60 } as never;
    expect(line(ritual, 'Low Kettle')).toBe(line(ritual));
    expect(line(ritual)).not.toBe(usually);
  });

  it('does not offer another where there is not one to be had', () => {
    const ritual = camp();
    ritual.stage = 'after';
    const says = (set: Partial<RitualState>, holder: string | null = null): string => line({ ...ritual, ...set }, holder);
    expect(says({})).toBe('Sit a while, or make another.');
    expect(says({ nightOver: true })).toBe('Sit a while.');
    expect(says({ making: 'roasting', whose: 'theirs' }, 'Low Kettle')).toBe('Low Kettle has the stick.');
    expect(says({ making: 'assembling', whose: 'theirs' })).toBe('Sit a while.');
    // Somebody went home from this one, and it is no reason not to begin.
    expect(says({ making: 'assembling', whose: 'nobodys' })).toBe('Sit a while, or make another.');
  });
});

describe('when the page is drawn again', () => {
  const now = ({ ritual }: Pick<Fire, 'ritual'>): string => changesByItself(ritual, false, { power: 0.7, tilt: 0.4, spin: 0.6 });

  it('is whenever a friend has got a bit further with theirs', () => {
    const fire = new Fire();
    let last = now(fire);
    /** What they do is on the page at once, and is on it for good. */
    const drawn = (what: string, does: () => unknown): void => {
      does();
      expect(now(fire), what).not.toBe(last);
      last = now(fire);
    };
    drawn('the stick', () => fire.does(THEM, { kind: 'begin_roast', objectId: 'stick' }));
    drawn('off the fire', () => fire.does(THEM, { kind: 'finish_roast', objectId: 'stick' }));
    for (let i = 0; i < 4; i += 1) {
      drawn(`piece ${i}, in the hand`, () => fire.does(THEM, { kind: 'hold_component', component: null }));
      drawn(`piece ${i}, down`, () => fire.does(THEM, { kind: 'place_component' }));
    }
    fire.goes(600, () => fire.ritual.machine.door > 0.95);
    drawn('in the machine', () => fire.works(THEM, 'load'));
    last = now(fire.works(THEM, 'close_door').goes(600, () => fire.ritual.machine.stage === 'door-closed'));
    drawn('latched', () => fire.works(THEM, 'engage_latch'));
    last = now(fire.works(THEM, 'set_program'));
    drawn('confirmed', () => fire.works(THEM, 'confirm'));
    drawn('and thought better of', () => fire.works(THEM, 'set_program'));
    drawn('and confirmed', () => fire.works(THEM, 'confirm'));
    drawn('running', () => fire.works(THEM, 'pull_lever'));
    fire.goes(6000, () => fire.ritual.machine.stage === 'complete');
    last = now(fire.works(THEM, 'release_latch', 'open_door'));
    drawn('on the tray', () => fire.goes(600, () => fire.ritual.onTray !== null));
    drawn('taken', () => fire.works(THEM, 'take_sandwich'));
    // Which nothing else on our page had to do with, and it was not there to be seen.
    drawn('on the ground', () => fire.does(THEM, { kind: 'leave_offering', position: { x: 1.8, y: 0, z: 1.1 } }));
    drawn('gone from there', () => (fire.ritual.offering = null));
  });

  it('is not for every step that goes by', () => {
    const ritual = createRitual({ campsiteSeed: 'quiet', environmentId: 'pine_hollow' });
    arrive(ritual);
    const said = new Set<string>();
    for (let i = 0; i < 600; i += 1) {
      stepRitual(ritual, SIM_DT);
      said.add(now({ ritual }));
    }
    expect(said.size).toBeLessThan(4);
  });
});
