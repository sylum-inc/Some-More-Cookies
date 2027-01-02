/**
 * Everything on four legs, each from its own note in the campsite's file.
 */

import type { AnimalModel, Body, Cells, Hoop, Size } from './animalMaker.js';
import { HEAD, quad, type Parts, type Quad } from './animalQuads.js';
import { counter, ease, plain, type Coat } from './animalSheet.js';
import { mix, type Ink } from './sheet.js';
import type { Point } from './tubes.js';

/** What colour the light comes back out of an eye. */
const GREEN: Ink = [150, 235, 120];
const AMBER: Ink = [255, 176, 70];

/** Something round the eyes and across the face, over whatever is under it. */
const masked = (under: Coat, mask: Ink, from: number, to: number, low = 0.2, high = 0.72): Coat => (round, along, side, x, y) => {
  const k = ease(from - 0.05, from, along) * (1 - ease(to, to + 0.05, along)) * ease(low - 0.08, low, round) * (1 - ease(high, high + 0.1, round));
  return mix(under(round, along, side, x, y), mask, k);
};

/** Rings round a tail, wider than they are far apart. */
const ringed = (pale: Ink, dark: Ink, count: number, tip = 0.9): Coat => (_round, along) => (along > tip || (along * count) % 1 > 0.52 ? dark : pale);

const DOG: Omit<Quad, 'tall' | 'coat' | 'shine'> = {
  long: 1.36,
  chest: [0.15, 0.215],
  waist: [0.12, 0.155],
  haunch: [0.14, 0.18],
  neck: { long: 0.24, up: 0.74, size: [0.105, 0.135] },
  head: { long: 0.27, size: [0.142, 0.13], down: 0.16 },
  muzzle: { long: 0.17, size: [0.06, 0.058], nose: 0.6 },
  ear: { long: 0.27, wide: 0.18, out: 0.3 },
  leg: { thick: 0.062, ankle: 0.038, foot: 0.07 },
  tail: { long: 1.0, thick: [0.045, 0.09, 0.125, 0.11, 0.02], up: -0.62, curl: 0.42 },
  eye: { wide: 0.058 },
  goes: 'walks',
  rests: 'sits',
};

/**
 * "A bottle cap, a spoon, once a key": whatever it has gone and found. A spoon
 * it has by the end of the handle, out ahead of it and to one side; the others
 * hang out of the front of its mouth. They are only ever seen from the fire, so
 * each of them is rather stouter than it is.
 */
const CARRIES = ['spoon', 'bottle-cap', 'key'] as const;
const IN_ITS_MOUTH: NonNullable<Quad['wears']> = {
  wants: { spoon: [6, 14], 'bottle-cap': [6, 6], key: [6, 12] },
  coats: {
    spoon: (round, along) => mix([226, 228, 222], [136, 138, 136], ease(0.35, 0.9, round) * (along > 0.3 ? 0.5 : 1)),
    'bottle-cap': (round) => (round < 0.5 ? [206, 78, 44] : [188, 186, 178]),
    key: (round) => mix([212, 172, 90], [136, 104, 54], ease(0.3, 0.9, round)),
  },
  make(body, cells, { nose: [x, y] }) {
    const mouth: Point = [x - 0.018, y - 0.006, 0];
    const held = (name: (typeof CARRIES)[number], back: Point, rings: readonly (readonly [at: Point, size: Size])[], sides = 4): void => {
      body.joint(name, mouth, 'head');
      body.of(name, () => body.skin(rings.map(([[a, b, c], size]) => ({ at: [mouth[0] + a, mouth[1] + b, mouth[2] + c], size })), cells[name]!, { sides, back }));
    };
    const out = (far: number, up = 0): Point => [far * Math.cos(0.62), up, -far * Math.sin(0.62)];
    held('spoon', [0, 1, 0], [[out(-0.03, -0.002), [0.011, 0.006]], [out(0.02), [0.007, 0.007]], [out(0.084, 0.003), [0.008, 0.008]], [out(0.1), [0.022, 0.009]], [out(0.124, -0.002), [0.027, 0.01]], [out(0.15), [0.008, 0.005]]], 5);
    held('bottle-cap', [1, 0, 0], [[[0.018, -0.024, 0], [0.02, 0.006]], [[0.018, 0.01, 0], [0.02, 0.006]]]);
    held('key', [1, 0, 0], [[[0, 0.004, 0], [0.007, 0.006]], [[0.006, -0.03, 0.002], [0.007, 0.006]], [[0.006, -0.034, 0.002], [0.019, 0.006]], [[0.006, -0.062, 0.002], [0.018, 0.006]]]);
  },
  move(pose, { carries }) {
    const { named, joints } = pose.hide;
    // However far down its head is, what it has by one end stays as it was, or it would be stuck into the ground.
    let level = 0;
    for (let joint = named['head']!; joint >= 0; joint = joints[joint]!.parent) level -= pose.turn[joint * 3 + 2]!;
    for (const name of CARRIES) {
      pose.size[named[name]!] = carries === name ? 1 : 0;
      pose.bend(named[name]!, 0, 0, level);
    }
  },
};

const fox = (red: Ink, back: Ink, throat: Ink, sock: Ink, tip: Ink): Quad['coat'] => ({
  body: counter(back, red, throat, 0.74),
  // White up the cheeks from under the chin.
  head: (round, along) => {
    if (along > 0.955) return [26, 22, 22];
    const cheek = ease(0.5, 0.66, round + (along > HEAD.brow ? 0.12 : 0));
    return mix(mix(back, red, ease(0, 0.4, round)), throat, cheek);
  },
  leg: (_round, along) => mix(red, sock, ease(0.34, 0.56, along)),
  tail: (round, along) => (along > 0.8 ? tip : mix(mix(back, red, ease(0, 0.5, round)), throat, ease(0.75, 1, round) * 0.4)),
  ear: (_round, along) => (along < 0.62 ? mix(sock, red, 0.12) : red),
  inside: (_round, along) => mix(throat, red, along < 0.2 ? 0.5 : 0.15),
});

/** Something with its legs folded under it that sits up on them. */
const SQUIRREL: Omit<Quad, 'tall' | 'coat' | 'shine'> = {
  long: 1.42,
  rump: 1.04,
  arch: 0.12,
  chest: [0.24, 0.28],
  waist: [0.29, 0.31],
  haunch: [0.33, 0.37],
  neck: { long: 0.16, up: 0.55, size: [0.2, 0.21] },
  head: { long: 0.36, size: [0.22, 0.215], down: 0.25 },
  muzzle: { long: 0.15, size: [0.1, 0.1], nose: 0.6 },
  ear: { long: 0.24, wide: 0.2, out: 0.3 },
  leg: { thick: 0.1, ankle: 0.055, foot: 0.2 },
  folded: true,
  tail: { long: 1.75, thick: [0.1, 0.24, 0.3, 0.28, 0.12], up: 1.2, curl: 0.62, flat: 0.8 },
  eye: { wide: 0.11, forward: 0.3 },
  goes: 'bounds',
  rests: 'sits up',
  legSides: 4,
};

const squirrel = (back: Ink, side: Ink, belly: Ink, brush: Ink, edge: Ink): Quad['coat'] => ({
  // A dark line where the back stops and the belly starts.
  body: (round, along, at, x, y) => (round > 0.62 && round < 0.72 ? mix(side, [40, 32, 30], 0.7) : counter(back, side, belly, 0.66)(round, along, at, x, y)),
  // Pale round the eye.
  head: masked(counter(back, side, belly, 0.6), belly, 0.5, 0.66, 0.24, 0.42),
  leg: (_round, along) => mix(side, belly, ease(0.7, 1, along) * 0.3),
  tail: (round, along) => mix(brush, edge, Math.max(ease(0.36, 0.6, round) * (1 - ease(0.8, 1, round)), along > 0.9 ? 1 : 0)),
  ear: (_round, along) => (along < 0.4 ? mix(back, [30, 24, 22], 0.6) : side),
  inside: plain(mix(side, belly, 0.4)),
});

/** Down a trunk headfirst, or out across the dark with everything spread. */
const flying = (tall: number, back: Ink, belly: Ink): Quad => ({
  ...SQUIRREL,
  tall,
  long: 1.6,
  arch: 0.05,
  waist: [0.27, 0.25],
  haunch: [0.3, 0.3],
  head: { long: 0.36, size: [0.24, 0.22], down: 0.2 },
  muzzle: { long: 0.12, size: [0.1, 0.09], nose: 0.6 },
  // Eyes for the dark.
  eye: { wide: 0.17, set: 0.4, forward: 0.5 },
  ear: { long: 0.22, wide: 0.2, out: 0.4, round: true },
  tail: { long: 1.6, thick: [0.12, 0.26, 0.3, 0.28, 0.14], up: 0.1, curl: 0.15, flat: 0.28 },
  shine: AMBER,
  coat: {
    body: counter(back, mix(back, [60, 52, 46], 0.3), belly, 0.7),
    head: masked(counter(back, back, belly, 0.6), [44, 38, 36], 0.5, 0.68, 0.2, 0.46),
    leg: (_round, along) => mix(back, belly, ease(0.5, 0.9, along) * 0.6),
    tail: (round) => mix(back, belly, ease(0.7, 1, round) * 0.7),
    ear: plain(mix(back, belly, 0.25)),
  },
  wears: {
    wants: { web: [16, 16] },
    coats: { web: (round) => (round > 0.84 ? [44, 38, 36] : mix(back, belly, 0.2)) },
    make(body, cells, { tall: t }) {
      // The skin between its wrists and its ankles.
      for (const side of [1, -1] as const) {
        const name = side > 0 ? 'webR' : 'webL';
        body.joint(name, [0, 0.55 * t, 0]);
        const on = (x: number, z: number, across: number, down: number) => [[x * t, 0.6 * t, side * z * t] as const, across, down] as const;
        body.of(name, () => body.leaf([on(0.62, 0.1, 0.5, 0), on(0.78, 0.82, 1, 0.1), on(0.1, 0.72, 0.8, 0.5), on(-0.78, 0.88, 1, 0.9), on(-0.68, 0.1, 0.5, 1)], cells['web']!));
      }
    },
    move(pose, { aloft }) {
      const { named } = pose.hide;
      for (const name of ['webR', 'webL']) pose.size[named[name]!] = aloft > 0.5 ? 1 : 0;
    },
  },
});

const MOUSE: Omit<Quad, 'tall' | 'coat' | 'shine'> = {
  ...SQUIRREL,
  long: 1.5,
  arch: 0.16,
  neck: { long: 0.1, up: 0.3, size: [0.22, 0.24] },
  head: { long: 0.4, size: [0.24, 0.24], down: 0.32 },
  muzzle: { long: 0.24, size: [0.11, 0.11], nose: 0.4 },
  ear: { long: 0.38, wide: 0.36, out: 0.5, round: true },
  leg: { thick: 0.07, ankle: 0.04, foot: 0.16 },
  tail: { long: 1.7, thick: [0.05, 0.045, 0.04, 0.03, 0.015], up: -0.55, curl: 0.5 },
  eye: { wide: 0.14, set: 0.5, forward: 0.45 },
  rests: 'crouches',
  sides: 6,
  legSides: 3,
};

/** Flat tail, small ears, and something in its teeth if it is `towing`. */
const beaver = (back: Ink, side: Ink, towing: boolean): Quad => ({
  ...DOG,
  tall: 0.32,
  long: 1.9,
  rump: 1.06,
  arch: 0.14,
  chest: [0.36, 0.38],
  waist: [0.42, 0.42],
  haunch: [0.4, 0.42],
  neck: { long: 0.14, up: 0.4, size: [0.27, 0.27] },
  head: { long: 0.36, size: [0.24, 0.22], down: 0.02 },
  muzzle: { long: 0.18, size: [0.15, 0.13], nose: 0.75 },
  ear: { long: 0.1, wide: 0.14, out: 0.6, round: true },
  leg: { thick: 0.1, ankle: 0.07, foot: 0.18 },
  tail: { long: 1.0, thick: [0.14, 0.2, 0.27, 0.27, 0.1], up: -0.12, flat: 0.16 },
  eye: { wide: 0.07, set: 0.4, forward: 0.5 },
  rests: 'stands',
  swims: 0.74,
  shine: AMBER,
  coat: {
    body: counter(back, side, mix(side, [60, 46, 36], 0.4), 0.6),
    head: (round, along) => (along > 0.94 ? [30, 25, 24] : mix(back, mix(side, [170, 130, 92], 0.4), ease(0.2, 0.8, round))),
    leg: plain([58, 46, 40]),
    // Scales on it, in rows.
    tail: (_round, along, _side, x, y) => (along < 0.16 ? side : (x + (y % 6 < 3 ? 0 : 2)) % 4 < 2 && y % 3 < 2 ? [62, 56, 54] : [46, 42, 42]),
    ear: plain(back),
  },
  ...(towing
    ? {
        wears: {
          wants: { stick: [6, 24], leaves: [12, 12] },
          coats: {
            stick: (_round: number, along: number): Ink => (along < 0.1 ? [206, 178, 128] : [96, 84, 66]),
            leaves: (round: number, along: number): Ink => mix([92, 116, 58], [58, 82, 44], (round + along) / 2),
          },
          make(body: Body, cells: Cells, { nose, tall: t }: Parts) {
            body.of('head', () => {
              const [x, y] = [nose[0] - 0.08 * t, nose[1] - 0.1 * t];
              const along = (far: number, up = 0): Point => [x - far * t * 0.62, y + up * t, far * t * 0.78];
              body.skin([-0.55, 0.4, 1.5, 2.7].map((far, i) => ({ at: along(far, i * 0.02), size: [0.045 * t * (1 - i * 0.2), 0.045 * t * (1 - i * 0.2)] as const })), cells['stick']!, { sides: 4, back: [0, 1, 0] });
              for (const [far, up, k] of [[1.3, 0.28, 1], [1.9, 0.34, -1], [2.4, 0.2, 1], [2.8, 0.26, -1]] as const) {
                const [a, b] = [along(far, 0.02), along(far + 0.5, up)];
                body.leaf([[a, 0, 1], [[b[0] + 0.2 * t * k, b[1] - 0.06 * t, b[2]], 0, 0], [[b[0] + 0.05 * t, b[1] + 0.08 * t, b[2] + 0.24 * t], 1, 0]], cells['leaves']!);
              }
            });
          },
        },
      }
    : {}),
});

/** Fleece, and the farm's mark on it. */
const FLEECE: Ink = [186, 178, 160];
const SMIT: Ink = [150, 62, 56];

export const FOUR_LEGGED: Readonly<Record<string, AnimalModel>> = {
  /* --------------------------------------------------- Small, on four legs */

  douglas_squirrel: quad({ ...SQUIRREL, tall: 0.095, shine: AMBER, coat: squirrel([98, 74, 54], [112, 84, 58], [198, 138, 78], [84, 64, 50], [178, 162, 138]) }),
  red_squirrel_north: quad({ ...SQUIRREL, tall: 0.1, shine: AMBER, coat: squirrel([146, 80, 46], [152, 92, 58], [214, 206, 190], [140, 72, 40], [58, 42, 34]) }),
  flying_squirrel: quad(flying(0.082, [128, 108, 88], [206, 198, 184])),
  flying_squirrel_cedar: quad(flying(0.084, [116, 92, 70], [198, 184, 164])),
  deer_mouse: quad({
    ...MOUSE,
    tall: 0.042,
    shine: AMBER,
    coat: {
      body: counter([112, 82, 58], [152, 108, 70], [216, 210, 198], 0.62),
      head: counter([118, 88, 62], [152, 110, 74], [216, 210, 198], 0.56),
      leg: (_round, along) => mix([152, 108, 70], [220, 212, 200], ease(0.2, 0.5, along)),
      tail: (round) => (round < 0.5 ? [104, 80, 62] : [206, 196, 182]),
      ear: plain([128, 104, 88]),
      inside: plain([172, 138, 122]),
    },
  }),
  // "Perfectly flat bouncing arcs." Two feet, and a tail to steer with.
  kangaroo_rat: quad({
    ...MOUSE,
    tall: 0.062,
    rump: 1.16,
    arch: 0.12,
    haunch: [0.34, 0.42],
    head: { long: 0.42, size: [0.3, 0.27], down: 0.2 },
    muzzle: { long: 0.18, size: [0.12, 0.11], nose: 0.5 },
    ear: { long: 0.16, wide: 0.18, out: 0.5, round: true },
    leg: { thick: 0.085, ankle: 0.045, foot: 0.36 },
    tail: { long: 2.7, thick: [0.05, 0.045, 0.045, 0.05, 0.13, 0.03], up: -0.2, curl: 0.75 },
    eye: { wide: 0.17, set: 0.5, forward: 0.4 },
    goes: 'hops',
    shine: AMBER,
    coat: {
      body: counter([168, 130, 88], [190, 152, 106], [226, 218, 202], 0.62),
      head: masked(counter([168, 130, 88], [196, 160, 114], [226, 218, 202], 0.56), [226, 218, 202], 0.4, 0.5, 0.3, 0.6),
      leg: (_round, along) => mix([190, 152, 106], [226, 218, 202], ease(0.3, 0.6, along)),
      tail: (round, along) => (along > 0.68 ? (along > 0.94 ? [220, 212, 198] : [70, 56, 46]) : round < 0.45 ? [120, 92, 66] : [220, 212, 198]),
      ear: plain([150, 118, 84]),
    },
  }),
  // "Trades." And is on its way back with something that shines.
  pack_rat: quad({
    ...MOUSE,
    tall: 0.09,
    long: 1.55,
    ear: { long: 0.3, wide: 0.3, out: 0.5, round: true },
    eye: { wide: 0.12, set: 0.5, forward: 0.45 },
    tail: { long: 1.45, thick: [0.075, 0.075, 0.08, 0.07, 0.03], up: -0.45, curl: 0.5 },
    rests: 'sits up',
    shine: AMBER,
    coat: {
      body: counter([96, 82, 68], [138, 114, 86], [210, 202, 186], 0.66),
      head: counter([98, 84, 70], [134, 112, 88], [210, 202, 186], 0.6),
      leg: (_round, along) => mix([138, 114, 86], [214, 206, 192], ease(0.4, 0.7, along)),
      tail: (round) => (round < 0.5 ? [84, 72, 62] : [196, 186, 170]),
      ear: plain([112, 96, 84]),
      inside: plain([162, 134, 120]),
    },
    wears: {
      wants: { shiny: [6, 6] },
      coats: { shiny: (round) => (round < 0.5 ? [236, 230, 214] : [150, 148, 146]) },
      make(body, cells, { nose, tall: t }) {
        body.of('head', () => body.slab({ at: [nose[0] + 0.03 * t, nose[1] - 0.05 * t, 0], size: [0.1 * t, 0.05 * t, 0.34 * t], yaw: 0.3, top: cells['shiny']! }));
      },
    },
  }),
  // "A round grey thing that appears on a rock."
  pika: quad({
    ...MOUSE,
    tall: 0.105,
    long: 1.3,
    arch: 0.14,
    chest: [0.32, 0.36],
    waist: [0.38, 0.4],
    haunch: [0.36, 0.4],
    neck: { long: 0.06, up: 0.4, size: [0.27, 0.29] },
    head: { long: 0.36, size: [0.26, 0.25], down: 0.2 },
    muzzle: { long: 0.14, size: [0.15, 0.13], nose: 0.6 },
    ear: { long: 0.24, wide: 0.32, out: 0.6, round: true },
    leg: { thick: 0.09, ankle: 0.055, foot: 0.13 },
    tail: { long: 0, thick: [0.1, 0.05], up: 0 },
    eye: { wide: 0.1, set: 0.5, forward: 0.4 },
    legSides: 4,
    shine: AMBER,
    coat: {
      body: counter([118, 108, 94], [136, 124, 106], [176, 166, 148], 0.66),
      head: counter([122, 110, 94], [142, 126, 106], [178, 168, 150], 0.6),
      leg: plain([150, 138, 120]),
      tail: plain([150, 138, 120]),
      ear: (_round, along) => (along < 0.16 ? [208, 202, 190] : [84, 76, 70]),
      inside: (_round, along) => (along < 0.16 ? [208, 202, 190] : [110, 96, 88]),
    },
  }),
  // "Pours between the rocks like something spilled." White, for the winter, but for the end of its tail.
  ermine: quad({
    ...SQUIRREL,
    tall: 0.066,
    long: 2.9,
    rump: 1.05,
    arch: 0.16,
    chest: [0.27, 0.3],
    waist: [0.26, 0.28],
    haunch: [0.29, 0.32],
    neck: { long: 0.5, up: 0.62, size: [0.24, 0.25] },
    head: { long: 0.42, size: [0.24, 0.2], down: 0.1 },
    muzzle: { long: 0.18, size: [0.13, 0.1], nose: 0.6 },
    ear: { long: 0.18, wide: 0.26, out: 0.5, round: true },
    leg: { thick: 0.12, ankle: 0.075, foot: 0.14 },
    folded: false,
    tail: { long: 1.6, thick: [0.09, 0.1, 0.11, 0.11, 0.03], up: 0.1, curl: 0.2 },
    eye: { wide: 0.12, set: 0.45, forward: 0.6 },
    rests: 'rears',
    shine: GREEN,
    coat: {
      body: counter([216, 212, 202], [222, 218, 208], [226, 222, 208], 0.6),
      head: (_round, along) => (along > 0.95 ? [40, 32, 32] : [220, 216, 206]),
      leg: plain([216, 212, 202]),
      tail: (_round, along) => (along > 0.6 ? [26, 23, 23] : [218, 214, 202]),
      ear: plain([206, 196, 184]),
      rough: 0.12,
    },
  }),
  // "Absolutely motionless, and only visible because the steam moves around it."
  arctic_hare: quad({
    ...SQUIRREL,
    tall: 0.24,
    long: 1.42,
    rump: 1.02,
    arch: 0.1,
    chest: [0.21, 0.26],
    waist: [0.25, 0.3],
    haunch: [0.27, 0.36],
    neck: { long: 0.18, up: 0.7, size: [0.17, 0.18] },
    head: { long: 0.32, size: [0.16, 0.165], down: 0.22 },
    muzzle: { long: 0.15, size: [0.1, 0.1], nose: 0.7 },
    ear: { long: 0.58, wide: 0.19, out: 0.16, back: 0.5 },
    leg: { thick: 0.085, ankle: 0.055, foot: 0.24 },
    tail: { long: 0.2, thick: [0.06, 0.1, 0.05], up: 0.6 },
    eye: { wide: 0.085, set: 0.6, forward: 0.15 },
    rests: 'crouches',
    shine: AMBER,
    coat: {
      body: counter([168, 164, 158], [198, 194, 186], [222, 218, 210], 0.6),
      head: masked(counter([160, 154, 148], [190, 184, 176], [220, 216, 208], 0.6), [226, 222, 214], 0.52, 0.66, 0.2, 0.4),
      leg: plain([206, 202, 194]),
      tail: plain([224, 220, 212]),
      ear: (_round, along) => (along < 0.24 ? [34, 30, 30] : [178, 172, 164]),
      inside: (_round, along) => (along < 0.2 ? [34, 30, 30] : [196, 178, 168]),
    },
  }),
  // "Enormous eyes, banded tail, hands."
  ringtail: quad({
    ...DOG,
    tall: 0.155,
    long: 1.8,
    rump: 1.08,
    arch: 0.05,
    chest: [0.18, 0.23],
    waist: [0.17, 0.2],
    haunch: [0.2, 0.25],
    neck: { long: 0.24, up: 0.6, size: [0.14, 0.15] },
    head: { long: 0.3, size: [0.19, 0.165], down: 0.12 },
    muzzle: { long: 0.17, size: [0.075, 0.07], nose: 0.6 },
    ear: { long: 0.36, wide: 0.28, out: 0.5, round: true },
    leg: { thick: 0.08, ankle: 0.048, foot: 0.12 },
    tail: { long: 2.3, thick: [0.09, 0.19, 0.24, 0.24, 0.12], up: -0.3, curl: 1.1 },
    eye: { wide: 0.13, set: 0.3, forward: 0.9 },
    rests: 'sits up',
    shine: GREEN,
    coat: {
      body: counter([112, 92, 70], [160, 132, 98], [220, 208, 184], 0.68),
      // White over and under eyes that are most of its face.
      head: (round, along) => {
        if (along > 0.955) return [30, 24, 24];
        const face = mix([128, 106, 80], [164, 138, 104], ease(0, 0.4, round));
        if (along > 0.44 && along < 0.72 && round > 0.14 && round < 0.74) return along > 0.53 && along < 0.66 && round > 0.3 && round < 0.58 ? [52, 42, 38] : [226, 218, 200];
        return round > 0.6 ? [222, 212, 192] : face;
      },
      leg: (_round, along) => mix([156, 130, 98], [196, 180, 154], ease(0.5, 1, along)),
      tail: ringed([222, 214, 198], [36, 31, 30], 7, 0.92),
      ear: (_round, along) => mix([206, 192, 170], [150, 126, 98], ease(0, 0.4, along)),
      inside: plain([206, 180, 160]),
    },
  }),

  /* ------------------------------------------------------ The size of a dog */

  // "Has a notch in one ear."
  shore_fox: quad({ ...DOG, tall: 0.38, notch: 0.36, shine: GREEN, coat: fox([176, 94, 46], [138, 72, 38], [222, 212, 196], [44, 34, 32], [226, 218, 204]), wears: IN_ITS_MOUTH }),
  // "Ears far too big for it."
  kit_fox: quad({
    ...DOG,
    tall: 0.29,
    long: 1.3,
    ear: { long: 0.54, wide: 0.32, out: 0.42 },
    muzzle: { long: 0.15, size: [0.052, 0.05], nose: 0.55 },
    head: { long: 0.26, size: [0.145, 0.128], down: 0.16 },
    eye: { wide: 0.074 },
    shine: GREEN,
    coat: fox([192, 160, 118], [150, 132, 110], [230, 220, 202], [176, 148, 112], [38, 32, 32]),
  }),
  coyote: quad({
    ...DOG,
    tall: 0.58,
    long: 1.28,
    muzzle: { long: 0.22, size: [0.062, 0.062], nose: 0.62 },
    ear: { long: 0.24, wide: 0.15, out: 0.26 },
    leg: { thick: 0.06, ankle: 0.036, foot: 0.07 },
    tail: { long: 0.7, thick: [0.05, 0.085, 0.1, 0.085, 0.015], up: -1.05, curl: 0.2 },
    eye: { wide: 0.045 },
    rests: 'stands',
    shine: GREEN,
    coat: fox([158, 128, 92], [104, 90, 74], [206, 196, 176], [160, 124, 84], [42, 36, 34]),
  }),
  // "Has a torn ear", and hands.
  raccoon: quad({
    ...DOG,
    tall: 0.28,
    long: 1.5,
    rump: 1.12,
    arch: 0.14,
    chest: [0.26, 0.32],
    waist: [0.29, 0.35],
    haunch: [0.28, 0.35],
    neck: { long: 0.18, up: 0.3, size: [0.2, 0.21] },
    head: { long: 0.32, size: [0.25, 0.2], down: 0.2 },
    muzzle: { long: 0.16, size: [0.09, 0.08], nose: 0.7 },
    ear: { long: 0.18, wide: 0.19, out: 0.5, round: true },
    notch: 0.4,
    leg: { thick: 0.1, ankle: 0.058, foot: 0.16 },
    tail: { long: 1.05, thick: [0.08, 0.13, 0.15, 0.13, 0.06], up: -0.35, curl: 0.3 },
    eye: { wide: 0.066, set: 0.3, forward: 0.8 },
    rests: 'sits up',
    shine: AMBER,
    coat: {
      body: counter([74, 68, 62], [122, 114, 104], [150, 142, 130], 0.8),
      head: (round, along) => {
        if (along > 0.96) return [24, 20, 20];
        const pale: Ink = [196, 190, 178];
        // The mask runs down from the inner corner of each eye to the cheek, and is wider there.
        const mask = Math.hypot((along - 0.62 - (round - 0.4) * 0.1) / 0.1, (round - 0.46) / 0.32) < 1;
        if (mask || (along > 0.6 && round < 0.07)) return [32, 28, 28];
        if (along > 0.47) return pale;
        return mix([112, 106, 98], pale, ease(0.6, 0.9, round));
      },
      leg: (_round, along) => mix([92, 86, 80], [44, 38, 36], ease(0.4, 0.8, along)),
      tail: ringed([164, 154, 138], [42, 37, 35], 5, 0.86),
      ear: (_round, along) => (along < 0.3 ? [198, 192, 180] : [92, 86, 80]),
      inside: plain([170, 158, 146]),
    },
  }),

  // "Slaps its tail exactly once if you are careless." Mostly a head, a back and a wake.
  beaver: quad(beaver([104, 70, 46], [122, 82, 52], false)),
  // "Crosses from the island most nights, towing something."
  beaver_narrows: quad(beaver([88, 60, 42], [108, 74, 50], true)),

  /* ----------------------------------------------------------------- Hooves */

  // "It is impossible to feel alone with a sheep looking at you."
  hill_sheep: quad({
    ...DOG,
    tall: 0.72,
    long: 1.36,
    rump: 1.0,
    arch: 0.03,
    chest: [0.27, 0.32],
    waist: [0.31, 0.345],
    haunch: [0.28, 0.32],
    neck: { long: 0.2, up: 0.72, size: [0.15, 0.18] },
    head: { long: 0.26, size: [0.095, 0.11], down: 0.42 },
    muzzle: { long: 0.17, size: [0.066, 0.07], nose: 0.75 },
    ear: { long: 0.17, wide: 0.09, out: 1.35 },
    leg: { thick: 0.055, ankle: 0.036, foot: 0.045, apart: 0.14 },
    tail: { long: 0.3, thick: [0.06, 0.07, 0.03], up: -1.25 },
    eye: { wide: 0.045, set: 0.7, forward: 0.3 },
    rests: 'stands',
    shine: GREEN,
    coat: {
      // The mark is on one side of the rump, and has run.
      body: (round, along, side, x, y) => {
        const wool = mix(FLEECE, [142, 134, 118], ease(0.62, 1, round));
        const off = Math.hypot((along - 0.25) / 0.12, (round - 0.34) / (round > 0.34 ? 0.3 : 0.18)) + ((x * 7 + y * 5) % 3) * 0.08;
        return side > 0 ? mix(SMIT, wool, 0.16 + 0.84 * ease(0.7, 1.15, off)) : wool;
      },
      head: (round, along) => {
        if (along < 0.34) return FLEECE;
        // Black, and white about the nose, and not two of them alike.
        return along > 0.8 && round < 0.7 ? [196, 190, 178] : along > 0.5 && round < 0.12 ? [180, 174, 162] : [42, 37, 36];
      },
      leg: (_round, along) => (along < 0.3 ? FLEECE : along > 0.5 && along < 0.62 ? [122, 116, 108] : [46, 41, 40]),
      tail: plain(FLEECE),
      ear: plain([48, 42, 41]),
      eye: [58, 48, 24],
      rough: 0.34,
    },
    wears: {
      wants: { horn: [8, 16] },
      coats: { horn: (_round, along) => ((along * 7) % 1 > 0.6 ? [120, 108, 88] : [168, 154, 128]) },
      make(body, cells, { crown, headWide, tall: t }) {
        // Back, down, round and forward again.
        for (const side of [1, -1] as const) {
          const turn = (i: number): Hoop => {
            const a = 1.25 + i * 1.05;
            const r = 0.088 * t * (1 + i * 0.06);
            return { at: [crown[0] - 0.045 * t + Math.cos(a) * r, crown[1] - 0.075 * t + Math.sin(a) * r, side * (headWide * 0.62 + i * 0.014 * t)], size: [0.028 * t * (1 - i * 0.17), 0.028 * t * (1 - i * 0.17)] };
          };
          body.of('head', () => body.skin([0, 1, 2, 3, 4].map(turn), cells['horn']!, { sides: 4 }));
        }
      },
    },
  }),
  // "They cross the line and do not look at it."
  pronghorn: quad({
    ...DOG,
    tall: 0.9,
    long: 1.24,
    chest: [0.14, 0.215],
    waist: [0.13, 0.17],
    haunch: [0.15, 0.2],
    neck: { long: 0.42, up: 0.92, size: [0.08, 0.115] },
    head: { long: 0.22, size: [0.08, 0.09], down: 0.4 },
    muzzle: { long: 0.18, size: [0.048, 0.05], nose: 0.7 },
    ear: { long: 0.17, wide: 0.08, out: 0.55, back: 0.3 },
    leg: { thick: 0.046, ankle: 0.024, foot: 0.035 },
    tail: { long: 0.13, thick: [0.04, 0.045, 0.02], up: -0.4 },
    eye: { wide: 0.05, set: 0.8, forward: 0.1 },
    rests: 'stands',
    shine: GREEN,
    coat: {
      // White behind, white below, and two white bars across the throat.
      body: (round, along) => (along < 0.12 || round > 0.6 ? [226, 218, 202] : mix([150, 104, 62], [178, 130, 80], ease(0, 0.5, round))),
      head: (round, along) => {
        if (along > 0.95) return [34, 28, 27];
        if (along < 0.3 && round > 0.55) return along < 0.09 || (along > 0.16 && along < 0.24) ? [226, 218, 202] : [120, 82, 52];
        if (along > 0.66 && round < 0.5) return [52, 42, 38];
        return round > 0.6 ? [222, 212, 194] : [170, 122, 76];
      },
      leg: (_round, along) => mix([176, 128, 80], [206, 180, 144], ease(0.4, 0.9, along)),
      tail: plain([226, 218, 202]),
      ear: plain([140, 100, 64]),
    },
    wears: {
      wants: { horn: [6, 12] },
      coats: { horn: plain([36, 31, 31]) },
      make(body, cells, { crown, tall: t }) {
        for (const side of [1, -1] as const) {
          const on = (x: number, y: number, z: number, k: number): Hoop => ({ at: [crown[0] + x * t, crown[1] + y * t, side * (0.045 + z) * t], size: [0.013 * t * k, 0.024 * t * k] });
          body.of('head', () => {
            body.skin([on(-0.02, -0.02, 0, 1.3), on(-0.01, 0.11, 0.02, 1.1), on(-0.015, 0.2, 0.035, 0.7), on(-0.055, 0.25, 0.02, 0.2)], cells['horn']!, { sides: 4 });
            body.skin([on(0, 0.09, 0.015, 0.8), on(0.05, 0.135, 0.02, 0.2)], cells['horn']!, { sides: 3 });
          });
        }
      },
    },
  }),
  // "An enormous dark shape lifting its head with water running off it."
  moose_sign: quad({
    ...DOG,
    tall: 1.95,
    long: 1.2,
    rump: 0.9,
    arch: -0.02,
    chest: [0.15, 0.25],
    waist: [0.15, 0.2],
    haunch: [0.14, 0.18],
    neck: { long: 0.3, up: 0.28, size: [0.09, 0.14] },
    head: { long: 0.24, size: [0.075, 0.09], down: 0.5 },
    muzzle: { long: 0.26, size: [0.06, 0.075], nose: 0.95 },
    ear: { long: 0.15, wide: 0.075, out: 0.8, back: 0.4 },
    leg: { thick: 0.05, ankle: 0.026, foot: 0.05 },
    tail: { long: 0.08, thick: [0.03, 0.03, 0.015], up: -1 },
    eye: { wide: 0.022, set: 0.8, forward: 0.1 },
    rests: 'feeds',
    // To its knees.
    swims: 0,
    shine: null,
    coat: {
      body: counter([44, 34, 29], [62, 46, 37], [50, 40, 34], 0.6),
      head: (_round, along) => mix([56, 43, 36], [88, 70, 58], ease(0.7, 1, along)),
      leg: (_round, along) => mix([60, 46, 38], [146, 132, 114], ease(0.3, 0.55, along)),
      tail: plain([44, 34, 29]),
      ear: plain([70, 54, 44]),
    },
    wears: {
      wants: { antler: [16, 16], bell: [6, 10] },
      coats: { antler: (round) => mix([172, 150, 116], [132, 108, 80], round), bell: plain([44, 34, 29]) },
      make(body, cells, { crown, head, tall: t }) {
        body.of('head', () => {
          // The flap under its chin.
          body.skin([{ at: [head[0] + 0.12 * t, head[1] - 0.12 * t, 0], size: [0.02 * t, 0.03 * t] }, { at: [head[0] + 0.11 * t, head[1] - 0.27 * t, 0], size: [0.008 * t, 0.012 * t] }], cells['bell']!, { sides: 4 });
          for (const side of [1, -1] as const) {
            const on = (x: number, y: number, z: number, u: number, v: number) => [[crown[0] + x * t, crown[1] + y * t, side * z * t] as const, u, v] as const;
            body.skin([{ at: [crown[0], crown[1], side * 0.04 * t], size: [0.018 * t, 0.018 * t] }, { at: [crown[0] - 0.02 * t, crown[1] + 0.02 * t, side * 0.2 * t], size: [0.016 * t, 0.016 * t] }], cells['antler']!, { sides: 4, back: [0, 1, 0] });
            // Palms like two hands held out, and the points along the edge of them.
            body.leaf([on(0.02, 0.0, 0.17, 0.2, 0.9), on(0.19, 0.08, 0.3, 0.9, 0.8), on(0.1, 0.14, 0.36, 0.8, 0.5), on(0.12, 0.26, 0.44, 1, 0.3), on(0, 0.2, 0.42, 0.6, 0.3), on(-0.04, 0.32, 0.46, 0.5, 0), on(-0.1, 0.2, 0.4, 0.3, 0.3), on(-0.2, 0.24, 0.4, 0, 0.1), on(-0.14, 0.04, 0.24, 0.1, 0.8)], cells['antler']!, { up: [0, 1, 0] });
          }
        });
      },
    },
  }),
};
