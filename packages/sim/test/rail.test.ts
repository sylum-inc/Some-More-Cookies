/**
 * Somebody on a rail.
 *
 * It has to be hard to go on and easy to stop: hard enough that how far they
 * got is worth keeping in their head, and never so hard that somebody who only
 * wants to see where it goes cannot. And the line has to be there to be walked,
 * out past the edge of the campsite, for all of the four hundred metres.
 */

import { describe, expect, it } from 'vitest';
import {
  LOCOMOTION,
  RAIL_M,
  Rng,
  SIM_DT,
  arrive,
  comeTo,
  createPlayer,
  createRail,
  createRitual,
  createWorld,
  drainRailEvents,
  feetOnRail,
  footing,
  isUp,
  jointsBefore,
  keptIn,
  offLine,
  offered,
  onLine,
  railBeside,
  railInReach,
  raiseBinoculars,
  setPresence,
  stepOff,
  stepOffRail,
  stepOnto,
  stepPlayer,
  stepRail,
  stepRitual,
  stepUpOnRail,
  vec3,
  walkTheRail,
  wantOnRail,
  type RailConditions,
  type RailEvent,
  type RailLine,
  type RailState,
  type RitualState,
} from '../src/index.js';
import { straightTo, wayTo } from '../src/ways.js';

const LINE: RailLine = { bearing: 0.7, offsetM: -7.4, gaugeM: 1.44, halfM: 400 };
const LEVEL: RailConditions = { free: true, round: 0, pitch: -0.1, across: 0 };

/** Somebody with this much between seeing it and doing something about it, who presses a key for at least so long. Nobody at all only goes on. */
interface Walker {
  readonly late: number;
  readonly band: number;
  readonly press: number;
}
const QUICK: Walker = { late: 0.2, band: 0.09, press: 0.12 };
const SLOW: Walker = { late: 0.42, band: 0.25, press: 0.28 };

/** How far they get, with everybody looking away now and then. */
function getsTo(who: Walker | null, seed: number, now: Partial<RailConditions> = {}, most = 400): number {
  const [rng, hand] = [new Rng(seed), new Rng(seed + 1)];
  const rail = createRail({ ...LINE, halfM: most });
  stepOnto(rail, 1, 0, 0.3);
  const seen: number[] = [];
  let [held, until, away] = [0, 0, hand.range(5, 14)];
  for (let t = 0; t < 1200 && isUp(rail) && rail.along < most; t += SIM_DT) {
    seen.push(rail.lean + rail.tips * 0.35);
    if (who && t > away) [away, until] = [t + hand.range(5, 14), t + hand.range(0.3, 0.8)];
    if (who && t > until) {
      const over = seen[Math.max(0, seen.length - 1 - Math.round(who.late / SIM_DT))]! + hand.normal(0, 0.05);
      held = Math.abs(over) > who.band ? -Math.sign(over) : 0;
      if (held) until = t + who.press;
    }
    wantOnRail(rail, 1, held);
    stepRail(rail, { ...LEVEL, ...now }, SIM_DT, rng);
  }
  return rail.farM;
}
const middling = (many: readonly number[]): number => [...many].sort((a, b) => a - b)[many.length >> 1]!;
const lots = (who: Walker | null, now?: Partial<RailConditions>): number => middling(Array.from({ length: 41 }, (_, i) => getsTo(who, 7919 * i + 5, now)));

/** So long of doing that. */
function goOn(rail: RailState, seconds: number, on: number, weight = 0, now: Partial<RailConditions> = {}, rng = new Rng(3)): void {
  for (let t = 0; t < seconds; t += SIM_DT) {
    wantOnRail(rail, on, weight);
    stepRail(rail, { ...LEVEL, ...now }, SIM_DT, rng);
  }
}
const upOn = (over: Partial<RailState> = {}): RailState => {
  const rail = createRail(LINE);
  stepOnto(rail, 1, 0, 0.3);
  goOn(rail, 1, 0);
  drainRailEvents(rail);
  return Object.assign(rail, over);
};

describe('a rail', () => {
  it('has them off inside a rail or so if all they do is go on', () => {
    for (let seed = 0; seed < 60; seed++) {
      const far = getsTo(null, seed);
      expect(far).toBeGreaterThan(1);
      expect(far).toBeLessThan(RAIL_M * 1.5);
    }
  });

  it('is harder the later somebody is with their weight, and everybody gets further with it than without', () => {
    const [nobody, slow, quick] = [lots(null), lots(SLOW), lots(QUICK)];
    expect(slow).toBeGreaterThan(nobody * 2);
    expect(quick).toBeGreaterThan(slow * 1.5);
    expect(slow).toBeLessThan(120);
  });

  it('is harder with their eyes on their feet, or on the stars off to one side', () => {
    expect(lots(QUICK, { pitch: -0.8 })).toBeLessThan(lots(QUICK) * 0.8);
    expect(lots(QUICK, { round: 1.1 })).toBeLessThan(lots(QUICK) * 0.8);
  });

  it('is never beyond anybody who goes a little way at a time and waits', () => {
    for (let seed = 0; seed < 12; seed++) {
      const rng = new Rng(seed);
      const rail = createRail({ ...LINE, halfM: 80 });
      stepOnto(rail, -1, 0, -0.3);
      let t = 0;
      for (; t < 900 && rail.along < 80; t += SIM_DT) {
        wantOnRail(rail, t % 2.6 < 1.3 && Math.abs(rail.lean) < 0.22 ? 1 : 0, 0);
        stepRail(rail, { ...LEVEL, across: 5 }, SIM_DT, rng);
        expect(isUp(rail)).toBe(true);
      }
      expect(rail.along).toBe(80);
    }
  });

  it('puts them right again when they stand still, from most of the way over', () => {
    const rail = upOn({ lean: 0.75 });
    goOn(rail, 6, 0);
    expect(isUp(rail)).toBe(true);
    expect(Math.abs(rail.lean)).toBeLessThan(0.1);
    expect(drainRailEvents(rail).map(({ kind }) => kind)).toEqual(['wobbled', 'steadied']);
  });

  it('goes on the way they are looking, and leans the way that is their right, whichever way that is', () => {
    for (const [round, way] of [[0, 1], [0.6, 1], [Math.PI, -1], [2.6, -1]] as const) {
      const rail = upOn();
      goOn(rail, 1.2, 1, 0, { round });
      expect(Math.sign(rail.along)).toBe(way);
      const leaning = upOn({ way });
      goOn(leaning, 0.4, 0, 1, { round });
      expect(Math.sign(leaning.lean)).toBe(way);
    }
    // Side on to it, on is where it was.
    const rail = upOn({ way: -1 });
    goOn(rail, 1, 1, 0, { round: Math.PI / 2 });
    expect(rail.along).toBeLessThan(0);
  });

  it('says which way they are going over, as it is for them', () => {
    for (const way of [1, -1] as const) {
      const rail = upOn({ way });
      goOn(rail, 1.5, 0, 1, { round: way > 0 ? 0 : Math.PI });
      expect(drainRailEvents(rail).find((event) => event.kind === 'wobbled')).toMatchObject({ way: 1 });
    }
  });

  it('has a joint in it every thirty-nine feet, on the left half way along the right, and one step that says so', () => {
    expect(jointsBefore(1, RAIL_M * 3.01) - jointsBefore(1, RAIL_M * 2.99)).toBe(1);
    expect(jointsBefore(-1, RAIL_M * 3.01) - jointsBefore(-1, RAIL_M * 2.99)).toBe(0);
    expect(jointsBefore(-1, RAIL_M * 3.51) - jointsBefore(-1, RAIL_M * 3.49)).toBe(1);
    for (const facing of [0, Math.PI]) {
      const rail = createRail(LINE);
      stepOnto(rail, 1, 1, 0);
      const steps: Extract<RailEvent, { kind: 'step' }>[] = [];
      const rng = new Rng(9);
      while (Math.abs(rail.along - 1) < RAIL_M * 4) {
        // Held up by the scruff of the neck.
        rail.lean = rail.tips = 0;
        wantOnRail(rail, 1, 0);
        stepRail(rail, { ...LEVEL, round: facing }, SIM_DT, rng);
        for (const event of drainRailEvents(rail)) if (event.kind === 'step') steps.push(event);
      }
      expect(steps.filter(({ joint }) => joint)).toHaveLength(4);
      expect(steps.length).toBeGreaterThan(80);
    }
  });

  it('stops where it stops', () => {
    const rail = createRail(LINE);
    stepOnto(rail, 1, 399.6, 0);
    goOn(rail, 2, 1);
    expect(rail.along).toBeLessThanOrEqual(400);
    expect(isUp(rail) ? rail.speed : 0).toBeLessThan(0.7);
  });

  it('lets them down beside it, says how far that was, and leaves them there', () => {
    const rail = upOn({ lean: -0.4, along: 7, from: 2, farM: 6 });
    stepOff(rail);
    expect(isUp(rail)).toBe(false);
    expect(drainRailEvents(rail)).toMatchObject([{ kind: 'off', farM: 6, fell: false }]);
    // Asked twice is once.
    stepOff(rail);
    expect(drainRailEvents(rail)).toEqual([]);
    const before = feetOnRail(rail);
    goOn(rail, 0.3, 0);
    const down = feetOnRail(rail);
    goOn(rail, 0.3, 0);
    expect(rail.on).toBeNull();
    expect(before.up).toBeGreaterThan(0.99);
    expect(down.up).toBeLessThan(0.05);
    // To their left, which is the way that they were leaning.
    expect(onLine(LINE, down.x, down.z).aside).toBeLessThan(LINE.gaugeM / 2 - 0.25);
  });

  it('is only stepped up on from beside it', () => {
    const at = (aside: number, along = 30): ReturnType<typeof railBeside> => {
      const { x, z } = offLine(LINE, along, aside);
      return railBeside(LINE, x, z);
    };
    expect(at(0.9)).toMatchObject({ on: 1 });
    expect(at(-1.3)).toMatchObject({ on: -1 });
    expect(at(-1.3)!.asideM).toBeCloseTo(-1.3 + 0.72, 6);
    expect(at(2)).toBeNull();
    expect(at(0.7, 402)).toBeNull();
    const rail = upOn();
    expect(stepOnto(rail, -1, 5, 0)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */

const WORLD = { rail: { line: LINE, kept: 'You have walked a rail.', ends: { out: { found: 'a', kept: 'The gantry.' }, back: { found: 'b', kept: 'The chair.' } } } };

function evening(along = 20, aside = 1.1, facing = LINE.bearing): RitualState {
  const ritual = createRitual({ campsiteSeed: 'halt', environmentId: 'copperline_halt', startWindow: 'deep-night', world: WORLD });
  arrive(ritual);
  stand(ritual, along, aside, facing);
  stepRitual(ritual);
  return ritual;
}
function stand(ritual: RitualState, along: number, aside: number, facing = LINE.bearing): void {
  const { x, z } = offLine(LINE, along, aside);
  setPresence(ritual, { position: vec3(x, 0, z), facing, pitch: -0.1 });
}

describe('the rail, of an evening', () => {
  it('is offered beside it, and stepping off it is offered from up there, whatever else is about', () => {
    const ritual = evening();
    const { x, z } = ritual.presence.position;
    const world = createWorld({ radius: 65, seed: 1, interactables: [{ id: 'fire', x: x + 0.4, z, reach: 1.4 }] });
    const bare = createWorld({ radius: 65, seed: 1 });
    const player = createPlayer(vec3(x, 0, z), LINE.bearing);
    expect(offered(ritual, player, world)?.id).toBe('fire');
    expect(offered(ritual, player, bare)).toMatchObject({ id: 'rail', label: 'Step up on the rail' });
    expect(stepUpOnRail(ritual)).toBe(true);
    expect(offered(ritual, player, world)).toMatchObject({ id: 'rail', label: 'Step off' });
    expect(railInReach(ritual)).toBeNull();
  });

  it('is not there where there are no rails, or from too far off, or sitting down, or with an armful', () => {
    expect(railInReach(evening(20, 2.4))).toBeNull();
    const none = createRitual({ campsiteSeed: 'halt', environmentId: 'copperline_halt', startWindow: 'deep-night' });
    arrive(none);
    expect(none.rail).toBeNull();
    expect(stepUpOnRail(none)).toBe(false);
    const seated = evening();
    setPresence(seated, { seated: true });
    expect(railInReach(seated)).toBeNull();
    const laden = evening();
    laden.gathering.armful.push({} as never);
    expect(railInReach(laden)).toBeNull();
  });

  it('has them off it when they want their hands for something else', () => {
    const ritual = evening();
    stepUpOnRail(ritual);
    for (let i = 0; i < 60; i++) stepRitual(ritual);
    expect(isUp(ritual.rail)).toBe(true);
    raiseBinoculars(ritual, true);
    stepRitual(ritual);
    expect(isUp(ritual.rail)).toBe(false);
    expect(ritual.railEvents.at(-1)).toMatchObject({ kind: 'off', fell: false });
  });

  it('is something to have done once it is a rail long, and how long it was is written down nowhere', () => {
    const ritual = evening();
    for (const farM of [RAIL_M * 0.9, RAIL_M * 2.3, RAIL_M * 7]) {
      stepUpOnRail(ritual);
      walkTheRail(ritual, 0.5, 0);
      expect(ritual.rail!.wants.on).toBe(0.5);
      ritual.rail!.farM = farM;
      stepOffRail(ritual);
      for (let i = 0; i < 30; i++) stepRitual(ritual);
      expect(ritual.traces.filter(({ id }) => id === 'walked-a-rail')).toHaveLength(farM > RAIL_M ? 1 : 0);
    }
    const kept = JSON.stringify(ritual.traces);
    expect(kept).toContain('You have walked a rail.');
    for (const farM of [2.3, 7]) expect(kept).not.toContain(String(RAIL_M * farM));
  });

  it('knows when they have got to either end, on foot or not, and says so once', () => {
    const ritual = evening();
    for (const [along, aside] of [[380, 0], [394, 1.5], [396, 0], [-393, -2], [-399, 0]] as const) {
      stand(ritual, along, aside);
      stepRitual(ritual);
    }
    expect(ritual.railEvents.filter(({ kind }) => kind === 'reached')).toMatchObject([{ end: 1 }, { end: -1 }]);
    expect(ritual.traces.map(({ payload }) => payload['telling'])).toEqual(expect.arrayContaining(['The gantry.', 'The chair.']));
  });

  it('is there as far short of each end as that has been said to be', () => {
    const line = { ...LINE, thereM: [9, 18] as const };
    const at = (along: number): number => {
      const rail = createRail(line);
      const { x, z } = offLine(line, along, 1);
      comeTo(rail, x, z);
      return drainRailEvents(rail).length;
    };
    expect([381, 383, -381, -383, -390, -392].map(at)).toEqual([0, 1, 0, 0, 0, 1]);
  });

  it('changes nothing else about the night', () => {
    const [with_, without] = [true, false].map((up) => {
      const ritual = evening();
      if (up) stepUpOnRail(ritual);
      for (let i = 0; i < 600; i++) {
        walkTheRail(ritual, 1, 0);
        stepRitual(ritual);
      }
      // The logs are numbered from the first of them that there ever was, whoever's evening it is.
      const fire: unknown = JSON.parse(JSON.stringify(ritual.fire, (key, value: unknown) => (key === 'id' ? undefined : value)));
      return { weather: ritual.weather, fire, animals: ritual.wildlife.animals.map(({ species, position }) => [species.id, position]) };
    });
    expect(with_).toEqual(without);
  });
});

/* -------------------------------------------------------------------------- */

const open = createWorld({ radius: 65, seed: 4, line: { ...LINE, halfWideM: 3 } });
const DISC = 65 - LOCOMOTION.bodyRadius;
const inside = ({ x, z }: { x: number; z: number }): boolean => {
  const { along, aside } = onLine(LINE, x, z);
  return Math.hypot(x, z) <= DISC + 1e-6 || (Math.abs(along) <= 400 + 1e-6 && Math.abs(aside) <= 3 + 1e-6);
};

describe('the way out along the line', () => {
  it('is open for as far as the line goes and no wider, and everywhere else the edge is where it was', () => {
    const at = (along: number, aside: number): { x: number; z: number } => offLine(LINE, along, aside);
    for (const [along, aside] of [[0, 0], [120, 0], [399, 2.9], [-399, -2.9]] as const) expect(keptIn(open, at(along, aside).x, at(along, aside).z)).toBeNull();
    for (const [along, aside, to] of [[200, 5, [200, 3]], [-200, -9, [-200, -3]], [404, 1, [400, 1]]] as const) {
      const kept = keptIn(open, at(along, aside).x, at(along, aside).z)!;
      const { along: far, aside: wide } = onLine(LINE, kept.x, kept.z);
      expect(far).toBeCloseTo(to[0], 6);
      expect(wide).toBeCloseTo(to[1], 6);
    }
    // Out the other side, where there is no line, and with no line at all.
    expect(Math.hypot(...Object.values(keptIn(open, -60, 60)!) as [number, number])).toBeCloseTo(DISC, 6);
    const { x, z } = at(120, 0);
    expect(keptIn({ radius: 65 }, x, z)).not.toBeNull();
  });

  it('is walked out along and back in from, by way of where it goes through the fence', () => {
    const out = offLine(LINE, 180, 1);
    const seat = { x: -1.5, z: 0.9 };
    expect(straightTo(open, out, seat)).toBe(false);
    expect(straightTo(open, out, offLine(LINE, 240, -1))).toBe(true);
    for (const [from, to] of [[out, seat], [seat, out], [offLine(LINE, -260, -1), seat]] as const) {
      const turns = [from, ...wayTo(open, from, to)];
      expect(turns.at(-1)).toEqual(to);
      expect(turns.length).toBeGreaterThan(2);
      for (let i = 1; i < turns.length; i++) for (let k = 0; k <= 1; k += 0.02) {
        expect(inside({ x: turns[i - 1]!.x + (turns[i]!.x - turns[i - 1]!.x) * k, z: turns[i - 1]!.z + (turns[i]!.z - turns[i - 1]!.z) * k })).toBe(true);
      }
    }
  });

  it('takes somebody who taps on the far end of it there, and back to the fire, striding out where there is nothing but line', () => {
    const player = createPlayer(vec3(2, 0, 1), 0);
    let fastest = 0;
    const go = (to: { x: number; z: number }): number => {
      const intent = { target: vec3(to.x, 0, to.z) };
      let t = 0;
      do {
        stepPlayer(player, open, intent, SIM_DT);
        fastest = Math.max(fastest, player.speed);
        expect(inside(player.position)).toBe(true);
        t += SIM_DT;
      } while (player.moveTarget && t < 600);
      return t;
    };
    const end = offLine(LINE, 398, 0.2);
    const took = go(end);
    expect(Math.hypot(player.position.x - end.x, player.position.z - end.z)).toBeLessThan(0.4);
    expect(fastest).toBeGreaterThan(2);
    expect(took).toBeLessThan(230);
    go({ x: 2, z: 1 });
    expect(Math.hypot(player.position.x - 2, player.position.z - 1)).toBeLessThan(0.4);
  });

  it('is as high as it was laid, whatever the ground does, and only as wide and as long as that', () => {
    const topAt = (along: number, aside: number): number | null => (Math.abs(aside) <= 1.5 ? 0.3 + along * 0.001 : null);
    const laid = createWorld({ radius: 65, seed: 4, line: { ...LINE, halfWideM: 3, topAt } });
    const at = (along: number, aside: number): readonly [number, number] => {
      const { x, z } = offLine(LINE, along, aside);
      return [x, z];
    };
    for (const along of [-390, -40, 0, 70, 390]) {
      expect(footing(laid, ...at(along, 0.8))).toBeCloseTo(0.3 + along * 0.001, 9);
      expect(footing(laid, ...at(along, 2))).toBe(footing(open, ...at(along, 2)));
    }
    expect(footing(laid, ...at(406, 0))).toBe(footing(open, ...at(406, 0)));
    // And somebody who walks out on to it is that high.
    const player = createPlayer(vec3(...([at(80, 0)[0], 0, at(80, 0)[1]] as const)), LINE.bearing);
    for (let t = 0; t < 4; t += SIM_DT) stepPlayer(player, laid, { move: { forward: 1, strafe: 0 } }, SIM_DT);
    const { along } = onLine(LINE, player.position.x, player.position.z);
    expect(along).toBeGreaterThan(84);
    expect(player.position.y).toBeCloseTo(0.3 + along * 0.001, 2);
  });

  it('puts their feet where the rail has them, whatever they were on their way to', () => {
    const player = createPlayer(vec3(0, 0, -7), 0);
    player.moveTarget = vec3(5, 0, 5);
    const intent = { move: { forward: 0, strafe: 0 }, look: { yaw: 0.2, pitch: 0 }, carried: { x: 0.02, y: 0.3, z: -7, foot: 0.25 } };
    stepPlayer(player, open, intent, SIM_DT);
    expect(player.position.x).toBe(0.02);
    expect(player.position.z).toBe(-7);
    expect(player.position.y).toBeGreaterThan(0);
    expect(player.position.y).toBeLessThan(0.1);
    expect(player.speed).toBeCloseTo(1.2, 5);
    // Their eyes are their own.
    expect(player.facing).toBeCloseTo(0.2, 6);
    // Spent: a second later they are on their own feet again, and on their way.
    expect(intent.carried).toBeUndefined();
    expect(player.moveTarget).toMatchObject({ x: 5, z: 5 });
    for (let i = 0; i < 60; i++) stepPlayer(player, open, intent, SIM_DT);
    expect(player.position.z).toBeGreaterThan(-6.5);
  });
});
