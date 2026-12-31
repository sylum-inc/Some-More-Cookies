/**
 * Where the other people at a fire are, how they get there, and the names over
 * their heads. How they hold themselves once they are is in `people.test.ts`.
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ArrivalPathSchema, DeparturePathSchema, departurePathFrom, type Posture, type Presence } from '@somemore/protocol';
import { CLIMB_S, TUB, angleDelta, arrive, bankDistance, beginRoasting, belongsTo, climbIn, createPlayer, createRitual, footing, intoFrame, inTheTub, vec3, type PlayerState, type RitualState } from '@somemore/sim';
import { campName, Roster, walkTowards, type RemotePlayer } from '../src/net/roster.js';
import { CELL_HEIGHT, measureText } from '../src/render/bitmapFont.js';
import { trunkOf } from '../src/render/floraSpecies.js';
import { DEFAULT_RENDER_SETTINGS } from '../src/render/ps1.js';
import { Camper, type Around } from '../src/scene/camper.js';
import { activityOf, downTheTrail, lookedAt, postureOf, roomAtTheFire, underThem, whereabouts, type Whereabouts } from '../src/scene/company.js';
import { LAYOUT } from '../src/scene/layout.js';
import { CHAIR, HALT } from '../src/scene/line.js';
import { Nameplate, clearOf, keptIn, paintName, type Patch } from '../src/scene/nameplate.js';
import { overTheSide, seatInTub, tubId } from '../src/scene/soak.js';
import { EVERY_CAMP, camp } from './camp.js';

const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const LOG = { x: LAYOUT.logSeat[0], z: LAYOUT.logSeat[2] };
/** Out of everybody's way. */
const YOU = createPlayer(vec3(6, 0, 5));
/** With a marshmallow over the coals, where a stick would have it. */
const OVER_THE_FIRE: RitualState = (() => {
  const { ritual } = camp('pine_hollow', 'hollow');
  return { ...ritual, marshmallow: { ...ritual.marshmallow, position: vec3(0.06, 0.42, -0.15) } };
})();

let people = 0;
type Says = { x: number; z: number; facingY?: number; posture?: Posture; activity?: Presence['activity'] };
/** Somebody who is at the fire already, and says this of themselves. */
function somebody({ x, z, ...says }: Says, roster = new Roster(() => 'acct_me')): RemotePlayer {
  const accountId = `acct_somebody_${people++}`;
  const presence: Presence = {
    accountId, sessionId: 'ses_1', connection: 'connected', joinedAt: '2026-08-29T12:00:00.000Z', lastHeartbeatAt: '2026-08-29T12:00:00.000Z',
    role: 'guest', position: { x, y: 0, z }, facingY: 0, activity: 'idle', micMuted: true, ...says,
  };
  roster.seed([{ accountId, role: 'guest', presence, joinedAtTick: 0, arrival: null, settled: true }], 0);
  return roster.get(accountId)!;
}

const placed = (says: readonly Says[], [id, seed]: readonly [string, string] = ['pine_hollow', 'hollow'], you: PlayerState = YOU, stick: string | null = null): Whereabouts[] => {
  const { ritual, world } = camp(id, seed);
  return [...whereabouts(says.map((one) => somebody(one)), ritual, you, world, stick).values()];
};

describe('the way in', () => {
  const path = downTheTrail();

  it('is one that the service will take, at a walk, with a light, out of the dark to the fire', () => {
    expect(ArrivalPathSchema.parse(path)).toEqual(path);
    const { waypoints, durationMs, flashlight } = path;
    expect(Math.hypot(waypoints[0]!.x, waypoints[0]!.z)).toBeGreaterThan(15);
    expect(Math.hypot(waypoints.at(-1)!.x, waypoints.at(-1)!.z)).toBeLessThan(3.2);
    const long = waypoints.slice(1).reduce((sum, at, i) => sum + flat(at, waypoints[i]!), 0);
    expect(long / (durationMs / 1000)).toBeGreaterThan(1.3);
    expect(long / (durationMs / 1000)).toBeLessThan(1.8);
    expect(flashlight).toBe(true);
    // And the way back is the same one, not at a run.
    const back = departurePathFrom(path);
    expect(DeparturePathSchema.parse(back)).toEqual(back);
    expect(long / (back.durationMs / 1000)).toBeLessThan(2.4);
  });

  it.each(EVERY_CAMP)('goes through no tree and over no water at %s, %s', (id, seed) => {
    const { world, wood } = camp(id, seed);
    const { waypoints } = path;
    for (let i = 1; i < waypoints.length; i++) {
      for (let t = 0; t <= 1; t += 0.1) {
        const at = { x: waypoints[i - 1]!.x + (waypoints[i]!.x - waypoints[i - 1]!.x) * t, z: waypoints[i - 1]!.z + (waypoints[i]!.z - waypoints[i - 1]!.z) * t };
        for (const tree of wood?.trees ?? []) expect(flat(at, tree), 'a tree').toBeGreaterThan(trunkOf(tree) + 0.3);
        for (const thing of world.obstacles) if (!thing.soft) expect(flat(at, thing), thing.id).toBeGreaterThan(thing.radius + 0.1);
        if (world.basin) expect(bankDistance(world.basin, at.x, at.z), 'the water').toBeGreaterThan(0.5);
      }
    }
  });

  it.each(EVERY_CAMP)('comes to where there is room for each of four of them at %s, %s', (id, seed) => {
    const { world } = camp(id, seed);
    const here: { x: number; z: number }[] = [];
    for (let n = 0; n < 4; n++) {
      const place = roomAtTheFire(world, here);
      expect(Math.hypot(place.x, place.z)).toBeCloseTo(2.4, 1);
      for (const thing of world.obstacles) expect(flat(place, thing), thing.id).toBeGreaterThan(thing.radius + 0.2);
      if (world.basin) expect(bankDistance(world.basin, place.x, place.z)).toBeGreaterThan(0.3);
      for (const other of here) expect(flat(place, other)).toBeGreaterThan(0.9);
      here.push(place);
    }
  });
});

describe('where each of them is', () => {
  /** How far along the log, and how far in front of it. */
  const onIt = ({ x, z }: { x: number; z: number }): [along: number, ahead: number] => [(x - LOG.x) * 0.517 + (z - LOG.z) * 0.856, (x - LOG.x) * 0.856 - (z - LOG.z) * 0.517];

  it('has three on the log, in three places and none of them on the radio or the torch', () => {
    const middle = { x: LOG.x, z: LOG.z, posture: 'seated' } as const;
    const three = placed([middle, middle, middle]);
    const radio = { x: LAYOUT.radio[0], z: LAYOUT.radio[2] };
    const torch = { x: LAYOUT.torch[0], z: LAYOUT.torch[2] };
    three.forEach((one, i) => {
      const [along, ahead] = onIt(one);
      expect(Math.abs(ahead)).toBeLessThan(0.02);
      expect(Math.abs(along)).toBeLessThan(0.85);
      expect(one.seat).toBeCloseTo(0.365, 2);
      for (const thing of [radio, torch]) expect(flat(one, thing), 'room for them').toBeGreaterThan(0.27);
      for (const other of three.slice(i + 1)) expect(flat(one, other)).toBeGreaterThan(0.7);
      // All of them to the fire, near enough.
      expect(Math.abs(angleDelta(one.facing!, Math.atan2(-one.z, -one.x)))).toBeLessThan(0.6);
    });
  });

  it('leaves you the place on the log that you are sitting in', () => {
    const you = { ...createPlayer(vec3(LOG.x, 0, LOG.z)), seated: true };
    for (const one of placed([{ ...LOG, posture: 'seated' }, { ...LOG, posture: 'seated' }], undefined, you)) expect(flat(one, you.position)).toBeGreaterThan(0.6);
  });

  it('sits somebody down who is in the middle of a log and does not say how they are holding themselves', () => {
    expect(placed([LOG])[0]).toMatchObject({ posture: 'seated' });
    expect(placed([{ x: 1.8, z: 1.4 }])[0]).toMatchObject({ posture: 'standing', x: 1.8, z: 1.4, facing: null });
  });

  it('leans whoever is lying back there against it, with their feet to the fire and not in it', () => {
    const [one] = placed([{ ...LOG, posture: 'lying' }]);
    const [, ahead] = onIt(one!);
    expect(ahead).toBeGreaterThan(0.35);
    expect(ahead).toBeLessThan(0.5);
    expect(one!.posture).toBe('lying');
    // Their knees are up, so this is as far as they reach, and there are stones round the fire.
    const feet = { x: one!.x + Math.cos(one!.facing!) * 0.72, z: one!.z + Math.sin(one!.facing!) * 0.72 };
    expect(Math.hypot(feet.x, feet.z)).toBeGreaterThan(0.6);
    expect(Math.hypot(feet.x, feet.z)).toBeLessThan(Math.hypot(one!.x, one!.z));
  });

  it.each(EVERY_CAMP)('lies nobody down across anything at %s, %s', (id, seed) => {
    const { world } = camp(id, seed);
    for (let n = 0; n < 16; n++) {
      const bearing = (n / 16) * Math.PI * 2;
      const from = roomAtTheFire(world, [], bearing);
      const [one] = placed([{ ...from, posture: 'lying' }], [id, seed]);
      if (one!.seat > 0.3) continue;
      for (const along of [-0.76, -0.35, 0.4, 0.88]) {
        const at = { x: one!.x + Math.cos(one!.facing!) * along, z: one!.z + Math.sin(one!.facing!) * along };
        for (const thing of world.obstacles) expect(flat(at, thing), `${thing.id}, from ${from.x.toFixed(2)}, ${from.z.toFixed(2)}`).toBeGreaterThan(thing.radius + 0.1);
        if (world.basin) expect(bankDistance(world.basin, at.x, at.z)).toBeGreaterThan(0.2);
      }
    }
  });

  it('has somebody up at the machine who is at the machine, facing it, with a hand on it', () => {
    const machine = { x: LAYOUT.machine[0], z: LAYOUT.machine[2] };
    const [one] = placed([{ x: -1.4, z: 2.9, activity: 'machine' }]);
    expect(flat(one!, machine)).toBeGreaterThan(0.75);
    expect(flat(one!, machine)).toBeLessThan(1.15);
    expect(Math.abs(angleDelta(one!.facing!, Math.atan2(machine.z - one!.z, machine.x - one!.x)))).toBeLessThan(0.01);
    expect(flat(one!, one!.busyWith!)).toBeLessThan(0.75);
  });

  it('has the stick in the hand of whoever has it, and of nobody else', () => {
    const { world } = camp('pine_hollow', 'hollow');
    const ritual = OVER_THE_FIRE;
    const near = { x: 0.9, z: -0.9, activity: 'roasting' } as const;
    const [a, b] = [somebody(near), somebody({ ...near, x: -0.9 })];
    const who = (stick: string | null): boolean[] => [...whereabouts([a, b], ritual, YOU, world, stick).values()].map(({ busyWith }) => busyWith === ritual.marshmallow.position);
    expect(who(a.accountId)).toEqual([true, false]);
    expect(who(b.accountId)).toEqual([false, true]);
    // Nobody can hold it from ten metres away, whatever they say they are doing.
    expect(placed([{ x: 8, z: 6, activity: 'roasting' }])[0]!.busyWith).toBeNull();
  });

  it('puts nobody into anybody else, or into you', () => {
    const at = { x: 1.6, z: 1.3 };
    const you = createPlayer(vec3(at.x, 0, at.z));
    for (const posture of ['standing', 'crouching', 'seated'] as const) {
      const all = [you.position, ...placed([{ ...at, posture }, { ...at, posture }, { ...at, posture }], undefined, you)];
      all.forEach((one, i) => all.slice(i + 1).forEach((other) => expect(flat(one, other), posture).toBeGreaterThan(0.6)));
      // And no further off than they have to be.
      for (const one of all) expect(flat(one, at)).toBeLessThan(1.1);
    }
  });

  const TUB_CAMPS = EVERY_CAMP.filter(([id]) => id === 'ashfall_barrens');
  it.each(TUB_CAMPS)('sits them down in the tub at %s, %s, across from one another and all of them inside the boards', (id, seed) => {
    const { ritual } = camp(id, seed);
    const soak = ritual.soak!;
    const middle = inTheTub(soak, 0, 0);
    const says = { ...inTheTub(soak, TUB.seat.x, TUB.seat.z), posture: 'soaking' } as const;
    const three = placed([says, says, says], [id, seed]);
    const inside = three.map((one) => intoFrame(soak.rotation, one.x - middle.x, one.z - middle.z));
    for (const { x, z } of inside) {
      expect(Math.abs(x)).toBeLessThan(TUB.wideM / 2 - 0.2);
      expect(Math.abs(z)).toBeLessThan(TUB.deepM / 2 - 0.1);
    }
    expect(three.map(({ across }) => across)).toEqual([false, true, true]);
    expect(Math.abs(angleDelta(three[0]!.facing!, three[1]!.facing!))).toBeCloseTo(Math.PI);
    three.forEach((one, i) => three.slice(i + 1).forEach((other) => expect(flat(one, other)).toBeGreaterThan(0.8)));

    // With you in it, you have the back of it, as you do on your own screen, and they have the rest.
    const you = createPlayer(vec3(middle.x, 0, middle.z));
    climbIn(you, tubId(ritual)!, seatInTub(soak, 0));
    you.climb!.seconds = CLIMB_S;
    you.seated = true;
    expect(postureOf(ritual, you)).toBe('soaking');
    expect(placed([says, says], [id, seed], you).map(({ across }) => across)).toEqual([true, true]);
    // The only way in is over the side of it.
    const over = [1.4, 0.75, 0.575, 0.45, 0.2, -0.43].map((z) => overTheSide(soak, inTheTub(soak, 0, z).x, inTheTub(soak, 0, z).z));
    expect(over[0]).toBe(0);
    expect(over[2]).toBeCloseTo(TUB.highM, 2);
    expect(over[1]).toBeGreaterThan(0.2);
    expect(over[4]).toBe(0);
    expect(over[5]).toBe(0);
  });

  it('has nobody in a tub where there is none, and somebody on the kitchen chair where there is', () => {
    expect(placed([{ x: 2, z: 1, posture: 'soaking' }])[0]).toMatchObject({ posture: 'seated', across: false });
    for (const [id, seed] of EVERY_CAMP.filter(([at]) => at === HALT)) {
      const [one] = placed([{ x: CHAIR.x + 0.1, z: CHAIR.z, posture: 'lying' }], [id, seed]);
      expect(one).toMatchObject({ posture: 'seated', x: CHAIR.x, z: CHAIR.z });
      // Over what the chair is standing on, which is a bank of stones.
      const { world, ritual } = camp(id, seed);
      const under = underThem(world, ritual, one!.x, one!.z);
      expect(under - footing(world, one!.x, one!.z)).toBeGreaterThan(1);
      expect(one!.seat - under).toBeCloseTo(0.46);
      // And it is no step up to there from the end of the line.
      const [back, long] = [{ x: -CHAIR.x, z: -CHAIR.z }, Math.hypot(CHAIR.x, CHAIR.z)];
      for (let m = 0; m < 4; m += 0.1) {
        const [x, z] = [CHAIR.x + (back.x / long) * m, CHAIR.z + (back.z / long) * m];
        expect(underThem(world, ritual, x, z), `${m.toFixed(1)} m back from it`).toBeCloseTo(under, 1);
      }
    }
  });
});

describe('what we say about ourselves', () => {
  it('says what we are doing, and nothing about what is in somebody else’s hands', () => {
    const of = { roasting: 'roasting', assembling: 'assembling', machine: 'machine', reveal: 'machine', eating: 'eating', 'at-fire': 'idle' } as const;
    for (const [stage, activity] of Object.entries(of)) expect(activityOf({ stage: stage as 'roasting' })).toBe(activity);
    // One that a friend is making is as far along on our page as it is on theirs, and we are on our feet.
    const ritual = createRitual({ campsiteSeed: 'a shared fire', environmentId: 'pine_hollow' });
    arrive(ritual);
    belongsTo(ritual, 'theirs');
    expect(beginRoasting(ritual, 'theirs')).toBe(true);
    expect(ritual.making).toBe('roasting');
    expect(activityOf(ritual)).toBe('idle');
    belongsTo(ritual, 'ours');
    expect(activityOf(ritual)).toBe('roasting');
  });

  it('says how we are holding ourselves', () => {
    const { ritual } = camp('longlight_shore', 'camp-night');
    const up = createPlayer(vec3(2, 0, 1));
    const { stargazing } = ritual;
    const was = { posture: stargazing.posture, binoculars: stargazing.binoculars };
    expect(postureOf(ritual, up)).toBe('standing');
    expect(postureOf(ritual, { ...up, seated: true })).toBe('seated');
    expect(postureOf(ritual, up, 'pool:0')).toBe(ritual.tidepools?.pools[0] ? 'crouching' : 'standing');
    try {
      stargazing.binoculars = true;
      expect(postureOf(ritual, up)).toBe('peering');
      stargazing.posture = 'reclined';
      expect(postureOf(ritual, { ...up, seated: true })).toBe('lying');
    } finally {
      Object.assign(stargazing, was);
    }
  });
});

describe('going from one place to another', () => {
  it('walks round the fire and not through it, at a walk, and gets there', () => {
    const at = (n: number, out: number): { x: number; z: number } => ({ x: Math.cos((n / 16) * Math.PI * 2) * out, z: Math.sin((n / 16) * Math.PI * 2) * out });
    const every = 1 / 60;
    for (let from = 0; from < 16; from++) {
      for (let to = 0; to < 16; to++) {
        for (const [near, far] of [[2.4, 2.4], [1.3, 2.4], [2.4, 1.3]] as const) {
          const walker = at(from, near);
          const goal = at(to, far);
          let nearest = Infinity;
          let took = 0;
          while (flat(walker, goal) > 0.02 && took < 12) {
            const was = { ...walker };
            walkTowards(walker, goal.x, goal.z, every);
            expect(flat(walker, was) / every, 'metres a second').toBeLessThan(1.65);
            nearest = Math.min(nearest, Math.hypot(walker.x, walker.z));
            took += every;
          }
          expect(nearest, `from ${from} to ${to}`).toBeGreaterThan(0.88);
          expect(took).toBeLessThan(6);
        }
      }
    }
  });

  it('gets somebody out of the fire who turns out to have been standing in it', () => {
    const walker = { x: 0.12, z: 0.05 };
    let took = 0;
    while (flat(walker, { x: -2.2, z: -0.6 }) > 0.05 && took < 10) {
      walkTowards(walker, -2.2, -0.6, 1 / 60);
      took += 1 / 60;
    }
    expect(took).toBeLessThan(5);
  });

  it('knows what they are looking at when they look at it, and nothing when they do not', () => {
    const from = { x: 2, y: 1.6, z: 0 };
    const [fire, you, theirs] = [{ x: 0, y: 0.4, z: 0 }, { x: 0, y: 1.6, z: 2 }, { x: 2, y: 1.6, z: 0.05 }];
    expect(lookedAt(from, Math.PI, [fire, you, theirs])).toBe(fire);
    expect(lookedAt(from, Math.PI * 0.75, [fire, you, theirs])).toBe(you);
    expect(lookedAt(from, 0, [fire, you, theirs])).toBeNull();
    // Themselves least of all.
    expect(lookedAt(from, Math.PI / 2, [theirs])).toBeNull();
  });
});

describe('one of them, from one picture to the next', () => {
  const settings = DEFAULT_RENDER_SETTINGS;
  const around: Around = { sights: [{ x: 0, y: 0.42, z: 0 }], gesture: null, torch: false, dark: 1, still: false };
  const EVERY = 1 / 30;
  /** A roster with one person in it, and that person drawn, for as long as is asked. */
  function follow(says: Says): { who: RemotePlayer; camper: Camper; go: (seconds: number, now?: Partial<Says>, seen?: Partial<Around>) => void; head: () => number } {
    const { world } = camp('pine_hollow', 'hollow');
    const ritual = OVER_THE_FIRE;
    const roster = new Roster(() => 'acct_me');
    const who = somebody(says, roster);
    const camper = new Camper(who, settings);
    let tick = 0;
    return {
      who,
      camper,
      head: () => camper.eyes.y - who.position.y,
      go: (seconds, { x, z, ...now } = {}, seen = {}) => {
        if (x !== undefined && z !== undefined) Object.assign(who.target, { x, z });
        if (now.posture) who.posture = now.posture;
        if (now.activity) who.activity = now.activity;
        if (now.facingY !== undefined) who.targetFacingY = now.facingY;
        for (let t = 0; t < seconds; t += EVERY) {
          const at = whereabouts([who], ritual, YOU, world).get(who.accountId)!;
          roster.step((tick += 2), EVERY, () => 0, () => at);
          camper.follow(EVERY, who, at, { ...around, ...seen });
        }
      },
    };
  }

  it('walks to the log, sits down on it once they are there, and gets up again before they go', () => {
    const { who, go, head } = follow({ x: 1.6, z: 1.6 });
    go(1);
    const tall = head();
    expect(tall).toBeGreaterThan(1.4);
    go(0.8, { ...LOG, posture: 'seated' });
    expect(who.speed, 'on their way').toBeGreaterThan(1);
    expect(head()).toBeGreaterThan(tall - 0.12);
    go(5);
    expect(head()).toBeLessThan(tall - 0.3);
    // Up first: their feet are where they were until they are on them, which takes somebody a moment.
    const sat = { ...who.position };
    go(0.2, { x: 1.6, z: 1.6, posture: 'standing' });
    expect(flat(who.position, sat)).toBeLessThan(0.06);
    go(4);
    expect(flat(who.position, { x: 1.6, z: 1.6 })).toBeLessThan(0.05);
    expect(head()).toBeGreaterThan(tall - 0.06);
  });

  it('is never left stuck to the spot by whoever stopped drawing them', () => {
    const roster = new Roster(() => 'acct_me');
    const who = somebody({ x: 1.6, z: 1.6 }, roster);
    who.rooted = true;
    who.target.x = 2.6;
    for (let n = 0; n < 60; n++) roster.step(n, 1 / 30, () => 0);
    expect(who.position.x).toBeCloseTo(2.6, 1);
  });

  it('looks round for a little way, and then turns round after it', () => {
    const { camper, go } = follow({ x: 2, z: 0, facingY: Math.PI });
    const body = camper.group.children[0]!;
    go(1);
    const was = body.rotation.y;
    go(1, { facingY: Math.PI + 0.25 });
    expect(body.rotation.y, 'only their head').toBeCloseTo(was, 2);
    go(2, { facingY: Math.PI + 2 });
    expect(Math.abs(angleDelta(-body.rotation.y, Math.PI + 2))).toBeLessThan(0.45);
  });

  it('takes the rucksack off when there is something to do, or after a while', () => {
    const roster = new Roster(() => 'acct_me');
    const who = somebody({ x: 2, z: 1 }, roster);
    who.phase = 'approaching';
    const { ritual, world } = camp('pine_hollow', 'hollow');
    const camper = new Camper(who, settings);
    const has = (seconds: number): boolean => {
      for (let t = 0; t < seconds; t += EVERY) camper.follow(EVERY, who, whereabouts([who], ritual, YOU, world).get(who.accountId)!, around);
      const geometry = (camper.group.children[0] as THREE.Mesh).geometry;
      return geometry.drawRange.count >= camper.person.things.pack[1];
    };
    expect(has(1)).toBe(true);
    who.phase = 'here';
    expect(has(2)).toBe(true);
    who.activity = 'eating';
    // A s'more is drawn before a rucksack is, and there is nothing after that.
    expect(has(0.5)).toBe(false);
  });

  it('has a hand on the stick only while they have hold of it', () => {
    const ritual = OVER_THE_FIRE;
    const { who, go } = follow({ x: 0.9, z: -0.7, activity: 'roasting' });
    go(1.5);
    expect(who.hand).not.toBeNull();
    const stick = Math.hypot(who.hand!.x - ritual.marshmallow.position.x, who.hand!.y - ritual.marshmallow.position.y, who.hand!.z - ritual.marshmallow.position.z);
    expect(stick).toBeGreaterThan(0.3);
    expect(stick).toBeLessThan(1.1);
    go(0.2, { activity: 'idle' });
    expect(who.hand).toBeNull();
  });
});

describe('the names', () => {
  it('has all of every one of them, with a dark edge round every letter', () => {
    const names = new Set(Array.from({ length: 400 }, (_, i) => campName(`acct_${i}`)));
    expect(names.size).toBeGreaterThan(100);
    for (const name of names) {
      const { texels, w, h } = paintName(name);
      expect([w, h]).toEqual([measureText(name.toLowerCase(), { proportional: true }).width + 2, CELL_HEIGHT + 2]);
      const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : texels[(y * w + x) * 4]! > 100 ? 2 : texels[(y * w + x) * 4 + 3]! > 0 ? 1 : 0);
      let ink = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (at(x, y) !== 2) continue;
          ink++;
          // Nothing of a letter on the very edge of it, which is where they used to be cut off.
          for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) expect(at(x + i, y + j), name).toBeGreaterThan(0);
        }
      }
      expect(ink).toBeGreaterThan(name.length * 5);
    }
  });

  const over = (a: Patch, b: Patch): boolean => a.left < b.left + b.w && b.left < a.left + a.w && a.bottom < b.bottom + b.h && b.bottom < a.bottom + a.h;

  it('lays no name over another', () => {
    const wants = [[100, 60, 70], [110, 62, 64], [96, 58, 80], [130, 66, 58]] as const;
    const taken: Patch[] = [];
    for (const [left, bottom, w] of wants) taken.push(clearOf({ left, bottom, w, h: 12 }, taken));
    taken.forEach((one, i) => taken.slice(i + 1).forEach((other) => expect(over(one, other)).toBe(false)));
    // The nearest is where it wants to be, and nobody's has gone further than it had to.
    expect(taken[0]).toMatchObject({ left: 100, bottom: 60 });
    expect(Math.max(...taken.map(({ bottom }) => bottom))).toBeLessThanOrEqual(60 + 12 * 3);
  });

  it('keeps all of a name in the picture while the place it is over is', () => {
    expect(keptIn(200, 60, 427)).toBe(170);
    expect(keptIn(10, 60, 427)).toBe(1);
    expect(keptIn(420, 60, 427)).toBe(427 - 61);
    // And goes out of it with them.
    expect(keptIn(-100, 60, 427)).toBeLessThan(-60);
    expect(keptIn(530, 60, 427)).toBeGreaterThan(427);
  });

  it('is on whole dots of the picture, however big it is and whichever way you look', () => {
    const plate = new Nameplate('Hollow Kettle');
    const camera = new THREE.PerspectiveCamera(68, 427 / 240, 0.05, 200);
    for (const [turn, tip, size, scale] of [[0, 0, [427, 240], 1], [0.21, -0.13, [427, 240], 1], [-0.3, 0.1, [640, 360], 1.6], [0.1, 0, [320, 180], 1]] as const) {
      // The picture is whole dots, and what it is stretched over is not.
      camera.aspect = size[0] / size[1] + 0.004;
      camera.updateProjectionMatrix();
      camera.position.set(0.3, 1.58, 0.2);
      camera.rotation.set(tip, turn, 0, 'YXZ');
      camera.updateMatrixWorld();
      const patch = plate.put(new THREE.Vector3(0.4, 2, -2.6), camera, size, 0.86, scale, [])!;
      for (const n of [patch.left, patch.bottom, patch.w, patch.h]) expect(Number.isInteger(n)).toBe(true);
      // Back through the camera, a corner of it is on the corner of a dot.
      plate.mesh.updateMatrixWorld();
      const corner = new THREE.Vector3(-0.5, -0.5, 0).applyMatrix4(plate.mesh.matrixWorld).project(camera);
      expect(((corner.x + 1) / 2) * size[0]).toBeCloseTo(patch.left, 3);
      expect(((corner.y + 1) / 2) * size[1]).toBeCloseTo(patch.bottom, 3);
      const { h } = paintName('Hollow Kettle');
      expect(patch.h % h, 'a whole number of dots to every dot of a letter').toBe(0);
    }
    // Behind you there is none, and nor is there of somebody too far off to be read.
    expect(plate.put(new THREE.Vector3(0.4, 2, 4), camera, [427, 240], 0.86, 1, [])).toBeNull();
    expect(plate.put(new THREE.Vector3(0.4, 2, -2.6), camera, [427, 240], 0, 1, [])).toBeNull();
    expect(plate.mesh.visible).toBe(false);
  });
});
