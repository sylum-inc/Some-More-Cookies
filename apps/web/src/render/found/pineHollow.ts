/** What there is to find at Pine Hollow: under the table, under the stone that wobbles, and in the dead one of two trees. */

import { lerp, type Rng } from '@somemore/sim';
import { BAG_BLUE, COCOA, COCOA_LABEL, CREAM, OXBLOOD } from '../bench.js';
import { type FindModel, type Stage } from '../findMaker.js';
import { INK, card, carved, letters, paper, penned, photograph } from '../findParts.js';
import { metal } from '../landmarkSheet.js';
import { SNAG } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import { add, type Cell, type Point } from '../tubes.js';
import { IN_FRONT, UNDERSIDE, board, boardsUnder, underside } from './tables.js';

/** Two lobes and a point, for between two people. */
const HEART = ['.#.#.', '#####', '#####', '.###.', '..#..'] as const;

/** Crouched under a picnic table: everybody who ever sat at it, and the same two of them four times. */
const carvedInitials: FindModel = {
  cells: {
    under: [...UNDERSIDE, (put, cell, rng) => {
      boardsUnder(put, cell, rng, [158, 124, 86], [110, 82, 58], 3);
      // Each on a board, as anybody would who had to do it with their arms over their head.
      const on = (i: number, text: string, aside: number, down: number, how: Partial<Parameters<typeof carved>[5]> = {}): void => carved(put, cell, text, board(i) + aside, IN_FRONT + down, { rng, ...how });
      const old = { deep: [84, 62, 46] as Ink, lit: [164, 132, 94] as Ink };
      for (const [i, text, aside, down] of [
        [0, 'BL', 3, 9], [0, 'R', 18, 27], [0, 'JO', 9, 44], [0, '88', 5, 66], [0, 'MC', 14, 84], [0, 'KT', 4, 106], [0, 'DAN', 7, 119],
        [1, 'SAL', 4, 3], [1, 'W', 20, 58], [1, 'PJ', 10, 104], [1, '93', 6, 120],
        [2, 'TK', 5, 2], [2, '77', 15, 15], [2, 'LOU', 7, 35],
        [3, 'AB', 12, 5], [3, 'G', 5, 61], [3, 'NED', 7, 75], [3, '54', 14, 91], [3, 'V', 6, 109],
        [4, 'HH', 12, 8], [4, 'J', 4, 26], [4, 'S', 20, 33], [4, '79', 8, 50], [4, 'EW', 13, 72], [4, 'TOM', 6, 96], [4, 'RAY', 9, 113],
      ] as const) on(i, text, aside, down, old);
      HEART.forEach((row, y) => [...row].forEach((each, x) => each === '#' && put(cell.x + board(4) + 13 + x, cell.y + IN_FRONT + 62 + y, old.deep)));
      // Always the two of them, and always cut the same way.
      for (const [i, when, down] of [[1, '61', 30], [3, '64', 34], [2, '69', 54], [1, '75', 78]] as const) {
        on(i, 'EM+JR', 2, down);
        on(i, when, 9, down + 11);
      }
      // And then not. It is the palest, because it is the newest, and it took the longest.
      const alone = { deep: [62, 42, 30] as Ink, lit: [222, 186, 140] as Ink, tall: 1.5, shaky: true };
      on(2, 'EM', 10, 90, alone);
      on(2, '08', 10, 107, alone);
    }],
  },
  build: (f, { under }) => underside(f, under!),
};

/** What is in it: the place they are in, as it was, and what it says to do. */
const TIN = [0.2, 0.05, 0.124] as const;

const creekTin: FindModel = {
  cells: {
    side: [48, 12, (put, cell, rng) => {
      metal(put, cell, rng, [74, 92, 74], { rust: 0.42, runs: 6 });
      for (let x = 6; x < 42; x++) if (rng.chance(0.86)) put(cell.x + x, cell.y + 3, [188, 176, 132]);
    }],
    lid: [48, 30, (put, cell, rng) => {
      metal(put, cell, rng, [74, 92, 74], { rust: 0.36, runs: 2 });
      // An oval on it that used to have a picture in it, and the place where it was trodden on.
      for (let y = 0; y < 30; y++) for (let x = 0; x < 48; x++) {
        const d = Math.hypot((x - 24) / 19, (y - 15) / 11);
        if (d < 1 && rng.chance(0.9)) put(cell.x + x, cell.y + y, d > 0.88 ? [196, 182, 134] : [132, 74, 52], 0.9 + rng.next() * 0.16);
        const dent = Math.hypot((x - 36) / 9, (y - 21) / 7);
        if (dent < 1) put(cell.x + x, cell.y + y, y < 21 ? [40, 48, 42] : [134, 142, 120], 0.94 + rng.next() * 0.1);
      }
      letters(put, cell, 'OAT', 15, 7, [214, 200, 156], rng, 0.1);
      letters(put, cell, 'CAKES', 9, 16, [214, 200, 156], rng, 0.1);
    }],
    inside: [56, 34, (put, cell, rng) => {
      metal(put, cell, rng, [150, 148, 132], { rust: 0.12, runs: 5 });
      // Rust from the edges in, where it was shut wet.
      const eaten = blotches(rng, 5);
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) {
        const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
        const k = eaten(x, y) * 1.1 - edge * 0.13;
        if (k > 0.3) put(cell.x + x, cell.y + y, mix([126, 74, 48], [84, 50, 38], Math.min(1, k)), 0.88 + rng.next() * 0.2);
      }
    }],
    photo: [46, 36, (put, cell, rng) => photograph(put, cell, rng, (x, y, wide, high) => {
      const ground = high * 0.62;
      const trunk = [2, 8, 15, 27, 34].some((at, i) => x >= at && x < at + 1 + (i % 2) * 2);
      // The ring of it is round stones as big as a head, and not what is there now.
      const ring = Math.hypot((x - wide * 0.52) / 9, (y - high * 0.8) / 4);
      if (ring < 0.5 && y < high * 0.82) return y > high * 0.72 ? [226, 120, 46] : [240, 190, 96];
      if (ring < 1.15 && ring > 0.68) return (x + y) % 4 === 0 ? [96, 92, 88] : [176, 168, 156];
      if (y > ground) return mix([142, 94, 62], [112, 74, 52], (y * 7 + x * 3) % 5 / 5);
      if (trunk) return [72, 54, 46];
      return y < high * 0.3 ? [176, 186, 160] : [92, 112, 84];
    })],
    note: [64, 40, (put, cell, rng) => {
      paper(put, cell, rng, [214, 208, 184], { down: [31], across: [19] });
      penned(put, cell, 'pencil', ['if you find', 'this, put', 'it back.'], 6, rng);
    }],
    ticket: [16, 30, (put, cell, rng) => {
      paper(put, cell, rng, [206, 138, 86]);
      letters(put, cell, 'BUS', 0, 3, INK, rng, 0.06);
      for (let y = 15; y < 26; y += 3) for (let x = 3; x < 13; x++) if (rng.chance(0.8)) put(cell.x + x, cell.y + y, [92, 52, 40]);
      for (let y = 1; y < 30; y += 3) put(cell.x, cell.y + y, INK);
    }],
  },
  build: (f, { side, lid, inside, photo, note, ticket }) => {
    const [w, h, d] = TIN;
    // Lying flat under the stone, with one end of it showing; and then out, and up where it can be seen into.
    f.part([[0.03, [0.02, 0.002, -0.122], [0.624, 0.5, 0]], [0.07, [0.012, -0.004, -0.11], [0.624, 0.42, 0]], [0.15, [0.01, -0.07, 0.014], [0.624, 0.3, -0.04]], [0.3, [0, -0.07, 0.06], [0.5, 0, 0]], [1, [0, -0.075, 0.06], [0.46, 0, 0]]], () => {
      const wall = (at: Point, size: Point): void => f.slab({ at, size, top: inside!, side: side!, end: side! });
      wall([0, h / 2, d / 2], [w, h, 0.004]);
      wall([0, h / 2, -d / 2], [w, h, 0.004]);
      for (const s of [-1, 1]) wall([(s * w) / 2, h / 2, 0], [0.004, h, d]);
      f.slab({ at: [0, 0.002, 0], size: [w, 0.004, d], top: inside! });
      f.part([[0.34, [0, h, -d / 2]], [0.47, [0, h, -d / 2], [-1.75, 0, 0]], [1, [0, h, -d / 2], [-1.8, 0, 0]]], () => {
        // What is painted on it is only on the outside of it.
        const [lw, ld] = [w + 0.008, d + 0.008];
        f.slab({ at: [0, 0.005, d / 2], size: [lw, 0.01, ld], top: inside!, side: side! });
        f.panel([-lw / 2, 0.0106, d / 2 - ld / 2], [lw, 0, 0], [0, 0, ld], lid!, [1, 1], [0, -1, 0]);
      });
      const comesOut = (from: number, lies: Point, at: Point, turn: Point, build: () => void): void =>
        f.part([[from, lies, [-1.5, 0, 0]], [from + 0.13, add(lies, [0, 0.07, 0.01]), [-1, 0, turn[2] / 2]], [from + 0.24, at, turn], [1, at, turn]], build);
      comesOut(0.46, [-0.04, 0.016, 0], [-0.066, 0.108, 0.028], [-0.42, 0.06, 0.07], () => card(f, photo!, note!, note!, [0.118, 0.092]));
      comesOut(0.52, [0.02, 0.02, 0], [0.012, 0.118, 0.012], [-0.42, 0, -0.1], () => card(f, ticket!, ticket!, ticket!, [0.036, 0.07]));
      comesOut(0.6, [0.03, 0.026, 0], [0.072, 0.094, 0.046], [-0.42, -0.05, -0.06], () => card(f, note!, note!, note!, [0.128, 0.08]));
    });
  },
};

/** And shut again, somewhere that it does not have to be looked for. */
const tinPutBack: FindModel = {
  cells: { side: creekTin.cells['side']!, lid: creekTin.cells['lid']! },
  build: (f, { side, lid }) => {
    const [w, h, d] = TIN;
    f.slab({ at: [0, h / 2, 0], size: [w, h, d], top: side!, lies: true });
    f.slab({ at: [0, h + 0.003, 0], size: [w + 0.008, 0.014, d + 0.008], top: lid!, side: side!, lies: true });
  },
};

/**
 * The side of the trunk that has split, up and down from the middle of what there
 * is to look at: from where to where the trunk itself leaves that to this, half of
 * how wide it is at each end, how far out it is from the wood that it goes over, and
 * how far past both corners and both ends of that.
 */
const SIDE = {
  from: SNAG.rings[1][0] - SNAG.split.up - 0.015,
  to: SNAG.rings[2][0] - SNAG.split.up + 0.015,
  half: [SNAG.rings[1][1] / 2 + 0.003, SNAG.rings[2][1] / 2 + 0.003],
  out: 0.005,
  past: 0.15,
} as const;
/** And the opening in it, from the bottom up: how high, and where the left and the right of it are. */
const OPENING = [[-0.155, -0.004, -0.004], [-0.1, -0.038, 0.032], [-0.01, -0.056, 0.053], [0.09, -0.047, 0.05], [0.19, -0.024, 0.03], [0.3, 0.004, 0.004]] as const;
/** How far across and how far down the wood of it a dot of that is, metres. Grain goes up and down, and can be longer than it is wide. */
const GRAIN = [0.0036, 0.0088] as const;
/** Where the edge of the opening is, at this height: on the left, or on the right. */
function edgeAt(y: number, side: 1 | 2): number | null {
  const above = OPENING.findIndex(([up]) => up > y);
  if (above < 1) return null;
  const [a, b] = [OPENING[above - 1]!, OPENING[above]!];
  return a[side] + ((b[side] - a[side]) * (y - a[0])) / (b[0] - a[0]);
}

/** Bare, and grey, and cracked along the way it grew. */
function bareWood(put: Put, cell: Cell, rng: Rng): void {
  const wander = [rng.range(0, 6), rng.range(0, 6)] as const;
  const streaks = Array.from({ length: cell.w + 12 }, () => rng.next());
  const cracks = Array.from({ length: 7 }, () => ({ x: rng.range(2, cell.w - 2), from: rng.range(-0.3, 0.7), long: rng.range(0.25, 0.6) }));
  fillCell(put, cell, (x, y) => {
    const t = y / cell.h;
    const along = x + 4 + Math.sin(t * 5 + wander[0]) * 2.2 + Math.sin(t * 11 + wander[1]) * 0.9;
    if (cracks.some((crack) => Math.abs(along - 4 - crack.x) < 0.6 && t > crack.from && t < crack.from + crack.long)) return [58, 51, 46];
    const near = streaks[Math.floor(along)]! * 0.65 + streaks[Math.floor(along / 3)]! * 0.35;
    const wood = mix([100, 94, 87], [172, 165, 154], near);
    // Weathered darker round the hole, and a crack that goes on from both ends of it.
    const [across, up] = [(x + 0.5) * GRAIN[0] - (cell.w * GRAIN[0]) / 2, SIDE.to + SIDE.past - (y + 0.5) * GRAIN[1]];
    const [left, right] = [edgeAt(up, 1), edgeAt(up, 2)];
    if (left === null || right === null) return Math.abs(across - OPENING[0][1] - Math.sin(up * 30) * 0.003) < 0.0034 ? [38, 32, 28] : wood;
    const off = Math.max(left - across, across - right);
    return off < 0.004 ? [70, 57, 46] : off < 0.011 ? mix(wood, [98, 80, 62], 0.55) : wood;
  }, () => 0.95 + rng.next() * 0.1);
}

/** A cone, shut: scale over scale, all the way round and up it. */
const scales = (pale: Ink, mid: Ink) => (put: Put, cell: Cell, rng: Rng): void => fillCell(put, cell, (x, y) => {
  const row = Math.floor(y / 3);
  const [at, down] = [(x + (row % 2) * 2) % 4, y % 3];
  return down === 2 || (down === 1 && at === 3) ? [44, 31, 24] : down === 0 && at < 2 ? pale : mid;
}, () => 0.86 + rng.next() * 0.26);

/** How far out from the middle of one it is, all the way up, for one this long: what there is to see of it, and what there is behind that. */
const CONE = [[0.005, -0.5], [0.0145, -0.2], [0.0125, 0.16], [0.003, 0.5]] as const;
const CONE_BEHIND = [[0.008, -0.45], [0.0145, 0], [0.004, 0.5]] as const;

/**
 * In behind that: cones, and what else it thought worth having. As well as the top
 * of somebody's bottle and the corner off a bag like the one on the stump, from the
 * second visit on there is something that was on the stump itself.
 */
const squirrelHoard: FindModel = {
  cells: {
    wood: [80, 122, bareWood],
    torn: [12, 8, (put, cell, rng) => fillCell(put, cell, (_, y) => mix([150, 122, 90], [46, 36, 30], y / 7), () => 0.9 + rng.next() * 0.2)],
    under: [80, 56, (put, cell, rng) => {
      // More of the same, lying every way, and what is left of the ones it has had.
      const cones = Array.from({ length: 26 }, () => ({ x: rng.range(0, 80), y: rng.range(0, 56), way: rng.range(0, 3.2), pale: rng.next() }));
      fillCell(put, cell, (x, y) => {
        for (const one of cones) {
          const [dx, dy] = [x - one.x, y - one.y];
          const along = (dx * Math.cos(one.way) + dy * Math.sin(one.way)) / 11;
          const aside = (dy * Math.cos(one.way) - dx * Math.sin(one.way)) / (6 - along * 1.6);
          if (along * along + aside * aside > 1) continue;
          const row = (along + 1) * 4;
          const scale = Math.abs(((aside * 2.2 + Math.floor(row) * 0.5 + 8) % 1) - 0.5);
          return aside * aside + along * along > 0.8 || row % 1 > 0.72 || (row % 1 > 0.4 && scale > 0.34) ? [44, 32, 25] : mix([100, 72, 50], [152, 118, 84], one.pale * 0.7 + (row % 1 < 0.3 ? 0.3 : 0));
        }
        return rng.chance(0.2) ? [96, 68, 46] : rng.chance(0.3) ? [30, 23, 19] : [50, 37, 28];
      }, () => 0.9 + rng.next() * 0.2);
    }],
    fresh: [24, 18, scales([196, 148, 96], [142, 98, 60])],
    grey: [24, 18, scales([164, 148, 128], [112, 94, 78])],
    cap: [16, 16, (put, cell, rng) => fillCell(put, cell, (x, y) => {
      const [u, v] = [x - 7.5, y - 7.5];
      const off = Math.hypot(u, v);
      // Crimped all the way round, and red inside that, with the name of something across it, and rust coming in from the edge.
      if (off > 6.2) return Math.floor((Math.atan2(v, u) / Math.PI + 1) * 10.5) % 2 === 0 ? [206, 200, 186] : [104, 92, 82];
      if (off > 5 && rng.chance(0.4)) return [134, 78, 48];
      const band = v + u * 0.3 - Math.sin(u * 0.75) * 0.8;
      return Math.abs(band) > 2.4 ? [178, 48, 38] : Math.abs(band) < 1 && x % 3 !== 0 ? [150, 36, 30] : [236, 224, 196];
    }, () => 0.94 + rng.next() * 0.12)],
    foil: [26, 22, (put, cell, rng) => {
      // Crumpled: one flat place after another, each with the light on it differently.
      const facets = Array.from({ length: 16 }, () => ({ x: rng.range(0, 26), y: rng.range(0, 22), lit: rng.next() }));
      fillCell(put, cell, (x, y) => {
        const lit = facets.reduce((best, one) => (Math.hypot(one.x - x, one.y - y) < Math.hypot(best.x - x, best.y - y) ? one : best)).lit;
        // The outside of it, as far as it is turned over.
        if (x + y * 0.3 < 11) return x + y * 0.3 > 9 ? CREAM : mix(BAG_BLUE, [20, 34, 62], lit * 0.6);
        return lit > 0.72 ? [244, 246, 250] : mix([104, 110, 122], [196, 202, 212], lit);
      }, () => 0.96 + rng.next() * 0.08);
    }],
    bar: [26, 16, (put, cell, rng) => fillCell(put, cell, (x, y) => {
      const torn = 15 + [0, 1, 2, 1, 0, 1, 1, 2, 3, 2, 1, 1, 0, 1, 2, 1][y]!;
      // The end of what it said on it, then the foil that was under that, and then what that was round.
      if (x < torn) return y < 3 || y > 12 ? OXBLOOD : COCOA_LABEL[y - 5]?.[x + 7] === '#' ? OXBLOOD : CREAM;
      if (x < torn + 4) return (x * 7 + y * 5) % 4 === 0 ? [238, 240, 244] : [158, 164, 174];
      return y === 0 || y === 15 || x === 25 ? mix(COCOA, [20, 12, 8], 0.5) : x === torn + 5 || y === 2 ? mix(COCOA, [190, 130, 84], 0.45) : mix(COCOA, [120, 74, 46], 0.3);
    }, () => 0.94 + rng.next() * 0.1)],
  },
  build: (f, { wood, torn, under, fresh, grey, cap, foil, bar }, { visit }) => {
    const across = (wood!.w * GRAIN[0]) / 2;
    const of = (x: number, y: number): Point => f.uv(wood!.x + (x + across) / GRAIN[0], wood!.y + (SIDE.to + SIDE.past - y) / GRAIN[1]);
    const quad = (a: Point, b: Point, c: Point, e: Point, uv: readonly [Point, Point, Point, Point], from: Point): void => {
      f.triangle(a, b, c, uv[0], uv[1], uv[2], from);
      f.triangle(a, c, e, uv[0], uv[2], uv[3], from);
    };
    const wide = (y: number): number => SIDE.half[0] + ((SIDE.half[1] - SIDE.half[0]) * (y - SIDE.from)) / (SIDE.to - SIDE.from);
    // The side itself, with a hole in it.
    // It runs out into the rest of the trunk along the grain, and not at a line across it.
    for (const [from, to] of [[SIDE.from, SIDE.from - SIDE.past], [SIDE.to, SIDE.to + SIDE.past]] as const) {
      const ends = [-1, -0.56, 0, 0.44, 1].map((share) => share * wide(from));
      ends.slice(1).forEach((right, i) => {
        const left = ends[i]!;
        const tip: Point = [lerp(left, right, [0.1, 0.62, 0.4, 0.85][i]!), lerp(from, to, [0.66, 1, 0.5, 0.92][i]!), SIDE.out];
        f.triangle([left, from, SIDE.out], [right, from, SIDE.out], tip, of(left, from), of(right, from), of(tip[0], tip[1]), [0, from, -0.2]);
      });
    }
    const rows = [[SIDE.from, OPENING[0][1], OPENING[0][1]] as const, ...OPENING, [SIDE.to, OPENING[5][1], OPENING[5][1]] as const];
    rows.slice(1).forEach(([y1, ...to], i) => {
      const [y0, ...from] = rows[i]!;
      [-1, 1].forEach((side, k) => {
        const [w0, w1, h0, h1] = [wide(y0) * side, wide(y1) * side, from[k]!, to[k]!];
        const inside: Point = [side * 0.05, (y0 + y1) / 2, -0.2];
        quad([w0, y0, SIDE.out], [h0, y0, SIDE.out], [h1, y1, SIDE.out], [w1, y1, SIDE.out], [of(w0, y0), of(h0, y0), of(h1, y1), of(w1, y1)], inside);
        if (i === 0 || i === rows.length - 2) return;
        // How thick it is: paler where it tore than it is anywhere else, and dark before it is through.
        const in0: Point = [h0 * 1.3, y0 * 1.04, -0.05];
        const in1: Point = [h1 * 1.3, y1 * 1.04, -0.05];
        const edge = [f.uv(torn!.x + 1, torn!.y + 0.5), f.uv(torn!.x + 11, torn!.y + 0.5), f.uv(torn!.x + 11, torn!.y + 7.5), f.uv(torn!.x + 1, torn!.y + 7.5)] as const;
        quad([h0, y0, SIDE.out], [h1, y1, SIDE.out], in1, in0, edge, [side * 0.2, (y0 + y1) / 2, -0.03]);
      });
    });
    const still = (at: Point, turn: Point = [0, 0, 0]): readonly Stage[] => [[0, at, turn], [1, at, turn]];
    const cone = (stages: readonly Stage[], cell: Cell, long: number, behind = false): void =>
      f.part(stages, () => f.turned({ at: [0, 0, 0], profile: (behind ? CONE_BEHIND : CONE).map(([out, up]) => [out * (long / 0.049), up * long]), sides: behind ? 5 : 6, cell }));
    // The tree leans, and what is in it does not. There is less light in there than there is on the front of it.
    const dim = (k: number): void => void (f.tint = [k, k, k * 1.03]);
    f.part(still([0, 0, 0], [0, 0, -SNAG.leans]), () => {
      // All of it lies on more of it, which comes right down to the edge: how high, how far in, and from where to where.
      const heap = [[-0.046, -0.24, -0.1, 0.1, 0], [-0.1, -0.075, -0.066, 0.086, 0.4], [-0.158, 0.002, -0.014, 0.076, 1]] as const;
      dim(0.8);
      f.lit((at) => Math.max(0.1, 1 + at[2] * 5), () => heap.slice(1).forEach(([y1, z1, l1, r1, d1], i) => {
        const [y0, z0, l0, r0, d0] = heap[i]!;
        const on = (x: number, down: number): Point => f.uv(under!.x + ((x + 0.1) / 0.2) * (under!.w - 1) + 0.5, under!.y + down * (under!.h - 1) + 0.5);
        quad([l0, y0, z0], [r0, y0, z0], [r1, y1, z1], [l1, y1, z1], [on(l0, d0), on(r0, d0), on(r1, d1), on(l1, d1)], [0, -1, -0.3]);
      }));
      dim(0.42);
      cone(still([-0.05, -0.016, -0.14], [0.5, 0.9, 1.1]), grey!, 0.054, true);
      cone(still([0.056, -0.014, -0.13], [0.9, 0.9, -0.6]), fresh!, 0.05, true);
      dim(0.56);
      cone(still([0.012, -0.036, -0.11], [0.2, 0.3, 1.5]), fresh!, 0.054, true);
      dim(0.8);
      cone(still([0.024, -0.11, -0.014], [0.1, 0.25, 1.38]), fresh!, 0.054);
      cone(still([0.049, -0.08, -0.036], [1.15, 0.3, 0]), grey!, 0.05);
      cone(still([-0.008, -0.078, -0.046], [0.5, 0.5, 0.75]), grey!, 0.054);
      // Two that are in front of the rest of it, until they are not.
      cone([[0.1, [0.02, -0.05, -0.034], [0.2, -0.25, 1.75]], [0.4, [0.021, -0.08, -0.018], [0.3, -0.5, 1.9]], [1, [0.021, -0.08, -0.018], [0.3, -0.5, 1.9]]], fresh!, 0.054);
      cone([[0.25, [0.006, -0.012, -0.07], [0.7, 0.6, -0.9]], [0.6, [-0.038, -0.02, -0.08], [0.4, 0.3, -0.35]], [1, [-0.038, -0.02, -0.08], [0.4, 0.3, -0.35]]], grey!, 0.05);

      // The top of a bottle, on its edge, and the corner of a bag, with the light on it.
      f.part([[0.3, [0.032, -0.05, -0.06], [-0.5, 0.5, 0.2]], [0.65, [0.036, -0.043, -0.05], [-0.3, -0.12, -0.1]], [1, [0.036, -0.043, -0.05], [-0.3, -0.12, -0.1]]], () =>
        f.part(still([0, 0, 0], [Math.PI / 2, 0, 0]), () => f.turned({ at: [0, 0, 0], profile: [[0.0152, -0.004], [0.0138, 0.0015], [0, 0.0022]], sides: 9, cell: cap!, flat: true })));
      const crumpled = ([x, y]: readonly [number, number]): Point => [(x - 1) * 0.027, (1 - y) * 0.022, [[0.004, -0.006, 0.007], [-0.007, 0.01, -0.004], [0.006, -0.004, 0.009]][y]![x]!];
      f.part(still([-0.022, -0.046, -0.06], [-0.35, 0.3, 0.3]), () => {
        for (const y of [0, 1]) for (const x of [0, 1]) {
          const at = ([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as const).map((one) => ({ p: crumpled(one), uv: f.uv(foil!.x + 0.5 + one[0] * 12.5, foil!.y + 0.5 + one[1] * 10.5) }));
          quad(at[0]!.p, at[1]!.p, at[2]!.p, at[3]!.p, [at[0]!.uv, at[1]!.uv, at[2]!.uv, at[3]!.uv], [0, 0, -1]);
        }
      });
      if (visit > 1) f.part(still([0.008, 0.0, -0.096], [-0.3, 0.1, -0.5]), () => f.slab({ at: [0, 0, 0], size: [0.062, 0.038, 0.008], top: bar!, side: bar!, lies: true }));
    });
  },
};

/** By what its file calls them, and then what each leaves that is only ever found once. */
export const PINE_HOLLOW: Readonly<Record<string, FindModel>> = {
  ph_carved_initials: carvedInitials,
  ph_creek_tin: creekTin,
  ph_squirrel_hoard: squirrelHoard,
};
export const LEFT_AT_PINE_HOLLOW: Readonly<Record<string, FindModel>> = { ph_creek_tin: tinPutBack };
