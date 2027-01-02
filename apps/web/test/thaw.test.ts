/**
 * The night the middle snowfield lets go.
 *
 * "A long grinding collapse high on the headwall, that goes on for eleven
 * seconds. Nothing reaches the bowl. In the morning the middle snowfield is a
 * different shape and there is a fan of fresh grey debris on the talus that was
 * not there." For a long time that was four words and nothing had moved.
 *
 * All of it is paint on the country behind the tarn, so these read the paint.
 */

import { describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';

import { Changing, STRIP, awayAt, bearingOfColumn, elevationOfRow, paintStrip, type PaintedStrip } from '../src/render/skyline.js';
import { skylineFor, type Skyline } from '../src/scene/skylines.js';
import { IS_SNOW, SETTLED_S, snowOn } from '../src/scene/thaw.js';
import { ROUND_FROM_THE_WATER } from '../src/scene/whence.js';
import { SEEDS, camp } from './camp.js';

const CIRQUE = 'meltwater_cirque';
const THAW = 'mc_the_thaw';
const { happens } = getEnvironment(CIRQUE)!.secrets.find(({ id }) => id === THAW)!;

function countryAt(seed: string, leftHere: readonly { readonly secretId: string }[] = []): Skyline {
  const { world, landmarks } = camp(CIRQUE, seed);
  return skylineFor(CIRQUE, { basin: world.basin, landmarks: landmarks as never, seed: world.seed, leftHere })!;
}

interface Wall {
  readonly tarn: number;
  readonly seed: number;
  /** As it has always been, and as it is every evening after. */
  readonly before: PaintedStrip;
  readonly after: PaintedStrip;
  /** What it is painted into, and what does that. */
  readonly strip: PaintedStrip;
  readonly changing: Changing;
}
const walls = new Map<string, Wall>();
function wallAt(seed: string): Wall {
  const known = walls.get(seed);
  if (known) return known;
  const { country, changes } = countryAt(seed);
  const before = paintStrip(country);
  const strip: PaintedStrip = { ...before, what: before.what.slice(), where: before.where.slice() };
  const { world } = camp(CIRQUE, seed);
  const made = { tarn: world.basin!.bearing, seed: world.seed, before, after: paintStrip(countryAt(seed, [{ secretId: THAW }]).country), strip, changing: new Changing(strip, changes!) };
  walls.set(seed, made);
  return made;
}

interface Dot {
  readonly column: number;
  readonly row: number;
  /** Round from the tarn, radians, and how high that is, metres, by how it was. */
  readonly turn: number;
  readonly high: number;
  readonly at: number;
}
/** Every dot of the land within so far of the middle of it. */
function dotsOf({ tarn, before }: Wall, within = 0.9): Dot[] {
  const dots: Dot[] = [];
  for (let column = 0; column < STRIP.width; column++) {
    const off = bearingOfColumn(column) - tarn;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    if (Math.abs(turn - ROUND_FROM_THE_WATER.middleSnow) > within) continue;
    for (let row = 0; row < STRIP.height; row++) {
      const at = (row * STRIP.width + column) * 4;
      if (before.what[at + 3]) dots.push({ column, row, turn, high: (before.where[at + 3]! / 255) ** 2 * 1600, at });
    }
  }
  return dots;
}
const pale = ({ what }: PaintedStrip, { at }: Dot): number => (what[at]! + what[at + 1]! + what[at + 2]!) / 765;
const differs = (a: PaintedStrip, b: PaintedStrip, { at }: Dot): boolean => [0, 1, 2, 3].some((i) => a.what[at + i] !== b.what[at + i] || a.where[at + i] !== b.where[at + i]);
const mean = (of: readonly number[]): number => of.reduce((sum, v) => sum + v, 0) / of.length;
/** That many seconds into it. */
function seen(wall: Wall, seconds: number, still = false): PaintedStrip {
  wall.changing.show(seconds, still);
  return wall.strip;
}

describe.each(SEEDS)('the middle snowfield (%s)', (seed) => {
  const wall = wallAt(seed);
  const dots = dotsOf(wall);

  it('is as it was until it goes, and from then on as it is every evening after', () => {
    expect(Buffer.from(seen(wall, 0).what).equals(Buffer.from(wall.before.what))).toBe(true);
    expect(Buffer.from(seen(wall, 0).where).equals(Buffer.from(wall.before.where))).toBe(true);
    for (const late of [SETTLED_S + 14, Infinity]) {
      expect(Buffer.from(seen(wall, late).what).equals(Buffer.from(wall.after.what)), `${late}`).toBe(true);
      expect(Buffer.from(seen(wall, late).where).equals(Buffer.from(wall.after.where)), `${late}`).toBe(true);
    }
    // There is no second time.
    expect(countryAt(seed, [{ secretId: THAW }]).changes).toBeUndefined();
  });

  it('is a different shape afterwards, and the two either side of it are not', () => {
    const snow = (high: [number, number], from: number, to: number): { of: number; gone: number } => {
      const field = dots.filter((dot) => dot.turn > from && dot.turn < to && dot.high > high[0] && dot.high < high[1] && snowOn(dot.turn, dot.high, wall.seed, false) > IS_SNOW);
      return { of: field.length, gone: field.filter((dot) => pale(wall.after, dot) < pale(wall.before, dot) - 0.15).length };
    };
    const middle = snow([200, 400], -0.1, 0.24);
    expect(middle.of).toBeGreaterThan(80);
    // A good part of it, and there is still a field there to be a different shape.
    expect(middle.gone / middle.of).toBeGreaterThan(0.33);
    expect(middle.gone / middle.of).toBeLessThan(0.85);
    for (const other of [snow([150, 400], -0.72, -0.34), snow([150, 400], 0.4, 0.82)]) {
      expect(other.of).toBeGreaterThan(80);
      expect(other.gone).toBe(0);
    }
  });

  it('is a grey fan on the talus by the morning, and that is as far as it gets', () => {
    const talus = dots.filter((dot) => dot.high < 90 && differs(wall.before, wall.after, dot));
    expect(talus.length).toBeGreaterThan(60);
    // It is fresh, and everything round it has been out in the weather since the ice went.
    expect(mean(talus.map((dot) => pale(wall.after, dot)))).toBeGreaterThan(mean(talus.map((dot) => pale(wall.before, dot))) + 0.12);
    // It gets wider as it goes down.
    const wide = (from: number, to: number): number => {
      const turns = talus.filter(({ high }) => high >= from && high < to).map(({ turn }) => turn);
      return Math.max(...turns) - Math.min(...turns);
    };
    expect(wide(35, 55)).toBeGreaterThan(wide(75, 90) * 1.5);
    // "Nothing reaches the bowl."
    for (const dot of dots.filter((one) => differs(wall.before, wall.after, one))) {
      expect(awayAt(wall.before, bearingOfColumn(dot.column), elevationOfRow(dot.row)), `${dot.turn.toFixed(2)} at ${dot.high.toFixed(0)} m`).toBeGreaterThan(140);
    }
  });

  it('leaves everything else alone, the edge of the sky as well', () => {
    for (const late of [3, 8, 12, 30]) {
      const now = seen(wall, late);
      for (let at = 3; at < now.what.length; at += 4) if (now.what[at] !== wall.before.what[at]) throw new Error(`the top of the land is somewhere else at ${late} s`);
      const far = dots.filter((dot) => Math.abs(dot.turn - ROUND_FROM_THE_WATER.middleSnow) > 0.26 && differs(now, wall.before, dot));
      expect(far, `${late} s`).toEqual([]);
    }
    expect(wall.after.skyline).toEqual(wall.before.skyline);
  });

  it('comes down from the top, one thing after another', () => {
    const lowest = (seconds: number): number => {
      const now = seen(wall, seconds);
      return Math.min(...dots.filter((dot) => differs(now, wall.before, dot)).map(({ high }) => high));
    };
    const down = [2, 4, 5, 6, 7].map(lowest);
    for (let i = 1; i < down.length; i++) expect(down[i]!, `${down.map(Math.round)}`).toBeLessThan(down[i - 1]!);
    // It is the field that goes first, and the talus that is last.
    expect(down[0]!).toBeGreaterThan(220);
    expect(down.at(-1)!).toBeGreaterThan(75);
    expect(lowest(12)).toBeLessThan(60);
  });

  it('stands a cloud over where it came down, and that goes', () => {
    const cloud = (seconds: number): number => {
      const now = seen(wall, seconds);
      return dots.filter((dot) => dot.high > 60 && dot.high < 180 && Math.abs(dot.turn - 0.07) > 0.06 && Math.abs(dot.turn - 0.07) < 0.2 && pale(now, dot) > pale(wall.before, dot) + 0.04).length;
    };
    const [none, much, less, over] = [6, 15, 36, SETTLED_S].map(cloud);
    expect(none!).toBeLessThan(much! * 0.1);
    expect(much!).toBeGreaterThan(200);
    expect(less!).toBeLessThan(much! * 0.6);
    expect(over!).toBeLessThan(much! * 0.1);
  });

  it('sends the picture of no more than where it is', () => {
    const spans = wall.changing.spans();
    const sent = new Uint8Array(wall.strip.what.length);
    for (const { start, count } of spans) {
      // A piece that goes over the end of a row is a piece of the next one.
      expect(Math.floor(start / 4 / STRIP.width)).toBe(Math.floor((start + count - 1) / 4 / STRIP.width));
      sent.fill(1, start, start + count);
    }
    for (const late of [3, 8, 12, 30, Infinity]) {
      const now = seen(wall, late);
      for (let i = 0; i < now.what.length; i++) if (!sent[i] && (now.what[i] !== wall.before.what[i] || now.where[i] !== wall.before.where[i])) throw new Error(`${i} is not sent`);
    }
    expect(spans.reduce((sum, { count }) => sum + count, 0) / sent.length).toBeLessThan(0.1);
  });
});

describe('the middle snowfield, for somebody who has asked for nothing to move', () => {
  it('goes, and a cloud comes, and nothing goes past', () => {
    const wall = wallAt('camp-night');
    const dots = dotsOf(wall, 0.3);
    /** How many dots are something quite different a tenth of a second later, at the worst of it. */
    const jumps = (still: boolean): number => {
      let most = 0;
      for (let s = 2; s < 20; s += 0.5) {
        const before = seen(wall, s, still);
        const was = dots.map((dot) => pale(before, dot));
        const now = seen(wall, s + 0.1, still);
        most = Math.max(most, dots.filter((dot, i) => Math.abs(pale(now, dot) - was[i]!) > 0.1).length);
      }
      return most;
    };
    expect(jumps(false)).toBeGreaterThan(60);
    expect(jumps(true)).toBeLessThan(40);
    expect(Buffer.from(seen(wall, Infinity, true).what).equals(Buffer.from(wall.after.what))).toBe(true);
  });
});

describe('what is said about it', () => {
  it('is said when the grinding is over, and while there is still something to see', () => {
    expect(happens!.toldAtS).toBeGreaterThan(12);
    expect(happens!.toldAtS).toBeLessThan(SETTLED_S / 2);
    // It is not to be missed by looking the other way: all of it can be heard.
    expect(happens!.seenS).toBeUndefined();
    expect(happens!.heard).toBeTruthy();
    expect(happens!.forS).toBeGreaterThan(SETTLED_S);
  });
});
