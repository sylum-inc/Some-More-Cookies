/** The fireflies, the midges and the brine flies, as they are drawn: each against its campsite's own note. */

import { describe, expect, it } from 'vitest';
import { Rng, WATER_Y, dryBy, stepRitual, terrainHeight, type Swarm, type Vec3 } from '@somemore/sim';
import { VENTS_STOP_S } from '../src/render/measures.js';
import { Cloud, midgesScattered, type Lookout } from '../src/scene/clouds.js';
import { countryOf } from '../src/scene/country.js';
import { SEEDS, camp, undergrowth } from './camp.js';

const swarmAt = (id: string, seed: string, most = 600): { cloud: Cloud; swarm: Swarm; country: ReturnType<typeof countryOf> } => {
  const rest = camp(id, seed);
  const country = countryOf(rest, rest.landmarks, undergrowth(id, seed));
  rest.ritual.wildlife.country = country;
  stepRitual(rest.ritual, 1 / 60);
  const swarm: Swarm = { ...rest.ritual.wildlife.swarms[0]!, out: 1, hushed: 0 };
  return { cloud: new Cloud(swarm, country, most, new Rng(5)), swarm, country };
};
const look = (eye: Vec3, over: Partial<Lookout> = {}): Lookout => ({ eye, seconds: 3, dt: 1, dark: 1, ripple: 0, daylight: 0, lightAt: () => 0, still: false, flicker: 1, scattered: 0, ...over });
const drawn = ({ points }: Cloud): { x: number; y: number; z: number; much: number }[] => {
  const { position, color } = points.geometry.attributes as Record<string, { getX(i: number): number; getY(i: number): number; getZ(i: number): number; getW(i: number): number }>;
  return Array.from({ length: points.geometry.drawRange.count }, (_, i) => ({ x: position!.getX(i), y: position!.getY(i), z: position!.getZ(i), much: color!.getW(i) }));
};

describe.each(SEEDS)('the fireflies at Cicada Bottoms (%s)', (seed) => {
  const { cloud, swarm, country } = swarmAt('cicada_bottoms', seed);
  const { world } = country;
  /** Everything lit over the length of a beat. */
  const over = (eye: Vec3, more: Partial<Lookout> = {}) =>
    Array.from({ length: 24 }, (_, i) => {
      swarm.beat = 30 + i / 24;
      cloud.follow(look(eye, more));
      return drawn(cloud);
    }).flat();
  const eye = { x: 1, y: 1.6, z: 1 };
  const real = (p: Vec3): boolean => p.y > Math.max(WATER_Y, terrainHeight(p.x, p.z, world.seed, world.amplitude, world.basin)) + 0.05;

  it('are at knee height, or over whatever is growing there', () => {
    const lit = over(eye).filter(real);
    expect(lit.length).toBeGreaterThan(20);
    const up = lit.map((p) => p.y - Math.max(WATER_Y, terrainHeight(p.x, p.z, world.seed, world.amplitude, world.basin)) - country.cover!(p.x, p.z) * 0.85).sort((a, b) => a - b);
    expect(up[Math.floor(up.length / 2)]).toBeGreaterThan(0.2);
    expect(up[Math.floor(up.length / 2)]).toBeLessThan(0.9);
    for (const { x, z } of lit) expect(Math.hypot(x, z)).toBeGreaterThan(3.2);
  });

  it('are in the black water as well, lying on top of it', () => {
    // From the edge, looking out.
    const { bearing, distanceM } = world.basin!;
    const edge = { x: Math.cos(bearing) * (distanceM - 1), y: 1.6, z: Math.sin(bearing) * (distanceM - 1) };
    const inIt = over(edge).filter(({ x, y, z }) => dryBy(world, x, z) < 0 && y < WATER_Y + 0.05);
    expect(inIt.length).toBeGreaterThan(5);
    for (const { y, much } of inIt) {
      expect(y).toBeGreaterThan(WATER_Y);
      expect(much).toBeLessThan(0.9);
    }
  });

  it('are nothing to see by day, or with a light on', () => {
    expect(over(eye, { dark: 0 })).toHaveLength(0);
    swarm.hushed = 1;
    expect(over(eye)).toHaveLength(0);
    swarm.hushed = 0;
  });
});

it('puts no more than ninety of them in the picture on a small machine', () => {
  const { cloud, swarm } = swarmAt('cicada_bottoms', 'hollow', 90);
  const seen = new Set<number>();
  for (let i = 0; i < 60; i++) {
    swarm.beat = 30 + i / 20;
    cloud.follow(look({ x: 0, y: 400, z: 0 }));
    seen.add(cloud.points.geometry.drawRange.count);
  }
  expect(Math.max(...seen)).toBeLessThanOrEqual(180);
  expect(cloud.points.geometry.getAttribute('position').count).toBe(180);
});

describe.each(SEEDS)('the midges at Ashfall Barrens (%s)', (seed) => {
  const { cloud, swarm } = swarmAt('ashfall_barrens', seed);

  it('are a column over each of the vents', () => {
    expect(swarm.about.length).toBeGreaterThanOrEqual(3);
    cloud.follow(look({ x: 0, y: 1.6, z: 0 }));
    const all = drawn(cloud);
    for (const lot of swarm.about) {
      const mine = all.filter(({ x, z }) => Math.hypot(x - lot.x, z - lot.z) < 1);
      expect(mine.length).toBeGreaterThan(100);
      const [low, high] = [Math.min(...mine.map(({ y }) => y)), Math.max(...mine.map(({ y }) => y))];
      expect(high - low).toBeGreaterThan(1.2);
    }
    expect(all.every(({ x, z }) => swarm.about.some((lot) => Math.hypot(x - lot.x, z - lot.z) < 1))).toBe(true);
  });

  it('scatter when nothing comes out of the ground any more, and find their way back over it', () => {
    const near = (scattered: number): number => {
      cloud.follow(look({ x: 0, y: 1.6, z: 0 }, { scattered }));
      const all = drawn(cloud);
      return all.filter(({ x, z }) => swarm.about.some((lot) => Math.hypot(x - lot.x, z - lot.z) < 1)).length / all.length;
    };
    expect(near(0)).toBe(1);
    expect(near(0.5)).toBeLessThan(0.7);
    expect(near(1)).toBeLessThan(0.3);
    // It is warm over the hole for a moment yet, and they are not told that it has come back.
    expect([null, 0, 1.5].map(midgesScattered)).toEqual([0, 0, 0]);
    expect([10, 50, VENTS_STOP_S].map(midgesScattered)).toEqual([1, 1, 1]);
    expect(midgesScattered(VENTS_STOP_S + 10)).toBeGreaterThan(0.1);
    expect(midgesScattered(VENTS_STOP_S + 20)).toBe(0);
  });

  it('are dark against a bright sky and pale against the night', () => {
    const tone = (daylight: number): number => {
      cloud.follow(look({ x: 0, y: 1.6, z: 0 }, { daylight }));
      return (cloud.points.geometry.getAttribute('color').array as Float32Array)[0]!;
    };
    expect(tone(0.5)).toBeLessThan(0.05);
    expect(tone(0)).toBeGreaterThan(tone(0.5) * 2);
  });
});

describe.each(SEEDS)('the flies at Mirror Flats (%s)', (seed) => {
  const { cloud, country } = swarmAt('mirror_flats', seed);
  const { bearing, distanceM } = country.world.basin!;
  const out = (far: number, along = 0): Vec3 => ({ x: Math.cos(bearing) * far - Math.sin(bearing) * along, y: 1.6, z: Math.sin(bearing) * far + Math.cos(bearing) * along });
  const settle = (eye: Vec3): ReturnType<typeof drawn> => {
    for (let i = 0; i < 30; i++) cloud.follow(look(eye, { dt: 0.5, still: true }));
    return drawn(cloud);
  };

  it('are a carpet along the edge of the water, wherever along it you are', () => {
    for (const along of [0, 6]) {
      const eye = out(distanceM - 3, along);
      const all = settle(eye);
      expect(all.length).toBeGreaterThan(250);
      for (const { x, z } of all) {
        const past = -dryBy(country.world, x, z);
        expect(past).toBeGreaterThan(-1.5);
        expect(past).toBeLessThan(3.6);
      }
      // Within half a metre of where the ground goes under.
      const wet = all.filter(({ x, z }) => Math.abs(terrainHeight(x, z, country.world.seed, country.world.amplitude, country.world.basin) - WATER_Y) < 0.12);
      expect(wet.length / all.length).toBeGreaterThan(0.8);
    }
  });

  it('open round your feet and close behind you', () => {
    const far = settle(out(distanceM - 4));
    const middle = far.reduce((sum, { x, z }) => ({ x: sum.x + x / far.length, z: sum.z + z / far.length }), { x: 0, z: 0 });
    const feet = { x: middle.x, y: 1.6, z: middle.z };
    const near = (all: typeof far): number => all.filter(({ x, z }) => Math.hypot(x - feet.x, z - feet.z) < 0.85).length;
    expect(near(far)).toBeGreaterThan(10);
    expect(near(settle(feet))).toBe(0);
    expect(near(settle(out(distanceM - 4)))).toBeGreaterThan(10);
  });
});
