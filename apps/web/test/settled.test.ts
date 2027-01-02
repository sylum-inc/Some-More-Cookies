/**
 * What each campsite's machine stands on, and what the place has done to it.
 *
 * It was one cabinet, set down twelve times on the bare ground, and everything
 * that is told of it was somewhere else: no moss, no puddle, no fuse.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, requireEnvironment } from '@somemore/content';
import { createMachine, hashString } from '@somemore/sim';
import { drawnTerrainHeight, terrainGridFor } from '../src/render/geometry.js';
import { BODY, HANDLE_AT } from '../src/render/machineShell.js';
import { FOOT, FUSE, PUDDLE, SERVICE, SETTLED_SHEET, TALLY_MOST, heapedAgainst, landsOn, puddleOf, runsMarked, settle } from '../src/render/settled.js';
import { LAYOUT, hashSeed, machineToWorld } from '../src/scene/layout.js';
import { madeBy, type PassportEntry } from '../src/state/store.js';
import { SEEDS, camp } from './camp.js';

const CAMPS = ENVIRONMENTS.map(({ id }) => id);
const of = (id: string, strokes = 0, serial = `${id}-unit`) => {
  const { stands, shows } = requireEnvironment(id).machine;
  return settle(stands, shows ?? [], serial, strokes);
};
const boxOf = (geometry: THREE.BufferGeometry | null): THREE.Box3 => {
  geometry!.computeBoundingBox();
  return geometry!.boundingBox!;
};
/** How light the sheet is there, 0..1, and the colour of it. */
const inkAt = (paint: Uint8Array, x: number, y: number): readonly [number, number, number] => {
  const i = (Math.floor(y) * SETTLED_SHEET + Math.floor(x)) * 4;
  return [paint[i]! / 255, paint[i + 1]! / 255, paint[i + 2]! / 255];
};
const light = ([r, g, b]: readonly [number, number, number]): number => r * 0.3 + g * 0.59 + b * 0.11;

type Seen = { readonly y: number; readonly ink: readonly [number, number, number] };

/** Every face of it that looks up at somebody straight above this place, in the machine's own frame, the top one first. */
function lookingUp({ geometry, paint }: ReturnType<typeof settle>, x: number, z: number): Seen[] {
  if (!geometry) return [];
  const [at, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
  const index = geometry.getIndex();
  const corner = (i: number): number => (index ? index.getX(i) : i);
  const faces: Seen[] = [];
  for (let i = 0; i < (index?.count ?? at.count); i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
    const [ax, az, bx, bz, cx, cz] = [at.getX(a), at.getZ(a), at.getX(b), at.getZ(b), at.getX(c), at.getZ(c)];
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    // The other way round it is the under side of something, and nobody sees that.
    if (area > -1e-9) continue;
    const v = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
    const w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
    if (v < 0 || w < 0 || v + w > 1) continue;
    const mixed = (get: (k: number) => number): number => get(a) + (get(b) - get(a)) * v + (get(c) - get(a)) * w;
    const y = mixed((k) => at.getY(k));
    const [s, t] = [mixed((k) => uv.getX(k)) * SETTLED_SHEET, mixed((k) => uv.getY(k)) * SETTLED_SHEET];
    faces.push({ y, ink: inkAt(paint, s, t) });
  }
  return faces.sort((a, b) => b.y - a.y);
}
const fromAbove = (made: ReturnType<typeof settle>, x: number, z: number): Seen | null => lookingUp(made, x, z)[0] ?? null;

describe('what it stands on', () => {
  it('is something else at every campsite', () => {
    const sheets = CAMPS.map((id) => {
      const { stands } = requireEnvironment(id).machine;
      const { paint, geometry } = of(id, 0, 'the same unit');
      return `${geometry?.getAttribute('position').count ?? 0}/${heapedAgainst(stands, 1)?.at.length ?? 0}/${hashString(String(paint))}`;
    });
    expect(new Set(sheets).size).toBe(CAMPS.length);
  });

  it('has room on the sheet for all of it, whoever’s machine it is', () => {
    // `layOut` throws when there is none, and then there is no page.
    for (const id of CAMPS) for (const serial of ['a', 'b', 'c']) expect(() => of(id, TALLY_MOST + 5, serial)).not.toThrow();
  });

  it.each(CAMPS)('goes down into the ground all round, and is seen over it, at %s', (id) => {
    const { stands } = requireEnvironment(id).machine;
    for (const seed of SEEDS) {
      const { world } = camp(id, seed);
      const grid = terrainGridFor(world.seed, 46, world.basin);
      const heap = heapedAgainst(stands, hashSeed(seed));
      const built = of(id, 0, seed).geometry;
      const lowest = Math.min(...(heap?.at.map(([, y]) => y) ?? [0]), built ? boxOf(built).min.y : 0);
      const highest = Math.max(...(heap?.at.map(([, y]) => y) ?? [0]), built ? boxOf(built).max.y : 0);
      for (const [x, z] of [[-0.6, 0.45], [0.6, 0.45], [0.6, -0.45], [-0.6, -0.45], [0, 0.5]] as const) {
        const [wx, , wz] = machineToWorld([x, 0, z]);
        const ground = drawnTerrainHeight(wx, wz, grid);
        expect(lowest).toBeLessThan(ground - 0.01);
        expect(highest).toBeGreaterThan(ground + 0.015);
      }
    }
  });

  it.each(CAMPS)('leaves the log and whoever comes to work it alone at %s', (id) => {
    const { stands, shows } = requireEnvironment(id).machine;
    const { geometry } = of(id, 20);
    const corners = [
      ...(heapedAgainst(stands, 7)?.at ?? []),
      ...(geometry ? Array.from({ length: geometry.getAttribute('position').count }, (_, i) => [geometry.getAttribute('position').getX(i), geometry.getAttribute('position').getY(i), geometry.getAttribute('position').getZ(i)] as const) : []),
    ];
    // The log lies past the corner of it that is nearest to the fire, and is a hand and a half across.
    const [lx, , lz] = LAYOUT.logSeat;
    for (const at of corners) {
      // Nothing of it is further out in front than somebody stands.
      expect(at[2]).toBeLessThan(0.86);
      const [x, , z] = machineToWorld([...at]);
      const along = Math.max(-1.25, Math.min(1.25, (x - lx) * 0.517 + (z - lz) * 0.856));
      expect(Math.hypot(x - lx - along * 0.517, z - lz - along * 0.856)).toBeGreaterThan(0.24);
      if (!shows?.includes('tally')) expect(Math.abs(at[0])).toBeLessThan(0.95);
    }
  });

  /*
   * A board was painted on top, and made with a top of its own half a
   * millimetre under that. The corners of everything are snapped to a grid, so
   * now it was the one that was seen and now the other, in big dark triangles.
   */
  it.each(CAMPS)('has one top to it and not two at %s', (id) => {
    const made = of(id);
    let [seen, twice] = [0, 0];
    for (let x = -0.84; x <= 0.84; x += 0.021) {
      for (let z = -0.68; z <= 0.68; z += 0.019) {
        const [first, second] = lookingUp(made, x, z);
        if (!first) continue;
        seen++;
        if (second && first.y - second.y < 0.003) twice++;
      }
    }
    // Where one thing comes up through another they are the same height somewhere.
    expect(twice).toBeLessThanOrEqual(seen * 0.06);
  });

  it('is dark between one board and the next, and what falls lands on them', () => {
    const made = of('cicada_bottoms');
    const down = Array.from({ length: 140 }, (_, i) => fromAbove(made, 0.52, -0.55 + i * 0.008)).filter((here) => here !== null);
    const gaps = down.filter(({ y }) => y < landsOn('deck') - 0.015);
    expect(gaps.length).toBeGreaterThan(5);
    for (const { ink } of gaps) expect(light(ink)).toBeLessThan(0.06);
    expect(landsOn('deck')).toBeGreaterThan(Math.max(...down.map(({ y }) => y)));
    expect(landsOn('sand')).toBeLessThan(0.02);
  });

  it('is darker by night, and what is white by day the most', () => {
    const dark = (id: string): number => of(id).dark;
    for (const id of CAMPS) expect([dark(id) > 0.2, dark(id) < 0.9], id).toEqual([true, true]);
    expect(dark('mirror_flats')).toBe(Math.max(...CAMPS.map(dark)));
    expect(dark('copperline_halt')).toBe(Math.min(...CAMPS.map(dark)));
  });
});

describe('what has blown up against it', () => {
  it('is the ground, and goes up it on every side and out to nothing', () => {
    for (const stands of ['sand', 'dust', 'grass', 'crust', 'moss'] as const) {
      const { at, light: lit } = heapedAgainst(stands, 3)!;
      expect(at.length % 3).toBe(0);
      expect(lit.length).toBe(at.length);
      for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const near = at.filter(([x, , z]) => (sx !== 0 ? Math.abs(x - sx * FOOT.x) < 0.012 : Math.abs(z - sz * FOOT.z) < 0.012));
        expect(Math.max(...near.map(([, y]) => y))).toBeGreaterThan(0.008);
      }
      // Seen from above, all of it.
      for (let i = 0; i < at.length; i += 3) {
        const [a, b, c] = [at[i]!, at[i + 1]!, at[i + 2]!].map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        expect(b.clone().sub(a).cross(c.clone().sub(a)).y).toBeGreaterThan(0);
      }
    }
  });

  it('is heaped behind it and not in front, where it would be walked away', () => {
    for (const stands of ['sand', 'dust'] as const) {
      const { at } = heapedAgainst(stands, 11)!;
      const high = (side: number): number => Math.max(...at.filter(([x, , z]) => Math.abs(x) < FOOT.x * 0.7 && Math.abs(z - side * FOOT.z) < 0.01).map(([, y]) => y));
      expect(high(-1)).toBeGreaterThan(2 * high(1));
    }
  });
});

describe('what is told of it', () => {
  it('is a stain in the exact shape of the machine, at Cicada Bottoms, and a puddle under one foot', () => {
    const made = of('cicada_bottoms');
    // A hand's breadth out from it on each side it is dark, and past that it is not.
    for (const [sx, sz] of [[0, 1], [1, 0], [-1, 0]] as const) {
      const at = (past: number): number => {
        const places = [-0.2, -0.08, 0.07, 0.19].map((along) => fromAbove(made, sx ? sx * (FOOT.x + past) : along, sz ? sz * (FOOT.z + past) : along + 0.05));
        return places.reduce((sum, here) => sum + light(here!.ink), 0) / places.length;
      };
      expect(at(0.045)).toBeLessThan(at(0.1) * 0.72);
    }
    // "Under the left rear foot", on the boards, and there is some of it to be seen.
    const water = puddleOf('unit');
    const { min, max } = boxOf(water);
    expect([min.x + PUDDLE.x < -FOOT.x - 0.08, max.x + PUDDLE.x > -FOOT.x]).toEqual([true, true]);
    expect(max.z + PUDDLE.z).toBeLessThan(0.1);
    expect(PUDDLE.y).toBeGreaterThan(fromAbove(made, PUDDLE.x - 0.05, PUDDLE.z)!.y);
    // Nothing at all at the edge of it.
    const bed = water.getAttribute('aBed');
    expect(Math.min(...Array.from({ length: bed.count }, (_, i) => bed.getX(i)))).toBeLessThan(0.005);
    expect(bed.getX(0)).toBeGreaterThan(0.02);
  });

  it('is moss on the north side of it at Cedar Switchback, and nowhere else', () => {
    const { geometry } = of('cedar_switchback');
    const at = geometry!.getAttribute('position');
    const north = machineToWorld([1, 0, 0])[2] - machineToWorld([0, 0, 0])[2];
    expect(north).toBeLessThan(-0.8);
    const high = Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i)] as const).filter(([, y]) => y > 0.12);
    expect(high.length).toBeGreaterThan(12);
    for (const [x] of high) expect(x).toBeGreaterThan(BODY.width / 2);
    // It is scraped off, so it is never more than half way up.
    expect(Math.max(...high.map(([, y]) => y))).toBeLessThan(0.5);
  });

  it('is a spare fuse wired to the handle at Copperline Halt, with room left for a hand', () => {
    const { hung } = of('copperline_halt');
    const { min, max } = boxOf(hung);
    const [x, y, z] = HANDLE_AT;
    expect([min.x < x, max.x > x]).toEqual([true, true]);
    // In front of the handle and round behind it, and nowhere near the door.
    expect(max.z).toBeGreaterThan(z + 0.03);
    expect(min.z).toBeLessThan(z);
    expect(min.z).toBeGreaterThan(0.05);
    expect(y + 0.105 - (FUSE.at[1] + FUSE.long / 2)).toBeGreaterThan(0.1);
    expect(FUSE.at[1] - FUSE.long / 2).toBeGreaterThan(y - 0.105);
    for (const id of CAMPS) expect(Boolean(of(id).hung), id).toBe(id === 'copperline_halt');
  });

  it('is a tally inside the panel at Sweetgrass Coulee, with a stroke for every one', () => {
    /** How much ink there is on the inside of the door of it. */
    const inked = (strokes: number): number => {
      const { paint } = of('sweetgrass_coulee', strokes, 'one');
      let dark = 0;
      for (let y = 0; y < SETTLED_SHEET; y++) for (let x = 0; x < SETTLED_SHEET; x++) if (String(inkAt(paint, x, y).map((v) => Math.round(v * 255))) === '46,42,46') dark++;
      return dark;
    };
    const counts = [0, 1, 4, 5, 9, 20, TALLY_MOST].map(inked);
    expect(counts[0]).toBe(0);
    for (let i = 1; i < counts.length; i++) expect(counts[i]!).toBeGreaterThan(counts[i - 1]! + 8);
    // There is no more room than that, and it does not go over the edge.
    expect(inked(TALLY_MOST + 30)).toBe(counts[counts.length - 1]);
    // It is on the side that the fire lights, and it stands open.
    const { max } = boxOf(of('sweetgrass_coulee', 3).geometry);
    expect(max.x).toBeGreaterThan(BODY.width / 2 + (SERVICE.front - SERVICE.back) * 0.9);
  });

  it('is a top that has gone chalky at Lantern Mesa, and dusty at Sweetgrass Coulee', () => {
    const lid = (id: string): number => {
      const made = of(id);
      const places = [[-0.3, -0.05], [-0.1, 0.1], [0.12, -0.1], [0.3, 0.05], [0.2, 0.15]] as const;
      const seen = places.map(([x, z]) => fromAbove(made, x, z)).filter((here) => here !== null && here.y > 1);
      return seen.length === places.length ? seen.reduce((sum, here) => sum + light(here!.ink), 0) / seen.length : 0;
    };
    expect(lid('lantern_mesa')).toBeGreaterThan(0.72);
    expect(lid('sweetgrass_coulee')).toBeGreaterThan(0.4);
    expect(lid('sweetgrass_coulee')).toBeLessThan(0.66);
    for (const id of CAMPS.filter((one) => one !== 'lantern_mesa' && one !== 'sweetgrass_coulee')) expect(lid(id), id).toBe(0);
  });

  it('is four bolts in the granite at Loonwater Narrows, and lichen that has come as far as the plate', () => {
    const made = of('loonwater_narrows');
    const plate = fromAbove(made, FOOT.x + 0.02, 0.12)!;
    const past = fromAbove(made, FOOT.x + 0.12, 0.12);
    expect(past === null || light(past.ink) > light(plate.ink)).toBe(true);
  });

  it('is four slates at Foxglove Fells, and daylight between them', () => {
    const made = of('foxglove_fells');
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const) expect(fromAbove(made, x * (FOOT.x + 0.02), z * (FOOT.z + 0.02))!.y).toBeGreaterThan(0.01);
    expect(fromAbove(made, 0, FOOT.z + 0.05)).toBeNull();
  });
});

describe('whose it is', () => {
  const { identity } = createMachine('campsite', 'sweetgrass_coulee', requireEnvironment('sweetgrass_coulee').machine);

  it('is the same every time somebody comes back to it', () => {
    const [before, after] = [of('sweetgrass_coulee', 9, identity.serial), of('sweetgrass_coulee', 9, identity.serial)];
    expect(after.paint).toEqual(before.paint);
    expect(after.geometry!.getAttribute('position').array).toEqual(before.geometry!.getAttribute('position').array);
  });

  it('has their own on the tally the next time, and nobody else’s', () => {
    const out = (serial: string) => ({ sandwich: { machine: { serial } } }) as unknown as PassportEntry;
    expect(madeBy(identity.serial, [])).toBe(0);
    expect(madeBy(identity.serial, [out(identity.serial), out('another'), out(identity.serial)])).toBe(2);
    // There are some on it already, and room for an autumn of evenings.
    for (const runs of [180, 181, 4_000, 20_999]) {
      expect(runsMarked(runs)).toBeGreaterThan(10);
      expect(TALLY_MOST - runsMarked(runs)).toBeGreaterThan(15);
    }
    const marked = runsMarked(identity.lifetimeRuns);
    expect(of('sweetgrass_coulee', marked + 2, identity.serial).paint).not.toEqual(of('sweetgrass_coulee', marked, identity.serial).paint);
  });
});
