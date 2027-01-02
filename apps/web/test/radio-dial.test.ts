/**
 * The camp radio: what is printed on it, where everything on the face of it is,
 * what a hand on it does, and that it stands on the log.
 *
 * What the dial itself does is in `packages/sim/test/radio.test.ts`.
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import {
  Rng,
  availableBands,
  createRadio,
  dialAt,
  isAlwaysThere,
  placeOnDial,
  planBands,
  setBand,
  stepRadio,
  tuneTo,
  turnDial,
  type RadioConditions,
  type RadioState,
  type RadioStationSpec,
  type RadioWeather,
} from '@somemore/sim';
import { createWholeLogGeometry } from '../src/render/firewood.js';
import { IS_MARKED, marksOn, nowOf } from '../src/render/radioDial.js';
import { SET, SetPaint, createSetGeometry } from '../src/render/radioSet.js';
import { LAYOUT } from '../src/scene/layout.js';
import { geared, isForTheSet, meantFor, saidOfDial } from '../src/ui/RadioDial.js';
import { LETTERS, asDrawn, drawCase, drawNow, fitSet, layOutSet, type SetLayout } from '../src/ui/radioFace.js';
import { measureText } from '../src/render/bitmapFont.js';
import { PanelBuffer, bottom, right, type Rect } from '../src/ui/pixel/surface.js';

const SITES = ENVIRONMENTS.map(({ id, radio }) => [id, radio] as const);
/** What is left of a page inside its frame, and whether it is the end of a finger that is on it. */
const PAGES: readonly (readonly [wide: number, tall: number, byFinger: boolean])[] = [
  [1250, 690, false],
  [994, 738, false],
  [1890, 1050, false],
  [1250, 690, true],
  [816, 362, true],
  [639, 347, true],
  [364, 818, true],
  [294, 542, true],
  [750, 1000, true],
];
const SIZES = [0.85, 1, 1.3, 1.8] as const;

/** Each of them as it is laid out, and how many pixels there are to a dot of it. */
const laidOut = (bands: readonly ('fm' | 'am' | 'shortwave')[]): { at: SetLayout; px: number; page: string; byFinger: boolean; wide: number; tall: number }[] =>
  PAGES.flatMap(([wide, tall, byFinger]) =>
    SIZES.flatMap((letters) =>
      [false, true].map((named) => {
        const { px, at } = fitSet(wide, tall, letters, byFinger, bands, named);
        return { at, px, byFinger, wide, tall, page: `${wide}x${tall}${byFinger ? ' by finger' : ''}, text ${letters}${named ? ', named' : ''}, ${bands.join()}` };
      }),
    ),
  );
const CHOICES = [['fm'], ['fm', 'am'], ['fm', 'am', 'shortwave']] as const;

const A_CLEAR_NIGHT: RadioConditions & { readonly weather: RadioWeather } = {
  weather: { kind: 'clear', fog: 0, precipitation: 0, windSpeed: 1, cloudCover: 0, storm: 0 } as unknown as RadioWeather,
  machineNoise: 0,
};
const wait = (radio: RadioState, seconds: number, on: RadioConditions = A_CLEAR_NIGHT): void => {
  for (let i = 0; i < seconds * 60; i++) stepRadio(radio, 1 / 60, on);
};
/** A night that has all that one of them wants, and the set where it has to be for it. */
const goodFor = ({ comesIn: { fog, wind, sky, fire, pastMidnight } = {} }: RadioStationSpec): RadioConditions => ({
  ...A_CLEAR_NIGHT,
  weather: { ...A_CLEAR_NIGHT.weather, fog: fog?.[1] ?? 0, windSpeed: wind?.[1] ?? 1, ...(sky ? { skyEvent: sky, skyNoise: 0.6 } : {}) },
  awayFrom: () => 0,
  fire: fire?.[1] ?? 0,
  pastMidnight: pastMidnight?.[1] ?? 0,
});

describe('what is printed on the glass', () => {
  it('is numbers, each in its own stretch of the scale and clear of the next', () => {
    for (const [id, radio] of SITES) {
      const plans = planBands(radio);
      for (const band of availableBands(radio)) {
        for (const dots of [54, 102, 118, 130, 150, 162, 184]) {
          const { numbers, lines, seams } = marksOn(plans[band], dots, radio.stations);
          const where = `${id} ${band} at ${dots}`;
          const edges = [0, ...seams, dots];
          numbers.forEach(({ x, wide, text }, i) => {
            const part = edges.findIndex((edge, k) => x >= edge && x < (edges[k + 1] ?? Infinity));
            expect(x + wide, `${where}: ${text} is over the end of its part`).toBeLessThanOrEqual(edges[part + 1]!);
            const before = numbers[i - 1];
            if (before) expect(x - (before.x + before.wide), `${where}: ${before.text} and ${text}`).toBeGreaterThanOrEqual(1);
          });
          for (const { x } of lines) expect(x >= 0 && x < dots, where).toBe(true);
        }
      }
    }
  });

  it('is at least one of them to a stretch, wherever there is a hundred dots for it', () => {
    for (const [id, radio] of SITES) {
      const plans = planBands(radio);
      for (const band of availableBands(radio)) {
        for (const dots of [118, 130, 150, 162, 184]) {
          const { numbers, seams } = marksOn(plans[band], dots, radio.stations);
          const edges = [0, ...seams, dots];
          const empty = edges.slice(0, -1).filter((edge, k) => !numbers.some(({ x }) => x >= edge && x < edges[k + 1]!));
          expect(empty.length, `${id} ${band} at ${dots}: ${numbers.map(({ text }) => text).join(' ')}`).toBe(0);
        }
      }
    }
  });

  it('has a mark for whoever comes in well, and none for whoever does not, or only somewhere or sometimes', () => {
    // It was printed where the set was made, and nobody there knew about this one.
    const { the_slot_signal: onlyOnTheBridge } = Object.fromEntries(SITES.flatMap(([, radio]) => radio.stations).map((one) => [one.id, one]));
    expect(onlyOnTheBridge).toMatchObject({ reception: IS_MARKED, comesIn: { near: { what: 'plank_bridge' } } });
    for (const [id, radio] of SITES) {
      const plans = planBands(radio);
      for (const band of availableBands(radio)) {
        const marked = marksOn(plans[band], 162, radio.stations).stations.length;
        expect(marked, `${id} ${band}`).toBe(radio.stations.filter((one) => one.band === band && one.reception >= IS_MARKED && isAlwaysThere(one)).length);
      }
    }
    // Whoever it is there comes a long way and is not always as loud, but there is always somebody.
    const { skip_1120: fromFarOff } = Object.fromEntries(SITES.flatMap(([, radio]) => radio.stations).map((one) => [one.id, one]));
    expect(fromFarOff!.comesIn).toEqual({ fades: expect.any(Array) });
    expect(isAlwaysThere(fromFarOff!)).toBe(true);
  });
});

describe('the face of it', () => {
  const meets = (a: Rect, b: Rect): boolean => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

  it('has room for all there is on it, on any page', () => {
    for (const bands of CHOICES) {
      for (const { at, px, page, wide, tall } of laidOut(bands)) {
        const knobs = [at.volume, at.tuning].map(({ x, y, r }): Rect => ({ x: x - r - 2, y: y - r - 2, width: 2 * r + 5, height: 2 * r + 5 }));
        const things = [at.glass, ...at.keys.map((key) => key.at), ...knobs];
        for (const thing of things) {
          expect(thing.x >= 2 && thing.y >= 3 && right(thing) <= at.width - 2 && bottom(thing) <= at.height - 2, `${page}: ${JSON.stringify(thing)} in ${at.width}x${at.height}`).toBe(true);
        }
        for (let i = 0; i < things.length; i++) for (let k = i + 1; k < things.length; k++) expect(meets(things[i]!, things[k]!), `${page}: ${i} and ${k}`).toBe(false);
        expect(at.keys.map(({ of }) => of), page).toEqual(['off', ...bands]);
        // What is on a key is all on it, with a dot to either side, and the name of a knob is all on the case.
        for (const key of at.keys) expect(measureText(LETTERS[key.of], { proportional: true }).width, `${page}: ${key.of}`).toBeLessThanOrEqual(key.at.width - 4);
        if (at.named) expect(Math.max(at.volume.y + at.volume.r, at.tuning.y + at.tuning.r) + 4 + 9, page).toBeLessThanOrEqual(at.height - 2);
        // It is along the bottom of the picture, and the picture is what is above it.
        expect(at.width * px + 24, page).toBeLessThanOrEqual(wide);
        expect((at.height * px + 24) / tall, page).toBeLessThan(wide < 330 ? 0.5 : 0.42);
        expect(at.glass.width, page).toBeGreaterThanOrEqual(100);
      }
    }
  });

  it('has nothing on it too small for the end of a finger', () => {
    for (const bands of CHOICES) {
      for (const { at, px, page, byFinger } of laidOut(bands)) {
        if (!byFinger) continue;
        for (const key of at.keys) expect(Math.min(key.at.width, key.at.height) * px, `${page} ${key.of}`).toBeGreaterThanOrEqual(44);
        for (const { r } of [at.volume, at.tuning]) expect((2 * r + 7) * px, page).toBeGreaterThanOrEqual(44);
        expect(at.glass.height * px, page).toBeGreaterThanOrEqual(44);
      }
    }
  });

  const radioAt = (id: string): RadioState => createRadio(ENVIRONMENTS.find((one) => one.id === id)!.radio, { campsiteSeed: 5 });
  const drawn = (radio: RadioState, at: SetLayout): PanelBuffer => {
    const buffer = new PanelBuffer(at.width, at.height, null);
    drawCase(buffer, at, 7);
    drawNow(buffer, at, nowOf(radio));
    return buffer;
  };
  const differ = (a: PanelBuffer, b: PanelBuffer, { x, y, width, height }: Rect): number => {
    let many = 0;
    for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) if (a.get(col, row) !== b.get(col, row)) many++;
    return many;
  };

  it('has one key in, and it is the one that is on', () => {
    const at = layOutSet(264, 240, 0, ['fm', 'am', 'shortwave']);
    const radio = radioAt('loonwater_narrows');
    const off = drawn(radio, at);
    radio.on = true;
    for (const band of ['fm', 'am', 'shortwave'] as const) {
      setBand(radio, band);
      const now = drawn(radio, at);
      for (const { of, at: where } of at.keys) {
        const changed = differ(off, now, where) > where.width * 2;
        expect(changed, `${band}: ${of}`).toBe(of === 'off' || of === band);
      }
    }
  });

  it('lights up, and the light opens round the needle when there is somebody there', () => {
    const at = layOutSet(264, 240, 0, ['fm', 'am', 'shortwave']);
    const radio = radioAt('loonwater_narrows');
    const pale = (buffer: PanelBuffer): number => {
      let many = 0;
      for (let y = at.glass.y; y < bottom(at.glass); y++) for (let x = at.glass.x; x < right(at.glass); x++) if (buffer.get(x, y) === 'paperLit') many++;
      return many;
    };
    expect(pale(drawn(radio, at))).toBe(0);
    radio.on = true;
    radio.reception.clarity = 0;
    const nobody = pale(drawn(radio, at));
    radio.reception.clarity = 0.9;
    const somebody = pale(drawn(radio, at));
    expect(nobody).toBeGreaterThan(20);
    expect(somebody).toBeGreaterThan(nobody * 3);
  });

  it('is drawn again when it would look different, and only then', () => {
    const at = layOutSet(177, 400, 22, ['fm', 'am', 'shortwave']);
    const radio = radioAt('loonwater_narrows');
    radio.on = true;
    const rng = new Rng('a hand on the dial');
    let [was, picture] = [asDrawn(nowOf(radio), at), drawn(radio, at)];
    for (let i = 0; i < 60; i++) {
      // Some of these are a hair's breadth, and some of them are not.
      turnDial(radio, rng.range(-1, 1) * (i % 3 === 0 ? 0.02 : 6));
      const [is, next] = [asDrawn(nowOf(radio), at), drawn(radio, at)];
      const many = differ(picture, next, { x: 0, y: 0, width: at.width, height: at.height });
      if (is === was) expect(many).toBe(0);
      [was, picture] = [is, next];
    }
  });
});

describe('a hand on it', () => {
  it('finds everybody there is with one press on the scale, on every band', () => {
    for (const [id, profile] of SITES) {
      const radio = createRadio(profile, { campsiteSeed: 11 });
      radio.on = true;
      for (const station of profile.stations) {
        setBand(radio, station.band);
        const plan = radio.bands[station.band];
        const glass = 130;
        // Two dots to one side of it or to the other, which is as well as a mouse is aimed.
        for (const aside of [-2, 2]) {
          const place = placeOnDial(plan, station.dial) + (aside * 0.95) / glass;
          if (place < 0 || place > 1) continue;
          tuneTo(radio, meantFor(radio, place, 2 / glass));
          wait(radio, 3, goodFor(station));
          const others = profile.stations.filter((one) => one !== station && one.band === station.band && Math.abs(placeOnDial(plan, one.dial) - place) * glass < 2);
          expect([station, ...others].map((one) => one.id), `${id}: ${station.id} from ${aside}`).toContain(radio.reception.stationId);
        }
      }
    }
  });

  it('goes where it is pressed when nobody is near', () => {
    const radio = createRadio(ENVIRONMENTS[0]!.radio, { campsiteSeed: 3 });
    const plan = radio.bands[radio.band];
    const free = [0.1, 0.3, 0.5, 0.7, 0.9].filter((place) => radio.profile.stations.every((one) => one.band !== radio.band || Math.abs(placeOnDial(plan, one.dial) - place) > 0.05));
    expect(free.length).toBeGreaterThan(1);
    for (const place of free) expect(meantFor(radio, place, 0.03)).toBe(dialAt(plan, place));
  });

  it('turns the big knob by a hair at a time slowly, and by a good deal in a hurry', () => {
    // A tenth of a second of each.
    const slowly = geared(1, 16);
    const quickly = geared(40, 16);
    expect(Math.abs(slowly)).toBeLessThan(0.3);
    expect(quickly / 40).toBeGreaterThan(5 * slowly);
    expect(geared(-12, 16)).toBe(-geared(12, 16));
  });

  it('keeps its own keys and no others', () => {
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp', 'Home', 'Enter', ' ', 'Tab', 'Shift', '+']) expect(isForTheSet(key), key).toBe(true);
    for (const key of ['w', 'a', 's', 'd', 'e', 'f', 'c', 'q', 'v', 'h']) expect(isForTheSet(key), key).toBe(false);
  });

  it('says where it is in what the band is counted in', () => {
    const radio = createRadio(ENVIRONMENTS.find(({ id }) => id === 'loonwater_narrows')!.radio, { campsiteSeed: 3 });
    expect(saidOfDial(radio)).toMatch(/^\d+\.\d megahertz, off$/);
    radio.on = true;
    setBand(radio, 'am');
    wait(radio, 0.5);
    expect(saidOfDial(radio)).toMatch(/^\d+ kilohertz, between stations$/);
  });
});

describe('the set on the log', () => {
  const paint = (id: string): { radio: RadioState; set: SetPaint; map: () => string; glow: () => string } => {
    const radio = createRadio(ENVIRONMENTS.find((one) => one.id === id)!.radio, { campsiteSeed: 5 });
    const set = new SetPaint(5);
    const text = (texture: THREE.DataTexture) => (): string => Buffer.from(texture.image.data as Uint8Array).toString('base64');
    return { radio, set, map: text(set.map), glow: text(set.glow) };
  };

  it('stands on it, and is not in it', () => {
    // It was eight centimetres down in the wood, with five of it to be seen.
    const log = new THREE.Mesh(createWholeLogGeometry(1.9, 0.19), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    log.position.set(-1.5, 0.19, 0.9);
    log.rotation.y = 2.114;
    log.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const [x, y, z] = LAYOUT.radio;
    const [cos, sin] = [Math.cos(LAYOUT.radioTurned), Math.sin(LAYOUT.radioTurned)];
    const woodUnder = (along: number, out: number): number => {
      ray.set(new THREE.Vector3(x + along * cos + out * sin, 2, z - along * sin + out * cos), new THREE.Vector3(0, -1, 0));
      return ray.intersectObject(log)[0]?.point.y ?? -Infinity;
    };
    for (const along of [-1, -0.5, 0, 0.5, 1]) {
      for (const out of [-1, 0, 1]) {
        const wood = woodUnder((along * SET.wide) / 2, (out * SET.deep) / 2);
        expect(wood - (y + SET.feet), `${along} ${out}`).toBeLessThan(0.012);
      }
    }
    for (const along of [-1, 1]) for (const out of [-1, 1]) expect(woodUnder(along * (SET.wide / 2 - 0.022), out * (SET.deep / 2 - 0.006)), 'nothing under a foot').toBeGreaterThan(y);
  });

  it('has its front to the fire', () => {
    const [x, , z] = LAYOUT.radio;
    const [front, fire] = [Math.atan2(Math.cos(LAYOUT.radioTurned), Math.sin(LAYOUT.radioTurned)), Math.atan2(-z, -x)];
    expect(Math.abs(Math.atan2(Math.sin(front - fire), Math.cos(front - fire)))).toBeLessThan(0.2);
  });

  it('is one thing to draw, and not much of that', () => {
    const geometry = createSetGeometry();
    expect(geometry.getAttribute('position').count / 3).toBeLessThan(160);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(min.y).toBeCloseTo(0, 6);
    expect(max.y).toBeGreaterThan(SET.feet + SET.high);
  });

  it('is lit when it is on, and dark when it is off', () => {
    const { radio, set, glow } = paint('loonwater_narrows');
    set.show(nowOf(radio));
    const dark = glow();
    expect(Buffer.from(dark, 'base64').every((byte, i) => i % 4 === 3 || byte === 0)).toBe(true);
    radio.on = true;
    expect(set.show(nowOf(radio))).toBe(true);
    expect(glow()).not.toBe(dark);
    expect(set.show(nowOf(radio)), 'painted again for nothing').toBe(false);
  });

  it('has its needle where the other one has', () => {
    const { radio, set, map } = paint('mirror_flats');
    radio.on = true;
    const needleAt = (): number => {
      set.show(nowOf(radio));
      const data = Buffer.from(map(), 'base64');
      // Along the lowest row of the glass: what is red there and nothing else is.
      const row = Array.from({ length: 54 }, (_, x) => {
        const at = ((128 - 1 - (7 + 16)) * 128 + 40 + x) * 4;
        return data[at]! > 180 && data[at + 1]! < 110;
      });
      return row.indexOf(true);
    };
    for (const band of ['fm', 'am'] as const) {
      setBand(radio, band);
      const plan = radio.bands[band];
      for (const place of [0, 0.2, 0.5, 0.8, 1]) {
        tuneTo(radio, dialAt(plan, place));
        radio.drift = 0;
        expect(Math.abs(needleAt() - placeOnDial(plan, radio.dial) * 52), `${band} ${place}`).toBeLessThanOrEqual(1.1);
      }
    }
  });
});
