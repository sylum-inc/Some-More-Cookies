/** Where the aurora, the far storm and the moonbow are put, against what the campsites say of them. */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import type { SkyEvent } from '@somemore/sim';
import { skyDirection } from '../src/render/sky.js';
import { LIGHTS } from '../src/render/skyLights.js';
import { curtains, showTheSky, stormWay, whereItIs } from '../src/scene/skyShow.js';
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
