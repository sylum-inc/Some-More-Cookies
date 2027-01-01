/**
 * The small things there are to find, by what each campsite's own file says of
 * them: what is cut into the underside of a table, and what is in a tin.
 *
 * Where each of them is, is in the landmark that it is on (`Made.find`). What is
 * here is only the thing, made for somebody with their nose to it.
 */

import type { Rng } from '@somemore/sim';
import { blitText } from './bitmapFont.js';
import type { FindMaker, FindModel } from './findMaker.js';
import { metal, wood } from './landmarkSheet.js';
import { widthOf, write } from './register.js';
import { blotches, fillCell, mix, type Ink, type Put } from './sheet.js';
import { POLE_PAINTED, TABLE_TOP } from './measures.js';
import type { Cell, Point } from './tubes.js';

const INK: Ink = [26, 24, 24];

/* --- What they are painted with ------------------------------------------- */

const flat = (ink: Ink, rough = 0.1) => (put: Put, cell: Cell, rng: Rng): void => fillCell(put, cell, () => ink, () => 1 - rough / 2 + rng.next() * rough);

/** Paper that has been somewhere damp: brown at its edges, and darker along wherever it was folded. */
function paper(put: Put, cell: Cell, rng: Rng, ground: Ink = [214, 204, 178], { across = [] as readonly number[], down = [] as readonly number[] } = {}): void {
  const damp = blotches(rng, 9);
  fillCell(put, cell, (x, y) => {
    const edge = Math.min(x, y, cell.w - 1 - x, cell.h - 1 - y);
    const k = Math.max(0, 0.5 - edge * 0.16) + Math.max(0, damp(x, y) - 0.55) * 0.9;
    const fold = across.includes(y) || down.includes(x) ? 0.34 : across.includes(y - 1) || down.includes(x - 1) ? -0.12 : 0;
    return mix(ground, [136, 112, 78], Math.max(0, k + fold) * 0.8);
  }, () => 0.96 + rng.next() * 0.07);
}

/** Letters, in whatever it is that they are in. */
function letters(put: Put, { x, y }: Cell, text: string, left: number, top: number, ink: Ink, rng?: Rng, worn = 0): void {
  blitText((px, py) => {
    if (!rng || !rng.chance(worn)) put(x + px, y + py, ink, rng ? 0.92 + rng.next() * 0.16 : 1);
  }, left, top, text);
}

/**
 * And cut into it: dark where the knife went, and the far side of the cut in the
 * light. `tall` is each letter that much taller than it is, for what is read from
 * low down; `shaky` is in the hand.
 */
function carved(put: Put, cell: Cell, text: string, left: number, top: number, { deep = [44, 30, 24] as Ink, lit = [178, 142, 104] as Ink, tall = 1, shaky = false, rng }: { deep?: Ink; lit?: Ink; tall?: number; shaky?: boolean; rng: Rng }): void {
  const dots: [number, number][] = [];
  [...text].forEach((each, i) => {
    const [aside, off] = shaky ? [rng.int(-1, 1), rng.int(-1, 2)] : [0, 0];
    blitText((px, py) => {
      for (let y = Math.round(py * tall); y < Math.round((py + 1) * tall); y++) dots.push([left + i * 6 + px + aside + (shaky && y > 6 * tall ? 1 : 0), top + y + off]);
    }, 0, 0, each);
  });
  for (const [x, y] of dots) put(cell.x + x + 1, cell.y + y + 1, lit);
  for (const [x, y] of dots) put(cell.x + x, cell.y + y, deep, 0.9 + rng.next() * 0.2);
}

/** In somebody's own handwriting, in the middle of it, from this far down. */
function penned(put: Put, cell: Cell, hand: 'pencil' | 'pen' | 'capitals' | 'ink', lines: readonly string[], top: number, rng: Rng, every = 10): void {
  lines.forEach((text, i) => write(put, hand, text, cell.x + Math.round((cell.w - widthOf(hand, text)) / 2), cell.y + top + i * every, rng));
}

/** A photograph: a white edge, and everything in it gone the way that colours go. */
function photograph(put: Put, cell: Cell, rng: Rng, shows: (x: number, y: number, wide: number, high: number) => Ink, { edge = 3, faded = 0.3 } = {}): void {
  const [wide, high] = [cell.w - edge * 2, cell.h - edge * 2];
  const spots = blotches(rng, 7);
  fillCell(put, cell, (x, y) => {
    const [px, py] = [x - edge, y - edge];
    const own = px < 0 || py < 0 || px >= wide || py >= high ? ([222, 214, 196] as Ink) : mix(shows(px, py, wide, high), [196, 150, 104], faded);
    return mix(own, [150, 128, 92], Math.max(0, spots(x, y) - 0.72) * 1.4);
  }, () => 0.96 + rng.next() * 0.08);
}

/* --- What they are made with ---------------------------------------------- */

/** One flat thing, this big, square to whoever is looking and with its middle at `at`. */
const face = (f: FindMaker, cell: Cell, [w, h]: readonly [number, number], at: Point = [0, 0, 0]): void =>
  f.panel([at[0] - w / 2, at[1] + h / 2, at[2]], [w, 0, 0], [0, -h, 0], cell, [1, 1], [at[0], at[1], at[2] - 1]);

/**
 * A table from under the end of it: how far along each part of it goes, and how
 * many dots down its picture that is. All of it, and not only the part with
 * something on it, or that is on a board of its own; and the part in front of
 * them in dots of half a centimetre, which are the ones anybody will look at.
 */
const UNDER = [[0.79, 0], [0.33, 30], [-0.33, 162], [-1.11, 198]] as const;
const UNDERSIDE = [158, UNDER[3][1]] as const;
/** Where the boards of it start, and the part of it that is in front of them. */
const board = (i: number): number => Math.round((i * UNDERSIDE[0]) / TABLE_TOP.boards);
const IN_FRONT = UNDER[1][1];

function underside(f: FindMaker, cell: Cell): void {
  const { boards, every, wide } = TABLE_TOP;
  const across = (x: number): number => cell.x + (x / (boards * every) + 0.5) * cell.w;
  for (let i = 0; i < boards; i++) {
    const mid = (i - (boards - 1) / 2) * every;
    const [l, r] = [mid - wide / 2, mid + wide / 2];
    for (let j = 0; j + 1 < UNDER.length; j++) {
      const [[near, top], [far, foot]] = [UNDER[j]!, UNDER[j + 1]!];
      const [a, b, c, d]: Point[] = [[l, near, 0], [r, near, 0], [r, far, 0], [l, far, 0]];
      const uv = (x: number, y: number): Point => f.uv(across(x), cell.y + Math.max(0.5, Math.min(cell.h - 0.5, y)));
      const above: Point = [mid, (near + far) / 2, -1];
      f.triangle(a!, b!, c!, uv(l, top), uv(r, top), uv(r, foot), above);
      f.triangle(a!, c!, d!, uv(l, top), uv(r, foot), uv(l, foot), above);
    }
  }
}

/** The boards, as they are on the side that the weather does not get to. */
function boardsUnder(put: Put, cell: Cell, rng: Rng, pale: Ink, dark: Ink, cracks: number): void {
  for (let i = 0; i < TABLE_TOP.boards; i++) {
    const own = { x: cell.x + board(i), y: cell.y, w: board(i + 1) - board(i), h: cell.h };
    wood(put, own, rng.split(`board ${i}`), pale, dark, { cracks, knots: 1 + (i % 2) });
    for (let y = 0; y < cell.h; y++) for (const x of [0, 1, own.w - 1]) put(own.x + x, own.y + y, mix(dark, INK, 0.4));
  }
}

/** And one with something on the back of it, read by turning it over from one side to the other. */
const card = (f: FindMaker, front: Cell, back: Cell, edge: Cell, [w, h]: readonly [number, number], thick = 0.002): void =>
  f.slab({ at: [0, 0, 0], size: [w, h, thick], top: edge, side: front, end: edge, back });

/* --- Pine Hollow ---------------------------------------------------------- */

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
    const [w, h, d] = [0.2, 0.05, 0.124];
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
        f.part([[from, lies, [-1.5, 0, 0]], [from + 0.13, add3(lies, [0, 0.07, 0.01]), [-1, 0, turn[2] / 2]], [from + 0.24, at, turn], [1, at, turn]], build);
      comesOut(0.46, [-0.04, 0.016, 0], [-0.066, 0.108, 0.028], [-0.42, 0.06, 0.07], () => card(f, photo!, note!, note!, [0.118, 0.092]));
      comesOut(0.52, [0.02, 0.02, 0], [0.012, 0.118, 0.012], [-0.42, 0, -0.1], () => card(f, ticket!, ticket!, ticket!, [0.036, 0.07]));
      comesOut(0.6, [0.03, 0.026, 0], [0.072, 0.094, 0.046], [-0.42, -0.05, -0.06], () => card(f, note!, note!, note!, [0.128, 0.08]));
    });
  },
};

const add3 = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/* --- Longlight Shore ------------------------------------------------------ */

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

/* --- Mirror Flats --------------------------------------------------------- */

/** As far back as the first, one about every ten years, and the last of them is the year before this. */
const elevenYears = (year: number): readonly number[] => [1921, 1931, 1940, 1952, 1959, 1970, 1981, 1990, 2003, 2014, year - 1];

const tableDates: FindModel = {
  cells: {
    under: [...UNDERSIDE, (put, cell, rng, { year }) => {
      boardsUnder(put, cell, rng, [158, 146, 130], [112, 100, 90], 4);
      // A hot wire, so it is black, and brown on both sides of that.
      const burned = (text: string, left: number, top: number): void => {
        const dots: [number, number][] = [];
        blitText((x, y) => dots.push([x, y]), left, top, text);
        for (const [x, y] of dots) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(cell.x + x + dx, cell.y + y + dy, [122, 84, 58], 0.9 + rng.next() * 0.16);
        for (const [x, y] of dots) put(cell.x + x, cell.y + y, [34, 20, 16]);
      };
      // Three to a row, each on a board, and no name to any of them.
      elevenYears(year).forEach((each, i) => burned(`${each}`, board(1 + (i % 3)) + 4 + (i % 2), IN_FRONT + 32 + Math.floor(i / 3) * 22 + (i % 3)));
    }],
  },
  build: (f, { under }) => underside(f, under!),
};

/** Kept behind the sign, and it is of the ramp that the sign is on. */
const rampSign: FindModel = {
  cells: {
    front: [60, 44, (put, cell, rng, when) => {
      const swell = blotches(rng, 4);
      photograph(put, cell, rng, (x, y, wide, high) => {
        const [sky, water] = [high * 0.34, high * 0.44];
        // Mountains, and then water, all the way up to the top of the concrete.
        const ridge = sky - 3 - 2.5 * Math.sin(x * 0.21) - 1.8 * Math.sin(x * 0.53 + 1);
        const boat = x > 24 && x < 46 && y > water + 5 - (x > 40 ? (x - 40) * 0.5 : 0) && y < water + 11;
        if (boat) return y < water + 7 ? [232, 226, 210] : [168, 52, 42];
        if (x > 28 && x < 34 && y > water && y <= water + 5) return y > water + 1 && x > 29 && x < 33 ? [88, 112, 126] : [232, 226, 210];
        const ramp = Math.abs(x - wide * 0.3) < 3 + (y - water - 8) * 0.9 && y > high * 0.8;
        if (ramp) return mix([178, 172, 158], [138, 134, 124], swell(x, y) * 0.8);
        if (y < ridge) return mix([112, 164, 206], [196, 214, 216], y / sky);
        if (y < water) return y < ridge + 1.5 ? [186, 176, 186] : [126, 118, 134];
        // Under the boat it is dark, and everywhere else it is broken up in lines along it.
        if (x > 25 && x < 45 && y < water + 13) return [58, 74, 92];
        const deep = mix([122, 166, 192], [42, 86, 124], (y - water) / (high - water));
        return mix(deep, [226, 236, 232], swell(x * 0.5 + 9, y * 1.9) > 0.74 ? 0.55 : 0);
      }, { faded: 0.18 + Math.min(0.5, when.ago * 0.09) });
    }],
    back: [60, 44, (put, cell, rng) => {
      paper(put, cell, rng, [220, 216, 202]);
      penned(put, cell, 'pen', ['it was', 'like this.', 'I know.'], 7, rng.split('pen'), 11);
    }],
    edge: [8, 8, flat([226, 224, 214])],
  },
  build: (f, { front, back, edge }) => {
    // Out sideways from behind the plate, and round to the front of it; and then over.
    f.part([[0.06, [0.235, 0.05, -0.016], [0, 0, 0.06]], [0.16, [0.3, 0.05, -0.014], [0, 0, 0.02]], [0.3, [0.3, 0.06, 0.05], [0, 0, -0.03]], [0.42, [0.0, 0.0, 0.11], [0, 0, 0]], [0.66, [0, 0, 0.112], [0, 0.03, 0]], [0.8, [0, 0, 0.13], [0, Math.PI - 0.02, 0]], [1, [0, 0, 0.13], [0, Math.PI, 0]]], () =>
      card(f, front!, back!, edge!, [0.29, 0.212], 0.003));
  },
};

/**
 * As high as anybody ever thought to measure, and a day. The pole is red and
 * white a hand and a half at a time; these are how high above the water each of
 * them goes up to, from under it, and where each thing on it is.
 */
const POLE = { ...POLE_PAINTED, bands: [0.127, 0.355, 0.584], first: 0.2, second: 0.47, dots: 250 } as const;

const poleMark: FindModel = {
  cells: {
    paint: [84, Math.round((POLE.to - POLE.from) * POLE.dots), (put, cell, rng) => {
      const mid = cell.w / 2;
      const [stain, chips] = [blotches(rng, 7), blotches(rng, 3)];
      const row = (high: number): number => Math.round((POLE.to - high) * POLE.dots);
      fillCell(put, cell, (x, y) => {
        const up = POLE.to - y / POLE.dots;
        const red = POLE.bands.filter((top) => up > top).length % 2 === 0;
        const own: Ink = red ? [168, 48, 38] : [208, 204, 194];
        // Stained as far up as it was ever wet, and a white line along the top of that.
        const wet = up - 0.3 - 0.03 * stain(x, 3);
        if (wet > 0) return own;
        if (wet > -0.008) return mix(own, [226, 218, 204], 0.7);
        const worn = mix(own, [112, 92, 68], Math.min(0.86, 0.3 - wet * 1.1 + 0.3 * stain(x, y)));
        return chips(x, y) > 0.76 ? mix(worn, [92, 82, 72], 0.7) : worn;
      }, () => 0.94 + rng.next() * 0.1);
      const mark = (high: number, number: string, left: number): void => {
        const gone = high < 0.3;
        const ink = mix(INK, [118, 98, 76], gone ? 0.62 : 0);
        for (let x = mid - 21; x < mid + 21; x++) for (const dy of [0, 1, 2]) if (!gone || rng.chance(0.72)) put(cell.x + x, cell.y + row(high) + dy, ink);
        letters(put, cell, number, left, row(high) - 11, ink, rng, gone ? 0.3 : 0);
      };
      mark(POLE.first, '1', mid - 3);
      mark(POLE.second, '2', mid - 3);
      // With a nail, down to what is under the paint.
      ['14 VI', '1983'].forEach((text, i) => letters(put, cell, text, mid + 1 - text.length * 3, row(POLE.second) + 6 + i * 11, [228, 212, 190], rng));
    }],
  },
  build: (f, { paint }) => {
    // Round the front of the pole, and into it past where anybody could see round to from there.
    const [r, sides, round] = [0.0778, 10, 4.2];
    const [top, foot] = [POLE.to - POLE.at, POLE.from - POLE.at];
    const at = (k: number, y: number): Point => {
      const a = (k / sides - 0.5) * round;
      const into = k === 0 || k === sides ? 0.9 : 1;
      return [Math.sin(a) * r * into, y, Math.cos(a) * r * into - r];
    };
    const u = (k: number): number => paint!.x + 0.5 + (k / sides) * (paint!.w - 1);
    const [t, b] = [paint!.y + 0.5, paint!.y + paint!.h - 0.5];
    for (let k = 0; k < sides; k++) {
      const [p, q, s, l] = [at(k, top), at(k + 1, top), at(k + 1, foot), at(k, foot)];
      const from: Point = [0, 0, -r * 2];
      f.triangle(p, q, s, f.uv(u(k), t), f.uv(u(k + 1), t), f.uv(u(k + 1), b), from);
      f.triangle(p, s, l, f.uv(u(k), t), f.uv(u(k + 1), b), f.uv(u(k), b), from);
    }
  },
};

/** By what its campsite's file calls it. */
export const FINDS: Readonly<Record<string, FindModel>> = {
  ph_carved_initials: carvedInitials,
  ph_creek_tin: creekTin,
  ls_float_with_a_name: glassFloat,
  ls_boot_in_the_planks: bootHeel,
  mf_the_table_carving: tableDates,
  mf_the_ramp_sign: rampSign,
  mf_the_pole_mark: poleMark,
};
