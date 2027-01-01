/**
 * Up the ladder on the windmill at Sweetgrass Coulee and down it again: that
 * their feet and their hands are on rungs that are there, that they come down
 * where they went up, and that anybody else at the fire sees them do it.
 */

import { describe, expect, it } from 'vitest';
import {
  LOCOMOTION,
  SIM_DT,
  arrive,
  canCallOut,
  canClimb,
  canWhistle,
  createPlayer,
  lookCloser,
  offered,
  setPresence,
  stepPlayer,
  stopLooking,
  vec3,
  type PlayerState,
  type RitualState,
  type Vec3,
  type WalkableWorld,
} from '@somemore/sim';
import { Roster, type RemotePlayer } from '../src/net/roster.js';
import { createRungGripGeometry } from '../src/render/hand.js';
import { Figure } from '../src/render/limbs.js';
import { MILL } from '../src/render/measures.js';
import { buildPerson, looksOf } from '../src/render/person.js';
import { DEFAULT_RENDER_SETTINGS } from '../src/render/ps1.js';
import type { Point } from '../src/render/tubes.js';
import { onLadder, rung } from '../src/render/windmill.js';
import { Camper, type Around } from '../src/scene/camper.js';
import { underThem, whereabouts } from '../src/scene/company.js';
import { downTo, isBelow, stanceFor, type PlacedFind } from '../src/scene/finds.js';
import { RUNG_S, facingIt, feetOn, footOn, handOn, ladderAt, rungAt, rungsUp, seenOn, stepLadder, type OnLadder } from '../src/scene/ladder.js';
import { outOf } from '../src/scene/landmarks.js';
import { Bearing, inTheirFrame, type Deed } from '../src/scene/poses.js';
import { guidanceFor } from '../src/ui/Hud.js';
import { SEEDS, camp, groundOf, models } from './camp.js';

const HERE = 'sweetgrass_coulee';
const here = (seed: string): { find: PlacedFind; rungs: OnLadder['rungs']; world: WalkableWorld } => {
  const { finds, world } = camp(HERE, seed);
  const find = finds.find((one) => one.rungs)!;
  return { find, rungs: find.rungs!, world };
};
const far = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Somebody at the foot of it who has just taken hold. */
function takesHold(seed: string): { player: PlayerState; on: OnLadder; goes: (up: boolean) => PlayerState } {
  const { find, rungs, world } = here(seed);
  const { x, z } = find.stand;
  const player = createPlayer(vec3(x, groundOf(HERE, seed)(x, z), z), facingIt(rungs));
  const on: OnLadder = { id: find.id, rungs, from: { ...player.position }, up: 0 };
  return {
    player,
    on,
    goes: (up) => {
      stepLadder(on, up, SIM_DT);
      stepPlayer(player, world, { carried: feetOn(on) }, SIM_DT);
      return player;
    },
  };
}

describe('going up it', () => {
  it.each(SEEDS)('is a rung at a time and no faster than anybody climbs, and has them where the plate is looked at from (%s)', (seed) => {
    const { find, rungs } = here(seed);
    const { player, on, goes } = takesHold(seed);
    const from = { ...player.position };
    expect(isBelow(find, player), 'nowhere near it').toBe(true);
    expect(downTo(find, player), 'looking at it already, from the ground').toBe(0);
    let [was, steps, last, seconds] = [player.position.y, 0, 0, 0];
    while (on.up < rungs.many) {
      goes(true);
      seconds += SIM_DT;
      const { y } = player.position;
      expect(y).toBeGreaterThanOrEqual(was - 1e-9);
      expect((y - was) / SIM_DT, 'metres a second').toBeLessThan(2);
      was = y;
      const now = footOn(on);
      if (now !== last) {
        expect(now).toBe(last + 1);
        [last, steps] = [now, steps + 1];
      }
      if (on.up % 1 === 0) expect(far(player.position, on.up === 0 ? from : rungAtFeet(rungs, on.up - 1))).toBeLessThan(0.03);
    }
    expect(steps).toBe(rungs.many);
    expect(seconds).toBeCloseTo(rungs.many * RUNG_S, 1);
    expect(far(player.position, rungs.top)).toBeLessThan(0.02);
    // And they are at it: standing up, with their eyes as high as it wants them.
    expect(downTo(find, player)).toBe(1);
    expect(stanceFor(find, from.y)).toBe('stand');
    expect(Math.abs(rungs.top.y + LOCOMOTION.eyeHeight - find.eye.y)).toBeLessThan(0.15);

    while (on.up > 0) {
      goes(false);
      expect(player.position.y).toBeLessThanOrEqual(was + 1e-9);
      was = player.position.y;
    }
    expect(footOn(on)).toBe(0);
    expect(far(player.position, from), 'down it, and somewhere else').toBeLessThan(0.02);
  });

  it('is on rungs that are there, and holding on to others that are', () => {
    for (const seed of SEEDS) {
      const { rungs } = here(seed);
      const mill = models(HERE, seed).find(({ id }) => id === 'windmill')!;
      const stands = groundOf(HERE, seed)(...outOf(mill, [0, -MILL.back]));
      for (let k = 0; k < rungs.many + 5; k++) {
        const [x, y, z] = onLadder(rung(k));
        const [wx, wz] = outOf(mill, [x, z - MILL.back]);
        expect(far(rungAt(rungs, k), { x: wx, y: stands + y, z: wz }), `${seed}, rung ${k}`).toBeLessThan(0.006);
        expect(rung(k)).toBeLessThan(MILL.deck);
      }
    }
  });

  it('moves one hand at a time, two rungs up, and has hold with the other', () => {
    let was = { right: handOn(0, 'right').rung, left: handOn(0, 'left').rung };
    expect(Math.abs(was.right - was.left)).toBe(1);
    for (let up = 0.02; up <= 8; up += 0.02) {
      const [right, left] = [handOn(up, 'right'), handOn(up, 'left')];
      expect(Math.min(right.off, left.off), `neither of them on it, ${up.toFixed(2)} up`).toBe(0);
      for (const [hand, before] of [[right, was.right], [left, was.left]] as const) {
        expect(hand.rung).toBeGreaterThanOrEqual(before - 1e-9);
        expect(hand.rung - before, 'it jumped').toBeLessThan(0.11);
        // On one, unless it is on its way.
        if (hand.off < 1e-6) expect(Math.abs(hand.rung - Math.round(hand.rung))).toBeLessThan(0.02);
      }
      // Neither goes out of reach of their shoulders, which are nearly five rungs over their feet.
      for (const { rung: on } of [right, left]) expect(on - up).toBeGreaterThan(2.9);
      for (const { rung: on } of [right, left]) expect(on - up).toBeLessThan(6.1);
      was = { right: right.rung, left: left.rung };
    }
  });
});

describe('what there is to do with their hands', () => {
  /** Beside the foot of it, with everything there said already. */
  const atTheFoot = (): { ritual: RitualState; player: PlayerState; world: WalkableWorld; find: PlacedFind } => {
    const { find, rungs, world } = here('a ladder of its own');
    const { ritual } = camp(HERE, 'a ladder of its own');
    arrive(ritual);
    for (const one of ritual.landmarks) one.introduced = true;
    const player = createPlayer(vec3(find.stand.x, 0, find.stand.z), facingIt(rungs));
    setPresence(ritual, { position: player.position, places: [] });
    return { ritual, player, world, find };
  };
  const { ritual, player, world, find } = atTheFoot();
  const LOOK = `look:${find.id}`;

  it('is to go up it, and with an armful of wood or a stone in one of them it is not', () => {
    expect(offered(ritual, player, world)).toMatchObject({ id: LOOK, climbs: true });
    ritual.gathering.armful.push({ grade: 'log', woodId: 'cottonwood' } as never);
    expect(canClimb(ritual)).toBe(false);
    expect(offered(ritual, player, world)?.id).not.toBe(LOOK);
    ritual.gathering.armful.length = 0;
    const { stage } = ritual;
    ritual.stage = 'eating';
    expect(canClimb(ritual)).toBe(false);
    ritual.stage = stage;
    expect(canClimb(ritual)).toBe(true);
  });

  it('is nothing else, from when they set out for it until they are off it again', () => {
    expect(canWhistle(ritual), 'there is no grass there').toBe(true);
    expect(guidanceFor(ritual, ritual.stage)).toContain('grass');
    lookCloser(ritual, find.id);
    for (const on of [false, true]) {
      setPresence(ritual, { onLadder: on });
      expect(canWhistle(ritual)).toBe(false);
      expect(canCallOut(ritual)).toBe(false);
      expect(guidanceFor(ritual, ritual.stage)).toBe('');
      expect(offered(ritual, player, world)).toMatchObject({ id: LOOK, label: 'Climb down' });
    }
    // On their way down they have hold of it still, and can go up it again.
    stopLooking(ritual);
    expect(canWhistle(ritual)).toBe(false);
    expect(guidanceFor(ritual, ritual.stage)).toBe('');
    setPresence(ritual, { onLadder: false });
    expect(canWhistle(ritual)).toBe(true);
  });
});

/** Where their feet are on that one, which is out in front of it. */
function rungAtFeet({ low, top, many }: OnLadder['rungs'], k: number): Vec3 {
  const share = k / (many - 1);
  return vec3(low.x + (top.x - low.x) * share, low.y + (top.y - low.y) * share, low.z + (top.z - low.z) * share);
}

describe('the hand on a rung', () => {
  const RADIUS = MILL.ladder.thick;
  /** Its corners as (right, up, away) from the middle of the bar, which goes across. */
  const points = (side: 'right' | 'left'): Point[] => {
    const at = createRungGripGeometry(RADIUS, side).getAttribute('position');
    return Array.from({ length: at.count }, (_, i) => [-at.getX(i), at.getY(i), at.getZ(i)]);
  };

  it('is round it, touches it, and has none of it inside', () => {
    const near = points('right').filter(([right]) => Math.abs(right) < 0.045);
    const off = near.map(([, up, away]) => Math.hypot(up, away));
    expect(Math.min(...off), 'the bar goes through it').toBeGreaterThan(RADIUS - 0.0025);
    expect(Math.min(...off), 'it is not touching the bar').toBeLessThan(RADIUS + 0.003);
    // All the way round: on top of it, behind it, and under it.
    const round = new Set(near.filter((_, i) => off[i]! < RADIUS + 0.026).map(([, up, away]) => Math.floor(((Math.atan2(up, away) / Math.PI) * 180 + 180) / 30)));
    expect(round.size).toBeGreaterThanOrEqual(11);
  });

  it('is the other way round on the other side, and no dearer than any other hand', () => {
    const [right, left] = [points('right'), points('left')];
    expect(left).toHaveLength(right.length);
    expect(Math.max(...right.map(([x]) => x))).toBeCloseTo(-Math.min(...left.map(([x]) => x)), 6);
    expect(right.length / 3).toBeLessThanOrEqual(900);
  });
});

describe('somebody else on it', () => {
  /** Somebody at a shared fire who says that they are there. */
  const says = (roster: Roster, position: Vec3): RemotePlayer => {
    roster.presence({ accountId: 'acct_up_it', displayName: 'Up It', role: 'guest', connection: 'connected', activity: 'idle', posture: 'standing', micMuted: true, facingY: 0, position } as never);
    return roster.get('acct_up_it')!;
  };
  const { find, rungs, world } = here('hollow');
  const { ritual } = camp(HERE, 'hollow');
  const ladders = [rungs];
  const ground = groundOf(HERE, 'hollow');
  const foot = vec3(find.stand.x, ground(find.stand.x, find.stand.z), find.stand.z);
  const place = (up: number): Vec3 => {
    const { x, y, z } = feetOn({ id: find.id, rungs, from: foot, up });
    return vec3(x, y, z);
  };

  it('is as high up it as they say they are, and nobody is who is only standing somewhere', () => {
    expect(ladderAt(ladders, foot, foot.y)).toBeNull();
    expect(ladderAt(ladders, { x: 1.8, y: 2.4, z: 1 }, 0), 'over the fire').toBeNull();
    // You are at the foot of it yourself, and nobody on it is moved out of your way for that.
    const you = createPlayer({ ...foot }, 0);
    for (const up of [1, 2.5, 4, 6.25, 8]) {
      const at = place(up);
      expect(ladderAt(ladders, at, ground(at.x, at.z))).toBe(rungs);
      expect(Math.abs(rungsUp(rungs, at.y) - up), `${up} up`).toBeLessThan(0.25);
      const [they] = [...whereabouts([says(new Roster(() => 'acct_me'), at)], ritual, you, world, null, ladders).values()];
      expect(they).toMatchObject({ ladder: rungs, facing: facingIt(rungs), x: at.x, z: at.z });
      // And where there is no ladder they are on the ground like anybody else.
      expect([...whereabouts([says(new Roster(() => 'acct_me'), at)], ritual, you, world).values()][0]!.ladder).toBeNull();
    }
  });

  it('goes up it and comes down it in one piece, for all that they are only heard from a few times a second', () => {
    const [roster, you] = [new Roster(() => 'acct_me'), createPlayer(vec3(2, 0, 1), 0)];
    const who = says(roster, place(0));
    who.phase = 'here';
    Object.assign(who.position, place(0));
    const camper = new Camper(who, DEFAULT_RENDER_SETTINGS);
    const around: Around = { sights: [], gesture: null, torch: false, dark: 1, still: false };
    const feetAt = (x: number, z: number, y: number): number => (ladderAt(ladders, { x, y, z }, underThem(world, ritual, x, z)) ? y : underThem(world, ritual, x, z));
    let [tick, was, most] = [0, underThem(world, ritual, foot.x, foot.z), -Infinity];
    const go = (seconds: number, upAt: (t: number) => number): void => {
      for (let t = 0; t < seconds; t += 1 / 30) {
        // Five times a second.
        if (tick % 6 === 0) says(roster, place(upAt(t)));
        const at = whereabouts([who], ritual, you, world, null, ladders).get(who.accountId)!;
        roster.step((tick += 1), 1 / 30, feetAt, () => at);
        camper.follow(1 / 30, who, at, around);
        const { y } = camper.group.position;
        expect(Math.abs(y - was), `${y.toFixed(2)} up, all at once`).toBeLessThan(0.07);
        [was, most] = [y, Math.max(most, y)];
      }
    };
    go(1, () => 0);
    expect(camper.group.position.y).toBeCloseTo(underThem(world, ritual, foot.x, foot.z), 2);
    go(rungs.many * RUNG_S, (t) => Math.min(rungs.many, t / RUNG_S));
    go(1.5, () => rungs.many);
    expect(camper.group.position.y).toBeCloseTo(rungs.top.y, 2);
    expect(Math.abs(Math.sin(camper.facing - facingIt(rungs))), 'with their back to it').toBeLessThan(0.05);
    go(rungs.many * RUNG_S, (t) => Math.max(0, rungs.many - t / RUNG_S));
    go(1.5, () => 0);
    expect(camper.group.position.y).toBeCloseTo(underThem(world, ritual, foot.x, foot.z), 2);
    expect(most).toBeLessThan(rungs.top.y + 0.01);
    camper.dispose();
  });

  it('has both hands and both feet on rungs of it, whoever they are', () => {
    for (const name of ['acct_a', 'acct_be', 'acct_sea', 'acct_dee']) {
      const made = buildPerson(looksOf(name));
      const scale = looksOf(name).tall / 1.75;
      const bearing = new Bearing(new Figure(made));
      const still: Deed = {
        time: 12, own: 0.3, speed: 0, beat: 0, posture: 'standing', activity: 'idle', seat: 0, gesture: null, speaking: false,
        look: [0, 0], warm: false, at: null, fire: [9, 0.25, 0], lamp: false, pack: 0, mug: false,
      };
      const facing = facingIt(rungs);
      for (let up = 1; up <= 8; up++) {
        const stands = rungAtFeet(rungs, up - 1);
        const { hands, feet } = seenOn(rungs, up);
        // On that many of them, and a whole number of them at that.
        expect(hands.map(({ y }) => Math.round(rungsUp({ ...rungs, many: 40, top: rungAtFeet(rungs, 39) }, y))).sort((a, b) => a - b)).toEqual([up + 4, up + 5]);
        const theirs = (place: Vec3): Point => inTheirFrame(place, stands, facing, scale);
        for (let n = 0; n < 12; n++) bearing.hold({ ...still, rungs: { hands: [theirs(hands[0]), theirs(hands[1])], feet: [theirs(feet[0]), theirs(feet[1])] } }, 1 / 13);
        const { figure } = bearing;
        const at = (joint: string, place?: Point): Point => figure.at(made.hide.named[joint]!, place ?? made.hide.joints[made.hide.named[joint]!]!.at);
        const fist = at('handR', made.grip);
        const held = theirs(hands[0]);
        expect(Math.hypot(fist[0] - held[0], fist[1] - held[1], fist[2] - held[2]), `${name}, ${up} up`).toBeLessThan(0.05);
        for (const [i, joint] of (['footR', 'footL'] as const).entries()) {
          const [x, y] = at(joint);
          const on = theirs(feet[i]!);
          // The ankle is over the rung that is under the ball of it, and behind that.
          expect(y - on[1], `${name}, ${joint}`).toBeGreaterThan(0.04);
          expect(y - on[1], `${name}, ${joint}`).toBeLessThan(0.14);
          expect(on[0] - x, `${name}, ${joint}`).toBeGreaterThan(0.05);
        }
      }
    }
  });
});
