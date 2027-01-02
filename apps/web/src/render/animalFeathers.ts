/**
 * The birds, each from its own note in the campsite's file.
 */

import type { AnimalModel } from './animalMaker.js';
import { BIRD_HEAD, bird, type Bird } from './animalBirds.js';
import { ease, plain, type Coat } from './animalSheet.js';
import { mix, type Ink } from './sheet.js';

const DARK: Ink = [30, 28, 30];
const HORN: Ink = [62, 56, 52];

/** A wing is painted by how far out along it and how far back from the front edge of it, 0 to 1 each. */
const wing = (ink: (out: number, back: number, x: number, y: number) => Ink): Coat => (round, along, side, x, y) => ink((1 + side * round) / 2, along, x, y);

/** Long feathers side by side, with the edge of each one showing. */
const quills = (ink: Ink, edge: Ink, every = 4): ((x: number, y: number) => Ink) => (x, y) => ((x + Math.floor(y / 2)) % every < 2 ? ink : edge);

/** Blotches in rows, two texels to each, which is what a mottled bird is made of from here. */
const barred = (ink: Ink, other: Ink, every = 6): Coat => (_round, _along, _side, x, y) => ((y + ((x >> 1) % 2) * 2) % every < every / 2 ? ink : other);

/** Pale underneath and dark on top, with the edge of it at `at`. */
const under = (back: Ink, belly: Ink, at = 0.5): Coat => (round) => mix(back, belly, ease(at - 0.1, at + 0.1, round));

/** A wing with a dark tip, darker flight feathers and a bar or two across the shoulder of it. */
const folded = (cover: Ink, flight: Ink, bars?: Ink): Coat =>
  wing((out, back, x, y) => {
    if (bars && out > 0.12 && out < 0.62 && (Math.abs(out + back * 0.32 - 0.5) < 0.05 || Math.abs(out + back * 0.32 - 0.68) < 0.045)) return bars;
    return out + back * 0.32 > 0.62 ? quills(flight, mix(flight, cover, 0.45))(x, y) : cover;
  });

const open = (cover: Ink, flight: Ink, bar?: Ink): Coat =>
  wing((out, back, x) => {
    if (bar && back > 0.42 && back < 0.6) return bar;
    return back > 0.46 || out > 0.72 ? (x % 4 < 2 ? flight : mix(flight, cover, 0.4)) : cover;
  });

const PERCHER = {
  upright: 0.62,
  body: [0.3, 0.33],
  neck: { long: 0.13, size: [0.23, 0.24] },
  head: { long: 0.36, size: [0.215, 0.22] },
  bill: { long: 0.18, size: [0.05, 0.055] },
  tail: { long: 0.85, wide: 0.26 },
  wing: { span: 3.1, broad: 0.8, tip: 'round', past: 0.08 },
  leg: { long: 0.36, thick: 0.022, foot: 0.22 },
  eye: { wide: 0.095 },
  goes: 'hops',
  flies: 'bounds',
  beats: 5,
  does: 'feeds',
  shine: null,
} as const satisfies Partial<Bird>;

const OWL = {
  upright: 1.16,
  body: [0.36, 0.34],
  neck: { long: 0.04, size: [0.34, 0.31], up: 1.35 },
  head: { long: 0.42, size: [0.36, 0.32] },
  bill: { long: 0.09, size: [0.045, 0.07], bend: -0.08 },
  tail: { long: 0.4, wide: 0.34 },
  wing: { span: 4.3, broad: 1.05, tip: 'round', past: 0.24 },
  leg: { long: 0.16, thick: 0.05, foot: 0.2 },
  face: [0.35, 0.31],
  eye: { wide: 0.13, up: 0.12 },
  goes: 'walks',
  flies: 'glides',
  beats: 2.4,
} as const satisfies Partial<Bird>;

/** Two of these sit in different campsites, and are the same bird by another name. */
const jay = (cap: Ink, back: Ink, belly: Ink, soft: number): Bird => ({
  ...PERCHER,
  trunk: 0.125,
  body: [0.31 * soft, 0.33 * soft],
  neck: { long: 0.13, size: [0.24 * soft, 0.25 * soft] },
  head: { long: 0.38, size: [0.235 * soft, 0.235 * soft] },
  bill: { long: 0.16, size: [0.05, 0.055] },
  tail: { long: 1.05, wide: 0.3 },
  wing: { span: 3.5, broad: 0.95, tip: 'round', past: 0.14 },
  flies: 'glides',
  beats: 4,
  does: 'feeds',
  coat: {
    body: under(back, belly, 0.5),
    // Dark at the back of the crown, and white everywhere forward of it.
    head: (round, along) => {
      const [front, white]: [Ink, Ink] = [[206, 202, 192], [214, 210, 200]];
      if (along > BIRD_HEAD.face) return front;
      if (round < 0.5 - ease(0.42, 0.8, along) * 0.42) return cap;
      return round > 0.55 || along > 0.3 ? white : mix(cap, white, ease(0.3, 0.55, round));
    },
    fold: folded(back, mix(back, DARK, 0.35), undefined),
    wing: open(back, mix(back, DARK, 0.3)),
    under: open(mix(back, belly, 0.5), back),
    tail: (_round, along) => (along > 0.88 ? [188, 184, 174] : mix(back, DARK, 0.2)),
    bill: plain(DARK),
    leg: DARK,
  },
});

const nighthawk = (dark: Ink, pale: Ink): Bird => ({
  trunk: 0.115,
  upright: 0.12,
  body: [0.28, 0.23],
  neck: { long: 0.03, size: [0.25, 0.21], up: 0.5 },
  head: { long: 0.36, size: [0.25, 0.2] },
  bill: { long: 0.05, size: [0.06, 0.03] },
  tail: { long: 0.78, wide: 0.34, fork: 0.1 },
  wing: { span: 5, broad: 0.62, tip: 'pointed', past: 0.86 },
  leg: { long: 0.05, thick: 0.02, foot: 0.12 },
  eye: { wide: 0.12, up: 0.3 },
  goes: 'walks',
  flies: 'glides',
  beats: 3.4,
  shine: [255, 150, 62],
  coat: {
    body: (round, along, side, x, y) => (along > 0.8 && round > 0.7 ? [206, 198, 182] : round > 0.55 ? barred(pale, dark, 6)(round, along, side, x, y) : barred(dark, mix(dark, pale, 0.45), 8)(round, along, side, x, y)),
    head: (round, along, side, x, y) => (round > 0.74 && along > 0.2 && along < 0.66 ? [210, 202, 186] : barred(dark, mix(dark, pale, 0.4), 7)(round, along, side, x, y)),
    // The white bar near the end of each wing is what you see, and it is all you see.
    fold: wing((out, back, x, y) => (out > 0.6 && out < 0.68 && back > 0.3 ? [214, 208, 196] : out > 0.5 ? quills(dark, mix(dark, pale, 0.2))(x, y) : barred(dark, mix(dark, pale, 0.6), 6)(0, 0, 1, x, y))),
    wing: wing((out, back, x, y) => (out > 0.56 && out < 0.66 && back > 0.12 ? [224, 218, 206] : out > 0.45 ? dark : barred(dark, mix(dark, pale, 0.4), 6)(0, 0, 1, x, y))),
    under: wing((out, back, x, y) => (out > 0.56 && out < 0.66 && back > 0.12 ? [226, 220, 208] : out > 0.45 ? dark : barred(pale, dark, 6)(0, 0, 1, x, y))),
    tail: (_round, along, _side, _x, y) => (along > 0.74 && along < 0.86 ? [216, 210, 198] : y % 6 < 3 ? dark : mix(dark, pale, 0.5)),
    bill: plain(DARK),
    leg: HORN,
    rough: 0.34,
  },
});

/** Its collar is a row of white bars. The second of the pair is missing some of it. */
const loonHead = (gap: boolean): Coat => (round, along, side, x) => {
  const collar = along > 0.13 && along < 0.27;
  const missing = gap && side > 0 && round > 0.2 && round < 0.7;
  if (collar && !missing && round > 0.12) return x % 4 < 2 ? [222, 220, 212] : [20, 24, 26];
  if (along < 0.09 && round > 0.6) return [220, 216, 206];
  return mix([16, 24, 26], [22, 38, 36], ease(0.2, 0.7, round));
};

export const FEATHERED: Readonly<Record<string, AnimalModel>> = {
  /* ------------------------------------------------------- Small, on a perch */

  grey_jay: bird(jay([62, 60, 62], [116, 114, 112], [176, 172, 164], 1)),
  // "Soft, silent, entirely fearless."
  whiskeyjack: bird(jay([74, 66, 60], [124, 114, 104], [186, 176, 162], 1.16)),
  // "The size of a walnut." With its tail straight up.
  pacific_wren: bird({
    ...PERCHER,
    trunk: 0.05,
    upright: 0.34,
    body: [0.42, 0.42],
    neck: { long: 0.06, size: [0.32, 0.32] },
    head: { long: 0.42, size: [0.29, 0.28] },
    bill: { long: 0.26, size: [0.035, 0.04] },
    tail: { long: 0.5, wide: 0.26, cock: -1.55 },
    wing: { span: 3, broad: 0.85, tip: 'round', past: 0.02 },
    leg: { long: 0.4, thick: 0.028, foot: 0.26 },
    eye: { wide: 0.12 },
    does: 'sings',
    coat: {
      body: (round, along, side, x, y) => (round > 0.55 ? barred([146, 112, 78], [104, 74, 50], 5)(round, along, side, x, y) : [94, 64, 44]),
      // A pale line over the eye.
      head: (round, along) => (round > 0.24 && round < 0.36 && along > 0.34 && along < 0.86 ? [184, 154, 116] : round > 0.6 ? [150, 118, 84] : [96, 66, 46]),
      fold: wing((_out, _back, x, y) => (x % 5 < 3 ? [98, 68, 46] : y % 2 === 0 ? [62, 46, 36] : [70, 50, 38])),
      wing: open([98, 68, 46], [66, 48, 38]),
      under: open([140, 108, 78], [92, 70, 54]),
      tail: (_round, _along, _side, _x, y) => (y % 5 < 3 ? [96, 66, 46] : [58, 42, 34]),
      bill: plain([72, 60, 48]),
      leg: [118, 92, 70],
    },
  }),
  canyon_wren: bird({
    ...PERCHER,
    trunk: 0.062,
    upright: 0.36,
    body: [0.32, 0.32],
    neck: { long: 0.1, size: [0.22, 0.22] },
    head: { long: 0.4, size: [0.215, 0.2] },
    bill: { long: 0.4, size: [0.032, 0.038], bend: -0.07 },
    tail: { long: 0.8, wide: 0.3, cock: -0.5 },
    leg: { long: 0.32, thick: 0.026, foot: 0.26 },
    does: 'sings',
    coat: {
      // Rust, and a throat you can see from the bottom of the canyon.
      body: (round, along) => (round > 0.5 ? (along > 0.78 ? [222, 214, 198] : [152, 84, 50]) : mix([128, 82, 54], [146, 92, 60], along)),
      head: (round, along) => (round > 0.52 ? [226, 218, 204] : mix([124, 88, 64], [116, 96, 80], along)),
      fold: wing((_out, _back, x) => (x % 6 < 4 ? [140, 86, 56] : [70, 48, 36])),
      wing: open([140, 86, 56], [92, 60, 42]),
      under: open([170, 122, 88], [112, 78, 56]),
      tail: (_round, _along, _side, _x, y) => (y % 6 < 4 ? [160, 88, 50] : [48, 36, 30]),
      bill: plain([64, 56, 50]),
      leg: DARK,
    },
  }),
  // "Upside down as often as not."
  chestnut_backed_chickadee: bird({
    ...PERCHER,
    trunk: 0.055,
    upright: 0.5,
    body: [0.38, 0.4],
    neck: { long: 0.06, size: [0.32, 0.32] },
    head: { long: 0.42, size: [0.31, 0.3] },
    bill: { long: 0.12, size: [0.045, 0.045] },
    tail: { long: 0.86, wide: 0.22 },
    eye: { wide: 0.1 },
    coat: {
      body: (round) => (round < 0.42 ? [132, 72, 44] : round < 0.6 ? [146, 92, 62] : [206, 200, 190]),
      // Cap, cheek and bib.
      head: (round, along) => (round < 0.3 || along > 0.94 || (round < 0.42 && along > 0.56) ? [56, 42, 36] : round > 0.76 ? [30, 27, 27] : [222, 218, 208]),
      fold: wing((out, back, x, y) => (out + back * 0.3 > 0.45 ? quills([88, 84, 82], [150, 146, 140])(x, y) : [128, 76, 50])),
      wing: open([120, 84, 64], [92, 88, 86]),
      under: open([188, 182, 172], [128, 124, 120]),
      tail: plain([86, 82, 80]),
      bill: plain(DARK),
      leg: [70, 72, 80],
    },
  }),
  // "A startling wet yellow against all that green-brown."
  prothonotary_warbler: bird({
    ...PERCHER,
    trunk: 0.068,
    upright: 0.5,
    head: { long: 0.38, size: [0.22, 0.215] },
    bill: { long: 0.24, size: [0.042, 0.046] },
    tail: { long: 0.62, wide: 0.24 },
    eye: { wide: 0.12 },
    coat: {
      body: (round, along) => (round < 0.45 ? mix([122, 124, 66], [168, 150, 44], along) : along < 0.14 ? [220, 216, 202] : [236, 184, 34]),
      head: (round) => mix([232, 176, 30], [242, 194, 44], ease(0.2, 0.8, round)),
      fold: folded([92, 104, 122], [70, 78, 94], undefined),
      wing: open([92, 104, 122], [72, 80, 96]),
      under: open([164, 166, 164], [120, 126, 134]),
      tail: (round) => (round > 0.3 && round < 0.75 ? [214, 212, 206] : [72, 80, 96]),
      bill: plain(DARK),
      leg: DARK,
      rough: 0.12,
    },
  }),
  // Slate and orange, and a black band across the breast of it.
  varied_thrush: bird({
    ...PERCHER,
    trunk: 0.112,
    upright: 0.52,
    tail: { long: 0.75, wide: 0.28 },
    wing: { span: 3.4, broad: 0.85, tip: 'round', past: 0.14 },
    leg: { long: 0.34, thick: 0.026, foot: 0.24 },
    does: 'sings',
    coat: {
      body: (round, along) => (round < 0.46 ? [82, 90, 108] : along > 0.72 && along < 0.88 ? [34, 32, 36] : along < 0.2 ? [206, 200, 190] : [196, 112, 44]),
      head: (round, along) => {
        if (round > 0.3 && round < 0.42 && along > 0.3) return [212, 124, 46];
        if (round >= 0.42 && round < 0.62 && along > 0.28) return [40, 38, 42];
        return round < 0.42 ? [80, 88, 106] : [204, 120, 48];
      },
      fold: folded([80, 88, 104], [54, 58, 68], [204, 118, 48]),
      wing: open([80, 88, 104], [56, 60, 70], [204, 122, 54]),
      under: open([182, 172, 158], [92, 94, 100], [204, 122, 54]),
      tail: plain([70, 78, 94]),
      bill: plain(DARK),
      leg: [150, 116, 84],
    },
  }),
  // "Comes to the camp the way house sparrows come to a table."
  white_winged_snowfinch: bird({
    ...PERCHER,
    trunk: 0.088,
    upright: 0.46,
    body: [0.32, 0.34],
    bill: { long: 0.14, size: [0.06, 0.065] },
    tail: { long: 0.72, wide: 0.28 },
    wing: { span: 3.9, broad: 0.8, tip: 'pointed', past: 0.2 },
    leg: { long: 0.28, thick: 0.026, foot: 0.24 },
    coat: {
      body: under([118, 94, 74], [214, 208, 196], 0.5),
      head: (round, along) => (round > 0.74 && along > 0.5 ? [34, 32, 34] : round > 0.62 ? [206, 200, 190] : [126, 126, 128]),
      fold: wing((out, back) => (out + back * 0.2 > 0.78 ? [34, 32, 34] : back > 0.42 ? [222, 218, 208] : [120, 96, 76])),
      wing: wing((out, back) => (out > 0.74 ? [36, 34, 36] : back > 0.3 ? [228, 224, 216] : [130, 106, 84])),
      under: wing((out) => (out > 0.8 ? [70, 66, 66] : [230, 226, 218])),
      tail: (round) => (round < 0.3 ? [40, 37, 38] : [226, 222, 214]),
      bill: plain([54, 48, 44]),
      leg: DARK,
    },
  }),
  // "Lands like thrown gravel."
  rosy_finch: bird({
    ...PERCHER,
    trunk: 0.082,
    upright: 0.42,
    body: [0.32, 0.33],
    bill: { long: 0.13, size: [0.058, 0.062] },
    tail: { long: 0.78, wide: 0.28, fork: 0.12 },
    wing: { span: 3.8, broad: 0.75, tip: 'pointed', past: 0.2 },
    leg: { long: 0.28, thick: 0.026, foot: 0.24 },
    coat: {
      body: (round, along) => (along < 0.42 && round > 0.3 ? mix([104, 74, 60], [186, 98, 104], 0.75) : [104, 74, 56]),
      head: (round, along) => (round < 0.42 && along > 0.18 && along < 0.74 ? [164, 162, 162] : along >= 0.74 && round < 0.5 ? [34, 30, 30] : [102, 72, 54]),
      fold: wing((out, back, x, y) => (back > 0.55 && out < 0.75 ? [184, 104, 108] : out > 0.5 ? quills([52, 46, 46], [120, 92, 88])(x, y) : [108, 80, 66])),
      wing: open([172, 104, 106], [70, 62, 62]),
      under: open([186, 150, 146], [122, 110, 108]),
      tail: plain([50, 44, 44]),
      bill: plain([170, 140, 74]),
      leg: DARK,
    },
  }),
  // "Goes up almost vertically, sings on the way down."
  meadow_pipit: bird({
    ...PERCHER,
    trunk: 0.066,
    upright: 0.4,
    body: [0.28, 0.3],
    neck: { long: 0.15, size: [0.2, 0.2] },
    head: { long: 0.36, size: [0.2, 0.2] },
    tail: { long: 0.95, wide: 0.26 },
    leg: { long: 0.4, thick: 0.024, foot: 0.28 },
    goes: 'walks',
    coat: {
      body: (round, along, _side, x, y) => {
        const streak = (x >> 1) % 2 === 0 && y % 5 < 4;
        return round < 0.48 ? (streak ? [76, 66, 46] : [116, 104, 72]) : along > 0.5 && streak ? [84, 70, 50] : [206, 194, 164];
      },
      head: (round, along, _side, x) => (round < 0.46 ? ((x >> 1) % 2 === 0 ? [80, 70, 50] : [114, 102, 72]) : round < 0.58 && along > 0.3 ? [104, 90, 62] : [206, 194, 166]),
      fold: folded([98, 86, 60], [62, 54, 42], [182, 168, 134]),
      wing: open([98, 86, 60], [70, 62, 48]),
      under: open([176, 164, 138], [116, 106, 86]),
      // White down each edge of it as it goes away from you.
      tail: (round) => (round > 0.66 ? [222, 216, 204] : [62, 54, 44]),
      bill: plain([96, 78, 58]),
      leg: [176, 130, 100],
    },
  }),
  // "Runs rather than flies, and is the colour of the ground it runs on."
  horned_lark: bird({
    ...PERCHER,
    trunk: 0.088,
    upright: 0.36,
    body: [0.3, 0.31],
    head: { long: 0.36, size: [0.2, 0.2] },
    tail: { long: 0.72, wide: 0.28 },
    wing: { span: 3.6, broad: 0.8, tip: 'pointed', past: 0.16 },
    leg: { long: 0.32, thick: 0.026, foot: 0.26 },
    crest: 0.09,
    goes: 'walks',
    coat: {
      body: (round, along) => (round > 0.56 ? (along > 0.8 ? [36, 32, 31] : [198, 190, 176]) : [122, 106, 90]),
      // A black mask, and black along its horns.
      head: (round, along) => {
        if (along < 0.2) return round > 0.55 ? [40, 35, 34] : [124, 108, 92];
        if (round < 0.16) return [34, 30, 30];
        if (round > 0.36 && round < 0.66 && along > 0.46) return [36, 32, 31];
        return round < 0.36 ? (along > 0.6 ? [212, 196, 142] : [126, 108, 92]) : [214, 192, 118];
      },
      fold: folded([124, 106, 90], [86, 76, 68], undefined),
      wing: open([124, 106, 90], [92, 82, 74]),
      under: open([196, 188, 176], [146, 138, 128]),
      tail: (round) => (round < 0.24 ? [120, 104, 88] : [40, 36, 35]),
      bill: plain(HORN),
      leg: [54, 46, 42],
    },
  }),
  // Yellow, with a black V on it, and a bill like a splinter.
  meadowlark: bird({
    ...PERCHER,
    trunk: 0.128,
    upright: 0.5,
    body: [0.32, 0.35],
    neck: { long: 0.14, size: [0.21, 0.22] },
    head: { long: 0.34, size: [0.185, 0.185] },
    bill: { long: 0.33, size: [0.042, 0.046] },
    tail: { long: 0.46, wide: 0.3 },
    wing: { span: 3, broad: 0.85, tip: 'round', past: 0.1 },
    leg: { long: 0.4, thick: 0.03, foot: 0.3 },
    eye: { wide: 0.08 },
    does: 'sings',
    goes: 'walks',
    coat: {
      body: (round, along, side, x, y) => {
        if (round < 0.5) return barred([96, 78, 54], [150, 128, 92], 6)(round, along, side, x, y);
        const v = Math.abs(along - (0.66 + (0.95 - round) * 0.5)) < 0.085;
        return v ? [30, 27, 26] : along < 0.2 ? [206, 194, 160] : [232, 190, 48];
      },
      head: (round, along) => {
        if (round > 0.66) return [234, 192, 50];
        if (round < 0.14 || (round > 0.34 && round < 0.46 && along > 0.34)) return [74, 58, 42];
        return round < 0.34 ? [206, 188, 148] : [176, 162, 132];
      },
      fold: wing((_out, _back, x, y) => (x % 5 < 3 ? [138, 116, 82] : y % 3 === 0 ? [84, 68, 48] : [78, 62, 44])),
      wing: open([138, 116, 82], [96, 80, 58]),
      under: open([198, 184, 150], [142, 126, 100]),
      tail: (round, _along, _side, _x, y) => (round > 0.6 ? [224, 218, 206] : y % 5 < 3 ? [128, 108, 78] : [80, 64, 46]),
      bill: plain([118, 108, 100]),
      leg: [178, 136, 108],
    },
  }),
  // "Turning at the last possible moment."
  barn_swallow: bird({
    ...PERCHER,
    trunk: 0.07,
    upright: 0.5,
    body: [0.25, 0.26],
    neck: { long: 0.08, size: [0.21, 0.21] },
    head: { long: 0.36, size: [0.205, 0.19] },
    bill: { long: 0.09, size: [0.07, 0.035] },
    tail: { long: 0.72, wide: 0.42, fork: 0.85 },
    wing: { span: 4.9, broad: 0.62, tip: 'pointed', past: 0.62 },
    leg: { long: 0.12, thick: 0.022, foot: 0.18 },
    flies: 'glides',
    beats: 4.5,
    does: 'sings',
    coat: {
      body: (round, along) => (round < 0.5 ? [36, 48, 92] : along > 0.84 ? [40, 48, 84] : [220, 190, 156]),
      head: (round, along) => (round > 0.52 && along > 0.2 ? [166, 74, 40] : along > 0.88 ? [166, 74, 40] : [38, 50, 96]),
      fold: folded([40, 52, 94], [38, 38, 50], undefined),
      wing: open([40, 52, 94], [40, 40, 54]),
      under: open([214, 186, 154], [96, 92, 98]),
      tail: (round, along) => (along > 0.4 && along < 0.52 && round > 0.2 ? [214, 206, 194] : [36, 40, 62]),
      bill: plain(DARK),
      leg: DARK,
      rough: 0.12,
    },
  }),
  // "Grey, loud, entirely unafraid."
  nutcracker: bird({
    ...PERCHER,
    trunk: 0.142,
    upright: 0.55,
    head: { long: 0.36, size: [0.205, 0.205] },
    bill: { long: 0.38, size: [0.05, 0.058] },
    tail: { long: 0.72, wide: 0.3 },
    wing: { span: 3.9, broad: 0.85, tip: 'fingers', past: 0.34 },
    leg: { long: 0.32, thick: 0.03, foot: 0.26 },
    flies: 'glides',
    beats: 3.6,
    coat: {
      body: (round) => mix([152, 148, 144], [176, 172, 166], round),
      head: (round, along) => (along > 0.84 ? [202, 198, 190] : mix([166, 162, 156], [184, 180, 172], round)),
      fold: wing((out, back) => (back > 0.62 && out > 0.24 && out < 0.5 ? [226, 222, 214] : out + back * 0.3 > 0.28 ? [32, 31, 34] : [120, 117, 114])),
      wing: wing((out, back) => (back > 0.62 && out < 0.36 ? [226, 222, 214] : [34, 33, 36])),
      under: wing((out, back) => (back > 0.62 && out < 0.36 ? [226, 222, 214] : [62, 60, 62])),
      tail: (round) => (round < 0.3 ? [32, 31, 34] : [226, 222, 214]),
      bill: plain([28, 27, 29]),
      leg: DARK,
    },
  }),
  // "One bird, the same bird, with a gap in its primaries."
  raven: bird({
    ...PERCHER,
    trunk: 0.29,
    upright: 0.5,
    body: [0.27, 0.3],
    neck: { long: 0.18, size: [0.2, 0.22] },
    head: { long: 0.32, size: [0.17, 0.175] },
    bill: { long: 0.3, size: [0.055, 0.08], bend: -0.05 },
    tail: { long: 0.82, wide: 0.36, fork: -0.24 },
    wing: { span: 4.3, broad: 0.95, tip: 'fingers', past: 0.42, gap: 3 },
    leg: { long: 0.3, thick: 0.036, foot: 0.24 },
    eye: { wide: 0.06 },
    goes: 'walks',
    flies: 'glides',
    beats: 2.6,
    coat: {
      // Black, and blue where the light is on it.
      body: (round) => mix([42, 44, 58], [24, 24, 29], ease(0.1, 0.7, round)),
      head: (round, along, _side, x, y) => (round > 0.6 && along < 0.4 && (x + y) % 4 < 2 ? [44, 44, 54] : mix([44, 46, 60], [26, 26, 31], ease(0.1, 0.6, round))),
      fold: wing((out, back, x, y) => (out + back * 0.3 > 0.5 ? quills([24, 24, 30], [46, 48, 64])(x, y) : [38, 40, 54])),
      wing: open([38, 40, 54], [26, 26, 33]),
      under: open([30, 30, 36], [42, 42, 50]),
      tail: (_round, _along, _side, x) => (x % 4 < 2 ? [26, 26, 33] : [40, 42, 56]),
      bill: plain([30, 30, 34]),
      leg: [28, 28, 31],
      rough: 0.14,
    },
  }),
  // "Crosses the narrows at head height rattling like a wound-up toy." Mostly head.
  belted_kingfisher: bird({
    ...PERCHER,
    trunk: 0.142,
    upright: 0.76,
    body: [0.3, 0.32],
    neck: { long: 0.05, size: [0.27, 0.27] },
    head: { long: 0.5, size: [0.26, 0.26] },
    bill: { long: 0.44, size: [0.065, 0.075] },
    tail: { long: 0.52, wide: 0.28 },
    wing: { span: 3.7, broad: 0.8, tip: 'round', past: 0.14 },
    leg: { long: 0.1, thick: 0.03, foot: 0.16 },
    eye: { wide: 0.085, up: 0.2, forward: 0.4 },
    crest: 0.26,
    flies: 'flaps',
    beats: 4.4,
    does: 'sings',
    coat: {
      body: (round, along) => (round < 0.5 ? [84, 106, 132] : along > 0.62 && along < 0.8 ? [86, 106, 130] : [222, 218, 208]),
      // White all the way round its neck.
      head: (round, along) => (along < 0.26 ? [224, 220, 210] : along > 0.84 && round > 0.2 && round < 0.44 ? [206, 206, 202] : round > 0.72 ? [218, 214, 206] : [82, 104, 130]),
      fold: wing((out, back, x, y) => (out + back * 0.3 > 0.6 ? quills([44, 50, 60], [92, 112, 136])(x, y) : x % 7 < 2 && y % 5 < 2 ? [206, 208, 206] : [84, 106, 132])),
      wing: wing((out, back) => (out > 0.5 && back > 0.4 && out < 0.72 ? [208, 208, 204] : back > 0.5 ? [48, 54, 64] : [84, 106, 132])),
      under: open([214, 212, 204], [140, 142, 144]),
      tail: (_round, _along, _side, _x, y) => (y % 5 < 3 ? [70, 88, 110] : [196, 198, 196]),
      bill: plain([42, 42, 46]),
      leg: [70, 52, 48],
      rough: 0.14,
    },
  }),

  /* -------------------------------------------------------------- After dark */

  saw_whet_owl: bird({
    ...OWL,
    trunk: 0.108,
    body: [0.42, 0.4],
    neck: { long: 0.02, size: [0.4, 0.36], up: 1.35 },
    head: { long: 0.5, size: [0.44, 0.38] },
    face: [0.42, 0.37],
    eye: { wide: 0.19, up: 0.14 },
    tail: { long: 0.32, wide: 0.34 },
    flies: 'flaps',
    beats: 3.4,
    shine: [255, 138, 58],
    coat: {
      body: (round, along, side, x, y) => (round > 0.46 ? ((x >> 1) % 3 === 0 ? [128, 82, 52] : [214, 204, 188]) : barred([112, 76, 52], [120, 82, 58], 8)(round, along, side, x, y)),
      head: (round, _along, _side, x, y) => (round < 0.6 && x % 4 < 2 && y % 5 < 2 ? [186, 170, 146] : [112, 76, 52]),
      // White between the eyes, running out into brown in streaks.
      face: (round, along) => {
        const off = Math.hypot(round, (along - 0.5) * 2);
        return off > 0.86 ? [96, 66, 46] : round < 0.22 || off < 0.45 ? [222, 214, 200] : mix([214, 202, 184], [150, 112, 82], ease(0.45, 0.86, off));
      },
      fold: wing((_out, back, x, y) => (back > 0.45 && x % 6 < 2 && y % 4 < 2 ? [214, 206, 192] : [114, 78, 54])),
      wing: wing((_out, back, x, y) => (back > 0.4 && x % 6 < 2 && y % 4 < 3 ? [208, 198, 182] : [116, 80, 56])),
      under: wing((_out, _back, x) => (x % 6 < 3 ? [206, 194, 176] : [140, 108, 82])),
      tail: (_round, _along, _side, _x, y) => (y % 7 < 2 ? [204, 194, 178] : [104, 72, 50]),
      bill: plain([38, 34, 34]),
      leg: [196, 176, 148],
      eye: [206, 158, 34],
    },
  }),
  // "Lands on the platform rail if you have been quiet a long time." Dark eyes, which is how you know it.
  barred_owl: bird({
    ...OWL,
    trunk: 0.25,
    body: [0.37, 0.36],
    neck: { long: 0.02, size: [0.36, 0.33], up: 1.35 },
    head: { long: 0.46, size: [0.4, 0.35] },
    face: [0.38, 0.335],
    eye: { wide: 0.125, up: 0.1 },
    shine: [255, 92, 52],
    coat: {
      // Bars across the breast, and streaks down the belly.
      body: (round, along, _side, x, y) => {
        if (round < 0.44) return (x + (y >> 2) * 2) % 6 < 3 ? [108, 88, 70] : [142, 122, 100];
        if (along > 0.7) return y % 4 < 2 ? [136, 112, 88] : [198, 182, 158];
        return (x >> 1) % 3 === 0 && y % 6 < 5 ? [128, 98, 74] : [204, 190, 168];
      },
      head: (_round, _along, _side, x, y) => ((y + (x >> 2)) % 5 < 3 ? [118, 97, 77] : [152, 133, 110]),
      // Rings round each eye, one inside another.
      face: (round, along) => {
        const off = Math.hypot(round, (along - 0.5) * 2);
        if (off > 0.88) return [78, 60, 47];
        return Math.floor(Math.hypot(round - 0.42, (along - 0.45) * 2) * 6) % 2 === 0 ? [198, 186, 168] : [160, 142, 122];
      },
      fold: wing((_out, back, x, y) => (x % 6 < 2 && (y + (x >> 2)) % 5 < 3 ? [206, 194, 174] : back > 0.6 ? [96, 78, 62] : [116, 94, 74])),
      wing: wing((_out, back, x) => (back > 0.35 && x % 6 < 2 ? [196, 184, 164] : [112, 90, 72])),
      under: wing((_out, back, x) => (back > 0.4 && x % 6 < 3 ? [140, 118, 96] : [210, 198, 178])),
      tail: (_round, _along, _side, _x, y) => (y % 6 < 2 ? [196, 184, 164] : [102, 82, 66]),
      bill: plain([206, 170, 72]),
      leg: [198, 184, 160],
      eye: [26, 20, 20],
    },
  }),
  // "Quarters the moor at waist height in complete silence, pale underneath."
  short_eared_owl: bird({
    ...OWL,
    trunk: 0.19,
    upright: 0.86,
    body: [0.32, 0.32],
    neck: { long: 0.05, size: [0.3, 0.28], up: 1.2 },
    head: { long: 0.4, size: [0.32, 0.29] },
    face: [0.32, 0.29],
    eye: { wide: 0.115, up: 0.1 },
    wing: { span: 5.2, broad: 0.92, tip: 'round', past: 0.4 },
    beats: 2,
    shine: [255, 128, 56],
    coat: {
      body: (round, along, _side, x, y) => {
        if (round < 0.46) return (x + (y >> 2) * 3) % 7 < 3 ? [104, 78, 54] : [180, 146, 100];
        return along > 0.5 && (x >> 1) % 3 === 0 ? [124, 92, 62] : [220, 204, 172];
      },
      head: (_round, _along, _side, x) => ((x >> 1) % 2 === 0 ? [122, 92, 62] : [190, 158, 114]),
      // Black round yellow eyes, as if it had not slept.
      face: (round, along) => {
        const off = Math.hypot(round, (along - 0.5) * 2);
        if (Math.hypot(round - 0.42, (along - 0.45) * 2) < 0.34) return [38, 32, 30];
        return off > 0.86 ? [128, 98, 68] : [214, 194, 160];
      },
      fold: wing((_out, _back, x, y) => ((x + (y >> 1) * 2) % 6 < 3 ? [104, 78, 54] : [188, 154, 106])),
      wing: wing((out, back, x) => (out > 0.42 && out < 0.52 && back < 0.4 ? [70, 54, 42] : out > 0.52 && back < 0.6 ? [206, 172, 120] : x % 6 < 3 ? [118, 88, 60] : [186, 152, 106])),
      under: wing((out, back) => (out > 0.42 && out < 0.5 && back < 0.36 ? [60, 48, 40] : out > 0.86 ? [90, 72, 56] : [230, 220, 198])),
      tail: (_round, _along, _side, _x, y) => (y % 7 < 3 ? [98, 74, 52] : [196, 164, 118]),
      bill: plain(DARK),
      leg: [206, 186, 152],
      eye: [222, 178, 44],
    },
  }),
  // "Goes out along the formation at head height, silent, white underneath." A heart for a face.
  barn_owl: bird({
    ...OWL,
    trunk: 0.18,
    upright: 1.1,
    body: [0.3, 0.3],
    neck: { long: 0.06, size: [0.27, 0.25], up: 1.35 },
    head: { long: 0.4, size: [0.33, 0.33] },
    face: [0.33, 0.35],
    eye: { wide: 0.085, up: 0.1 },
    leg: { long: 0.36, thick: 0.04, foot: 0.22 },
    wing: { span: 5, broad: 1, tip: 'round', past: 0.3 },
    beats: 2.2,
    shine: [255, 156, 120],
    coat: {
      body: (round, along, _side, x, y) => (round < 0.46 ? ((x + y) % 7 < 2 ? [150, 144, 142] : [196, 152, 92]) : round < 0.54 ? [214, 180, 128] : mix([228, 222, 210], [220, 212, 196], along)),
      head: (round) => mix([194, 152, 96], [222, 210, 188], ease(0.4, 0.75, round)),
      face: (round, along) => {
        const v = (along - 0.5) * 2;
        // Two lobes at the top, and a point at the bottom.
        const edge = 0.86 - Math.max(0, v) * 0.42 - Math.max(0, 0.3 - round) * Math.max(0, -v) * 1.1;
        const off = Math.hypot(round, v * 0.94);
        return off > edge ? (off > edge + 0.12 ? [202, 164, 112] : [146, 102, 62]) : round < 0.1 && v < 0.2 ? [206, 192, 172] : [232, 226, 214];
      },
      fold: wing((_out, back, x, y) => ((x + (y >> 1) * 3) % 7 < 2 ? [156, 150, 148] : back > 0.7 ? [214, 180, 126] : [196, 152, 92])),
      wing: wing((_out, back, x, y) => (back > 0.4 && x % 7 < 2 ? [150, 124, 92] : (x + y) % 6 < 2 ? [164, 156, 150] : [202, 160, 100])),
      under: plain([232, 227, 216]),
      tail: (_round, _along, _side, _x, y) => (y % 7 < 2 ? [150, 122, 88] : [212, 178, 124]),
      bill: plain([214, 196, 176]),
      leg: [222, 212, 196],
      eye: [24, 20, 20],
      rough: 0.12,
    },
  }),
  // "Stands on the ground at the edge of its hole in broad daylight." Long legs, and an eyebrow.
  burrowing_owl: bird({
    ...OWL,
    trunk: 0.118,
    upright: 1.08,
    body: [0.32, 0.32],
    neck: { long: 0.06, size: [0.29, 0.27], up: 1.3 },
    head: { long: 0.42, size: [0.35, 0.29] },
    face: [0.33, 0.275],
    eye: { wide: 0.16, up: 0.12 },
    leg: { long: 0.68, thick: 0.034, foot: 0.24 },
    tail: { long: 0.34, wide: 0.3 },
    flies: 'bounds',
    beats: 3.6,
    shine: [255, 132, 56],
    coat: {
      body: (round, along, side, x, y) => (round < 0.46 ? ((x >> 1) % 3 === 0 && y % 5 < 2 ? [208, 194, 168] : [126, 98, 70]) : along > 0.82 ? [220, 210, 190] : barred([142, 108, 76], [218, 206, 184], 6)(round, along, side, x, y)),
      head: (round, _along, _side, x, y) => (round < 0.6 && x % 4 < 2 && y % 5 < 2 ? [206, 192, 166] : [124, 96, 68]),
      face: (round, along) => {
        const off = Math.hypot(round, (along - 0.5) * 2);
        if (along < 0.36 && round > 0.1 && round < 0.86) return [226, 216, 196];
        if (along > 0.78) return [224, 214, 194];
        return off > 0.88 ? [104, 80, 58] : [152, 122, 90];
      },
      fold: wing((_out, _back, x, y) => (x % 6 < 2 && y % 5 < 3 ? [206, 192, 166] : [126, 98, 70])),
      wing: wing((_out, back, x) => (back > 0.35 && x % 6 < 3 ? [196, 180, 152] : [126, 98, 70])),
      under: wing((_out, back, x) => (back > 0.4 && x % 6 < 3 ? [168, 144, 114] : [222, 212, 192])),
      tail: (_round, _along, _side, _x, y) => (y % 6 < 2 ? [204, 190, 164] : [120, 92, 66]),
      bill: plain([196, 184, 146]),
      leg: [200, 178, 142],
      eye: [226, 188, 52],
    },
  }),
  nighthawk: bird(nighthawk([58, 52, 48], [150, 138, 120])),
  // "Sit lengthways on the rails, which is an unmistakable silhouette."
  nighthawk_halt: bird(nighthawk([64, 56, 48], [164, 142, 114])),
  // "Calls its own name, twice." Round where a nighthawk is long.
  poorwill: bird({
    ...nighthawk([96, 86, 76], [160, 146, 126]),
    trunk: 0.098,
    body: [0.36, 0.29],
    neck: { long: 0.02, size: [0.33, 0.28], up: 0.6 },
    head: { long: 0.42, size: [0.34, 0.27] },
    tail: { long: 0.42, wide: 0.4 },
    wing: { span: 4, broad: 0.95, tip: 'round', past: 0.3 },
    eye: { wide: 0.17, up: 0.25 },
    flies: 'flaps',
    does: 'sings',
    shine: [255, 128, 40],
    coat: {
      ...nighthawk([84, 74, 66], [158, 142, 122]).coat,
      head: (round, along, side, x, y) => (round > 0.7 && along > 0.24 && along < 0.6 ? [220, 212, 196] : barred([92, 82, 72], [142, 128, 110], 7)(round, along, side, x, y)),
      fold: wing((_out, _back, x, y) => ((x + (y >> 1) * 2) % 7 < 3 ? [78, 68, 60] : [148, 132, 112])),
      wing: wing((_out, _back, x, y) => ((x + y) % 6 < 3 ? [92, 78, 66] : [158, 134, 106])),
      under: wing((_out, _back, x) => (x % 6 < 3 ? [110, 96, 82] : [166, 146, 120])),
      tail: (round, along, _side, _x, y) => (along > 0.8 && round > 0.3 ? [218, 210, 194] : y % 6 < 3 ? [86, 76, 66] : [146, 130, 110]),
    },
  }),

  /* ------------------------------------------------------------ On long legs */

  // "Black and white and orange-billed."
  oystercatcher: bird({
    trunk: 0.2,
    upright: 0.24,
    body: [0.27, 0.28],
    neck: { long: 0.24, size: [0.15, 0.16], up: 1 },
    head: { long: 0.3, size: [0.15, 0.155] },
    bill: { long: 0.44, size: [0.034, 0.05] },
    tail: { long: 0.32, wide: 0.28 },
    wing: { span: 3.9, broad: 0.68, tip: 'pointed', past: 0.2 },
    leg: { long: 0.44, thick: 0.03, foot: 0.2 },
    eye: { wide: 0.075 },
    goes: 'walks',
    flies: 'flaps',
    beats: 4,
    does: 'feeds',
    shine: null,
    coat: {
      body: (round, along) => (round > 0.56 && along < 0.78 ? [224, 220, 210] : along > 0.78 ? [30, 28, 30] : [58, 48, 42]),
      head: plain([28, 27, 29]),
      fold: wing((out, back) => (back > 0.72 && out > 0.1 && out < 0.62 ? [224, 220, 210] : out > 0.7 ? [30, 28, 30] : [62, 52, 45])),
      wing: wing((out, back) => (back > 0.5 && out < 0.7 ? [226, 222, 214] : [38, 34, 34])),
      under: wing((out, back) => (out > 0.7 || back > 0.86 ? [70, 66, 64] : [224, 220, 212])),
      tail: (_round, along) => (along > 0.55 ? [32, 30, 31] : [224, 220, 212]),
      bill: (_round, along) => mix([226, 92, 34], [214, 130, 44], along),
      leg: [206, 156, 142],
      eye: [206, 128, 32],
      rough: 0.12,
    },
  }),
  sanderling: bird({
    trunk: 0.1,
    upright: 0.3,
    body: [0.31, 0.33],
    neck: { long: 0.1, size: [0.19, 0.2], up: 0.9 },
    head: { long: 0.33, size: [0.19, 0.19] },
    bill: { long: 0.29, size: [0.034, 0.038] },
    tail: { long: 0.34, wide: 0.24 },
    wing: { span: 3.9, broad: 0.62, tip: 'pointed', past: 0.18 },
    leg: { long: 0.42, thick: 0.026, foot: 0.18 },
    eye: { wide: 0.08 },
    sides: 5,
    goes: 'walks',
    flies: 'flaps',
    beats: 5,
    does: 'feeds',
    shine: null,
    coat: {
      body: under([148, 144, 138], [228, 226, 218], 0.46),
      head: (round, along) => (round < 0.36 && along < 0.86 ? [158, 153, 146] : [230, 228, 220]),
      fold: wing((out, back, x, y) => (out < 0.22 && back > 0.2 ? [46, 44, 44] : out + back * 0.3 > 0.66 ? quills([52, 49, 48], [150, 146, 140])(x, y) : [160, 155, 148])),
      wing: wing((out, back) => (back > 0.42 && back < 0.62 ? [230, 228, 222] : out > 0.6 || back > 0.6 ? [58, 55, 54] : [150, 146, 140])),
      under: plain([226, 224, 217]),
      tail: (round) => (round < 0.3 ? [56, 53, 52] : [176, 172, 165]),
      bill: plain([28, 27, 28]),
      leg: [30, 29, 30],
      rough: 0.14,
    },
  }),
  // "Upside down in their own reflections, sweeping their bills side to side."
  avocet: bird({
    trunk: 0.21,
    upright: 0.12,
    body: [0.24, 0.26],
    neck: { long: 0.6, size: [0.085, 0.09], up: 1.2 },
    head: { long: 0.24, size: [0.1, 0.105] },
    bill: { long: 0.5, size: [0.024, 0.026], bend: 0.17 },
    tail: { long: 0.26, wide: 0.24 },
    wing: { span: 3.5, broad: 0.62, tip: 'pointed', past: 0.24 },
    leg: { long: 1, thick: 0.02, foot: 0.18 },
    eye: { wide: 0.05 },
    goes: 'walks',
    flies: 'flaps',
    beats: 3.6,
    does: 'sweeps',
    shine: null,
    coat: {
      body: (round, along) => (round < 0.24 && along < 0.8 ? [226, 222, 214] : round < 0.4 && along < 0.86 ? [38, 36, 37] : [230, 226, 218]),
      // Rust all the way down the neck, and it stops as if it had been dipped.
      head: (_round, along) => mix([222, 206, 188], [190, 116, 74], ease(0.04, 0.24, along)),
      fold: wing((out, back) => (back > 0.34 && back < 0.62 && out < 0.72 ? [228, 224, 216] : [34, 33, 35])),
      wing: wing((out, back) => (out > 0.56 || (back > 0.2 && back < 0.44) ? [34, 33, 35] : [230, 226, 218])),
      under: wing((out) => (out > 0.62 ? [44, 42, 43] : [230, 226, 218])),
      tail: plain([216, 212, 204]),
      bill: plain([26, 25, 27]),
      leg: [122, 140, 156],
      rough: 0.1,
    },
  }),
  // "Stands motionless on the boat ramp."
  night_heron: bird({
    trunk: 0.29,
    upright: 0.72,
    body: [0.27, 0.3],
    neck: { long: 0.24, size: [0.19, 0.2], up: 1.15 },
    head: { long: 0.36, size: [0.16, 0.155] },
    bill: { long: 0.38, size: [0.05, 0.06] },
    tail: { long: 0.34, wide: 0.28 },
    wing: { span: 3.9, broad: 0.95, tip: 'round', past: 0.24 },
    leg: { long: 0.46, thick: 0.034, foot: 0.3 },
    eye: { wide: 0.08 },
    goes: 'walks',
    flies: 'flaps',
    beats: 2.2,
    shine: [255, 84, 56],
    coat: {
      body: (round) => (round < 0.36 ? [34, 40, 48] : mix([176, 174, 172], [222, 218, 210], ease(0.4, 0.7, round))),
      head: (round, along) => (round < 0.42 && along > 0.14 ? [30, 36, 44] : [222, 218, 210]),
      fold: wing((out, back, x, y) => (out + back * 0.3 > 0.7 ? quills([118, 118, 120], [146, 146, 146])(x, y) : back < 0.24 ? [40, 46, 54] : [150, 150, 150])),
      wing: open([152, 152, 152], [122, 122, 124]),
      under: open([206, 204, 200], [160, 160, 160]),
      tail: plain([150, 150, 150]),
      bill: plain([32, 32, 35]),
      leg: [204, 178, 92],
      eye: [176, 32, 28],
      rough: 0.14,
    },
  }),
  // "Nearly invisible until it moves, and then it moves like a wind-up toy."
  ptarmigan: bird({
    trunk: 0.21,
    upright: 0.26,
    body: [0.35, 0.37],
    neck: { long: 0.18, size: [0.17, 0.18], up: 1.05 },
    head: { long: 0.27, size: [0.14, 0.145] },
    bill: { long: 0.1, size: [0.045, 0.055], bend: -0.03 },
    tail: { long: 0.36, wide: 0.32 },
    wing: { span: 2.9, broad: 0.82, tip: 'round', past: 0.04 },
    leg: { long: 0.22, thick: 0.06, foot: 0.24 },
    eye: { wide: 0.055 },
    goes: 'walks',
    flies: 'glides',
    beats: 5,
    does: 'feeds',
    shine: null,
    coat: {
      // The colour of ash with snow blown into it.
      body: (round, along, side, x, y) => (round > 0.72 ? [206, 202, 194] : barred([112, 104, 97], [156, 148, 138], 5)(round, along, side, x, y)),
      // A red comb over the eye.
      head: (round, along, side, x, y) => (round > 0.24 && round < 0.38 && along > 0.5 && along < 0.76 ? [176, 58, 44] : barred([114, 106, 98], [152, 144, 134], 5)(round, along, side, x, y)),
      fold: wing((out, back, x, y) => (back > 0.6 ? [212, 208, 200] : barred([110, 102, 95], [158, 150, 140], 5)(0, 0, 1, x, y + (out > 0.5 ? 2 : 0)))),
      wing: wing((out, back) => (back > 0.24 || out > 0.5 ? [220, 217, 210] : [134, 126, 117])),
      under: plain([222, 219, 212]),
      tail: (round, along) => (round < 0.3 && along < 0.8 ? [140, 131, 121] : along > 0.88 ? [208, 203, 195] : [42, 38, 38]),
      bill: plain([36, 33, 33]),
      leg: [212, 208, 200],
      rough: 0.36,
    },
  }),

  /* ------------------------------------------------------------- On the water */

  // "A pair. One is missing a bit of the collar pattern."
  loon: bird({
    trunk: 0.46,
    upright: 0.03,
    body: [0.29, 0.2],
    neck: { long: 0.3, size: [0.115, 0.13], up: 1.25 },
    head: { long: 0.27, size: [0.11, 0.115] },
    bill: { long: 0.24, size: [0.03, 0.042] },
    tail: { long: 0.1, wide: 0.24 },
    wing: { span: 2.8, broad: 0.42, tip: 'pointed', past: 0.02 },
    leg: { long: 0.1, thick: 0.03, foot: 0.2 },
    eye: { wide: 0.05 },
    goes: 'walks',
    flies: 'flaps',
    beats: 3,
    swims: 0.17,
    shine: [255, 84, 60],
    coat: {
      // White squares in rows across its back, each two dots each way.
      body: (round, along, _side, x, y) => (round > 0.56 ? [214, 212, 204] : along > 0.12 && along < 0.86 && x % 4 < 2 && y % 4 < 2 ? [206, 206, 200] : [26, 28, 31]),
      head: loonHead(false),
      fold: wing((out, back, x, y) => (out < 0.86 && back > 0.08 && x % 4 < 2 && y % 4 < 2 ? [206, 206, 200] : [28, 30, 33])),
      wing: open([34, 36, 39], [26, 27, 30]),
      under: open([214, 212, 206], [120, 120, 120]),
      tail: plain([26, 28, 31]),
      bill: plain([24, 25, 28]),
      leg: [40, 42, 46],
      eye: [156, 24, 22],
      rough: 0.1,
    },
    differs: { which: 1, head: loonHead(true) },
  }),
  // "The size of them at that range is genuinely startling."
  pelican: bird({
    trunk: 0.62,
    upright: 0.1,
    body: [0.25, 0.26],
    neck: { long: 0.52, size: [0.09, 0.1], up: 1.25, folds: true },
    head: { long: 0.24, size: [0.095, 0.095] },
    bill: { long: 0.62, size: [0.04, 0.036], pouch: 0.1 },
    tail: { long: 0.22, wide: 0.32 },
    wing: { span: 4.3, broad: 0.62, tip: 'fingers', past: 0.1 },
    leg: { long: 0.16, thick: 0.03, foot: 0.24 },
    eye: { wide: 0.035 },
    sides: 5,
    goes: 'walks',
    flies: 'glides',
    beats: 1.25,
    shine: null,
    coat: {
      body: (round) => mix([226, 224, 218], [206, 204, 200], ease(0.4, 1, round)),
      head: (_round, along) => mix([222, 220, 214], [228, 222, 200], along),
      // White, and black from the wrist out and all along the back of it.
      fold: wing((out, back) => (out > 0.72 || back > 0.8 ? [42, 41, 43] : [226, 224, 218])),
      wing: wing((out, back) => (out > 0.5 && back > 0.3 ? [40, 39, 41] : back > 0.66 ? [40, 39, 41] : [230, 228, 222])),
      under: wing((out, back) => (out > 0.5 && back > 0.3 ? [46, 45, 47] : back > 0.6 ? [46, 45, 47] : [214, 212, 207])),
      tail: plain([224, 222, 216]),
      bill: (round, along) => mix([232, 164, 66], [226, 122, 52], along * 0.6 + round * 0.3),
      leg: [226, 132, 48],
      rough: 0.1,
    },
  }),
};
