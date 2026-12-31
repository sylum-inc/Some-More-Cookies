/**
 * A hand held up to a fire, and what answers it.
 *
 * "The fire throws hard-edged shadows forty feet across bare rock. A hand
 * becomes a two-storey animal."
 */

import { describe, expect, it } from 'vitest';
import {
  BEATS,
  CHORUS_S,
  GET_UP,
  HELD_WITHIN,
  PRESS_S,
  PUPPETS,
  Rng,
  arrive,
  canCallOut,
  createPlayer,
  createRitual,
  createShadowPlay,
  createWorld,
  drainShadowPlayEvents,
  lowerHands,
  moveHands,
  offered,
  pushHands,
  putHandsDown,
  putHandsUp,
  raiseHands,
  setPresence,
  stepRitual,
  stepShadowPlay,
  stopWorking,
  takeTorchFromLog,
  vec3,
  whyNoShadows,
  workHands,
  type ActivityWindow,
  type Puppet,
  type RitualState,
  type ShadowPlayConditions,
  type ShadowPlayEvent,
  type ShadowPlayState,
} from '../src/index.js';

const EVENING: ShadowPlayConditions = { lit: true, near: true, fair: true };
const STEP = 1 / 60;

interface Sitting {
  readonly play: ShadowPlayState;
  readonly told: ShadowPlayEvent[];
  /** This many seconds of it, or until something. Says how long that was. */
  readonly run: (seconds: number, around?: Partial<ShadowPlayConditions>, until?: () => boolean) => number;
  /** Holds it for so long, and lets go. */
  readonly hold: (seconds: number) => void;
  /** Presses it until it is that. */
  readonly be: (who: Puppet) => void;
}
function sitting(seed = 'one'): Sitting {
  const rng = new Rng(seed);
  const play = createShadowPlay(1);
  const told: ShadowPlayEvent[] = [];
  const run: Sitting['run'] = (seconds, around = {}, until = () => false) => {
    let t = 0;
    for (; t < seconds && !until(); t += STEP) {
      stepShadowPlay(play, { ...EVENING, ...around }, STEP, rng);
      told.push(...drainShadowPlayEvents(play));
    }
    return t;
  };
  const hold = (seconds: number): void => {
    workHands(play);
    run(seconds);
    stopWorking(play);
  };
  const be = (who: Puppet): void => {
    for (let i = 0; i < PUPPETS.length && play.being !== who; i++) hold(PRESS_S / 3);
  };
  raiseHands(play);
  run(STEP);
  return { play, told, run, hold, be };
}
const kinds = (told: readonly ShadowPlayEvent[]): string[] => told.map(({ kind }) => kind);
const answered = (told: readonly ShadowPlayEvent[]): number => kinds(told).filter((kind) => kind === 'answered').length;

describe('what a hand can be', () => {
  it('is a hand, and then a press at a time each of the others, and round again', () => {
    const { play, told, hold, run } = sitting();
    const been: (Puppet | null)[] = [play.being];
    for (let i = 0; i < PUPPETS.length; i++) {
      hold(PRESS_S / 2);
      been.push(play.being);
    }
    run(STEP);
    expect(been).toEqual(['hand', 'coyote', 'hare', 'bird', 'hand']);
    // Each of them is only new once.
    expect(told.flatMap((event) => (event.kind === 'became' ? [event.first] : []))).toEqual([true, true, true, true, false]);
    expect(play.made).toEqual(PUPPETS);
  });

  it('does what that one does for as long as it is held, and stays that one', () => {
    const { play, told, be, run } = sitting();
    be('hare');
    workHands(play);
    run(1);
    expect(play.worked).toBeGreaterThan(0.95);
    stopWorking(play);
    run(1);
    expect(play).toMatchObject({ being: 'hare', heldS: null });
    expect(play.worked).toBeLessThan(0.05);
    expect(told.at(-1)).toMatchObject({ kind: 'worked', who: 'hare' });
  });

  it('beats its wings, if it has any', () => {
    const { play, be, run } = sitting();
    be('bird');
    workHands(play);
    let [turns, was, going] = [0, play.worked, 0];
    for (let t = 0; t < 4; t += STEP) {
      run(STEP);
      const is = Math.sign(play.worked - was);
      if (is !== 0 && is !== going) turns += 1;
      [was, going] = [play.worked, is || going];
    }
    // Down and up again is two.
    expect(turns).toBeGreaterThan(4 * BEATS * 2 - 3);
    expect(turns).toBeLessThan(4 * BEATS * 2 + 3);
  });

  it('is not made anything else of by a finger that slid, or was taken away', () => {
    const { play, told, run } = sitting();
    workHands(play);
    run(PRESS_S / 2);
    stopWorking(play, false);
    run(0.5);
    expect(play).toMatchObject({ being: 'hand', heldS: null });
    expect(kinds(told)).toEqual(['up', 'became']);
  });

  it('can be moved about, as far as an arm goes', () => {
    const { play, run } = sitting();
    moveHands(play, 0.05, -0.02);
    expect([play.across, play.up]).toEqual([0.05, -0.02]);
    moveHands(play, 9, 9);
    expect([play.across, play.up]).toEqual([HELD_WITHIN.across, HELD_WITHIN.up]);
    moveHands(play, -9, -9);
    expect([play.across, play.up]).toEqual([-HELD_WITHIN.across, -HELD_WITHIN.down]);
    // A key takes it there in its own time, and no further once it is let go.
    pushHands(play, 1, 1);
    run(0.5);
    const { across, up } = play;
    expect(across).toBeGreaterThan(-HELD_WITHIN.across + 0.05);
    expect(across).toBeLessThan(0);
    pushHands(play, 0, 0);
    run(0.5);
    expect([play.across, play.up]).toEqual([across, up]);
  });

  it('is put down, and picked up again where it was the first time', () => {
    const { play, told, be, run } = sitting();
    be('bird');
    moveHands(play, 0.2, 0.1);
    pushHands(play, 1, 0);
    lowerHands(play);
    lowerHands(play);
    run(1);
    expect(play).toMatchObject({ being: null, push: { across: 0, up: 0 } });
    expect(kinds(told).filter((kind) => kind === 'down')).toHaveLength(1);
    // There is nothing to press, slide or let go of.
    workHands(play);
    moveHands(play, 0.1, 0.1);
    stopWorking(play);
    expect(play).toMatchObject({ being: null, heldS: null, across: 0.2 });
    expect(raiseHands(play)).toBe(true);
    expect(raiseHands(play), 'they are up').toBe(false);
    expect(play).toMatchObject({ being: 'hand', across: 0, up: 0, worked: 0 });
  });

  it('comes down by itself when there is nothing to see it by, or nobody sitting there', () => {
    for (const [around, kind] of [[{ lit: false }, 'dark'], [{ near: false }, 'down']] as const) {
      const { play, told, run } = sitting();
      run(0.2, around);
      expect(play.being, kind).toBeNull();
      expect(kinds(told)).toEqual(['up', 'became', kind]);
    }
  });
});

describe('the real ones', () => {
  it.each(['one', 'two', 'three', 'four', 'five'])('take it up a moment after the mouth has shut: %s', (seed) => {
    const { play, told, be, hold, run } = sitting(seed);
    be('coyote');
    hold(1.5);
    const waited = run(6, {}, () => answered(told) > 0);
    expect(waited).toBeGreaterThan(1.2);
    expect(waited).toBeLessThan(2.6);
    expect(told.at(-1)).toMatchObject({ kind: 'answered', first: true });
    expect(play.answers).toBe(1);
  });

  it('do not for as long as it is still open, or for a bark, or for a hare', () => {
    const { play, told, be, run } = sitting();
    be('coyote');
    workHands(play);
    run(8);
    expect(answered(told), 'while it is singing').toBe(0);
    stopWorking(play);
    run(4);
    expect(answered(told)).toBe(1);

    const other = sitting();
    other.be('coyote');
    other.hold(0.5);
    other.run(5);
    other.be('hare');
    other.hold(2);
    other.run(5);
    other.be('hand');
    other.hold(2);
    other.run(5);
    expect(answered(other.told)).toBe(0);
  });

  it('have it to themselves while they are at it, and are not to be had again for a while', () => {
    const { play, told, be, hold, run } = sitting();
    be('coyote');
    hold(1.5);
    run(6, {}, () => answered(told) > 0);
    run(1.5);
    expect(play.hush, 'nothing else says anything').toBeGreaterThan(0.95);
    run(CHORUS_S - 2);
    expect(play.hush).toBeGreaterThan(0.95);
    hold(1.5);
    run(20);
    expect(play.hush).toBeLessThan(0.2);
    expect(answered(told)).toBe(1);
    run(30);
    hold(1.5);
    run(4);
    expect(answered(told)).toBe(2);
    expect(told.at(-1)).toMatchObject({ first: false });
  });

  it('are not out in the rain', () => {
    const { play, told, be, run } = sitting();
    be('coyote');
    workHands(play);
    run(1.5, { fair: false });
    stopWorking(play);
    run(10, { fair: false });
    // And it clearing up does not bring them out to what was sung before.
    run(10);
    expect(answered(told)).toBe(0);
  });

  it('that live in the brush are not about for a good while after that bird', () => {
    const { play, told, be, hold, run } = sitting();
    be('bird');
    hold(0.8);
    expect(kinds(told), 'which was hardly up').not.toContain('hid');
    hold(2);
    expect(kinds(told).filter((kind) => kind === 'hid')).toHaveLength(1);
    expect(play.hush).toBeGreaterThan(0.9);
    // It goes on being there, and there is nobody else to frighten.
    hold(6);
    run(5);
    hold(3);
    expect(kinds(told).filter((kind) => kind === 'hid')).toHaveLength(1);
    run(30);
    expect(play.hush, 'the first cricket').toBeLessThan(0.1);
    run(15);
    hold(2);
    expect(kinds(told).filter((kind) => kind === 'hid')).toHaveLength(2);
  });

  it('are the same twice', () => {
    const once = (): unknown => {
      const { told, be, hold, run } = sitting('again');
      be('coyote');
      hold(1);
      run(5);
      be('bird');
      hold(2);
      run(5);
      return told;
    };
    expect(once()).toEqual(once());
  });
});

describe('by the fire at a campsite that says so', () => {
  const BUTTE = { id: 'the_butte', label: 'The butte', kind: 'natural', note: 'A butte.' } as const;
  const mesa = ({ shadows = true, hour = 'deep-night' }: { shadows?: boolean; hour?: ActivityWindow } = {}): RitualState => {
    const ritual = createRitual({
      campsiteSeed: 'hollow',
      environmentId: 'lantern_mesa',
      startWindow: hour,
      world: { landmarks: [BUTTE], ...(shadows ? { shadowPlay: { at: BUTTE.id, kept: 'your own hand, singing like a coyote' } } : {}) },
    });
    arrive(ritual);
    setPresence(ritual, { position: vec3(1.8, 0, 0.8) });
    stepRitual(ritual);
    return ritual;
  };
  const run = (ritual: RitualState, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) stepRitual(ritual);
  };

  it('is thrown towards whatever there is nothing in front of', () => {
    const { shadowPlay, landmarks } = mesa();
    const { x, z } = landmarks.find(({ id }) => id === BUTTE.id)!;
    expect(shadowPlay!.toward).toBeCloseTo(Math.atan2(z, x), 6);
    expect(mesa({ shadows: false }).shadowPlay).toBeNull();
  });

  it('wants a fire, a night, and nothing in their hands', () => {
    expect(whyNoShadows(mesa())).toBeNull();
    expect(whyNoShadows(mesa({ shadows: false }))).toBe('nowhere');
    expect(whyNoShadows(mesa({ hour: 'midday' }))).toBe('daylight');

    const out = mesa();
    setPresence(out, { position: vec3(6, 0, 2) });
    expect(whyNoShadows(out)).toBe('nowhere');

    const cold = mesa();
    cold.fire.flame = 0.1;
    expect(whyNoShadows(cold)).toBe('flame');
    expect(putHandsUp(cold)).toBe(false);

    const armful = mesa();
    armful.gathering.armful.push({} as never);
    expect(whyNoShadows(armful)).toBe('busy');
  });

  it('puts the light out that would be all there was to see, and lighting it again is the end of it', () => {
    const ritual = mesa();
    takeTorchFromLog(ritual);
    expect(ritual.torch.on).toBe(true);
    expect(putHandsUp(ritual)).toBe(true);
    expect(ritual.torch).toMatchObject({ on: false, held: true });
    run(ritual, 0.2);
    expect(ritual.shadowPlay!.being).toBe('hand');
    ritual.torch.on = true;
    run(ritual, 0.1);
    expect(ritual.shadowPlay!.being).toBeNull();
  });

  it('goes on in less light than it takes to begin', () => {
    const ritual = mesa();
    putHandsUp(ritual);
    const lasts = (flame: number): boolean => {
      // Not a step of the fire, which would have something to say about it.
      ritual.fire.flame = flame;
      stepRitual(ritual);
      return ritual.shadowPlay!.being !== null;
    };
    expect(lasts(0.2)).toBe(true);
    ritual.fire.flame = 0.2;
    expect(whyNoShadows(ritual), 'which nobody would sit down to').toBe('flame');
    expect(lasts(0.02)).toBe(false);
    expect(ritual.shadowPlayEvents.at(-1)).toMatchObject({ kind: 'dark' });
  });

  it('leaves nothing else to do with their hands but get up', () => {
    const ritual = mesa();
    const player = createPlayer(vec3(-0.63, 0, -0.75), 3.8);
    const world = createWorld({ seed: 7, amplitude: 0 });
    putHandsUp(ritual);
    expect(offered(ritual, player, world)).toBe(GET_UP);
    expect(canCallOut(ritual)).toBe(false);
    putHandsDown(ritual);
    expect(offered(ritual, player, world)?.id).not.toBe(GET_UP.id);
  });

  it('is something to have done, the first time that anything answers', () => {
    const ritual = mesa();
    putHandsUp(ritual);
    const play = ritual.shadowPlay!;
    const sing = (): void => {
      if (play.being === 'hand') {
        workHands(play);
        stopWorking(play);
      }
      workHands(play);
      run(ritual, 1.2);
      stopWorking(play);
      run(ritual, 3);
    };
    const kept = (): string[] => ritual.traces.filter(({ id }) => id === `thrown-at:${BUTTE.id}`).map((trace) => JSON.stringify(trace));
    expect(kept()).toHaveLength(0);
    sing();
    expect(kinds(ritual.shadowPlayEvents)).toContain('answered');
    expect(kept()).toEqual([expect.stringContaining('your own hand, singing like a coyote')]);
    play.againS = 0;
    sing();
    expect(answered(ritual.shadowPlayEvents)).toBe(2);
    expect(kept()).toHaveLength(1);
  });

  it('is over when they walk away from it', () => {
    const ritual = mesa();
    putHandsUp(ritual);
    setPresence(ritual, { position: vec3(5, 0, 3) });
    run(ritual, 0.1);
    expect(ritual.shadowPlay!.being).toBeNull();
  });
});
