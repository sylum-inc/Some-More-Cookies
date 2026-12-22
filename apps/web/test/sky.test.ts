/**
 * Which way round the sky is.
 *
 * For as long as this game has had a real sky it was drawn as a mirror image.
 * The sun crossed it from right to left, Orion's red shoulder was on the wrong
 * side, and every test passed, because each of them asked the drawing whether it
 * agreed with itself. So these ask it about the world instead: where the sun
 * comes up, and what somebody who knows Orion would see.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CONSTELLATIONS, horizonPositionOf, moonState, sunState } from '@somemore/sim';
import { SKY, SKY_GLSL, hangMoon, skyDirection } from '../src/render/sky.js';
import { facingForSkyAzimuth, skyAzimuth } from '../src/scene/skyAim.js';
import { STAR_SLOTS, skyBasis } from '../src/scene/NightSky.js';

const NEW_ENGLAND = [44, -73] as const;
const DEG = Math.PI / 180;

/** Where a direction lands for an eye looking level that way: right and up. */
function seenFrom(facing: number, direction: THREE.Vector3): { right: number; up: number; ahead: number } {
  // The player's own axes: facing 0 looks along +X, and right of that is +Z.
  const ahead = direction.x * Math.cos(facing) + direction.z * Math.sin(facing);
  const right = -direction.x * Math.sin(facing) + direction.z * Math.cos(facing);
  return { right, up: direction.y, ahead };
}

const EAST = 0;
const SOUTH = Math.PI / 2;
const WEST = Math.PI;
const NORTH = -Math.PI / 2;

describe('the compass', () => {
  it('brings the sun up in the east and puts it down in the west', () => {
    // The equinox, when it does exactly that, by the clock in New England.
    const at = (utcHour: number): THREE.Vector3 => {
      const sun = sunState(new Date(Date.UTC(2026, 8, 22) + utcHour * 3600e3), ...NEW_ENGLAND);
      return new THREE.Vector3(...skyDirection(sun.azimuth, sun.altitude));
    };
    const [rising, noon, setting] = [at(11.2), at(16.8), at(22.4)];
    expect(rising.x, 'it did not come up in the east').toBeGreaterThan(0.9);
    expect(setting.x, 'it did not go down in the west').toBeLessThan(-0.9);
    expect(noon.z, 'it was not in the south at noon').toBeGreaterThan(0.5);
    // Facing it at noon, it is on its way from your left to your right.
    expect(seenFrom(SOUTH, at(15)).right).toBeLessThan(-0.2);
    expect(seenFrom(SOUTH, at(18.5)).right).toBeGreaterThan(0.2);
  });

  it('keeps the pole star in the north, as high up as the latitude', () => {
    const { azimuth, altitude } = horizonPositionOf(2.53, 89.26, new Date(Date.UTC(2026, 3, 4, 2)), ...NEW_ENGLAND);
    const pole = new THREE.Vector3(...skyDirection(azimuth, altitude));
    expect(seenFrom(NORTH, pole).ahead).toBeGreaterThan(0.7);
    expect(altitude / DEG).toBeCloseTo(44, -0.5);
  });

  it('turns the head to where the thing is', () => {
    // The other half of the same convention: aim at a sky azimuth and what is
    // there has to be straight ahead of you.
    for (let azimuth = -3; azimuth <= 3; azimuth += 0.5) {
      const facing = facingForSkyAzimuth(azimuth);
      const seen = seenFrom(facing, new THREE.Vector3(...skyDirection(azimuth, 0.6)));
      expect(seen.ahead).toBeCloseTo(Math.cos(0.6), 9);
      expect(seen.right).toBeCloseTo(0, 9);
      expect(skyAzimuth(facing)).toBeCloseTo(azimuth, 9);
    }
  });
});

describe('the constellations are the right way round', () => {
  /** One star of a figure, as seen by somebody facing that way at that moment. */
  function star(id: string, index: number, date: Date, facing: number): { right: number; up: number } {
    const basis = skyBasis(date, ...NEW_ENGLAND, new THREE.Matrix4());
    const at = new THREE.Vector3(...STAR_SLOTS.get(id)![index]!.at).applyMatrix4(basis);
    const seen = seenFrom(facing, at);
    expect(seen.ahead, `${id} was not in front of us`).toBeGreaterThan(0);
    return seen;
  }

  it('gives Orion his red shoulder on the left and his blue foot on the right', () => {
    const night = new Date(Date.UTC(2026, 0, 20, 3));
    const betelgeuse = star('orion', 0, night, SOUTH);
    const bellatrix = star('orion', 1, night, SOUTH);
    const rigel = star('orion', 6, night, SOUTH);
    const [low, , high] = [2, 3, 4].map((i) => star('orion', i, night, SOUTH));
    expect(betelgeuse.right).toBeLessThan(bellatrix.right);
    expect(betelgeuse.right, 'Orion is back to front').toBeLessThan(rigel.right);
    expect(betelgeuse.up, 'Orion is upside down').toBeGreaterThan(rigel.up);
    // And the belt climbs to the right.
    expect(low!.right).toBeLessThan(high!.right);
    expect(low!.up).toBeLessThan(high!.up);
  });

  it('curls the tail of the Scorpion away to the left', () => {
    // It used to be drawn backwards even before it was mirrored, so for a while
    // it was the only one in the sky that was right.
    const night = new Date(Date.UTC(2026, 6, 10, 2));
    const antares = star('scorpius', 0, night, SOUTH);
    const sting = star('scorpius', 9, night, SOUTH);
    expect(sting.right).toBeLessThan(antares.right);
    expect(sting.up).toBeLessThan(antares.up);
  });

  it('points the edge of the Plough at the pole star', () => {
    // Merak to Dubhe and on five times as far. Everybody's first piece of sky.
    const [merak, dubhe] = [5, 6].map((i) => new THREE.Vector3(...STAR_SLOTS.get('ursa-major')![i]!.at));
    const step = merak!.angleTo(dubhe!);
    const axis = new THREE.Vector3().crossVectors(merak!, dubhe!).normalize();
    const found = dubhe!.clone().applyAxisAngle(axis, step * 5.2);
    expect(found.angleTo(new THREE.Vector3(0, 0, 1)) / DEG).toBeLessThan(4);
  });

  it('turns them as they cross, rather than holding them upright', () => {
    // Orion comes up lying on his side. The line of his belt is nearly upright
    // when it rises and nearly flat when it sets.
    const slope = (utcHour: number, facing: number): number => {
      const night = new Date(Date.UTC(2026, 0, 19) + utcHour * 3600e3);
      const [a, b] = [star('orion', 2, night, facing), star('orion', 4, night, facing)];
      return Math.atan2(b!.up - a!.up, b!.right - a!.right) / DEG;
    };
    expect(slope(22.8, EAST)).toBeGreaterThan(70);
    expect(slope(33.8, WEST)).toBeLessThan(20);
  });

  it('writes down where each one is, near enough to find it by', () => {
    // The middle of a figure is what looking at it is measured against, so it
    // has to be in the middle of the figure.
    for (const { id, raHours, decDeg, stars, joins } of CONSTELLATIONS) {
      const vector = (ra: number, dec: number): THREE.Vector3 =>
        new THREE.Vector3(
          Math.cos(dec * DEG) * Math.cos((ra / 12) * Math.PI),
          Math.cos(dec * DEG) * Math.sin((ra / 12) * Math.PI),
          Math.sin(dec * DEG),
        );
      const middle = new THREE.Vector3();
      for (const [ra, dec] of stars) middle.add(vector(ra, dec));
      expect(middle.normalize().angleTo(vector(raHours, decDeg)) / DEG, id).toBeLessThan(3);
      // And every star is part of the figure, or the lines leave one out.
      expect(new Set(joins.flat()).size, id).toBeGreaterThanOrEqual(stars.length);
      expect(Math.max(...joins.flat()), id).toBe(stars.length - 1);
    }
  });
});

describe('the moon', () => {
  /** Where on its face the light falls: right and up, on the disc. */
  function litFrom(iso: string): { right: number; up: number; towardUs: number } {
    const date = new Date(iso);
    const moon = moonState(date, ...NEW_ENGLAND);
    const sun = sunState(date, ...NEW_ENGLAND);
    const pole = new THREE.Vector3().setFromMatrixColumn(skyBasis(date, ...NEW_ENGLAND, new THREE.Matrix4()), 2);
    hangMoon(skyDirection(moon.azimuth, moon.altitude), pole);
    const light = new THREE.Vector3(...skyDirection(sun.azimuth, sun.altitude));
    return {
      right: light.dot(SKY.uMoonRight.value),
      up: light.dot(SKY.uMoonUp.value),
      towardUs: -light.dot(SKY.uMoonWay.value),
    };
  }

  it('is lit from the side the sun is on', () => {
    // A young moon in the evening is lit on the right, an old one before dawn on
    // the left, and a full one is lit from behind you.
    const [young, old, full] = ['2026-09-15T00:10:00Z', '2026-10-07T10:00:00Z', '2026-09-26T16:00:00Z'].map(litFrom);
    expect(young!.right).toBeGreaterThan(0.3);
    expect(young!.towardUs, 'a young moon is mostly dark').toBeLessThan(-0.6);
    expect(old!.right).toBeLessThan(-0.3);
    expect(old!.towardUs).toBeLessThan(-0.4);
    expect(full!.towardUs).toBeGreaterThan(0.95);
  });

  it('hangs the right way up when it is in the south', () => {
    hangMoon([0, Math.sin(0.6), Math.cos(0.6)], new THREE.Vector3(0, Math.sin(44 * DEG), -Math.cos(44 * DEG)));
    // Facing south the west is on your right, and up is up.
    expect(SKY.uMoonRight.value.x).toBeCloseTo(-1, 9);
    expect(SKY.uMoonUp.value.y).toBeGreaterThan(0.7);
    expect(SKY.uMoonUp.value.dot(SKY.uMoonWay.value)).toBeCloseTo(0, 9);
  });
});

describe('the shader', () => {
  it('declares everything it is given, and is given everything it declares', () => {
    const declared = [...SKY_GLSL.matchAll(/uniform \w+ (\w+);/g)].map((match) => match[1]!);
    expect(declared.sort()).toEqual(Object.keys(SKY).sort());
  });
});
