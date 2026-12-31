/**
 * What is on the horizon, and whether it is the horizon the file describes.
 *
 * Every campsite's file says what is out past the trees and for a long time
 * nothing was: the ground stopped at seventy metres and the sky began. These
 * paint each campsite's strip and ask what somebody at the fire would see in
 * it. `skyline[column]` is the top of the land, in radians above the level.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { onLine } from '@somemore/sim';
import { GANTRY_M } from '../src/render/line.js';
import { SKYLINE_DISTANCE, STRIP, columnOfBearing, paintStrip, type PaintedStrip } from '../src/render/skyline.js';
import { skylineFor, type Skyline } from '../src/scene/skylines.js';
import { DOME, HALO_DISTANCE } from '../src/scene/NightSky.js';
import { LINE } from '../src/scene/line.js';
import { TRACK } from '../src/scene/undergrowth.js';
import { camp } from './camp.js';

const seen = new Map<string, { skyline: Skyline; strip: PaintedStrip }>();
function look(id: string): { skyline: Skyline; strip: PaintedStrip } {
  const known = seen.get(id);
  if (known) return known;
  const { world, landmarks } = camp(id, 'hollow');
  const skyline = skylineFor(id, { basin: world.basin, landmarks: landmarks as never, seed: world.seed })!;
  const made = { skyline, strip: paintStrip(skyline.country) };
  seen.set(id, made);
  return made;
}

/** The highest the land gets this way, give or take, in degrees. */
function highest(id: string, bearing: number, spread: number): number {
  const { skyline } = look(id).strip;
  let top = -90;
  for (let off = -spread; off <= spread; off += 0.004) top = Math.max(top, (skyline[columnOfBearing(bearing + off)]! * 180) / Math.PI);
  return top;
}
const towards = (id: string, landmark: string): number => {
  const spot = camp(id, 'hollow').landmarks.find((l) => l.id === landmark)!;
  return Math.atan2(spot.z, spot.x);
};
const shoreOf = (id: string): number => camp(id, 'hollow').world.basin!.bearing;

describe('every campsite is somewhere', () => {
  it.each(ENVIRONMENTS.map((e) => e.id))('%s has land round it, and all of it is in the picture', (id) => {
    const { strip } = look(id);
    let land = 0;
    let sawn = 0;
    for (let column = 0; column < STRIP.width; column++) {
      if (strip.skyline[column]! > STRIP.low) land += 1;
      if (strip.what[((STRIP.height - 1) * STRIP.width + column) * 4 + 3]) sawn += 1;
    }
    expect(land / STRIP.width).toBeGreaterThan(0.35);
    // Something taller than the strip ends in a flat line across the sky.
    expect(sawn, 'columns that run off the top').toBe(0);
  });

  it('stands in front of the stars and behind everything else', () => {
    expect(SKYLINE_DISTANCE).toBeLessThan(HALO_DISTANCE);
    expect(HALO_DISTANCE).toBeLessThan(DOME);
    expect(DOME).toBeLessThan(200);
  });
});

describe('it is the one that was written down', () => {
  it('Lantern Mesa: the butte is where you look for it, and nothing else is that high', () => {
    const butte = towards('lantern_mesa', 'the_butte');
    const tall = highest('lantern_mesa', butte, 0.05);
    expect(tall).toBeGreaterThan(4);
    for (const off of [0.8, 1.6, 2.4, 3.1, -0.8, -1.6, -2.4]) expect(highest('lantern_mesa', butte + off, 0.1)).toBeLessThan(tall * 0.75);
    // Flat-topped: it is as high to either side of the middle as in it.
    expect(highest('lantern_mesa', butte - 0.06, 0.004)).toBeGreaterThan(tall * 0.8);
    expect(highest('lantern_mesa', butte + 0.06, 0.004)).toBeGreaterThan(tall * 0.8);
  });

  it('Sweetgrass Coulee: the windmill is on the skyline, with its wheel on top of it', () => {
    const mill = towards('sweetgrass_coulee', 'windmill');
    const { skyline } = look('sweetgrass_coulee');
    expect(Math.atan2(skyline.wheel!.z, skyline.wheel!.x)).toBeCloseTo(mill, 1);
    // Against the sky, that is, and not against the trees. It was behind them.
    const tower = highest('sweetgrass_coulee', mill, 0.012);
    for (const off of [-0.09, -0.06, 0.06, 0.09]) expect(tower).toBeGreaterThan(highest('sweetgrass_coulee', mill + off, 0.012) + 2);
  });

  it('Loonwater Narrows: an island, with water either side of it', () => {
    const lake = shoreOf('loonwater_narrows');
    const island = highest('loonwater_narrows', lake + 0.2, 0.16);
    const farShore = highest('loonwater_narrows', lake - 0.3, 0.1);
    expect(island).toBeGreaterThan(farShore + 1.2);
    expect(farShore).toBeGreaterThan(0);
  });

  it('Longlight Shore: the sea goes all the way out', () => {
    const sea = shoreOf('longlight_shore');
    // Open water, but for a point with a light on it.
    let open = 0;
    for (let off = -0.9; off <= 0.9; off += 0.05) if (highest('longlight_shore', sea + off, 0.01) <= 0.3) open += 1;
    expect(open).toBeGreaterThan(22);
    expect(look('longlight_shore').skyline.lights.some((light) => light.turnsEvery === 9)).toBe(true);
  });

  it('Meltwater Cirque: a wall across the tarn, and a lip behind you', () => {
    const tarn = shoreOf('meltwater_cirque');
    for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) expect(highest('meltwater_cirque', tarn + off, 0.05)).toBeGreaterThan(18);
    expect(highest('meltwater_cirque', tarn + Math.PI, 0.2)).toBeLessThan(12);
  });

  it('Copperline Halt: the gantry is over the track, with its two glasses, and is not in the painting', () => {
    // Somebody can walk to it. Painted, it would keep its distance.
    expect(highest('copperline_halt', TRACK.bearing, 0.05)).toBeLessThan(highest('copperline_halt', TRACK.bearing + 0.4, 0.05) + 0.4);
    const glasses = look('copperline_halt').skyline.lights.filter(({ id }) => id.startsWith('signal-'));
    expect(glasses.map(({ id, near }) => [id, near])).toEqual([['signal-green', true], ['signal-red', true]]);
    // One to either side of the rails, a long way down them, and over anybody's head.
    const [left, right] = glasses.map(({ x, z }) => onLine(LINE, x, z));
    expect(left!.aside).toBeLessThan(-LINE.gaugeM);
    expect(right!.aside).toBeGreaterThan(LINE.gaugeM);
    for (const one of [left!, right!]) expect(one.along).toBeCloseTo(GANTRY_M, 3);
    for (const { up } of glasses) expect(up).toBeGreaterThan(15);
  });

  it('Mirror Flats: a low blue line and nothing else for forty kilometres', () => {
    let most = 0;
    for (let bearing = 0; bearing < Math.PI * 2; bearing += 0.05) most = Math.max(most, highest('mirror_flats', bearing, 0.02));
    expect(most).toBeLessThan(4);
    expect(most).toBeGreaterThan(0.4);
  });
});
