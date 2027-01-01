/**
 * The line at Copperline Halt, out as far as it goes.
 *
 * Eight hundred metres of it, laid over ground that was drawn for looking at
 * from a fire: that nothing comes up through it, that there is no hole in it,
 * that what is walked on is what is seen, and that a rail is as long to
 * somebody balanced on it as it is to look at.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import { LOCOMOTION, RAIL_M, footing, jointsBefore, offLine, onLine, terrainHeight } from '@somemore/sim';
import { shadowsSeenFrom } from '../src/render/firelight.js';
import { SPECIES_SPEC } from '../src/render/floraSpecies.js';
import { createTerrainGeometry, drawnTerrainHeight, terrainGridFor, type TerrainGrid } from '../src/render/geometry.js';
import { CELLS, LANDMARK_SHEET } from '../src/render/landmarkSheet.js';
import { BALLAST, CHAIR_M, GANTRY_M, LINE_M, PLATFORM, TRACK_ASIDE_M, overBed } from '../src/render/line.js';
import { OUTSKIRTS } from '../src/render/outskirts.js';
import { lensFor } from '../src/scene/framing.js';
import { groundBeside, layGroundBeside, railLines, topBeside } from '../src/scene/Line.js';
import { CHAIR, GLASSES, HALT, LINE, bedAt, cutUnder, dugOut, dustAt, inGrid, levelOf, onTheBallast, outAlong, railTop } from '../src/scene/line.js';
import { outOf, standLandmarks, type StandingLandmark } from '../src/scene/landmarks.js';
import { growAlong, plantUndergrowth, type Planting } from '../src/scene/undergrowth.js';
import { isPlantedAsWood } from '../src/scene/wood.js';
import { SEEDS, camp, growUndergrowth } from './camp.js';

/** As `Campsite.tsx` lays it: over the ground as it is drawn, with some of that dug out, for a campsite drawn as far as this. */
function laid(seed: string, extent = 34) {
  const { world, wood, landmarks } = camp(HALT, seed);
  const grid = dugOut(terrainGridFor(world.seed, extent, world.basin));
  const level = levelOf(grid);
  const ground = (x: number, z: number): number => drawnTerrainHeight(x, z, grid);
  const trees = wood!.trees.map(({ species, x, y, z, scale, tone }) => ({ x, y, z, tone, tallM: SPECIES_SPEC[species].nominalM * scale, crownM: SPECIES_SPEC[species].crownM * scale }));
  const standing = standLandmarks({ environmentId: HALT, seed: world.seed, radius: world.radius, basin: world.basin, ground, level, trees, landmarks, leftHere: [] });
  const piece = (id: string): StandingLandmark => standing.find((one) => one.id === id)!;
  return { world, grid, level, ground, trees, standing, piece, strips: layGroundBeside(grid, undefined) };
}

/** How high the top of something is at a place in the world, or nothing where there is none of it. */
function topOf(geometry: THREE.BufferGeometry, into: (x: number, y: number, z: number) => readonly [number, number, number] = (x, y, z) => [x, y, z]): (x: number, z: number) => number | null {
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corner = (i: number): readonly [number, number, number] => {
    const k = index ? index.getX(i) : i;
    return into(at.getX(k), at.getY(k), at.getZ(k));
  };
  const SIDE = 4;
  const cells = new Map<string, (readonly [number, number, number])[][]>();
  const wide: (readonly [number, number, number])[][] = [];
  for (let i = 0; i < (index?.count ?? at.count); i += 3) {
    const three = [corner(i), corner(i + 1), corner(i + 2)];
    const [xs, zs] = [three.map((p) => p[0]), three.map((p) => p[2])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((v) => Math.floor(v / SIDE)) as [number, number, number, number];
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 60) {
      wide.push(three);
      continue;
    }
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) cells.set(`${cx},${cz}`, [...(cells.get(`${cx},${cz}`) ?? []), three]);
  }
  return (x, z) => {
    let top: number | null = null;
    for (const [a, b, c] of [...(cells.get(`${Math.floor(x / SIDE)},${Math.floor(z / SIDE)}`) ?? []), ...wide] as (readonly (readonly [number, number, number])[])[]) {
      const area = (b![0] - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (b![2] - a![2]);
      if (Math.abs(area) < 1e-9) continue;
      const v = ((x - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (z - a![2])) / area;
      const w = ((b![0] - a![0]) * (z - a![2]) - (x - a![0]) * (b![2] - a![2])) / area;
      if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
      const y = a![1] + (b![1] - a![1]) * v + (c![1] - a![1]) * w;
      if (top === null || y > top) top = y;
    }
    return top;
  };
}
const topOfPiece = (one: StandingLandmark): ((x: number, z: number) => number | null) =>
  topOf(one.made.finish(), (x, y, z) => {
    const [wx, wz] = outOf(one, [x, z]);
    return [wx, y + one.y, wz];
  });

const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.floor((to - from) / by + 1e-6) + 1 }, (_, i) => from + i * by);
/** The worst of a great many, and where it was. */
function worst<T>(all: Iterable<T>, of: (one: T) => number): { by: number; at: T | null } {
  let found: { by: number; at: T | null } = { by: -Infinity, at: null };
  for (const one of all) {
    const by = of(one);
    if (by > found.by) found = { by, at: one };
  }
  return found;
}
function* across(alongs: readonly number[], asides: readonly number[]): Generator<{ along: number; aside: number; x: number; z: number }> {
  for (const along of alongs) for (const aside of asides) yield { along, aside, ...offLine(LINE, along, aside) };
}

/** How far along the platform there is a step up on to it. */
const STEP_UP_AT_M = 6.9;

describe.each(SEEDS)('the line, on the visit called %s', (seed) => {
  // As it is drawn for most people, and for anybody who has asked for more of it.
  it.each([34, 42])('has none of the ground coming up through it, and none of it is in the air, drawn as far as %d m', (extent) => {
    const { world, grid, level } = laid(seed, extent);
    const { size, segments, amplitude, basin } = grid;
    const drawn = topOf(cutUnder(createTerrainGeometry(size, segments, grid.seed, amplitude, basin, [], grid.dug), level));
    const EDGE_M = BALLAST.footM - 0.05;
    const alongs = steps(-52, 44, 0.7);
    for (const { along, aside, x, z } of across(alongs, [-1.45, -1, -0.5, 0, 0.5, 1, 1.45])) expect(drawn(x, z), `${along.toFixed(1)}, ${aside}`).toBeNull();
    // Just outside the edge of that, on either side but for where the platform is on top of it.
    const { from, to, near } = PLATFORM;
    const outside = [...across(alongs, [-EDGE_M - 0.02, EDGE_M + 0.02])].filter(({ aside, along, x, z }) => inGrid({ ...grid, size: size - 0.2 }, x, z) && (aside < 0 || along < from - 0.5 || along > to + 0.5));
    expect(outside.length).toBeGreaterThan(200);
    const over = worst(outside, ({ along, aside, x, z }) => drawn(x, z)! - (bedAt(level, along) + overBed(aside)));
    expect(over.by, `${JSON.stringify(over.at)}: over it`).toBeLessThan(0.03);
    // It was not dug out from under the platform. That stands in the same ground as ever, and somebody can still step up on it from there.
    const byIt = steps(from + 1, to - 1, 0.5).filter((along) => Math.abs(along - STEP_UP_AT_M) > 0.8);
    const beside = worst(across(byIt, [near - TRACK_ASIDE_M + 0.35]), ({ x, z }) => Math.abs(footing(world, x, z) - level(x, z)));
    expect(beside.by, JSON.stringify(beside.at)).toBeLessThan(1e-9);
    const dip = worst(across(byIt, [near - TRACK_ASIDE_M + 0.05]), ({ x, z }) => level(x, z) - drawn(x, z)!);
    expect(dip.by, `${JSON.stringify(dip.at)}: a ditch`).toBeLessThan(0.1);
  });

  it('is cut out along two straight edges, with nothing else about it changed', () => {
    const { grid } = laid(seed);
    const whole = createTerrainGeometry(grid.size, grid.segments, grid.seed, grid.amplitude, grid.basin, OUTSKIRTS, grid.dug);
    const cut = cutUnder(whole, () => 100);
    expect(Object.keys(cut.attributes).sort()).toEqual(Object.keys(whole.attributes).sort());
    const [before, after] = [topOf(whole), topOf(cut)];
    const moved = worst(across(steps(-90, 90, 2.3), [-30, -9, -3, -1.6, 1.6, 3, 9, 30]), ({ x, z }) => {
      const [was, is] = [before(x, z), after(x, z)];
      return was === null && is === null ? 0 : was === null || is === null ? Infinity : Math.abs(was - is);
    });
    expect(moved.by, JSON.stringify(moved.at)).toBeLessThan(1e-4);
    // Every one of them still the right way up.
    const [at, index] = [cut.getAttribute('position'), cut.getIndex()!];
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      for (const [k, one] of [a, b, c].entries()) one.fromBufferAttribute(at, index.getX(i + k));
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(-1e-6);
    }
  });

  it('comes down to the ground on both sides, wherever that is', () => {
    const { world, level, piece } = laid(seed);
    const line = piece('the-line');
    const at = line.made.finish().getAttribute('position');
    const uv = line.made.finish().getAttribute('uv');
    let hung = 0;
    let feet = 0;
    for (let i = 0; i < at.count; i++) {
      if (!isIn(CELLS.ballast, uv.getX(i), uv.getY(i))) continue;
      const [x, z] = outOf(line, [at.getX(i), at.getZ(i)]);
      const { along, aside } = onLine(LINE, x, z);
      if (Math.abs(aside) < BALLAST.footM - 0.01 || Math.hypot(x, z) > world.radius + 12) continue;
      feet += 1;
      hung = Math.max(hung, line.y + at.getY(i) - Math.min(level(x, z), bedAt(level, along) - 0.1));
    }
    expect(feet).toBeGreaterThan(100);
    expect(hung).toBeLessThan(0.05);
  });

  it('has ground of its own out there, that comes up from under the campsite’s and goes on over the country’s', () => {
    const { grid, level, strips } = laid(seed);
    const { size, segments, amplitude, basin } = grid;
    const country = topOf(cutUnder(createTerrainGeometry(size, segments, grid.seed, amplitude, basin, OUTSKIRTS, grid.dug), level));
    const asides = [-22, -14, -7, -3, -1.6, 1.6, 3, 7, 14, 22];
    for (const [way, strip] of [[1, topOf(strips[0]!)], [-1, topOf(strips[1]!)]] as const) {
      const out = (from: number, to: number, by: number): number[] => steps(from, to, by).map((along) => along * way);
      // Within a stride of the edge of the one, they cross.
      const wellIn = [...across(out(38, 60, 1.3), asides)].filter(({ x, z }) => inGrid({ ...grid, size: size - 7 }, x, z));
      const under = worst(wellIn, ({ x, z }) => (strip(x, z) ?? -1) - country(x, z)!);
      expect(under.by, `${JSON.stringify(under.at)}, going ${way}: over the campsite`).toBeLessThan(0);
      const over = worst(across(out(84, LINE_M + 20, 3.7), asides), ({ x, z }) => (country(x, z) ?? -1) - (strip(x, z) ?? -Infinity));
      expect(over.by, `${JSON.stringify(over.at)}, going ${way}: under the country`).toBeLessThan(0);
      // And where the one gives way to the other, neither of them is over the edge of the ballast.
      const laps = worst(across(out(46, 110, 0.9), [-1.62, 1.62]), ({ along, x, z }) => Math.max(country(x, z) ?? -9, inGrid(grid, x, z) ? -9 : strip(x, z)!) - bedAt(level, along) - BALLAST.lowM);
      expect(laps.by, `${JSON.stringify(laps.at)}, going ${way}: over the ballast`).toBeLessThan(0.12);
    }
  });

  it('is under their feet where it is to be seen, all the way out and all the way back', () => {
    const { world, piece } = laid(seed);
    const pieces = ['the-line', 'the-line-out', 'the-line-back'].map((id) => topOfPiece(piece(id)));
    // Between the sleepers, clear of the rails, and not where the platform is over it.
    const places = [...across(steps(-398.3, 398.3, 2.9), [-1.25, -0.4, 0.4, 1.25])].filter(({ along, aside }) => aside < 1 || along < PLATFORM.from || along > PLATFORM.to);
    const off = worst(places, ({ x, z }) => {
      const tops = pieces.map((top) => top(x, z)).filter((top) => top !== null);
      return tops.length === 0 ? Infinity : Math.abs(Math.max(...tops) - footing(world, x, z));
    });
    // A sleeper is five centimetres high, and a foot goes on the ballast between two of them.
    expect(off.by, JSON.stringify(off.at)).toBeLessThan(0.075);
  });

  it('is all there past the last of the rails, and comes down to the ground when it does', () => {
    const { level, piece } = laid(seed);
    for (const [id, way, past] of [['the-line-out', 1, 3], ['the-line-back', -1, 40]] as const) {
      const top = topOfPiece(piece(id));
      const bed = bedAt(level, way * LINE_M) + BALLAST.topM;
      const gone = worst(across(steps(LINE_M - 2, LINE_M + past, 0.31).map((along) => along * way), [-0.8, -0.3, 0.3, 0.8]), ({ x, z }) => {
        const y = top(x, z);
        return y === null ? Infinity : bed - y;
      });
      expect(gone.by, `${id} at ${JSON.stringify(gone.at)}`).toBeLessThan(0.01);
      // And from there it goes down into what is beside it, with nothing left to look in under.
      const [last] = [way * (LINE_M + (way > 0 ? 5.4 : 43.9))];
      const { x, z } = offLine(LINE, last, 0);
      expect(top(x, z)!).toBeLessThan(groundBeside(level, last, 0) + 0.05);
    }
  });

  it('has a kitchen chair stood on it, and not in it', () => {
    const { level, piece } = laid(seed);
    const back = piece('the-line-back');
    const at = back.made.finish().getAttribute('position');
    const uv = back.made.finish().getAttribute('uv');
    let [low, high, many] = [Infinity, -Infinity, 0];
    for (let i = 0; i < at.count; i++) {
      const [x, z] = outOf(back, [at.getX(i), at.getZ(i)]);
      if (Math.hypot(x - CHAIR.x, z - CHAIR.z) > 0.5 || !isIn(CELLS.white, uv.getX(i), uv.getY(i))) continue;
      many += 1;
      low = Math.min(low, back.y + at.getY(i));
      high = Math.max(high, back.y + at.getY(i));
    }
    const top = bedAt(level, -LINE_M) + BALLAST.topM;
    expect(many).toBeGreaterThan(100);
    expect(low - top).toBeLessThan(0);
    expect(low - top).toBeGreaterThan(-0.06);
    expect(high - top).toBeGreaterThan(0.85);
    expect(high - top).toBeLessThan(1.1);
  });

  it('clanks underfoot where one rail stops and the next begins', () => {
    const { piece } = laid(seed);
    const gaps: Record<'left' | 'right', number[]> = { left: [], right: [] };
    for (const id of ['the-line', 'the-line-out', 'the-line-back']) {
      const one = piece(id);
      const geometry = one.made.finish();
      const [at, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
      for (let i = 0; i < at.count; i += 3) {
        if (!isIn(CELLS.black, uv.getX(i), uv.getY(i))) continue;
        const [x, z] = [0, 1, 2].map((k) => outOf(one, [at.getX(i + k), at.getZ(i + k)])).reduce(([sx, sz], [px, pz]) => [sx + px / 3, sz + pz / 3], [0, 0] as readonly [number, number]);
        const { along, aside } = onLine(LINE, x, z);
        expect(Math.abs(Math.abs(aside) - LINE.gaugeM / 2)).toBeLessThan(0.05);
        gaps[aside < 0 ? 'left' : 'right'].push(along);
      }
    }
    for (const [name, on] of [['left', -1], ['right', 1]] as const) {
      const places = [...new Set(gaps[name].map((along) => Math.round(along / (RAIL_M / 2))))].sort((a, b) => a - b);
      // One to a rail, and never the two of them side by side.
      expect(places.length, name).toBe(on < 0 ? 2 * Math.floor(LINE_M / RAIL_M + 0.5) : 2 * Math.floor(LINE_M / RAIL_M) + 1);
      for (const place of places) {
        expect(Math.abs(place % 2), name).toBe(on < 0 ? 1 : 0);
        const along = place * (RAIL_M / 2);
        expect(jointsBefore(on, along + 0.05) - jointsBefore(on, along - 0.05), `${name}, ${along.toFixed(1)} m along`).toBe(1);
      }
    }
  });

  it('shines along the tops of the rails and nowhere else', () => {
    const { level } = laid(seed);
    const at = railLines(level).getAttribute('position');
    const off = worst(steps(0, at.count - 1, 1), (i) => {
      const { along, aside } = onLine(LINE, at.getX(i), at.getZ(i));
      return Math.max(Math.abs(Math.abs(aside) - LINE.gaugeM / 2), Math.abs(at.getY(i) - railTop(level, along)), Math.abs(along) - LINE_M);
    });
    expect(off.by).toBeLessThan(0.01);
  });
});

/** Whether a place on the landmarks' sheet is in that part of it. */
function isIn({ x, y, w, h }: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }, u: number, v: number): boolean {
  const [px, py] = [u * LANDMARK_SHEET, v * LANDMARK_SHEET];
  const row = LANDMARK_SHEET - py;
  // By a hair more than it is: the corners are kept as halves of the numbers they were worked out in.
  const within = (at: number, from: number, long: number): boolean => at > from - 1e-3 && at < from + long + 1e-3;
  return within(px, x, w) && (within(py, y, h) || within(row, y, h));
}

describe('what grows along it', () => {
  const across_ = (p: { readonly x: number; readonly z: number }): { along: number; aside: number } => onLine(LINE, p.x, p.z);
  const brush = (plantings: readonly Planting[], kind: string) => plantings.filter((one) => one.kind === kind).flatMap(({ plants }) => plants);

  it.each(SEEDS)('is weeds, and nothing with a stem to it (%s)', (seed) => {
    const plantings = growUndergrowth(HALT, seed);
    for (const { kind, plants } of plantings) {
      if (kind === 'track_weed') continue;
      const nearest = Math.min(...plants.map((p) => Math.abs(across_(p).aside)));
      if (kind === 'rabbitbrush') expect(nearest, kind).toBeGreaterThan(BALLAST.footM);
    }
    expect(brush(plantings, 'rabbitbrush').length).toBeGreaterThan(60);
  });

  it.each(SEEDS)('goes on for as far as the line does, on top of what is there (%s)', (seed) => {
    const { grid } = laid(seed);
    const kits = getEnvironment(HALT)!
      .scene.vegetation.filter((kit) => !isPlantedAsWood(kit.kitId))
      .map((kit) => ({ kitId: kit.kitId, density: kit.density, minHeight: kit.heightRange.min, maxHeight: kit.heightRange.max }));
    const own = growUndergrowth(HALT, seed);
    const all = growAlong(own, { seed: grid.seed, kits, farM: LINE.halfM, height: (along, aside) => topBeside(grid, along, aside) });
    // In what there was already, because each of those is two things to draw.
    expect(all.map(({ kitId }) => kitId)).toEqual(own.map(({ kitId }) => kitId));
    for (const kind of ['track_weed', 'rabbitbrush']) {
      const [before, after] = [brush(own, kind), brush(all, kind)];
      expect(after.slice(0, before.length), kind).toEqual(before);
      const further = after.slice(before.length).map((p) => ({ ...p, ...across_(p) }));
      // As much of it in the last hundred metres as in the first, whichever way they go.
      const counts = ([[60, 160], [280, 380], [-160, -60], [-380, -280]] as const).map(([a, b]) => further.filter(({ along }) => along > a && along < b).length);
      expect(Math.min(...counts), `${kind}: ${counts.join(', ')}`).toBeGreaterThan(Math.max(...counts) * 0.6);
      expect(Math.min(...counts), kind).toBeGreaterThan(100);
      const buried = worst(further, ({ along, aside, y }) => Math.abs(y - topBeside(grid, along, aside)));
      expect(buried.by, kind).toBeLessThan(0.03);
      if (kind === 'rabbitbrush') expect(Math.min(...further.map(({ aside }) => Math.abs(aside)))).toBeGreaterThan(BALLAST.footM);
    }
  });

  it('is asked of nowhere else: every other campsite is planted as it was', () => {
    const { world, keepOut, landmarks } = camp('pine_hollow', 'hollow');
    const plant = (line?: boolean) =>
      plantUndergrowth({
        seed: world.seed,
        radius: world.radius,
        kits: [{ kitId: 'bracken_understorey', density: 0.4, minHeight: 0.4, maxHeight: 1.1 }],
        ground: (x, z) => terrainHeight(x, z, world.seed, world.amplitude, world.basin),
        keepOut,
        landmarks,
        ...(line === undefined ? {} : { line }),
      });
    expect(plant(false)).toEqual(plant());
  });
});

describe('the shadows round the fire', () => {
  it('are kept up for everybody who can see them, and for nobody else', () => {
    for (const way of [0, 1, 2, 3]) expect(shadowsSeenFrom({ x: 34 * Math.cos(way), z: 34 * Math.sin(way) })).toBe(true);
    for (const along of [-LINE_M, -60, 60, LINE_M]) expect(shadowsSeenFrom(offLine(LINE, along, 0)), `${along} m along`).toBe(false);
  });
});

describe('being out there', () => {
  it('is told about the gantry from where all of it can be looked up at, and about the chair from where that can be seen', () => {
    const [back, out] = LINE.thereM!;
    // As far back as a head goes, and to the top of the picture from there.
    const upTo = LOCOMOTION.maxPitch + (lensFor('at-fire', 426 / 240, false) * Math.PI) / 360;
    const eye = railTop(levelOf(terrainGridFor(camp(HALT, 'hollow').world.seed, 34, undefined)), LINE_M - out) + LOCOMOTION.eyeHeight;
    for (const { up } of GLASSES) {
      const short = GANTRY_M - (LINE_M - out);
      expect(Math.atan2(up + 1 - eye, short)).toBeLessThan(upTo - 0.15);
      // And it is over them, not in front of them.
      expect(Math.atan2(up - eye, short)).toBeGreaterThan(0.9);
    }
    expect(CHAIR_M - (LINE_M - back)).toBeLessThan(12);
  });

  it('is gravel underfoot on the line, and nowhere else', () => {
    const at = (along: number, aside: number): boolean => {
      const { x, z } = offLine(LINE, along, aside);
      return onTheBallast(x, z);
    };
    for (const along of [-399, -60, 0, 34, 399]) {
      expect(at(along, 0), String(along)).toBe(true);
      expect(at(along, BALLAST.footM - 0.05), String(along)).toBe(true);
      expect(at(along, BALLAST.footM + 0.05), String(along)).toBe(false);
    }
    expect(at(LINE_M + 3, 0)).toBe(false);
    expect(onTheBallast(0, 0)).toBe(false);
  });

  it('is clear by the fire, and at either end, and thick between', () => {
    // "The far end is out past the fog and worth reaching."
    expect(outAlong(0, 0)).toBeLessThan(9);
    for (const clear of [0, 34, 70, 350, GANTRY_M, CHAIR_M]) expect(dustAt(clear), String(clear)).toBe(0);
    for (const thick of [150, 200, 250]) expect(dustAt(thick), String(thick)).toBe(1);
    for (const way of [1, -1]) {
      const { x, z } = offLine(LINE, way * 200, 0.5);
      expect(outAlong(x, z)).toBeCloseTo(200, 3);
    }
    // And only along it: somebody over by the trees has walked no way out of here at all.
    const { x, z } = offLine(LINE, 26, 22);
    expect(outAlong(x, z)).toBe(0);
  });

  it.each(SEEDS)('has the campsite to look back at, as small as that, with every tree that is in it (%s)', (seed) => {
    const { trees, piece } = laid(seed);
    const grove = piece('the-grove');
    expect(grove.far!.past).toBeGreaterThan(150);
    const at = grove.made.finish().getAttribute('position');
    const seen = Array.from({ length: at.count }, (_, i) => outOf(grove, [at.getX(i), at.getZ(i)]));
    for (const { x, z } of trees) {
      // Flat to the line: as far along it as the tree is, and as far off to the side.
      const tree = onLine(LINE, x, z);
      expect(seen.some(([sx, sz]) => {
        const leaf = onLine(LINE, sx, sz);
        return Math.abs(leaf.along - tree.along) < 0.05 && Math.abs(leaf.aside - tree.aside) < 4;
      })).toBe(true);
    }
  });
});
