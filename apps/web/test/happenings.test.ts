/**
 * What takes place at a campsite, and where that is.
 *
 * "A single warm light moves slowly along the loop road above the site and does
 * not stop." That was told to somebody who was looking at a road with nothing on
 * it. So: everything that a campsite's file says happens is there to be seen, it
 * is where the file says it is, and nobody is told about it who had their back
 * to it.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { createPlayer, isLookedAt, type HappeningSpec } from '@somemore/sim';

import { DOES_TO_THE_BEDS } from '../src/audio/far.js';
import { EYE, STRIP, awayAt, bearingOfColumn, paintStrip, topOfLand, type PaintedStrip } from '../src/render/skyline.js';
import { isBehindATrunk, isNowhere, isOverThere, isWorthTurningFor, litBy, seenBy, turnFor } from '../src/scene/happenings.js';
import { LAYOUT } from '../src/scene/layout.js';
import { skylineFor, type FarLight, type Passing, type Skyline } from '../src/scene/skylines.js';
import { SEEDS, camp } from './camp.js';

/** Each of them, with what its campsite's file says of how it goes. */
const EVERY = ENVIRONMENTS.flatMap(({ id, secrets }) => secrets.map((secret) => [secret.id, id, secret] as const));
const WITNESSED = EVERY.filter(([, , secret]) => !isLookedAt(secret) && secret.calledIn === undefined);
const HAPPENS = WITNESSED.filter(([, , { happens }]) => happens !== undefined);
const specOf = (secretId: string): HappeningSpec => HAPPENS.find(([id]) => id === secretId)![2].happens!;

/** What there is still only a sentence of. Each of these is to come off this list, and nothing is ever to go on to it. */
const ONLY_TOLD = [
  'ph_squirrel_hoard', 'ls_fox_brings_something', 'lm_pothole_sky', 'mc_the_thaw', 'sg_storm_that_misses', 'ab_the_ground_breathes',
  'ff_the_fog_takes_the_cairn', 'ff_the_dance_band', 'cs_bridge_signal', 'ch_the_carrier_delay', 'ch_the_lamp_lights',
];

const horizons = new Map<string, Skyline>();
function horizonOf(id: string, seed = SEEDS[0]!): Skyline {
  const known = horizons.get(`${id} ${seed}`);
  if (known) return known;
  const { world, landmarks } = camp(id, seed);
  const made = skylineFor(id, { basin: world.basin, landmarks: landmarks as never, seed: world.seed })!;
  horizons.set(`${id} ${seed}`, made);
  return made;
}
const strips = new Map<string, PaintedStrip>();
function stripOf(id: string): PaintedStrip {
  const made = strips.get(id) ?? paintStrip(horizonOf(id).country);
  strips.set(id, made);
  return made;
}
const secretOf = ({ happens, outFor }: FarLight): string | undefined => (happens ?? outFor)?.secret;
/** The light that a secret is about. */
function lightOf(secretId: string, seed = SEEDS[0]!): FarLight {
  const [, id] = HAPPENS.find(([one]) => one === secretId)!;
  return horizonOf(id, seed).lights.find((light) => secretOf(light) === secretId)!;
}
const top = (id: string) => (bearing: number): number => topOfLand(stripOf(id), bearing);
const FLAT = (): number => 0.02;
const bearingOf = ({ x, z }: { readonly x: number; readonly z: number }): number => Math.atan2(z, x);
const upTo = ({ x, up, z }: { readonly x: number; readonly up: number; readonly z: number }): number => Math.atan2(up - EYE, Math.hypot(x, z));
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

describe('what a campsite’s file says happens', () => {
  it('does, somewhere that there is to look', () => {
    for (const [secretId, id] of HAPPENS) expect(lightOf(secretId), `${id}: nothing draws ${secretId}`).toBeDefined();
  });

  it('is only what its file says', () => {
    for (const { id } of ENVIRONMENTS) {
      for (const light of horizonOf(id).lights) {
        const secret = secretOf(light);
        if (secret !== undefined) expect(HAPPENS.some(([one, at]) => one === secret && at === id), `${id}: ${light.id}`).toBe(true);
      }
    }
    for (const id of Object.keys(DOES_TO_THE_BEDS)) if (EVERY.some(([one]) => one === id)) expect(HAPPENS.some(([one]) => one === id), id).toBe(true);
  });

  it('is what is left to do, of everything there is to be told', () => {
    expect(WITNESSED.filter(([, , { happens }]) => !happens).map(([id]) => id).sort()).toEqual([...ONLY_TOLD].sort());
  });

  it('has words for somebody who cannot see it', () => {
    for (const [secretId, , { happens }] of HAPPENS) if (happens!.seenS !== undefined) expect(happens!.shows, secretId).toBeTruthy();
  });
});

describe.each(HAPPENS.filter(([secretId]) => lightOf(secretId).happens))('%s', (secretId) => {
  const spec = specOf(secretId);
  const at = (seconds: number, seed?: string): Passing | null => lightOf(secretId, seed).happens!.at(seconds, FLAT);

  it('is there for long enough to be told about, and is gone when it says', () => {
    const until = spec.toldAtS;
    let there = 0;
    for (let s = 0; s < until; s += 0.5) if ((at(s)?.much ?? 0) > 0.2) there += 0.5;
    expect(there).toBeGreaterThan(Math.min(spec.seenS ?? 0, until - 2));
    if (spec.forS === undefined) expect(at(5000)!.much).toBeGreaterThan(0.5);
    else expect(at(spec.forS)?.much ?? 0).toBeLessThan(0.05);
  });

  it.each(SEEDS)('goes from one place to the next, and is never just somewhere else (%s)', (seed) => {
    let was: Passing | null = null;
    for (let s = 0; s < (spec.forS ?? 60); s += 0.25) {
      const now = at(s, seed);
      if (was && now) {
        // Nobody out there is quicker than somebody on a bicycle.
        expect(Math.hypot(now.x - was.x, now.z - was.z) / 0.25, `${s}`).toBeLessThan(9);
        expect(Math.abs(now.much - was.much), `${s}`).toBeLessThan(0.25);
      }
      was = now;
    }
  });
});

describe('the lantern on the loop road', () => {
  it.each(SEEDS)('is carried along the ground there is, and does not stop (%s)', (seed) => {
    const { height } = horizonOf('pine_hollow', seed).country;
    const { happens } = lightOf('ph_lantern_on_the_road', seed);
    let was: number | null = null;
    for (let s = 0; s <= 100; s += 1) {
      const { x, up, z } = happens!.at(s, FLAT)!;
      expect(up - height(x, z)).toBeCloseTo(1.1, 5);
      const way = bearingOf({ x, z });
      // Always the same way round, and always on the move.
      if (was !== null) expect(turn(was, way)).toBeLessThan(-0.02);
      was = way;
    }
  });

  it('is quiet before there is anything to see, from the log', () => {
    // It comes from behind them, and goes out of sight in front of them.
    const [x, , z] = LAYOUT.logSeat;
    const ahead = Math.atan2(-z, -x);
    const off = (s: number): number => {
      const there = lightOf('ph_lantern_on_the_road').happens!.at(s, FLAT)!;
      return Math.abs(turn(ahead, Math.atan2(there.z - z, there.x - x)));
    };
    for (const s of [0, 10, 20, 30]) expect(off(s), `${s}`).toBeGreaterThan(0.9);
    for (const s of [75, 80, 85]) expect(off(s), `${s}`).toBeLessThan(0.72);
  });
});

describe('the light on the ridge', () => {
  it('is on the very top of it, and stands there for a while half way', () => {
    const { happens } = lightOf('mc_the_light_on_the_ridge');
    const ridge = top('meltwater_cirque');
    const ways: number[] = [];
    for (let s = 2; s < 214; s += 2) {
      const there = happens!.at(s, ridge)!;
      const way = bearingOf(there);
      ways.push(way);
      // Somebody's head, over the rock that they are on and not over the sky beside it.
      expect(upTo(there) - ridge(way), `${s}`).toBeGreaterThan(0);
      expect(upTo(there) - ridge(way), `${s}`).toBeLessThan(0.004);
    }
    const still = ways.filter((way, i) => i > 0 && Math.abs(turn(ways[i - 1]!, way)) < 1e-6).length * 2;
    expect(still).toBeGreaterThan(20);
    expect(still).toBeLessThan(30);
  });
});

describe('the light in the butte', () => {
  it.each(SEEDS)('is in the rock, a long way up it (%s)', (seed) => {
    const there = lightOf('lm_lit_window', seed);
    const strip = seed === SEEDS[0] ? stripOf('lantern_mesa') : paintStrip(horizonOf('lantern_mesa', seed).country);
    // Rock behind it, as far off as the butte is, and more than half way up that.
    expect(awayAt(strip, bearingOf(there), upTo(there))).toBeLessThan(1400);
    expect(awayAt(strip, bearingOf(there), upTo(there))).toBeGreaterThan(900);
    const rim = topOfLand(strip, bearingOf(there));
    expect(upTo(there)).toBeLessThan(rim);
    expect(upTo(there)).toBeGreaterThan(rim * 0.7);
  });
});

describe('the fire on the island', () => {
  it.each(SEEDS)('is at the foot of the three spruce, and burns down as a fire does (%s)', (seed) => {
    const { country, lights } = horizonOf('loonwater_narrows', seed);
    const fire = lights.find((light) => secretOf(light) === 'ln_the_island_light')!;
    // There are bushes round about them.
    const spruce = country.standing.filter(({ x, z, shape }) => shape === 'spruce' && Math.hypot(x - fire.x, z - fire.z) < 30);
    expect(spruce.length).toBe(3);
    const ways = spruce.map((one) => bearingOf(one));
    expect(bearingOf(fire)).toBeGreaterThan(Math.min(...ways));
    expect(bearingOf(fire)).toBeLessThan(Math.max(...ways));
    // On this side of them, and on the land.
    for (const one of spruce) expect(Math.hypot(fire.x, fire.z)).toBeLessThan(Math.hypot(one.x, one.z));
    expect(fire.up - country.height(fire.x, fire.z)).toBeCloseTo(0.7, 3);
    expect(country.height(fire.x, fire.z)).toBeGreaterThan(0);
    const at = (s: number): Passing => fire.happens!.at(s, FLAT)!;
    expect(at(0.5).much).toBeLessThan(0.1);
    expect(at(40).much).toBeGreaterThan(0.95);
    expect(at(100).much).toBeLessThan(0.45);
    expect(at(117).much).toBeGreaterThan(0.05);
    // Redder, too.
    const red = ({ colour }: Passing): number => ((colour! >> 16) & 255) / Math.max(1, (colour! >> 8) & 255);
    expect(red(at(115))).toBeGreaterThan(red(at(40)) * 1.4);
  });
});

describe('a light that goes out', () => {
  it('across the water: is gone at once, and is back before it says', () => {
    const { outFor } = lightOf('cb_the_far_light_goes_out');
    for (const s of [0, 1, 30, 100]) expect(outFor!.left(s)).toBe(0);
    expect(outFor!.left(specOf('cb_the_far_light_goes_out').forS! - 1)).toBe(1);
  });

  it('on the point: is dark for forty seconds, and then it is told', () => {
    const { outFor } = lightOf('ls_light_stutters');
    const { toldAtS, forS } = specOf('ls_light_stutters');
    for (const s of [1, 20, 39.5]) expect(outFor!.left(s)).toBe(0);
    for (const s of [41, toldAtS, forS!]) expect(outFor!.left(s)).toBe(1);
  });
});

describe('the other fire, on the flats', () => {
  it('goes by how ours is doing', () => {
    const light = lightOf('mf_your_own_light');
    expect(light.asOurs).toBe(true);
    // A fire's colour, a long way off, and there until morning.
    expect(Math.hypot(light.x, light.z)).toBeGreaterThan(2000);
    expect(specOf('mf_your_own_light').forS).toBeUndefined();
  });
});

describe('how high the land comes', () => {
  it('is where it is painted, and goes evenly from each column to the next', () => {
    const strip = stripOf('meltwater_cirque');
    for (const column of [0, 1, 400, 901, STRIP.width - 1]) {
      const here = bearingOfColumn(column);
      expect(topOfLand(strip, here)).toBeCloseTo(strip.skyline[column]!, 5);
      const next = strip.skyline[(column + 1) % STRIP.width]!;
      const half = topOfLand(strip, here + Math.PI / STRIP.width);
      expect(half).toBeCloseTo((strip.skyline[column]! + next) / 2, 4);
    }
    // Once round and it is the same place.
    expect(topOfLand(strip, 1 + Math.PI * 2)).toBeCloseTo(topOfLand(strip, 1), 5);
  });

  it('has the sky over it, which is further off than anything', () => {
    const strip = stripOf('meltwater_cirque');
    const { bearing } = camp('meltwater_cirque', SEEDS[0]!).world.basin!;
    const up = topOfLand(strip, bearing);
    expect(awayAt(strip, bearing, up + 0.03)).toBe(1e5);
    expect(awayAt(strip, bearing, up - 0.03)).toBeLessThan(3000);
    expect(awayAt(strip, bearing, up - 0.03)).toBeGreaterThan(200);
  });
});

describe('whether anybody has seen it', () => {
  const way = (bearing: number, up = 0): THREE.Vector3 => new THREE.Vector3(Math.cos(bearing) * Math.cos(up), Math.sin(up), Math.sin(bearing) * Math.cos(up));
  const eye = (facing: number, fov = 68): THREE.PerspectiveCamera => {
    const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 200);
    camera.position.set(1, 1.6, 2);
    camera.lookAt(new THREE.Vector3(1, 1.6, 2).add(way(facing)));
    camera.updateMatrixWorld();
    return camera;
  };
  const NOT_BEHIND = (): boolean => false;
  const sees = (camera: THREE.PerspectiveCamera, behind = NOT_BEHIND): readonly string[] => [...seenBy(camera, behind, [])];

  it('is whether it is in the picture, and not at the very edge of that', () => {
    isOverThere('a_light', way(0.4), false);
    expect(sees(eye(0.4))).toEqual(['a_light']);
    expect(sees(eye(0.4 + 0.7))).toEqual(['a_light']);
    // The edge of this picture is 50 degrees round from the middle of it.
    expect(sees(eye(0.4 + 0.86))).toEqual([]);
    expect(sees(eye(0.4 + Math.PI))).toEqual([]);
    expect(sees(eye(0.4 - 1.4))).toEqual([]);
    isNowhere('a_light');
    expect(sees(eye(0.4))).toEqual([]);
  });

  it('is not, when there is a trunk in front of it, or none of it to see', () => {
    isOverThere('a_light', way(0), false);
    expect(sees(eye(0), () => true)).toEqual([]);
    isOverThere('a_light', way(0), true);
    expect(sees(eye(0))).toEqual([]);
    isNowhere('a_light');
  });

  it('is only whether they looked straight at it, for one as faint as that, or had the binoculars up', () => {
    isOverThere('a_light', way(0), false, 0.24);
    expect(sees(eye(0.2))).toEqual(['a_light']);
    expect(sees(eye(0.3))).toEqual([]);
    expect(sees(eye(0.3, 22))).toEqual(['a_light']);
    expect(sees(eye(0.5, 22))).toEqual([]);
    isNowhere('a_light');
  });

  it('knows a trunk that is in the way from one that is beside it, or behind them', () => {
    const at = { x: 1, z: 2 };
    expect(isBehindATrunk([{ x: 11, z: 2.1, radius: 0.3 }], at, way(0))).toBe(true);
    expect(isBehindATrunk([{ x: 11, z: 2.5, radius: 0.3 }], at, way(0))).toBe(false);
    expect(isBehindATrunk([{ x: -9, z: 2, radius: 0.3 }], at, way(0))).toBe(false);
    // However high up it is that they are looking.
    expect(isBehindATrunk([{ x: 11, z: 2.25, radius: 0.3 }], at, way(0, 0.9))).toBe(true);
  });

  it('is on it, for a torch that points that way', () => {
    isOverThere('a_light', way(1, 0.45), false);
    expect(litBy({ yaw: 1, pitch: 0.45 }, [])).toEqual(['a_light']);
    expect(litBy({ yaw: 1.1, pitch: 0.4 }, [])).toEqual(['a_light']);
    expect(litBy({ yaw: 1, pitch: 0 }, [])).toEqual([]);
    expect(litBy({ yaw: 1.5, pitch: 0.45 }, [])).toEqual([]);
    isNowhere('a_light');
  });

  it('has a way to turn for it, for somebody who has their back to it', () => {
    const player = createPlayer({ x: 1, y: 0, z: 2 }, 0);
    isOverThere('a_light', way(Math.PI), false);
    expect(turnFor('a_light', player)).toBe('behind you');
    expect(isWorthTurningFor('a_light', player)).toBe(true);
    isOverThere('a_light', way(Math.PI / 2), false);
    expect(turnFor('a_light', player)).toBe('to your right');
    // It is in front of them.
    isOverThere('a_light', way(0.1), false);
    expect(isWorthTurningFor('a_light', player)).toBe(false);
    // Nobody is sent to look at fog.
    isOverThere('a_light', way(Math.PI), true);
    expect(turnFor('a_light', player)).toBeNull();
    expect(isWorthTurningFor('a_light', player)).toBe(false);
    isNowhere('a_light');
    expect(isWorthTurningFor('a_light', player)).toBe(false);
  });
});

it('a campsite says how each of them goes in the order that it goes in', () => {
  for (const [secretId, , { happens }] of HAPPENS) {
    const { forS = Infinity, toldAtS, staysAtS = 0, seenS = 0 } = happens!;
    expect(toldAtS, secretId).toBeLessThanOrEqual(forS);
    expect(staysAtS, secretId).toBeLessThan(toldAtS);
    // There is time to have seen that much of it.
    expect(seenS, secretId).toBeLessThanOrEqual(toldAtS);
  }
  expect(getEnvironment('pine_hollow')).toBeDefined();
});
