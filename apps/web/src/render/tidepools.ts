/**
 * The three pools at Longlight, from half a metre off.
 *
 * Everything in one of them is one mesh: the hollow, the crust and the weed
 * round it, and whatever lives there. All of it is painted from one small sheet
 * and drawn with the material everything else is, so three pools full of
 * anemones are three things to draw and nothing new to get ready. What moves is
 * moved here, a dozen times a second, the way the animals are.
 *
 * Two things say that it is under water. The bottom has the light lines on it
 * that ripples make, which are painted into the sheet as they go; and whatever
 * is down there is never quite still, more of it the deeper it is.
 */

import * as THREE from 'three';
import { ROCK_POOLS, Rng, SHELF, bedAt, clamp01, lerp, type Anemone, type HermitCrab, type PoolFish, type RockPool } from '@somemore/sim';
import { Body, Pose, footfall, glance, type Hide, type Hoop, type Placed } from './animalMaker.js';
import { CUT_BACK } from './landmarkModels.js';
import { blotches, fillCell, layOut, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import type { Cell, Point } from './tubes.js';

const PAGE = { w: 160, h: 128 };
const TAU = Math.PI * 2;
const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

const C = layOut(PAGE.w, {
  bed: [96, 96], rim: [64, 14],
  arm0: [7, 20], arm1: [7, 20], arm2: [7, 14], disc0: [18, 18], disc1: [16, 16], disc2: [12, 12], column0: [22, 12], column1: [22, 12], column2: [14, 10],
  cap: [24, 24], capEdge: [21, 5], leg: [6, 14], claw: [10, 10], eye: [4, 4], fish: [22, 20], fin: [10, 10],
  star: [10, 22], mussel: [8, 12], lettuce: [9, 24], redWeed: [7, 24], brownWeed: [7, 24], urchin: [12, 8], spine: [3, 8], barnacle: [8, 6], hole: [3, 3],
});

/* --- Painting --------------------------------------------------------------- */

const DARK: Ink = [20, 20, 24];
const CORAL: Ink = [172, 108, 124];

function paintPools(): Uint8Array {
  return paintSheet(PAGE.w, (put) => {
    const root = new Rng(0x7a1de);
    const own = (name: string): Rng => root.split(name);

    /*
     * The whole of the inside of one, from straight above: shell sand in the
     * bottom, the rock round that with a pink crust growing on it, and green
     * where the top of it dries out. In one piece, because the bottom and the
     * sides of a hole in a rock are the same rock.
     */
    const bed = own('bed');
    const [big, lumps, pits, grit] = [blotches(bed, 15), blotches(bed, 8), blotches(bed, 2.8), blotches(bed, 9)];
    const mid = (C.bed.w - 1) / 2;
    const out = (x: number, y: number): number => Math.hypot(x - mid, y - mid) / (C.bed.w / 2);
    fillCell(put, C.bed, (x, y) => {
      const d = out(x, y);
      const edge = d + (grit(x, y) - 0.5) * 0.42 + (pits(x, y) - 0.5) * 0.08;
      if (edge < 0.46) return mix([170, 156, 126], [116, 106, 92], grit(x + 30, y) * 0.7 + pits(x + 7, y) * 0.3);
      let ink = mix([74, 72, 76], DARK, 0.55 * lumps(x, y) + 0.35 * pits(x, y));
      const crust = clamp01((big(x + 50, y + 13) * 0.62 + pits(x + 9, y) * 0.38 - 0.5) * 7) * clamp01((0.97 - d) * 12);
      ink = mix(ink, mix(CORAL, [116, 70, 88], pits(x, y + 20)), crust * 0.86);
      // A skin of green along the top of the water, and nothing of it lower.
      ink = mix(ink, [62, 72, 44], clamp01((d - 0.86) * 9) * (0.3 + 0.5 * lumps(x + 3, y + 60)));
      // Where it meets the bottom is where the light does not get to.
      return edge < 0.52 ? mix(ink, DARK, 0.55) : ink;
    }, () => 0.86 + bed.next() * 0.24);
    // Stones that have been round and round in it until they were, and bits of other people's shells.
    const stones: readonly Ink[] = [[92, 94, 100], [140, 128, 114], [112, 84, 74], [70, 76, 74], [172, 164, 150]];
    for (let i = 0; i < 44; i++) {
      const [angle, away, r] = [bed.range(0, TAU), Math.sqrt(bed.next()) * 0.6 * 48, bed.range(1.1, 3.6)];
      const [px, py] = [mid + Math.sin(angle) * away, mid + Math.cos(angle) * away];
      for (let y = -Math.ceil(r); y <= r + 1; y++) {
        for (let x = -Math.ceil(r * 1.25); x <= r * 1.25; x++) {
          const d = Math.hypot(x / 1.25, y) / r;
          const [tx, ty] = [C.bed.x + Math.round(px + x), C.bed.y + Math.round(py + y)];
          if (d <= 1) put(tx, ty, stones[i % 5]!, d > 0.72 && y > 0 ? 0.6 : 1.05 - (y / r) * 0.2);
          else if (y > 0 && d < 1.35) put(tx, ty, [58, 54, 50]);
        }
      }
    }
    for (let i = 0; i < 40; i++) put(C.bed.x + Math.floor(bed.range(20, 76)), C.bed.y + Math.floor(bed.range(20, 76)), i % 3 === 0 ? [150, 138, 178] : [222, 214, 200]);

    // The dry side of it. What stands up off this is made, and not painted.
    const rim = own('rim');
    const [worn, fine] = [blotches(rim, 8), blotches(rim, 2.6)];
    fillCell(put, C.rim, (x, y) => mix(mix([72, 76, 80], DARK, 0.6 * worn(x, y) + 0.3 * fine(x, y)), [70, 84, 44], y < 4 ? 0.36 : 0), () => 0.84 + rim.next() * 0.28);

    // The big green ones, the rose ones and the ones in a crowd: arm, face and foot of each.
    const arms = own('arms');
    const arm = (cell: Cell, ink: (t: number) => Ink): void =>
      fillCell(put, cell, (x, y) => mix(ink(y / (cell.h - 1)), DARK, 0.42 * (Math.abs(x - 3) / 3) ** 2 + 0.3 * (1 - y / (cell.h - 1)) ** 3), () => 0.94 + arms.next() * 0.1);
    arm(C.arm0, (t) => (t < 0.72 ? mix([54, 116, 78], [96, 172, 104], t / 0.72) : mix([96, 172, 104], [214, 232, 178], (t - 0.72) / 0.28)));
    arm(C.arm1, (t) => (t < 0.3 || (t > 0.52 && t < 0.78) ? [186, 66, 88] : [232, 196, 190]));
    arm(C.arm2, (t) => (t < 0.55 ? mix([112, 118, 84], [150, 156, 116], t / 0.55) : mix([150, 156, 116], [224, 138, 190], (t - 0.55) / 0.3)));
    const face = (cell: Cell, ink: Ink, line: Ink, lines: number): void =>
      fillCell(put, cell, (x, y) => {
        const [u, v] = [(x + 0.5) / cell.w - 0.5, (y + 0.5) / cell.h - 0.5];
        const d = Math.hypot(u, v) * 2;
        if (Math.hypot(u * 1.1, v * 2.6) < 0.1) return DARK;
        if (Math.hypot(u, v * 1.7) < 0.17) return mix(ink, [240, 226, 206], 0.5);
        return mix(ink, line, (Math.cos(Math.atan2(v, u) * lines) > 0.35 ? 0.85 : 0) * clamp01(d * 2 - 0.3));
      }, () => 0.94 + arms.next() * 0.1);
    face(C.disc0, [88, 152, 96], [48, 104, 74], 11);
    face(C.disc1, [128, 118, 78], [178, 52, 66], 8);
    face(C.disc2, [142, 146, 106], [92, 98, 70], 6);
    // With whatever was lying about stuck to it.
    const foot = (cell: Cell, ink: Ink, dark: Ink, stuck: Ink): void =>
      fillCell(put, cell, (x, y) => (y % 3 === 1 && (x + y) % 4 === 1 ? stuck : mix(ink, dark, y / cell.h)), () => 0.86 + arms.next() * 0.24);
    foot(C.column0, [92, 116, 74], [50, 62, 48], [150, 158, 122]);
    foot(C.column1, [160, 58, 60], [84, 56, 48], [186, 164, 142]);
    foot(C.column2, [122, 116, 92], [70, 64, 56], [196, 190, 176]);

    // Red once, with a star on it, and going back to iron from the edge.
    const cap = own('cap');
    const eaten = blotches(cap, 4);
    fillCell(put, C.cap, (x, y) => {
      const [u, v] = [(x - 11.5) / 12, (y - 11.5) / 12];
      const [d, a] = [Math.hypot(u, v), Math.atan2(u, -v)];
      const point = Math.abs(((a / TAU) * 5 + 5.5) % 1 - 0.5) * 2;
      const star = d < 0.3 + 0.36 * point ** 1.5;
      const rust = eaten(x, y) + d * 0.5 > 1.02;
      if (rust) return mix([134, 74, 40], [78, 44, 30], eaten(y, x));
      return d > 0.8 && d < 0.9 ? [214, 200, 178] : star ? [226, 216, 196] : [182, 52, 44];
    }, () => 0.9 + cap.next() * 0.16);
    fillCell(put, C.capEdge, (x, y) => mix(x % 2 === 0 ? [196, 158, 128] : [96, 54, 40], [120, 66, 40], y / 6), () => 0.86 + cap.next() * 0.24);

    const shell = own('crab');
    fillCell(put, C.leg, (x, y) => (y % 5 === 4 ? [232, 208, 176] : mix([186, 84, 48], [120, 46, 34], Math.abs(x - 2.5) / 3)), () => 0.92 + shell.next() * 0.14);
    fillCell(put, C.claw, (x, y) => ((x * 3 + y * 5) % 11 < 2 ? [236, 200, 160] : mix([204, 92, 50], [146, 56, 36], y / 10)), () => 0.92 + shell.next() * 0.14);
    fillCell(put, C.eye, (x, y) => (x === 1 && y === 1 ? [226, 226, 220] : [14, 14, 18]));

    // Something the colour of the rock.
    const scales = own('fish');
    const [saddle, spots] = [blotches(scales, 6), blotches(scales, 2.4)];
    fillCell(put, C.fish, (x, y) => {
      const round = Math.abs((x + 0.5) / 22 - 0.5) * 2;
      const back = mix([112, 98, 78], [54, 48, 46], saddle(x, y) > 0.52 ? 0.85 : 0.2 * spots(x, y));
      return mix(spots(x + 9, y) > 0.74 ? CORAL : back, [168, 158, 138], clamp01(round * 2.4 - 1.5));
    }, () => 0.9 + scales.next() * 0.16);
    fillCell(put, C.fin, (x, y) => (y % 3 === 0 ? [74, 64, 56] : x % 2 === 0 ? [136, 120, 96] : [106, 92, 76]), () => 0.92 + scales.next() * 0.14);

    const more = own('more');
    fillCell(put, C.star, (x, y) => ((x + (y % 4 < 2 ? 0 : 2)) % 4 === 0 && y % 2 === 0 ? [236, 206, 168] : mix([204, 104, 52], [150, 62, 44], Math.abs(x - 4.5) / 5)), () => 0.92 + more.next() * 0.14);
    fillCell(put, C.mussel, (x, y) => (x === 0 || x === 7 ? [96, 94, 118] : mix([30, 34, 58], [58, 62, 92], (x === 3 ? 0.8 : 0) + y / 30)), () => 0.86 + more.next() * 0.26);
    // Paler at the edges, which are thin, and at the end of it, which is new.
    for (const [cell, thin, thick] of [[C.lettuce, [112, 150, 62], [44, 78, 38]], [C.redWeed, [134, 50, 58], [60, 24, 34]], [C.brownWeed, [116, 92, 44], [52, 42, 26]]] as const) {
      const half = (cell.w - 1) / 2;
      fillCell(put, cell, (x, y) => mix(thick, thin, clamp01(0.75 * (Math.abs(x - half) / half) ** 2 + 0.3 * (y / cell.h) + (x === half ? -0.2 : 0))), () => 0.88 + more.next() * 0.2);
    }
    fillCell(put, C.urchin, () => [66, 40, 82], () => 0.7 + more.next() * 0.5);
    fillCell(put, C.spine, (_x, y) => mix([72, 44, 96], [150, 112, 172], y / 8));
    fillCell(put, C.barnacle, (x, y) => (x % 3 === 0 ? [126, 122, 114] : mix([196, 190, 178], [150, 146, 138], y / 6)), () => 0.92 + more.next() * 0.12);
    fillCell(put, C.hole, () => [36, 34, 38]);
  }, PAGE.h);
}

/* --- The light lines on the bottom ------------------------------------------- */

const LINES = 96;

/** A net of lines that joins up with itself, bright along the lines. */
function net(rng: Rng, meshes: number): Float32Array {
  const knots = upTo(meshes).map(() => [rng.next() * LINES, rng.next() * LINES] as const);
  return Float32Array.from({ length: LINES * LINES }, (_, i) => {
    let [first, second] = [1e9, 1e9];
    for (const [kx, ky] of knots) {
      const [dx, dy] = [Math.abs((i % LINES) - kx), Math.abs(Math.floor(i / LINES) - ky)];
      const far = Math.hypot(Math.min(dx, LINES - dx), Math.min(dy, LINES - dy));
      if (far < first) [first, second] = [far, first];
      else if (far < second) second = far;
    }
    return clamp01(1 - (second - first) / 5);
  });
}

/** The sheet, and what the ripples are doing to it. One for a campsite: the same sun is on all three. */
export class PoolSheet {
  readonly texture: THREE.DataTexture;
  /** The bottom as it is with nothing playing on it. */
  private readonly bare: Uint8Array;
  private readonly lines = net(new Rng(0xca05), 40);
  private was = '';

  constructor() {
    const data = paintPools();
    this.texture = sheetTexture(data, PAGE.w, PAGE.h);
    this.bare = data.slice();
  }

  /** Lays them on the bottom where they are by now. `much` is how hard the light is, 0..1. */
  play(seconds: number, much: number): void {
    const step = Math.floor(seconds * 12);
    const k = Math.round(much * 16) / 16;
    if (this.was === `${step}:${k}`) return;
    this.was = `${step}:${k}`;
    const data = this.texture.image.data as Uint8Array;
    const { lines, bare } = this;
    const t = step / 12;
    // Two of the same net going different ways. There is a line where they cross.
    const [ax, ay, bx, by] = [t * 5.1, t * 2.9, t * 3.9, t * 4.6].map((n) => Math.floor(n) % LINES) as [number, number, number, number];
    for (let y = 0; y < C.bed.h; y++) {
      const row = (PAGE.h - 1 - (C.bed.y + y)) * PAGE.w;
      for (let x = 0; x < C.bed.w; x++) {
        const one = lines[((y + ay) % LINES) * LINES + ((x + ax) % LINES)]!;
        const two = lines[((x + by) % LINES) * LINES + ((y + LINES - bx) % LINES)]!;
        const crest = Math.min(1, one * 0.75 + two * 0.75 - 0.32);
        const light = 1 + k * (crest > 0 ? 1.15 * crest * crest : 0) - k * 0.14;
        const i = (row + C.bed.x + x) * 4;
        data[i] = Math.min(255, bare[i]! * light);
        data[i + 1] = Math.min(255, bare[i + 1]! * light * 1.01);
        data[i + 2] = Math.min(255, bare[i + 2]! * light * 1.02);
      }
    }
    this.texture.needsUpdate = true;
  }
}

/* --- What lives there --------------------------------------------------------- */

/** Each row of arms as how many, how far out they start, how long, and how far up they point. Then how thick, and how much of it is its face. */
const ANEMONES = [
  { rows: [[17, 0.28, 0.22, 0.02], [13, 0.225, 0.17, 0.5]], thick: 0.047, face: 0.29, tall: 0.3 },
  { rows: [[14, 0.26, 0.24, 0.08], [9, 0.19, 0.18, 0.6]], thick: 0.056, face: 0.27, tall: 0.36 },
  { rows: [[13, 0.27, 0.23, 0.14]], thick: 0.056, face: 0.29, tall: 0.42 },
] as const;

interface Flower {
  readonly hide: Hide;
  readonly pose: Pose;
  readonly arms: readonly { readonly joint: number; readonly round: number; readonly own: number }[];
}

/** One a metre across, open, on a foot, with its first arm along +X. */
function flower(kind: 0 | 1 | 2): Flower {
  const { rows, thick, face, tall } = ANEMONES[kind];
  const body = new Body(PAGE);
  const [column, disc, arm] = [C[`column${kind}`], C[`disc${kind}`], C[`arm${kind}`]];
  body.joint('mid', [0, tall * 0.4, 0]);
  body.joint('shoulder', [0, tall * 0.82, 0]);
  body.joint('lip', [0, tall, 0]);
  const ring = (y: number, r: number, joint?: string): Hoop => ({ at: [0, y, 0], size: [r, r], ...(joint ? { joint } : {}) });
  body.skin([ring(-0.05, 0.3), ring(tall * 0.4, 0.23, 'mid'), ring(tall * 0.82, 0.225, 'shoulder'), ring(tall, face, 'lip')], column, { sides: 9, closed: false, closedAtStart: false, back: [1, 0, 0] });
  const arms: { joint: number; round: number; own: number }[] = [];
  body.of('lip', () => {
    for (const k of upTo(10)) {
      const at = (i: number): readonly [Point, Point] => {
        const [u, v] = [Math.sin((i / 10) * TAU), Math.cos((i / 10) * TAU)];
        return [[u * face, tall, v * face], body.uv(disc.x + disc.w * (0.5 + u * 0.47), disc.y + disc.h * (0.5 + v * 0.47))];
      };
      const [[a, ua], [b, ub]] = [at(k), at(k + 1)];
      body.triangle([0, tall - 0.035, 0], a, b, body.uv(disc.x + disc.w / 2, disc.y + disc.h / 2), ua, ub, [0, -1, 0]);
    }
  });
  rows.forEach(([many, from, long], row) => {
    for (const i of upTo(many)) {
      const name = `arm${arms.length}`;
      const own = (Math.sin(arms.length * 78.23 + kind) * 43758.5) % 1;
      const reach = long * (0.9 + 0.2 * Math.abs(own));
      body.joint(name, [0, tall, 0], 'lip');
      // Out, up a bit, and over at the end of it.
      body.of(name, () =>
        body.skin([
          { at: [from - 0.02, tall - 0.012, 0], size: [thick, thick] },
          { at: [from + reach * 0.55, tall + 0.03, 0], size: [thick * 0.78, thick * 0.78] },
          { at: [from + reach, tall - 0.012, 0], size: [thick * 0.1, thick * 0.1] },
        ], arm, { sides: 3, closed: false, closedAtStart: false }),
      );
      arms.push({ joint: body.find(name), round: ((i + (row % 2) * 0.5 + own * 0.16) / many) * TAU, own: Math.abs(own) });
    }
  });
  const hide = body.hide();
  return { hide, pose: new Pose(hide), arms };
}

/** How far each row stands up when it is out. */
const liftOf = (kind: 0 | 1 | 2, index: number): number => {
  const [first, second] = ANEMONES[kind].rows;
  return index < first[0] || !second ? first[3] : second[3];
};

function poseFlower({ hide, pose, arms }: Flower, one: Anemone, tilt: number, time: number): void {
  const J = hide.named;
  const shut = 1 - one.open;
  // It does not go all at once, and the last of it is slower.
  const closed = shut * shut * (3 - 2 * shut);
  pose.clear();
  pose.bend(0, 0, 0, -tilt);
  pose.size[0] = 1 - 0.12 * closed;
  pose.size[J['mid']!] = 1 + 0.26 * closed;
  pose.size[J['shoulder']!] = 1 + 0.06 * closed;
  pose.size[J['lip']!] = lerp(1, 0.32, closed);
  pose.shift(J['lip']!, 0, 0.03 * closed, 0);
  const breath = 1 + 0.02 * Math.sin(time * 0.5 + one.own * 9);
  pose.size[J['shoulder']!]! *= breath;
  arms.forEach(({ joint, round, own }, i) => {
    const in1 = clamp01(closed * 1.35 - own * 0.35);
    const idle = 0.09 * Math.sin(time * 0.8 + round * 2 + one.own * 20) + 0.05 * Math.sin(time * 1.7 + own * 40);
    pose.bend(joint, 0, round + 0.07 * Math.sin(time * 0.6 + own * 30 + one.own * 7) * (1 - in1), lerp(liftOf(one.kind, i) + idle, 1.32, in1));
    pose.size[joint] = lerp(0.94 + 0.12 * own, 0.7, in1);
  });
  pose.settleAll();
}

/** Its cap is this far across from the middle, which is a big one. Everything about it is a share of that. */
const CRAB_M = 0.026;

/** Nose along +X. The cap is on it the way a shell is, and tips back so that it can see out. */
function hermit(): Flower['hide'] {
  const body = new Body(PAGE);
  const at = (x: number, y: number, z = 0): Point => [x * CRAB_M, y * CRAB_M, z * CRAB_M];
  const hoop = (x: number, y: number, z: number, r: number): Hoop => ({ at: at(x, y, z), size: [r * CRAB_M, r * CRAB_M] });
  body.stand(at(0, 0.4));
  body.joint('cap', at(-0.5, 0.36));
  body.of('cap', () => {
    const [mx, top, round] = [-0.3, 0.92, 14];
    const edge = (k: number, r: number, y: number): Point => at(mx + Math.cos((k / round) * TAU) * r, y, Math.sin((k / round) * TAU) * r);
    const under = at(mx, -2);
    for (const k of upTo(round)) {
      const on = (i: number, r: number): Point => body.uv(C.cap.x + 12 + Math.cos((i / round) * TAU) * r * 11.4, C.cap.y + 12 + Math.sin((i / round) * TAU) * r * 11.4);
      body.triangle(at(mx, top + 0.05), edge(k, 0.86, top), edge(k + 1, 0.86, top), on(k, 0), on(k, 0.93), on(k + 1, 0.93), under);
      // Crimped: in and out all the way round the bottom of it.
      const out = (i: number): number => (i % 2 === 0 ? 1.06 : 0.95);
      const side = (i: number, v: number): Point => body.uv(C.capEdge.x + 0.5 + (i / round) * (C.capEdge.w - 1), C.capEdge.y + 0.5 + v * (C.capEdge.h - 1));
      const [a, b, c, e] = [edge(k, 0.86, top), edge(k + 1, 0.86, top), edge(k + 1, out(k + 1), top - 0.4), edge(k, out(k), top - 0.4)];
      for (const inside of [at(mx, top - 0.2), null]) {
        const from = inside ?? ([a[0] * 3 - 2 * mx * CRAB_M, a[1], a[2] * 3] as const);
        body.triangle(a, b, c, side(k, 0), side(k + 1, 0), side(k + 1, 1), from);
        body.triangle(a, c, e, side(k, 0), side(k + 1, 1), side(k, 1), from);
      }
    }
  });
  body.joint('head', at(0.1, 0.45));
  body.of('head', () => {
    body.skin([hoop(-0.5, 0.5, 0, 0.34), hoop(0.25, 0.5, 0, 0.32), hoop(0.62, 0.46, 0, 0.16)], C.claw, { sides: 5 });
    for (const side of [1, -1]) {
      body.skin([hoop(0.5, 0.6, side * 0.13, 0.055), hoop(0.78, 0.98, side * 0.2, 0.05)], C.leg, { sides: 3, back: [0, 0, 1] });
      body.eye(at(0.82, 1.03, side * 0.2), [0.7, 0.55, side * 0.5], 0.19 * CRAB_M, C.eye);
    }
  });
  for (const side of [1, -1]) {
    const name = side > 0 ? 'feelerA' : 'feelerB';
    body.joint(name, at(0.55, 0.62, side * 0.06), 'head');
    body.of(name, () => body.skin([hoop(0.55, 0.62, side * 0.06, 0.03), hoop(1.2, 1.05, side * 0.24, 0.022), hoop(1.85, 1.0, side * 0.5, 0.008)], C.leg, { sides: 3, closed: false, closedAtStart: false, back: [0, 0, 1] }));
  }
  // One of them is always bigger than the other.
  for (const [name, side, k] of [['clawA', 1, 1.3], ['clawB', -1, 0.85]] as const) {
    body.joint(name, at(0.4, 0.42, side * 0.26));
    body.of(name, () => {
      body.skin([hoop(0.3, 0.42, side * 0.26, 0.12), hoop(0.72, 0.42, side * 0.5, 0.13), hoop(0.98, 0.34, side * 0.42, 0.2 * k), hoop(1.34, 0.26, side * 0.2, 0.05)], C.claw, { sides: 4, back: [0, 1, 0] });
    });
  }
  [[0.34, 0.95, 1.3, 0.5, 1.02, 1.42], [0.12, 0.42, 0.44, 0.56, 1.24, 1.8]].forEach(([x0, x1, x2, z0, z1, z2], i) => {
    for (const side of [1, -1]) {
      const name = `leg${i * 2 + (side > 0 ? 0 : 1)}`;
      body.joint(name, at(x0!, 0.42, side * z0! * 0.7));
      body.of(name, () => body.skin([hoop(x0!, 0.42, side * z0! * 0.7, 0.1), hoop(x1!, 0.72, side * z1!, 0.085), hoop(x2!, 0.0, side * z2!, 0.02)], C.leg, { sides: 4, closed: false, closedAtStart: false, back: [0, 1, 0] }));
    }
  });
  return body.hide();
}

function poseHermit(pose: Pose, crab: HermitCrab, time: number): void {
  const J = pose.hide.named;
  const { tucked } = crab;
  const out = 1 - tucked;
  const going = crab.waitS <= 0 && tucked < 0.05 ? 1 : 0;
  const beat = crab.walkedM / (CRAB_M * 1.1);
  pose.clear();
  // All of it in, and the cap comes down on the bottom like a lid.
  pose.shift(0, 0, (-0.5 * tucked + 0.05 * going * Math.abs(Math.sin(beat * Math.PI * 2))) * CRAB_M, 0);
  pose.bend(J['cap']!, 0, 0.06 * going * Math.sin(beat * Math.PI * 2), 0.34 * out);
  const look = glance(time, 0.31, 2.2);
  pose.bend(J['head']!, 0, 0.16 * look * out, 0);
  pose.size[J['head']!] = lerp(0.1, 1, out);
  for (const [name, salt] of [['feelerA', 3], ['feelerB', 5]] as const) pose.bend(J[name]!, 0, 0.35 * glance(time, 0.7, 0.5, salt), 0.3 * glance(time, 0.2, 0.4, salt));
  for (const [name, side] of [['clawA', 1], ['clawB', -1]] as const) {
    // Down at the bottom with one of them, and up to its mouth with it, over and over.
    const picks = (1 - going) * Math.max(0, glance(time, 0.5 + side * 0.2, 0.7, side));
    pose.bend(J[name]!, 0, side * -0.12 * picks, 0.42 * picks);
    pose.size[J[name]!] = lerp(0.1, 1, out);
  }
  for (let i = 0; i < 4; i++) {
    const [far, up] = footfall(beat + (i % 2) * 0.5 + (i > 1 ? 0.25 : 0), 0.55, 0.6 * going, 0.5 * going);
    pose.bend(J[`leg${i}`]!, 0, 0, far * 0.4 + up * 0.5);
    pose.size[J[`leg${i}`]!] = lerp(0.1, 1, out);
  }
  pose.settleAll();
}

const FISH_M = 0.082;

/** Nose along +X: most of it head, on two fins like fans. */
function sculpin(): Hide {
  const body = new Body(PAGE);
  const at = (x: number, y: number, z = 0): Point => [x * FISH_M, y * FISH_M, z * FISH_M];
  const hoop = (x: number, y: number, wide: number, deep: number, joint?: string): Hoop => ({ at: at(x, y), size: [wide * FISH_M, deep * FISH_M], ...(joint ? { joint } : {}) });
  body.stand(at(0.1, 0.13));
  body.joint('tail', at(-0.08, 0.14));
  body.joint('tail2', at(-0.32, 0.14), 'tail');
  body.skin([hoop(0.5, 0.1, 0.05, 0.03), hoop(0.42, 0.13, 0.12, 0.09), hoop(0.2, 0.15, 0.15, 0.13), hoop(-0.08, 0.14, 0.095, 0.105, 'tail'), hoop(-0.34, 0.14, 0.03, 0.045, 'tail2')], C.fish, { sides: 6 });
  body.of('tail2', () => body.leaf([[at(-0.32, 0.17), 0, 0], [at(-0.5, 0.25), 0, 1], [at(-0.53, 0.14), 0.5, 1], [at(-0.5, 0.05), 1, 1], [at(-0.32, 0.11), 1, 0]], C.fin, { up: [0, 0, 1] }));
  body.of('tail', () => body.leaf([[at(0.0, 0.24), 0, 0], [at(-0.06, 0.36), 0, 1], [at(-0.24, 0.29), 1, 1], [at(-0.28, 0.18), 1, 0]], C.fin, { up: [0, 0, 1] }));
  body.leaf([[at(0.24, 0.27), 0, 0], [at(0.16, 0.39), 0.3, 1], [at(0.02, 0.26), 1, 0]], C.fin, { up: [0, 0, 1] });
  for (const side of [1, -1]) {
    const name = side > 0 ? 'finA' : 'finB';
    body.joint(name, at(0.2, 0.09, side * 0.12));
    body.of(name, () => body.leaf([[at(0.24, 0.1, side * 0.11), 0, 0], [at(0.26, 0.03, side * 0.3), 0, 1], [at(0.12, 0.02, side * 0.39), 0.4, 1], [at(-0.02, 0.03, side * 0.32), 0.8, 1], [at(0.1, 0.09, side * 0.11), 1, 0]], C.fin));
    body.eye(at(0.37, 0.235, side * 0.07), [0.25, 0.8, side * 0.6], 0.075 * FISH_M, C.eye);
  }
  return body.hide();
}

function poseFish(pose: Pose, fish: PoolFish, time: number, own: number): void {
  const J = pose.hide.named;
  pose.clear();
  const { going } = fish;
  const beat = Math.sin(time * 26) * going;
  pose.shift(0, 0, 0.18 * going * FISH_M, 0);
  // Curled round a little when it has stopped, the way they do lie.
  pose.bend(J['tail']!, 0, beat * 0.5 + (1 - going) * 0.3 * glance(0, own, 1), 0);
  pose.bend(J['tail2']!, 0, beat * 0.7 + (1 - going) * 0.24 * glance(0, own, 1), 0);
  const fan = 0.12 * Math.sin(time * 2.2 + own * 8) * (1 - going);
  pose.bend(J['finA']!, fan, 1.1 * going, 0);
  pose.bend(J['finB']!, -fan, -1.1 * going, 0);
  pose.settleAll();
}

function urchin(): Hide {
  const body = new Body(PAGE);
  const hoop = (y: number, r: number): Hoop => ({ at: [0, y, 0], size: [r, r] });
  body.skin([hoop(-0.006, 0.026), hoop(0.012, 0.028), hoop(0.026, 0.013)], C.urchin, { sides: 7, closedAtStart: false, back: [1, 0, 0] });
  for (const i of upTo(26)) {
    // Evenly over the top of a ball.
    const y = 0.06 + 0.9 * ((i + 0.5) / 26);
    const [r, a] = [Math.sqrt(1 - y * y), i * 2.39996];
    const out: Point = [Math.cos(a) * r, y, Math.sin(a) * r];
    const long = 0.052 + 0.012 * Math.sin(i * 5.3);
    const at = (k: number): Point => [out[0] * k, 0.004 + out[1] * k * 0.92, out[2] * k];
    body.skin([{ at: at(0.02), size: [0.0032, 0.0032] }, { at: at(long), size: [0.0004, 0.0004] }], C.spine, { sides: 3, closed: false, closedAtStart: false, back: Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0] });
  }
  return body.hide();
}

function mussel(): Hide {
  const body = new Body(PAGE);
  const hoop = (x: number, y: number, wide: number, deep: number): Hoop => ({ at: [x, y, 0], size: [wide, deep] });
  body.skin([hoop(-0.004, 0, 0.004, 0.004), hoop(0.014, 0.004, 0.0115, 0.0085), hoop(0.034, 0.003, 0.011, 0.007), hoop(0.044, 0.001, 0.003, 0.002)], C.mussel, { sides: 5 });
  return body.hide();
}

function barnacle(): Hide {
  const body = new Body(PAGE);
  const hoop = (y: number, r: number): Hoop => ({ at: [0, y, 0], size: [r, r] });
  body.skin([hoop(-0.003, 0.0105), hoop(0.0095, 0.0056)], C.barnacle, { sides: 6, closed: false, closedAtStart: false, back: [1, 0, 0] });
  for (const k of upTo(6)) {
    const at = (i: number): Point => [Math.cos(((i + 0.5) / 6) * TAU) * 0.0056, 0.009, Math.sin(((i + 0.5) / 6) * TAU) * 0.0056];
    const dark = body.uv(C.hole.x + 1.5, C.hole.y + 1.5);
    body.triangle([0, 0.005, 0], at(k), at(k + 1), dark, dark, dark, [0, -1, 0]);
  }
  return body.hide();
}

/* --- A pool -------------------------------------------------------------------- */

const SIDES = 24;
/** Where its rings are, as shares of the way out, and where the last of them is. */
const RIM_OUT = 1.02;
const RINGS = [0, 0.3, 0.52, 0.68, 0.8, 0.89, 0.96, RIM_OUT] as const;

/** How it goes in and out round the edge, which only the part of it out of the water does. */
const ragged = (angle: number, own: number): number => 0.03 * Math.sin(angle * 3 + own * 6) + 0.024 * Math.sin(angle * 5 + own * 11) + 0.014 * Math.sin(angle * 9 + own * 5);

/** The hollow, the crust round the top of it, what hangs down into it and what is stuck to the side. */
function hollow({ radiusM, hollow: which }: RockPool, rng: Rng): Hide {
  const body = new Body(PAGE);
  const own = which * 0.37 + 0.11;
  const turn = which * 2.2;
  const place = (k: number, out: number, y: number): Point => {
    const angle = ((k % SIDES) / SIDES) * TAU;
    const r = radiusM * (out + (out > 0.93 ? ragged(angle, own) * Math.min(1, (out - 0.93) * 9) : 0));
    return [Math.sin(angle) * r, y, Math.cos(angle) * r];
  };
  const half = C.bed.w / 2;
  const onBed = (k: number, out: number): Point => {
    const angle = (k / SIDES) * TAU + turn;
    const r = (out / RIM_OUT) * (half - 0.6);
    return body.uv(C.bed.x + half + Math.sin(angle) * r, C.bed.y + half + Math.cos(angle) * r);
  };
  /** Twice round the outside, and `down` from its top. */
  const round = (k: number, end: 0 | 1, down: number): Point => body.uv(C.rim.x + 0.5 + ((k % (SIDES / 2)) + end) * ((C.rim.w - 1) / (SIDES / 2)), C.rim.y + 0.5 + down * (C.rim.h - 1));
  const quad = (a: Point, b: Point, c: Point, e: Point, ua: Point, ub: Point, uc: Point, ue: Point, from: Point): void => {
    body.triangle(a, b, c, ua, ub, uc, from);
    body.triangle(a, c, e, ua, uc, ue, from);
  };
  for (const k of upTo(SIDES)) {
    for (let r = 0; r + 1 < RINGS.length; r++) {
      const [o0, o1] = [RINGS[r]!, RINGS[r + 1]!];
      const [y0, y1] = [bedAt(o0), o1 > 1 ? SHELF.topM + 0.006 : bedAt(o1)];
      const [a, b, c, e] = [place(k, o0, y0), place(k + 1, o0, y0), place(k + 1, o1, y1), place(k, o1, y1)];
      quad(a, b, c, e, onBed(k, o0), onBed(k + 1, o0), onBed(k + 1, o1), onBed(k, o1), [(a[0] + c[0]) * 1.2, y0 - 0.5, (a[2] + c[2]) * 1.2]);
    }
    // Up out of it, over, and down into the rock.
    const crest = (i: number): number => SHELF.topM + 0.02 + 0.012 * Math.sin((i % SIDES) * 2.4 + own * 9);
    const over = [[RIM_OUT, () => SHELF.topM + 0.006], [1.09, crest], [CUT_BACK * 1.12, (i: number) => SHELF.topM + 0.012 + 0.006 * Math.sin((i % SIDES) * 1.7)], [CUT_BACK * 1.38, () => SHELF.topM - 0.03]] as const;
    for (let r = 0; r + 1 < over.length; r++) {
      const [[o0, h0], [o1, h1]] = [over[r]!, over[r + 1]!];
      const [a, b, c, e] = [place(k, o0, h0(k)), place(k + 1, o0, h0(k + 1)), place(k + 1, o1, h1(k + 1)), place(k, o1, h1(k))];
      quad(a, b, c, e, round(k, 0, r / 3), round(k, 1, r / 3), round(k, 1, (r + 1) / 3), round(k, 0, (r + 1) / 3), [a[0] * 1.05, SHELF.topM - 0.6, a[2] * 1.05]);
    }
  }

  // Lying up the side of it with its arms over whatever is there.
  if (which !== 2) {
    const [from, out] = [which === 0 ? 2.5 : 5.2, 0.74];
    const [sx, sz] = [Math.sin(from) * out * radiusM, Math.cos(from) * out * radiusM];
    const lies = (x: number, z: number, up: number): Point => {
      const far = Math.hypot(x, z) / radiusM;
      return [x, bedAt(far) + up, z];
    };
    for (const arm of upTo(5)) {
      const angle = (arm / 5) * TAU + own * 9;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const at = (t: number, side: number): Point => {
        const bend = 0.012 * Math.sin(arm * 2.3) * t * t;
        const [along, aside] = [t * 0.088, side * 0.021 * (1 - t) ** 0.55 + bend];
        return lies(sx + cos * along - sin * aside, sz + sin * along + cos * aside, side === 0 ? 0.017 - 0.008 * t : 0.001);
      };
      const uv = (t: number, side: number): Point => body.uv(C.star.x + 5 + side * 4.4, C.star.y + 0.5 + t * (C.star.h - 1));
      const steps = [0, 0.3, 0.62, 1];
      for (let i = 0; i + 1 < steps.length; i++) {
        for (const side of [-1, 1]) {
          const [t0, t1] = [steps[i]!, steps[i + 1]!];
          quad(at(t0, 0), at(t0, side), at(t1, side), at(t1, 0), uv(t0, 0), uv(t0, side), uv(t1, side), uv(t1, 0), lies(sx, sz, -0.5));
        }
      }
    }
  }

  // Weed, in tresses, over the edge of it and out along the water.
  const LIES = [[1.1, SHELF.topM + 0.026], [1.0, SHELF.topM + 0.006], [0.93, SHELF.waterM - 0.006], [0.82, SHELF.waterM - 0.02], [0.7, SHELF.waterM - 0.045], [0.6, SHELF.waterM - 0.08]] as const;
  for (const i of upTo(18)) {
    const tress = Math.floor(i / 3);
    const angle = own * 20 + tress * 1.13 + (i % 3) * 0.09 + rng.range(-0.03, 0.03);
    const cell = [C.lettuce, C.brownWeed, C.redWeed, C.brownWeed][tress % 4]!;
    const [half, long, drift] = [rng.range(0.007, 0.0135), rng.range(0.55, 1.1), rng.range(-0.16, 0.16)];
    let parent = 'root';
    let last: readonly [Point, Point] | null = null;
    LIES.forEach(([lies, y], s) => {
      const out = 1.1 - (1.1 - lies) * (s < 3 ? 1 : 0.42 + 0.58 * long);
      const a = angle + drift * s * s * 0.045;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const w = half * [0.7, 1, 1.15, 1.2, 0.9, 0.15][s]!;
      const now = [-1, 1].map((side): Point => [sin * out * radiusM + cos * side * w, y + 0.0025 * side * (s % 2 ? 1 : -1), cos * out * radiusM - sin * side * w]) as unknown as readonly [Point, Point];
      // Each stretch of it hangs from the one before.
      if (last) {
        const [[p, q], [e, c]] = [last, now];
        const uv = (u: number, v: number): Point => body.uv(cell.x + 0.5 + u * (cell.w - 1), cell.y + 0.5 + (v / (LIES.length - 1)) * (cell.h - 1));
        const middle: Point = [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2, (p[2] + c[2]) / 2];
        body.of(parent, () => quad(p, q, c, e, uv(0, s - 1), uv(1, s - 1), uv(1, s), uv(0, s), [middle[0] + sin * 0.4, middle[1] - 1, middle[2] + cos * 0.4]));
      }
      body.joint(`weed${i}-${s}`, [sin * out * radiusM, y, cos * out * radiusM], parent);
      parent = `weed${i}-${s}`;
      last = now;
    });
  }
  return body.hide(0);
}

/** How high the end of a finger comes to rest here, in the frame and from the middle of the pool: on the bottom, or on whoever is there. */
export function restsAt({ radiusM, anemones, crab }: RockPool, x: number, z: number): number {
  let high = bedAt(Math.hypot(x, z) / radiusM) + 0.012;
  const on = (at: { readonly x: number; readonly z: number }, half: number, top: number): void => {
    const near = clamp01((1 - Math.hypot(at.x - x, at.z - z) / half) * 2);
    if (near > 0) high = Math.max(high, lerp(high, top, near));
  };
  for (const one of anemones) on(one, one.sizeM * 0.5, one.up + one.sizeM * lerp(0.34, 0.2, one.open));
  if (crab) on(crab, 0.04, bedAt(Math.hypot(crab.x, crab.z) / radiusM) + CRAB_M * lerp(1.3, 0.9, crab.tucked));
  return high;
}

/** How deep down things are the colour of water, and how far they seem to move about in it. */
const DEEP_M = SHELF.waterM - SHELF.bedM;
const WAVERS_M = 0.0032;

interface Part {
  readonly hide: Hide;
  /** The first of its corners in the pool's own geometry. */
  readonly from: number;
}

/** Everything in one pool, as something to draw. In the shelf's frame, from the middle of the pool, at the world's own heights. */
export class PoolView {
  readonly geometry = new THREE.BufferGeometry();
  private readonly at: Float32Array;
  private readonly fixed: { readonly part: Part; readonly pose: Pose; readonly placed: Placed; readonly tilt: number }[] = [];
  private readonly weed: readonly { readonly joint: number; readonly own: number }[];
  private readonly flowers: readonly { readonly one: Anemone; readonly part: Part; readonly flower: Flower; readonly placed: Placed; readonly tilt: number }[];
  private readonly fish: readonly { readonly one: PoolFish; readonly part: Part; readonly pose: Pose }[];
  private readonly crab: { readonly one: HermitCrab; readonly part: Part; readonly pose: Pose } | null;
  /** How many corners there are before anything that is alive. */
  private readonly still: number;
  private was = '';

  constructor(readonly pool: RockPool, made: PoolMakings, rng: Rng) {
    let count = 0;
    const parts: Part[] = [];
    const part = (hide: Hide): Part => {
      const one = { hide, from: count };
      count += hide.goesWith.length;
      parts.push(one);
      return one;
    };
    /** On the side or the bottom, this far out and this way round, standing off it. */
    const onto = (x: number, z: number, scale: number, sunk: number): { placed: Placed; tilt: number } => {
      const out = Math.hypot(x, z) / pool.radiusM;
      const slope = Math.atan(((SHELF.topM - SHELF.bedM) * 3.4 * Math.min(1, out) ** 2.4) / pool.radiusM);
      return { placed: { x, y: bedAt(out) - sunk, z, yaw: Math.atan2(-x, -z) - Math.PI / 2, scale }, tilt: slope * 0.72 };
    };
    const fix = (hide: Hide, placed: Placed, tilt: number): void => {
      this.fixed.push({ part: part(hide), pose: new Pose(hide), placed, tilt });
    };

    const bowl = hollow(pool, rng);
    fix(bowl, { x: 0, y: 0, z: 0, yaw: 0, scale: 1 }, 0);
    this.weed = bowl.joints.flatMap(({ name }, joint) => (name.startsWith('weed') ? [{ joint, own: rng.next() }] : []));
    const free = (x: number, z: number, room: number): boolean => pool.anemones.every((one) => Math.hypot(one.x - x, one.z - z) > one.sizeM * 0.42 + room);
    for (let i = 0, left = 3; i < 40 && left > 0; i++) {
      const [angle, out] = [rng.range(0, TAU), rng.range(0.4, 0.8)];
      const [x, z] = [Math.sin(angle) * out * pool.radiusM, Math.cos(angle) * out * pool.radiusM];
      if (!free(x, z, 0.05)) continue;
      const { placed, tilt } = onto(x, z, rng.range(0.8, 1.15), 0.002);
      fix(made.urchin, placed, tilt);
      left--;
    }
    const clump = rng.range(0, TAU);
    for (const i of upTo(11)) {
      const angle = clump + (i % 6) * 0.085 + rng.range(-0.02, 0.02);
      const out = 1.02 + (i > 5 ? 0.045 : 0) + rng.range(-0.012, 0.012);
      const [x, z] = [Math.sin(angle) * out * pool.radiusM, Math.cos(angle) * out * pool.radiusM];
      fix(made.mussel, { x, y: SHELF.topM + (i > 5 ? 0.024 : 0.004), z, yaw: angle + Math.PI / 2 + rng.range(-0.5, 0.5), scale: rng.range(0.8, 1.2) }, -0.7 + rng.range(-0.3, 0.3));
    }
    for (const i of upTo(18)) {
      const angle = clump + 1.6 + (i % 9) * 0.13 + rng.range(-0.05, 0.05) + (i > 12 ? 2.1 : 0);
      const out = rng.range(1.05, 1.24);
      fix(made.barnacle, { x: Math.sin(angle) * out * pool.radiusM, y: SHELF.topM + 0.014, z: Math.cos(angle) * out * pool.radiusM, yaw: rng.range(0, TAU), scale: rng.range(0.8, 1.7) }, rng.range(-0.2, 0.2));
    }
    this.still = count;

    this.flowers = pool.anemones.map((one) => {
      const flower = made.flowers[one.kind]!;
      return { one, part: part(flower.hide), flower, ...onto(one.x, one.z, one.sizeM, 0.006) };
    });
    this.fish = pool.fish.map((one) => ({ one, part: part(made.sculpin), pose: new Pose(made.sculpin) }));
    this.crab = pool.crab && { one: pool.crab, part: part(made.hermit), pose: new Pose(made.hermit) };

    this.at = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const color = new Float32Array(count * 3);
    for (const { hide, from } of parts) {
      uv.set(hide.uv, from * 2);
      color.set(hide.color, from * 3);
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.stir(0, true);
    // Greener and darker the more water there is over it. Worked out once: nothing here goes far up or down.
    for (let i = 0; i < count; i++) {
      const under = clamp01((SHELF.waterM - this.at[i * 3 + 1]!) / DEEP_M);
      const wet = this.at[i * 3 + 1]! < SHELF.waterM + 0.01 ? 1 : 0.92;
      color[i * 3]! *= wet * lerp(1, 0.6, under);
      color[i * 3 + 1]! *= wet * lerp(1, 0.8, under);
      color[i * 3 + 2]! *= wet * lerp(1, 0.78, under);
    }
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, SHELF.waterM, 0), pool.radiusM * 1.6);
  }

  /** Puts everything in it where it has got to by now. `near` is whether anybody could see what lives in it. */
  stir(seconds: number, near: boolean): void {
    const time = Math.floor(seconds * 12) / 12;
    const key = `${time}:${near}`;
    if (key === this.was) return;
    const { pool, at } = this;
    this.was = key;
    for (const { part, pose, placed, tilt } of this.fixed) {
      pose.clear();
      pose.bend(0, 0, 0, -tilt);
      if (part.from === 0) for (const { joint, own } of this.weed) pose.bend(joint, 0.05 * Math.sin(time * 1.1 + own * 30), 0.11 * Math.sin(time * 0.8 + own * 9), 0.05 * Math.sin(time * 0.9 + own * 17));
      pose.settleAll();
      pose.write(at, part.from, placed);
    }
    if (near) {
      for (const { one, part, flower, placed, tilt } of this.flowers) {
        poseFlower(flower, one, tilt, time);
        flower.pose.write(at, part.from, placed);
      }
      this.fish.forEach(({ one, part, pose }, i) => {
        poseFish(pose, one, time, 0.23 + i * 0.41);
        pose.write(at, part.from, { x: one.x, y: bedAt(Math.hypot(one.x, one.z) / pool.radiusM) + 0.004, z: one.z, yaw: one.facing - Math.PI / 2, scale: 1 });
      });
      if (this.crab) {
        const { one, part, pose } = this.crab;
        poseHermit(pose, one, time);
        pose.write(at, part.from, { x: one.x, y: bedAt(Math.hypot(one.x, one.z) / pool.radiusM) + 0.002, z: one.z, yaw: one.facing - Math.PI / 2, scale: 1 });
      }
    }
    const count = near ? at.length / 3 : this.still;
    this.geometry.setDrawRange(0, count);
    if (time > 0) {
      for (let i = 0; i < count; i++) {
        const [x, y, z] = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
        const under = (SHELF.waterM - y) / DEEP_M;
        if (under <= 0) continue;
        at[i * 3] = x + WAVERS_M * under * Math.sin(time * 1.9 + x * 19 + z * 11);
        at[i * 3 + 2] = z + WAVERS_M * under * Math.sin(time * 1.6 + z * 23 - x * 9);
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** One of everything, to fill the three of them from. */
export interface PoolMakings {
  readonly flowers: readonly Flower[];
  readonly hermit: Hide;
  readonly sculpin: Hide;
  readonly urchin: Hide;
  readonly mussel: Hide;
  readonly barnacle: Hide;
}

export const makePools = (): PoolMakings => ({ flowers: [flower(0), flower(1), flower(2)], hermit: hermit(), sculpin: sculpin(), urchin: urchin(), mussel: mussel(), barnacle: barnacle() });

/** The top of the water in one, from the middle of it at nothing. It goes in under the edge of the rock. */
export function poolSurface(radiusM: number): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(radiusM * 1.01, SIDES).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const bed = new Float32Array(position.count);
  for (let i = 0; i < bed.length; i++) bed[i] = Math.max(0, SHELF.waterM - bedAt(Math.hypot(position.getX(i), position.getZ(i)) / radiusM));
  geometry.setAttribute('aBed', new THREE.BufferAttribute(bed, 1));
  return geometry;
}

/** Which of the three is which, for whoever has to find one without the simulation. */
