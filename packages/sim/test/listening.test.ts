/**
 * An ear to a drystone wall.
 *
 * "Different courses of the drystone wall make different notes in different
 * winds. Move along it and the pitch changes. People will find one gap that
 * whistles and come back to it."
 */

import { describe, expect, it } from 'vitest';
import {
  alongWall,
  bentTo,
  besideWall,
  closeness,
  coverGap,
  createListening,
  drainListeningEvents,
  EAR,
  FOLD,
  fromWall,
  layWall,
  LEANS_AT,
  leftOf,
  listenThere,
  moveEar,
  pushEar,
  putEarTo,
  RUNS_ON,
  speaks,
  standsAt,
  stepListening,
  takeEarFrom,
  WALL,
  type ListeningEvent,
  type ListeningState,
} from '../src/listening.js';
import {
  arrive,
  canCallOut,
  createPlayer,
  createRitual,
  createWorld,
  fingerOverGap,
  isListening,
  leaveTheWall,
  listenAtWall,
  offered,
  setPresence,
  stepRitual,
  STRAIGHTEN_UP,
  vec3,
  type RitualState,
} from '../src/index.js';
import { Rng } from '../src/rng.js';

const DT = 1 / 60;
const wallOf = (seed: string) => layWall(new Rng(seed).split('wall'));
const SEEDS = ['hollow', 'camp-night', 'a third place', 'four', 'five', 'six', 'seven', 'eight'];

const run = (state: ListeningState, seconds: number, { near = true, there = true, windMs = 3 } = {}, rng = new Rng(1)): ListeningEvent[] => {
  const events: ListeningEvent[] = [];
  for (let t = 0; t < seconds; t += DT) {
    stepListening(state, { near, there, windMs }, DT, rng);
    events.push(...drainListeningEvents(state));
  }
  return events;
};
/** With their ear right at one of them. */
const listeningTo = (state: ListeningState, gap: number): void => {
  if (!state.ear) putEarTo(state);
  const { along, up } = state.wall.gaps[gap]!;
  Object.assign(state.ear!, { along, up });
};
const inReach = ({ gaps }: ReturnType<typeof layWall>): number[] => gaps.flatMap(({ along, up }, i) => (along > EAR.from && along < EAR.to && up > EAR.low - 0.05 && up < EAR.high + 0.05 ? [i] : []));

describe('the wall', () => {
  it('is the same wall every time it is the same campsite, and is not anybody else’s', () => {
    expect(wallOf('hollow')).toEqual(wallOf('hollow'));
    expect(wallOf('hollow').gaps).not.toEqual(wallOf('camp-night').gaps);
  });

  it('is stones lying on stones, with nothing left out', () => {
    for (const seed of SEEDS) {
      const { stones } = wallOf(seed);
      const courses = [...new Set(stones.map(({ up }) => up))].sort((a, b) => a - b);
      expect(courses.length, seed).toBe(8);
      let top = 0;
      for (const up of courses) {
        const row = stones.filter((stone) => stone.up === up);
        expect(up - row[0]!.high / 2, 'on the one under it').toBeCloseTo(top, 6);
        top = up + row[0]!.high / 2;
        // From before one end of what can be listened to, to after the other.
        expect(row[0]!.along - row[0]!.wide / 2).toBeLessThanOrEqual(-RUNS_ON);
        expect(row.at(-1)!.along + row.at(-1)!.wide / 2).toBeGreaterThan(WALL.long + RUNS_ON - 0.05);
        for (let i = 1; i < row.length; i++) {
          const [left, right] = [row[i - 1]!, row[i]!];
          const between = right.along - right.wide / 2 - (left.along + left.wide / 2);
          expect(between, `${seed}: a gap, and not a hole`).toBeGreaterThan(0.004);
          expect(between).toBeLessThan(0.034);
        }
      }
      expect(top).toBeCloseTo(WALL.high, 6);
    }
  });

  it('has bigger stones at the foot of it, and hardly ever a gap over a gap', () => {
    for (const seed of SEEDS) {
      const { stones, gaps } = wallOf(seed);
      const courses = [...new Set(stones.map(({ up }) => up))].sort((a, b) => a - b);
      const long = (up: number): number => {
        const row = stones.filter((stone) => stone.up === up);
        return row.reduce((sum, { wide }) => sum + wide, 0) / row.length;
      };
      expect(long(courses[0]!), seed).toBeGreaterThan(long(courses.at(-1)!) * 1.3);
      let over = 0;
      let all = 0;
      for (let i = 1; i < courses.length; i++) {
        const under = gaps.filter(({ up }) => up === courses[i - 1]);
        for (const gap of gaps.filter(({ up }) => up === courses[i])) {
          all += 1;
          if (under.some(({ along }) => Math.abs(along - gap.along) < 0.03)) over += 1;
        }
      }
      expect(over / all, seed).toBeLessThan(0.08);
    }
  });

  it('is lower at the foot than along the top, and changes at every gap', () => {
    for (const seed of SEEDS) {
      const { gaps, whistler } = wallOf(seed);
      const courses = [...new Set(gaps.map(({ up }) => up))].sort((a, b) => a - b);
      const middle = courses.map((up) => {
        const row = gaps.flatMap((gap, i) => (gap.up === up && i !== whistler ? [Math.log2(gap.hz)] : []));
        return row.reduce((sum, hz) => sum + hz, 0) / row.length;
      });
      for (let i = 1; i < middle.length; i++) expect(middle[i]!, `${seed}, course ${i}`).toBeGreaterThan(middle[i - 1]!);
      for (const up of courses) {
        const row = gaps.filter((gap) => gap.up === up);
        for (let i = 1; i < row.length; i++) expect(Math.abs(Math.log2(row[i]!.hz / row[i - 1]!.hz)) * 12, `${seed}: next door`).toBeGreaterThan(1.2);
      }
      // The wider it is the lower it is.
      const [low, high] = [gaps.reduce((a, b) => (a.hz < b.hz ? a : b)), gaps.filter((_, i) => i !== whistler).reduce((a, b) => (a.hz > b.hz ? a : b))];
      expect(low.wide).toBeGreaterThan(high.wide * 2);
      expect(low.hz).toBeGreaterThan(85);
      expect(high.hz).toBeLessThan(1000);
    }
  });

  it('has one that whistles, that an ear can get to, and that nobody begins at', () => {
    for (const seed of SEEDS) {
      const wall = wallOf(seed);
      const { along, up, hz } = wall.gaps[wall.whistler]!;
      expect(inReach(wall), seed).toContain(wall.whistler);
      expect(Math.hypot(along - LEANS_AT.along, up - LEANS_AT.up), seed).toBeGreaterThan(0.6);
      expect(hz, 'over all of the rest of it').toBeGreaterThan(Math.max(...wall.gaps.filter((_, i) => i !== wall.whistler).map((gap) => gap.hz)) * 1.2);
    }
  });
});

describe('where it is', () => {
  const folds = [0, 0.8, 2.4, -1.9].map((rotation) => ({ x: 3, z: -6, rotation }));

  it('is round the outside of the fold, and anywhere beside it knows how far along it is', () => {
    for (const fold of folds) {
      for (const [along, out] of [[0, 0], [1.4, 0.36], [2.9, 1.2], [-1, 0.1]] as const) {
        const there = fromWall(fold, besideWall(fold, along, out));
        expect(there.along).toBeCloseTo(along, 9);
        expect(there.out).toBeCloseTo(out, 9);
      }
    }
  });

  it('has the stones on their right, and the next of them ahead', () => {
    for (const fold of folds) {
      for (const along of [EAR.from, 1.3, EAR.to]) {
        const way = alongWall(fold, along);
        const from = besideWall(fold, along, 0.3);
        const step = (bearing: number) => fromWall(fold, { x: from.x + Math.cos(bearing) * 0.05, z: from.z + Math.sin(bearing) * 0.05 });
        expect(step(way).along, 'ahead is along towards the gap in the front').toBeLessThan(along - 0.045);
        // A bearing goes round to the right as it goes up.
        expect(step(way + Math.PI / 2).out, 'and to the right is into it').toBeCloseTo(0.25, 3);
      }
    }
  });

  it('looks at the fire from the far end of it', () => {
    // The fire is out in front of the gap, seven metres or so.
    const fold = { x: 0, z: -7.2, rotation: Math.PI / 2 };
    const at = standsAt(fold, EAR.to);
    const off = Math.atan2(-at.z, -at.x) - alongWall(fold, EAR.to);
    expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(0.2);
    expect(fromWall(fold, at).out, 'with room for a pair of shoulders').toBeGreaterThan(0.3);
    expect(FOLD.begins * FOLD.face, 'and the near end is not in the gap').toBeGreaterThan(2);
  });
});

describe('the wind in it', () => {
  it('gets the wide ones going first, and the tight ones only when it blows', () => {
    const wall = wallOf('hollow');
    const byPitch = wall.gaps.map((gap, i) => ({ i, hz: gap.hz })).filter(({ i }) => i !== wall.whistler).sort((a, b) => a.hz - b.hz);
    const [low, high] = [byPitch[0]!.i, byPitch.at(-1)!.i];
    // On a still night in the fog, and in a gale.
    expect(speaks(wall, low, 0.8)).toBeGreaterThan(0.5);
    expect(speaks(wall, high, 0.8)).toBeLessThan(0.05);
    expect(speaks(wall, high, 9)).toBeGreaterThan(0.8);
    expect(speaks(wall, low, 13), 'and it is lost in all the rest of that').toBeLessThan(speaks(wall, low, 3) * 0.6);
  });

  it('always has breath for the one that whistles', () => {
    const wall = wallOf('hollow');
    for (const windMs of [0.2, 1, 4, 14]) expect(speaks(wall, wall.whistler, windMs), `${windMs} m/s`).toBeGreaterThan(0.4);
  });

  it('is in one of them at a time, except that the whistler can be made out from the next stone', () => {
    const wall = wallOf('hollow');
    for (const i of inReach(wall)) {
      const { along, up } = wall.gaps[i]!;
      expect(closeness(wall, i, { along, up })).toBeCloseTo(1, 6);
      if (i !== wall.whistler) expect(closeness(wall, i, { along: along + 0.3, up })).toBeLessThan(0.02);
    }
    const { along, up } = wall.gaps[wall.whistler]!;
    const from = (off: number): number => closeness(wall, wall.whistler, { along: along + off, up });
    expect(from(0.35)).toBeGreaterThan(0.12);
    expect(from(0.7)).toBeGreaterThan(0.03);
    expect(from(1.4)).toBeLessThan(0.01);
    for (let off = 0; off < 1.4; off += 0.05) expect(from(off + 0.05), 'and it only gets louder on the way there').toBeLessThan(from(off));
  });

  it('goes up as a finger goes over it, and then there is none of it', () => {
    const wall = wallOf('hollow');
    const gap = wall.gaps[wall.whistler]!;
    expect(bentTo(gap, 0)).toBe(gap.hz);
    for (let t = 0; t < 1; t += 0.1) expect(bentTo(gap, t + 0.1)).toBeGreaterThan(bentTo(gap, t));
    expect(bentTo(gap, 0.8) / gap.hz, 'most of a fifth').toBeGreaterThan(1.35);
    expect(leftOf(0.6)).toBe(1);
    expect(leftOf(1)).toBe(0);
  });
});

describe('an ear to it', () => {
  it('goes to the near end first, and says what it is at once it has been there a moment', () => {
    const state = createListening(wallOf('hollow'));
    expect(state.ear).toBeNull();
    expect(putEarTo(state)).toBe(true);
    expect(putEarTo(state), 'it is there already').toBe(false);
    expect(state.ear).toEqual(LEANS_AT);
    const events = run(state, 0.2);
    expect(events.map(({ kind }) => kind)).toEqual(['leant']);
    listeningTo(state, inReach(state.wall)[2]!);
    expect(run(state, 3).filter(({ kind }) => kind === 'heard'), 'once').toHaveLength(1);
  });

  it('hears nothing until it has got there', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, inReach(state.wall)[2]!);
    expect(run(state, 4, { there: false }).map(({ kind }) => kind)).toEqual(['leant']);
    expect(run(state, 1).map(({ kind }) => kind)).toEqual(['heard']);
  });

  it('is taken along by a finger or by a key, as far as there is any wall', () => {
    const state = createListening(wallOf('hollow'));
    moveEar(state, 1, 1);
    expect(state.ear, 'there is nobody at it').toBeNull();
    putEarTo(state);
    moveEar(state, -0.5, 0.05);
    expect(state.ear!.along).toBeCloseTo(LEANS_AT.along - 0.5, 6);
    expect(state.ear!.up).toBeCloseTo(LEANS_AT.up + 0.05, 6);
    pushEar(state, -1, -1);
    run(state, 1);
    expect(state.ear!.along).toBeLessThan(LEANS_AT.along - 0.8);
    expect(state.ear!.up).toBeLessThan(LEANS_AT.up);
    run(state, 20);
    expect(state.ear).toEqual({ along: EAR.from, up: EAR.low });
    pushEar(state, 1, 1);
    run(state, 20);
    expect(state.ear).toEqual({ along: EAR.to, up: EAR.high });
  });

  it('comes along with a finger however slowly that goes', () => {
    // A finger is only heard from so many times a second, and it was being taken back to where it had been in between.
    for (const [every, seconds] of [[4, 2], [30, 4]] as const) {
      const state = createListening(wallOf('camp-night'));
      putEarTo(state);
      run(state, 2);
      const from = state.ear!.along;
      const moves = (seconds * 60) / every;
      for (let move = 0; move < moves; move++) {
        moveEar(state, (-0.2 * every) / 60, 0);
        for (let step = 0; step < every; step++) run(state, DT / 2);
      }
      expect(from - state.ear!.along).toBeCloseTo((0.2 * moves * every) / 60, 6);
    }
  });

  it('goes on to the next of them, however short a way it was taken, and never back to the one it was at', () => {
    for (const seed of SEEDS) {
      const state = createListening(wallOf(seed));
      putEarTo(state);
      run(state, 2);
      for (let i = 0; i < 5; i++) {
        const [was, at] = [state.gap, state.ear!.along];
        for (let k = 0; k < 6; k++) {
          moveEar(state, -0.02, 0);
          run(state, 0.03);
        }
        run(state, 3);
        expect(state.gap, `${seed} ${i}`).not.toBe(was);
        expect(at - state.ear!.along, `${seed} ${i}`).toBeGreaterThan(0);
        expect(at - state.ear!.along, `${seed} ${i}: and not the one after that`).toBeLessThan(0.6);
        // And there it stays.
        const there = { ...state.ear! };
        run(state, 3);
        expect(state.ear).toEqual(there);
      }
    }
  });

  it('mostly keeps to the course it is in, going along, and gets to the others by going up or down', () => {
    let [along, same] = [0, 0];
    for (const seed of SEEDS) {
      const state = createListening(wallOf(seed));
      putEarTo(state);
      run(state, 2);
      const from = state.ear!.up;
      for (let i = 0; i < 6; i++) {
        const was = state.wall.gaps[state.gap]!.up;
        for (let k = 0; k < 6; k++) moveEar(state, -0.02, 0);
        run(state, 3);
        along++;
        if (Math.abs(state.wall.gaps[state.gap]!.up - was) < 0.04) same++;
      }
      expect(Math.abs(state.ear!.up - from), `${seed}: no further up or down than the next course`).toBeLessThan(0.16);
      const at = state.ear!.along;
      for (let k = 0; k < 6; k++) moveEar(state, 0, -0.02);
      const { up } = state.ear!;
      run(state, 3);
      expect(state.ear!.up, seed).toBeLessThan(up + 0.02);
      expect(Math.abs(state.ear!.along - at), seed).toBeLessThan(0.25);
    }
    expect(same / along).toBeGreaterThan(0.8);
  });

  it('finds one of them once it is let alone, as there is nothing to hear in the middle of a stone', () => {
    for (const seed of SEEDS) {
      const state = createListening(wallOf(seed));
      putEarTo(state);
      const rng = new Rng(seed).split('anywhere');
      for (let i = 0; i < 12; i++) {
        moveEar(state, rng.range(-0.6, 0.4), rng.range(-0.3, 0.3));
        const events = run(state, 3);
        const { along, up } = state.wall.gaps[state.gap]!;
        const off = Math.hypot(state.ear!.along - along, state.ear!.up - up);
        // Right at it, or as near as an ear gets at either end of the wall.
        const { along: a, up: u } = state.ear!;
        if (off > 0.01) expect([a, u].some((at, k) => at === [EAR.from, EAR.low][k] || at === [EAR.to, EAR.high][k]), `${seed} ${i}`).toBe(true);
        if (off < 0.12) expect(state.said, `${seed} ${i}: something is said of it`).toBe(state.gap);
        expect(events.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('goes over to where it is pointed at, and stops there', () => {
    const state = createListening(wallOf('hollow'));
    listenThere(state, 1, 0.6);
    expect(state.to, 'there is nobody at it').toBeNull();
    putEarTo(state);
    const [to] = inReach(state.wall).filter((i) => state.wall.gaps[i]!.along < 1);
    const { along, up } = state.wall.gaps[to!]!;
    listenThere(state, along, up);
    run(state, 0.5);
    expect(state.ear!.along, 'on the way').toBeGreaterThan(along + 0.3);
    run(state, 3);
    expect(state).toMatchObject({ to: null, gap: to });
    expect(state.ear!.along).toBeCloseTo(along, 2);
    listenThere(state, 99, 99);
    run(state, 0.1);
    moveEar(state, 0, 0);
    expect(state.to, 'and somebody who takes it along instead is not taken there after all').toBeNull();
    listenThere(state, 99, 99);
    run(state, 6);
    expect(state.ear!.along).toBeGreaterThan(EAR.to - 0.2);
  });

  it('has something to hear wherever on it that is, and not only where there is a gap', () => {
    for (const seed of SEEDS) {
      const state = createListening(wallOf(seed));
      putEarTo(state);
      // Long enough for it to have been left alone, and settled.
      run(state, 4);
      for (const [along, up] of [[1.8, 0.77], [1.3, 0.5], [0.7, 0.9], [2.2, 0.35]] as const) {
        listenThere(state, along, up);
        const heard = run(state, 5).filter(({ kind }) => kind === 'heard' || kind === 'found');
        const { ear, gap, wall } = state;
        const where = `${seed}: ${along}, ${up}`;
        expect(heard.length, where).toBe(1);
        expect(Math.hypot(ear!.along - wall.gaps[gap]!.along, ear!.up - wall.gaps[gap]!.up), `${where}: and the ear is at it`).toBeLessThan(0.03);
        expect(Math.hypot(ear!.along - along, ear!.up - up), `${where}: which is not far from where they pointed`).toBeLessThan(0.3);
      }
    }
  });

  it('can make out which way the whistle is from within a stride of it, and from nowhere else', () => {
    for (const seed of SEEDS) {
      const state = createListening(wallOf(seed));
      const whistle = state.wall.gaps[state.wall.whistler]!;
      let [near, far] = [0, 0];
      for (const i of inReach(state.wall)) {
        if (i === state.wall.whistler) continue;
        listeningTo(state, i);
        const [heard] = run(state, 1.2).filter((event) => event.kind === 'heard');
        const gap = state.wall.gaps[state.gap]!;
        const past = heard?.kind === 'heard' ? heard.past : null;
        if (!past) continue;
        near++;
        expect(Math.sign(past.along) === Math.sign(whistle.along - gap.along) || Math.sign(past.up) === Math.sign(whistle.up - gap.up), `${seed} ${i}`).toBe(true);
        far = Math.max(far, Math.hypot(past.along, past.up));
      }
      expect(far, seed).toBeLessThan(0.9);
      expect(far, `${seed}: and they are told so well before they are on top of it`).toBeGreaterThan(0.5);
      expect(near / inReach(state.wall).length, `${seed}: from about half of them`).toBeGreaterThan(0.35);
      expect(near / inReach(state.wall).length, seed).toBeLessThan(0.65);
    }
  });

  it('says nothing about any of the ones it only goes past', () => {
    const state = createListening(wallOf('hollow'));
    putEarTo(state);
    run(state, 1);
    pushEar(state, -1, 0);
    // Quicker than anybody stops anywhere.
    const events: ListeningEvent[] = [];
    for (let t = 0; t < 1.5; t += DT) {
      moveEar(state, -0.02, 0);
      events.push(...run(state, DT / 2));
    }
    expect(events.filter(({ kind }) => kind === 'heard')).toEqual([]);
  });

  it('comes upon the one that whistles, and goes back to it the next time', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, state.wall.whistler);
    expect(run(state, 2).filter(({ kind }) => kind === 'found')).toMatchObject([{ first: true }]);
    takeEarFrom(state);
    expect(run(state, 0.5).map(({ kind }) => kind)).toEqual(['stood']);
    putEarTo(state);
    const { along, up } = state.wall.gaps[state.wall.whistler]!;
    expect(state.ear).toEqual({ along, up });
    expect(run(state, 2).filter(({ kind }) => kind === 'found')).toMatchObject([{ first: false }]);
  });

  it('is off it as soon as they have walked away', () => {
    const state = createListening(wallOf('hollow'));
    putEarTo(state);
    coverGap(state, true);
    run(state, 0.5);
    expect(run(state, 0.1, { near: false }).map(({ kind }) => kind)).toEqual(['stood']);
    expect(state).toMatchObject({ ear: null, finger: false, push: { along: 0, up: 0 } });
    run(state, 1);
    expect(state.covered, 'and so is the finger').toBe(0);
    coverGap(state, true);
    expect(state.finger, 'there is nobody at it').toBe(false);
  });
});

describe('a finger over it', () => {
  it('takes a moment to go right over, and stops it', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, inReach(state.wall)[0]!);
    run(state, 1);
    coverGap(state, true);
    run(state, 0.5);
    expect(state.covered).toBeGreaterThan(0.3);
    expect(state.covered).toBeLessThan(0.7);
    expect(run(state, 2).filter(({ kind }) => kind === 'stopped'), 'once').toHaveLength(1);
    coverGap(state, false);
    run(state, 0.5);
    expect(state.covered).toBe(0);
  });

  it('keeps them at that one for as long as it is over it, and right up to it', () => {
    const state = createListening(wallOf('hollow'));
    putEarTo(state);
    // Hardly there, or on the way to somewhere else altogether.
    for (const set of [() => moveEar(state, -0.05, 0.03), () => listenThere(state, 0.3, 0.4)]) {
      set();
      run(state, 0.1);
      coverGap(state, true);
      const { gap } = state;
      pushEar(state, -1, 0);
      moveEar(state, -0.4, 0);
      listenThere(state, 0.3, 0.4);
      run(state, 1.5);
      expect(state).toMatchObject({ gap, covered: 1 });
      const { along, up } = state.wall.gaps[gap]!;
      expect(Math.hypot(state.ear!.along - along, state.ear!.up - up)).toBeLessThan(0.05);
      pushEar(state, 0, 0);
      coverGap(state, false);
      run(state, 1);
    }
  });

  it('is a call, over the one that whistles, and is called back to by two of them', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, state.wall.whistler);
    run(state, 1);
    coverGap(state, true);
    const events = run(state, 12);
    const back = events.filter((event) => event.kind === 'answered');
    expect(back).toHaveLength(2);
    const [one, two] = back as [Extract<ListeningEvent, { kind: 'answered' }>, Extract<ListeningEvent, { kind: 'answered' }>];
    expect([one.second, two.second]).toEqual([false, true]);
    expect(two.farM, 'and one of them only heard the other').toBeGreaterThan(one.farM * 1.5);
    expect(two.at - one.at).toBeGreaterThan(2);
    // And not every time, or it would be a machine.
    coverGap(state, false);
    run(state, 1);
    coverGap(state, true);
    expect(run(state, 6).filter(({ kind }) => kind === 'answered')).toEqual([]);
    coverGap(state, false);
    run(state, 24);
    coverGap(state, true);
    expect(run(state, 8).filter(({ kind }) => kind === 'answered')).toHaveLength(2);
  });

  it('is nothing to anybody over one of the others, or for no longer than a tap', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, inReach(state.wall).find((i) => i !== state.wall.whistler)!);
    run(state, 1);
    coverGap(state, true);
    expect(run(state, 8).filter(({ kind }) => kind === 'answered')).toEqual([]);
    coverGap(state, false);
    listeningTo(state, state.wall.whistler);
    run(state, 1);
    coverGap(state, true);
    run(state, 0.2);
    coverGap(state, false);
    expect(run(state, 8).filter(({ kind }) => kind === 'answered')).toEqual([]);
  });

  it('is heard back from even if they have stood up since', () => {
    const state = createListening(wallOf('hollow'));
    listeningTo(state, state.wall.whistler);
    run(state, 1);
    coverGap(state, true);
    run(state, 0.8);
    takeEarFrom(state);
    expect(run(state, 10, { near: false }).filter(({ kind }) => kind === 'answered')).toHaveLength(2);
  });
});

describe('at a campsite with a wall and the wind', () => {
  const FELLS = { id: 'the_fold', label: 'The sheepfold', kind: 'built', stands: { from: 'across', outM: 7.2, roomM: 5, behindM: 4.8 }, note: 'A fold.' } as const;
  const KEPT = 'You listened at a wall.';
  const fells = (campsiteSeed = 'hollow', over: Partial<Parameters<typeof createRitual>[0]> = {}): RitualState => {
    const ritual = createRitual({
      campsiteSeed,
      environmentId: 'foxglove_fells',
      startWindow: 'deep-night',
      now: Date.parse('2026-06-12T22:00:00Z'),
      world: { landmarks: [FELLS], listening: { at: FELLS.id, kept: KEPT } },
      ...over,
    });
    arrive(ritual);
    stand(ritual, WALL.long / 2);
    stepRitual(ritual);
    return ritual;
  };
  const stand = (ritual: RitualState, along: number, out = 0): void => {
    const { x, z } = besideWall(ritual.landmarks[0]!, along, out);
    const at = out === 0 ? standsAt(ritual.landmarks[0]!, along) : { x, z };
    setPresence(ritual, { position: vec3(at.x, 0, at.z) });
  };
  const steps = (ritual: RitualState, seconds: number, walks = true): string[] => {
    const from = ritual.listeningEvents.length;
    for (let t = 0; t < seconds; t += DT) {
      // Their feet go along with their ear.
      if (walks && ritual.listening?.ear) stand(ritual, ritual.listening.ear.along);
      stepRitual(ritual);
    }
    return ritual.listeningEvents.slice(from).map(({ kind }) => kind);
  };

  it('is the same wall every time they come, and there is none where there is no fold', () => {
    expect(fells('hollow').listening!.wall).toEqual(fells('hollow', { startWindow: 'midday', now: Date.parse('2026-09-12T12:00:00Z') }).listening!.wall);
    expect(fells('hollow').listening!.wall).not.toEqual(fells('camp-night').listening!.wall);
    const elsewhere = createRitual({ campsiteSeed: 'hollow', environmentId: 'pine_hollow', world: { landmarks: [FELLS] } });
    expect(elsewhere.listening).toBeNull();
    expect(listenAtWall(elsewhere)).toBe(false);
    expect(isListening(elsewhere)).toBe(false);
  });

  it('is for somebody beside it with nothing else to do', () => {
    const away = fells();
    setPresence(away, { position: vec3(0.5, 0, 1.8) });
    expect(listenAtWall(away)).toBe(false);
    const armful = fells();
    armful.gathering.armful.push({} as never);
    expect(listenAtWall(armful)).toBe(false);
    const ritual = fells();
    expect(listenAtWall(ritual)).toBe(true);
    expect(isListening(ritual)).toBe(true);
    expect(steps(ritual, 3)).toEqual(['leant', 'heard']);
  });

  it('leaves nothing to do but straighten up, and walking off is that', () => {
    const ritual = fells();
    const player = createPlayer(vec3(), 0);
    const world = createWorld({ seed: 7, amplitude: 0 });
    listenAtWall(ritual);
    expect(offered(ritual, player, world)).toBe(STRAIGHTEN_UP);
    expect(canCallOut(ritual)).toBe(false);
    leaveTheWall(ritual);
    expect(offered(ritual, player, world)?.id).not.toBe(STRAIGHTEN_UP.id);
    listenAtWall(ritual);
    setPresence(ritual, { position: vec3(0, 0, 1) });
    expect(steps(ritual, 0.1, false)).toEqual(['leant', 'stood', 'leant', 'stood']);
    expect(isListening(ritual)).toBe(false);
  });

  it('is in the wind that there is tonight', () => {
    const ritual = fells();
    listenAtWall(ritual);
    steps(ritual, 0.1);
    expect(ritual.listening!.windMs).toBe(ritual.weather.windSpeed);
  });

  it('is something to have done, once, the first time they come upon the one that whistles', () => {
    const ritual = fells();
    const about = (): string[] => ritual.traces.filter(({ id }) => id === `whistles-at:${FELLS.id}`).map((trace) => JSON.stringify(trace));
    listenAtWall(ritual);
    steps(ritual, 2);
    expect(about()).toEqual([]);
    const { along, up } = ritual.listening!.wall.gaps[ritual.listening!.wall.whistler]!;
    listenThere(ritual.listening!, along, up);
    expect(steps(ritual, 5)).toContain('found');
    expect(about()).toEqual([expect.stringContaining(KEPT)]);
    leaveTheWall(ritual);
    listenAtWall(ritual);
    expect(steps(ritual, 2)).toContain('found');
    expect(about()).toHaveLength(1);
    fingerOverGap(ritual, true);
    expect(steps(ritual, 9).filter((kind) => kind === 'answered')).toHaveLength(2);
  });

  it('takes nothing from what happens to everybody else', () => {
    // A night with somebody at the wall is the same night.
    const [one, other] = [fells(), fells()];
    listenAtWall(one);
    steps(one, 20);
    for (let t = 0; t < 20; t += DT) {
      setPresence(other, { position: one.presence.position });
      stepRitual(other);
    }
    expect(one.weather).toEqual(other.weather);
    expect(one.place.heard).toEqual(other.place.heard);
  });
});
