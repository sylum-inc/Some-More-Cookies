/** Where the aurora, the far storm and the moonbow are put, against what the campsites say of them. */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { stormWay, type SkyEvent } from '@somemore/sim';
import { skyDirection } from '../src/render/sky.js';
import { LIGHTS, behindTheStorm } from '../src/render/skyLights.js';
import { paintStrip, topOfLand } from '../src/render/skyline.js';
import { seenBy } from '../src/scene/happenings.js';
import { skylineFor } from '../src/scene/skylines.js';
import { curtains, showTheSky, whereItIs } from '../src/scene/skyShow.js';
import { GOES_BY } from '../src/scene/whence.js';
import { SEEDS, camp } from './camp.js';

const NORTH = -Math.PI / 2;
const turnBetween = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const having = (event: SkyEvent) => ENVIRONMENTS.filter(({ weather }) => weather.skyEvents.includes(event)).map(({ id }) => id);

/** This campsite with that in its sky, put back as it was afterwards. */
function withSky(id: string, seed: string, sky: { skyEvent: SkyEvent; skyShow: number }, look: (ritual: ReturnType<typeof camp>['ritual']) => void): void {
  const { ritual } = camp(id, seed);
  const { skyEvent, skyShow, elapsed } = ritual.weather;
  Object.assign(ritual.weather, sky);
  look(ritual);
  Object.assign(ritual.weather, { skyEvent, skyShow, elapsed });
  showTheSky(ritual, { seconds: 0, still: false, flicker: 1 });
}

describe('an aurora', () => {
  it.each(having('aurora'))('is along the north at %s, clear of the ground', (id) => {
    const [north] = curtains(camp(id, 'camp-night').ritual);
    expect(turnBetween(north!.way, NORTH)).toBeLessThan(0.01);
    const foot = Math.atan(1 / north!.farM);
    expect(foot).toBeGreaterThan(0.14);
    // And in the picture for somebody at the fire who has not looked up.
    expect(foot).toBeLessThan(0.45);
  });

  it('is in the lake at Loonwater, whichever way the lake is', () => {
    for (const seed of SEEDS) {
      const { ritual, world } = camp('loonwater_narrows', seed);
      const over = curtains(ritual).find(({ way }) => turnBetween(way, world.basin!.bearing) < 0.05);
      expect(over, seed).toBeDefined();
      // Low enough that what is in the water is out in the lake, and not at their feet.
      expect(Math.atan(1 / over!.farM)).toBeLessThan(0.22);
    }
  });

  it('is brightest where the notes say the odds are best, and a glow at the halt', () => {
    const most = (id: string) => Math.max(...curtains(camp(id, 'camp-night').ritual).map(({ bright }) => bright));
    expect(most('ashfall_barrens')).toBeGreaterThan(most('foxglove_fells') + 0.2);
    expect(most('loonwater_narrows')).toBeGreaterThan(most('meltwater_cirque') + 0.2);
    expect(most('copperline_halt')).toBeLessThan(0.55);
  });

  it('goes out when it is over', () => {
    withSky('loonwater_narrows', 'hollow', { skyEvent: 'aurora', skyShow: 1 }, (ritual) => {
      showTheSky(ritual, { seconds: 1, still: false, flicker: 1 });
      expect(LIGHTS.uCurtain.value.w).toBeGreaterThan(0.6);
      expect(LIGHTS.uCurtainToo.value.w).toBeGreaterThan(0.6);
    });
    expect(LIGHTS.uCurtain.value.w).toBe(0);
    expect(LIGHTS.uCurtainToo.value.w).toBe(0);
  });
});

describe('a far storm', () => {
  it.each([
    ['sweetgrass_coulee', 'windmill'],
    ['copperline_halt', 'signal_gantry'],
    ['lantern_mesa', 'the_butte'],
  ])('is behind it, seen from the fire: %s, %s', (id, mark) => {
    for (const seed of SEEDS) {
      const { ritual, landmarks } = camp(id, seed);
      const front = landmarks.find((landmark) => landmark.id === mark)!;
      expect(turnBetween(stormWay(ritual), Math.atan2(front.z, front.x)), seed).toBeLessThan(0.001);
    }
  });

  it.each(['cicada_bottoms', 'mirror_flats'])('is over the water at %s', (id) => {
    for (const seed of SEEDS) expect(turnBetween(stormWay(camp(id, seed).ritual), camp(id, seed).world.basin!.bearing)).toBeLessThan(0.05);
  });

  it('flashes, unless they have asked for nothing to', () => {
    const runs = (still: boolean, flicker: number): number[] => {
      const levels: number[] = [];
      withSky('sweetgrass_coulee', 'hollow', { skyEvent: 'heat-lightning', skyShow: 1 }, (ritual) => {
        for (let t = 0; t < 60; t += 1 / 60) {
          ritual.weather.elapsed = t;
          showTheSky(ritual, { seconds: t, still, flicker });
          levels.push(LIGHTS.uFarStorm.value.z);
        }
      });
      return levels;
    };
    const jump = (levels: number[]): number => Math.max(...levels.slice(1).map((level, i) => Math.abs(level - levels[i]!)));
    expect(jump(runs(false, 1))).toBeGreaterThan(0.4);
    for (const quiet of [runs(true, 1), runs(false, 0)]) {
      expect(jump(quiet)).toBeLessThan(0.01);
      expect(Math.min(...quiet), 'and it is still there').toBeGreaterThan(0.1);
    }
  });
});

describe('the storm that goes by', () => {
  const { forS = 0 } = getEnvironment('sweetgrass_coulee')!.secrets.find(({ id }) => id === GOES_BY)!.happens!;
  /** What there is of it in the sky at each of those seconds into it. */
  function goesBy(
    seed: string,
    seconds: readonly number[],
    look: (since: number, ritual: ReturnType<typeof camp>['ritual']) => void,
    { still = false, flicker = 1, skyEvent = 'none' as SkyEvent } = {},
  ): void {
    const spec = getEnvironment('sweetgrass_coulee')!.secrets.find(({ id }) => id === GOES_BY)!.happens!;
    withSky('sweetgrass_coulee', seed, { skyEvent, skyShow: 1 }, (ritual) => {
      const one = { secretId: GOES_BY, spec, waits: false, waitedS: 0, seconds: 0, staysS: Infinity, seenS: 0, told: false, came: 0, unseenS: 0 };
      ritual.discovery.happenings.push(one);
      for (const since of seconds) {
        one.seconds = ritual.weather.elapsed = since;
        showTheSky(ritual, { seconds: since, still, flicker });
        look(since, ritual);
      }
      ritual.discovery.happenings.length = 0;
    });
  }
  const wayOf = (): number => Math.atan2(LIGHTS.uStorm.value.y, LIGHTS.uStorm.value.x);
  const high = (): number => LIGHTS.uStorm.value.z;
  const to = (bearing: number, up: number): THREE.Vector3 => new THREE.Vector3(Math.cos(bearing), Math.tan(up), Math.sin(bearing)).normalize();
  /** Somebody by the fire, who looks that way. */
  const sees = (bearing: number): boolean => {
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 200);
    camera.position.set(-1.5, 1, 0.9);
    camera.lookAt(to(bearing, 0.1).add(camera.position));
    camera.updateMatrixWorld();
    return seenBy(camera, () => false, []).includes(GOES_BY);
  };

  it('comes up behind the windmill and goes off to the north of it, and there is no more of it then', () => {
    for (const seed of SEEDS) {
      const most = { high: 0, at: 0 };
      goesBy(seed, [1, 60, 100, 140, 176, 220], (since, ritual) => {
        const away = turnBetween(wayOf(), stormWay(ritual));
        if (since === 1) expect(away).toBeLessThan(0.01);
        if (since === 176) expect(away).toBeGreaterThan(0.25);
        if (high() > most.high) Object.assign(most, { high: high(), at: since });
      });
      expect(most.at).toBe(140);
      // Higher than the windmill, from the fire.
      expect(most.high, seed).toBeGreaterThan(0.4);
      expect(LIGHTS.uStorm.value.w, 'and then there is none').toBe(0);
      expect(sees(stormWay(camp('sweetgrass_coulee', seed).ritual))).toBe(false);
    }
  });

  it('has been seen by whoever looked that way once it was over the hills, and by nobody else', () => {
    for (const seed of SEEDS) {
      const { world, landmarks } = camp('sweetgrass_coulee', seed);
      const land = paintStrip(skylineFor('sweetgrass_coulee', { basin: world.basin, landmarks: landmarks as never, seed: world.seed })!.country);
      goesBy(seed, [2, 30, 50, 100, 170, 200], (since, ritual) => {
        const saw = sees(wayOf());
        if (saw) expect(high(), `${seed}: behind the country, ${since} s`).toBeGreaterThan(topOfLand(land, wayOf()) + 0.05);
        if (since === 2) expect(saw).toBe(false);
        if (since >= 50 && since <= 170) expect(saw, `${seed}, ${since} s`).toBe(true);
        expect(sees(wayOf() + Math.PI), 'with their back to it').toBe(false);
        // Or there is a deck of cloud all over it.
        const { cloudCover } = ritual.weather;
        ritual.weather.cloudCover = 0.95;
        showTheSky(ritual, { seconds: since, still: false, flicker: 1 });
        expect(sees(wayOf())).toBe(false);
        ritual.weather.cloudCover = cloudCover;
      });
    }
  });

  it('flashes inside, unless they have asked for nothing to, and is lit all the same', () => {
    const every = Array.from({ length: 40 * 60 }, (_, i) => 120 + i / 60);
    const runs = (still: boolean, flicker: number): number[] => {
      const levels: number[] = [];
      goesBy('hollow', every, () => levels.push(LIGHTS.uStormLit.value.z), { still, flicker });
      return levels;
    };
    const jump = (levels: number[]): number => Math.max(...levels.slice(1).map((level, i) => Math.abs(level - levels[i]!)));
    expect(jump(runs(false, 1))).toBeGreaterThan(0.4);
    for (const quiet of [runs(true, 1), runs(false, 0)]) {
      expect(jump(quiet)).toBeLessThan(0.01);
      expect(Math.min(...quiet), 'and it is still there').toBeGreaterThan(0.05);
    }
  });

  it('is in front of the one that is only ever a light low down in the same place', () => {
    goesBy('hollow', [100, 101, 102, 103, 104, 105], () => expect(LIGHTS.uFarStorm.value.z).toBe(0), { skyEvent: 'heat-lightning' });
  });

  it('has no stars in front of it, and takes none away that are not behind it', () => {
    // Its top is flat, and so it is not as high round the sky as it is in the middle.
    const hides = (off: number, of: number): number => {
      const at = to(wayOf() + off, Math.atan(high() * of * Math.abs(Math.cos(off))));
      return behindTheStorm(at.x, at.y, at.z);
    };
    goesBy('hollow', [150], () => {
      const ahead = LIGHTS.uStormTo.value.y;
      for (const of of [0.02, 0.3, 0.6, 0.9, 0.99, 1.08]) expect(hides(0.03 * ahead, of), `in the middle, ${of} of the way up`).toBe(1);
      // And low down there is cloud on both sides of it.
      for (const off of [-0.5, -0.25, 0.25, 0.4]) expect(hides(off * ahead, 0.08), `low down, ${off}`).toBe(1);
      // What it has run out into goes a long way ahead of it, and not so far astern.
      expect(hides(0.6 * ahead, 0.98)).toBe(1);
      expect(hides(-0.6 * ahead, 0.98)).toBe(0);
      // And there is clear sky under that, and over it, and everywhere else.
      for (const [off, of] of [[0.6 * ahead, 0.5], [0, 1.25], [0.35 * ahead, 0.3], [1.3 * ahead, 0.98], [Math.PI, 0.5], [2, 0.2]] as const) expect(hides(off, of), `${off.toFixed(1)}, ${of}`).toBe(0);
    });
    expect(hides(0, 0.5), 'nor once it has gone').toBe(0);
    expect(forS).toBeGreaterThan(200);
  });
});

describe('a moonbow', () => {
  it('is forty-two degrees round the point opposite the moon', () => {
    const { ritual } = camp('longlight_shore', 'hollow');
    const { moon } = ritual.stargazing.sky;
    const [azimuth, altitude] = [moon.azimuth, moon.altitude];
    Object.assign(moon, { azimuth: 1.1, altitude: 0.25 });
    withSky('longlight_shore', 'hollow', { skyEvent: 'moonbow', skyShow: 1 }, () => {
      const away = skyDirection(1.1, 0.25).map((v) => -v);
      const [top, ...sides] = whereItIs(ritual);
      expect(top![0] * away[0]! + top![1] * away[1]! + top![2] * away[2]!).toBeCloseTo(Math.cos((42 / 180) * Math.PI), 3);
      for (const side of sides) expect(side[1]).toBeGreaterThan(0);
    });
    Object.assign(moon, { azimuth, altitude });
  });
});
