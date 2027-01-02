/**
 * Where things are that are heard, and that some of them can be seen as well.
 *
 * A caption can say "a train, somewhere". A sound has to come from somewhere, and
 * each campsite's file says where in words: over the water, up the line, out past
 * the boat. And where the file says that there is also something to look at while
 * it is heard, a light going over or a gate on its hinge, whoever looks where they
 * heard it has to find it there.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { LINE_LASTS, SIM_DT, bringTheWind, createWater, offLine, outOfFrame, sinceHeard, stepWater, windAt, type DistantSoundSpec, type RitualState } from '@somemore/sim';

import { FAR, WHEEL_TURNS_S } from '../src/audio/far.js';
import { GUST, GUST_GLSL, setGust } from '../src/render/gust.js';
import { MILL } from '../src/render/measures.js';
import { WATER_GLSL } from '../src/render/water.js';
import { gateSwung } from '../src/scene/Landmarks.js';
import { outOf } from '../src/scene/landmarks.js';
import { GANTRY, LINE } from '../src/scene/line.js';
import { skylineFor, type FarLight, type Skyline } from '../src/scene/skylines.js';
import { PLANE, ROUND_FROM_THE_WATER, TRUCK, perchesHere, planeAt, waterHere, whence } from '../src/scene/whence.js';
import { turnedOver, wheelTurns } from '../src/scene/Windmill.js';
import { TRAIL_BEARING } from '../src/scene/wood.js';
import { EVERY_CAMP, SEEDS, camp } from './camp.js';

/** How far round it is from one way to another, radians. */
const between = (one: number, other: number): number => Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)));
const wayTo = ([x, , z]: readonly [number, number, number]): number => Math.atan2(z, x);
const heardAt = (id: string): readonly DistantSoundSpec[] => getEnvironment(id)!.ambience.distantEvents as readonly DistantSoundSpec[];
/** That campsite, with somebody standing there, on a night that has picked that way. */
function here(id: string, seed: string, bearing = 0.7, x = 2, z = -1): RitualState {
  const { ritual } = camp(id, seed);
  return { ...ritual, place: { ...ritual.place, bearing }, presence: { ...ritual.presence, position: { x, y: 0, z } } };
}
/** What is a good deal further on than where there is to look at it from, and where that is drawn. */
const DRAWN: Readonly<Record<string, (id: string, seed: string) => readonly [x: number, z: number]>> = {
  the_far_light: (id, seed) => {
    const porch = horizonOf(id, seed).lights.find((light) => light.id === 'the_far_light')!;
    return [porch.x, porch.z];
  },
  windmill: (id, seed) => {
    const { x, z } = outOfFrame(camp(id, seed).landmarks.find((one) => one.id === 'windmill')!, 0, -MILL.back);
    return [x, z];
  },
  far_island: (id, seed) => {
    const bearing = camp(id, seed).world.basin!.bearing + ROUND_FROM_THE_WATER.island;
    return [Math.cos(bearing), Math.sin(bearing)];
  },
  signal_gantry: () => [GANTRY.x, GANTRY.z],
};
const horizons = new Map<string, Skyline>();
function horizonOf(id: string, seed: string): Skyline {
  const known = horizons.get(`${id} ${seed}`);
  if (known) return known;
  const { world, landmarks } = camp(id, seed);
  const made = skylineFor(id, { basin: world.basin, landmarks: landmarks as never, seed: world.seed })!;
  horizons.set(`${id} ${seed}`, made);
  return made;
}
/** The bearings that a night can pick, all the way round. */
const NIGHTS = Array.from({ length: 12 }, (_, i) => -Math.PI + (i * Math.PI) / 6);

describe('where it is heard from', () => {
  it.each(EVERY_CAMP)('%s (%s): is where each of them says, whichever way the night has picked', (id, seed) => {
    for (const bearing of NIGHTS) {
      const ritual = here(id, seed, bearing);
      const { x: px, z: pz } = ritual.presence.position;
      for (const spec of heardAt(id)) {
        const { at, to } = whence(spec, ritual);
        for (const place of to ? [at, to] : [at]) for (const v of place) expect(Number.isFinite(v), spec.id).toBe(true);
        const what = `${spec.id}, ${bearing.toFixed(1)}`;
        const off = Math.hypot(at[0] - px, at[2] - pz);
        const water = ritual.water?.shore.bearing ?? NaN;
        switch (spec.from) {
          case 'the-water':
            // Over the water, and not on this side of it.
            for (const place of to ? [at, to] : [at]) expect(between(wayTo(place), water), what).toBeLessThan(1.25);
            expect(Math.hypot(at[0], at[2]), what).toBeGreaterThan(50);
            break;
          case 'the-trail':
            expect(between(wayTo(at), TRAIL_BEARING), what).toBeLessThan(0.05);
            break;
          case 'the-line': {
            // Between the rails, a long way up them.
            const { x, z } = offLine(LINE, 0, 0);
            const [along, aside] = [at[0] - x, at[2] - z].map((_, i, [dx, dz]) => (i === 0 ? dx! * Math.cos(LINE.bearing) + dz! * Math.sin(LINE.bearing) : -dx! * Math.sin(LINE.bearing) + dz! * Math.cos(LINE.bearing)));
            expect(Math.abs(aside!), what).toBeLessThan(0.5);
            expect(Math.abs(along!), what).toBeGreaterThan(200);
            break;
          }
          case 'overhead':
            // Up, and more up than along, or it goes over from one side to the other.
            if (to && spec.id === 'plane_high') expect(between(wayTo([at[0] - px, 0, at[2] - pz]), wayTo([to[0] - px, 0, to[2] - pz])), what).toBeGreaterThan(2);
            else expect(at[1], what).toBeGreaterThan(off * 1.2);
            break;
          case 'underfoot':
            expect(at[1], what).toBeLessThan(0);
            expect(off, what).toBeLessThan(1);
            break;
          case 'the-wind':
            break;
          case 'anywhere':
          case 'all-round':
          case 'the-grove':
          case undefined:
            break;
          default: {
            // At one of its own landmarks, or at what that is somewhere to look at.
            const drawn = DRAWN[spec.from]?.(id, seed);
            const landmark = ritual.landmarks.find((one) => one.id === spec.from);
            const [x, z] = drawn ?? [landmark!.x, landmark!.z];
            expect(between(wayTo(at), Math.atan2(z, x)), what).toBeLessThan(0.03);
            if (!drawn) expect(Math.hypot(at[0] - x, at[2] - z), what).toBeLessThan(0.01);
            else expect(Math.hypot(at[0], at[2]), what).toBeGreaterThan(12);
          }
        }
      }
    }
  });

  it('is from another way when it is from anywhere, and with them wherever they go when it is close', () => {
    const owl = heardAt('pine_hollow').find(({ id }) => id === 'far_owl')!;
    const ways = NIGHTS.map((bearing) => wayTo(whence(owl, here('pine_hollow', 'hollow', bearing)).at));
    expect(new Set(ways.map((way) => way.toFixed(2))).size).toBeGreaterThan(10);
    // "From ten metres away in the fog", wherever they are standing.
    const sheep = heardAt('foxglove_fells').find(({ id }) => id === 'sheep_cough')!;
    for (const [x, z] of [[0, 0], [14, -9], [-20, 3]] as const) {
      const { at } = whence(sheep, here('foxglove_fells', 'hollow', 1.1, x, z));
      expect(Math.hypot(at[0] - x, at[2] - z)).toBeCloseTo(10, 6);
    }
  });

  it('is not where the light is: the foghorn', () => {
    // "Two notes, low, from somewhere the light is not."
    const { ritual } = camp('longlight_shore', 'hollow');
    const lighthouse = horizonOf('longlight_shore', 'hollow').lights.find(({ turnsEvery }) => turnsEvery)!;
    const horn = heardAt('longlight_shore').find(({ id }) => id === 'foghorn')!;
    expect(between(wayTo(whence(horn, ritual).at), Math.atan2(lighthouse.z, lighthouse.x))).toBeGreaterThan(1);
  });

  it('comes from where the wind is coming from, when that is what it is', () => {
    const ritual = here('mirror_flats', 'hollow', 2);
    const weather = { ...ritual.weather };
    const line = bringTheWind(weather, { inS: 20, strongMs: 3 });
    const arrives = heardAt('mirror_flats').find(({ line: it }) => it)!;
    expect(between(wayTo(whence(arrives, { ...ritual, weather }).at), line.from)).toBeLessThan(1e-6);
  });

  it('knows its own water, and where the vents are, and that there is none', () => {
    const { ritual, standing } = camp('ashfall_barrens', 'hollow');
    const there = waterHere(ritual, 0.7, 'hollow')!;
    // All three of them, and each where there is steam to see.
    const { made, ...front } = standing.find(({ id }) => id === 'steam_vents')!;
    const drawn = made.steam.map(({ at: [x, , z] }) => outOf(front, [x, z]));
    expect(there.vents).toHaveLength(3);
    there.vents!.forEach(([x, , z], k) => {
      expect(x).toBeCloseTo(drawn[k]![0], 5);
      expect(z).toBeCloseTo(drawn[k]![1], 5);
    });
    expect(there.presence).toBe(0.7);
    // And the thin one that is there for good from the evening after they all stopped, where there is steam to see out of that.
    expect(there.newVent).toBeUndefined();
    const since = camp('ashfall_barrens', 'hollow', ['ab_the_ground_breathes']);
    const { made: box, ...tub } = since.standing.find(({ id }) => id === 'the_tub')!;
    const [nx, , nz] = waterHere(since.ritual, 0.7, 'hollow')!.newVent!;
    expect(Math.min(...box.steam.map(({ at: [x, , z] }) => { const [sx, sz] = outOf(tub, [x, z]); return Math.hypot(sx - nx, sz - nz); }))).toBeLessThan(0.05);
    expect(waterHere(camp('pine_hollow', 'hollow').ritual, 0.5)!.vents).toBeUndefined();
    expect(waterHere(camp('copperline_halt', 'hollow').ritual, 0.5)).toBeNull();
    // "One very loud individual under the platform edge."
    const halt = camp('copperline_halt', 'hollow').ritual;
    const platform = halt.landmarks.find(({ id }) => id === 'the_platform')!;
    expect(Math.hypot(perchesHere(halt).platform![0] - platform.x, perchesHere(halt).platform![2] - platform.z)).toBeLessThan(0.01);
    // It is the same way round the fire every time that they come back.
    expect(perchesHere(halt).turned).toBe(perchesHere(halt).turned);
    expect(perchesHere(halt).turned).not.toBe(perchesHere(camp('copperline_halt', 'camp-night').ritual).turned);
  });
});

/* --- What can be seen as well --------------------------------------------- */

const lightsOf = (id: string): readonly FarLight[] => horizonOf(id, 'hollow').lights;
const passing = (id: string, light: string): FarLight => lightsOf(id).find((one) => one.id === light)!;

describe('what goes by', () => {
  it('is only at the campsites that say so, and is what is heard there', () => {
    for (const { id } of ENVIRONMENTS) {
      for (const { id: light, passes } of lightsOf(id)) {
        if (!passes) continue;
        expect(['lantern_mesa: plane', 'mirror_flats: truck', 'mirror_flats: truck-in-the-water']).toContain(`${id}: ${light}`);
        expect(heardAt(id).map((heard) => heard.id)).toContain(passes.heard);
      }
    }
    expect(passing('lantern_mesa', 'plane').passes).toBeDefined();
    expect(passing('mirror_flats', 'truck').passes).toBeDefined();
  });

  it('is there from when it is heard of until it has gone, and comes and goes', () => {
    for (const [id, light, overS] of [['lantern_mesa', 'plane', PLANE.overS], ['mirror_flats', 'truck', TRUCK.forS]] as const) {
      const { at } = passing(id, light).passes!;
      expect(at(0, 1)!.much).toBe(0);
      expect(at(overS / 2 - 6, 1)!.much).toBeGreaterThan(0.6);
      expect(at(overS - 0.01, 1)!.much).toBeLessThan(0.01);
      expect(at(overS + 0.01, 1)).toBeNull();
      // It does not jump anywhere on the way.
      let was = at(0, 1)!;
      for (let s = 1; s < overS; s++) {
        const now = at(s, 1)!;
        expect(Math.hypot(now.x - was.x, now.z - was.z) / Math.hypot(now.x, now.up, now.z)).toBeLessThan(0.05);
        was = now;
      }
    }
  });

  it('is heard from where it was half a minute ago: the aircraft', () => {
    const plane = heardAt('lantern_mesa').find(({ id }) => id === 'plane_high')!;
    for (const bearing of NIGHTS) {
      const ritual = here('lantern_mesa', 'hollow', bearing);
      const { x, z } = ritual.presence.position;
      const { at, to } = whence(plane, ritual);
      const over = PLANE.behindS + PLANE.heardS;
      for (const s of [PLANE.behindS, 60, 108, 150, over]) {
        // As the emitter goes: in a straight line, from the first moment to the last.
        const sound = at.map((v, i) => v + ((to![i]! - v) * s) / over) as unknown as [number, number, number];
        const light = passing('lantern_mesa', 'plane').passes!.at(s - PLANE.behindS, bearing)!;
        const [sx, sy, sz] = [sound[0] - x, sound[1], sound[2] - z];
        const cos = (sx * light.x + sy * light.up + sz * light.z) / (Math.hypot(sx, sy, sz) * Math.hypot(light.x, light.up, light.z));
        expect(cos, `${s} s, ${bearing.toFixed(1)}`).toBeGreaterThan(0.9999);
      }
      // And it goes over: it is nearly overhead when it is half way.
      const [px, up, pz] = planeAt(bearing, 0.5);
      expect(up).toBeGreaterThan(Math.hypot(px, pz) * 1.5);
    }
  });

  it('is heard where it is, across the water, and is as far under the edge of it as over: the truck', () => {
    const truck = heardAt('mirror_flats').find(({ id }) => id === 'distant_truck')!;
    const { bearing: water } = camp('mirror_flats', 'hollow').world.basin!;
    const colours = new Set<number>();
    for (const bearing of [-2, 0.4, 3]) {
      const { at, to } = whence(truck, here('mirror_flats', 'hollow', bearing, 0, 0));
      const [one, other] = [passing('mirror_flats', 'truck').passes!, passing('mirror_flats', 'truck-in-the-water').passes!];
      for (let s = 0; s < TRUCK.forS; s += 12) {
        const [over, under] = [one.at(s, bearing)!, other.at(s, bearing)!];
        const sound = at.map((v, i) => v + ((to![i]! - v) * s) / TRUCK.forS) as unknown as [number, number, number];
        // The road goes round a little and the sound goes straight, which is a degree.
        expect(between(wayTo(sound), Math.atan2(over.z, over.x)), `${s} s`).toBeLessThan(0.03);
        // It is out over the water the whole time.
        expect(between(Math.atan2(over.z, over.x), water)).toBeLessThan(1);
        expect([under.x, under.z, under.much]).toEqual([over.x, over.z, over.much]);
        const eye = (over.up + under.up) / 2;
        expect(eye).toBeGreaterThan(1.2);
        expect(eye).toBeLessThan(1.8);
        expect(over.up).toBeGreaterThan(under.up);
        colours.add(over.colour!);
      }
    }
    // White from in front, red from behind.
    expect(colours.size).toBeGreaterThanOrEqual(2);
    expect(passing('mirror_flats', 'truck').passes!.at(10, 1)!.colour).not.toBe(passing('mirror_flats', 'truck').passes!.at(230, 1)!.colour);
  });
});

describe('the windmill', () => {
  it('goes by the wind, and stands there in none', () => {
    expect(wheelTurns(0)).toBe(0);
    expect(wheelTurns(1.6)).toBe(0);
    let was = 0;
    for (let ms = 2; ms < 14; ms += 0.5) {
      expect(wheelTurns(ms)).toBeGreaterThanOrEqual(was);
      was = wheelTurns(ms);
    }
    // Its own plate: "0 to 22 per minute".
    expect(was * 60).toBeCloseTo(22, 6);
  });

  it('turns over once when that is heard, for as long as it is heard, and stops where it began', () => {
    expect(turnedOver(0)).toBe(0);
    expect(turnedOver(WHEEL_TURNS_S / 2)).toBeCloseTo(0.5, 1);
    expect(turnedOver(WHEEL_TURNS_S)).toBe(1);
    expect(turnedOver(1e4)).toBe(1);
    expect(FAR['windmill_squeal']).toBeDefined();
  });

  it('is heard from where it turns, up on top of its tower, and the thunder from a long way behind it', () => {
    for (const seed of SEEDS) {
      const ritual = here('sweetgrass_coulee', seed);
      const [x, z] = DRAWN['windmill']!('sweetgrass_coulee', seed);
      const from = (id: string): readonly [number, number, number] => whence(heardAt('sweetgrass_coulee').find((one) => one.id === id)!, ritual).at;
      const squeal = from('windmill_squeal');
      expect(Math.hypot(squeal[0] - x, squeal[1] - MILL.hub, squeal[2] - z)).toBeLessThan(0.01);
      const thunder = from('far_thunder');
      expect(Math.hypot(thunder[0], thunder[2])).toBeGreaterThan(100);
      expect(between(wayTo(thunder), Math.atan2(z, x))).toBeLessThan(0.03);
    }
  });
});

describe('the gate', () => {
  it('opens, and falls to, and is back where it hangs', () => {
    expect(gateSwung(0)).toBeCloseTo(0, 9);
    // Open is one way and shut is the other, and it is quickest when it gets there.
    expect(gateSwung(1.4)).toBeLessThan(-0.6);
    expect(gateSwung(2.95)).toBeGreaterThan(0.5);
    const quick = (t: number): number => Math.abs(gateSwung(t + 0.05) - gateSwung(t));
    expect(quick(2.85)).toBeGreaterThan(quick(1.9) * 3);
    expect(gateSwung(9)).toBeCloseTo(0, 9);
    expect(gateSwung(500)).toBeCloseTo(0, 9);
    // And it is never anywhere else on the way than next to where it was.
    for (let t = 0; t < 10; t += 0.02) expect(Math.abs(gateSwung(t + 0.02) - gateSwung(t))).toBeLessThan(0.06);
  });
});

/* --- A line of wind ------------------------------------------------------- */

/** What the card has been told, worked out here. */
function drawnAt(x: number, z: number): number {
  const [, body] = /float gustAt\(vec2 at\) \{([\s\S]+?)\n\}/.exec(GUST_GLSL)!;
  const js = body!.replace('float since', 'const since').replace('dot(at, uGust.xy)', '(at.x * uGust.x + at.z * uGust.y)');
  const smoothstep = (a: number, b: number, v: number): number => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return (new Function('at', 'uGust', 'smoothstep', js) as (at: object, gust: object, step: unknown) => number)({ x, z }, GUST.uGust.value, smoothstep);
}

describe('a line of wind, on its way over', () => {
  it('is drawn where it is felt', () => {
    const { ritual } = camp('ashfall_barrens', 'hollow');
    const weather = { ...ritual.weather, windSpeed: 2, gustMs: 0 };
    const line = bringTheWind(weather, { inS: 6, strongMs: 6 });
    for (const awayM of [54, 20, 3, -4, -40, -LINE_LASTS.goneS * 9 + 2]) {
      line.awayM = awayM;
      setGust(line);
      for (const [x, z] of [[0, 0], [12, -7], [-30, 22], [8, 31]] as const) expect(drawnAt(x, z), `${awayM} m, at ${x}, ${z}`).toBeCloseTo(windAt(weather, x, z) - 2, 3);
    }
    // And there is none when there is none.
    setGust(null);
    expect(drawnAt(4, 4)).toBe(0);
  });

  it('breaks the mirror where it has got to, and not all of it at once', () => {
    // How steep the ripples are is asked at the place, wherever the water is drawn.
    expect(WATER_GLSL).toContain('gustAt(at)');
    // So it is not in what is the same everywhere: the simulation is told how much of the wind that is, and leaves it out.
    const spec = getEnvironment('mirror_flats')!.scene.water!;
    const settle = (windSpeed: number, gustMs: number): number => {
      const water = createWater(spec, { campsiteSeed: 991, walkableRadiusM: 13 });
      for (let t = 0; t < 40; t += SIM_DT) stepWater(water, SIM_DT, { precipitation: 0, windSpeed, temperatureC: 14, gustMs });
      return water.chop;
    };
    expect(settle(5, 3.6)).toBeCloseTo(settle(1.4, 0), 6);
    expect(settle(5, 0)).toBeGreaterThan(settle(5, 3.6) + 0.1);
  });
});

describe('since it was heard', () => {
  it('is nothing until it has been, and then goes up', () => {
    const { ritual } = camp('sweetgrass_coulee', 'hollow');
    const place = { ...ritual.place, lastHeard: new Map(ritual.place.lastHeard), elapsed: 100 };
    expect(sinceHeard(place, 'windmill_squeal')).toBeNull();
    place.lastHeard.set('windmill_squeal', { at: 97.5, bearing: 1 });
    expect(sinceHeard(place, 'windmill_squeal')).toEqual({ seconds: 2.5, bearing: 1 });
  });
});
