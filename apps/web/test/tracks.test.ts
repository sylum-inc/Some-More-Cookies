/**
 * Who has walked where: what each campsite's own file says about its ground and
 * about what crosses it, and where anybody's feet can have been.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENVIRONMENTS, requireEnvironment } from '@somemore/content';
import { Rng, WATER_Y, bankDistance, beforeAnybody, footing, offTheWater, type Deck } from '@somemore/sim';
import { buildSnapshot } from '../src/net/memory.js';
import { WET } from '../src/render/geometry.js';
import type { Print } from '../src/render/prints.js';
import { LAND } from '../src/render/skyline.js';
import { countryOf } from '../src/scene/country.js';
import { LAYOUT } from '../src/scene/layout.js';
import { frontOfTub } from '../src/scene/soak.js';
import { ME, Tracks, treadOf } from '../src/scene/tracks.js';
import { Store } from '../src/state/store.js';
import { worldContentFor } from '../src/state/worldContent.js';
import { EVERY_CAMP, SEEDS, camp, groundOf, undergrowth } from './camp.js';

type Was = ConstructorParameters<typeof Tracks>[3];

const all: Tracks[] = [];
const tracksAt = (id: string, seed = 'camp-night', was: Was = null): Tracks => {
  const { world, ritual } = camp(id, seed);
  const tracks = new Tracks(requireEnvironment(id).scene.ground, world, ritual, was);
  all.push(tracks);
  return tracks;
};
beforeEach(() => void (LAND.uLandSnow.value = 0));
afterEach(() => {
  LAND.uLandSnow.value = 0;
  all.splice(0).forEach(({ prints }) => prints.dispose());
});

/** With everything laid that was there before they came. */
const asFound = (id: string, seed = 'camp-night'): Tracks => {
  const site = camp(id, seed);
  site.ritual.wildlife.country ??= countryOf(site, site.landmarks, undergrowth(id, seed));
  const tracks = tracksAt(id, seed);
  tracks.before(undergrowth(id, seed));
  for (let i = 0; i < 40; i++) tracks.follow({ x: 0, z: 0 }, 0);
  return tracks;
};
const left = (tracks: Tracks, foot: Print['foot'], longM?: number): Print[] =>
  tracks.prints.all().filter((print) => print.foot === foot && (longM === undefined || print.longM === longM));
const onTheGround = (id: string, seed: string, x: number, z: number): { x: number; y: number; z: number } => ({ x, y: footing(camp(id, seed).world, x, z), z });

/** Somewhere on the open ground, as dry as it gets and with nothing else to stand on. */
function open(id: string, seed = 'camp-night'): { x: number; y: number; z: number } {
  const { world } = camp(id, seed);
  const decks = (world.decks ?? []) as readonly Deck[];
  for (let out = 4; out < 12; out += 0.5) {
    for (let bearing = 0; bearing < 6.2; bearing += 0.2) {
      const [x, z] = [Math.cos(bearing) * out, Math.sin(bearing) * out];
      if (world.basin && bankDistance(world.basin, x, z) < 2.5) continue;
      if (decks.some((deck) => Math.hypot(deck.x - x, deck.z - z) < deck.halfLong + deck.halfWide + 0.5)) continue;
      return { x, y: groundOf(id, seed)(x, z), z };
    }
  }
  throw new Error(`there is no open ground at ${id}`);
}
/** At the edge of the water, this far back from it. */
function bank(id: string, backM: number, seed = 'camp-night'): { x: number; y: number; z: number } {
  const { world } = camp(id, seed);
  for (let along = -7; along <= 7; along += 0.25) {
    for (let out = 4; out < 20; out += 0.05) {
      const { bearing } = world.basin!;
      const [x, z] = [Math.cos(bearing) * out - Math.sin(bearing) * along, Math.sin(bearing) * out + Math.cos(bearing) * along];
      if (Math.abs(bankDistance(world.basin!, x, z) - backM) > 0.03) continue;
      if ((world.decks ?? []).some((deck) => Math.hypot(deck.x - x, deck.z - z) < deck.halfLong + deck.halfWide + 0.4)) break;
      return onTheGround(id, seed, x, z);
    }
  }
  throw new Error(`there is no bank at ${id}`);
}

describe('the ground', () => {
  it('takes a foot where it is ash, sand, dust or salt, and not where it is needles, peat, gravel, boards or rock', () => {
    const takes = (id: string): number => tracksAt(id).takes(open(id));
    for (const id of ['ashfall_barrens', 'longlight_shore', 'lantern_mesa', 'mirror_flats']) expect(takes(id), id).toBeGreaterThan(0.4);
    for (const id of ['pine_hollow', 'cedar_switchback', 'foxglove_fells', 'copperline_halt', 'cicada_bottoms', 'loonwater_narrows', 'meltwater_cirque', 'sweetgrass_coulee']) expect(takes(id), id).toBe(0);
    // "Every footprint stays perfect", and nowhere else does.
    expect(takes('ashfall_barrens')).toBe(1);
  });

  it('is mud by the water, where it would be', () => {
    for (const id of ['cedar_switchback', 'pine_hollow', 'sweetgrass_coulee']) {
      const tracks = tracksAt(id);
      expect(tracks.takes(bank(id, 0.5)), id).toBeGreaterThan(0.5);
      expect(tracks.takes(bank(id, 2)), id).toBe(0);
    }
    for (const id of ['loonwater_narrows', 'meltwater_cirque']) expect(tracksAt(id).takes(bank(id, 0.5)), id).toBe(0);
  });

  it('takes nothing where they are not on it', () => {
    const tracks = tracksAt('longlight_shore');
    const { x, y, z } = open('longlight_shore');
    expect(tracks.takes({ x, y, z })).toBeGreaterThan(0);
    expect(tracks.takes({ x, y: y + 0.4, z })).toBe(0);
    for (const deck of camp('longlight_shore', 'camp-night').world.decks ?? []) {
      if (deck.of === 'earth') continue;
      expect(tracks.takes(onTheGround('longlight_shore', 'camp-night', deck.x, deck.z))).toBe(0);
    }
  });

  it('is trodden hard round the fire', () => {
    const tracks = tracksAt('ashfall_barrens');
    const near = tracks.takes(onTheGround('ashfall_barrens', 'camp-night', 1.3, 1.2));
    expect(near).toBeGreaterThan(0.3);
    expect(near).toBeLessThan(0.7);
  });

  it('takes one anywhere with snow lying on it, and they go when that does', () => {
    const tracks = tracksAt('pine_hollow');
    const at = open('pine_hollow');
    expect(tracks.takes(at)).toBe(0);
    LAND.uLandSnow.value = 1;
    expect(tracks.takes(at)).toBe(1);
    tracks.step(ME, at, 0);
    const still = { precipitation: 0, windSpeed: 0 };
    for (let s = 0; s < 120; s++) tracks.weather(still, 1);
    expect(tracks.prints.all()).toHaveLength(1);
    LAND.uLandSnow.value = 0;
    for (let s = 0; s < 120; s++) tracks.weather(still, 1);
    expect(tracks.prints.all()).toEqual([]);
  });

  it('is deeper dust some nights than others', () => {
    const at = open('lantern_mesa');
    const { world, ritual } = camp('lantern_mesa', 'camp-night');
    const takes = [0, 0.5, 1].map((much) => new Tracks('red-dust', world, { ...ritual, variations: { ...ritual.variations, roleOr: () => much } } as never).takes(at));
    expect(takes[0]).toBeLessThan(takes[1]!);
    expect(takes[1]).toBeLessThan(takes[2]!);
  });
});

describe('the weather', () => {
  const after = (id: string, seconds: number, precipitation: number, windSpeed: number): number => {
    const tracks = tracksAt(id);
    tracks.step(ME, open(id), 0);
    const [was] = tracks.prints.all();
    for (let s = 0; s < seconds; s++) tracks.weather({ precipitation, windSpeed }, 1);
    return (tracks.prints.all()[0]?.deep ?? 0) / was!.deep;
  };

  it('has them all in a few minutes of hard rain, and leaves them alone on a still night', () => {
    expect(after('ashfall_barrens', 300, 1, 0)).toBe(0);
    expect(after('ashfall_barrens', 3600, 0, 3)).toBe(1);
  });

  it('blows sand before it blows ash, and blows neither salt nor mud', () => {
    expect(after('longlight_shore', 600, 0, 11)).toBeLessThan(0.8);
    expect(after('ashfall_barrens', 600, 0, 11)).toBeGreaterThan(0.85);
    expect(after('ashfall_barrens', 600, 0, 18)).toBeLessThan(0.6);
    expect(after('mirror_flats', 600, 0, 18)).toBe(1);
  });
});

describe('somebody walking', () => {
  it('leaves one foot and then the other', () => {
    const tracks = tracksAt('ashfall_barrens');
    const at = open('ashfall_barrens');
    for (let i = 0; i < 6; i++) tracks.step(ME, { ...at, x: at.x + i * 0.775 }, 0);
    const beside = left(tracks, 'boot').map(({ z }) => Math.sign(z - at.z));
    expect(beside).toHaveLength(6);
    for (let i = 1; i < beside.length; i++) expect(beside[i]).toBe(-beside[i - 1]!);
  });

  it('came down the trail, once, and the last of them is where they are', () => {
    const tracks = tracksAt('ashfall_barrens');
    const at = { x: 2.2, z: 1 };
    tracks.arrives(ME, at);
    const found = left(tracks, 'boot');
    expect(found.length).toBeGreaterThan(12);
    const [x, , z] = LAYOUT.trailStart;
    expect(Math.max(...found.map((print) => Math.hypot(print.x, print.z)))).toBeGreaterThan(Math.hypot(x, z));
    expect(Math.min(...found.map((print) => Math.hypot(print.x - at.x, print.z - at.z)))).toBeLessThan(1);
    tracks.arrives(ME, { x: -4, z: 0 });
    expect(left(tracks, 'boot')).toHaveLength(found.length);
    tracks.arrives('somebody else', at);
    expect(left(tracks, 'boot').length).toBeGreaterThan(1.5 * found.length);
  });

  it('leaves one for every step they have gone, and none for being put somewhere', () => {
    const tracks = tracksAt('ashfall_barrens');
    const at = open('ashfall_barrens');
    for (let m = 0; m <= 4; m += 0.05) tracks.goes('a friend', { ...at, x: at.x + m }, 0);
    expect(left(tracks, 'boot')).toHaveLength(5);
    tracks.goes('a friend', { ...at, z: at.z + 9 }, 0);
    expect(left(tracks, 'boot')).toHaveLength(5);
  });
});

describe('what had been there before them', () => {
  it('is there once it is known what grows there, once, and is the same for everybody who looks', () => {
    asFound('ashfall_barrens');
    const tracks = tracksAt('ashfall_barrens');
    tracks.before([]);
    tracks.follow({ x: 0, z: 0 }, 0);
    expect(tracks.prints.all()).toEqual([]);
    tracks.before(undergrowth('ashfall_barrens', 'camp-night'));
    // A line of it to a frame, and not all of them while they are being shown in.
    tracks.follow({ x: 0, z: 0 }, 0);
    const first = tracks.prints.all().length;
    for (let i = 0; i < 40; i++) tracks.follow({ x: 0, z: 0 }, 0);
    const found = tracks.prints.all();
    expect(found.length).toBeGreaterThan(first);
    tracks.before(undergrowth('ashfall_barrens', 'camp-night'));
    for (let i = 0; i < 40; i++) tracks.follow({ x: 0, z: 0 }, 0);
    expect(tracks.prints.all()).toEqual(found);
    expect(asFound('ashfall_barrens').prints.all()).toEqual(found);
  });

  it.each(EVERY_CAMP)('is on ground that takes it, and did not go through anything: %s, %s', (id, seed) => {
    const { world } = camp(id, seed);
    for (const { x, z, longM } of asFound(id, seed).prints.all()) {
      if (Math.hypot(x, z) > world.radius) continue;
      for (const { x: ox, z: oz, radius } of world.obstacles) expect(Math.hypot(ox - x, oz - z), `${longM} at ${x}, ${z}`).toBeGreaterThan(radius - 0.35);
    }
  });

  it.each(EVERY_CAMP)('has water in it where the ground is wet, and none where it is high and dry: %s, %s', (id, seed) => {
    const { world } = camp(id, seed);
    // Mud holds it further up than sand does.
    const wet = ['ashfall_barrens', 'longlight_shore', 'mirror_flats'].includes(id) ? WET.dryM : 0.34;
    for (const { x, z, full = 0 } of asFound(id, seed).prints.all()) {
      if (full > 0) expect(footing(world, x, z) - WATER_Y, `${id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(wet);
    }
  });

  it.each(SEEDS)('is a hare across the ash in a dead straight line, and larks: %s', (seed) => {
    const tracks = asFound('ashfall_barrens', seed);
    const hare = left(tracks, 'hare');
    expect(hare.length).toBeGreaterThan(20);
    // In, about for a little, and home: most of them point one of two ways.
    const ways = new Map<number, number>();
    for (const { heading } of hare) ways.set(Math.round(heading * 20), (ways.get(Math.round(heading * 20)) ?? 0) + 1);
    const most = [...ways.values()].sort((a, b) => b - a);
    expect((most[0]! + most[1]!) / hare.length).toBeGreaterThan(0.6);
    expect(left(tracks, 'claw', treadOf('horned_lark')!.longM).length).toBeGreaterThan(100);
  });

  it.each(SEEDS)('is one print of a bear nobody will ever see, in the mud by the pool and full of water: %s', (seed) => {
    const bear = treadOf('black_bear_sign')!;
    const found = left(asFound('cedar_switchback', seed), 'paw', bear.longM);
    expect(found).toHaveLength(1);
    const [{ x, z, full }] = found as [Print];
    expect(full).toBe(1);
    expect(bankDistance(camp('cedar_switchback', seed).world.basin!, x, z)).toBeLessThan(1.3);
    // Out in the open, where it can be come upon.
    for (const { plants } of undergrowth('cedar_switchback', seed)) for (const plant of plants) expect(Math.hypot(plant.x - x, plant.z - z)).toBeGreaterThan(0.4);
  });

  it.each(SEEDS)('is three avocets that went out into the brine and did not come back, and one large print of a heron: %s', (seed) => {
    const tracks = asFound('mirror_flats', seed);
    const { world } = camp('mirror_flats', seed);
    const avocets = left(tracks, 'claw', treadOf('avocet')!.longM);
    expect(avocets.length).toBeGreaterThan(20);
    for (const { heading } of avocets) expect(Math.cos(heading - world.basin!.bearing)).toBeGreaterThan(0.8);
    // Right down to it, which is further out than the bank is.
    expect(Math.min(...avocets.map(({ x, z }) => offTheWater(world, x, z)))).toBeLessThan(0.9);
    // The nearest to it have filled, and the ones they set out with have not.
    expect(avocets.some(({ full }) => full! > 0.85)).toBe(true);
    expect(avocets.some(({ full }) => full === 0)).toBe(true);
    expect(left(tracks, 'claw', treadOf('night_heron')!.longM)).toHaveLength(1);
  });

  it('is pairs of them over the snow at Meltwater, and a stitched line along the sand at Longlight', () => {
    expect(SEEDS.map((seed) => left(asFound('meltwater_cirque', seed), 'pair').length).every((many) => many > 5)).toBe(true);
    for (const seed of SEEDS) {
      const { world } = camp('longlight_shore', seed);
      const dabs = left(asFound('longlight_shore', seed), 'dab').filter(({ x, z }) => Math.hypot(x, z) < 15);
      expect(dabs.length).toBeGreaterThan(100);
      // Along the edge of the waves, in the wet of it.
      for (const { x, z } of dabs) expect(footing(world, x, z) - WATER_Y).toBeLessThan(WET.dryM);
    }
  });

  it('is somebody’s boots at the tub, on most nights and not on all of them', () => {
    const { ritual } = camp('ashfall_barrens', 'camp-night');
    const tub = frontOfTub(ritual.soak!);
    const options = ritual.options as { visitIndex: number };
    const was = options.visitIndex;
    let came = 0;
    for (let visit = 1; visit <= 12; visit++) {
      options.visitIndex = visit;
      const boots = left(asFound('ashfall_barrens'), 'boot');
      if (boots.length === 0) continue;
      came++;
      expect(Math.min(...boots.map(({ x, z }) => Math.hypot(x - tub.x, z - tub.z)))).toBeLessThan(1);
      // From a long way off, and to a long way off.
      expect(Math.max(...boots.map(({ x, z }) => Math.hypot(x, z)))).toBeGreaterThan(25);
    }
    options.visitIndex = was;
    expect(came).toBeGreaterThan(4);
    expect(came).toBeLessThan(12);
  });
});

describe('their own, the next time', () => {
  const walk = (tracks: Tracks, id: string, at: { x: number; z: number }, paces = 6): void => {
    for (let i = 0; i < paces; i++) tracks.step(ME, onTheGround(id, 'camp-night', at.x + i * 0.5, at.z), 0);
  };
  const nextTime = (id: string, at: { x: number; z: number }, hoursAway = 20): Print[] => {
    const tracks = tracksAt(id);
    tracks.before(undergrowth(id, 'camp-night'));
    walk(tracks, id, at);
    expect(left(tracks, 'boot').length).toBeGreaterThan(2);
    return left(tracksAt(id, 'camp-night', { trodden: tracks.kept(), hoursAway }), 'boot');
  };
  const crust = (): { x: number; z: number } => {
    const { world } = camp('lantern_mesa', 'camp-night');
    const [one] = undergrowth('lantern_mesa', 'camp-night')
      .filter(({ kind }) => kind === 'crust')
      .flatMap(({ plants }) => plants)
      .filter(({ x, z }) => Math.hypot(x, z) > 4 && Math.hypot(x, z) < world.radius - 4);
    return { x: one!.x - 1, z: one!.z };
  };
  const snow = (): { x: number; z: number } => {
    const [patch] = (camp('meltwater_cirque', 'camp-night').world.decks ?? []).filter(({ of }) => of === 'snow');
    return { x: patch!.x - 1, z: patch!.z };
  };

  it('are in the salt and in the black crust, and not in ash, sand or plain dust', () => {
    expect(nextTime('mirror_flats', open('mirror_flats')).length).toBeGreaterThan(3);
    expect(nextTime('lantern_mesa', crust()).length).toBeGreaterThan(0);
    expect(nextTime('ashfall_barrens', open('ashfall_barrens'))).toEqual([]);
    expect(nextTime('longlight_shore', open('longlight_shore'))).toEqual([]);
  });

  it('are on the snow patch, if it has not thawed', () => {
    expect(nextTime('meltwater_cirque', snow(), 20).length).toBeGreaterThan(0);
    expect(nextTime('meltwater_cirque', snow(), 24 * 9)).toEqual([]);
  });

  it('are where they were and pointing the way they did', () => {
    const at = open('mirror_flats');
    const tracks = tracksAt('mirror_flats');
    walk(tracks, 'mirror_flats', at);
    const [was, is] = [left(tracks, 'boot'), nextTime('mirror_flats', at)];
    expect(is).toHaveLength(was.length);
    for (const [i, { x, z, heading, deep }] of is.entries()) {
      expect(Math.hypot(x - was[i]!.x, z - was[i]!.z)).toBeLessThan(0.02);
      expect(Math.cos(heading - was[i]!.heading)).toBeGreaterThan(0.999);
      // And a night older.
      expect(deep).toBeLessThan(was[i]!.deep);
    }
  });

  it('are no more than can be looked through, and nothing to fall over whatever has become of the file', () => {
    const tracks = tracksAt('mirror_flats');
    for (let i = 0; i < 900; i++) tracks.step(ME, onTheGround('mirror_flats', 'camp-night', 4 + (i % 30) * 0.2, -4 - Math.floor(i / 30) * 0.2), 0);
    const kept = tracks.kept();
    expect(kept.length / 3).toBeLessThanOrEqual(240);
    expect(kept.every(Number.isInteger)).toBe(true);
    const broken = [1, 2, 3, null, 'a', 7, 400, 400] as unknown as number[];
    expect(() => tracksAt('mirror_flats', 'camp-night', { trodden: broken, hoursAway: 1 })).not.toThrow();
  });
});

describe('what the device keeps of it', () => {
  const visit = (campsiteSeed = 'trodden'): Store => new Store({ environmentId: 'mirror_flats', campsiteSeed, world: worldContentFor(requireEnvironment('mirror_flats')) });
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    return () => vi.unstubAllGlobals();
  });

  it('is there the next time they are here, and nowhere else', () => {
    const store = visit();
    expect(store.lastTime()).toBeNull();
    store.trodden = () => [450, -120, 90];
    store.rememberCampsite();
    expect(visit().lastTime()).toMatchObject({ trodden: [450, -120, 90] });
    expect(visit('somewhere else').lastTime()).toBeNull();
  });

  it('is not forgotten by a page that never got as far as having any ground', () => {
    const store = visit();
    store.trodden = () => [450, -120, 90];
    store.rememberCampsite();
    visit().rememberCampsite();
    expect(visit().lastTime()?.trodden).toEqual([450, -120, 90]);
  });

  it('is between them and the device', () => {
    const store = visit();
    store.trodden = () => [45067, -12089, 91];
    const memory = store.rememberCampsite();
    expect(memory.trodden).toEqual([45067, -12089, 91]);
    const { snapshot } = buildSnapshot({ memory, deviceId: 'this-one', entry: { own: 0, lastKnownTotal: 0 } });
    expect(JSON.stringify(snapshot)).not.toMatch(/trodden|45067|12089/);
  });
});

describe('a campsite’s own file', () => {
  it('says which of them leave a print, and those do', () => {
    // A frog’s is somebody’s old boot with water in it.
    const not = ['moor_frog'];
    const say = ENVIRONMENTS.flatMap(({ wildlife }) => wildlife).filter(({ traces }) => traces.some((trace) => /\bprints?\b/.test(trace)));
    expect(say.length).toBeGreaterThan(12);
    for (const { id } of say) expect(treadOf(id) !== null, id).toBe(!not.includes(id));
  });
});

describe('a visit nobody was there for', () => {
  it('is over before they come, and is none of the doing of whatever comes tonight', () => {
    const site = camp('ashfall_barrens', 'camp-night');
    asFound('ashfall_barrens');
    const { wildlife } = site.ritual;
    const before = JSON.stringify({ ...wildlife, country: null });
    const hare = wildlife.roster.find(({ id }) => id === 'arctic_hare')!;
    const went = (seed: number): [number, number][] => {
      const at: [number, number][] = [];
      beforeAnybody(wildlife, hare, 40, 0.1, new Rng(seed), ({ position }) => at.push([position.x, position.z]));
      return at;
    };
    const far = ([x, z]: readonly [number, number]): number => Math.hypot(x, z);
    const way = went(7);
    // In from where nobody can see it, and back to there.
    expect(far(way[0]!)).toBeGreaterThan(site.world.radius);
    expect(far(way.at(-1)!)).toBeGreaterThan(site.world.radius);
    expect(Math.min(...way.map(far))).toBeLessThan(site.world.radius);
    for (const [i, [x, z]] of way.entries()) if (i > 0) expect(Math.hypot(x - way[i - 1]![0], z - way[i - 1]![1])).toBeLessThan(1);
    expect(went(7)).toEqual(way);
    expect(went(8)).not.toEqual(way);
    expect(JSON.stringify({ ...wildlife, country: null })).toBe(before);
  });
});
