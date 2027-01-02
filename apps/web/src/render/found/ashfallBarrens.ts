/** What there is to find at Ashfall Barrens: under the bench by the tub, over it, and past the end of the line. */

import type { FindMaker, FindModel } from '../findMaker.js';
import { card, flat, lookingDown, paper, plume } from '../findParts.js';
import { write } from '../handwriting.js';
import { wood } from '../landmarkSheet.js';
import { LAST_STAKE, LEDGE, UNDER_BENCH } from '../measures.js';
import { blotches, fillCell, mix } from '../sheet.js';
import { add, cross, sub, unit, type Cell, type Point } from '../tubes.js';

/** The month of it, how many years ago that was, and how it was. */
const KEPT = [[5, 13, 'CLEAN'], [9, 12, 'ALGAE'], [10, 12, 'CLEAN'], [1, 9, 'FROZEN'], [4, 9, 'CLEAN'], [8, 5, 'ALGAE'], [9, 1, 'CLEAN']] as const;

/** One pencil, and one hand, and nobody's name. */
const whoKeepsIt: FindModel = {
  cells: {
    list: [84, 84, (put, cell, rng, { year }) => {
      paper(put, cell, rng, [210, 196, 164], { across: [41] });
      KEPT.forEach(([month, ago, how], i) => {
        const top = cell.y + 5 + i * 11;
        write(put, 'pencil', `${month}/${String((year - ago) % 100).padStart(2, '0')}`, cell.x + 6, top, rng);
        write(put, 'pencil', how, cell.x + 42, top, rng);
      });
    }],
    // The side of a box of something, which is what there was to write on.
    back: [28, 28, (put, cell, rng) => {
      const damp = blotches(rng, 9);
      fillCell(put, cell, (x, y) => mix([168, 132, 92], [104, 76, 54], damp(x, y) * 0.8 + (y % 4 === 0 ? 0.18 : 0)), () => 0.92 + rng.next() * 0.14);
    }],
    edge: [4, 4, flat([142, 110, 78])],
  },
  build: (f, { list, back, edge }) => {
    const { at, level } = lookingDown(UNDER_BENCH.down);
    // Flat up against the boards, held there by the leg, and then out, and over.
    f.part([[0.04, at(0.02, -0.012, -0.075), [level + Math.PI / 2, 0, 0]], [0.1, at(0.02, -0.018, -0.072), [level + Math.PI / 2, 0, 0.1]], [0.34, at(0.01, -0.02, 0.05), [level + Math.PI / 2, 0, 0.06]], [0.5, [0, -0.01, 0.05], [Math.PI, 0, 0.03]], [0.56, [0, 0, 0.05], [Math.PI, 0, 0.03]], [0.84, [0, 0, 0.04], [Math.PI * 2, 0, -0.03]], [1, [0, 0, 0.04], [Math.PI * 2, 0, -0.03]]], () => card(f, list!, back!, edge!, [0.12, 0.12], 0.0025));
  },
};

/** Like the others, and nothing like as new. */
const lastStake: FindModel = {
  cells: {
    side: [10, 120, (put, cell, rng) => {
      wood(put, cell, rng, [184, 172, 152], [112, 100, 86], { cracks: 3, knots: 0 });
      const [flakes, old] = [blotches(rng, 4), blotches(rng, 9)];
      // A yellow that nobody has sold for forty years, and about half of it.
      for (let y = 0; y < 66; y++) for (let x = 0; x < cell.w; x++) {
        if (flakes(x * 1.4, y * 0.5) < 0.2 + (y / 66) ** 3 * 0.6) continue;
        put(cell.x + x, cell.y + y, mix([222, 160, 62], [170, 110, 48], old(x, y)), 0.88 + rng.next() * 0.2);
      }
      // And split down from the top, by the same weather.
      for (let y = 0; y < 34; y++) put(cell.x + 6 - Math.floor(y / 14), cell.y + y, [58, 46, 38]);
    }],
    top: [6, 6, (put, cell, rng) => fillCell(put, cell, (x, y) => ((x + y) % 3 === 0 ? [92, 80, 68] : [150, 138, 120]), () => 0.9 + rng.next() * 0.2)],
  },
  build: (f, { side, top }) => {
    const { deep, high } = LAST_STAKE;
    f.slab({ at: [0, -deep / 2, 0], size: [0.07, high + deep, 0.06], yaw: 0.5, pitch: 0.07, roll: 0.13, top: top!, side: side!, end: side! });
  },
};

/** So many pieces to the front of the ledge, from one end of it round to the other. */
const ROUND_IT = 9;
type Edge = readonly Point[];
/** What stands up behind it: how far along, and how high it goes there. Nothing that tore ever tore evenly. */
const SPLINTERS = [
  [-0.168, 0.004], [-0.146, 0.05], [-0.112, 0.064], [-0.104, 0.047], [-0.05, 0.116], [-0.041, 0.07], [-0.008, 0.086], [0.03, 0.14], [0.038, 0.088], [0.074, 0.072], [0.108, 0.108], [0.115, 0.056], [0.146, 0.046], [0.168, 0.004],
] as const;

/** Once round the front of it, this far to either side and out to here, from as far back in the trunk as that. */
const round = (wide: number, from: number, to: number, up: (a: number) => number): Edge =>
  Array.from({ length: ROUND_IT + 1 }, (_, i): Point => {
    const a = (i / ROUND_IT - 0.5) * Math.PI;
    return [Math.sin(a) * wide, up(a), from + Math.max(0, Math.cos(a)) ** 1.2 * (to - from) * (1 + 0.05 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7 + 2))];
  });

/** From one edge to the next, with so much of the cell on it. What is `inside` it is the side that is not seen. */
function between(f: FindMaker, cell: Cell, one: Edge, next: Edge, inside: (at: Point) => Point, [top, foot]: readonly [number, number] = [0, 1]): void {
  const uv = (at: Point, down: number): Point => f.uv(cell.x + 0.5 + Math.min(1, Math.max(0, at[0] / 0.37 + 0.5)) * (cell.w - 1), cell.y + 0.5 + down * (cell.h - 1));
  for (let i = 0; i + 1 < one.length; i++) {
    const [a, b, c, d] = [one[i]!, one[i + 1]!, next[i + 1]!, next[i]!];
    f.triangle(a, b, c, uv(a, top), uv(b, top), uv(c, foot), inside(a));
    f.triangle(a, c, d, uv(a, top), uv(c, foot), uv(d, foot), inside(a));
  }
}

/**
 * A limb as thick as the tree tore out of it once, and what that left is as good
 * as a shelf. Everything on it shines, or did; and then there is the one that
 * is white, and brown down the side that was to the fire.
 */
const theLedge: FindModel = {
  cells: {
    torn: [44, 14, (put, cell, rng) => wood(put, cell, rng, [196, 192, 186], [112, 106, 102], { cracks: 6, knots: 0 })],
    bark: [44, 22, (put, cell, rng) => {
      const [plates, grey] = [blotches(rng, 4), blotches(rng, 8)];
      fillCell(put, cell, (x, y) => (plates(x, y * 0.6) > 0.62 ? [58, 42, 36] : mix([136, 96, 72], [150, 146, 142], Math.max(0, 1 - y / 9) * (0.5 + grey(x, y)))), () => 0.86 + rng.next() * 0.24);
    }],
    // Years of it: what came down off the tree, and what came down off the raven.
    floor: [40, 26, (put, cell, rng) => {
      const [deep, white] = [blotches(rng, 5), blotches(rng, 3)];
      fillCell(put, cell, (x, y) => mix([104, 84, 64], [54, 42, 34], deep(x, y)), () => 0.84 + rng.next() * 0.3);
      for (let i = 0; i < 30; i++) {
        const [x, y, a] = [rng.range(1, cell.w - 1), rng.range(1, cell.h - 1), rng.range(0, Math.PI)];
        for (let k = -3; k <= 3; k++) {
          const [px, py] = [Math.round(x + Math.cos(a) * k), Math.round(y + Math.sin(a) * k)];
          if (px >= 0 && py >= 0 && px < cell.w && py < cell.h) put(cell.x + px, cell.y + py, [146, 104, 66], 0.8 + rng.next() * 0.3);
        }
      }
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) if (y < 9 && white(x, y * 0.5) > 0.86) put(cell.x + x, cell.y + y, [206, 204, 194], 0.9 + rng.next() * 0.12);
    }],
    mallow: [40, 22, (put, cell, rng) => {
      const [skin, dust] = [blotches(rng, 5), blotches(rng, 3)];
      fillCell(put, cell, (x, y) => {
        // It was turned, and not for long enough.
        const toasted = 1 - Math.abs(x - cell.w / 2) / (cell.w * 0.24) + 0.5 * (skin(x, y) - 0.5) - (Math.abs(y - cell.h / 2) > cell.h * 0.34 ? 0.45 : 0);
        const brown = toasted <= 0 ? [250, 243, 228] as const : toasted < 0.35 ? [232, 190, 128] as const : toasted < 0.7 ? [192, 128, 66] as const : [132, 78, 42] as const;
        return dust(x, y) > 0.8 ? mix(brown, [120, 110, 100], 0.4) : brown;
      }, () => 0.95 + rng.next() * 0.08);
      // And somebody has had a go at it since, with a beak.
      for (const [x, y] of [[13, 9], [14, 9], [13, 10], [14, 10], [14, 11], [11, 13], [12, 13], [12, 14]] as const) put(cell.x + x, cell.y + y, [146, 128, 108]);
    }],
    foil: [26, 20, (put, cell, rng) => {
      const creases = Array.from({ length: 16 }, () => [rng.range(0, cell.w), rng.range(0, cell.h), rng.range(0.5, 1.1)] as const);
      fillCell(put, cell, (x, y) => {
        // Every bit of it faces some way of its own.
        const [, , k] = creases.reduce((near, one) => (Math.hypot(one[0] - x, one[1] - y) < Math.hypot(near[0] - x, near[1] - y) ? one : near));
        return [214 * k, 220 * k, 228 * k];
      }, () => 0.95 + rng.next() * 0.1);
    }],
    copper: [6, 6, (put, cell) => fillCell(put, cell, (x) => ([[196, 112, 64], [224, 146, 92], [170, 92, 52], [206, 124, 74], [150, 82, 48], [190, 108, 62]] as const)[x]!)],
    cap: [16, 16, (put, cell, rng) => {
      const worn = blotches(rng, 3);
      fillCell(put, cell, (x, y) => {
        const r = Math.hypot(x - 7.5, y - 7.5);
        const star = r < 1.6 + 2.6 * Math.max(0, Math.cos(Math.atan2(y - 7.5, x - 7.5) * 5 + Math.PI / 2)) ** 1.5;
        return worn(x, y) > 0.78 ? [150, 118, 96] : star || (r > 5.3 && r < 6.4) ? [240, 232, 210] : [184, 40, 36];
      }, () => 0.94 + rng.next() * 0.1);
    }],
    crimp: [26, 4, (put, cell, rng) => fillCell(put, cell, (x) => (x % 2 === 0 ? [206, 74, 62] : [104, 24, 24]), () => 0.9 + rng.next() * 0.2)],
    brass: [6, 12, (put, cell, rng) => fillCell(put, cell, (x, y) => ((y * 2 + x) % 4 < 2 ? [236, 196, 104] : [140, 100, 44]), () => 0.94 + rng.next() * 0.12)],
    slot: [8, 8, (put, cell, rng) => fillCell(put, cell, (x, y) => (Math.abs(x - y) < 1 ? [84, 58, 28] : [232, 194, 108]), () => 0.94 + rng.next() * 0.12)],
    needle: [4, 4, flat([156, 98, 52], 0.3)],
    feather: [14, 62, (put, cell, rng) => {
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) {
        const quill = Math.abs(x - 5.6) < (y > 46 ? 1.1 : 0.7);
        const gloss = (x + Math.floor(y * 0.45)) % 5 === 0;
        put(cell.x + x, cell.y + y, quill ? [122, 120, 124] : gloss ? [74, 84, 124] : [30, 30, 40], 0.9 + rng.next() * 0.2);
      }
    }],
  },
  build: (f, { torn, bark, floor, mallow, foil, copper, cap, crimp, brass, slot, needle, feather }) => {
    const { at, level } = lookingDown(LEDGE.down);
    const down: Point = [level, 0, 0];
    const middle = at(0, -0.045, 0);
    f.part([[0, middle, down], [1, middle, down]], () => {
      // The thickness of what tore, with the bark going back into the trunk under it, and the torn wood over that: low where they are, and not at all low behind.
      const lip = (by: number) => (a: number): number => 0.012 + 0.016 * Math.sin(a) ** 6 + 0.007 * Math.sin(a * 9 + 1) + by;
      const [foot, belly, outer, inner, bed] = [
        round(0.12, -0.16, -0.085, () => -0.088), round(0.172, -0.105, 0.072, lip(-0.034)), round(0.18, -0.1, 0.086, lip(-0.004)), round(0.17, -0.1, 0.074, lip(0.003)), round(0.155, -0.092, 0.062, () => 0.002),
      ];
      const wall = SPLINTERS.map(([x]): Point => [x, 0, -0.066 - 0.02 * (x / 0.168) ** 4]);
      const tips = SPLINTERS.map(([x, high], i): Point => [x + 0.07 * high, high, wall[i]![2] - high * 0.28]);
      const back = SPLINTERS.map(([x, high]): Point => [x, Math.min(0.1, high), -0.2]);
      const within = (): Point => [0, 0, -0.12];
      between(f, bark!, belly, foot, within, [0.5, 1]);
      between(f, bark!, outer, belly, within, [0, 0.5]);
      between(f, torn!, inner, outer, ([x, , z]) => [x, -1, z], [0, 0.2]);
      between(f, torn!, inner, bed, ([x, , z]) => [x * 3, -0.3, z * 3 + 0.3], [0.2, 0.5]);
      between(f, torn!, tips, wall, ([x, y]) => [x, y, -1]);
      between(f, torn!, back, tips, ([x]) => [x, -1, -0.1], [0.5, 1]);
      // And some of it goes on out past the bark.
      for (const [x, z, long, up] of [[-0.112, 0.02, 0.036, 0.006], [0.046, 0.072, 0.032, 0.002], [0.062, 0.066, 0.05, 0.012]] as const) {
        const tip: Point = [x * 1.1 + 0.014, 0.012 + up, z + long];
        for (const side of [-1, 1]) f.triangle([x, 0.016, z], [x + side * 0.005, 0.009, z + 0.002], tip, f.uv(torn!.x + 2, torn!.y + 1), f.uv(torn!.x + 6, torn!.y + 1), f.uv(torn!.x + 4, torn!.y + 12), [x - side * 0.05, -0.1, z]);
      }
      const onFloor = ([x, , z]: Point): Point => f.uv(floor!.x + 0.5 + (x / 0.34 + 0.5) * (floor!.w - 1), floor!.y + 0.5 + ((z + 0.095) / 0.165) * (floor!.h - 1));
      const all = [...bed, ...[...wall].reverse()];
      all.forEach((a, i) => {
        const b = all[(i + 1) % all.length]!;
        f.triangle(a, b, [0, -0.002, -0.01], onFloor(a), onFloor(b), onFloor([0, 0, -0.01]), [0, -1, 0]);
      });

      // Wire, wound twice round and not lying down, with the end of it over the edge.
      const wire: Point[] = Array.from({ length: 16 }, (_, i): Point => {
        const [a, wide] = [i * 0.84, 0.025 + 0.003 * Math.sin(i * 1.7)];
        return [0.1 - wide * Math.sin(a), 0.031 + wide * 1.08 * Math.cos(a), -0.055 + i * 0.0016];
      });
      wire.push([0.128, 0.05, -0.006], [0.148, 0.047, 0.022], [0.16, 0.022, 0.04]);
      const seen: Point = [0, Math.sin(LEDGE.down), Math.cos(LEDGE.down)];
      for (let i = 0; i + 1 < wire.length; i++) {
        const [a, b] = [wire[i]!, wire[i + 1]!];
        const off = unit(cross(sub(b, a), seen));
        const [l, r] = [-0.0017, 0.0017].map((k) => [add(a, off, k), add(b, off, k)] as const) as [readonly [Point, Point], readonly [Point, Point]];
        const ink = f.uv(copper!.x + 1 + (i % 4), copper!.y + 3);
        f.triangle(l[0], l[1], r[1], ink, ink, ink, add(a, seen, -1));
        f.triangle(l[0], r[1], r[0], ink, ink, ink, add(a, seen, -1));
      }

      // Its own, over the top of everything; and then out of the way.
      f.part([[0.06, [0.01, 0.046, 0.016], [-1.32, 0, 1.25]], [0.24, [-0.06, 0.09, 0.01], [-0.6, 0, 1]], [0.36, [-0.112, 0.052, -0.03], [-0.4, 0, 1.02]], [1, [-0.112, 0.052, -0.03], [-0.4, 0, 1.02]]], () => plume(f, feather!, 0.15));
      for (const [i, x, z, turn] of [[0, 0.02, 0.02, 0.4], [1, 0.06, 0.02, -0.5], [2, -0.03, 0.03, 1.3], [3, 0.08, 0.01, 0.9], [4, 0.04, 0.03, -1.2]] as const) {
        f.part([[0.16 + i * 0.03, [x, 0.03, z], [0, turn, 0.1]], [0.3 + i * 0.03, [x * 1.1, 0.008, 0.046 - 0.008 * i], [0, turn * 0.3, 0]], [1, [x * 1.1, 0.008, 0.046 - 0.008 * i], [0, turn * 0.3, 0]]], () => {
          for (const fork of [-1, 1]) f.panel([-0.03, 0.001, fork * 0.001], [0.058, 0, fork * 0.006], [0, 0, 0.0021], needle!, [1, 1], [0, -1, 0]);
        });
      }

      // A bottle cap, the right way up in the end.
      f.part([[0.34, [-0.006, 0.016, 0.032], [2.7, 0, 0.2]], [0.44, [-0.006, 0.03, 0.036], [1.6, 0, 0.1]], [0.52, [-0.006, 0.011, 0.034], [0.42, 0, -0.08]], [1, [-0.006, 0.011, 0.034], [0.42, 0, -0.08]]], () => {
        f.turned({ at: [0, 0, 0], profile: [[0.0158, -0.006], [0.0136, 0]], sides: 11, cell: crimp! });
        f.turned({ at: [0, 0, 0], profile: [[0.0136, 0], [0, 0.0012]], sides: 11, cell: cap!, flat: true });
      });
      // A screw, and nothing here that it is out of.
      f.part([[0.42, [0.09, 0.008, 0], [1.57, -0.3, 0]], [0.56, [0.066, 0.0065, 0.03], [1.57, 1.1, 2.4]], [1, [0.066, 0.0065, 0.03], [1.57, 1.1, 2.4]]], () => {
        f.turned({ at: [0, 0, 0], profile: [[0, -0.016], [0.0028, -0.008], [0.0032, 0.01], [0.0066, 0.0135]], sides: 6, cell: brass! });
        f.turned({ at: [0, 0, 0], profile: [[0.0066, 0.0135], [0, 0.0145]], sides: 6, cell: slot!, flat: true });
      });
      // The foil stands up in front of it, and then it does not.
      const sheet: Point[][] = [0, 1, 2, 3].map((j) => [0, 1, 2, 3, 4].map((i): Point => [(i - 2) * 0.0145 + 0.003 * Math.sin(j * 2.6 + i), (j - 1.5) * 0.0165 + 0.003 * Math.sin(i * 2.1), 0.0062 * Math.sin(i * 2.4 + j * 1.9) + 0.004 * Math.cos(i * 1.1 - j * 2.7)]));
      f.part([[0.5, [0.042, 0.03, -0.01], [-0.35, 0.1, 0.12]], [0.62, [0.01, 0.046, 0.006], [-0.7, 0.3, 0.3]], [0.74, [-0.068, 0.014, 0.014], [-1.12, 0.2, 0.5]], [1, [-0.068, 0.014, 0.014], [-1.12, 0.2, 0.5]]], () => {
        const uv = (i: number, j: number): Point => f.uv(foil!.x + 0.5 + (i / 4) * (foil!.w - 1), foil!.y + 0.5 + (1 - j / 3) * (foil!.h - 1));
        for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
          const [a, b, c, d] = [sheet[j]![i]!, sheet[j]![i + 1]!, sheet[j + 1]![i + 1]!, sheet[j + 1]![i]!];
          f.triangle(a, b, c, uv(i, j), uv(i + 1, j), uv(i + 1, j + 1), [0, 0, -1]);
          f.triangle(a, c, d, uv(i, j), uv(i + 1, j + 1), uv(i, j + 1), [0, 0, -1]);
        }
      });
      // And nobody had missed it.
      f.part([[0.7, [0.052, 0.0185, -0.036], [-2.4, 0.5, Math.PI / 2]], [0.9, [0.034, 0.0185, -0.016], [-1.02, 0.24, Math.PI / 2]], [1, [0.034, 0.0185, -0.016], [-1.02, 0.24, Math.PI / 2]]], () =>
        f.turned({ at: [0, -0.0165, 0], profile: [[0, 0], [0.0135, 0.0006], [0.0168, 0.005], [0.0165, 0.028], [0.013, 0.0325], [0, 0.033]], sides: 9, cell: mallow!, turn: Math.PI }));
    });
  },
};

export const ASHFALL_BARRENS: Readonly<Record<string, FindModel>> = {
  ab_who_keeps_the_tub: whoKeepsIt,
  ab_thirty_second_stake: lastStake,
  ab_ravens_shelf: theLedge,
};
