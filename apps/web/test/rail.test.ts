/**
 * Up on a rail at Copperline Halt, to whoever is up there.
 *
 * What is said to them, and where that puts their head, their arms and their
 * feet. What keeps them up is the simulation's (`packages/sim/test/rail.test.ts`),
 * the line itself is in `line.test.ts`, and what it sounds like is in
 * `audio-rail.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import {
  LOCOMOTION,
  RAIL_M,
  Rng,
  SIM_DT,
  arrive,
  createPlayer,
  createRitual,
  lieBack,
  offLine,
  onLine,
  setPresence,
  stepOff,
  stepOnto,
  stepPlayer,
  stepRail,
  stepRitual,
  stepUpOnRail,
  terrainHeight,
  vec3,
  wantOnRail,
  createRail,
  type MoveIntent,
  type PlayerState,
  type RailEvent,
  type RailState,
  type RitualState,
} from '@somemore/sim';
import { BALLAST, LINE_M, RAIL_TOP_M } from '../src/render/line.js';
import { ARM_FROM_THE_PALM, HAND_SHEET, createOpenHandGeometry } from '../src/render/hand.js';
import { LANDMARK_SHEET } from '../src/render/landmarkSheet.js';
import { lensFor } from '../src/scene/framing.js';
import { standLandmarks } from '../src/scene/landmarks.js';
import { CHAIR, HALT, LINE, bedAt, railTop, type Ground } from '../src/scene/line.js';
import { armAt } from '../src/scene/Rail.js';
import { armsRound, downTheLine, feetUp, headInChair, headUp, hintAtRail, howFar, isAway, isFarOut, onTheChair, saidOfRail, theRestOfIt } from '../src/scene/rail.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { camp, inWords } from './camp.js';
import { look } from './raster.js';

const OUT = LINE.bearing;
const BACK = LINE.bearing + Math.PI;
const { world } = camp(HALT, 'camp-night');
const level: Ground = (x, z) => terrainHeight(x, z, world.seed, world.amplitude, world.basin);

/** Somebody up on it, for a second or so, and as far over as that. */
function upOn(over: Partial<RailState> = {}, on: 1 | -1 = 1): RailState {
  const rail = createRail(LINE);
  stepOnto(rail, on, 0, 0.3 * on);
  for (let t = 0; t < 1; t += SIM_DT) {
    wantOnRail(rail, 0, 0);
    stepRail(rail, { free: true, round: 0, pitch: 0, across: 0 }, SIM_DT, new Rng(1));
  }
  return Object.assign(rail, { lean: 0, weight: 0, tips: 0 }, over);
}

function evening(id = HALT, along = 20, aside = 1.1): RitualState {
  const environment = getEnvironment(id)!;
  const ritual = createRitual({
    campsiteSeed: 'camp-night',
    environmentId: id,
    startWindow: 'deep-night',
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  arrive(ritual);
  ritual.stage = 'at-fire';
  goTo(ritual, along, aside);
  return ritual;
}
function goTo(ritual: RitualState, along: number, aside: number): void {
  const { x, z } = offLine(LINE, along, aside);
  setPresence(ritual, { position: vec3(x, 0, z), facing: OUT, pitch: -0.1 });
}

describe('what is said to them', () => {
  it('says how far that was in rails, and never in anything that could be written down', () => {
    const said = (rails: number): string => howFar(rails * RAIL_M);
    expect(howFar(0.4)).toBe('Straight off again.');
    expect(said(0.3)).toBe('Not half a rail.');
    expect(said(0.5)).toBe('Half a rail.');
    expect(said(0.8)).toBe('Most of a rail.');
    expect(said(1.1)).toBe('One whole rail.');
    expect(said(1.5)).toBe('A rail and a half.');
    expect(said(2.05)).toBe('Two rails.');
    expect(said(4.9)).toBe('Four rails, and most of another.');
    expect(said(20.5)).toBe('Twenty and a half rails.');
    expect(said(31.1)).toBe('Thirty-one rails.');
    let [last, changes] = ['', 0];
    for (let farM = 0; farM <= LINE_M * 2; farM += 0.25) {
      const now = howFar(farM);
      expect(now, `${farM}`).toMatch(/^[A-Z][a-z, -]+\.$/);
      expect(now).not.toMatch(/undefined|metre|feet/);
      if (now !== last) changes += 1;
      last = now;
    }
    // It is never the same again once it has been something else: further is always more.
    const all = new Set(Array.from({ length: LINE_M * 8 }, (_, i) => howFar(i / 4)));
    expect(changes).toBe(all.size);
  });

  it('says in words what there is to hear and to feel, the way that it is for them', () => {
    const rail = upOn();
    const said = (event: RailEvent, joints = 1): string | null => inWords(saidOfRail(event, Object.assign(rail, { joints })));
    expect(said({ kind: 'wobbled', at: 1, way: 1 })).toBe('going over, to the right');
    expect(said({ kind: 'wobbled', at: 1, way: -1 })).toBe('going over, to the left');
    expect(said({ kind: 'steadied', at: 1 })).toBe('steady again');
    expect(said({ kind: 'off', at: 1, farM: 9, fell: true })).toBe('both feet in the gravel');
    // Which way they are going is felt, and the other two are there to be seen.
    expect(typeof saidOfRail({ kind: 'wobbled', at: 1, way: 1 }, rail)).toBe('string');
    expect(saidOfRail({ kind: 'steadied', at: 1 }, rail)).toEqual({ seen: 'steady again' });
    // Nobody who got down when they meant to needs telling.
    for (const quiet of [{ kind: 'up', at: 1 }, { kind: 'reached', at: 1, end: 1 }, { kind: 'step', at: 1, joint: false }, { kind: 'off', at: 1, farM: 9, fell: false }] as const) expect(said(quiet)).toBeNull();
    // There is one of those every few seconds, and it is the same every time.
    expect([1, 2, 3, 20].map((joints) => said({ kind: 'step', at: 1, joint: true }, joints))).toEqual(['a joint clanks under you', 'a joint clanks under you', null, null]);
  });

  it('says how, the first time, and what everybody does wrong, the second, and only while they are up', () => {
    const ritual = evening();
    expect(hintAtRail(ritual, true)).toBeNull();
    stepUpOnRail(ritual);
    expect(hintAtRail(ritual, true)).toBe('{W} walk on {A D} lean {stop} steady');
    expect(hintAtRail(ritual, false)).toBe('{hold} walk on {slide} lean {let go} steady');
    ritual.rail!.times = 2;
    for (const keys of [true, false]) expect(hintAtRail(ritual, keys)).toMatch(/not at your feet/);
    // And then nothing, which is not the same as having nothing to say about it: it is what they are doing.
    ritual.rail!.times = 3;
    for (const keys of [true, false]) expect(hintAtRail(ritual, keys)).toBe('');
    expect(hintAtRail(evening('pine_hollow'), true)).toBeNull();
  });

  it('offers the way back to somebody a long way out, on their feet or in the chair, and to nobody else', () => {
    const ritual = evening();
    expect([isAway(ritual), isFarOut(ritual)]).toEqual([false, false]);
    goTo(ritual, 200, 1);
    expect([isAway(ritual), isFarOut(ritual)]).toEqual([true, true]);
    expect(hintAtRail(ritual, true)).toBe('{B} back to the fire');
    // There is a button for it, for anybody with no keys, and that says so itself.
    expect(hintAtRail(ritual, false)).toBeNull();
    stepUpOnRail(ritual);
    expect([isAway(ritual), isFarOut(ritual)]).toEqual([true, false]);
    const back = evening();
    goTo(back, -401, 0);
    setPresence(back, { seated: true, seatId: CHAIR.id });
    expect(isFarOut(back)).toBe(true);
    lieBack(back, true);
    expect([isAway(back), isFarOut(back)]).toEqual([true, false]);
    // As far off as that at a campsite with no line is nowhere anybody can be.
    const elsewhere = evening('pine_hollow');
    goTo(elsewhere, 200, 1);
    expect([isAway(elsewhere), isFarOut(elsewhere)]).toEqual([false, false]);
  });
});

/** How far off to the right of the way that they are facing. */
const toTheRight = (facing: number, x: number, z: number): number => -Math.sin(facing) * x + Math.cos(facing) * z;

describe('where it puts them', () => {
  it('takes their head over to the side that is going, and tips it that way, whichever way they are facing', () => {
    for (const [facing, way] of [[OUT, 1], [BACK, -1]] as const) {
      for (const lean of [-1, -0.4, 0.4, 1]) {
        const head = headUp(upOn({ lean }), facing)!;
        // Over to the right is over to the right of the line: to somebody coming back along it that is their left.
        expect(Math.sign(toTheRight(facing, head.x, head.z))).toBe(Math.sign(lean) * way);
        expect(Math.sign(head.roll)).toBe(Math.sign(lean) * way);
        expect(Math.abs(head.nod)).toBeLessThan(1e-9);
        expect(Math.hypot(head.x, head.z)).toBeLessThan(0.32);
        expect(Math.abs(head.roll)).toBeLessThan(0.2);
      }
    }
    // Looking out to the side of it, over is backwards and forwards.
    const [right, left] = [headUp(upOn({ lean: 0.8 }), OUT + Math.PI / 2)!, headUp(upOn({ lean: 0.8 }), OUT - Math.PI / 2)!];
    for (const { roll } of [right, left]) expect(Math.abs(roll)).toBeLessThan(1e-9);
    expect(right.nod).toBeCloseTo(-left.nod, 9);
    expect(headUp(upOn(), OUT)).toBeNull();
    expect(headUp(createRail(LINE), OUT)).toBeNull();
  });

  it('puts the arm down on the side that is going over, or that they put their weight', () => {
    for (const [facing, way] of [[OUT, 1], [BACK, -1]] as const) {
      expect(armsRound(upOn(), facing)).toBeCloseTo(0, 9);
      for (const [lean, weight] of [[0.7, 0], [0, 1], [1, 1]] as const) {
        const round = armsRound(upOn({ lean, weight }), facing);
        expect(Math.sign(round)).toBe(way);
        expect(Math.abs(round)).toBeLessThanOrEqual(1);
        expect(armsRound(upOn({ lean: -lean, weight: -weight }), facing)).toBeCloseTo(-round, 9);
        const wide = { fov: 60, aspect: 1.6 };
        const [right, left] = [armAt('right', wide, round, 1), armAt('left', wide, round, 1)];
        expect(Math.sign(left.hand[1] - right.hand[1])).toBe(way);
      }
    }
  });

  it.each([
    ['a phone on its side', 426, 240],
    ['a laptop', 384, 240],
    ['a phone', 188, 408],
    ['a small phone', 208, 370],
    ['a tablet', 240, 320],
  ] as const)('has both of those in the picture on %s, however far over they are', (_, width, tall) => {
    const aspect = width / tall;
    const camera = new THREE.PerspectiveCamera(lensFor('at-fire', aspect, false), aspect, 0.05, 10);
    camera.lookAt(0, 0, 1);
    const [lies] = [ARM_FROM_THE_PALM].map(([right, up, away]) => ({ right: new THREE.Vector3(-right, up, away), left: new THREE.Vector3(right, up, away) }));
    for (const round of [0, -0.6, 0.6, 1, -1]) {
      const things = (['right', 'left'] as const).map((side) => {
        const { hand, elbow } = armAt(side, camera, round, 1);
        const at = new THREE.Object3D();
        at.position.fromArray(hand);
        at.quaternion.setFromUnitVectors(lies![side], new THREE.Vector3().fromArray(elbow).sub(at.position).normalize());
        at.updateMatrixWorld(true);
        return { geometry: createOpenHandGeometry(0, side), world: at.matrixWorld, sheet: [HAND_SHEET, HAND_SHEET] as const };
      });
      const { what } = look(camera, width, tall, things);
      const seen = [0, 1].map((hand) => {
        let [count, left, right, top] = [0, Infinity, -Infinity, Infinity];
        what.forEach((thing, i) => {
          if (thing !== hand) return;
          const [x, y] = [i % width, Math.floor(i / width)];
          [count, left, right, top] = [count + 1, Math.min(left, x), Math.max(right, x), Math.min(top, y)];
        });
        return { count, left, right, top };
      });
      const [rightHand, leftHand] = [seen[0]!, seen[1]!];
      for (const { count } of seen) expect(count, `${round}`).toBeGreaterThan(width * tall * 0.004);
      // One out to either side, with the way ahead clear between them.
      expect(rightHand.left, `${round}`).toBeGreaterThan(width * 0.55);
      expect(leftHand.right, `${round}`).toBeLessThan(width * 0.45);
      // Neither of them over the sky any more than arms are, and the lower one is the one on the side that is going.
      expect(Math.min(rightHand.top, leftHand.top), `${round}`).toBeGreaterThan(tall * 0.12);
      if (round !== 0) expect(Math.sign(rightHand.top - leftHand.top)).toBe(Math.sign(round));
    }
  });

  it('has the soles of their feet on the top of it, and takes a moment to get them there and to get them down', () => {
    const rail = createRail(LINE);
    const { x, z } = offLine(LINE, 31, 1.3);
    const player: PlayerState = createPlayer(vec3(x, 0, z), OUT);
    const intent: MoveIntent = {};
    for (let t = 0; t < 1; t += SIM_DT) stepPlayer(player, world, intent, SIM_DT);
    const before = player.position.y;
    const { along, aside } = onLine(LINE, player.position.x, player.position.z);
    stepOnto(rail, 1, along, aside - LINE.gaugeM / 2);
    const heights: number[] = [];
    const go = (seconds: number): void => {
      for (let t = 0; t < seconds; t += SIM_DT) {
        stepRail(rail, { free: true, round: 0, pitch: 0, across: 0 }, SIM_DT, new Rng(4));
        if (rail.on !== null) intent.carried = feetUp(rail, world, level);
        stepPlayer(player, world, intent, SIM_DT);
        heights.push(player.position.y);
      }
    };
    go(1);
    expect(player.position.y).toBeCloseTo(railTop(level, along), 3);
    expect(Math.abs(onLine(LINE, player.position.x, player.position.z).aside - LINE.gaugeM / 2)).toBeLessThan(0.02);
    expect(player.position.y - before).toBeGreaterThan(RAIL_TOP_M - BALLAST.topM - 0.02);
    stepOff(rail);
    go(1);
    expect(rail.on).toBeNull();
    expect(player.position.y).toBeLessThan(railTop(level, along) - 0.1);
    // Never all at once.
    for (let i = 1; i < heights.length; i++) expect(Math.abs(heights[i]! - heights[i - 1]!)).toBeLessThan(LOCOMOTION.eyeHeight * 0.03);
  });

  it('looks along it from the first, and at where it goes, whichever way that was more nearly', () => {
    for (const on of [1, -1] as const) {
      for (const [facing, way] of [[OUT, 1], [OUT + 1.2, 1], [OUT - 1.2, 1], [BACK, -1], [BACK + 1.2, -1]] as const) {
        const [x, y, z] = downTheLine(upOn({ along: 50 }, on), facing, level);
        const { along, aside } = onLine(LINE, x, z);
        expect(along).toBeCloseTo(50 + way * 14, 6);
        expect(aside).toBeCloseTo((on * LINE.gaugeM) / 2, 6);
        expect(y).toBeCloseTo(railTop(level, along), 6);
      }
    }
  });
});

describe('the chair at the end of it', () => {
  const at = (away: number): PlayerState => {
    const { x, z } = offLine(LINE, -LINE_M - 1.35 + away, 0);
    return Object.assign(createPlayer(vec3(x, bedAt(level, -LINE_M) + BALLAST.topM, z), BACK), { seated: true });
  };

  it('is what they are sitting on when they sit down by it, and is not the log', () => {
    expect(onTheChair(at(0.8))).toBe(true);
    expect(onTheChair(at(2))).toBe(true);
    expect(onTheChair(at(4))).toBe(false);
    expect(onTheChair({ ...at(0.8), seated: false })).toBe(false);
    expect(onTheChair(Object.assign(createPlayer(vec3(-1.5, 0, 0.9)), { seated: true }))).toBe(false);
  });

  it('has their head over the seat of it, with none of the chair in front of them', () => {
    const head = headInChair(level);
    // What somebody's eyes are over a seat that is as high as a kitchen chair's.
    const over = head.y - (bedAt(level, -LINE_M) + BALLAST.topM + 0.467);
    expect(over).toBeGreaterThan(0.68);
    expect(over).toBeLessThan(0.84);
    const { ritual, wood, landmarks } = camp(HALT, 'camp-night');
    const trees = wood!.trees.map(({ x, y, z, tone }) => ({ x, y, z, tone, tallM: 9, crownM: 2 }));
    const back = standLandmarks({ environmentId: HALT, seed: world.seed, radius: world.radius, basin: world.basin, ground: level, level, trees, landmarks, leftHere: [] }).find(({ id }) => id === 'the-line-back')!;
    expect(ritual.rail).not.toBeNull();
    const group = new THREE.Object3D();
    group.position.set(back.x, back.y, back.z);
    group.rotation.y = Math.PI / 2 - back.rotation;
    group.updateMatrixWorld(true);
    // The chair and what it is standing on, and nothing that is behind them.
    const near = back.made.finish();
    const camera = new THREE.PerspectiveCamera(lensFor('at-fire', 426 / 240, false), 426 / 240, 0.05, 60);
    camera.position.set(head.x, head.y, head.z);
    const [x, y, z] = theRestOfIt(level);
    camera.lookAt(x, y, z);
    const { what } = look(camera, 426, 240, [{ geometry: near, world: group.matrixWorld, sheet: [LANDMARK_SHEET, LANDMARK_SHEET] }]);
    const [top, bottom] = [what.slice(0, 426 * 120), what.slice(426 * 130)];
    // Out over the end of the bank, with sky over that.
    expect(top.filter((thing) => thing !== -1).length).toBeLessThan(top.length * 0.02);
    expect(bottom.filter((thing) => thing !== -1).length).toBeGreaterThan(bottom.length * 0.1);
    const { along } = onLine(LINE, x, z);
    expect(along).toBeLessThan(-LINE_M - 40);
  });
});

it('changes nothing for somebody who never goes near it', () => {
  const ritual = evening('pine_hollow');
  for (let i = 0; i < 30; i++) stepRitual(ritual);
  expect(ritual.rail).toBeNull();
  expect(ritual.railEvents).toEqual([]);
});
