/**
 * What is lying about at a campsite: in the dry, off the path, and solid.
 */
import { describe, expect, it } from 'vitest';
import { bankDistance, createPlayer, createRitual, LOCOMOTION, offered, SIM_DT, stepPlayer, vec3, WATER_Y } from '@somemore/sim';
import { getEnvironment } from '@somemore/content';
import { buildCampground } from '../src/scene/campground.js';
import { A_STEP_M, TRUNK } from '../src/scene/fallen.js';
import { STONE_RADIUS_M } from '../src/scene/stones.js';
import { TRAIL_BEARING } from '../src/scene/wood.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { EVERY_CAMP, camp, groundOf } from './camp.js';

const ends = ({ x, z, rotationY, scale }: { x: number; z: number; rotationY: number; scale: number }) =>
  [-1, -0.5, 0, 0.5, 1].map((k) => {
    const out = (k * TRUNK.lengthM * scale) / 2;
    return { x: x + Math.cos(rotationY) * out, z: z - Math.sin(rotationY) * out };
  });

describe.each(EVERY_CAMP)('%s / %s', (id, seed) => {
  const { world, ritual, fuel, stones, fallen } = camp(id, seed);
  const dry = ({ x, z }: { x: number; z: number }): number => (world.basin ? bankDistance(world.basin, x, z) : Infinity);

  it('has nothing you are sent to on the bed of the lake', () => {
    for (const landmark of ritual.landmarks) {
      // One that is at the water is on the edge of it.
      expect(dry(landmark), landmark.id).toBeGreaterThan(landmark.kind === 'water' ? 0 : 0.7);
    }
    // Nor is any wood, but for what is said to be in the water, and that floats.
    for (const place of fuel) {
      const { called } = ritual.gathering.patches.find((patch) => patch.id === place.id)!;
      if (called !== 'cypress') expect(dry(place) > 1 || groundOf(id, seed)(place.x, place.z) > WATER_Y, place.id).toBe(true);
    }
    expect(dry(world.interactables.find(({ id: name }) => name === 'trailhead')!)).toBeGreaterThan(1);
  });

  it('offers each named thing to whoever walks up to it, whatever else is lying about', () => {
    const { ritual, world, landmarks } = camp(id, seed);
    // From in front of it, and coming to it from the fire: the back of a sign.
    const instead = landmarks
      .flatMap((landmark) =>
        [landmark.rotation + Math.PI, Math.atan2(landmark.z, landmark.x)].map((bearing) => {
          const player = createPlayer(vec3(landmark.x - Math.cos(bearing) * 1.1, 0, landmark.z - Math.sin(bearing) * 1.1), bearing);
          return [landmark.id, offered(ritual, player, world)?.id];
        }),
      )
      .filter(([wanted, got]) => wanted !== got);
    expect(instead).toEqual([]);
  });

  it('draws the water where the simulation has it', () => {
    expect(world.basin?.bearing).toBe(ritual.water?.shore.bearing);
    expect(world.basin?.distanceM).toBe(ritual.water?.shore.distanceM);
  });

  it('has its trunks in the dry, and none of them across the way in', () => {
    for (const trunk of fallen) {
      for (const at of ends(trunk)) {
        expect(dry(at)).toBeGreaterThan(0);
        const along = at.x * Math.cos(TRAIL_BEARING) + at.z * Math.sin(TRAIL_BEARING);
        const aside = Math.abs(at.z * Math.cos(TRAIL_BEARING) - at.x * Math.sin(TRAIL_BEARING));
        expect(along < 0 || aside > 0.7).toBe(true);
      }
    }
  });

  it('is solid where it is too big to step over', () => {
    const ground = groundOf(id, seed);
    const big = [
      ...stones
        .filter(({ x, y, z, scale }) => y + STONE_RADIUS_M * 0.7 * scale - ground(x, z) > A_STEP_M)
        .map(({ x, z, scale }) => ({ x, z, wide: STONE_RADIUS_M * scale })),
      ...fallen
        .filter(({ scale }) => TRUNK.radiusM * 2 * scale - 0.06 > A_STEP_M)
        .flatMap((trunk) => ends(trunk).slice(1, 4).map((at) => ({ ...at, wide: TRUNK.radiusM * trunk.scale }))),
    ];
    for (const { x, z, wide } of big) {
      const nearest = world.obstacles.reduce((least, o) => Math.min(least, Math.hypot(o.x - x, o.z - z) - o.radius), Infinity);
      expect(nearest, `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(-wide * 0.25);
    }
  });
});

it('has woods with trunks down in them, and somebody walking into one goes round it', () => {
  const walks = EVERY_CAMP.flatMap(([id, seed]) => {
    const { world, fallen } = camp(id, seed);
    return fallen
      .filter(({ scale }) => TRUNK.radiusM * 2 * scale - 0.06 > A_STEP_M)
      .slice(0, 2)
      .map((trunk) => ({ world, trunk }));
  });
  expect(walks.length).toBeGreaterThan(12);
  for (const { world, trunk } of walks) {
    // Squarely at the middle of it from two metres off, for four seconds.
    const [nx, nz] = [Math.sin(trunk.rotationY), Math.cos(trunk.rotationY)];
    const player = createPlayer(vec3(trunk.x + nx * 2, 0, trunk.z + nz * 2), Math.atan2(-nz, -nx));
    let nearest = Infinity;
    for (let t = 0; t < 4; t += SIM_DT) {
      stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
      const [dx, dz] = [player.position.x - trunk.x, player.position.z - trunk.z];
      const along = Math.abs(dx * Math.cos(trunk.rotationY) - dz * Math.sin(trunk.rotationY));
      if (along < (TRUNK.lengthM * trunk.scale) / 2 - 0.1) nearest = Math.min(nearest, Math.abs(dx * nx + dz * nz));
    }
    expect(nearest).toBeGreaterThan(TRUNK.radiusM * trunk.scale * 0.8 + LOCOMOTION.bodyRadius * 0.6);
  }
});

/*
 * At a shared fire the seed is a number, and the client keeps it written down
 * as a string. The two hash apart, and the water was worked out from each.
 */
it('puts the stones and the rod by the water at a shared fire', () => {
  const environment = getEnvironment('loonwater_narrows')!;
  const ritual = createRitual({
    campsiteSeed: 81234567,
    environmentId: environment.id,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  const { world } = buildCampground(environment.id, '81234567', ritual);
  const rod = world.interactables.find(({ id }) => id === 'rod')!;
  const { bearing, distanceM } = ritual.water!.shore;
  expect(Math.hypot(rod.x - Math.cos(bearing) * distanceM, rod.z - Math.sin(bearing) * distanceM)).toBeLessThan(1.5);
});
