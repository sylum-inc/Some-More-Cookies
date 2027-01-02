/**
 * The animals, as the game hands them over: what somebody who has only heard one
 * is told that they heard, who is not heard at all, one bird that has been
 * listening to the machine, and what all of them and everybody else are walking
 * about on.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { LOCOMOTION, SIM_DT, Rng, bringIn, createRitual, footing, offLine, stepRitual, terrainHeight, type Deck, type RitualState, type WeatherKind } from '@somemore/sim';

import { AudioBridge } from '../src/audio/bridge.js';
import { creatureOf, type Speech } from '../src/audio/creatures.js';
import { FLOORS, FOOTSTEP_MATERIALS, floorOf, type FootstepMaterial } from '../src/audio/foley.js';
import { createFakeAudioContext, type FakeAudioContext } from '../src/audio/testing.js';
import type { WildlifeAnimalAudio } from '../src/audio/wildlife.js';
import { countryOf } from '../src/scene/country.js';
import { LINE } from '../src/scene/line.js';
import { creaksUnder, underfoot } from '../src/scene/underfoot.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, undergrowth } from './camp.js';

interface Evening {
  readonly ritual: RitualState;
  readonly ctx: FakeAudioContext;
  /** Everything that any of them was asked to say, and everything that was heard to move. */
  readonly said: { id: string; about?: Speech; on?: string }[];
  readonly moved: WildlifeAnimalAudio[];
  /** What they were told, for as many seconds as that. It can begin with the machine finishing. */
  readonly after: (seconds: number, finished?: boolean) => string[];
}

/** A campsite with the sound on, and only one sort of animal that could ever turn up. */
async function evening(environmentId: string, who: string): Promise<Evening> {
  const environment = getEnvironment(environmentId)!;
  const world = worldContentFor(environment);
  const ritual = createRitual({ campsiteSeed: 'hollow', environmentId, weatherProfile: environment.weather, world: { ...world, wildlife: world.wildlife?.filter(({ id }) => id === who) ?? [] }, walkableRadiusM: campsiteRadiusM(environment) });
  const place = camp(environmentId, 'hollow');
  ritual.wildlife.country = countryOf(place, place.landmarks, undergrowth(environmentId, 'hollow'));
  ritual.wildlife.animals.length = 0;
  const ctx = createFakeAudioContext({ sampleRate: 16000, state: 'running' });
  const bridge = new AudioBridge({ contextFactory: () => ctx as never, pumpIntervalMs: 0, spatialQuality: 'equalpower', reverb: { wet: 0 } });
  bridge.setCampsite(environmentId, { ...environment.ambience, ground: environment.scene.ground });
  await bridge.unlock();
  const said: Evening['said'] = [];
  const moved: WildlifeAnimalAudio[] = [];
  const kit = bridge.engine!.wildlife!;
  const [call, move] = [kit.call.bind(kit), kit.move.bind(kit)];
  Object.assign(kit, {
    call: (animal: WildlifeAnimalAudio, when?: number, about?: Speech) => {
      const ends = call(animal, when, about);
      if (ends > 0) said.push({ id: animal.speciesId, ...(about ? { about } : {}) });
      return ends;
    },
    move: (animal: WildlifeAnimalAudio, effort?: number, when?: number) => {
      const ends = move(animal, effort, when);
      if (ends > 0) moved.push(animal);
      return ends;
    },
  });
  const after = (seconds: number, finished = false): string[] => {
    const told: string[] = [];
    for (let t = 0; t < seconds; t += SIM_DT) {
      stepRitual(ritual, SIM_DT);
      if (finished && t === 0) ritual.machine.events.push('completion-tone');
      const cue = bridge.update(ritual);
      // It is not running, so nothing else will take that off it.
      ritual.machine.events.length = 0;
      if (cue?.kind === 'wildlife') told.push(cue.text);
      ctx.advance(SIM_DT);
    }
    return told;
  };
  return { ritual, ctx, said, moved, after };
}

describe('somebody who has only heard it', () => {
  it('is told what they heard, and not what that was', async () => {
    for (const [campsite, id, words] of [
      ['lantern_mesa', 'poorwill', 'two notes, twice'],
      ['cedar_switchback', 'varied_thrush', 'one long buzzing note'],
      ['cicada_bottoms', 'barred_owl', 'eight notes, and an answer'],
    ] as const) {
      const { ritual, said, after } = await evening(campsite, id);
      const animal = bringIn(ritual.wildlife, id, new Rng(5))!;
      const told = after(0.5);
      expect(said.map((one) => one.id), id).toContain(id);
      expect(told, id).toContain(`[${words}, out past the firelight]`);
      expect(told.join(' ')).not.toContain(animal.species.label);
    }
  });

  it('hears one coming that has nothing to say, if there is anything of it to hear', async () => {
    const { ritual, said, moved, after } = await evening('copperline_halt', 'pronghorn');
    bringIn(ritual.wildlife, 'pronghorn', new Rng(5));
    expect(after(0.5)).toContain('[something, out past the firelight]');
    expect(said).toEqual([]);
    expect(moved.map(({ speciesId, on }) => [speciesId, on])).toEqual([['pronghorn', 'gravel']]);
  });

  it('is told nothing at all about one that nobody would have heard', async () => {
    // "In complete silence."
    const owl = await evening('foxglove_fells', 'short_eared_owl');
    const animal = bringIn(owl.ritual.wildlife, 'short_eared_owl', new Rng(5))!;
    expect(animal.species.haunt?.flies).toBe(true);
    expect(owl.after(0.5)).toEqual([]);
    expect([owl.said, owl.moved]).toEqual([[], []]);
    // And the first of the fireflies is not something out past the firelight.
    const { ritual, after, said, moved } = await evening('cicada_bottoms', 'firefly');
    const [firefly] = ritual.wildlife.roster as [(typeof ritual.wildlife.roster)[number]];
    ritual.wildlifeEvents.push({ kind: 'appeared', at: 0, speciesId: firefly.id, speciesLabel: firefly.label, individualId: 'firefly:1', persistent: false, visits: 1, rarity: 0.2, position: { x: 4, y: 0, z: 4 }, trace: null, objectId: null });
    expect(after(0.5)).toEqual([]);
    expect([said, moved]).toEqual([[], []]);
  });
});

describe('the fox at Longlight Shore', () => {
  it('is heard putting down what it has brought, and it is said that that was something', async () => {
    const { ritual, after } = await evening('longlight_shore', 'shore_fox');
    const fox = bringIn(ritual.wildlife, 'shore_fox', new Rng(5))!;
    after(1);
    const { id: speciesId, label: speciesLabel } = fox.species;
    ritual.wildlifeEvents.push({ kind: 'brought-object', at: 0, speciesId, speciesLabel, individualId: fox.individual.id, persistent: true, visits: 2, rarity: 0.2, position: { x: 2, y: 0.9, z: -6 }, trace: null, objectId: 'spoon' });
    expect(after(0.5)).toEqual(['[something small, put down on wood]']);
  });
});

describe('the raven at Ashfall', () => {
  it('does the tap when the machine has finished, and at no other time', async () => {
    const { ritual, said, after } = await evening('ashfall_barrens', 'raven');
    const raven = bringIn(ritual.wildlife, 'raven', new Rng(5))!;
    after(1);
    Object.assign(raven, { phase: 'watching', alarm: 0, patienceSeconds: 900 });
    const { afterMachine } = creatureOf('raven');
    expect(afterMachine).toBeDefined();
    const taps = (): number => said.filter(({ about }) => about === afterMachine).length;
    after(8);
    expect(taps()).toBe(0);

    // It is the machine that says when. It thinks about it first.
    expect(after(2, true).join(' ')).not.toContain('tap');
    const told = after(2);
    expect(taps()).toBe(1);
    expect(told).toContain('[a tap dripping, where there is no tap]');
    after(6);
    expect(taps()).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */

const FAIR = { kind: 'clear', precipitation: 0 } as const;

describe('what is underfoot', () => {
  const at = (id: string, x: number, z: number, weather: { kind: string; precipitation: number } = FAIR, from = Infinity): FootstepMaterial => {
    const { world, ritual } = camp(id, 'hollow');
    return underfoot(getEnvironment(id)!.scene.ground, { weather: { ...ritual.weather, ...weather, kind: weather.kind as WeatherKind }, rail: ritual.rail }, world, { x, y: footing(world, x, z, from), z });
  };
  /** Somewhere by the fire, which is only ever the ground. */
  const [BY, IT] = [1.6, 1.9];

  it('is what the campsite says its floor is, at every one of them', () => {
    const floors = ENVIRONMENTS.map(({ scene }) => scene.ground);
    for (const ground of floors) expect(FLOORS[ground], ground).toBeDefined();
    // They were all the floor of the same wood.
    expect(new Set(floors.map(floorOf)).size).toBeGreaterThan(8);
    for (const { id, scene } of ENVIRONMENTS) expect(at(id, BY, IT), id).toBe(floorOf(scene.ground));
    for (const floor of Object.values(FLOORS)) expect(FOOTSTEP_MATERIALS).toContain(floor);
  });

  it('creaks once each time the one board that always does is gone over, however long their steps are', () => {
    for (const seed of SEEDS) {
      const { world } = camp('cicada_bottoms', seed);
      const loose = world.decks!.filter(({ creaks }) => creaks);
      expect(loose).toHaveLength(1);
      const [{ x, z, bearing }] = loose as [Deck];
      // Across it, from a good way off it to as far past it, and back again.
      const along = (t: number): { x: number; y: number; z: number } => {
        const at = { x: x - Math.sin(bearing) * t, z: z + Math.cos(bearing) * t };
        return { ...at, y: footing(world, at.x, at.z) };
      };
      for (const stride of [0.42, 0.6, LOCOMOTION.walkSpeed * 0.53, 0.9]) for (const begun of [0, 0.3, 0.7]) for (const way of [1, -1]) {
        let heard = 0;
        for (let t = -1.4 + begun * stride; t < 1.4; t += stride) if (creaksUnder(world, along(t * way), along((t + stride) * way))) heard += 1;
        expect(heard, `${seed}, steps of ${stride} m from ${begun}`).toBe(1);
      }
      // Not by somebody who is put there and never walked it.
      expect(creaksUnder(world, along(-2), along(2))).toBe(false);
    }
    for (const { id } of ENVIRONMENTS.filter(({ id }) => id !== 'cicada_bottoms')) expect(camp(id, 'hollow').world.decks?.some(({ creaks }) => creaks) ?? false, id).toBe(false);
  });

  it('is boards on boards, stone on stone, and ballast along the line', () => {
    const middle = (id: string, of?: 'boards' | 'earth'): { x: number; z: number } => camp(id, 'hollow').world.decks!.find((deck) => deck.of === of)!;
    for (const id of ['cicada_bottoms', 'cedar_switchback', 'longlight_shore']) {
      const { x, z } = middle(id, 'boards');
      expect(at(id, x, z), `the boards at ${id}`).toBe('woodDeck');
    }
    for (const id of ['pine_hollow', 'copperline_halt', 'loonwater_narrows', 'mirror_flats']) {
      const { x, z } = middle(id);
      expect(at(id, x, z), `the stone at ${id}`).toBe('rock');
    }
    // A dune is a heap of what the ground there is anyway.
    const dune = middle('ashfall_barrens', 'earth');
    expect(at('ashfall_barrens', dune.x, dune.z)).toBe('ash');
    const { x, z } = offLine(LINE, 30, 0.3);
    expect(at('copperline_halt', x, z)).toBe('gravel');
  });

  it('is boards with gaps in them along the walk at Longlight, and sand beside it', () => {
    const { decks = [] } = camp('longlight_shore', 'hollow').world;
    const boards = decks.filter(({ of }) => of === 'boards');
    const walked = Array.from({ length: 70 }, (_, i) => 5.6 + i * 0.2).map((out) => {
      const { x, z, bearing } = boards[0]!;
      const from = Math.hypot(x, z);
      return at('longlight_shore', x + Math.cos(bearing) * (out - from), z + Math.sin(bearing) * (out - from));
    });
    const runs = walked.filter((floor, i) => floor !== walked[i - 1]);
    expect(runs).toEqual(['sand', 'woodDeck', 'sand', 'woodDeck', 'sand', 'woodDeck', 'sand']);
    const { x, z, bearing, halfWide } = boards[0]!;
    expect(at('longlight_shore', x - Math.sin(bearing) * (halfWide + 0.3), z + Math.cos(bearing) * (halfWide + 0.3))).toBe('sand');
  });

  it('is the water, in the water', () => {
    for (const { id } of ENVIRONMENTS) {
      const { world, ritual } = camp(id, 'hollow');
      const { basin } = world;
      if (!basin || !ritual.water) continue;
      const out = basin.distanceM + (basin.halfWidthM ?? 3);
      const [x, z] = [Math.cos(basin.bearing) * out, Math.sin(basin.bearing) * out];
      if (terrainHeight(x, z, world.seed, world.amplitude, basin) > -0.2) continue;
      // Waded in from the bank, and not stepped down onto from the stones over it.
      expect(at(id, x, z, FAIR, -0.5), id).toBe('water');
    }
  });

  it('is snow in the snow, and what soaks it up is wet in the rain, and stone is stone', () => {
    const [rain, snow] = [{ kind: 'rain', precipitation: 0.7 }, { kind: 'snow', precipitation: 0.5 }];
    for (const { id } of ENVIRONMENTS) expect(at(id, BY, IT, snow), id).toBe('snow');
    expect(at('lantern_mesa', BY, IT, rain)).toBe('wetGrass');
    expect(at('pine_hollow', BY, IT, rain)).toBe('wetGrass');
    for (const id of ['loonwater_narrows', 'mirror_flats', 'copperline_halt', 'longlight_shore']) expect(at(id, BY, IT, rain), id).toBe(at(id, BY, IT));
  });

  it('is as dry as ever indoors, and what it is in there', () => {
    for (const [id, floor] of [['copperline_halt', 'rock'], ['cedar_switchback', 'dust']] as const) {
      const [room] = camp(id, 'hollow').world.indoors!;
      const out = Math.hypot(room!.halfWide, room!.halfDeep) + 0.6;
      for (const weather of [FAIR, { kind: 'rain', precipitation: 0.9 }, { kind: 'snow', precipitation: 0.5 }]) expect(at(id, room!.x, room!.z, weather), `${id}, ${weather.kind}`).toBe(floor);
      // Out in front of it, it is what it is everywhere.
      expect(at(id, room!.x + Math.cos(room!.bearing) * out, room!.z + Math.sin(room!.bearing) * out, { kind: 'snow', precipitation: 0.5 }), id).toBe('snow');
    }
  });
});
