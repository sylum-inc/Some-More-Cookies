import { describe, expect, it } from 'vitest';

import {
  QUIRK_POOL,
  SIM_DT,
  VARIATION_ROLES,
  WOOD_TYPES,
  createRadio,
  isAlwaysThere,
  isLookedAt,
  programmeSegment,
  receptionAt,
  setBand,
  setRadioPower,
  stepRadio,
  tuneTo,
  tuneToStation,
  turnDial,
  type RadioConditions,
  type RadioProfileSpec,
  type RadioState,
} from '@somemore/sim';
import {
  DEFAULT_ENVIRONMENT_ID,
  DYNAMIC_LIGHT_BUDGET,
  ENVIRONMENTS,
  MAX_CATALOGUE_SIZE,
  MID_TIER_DRAW_CALL_BUDGET,
  MID_TIER_TRIANGLE_BUDGET,
  MIN_CATALOGUE_SIZE,
  PLATE,
  REGIONS,
  REVERB_SPACES,
  SKY_EVENTS,
  WEATHER_KINDS,
  assertValidCatalogue,
  environmentIds,
  getEnvironment,
  hasEnvironment,
  hexToLinearRgb,
  inTurns,
  isOfTheGame,
  listEnvironments,
  requireEnvironment,
  rowsOf,
  validateCatalogue,
  validateEnvironment,
  type EnvironmentManifest,
  type LandmarkProp,
} from '@somemore/content';

describe('catalogue shape', () => {
  it('ships 10–12 environments (spec §5.4)', () => {
    expect(ENVIRONMENTS.length).toBeGreaterThanOrEqual(MIN_CATALOGUE_SIZE);
    expect(ENVIRONMENTS.length).toBeLessThanOrEqual(MAX_CATALOGUE_SIZE);
  });

  it('has no duplicate ids', () => {
    const ids = environmentIds();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses ids the protocol can persist as an environmentId', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.id).toMatch(/^[a-z0-9_]+$/);
      expect(environment.id.length).toBeLessThanOrEqual(64);
    }
  });

  it('contains the protocol default environment', () => {
    expect(hasEnvironment(DEFAULT_ENVIRONMENT_ID)).toBe(true);
  });

  it('keeps a shore environment, which the sandwich classifier looks for', () => {
    // packages/sim/src/sandwich.ts awards the Driftwood class when the
    // environment id contains "shore".
    expect(ENVIRONMENTS.some((environment) => environment.id.includes('shore'))).toBe(true);
  });

  it('has unique, non-empty names and taglines', () => {
    const names = ENVIRONMENTS.map((environment) => environment.name);
    const taglines = ENVIRONMENTS.map((environment) => environment.tagline);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(taglines).size).toBe(taglines.length);
  });
});

describe('validation', () => {
  it('passes for the whole catalogue', () => {
    expect(validateCatalogue(ENVIRONMENTS)).toEqual([]);
    expect(() => assertValidCatalogue(ENVIRONMENTS)).not.toThrow();
  });

  it('passes for each manifest individually', () => {
    for (const environment of ENVIRONMENTS) {
      expect(validateEnvironment(environment)).toEqual([]);
    }
  });

  it('rejects a manifest with a bad id', () => {
    const broken = { ...(ENVIRONMENTS[0] as object), id: 'Pine Hollow' };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('.id'))).toBe(true);
  });

  it('rejects a zero discovery weight — that would lock an environment out', () => {
    const base = ENVIRONMENTS[0];
    if (!base) throw new Error('empty catalogue');
    const broken = { ...base, discovery: { ...base.discovery, weight: 0 } };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('discovery.weight'))).toBe(true);
  });

  it('rejects a regional affinity outside the clamp band', () => {
    const base = ENVIRONMENTS[0];
    if (!base) throw new Error('empty catalogue');
    const broken = {
      ...base,
      discovery: { ...base.discovery, affinities: { ...base.discovery.affinities, boreal: 0 } },
    };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('affinities.boreal'))).toBe(true);
  });

  it('rejects a secret that claims to gate something', () => {
    const base = ENVIRONMENTS[0];
    const secret = base?.secrets[0];
    if (!base || !secret) throw new Error('missing fixture');
    const broken = {
      ...base,
      secrets: [{ ...secret, gatesNothing: false }, ...base.secrets.slice(1)],
    };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('secrets[0].gatesNothing'))).toBe(true);
  });

  it('rejects a one-time secret that leaves no evidence behind', () => {
    const base = ENVIRONMENTS[0];
    const secret = base?.secrets[0];
    if (!base || !secret) throw new Error('missing fixture');
    const broken = {
      ...base,
      secrets: [{ ...secret, oneTime: true, leavesEvidence: null }, ...base.secrets.slice(1)],
    };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('secrets[0].leavesEvidence'))).toBe(true);
  });

  it('wants whatever there is to read afterwards to have been left by something that happens once, and to say something', () => {
    const base = ENVIRONMENTS[0]!;
    const [secret, ...rest] = base.secrets;
    const paths = (changed: Record<string, unknown>): string[] => validateEnvironment({ ...base, secrets: [{ ...secret!, ...changed }, ...rest] }).map(({ path }) => path.replace(/^.*secrets\[0\]\.?/, ''));
    const once = { oneTime: true, leavesEvidence: 'A card.' };
    expect(paths({ ...once, leaves: { called: 'The card', reads: 'No cause found.' } })).toEqual([]);
    expect(paths({ oneTime: false, leavesEvidence: null, leaves: { called: 'The card', reads: 'No cause found.' } })).toEqual(['leaves']);
    expect(paths({ ...once, leaves: 'The card' })).toEqual(['leaves']);
    expect(paths({ ...once, leaves: { called: 'The card' } })).toEqual(['leaves.reads']);
    expect(paths({ ...once, leaves: { called: 'The card that somebody has left standing in the gap', reads: 'No cause found.' } })).toEqual(['leaves.called']);
  });

  it('wants the sky to be in something here that has water in it, if it is what there is to look at', () => {
    const base = ENVIRONMENTS.find(({ id }) => id === 'lantern_mesa')!;
    const wrong = (mirroredIn: unknown): string[] =>
      validateEnvironment({ ...base, secrets: base.secrets.map((secret) => (secret.id === 'lm_pothole_sky' ? { ...secret, mirroredIn } : secret)) }).map(({ path }) => path.replace(/^.*\]\./, ''));
    expect(wrong('pothole')).toEqual([]);
    for (const no of ['the_butte', 'the_tarn', 7]) expect(wrong(no)).toEqual(['mirroredIn']);
  });

  it('wants something that has a home here to live in something that is here', () => {
    const base = ENVIRONMENTS.find(({ id }) => id === 'pine_hollow')!;
    const wrong = (home: unknown): string[] =>
      validateEnvironment({ ...base, wildlife: base.wildlife.map((one) => (one.id === 'douglas_squirrel' ? { ...one, haunt: { ...one.haunt, home } } : one)) }).map(({ path }) => path.replace(/^.*\]\./, ''));
    expect(wrong('leaning_snag')).toEqual([]);
    for (const no of ['the_cottonwood', 'tree', 7]) expect(wrong(no)).toEqual(['haunt.home']);
  });

  it('wants whatever an animal brings to be brought by one that could, from somewhere here to somewhere here', () => {
    const base = ENVIRONMENTS.find(({ id }) => id === 'longlight_shore')!;
    const is = base.secrets.find(({ brought }) => brought)!.brought!;
    const wrong = (brought: unknown): string[] =>
      validateEnvironment({ ...base, secrets: base.secrets.map((secret) => (secret.brought ? { ...secret, brought } : secret)) }).map(({ path }) => path.replace(/^.*\]\.(?=brought)/, ''));
    expect(wrong(is)).toEqual([]);
    expect(wrong('a spoon')).toEqual(['brought']);
    // Nobody here, one that lives in the water, and one that is somebody else every evening.
    for (const by of ['the_raven', 'harbour_seal', 7]) expect(wrong({ ...is, by }), String(by)).toEqual(['brought.by']);
    expect(wrong({ ...is, from: 'the_pothole' })).toEqual(['brought.from']);
    expect(wrong({ ...is, to: 'log-seat' })).toEqual(['brought.to']);
    expect(wrong({ ...is, things: [] })).toEqual(['brought.things']);
    expect(wrong({ ...is, things: ['spoon', 'fork'] })).toEqual(['brought.things[1]']);
    // There is no more room than that on top of a log.
    expect(wrong({ ...is, things: Array.from({ length: 6 }, () => 'spoon') })).toEqual(['brought.things']);
  });

  it('puts into the Passport what the files say is in there from then on, and nothing else', () => {
    for (const { radio, secrets } of ENVIRONMENTS) {
      for (const { id, leavesEvidence, onAir, pressed } of secrets) {
        expect(pressed !== undefined, id).toBe(/\bPassport\b/.test(leavesEvidence ?? ''));
        if (pressed === undefined) continue;
        // Whoever cannot see it is told what it is in the words that are on it.
        if (pressed.of === 'permit') {
          expect(pressed.reads, id).toContain(ENVIRONMENTS.find((one) => one.id === pressed.to)!.name);
        } else {
          const station = radio.stations.find((one) => one.id === onAir!.station)!;
          for (const words of [station.name, String(station.dial)]) expect(pressed.reads, id).toContain(words);
        }
      }
    }
  });

  it('turns away what nobody could put between two pages', () => {
    const wrong = (campsite: string, pressed: unknown, more: Record<string, unknown> = {}): string[] => {
      const base = ENVIRONMENTS.find(({ id }) => id === campsite)!;
      return validateEnvironment({ ...base, secrets: base.secrets.map((secret) => (secret.pressed ? { ...secret, ...more, pressed } : secret)) }).map(({ path }) => path.replace(/^.*\]\./, ''));
    };
    const permit = { of: 'permit', to: 'pine_hollow', reads: 'A permit for Pine Hollow.' };
    expect(wrong('longlight_shore', permit)).toEqual([]);
    expect(wrong('longlight_shore', { ...permit, to: undefined })).toEqual(['pressed.to']);
    expect(wrong('longlight_shore', { ...permit, reads: '' })).toEqual(['pressed.reads']);
    expect(wrong('longlight_shore', 'a permit')).toEqual(['pressed']);
    expect(wrong('longlight_shore', { ...permit, of: 'feather' })).toEqual(['pressed.of']);
    // A station is one that they have heard.
    expect(wrong('longlight_shore', { of: 'station', reads: 'A station.' })).toEqual(['pressed.of']);
    expect(wrong('foxglove_fells', { of: 'station', reads: 'A station.' })).toEqual([]);
    // What can be come upon again any night is nothing to keep.
    expect(wrong('longlight_shore', permit, { oneTime: false, leavesEvidence: null, leaves: undefined })).toEqual(['pressed']);
  });

  it('turns away something that happens and would never be told, or is not something that happens', () => {
    const base = ENVIRONMENTS.find(({ id }) => id === 'pine_hollow')!;
    const at = base.secrets.findIndex(({ id }) => id === 'ph_lantern_on_the_road');
    const wrong = (happens: unknown, more: Record<string, unknown> = {}): string[] =>
      validateEnvironment({ ...base, secrets: base.secrets.map((secret, i) => (i === at ? { ...secret, ...more, happens } : secret)) }).map(({ path }) => path.replace(/^.*\]\./, ''));
    expect(wrong({ toldAtS: 5 })).toEqual([]);
    expect(wrong({ toldAtS: 5, forS: 60, seenS: 4, begins: 'in-sight', stopsFor: 'torch', inWeather: ['clear'], heard: 'It stops', shows: 'A light' })).toEqual([]);
    // Nobody says what it was.
    expect(wrong({})).toEqual(['happens.toldAtS']);
    // That is after it is over.
    expect(wrong({ toldAtS: 70, forS: 60 })).toEqual(['happens.toldAtS']);
    // It would stay there for ever, or be told before it has come to that.
    expect(wrong({ toldAtS: 30, staysAtS: 20 })).toEqual(['happens.seenS']);
    expect(wrong({ toldAtS: 10, staysAtS: 20, seenS: 3 })).toEqual(['happens.staysAtS']);
    expect(wrong({ toldAtS: 5, begins: 'at-dawn' })).toEqual(['happens.begins']);
    expect(wrong({ toldAtS: 5, begins: 'unseen' })).toEqual([]);
    expect(wrong({ toldAtS: 5, stopsFor: 'nobody' })).toEqual(['happens.stopsFor']);
    expect(wrong({ toldAtS: 5, inWeather: ['drizzle'] })[0]).toContain('happens.inWeather');
    expect(wrong('a light goes by')).toEqual(['happens']);
    // What ends with the weather has to say which, and does not end by itself.
    const gone = { toldAtS: 1, begins: 'unseen', ends: 'unseen', inWeather: ['fog'] };
    expect(wrong(gone)).toEqual([]);
    expect(wrong({ ...gone, ends: 'at-dawn' })).toEqual(['happens.ends']);
    expect(wrong({ ...gone, inWeather: undefined })).toEqual(['happens.inWeather']);
    expect(wrong({ ...gone, forS: 60 })).toEqual(['happens.forS']);
    // And what goes ten metres further on is something here, and nobody sees it go.
    const strays = { what: 'bear_box', onM: 10 };
    expect(wrong({ ...gone, strays })).toEqual([]);
    expect(wrong({ ...gone, strays: { ...strays, what: 'the_cairn' } })).toEqual(['happens.strays.what']);
    expect(wrong({ ...gone, strays: { ...strays, onM: 40 } })).toEqual(['happens.strays.onM']);
    expect(wrong({ ...gone, strays: 'the bear box' })).toEqual(['happens.strays']);
    expect(wrong({ toldAtS: 1, begins: 'in-sight', forS: 60, strays })).toEqual(['happens.strays']);
    // And what there is to look at is there already.
    expect(wrong({ toldAtS: 5 }, { channels: ['notes'] })).toEqual(['happens']);
  });

  it('turns away what comes of that later on and is neither a gust nor anything to hear, or comes after it is over', () => {
    const base = ENVIRONMENTS.find(({ id }) => id === 'sweetgrass_coulee')!;
    const at = base.secrets.findIndex(({ id }) => id === 'sg_storm_that_misses');
    const wrong = (...later: unknown[]): string[] => {
      const happens = { toldAtS: 50, forS: 60, later };
      return validateEnvironment({ ...base, secrets: base.secrets.map((secret, i) => (i === at ? { ...secret, happens } : secret)) }).map(({ path }) => path.replace(/^.*happens\.?/, ''));
    };
    const gust = { inS: 6, strongMs: 7, stillS: 12 };
    expect(wrong({ atS: 10, sounds: 'storm_rolls', heard: 'Thunder' }, { atS: 20, wind: gust }, { atS: 20, sounds: 'fence_hums_high', from: 'fence_line' })).toEqual([]);
    expect(wrong()).toEqual(['later']);
    expect(wrong('thunder')).toEqual(['later[0]']);
    expect(wrong({ atS: 10, heard: 'Thunder' })).toEqual(['later[0]']);
    expect(wrong({ atS: 61, sounds: 'storm_rolls' })).toEqual(['later[0].atS']);
    expect(wrong({ atS: 20, sounds: 'storm_rolls' }, { atS: 10, sounds: 'storm_rolls' })).toEqual(['later[1].atS']);
    // Nine metres a second is as hard as anything in this game blows.
    expect(wrong({ atS: 10, wind: { ...gust, strongMs: 15 } })).toEqual(['later[0].wind.strongMs']);
    expect(wrong({ atS: 10, wind: { inS: 6, strongMs: 7 } })).toEqual(['later[0].wind.stillS']);
    expect(wrong({ atS: 10, wind: 'from the west' })).toEqual(['later[0].wind']);
    // Off a fence that there is not.
    expect(wrong({ atS: 10, sounds: 'fence_hums_high', from: 'the_fence' })).toEqual(['later[0].from']);
  });

  it('has a name for everything there is to get down to and look at that goes after "look closely at"', () => {
    for (const { id, secrets } of ENVIRONMENTS) {
      for (const { leaves } of secrets) if (leaves) expect(leaves.called, id).toMatch(/^(The|What|A|An) /);
      for (const secret of secrets.filter(isLookedAt)) {
        const name = secret.called ?? secret.title;
        // Something, and not somewhere ("under the table"), nor what is the matter with it ("the gauge board reads high").
        expect(name, `${id}: ${secret.id}`).toMatch(/^(The|What|A|An) /);
        expect(name, `${id}: ${secret.id}`).not.toMatch(/ (reads|has|goes) /);
      }
    }
  });

  it('rejects an unknown wood id', () => {
    const base = ENVIRONMENTS[0];
    const source = base?.fuel.sources[0];
    if (!base || !source) throw new Error('missing fixture');
    const broken = { ...base, fuel: { ...base.fuel, sources: [{ ...source, woodId: 'ironwood' }] } };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('sources[0].woodId'))).toBe(true);
  });

  it('rejects a weather weight that is not a WeatherKind', () => {
    const base = ENVIRONMENTS[0];
    if (!base) throw new Error('empty catalogue');
    const broken = {
      ...base,
      weather: { ...base.weather, weights: { ...base.weather.weights, drizzle: 2 } },
    };
    const issues = validateEnvironment(broken);
    expect(issues.some((issue) => issue.path.endsWith('weights.drizzle'))).toBe(true);
  });

  /** A campsite with something changed about the first of its animals. */
  const withHaunt = (id: string, haunt: Record<string, unknown>, rest: Record<string, unknown> = {}): string[] => {
    const base = requireEnvironment(id);
    const [first, ...others] = base.wildlife;
    const broken = { ...base, wildlife: [{ ...first, ...rest, haunt: { on: 'ground', pace: 1, ...haunt } }, ...others] };
    return validateEnvironment(broken).map(({ path }) => path);
  };

  it('knows where an animal can live, and takes nothing else for it', () => {
    expect(withHaunt('pine_hollow', {})).toEqual([]);
    expect(withHaunt('pine_hollow', { by: 'bear_box' })).toEqual([]);
    for (const [haunt, where] of [
      [{ on: 'roof' }, 'on'],
      [{ pace: 0 }, 'pace'],
      [{ pace: 40 }, 'pace'],
      // That is at Copperline Halt.
      [{ by: 'stock_tank' }, 'by'],
      [{ from: 'somewhere' }, 'from'],
      [{ flies: 'yes' }, 'flies'],
      [{ many: 4000 }, 'many'],
    ] as const) {
      expect(withHaunt('pine_hollow', haunt), JSON.stringify(haunt)).toEqual([`pine_hollow.wildlife[0].haunt.${where}`]);
    }
  });

  it('will not have anything live in water at a campsite that has none', () => {
    for (const haunt of [{ on: 'water' }, { on: 'shallows' }, { by: 'shore' }]) {
      expect(withHaunt('lantern_mesa', haunt), JSON.stringify(haunt)).toEqual(['lantern_mesa.wildlife[0].haunt']);
      expect(withHaunt('loonwater_narrows', haunt), JSON.stringify(haunt)).toEqual([]);
    }
    // Unless something there is holding some.
    expect(withHaunt('copperline_halt', { on: 'water', by: 'stock_tank' })).toEqual([]);
  });

  it('has nothing always there that is not always the same one', () => {
    expect(withHaunt('pine_hollow', { always: true }, { canPersist: true })).toEqual([]);
    expect(withHaunt('pine_hollow', { always: true }, { canPersist: false })).toEqual(['pine_hollow.wildlife[0].haunt.always']);
  });

  /** A campsite with something changed about the first thing it hears from a long way off. */
  const withSound = (id: string, over: Record<string, unknown>): string[] => {
    const base = requireEnvironment(id);
    const [first, ...others] = base.ambience.distantEvents;
    const { line, windMs, ...plain } = first!;
    void [line, windMs];
    return validateEnvironment({ ...base, ambience: { ...base.ambience, distantEvents: [{ ...plain, from: 'anywhere', ...over }, ...others] } }).map(({ path }) => path);
  };

  it('knows where a sound can be from, and takes nothing else for it', () => {
    for (const fine of [{}, { from: 'overhead' }, { from: 'leaning_snag', windMs: 1.2 }, { from: 'the-wind', line: { inS: 2, strongMs: 5 } }]) {
      expect(withSound('pine_hollow', fine), JSON.stringify(fine)).toEqual([]);
    }
    for (const [sound, where] of [
      [{ from: undefined }, 'from'],
      [{ from: 'over there' }, 'from'],
      // That is at Copperline Halt.
      [{ from: 'signal_gantry' }, 'from'],
      [{ windMs: 0 }, 'windMs'],
      [{ windMs: 30 }, 'windMs'],
      // Wind has to come from somewhere, and nothing else comes over in a line.
      [{ from: 'the-wind' }, 'line'],
      [{ from: 'overhead', line: { inS: 2, strongMs: 5 } }, 'line'],
      [{ from: 'the-wind', line: { inS: 0, strongMs: 5 } }, 'line.inS'],
      [{ from: 'the-wind', line: { inS: 2, strongMs: 50 } }, 'line.strongMs'],
    ] as const) {
      expect(withSound('pine_hollow', sound), JSON.stringify(sound)).toEqual([`pine_hollow.ambience.distantEvents[0].${where}`]);
    }
  });

  it('puts the ultraviolet on a flashlight and on nothing else', () => {
    const base = requireEnvironment('lantern_mesa');
    const with_ = (id: string, ultraviolet: unknown): string[] =>
      validateEnvironment({ ...base, activities: base.activities.map((entry) => (entry.id === id ? { ...entry, ultraviolet } : entry)) }).map(({ path }) => path.replace(/\[\d+\]/, ''));
    expect(with_('flashlight', true)).toEqual([]);
    expect(with_('flashlight', false)).toEqual(['lantern_mesa.activities.ultraviolet']);
    const other = base.activities.find(({ id }) => id !== 'flashlight')!.id;
    expect(with_(other, true)).toEqual(['lantern_mesa.activities.ultraviolet']);
  });

  /** What is said of a campsite with one of its activities written differently. */
  const withActivity = (camp: string, id: string, over: Record<string, unknown>): string[] => {
    const base = requireEnvironment(camp);
    expect(base.activities.some((entry) => entry.id === id), `${id} at ${camp}`).toBe(true);
    return validateEnvironment({ ...base, activities: base.activities.map((entry) => (entry.id === id ? { ...entry, ...over } : entry)) }).map(({ path }) => path.replace(/\[\d+\]/, ''));
  };

  it.each([
    ['ashfall_barrens', 'hot-spring-soak'],
    ['pine_hollow', 'moth-sheet'],
    ['lantern_mesa', 'shadow-puppets'],
    ['foxglove_fells', 'wind-listening'],
    ['meltwater_cirque', 'cairn-reading'],
  ])('%s: has %s at something, and something to be said of having done it', (camp, id) => {
    const { activities, scene } = requireEnvironment(camp);
    const { at, kept } = activities.find((entry) => entry.id === id) as { at?: string; kept?: string };
    expect(scene.landmarks.map((landmark) => landmark.id)).toContain(at);
    expect(kept).toMatch(/\w/);
    expect(withActivity(camp, id, {})).toEqual([]);
    expect(withActivity(camp, id, { kept: undefined })).toEqual([`${camp}.activities.kept`]);
    expect(withActivity(camp, id, { at: undefined })).toEqual([`${camp}.activities.at`]);
    // And of nothing else.
    expect(withActivity(camp, 'fire-tending', { kept: 'you kept it in' })).toEqual([`${camp}.activities.kept`]);
  });

  it('has a blade of grass to blow on at Sweetgrass, and somebody there who would come and look', () => {
    const [camp, id] = ['sweetgrass_coulee', 'grass-whistle'];
    const { activities, wildlife } = requireEnvironment(camp);
    const { brings, kept } = activities.find((entry) => entry.id === id)!;
    expect(kept).toMatch(/\w/);
    // It is a thing about the dark, and about keeping your distance.
    const comes = wildlife.find((species) => species.id === brings!.species)!;
    expect(comes.window).toContain('deep-night');
    expect(comes.haunt!.offM).toBeGreaterThan(20);
    expect(withActivity(camp, id, {})).toEqual([]);
    expect(withActivity(camp, id, { kept: undefined })).toEqual([`${camp}.activities.kept`]);
    expect(withActivity(camp, id, { brings: { ...brings, species: 'curlew' } })).toEqual([`${camp}.activities.brings.species`]);
    expect(withActivity(camp, id, { brings: { ...brings, seen: '' } })).toEqual([`${camp}.activities.brings.seen`]);
    expect(withActivity(camp, 'fire-tending', { brings })).toEqual([`${camp}.activities.brings`]);
  });

  it('has a line of rails at Copperline, and something to be said of either end of it', () => {
    const [camp, id] = ['copperline_halt', 'rail-walking'];
    const { ends, kept, prominence } = requireEnvironment(camp).activities.find((entry) => entry.id === id)!;
    expect(prominence).toBe('signature');
    // How far they got is theirs. There is no number in any of it.
    for (const said of [kept!, ends!.out.found, ends!.out.kept, ends!.back.found, ends!.back.kept]) expect(said).toMatch(/^\D+$/);
    expect(withActivity(camp, id, {})).toEqual([]);
    expect(withActivity(camp, id, { kept: undefined })).toEqual([`${camp}.activities.kept`]);
    expect(withActivity(camp, id, { ends: { ...ends, out: { ...ends!.out, found: '' } } })).toEqual([`${camp}.activities.ends.out.found`]);
    expect(withActivity(camp, id, { ends: { out: ends!.out } })).toEqual([`${camp}.activities.ends.back.found`, `${camp}.activities.ends.back.kept`]);
    expect(withActivity(camp, 'fire-tending', { ends })).toEqual([`${camp}.activities.ends`]);
  });

  it('has a book to sign at Meltwater, which is the secret it says it is, and everybody in it has said something', () => {
    const { activities, secrets } = requireEnvironment('meltwater_cirque');
    const { book } = activities.find(({ id }) => id === 'cairn-reading')!;
    expect(secrets.map(({ id }) => id)).toContain(book!.tells);
    // The oldest first, as far as anybody can tell from what they put.
    const years = book!.pages.map(({ when }) => Number(/(\d{4})$/.exec(when)?.[1] ?? `19${/(\d\d)$/.exec(when)![1]}`));
    expect(years).toEqual([...years].sort((a, b) => a - b));
    // Somebody comes back every few years, and gets better at it.
    const theirs = book!.pages.filter(({ drew }) => drew !== undefined).map(({ drew, by }) => [by, drew]);
    expect(new Set(theirs.map(([by]) => by))).toEqual(new Set([book!.answer.by]));
    const drew = theirs.map(([, how]) => how as number);
    expect(drew).toEqual([...drew].sort((a, b) => a - b));
    expect(book!.answer.drew).toBeGreaterThan(drew.at(-1)!);
    // There is one line in it that nobody has put a name to.
    expect(book!.pages.filter(({ by }) => by === undefined)).toEqual([expect.objectContaining({ hand: 'yours' })]);
    expect(book!.pages.filter(({ hand }) => hand === 'yours')).toHaveLength(1);

    const withBook = (over: Record<string, unknown>): string[] =>
      withActivity('meltwater_cirque', 'cairn-reading', { book: { ...book, ...over } }).map((path) => path.replace(/.*\.book\.?/, '').replace(/\[\d+\]/, ''));
    expect(withBook({})).toEqual([]);
    expect(withBook({ tells: 'somebody_elses' })).toEqual(['tells']);
    expect(withBook({ pages: [] })).toEqual(['pages']);
    const [first, ...rest] = book!.pages;
    expect(withBook({ pages: [{ ...first, says: '' }, ...rest] })).toEqual(['pages.says']);
    expect(withBook({ pages: [{ ...first, hand: 'crayon' }, ...rest] })).toEqual(['pages.hand']);
    expect(withBook({ pages: [{ ...first, when: undefined }, ...rest] })).toEqual(['pages.when']);
    expect(withBook({ since: [...book!.since, book!.since[0]] })).toEqual(['since.id']);
    expect(withBook({ answer: { ...book!.answer, when: '2026' } })).toEqual(['answer.when']);
  });

  it('has rock pools in something, with whoever lives there', () => {
    expect(withActivity('longlight_shore', 'tide-pooling', {})).toEqual([]);
    expect(withActivity('longlight_shore', 'tide-pooling', { resident: undefined })).toEqual(['longlight_shore.activities.resident']);
    expect(withActivity('longlight_shore', 'fire-tending', { resident: 'yes' })).toEqual(['longlight_shore.activities']);
    // And what is said of them with the tide over them is said of the thing they are in.
    expect(withActivity('longlight_shore', 'tide-pooling', { at: 'water-edge' })).toEqual(['longlight_shore.says.covered.water-edge', 'longlight_shore.activities.at']);
  });

  it('knows how much room a thing with sides to it takes, and what nobody gets to', () => {
    const withLandmark = (camp: string, id: string, over: Record<string, unknown>, spot: Record<string, unknown> = {}): string[] => {
      const base = requireEnvironment(camp);
      const landmarks = base.scene.landmarks.map((entry) => (entry.id === id ? { ...entry, ...over, stands: { ...entry.stands, ...spot } } : entry));
      return validateEnvironment({ ...base, scene: { ...base.scene, landmarks } }).map(({ path }) => path.replace(/^.*\]\./, ''));
    };
    const those = (which: (landmark: LandmarkProp) => boolean): (readonly [camp: string, id: string])[] => ENVIRONMENTS.flatMap(({ id, scene }) => scene.landmarks.filter(which).map((landmark) => [id, landmark.id] as const));
    const winged = those(({ stands }) => stands?.wings !== undefined);
    expect(winged.length).toBeGreaterThan(0);
    for (const [camp, id] of winged) {
      expect(withLandmark(camp, id, {})).toEqual([]);
      expect(withLandmark(camp, id, {}, { wings: 2 })).toEqual(['stands.wings']);
      expect(withLandmark(camp, id, {}, { wings: { asideM: 2 } })).toEqual(['stands.wings.roomM']);
      expect(withLandmark(camp, id, {}, { wings: { asideM: 40, roomM: 1 } })).toEqual(['stands.wings.asideM']);
    }
    const afar = those(({ stands }) => stands?.afar !== undefined);
    expect(afar.length).toBeGreaterThan(0);
    for (const [camp, id] of afar) expect(withLandmark(camp, id, {}, { afar: false })).toEqual(['stands.afar']);
  });

  it('rejects a catalogue with duplicate ids', () => {
    const first = ENVIRONMENTS[0];
    if (!first) throw new Error('empty catalogue');
    const issues = validateCatalogue([...ENVIRONMENTS.slice(0, 11), first]);
    expect(issues.some((issue) => issue.message.includes('duplicate environment id'))).toBe(true);
  });

  it('rejects a catalogue that is too small', () => {
    const issues = validateCatalogue(ENVIRONMENTS.slice(0, 3));
    expect(issues.some((issue) => issue.path === 'catalogue')).toBe(true);
  });

  it('throws with every problem listed', () => {
    expect(() => assertValidCatalogue([])).toThrow(/failed validation/);
  });
});

describe('fuels', () => {
  it('only references woods that exist in WOOD_TYPES', () => {
    const known = new Set(Object.keys(WOOD_TYPES));
    for (const environment of ENVIRONMENTS) {
      expect(environment.fuel.sources.length).toBeGreaterThanOrEqual(1);
      for (const source of environment.fuel.sources) {
        expect(known.has(source.woodId)).toBe(true);
        expect(source.weight).toBeGreaterThan(0);
        expect(Number.isFinite(source.weight)).toBe(true);
      }
    }
  });

  it('is kept by something that is there, or under a tree that grows there', () => {
    const base = requireEnvironment('cedar_switchback');
    const wrong = (over: Record<string, unknown>): string[] => {
      const sources = base.fuel.sources.map((source) => (source.woodId === 'oak' ? { ...source, ...over } : source));
      return validateEnvironment({ ...base, fuel: { ...base.fuel, sources } } as EnvironmentManifest).map(({ path }) => path.replace(/^.*sources\[\d\]\./, ''));
    };
    expect(wrong({ by: 'the_two_cedars' })).toEqual([]);
    expect(wrong({ by: 'kit_hemlock' })).toEqual([]);
    expect(wrong({ by: 'the_third_cedar' })).toEqual(['by']);
    expect(wrong({ by: 'kit_cottonwood' }), 'which does not grow there').toEqual(['by']);
    expect(wrong({ sorts: { log: 2, kindling: true } })).toEqual([]);
    expect(wrong({ sorts: {} }), 'then there is none of it').toEqual(['sorts']);
    expect(wrong({ sorts: { planks: 2 } })).toContain('sorts.planks');
    for (const many of [0, 13, 1.5, false, 'two']) expect(wrong({ sorts: { log: many } }), String(many)).toEqual(['sorts.log']);
    expect(wrong({ called: 'the good split maple that somebody left' })).toEqual(['called']);
  });

  it('says of every wood where it is kept, but what is found where it fell', () => {
    const anywhere = ENVIRONMENTS.flatMap(({ id, fuel }) => fuel.sources.filter(({ by }) => by === undefined).map(({ woodId }) => `${id} ${woodId}`));
    // Left behind in the needles, off the edge of the bowl, one limb of it, and dead on the slabs.
    expect(anywhere).toEqual(['pine_hollow oak', 'pine_hollow aspen', 'lantern_mesa pine', 'meltwater_cirque pine']);
  });

  it('never lists the same wood twice at one campsite', () => {
    for (const environment of ENVIRONMENTS) {
      const ids = environment.fuel.sources.map((source) => source.woodId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('exercises every wood type somewhere in the catalogue', () => {
    const used = new Set(
      ENVIRONMENTS.flatMap((environment) => environment.fuel.sources.map((source) => source.woodId)),
    );
    for (const woodId of Object.keys(WOOD_TYPES)) {
      expect(used.has(woodId)).toBe(true);
    }
  });
});

describe('weather profiles', () => {
  it('weights only valid WeatherKinds, all positive', () => {
    for (const environment of ENVIRONMENTS) {
      const entries = Object.entries(environment.weather.weights);
      expect(entries.length).toBeGreaterThan(0);
      for (const [kind, weight] of entries) {
        expect(WEATHER_KINDS).toContain(kind);
        expect(typeof weight).toBe('number');
        expect(weight as number).toBeGreaterThan(0);
      }
    }
  });

  it('lists only real sky events, and never "none"', () => {
    for (const environment of ENVIRONMENTS) {
      for (const event of environment.weather.skyEvents) {
        expect(SKY_EVENTS).toContain(event);
        expect(event).not.toBe('none');
      }
    }
  });

  it('says where to look for whatever it can have in its sky', () => {
    for (const { id, weather, scene } of ENVIRONMENTS) {
      expect(weather.auroraHigh !== undefined, `${id}: how high its aurora comes`).toBe(weather.skyEvents.includes('aurora'));
      const storms = weather.skyEvents.includes('heat-lightning');
      if (storms) expect(weather.lightningBehind !== undefined || scene.water !== undefined, `${id}: what a far storm is behind`).toBe(true);
      else expect(weather.lightningBehind, id).toBeUndefined();
    }
    const sweetgrass = ENVIRONMENTS.find(({ id }) => id === 'sweetgrass_coulee')!;
    const nowhere = { ...sweetgrass, weather: { ...sweetgrass.weather, lightningBehind: 'the_water_tower' } };
    expect(validateEnvironment(nowhere).map((issue) => issue.path)).toEqual([expect.stringContaining('weather.lightningBehind')]);
  });

  it('says how near the fog comes where its file does, and nowhere that somebody could not see their own hand', () => {
    const fells = ENVIRONMENTS.find(({ id }) => id === 'foxglove_fells')!;
    // "On a bad one it closes to six metres and the fold becomes the entire world."
    expect(fells.scene.fog.note).toContain('it closes to six metres');
    expect(fells.weather.fogClosesToM).toBe(6);
    for (const metres of [1, 400, Number.NaN]) {
      const wrong = { ...fells, weather: { ...fells.weather, fogClosesToM: metres } };
      expect(validateEnvironment(wrong).map((issue) => issue.path)).toEqual([expect.stringContaining('weather.fogClosesToM')]);
    }
  });

  it('keeps exposure, sky-event chance and transition times sane', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.weather.exposure).toBeGreaterThanOrEqual(0);
      expect(environment.weather.exposure).toBeLessThanOrEqual(1);
      expect(environment.weather.skyEventChance).toBeGreaterThanOrEqual(0);
      expect(environment.weather.skyEventChance).toBeLessThanOrEqual(1);
      expect(environment.weather.transitionSeconds).toBeGreaterThan(0);
    }
  });

  it('gives each environment a distinct weather profile id', () => {
    const ids = ENVIRONMENTS.map((environment) => environment.weather.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('audio', () => {
  it('only uses reverb spaces the audio engine can build', () => {
    for (const environment of ENVIRONMENTS) {
      expect(REVERB_SPACES).toContain(environment.ambience.reverb);
    }
  });

  it('uses more than one reverb space across the catalogue', () => {
    const spaces = new Set(ENVIRONMENTS.map((environment) => environment.ambience.reverb));
    expect(spaces.size).toBeGreaterThanOrEqual(4);
  });

  it('gives every environment at least two distant sound events', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.ambience.distantEvents.length).toBeGreaterThanOrEqual(2);
      for (const event of environment.ambience.distantEvents) {
        expect(event.weight).toBeGreaterThan(0);
        expect(event.minGapSeconds).toBeGreaterThan(0);
      }
    }
  });

  it('waits for no more wind than there ever is', () => {
    // Usual, and as hard as it blows on a clear night: a sixth of an evening with
    // none of it would be a sound that nobody ever hears.
    for (const { id, weather, ambience } of ENVIRONMENTS) {
      for (const { id: sound, windMs = 0 } of ambience.distantEvents) expect(windMs, `${sound} at ${id}`).toBeLessThan(weather.baseWind * 1.4);
    }
  });
});

describe('the dial of each campsite', () => {
  const calm = { weather: { precipitation: 0, windSpeed: 0.8, fog: 0.04, cloudCover: 0.1 } };
  type Station = RadioProfileSpec['stations'][number];
  /** A night that has all of what that one wants, or none of it, and the set where it has to be for it or nowhere near. */
  const nightWith =
    (which: 0 | 1) =>
    ({ comesIn: { near, fog, wind, sky, fire, pastMidnight } = {} }: Station): RadioConditions => ({
      weather: { ...calm.weather, ...(fog ? { fog: fog[which] } : {}), ...(wind ? { windSpeed: wind[which] } : {}), ...(sky && which ? { skyEvent: sky, skyNoise: 0.6 } : {}) },
      // And as good as it gets anywhere here, for what is no worse for that.
      awayFrom: (what) => (near?.what === what ? near.m[which] : 0),
      ...(fire ? { fire: Math.max(0, fire[which]) } : {}),
      ...(pastMidnight ? { pastMidnight: pastMidnight[which] } : {}),
    });
  const [badFor, goodFor] = [nightWith(0), nightWith(1)];
  /** How well it ever comes in, in as long as it takes the slowest of them to come up and to swell. */
  const atItsBest = (state: RadioState, station: Station, conditions: RadioConditions): number => {
    let best = 0;
    for (let t = 0; t < (station.comesIn?.fades ? station.comesIn.fades[1] * 3 : 6); t += SIM_DT) {
      stepRadio(state, SIM_DT, conditions);
      if (state.reception.stationId === station.id) best = Math.max(best, state.reception.clarity);
    }
    return best;
  };
  const set = (radio: RadioProfileSpec, seed = 1) => {
    const state = createRadio(radio, { campsiteSeed: seed });
    setRadioPower(state, true);
    return state;
  };

  it('has every station on it in what that band is counted in', () => {
    const pine = requireEnvironment('pine_hollow');
    const wrong = (dial: number, band: string): string[] =>
      validateEnvironment({ ...pine, radio: { ...pine.radio, stations: [{ ...pine.radio.stations[0]!, dial, band }] } }).map(({ path }) => path.replace(/^.*radio\./, ''));
    expect(wrong(88.7, 'fm')).toEqual([]);
    expect(wrong(27_185, 'shortwave')).toEqual([]);
    // Megahertz on a band that is in kilohertz, and the other way round.
    for (const [dial, band] of [[27.185, 'shortwave'], [112.2, 'am'], [1290, 'fm'], [9330, 'am']] as const) expect(wrong(dial, band), `${dial} on ${band}`).toEqual(['stations[0].dial']);
  });

  it('has nobody on it who cannot be had, on the worst night for it', () => {
    // "0..1 signal quality here. Low is atmosphere, not punishment."
    for (const { id, radio } of ENVIRONMENTS) {
      for (const station of radio.stations) {
        // The baseline is a third less on a bad night: `varyRadioProfile`.
        const state = set({ ...radio, baseReception: radio.baseReception * 0.68 });
        tuneToStation(state, station.id);
        // What the three that have something to tell wait for.
        expect(atItsBest(state, station, goodFor(station)), `${station.id} at ${id}`).toBeGreaterThan(0.4);
        // And in all that time it has not been lost to the one next to it.
        expect(state.reception.stationId, `${station.id} at ${id}`).toBe(station.id);
      }
    }
  });

  it('has somebody on it to be heard from the log, where the radio stands, whatever it is like in the best place', () => {
    for (const { id, radio } of ENVIRONMENTS) {
      if (!radio.bestAt) continue;
      for (const station of radio.stations) {
        const state = set(radio);
        tuneToStation(state, station.id);
        expect(atItsBest(state, station, { ...goodFor(station), awayFrom: () => 99 }), `${station.id} at ${id}`).toBeGreaterThan(0.3);
      }
    }
  });

  it('is between stations when it is first switched on', () => {
    for (const { id, radio } of ENVIRONMENTS) expect(receptionAt(set(radio), calm).betweenStations, id).toBe(true);
  });

  it('comes to every one of them by being turned a step at a time', () => {
    for (const { id, radio } of ENVIRONMENTS) {
      for (const station of radio.stations) {
        const state = set(radio);
        setBand(state, station.band);
        tuneTo(state, 0);
        // A press of an arrow key. All of a band is a hundred and something of them.
        const wait = (seconds: number): boolean => {
          for (let t = 0; t < seconds && state.reception.stationId !== station.id; t += SIM_DT) stepRadio(state, SIM_DT, goodFor(station));
          return state.reception.stationId === station.id;
        };
        let presses = 0;
        while (!wait(0.1) && presses < 200) {
          turnDial(state, 1.5);
          presses++;
        }
        expect(presses, `${station.id} at ${id}`).toBeLessThan(160);
        for (let t = 0; t < 3; t += SIM_DT) stepRadio(state, SIM_DT, goodFor(station));
        expect(Math.abs(state.dial + state.drift - station.dial), `${station.id} at ${id}`).toBeLessThan(state.bands[station.band].halfWidth * 0.1);
      }
    }
  });

  it('has the ones that are only there somewhere, or sometimes, there and then and not otherwise', () => {
    const some = ENVIRONMENTS.flatMap(({ id, radio }) => radio.stations.filter((station) => !isAlwaysThere(station)).map((station) => ({ id, radio, station })));
    // "Comes in only from the bridge", "fades out entirely when the wind rises", "only there when the wind drops", "after midnight", "fades entirely when the cloud comes down", "gone the moment the fog lifts".
    const gone = ['marine_wx_cedar', 'the_slot_signal', 'kbex_913', 'repeater_ghost', 'skip_760', 'kfel_1027', 'fog_station', 'aurora_static'];
    expect(some.map(({ station }) => station.id).sort()).toEqual([...gone, 'gap_signal'].sort());
    for (const { id, radio, station } of some) {
      const state = set(radio);
      tuneToStation(state, station.id);
      for (let t = 0; t < 6; t += SIM_DT) stepRadio(state, SIM_DT, badFor(station));
      // "It gets clearer when the fire is high": with none at all there is less of that one, and not nothing.
      if (gone.includes(station.id)) expect(state.reception.clarity, `${station.id} at ${id}`).toBeLessThan(0.05);
      else expect(state.reception.clarity, `${station.id} at ${id}`).toBeGreaterThan(0.25);
      expect(atItsBest(state, station, goodFor(station)), `${station.id} at ${id}`).toBeGreaterThan(state.reception.stationId === station.id ? 0.4 : 1);
    }
  });

  it('waits for no more wind or fire than there is, and for no later than anybody stays', () => {
    for (const { weather, radio } of ENVIRONMENTS) {
      for (const { id, comesIn } of radio.stations) {
        // There is more wind than that on some nights and less on others, or it would always be there or never.
        if (comesIn?.wind) expect([Math.max(...comesIn.wind) < weather.baseWind * 2.2, Math.min(...comesIn.wind) > weather.baseWind * 0.5], id).toEqual([true, true]);
        if (comesIn?.fire) expect(Math.max(...comesIn.fire), id).toBeLessThan(0.9);
        // They come three and a half hours before that, and it gets light five after it.
        if (comesIn?.pastMidnight) expect([comesIn.pastMidnight[0] > -3.5, comesIn.pastMidnight[1] < 2], id).toEqual([true, true]);
      }
    }
  });

  it('has something of its own on every station, in so many words', () => {
    const said = new Map<string, string>();
    for (const { id, radio } of ENVIRONMENTS) {
      for (const station of radio.stations) {
        const plays = station.plays ?? [];
        expect(plays.length, `${station.id} at ${id}`).toBeGreaterThan(0);
        // Somebody who cannot hear it is told what it is, but for what is over before they have read that.
        for (const { sounds, forS, said: label } of plays) if (forS[1] > 35) expect(label, `${sounds} on ${station.id}`).toBeTruthy();
        for (const [, words] of plays.flatMap(({ says = [] }) => says)) {
          expect(isOfTheGame(words), `${station.id}: ${words}`).toBe(false);
          // "You are on the air." is what anybody would say. What is longer than that is not said on two stations.
          if (words.split(/\s+/).length < 6) continue;
          expect(said.get(words) ?? station.id, words).toBe(station.id);
          said.set(words, station.id);
        }
      }
    }
    expect(said.size).toBeGreaterThan(140);
  });

  it('loops every eight minutes at Longlight, as it says', () => {
    const { plays } = requireEnvironment('longlight_shore').radio.stations.find(({ id }) => id === 'coast_wx')!;
    for (const turn of [0, 1, 7]) {
      const loop = plays!.map((_, n) => programmeSegment(requireEnvironment('longlight_shore').radio.stations[0]!, 5, turn * plays!.length + n));
      expect(loop.reduce((sum, { durationSeconds }) => sum + durationSeconds, 0)).toBeCloseTo(480, 6);
    }
    // And it is the same forecast, all evening.
    const loops = [0, 4].map((turn) => plays!.map((_, n) => programmeSegment(requireEnvironment('longlight_shore').radio.stations[0]!, 5, turn * plays!.length + n, [], 9).says));
    expect(loops[1]).toEqual(loops[0]);
  });

  it('only plays what there is a way of making the sound of, and is in the places there are', () => {
    const cedar = requireEnvironment('cedar_switchback');
    const wrong = (more: Record<string, unknown>): string[] =>
      validateEnvironment({ ...cedar, radio: { ...cedar.radio, stations: [{ ...cedar.radio.stations[0]!, ...more }, ...cedar.radio.stations.slice(1)] } }).map(({ path }) => path.replace(/^.*stations\[0\]\./, ''));
    const plays = [{ sounds: 'four-notes', forS: [180, 320], said: 'four notes' }];
    const near = { what: 'plank_bridge', m: [8, 4] };
    expect(wrong({ plays, comesIn: { near, fog: [0.2, 0.8] } })).toEqual([]);
    expect(wrong({ comesIn: { fog: [0.8, 0.2] } })).toEqual([]);
    expect(wrong({ plays: [] })).toEqual(['plays']);
    expect(wrong({ plays: [{ ...plays[0], sounds: 'a kazoo' }] })).toEqual(['plays[0].sounds']);
    expect(wrong({ plays: [{ ...plays[0], forS: [320, 180] }] })).toEqual(['plays[0].forS']);
    expect(wrong({ plays: [{ ...plays[0], forS: [0, 180] }] })).toEqual(['plays[0].forS[0]']);
    expect(wrong({ plays: [{ ...plays[0], said: 'four notes, again and again and again and again' }] })).toEqual(['plays[0].said']);
    expect(wrong({ comesIn: {} })).toEqual(['comesIn']);
    expect(wrong({ comesIn: { near: { ...near, what: 'the_ferry' } } })).toEqual(['comesIn.near.what']);
    // Nearer by is where there is more of it.
    expect(wrong({ comesIn: { near: { ...near, m: [4, 8] } } })).toEqual(['comesIn.near.m']);
    expect(wrong({ comesIn: { near: { ...near, overM: 6 } } })).toEqual([]);
    expect(wrong({ comesIn: { near: { ...near, overM: -1 } } })).toEqual(['comesIn.near.overM']);
    expect(wrong({ comesIn: { fog: [0.5, 0.5] } })).toEqual(['comesIn.fog']);
    expect(wrong({ comesIn: { near: { ...near, what: 'the-trail' }, wind: [6, 3], fire: [-0.9, 0.75], pastMidnight: [-1.5, 0.5], sky: 'aurora', fades: [0.4, 40] } })).toEqual([]);
    expect(wrong({ comesIn: { wind: [6, 60] } })).toEqual(['comesIn.wind[1]']);
    expect(wrong({ comesIn: { fire: [0, 2] } })).toEqual(['comesIn.fire[1]']);
    expect(wrong({ comesIn: { pastMidnight: [-1, 23] } })).toEqual(['comesIn.pastMidnight[1]']);
    expect(wrong({ comesIn: { sky: 'a rainbow' } })).toEqual(['comesIn.sky']);
    expect(wrong({ comesIn: { fades: [1.2, 1] } })).toEqual(['comesIn.fades[0]', 'comesIn.fades[1]']);
    expect(wrong({ comesIn: { fades: [0.4] } })).toContain('comesIn.fades');
  });

  it('has somebody to say whatever is said, and says nothing else where it ought not to', () => {
    const cedar = requireEnvironment('cedar_switchback');
    const wrong = (...plays: Record<string, unknown>[]): string[] =>
      validateEnvironment({ ...cedar, radio: { ...cedar.radio, stations: [{ ...cedar.radio.stations[0]!, plays }, ...cedar.radio.stations.slice(1)] } }).map(({ path }) => path.replace(/^.*stations\[0\]\.plays/, ''));
    const talk = { sounds: 'talk', forS: [5, 9], said: 'somebody', says: [['ranger', 'Road {open|shut}. Snow, {2..9} {inches|feet}.', 1]] };
    const record = { sounds: 'night-piano', forS: [100, 160], said: 'a piano' };
    expect(wrong(talk, record, { ...record, again: 1 }, { ...talk, over: 'repeater', tonights: true }, { sounds: 'another-tongue', forS: [40, 60], by: 'warm' }, { sounds: 'morse', forS: [9, 9], sends: 'ABC' })).toEqual([]);
    expect(wrong({ ...talk, says: undefined })).toEqual(['[0].says']);
    expect(wrong({ ...record, says: talk.says })).toEqual(['[0].says']);
    expect(wrong({ ...talk, says: [['the moon', 'Good evening.']] })).toEqual(['[0].says[0][0]']);
    expect(wrong({ ...talk, says: [['ranger', 'Road {open|shut.']] })).toEqual(['[0].says[0][1]']);
    expect(wrong({ ...talk, says: [['ranger', 'Road {open|{shut}|closed}.']] })).toEqual([]);
    expect(wrong({ ...talk, says: [['ranger', 'Road open.', -2]] })).toEqual(['[0].says[0][2]']);
    expect(wrong({ ...talk, over: 'telephone' })).toEqual(['[0].over']);
    expect(wrong({ ...talk, tonights: false })).toEqual(['[0].tonights']);
    expect(wrong({ ...record, tonights: true })).toEqual(['[0].tonights']);
    expect(wrong({ sounds: 'another-tongue', forS: [40, 60] })).toEqual(['[0].by']);
    expect(wrong({ ...talk, by: 'warm' })).toEqual(['[0].by']);
    expect(wrong({ sounds: 'morse', forS: [9, 9] })).toEqual(['[0].sends']);
    expect(wrong({ sounds: 'morse', forS: [9, 9], sends: 'abc' })).toEqual(['[0].sends']);
    // There has not been one yet.
    expect(wrong({ ...record, again: 1 })).toEqual(['[0].again']);
    expect(wrong(talk, { ...record, again: 2 })).toEqual(['[1].again']);
    expect(wrong(talk, { ...record, again: 0.5 })).toContain('[1].again');
  });

  it('is best somewhere that there is', () => {
    const narrows = requireEnvironment('loonwater_narrows');
    const wrong = (bestAt: unknown): string[] => validateEnvironment({ ...narrows, radio: { ...narrows.radio, bestAt } }).map(({ path }) => path.replace(/^.*radio\./, ''));
    const { bestAt } = narrows.radio;
    expect(wrong(bestAt)).toEqual([]);
    expect(wrong(undefined)).toEqual([]);
    expect(wrong({ ...bestAt, what: 'the-trail' })).toEqual([]);
    expect(wrong({ ...bestAt, what: 'the_ferry' })).toEqual(['bestAt.what']);
    expect(wrong({ ...bestAt, m: [3, 12] })).toEqual(['bestAt.m']);
    expect(wrong({ ...bestAt, elsewhere: 2 })).toEqual(['bestAt.elsewhere']);
    expect(wrong('the_point')).toEqual(['bestAt']);
  });

  it('has what is on the radio on one of the stations there, and the other set on one of them too', () => {
    const halt = requireEnvironment('copperline_halt');
    const paths = (changed: unknown): string[] => validateEnvironment(changed).map(({ path }) => path.replace(/^copperline_halt\./, '').replace(/^secrets\[\d\]\./, ''));
    const onAir = (more: Record<string, unknown>): string[] =>
      paths({ ...halt, secrets: halt.secrets.map((secret) => (secret.onAir ? { ...secret, onAir: { ...secret.onAir, ...more } } : secret)) });
    expect(onAir({})).toEqual([]);
    expect(onAir({ during: 'hum-in-a-room' })).toEqual([]);
    expect(onAir({ station: 'khol_887', during: undefined })).toEqual(['onAir.station']);
    // It would wait all night for something that station never plays.
    expect(onAir({ during: 'run-out' })).toEqual(['onAir.during']);
    expect(onAir({ besides: 'kgrs_945' })).toEqual(['onAir.besides']);
    const leftOn = (more: Record<string, unknown>): string[] => paths({ ...halt, radio: { ...halt.radio, leftOn: { ...halt.radio.leftOn, ...more } } });
    expect(leftOn({ at: 'lamp_post' })).toEqual([]);
    expect(leftOn({ at: 'the_waiting_room' })).toEqual(['radio.leftOn.at']);
    expect(leftOn({ station: 'khol_887' })).toEqual(['radio.leftOn.station', 'onAir.besides']);
  });
});

describe('content minimums', () => {
  it('gives every environment at least two secrets, all optional and gating nothing', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.secrets.length).toBeGreaterThanOrEqual(2);
      expect(environment.secrets.length).toBeLessThanOrEqual(4);
      for (const secret of environment.secrets) {
        expect(secret.optional).toBe(true);
        expect(secret.gatesNothing).toBe(true);
        if (secret.oneTime) {
          expect(typeof secret.leavesEvidence).toBe('string');
          expect((secret.leavesEvidence ?? '').length).toBeGreaterThan(0);
        } else {
          expect(secret.leavesEvidence).toBeNull();
        }
      }
    }
  });

  it('gives every environment at least one wildlife entry', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.wildlife.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives every environment at least one individually persistent animal', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.wildlife.some((entry) => entry.canPersist)).toBe(true);
    }
  });

  it('gives every environment at least one radio station', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.radio.stations.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives every environment a signature activity and fire tending', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.activities.some((activity) => activity.prominence === 'signature')).toBe(true);
      expect(environment.activities.some((activity) => activity.id === 'fire-tending')).toBe(true);
    }
  });

  it('gives every environment at least two procedural variations and two invariants', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.procedural.variations.length).toBeGreaterThanOrEqual(2);
      expect(environment.procedural.invariants.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('SM-01 flavour', () => {
  it('only weights quirks that exist in QUIRK_POOL', () => {
    const known = new Set(QUIRK_POOL.map((quirk) => quirk.id));
    for (const environment of ENVIRONMENTS) {
      const entries = Object.entries(environment.machine.quirkWeights);
      expect(entries.length).toBeGreaterThan(0);
      for (const [quirkId, weight] of entries) {
        expect(known.has(quirkId)).toBe(true);
        expect(weight).toBeGreaterThan(0);
      }
    }
  });

  it('has no two machines that freeze over in the same way', () => {
    const own = ENVIRONMENTS.map(({ machine: { frost } }) => JSON.stringify(frost));
    expect(new Set(own).size).toBe(ENVIRONMENTS.length);
  });

  it('does what the note beside it says the frost does', () => {
    const { frost: ashfall } = requireEnvironment('ashfall_barrens').machine;
    expect([ashfall.on, ashfall.panels]).toEqual(['bloom', ['front', 'right']]);
    expect(requireEnvironment('cedar_switchback').machine.frost.to).toBe('runs');
    expect(requireEnvironment('cicada_bottoms').machine.frost.to).toBe('sheets');
    expect(requireEnvironment('copperline_halt').machine.frost.on).toBe('chalk');
    expect(requireEnvironment('longlight_shore').machine.frost.spreads).toBe('middle');
    expect(requireEnvironment('mirror_flats').machine.frost).toMatchObject({ spreads: 'evenly', to: 'runs', on: 'salt' });
    expect(requireEnvironment('pine_hollow').machine.frost.ink).toBe('blue');
    expect(requireEnvironment('sweetgrass_coulee').machine.frost.ink).toBe('gold');
    // "Frost never leaves", and only there.
    expect(ENVIRONMENTS.filter(({ machine }) => machine.frost.keeps !== undefined).map(({ id }) => id)).toEqual(['meltwater_cirque']);
    // "On the coldest nights the whole windward panel goes white before the blue phase even starts."
    const { cold } = requireEnvironment('loonwater_narrows').machine.frost;
    expect(cold!.comes.find(([, come]) => come > 0.8)![0]).toBeLessThan(0);
    // "The heaviest frost pattern the machine ever produces."
    const heaviest = [...ENVIRONMENTS].sort((a, b) => (b.machine.frost.heavy ?? 1) - (a.machine.frost.heavy ?? 1))[0]!;
    expect(heaviest.id).toBe('foxglove_fells');
    // "It is gone from the door within thirty seconds."
    const { stays, goes } = requireEnvironment('lantern_mesa').machine.frost;
    expect((stays as number) + goes).toBeLessThan(30);
  });

  it('turns away a frost that could not be', () => {
    const base = requireEnvironment('pine_hollow');
    const wrongWith = (frost: unknown): string[] =>
      validateEnvironment({ ...base, machine: { ...base.machine, frost } }).map(({ path }) => path.replace('pine_hollow.machine.', ''));
    const { frost } = base.machine;
    expect(wrongWith(frost)).toEqual([]);
    expect(wrongWith(undefined)).toEqual(['frost']);
    expect(wrongWith({ ...frost, spreads: 'sideways' })).toEqual(['frost.spreads']);
    expect(wrongWith({ ...frost, ink: 'green' })).toEqual(['frost.ink']);
    expect(wrongWith({ ...frost, to: 'dust' })).toEqual(['frost.to']);
    expect(wrongWith({ ...frost, on: 'moss' })).toEqual(['frost.on']);
    expect(wrongWith({ ...frost, panels: ['back'] })).toEqual(['frost.panels[0]']);
    // None of it is there to begin with, it comes later and later, and all of it is 1.
    expect(wrongWith({ ...frost, comes: [[0, 0.2], [1, 1]] })).toEqual(['frost.comes[0][1]']);
    expect(wrongWith({ ...frost, comes: [[0.5, 0], [0.2, 1]] })).toEqual(['frost.comes[1][0]']);
    expect(wrongWith({ ...frost, comes: [[0, 0], [1, 1.4]] })).toEqual(['frost.comes[1][1]']);
    expect(wrongWith({ ...frost, comes: [[0, 0]] })).toEqual(['frost.comes']);
    expect(wrongWith({ ...frost, stays: 'open' })).toEqual(['frost.stays']);
    expect(wrongWith({ ...frost, goes: 0 })).toEqual(['frost.goes']);
    expect(wrongWith({ ...frost, keeps: 1 })).toEqual(['frost.keeps']);
    expect(wrongWith({ ...frost, cold: { belowC: 2, comes: [[-0.6, 0.1], [0, 1]] } })).toEqual(['frost.cold.comes[0][1]']);
  });

  it('has no two machines standing on the same thing', () => {
    expect(new Set(ENVIRONMENTS.map(({ machine }) => machine.stands)).size).toBe(ENVIRONMENTS.length);
  });

  it.each([
    ['pine_hollow', 'pad', [], /poured concrete pad/],
    ['foxglove_fells', 'slates', [], /four slate pads/],
    ['loonwater_narrows', 'bedrock', [], /bolted to the same granite.*lichen has grown right up to the base plate/],
    ['cicada_bottoms', 'deck', ['puddle'], /puddle of condensate under the left rear foot.*stained the decking/],
    ['ashfall_barrens', 'gravel', [], /bed of gravel/],
    ['copperline_halt', 'sleepers', ['fuse'], /railway equipment.*spare fuse to the handle/],
    ['cedar_switchback', 'moss', [], /Moss has started on the north side/],
    ['mirror_flats', 'crust', [], /Salt has crept up the machine’s feet/],
    ['meltwater_cirque', 'ice', [], /In air this cold/],
    ['longlight_shore', 'sand', ['rusted'], /badge screws are rust-haloed.*enamel above the door has gone chalky/],
    ['lantern_mesa', 'dust', ['bleached'], /top surfaces of this unit down to a chalky near-white/],
    ['sweetgrass_coulee', 'grass', ['dusty', 'tally'], /Dust has got into everything.*hand-drawn tally of runs/],
  ] as const)('stands, and has come to look, as the note beside it says, at %s', (id, stands, shows, says) => {
    const { machine } = requireEnvironment(id);
    expect(machine.flavourNote).toMatch(says);
    expect([machine.stands, machine.shows ?? []]).toEqual([stands, [...shows]]);
  });

  it('has had as much sun and as much salt as there is where it stands', () => {
    const by = (what: 'sun' | 'rust') => [...ENVIRONMENTS].sort((a, b) => b.machine.weathered[what] - a.machine.weathered[what]).map(({ id }) => id);
    expect(by('rust')[0]).toBe('longlight_shore');
    expect(by('rust').at(-1)).toBe('lantern_mesa');
    // "While the shaded side is still factory enamel." And none gets down to the bottom of the canyon.
    expect(by('sun').slice(-2)).toEqual(['lantern_mesa', 'cedar_switchback']);
  });

  it('turns away a machine that has stood nowhere', () => {
    const base = requireEnvironment('sweetgrass_coulee');
    const wrongWith = (over: Partial<Record<keyof typeof base.machine, unknown>>): string[] =>
      validateEnvironment({ ...base, machine: { ...base.machine, ...over } }).map(({ path }) => path.replace('sweetgrass_coulee.machine.', ''));
    expect(wrongWith({})).toEqual([]);
    expect(wrongWith({ shows: undefined })).toEqual([]);
    expect(wrongWith({ stands: undefined })).toEqual(['stands']);
    expect(wrongWith({ stands: 'carpet' })).toEqual(['stands']);
    expect(wrongWith({ shows: ['dusty', 'haunted'] })).toEqual(['shows[1]']);
    expect(wrongWith({ shows: 'dusty' })).toEqual(['shows']);
    expect(wrongWith({ weathered: undefined })).toEqual(['weathered']);
    expect(wrongWith({ weathered: { sun: 1.2, rust: 0.5 } })).toEqual(['weathered.sun']);
    expect(wrongWith({ weathered: { sun: 1, rust: 3 } })).toEqual(['weathered.rust']);
  });
});

describe('performance hints', () => {
  it('stays inside the mid-tier budgets from ARCHITECTURE.md §10', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.performance.midTierDrawCalls).toBeLessThanOrEqual(MID_TIER_DRAW_CALL_BUDGET);
      expect(environment.performance.midTierTriangles).toBeLessThanOrEqual(MID_TIER_TRIANGLE_BUDGET);
      expect(environment.performance.dynamicLights).toBeLessThanOrEqual(DYNAMIC_LIGHT_BUDGET);
      expect(environment.performance.lowTierCuts.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('variety across the launch set (spec §5.4)', () => {
  it('covers warm and cold', () => {
    const bands = new Set(ENVIRONMENTS.map((environment) => environment.character.temperature));
    expect(bands.has('hot') || bands.has('warm')).toBe(true);
    expect(bands.has('cold') || bands.has('freezing')).toBe(true);
    expect(bands.size).toBeGreaterThanOrEqual(4);
  });

  it('covers wet and dry', () => {
    const bands = new Set(ENVIRONMENTS.map((environment) => environment.character.moisture));
    expect(bands.has('wet') || bands.has('damp')).toBe(true);
    expect(bands.has('arid') || bands.has('dry')).toBe(true);
    expect(bands.size).toBeGreaterThanOrEqual(4);
  });

  it('covers a range of altitudes', () => {
    const bands = new Set(ENVIRONMENTS.map((environment) => environment.character.altitude));
    expect(bands.size).toBeGreaterThanOrEqual(4);
  });

  it('covers a range of tree cover including none and canopy', () => {
    const covers = new Set(ENVIRONMENTS.map((environment) => environment.character.treeCover));
    expect(covers.has('none')).toBe(true);
    expect(covers.has('canopy')).toBe(true);
    expect(covers.size).toBeGreaterThanOrEqual(4);
  });

  it('includes environments with and without water, and several kinds of it', () => {
    const kinds = ENVIRONMENTS.map((environment) => environment.character.water);
    expect(kinds.filter((kind) => kind === 'none').length).toBeGreaterThanOrEqual(2);
    expect(new Set(kinds.filter((kind) => kind !== 'none')).size).toBeGreaterThanOrEqual(7);
  });

  it('gives every environment its own ground material', () => {
    const grounds = ENVIRONMENTS.map((environment) => environment.scene.ground);
    expect(new Set(grounds).size).toBe(ENVIRONMENTS.length);
  });

  it('keeps the eeriness mean where CONCEPTS.md says it is', () => {
    const levels = ENVIRONMENTS.map((environment) => environment.character.eeriness);
    const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
    expect(mean).toBeCloseTo(3.2, 1);
  });

  it('spans eeriness without ever losing the cozy end', () => {
    const levels = ENVIRONMENTS.map((environment) => environment.character.eeriness);
    expect(Math.min(...levels)).toBeLessThanOrEqual(2);
    expect(Math.max(...levels)).toBeGreaterThanOrEqual(4);
    // A catalogue that skewed strange would fight the mood calibration (§2.2).
    const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
    expect(mean).toBeLessThanOrEqual(3.6);
  });

  it('varies draw distance enormously, which is what makes places feel different', () => {
    const distances = ENVIRONMENTS.map((environment) => environment.scene.drawDistanceM);
    expect(Math.min(...distances)).toBeLessThanOrEqual(50);
    expect(Math.max(...distances)).toBeGreaterThanOrEqual(200);
  });
});

describe('lookup helpers', () => {
  it('lists every environment', () => {
    expect(listEnvironments()).toHaveLength(ENVIRONMENTS.length);
    expect(environmentIds()).toHaveLength(ENVIRONMENTS.length);
  });

  it('finds an environment by id', () => {
    const found = getEnvironment(DEFAULT_ENVIRONMENT_ID);
    expect(found?.id).toBe(DEFAULT_ENVIRONMENT_ID);
    expect(requireEnvironment(DEFAULT_ENVIRONMENT_ID)).toBe(found);
  });

  it('returns undefined for an unknown id and throws only when required', () => {
    expect(getEnvironment('atlantis')).toBeUndefined();
    expect(() => requireEnvironment('atlantis')).toThrow(/Unknown environment id/);
  });
});

describe('palette helper', () => {
  it('converts every authored night palette colour to linear RGB in range', () => {
    for (const environment of ENVIRONMENTS) {
      const palette = environment.scene.nightPalette;
      const colours = [
        palette.zenith,
        palette.horizon,
        palette.ground,
        palette.foliage,
        palette.rock,
        palette.fireGlow,
        palette.moonlight,
        palette.shadow,
        ...(palette.water ? [palette.water] : []),
      ];
      for (const colour of colours) {
        const [r, g, b] = hexToLinearRgb(colour);
        for (const channel of [r, g, b]) {
          expect(Number.isFinite(channel)).toBe(true);
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('regions', () => {
  it('only references known regions in affinity hints', () => {
    for (const environment of ENVIRONMENTS) {
      for (const region of Object.keys(environment.discovery.affinities)) {
        expect(REGIONS).toContain(region);
      }
    }
  });
});

describe('what makes each campsite itself', () => {
  /**
   * These are the fields that reach a player as the difference between one
   * place and another. Each of them was, for most of this project's life,
   * written and wired to nothing — so what is being guarded here is not the
   * values but the fact that they are *not all the same value*. A catalogue
   * whose twelve campsites agree about everything is a catalogue with one
   * campsite in it.
   */
  it('gives every campsite its own firelight', () => {
    const glows = new Set(ENVIRONMENTS.map((e) => e.scene.nightPalette.fireGlow));
    expect(glows.size).toBeGreaterThan(ENVIRONMENTS.length / 2);
    for (const environment of ENVIRONMENTS) {
      // Firelight, in a form three.js can take straight from the manifest.
      expect(environment.scene.nightPalette.fireGlow).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('gives every campsite its own arrival, in five beats', () => {
    for (const environment of ENVIRONMENTS) {
      const arrival = environment.arrival;
      for (const beat of [arrival.approach, arrival.firstHeard, arrival.firstSeen, arrival.underfoot, arrival.arrivalBeat]) {
        expect(beat.length, `${environment.id} has a beat nobody wrote`).toBeGreaterThan(30);
      }
      expect(arrival.walkSeconds.min).toBeGreaterThan(0);
    }
    // And no two campsites open on the same line, in what is written of them or in what they say.
    for (const opening of [(e: EnvironmentManifest) => e.arrival.firstHeard, (e: EnvironmentManifest) => e.says.way.heard]) {
      expect(new Set(ENVIRONMENTS.map(opening)).size).toBe(ENVIRONMENTS.length);
    }
  });

  it('gives every campsite named things with something to say', () => {
    for (const environment of ENVIRONMENTS) {
      expect(environment.scene.landmarks.length, `${environment.id} has no landmarks`).toBeGreaterThan(1);
      for (const landmark of environment.scene.landmarks) {
        expect(landmark.note.length, `${landmark.id} has nothing to say`).toBeGreaterThan(20);
        expect(landmark.label.length).toBeGreaterThan(2);
      }
    }
  });

  it('gives every campsite a soundscape of its own', () => {
    const fingerprints = new Set(
      ENVIRONMENTS.map((e) =>
        [
          e.ambience.wind.character,
          e.ambience.wind.baseLevel.toFixed(2),
          e.ambience.insectDensity.toFixed(2),
          e.ambience.waterPresence.toFixed(2),
          e.ambience.reverb,
        ].join('/'),
      ),
    );
    expect(fingerprints.size).toBe(ENVIRONMENTS.length);
    for (const environment of ENVIRONMENTS) {
      expect(environment.ambience.distantEvents.length, `${environment.id} is never heard from`).toBeGreaterThan(1);
      expect(environment.ambience.wind.material.length).toBeGreaterThan(4);
    }
  });

  it('gives every campsite an opinion about its own SM-01', () => {
    for (const environment of ENVIRONMENTS) {
      expect(Object.keys(environment.machine.quirkWeights).length, `${environment.id} has no opinion`).toBeGreaterThan(0);
      expect(environment.machine.flavourNote.length).toBeGreaterThan(30);
      expect(environment.machine.stickerHint.length).toBeGreaterThan(4);
      expect(environment.machine.frostNote.length).toBeGreaterThan(20);
    }
  });
});

/**
 * The half of ARCHITECTURE §9.1 that a schema cannot enforce.
 *
 * A field can be validated into existence — `validate.ts` does that — without
 * anything ever reading it. These tests are the other half: they hold the
 * catalogue and the code that consumes it against each other, so that a new
 * variation, a new activity note or a campsite whose cover contradicts its sky
 * is a failing test rather than a paragraph nobody sees.
 */
describe('every authored field reaches somebody', () => {
  /*
   * The guard on §5.4.
   *
   * `VARIATION_ROLES` in `packages/sim` is exhaustive over the catalogue by
   * construction: a variation is either mapped to a dial the simulation turns
   * or explicitly recorded as driving nothing. Adding one to a manifest
   * without deciding which it is fails here rather than shipping as another
   * range that never gets rolled.
   */
  it('has decided what each of its sixty variations does', () => {
    const undecided: string[] = [];
    for (const environment of ENVIRONMENTS) {
      for (const variation of environment.procedural.variations) {
        if (!(variation.id in VARIATION_ROLES)) undecided.push(`${environment.id}/${variation.id}`);
      }
    }
    expect(undecided, 'unmapped variations — add them to VARIATION_ROLES').toEqual([]);
  });

  it('carries no role mapping for a variation no campsite declares', () => {
    const declared = new Set(
      ENVIRONMENTS.flatMap((environment) => environment.procedural.variations.map((v) => v.id)),
    );
    const orphaned = Object.keys(VARIATION_ROLES).filter((id) => !declared.has(id));
    expect(orphaned, 'role mappings for variations nothing declares').toEqual([]);
  });

  it('actually turns most of what it declares', () => {
    const all = ENVIRONMENTS.flatMap((environment) => environment.procedural.variations);
    const wired = all.filter((v) => VARIATION_ROLES[v.id] != null);
    expect(wired.length / all.length).toBeGreaterThan(0.7);
  });

  it('gives every campsite at least one variation that does something', () => {
    for (const environment of ENVIRONMENTS) {
      const wired = environment.procedural.variations.filter((v) => VARIATION_ROLES[v.id] != null);
      expect(wired.length, `${environment.id} varies nothing`).toBeGreaterThanOrEqual(3);
    }
  });

  /*
   * The two axes that describe the same thing from opposite sides.
   *
   * `treeCover` says how much canopy there is; `skyOpenness` says how much sky
   * is left. They are authored independently and they had better agree, or the
   * renderer is reading one of them and drawing a place the other describes.
   */
  it('keeps a campsite’s canopy and its sky openness in agreement', () => {
    const CEILING: Record<string, number> = {
      none: 1.01,
      sparse: 1.01,
      open: 0.95,
      moderate: 0.85,
      dense: 0.55,
      canopy: 0.3,
    };
    const FLOOR: Record<string, number> = {
      none: 0.7,
      sparse: 0.55,
      open: 0.4,
      moderate: 0.2,
      dense: 0.05,
      canopy: 0,
    };
    for (const environment of ENVIRONMENTS) {
      const cover = environment.character.treeCover;
      const sky = environment.scene.skyOpenness;
      expect(sky, `${environment.id} is ${cover} but claims ${sky} sky`).toBeLessThanOrEqual(
        CEILING[cover] as number,
      );
      expect(sky, `${environment.id} is ${cover} but claims only ${sky} sky`).toBeGreaterThanOrEqual(
        FLOOR[cover] as number,
      );
    }
  });

  it('spans the cover axis rather than clustering on one value', () => {
    const covers = new Set(ENVIRONMENTS.map((environment) => environment.character.treeCover));
    expect(covers.size).toBeGreaterThanOrEqual(4);
  });
});

/** Every line of what a campsite says, and where in it that is. */
const linesOf = (said: unknown, path: string): [path: string, line: string][] =>
  typeof said === 'string' ? [[path, said]] : Object.entries(said as Record<string, unknown>).flatMap(([key, value]) => linesOf(value, `${path}.${key}`));

/**
 * What somebody at a fire is told, as against what is written for whoever draws it.
 *
 * It was one and the same. The notes came up on the screen, with the sentences
 * about the game ("the most patient activity in the game and people love it")
 * taken out on the way, and what was left was half of it longer than anybody
 * reads over a picture and most of it a description of the picture. A campsite
 * `says` its own lines now, and these hold them to what they are for.
 */
describe('what a campsite says', () => {
  const everyLine = ENVIRONMENTS.flatMap(({ id, says }) => linesOf(says, id));

  it('is never more than two rows of a plate at once, and nor is anything else of its own that comes up on one', () => {
    const long: string[] = [];
    const atOnce = (where: string, line: string): void => {
      if (rowsOf(line) > PLATE.rows) long.push(`${where}: ${line}`);
    };
    for (const [where, line] of everyLine) for (const turn of inTurns(line)) atOnce(where, turn);
    for (const { id, activities, ambience, radio, wildlife } of ENVIRONMENTS) {
      // What is on the radio is who it is and what they are playing. All of it that there is to be had in an hour or two.
      for (const station of radio.stations) for (let i = 0; i < 60; i++) atOnce(id, [station.name, programmeSegment(station, 1, i).label].filter(Boolean).join(' — '));
      // Whoever does not hear a sound is told what it is, in brackets.
      for (const { label } of ambience.distantEvents) atOnce(id, `[${label}]`);
      for (const { voice, clap } of ambience.echoes ?? []) for (const back of [voice, clap]) if (back) atOnce(id, `[${back}]`);
      for (const { label } of wildlife) atOnce(id, `${label}, again.`);
      for (const { ends, answered } of activities) {
        if (answered) for (const back of [answered.far, answered.near]) atOnce(id, `[${back}]`);
        if (ends) for (const { found } of [ends.out, ends.back]) for (const turn of inTurns(found)) atOnce(id, turn);
      }
    }
    expect(everyLine.length).toBeGreaterThan(300);
    expect(long).toEqual([]);
  });

  it('is about the place, and never about the game', () => {
    const kept = ENVIRONMENTS.flatMap(({ id, activities, secrets, radio }) => [
      ...activities.flatMap((activity) => [activity.label, activity.kept, activity.resident, activity.brings?.seen, activity.ends?.out.kept, activity.ends?.back.kept]),
      ...secrets.map(({ title }) => title),
      ...radio.stations.map(({ name }) => name),
    ].flatMap((line): [string, string][] => (line === undefined ? [] : [[id, line]])));
    expect([...everyLine, ...kept].filter(([, line]) => isOfTheGame(line))).toEqual([]);
    // Which it can tell.
    for (const aside of ['The most patient activity in the game.', 'This is the reason the audio engine exists.', 'Players find it by themselves.']) expect(isOfTheGame(aside)).toBe(true);
  });

  it('is said at that campsite and at no other, and there only once', () => {
    const lines = everyLine.map(([, line]) => line);
    expect(lines.filter((line, i) => lines.indexOf(line) !== i)).toEqual([]);
  });

  it('is not what anybody can read off the label', () => {
    for (const { id, says, scene, secrets } of ENVIRONMENTS) {
      const named = [...scene.landmarks.map(({ id: what, label }) => [what, label, says.things[what]]), ...secrets.map(({ id: what, title }) => [what, title, says.finds[what]])];
      for (const [what, name, line] of named) expect(line!.toLowerCase().replace(/[^a-z ]/g, ''), `${id}/${what}`).not.toBe(name!.toLowerCase().replace(/[^a-z ]/g, ''));
    }
  });

  it('has a line for everything there is one about, and none for anything there is not', () => {
    /** Where there is something the matter, with something of it written differently. */
    const wrongWith = (camp: string, write: (says: Record<string, any>) => void): string[] => {
      const base = requireEnvironment(camp);
      const says = structuredClone(base.says) as unknown as Record<string, any>;
      write(says);
      return validateEnvironment({ ...base, says } as EnvironmentManifest).map(({ path }) => path.replace(`${camp}.says.`, ''));
    };
    const [three, fine] = ['a '.repeat(40).trim(), 'It is quieter from here.'];
    expect(wrongWith('pine_hollow', () => {})).toEqual([]);
    expect(wrongWith('pine_hollow', (says) => { delete says['place'].wind; })).toEqual(['place.wind']);
    expect(wrongWith('pine_hollow', (says) => { delete says['machine']; })).toEqual(['machine']);
    expect(wrongWith('pine_hollow', (says) => { delete says['radio']; })).toEqual(['radio']);
    for (const about of ['things', 'finds', 'wood']) {
      expect(wrongWith('pine_hollow', (says) => { delete says[about][Object.keys(says[about])[0]!]; }), about).toEqual([expect.stringMatching(new RegExp(`^${about}\\.`))]);
      expect(wrongWith('pine_hollow', (says) => { says[about].somewhere_else = fine; }), about).toEqual([`${about}.somewhere_else`]);
      expect(wrongWith('pine_hollow', (says) => { delete says[about]; }), about).toEqual([about]);
    }
    // Too long for a plate, too many of them, and not about the place.
    expect(rowsOf(three)).toBe(3);
    expect(wrongWith('pine_hollow', (says) => { says['way'].heard = three; })).toEqual(['way.heard']);
    expect(wrongWith('pine_hollow', (says) => { says['machine'] = `${fine} ${fine}`; })).toEqual([]);
    expect(wrongWith('pine_hollow', (says) => { says['machine'] = `${fine} ${fine} ${fine}`; })).toEqual(['machine']);
    expect(wrongWith('pine_hollow', (says) => { says['place'].lie = 'The best camp in the game.'; })).toEqual(['place.lie']);
    // A tip is about something there is to do here. A rail has one for each of the first three times along it.
    expect(wrongWith('pine_hollow', (says) => { says['tips'] = { 'loon-answering': fine }; })).toEqual(['tips.loon-answering']);
    expect(wrongWith('copperline_halt', (says) => { says['tips']['rail-walking'] = `${fine} ${fine} ${fine}`; })).toEqual([]);
    expect(wrongWith('copperline_halt', (says) => { says['tips'].radio = `${fine} ${fine} ${fine}`; })).toEqual(['tips.radio']);
    // And the tide is a thing to say something about where there are pools.
    expect(wrongWith('longlight_shore', (says) => { delete says['place'].tide; })).toEqual(['place.tide']);
    expect(wrongWith('longlight_shore', (says) => { delete says['covered']; })).toEqual(['covered']);
    // What is said of something after something has happened is about something that is there, and after something that can happen.
    expect(wrongWith('copperline_halt', (says) => { delete says['since']; })).toEqual([]);
    expect(wrongWith('copperline_halt', (says) => { says['since'].ch_the_lamp_lights.the_tub = fine; })).toEqual(['since.ch_the_lamp_lights.the_tub']);
    expect(wrongWith('copperline_halt', (says) => { says['since'].ph_squirrel_hoard = { lamp_post: fine }; })).toEqual(['since.ph_squirrel_hoard']);
    expect(wrongWith('copperline_halt', (says) => { says['since'].ch_the_lamp_lights.lamp_post = three; })).toEqual(['since.ch_the_lamp_lights.lamp_post']);
    expect(wrongWith('pine_hollow', (says) => { says['place'].tide = fine; })).toEqual(['place.tide']);
  });

  it('is counted in rows as a plate would break it, between two words', () => {
    const { letters } = PLATE;
    expect(['', 'a', 'a'.repeat(letters), `${'a'.repeat(letters - 1)} b`, `${'a'.repeat(letters - 2)} b`, `${'a'.repeat(20)} ${'b'.repeat(20)} ${'c'.repeat(20)}`].map((line) => rowsOf(line))).toEqual([0, 1, 1, 2, 1, 3]);
    expect(rowsOf('one two three', 7)).toBe(2);
  });

  it('is told a sentence at a time, and the next along with one that is only a word or two', () => {
    expect(inTurns('Enormous. Crickets in layers, near and far. It stops all at once, sometimes.')).toEqual(['Enormous. Crickets in layers, near and far.', 'It stops all at once, sometimes.']);
    expect(inTurns('Seven of them, in a line. All leaning.')).toEqual(['Seven of them, in a line. All leaning.']);
    expect(inTurns('')).toEqual([]);
    // Nothing is lost between one press and the next.
    for (const [, line] of everyLine) expect(inTurns(line).join(' ')).toBe(line);
  });
});
