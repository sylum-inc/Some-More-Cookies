/**
 * What takes place, and what is said about it.
 *
 * A campsite's file says that the light across the water goes out. It was said
 * to somebody who had sat still for long enough, with the light still on. So:
 * it happens, they have it in front of them, and then it is said.
 */

import { describe, expect, it } from 'vitest';
import { createDiscovery, createObservation, drainDiscoveryEvents, hasDiscovered, isTakingPlace, sinceBegan, stepDiscovery, type DiscoveryConfig, type DiscoveryEvent, type DiscoveryObservation, type DiscoveryState, type SecretDefinition } from '../src/discovery.js';
import type { HappeningSpec } from '../src/happening.js';
import { createRitual, setPresence, stepRitual } from '../src/ritual.js';
import { Rng } from '../src/rng.js';
import { SIM_DT } from '../src/types.js';

const LANTERN = 'the_lantern';
const secret = (happens: HappeningSpec, more: Partial<SecretDefinition> = {}): SecretDefinition => ({
  id: LANTERN,
  title: 'The lantern on the road',
  discovery: 'A single warm light moves along the road and does not stop.',
  telling: 'It passes, and the crickets pick up again.',
  channels: ['recurring-figures'],
  oneTime: false,
  leavesEvidence: null,
  rarity: 1,
  optional: true,
  gatesNothing: true,
  happens,
  ...more,
});

/** Somebody who has been sitting there for a good while. */
const sitting = (sees: readonly string[] | null, more: Partial<DiscoveryObservation> = {}): DiscoveryObservation => createObservation({ stillnessSeconds: 200, inSight: sees, ...more });
const made = (happens: HappeningSpec, more: Partial<SecretDefinition> = {}, config: Partial<DiscoveryConfig> = {}): DiscoveryState =>
  createDiscovery({ campsiteSeed: 1, secrets: [secret(happens, more)], visitIndex: 3, ...config });

interface Went {
  readonly state: DiscoveryState;
  readonly events: readonly (DiscoveryEvent & { readonly into: number | null })[];
}
/** So long of it, for somebody who sees that. What they see can change as it goes. */
function go(state: DiscoveryState, seconds: number, observation: DiscoveryObservation | ((since: number | null) => DiscoveryObservation)): Went {
  const rng = new Rng(7);
  const events: (DiscoveryEvent & { into: number | null })[] = [];
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    const into = sinceBegan(state, LANTERN);
    stepDiscovery(state, typeof observation === 'function' ? observation(into) : observation, SIM_DT, rng);
    for (const event of drainDiscoveryEvents(state)) events.push({ ...event, into: sinceBegan(state, LANTERN) });
  }
  return { state, events };
}
const kinds = ({ events }: Went): string[] => events.map(({ kind }) => kind);

describe('what takes place', () => {
  it('is there first, and is told when they have had it to see', () => {
    const went = go(made({ forS: 60, toldAtS: 58, seenS: 3 }), 200, sitting([LANTERN]));
    expect(kinds(went).slice(0, 3)).toEqual(['noticing', 'began', 'discovered']);
    const [, began, told] = went.events;
    expect(told!.at - began!.at).toBeGreaterThan(57);
    expect(told!.at - began!.at).toBeLessThan(59);
    expect(told!.telling).toBe('It passes, and the crickets pick up again.');
    // And then it is over.
    expect(sinceBegan(went.state, LANTERN)).toBeNull();
    expect(hasDiscovered(went.state, LANTERN)).toBe(true);
  });

  it('is not told to somebody who was looking the other way, and can happen to them again', () => {
    const missed = made({ forS: 60, toldAtS: 58, seenS: 3 });
    const went = go(missed, 400, sitting([]));
    expect(kinds(went)).toContain('began');
    expect(kinds(went)).not.toContain('discovered');
    expect(hasDiscovered(missed, LANTERN)).toBe(false);
    // Not straight away.
    const began = went.events.filter(({ kind }) => kind === 'began').map(({ at }) => at);
    for (let i = 1; i < began.length; i++) expect(began[i]! - began[i - 1]!).toBeGreaterThan(60 + 150);
    const later = go(missed, 600, sitting([LANTERN]));
    expect(kinds(later)).toContain('discovered');
  });

  it('waits until they are looking at what goes out', () => {
    const porch = made({ begins: 'in-sight', forS: 118, toldAtS: 5, seenS: 4 });
    const away = go(porch, 120, sitting([]));
    expect(kinds(away)).toEqual(['noticing']);
    expect(sinceBegan(porch, LANTERN)).toBeNull();
    const back = go(porch, 12, sitting([LANTERN]));
    expect(kinds(back)).toEqual(['began', 'discovered']);
    // It does not go out the moment that they turn round.
    expect(back.events[0]!.at - 120).toBeGreaterThan(1);
  });

  it('and until they are not, for what nobody sees arrive', () => {
    const fire = made({ begins: 'out-of-sight', toldAtS: 8, seenS: 6 });
    expect(kinds(go(fire, 45, sitting([LANTERN])))).toEqual(['noticing']);
    expect(kinds(go(fire, 3, sitting([])))).toEqual(['began']);
    // It is there for as long as it takes them to see it, and it is there afterwards.
    expect(kinds(go(fire, 300, sitting([])))).toEqual([]);
    expect(kinds(go(fire, 8, sitting([LANTERN])))).toEqual(['discovered']);
    expect(sinceBegan(fire, LANTERN)).toBeGreaterThan(300);
  });

  it('does not wait all evening for somebody who never looks away', () => {
    const fire = made({ begins: 'out-of-sight', toldAtS: 8, seenS: 6 });
    const { events } = go(fire, 120, sitting([LANTERN]));
    expect(events.map(({ kind }) => kind)).toEqual(['noticing', 'began', 'discovered']);
    // They sat there looking at it for a minute first.
    expect(events[1]!.at - events[0]!.at).toBeGreaterThan(60);
  });

  it('never begins in front of somebody, if nobody was there to do it', () => {
    const lamp = made({ begins: 'unseen', toldAtS: 3, seenS: 2.5 });
    expect(kinds(go(lamp, 1500, sitting([LANTERN])))).toEqual(['noticing']);
    // They look round at something, and look back.
    expect(kinds(go(lamp, 3, sitting([])))).toEqual(['began']);
    expect(kinds(go(lamp, 4, sitting([LANTERN])))).toEqual(['discovered']);
  });

  describe('in a fog, and for as long as there is one', () => {
    const CAIRN: HappeningSpec = { inWeather: ['fog'], begins: 'unseen', ends: 'unseen', toldAtS: 1.5, seenS: 1.5, strays: { what: 'the_cairn', onM: 10 } };
    const cairn = (): DiscoveryState => made(CAIRN, { channels: ['campsite-changes'] });
    const fog = (more: Partial<DiscoveryObservation> = {}): DiscoveryObservation => sitting([], { weatherKind: 'fog', stillnessSeconds: 0, ...more });
    const lifting = (more: Partial<DiscoveryObservation> = {}): DiscoveryObservation => fog({ weatherNext: 'overcast', ...more });
    const clear = (more: Partial<DiscoveryObservation> = {}): DiscoveryObservation => fog({ weatherKind: 'overcast', ...more });
    /** One that has begun. */
    const gone = (): DiscoveryState => {
      const state = cairn();
      expect(kinds(go(state, 60, fog()))).toEqual(['began']);
      return state;
    };

    it('begins, whatever they are doing, and nobody is told that staying does anything', () => {
      const walking = cairn();
      expect(kinds(go(walking, 300, clear()))).toEqual([]);
      expect(kinds(go(walking, 60, fog()))).toEqual(['began']);
      // And it does not count as something that is going on, which other things wait for.
      expect(isTakingPlace(walking)).toBe(false);
    });

    it('does not begin in front of anybody, though they would not know what it was', () => {
      const stood = cairn();
      expect(kinds(go(stood, 400, fog({ watched: [LANTERN] })))).toEqual([]);
      expect(kinds(go(stood, 3, fog()))).toEqual(['began']);
    });

    it('nor in what is left of the fog', () => {
      const late = cairn();
      go(late, 400, fog({ watched: [LANTERN] }));
      expect(late.happenings).toHaveLength(1);
      expect(kinds(go(late, 30, lifting()))).toEqual([]);
      expect(late.happenings).toHaveLength(0);
      // Nothing has happened, so there is nothing to have a rest from either.
      expect(kinds(go(late, 60, fog()))).toEqual(['began']);
    });

    it('is told when they have it in front of them, and goes on', () => {
      const there = gone();
      expect(kinds(go(there, 400, fog({ watched: [LANTERN] })))).toEqual([]);
      expect(kinds(go(there, 4, fog({ inSight: [LANTERN], watched: [LANTERN] })))).toEqual(['discovered']);
      go(there, 900, fog());
      expect(sinceBegan(there, LANTERN)).toBeGreaterThan(1200);
    });

    it('is over as soon as the fog begins to go, if nobody would see that', () => {
      const away = gone();
      go(away, 3, lifting());
      expect(sinceBegan(away, LANTERN)).toBeNull();
      expect(hasDiscovered(away, LANTERN)).toBe(false);
      // In the next one it may be gone again, and not for a while.
      const next = go(away, 400, fog());
      expect(kinds(next)).toEqual(['began']);
      expect(next.events[0]!.at - 63).toBeGreaterThan(100);
    });

    it('and if they would, as soon as they have gone or look away', () => {
      for (const sees of [{ watched: [LANTERN] }, { inSight: [LANTERN] }]) {
        const beside = gone();
        go(beside, 60, lifting(sees));
        go(beside, 500, clear(sees));
        expect(sinceBegan(beside, LANTERN), JSON.stringify(sees)).toBeGreaterThan(500);
        // A glance round is not long enough.
        go(beside, 1, clear());
        go(beside, 1, clear(sees));
        expect(sinceBegan(beside, LANTERN)).not.toBeNull();
        go(beside, 2, clear());
        expect(sinceBegan(beside, LANTERN)).toBeNull();
      }
    });

    it('can still be told while the fog is going, to somebody who did not find it in there', () => {
      const beside = gone();
      expect(kinds(go(beside, 4, lifting({ inSight: [LANTERN], watched: [LANTERN] })))).toEqual(['discovered']);
    });

    it('is not for a first evening, or for a fire with other people at it', () => {
      for (const config of [{ visitIndex: 1 }, { visitIndex: 1, together: true }]) {
        expect(kinds(go(made(CAIRN, { channels: ['campsite-changes'] }, config), 1500, fog({ clock: 900 })))).toEqual([]);
      }
    });
  });

  it('holds nothing else up while it is only waiting to be looked at, and keeps out of its way', () => {
    const porch = secret({ begins: 'in-sight', forS: 118, toldAtS: 5, seenS: 4 });
    const other = { ...secret({ forS: 50, toldAtS: 47 }), id: 'the_other' };
    const two = createDiscovery({ campsiteSeed: 1, secrets: [porch, other], visitIndex: 3 });
    const away = go(two, 120, sitting([]));
    expect(away.events.filter(({ kind }) => kind === 'began').map(({ secretId }) => secretId)).toEqual(['the_other']);
    // It is over by then. And they look across the water at last, soon after it, and later.
    expect(sinceBegan(two, 'the_other')).toBeNull();
    expect(kinds(go(two, 30, sitting([LANTERN])))).toEqual([]);
    expect(kinds(go(two, 180, sitting([LANTERN])))).toEqual(['began', 'discovered']);
  });

  it('stays on until they have seen it, and then goes out', () => {
    const window = made({ begins: 'out-of-sight', staysAtS: 4, seenS: 4, toldAtS: 31, forS: 34 });
    go(window, 300, sitting([]));
    expect(sinceBegan(window, LANTERN)).toBeCloseTo(4, 1);
    const seen = go(window, 40, (since) => sitting(since === null ? [] : [LANTERN]));
    expect(kinds(seen)).toEqual(['discovered']);
    expect(seen.events[0]!.into).toBeCloseTo(31, 1);
    expect(sinceBegan(window, LANTERN)).toBeNull();
  });

  it('stands still for as long as a torch is on it', () => {
    const ridge = made({ forS: 240, toldAtS: 12, seenS: 10, stopsFor: 'torch' });
    go(ridge, 120, sitting([LANTERN]));
    const was = sinceBegan(ridge, LANTERN)!;
    expect(was).toBeGreaterThan(20);
    go(ridge, 30, sitting([LANTERN], { lit: [LANTERN] }));
    expect(sinceBegan(ridge, LANTERN)).toBe(was);
    go(ridge, 10, sitting([LANTERN]));
    expect(sinceBegan(ridge, LANTERN)!).toBeCloseTo(was + 10, 3);
  });

  it('has the night to itself until it is over', () => {
    const other = { ...secret({ forS: 50, toldAtS: 47 }), id: 'the_other' };
    const two = createDiscovery({ campsiteSeed: 1, secrets: [secret({ forS: 60, toldAtS: 58 }), other], visitIndex: 3 });
    const { events } = go(two, 900, sitting(null));
    const began = events.filter(({ kind }) => kind === 'began');
    expect(began.map(({ secretId }) => secretId).sort()).toEqual([LANTERN, 'the_other']);
    expect(Math.abs(began[1]!.at - began[0]!.at)).toBeGreaterThan(50 + 150);
  });

  it('happens again on another visit, less often, and is known for what it is', () => {
    const spec: HappeningSpec = { forS: 60, toldAtS: 58, seenS: 3 };
    const known = [{ secretId: LANTERN, at: 10, visitIndex: 1, oneTime: false, evidence: null }];
    const rolls = (before: boolean): number => {
      let sum = 0;
      for (let campsiteSeed = 1; campsiteSeed <= 24; campsiteSeed++) {
        const state = createDiscovery({ campsiteSeed, secrets: [secret(spec, { rarity: 0.2 })], visitIndex: 3, ...(before ? { known } : {}) });
        const rng = new Rng(campsiteSeed);
        let began = 900;
        for (let i = 0; i < 900 / SIM_DT && began === 900; i++) {
          stepDiscovery(state, sitting(null), SIM_DT, rng);
          if (drainDiscoveryEvents(state).some(({ kind }) => kind === 'began')) began = i * SIM_DT;
        }
        sum += began;
      }
      return sum / 24;
    };
    expect(rolls(true)).toBeGreaterThan(rolls(false) * 1.6);
    const again = go(made(spec, {}, { known }), 400, sitting([LANTERN]));
    // Nobody has to be told a second time what staying a while does.
    expect(kinds(again)).toEqual(['began', 'discovered']);
    expect(again.events.every((event) => event.again)).toBe(true);
    expect(go(made(spec), 400, sitting([LANTERN])).events.some((event) => event.again)).toBe(false);
  });

  it('never happens twice, if it is the kind of thing that only could once', () => {
    const once = { oneTime: true, leavesEvidence: 'A card in the plank walk.' } as const;
    const known = [{ secretId: LANTERN, at: 10, visitIndex: 1, oneTime: true, evidence: once.leavesEvidence }];
    expect(kinds(go(made({ forS: 50, toldAtS: 47 }, once, { known }), 900, sitting(null)))).toEqual([]);
  });
});

describe('what takes place at a fire with other people at it', () => {
  const spec: HappeningSpec = { begins: 'out-of-sight', staysAtS: 4, seenS: 4, toldAtS: 31, forS: 34 };
  const at = (clock: number, sees: readonly string[]): DiscoveryObservation => sitting(sees, { clock });
  /** One of them: here from then on, looking at that. Where it has got to at each second of the night. */
  const night = (arrives: number, sees: readonly string[]): Map<number, number | null> => {
    const state = made(spec, {}, { together: true, visitIndex: 1 });
    const rng = new Rng(arrives + 1);
    const was = new Map<number, number | null>();
    for (let tick = arrives * 60; tick < 1700 * 60; tick++) {
      stepDiscovery(state, { ...at(tick * SIM_DT, sees), stillnessSeconds: 0 }, SIM_DT, rng);
      if (tick % 60 === 0) was.set(tick / 60, sinceBegan(state, LANTERN));
    }
    return was;
  };

  it('is the same for all of them, whoever sat still, and whenever they came', () => {
    const one = night(0, [LANTERN]);
    const began = [...one].find(([, since]) => since !== null)![0];
    expect(began).toBeGreaterThanOrEqual(240);
    expect(began).toBeLessThanOrEqual(1201);
    const late = night(began + 100, []);
    for (const [second, since] of late) {
      if (since === null) expect(one.get(second)).toBeNull();
      else expect(one.get(second)!).toBeCloseTo(since, 1);
    }
    // And it stays on for long enough that one of them will have looked.
    const on = [...one.values()].filter((since) => since !== null).length;
    expect(on).toBeGreaterThan(200);
  });

  it('is by the clock only for what anybody could see on a first night', () => {
    const state = made(spec, { channels: ['recurring-figures', 'campsite-changes'] }, { together: true, visitIndex: 1 });
    expect(state.secrets[0]!.startsAt).toBeNull();
    expect(kinds(go(state, 1300, sitting(null)))).toEqual([]);
  });
});

describe('a night of it', () => {
  it('begins for somebody who stays, and says so once they have seen it', () => {
    const ritual = createRitual({
      campsiteSeed: 'a light',
      environmentId: 'pine_hollow',
      world: { secrets: [secret({ forS: 60, toldAtS: 58, seenS: 3 })] },
    });
    ritual.stage = 'at-fire';
    setPresence(ritual, { seated: true, inSight: [] });
    for (let i = 0; i < 400 / SIM_DT && sinceBegan(ritual.discovery, LANTERN) === null; i++) stepRitual(ritual, SIM_DT);
    expect(sinceBegan(ritual.discovery, LANTERN)).not.toBeNull();
    expect(ritual.traces.some(({ id }) => id === `secret:${LANTERN}`)).toBe(false);
    setPresence(ritual, { inSight: [LANTERN] });
    for (let i = 0; i < 61 / SIM_DT; i++) stepRitual(ritual, SIM_DT);
    expect(ritual.discoveryEvents.map(({ kind }) => kind)).toEqual(['noticing', 'began', 'discovered']);
    expect(ritual.traces.filter(({ id }) => id === `secret:${LANTERN}`)).toHaveLength(1);
  });
});
