/**
 * A blade of grass between two thumbs.
 *
 * What it has to be is a thing there is a knack to: not the first time, not
 * never, and after that always. Somebody who listens gets it sooner than
 * somebody who only blows, and somebody who only blows gets it.
 */

import { describe, expect, it } from 'vitest';
import {
  Rng,
  HAS_IT_S,
  HOLDS_S,
  JUST_RIGHT,
  PICK_S,
  PUFF_S,
  SIM_DT,
  WHISTLING,
  arrive,
  blowOn,
  blowOnGrass,
  canWhistle,
  createRitual,
  createWhistle,
  drainWhistleEvents,
  hasDrawn,
  lieBack,
  nearEnough,
  noteOf,
  pullBlade,
  pullTheBlade,
  pushBlade,
  setPresence,
  stepRitual,
  stepWhistle,
  stopBlowing,
  stopWhistling,
  vec3,
  type Blown,
  type RitualState,
  type WhistleConditions,
  type WhistleEvent,
  type WhistleState,
} from '../src/index.js';

const NOW: WhistleConditions = { free: true, speed: 0, mightCome: false, looking: null, noise: 0 };

/** So much of it, and everything that came of that. */
function goes(whistle: WhistleState, seconds: number, now: Partial<WhistleConditions> = {}, rng = new Rng(3), each?: () => void): WhistleEvent[] {
  const said: WhistleEvent[] = [];
  for (let t = 0; t < seconds; t += SIM_DT) {
    each?.();
    stepWhistle(whistle, { ...NOW, ...now }, SIM_DT, rng);
    said.push(...drainWhistleEvents(whistle));
  }
  return said;
}

/** One go at it, as tight as this or as tight as it was, and what it came to. */
function blows(whistle: WhistleState, { at, seconds = 1.6, now = {} }: { at?: number; seconds?: number; now?: Partial<WhistleConditions> } = {}): { came: Blown | null; said: WhistleEvent[] } {
  blowOn(whistle);
  if (at !== undefined) pullBlade(whistle, at - whistle.pulledTo);
  const said = goes(whistle, seconds + (whistle.readyS > 0 ? PICK_S : 0), now);
  stopBlowing(whistle);
  said.push(...goes(whistle, 0.5, now));
  return { came: said.flatMap((event) => (event.kind === 'blew' ? [event.came] : []))[0] ?? null, said };
}

const kinds = (said: readonly WhistleEvent[]): string[] => said.map(({ kind }) => kind);

describe('the first times', () => {
  it('has them pick one, and is not blown on until it is up between their thumbs', () => {
    const whistle = createWhistle();
    expect(blowOn(whistle)).toBe(true);
    expect(kinds(drainWhistleEvents(whistle))).toEqual(['picked']);
    // With that press still down there is no other.
    expect(blowOn(whistle)).toBe(false);
    goes(whistle, PICK_S * 0.8);
    expect(whistle.breath).toBe(0);
    goes(whistle, 0.6);
    expect(whistle.breath).toBeGreaterThan(0.9);
  });

  it('is only picked by a tap, and that is not a try', () => {
    const whistle = createWhistle();
    blowOn(whistle);
    goes(whistle, 0.1);
    stopBlowing(whistle);
    expect(kinds(goes(whistle, 2))).toEqual([]);
    expect(whistle).toMatchObject({ tries: 0, breath: 0 });
    expect(whistle.idleS).toBeGreaterThan(1);
  });

  it('flaps if it is too slack and hisses if it is too tight, and shakes when that is nearly it', () => {
    for (const [at, came] of [[0.1, 'flapped'], [0.3, 'flapped'], [0.98, 'hissed'], [JUST_RIGHT - 0.12, 'shook'], [JUST_RIGHT + 0.12, 'shook']] as const) {
      expect(blows(createWhistle(), { at }).came, String(at)).toBe(came);
    }
    // More, the nearer it is, which is all there is to go by.
    const shaken = [0.1, 0.3, 0.45, 0.55].map((at) => {
      const whistle = createWhistle();
      blows(whistle, { at });
      return whistle.most;
    });
    expect(shaken).toEqual([...shaken].sort((a, b) => a - b));
    expect(shaken[3]! - shaken[0]!).toBeGreaterThan(0.4);
  });

  it('squawks, and is gone, the first two times that it is just right', () => {
    const whistle = createWhistle();
    for (const _ of [1, 2]) {
      const { came, said } = blows(whistle, { at: JUST_RIGHT, seconds: 2 });
      expect(came).toBe('squawked');
      expect(kinds(said)).not.toContain('learned');
      // It has gone slack in their hands.
      expect(whistle.tight).toBeLessThan(JUST_RIGHT - 0.15);
      expect(whistle.spokenS).toBeLessThan(HAS_IT_S);
    }
    const { came, said } = blows(whistle, { at: JUST_RIGHT, seconds: 2 });
    expect(came).toBe('sounded');
    expect(kinds(said)).toContain('learned');
    expect(whistle.can).toBe(true);
  });

  it('comes to somebody who does nothing but blow, in five or six goes', () => {
    const whistle = createWhistle();
    let goesAtIt = 0;
    while (!whistle.can && goesAtIt < 20) {
      blows(whistle);
      goesAtIt++;
    }
    expect(goesAtIt).toBeGreaterThanOrEqual(5);
    expect(goesAtIt).toBeLessThanOrEqual(6);
  });

  it('comes to anybody, however slack or tight they have it, and to nobody at once', () => {
    for (let at = 0; at <= 1; at += 0.1) {
      const whistle = createWhistle();
      let goesAtIt = 0;
      while (!whistle.can && goesAtIt < 20) {
        blows(whistle, { at });
        goesAtIt++;
      }
      expect(goesAtIt, at.toFixed(1)).toBeGreaterThanOrEqual(3);
      expect(goesAtIt, at.toFixed(1)).toBeLessThanOrEqual(8);
    }
  });

  it('comes to somebody who goes looking for it with a key', () => {
    const whistle = createWhistle();
    let goesAtIt = 0;
    while (!whistle.can && goesAtIt < 20) {
      blowOn(whistle);
      // Up until it says something, and then as it is.
      goes(whistle, 2.4, {}, new Rng(3), () => pushBlade(whistle, whistle.speaks > 0.3 || whistle.slipped ? 0 : 1));
      pushBlade(whistle, 0);
      stopBlowing(whistle);
      goes(whistle, 0.4);
      goesAtIt++;
    }
    expect(goesAtIt).toBeLessThanOrEqual(4);
  });

  it('is easier every time, whatever came of the last one', () => {
    const near = Array.from({ length: 8 }, (_, tries) => nearEnough({ can: false, tries }));
    for (let i = 1; i < near.length; i++) expect(near[i]).toBeGreaterThanOrEqual(near[i - 1]!);
    expect(near[0]).toBeLessThan(0.06);
    expect(near.at(-1)).toBe(Infinity);
    // A puff at it is not a try.
    const whistle = createWhistle();
    blows(whistle, { at: 0.1 });
    expect(whistle.tries).toBe(1);
    blows(whistle, { at: 0.1, seconds: 0.15 });
    expect(whistle.tries).toBe(1);
  });
});

describe('and after that', () => {
  it('is a note every time, as high as it is tight', () => {
    const whistle = createWhistle(true);
    for (const at of [0, 0.3, 0.6, 1]) expect(blows(whistle, { at }).came, String(at)).toBe('sounded');
    expect(whistle.tries).toBe(0);
    const heard = [0, 0.25, 0.5, 0.75, 1].map(noteOf);
    for (let i = 1; i < heard.length; i++) expect(heard[i]! / heard[i - 1]!).toBeGreaterThan(1.2);
    expect(heard[0]).toBeGreaterThan(300);
    expect(heard.at(-1)).toBeLessThan(2000);
  });

  it('can be slid up and down while it sounds, and stays where it was left', () => {
    const whistle = createWhistle(true);
    blowOn(whistle);
    goes(whistle, PICK_S + 0.3);
    pullBlade(whistle, 0.5);
    goes(whistle, 0.5);
    expect(whistle.tight).toBeCloseTo(0.8, 1);
    expect(whistle.speaks).toBeGreaterThan(0.9);
    pullBlade(whistle, 5);
    goes(whistle, 0.5);
    expect(whistle.tight).toBeCloseTo(1, 1);
    stopBlowing(whistle);
    goes(whistle, 1);
    pullBlade(whistle, -1);
    goes(whistle, 1);
    expect(whistle.tight).toBeCloseTo(1, 1);
    // And from there, the next time.
    blowOn(whistle);
    pullBlade(whistle, -0.2);
    goes(whistle, 0.5);
    expect(whistle.tight).toBeCloseTo(0.8, 1);
  });

  it('goes on for as long as there is breath, and has to be pressed again for another', () => {
    const whistle = createWhistle(true);
    blowOn(whistle);
    const said = goes(whistle, PICK_S + PUFF_S + 4);
    expect(kinds(said).filter((kind) => kind === 'blew')).toHaveLength(1);
    expect(whistle.breath).toBeLessThan(0.05);
    expect(whistle.held).toBe(false);
    expect(blowOn(whistle)).toBe(true);
  });

  it('is let go of when they walk off, or have something else in their hands, or forget it', () => {
    const picked = (): WhistleState => {
      const whistle = createWhistle(true);
      blowOn(whistle);
      goes(whistle, 1.2);
      stopBlowing(whistle);
      goes(whistle, 1);
      expect(whistle.idleS).not.toBeNull();
      return whistle;
    };
    expect(kinds(goes(picked(), 0.1, { speed: 1.4 }))).toEqual(['dropped']);
    expect(kinds(goes(picked(), 0.1, { free: false }))).toEqual(['dropped']);
    expect(kinds(goes(picked(), HOLDS_S - 2))).not.toContain('dropped');
    expect(kinds(goes(picked(), HOLDS_S + 1))).toContain('dropped');
    // But they can walk along blowing on it.
    const whistle = picked();
    blowOn(whistle);
    expect(kinds(goes(whistle, 1.5, { speed: 1.4 }))).not.toContain('dropped');
    expect(whistle.speaks).toBeGreaterThan(0.9);
  });
});

describe('whoever hears it', () => {
  it('is always answered the first time, and not every time after that', () => {
    let answered = 0;
    for (let seed = 0; seed < 12; seed++) {
      const whistle = createWhistle(true);
      const rng = new Rng(seed);
      blowOn(whistle);
      goes(whistle, PICK_S + 1.5, {}, rng);
      stopBlowing(whistle);
      const said = goes(whistle, 3, {}, rng);
      expect(kinds(said), String(seed)).toContain('answered');
      // Not over the top of it.
      expect(said.find(({ kind }) => kind === 'answered')!.at - said.find(({ kind }) => kind === 'blew')!.at).toBeGreaterThan(1);
      goes(whistle, 30, {}, rng);
      blowOn(whistle);
      goes(whistle, PICK_S + 1.5, {}, rng);
      stopBlowing(whistle);
      if (kinds(goes(whistle, 3, {}, rng)).includes('answered')) answered++;
    }
    expect(answered).toBeGreaterThan(0);
    expect(answered).toBeLessThan(12);
  });

  it('says nothing to a squawk, or to anything it could not have heard', () => {
    const learning = createWhistle();
    expect(kinds(blows(learning, { at: JUST_RIGHT }).said.concat(goes(learning, 4)))).not.toContain('answered');
    const whistle = createWhistle(true);
    expect(kinds(blows(whistle, { now: { noise: 0.8 } }).said.concat(goes(whistle, 4)))).not.toContain('answered');
  });

  it('draws somebody who might come, in a few good long ones, and nobody at any other time', () => {
    const whistle = createWhistle(true);
    let long = 0;
    while (!hasDrawn(whistle) && long < 10) {
      blows(whistle, { seconds: 2.5, now: { mightCome: true } });
      long++;
    }
    expect(long).toBeGreaterThanOrEqual(2);
    expect(long).toBeLessThanOrEqual(3);
    const nobody = createWhistle(true);
    for (let i = 0; i < 6; i++) blows(nobody, { seconds: 2.5 });
    expect(hasDrawn(nobody)).toBe(false);
    // One, and then nothing for a good while, is not a thing being eaten.
    const once = createWhistle(true);
    blows(once, { seconds: 3, now: { mightCome: true } });
    goes(once, 150);
    blows(once, { seconds: 3, now: { mightCome: true } });
    expect(hasDrawn(once)).toBe(false);
  });

  it('says once that they have come', () => {
    const whistle = createWhistle(true);
    expect(goes(whistle, 5, { looking: 1.2 })).toEqual([expect.objectContaining({ kind: 'came', bearing: 1.2 })]);
    goes(whistle, 1);
    expect(kinds(goes(whistle, 1, { looking: 1.2 }))).toEqual(['came']);
    // And not to somebody who is still blowing. They look up when they have done.
    blowOn(whistle);
    goes(whistle, 1.2);
    expect(kinds(goes(whistle, 1, { looking: 1.2 }))).toEqual([]);
    stopBlowing(whistle);
    expect(kinds(goes(whistle, 1, { looking: 1.2 }))).toEqual(['blew', 'came']);
  });
});

// --- At a campsite ----------------------------------------------------------

const WORLD = {
  wildlife: [
    {
      id: 'coyote', label: 'Coyote', shyness: 0.75, curiosity: 0.7, window: ['deep-night', 'pre-dawn'] as const, attractedBy: ['quiet'] as const, repelledBy: ['voices'] as const,
      canPersist: true, investigatesObjects: true, traces: [], note: 'out there', haunt: { on: 'ground', offM: 38, pace: 1.6 } as const,
    },
  ],
  whistle: { brings: 'coyote', seen: 'It came to look.', kept: 'You can do it.' },
};

function outInTheGrass({ knacks = [], window = 'deep-night' }: { knacks?: readonly string[]; window?: 'deep-night' | 'midday' } = {}): RitualState {
  const ritual = createRitual({ campsiteSeed: 'grass', environmentId: 'sweetgrass_coulee', world: WORLD, startWindow: window, knacks });
  arrive(ritual);
  setPresence(ritual, { position: vec3(5, 0, 2), facing: 0.4, speed: 0 });
  ritual.wildlife.country = { world: { seed: 1, amplitude: 0, obstacles: [], interactables: [], radius: 60 } as never, places: [] };
  return ritual;
}

const runs = (ritual: RitualState, seconds: number): void => {
  for (let t = 0; t < seconds; t += SIM_DT) stepRitual(ritual, SIM_DT);
};
const goAt = (ritual: RitualState, seconds: number): void => {
  expect(blowOnGrass(ritual)).toBe(true);
  runs(ritual, seconds);
  stopWhistling(ritual);
  runs(ritual, 0.6);
};

describe('out in the grass', () => {
  it('can be done anywhere there is any, and nowhere there is none', () => {
    const ritual = outInTheGrass();
    expect(canWhistle(ritual)).toBe(true);
    // Trodden into the ground, by the fire. But there is some against the log.
    setPresence(ritual, { position: vec3(2, 0, 1) });
    expect(canWhistle(ritual)).toBe(false);
    setPresence(ritual, { seated: true });
    expect(canWhistle(ritual)).toBe(true);
    setPresence(ritual, { seated: false, position: vec3(9, 0, 1), places: ['water-edge'] });
    expect(canWhistle(ritual)).toBe(false);
    setPresence(ritual, { places: [] });
    expect(canWhistle(ritual)).toBe(true);
    lieBack(ritual);
    expect(canWhistle(ritual)).toBe(false);
    lieBack(ritual, false);
    // And with one already between their thumbs it does not matter where they are.
    blowOnGrass(ritual);
    setPresence(ritual, { position: vec3(1, 0, 1) });
    expect(canWhistle(ritual)).toBe(true);
    const elsewhere = createRitual({ campsiteSeed: 'grass', environmentId: 'pine_hollow', world: { wildlife: [] } });
    arrive(elsewhere);
    setPresence(elsewhere, { position: vec3(5, 0, 2) });
    expect(canWhistle(elsewhere)).toBe(false);
    expect(blowOnGrass(elsewhere)).toBe(false);
  });

  it('is kept: what they have learned is written down once, and they have it from the start the next time', () => {
    const ritual = outInTheGrass();
    for (let i = 0; i < 7; i++) goAt(ritual, 1.8);
    expect(ritual.whistle!.can).toBe(true);
    const kept = ritual.traces.filter(({ payload }) => payload['telling'] === 'You can do it.');
    expect(kept).toHaveLength(1);
    const again = outInTheGrass({ knacks: [WHISTLING] });
    goAt(again, 1.8);
    expect(again.whistleEvents.map(({ kind }) => kind)).not.toContain('learned');
    expect(again.whistleEvents).toContainEqual(expect.objectContaining({ kind: 'blew', came: 'sounded' }));
    expect(outInTheGrass({ knacks: ['some-other'] }).whistle!.can).toBe(false);
  });

  it('brings the coyote at its own hour, to where they are looking, and no nearer than it ever comes', () => {
    const ritual = outInTheGrass({ knacks: [WHISTLING] });
    for (let i = 0; i < 4 && !ritual.wildlife.animals.length; i++) goAt(ritual, 3.2);
    const [coyote] = ritual.wildlife.animals;
    expect(coyote?.species.id).toBe('coyote');
    runs(ritual, 8);
    expect(ritual.whistleEvents.filter(({ kind }) => kind === 'came')).toHaveLength(1);
    expect(ritual.traces.filter(({ payload }) => payload['telling'] === 'It came to look.')).toHaveLength(1);
    const { position, facing } = coyote!;
    const [dx, dz] = [position.x - 5, position.z - 2];
    expect(Math.hypot(dx, dz)).toBeGreaterThan(35);
    expect(Math.hypot(dx, dz)).toBeLessThan(46);
    expect(Math.abs(Math.atan2(dz, dx) - 0.4)).toBeLessThan(0.5);
    // And it is looking straight back.
    expect(Math.cos(facing - Math.atan2(-dz, -dx))).toBeGreaterThan(0.95);
    expect(coyote!.interest).toBeGreaterThan(0.9);
    // It does not stay all night.
    runs(ritual, 60);
    expect(ritual.wildlife.animals.some(({ phase }) => phase === 'watching')).toBe(false);
  });

  it('does not bring it in the middle of the day, or in the rain', () => {
    const day = outInTheGrass({ knacks: [WHISTLING], window: 'midday' });
    const wet = outInTheGrass({ knacks: [WHISTLING] });
    for (const ritual of [day, wet]) {
      for (let i = 0; i < 4; i++) {
        if (ritual === wet) ritual.weather.precipitation = 0.9;
        expect(blowOnGrass(ritual)).toBe(true);
        for (let t = 0; t < 3.2; t += SIM_DT) {
          if (ritual === wet) ritual.weather.precipitation = 0.9;
          stepRitual(ritual, SIM_DT);
        }
        stopWhistling(ritual);
        runs(ritual, 0.4);
      }
      expect(ritual.wildlife.animals.filter(({ way }) => way?.called)).toEqual([]);
    }
  });

  it('is taken higher by a slide, and lets a thing that is startled by noise know about it', () => {
    const ritual = outInTheGrass({ knacks: [WHISTLING] });
    blowOnGrass(ritual);
    runs(ritual, PICK_S + 0.2);
    const before = ritual.whistle!.tight;
    pullTheBlade(ritual, 0.4);
    runs(ritual, 0.5);
    expect(ritual.whistle!.tight - before).toBeGreaterThan(0.3);
    expect(ritual.wildlife.disturbance).toBeGreaterThan(0.1);
    expect(ritual.whistle!.loud).toBe(1);
  });
});
