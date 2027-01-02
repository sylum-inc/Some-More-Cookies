/** What there is to find at Longlight Shore: along the line of the wrack, between two planks, and on the big log. */

import type { GiftKind } from '@somemore/sim';
import { blitText } from '../bitmapFont.js';
import type { FindMaker, FindModel } from '../findMaker.js';
import { card, facing, flat, letters, paper, penned } from '../findParts.js';
import type { Flat } from '../landmarkMaker.js';
import { wood } from '../landmarkSheet.js';
import { PUT_THERE } from '../measures.js';
import { blotches, fillCell, mix, type Ink, type Put } from '../sheet.js';
import type { Cell, Point } from '../tubes.js';

/** Green glass with a net on it. Somebody's name is on the inside of it, and a day that there has not been yet. */
const glassFloat: FindModel = {
  cells: {
    glass: [168, 66, (put, cell, rng, { year }) => {
      const [swirl, grit, torn] = [blotches(rng, 15), blotches(rng, 4), blotches(rng, 6)];
      fillCell(put, cell, (x, y) => {
        // The middle of it is what they end up looking at: as far round from there as it goes, and glass is darker the more of it there is to see through.
        const [round, up] = [((x - cell.w / 2) / cell.w) * Math.PI * 2, (0.5 - y / cell.h) * Math.PI];
        const facing = Math.cos(up) * Math.cos(round);
        const [a, b] = [Math.cos(up) * Math.sin(round), Math.sin(up)];
        // Lit from over their shoulder, and that light come through it and out again at the other side.
        const lit = Math.max(0, 1 - Math.hypot(a + 0.42, b - 0.46) * 1.15) + 0.75 * Math.max(0, 1 - Math.hypot(a - 0.5, b + 0.5) * 1.7);
        const green = mix(mix([30, 66, 58], [84, 138, 112], Math.max(0, facing) * 0.9 + 0.22 * swirl(x, y)), [170, 210, 176], lit * 0.8);
        return mix(green, [178, 168, 138], Math.max(0, grit(x, y) - 0.74) * 1.2);
      }, () => 0.97 + rng.next() * 0.05);
      // White lead, as old as the glass.
      const say = (text: string, top: number): void => void blitText((x, y) => put(cell.x + x, cell.y + y, [236, 230, 208], 0.88 + rng.next() * 0.14), Math.round(cell.w / 2 - (text.length * 6 - 1) / 2), top, text);
      say('INGA', 17);
      say('9 MAR', 29);
      say(`${year + 1}`, 41);
      // The net, in diamonds, each strand lit along the top of it, and torn open where the writing is or nobody would have seen that there was any.
      for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) {
        if (Math.hypot((x - cell.w / 2) / 30, (y - 33) / 23) < 0.9 + 0.2 * torn(x, y)) continue;
        const [a, b] = [(x + y * 1.27) % 42, (x - y * 1.27 + cell.w * 4) % 42];
        if (a < 2 || b < 2) put(cell.x + x, cell.y + y, (a < 1 || b < 1) ? [176, 150, 108] : [72, 58, 44], 0.86 + rng.next() * 0.22);
      }
    }],
    rope: [16, 8, (put, cell, rng) => fillCell(put, cell, (x, y) => ((x + y) % 4 < 2 ? [176, 152, 110] : [112, 90, 64]), () => 0.9 + rng.next() * 0.16)],
    glint: [4, 4, flat([255, 255, 250], 0)],
  },
  build: (f, { glass, rope, glint }) => {
    const r = 0.112;
    // Half in the weed with the writing underneath. It is turned over as you would turn it, towards you and up.
    const goes: readonly (readonly [number, Point, Point])[] = [[0.08, [0.03, -0.035, -0.03], [-2.5, -0.7, 0.5]], [0.3, [0.01, -0.01, 0], [-1.7, -0.5, 0.4]], [0.66, [0, -0.01, 0.03], [0.02, 0, -0.05]], [1, [0, -0.008, 0.034], [-0.03, 0.05, -0.05]]];
    f.part(goes, () => {
      const rings = 9;
      const profile = Array.from({ length: rings + 1 }, (_, i) => [r * Math.sin((i / rings) * Math.PI), -r * Math.cos((i / rings) * Math.PI)] as const);
      // Its seam is at the back.
      f.turned({ at: [0, 0, 0], profile, sides: 14, cell: glass!, turn: Math.PI });
      f.pole([0.004, r - 0.008, 0], [0.008, r + 0.014, -0.004], 0.014, 0.018, rope!, 6, rope!);
      f.pole([0.008, r + 0.008, -0.004], [0.064, r + 0.002, -0.05], 0.007, 0.006, rope!, 5);
    });
    // What shines on it goes where it goes, and does not turn with it.
    f.part(goes.map(([by, at]) => [by, at] as const), () => {
      for (const [across, up, w, h] of [[-0.5, 0.56, 0.016, 0.01], [-0.58, 0.36, 0.006, 0.014]] as const) {
        const out = Math.sqrt(1 - across * across - up * up) * r + 0.002;
        f.panel([across * r - w / 2, up * r + h / 2, out - h * 0.35], [w, 0, 0.4 * w], [0, -h, 0.7 * h], glint!, [1, 1], [0, 0, 0]);
      }
    });
  },
};

/** The heel off a boot, and what it has been standing on. */
const bootHeel: FindModel = {
  cells: {
    rubber: [22, 20, (put, cell, rng) => {
      const worn = blotches(rng, 5);
      fillCell(put, cell, (x, y) => mix([58, 52, 50], [28, 26, 28], worn(x, y)), () => 0.86 + rng.next() * 0.24);
      for (const [x, y] of [[3, 4], [10, 2], [18, 4], [4, 15], [11, 17], [17, 15]] as const) for (const [dx, dy, k] of [[0, 0, 1], [1, 0, 0.7], [0, 1, 0.7]] as const) put(cell.x + x + dx, cell.y + y + dy, [164, 112, 72], k);
    }],
    edge: [22, 9, (put, cell, rng) => fillCell(put, cell, (_x, y) => (y % 3 === 2 ? [96, 66, 46] : [64, 50, 44]), () => 0.84 + rng.next() * 0.3)],
    permit: [72, 50, (put, cell, rng) => {
      paper(put, cell, rng, [202, 206, 190], { down: [35], across: [25] });
      const print: Ink = [52, 74, 92];
      // No letter of it is on a fold.
      ['PERMIT', 'FOXGLOVE', 'FELLS', '1 NIGHT'].forEach((text, i) => letters(put, cell, text, 6, 4 + i * 11, print, rng));
      // Stamped, and never handed to anybody.
      for (let y = 0; y < 50; y++) for (let x = 0; x < 72; x++) {
        const d = Math.hypot(x - 57, (y - 34) * 1.02);
        if (((d > 10.4 && d < 12.2) || (d < 8.4 && Math.abs((y - 34) + (x - 57) * 0.3) < 2.4)) && rng.chance(0.78)) put(cell.x + x, cell.y + y, [168, 54, 46], 0.9 + rng.next() * 0.2);
      }
    }],
    plain: [20, 14, (put, cell, rng) => paper(put, cell, rng, [194, 196, 178])],
  },
  build: (f, { rubber, edge, permit, plain }) => {
    // Worked at, one way and the other, and then it gives.
    f.part([
      [0.05, [0, -0.005, 0.0], [0.8, 0.5, 0.35]], [0.1, [0, 0, 0.004], [0.8, 0.5, 0.05]], [0.16, [0, -0.002, 0.002], [0.8, 0.5, 0.5]], [0.22, [0, 0.002, 0.006], [0.8, 0.5, 0.1]],
      [0.36, [0.02, 0.06, 0.06], [0.2, 0.3, 0.3]], [0.5, [0.148, 0.03, 0.05], [0.2, -0.35, 0.16]], [1, [0.15, 0.026, 0.05], [0.16, -0.4, 0.14]],
    ], () => f.slab({ at: [0, 0, 0], size: [0.078, 0.034, 0.072], top: rubber!, side: edge! }));
    // Folded in four, and as flat as a leaf in a book.
    const [w, h] = [0.15, 0.104];
    f.part([[0.4, [0, -0.02, -0.02], [-0.5, 0, 0.3]], [0.52, [0, 0.01, 0.03], [-0.1, 0, 0.1]], [0.74, [0, 0.0, 0.05], [0, 0, 0.03]], [1, [0, 0, 0.055], [0, 0, 0.02]]], () => {
      const quarter = (sx: number, sy: number, at: Point): void => {
        const own = { x: permit!.x + (sx > 0 ? permit!.w / 2 : 0), y: permit!.y + (sy < 0 ? permit!.h / 2 : 0), w: permit!.w / 2, h: permit!.h / 2 };
        f.slab({ at, size: [w / 2, h / 2, 0.0012], top: plain!, side: own, end: plain!, back: plain! });
      };
      const opens = (from: number, to: number, turn: Point, build: () => void): void => f.part([[from, [0, 0, 0], turn], [to, [0, 0, 0]], [1, [0, 0, 0]]], build);
      // One half of it over, and then the top of each.
      opens(0.68, 0.78, [3.08, 0, 0], () => {
        quarter(-1, 1, [-w / 4, h / 4, 0]);
        opens(0.56, 0.67, [0, -3.05, 0], () => quarter(1, 1, [w / 4, h / 4, 0]));
      });
      quarter(-1, -1, [-w / 4, -h / 4, 0]);
      opens(0.56, 0.67, [0, -3.05, 0], () => quarter(1, -1, [w / 4, -h / 4, 0]));
    });
  },
};

/** Somebody's job, done by hand on an index card, and stood up where it would be seen. */
const outage: FindModel = {
  cells: {
    front: [92, 54, (put, cell, rng) => {
      paper(put, cell, rng, [226, 220, 198]);
      // Ruled, one red and the rest of them blue, and the damp has got into the blue.
      for (const [row, ink] of [[15, [186, 92, 84]], [29, [132, 158, 176]], [43, [132, 158, 176]]] as const) for (let x = 1; x < cell.w - 1; x++) if (!rng.chance(0.12)) put(cell.x + x, cell.y + row, ink, 0.92 + rng.next() * 0.14);
      penned(put, cell, 'capitals', ['Outage logged', '40 sec', 'No cause found'], 5, rng, 14);
    }],
    back: [24, 16, (put, cell, rng) => paper(put, cell, rng, [214, 208, 186])],
    edge: [4, 4, flat([196, 188, 164])],
  },
  build: (f, { front, back, edge }) => {
    // Down between the two of them and leaning on the one behind, and then up and square to whoever has come to read it.
    f.part([[0.04, [0, -0.032, -0.012], [-0.2, 0.06, 0.07]], [0.4, [0, 0, 0.004], [0, 0, 0.012]], [1, [0, 0, 0.004], [0, 0, 0.012]]], () => card(f, front!, back!, edge!, [0.184, 0.108], 0.0016));
  },
};

/* --- What the fox brings --------------------------------------------------- */

/**
 * A spoon lying on its back, from the tip of its bowl to the end of its handle:
 * how far along it is, how far out its edge is there, and how high that is and
 * the middle of it, metres.
 */
const SPOON = [
  [-0.086, 0.004, 0.0088, 0.008], [-0.078, 0.0118, 0.0096, 0.0042], [-0.058, 0.018, 0.0102, 0.0014], [-0.038, 0.0145, 0.0106, 0.0034], [-0.026, 0.0066, 0.0112, 0.0096],
  [-0.014, 0.0036, 0.0124, 0.0134], [0.022, 0.004, 0.0116, 0.0128], [0.06, 0.0072, 0.005, 0.0062], [0.081, 0.0084, 0.0018, 0.0028], [0.087, 0.005, 0.0012, 0.002],
] as const;
const SPOON_LONG = 0.174;
const SPOON_WIDE = 0.038;
/** How far out the edge of it is, so far along. */
const edgeOfIt = (along: number): number => {
  const i = Math.max(1, SPOON.findIndex(([x]) => x >= along));
  const [[x0, w0], [x1, w1]] = [SPOON[i - 1]!, SPOON[i]!];
  return w0 + ((w1 - w0) * (along - x0)) / (x1 - x0);
};

/** What a spoon is painted with, by how far along it is, how far out of the middle, and how near the edge that is, 1 at the edge. */
const asSpoon = (ink: (along: number, out: number, near: number, x: number, y: number) => Ink, rough: number) => (put: Put, cell: Cell, rng: { next(): number }): void =>
  fillCell(put, cell, (x, y) => {
    const along = ((x + 0.5) / cell.w - 0.5) * SPOON_LONG;
    const out = (0.5 - (y + 0.5) / cell.h) * SPOON_WIDE;
    return ink(along, out, Math.abs(out) / edgeOfIt(along), x, y);
  }, () => 1 - rough / 2 + rng.next() * rough);

function spoon(f: FindMaker, front: Cell, back: Cell): void {
  const [top, under] = [front, back].map((cell) => (x: number, y: number): Point => f.uv(cell.x + (x / SPOON_LONG + 0.5) * cell.w, cell.y + (0.5 - y / SPOON_WIDE) * cell.h)) as [(x: number, y: number) => Point, (x: number, y: number) => Point];
  SPOON.slice(1).forEach(([x1, w1, e1, m1], i) => {
    const [x0, w0, e0, m0] = SPOON[i]!;
    for (const side of [-1, 1]) {
      const at = (x: number, w: number, z: number): Point => [x, w * side, z];
      const [a, b, c, d] = [at(x0, 0, m0), at(x1, 0, m1), at(x1, w1, e1), at(x0, w0, e0)];
      // The one face of it, and the other, no further in than it is thick.
      for (const [uv, drop, from] of [[top, 0, -1], [under, 0.0013, 1]] as const) {
        const [p, q, r, s] = [a, b, c, d].map(([x, y, z]): Point => [x, y, z - drop]) as [Point, Point, Point, Point];
        f.triangle(p, q, r, uv(x0, 0), uv(x1, 0), uv(x1, w1 * side), [x0, 0, from]);
        f.triangle(p, r, s, uv(x0, 0), uv(x1, w1 * side), uv(x0, w0 * side), [x0, 0, from]);
      }
    }
  });
}

/** The top of a bottle, standing on its teeth. */
function bottleCap(f: FindMaker, top: Cell, inside: Cell): void {
  facing(f, () => {
    f.turned({ at: [0, 0, 0], profile: [[0.016, 0], [0.0136, 0.0058], [0, 0.0064]], sides: 12, cell: top, flat: true });
    f.turned({ at: [0, 0, 0], profile: [[0, 0.005], [0.0126, 0.0046], [0.0152, 0]], sides: 12, cell: inside, flat: true });
  });
}

/** Crimped all the way round, rust getting in from the edge, and whatever it had on it in the middle. */
const capTop = (ground: Ink, rust: number, mark: (x: number, y: number) => Ink | null) => (put: Put, cell: Cell, rng: { next(): number; chance(p: number): boolean }): void =>
  fillCell(put, cell, (x, y) => {
    const [u, v] = [x - (cell.w - 1) / 2, y - (cell.h - 1) / 2];
    const off = Math.hypot(u, v) / (cell.w / 2);
    if (off > 0.84) return Math.floor((Math.atan2(v, u) / Math.PI + 1) * 10.5) % 2 === 0 ? mix([212, 208, 198], [156, 92, 54], rust) : [86, 66, 54];
    if (rng.chance(rust * (0.1 + off * off * 0.8))) return rng.chance(0.5) ? [148, 84, 46] : [112, 62, 38];
    return mark(x, y) ?? mix(ground, [255, 255, 255], u + v < -cell.w * 0.28 && u + v > -cell.w * 0.48 ? 0.34 : 0);
  }, () => 0.95 + rng.next() * 0.1);

const ANCHOR = ['....#....', '...#.#...', '....#....', '..#####..', '....#....', '....#....', '#...#...#', '##..#..##', '.#######.', '...###...'] as const;

/** A key of the kind that a cupboard has: a ring, a stem, and two teeth. */
function key(f: FindMaker, brass: Cell): void {
  const ring = 0.0118;
  facing(f, () => f.turned({ at: [-0.022, 0, 0], profile: [[ring, 0], [ring, 0.0032], [0.0062, 0.0032], [0.0062, 0]], sides: 8, cell: brass, flat: true }));
  facing(f, () => f.turned({ at: [-0.022, 0, 0], profile: [[0.0062, 0], [ring, 0]], sides: 8, cell: brass, flat: true }));
  f.slab({ at: [0.0115, 0, 0.0016], size: [0.046, 0.0046, 0.0036], top: brass, side: brass });
  for (const [x, long] of [[0.0215, 0.0118], [0.0305, 0.0142]] as const) f.slab({ at: [x, -long / 2 - 0.001, 0.0016], size: [0.0052, long, 0.0026], top: brass, side: brass });
}

/** Up off the log and in front of them: so far to the right of the middle of it, so far up and so near. */
const upOffIt = (right: number, high: number, near: number): Point => {
  const [sin, cos] = [Math.sin(PUT_THERE.down), Math.cos(PUT_THERE.down)];
  return [right, high * sin - near * cos, high * cos + near * sin];
};

/** One of them: what it is, where it was put down and how it lies there, and where it is held to be looked at, and how. */
interface PutDown {
  readonly what: GiftKind;
  readonly at: Flat;
  readonly lies: number;
  readonly held: Point;
  readonly leans: number;
  /** It was put down the other way up. */
  readonly over?: true;
  readonly build: (f: FindMaker, cells: Readonly<Record<string, Cell>>) => void;
}

/** "A bottle cap, a spoon, once a key." In the order that they come in. */
export const PUT_DOWN: readonly PutDown[] = [
  { what: 'spoon', at: [0.004, 0.012], lies: 0.66, held: upOffIt(0, 0.03, 0.2), leans: 0.3, build: (f, { spoon: front, back }) => spoon(f, front!, back!) },
  { what: 'bottle-cap', at: [-0.088, -0.052], lies: 0.5, held: upOffIt(-0.03, 0.02, 0.34), leans: 0.1, build: (f, { sun, cork }) => bottleCap(f, sun!, cork!) },
  { what: 'key', at: [0.074, -0.07], lies: 2.5, held: upOffIt(0.02, 0.02, 0.32), leans: -0.35, build: (f, { brass }) => key(f, brass!) },
  { what: 'bottle-cap', at: [0.112, 0.058], lies: 0.2, held: upOffIt(0.03, 0.02, 0.34), leans: -0.1, over: true, build: (f, { anchor, cork }) => bottleCap(f, anchor!, cork!) },
  { what: 'spoon', at: [-0.058, 0.104], lies: -0.16, held: upOffIt(0, 0.03, 0.2), leans: -0.2, build: (f, { enamel, chipped }) => spoon(f, enamel!, chipped!) },
];

/** How far it is from flat on the log to square to whoever is leaning over it. */
const TIPPED = Math.PI / 2 - PUT_THERE.down;
/** How thick whatever lies the other way up is. */
const CAP_M = 0.0064;

/** What a fox has got its teeth into: silver that has been in the sea, a good deal of rust, brass, and enamel. */
const onTheLog: FindModel = {
  cells: {
    top: [124, 80, (put, cell, rng) => {
      // The grain of it goes along the log, and what paints wood has it going down.
      const on = (sideways: Cell) => (x: number, y: number, ink: Ink, k?: number): void => put(cell.x + (y - sideways.y), cell.y + (x - sideways.x), ink, k);
      const own: Cell = { x: 0, y: 0, w: cell.h, h: cell.w };
      wood(on(own), own, rng, [148, 144, 137], [93, 89, 85], { cracks: 15, knots: 2 });
      // Where it stood: sand off its feet, two of them and then the edge of one.
      for (const [px, py, much] of [[98, 33, 0.9], [110, 50, 0.75], [121, 30, 0.5]] as const) {
        for (const [dx, dy, r] of [[2.4, 0.4, 2.7], [-1.7, -2.9, 1.35], [-3.3, -1, 1.35], [-3.2, 1.5, 1.35], [-1.5, 3.2, 1.35]] as const) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
          const [cx, cy] = [Math.round(px + dx) + x, Math.round(py + dy) + y];
          if (cx < 0 || cy < 0 || cx >= cell.w || cy >= cell.h || Math.hypot(cx - px - dx, cy - py - dy) > r || !rng.chance(much)) continue;
          put(cell.x + cx, cell.y + cy, rng.chance(0.3) ? [214, 196, 158] : [196, 174, 134], 0.94 + rng.next() * 0.1);
        }
      }
    }],
    spoon: [76, 16, asSpoon((along, out, near, x, y) => {
      const bowl = along < -0.026;
      // The sky is in the far side of a bowl, and the near side is as dark as whoever is looking. The rest of it has a ridge down it.
      const lit = bowl ? 0.5 - out * 46 + (along + 0.055) * 9 : out > 0 ? 0.84 : 0.5;
      const tarnish = Math.max(0, Math.sin(x * 0.53 + 1.2) * Math.sin(y * 0.9 + x * 0.21) - 0.2) * 0.9 + (bowl && near > 0.7 ? 0.3 : 0);
      if (near > 0.78 && !bowl) return [236, 236, 228];
      if (bowl && near < 0.62 && Math.hypot((along + 0.05) * 90, (out + 0.0062) * 190) < 0.9) return [252, 252, 246];
      return mix(mix([78, 76, 74], [222, 222, 212], Math.max(0, Math.min(1, lit))), [104, 78, 50], Math.min(0.75, tarnish));
    }, 0.1)],
    back: [38, 9, asSpoon((along, out, near) => {
      const shine = along < -0.026 ? Math.hypot((along + 0.062) * 70, (out - 0.005) * 120) : Math.abs(out - 0.0016) * 700;
      return shine < 0.8 ? [248, 248, 240] : mix([190, 190, 180], [88, 78, 64], Math.min(1, near * 0.8));
    }, 0.14)],
    enamel: [76, 16, asSpoon((along, out, near, x) => {
      // White, with a blue edge to it, and knocked off in two places down to the iron, which has rusted.
      const chip = Math.min(Math.hypot((along + 0.071) * 1.1, out - 0.0055), Math.hypot(along - 0.064, out + 0.003));
      if (chip < 0.0042) return [38, 32, 34];
      if (chip < 0.0066) return [162, 96, 54];
      if (near > 0.76) return [46, 82, 142];
      const bowl = along < -0.026;
      return mix([236, 238, 232], [156, 166, 180], bowl ? Math.max(0, Math.min(1, 0.36 + out * 46)) : out < 0 ? 0.36 : x % 19 === 0 ? 0.2 : 0);
    }, 0.06)],
    chipped: [38, 9, asSpoon((along, _out, near, x, y) => (near > 0.8 ? [46, 82, 142] : Math.hypot(along + 0.058, 0) < 0.008 && (x + y) % 3 !== 0 ? [96, 66, 52] : mix([228, 230, 226], [168, 174, 184], near * 0.6)), 0.08)],
    sun: [18, 18, capTop([196, 62, 40], 0.75, (x, y) => {
      const [u, v] = [x - 8.5, y - 8.5];
      const off = Math.hypot(u, v);
      return off < 2.9 || (off < 5.6 && Math.abs(Math.sin(Math.atan2(v, u) * 4)) < 0.42) ? [240, 196, 84] : null;
    })],
    anchor: [18, 18, capTop([44, 84, 148], 0.3, (x, y) => (ANCHOR[y - 4]?.[x - 4] === '#' ? [240, 238, 226] : null))],
    cork: [14, 14, (put, cell, rng) => fillCell(put, cell, (x, y) => {
      const off = Math.hypot(x - 6.5, y - 6.5);
      return off > 5.7 ? [166, 156, 142] : off > 4.9 ? [70, 56, 46] : rng.chance(0.16) ? [96, 66, 42] : [172, 130, 86];
    }, () => 0.92 + rng.next() * 0.16)],
    brass: [20, 20, (put, cell, rng) => {
      const green = blotches(rng, 5);
      fillCell(put, cell, (x, y) => mix(mix([214, 172, 88], [140, 102, 48], y / cell.h), [92, 142, 118], Math.max(0, green(x, y) - 0.56) * 2), () => 0.9 + rng.next() * 0.2);
    }],
  },
  build: (f, cells) => {
    // The top of the log as it is from as near as that: from one edge of the flat of it to the other, and it runs out into the rest along the grain.
    const { top } = cells;
    const [half, deep, over] = [0.25, 0.192, 0.003];
    const on = (x: number, y: number): Point => f.uv(top!.x + 0.5 + (x / 0.62 + 0.5) * (top!.w - 1), top!.y + 0.5 + (0.5 - y / 0.39) * (top!.h - 1));
    const lay = (...corners: readonly [Flat, Flat, Flat]): void => {
      const [a, b, c] = corners.map(([x, y]): Point => [x, y, over]) as [Point, Point, Point];
      const [ua, ub, uc] = corners.map(([x, y]) => on(x, y)) as [Point, Point, Point];
      f.triangle(a, b, c, ua, ub, uc, [0, 0, -1]);
    };
    lay([-half, -deep], [half, -deep], [half, deep]);
    lay([-half, -deep], [half, deep], [-half, deep]);
    const splits = [-1, -0.62, -0.2, 0.3, 0.66, 1].map((share) => share * deep);
    for (const side of [-1, 1]) splits.slice(1).forEach((to, i) => {
      const from = splits[i]!;
      lay([half * side, from], [half * side, to], [(half + [0.016, 0.052, 0.03, 0.058, 0.02][side > 0 ? i : 4 - i]!) * side, from + (to - from) * [0.3, 0.6, 0.45, 0.35, 0.7][i]!]);
    });

    PUT_DOWN.forEach(({ at: [x, y], lies, held, leans, over: wrongWayUp, build }, i) => f.nth(i + 1, () => {
      const turned = wrongWayUp ? Math.PI : 0;
      // Taken up, and turned right round, or over if that is not how it goes.
      f.part([[0.1, [x, y, over], [0, 0, lies]], [0.46, held, [TIPPED, 0, leans]], [1, held, [TIPPED, 0, leans]]], () =>
        f.part([[0.42, [0, 0, wrongWayUp ? CAP_M : 0], [turned, 0, 0]], [0.84, [0, 0, 0], [turned + Math.PI * (wrongWayUp ? 1 : 2), 0, 0]], [1, [0, 0, 0], [turned + Math.PI * (wrongWayUp ? 1 : 2), 0, 0]]], () => build(f, cells)));
    }));
  },
};

/** By what its file calls them. */
export const LONGLIGHT_SHORE: Readonly<Record<string, FindModel>> = {
  ls_float_with_a_name: glassFloat,
  ls_boot_in_the_planks: bootHeel,
  ls_light_stutters: outage,
  ls_fox_brings_something: onTheLog,
};
