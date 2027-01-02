/**
 * Where the radios are: theirs, that they can take along and put down, and one
 * that somebody left on.
 *
 * "Reception is a place you walk to rather than a thing you tune for." There was
 * nowhere to walk to for as long as the set stood on the log. And "the radio
 * somebody left on is still going", at a campsite where there was none.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import {
  arrive,
  canWorkRadio,
  createPlayer,
  footing,
  indoorsAt,
  isAlwaysThere,
  offTheWater,
  offered,
  placeForRadio,
  putRadioDown,
  reachable,
  setPresence,
  standingOn,
  stepRitual,
  surveySurroundings,
  takeRadio,
  toggleOtherSet,
  toggleRadio,
  tuneToStation,
  vec3,
  type RitualState,
} from '@somemore/sim';
import { marksOn } from '../src/render/radioDial.js';
import { SET } from '../src/render/radioSet.js';
import { buildCampground } from '../src/scene/campground.js';
import { LAYOUT, ON_THE_LOG } from '../src/scene/layout.js';
import { OTHER_SET, heardFrom } from '../src/scene/radios.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

const DT = 1 / 60;
const go = (ritual: RitualState, seconds: number, each: () => void = () => {}): void => {
  for (let t = 0; t < seconds; t += DT) {
    each();
    stepRitual(ritual, DT);
  }
};
const from = (x: number, z: number, at: { readonly x: number; readonly z: number }, y = 0): ReturnType<typeof createPlayer> => createPlayer(vec3(x, y, z), Math.atan2(at.z - z, at.x - x));

describe('their radio', () => {
  it('is where the log is when they come, by the rules and in the picture', () => {
    for (const [id, seed] of EVERY_CAMP) {
      const { ritual, world } = camp(id, seed);
      expect(ritual.radio.stands, id).toBe(ritual.radio.home);
      expect(ritual.radio.home, id).toEqual(ON_THE_LOG);
      const radio = world.interactables.find((thing) => thing.id === 'radio')!;
      expect([radio.x, radio.z], id).toEqual([LAYOUT.radio[0], LAYOUT.radio[2]]);
    }
  });

  it('can be put down wherever they are on dry ground, level, in nothing, and turned to them', () => {
    let [down, kept] = [0, 0];
    for (const [id, seed] of EVERY_CAMP) {
      const { ritual, world } = camp(id, seed);
      const { home } = ritual.radio;
      for (let i = 0; i < 160; i++) {
        // All over the campsite, by the sunflower's way of going about it.
        const [bearing, far] = [i * 2.39996, 29 * Math.sqrt((i + 0.5) / 160)];
        const [x, z] = [Math.cos(bearing) * far, Math.sin(bearing) * far];
        if (world.obstacles.some((thing) => Math.hypot(thing.x - x, thing.z - z) < thing.radius + 0.28)) continue;
        const y = footing(world, x, z, 0.3);
        // Out on the lake there is nowhere, and nobody.
        if (world.basin && !standingOn(world, x, z, 0.3) && offTheWater(world, x, z) < 0) continue;
        const player = createPlayer(vec3(x, y, z), i * 0.7);
        const at = placeForRadio(player, world, home);
        const where = `${id} ${seed}: ${x.toFixed(1)}, ${z.toFixed(1)}`;
        if (at === null) {
          // Only right at the water, with their back to the land.
          expect(offTheWater(world, x, z), where).toBeLessThan(0.7);
          kept++;
          continue;
        }
        down++;
        if (at === home) {
          expect(Math.hypot(home.x - x, home.z - z), where).toBeLessThan(1.6);
          continue;
        }
        expect(Math.hypot(at.x - x, at.z - z), where).toBeLessThan(0.71);
        expect(Math.abs(at.y - footing(world, at.x, at.z, y)), where).toBeLessThan(1e-9);
        expect(Math.abs(at.y - y), where).toBeLessThan(0.3);
        for (const thing of world.obstacles) expect(Math.hypot(thing.x - at.x, thing.z - at.z), `${where} in ${thing.id}`).toBeGreaterThan(thing.radius);
        if (world.basin && !standingOn(world, at.x, at.z, y)) expect(offTheWater(world, at.x, at.z), where).toBeGreaterThan(0.2);
        // They see its face, and not the back of it.
        expect(Math.cos(at.facing - Math.atan2(z - at.z, x - at.x)), where).toBeGreaterThan(0.999);
        expect(at.facing).toBeGreaterThanOrEqual(0);
        expect(at.facing).toBeLessThan(Math.PI * 2);
      }
    }
    expect(down).toBeGreaterThan(4000);
    expect(kept).toBeLessThan(10);
  });

  it('is to be reached for where it was put, and nowhere while they have it with them', () => {
    const ritual = camp('pine_hollow', SEEDS[0]!).ritual;
    const { world } = buildCampground('pine_hollow', SEEDS[0]!, ritual);
    const within = (player: ReturnType<typeof createPlayer>): boolean => reachable(player, world).some(({ interactable }) => interactable.id === 'radio');
    const { home } = ritual.radio;
    const byTheLog = from(home.x + 0.6, home.z - 0.35, home);
    expect(within(byTheLog)).toBe(true);
    takeRadio(ritual);
    expect(within(byTheLog)).toBe(false);
    // It is not a number that wins over everything there is.
    for (const thing of world.interactables) expect([thing.x, thing.z].every(Number.isFinite), thing.id).toBe(true);
    const away = from(4, 7, { x: 5, z: 8 });
    const at = placeForRadio(away, world, home)!;
    putRadioDown(ritual, at);
    expect(within(from(away.position.x, away.position.z, at))).toBe(true);
    expect(within(byTheLog)).toBe(false);
    // And in front of them on the log again, from beside that.
    takeRadio(ritual);
    putRadioDown(ritual, placeForRadio(byTheLog, world, home)!);
    expect(ritual.radio.stands).toBe(home);
    expect(within(byTheLog)).toBe(true);
  });

  it('moves nothing else that is at a campsite by being somewhere else', () => {
    const { ritual } = camp('cedar_switchback', SEEDS[1]!);
    const { stands } = ritual.radio;
    const plan = (): unknown => {
      const { wood, stones, fuel, world } = buildCampground('cedar_switchback', SEEDS[1]!, ritual);
      return [wood?.trees.length, wood?.trees.map(({ x, z }) => [x, z]), stones.map(({ x, z }) => [x, z]), fuel.map(({ x, z }) => [x, z]), world.obstacles.length];
    };
    const was = plan();
    takeRadio(ritual);
    expect(plan()).toEqual(was);
    putRadioDown(ritual, { x: 9, y: 0, z: -6, facing: 1 });
    expect(plan()).toEqual(was);
    ritual.radio.stands = stands;
  });

  it('is heard from where it is, and from just in front of them when they have it with them', () => {
    const { ritual } = camp('pine_hollow', SEEDS[0]!);
    const player = createPlayer(vec3(3, 0.4, -2), 0);
    expect(heardFrom(ritual.radio, player)).toEqual(vec3(LAYOUT.radio[0], LAYOUT.radio[1] + 0.08, LAYOUT.radio[2]));
    takeRadio(ritual);
    const at = heardFrom(ritual.radio, player);
    // Straight ahead, and not in one ear.
    expect(at.x).toBeCloseTo(3.2, 6);
    expect(at.z).toBeCloseTo(-2, 6);
    expect(at.y - 0.4).toBeGreaterThan(0.6);
    expect(at.y - 0.4).toBeLessThan(1.1);
    putRadioDown(ritual, ritual.radio.home);
  });

  it('can be worked by somebody lying back, and by nobody who has both hands full', () => {
    const { ritual } = camp('sweetgrass_coulee', 'hands for a dial');
    expect(canWorkRadio(ritual)).toBe(false);
    arrive(ritual);
    takeRadio(ritual);
    expect(canWorkRadio(ritual)).toBe(true);
    ritual.stargazing.posture = 'reclined';
    expect(canWorkRadio(ritual)).toBe(true);
    ritual.stargazing.binoculars = true;
    expect(canWorkRadio(ritual)).toBe(false);
    ritual.stargazing.binoculars = false;
    setPresence(ritual, { onLadder: true });
    expect(canWorkRadio(ritual)).toBe(false);
    setPresence(ritual, { onLadder: false });
    ritual.looking = 'sg_the_windmill_plate';
    expect(canWorkRadio(ritual)).toBe(false);
    ritual.looking = null;
    ritual.stage = ritual.making = 'roasting';
    expect(canWorkRadio(ritual)).toBe(false);
  });
});

describe('a station that is only there somewhere', () => {
  it('comes in on the bridge and not by the fire, and goes again on the way back', () => {
    for (const seed of SEEDS) {
      const { ritual, landmarks } = camp('cedar_switchback', `${seed}, with the radio`);
      const bridge = landmarks.find(({ id }) => id === 'plank_bridge')!;
      arrive(ritual);
      toggleRadio(ritual, true);
      tuneToStation(ritual.radio, 'the_slot_signal');
      const clarity = (): number => ritual.radio.reception.clarity;
      go(ritual, 4);
      expect(clarity(), seed).toBe(0);
      takeRadio(ritual);
      const at = (behindM: number): void => void setPresence(ritual, { position: vec3(bridge.x - Math.cos(bridge.rotation) * behindM, 0.4, bridge.z - Math.sin(bridge.rotation) * behindM) });
      for (const behindM of [0.2, 3.3, 6.4]) {
        go(ritual, 4, () => at(behindM));
        expect(ritual.radio.reception.stationId, `${seed} at ${behindM}`).toBe('the_slot_signal');
        expect(clarity(), `${seed} at ${behindM}`).toBeGreaterThan(0.4);
      }
      // On the way back to the fire there is some of it, and by the fire there is none.
      go(ritual, 4, () => at(-4.6));
      expect(clarity(), seed).toBeGreaterThan(0);
      expect(clarity(), seed).toBeLessThan(0.4);
      go(ritual, 4, () => setPresence(ritual, { position: vec3(1.5, 0, 0.8) }));
      expect(clarity(), seed).toBe(0);
    }
  });

  it('is where its file says that the radio is best, and there is half as much of everybody by the fire', () => {
    const where = ENVIRONMENTS.flatMap(({ id, radio }) => (radio.bestAt ? [[id, radio.bestAt.what, radio.stations[0]!.id] as const] : []));
    expect(where.map(([id, what]) => [id, what])).toEqual(expect.arrayContaining([['loonwater_narrows', 'the_point'], ['meltwater_cirque', 'the-trail']]));
    for (const [id, what, station] of where) {
      for (const seed of SEEDS) {
        const { ritual, landmarks, world } = camp(id, `${seed}, with the radio`);
        // The way in is no landmark, and it is where "the trail out" is to walk to.
        const there = what === 'the-trail' ? world.interactables.find((one) => one.id === 'trailhead')! : landmarks.find((one) => one.id === what)!;
        arrive(ritual);
        toggleRadio(ritual, true);
        tuneToStation(ritual.radio, station);
        takeRadio(ritual);
        const strengthAt = (x: number, z: number): number => {
          go(ritual, 5, () => setPresence(ritual, { position: vec3(x, 0.2, z) }));
          return ritual.radio.reception.strength;
        };
        const all = strengthAt(there.x, there.z);
        expect(ritual.radio.reception.stationId, `${id} ${seed}`).toBe(station);
        const byTheFire = strengthAt(-1.5, 0.9);
        // On the other side of the fire from there is as far off as anybody gets.
        const away = strengthAt(-there.x * 0.9, -there.z * 0.9);
        expect(away / all, `${id} ${seed}`).toBeCloseTo(0.5, 1);
        expect(byTheFire, `${id} ${seed}`).toBeLessThan(all * 0.85);
        expect(byTheFire, `${id} ${seed}`).toBeGreaterThanOrEqual(away - 1e-6);
      }
    }
  });

  it('is in the hours after midnight at Longlight, by the clock that the stars go by', () => {
    const { ritual } = camp('longlight_shore', 'sitting up late');
    arrive(ritual);
    toggleRadio(ritual, true);
    tuneToStation(ritual.radio, 'skip_760');
    // Midnight by the sun, as far west as that is.
    const midnight = Date.UTC(2026, 8, 12) + (-ritual.stargazing.longitudeDeg / 15) * 3.6e6;
    const clarityAt = (hours: number): number => {
      Object.assign(ritual.stargazing, { epochMs: midnight + hours * 3.6e6, elapsed: 0, secondsUntilSkyRefresh: 0 });
      go(ritual, 5);
      return ritual.radio.reception.clarity;
    };
    expect(clarityAt(-3.5)).toBe(0);
    const coming = clarityAt(-0.6);
    expect(coming).toBeGreaterThan(0.1);
    expect(clarityAt(1)).toBeGreaterThan(Math.max(coming, 0.4));
    expect(clarityAt(-5)).toBeLessThan(0.05);
  });

  it('is clearer by a high fire at Pine Hollow, which is almost certainly coincidence', () => {
    const { ritual } = camp('pine_hollow', 'a big fire');
    arrive(ritual);
    toggleRadio(ritual, true);
    tuneToStation(ritual.radio, 'gap_signal');
    const clarityBy = (flame: number): number => {
      go(ritual, 5, () => void (ritual.fire.flame = flame));
      return ritual.radio.reception.clarity;
    };
    const low = clarityBy(0.1);
    expect(low).toBeGreaterThan(0.25);
    expect(clarityBy(0.95)).toBeGreaterThan(low + 0.03);
  });

  it('is not marked on the glass, because there would be nobody at the mark', () => {
    for (const { id, radio } of ENVIRONMENTS) {
      const { ritual } = camp(id, SEEDS[0]!);
      for (const band of Object.keys(ritual.radio.bands) as (keyof typeof ritual.radio.bands)[]) {
        const marks = (stations: typeof radio.stations): readonly number[] => marksOn(ritual.radio.bands[band], 130, stations).stations;
        expect(marks(radio.stations), `${id} ${band}`).toEqual(marks(radio.stations.filter(isAlwaysThere)));
      }
    }
  });
});

describe('the radio that somebody left on', () => {
  const HALT = 'copperline_halt';

  it('is at the one campsite whose file says so, and at no other', () => {
    for (const [id, seed] of EVERY_CAMP) {
      const { ritual, otherSet, world } = camp(id, seed);
      const says = getEnvironment(id)!.radio.leftOn;
      expect(Boolean(otherSet), id).toBe(Boolean(says));
      expect(world.interactables.some((thing) => thing.id === OTHER_SET), id).toBe(Boolean(says));
      expect(ritual.otherSet?.station, id).toBe(says?.station);
      expect(ritual.otherSet?.on ?? null, id).toBe(says ? true : null);
    }
    expect(ENVIRONMENTS.filter(({ radio }) => radio.leftOn).map(({ id }) => id)).toEqual([HALT]);
  });

  it.each(SEEDS)('stands in the hut, upright on the board, with its face to the room (%s)', (seed) => {
    const { otherSet, world } = camp(HALT, seed);
    const room = world.indoors!.find(({ of }) => of === 'hut')!;
    const floor = footing(world, room.x, room.z, 0.3);
    const { lies, at } = otherSet!;
    expect(indoorsAt(world.indoors, at.x, at.z)?.of).toBe('hut');
    // All four corners of it, and it is as high off the floor as somebody reaches without bending down.
    for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const corner = new THREE.Vector3((x * SET.wide) / 2, 0, (z * SET.deep) / 2).applyMatrix4(lies);
      expect(corner.y).toBeCloseTo(at.y, 6);
      expect(indoorsAt(world.indoors, corner.x, corner.z)?.of).toBe('hut');
    }
    expect(at.y - floor).toBeGreaterThan(0.9);
    expect(at.y - floor).toBeLessThan(1.15);
    const face = new THREE.Vector3(0, 0, 1).transformDirection(lies);
    expect(new THREE.Vector3(room.x - at.x, 0, room.z - at.z).normalize().dot(face)).toBeGreaterThan(0.8);
  });

  it.each(SEEDS)('is switched off from in there, and not through the wall (%s)', (seed) => {
    const { otherSet, world, ritual } = camp(HALT, seed);
    const { x, z } = otherSet!.at;
    const room = world.indoors!.find(({ of }) => of === 'hut')!;
    // From the middle of the floor, looking at it.
    const inside = from(room.x, room.z, otherSet!.at, footing(world, room.x, room.z, 0.3));
    expect(reachable(inside, world).map(({ interactable }) => interactable.id)).toContain(OTHER_SET);
    for (let i = 0; i < 24; i++) {
      const bearing = (i / 24) * Math.PI * 2;
      const outside = from(x + Math.cos(bearing) * 1.25, z + Math.sin(bearing) * 1.25, { x, z });
      if (indoorsAt(world.indoors, outside.position.x, outside.position.z)) continue;
      expect(reachable(outside, world).map(({ interactable }) => interactable.id)).not.toContain(OTHER_SET);
    }
    // It is what the button is for, once they have seen what there is to see of the hut.
    ritual.stage = 'at-fire';
    for (const mark of ritual.landmarks) mark.introduced = true;
    setPresence(ritual, { position: inside.position });
    const near = from(x - (x - room.x) * 0.55, z - (z - room.z) * 0.55, { x, z }, inside.position.y);
    expect(offered(ritual, near, world)?.id).toBe(OTHER_SET);
    expect(toggleOtherSet(ritual)).toBe(false);
    expect(ritual.otherSet!.on).toBe(false);
    expect(toggleOtherSet(ritual)).toBe(true);
  });

  it('is called something by whoever reads the campsite out', () => {
    const { otherSet, world, ritual } = camp(HALT, SEEDS[0]!);
    const room = world.indoors!.find(({ of }) => of === 'hut')!;
    const inside = from(room.x, room.z, otherSet!.at, footing(world, room.x, room.z, 0.3));
    const said = surveySurroundings(ritual, inside, world, { places: [] }).join(' ');
    expect(said.toLowerCase()).toContain('the other radio');
  });
});
