/** What there is to find at Longlight Shore: along the line of the wrack, and between two planks. */

import { blitText } from '../bitmapFont.js';
import type { FindModel } from '../findMaker.js';
import { card, facing, flat, letters, paper, penned, round } from '../findParts.js';
import { blotches, fillCell, mix, type Ink } from '../sheet.js';
import type { Point } from '../tubes.js';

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

/** By what its file calls them. */
export const LONGLIGHT_SHORE: Readonly<Record<string, FindModel>> = {
  ls_float_with_a_name: glassFloat,
  ls_boot_in_the_planks: bootHeel,
  ls_light_stutters: outage,
};
