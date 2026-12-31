/**
 * Whose s'more it is, with two or three people at one fire.
 *
 * There is one stick, one stump and one machine at a campsite, and everybody at
 * a shared fire has a copy of the whole of it. For four months what one of them
 * was doing was what all of them were doing: whoever watched a roast was put
 * down over the coals for it when the one roasting left, everybody had the
 * s'more in their hand when one of them took it off the tray, and once anybody
 * had eaten theirs nobody else could begin.
 *
 * Like `campfire-convergence.test.ts` this is the page's own `Campfire`, over a
 * real socket, at the real service. What is different is that time goes by here
 * the way it does on a page: sixty steps a second, with everybody saying where
 * they are ten times in each, which is what the world waits for.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bootstrap, fireside, settle, startRealtimeHarness, until, type RealtimeHarness } from '../../services/api/test/realtime-harness.js';
import { digest } from '../../services/api/test/realtime-replay.js';
import { Campfire, SM01_OBJECT_ID, TORCH_OBJECT_ID } from '../../apps/web/src/net/campfire.js';
import { MARSHMALLOW_OBJECT_ID } from '../../apps/web/src/net/authority.js';
import { SIM_DT, bite, isLeftInIt, type MachineAction, type RitualState } from '@somemore/sim';

let rig: RealtimeHarness;
let pages: Page[];
let camp: Awaited<ReturnType<typeof fireside>>;

/** One of the people at the fire, and what their page does all the time without being asked. */
class Page {
  readonly fire: Campfire;
  readonly account: string;
  /** What has been said to them in words. */
  readonly told: string[] = [];
  /** Everything they have been given to hear of the machine, as often as they were given it. */
  readonly heard: string[] = [];
  /** How many steps their world took at each step of the page. */
  readonly strides: number[] = [];
  /** Where their hand is, whatever is in it. */
  hand = { x: 0.3, y: 0.5, z: 0.7, turned: 0 };
  /** With the torch lit and in their hand. */
  torch = false;

  constructor(player: { token: string; accountId: string }, invite?: string) {
    this.account = player.accountId;
    this.fire = new Campfire({
      now,
      onHint: (line) => this.told.push(line),
      onSubtitle: (line) => this.told.push(line),
      transport: {
        url: rig.wsUrl,
        token: player.token,
        sessionId: camp.session.id,
        socketFactory: (url, protocols) => new WebSocket(url, protocols) as never,
        retryBaseMs: 20,
        maxRetries: 6,
        ...(invite === undefined ? {} : { join: { method: 'invite_link', token: invite } }),
      },
    });
    this.fire.connect();
    pages.push(this);
  }

  get ritual(): RitualState {
    return this.fire.timeline!.ritual;
  }

  get stage(): string {
    return this.ritual.stage;
  }

  /** A step of the page. */
  step(): void {
    const { ritual, hand, fire } = this;
    // The page puts its own hand there before it steps, whoever has the stick.
    Object.assign(ritual.roastInput.position, { x: hand.x, y: hand.y, z: hand.z });
    ritual.roastInput.rotation = hand.turned;
    let steps = 0;
    fire.step(ritual, SIM_DT, ({ machine }) => {
      steps += 1;
      this.heard.push(...machine.events);
    });
    this.strides.push(steps);
    // The others come down the trail, and go off up it.
    fire.roster.step(fire.tick, SIM_DT, () => 0);
  }

  says(): void {
    const activity = this.stage === 'roasting' || this.stage === 'assembling' || this.stage === 'machine' || this.stage === 'eating' ? this.stage : 'idle';
    this.fire.reportPresence({ position: { x: 2, y: 0, z: 1 }, facingY: 0, activity, posture: 'standing', micMuted: true });
    this.fire.carryTorch(this.torch ? { x: 2 + (this.strides.length % 7) / 7, y: 1, z: 1 } : null, 0);
  }

  /** The last thing anybody told them about the one being made. */
  get lastTold(): string | undefined {
    return this.told[this.told.length - 1];
  }
}

const now = (): number => rig.api.clock.now().getTime();
const nobody = (id: string) => pages.every(({ fire }) => fire.authority.holderOf(id) === null);

beforeEach(async () => {
  rig = await startRealtimeHarness();
  camp = await fireside(rig.api);
  pages = [];
});

afterEach(async () => {
  for (const { fire } of pages) fire.dispose();
  await rig.close();
});

/** Everybody goes on being at the fire, a tenth of a second at a time. */
async function pass(seconds: number, done?: () => boolean): Promise<void> {
  for (let i = 0; i < seconds * 10 && !done?.(); i += 1) {
    rig.api.clock.advance(100);
    const there = pages.filter(({ fire }) => fire.joined);
    const before = there.map(({ fire }) => fire.timeline!.safeTick);
    for (const page of there) page.says();
    // What they have said has come back to them, and with it word that nothing before it is still on its way.
    await until(() => there.every(({ fire }, k) => !fire.joined || fire.timeline!.safeTick >= before[k]! + 5));
    for (const page of pages) if (page.fire.timeline) for (let n = 0; n < 6; n += 1) page.step();
  }
}

/** Two friends who have walked in and are standing at the fire. */
async function gathered(): Promise<[Page, Page]> {
  const one = new Page(camp.host);
  const two = new Page(camp.guest);
  await until(() => one.fire.joined && two.fire.joined, 5_000);
  for (const { fire } of [one, two]) fire.arrive();
  await pass(1);
  return [one, two];
}

async function roast(who: Page, seconds = 5): Promise<void> {
  who.fire.beginRoast();
  await pass(0.5);
  who.hand = { x: 0.06, y: 0.36, z: -0.12, turned: 0 };
  for (let i = 0; i < seconds * 2; i += 1) {
    who.hand.turned += 0.5;
    await pass(0.5);
  }
}

async function build(who: Page, pieces = 4): Promise<void> {
  for (let i = 0; i < pieces; i += 1) {
    who.fire.holdComponent();
    await pass(0.4);
    who.fire.placeComponent();
    await pass(0.4);
  }
}

async function press(who: Page, ...actions: MachineAction[]): Promise<void> {
  for (const action of actions) {
    who.fire.machine(action);
    await pass(0.4);
  }
}

async function freeze(who: Page): Promise<void> {
  await pass(4);
  await press(who, { type: 'load' }, { type: 'close-door' });
  await pass(6, () => who.ritual.machine.stage === 'door-closed');
  await press(who, { type: 'engage-latch' }, { type: 'set-program', program: 'soft-set' }, { type: 'confirm' }, { type: 'pull-lever' });
}

async function open(who: Page): Promise<void> {
  await pass(60, () => who.ritual.machine.stage === 'complete');
  await press(who, { type: 'release-latch' }, { type: 'open-door' });
  await pass(5, () => who.ritual.onTray !== null);
}

/** The whole of it, up to when it is on the tray. */
async function make(who: Page): Promise<void> {
  await roast(who);
  who.fire.finishRoast();
  await pass(0.5);
  await build(who);
  await freeze(who);
  await open(who);
}

async function take(who: Page): Promise<void> {
  who.fire.takeSandwich();
  await pass(0.5);
}

/** Somebody who has never been here, with the link they were sent. */
async function joining(name: string): Promise<Page> {
  const late = new Page(await bootstrap(rig.api, name), (await camp.newInvite()).token);
  await until(() => late.fire.joined && late.fire.timeline !== null, 5_000);
  return late;
}

/** How long it takes anybody to come out of the trees and down to the fire. */
const WALK_IN_S = 12;

/** The socket goes, and is gone for this long. Whatever happens at the fire in the meantime, happens. */
async function drop({ fire }: Page, seconds: number, meanwhile?: () => Promise<void>): Promise<void> {
  const transport = fire.transport as unknown as { socket: WebSocket; connect(): void };
  const back = transport.connect.bind(transport);
  let waiting = 0;
  transport.connect = () => void (waiting += 1);
  transport.socket.close();
  await until(() => !fire.joined);
  await meanwhile?.();
  await pass(seconds);
  await until(() => waiting > 0);
  transport.connect = back;
  back();
  await until(() => fire.joined, 5_000);
}

describe('somebody making one, and a friend looking on', () => {
  it('has the one of them in the middle of it, and the other on their own feet', async () => {
    const [one, two] = await gathered();
    const doing: string[] = [];
    const look = (): void => void doing.push(`${one.stage} / ${two.stage}`);
    await roast(one);
    look();
    // The friend sees to the fire, which is not taking over.
    two.fire.tendFire({ type: 'rake' });
    await pass(0.5);
    look();
    one.fire.finishRoast();
    await pass(0.5);
    await build(one, 2);
    look();
    two.fire.tendFire({ type: 'rake' });
    await pass(0.5);
    look();
    await build(one, 2);
    // Set down, and not in the machine yet.
    look();
    await freeze(one);
    look();
    await open(one);
    look();
    expect(two.ritual.onTray, 'they can both see it').not.toBeNull();
    await take(one);
    look();
    expect(doing).toEqual([
      'roasting / at-fire',
      'roasting / at-fire',
      'assembling / at-fire',
      'assembling / at-fire',
      'machine / at-fire',
      'machine / at-fire',
      'reveal / at-fire',
      'eating / at-fire',
    ]);
    expect(one.ritual.sandwich).not.toBeNull();
    expect(two.ritual.sandwich, 'it came to both their hands').toBeNull();
    expect(two.ritual.onTray).toBeNull();
    expect(digest(two.ritual)).toEqual(digest(one.ritual));
    expect(two.fire.timeline!.lateInputs + one.fire.timeline!.lateInputs).toBe(0);
  }, 60_000);

  it('is each of theirs in turn, and the first can still be at theirs', async () => {
    const [one, two] = await gathered();
    await make(one);
    await take(one);
    const first = one.ritual.sandwich!;
    for (const side of [0, 1, 2]) bite(one.ritual, side);

    // Taken off the tray, nobody has the stick or the machine.
    await until(() => nobody(MARSHMALLOW_OBJECT_ID) && nobody(SM01_OBJECT_ID));
    await roast(two);
    expect([one.stage, two.stage]).toEqual(['eating', 'roasting']);
    two.fire.finishRoast();
    await pass(0.5);
    await build(two);
    await freeze(two);
    await open(two);
    await take(two);
    expect([one.stage, two.stage]).toEqual(['eating', 'eating']);
    expect(one.ritual.sandwich).toBe(first);
    expect(one.ritual.bite.bites, 'somebody else began on it').toBe(3);
    expect(two.ritual.sandwich!.id).not.toBe(first.id);
    expect(two.ritual.bite.bites).toBe(0);

    // One of them leaves theirs out for something, and it is theirs that is out there.
    two.fire.leaveOffering(2, 1);
    await pass(0.5);
    expect(two.ritual.sandwich).toBeNull();
    for (const { ritual } of [one, two]) expect(ritual.offering?.sandwich.id).toBe(two.ritual.offering!.sandwich.id);
    expect(one.ritual.offering!.sandwich.id).not.toBe(first.id);
    expect(one.ritual.sandwich).toBe(first);
    expect(one.stage).toBe('eating');
  }, 60_000);

  it('says who has it to anybody who wants one, and says when they have done', async () => {
    const [one, two] = await gathered();
    const name = two.fire.roster.nameOf(one.account);
    const asks = async (): Promise<string | undefined> => {
      two.told.length = 0;
      two.fire.beginRoast();
      await pass(0.3);
      expect(two.stage).toBe('at-fire');
      return two.lastTold;
    };
    await roast(one, 1);
    expect(await asks()).toBe(`${name} has the stick.`);
    one.fire.finishRoast();
    await pass(0.5);
    expect(await asks()).toBe(`${name} is still putting one together.`);
    await build(one);
    expect(await asks()).toBe(`${name} still has one in the machine.`);
    // And there is nothing for anybody else to do to that.
    two.told.length = 0;
    await press(two, { type: 'close-door' });
    expect(two.lastTold).toBe(`${name} is on the way over with one.`);
    await freeze(one);
    await press(two, { type: 'reset' });
    expect(two.lastTold).toBe(`That one is ${name}'s.`);
    await open(one);
    expect(two.fire.takeSandwich()).toBeNull();
    await pass(0.5);
    expect(two.lastTold).toBe(`That one is ${name}'s.`);
    expect(one.ritual.onTray).not.toBeNull();
    await take(one);
    expect(two.lastTold).toBe('The stick is free.');
    await roast(two, 1);
    expect(two.stage).toBe('roasting');
    // Nobody else had asked.
    expect(one.told).not.toContain('The stick is free.');
  }, 60_000);

  it('goes with the stick, when it is handed on', async () => {
    const [one, two] = await gathered();
    /** Whether each of them is offered the other to hand it to. */
    const offered = () => [one.fire.canHandTo(two.account), two.fire.canHandTo(one.account)];
    const says = (who: Page) => pages.map(({ fire }) => fire.roasts(who.account));
    expect(offered(), 'with nothing on it').toEqual([false, false]);
    await roast(one, 2);
    expect(offered(), 'to somebody still on the trail').toEqual([false, false]);
    await pass(WALK_IN_S);
    expect(offered()).toEqual([true, false]);
    expect([says(one), says(two)]).toEqual([[true, true], [false, false]]);
    one.fire.offer(MARSHMALLOW_OBJECT_ID, 'marshmallow', two.account);
    await pass(1);
    expect([one.stage, two.stage]).toEqual(['at-fire', 'roasting']);
    expect(offered()).toEqual([false, true]);
    expect([says(one), says(two)]).toEqual([[false, false], [true, true]]);
    two.fire.finishRoast();
    await pass(0.5);
    expect(offered(), 'off the fire').toEqual([false, false]);
    await build(two);
    expect([one.stage, two.stage]).toEqual(['at-fire', 'machine']);
    await freeze(two);
    await open(two);
    await take(two);
    await roast(one, 1);
    expect(offered(), 'to somebody with both hands full').toEqual([false, false]);
  }, 60_000);
});

describe('somebody who leaves in the middle of theirs', () => {
  const makes: [string, (who: Page) => Promise<void>][] = [
    ['over the coals', (who) => roast(who, 2)],
    [
      'at the stump',
      async (who) => {
        await roast(who, 2);
        who.fire.finishRoast();
        await pass(0.5);
        await build(who, 2);
      },
    ],
    [
      'with it in their hands',
      async (who) => {
        await roast(who, 2);
        who.fire.finishRoast();
        await pass(0.5);
        await build(who);
      },
    ],
  ];
  it.each(makes)('leaves nobody else %s', async (_where, begin) => {
    const [one, two] = await gathered();
    await begin(one);
    one.fire.depart('walk_off');
    await until(() => !one.fire.joined);
    pages = [two];
    await pass(0.5);
    // They used to be put down over the coals, with a stick in their hand that would not move and no way to get up.
    expect(two.stage).toBe('at-fire');
    // And they can begin one of their own.
    await roast(two, 2);
    expect(two.stage).toBe('roasting');
    expect(two.fire.authority.holderOf(MARSHMALLOW_OBJECT_ID)).toBe(two.account);
    two.fire.finishRoast();
    await pass(0.5);
    expect(two.ritual.assembly.components.filter(({ placed }) => placed), 'on top of what was left').toHaveLength(0);
    one.fire.dispose();
  }, 60_000);

  it.each(['by the button', 'by its own latch'])('leaves it in the machine for whoever puts a hand to it, %s', async (how) => {
    const [one, two] = await gathered();
    await roast(one);
    one.fire.finishRoast();
    await pass(0.5);
    await build(one);
    await freeze(one);
    one.fire.depart('immediate');
    await until(() => !one.fire.joined);
    one.fire.dispose();
    pages = [two];
    await pass(0.5);
    expect(two.stage).toBe('at-fire');
    two.fire.beginRoast();
    await pass(0.3);
    expect(two.lastTold).toBe('There is one in the machine that nobody came back for.');
    expect(two.stage).toBe('at-fire');
    expect(isLeftInIt(two.ritual)).toBe(true);
    if (how === 'by the button') {
      two.fire.takeOver();
      await pass(0.5);
      expect([two.stage, two.fire.maker]).toEqual(['machine', two.account]);
    }
    await open(two);
    expect(two.stage).toBe('reveal');
    await take(two);
    expect(two.stage).toBe('eating');
    expect(two.ritual.sandwich).not.toBeNull();
    await roast(two, 1);
    expect(two.ritual.machine.loaded).toBe(false);
    expect(two.stage).toBe('roasting');
  }, 60_000);
});

describe('somebody who comes later', () => {
  it('walks in when they have walked in, and finds a friend at theirs', async () => {
    const [one, two] = await gathered();
    await roast(one, 2);
    two.fire.tendFire({ type: 'rake' });
    await pass(0.5);
    const late = await joining('Late');
    await pass(0.5);
    // Seeing to the fire is one way of having arrived at it, and it was not them who did.
    expect(late.stage).toBe('arriving');
    late.fire.arrive();
    await pass(0.5);
    expect([one.stage, two.stage, late.stage]).toEqual(['roasting', 'at-fire', 'at-fire']);
    late.fire.beginRoast();
    expect(late.lastTold).toBe(`${late.fire.roster.nameOf(one.account)} has the stick.`);
    one.fire.finishRoast();
    await pass(0.5);
    expect([one.stage, two.stage, late.stage]).toEqual(['assembling', 'at-fire', 'at-fire']);
  }, 60_000);
});

describe('a connection that goes, and comes back', () => {
  it('leaves the stick in the hand it was in', async () => {
    const [one, two] = await gathered();
    await roast(one, 2);
    await drop(one, 0.4);
    await pass(3);
    expect([one.stage, two.stage]).toEqual(['roasting', 'at-fire']);
    for (const { fire } of pages) expect(fire.authority.holderOf(MARSHMALLOW_OBJECT_ID)).toBe(one.account);
    // It was in their hand and did not go where that went.
    one.hand = { x: 0.2, y: 0.6, z: 0.3, turned: 5 };
    await pass(1);
    expect(two.ritual.marshmallow.position.y).toBeCloseTo(0.6, 1);
    expect(digest(two.ritual)).toEqual(digest(one.ritual));
  }, 60_000);

  it('leaves half a s’more half a s’more', async () => {
    const [one, two] = await gathered();
    await make(one);
    await take(one);
    for (const side of [0, 1, 2, 3]) bite(one.ritual, side);
    const { depths } = one.ritual.bite;
    const { id } = one.ritual.sandwich!;
    // Long enough to have gone on without the others, so that the whole evening has to be put together again.
    await drop(one, 3);
    await pass(1);
    expect(one.stage).toBe('eating');
    expect(one.ritual.sandwich!.id).toBe(id);
    expect(one.ritual.bite.bites, 'and it came back whole').toBe(4);
    expect(one.ritual.bite.depths).toEqual(depths);
    expect(two.ritual.sandwich).toBeNull();
    expect(digest(two.ritual)).toEqual(digest(one.ritual));
  }, 60_000);

  it('takes a friend who has gone in the meantime off the fire', async () => {
    const [one, two] = await gathered();
    // With somebody else there to keep it going. A fire that everybody has left is over.
    const three = await joining('Keeper');
    await pass(WALK_IN_S);
    three.fire.arrive();
    await roast(one, 2);
    await drop(two, 1, async () => {
      one.fire.depart('immediate');
      await until(() => !one.fire.joined);
      one.fire.dispose();
      pages = [two, three];
    });
    await pass(0.5);
    expect(two.fire.roster.get(one.account)?.phase ?? 'gone', 'they went, and are still standing there').toBe('gone');
    expect(two.fire.roster.get(three.account)?.phase).toBe('here');
    await roast(two, 1);
    expect([two.stage, three.stage]).toEqual(['roasting', 'at-fire']);
  }, 60_000);

  it('leaves whoever is left with what is there', async () => {
    const [one, two] = await gathered();
    await make(one);
    const transport = two.fire.transport as unknown as { socket: WebSocket; connect(): void };
    transport.connect = () => undefined;
    transport.socket.close();
    await until(() => !two.fire.joined);
    await pass(2);
    // By themselves there is nobody else's for it to be.
    expect(isLeftInIt(two.ritual)).toBe(true);
    two.fire.takeOver();
    expect(two.stage).toBe('reveal');
    expect(two.fire.takeSandwich()).not.toBeNull();
    await pass(0.5);
    expect(two.stage).toBe('eating');
    expect(two.ritual.sandwich).not.toBeNull();
    two.fire.beginRoast();
    await pass(0.5);
    expect(two.stage).toBe('roasting');
    // And at the fire they have been cut off from, it is still on the tray.
    expect(one.stage).toBe('reveal');
    expect(one.ritual.onTray).not.toBeNull();
  }, 60_000);
});

describe('a hold on something', () => {
  it('does not run out under somebody who is still at it', async () => {
    const [one, two] = await gathered();
    one.fire.leaseSeconds = 125;
    await roast(one, 1);
    // Two and a quarter minutes over a slow fire, well back from it.
    one.hand = { x: 0.7, y: 0.6, z: 0.7, turned: 0 };
    await pass(135);
    expect([one.stage, two.stage]).toEqual(['roasting', 'at-fire']);
    expect(two.fire.authority.holderOf(MARSHMALLOW_OBJECT_ID)).toBe(one.account);
  }, 60_000);

  it('runs out in the end, when nobody is looking at the page it is on', async () => {
    const [one, two] = await gathered();
    one.fire.leaseSeconds = 40;
    one.fire.beginRoast();
    await settle(4);
    // Their page is behind another. It answers whatever it is sent, and has no frames.
    one.step = () => undefined;
    await pass(45, () => false);
    await rig.realtime.sweep();
    await pass(1);
    expect(two.fire.authority.holderOf(MARSHMALLOW_OBJECT_ID)).toBeNull();
    await roast(two, 1);
    expect(two.stage).toBe('roasting');
  }, 60_000);

  it('of a machine that somebody has only looked in is not for five minutes', async () => {
    const [one, two] = await gathered();
    await press(one, { type: 'open-door' });
    await pass(4);
    expect(one.ritual.machine.door).toBeGreaterThan(0.9);
    expect(nobody(SM01_OBJECT_ID)).toBe(true);
    await press(two, { type: 'close-door' });
    await pass(4);
    for (const { ritual } of pages) expect(ritual.machine.door).toBeLessThan(0.05);
    expect([one.stage, two.stage]).toEqual(['at-fire', 'at-fire']);
  }, 60_000);

  it('of a lit torch is no trouble to anybody', async () => {
    const [one, two] = await gathered();
    two.torch = true;
    await roast(one, 8);
    // It counted as pestering whoever was roasting, ten times a second, and after three of them they were shown out.
    expect(two.fire.joined, two.fire.statusDetail ?? '').toBe(true);
    expect(one.stage).toBe('roasting');
    expect(one.fire.authority.holderOf(TORCH_OBJECT_ID)).toBe(two.account);
    // Both of them have one. It is the second one that is seen once the first is out.
    one.torch = true;
    await pass(2);
    expect(two.fire.authority.holderOf(TORCH_OBJECT_ID)).toBe(two.account);
    two.torch = false;
    await pass(3);
    expect(two.fire.authority.holderOf(TORCH_OBJECT_ID)).toBe(one.account);
    one.torch = false;
    await pass(3);
    expect(nobody(TORCH_OBJECT_ID)).toBe(true);
  }, 60_000);
});

describe('what goes by in a step', () => {
  it('is there for each of them to hear, once', async () => {
    const [one, two] = await gathered();
    await make(one);
    await take(one);
    await pass(1);
    expect(one.heard).toEqual(two.heard);
    const times = (type: string): number => one.heard.filter((said) => said === type).length;
    // Each of these is said once in a run. They were heard three times over, or not at all.
    for (const said of ['door-seal', 'latch-clunk', 'switch-detent', 'beep-confirm', 'lever-throw', 'relay-1', 'compressor-start', 'compressor-stop', 'completion-tone', 'latch-release', 'door-open'])
      expect(times(said), said).toBe(1);
    expect(times('frost-crackle')).toBeGreaterThan(5);
  }, 60_000);

  it('is one step for each of the page’s, and not six at once', async () => {
    const [one, two] = await gathered();
    await pass(2);
    for (const { strides } of [one, two]) strides.length = 0;
    await roast(one, 5);
    for (const { strides } of [one, two]) {
      expect(Math.max(...strides)).toBeLessThanOrEqual(2);
      expect(strides.filter((steps) => steps === 1).length / strides.length).toBeGreaterThan(0.9);
    }
  }, 60_000);
});
