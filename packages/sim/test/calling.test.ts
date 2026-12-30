import { describe, expect, it } from 'vitest';
import {
  BREATH_S,
  CLAP_S,
  Rng,
  askedFor,
  beginCall,
  bendCall,
  createCalling,
  endCall,
  likenessOf,
  sounding,
  stepCalling,
  vec3,
  type CallingConditions,
  type CallingEvent,
  type CallingPlace,
  type CallingState,
} from '../src/index.js';

const DT = 1 / 60;
const LAKE: CallingPlace = {
  activityId: 'loon-answering',
  at: 'water-edge',
  echoes: [{ afterS: 2.5, level: 0.3, darker: 0.4, voice: 'your own voice', clap: 'a slap' }],
  answered: { by: 'loon', asks: 'loon_far', far: 'a long way off', near: 'right there' },
};
const SLOT: CallingPlace = {
  activityId: 'echo-calling',
  at: 'the_slot',
  echoes: [{ afterS: 0.4, level: 0.6, darker: 0.1 }, { afterS: 1.6, level: 0.3, darker: 0.6, voice: 'twice', clap: 'twice' }],
};
const STILL_NIGHT: CallingConditions = {
  awake: true,
  near: null,
  far: vec3(400, 0, 0),
  windSpeed: 0.4,
  precipitation: 0,
  noise: 0,
  flame: 0.2,
  mightCome: true,
};

function run(calling: CallingState, seconds: number, now: Partial<CallingConditions> = {}, rng = new Rng(7)): CallingEvent[] {
  for (let t = 0; t < seconds; t += DT) stepCalling(calling, { ...STILL_NIGHT, ...now }, DT, rng);
  return calling.events;
}

/** A wail, as near as anybody gets with their hands. */
function wail(calling: CallingState, now: Partial<CallingConditions> = {}, rng = new Rng(7)): void {
  beginCall(calling);
  run(calling, CLAP_S + 0.5, now, rng);
  bendCall(calling, 1);
  run(calling, 0.9, now, rng);
  bendCall(calling, 0.1);
  run(calling, 0.6, now, rng);
  endCall(calling);
  run(calling, DT, now, rng);
}

const kinds = (calling: CallingState): string[] => calling.events.map(({ kind }) => kind);

describe('calling out', () => {
  it('is a clap if it is let go at once, and a note if it is held', () => {
    const clap = createCalling(SLOT);
    beginCall(clap);
    run(clap, 0.1);
    endCall(clap);
    run(clap, DT);
    expect(kinds(clap)).toEqual(['clap']);

    const note = createCalling(SLOT);
    beginCall(note);
    run(note, 0.15);
    expect(sounding(note), 'before anybody can tell').toBe(false);
    run(note, 0.2);
    expect(sounding(note)).toBe(true);
    expect(kinds(note)).toEqual(['note']);
    endCall(note);
    run(note, DT);
    expect(kinds(note)).toEqual(['note', 'sung']);
    expect(sounding(note)).toBe(false);
  });

  it('is still one clap when it is let go before the world has moved at all', () => {
    const calling = createCalling(SLOT);
    beginCall(calling);
    endCall(calling);
    run(calling, 0.1);
    expect(kinds(calling)).toEqual(['clap']);
  });

  it('comes back as often as the place sends it, and when', () => {
    for (const hold of [0.05, 1.2]) {
      const calling = createCalling(SLOT);
      beginCall(calling);
      run(calling, hold);
      endCall(calling);
      run(calling, 3);
      const began = calling.events[0]!;
      const back = calling.events.flatMap((event) => (event.kind === 'returned' ? [event] : []));
      expect(back.map(({ which, clap }) => [which, clap])).toEqual([[0, hold < CLAP_S], [1, hold < CLAP_S]]);
      expect(back[0]!.at - began.at).toBeCloseTo(0.4, 1);
      expect(back[1]!.at - began.at).toBeCloseTo(1.6, 1);
    }
  });

  it('runs out of breath by itself', () => {
    const calling = createCalling(SLOT);
    beginCall(calling);
    run(calling, BREATH_S + 1);
    expect(kinds(calling)).toContain('sung');
    expect(calling.heldS).toBeNull();
  });

  it('knows a wail from a hoot, a hum and a cough', () => {
    const good = likenessOf(1.8, 0, 0.9, 0.6);
    expect(good).toBeGreaterThan(0.95);
    expect(likenessOf(1.8, 0, 0, null), 'flat').toBeLessThan(0.3);
    expect(likenessOf(0.5, 0, 0.9, 0.2), 'over before it began').toBeLessThan(0.1);
    expect(likenessOf(1.8, 0, 0.9, 0.02), 'high from the start').toBeLessThan(good * 0.6);
    expect(likenessOf(6, 0, 0.9, 2), 'on and on').toBeLessThan(0.1);
  });
});

/** Of twenty calls on twenty nights, how many were answered. */
function answeredOf(now: Partial<CallingConditions>, call: (calling: CallingState, rng: Rng) => void): number {
  let answered = 0;
  for (let night = 0; night < 20; night++) {
    const calling = createCalling(LAKE);
    const rng = new Rng(1000 + night * 77);
    call(calling, rng);
    run(calling, 8, now, rng);
    if (kinds(calling).includes('answered')) answered += 1;
  }
  return answered;
}

describe('a loon', () => {
  const flat = (now: Partial<CallingConditions>) => (calling: CallingState, rng: Rng) => {
    beginCall(calling);
    run(calling, 2, now, rng);
    endCall(calling);
    run(calling, DT, now, rng);
  };
  const well = (now: Partial<CallingConditions>) => (calling: CallingState, rng: Rng) => wail(calling, now, rng);

  it('answers a good one nearly always and a bad one now and then', () => {
    expect(answeredOf({}, well({}))).toBeGreaterThanOrEqual(15);
    const bad = answeredOf({}, flat({}));
    expect(bad).toBeGreaterThan(1);
    expect(bad).toBeLessThan(12);
  });

  it.each([
    ['by day', { awake: false }],
    ['in the rain', { precipitation: 0.6 }],
    ['in half a gale', { windSpeed: 7 }],
    ['over the radio', { noise: 0.8 }],
  ])('says nothing %s', (_, now) => {
    expect(answeredOf(now, well(now))).toBe(0);
  });

  it('waits for your own voice to have come back first', () => {
    const calling = createCalling(LAKE);
    wail(calling);
    const sung = calling.events.find(({ kind }) => kind === 'sung')!;
    run(calling, 9);
    const answer = calling.events.find(({ kind }) => kind === 'answered')!;
    expect(answer.at - sung.at).toBeGreaterThan(2.5);
    expect(answer.at - sung.at).toBeLessThan(5);
  });

  it('answers from where it is, if there is one there', () => {
    const calling = createCalling(LAKE);
    const near = vec3(11, -0.16, 14);
    wail(calling, { near });
    run(calling, 9, { near });
    const answer = calling.events.find((event) => event.kind === 'answered');
    expect(answer).toMatchObject({ near: true, from: near });
  });

  it('quiets everything else, and everything else comes back slowly', () => {
    const calling = createCalling(LAKE);
    wail(calling);
    run(calling, 2);
    expect(calling.hush).toBe(0);
    run(calling, 5);
    expect(calling.hush).toBeGreaterThan(0.9);
    run(calling, 10);
    expect(calling.hush).toBeGreaterThan(0.2);
    run(calling, 40);
    expect(calling.hush).toBeLessThan(0.05);
  });

  it('answers one that has just called sooner than it answers you', () => {
    const asked = (calling: CallingState, rng: Rng): void => {
      askedFor(calling, vec3(300, 0, 200));
      flat({})(calling, rng);
    };
    expect(answeredOf({}, asked)).toBeGreaterThan(answeredOf({}, flat({})));
  });

  it('makes up its mind to come after several good ones on a still night by a low fire, and at no other time', () => {
    const after = (now: Partial<CallingConditions>, call: (calling: CallingState, rng: Rng) => void): number => {
      const calling = createCalling(LAKE);
      const rng = new Rng(99);
      let most = 0;
      for (let i = 0; i < 5; i++) {
        call(calling, rng);
        most = Math.max(most, calling.drawn);
        run(calling, 25, now, rng);
      }
      return most;
    };
    expect(after({}, well({}))).toBe(1);
    expect(after({}, flat({}))).toBe(0);
    for (const now of [{ flame: 0.9 }, { mightCome: false }, { windSpeed: 3.8 }]) expect(after(now, well(now))).toBe(0);
  });

  it('says the same thing twice to the same evening', () => {
    const evening = (): CallingEvent[] => {
      const calling = createCalling(LAKE);
      const rng = new Rng(5);
      for (let i = 0; i < 3; i++) {
        wail(calling, {}, rng);
        run(calling, 20, {}, rng);
      }
      return calling.events;
    };
    expect(evening()).toEqual(evening());
  });
});
