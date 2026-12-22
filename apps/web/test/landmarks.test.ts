/**
 * Every named thing at every campsite, on three different visits: that it is
 * there, that it is where its entry in the catalogue says, and that it is not
 * standing in anything else or in anybody's way.
 */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import { bankDistance, type PlacedLandmark } from '@somemore/sim';
import { TRAIL_BEARING as trail } from '../src/scene/wood.js';
import { EVERY_CAMP, camp } from './camp.js';

const known = (id: string) => getEnvironment(id)!.scene.landmarks.filter(({ kind }) => kind !== 'sky');
/** How far along a bearing from the fire, and how far to the right of it. */
const along = ({ x, z }: { x: number; z: number }, bearing: number): [out: number, aside: number] => [
  x * Math.cos(bearing) + z * Math.sin(bearing),
  z * Math.cos(bearing) - x * Math.sin(bearing),
];

describe.each(EVERY_CAMP)('what is named at %s, seed "%s"', (id, seed) => {
  const { landmarks, world } = camp(id, seed);
  const { basin } = world;
  const find = (name: string): PlacedLandmark => landmarks.find((one) => one.id === name)!;

  it('is all there, and says where it stands', () => {
    expect(landmarks.map((one) => one.id)).toEqual(known(id).map((one) => one.id));
    for (const one of known(id)) expect(one.stands, `${one.id} says nothing about where it is`).toBeDefined();
  });

  it('is where it says, if it says exactly', () => {
    for (const { id: name, stands } of known(id)) {
      const one = find(name);
      if (stands!.from === 'trail') {
        const [out, aside] = along(one, trail);
        expect(out, `${name}, out along the way in`).toBeCloseTo(stands!.outM, 1);
        // The next clear place to that side, or the same place on the other.
        expect(Math.abs(aside), `${name}, off the way in`).toBeLessThan(Math.abs(stands!.asideM ?? 0) + 2.5);
      }
      if (stands!.from === 'shore') {
        expect(bankDistance(basin!, one.x, one.z), `${name}, back from the water`).toBeCloseTo(stands!.outM, 1);
        // Its back is to the water.
        expect(Math.cos(one.rotation - basin!.bearing), `${name} faces the water`).toBeLessThan(-0.99);
      }
      if (stands!.from === 'beside') {
        const other = find(stands!.beside!);
        expect(Math.hypot(one.x - other.x, one.z - other.z), name).toBeCloseTo(Math.hypot(stands!.outM, stands!.asideM ?? 0), 3);
      }
    }
  });

  it('has ground of its own', () => {
    const own = landmarks.filter((one) => known(id).find((k) => k.id === one.id)!.stands!.from !== 'beside');
    for (const [i, a] of own.entries()) {
      for (const b of own.slice(i + 1)) {
        expect(Math.hypot(a.room.x - b.room.x, a.room.z - b.room.z), `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(a.room.radius + b.room.radius - 1e-6);
      }
    }
  });

  it('is dry underfoot at its front', () => {
    for (const one of landmarks) if (basin) expect(bankDistance(basin, one.x, one.z), `${one.id} is looked at from the water`).toBeGreaterThan(0.3);
  });

  it('leaves the way in and the way down to the water open', () => {
    for (const { id: name, stands } of known(id)) {
      if (['trail', 'shore', 'machine', 'beside'].includes(stands!.from)) continue;
      const { room } = find(name);
      for (const bearing of [trail, ...(basin ? [basin.bearing] : [])]) {
        const [out, aside] = along(room, bearing);
        if (out > 0) expect(Math.abs(aside), `${name}, ${out.toFixed(1)} m along`).toBeGreaterThanOrEqual(room.radius + 0.99);
      }
    }
  });
});
