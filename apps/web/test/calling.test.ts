/**
 * Calling out, at the three campsites that are for it.
 *
 * The narrows has said since it was written that a loon will answer you, and
 * the slot that a shout comes back twice. These stand somebody where the file
 * says to stand, and have them do it.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import {
  CLAP_S,
  SIM_DT,
  arrive,
  bendTheCall,
  callOut,
  canCallOut,
  createRitual,
  dryBy,
  isCalling,
  setPresence,
  stepRitual,
  stopCalling,
  takeFishingRod,
  takeStone,
  tendFire,
  vec3,
  type RitualState,
} from '@somemore/sim';
import { clapGap, mouthReach } from '../src/scene/Calling.js';
import { countryOf } from '../src/scene/country.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, undergrowth } from './camp.js';

const CALLED_FROM: Record<string, string> = { loonwater_narrows: 'water-edge', cedar_switchback: 'the_slot', lantern_mesa: 'dry_wash' };

/** An evening of its own, because these ones change it. */
function evening(id: string, seed: string, at?: 'water-edge' | 'the fire'): RitualState {
  const environment = getEnvironment(id)!;
  const { world, landmarks, ritual: planned, ...rest } = camp(id, seed);
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: id,
    weatherProfile: { ...environment.weather, weights: { clear: 1 }, skyEventChance: 0 },
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  ritual.wildlife.country = countryOf({ world, ...rest }, landmarks, undergrowth(id, seed));
  arrive(ritual);
  tendFire(ritual, { type: 'rake' });
  if (world.basin && at === 'water-edge') {
    const { bearing, distanceM } = world.basin;
    const position = vec3(Math.cos(bearing) * (distanceM - 0.8), 0, Math.sin(bearing) * (distanceM - 0.8));
    setPresence(ritual, { position, places: ['water-edge'] });
  }
  return ritual;
}

function wait(ritual: RitualState, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += SIM_DT) {
    ritual.weather.windSpeed = 0.3;
    ritual.weather.precipitation = 0;
    stepRitual(ritual);
    each?.();
  }
}

function wail(ritual: RitualState): void {
  expect(callOut(ritual)).toBe(true);
  wait(ritual, CLAP_S + 0.5);
  bendTheCall(ritual, 1);
  wait(ritual, 0.9);
  expect(isCalling(ritual)).toBe(true);
  bendTheCall(ritual, 0.1);
  wait(ritual, 0.6);
  stopCalling(ritual);
}

describe('where you can call out', () => {
  it('is at three campsites, and from the place each of them names', () => {
    for (const { id } of ENVIRONMENTS) {
      const ritual = evening(id, SEEDS[0]!);
      expect(ritual.calling.place?.at, id).toBe(CALLED_FROM[id]);
      expect(canCallOut(ritual), `${id}, by the fire`).toBe(false);
    }
  });

  it.each(SEEDS.flatMap((seed) => Object.entries(CALLED_FROM).map(([id, at]) => [id, seed, at] as const)))('%s on %s: from %s', (id, seed, at) => {
    const ritual = evening(id, seed, 'water-edge');
    if (at !== 'water-edge') {
      setPresence(ritual, { places: [] });
      const { x, z } = ritual.landmarks.find((landmark) => landmark.id === at)!;
      // In front of it, on this side of it, which is where somebody would be.
      const back = 1 - 1.6 / Math.hypot(x, z);
      setPresence(ritual, { position: vec3(x * back, 0, z * back) });
      const { world } = camp(id, seed);
      if (world.basin) expect(dryBy(world, x * back, z * back)).toBeGreaterThan(0);
    }
    expect(canCallOut(ritual)).toBe(true);
  });

  it('is nowhere at all with your hands full', () => {
    const stone = evening('loonwater_narrows', SEEDS[0]!, 'water-edge');
    expect(takeStone(stone)).not.toBeNull();
    expect(canCallOut(stone)).toBe(false);
    const rod = evening('loonwater_narrows', SEEDS[0]!, 'water-edge');
    takeFishingRod(rod);
    expect(canCallOut(rod)).toBe(false);
  });

  it('is anywhere for a while after one of them has called', () => {
    const ritual = evening('loonwater_narrows', SEEDS[0]!);
    const asks = ritual.options.world.place!.distant!.find(({ id }) => id === 'loon_far')!;
    // The next thing heard is the loon.
    for (const { id } of ritual.options.world.place!.distant!) if (id !== asks.id) ritual.place.lastHeard.set(id, { at: 1e6, bearing: 0 });
    ritual.place.untilDistant = 0;
    expect(ritual.callingEvents).toEqual([]);
    wait(ritual, 1);
    expect(canCallOut(ritual)).toBe(true);
    // And it was a call that could be heard, from out there.
    const [asked] = ritual.callingEvents;
    expect(asked?.kind).toBe('asked');
    expect(asked?.kind === 'asked' && Math.hypot(asked.from.x, asked.from.z)).toBeGreaterThan(100);
    wait(ritual, 40);
    expect(canCallOut(ritual)).toBe(false);
  });
});

describe('what is kept of it', () => {
  it('is the first answer of a night, and not the conversation after it', () => {
    const ritual = evening('loonwater_narrows', SEEDS[0]!, 'water-edge');
    const kept = () => ritual.traces.filter(({ id }) => id.startsWith('answered:'));
    const answers = (): number => ritual.callingEvents.filter(({ kind }) => kind === 'answered').length;
    for (let i = 0; i < 12 && answers() < 3; i++) {
      expect(kept()).toHaveLength(Math.min(1, answers()));
      wail(ritual);
      wait(ritual, 22);
    }
    expect(answers()).toBeGreaterThanOrEqual(3);
    expect(kept()).toHaveLength(1);
    // In the campsite's own words, as a sentence.
    expect(kept()[0]!.payload.telling).toMatch(/^[A-Z].*[^.]\.$/);
  });
});

describe('the hands it comes out of', () => {
  it('are held apart, meet for an instant, and are apart again', () => {
    const [apart, met] = [clapGap(0), clapGap(0.07)];
    expect(met).toBeLessThan(apart);
    expect(clapGap(0.025)).toBeGreaterThan(met);
    expect(clapGap(0.025)).toBeLessThan(apart);
    expect(clapGap(0.3)).toBeCloseTo(apart, 6);
    expect(clapGap(60)).toBeCloseTo(apart, 6);
  });

  it('are both in the frame, on a phone held upright as well', () => {
    // How far to either side the edge of the picture is, against how far apart they are held.
    for (const [fov, aspect] of [[62, 390 / 844], [62, 9 / 20], [62, 16 / 9], [55, 4 / 3]] as const) {
      const edge = Math.tan((fov * Math.PI) / 360) * aspect * (mouthReach(fov, aspect) + 0.09);
      expect(edge, `${aspect.toFixed(2)} wide`).toBeGreaterThan(clapGap(0) + 0.025);
    }
    expect(mouthReach(62, 16 / 9)).toBeLessThan(mouthReach(62, 390 / 844));
  });
});

describe('the night it comes close', () => {
  const found = (ritual: RitualState): boolean => ritual.discoveryEvents.some(({ kind, secretId }) => kind === 'discovered' && secretId === 'ln_the_answer');

  it('is not something that happens to whoever sits there', () => {
    const ritual = evening('loonwater_narrows', SEEDS[0]!, 'water-edge');
    setPresence(ritual, { seated: true });
    wait(ritual, 400);
    expect(ritual.wildlife.animals.length + ritual.wildlifeEvents.length, 'and there was something about').toBeGreaterThan(0);
    expect(found(ritual)).toBe(false);
  });

  it.each(SEEDS)('is called for, on %s: it comes in, looks, and goes down', (seed) => {
    const ritual = evening('loonwater_narrows', seed, 'water-edge');
    const { world } = camp('loonwater_narrows', seed);
    let looked = 0;
    let nearest = Infinity;
    const watch = (): void => {
      const loon = ritual.wildlife.animals.find(({ species }) => species.id === 'loon');
      if (!loon?.way?.called || loon.phase !== 'watching' || loon.way.stretches.length > 0) return;
      const { position } = ritual.presence;
      // Side on, and not with its back to them.
      const off = Math.atan2(position.z - loon.position.z, position.x - loon.position.x) - loon.facing;
      if (Math.cos(off) > 0.2 && Math.cos(off) < 0.6) looked += SIM_DT;
      nearest = Math.min(nearest, -dryBy(world, loon.position.x, loon.position.z));
    };
    for (let i = 0; i < 12 && !found(ritual); i++) {
      wail(ritual);
      wait(ritual, 22, watch);
    }
    expect(found(ritual)).toBe(true);
    expect(nearest, 'metres off the rock').toBeLessThan(5);
    wait(ritual, 30, watch);
    expect(looked, 'seconds of being looked at').toBeGreaterThan(8);
    expect(ritual.wildlife.animals.filter(({ species, way }) => species.id === 'loon' && way?.called)).toHaveLength(0);
  });
});
