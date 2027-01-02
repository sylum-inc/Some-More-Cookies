/**
 * The other people at the fire, as they are put together and as they hold
 * themselves. Where they are is in `company.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import type { Point } from '../src/render/tubes.js';
import { Figure } from '../src/render/limbs.js';
import { THINGS, WRITTEN_M, buildPerson, looksOf, paintPerson, type Person, type Thing } from '../src/render/person.js';
import { Bearing, GESTURE_S, LETS_GO_S, bite, blinking, inTheirFrame, mouth, stridesAt, type Deed } from '../src/scene/poses.js';

const SOMEBODY = Array.from({ length: 40 }, (_, i) => `acct_${(i * 7919 + 13).toString(36)}`);
/** A handful of them, for what is the same for all of them but for how broad they are. */
const A_FEW = SOMEBODY.slice(0, 8);
/** As often as a pose is taken. */
const STEP = 1 / 13;

const STILL: Deed = {
  time: 40, own: 0.4, speed: 0, beat: 0, posture: 'standing', activity: 'idle', seat: 0, gesture: null, speaking: false,
  look: [0, 0], warm: false, at: null, fire: [1.7, 0.25, 0], lamp: false, pack: 0, mug: false,
};
const LOG = 0.365;
/** Everything anybody does, for as long as they do it. */
const DEEDS: Readonly<Record<string, Partial<Deed>>> = {
  standing: {},
  'standing at the fire': { warm: true, mug: true },
  walking: { speed: 1.45 },
  'walking backwards': { speed: 1.2 },
  'coming down the trail': { speed: 1.5, lamp: true, pack: 1 },
  'sitting on the log': { posture: 'seated', seat: LOG, warm: true, mug: true },
  'sitting on the ground': { posture: 'seated' },
  'lying down': { posture: 'lying' },
  'leaning on the log': { posture: 'lying', seat: LOG },
  'in the tub': { posture: 'soaking', seat: 0.12 },
  crouching: { posture: 'crouching' },
  calling: { posture: 'calling' },
  'at the binoculars': { posture: 'peering' },
  roasting: { activity: 'roasting', at: [0.92, 0.42, 0.05] },
  'at the stump': { activity: 'assembling', at: [0.62, 0.36, 0] },
  'at the machine': { activity: 'machine', at: [0.52, 1.02, 0.12] },
  eating: { activity: 'eating' },
  'eating on the log': { activity: 'eating', posture: 'seated', seat: LOG },
};

class Somebody {
  readonly bearing: Bearing;
  readonly corners: Float32Array;
  constructor(readonly person: Person) {
    this.bearing = new Bearing(new Figure(person));
    this.corners = new Float32Array(person.hide.position.length);
  }
  does(deed: Partial<Deed>, seconds = STEP): this {
    this.bearing.hold({ ...STILL, ...deed }, seconds);
    this.bearing.figure.write(this.corners);
    return this;
  }
  /** Where a joint is, or somewhere that goes along with it. */
  at(joint: string, place?: Point): Point {
    const { hide } = this.person;
    const j = hide.named[joint]!;
    return this.bearing.figure.at(j, place ?? hide.joints[j]!.at);
  }
  /** The lowest corner of what these joints carry, or of all of what there always is. */
  lowest(...joints: string[]): number {
    const { hide, all } = this.person;
    const of = new Set(joints.map((joint) => hide.named[joint]!));
    let least = Infinity;
    for (let i = 0; i < all; i++) if (!joints.length || of.has(hide.goesWith[i]!)) least = Math.min(least, this.corners[i * 3 + 1]!);
    return least;
  }
}
const far = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const somebody = (name: string): Somebody => new Somebody(buildPerson(looksOf(name)));

describe('who somebody is', () => {
  it('is the same person every time, for the same account', () => {
    for (const name of A_FEW) {
      expect(looksOf(name)).toEqual(looksOf(name));
      expect(paintPerson(looksOf(name))).toEqual(paintPerson(looksOf(name)));
      expect(buildPerson(looksOf(name)).hide.position).toEqual(buildPerson(looksOf(name)).hide.position);
    }
  });

  it('is nobody else at the fire', () => {
    const at = (name: string): string => {
      const { hat, cut, top, cloth, skin, legInk } = looksOf(name);
      return JSON.stringify([hat, cut, top, cloth, skin, legInk]);
    };
    expect(new Set(SOMEBODY.map(at)).size).toBeGreaterThan(SOMEBODY.length - 2);
    // What can be told from over the other side of a fire: what is on their head, and what they have on.
    const across = (name: string): string => JSON.stringify([looksOf(name).hat, looksOf(name).top, looksOf(name).cloth]);
    let alike = 0;
    for (let i = 0; i < SOMEBODY.length; i++) for (let j = 0; j < i; j++) if (across(SOMEBODY[i]!) === across(SOMEBODY[j]!)) alike++;
    expect(alike / ((SOMEBODY.length * (SOMEBODY.length - 1)) / 2)).toBeLessThan(0.05);
  });

  it('is as tall as people are, and all of every one of them is there', () => {
    for (const name of SOMEBODY) {
      const { looks, hide, bulk, all, things } = buildPerson(looksOf(name));
      expect(looks.tall).toBeGreaterThan(1.55);
      expect(looks.tall).toBeLessThan(1.92);
      expect(hide.position.length).toBe(hide.goesWith.length * 3);
      expect(hide.position.every(Number.isFinite)).toBe(true);
      expect(all / 3, `${name} costs`).toBeLessThan(1000);
      expect(bulk / 3, 'and their shadow').toBeLessThan(550);
      // The things they might have come after everything they always have, one after another and none of them empty.
      let from = all;
      for (const thing of THINGS) {
        expect(things[thing][0], thing).toBe(from);
        expect(things[thing][1], thing).toBeGreaterThan(from);
        from = things[thing][1];
      }
      expect(from).toBe(hide.goesWith.length);
    }
  });
});

describe('how somebody holds themselves', () => {
  it('is in one piece and on top of the ground, whatever they are doing and for however long', () => {
    for (const [doing, deed] of Object.entries(DEEDS)) {
      for (const name of A_FEW) {
        const one = somebody(name);
        for (let n = 0; n < 60; n++) {
          const time = n * 1.37;
          one.does({ ...deed, time, own: looksOf(name).own, beat: (deed.speed ?? 0) * n * 0.31 }, n ? 0.6 : 3);
          expect(one.corners.every(Number.isFinite), doing).toBe(true);
          // A heel gives a little, and so does the bottom of a coat.
          expect(one.lowest('root', 'legR', 'legL', 'kneeR', 'kneeL', 'shinR', 'shinL', 'footR', 'footL', 'handR', 'handL', 'head'), `${name} ${doing} at ${time.toFixed(1)}`).toBeGreaterThan(-0.025);
          expect(one.lowest(), `${name} ${doing} at ${time.toFixed(1)}`).toBeGreaterThan(-0.045);
          // Everything is still joined on.
          for (const [end, on, most] of [['head', 'chest', 0.5], ['handR', 'chest', 0.95], ['handL', 'chest', 0.95], ['footR', 'root', 1.1], ['footL', 'root', 1.1]] as const) expect(far(one.at(end), one.at(on)), `${doing}: ${end}`).toBeLessThan(most);
        }
      }
    }
  });

  it('sits on the log, and not in it or over it', () => {
    for (const name of A_FEW) {
      const one = somebody(name).does(DEEDS['sitting on the log']!, 3);
      const sat = one.lowest('root');
      expect(sat).toBeGreaterThan(LOG - 0.05);
      expect(sat).toBeLessThan(LOG);
      // With both feet on the ground in front of it.
      for (const foot of ['footR', 'footL']) {
        expect(one.lowest(foot)).toBeCloseTo(0, 2);
        expect(one.at(foot)[0]).toBeGreaterThan(0.3);
      }
    }
  });

  it('leans on the log with the small of their back on the ground and their shoulders over the top of it', () => {
    const one = somebody(A_FEW[0]!).does(DEEDS['leaning on the log']!, 3);
    expect(one.lowest('root')).toBeLessThan(0.03);
    // `company.ts` puts them 0.4 m in front of the middle of it, and near the top of it the bark is a tenth of a metre from there.
    const { bulk } = one.person;
    let back = Infinity;
    for (let i = 0; i < bulk * 3; i += 3) if (Math.abs(one.corners[i + 1]! - 0.35) < 0.04 && Math.abs(one.corners[i + 2]!) < 0.2) back = Math.min(back, one.corners[i]!);
    expect(back).toBeGreaterThan(-0.36);
    expect(back).toBeLessThan(-0.24);
    expect(one.at('chest')[1]).toBeGreaterThan(LOG);
    // Their face to the sky, and not to the fire.
    expect(one.bearing.figure.turned(one.person.hide.named['head']!, [1, 0, 0])[1]).toBeGreaterThan(0.55);
  });

  it('walks without sliding, with one foot down at any time and neither of them through the ground', () => {
    for (const speed of [0.7, 1.45, 2.1]) {
      const one = somebody(A_FEW[1]!);
      const every = 1 / 60;
      let beat = 0;
      let was: Record<string, Point> | null = null;
      let slid = 0;
      let gone = 0;
      for (let n = 0; n < 240; n++) {
        beat += stridesAt(speed) * every;
        one.does({ speed, beat, time: n * every }, n ? every : 3);
        const feet = { footR: one.at('footR'), footL: one.at('footL') };
        const down = (['footR', 'footL'] as const).filter((foot) => one.lowest(foot) < 0.02);
        expect(down.length, `at ${beat.toFixed(2)} strides, at ${speed} m/s`).toBeGreaterThan(0);
        // Whichever is flat on the ground stays where it is while the rest of them goes over it.
        if (was && n > 30) {
          const least = Math.min(...down.map((foot) => Math.abs(feet[foot][0] - was![foot]![0] + speed * every)));
          slid += least;
          gone += speed * every;
        }
        was = feet;
      }
      expect(slid / gone, `slides at ${speed} m/s`).toBeLessThan(0.2);
    }
  });

  it('gets to what it is doing with its hands', () => {
    const MOUTH: Point = [0.0885, 1.566, 0];
    for (const name of A_FEW) {
      const one = somebody(name);
      const { own } = looksOf(name);
      // One of these goes all the way to their mouth, and down again.
      const fed = Array.from({ length: 80 }, (_, n) => {
        const time = 40 + n * STEP;
        one.does({ activity: 'eating', time, own }, n ? STEP : 3);
        const [from, to] = one.person.things.smore;
        let off = Infinity;
        for (let i = from; i < to; i++) off = Math.min(off, far([one.corners[i * 3]!, one.corners[i * 3 + 1]!, one.corners[i * 3 + 2]!], one.at('head', MOUTH)));
        return { up: bite({ time, own }), off };
      });
      expect(Math.min(...fed.map(({ off }) => off)), `${name} eating`).toBeLessThan(0.05);
      expect(Math.max(...fed.map(({ off }) => off))).toBeGreaterThan(0.3);
      // A wave is over their head, and to one side of it, and it goes to and fro.
      const waved = Array.from({ length: 26 }, (_, n) => one.does({ gesture: { kind: 'wave', since: n * STEP } }).at('tipsR'));
      expect(Math.max(...waved.map(([, y]) => y))).toBeGreaterThan(1.75);
      const across = waved.slice(8).map(([, , z]) => z);
      expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.12);
      // And somebody on the log waves from there, and not from where they would be standing.
      const sat = Array.from({ length: 13 }, (_, n) => one.does({ ...DEEDS['sitting on the log'], gesture: { kind: 'wave', since: n * STEP } }, n ? STEP : 3).at('tipsR'));
      expect(Math.max(...sat.map(([, y]) => y))).toBeLessThan(1.5);
    }
  });

  it('holds the stick towards the end of it', () => {
    for (const at of [[0.92, 0.42, 0.05], [0.8, 0.3, -0.2], [1.1, 0.6, 0.25]] as const) {
      const one = somebody(A_FEW[2]!).does({ activity: 'roasting', at }, 3);
      const fist = one.at('handR', one.person.grip);
      expect(far(fist, at), 'as long as a stick can be').toBeLessThan(0.95);
      expect(far(fist, at)).toBeGreaterThan(0.35);
      expect(fist[1]).toBeGreaterThan(at[1]);
      // Down on one knee, and no other part of them.
      expect(one.lowest('kneeR')).toBeLessThan(0.03);
      expect(one.lowest('kneeL')).toBeGreaterThan(0.3);
      expect(one.lowest('root')).toBeGreaterThan(0.2);
    }
  });

  it('throws a stick that goes from their hand to the fire', () => {
    const fire: Point = [1.7, 0.25, 0.3];
    const one = somebody(A_FEW[3]!);
    const { grip } = one.person;
    const flown: Point[] = [];
    for (let since = 0; since < GESTURE_S.toss_stick; since += STEP / 2) {
      one.does({ gesture: { kind: 'toss_stick', since }, fire }, STEP / 2);
      const out = one.bearing.has.twig > 0;
      if (since < LETS_GO_S - 0.02) expect(far(one.at('twig', grip), one.at('handR', grip)), `in their hand at ${since.toFixed(2)}`).toBeLessThan(0.02);
      else if (out) flown.push(one.at('twig', grip));
    }
    expect(flown.length).toBeGreaterThan(6);
    expect(far(flown.at(-1)!, fire)).toBeLessThan(0.2);
    expect(Math.max(...flown.map(([, y]) => y))).toBeGreaterThan(1.1);
    expect(one.bearing.has.twig, 'and then it is the fire that has it').toBe(0);
  });

  it('gets from anything to anything else without a jump, and takes as long over it as people do', () => {
    const one = somebody(A_FEW[4]!);
    const order = Object.keys(DEEDS);
    for (const from of order) {
      for (const to of order) {
        let beat = 0;
        const step = (deed: Partial<Deed>, n: number): Float32Array => {
          // Nobody goes anywhere until they are up.
          const speed = one.bearing.down ? 0 : (deed.speed ?? 0);
          beat += STEP * stridesAt(speed);
          return one.does({ ...deed, speed, time: n * STEP, beat }).corners.slice(0, one.person.all * 3);
        };
        let was: Float32Array = new Float32Array();
        for (let n = 0; n < 16; n++) was = step(DEEDS[from]!, n);
        for (let n = 16; n < 34; n++) {
          const now = step(DEEDS[to]!, n);
          expect(now.every(Number.isFinite), `${from}, and then ${to}`).toBe(true);
          let most = 0;
          for (let i = 0; i < now.length; i += 3) most = Math.max(most, Math.hypot(now[i]! - was[i]!, now[i + 1]! - was[i + 1]!, now[i + 2]! - was[i + 2]!));
          expect(most, `${from}, and then ${to}, after ${n - 15}`).toBeLessThan(0.7);
          was = now;
        }
      }
    }
    // Flat on their back, and then on their feet, which nobody does in less than half a second.
    one.does(DEEDS['lying down']!, 5);
    let up = 0;
    while (one.at('head')[1] < 1.45 && up < 40) {
      one.does({});
      up++;
    }
    expect(up * STEP).toBeGreaterThan(0.5);
    expect(up * STEP).toBeLessThan(1.6);
  });

  it('has only what they are using about them', () => {
    const one = somebody(A_FEW[5]!);
    const has = (deed: Partial<Deed>): Thing[] => THINGS.filter((thing) => one.does(deed, 1).bearing.has[thing] > 0);
    expect(has({})).toEqual([]);
    expect(has({ pack: 1, lamp: true, speed: 1.5 })).toEqual(['lamp', 'pack']);
    expect(has({ activity: 'eating' })).toEqual(['smore']);
    expect(has({ gesture: { kind: 'photograph', since: 1 } })).toEqual(['camera']);
    expect(has({ gesture: { kind: 'toss_stick', since: 0.2 } })).toEqual(['twig']);
    // Somebody who has brought a mug has it in their hand now and then, and never with something else in that hand.
    const times = Array.from({ length: 60 }, (_, n) => ({ time: n * 7.1, warm: true, mug: true }));
    expect(times.some((deed) => has(deed).includes('mug'))).toBe(true);
    expect(times.some((deed) => has({ ...deed, lamp: true }).includes('mug'))).toBe(false);
    expect(times.some((deed) => has({ ...deed, mug: false }).includes('mug'))).toBe(false);
  });

  it('looks where it is told to, and shuts its eyes and opens its mouth', () => {
    const one = somebody(A_FEW[6]!);
    for (const [round, up] of [[0, 0], [0.9, 0.2], [-0.7, -0.4]] as const) {
      const [x, y, z] = one.does({ look: [round, up] }, 3).bearing.figure.turned(one.person.hide.named['head']!, [1, 0, 0]);
      expect(Math.atan2(z, x)).toBeCloseTo(round, 1);
      expect(Math.asin(y)).toBeCloseTo(up, 1);
    }
    const times = Array.from({ length: 4000 }, (_, n) => n / 60);
    const shut = times.filter((time) => blinking({ time, own: 0.3 })).length / times.length;
    expect(shut).toBeGreaterThan(0.015);
    expect(shut).toBeLessThan(0.08);
    const quiet = { own: 0.3, activity: 'idle', posture: 'standing', speaking: false } as const;
    expect(times.every((time) => mouth({ ...quiet, time }) === 0)).toBe(true);
    expect(times.some((time) => mouth({ ...quiet, speaking: true, time }) > 0.5)).toBe(true);
    // Chewing or talking or neither, it is never open inwards.
    for (const activity of ['idle', 'eating'] as const) expect(times.every((time) => mouth({ ...quiet, activity, time }) >= 0)).toBe(true);
  });

  it('finds a place in the world from where they stand', () => {
    // Facing south from two metres north of it, what is to the west of the fire is on their right.
    const [ahead, up, right] = inTheirFrame({ x: -0.5, y: 0.4, z: 0 }, { x: 0, y: 0.1, z: -2 }, Math.PI / 2, 1);
    expect([ahead, up, right].map((v) => +v.toFixed(6))).toEqual([2, 0.3, 0.5]);
    expect(inTheirFrame({ x: 2, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 2)[0]).toBeCloseTo(1);
    expect(WRITTEN_M).toBeCloseTo(1.75);
  });
});
