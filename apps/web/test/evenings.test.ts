/**
 * One evening after another at the same campsite.
 *
 * The place is the same every time. What happens there is not, and for a long
 * time it was: chance went by the campsite's seed and the number of the step,
 * so the loon came at the same second after the page was opened on every visit.
 */

import { describe, expect, it } from 'vitest';
import { arrive, createRitual, setPresence, SIM_DT, stepRitual, vec3, type RitualState } from '@somemore/sim';
import { ENVIRONMENTS, type EnvironmentManifest } from '@somemore/content';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';

const DAY_MS = 86_400_000;
const SEEDS = ['hollow', 'camp-night', 'a third place'];

/** The evening somebody has there on one of their visits, or with their friends. */
function evening(campsite: EnvironmentManifest, campsiteSeed: string, visit: number | 'with friends'): RitualState {
  return createRitual({
    campsiteSeed,
    environmentId: campsite.id,
    weatherProfile: campsite.weather,
    world: worldContentFor(campsite),
    walkableRadiusM: campsiteRadiusM(campsite),
    now: Date.parse('2026-12-21T21:10:00Z') + (visit === 'with friends' ? 1 : visit) * DAY_MS,
    ...(visit === 'with friends' ? { together: true } : { visitIndex: visit }),
  });
}

type Happened = readonly [what: string, atS: number];

/** What comes, what is heard from far off and how the weather turns, for somebody who was a while at the title and then just sits there. */
function whatHappens(ritual: RitualState, { titleS, forS }: { readonly titleS: number; readonly forS: number }): Happened[] {
  const all: Happened[] = [];
  const seen = new Set<unknown>();
  let [heard, sky] = [ritual.place.heard, ritual.weather.kind];
  const step = SIM_DT * 2;
  while (ritual.elapsed < titleS) stepRitual(ritual, step);
  arrive(ritual);
  while (ritual.elapsed < forS) {
    setPresence(ritual, { position: vec3(-1.5, 0, 0.9), places: ['fireside'] });
    stepRitual(ritual, step);
    for (const event of ritual.wildlifeEvents) {
      if (event.kind !== 'appeared' || seen.has(event)) continue;
      seen.add(event);
      all.push([event.speciesId, ritual.elapsed]);
    }
    if (ritual.place.heard && ritual.place.heard !== heard) all.push([ritual.place.heard.id, ritual.elapsed]);
    if (ritual.weather.kind !== sky) all.push([ritual.weather.kind, ritual.elapsed]);
    [heard, sky] = [ritual.place.heard, ritual.weather.kind];
  }
  return all;
}

describe('one evening after another at the same campsite', () => {
  it('does not go the way the one before it went', () => {
    let [again, many] = [0, 0];
    for (const campsite of ENVIRONMENTS) {
      const first = whatHappens(evening(campsite, 'camp-night', 1), { titleS: 4, forS: 900 });
      for (const [visit, titleS] of [[2, 4], [3, 9.5]] as const) {
        for (const [what, atS] of whatHappens(evening(campsite, 'camp-night', visit), { titleS, forS: 900 })) {
          many++;
          if (first.some(([other, then]) => other === what && Math.abs(then - atS) < 1)) again++;
        }
      }
    }
    expect(many, 'enough happens to tell by').toBeGreaterThan(150);
    expect(again / many, `${again} of ${many} came within a second of when they came the first time`).toBeLessThan(0.05);
  }, 60_000);

  it('begins with a sky and a wind of its own', () => {
    let [other, many] = [0, 0];
    for (const campsite of ENVIRONMENTS) {
      for (const seed of SEEDS) {
        const [first, ...later] = [1, 2, 3, 4, 5, 6].map((visit) => evening(campsite, seed, visit).weather);
        expect(new Set([first!, ...later].map(({ windDirection }) => windDirection)).size, `the ways it blows at ${campsite.id}, ${seed}`).toBe(6);
        many += later.length;
        other += later.filter(({ kind }) => kind !== first!.kind).length;
      }
    }
    // Not all of them: Mirror Flats is clear more often than not, and is meant to be.
    expect(other / many, 'how often it begins with another weather than the first time').toBeGreaterThan(0.6);
  });

  it('is at the same place: the same machine, the same animals of its own, the same landmarks', () => {
    for (const campsite of ENVIRONMENTS) {
      const [first, later] = [evening(campsite, 'hollow', 1), evening(campsite, 'hollow', 5)];
      expect(later.machine.identity, campsite.id).toEqual(first.machine.identity);
      expect(later.wildlife.individuals.map(({ id }) => id), campsite.id).toEqual(first.wildlife.individuals.map(({ id }) => id));
      const where = ({ landmarks }: RitualState) => landmarks.map(({ id, x, z, rotation }) => [id, x, z, rotation]);
      expect(where(later), campsite.id).toEqual(where(first));
    }
  });

  it('is the same one for everybody at a shared fire', () => {
    const [campsite] = ENVIRONMENTS;
    const [mine, theirs] = [evening(campsite!, 'camp-night', 'with friends'), evening(campsite!, 'camp-night', 'with friends')];
    expect(whatHappens(theirs, { titleS: 2, forS: 600 })).toEqual(whatHappens(mine, { titleS: 2, forS: 600 }));
  });
});
