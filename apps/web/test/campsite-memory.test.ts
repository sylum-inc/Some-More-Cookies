/**
 * A campsite that remembers.
 *
 * The significance model's whole outward behaviour is this: come back to Pine
 * Hollow a fourth time and the fox that has seen you three times behaves like
 * it has. That only works if what a night produced is folded back into the
 * Passport and handed to the next session — so this tests the round trip, not
 * the model.
 *
 * What it must *never* do is surface a score. §6.4 is explicit: the
 * significance value is internal, and a `Trace` carries only a disposition and
 * a lifetime.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  arrive,
  blowOnGrass,
  isBrought,
  pagesOf,
  setPresence,
  stepRitual,
  stopWhistling,
  SIM_DT,
  takeOutRegister,
  turnPage,
  vec3,
  WHISTLING,
  writeInRegister,
  type WildlifeEvent,
  type WildlifeSpecies,
} from '@somemore/sim';
import { buildSnapshot } from '../src/net/memory.js';
import { Store, type PassportState } from '../src/state/store.js';
import { worldContentFor } from '../src/state/worldContent.js';
import { visitLine } from '../src/ui/Passport.js';

/** The smallest localStorage that behaves like one. */
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
}

const FOX: WildlifeSpecies = {
  id: 'fox',
  label: 'a red fox',
  shyness: 0.4,
  curiosity: 0.85,
  window: ['dusk', 'early-night', 'deep-night', 'pre-dawn', 'dawn'],
  attractedBy: ['stillness', 'quiet', 'food-smell', 'crumbs'],
  repelledBy: ['sudden-movement', 'voices'],
  canPersist: true,
  investigatesObjects: true,
  traces: ['four narrow prints in the ash'],
  note: 'knows exactly how close it can get',
};

const WORLD = { wildlife: [FOX] };

function night(seed: string, seconds: number): Store {
  const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: seed, world: WORLD });
  setPresence(store.state.ritual, { speed: 0 });
  const steps = Math.round(seconds / SIM_DT);
  for (let i = 0; i < steps; i++) stepRitual(store.state.ritual, SIM_DT);
  store.rememberCampsite();
  return store;
}

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});

describe('campsite memory', () => {
  it('counts the visit on arrival, before anything has happened', () => {
    const first = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seed-a', world: WORLD });
    expect(first.campsiteMemory().visits).toBe(1);
    expect(first.state.ritual.options.visitIndex).toBe(1);

    const second = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seed-a', world: WORLD });
    expect(second.campsiteMemory().visits).toBe(2);
    expect(second.state.ritual.options.visitIndex).toBe(2);
  });

  it('keeps each campsite separate', () => {
    new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seed-a', world: WORLD });
    new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seed-a', world: WORLD });
    const other = new Store({ environmentId: 'lantern_mesa', campsiteSeed: 'seed-b', world: WORLD });
    expect(other.campsiteMemory().visits).toBe(1);
  });

  it('hands a night’s residents back to the next night', () => {
    // Walk campsites until one actually produced a resident sighting: which
    // animals turn up is chance, and a seed's night is fully determined, so
    // replaying one campsite would replay the same coin toss.
    let seed = '';
    for (const candidate of ['mem-1', 'mem-2', 'mem-3', 'mem-4', 'mem-5']) {
      const store = night(candidate, 900);
      if (Object.keys(store.campsiteMemory().residents).length > 0) {
        seed = candidate;
        break;
      }
    }
    expect(seed).not.toBe('');

    const remembered = new Store({ environmentId: 'pine_hollow', campsiteSeed: seed, world: WORLD });
    const priorVisits = remembered.state.passport.campsites[seed]?.residents ?? {};
    for (const individual of remembered.state.ritual.wildlife.individuals) {
      const prior = priorVisits[individual.id];
      if (prior !== undefined) expect(individual.visits).toBe(prior);
    }
    expect(Object.values(priorVisits).some((count) => count > 0)).toBe(true);
  });

  it('is idempotent: remembering twice does not duplicate anything', () => {
    const store = night('idem-1', 600);
    const once = structuredClone(store.campsiteMemory());
    store.rememberCampsite();
    store.rememberCampsite();
    const thrice = store.campsiteMemory();
    expect(thrice.secrets).toHaveLength(once.secrets.length);
    expect(thrice.traces).toHaveLength(once.traces.length);
    expect(thrice.sightings).toHaveLength(once.sightings.length);
    expect(thrice.visits).toBe(once.visits);
  });

  it('has everybody who came in it once, and whoever came last first, however often the evening is written down', () => {
    const visit = (): Store => new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seen-1', world: WORLD });
    const comes = (store: Store, speciesLabel: string, visits = 1): void => {
      store.state.ritual.wildlifeEvents.push({ kind: 'appeared', speciesLabel, persistent: true, visits } as WildlifeEvent);
      // The clock does it every half minute, whether anybody has come or not.
      for (let n = 0; n < 3; n += 1) store.rememberCampsite();
    };
    const first = visit();
    for (const label of ['Saw-whet owl', 'Flying squirrel', 'Saw-whet owl']) comes(first, label);
    expect(first.campsiteMemory().sightings).toEqual(['Saw-whet owl', 'Flying squirrel']);
    const second = visit();
    comes(second, 'Red fox');
    comes(second, 'Flying squirrel', 2);
    // Who was here the night before is still in it, and is not pushed out by who is here every night.
    expect(second.campsiteMemory().sightings).toEqual(['Flying squirrel, again.', 'Red fox', 'Saw-whet owl']);
  });

  it('puts right one in which they were written down over and over', () => {
    const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seen-2', world: WORLD });
    const passport = JSON.parse(localStorage.getItem('some-more/passport/v1') ?? '{}') as PassportState;
    passport.campsites['seen-2']!.sightings = Array.from({ length: 40 }, (_, n) => ['Gar', 'Bullfrogs', 'Gar, again.'][n % 3]!);
    localStorage.setItem('some-more/passport/v1', JSON.stringify(passport));
    const next = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'seen-2', world: WORLD });
    expect(next.rememberCampsite().sightings).toEqual(['Gar, again.', 'Bullfrogs']);
    expect(store.campsiteMemory().sightings).toEqual([]);
  });

  it('never stores a significance score', () => {
    const store = night('score-1', 900);
    const raw = localStorage.getItem('some-more/passport/v1') ?? '';
    expect(raw.length).toBeGreaterThan(0);
    for (const forbidden of ['"score"', '"value"', '"significance"', '"weight"', '"rating"']) {
      expect(raw).not.toContain(forbidden);
    }
    for (const trace of store.campsiteMemory().traces) {
      expect(['keep', 'passport', 'landmark']).toContain(trace.disposition);
    }
  });

  it('drops traces the model decided should fade', () => {
    const store = night('fade-1', 900);
    // `fade` is real in the world tonight and is not something the Passport
    // carries forward — the campsite forgets gently rather than hoarding.
    expect(store.campsiteMemory().traces.every((t) => t.disposition !== 'fade')).toBe(true);
  });

  it('survives a corrupt Passport rather than blocking the world', () => {
    localStorage.setItem('some-more/passport/v1', '{not json');
    const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'corrupt-1', world: WORLD });
    expect(store.campsiteMemory().visits).toBe(1);
  });

  it('survives a Passport written by a build that had no campsite memory', () => {
    const legacy: Partial<PassportState> = {
      playerId: 'anon-old',
      entries: [],
      photos: [],
      stamps: [],
      visitedEnvironments: ['pine_hollow'],
      sandwichCount: 3,
    };
    localStorage.setItem('some-more/passport/v1', JSON.stringify(legacy));
    const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'legacy-1', world: WORLD });
    expect(store.state.passport.sandwichCount).toBe(3);
    expect(store.campsiteMemory().visits).toBe(1);
  });
});

describe('what the fox at Longlight Shore has brought', () => {
  const visit = (seed = 'fox-1', id = 'longlight_shore'): Store => {
    const environment = getEnvironment(id)!;
    return new Store({ environmentId: id, campsiteSeed: seed, world: worldContentFor(environment), weatherProfile: environment.weather });
  };
  const isThere = (store: Store): boolean => store.state.ritual.curios.find(({ secretId }) => secretId === 'ls_fox_brings_something')!.there;
  const oneStep = ({ state: { ritual } }: Store): void => {
    arrive(ritual);
    stepRitual(ritual, SIM_DT);
  };

  it('is still on the log the next time, and there is none to begin with', () => {
    const first = visit();
    oneStep(first);
    expect(first.state.ritual.gift).toMatchObject({ there: 0 });
    expect(isThere(first)).toBe(false);
    expect(first.rememberCampsite().brought).toBeUndefined();

    isBrought(first.state.ritual.gift!);
    expect(first.rememberCampsite().brought).toBe(1);
    const second = visit();
    expect(second.state.ritual.gift).toMatchObject({ there: 1, tonight: false });
    oneStep(second);
    expect(isThere(second)).toBe(true);
    // Nothing came tonight, and what there was is not gone for that.
    expect(second.rememberCampsite().brought).toBe(1);
    isBrought(second.state.ritual.gift!);
    second.rememberCampsite();
    expect(visit().state.ritual.gift).toMatchObject({ there: 2, tonight: false });
    // It is at that campsite, and not at every shore there is.
    expect(visit('fox-2').state.ritual.gift).toMatchObject({ there: 0 });
    expect(visit('fox-1b', 'pine_hollow').state.ritual.gift).toBeNull();
  });

  it('is brought by one that knew them before they came, and that is remembered too', () => {
    const first = visit();
    expect([...first.state.ritual.gift!.knew]).toEqual([]);
    first.state.ritual.wildlife.familiarity = { species: {}, individuals: { shore_fox_3: 0.22 } };
    first.rememberCampsite();
    expect([...visit().state.ritual.gift!.knew]).toEqual(['shore_fox_3']);
  });

  it('is not something the service is told', () => {
    const store = visit();
    isBrought(store.state.ritual.gift!);
    const memory = store.rememberCampsite();
    expect(memory.brought).toBe(1);
    const { snapshot } = buildSnapshot({ memory, deviceId: 'this-one', entry: { own: 0, lastKnownTotal: 0 } });
    expect(JSON.stringify(snapshot)).not.toContain('brought');
  });
});

describe('the book in the tin at Meltwater Cirque', () => {
  const visit = (seed = 'book-1'): Store => {
    const environment = getEnvironment('meltwater_cirque')!;
    return new Store({ environmentId: environment.id, campsiteSeed: seed, world: worldContentFor(environment), weatherProfile: environment.weather });
  };
  /** Something drawn in it, there and then. */
  const drawIn = ({ state: { ritual } }: Store): void => {
    arrive(ritual);
    ritual.stage = 'at-fire';
    const tin = ritual.landmarks.find(({ id }) => id === ritual.options.world.register!.at)!;
    setPresence(ritual, { position: vec3(tin.x, 0.9, tin.z) });
    expect(takeOutRegister(ritual)).toBe(true);
    turnPage(ritual.register!, pagesOf(ritual.register!));
    writeInRegister(ritual, 10, 60, true);
    writeInRegister(ritual, 50, 20, true);
    writeInRegister(ritual, 90, 60, true);
  };
  const theirsIn = (store: Store) => store.state.ritual.register!.entries.flatMap((entry) => (entry.from === 'you' ? [entry] : []));
  /** Some hours go by, as far as this device is concerned. */
  const later = (hours: number, seed = 'book-1'): void => {
    const passport = JSON.parse(localStorage.getItem('some-more/passport/v1')!) as PassportState;
    passport.campsites[seed]!.lastVisitAt -= hours * 3_600_000;
    localStorage.setItem('some-more/passport/v1', JSON.stringify(passport));
  };

  it('has what they drew in it the next time, dot for dot, and somebody has seen it', () => {
    const first = visit();
    drawIn(first);
    const [drawn] = theirsIn(first);
    first.rememberCampsite();
    // Straight back: it is the last thing in there, and nobody has been.
    const again = visit();
    expect(theirsIn(again)).toHaveLength(1);
    expect(theirsIn(again)[0]!.marks).toEqual(drawn!.marks);
    expect(theirsIn(again)[0]!.sky).toBe(drawn!.sky);
    expect(again.state.ritual.register!.entries.at(-1)!.from).toBe('you');
    again.rememberCampsite();

    later(24 * 30);
    const another = visit();
    expect(theirsIn(another)[0]!.marks).toEqual(drawn!.marks);
    const since = another.state.ritual.register!.entries.slice(another.state.ritual.register!.entries.findIndex(({ from }) => from === 'you') + 1);
    expect(since.some(({ from }) => from === 'answer'), 'whoever draws in it is answered').toBe(true);
    another.rememberCampsite();
    // And once is all that is.
    later(24 * 30);
    expect(visit().state.ritual.register!.entries.filter(({ from }) => from === 'answer')).toHaveLength(1);
  });

  it('is not something the service is told', () => {
    const store = visit();
    drawIn(store);
    const memory = store.rememberCampsite();
    expect(memory.register?.some(({ from }) => from === 'you')).toBe(true);
    const sent = JSON.stringify(buildSnapshot({ memory, deviceId: 'this-one', entry: { own: 0, lastKnownTotal: 0 } }).snapshot);
    for (const own of memory.register!.flatMap((kept) => (kept.from === 'you' ? [kept.marks, kept.sky] : []))) expect(sent).not.toContain(own);
  });

  it('opens on whatever can still be read of it', () => {
    const store = visit();
    drawIn(store);
    store.rememberCampsite();
    for (const broken of ['a page', { 0: 'you' }, 7, [null, 'you', 4, { from: 'you' }, { from: 'you', at: 'then', sky: 'Clear.', marks: '' }, { from: 'since', at: 5 }, { from: 'nobody', id: 'slept', at: 'x' }]]) {
      const passport = JSON.parse(localStorage.getItem('some-more/passport/v1')!) as PassportState;
      passport.campsites['book-1']!.register = broken as never;
      localStorage.setItem('some-more/passport/v1', JSON.stringify(passport));
      const next = visit();
      expect(theirsIn(next)).toEqual([]);
      drawIn(next);
      expect(theirsIn(next)).toHaveLength(1);
    }
    // And one that is only half there has the other half.
    const passport = JSON.parse(localStorage.getItem('some-more/passport/v1')!) as PassportState;
    passport.campsites['book-1']!.register = [{ from: 'you', at: Date.now(), sky: 'Clear.', marks: '.5.AB!!' }];
    localStorage.setItem('some-more/passport/v1', JSON.stringify(passport));
    expect(theirsIn(visit())[0]!.marks.some((byte) => byte !== 0)).toBe(true);
  });

  it('is nowhere else', () => {
    const store = new Store({ environmentId: 'pine_hollow', campsiteSeed: 'no-book', world: WORLD });
    expect(store.rememberCampsite()).not.toHaveProperty('register');
  });
});

describe('the knack of a blade of grass', () => {
  const visit = (seed = 'grass-1', id = 'sweetgrass_coulee'): Store => {
    const environment = getEnvironment(id)!;
    return new Store({ environmentId: id, campsiteSeed: seed, world: worldContentFor(environment), weatherProfile: environment.weather });
  };
  const PASSPORT = 'some-more/passport/v1';
  const learn = (store: Store): void => {
    const { ritual } = store.state;
    arrive(ritual);
    ritual.stage = 'at-fire';
    setPresence(ritual, { position: vec3(5, 0, 2) });
    for (let i = 0; i < 8 && !ritual.whistle!.can; i++) {
      expect(blowOnGrass(ritual)).toBe(true);
      for (let t = 0; t < 2.6; t += SIM_DT) stepRitual(ritual);
      stopWhistling(ritual);
      for (let t = 0; t < 0.5; t += SIM_DT) stepRitual(ritual);
    }
    expect(ritual.whistle!.can).toBe(true);
  };

  it('is theirs for good, at any fire there is grass by', () => {
    const first = visit();
    expect(first.state.ritual.whistle!.can).toBe(false);
    first.rememberCampsite();
    // Not by having been there. By having done it.
    expect(visit().state.ritual.whistle!.can).toBe(false);
    learn(first);
    first.rememberCampsite();
    for (const seed of ['grass-1', 'another-coulee']) expect(visit(seed).state.ritual.whistle!.can, seed).toBe(true);
    // Somewhere with none, it is not lost. There is nothing to do it with.
    const woods = visit('woods-1', 'pine_hollow');
    expect(woods.state.ritual.whistle).toBeNull();
    woods.rememberCampsite();
    expect(visit('one-more').state.ritual.whistle!.can).toBe(true);
    // And once is how many times it is written down.
    visit().rememberCampsite();
    expect((JSON.parse(localStorage.getItem(PASSPORT)!) as PassportState).knacks).toEqual([WHISTLING]);
  });

  it('goes with them to a fire that is somebody else’s, and theirs does not come back', () => {
    const [mine, theirs] = [visit(), visit('grass-2')];
    learn(mine);
    mine.rememberCampsite();
    const shared = theirs.state.ritual;
    expect(shared.whistle!.can).toBe(false);
    mine.adoptRitual(shared, 2, 'sweetgrass_coulee');
    expect(mine.state.ritual.whistle!.can).toBe(true);
    // Somebody who cannot is not made able to by sitting down beside somebody who can.
    localStorage.clear();
    const beginner = visit();
    const fire = visit('grass-3').state.ritual;
    beginner.adoptRitual(fire, 3, 'sweetgrass_coulee');
    expect(beginner.state.ritual.whistle!.can).toBe(false);
  });

  it('is not something the service is told, and is nothing to fall over', () => {
    const store = visit();
    learn(store);
    const memory = store.rememberCampsite();
    const sent = JSON.stringify(buildSnapshot({ memory, deviceId: 'this-one', entry: { own: 0, lastKnownTotal: 0 } }).snapshot);
    expect(sent).not.toMatch(/knack/);
    for (const broken of [null, 7, 'grass', { 0: WHISTLING }, [null, 4]]) {
      const passport = JSON.parse(localStorage.getItem(PASSPORT)!) as Record<string, unknown>;
      localStorage.setItem(PASSPORT, JSON.stringify({ ...passport, knacks: broken }));
      const next = visit();
      expect(next.state.ritual.whistle!.can).toBe(false);
      next.rememberCampsite();
    }
  });
});

describe('the campsite page reads as a page, not a record card', () => {
  it('says how many times you have been, in words', () => {
    expect(visitLine(1)).toBe('The first night here.');
    expect(visitLine(2)).toContain('once before');
    expect(visitLine(3)).toContain('third');
    expect(visitLine(40)).toContain('eyes shut');
  });

  it('never puts a number in the line', () => {
    // A count is a statistic and a statistic turns a campsite into a record
    // card. An ordinal said in words is a fact about a night.
    for (const visits of [1, 2, 3, 5, 9, 25, 300]) {
      expect(visitLine(visits)).not.toMatch(/\d/);
    }
  });
});
