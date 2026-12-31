import { describe, expect, it } from 'vitest';
import {
  CLIMB_S,
  LOCOMOTION,
  PIPE_C,
  TUB,
  canGetIn,
  climbIn,
  climbOut,
  createPlayer,
  createSoak,
  fromTheTub,
  inTheTub,
  offered,
  pullPlug,
  putHandIn,
  seatOf,
  steamOff,
  stepPlayer,
  stepSoak,
  vec3,
  warmthOf,
  waterAt,
  type MoveIntent,
  type RitualState,
  type SoakEvent,
  type SoakState,
  type WalkableWorld,
} from '../src/index.js';

const FRONT = { x: -0.45, z: -3.4, rotation: 1.2 };
const box = (waterC?: number): SoakState => createSoak(FRONT, waterC);
const COLD = { airC: 2, within: false };

/** This many seconds of a night, a twentieth at a time, or until something. */
function run(soak: SoakState, seconds: number, how: { airC?: number; within?: boolean } = {}, until: () => boolean = () => false): number {
  let t = 0;
  for (; t < seconds && !until(); t += 0.05) stepSoak(soak, { ...COLD, ...how }, 0.05);
  return t;
}
const kinds = ({ events }: SoakState): string[] => events.map((event) => (event.kind === 'turned' ? `turned ${event.to}` : event.kind === 'felt' ? `felt ${event.as}` : event.kind));
const last = <K extends SoakEvent['kind']>({ events }: SoakState, kind: K) => events.filter((event) => event.kind === kind).at(-1);

describe('a box of hot water', () => {
  it('is what somebody would want by the middle of the night, whatever it was when they came', () => {
    for (let waterC = 34; waterC <= 44; waterC += 2) {
      for (const airC of [-9, 2, 9]) {
        const soak = box(waterC);
        run(soak, 1500, { airC });
        expect(warmthOf(soak.waterC), `from ${waterC} on a night of ${airC}`).toBe('right');
        expect(soak.level, 'and full, with the pipe still running').toBe(1);
      }
    }
  });

  it('is too hot to get into on some nights, and can be waited for', () => {
    const soak = box(44);
    expect(warmthOf(soak.waterC)).toBe('too hot');
    expect(canGetIn(soak)).toBe(false);
    const bearable = run(soak, 600, {}, () => canGetIn(soak));
    expect(bearable).toBeGreaterThan(45);
    expect(bearable).toBeLessThan(180);
    run(soak, 600, {}, () => warmthOf(soak.waterC) === 'right');
    expect(kinds(soak)).toEqual(['turned hot', 'turned right']);
  });

  it('is right sooner with the plug pulled than waited for, on a night when it is not', () => {
    const waited = box(34);
    const waiting = run(waited, 900, {}, () => warmthOf(waited.waterC) === 'right');
    const soak = box(34);
    pullPlug(soak);
    const emptying = run(soak, 300, {}, () => last(soak, 'empty') !== undefined);
    expect(emptying).toBeGreaterThan(12);
    expect(emptying).toBeLessThan(40);
    pullPlug(soak);
    const filling = run(soak, 300, {}, () => last(soak, 'full') !== undefined);
    expect(filling).toBeGreaterThan(50);
    expect(filling).toBeLessThan(80);
    expect(['right', 'hot']).toContain(warmthOf(soak.waterC));
    expect(emptying + filling).toBeLessThan(waiting * 0.6);
  });

  it('never quite empties with the pipe running, and does not fill with the plug out', () => {
    const soak = box();
    pullPlug(soak);
    run(soak, 400);
    expect(soak.level).toBeGreaterThan(0.005);
    expect(soak.level).toBeLessThan(0.05);
    expect(kinds(soak).filter((kind) => kind === 'empty')).toHaveLength(1);
    expect(kinds(soak)).not.toContain('full');
    expect(canGetIn(soak)).toBe(false);
    expect(soak.waterC, 'what there is of it came straight out of the pipe').toBeGreaterThan(PIPE_C - 2.5);
  });

  it('steams more the hotter it is and the colder the night, and hardly at all when it is empty', () => {
    const full = { waterC: 40, level: 1 };
    expect(steamOff(full, -9)).toBeGreaterThan(steamOff(full, 9));
    expect(steamOff({ ...full, waterC: 44 }, 2)).toBeGreaterThan(steamOff({ ...full, waterC: 35 }, 2));
    expect(steamOff({ ...full, level: 0.02 }, 2)).toBeLessThan(steamOff(full, 2) * 0.25);
    expect(steamOff(full, 40)).toBe(0);
    expect(waterAt(0)).toBe(TUB.floorM);
    expect(waterAt(1)).toBeLessThan(TUB.highM);
  });

  it('does the same thing twice', () => {
    const night = (): SoakState => {
      const soak = box(43);
      run(soak, 30);
      pullPlug(soak);
      run(soak, 20, { within: true });
      putHandIn(soak, inTheTub(soak, 0.2, 0.1));
      run(soak, 5, { within: true });
      return soak;
    };
    expect(night()).toEqual(night());
  });
});

describe('a hand in it', () => {
  it('says how hot it is once it has been in long enough to know, and once', () => {
    for (const [waterC, as] of [[35, 'lukewarm'], [37, 'warm'], [39.5, 'right'], [41.5, 'hot']] as const) {
      const soak = box(waterC);
      expect(putHandIn(soak, inTheTub(soak, 0.1, 0.4))).toBe(true);
      run(soak, 0.4);
      expect(kinds(soak)).toEqual(['dipped']);
      run(soak, 4);
      expect(kinds(soak), `${waterC}`).toEqual(['dipped', `felt ${as}`]);
      putHandIn(soak, null);
      putHandIn(soak, null);
      expect(kinds(soak).filter((kind) => kind === 'lifted')).toHaveLength(1);
    }
  });

  it('comes out by itself when it is too hot, and does not go back until it is let go of', () => {
    const soak = box(44);
    const there = inTheTub(soak, 0.1, 0.4);
    putHandIn(soak, there);
    run(soak, 1);
    expect(kinds(soak)).toEqual(['dipped', 'felt too hot']);
    expect(soak.hand).toBeNull();
    expect(putHandIn(soak, there), 'still held').toBe(false);
    expect(soak.hand).toBeNull();
    putHandIn(soak, null);
    expect(putHandIn(soak, there), 'asked again').toBe(true);
  });

  it('finds the boards when it has gone', () => {
    const soak = box(39.5);
    pullPlug(soak);
    run(soak, 60);
    putHandIn(soak, inTheTub(soak, 0.1, 0.4));
    run(soak, 1);
    expect(last(soak, 'felt')).toMatchObject({ as: 'empty' });
  });

  it('goes along the side of it and not through', () => {
    const soak = box();
    for (const [x, z] of [[4, 0], [-4, 0.2], [0.1, 9], [0, -9], [3, 3]] as const) {
      putHandIn(soak, inTheTub(soak, x, z));
      expect(Math.abs(soak.hand!.x)).toBeLessThan(TUB.wideM / 2 - TUB.sideM);
      expect(Math.abs(soak.hand!.z)).toBeLessThan(TUB.deepM / 2 - TUB.sideM);
    }
  });

  it('is heard being moved through it, and not being held still in it', () => {
    const soak = box();
    const swept = (): number => kinds(soak).filter((kind) => kind === 'swept').length;
    for (let i = 0; i < 60; i++) {
      putHandIn(soak, inTheTub(soak, 0.1, 0.1));
      stepSoak(soak, COLD, 0.05);
    }
    expect(swept()).toBe(0);
    for (let i = 0; i < 60; i++) {
      putHandIn(soak, inTheTub(soak, 0.4 * Math.sin(i * 0.2), 0.1));
      stepSoak(soak, COLD, 0.05);
    }
    expect(swept()).toBeGreaterThan(6);
    expect(soak.stir).toBeGreaterThan(0.1);
    putHandIn(soak, null);
    run(soak, 12);
    expect(soak.stir, 'and it settles').toBeLessThan(0.02);
  });

  it('has nothing to say from inside it, where the rest of them knows already', () => {
    const soak = box();
    run(soak, 1, { within: true });
    putHandIn(soak, inTheTub(soak, 0.4, 0.2));
    run(soak, 3, { within: true });
    expect(kinds(soak)).not.toContain('felt right');
  });
});

describe('sitting in it', () => {
  it('is worth remembering once, and only if it was warm and there was some', () => {
    const soak = box();
    run(soak, 120, { within: true });
    expect(kinds(soak)).toEqual(['got in', 'soaked']);
    run(soak, 5);
    expect(kinds(soak).at(-1)).toBe('got out');

    const cold = box(34);
    run(cold, 60, { within: true });
    expect(kinds(cold)).not.toContain('soaked');

    const dry = box();
    pullPlug(dry);
    run(dry, 120, { within: true });
    expect(kinds(dry)).not.toContain('soaked');
    expect(kinds(dry)).toEqual(['unplugged', 'got in', 'bared', 'empty']);
  });

  it('says it is round their knees only to somebody who has knees in it', () => {
    const soak = box();
    pullPlug(soak);
    run(soak, 60);
    expect(kinds(soak)).not.toContain('bared');
  });
});

describe('getting over the side of it', () => {
  const NOTHING_ROUND: WalkableWorld = { seed: 1, radius: 13, amplitude: 0, obstacles: [], interactables: [], basin: null } as unknown as WalkableWorld;
  const soak = box();
  const seat = (): { x: number; y: number; z: number } => {
    const { x, z } = inTheTub(soak, TUB.seat.x, TUB.seat.z);
    return vec3(x, TUB.seat.eyeM - LOCOMOTION.eyeHeight * LOCOMOTION.seatedStance, z);
  };
  const stands = inTheTub(soak, 0.1, TUB.deepM / 2 + 0.45);
  const step = (player: ReturnType<typeof createPlayer>, seconds: number, intent: MoveIntent = {}): void => {
    for (let t = 0; t < seconds; t += 1 / 60) stepPlayer(player, NOTHING_ROUND, intent, 1 / 60);
  };
  const eyes = (player: ReturnType<typeof createPlayer>): number => player.position.y + LOCOMOTION.eyeHeight * player.stance;

  it('goes up and over and down into it, to where the water is up to their shoulders', () => {
    const player = createPlayer(vec3(stands.x, 0, stands.z), 0);
    climbIn(player, 'the_tub', seat());
    let highest = 0;
    let wasSitting = 0;
    for (let t = 0; t < CLIMB_S + 1.5; t += 1 / 60) {
      stepPlayer(player, NOTHING_ROUND, {}, 1 / 60);
      highest = Math.max(highest, eyes(player));
      if (!player.seated) wasSitting = t;
      // Never through the boards: over the side of it, they are still standing.
      const inside = fromTheTub(soak, player.position) === 0;
      if (inside && t < CLIMB_S * 0.5) expect(eyes(player)).toBeGreaterThan(TUB.highM + 0.7);
    }
    expect(highest).toBeGreaterThan(LOCOMOTION.eyeHeight + 0.03);
    expect(wasSitting).toBeGreaterThan(0.8);
    expect(player.seated).toBe(true);
    expect(seatOf(player)).toBe('the_tub');
    expect(eyes(player)).toBeCloseTo(TUB.seat.eyeM, 2);
    expect(eyes(player), 'and over the edge, so that there is a fire to look at').toBeGreaterThan(TUB.highM + 0.2);
    expect(fromTheTub(soak, player.position)).toBe(0);
  });

  it('is somewhere they stay until they ask to be out, and then it is back where they were', () => {
    const player = createPlayer(vec3(stands.x, 0, stands.z), 0);
    climbIn(player, 'the_tub', seat());
    step(player, 4, { move: { forward: 1, strafe: 0 }, target: vec3(5, 0, 5) });
    expect(fromTheTub(soak, player.position)).toBe(0);
    // Whatever they are asked to do about a log, they are not on one.
    step(player, 0.1, { sit: false });
    expect(player.seated).toBe(true);
    climbOut(player);
    climbOut(player);
    step(player, CLIMB_S + 1);
    expect(player.climb).toBeNull();
    expect(player.seated).toBe(false);
    expect(seatOf(player)).toBeNull();
    expect(Math.hypot(player.position.x - stands.x, player.position.z - stands.z)).toBeLessThan(0.05);
    expect(eyes(player)).toBeCloseTo(LOCOMOTION.eyeHeight, 1);
  });

  it('can be over at once, for somebody who has asked for things not to move', () => {
    const player = createPlayer(vec3(stands.x, 0, stands.z), 0);
    climbIn(player, 'the_tub', seat(), true);
    step(player, 0.1);
    expect(player.seated).toBe(true);
    expect(Math.hypot(player.position.x - seat().x, player.position.z - seat().z)).toBeLessThan(0.01);
    climbOut(player, true);
    step(player, 0.1);
    expect(player.climb).toBeNull();
    expect(Math.hypot(player.position.x - stands.x, player.position.z - stands.z)).toBeLessThan(0.05);
  });

  it('is the only thing there is to reach for from in it', () => {
    const tub = { id: 'the_tub', x: FRONT.x, z: FRONT.z, reach: 1.5, arc: 1, label: 'The soaking box' };
    const world = { ...NOTHING_ROUND, interactables: [{ id: 'fire', x: stands.x, z: stands.z, reach: 3, arc: 7, label: 'The fire' }, tub] } as unknown as WalkableWorld;
    const player = createPlayer(vec3(stands.x, 0, stands.z), 0);
    const ritual = { gathering: { armful: [] }, rail: null } as unknown as RitualState;
    climbIn(player, 'the_tub', seat());
    step(player, 3);
    expect(offered(ritual, player, world)?.id).toBe('the_tub');
  });

  it('is quieter once they are in it than while they are getting in', () => {
    const player = createPlayer(vec3(stands.x, 0, stands.z), 0);
    climbIn(player, 'the_tub', seat());
    step(player, 1);
    const splashing = player.disturbance;
    expect(splashing).toBeGreaterThan(0.2);
    step(player, 12);
    expect(player.disturbance).toBeLessThan(0.05);
    expect(player.stillnessSeconds).toBeGreaterThan(3);
  });
});
