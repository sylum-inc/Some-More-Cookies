/**
 * The sheet at Pine Hollow, whatever is on it, and the shadow of whatever is
 * between it and the light.
 *
 * All of it is one mesh, worked out again every time it is drawn. The cloth is
 * the same places on both sides. With a light behind it, the front of it is lit
 * by what falls on the back: that is what a lit sheet is, and the same is true
 * of the wing of anything sitting on it. So on both of them the normals are
 * written the way the light comes from and not the way they face.
 *
 * Everything is in the landmark's own frame, with the ground at the front of it
 * at nothing. See `SHEET` in the simulation.
 */

import * as THREE from 'three';
import { Rng, SHEET, TAU, VISITORS, clamp, clamp01, cordAt, isAbout, lerp, smoothstep, type MothSheetState, type Visitor, type VisitorKind } from '@somemore/sim';
import { blotches, fillCell, layOut, mix, paintSheet, sheetTexture, type Ink, type Put } from './sheet.js';
import { add, cross, dot, sub, unit, type Cell, type Point } from './tubes.js';

const SIZE = 128;

const CELLS = layOut(SIZE, {
  cloth: [32, 32], hem: [32, 10], peg: [4, 14], plain: [4, 4],
  carpetFore: [15, 11], carpetHind: [11, 9], carpetBody: [5, 11],
  daggerFore: [17, 11], daggerHind: [12, 10], daggerBody: [6, 13],
  underwingFore: [21, 14], underwingHind: [17, 14], underwingBody: [7, 17],
  pandoraFore: [28, 18], pandoraHind: [22, 17], pandoraBody: [10, 21],
  polyphemusFore: [40, 27], polyphemusHind: [32, 27], polyphemusBody: [12, 25],
  lacewingFore: [20, 9], lacewingHind: [16, 7], lacewingBody: [4, 13],
  beetleFore: [18, 8], beetleHind: [4, 5], beetleBody: [15, 26], antler: [9, 7],
});

// --- What they are painted like ------------------------------------------

const PALE: Ink = [206, 200, 186];

/** One wing: `u` is out from the body to the tip of it, and `v` back from the front edge. */
type WingInk = (u: number, v: number, grain: number) => Ink;

const ringed = (ink: Ink, d: number, rings: readonly (readonly [number, Ink])[]): Ink => rings.find(([r]) => d < r)?.[1] ?? ink;

interface Painted {
  readonly fore: WingInk;
  readonly hind: WingInk;
  /** Down the back of it, from the head, and what is either side of the middle of that. */
  readonly body: (across: number, down: number, grain: number) => Ink;
}

const FURRED = (pale: Ink, dark: Ink, belts = 5): Painted['body'] => (across, down, grain) => {
  if (down < 0.12) return mix(dark, [20, 16, 14], 0.5);
  if (down < 0.44) return mix(pale, dark, 0.15 + 0.5 * grain + 0.3 * Math.abs(across));
  return mix(pale, dark, (down * belts * 1.7) % 1 < 0.42 ? 0.75 : 0.2 + 0.3 * grain);
};

const PAINT: Readonly<Record<VisitorKind, Painted>> = {
  // A carpet moth, which is one with a pattern like a carpet.
  carpet: {
    fore: (u, v, g) => {
      const wavy = u + 0.05 * Math.sin(v * 9) + 0.03 * g;
      const ink = mix([196, 178, 150], [150, 128, 102], g);
      if (wavy > 0.36 && wavy < 0.62) return mix([88, 66, 52], [120, 92, 70], wavy > 0.44 && wavy < 0.54 ? 0.9 : 0.1);
      return Math.abs(wavy - 0.2) < 0.04 || Math.abs(wavy - 0.78) < 0.035 || wavy > 0.97 ? [104, 82, 66] : ink;
    },
    hind: (u, v, g) => (Math.abs(u + 0.4 * v - 0.75) < 0.05 ? [132, 112, 92] : mix([204, 190, 166], [170, 152, 128], g)),
    body: FURRED([176, 156, 128], [104, 84, 66]),
  },
  // Grey, with the mark on it that it is called after.
  dagger: {
    fore: (u, v, g) => {
      if (Math.abs(v - 0.62) < 0.07 && u > 0.55 && u < 0.92) return [34, 32, 34];
      if (Math.abs(v - 0.4) < 0.06 && u < 0.34) return [44, 42, 44];
      if (Math.hypot((u - 0.52) * 1.4, v - 0.3) < 0.1) return [232, 230, 226];
      return Math.abs(u + 0.07 * Math.sin(v * 13) - 0.72) < 0.03 ? [92, 90, 92] : mix([188, 186, 184], [138, 136, 138], g);
    },
    hind: (_u, _v, g) => mix([206, 200, 192], [176, 170, 164], g),
    body: FURRED([176, 172, 168], [92, 88, 88]),
  },
  // The colour of bark until it goes, and then it is red.
  underwing: {
    fore: (u, v, g) => {
      const jag = u + 0.08 * Math.abs(((v * 5) % 1) - 0.5) * 2;
      if (Math.abs(jag - 0.34) < 0.03 || Math.abs(jag - 0.74) < 0.03) return [40, 36, 36];
      if (Math.hypot((u - 0.52) * 1.5, v - 0.36) < 0.09) return [70, 62, 60];
      return mix([148, 138, 128], [92, 84, 80], clamp01(g * 1.1 + 0.15 * Math.sin(u * 26)));
    },
    hind: (u, v, g) => {
      const out = Math.hypot(u, v * 0.92);
      if (out > 0.93) return [222, 206, 190];
      if (out > 0.72 || (out > 0.42 && out < 0.55)) return [34, 26, 28];
      return mix([214, 78, 66], [176, 52, 50], g);
    },
    body: FURRED([146, 134, 124], [78, 68, 64]),
  },
  // Off the pines, some years by the million.
  pandora: {
    fore: (u, v, g) => {
      if (Math.hypot((u - 0.5) * 1.5, v - 0.4) < 0.075) return [28, 24, 24];
      if (Math.abs(u + 0.16 * v - 0.3) < 0.022 || Math.abs(u + 0.12 * v - 0.76) < 0.024) return [70, 58, 54];
      return mix([164, 150, 138], [112, 100, 94], clamp01(g * 0.9 + (u > 0.8 ? 0.2 : 0)));
    },
    hind: (u, v, g) => {
      if (Math.hypot((u - 0.46) * 1.3, v - 0.42) < 0.09) return [60, 44, 44];
      if (Math.abs(Math.hypot(u, v) - 0.76) < 0.035) return [120, 88, 84];
      return mix([214, 172, 160], [176, 134, 126], g);
    },
    body: FURRED([196, 172, 132], [98, 80, 62], 4),
  },
  polyphemus: {
    fore: (u, v, g) => {
      const eye = Math.hypot((u - 0.56) * 1.48, v - 0.42);
      if (v < 0.07) return [126, 120, 118];
      const ink: Ink = mix([206, 164, 118], [166, 122, 84], clamp01(g * 0.8 + 0.25 * (1 - u)));
      if (Math.abs(u + 0.06 * v - 0.86) < 0.016) return [96, 58, 48];
      if (Math.abs(u + 0.06 * v - 0.895) < 0.018) return [232, 196, 178];
      if (Math.abs(u + 0.3 * v - 0.3) < 0.022) return [124, 78, 62];
      return ringed(ink, eye, [[0.06, [244, 226, 190]], [0.105, [236, 196, 72]], [0.14, [58, 40, 38]]]);
    },
    hind: (u, v, g) => {
      const eye = Math.hypot((u - 0.52) * 1.18, (v - 0.44) * 0.92);
      const ink: Ink = mix([210, 166, 118], [170, 124, 84], g);
      if (Math.abs(Math.hypot(u, v * 0.94) - 0.86) < 0.022) return [52, 36, 36];
      if (Math.abs(Math.hypot(u, v * 0.94) - 0.905) < 0.022) return [230, 190, 172];
      const round = ringed(ink, eye, [[0.055, [230, 214, 178]], [0.12, [240, 200, 70]], [0.25, [24, 22, 30]]]);
      // The blue is only on the side of it that is to the body.
      return eye > 0.13 && eye < 0.235 && v < 0.4 ? mix([88, 122, 178], [34, 40, 66], clamp01((eye - 0.13) * 8)) : round;
    },
    body: FURRED([206, 166, 118], [132, 92, 62], 4),
  },
  lacewing: {
    fore: (u, v, g) => (v < 0.13 || Math.abs(v - 0.5) < 0.07 || (u * 7 + v * 2) % 1 < 0.2 ? [116, 162, 88] : mix([206, 226, 188], [176, 208, 156], g)),
    hind: (u, v, g) => (v < 0.14 || (u * 6 + v * 2) % 1 < 0.2 ? [124, 168, 96] : mix([208, 228, 192], [182, 212, 164], g)),
    body: (across, down, g) => (down < 0.12 ? (Math.abs(across) > 0.4 ? [226, 186, 60] : [130, 178, 84]) : mix([148, 200, 98], [110, 162, 74], g)),
  },
  // Ten lines, counting the short ones.
  beetle: {
    fore: (u, v, g) => (v < 0.2 || (u * 4 + v) % 1 < 0.14 ? [96, 62, 38] : mix([176, 132, 84], [150, 106, 64], g)),
    hind: () => [96, 62, 38],
    body: (across, down, g) => {
      const wide = Math.abs(across);
      const ink: Ink = mix([112, 72, 46], [80, 50, 34], g);
      const line: Ink = [226, 212, 178];
      if (down < 0.12) return wide < 0.2 ? mix(ink, line, 0.4) : ink;
      if (down < 0.31) return wide < 0.1 || Math.abs(wide - 0.62) < 0.1 ? line : ink;
      if (down < 0.335) return [48, 32, 24];
      if (wide < 0.09) return down > 0.34 && down < 0.44 ? line : [58, 38, 28];
      return Math.abs(wide - 0.3) < 0.085 || Math.abs(wide - 0.62) < 0.085 || (Math.abs(wide - 0.92) < 0.07 && down < 0.8) ? line : ink;
    },
  },
};

const KINDS = Object.keys(PAINT) as VisitorKind[];

function paint(put: Put): void {
  const rng = new Rng(0x5ee7);
  const weave = rng.split('weave');
  // Nothing in it that could be seen to come round again.
  fillCell(put, CELLS.cloth, (x, y) => mix(PALE, [190, 182, 166], (x + y) % 2 ? 0.16 : 0), () => 0.965 + weave.next() * 0.06);
  // A hem, sewn, and two stripes that used to be blue.
  fillCell(put, CELLS.hem, (x, y) => (y === 2 || y === 3 || y === 5 ? [150, 160, 172] : y === 7 ? (x % 3 === 0 ? [150, 142, 126] : [192, 186, 170]) : mix(PALE, [186, 178, 160], y > 7 ? 0.7 : 0.1)), () => 0.965 + weave.next() * 0.06);
  fillCell(put, CELLS.peg, (x, y) => (x === 1 ? [92, 72, 52] : y < 3 ? [170, 138, 98] : [190, 156, 112]), () => 0.92 + weave.next() * 0.14);
  fillCell(put, CELLS.plain, () => [255, 255, 255]);
  for (const kind of KINDS) {
    const own = rng.split(kind);
    const grain = blotches(own, 2.6);
    const cells = cellsOf(kind);
    for (const part of ['fore', 'hind'] as const) {
      const cell = cells[part];
      fillCell(put, cell, (x, y) => PAINT[kind][part]((x + 0.5) / cell.w, (y + 0.5) / cell.h, grain(x, y)), () => 0.95 + own.next() * 0.1);
    }
    const cell = cells.body;
    fillCell(put, cell, (x, y) => PAINT[kind].body(((x + 0.5) / cell.w) * 2 - 1, (y + 0.5) / cell.h, grain(x, y + 30)), () => 0.94 + own.next() * 0.12);
  }
  // What it smells with: seven leaves to a side, and it can shut them.
  fillCell(put, CELLS.antler, (x, y) => (x < 3 ? [84, 52, 34] : y % 2 ? [142, 90, 52] : [92, 56, 36]));
}

const cellsOf = (kind: VisitorKind): { readonly fore: Cell; readonly hind: Cell; readonly body: Cell } => ({ fore: CELLS[`${kind}Fore`], hind: CELLS[`${kind}Hind`], body: CELLS[`${kind}Body`] });

let painted: THREE.DataTexture | null = null;
export const mothSheetTexture = (): THREE.DataTexture => (painted ??= sheetTexture(paintSheet(SIZE, paint), SIZE));

// --- What shape they are ---------------------------------------------------

type Flat = readonly [away: number, along: number];

interface Shape {
  /** From where the wing is joined on, spread, in widths of the whole of it. */
  readonly fore: readonly Flat[];
  readonly hind: readonly Flat[];
  /** How far back the wings go when it shuts them, radians. */
  readonly shuts: number;
  /** Half of the body: how wide it is, that far along. The head is first. */
  readonly body: readonly Flat[];
  /** How far out in front each feeler goes, how far to its side, and how wide it is. */
  readonly feels: readonly [along: number, away: number, wide: number];
}

const BROAD: Pick<Shape, 'fore' | 'hind'> = {
  fore: [[0, 0.03], [0.24, 0.13], [0.46, 0.15], [0.48, 0.1], [0.4, -0.12], [0.02, -0.08]],
  hind: [[0, 0], [0.3, 0.02], [0.35, -0.12], [0.25, -0.27], [0.08, -0.27], [0.01, -0.1]],
};
const PLAIN_BODY: readonly Flat[] = [[0.018, 0.17], [0.05, 0.11], [0.052, 0.03], [0.036, -0.08], [0.012, -0.2]];
const LONG: Pick<Shape, 'fore' | 'hind'> = {
  fore: [[0, 0.02], [0.2, 0.06], [0.42, 0.06], [0.49, 0.01], [0.42, -0.08], [0.15, -0.09]],
  hind: [[0, 0], [0.2, 0.03], [0.38, 0.02], [0.42, -0.03], [0.34, -0.1], [0.1, -0.1]],
};

const SHAPES: Readonly<Record<VisitorKind, Shape>> = {
  carpet: { ...BROAD, shuts: 1.1, body: PLAIN_BODY.map(([w, a]) => [w * 0.72, a]), feels: [0.14, 0.1, 0.012] },
  dagger: { ...BROAD, shuts: 1.15, body: PLAIN_BODY, feels: [0.13, 0.12, 0.012] },
  underwing: { ...BROAD, shuts: 1.12, body: PLAIN_BODY, feels: [0.13, 0.13, 0.01] },
  pandora: { ...BROAD, shuts: 1.1, body: PLAIN_BODY.map(([w, a]) => [w * 1.24, a]), feels: [0.07, 0.1, 0.045] },
  polyphemus: { ...BROAD, shuts: 1.0, body: PLAIN_BODY.map(([w, a]) => [w * 0.98, a * 0.94]), feels: [0.06, 0.09, 0.05] },
  lacewing: { ...LONG, shuts: 1.62, body: [[0.02, 0.15], [0.026, 0.1], [0.02, 0], [0.016, -0.14], [0.006, -0.24]], feels: [0.3, 0.12, 0.007] },
  beetle: {
    fore: [[0, 0.02], [0.3, 0.1], [0.6, 0.08], [0.66, 0], [0.5, -0.1], [0.1, -0.08]],
    hind: [[0, 0], [0.02, 0], [0.02, -0.02]],
    shuts: 1.5,
    body: [[0.1, 0.44], [0.2, 0.36], [0.235, 0.2], [0.25, -0.1], [0.2, -0.32], [0.06, -0.45]],
    feels: [0.17, 0.17, 0.14],
  },
};

/** Where on the body the wings are joined on, in the same. */
const JOINED: Flat = [0.022, 0.07];

// --- Putting it together -----------------------------------------------------

const [ACROSS, DOWN] = [16, 12];
const HALF_THICK_M = 0.0035;
/** In front of the cloth: the shadow on it, and anything sitting on that. */
const [SHADOW_M, SITS_M] = [HALF_THICK_M + 0.0035, HALF_THICK_M + 0.0075];
const PEGS = [-0.86, -0.3, 0.28, 0.86];
/**
 * Everything on it is drawn a little larger than it is, and from the fire twice
 * as large: one of these is an inch across, and there are 240 lines. A crease
 * is as wide as one of those lines is from there, each side of the fold.
 */
const largerFrom = (fromM: number): number => clamp(fromM / 1.9, 1.22, 1.9);
const creaseFrom = (fromM: number): number => clamp(fromM * 0.0062, 0.003, 0.02);
/** Folded in four, over the end of the line. */
const FOLDED = { wide: 0.44, long: 0.6, thick: 0.02 };
const CLOTH_CORNERS = (ACROSS + 1) * (DOWN + 1);
/** Thirty years of campfires, and one corner of it that was put away damp. How much paler or darker, and how much browner. */
const STAINED = ((): readonly (readonly [tone: number, brown: number])[] => {
  const old = blotches(new Rng(0x57a1), 3.4);
  return Array.from({ length: CLOTH_CORNERS }, (_, k) => {
    const [i, j] = [k % (ACROSS + 1), Math.floor(k / (ACROSS + 1))];
    const damp = clamp01(1 - Math.hypot(i - 13.5, j - 10) / 4);
    return [1 - 0.09 * clamp01((old(i, j) - 0.4) * 2) - 0.1 * damp, 0.05 * old(i + 9, j) + 0.16 * damp];
  });
})();
/** Two squares of the cloth to the cell, the second of them the other way round, so that there is no join. The last row is the hem. */
const wovenAt = (i: number, j: number, row: number): readonly [u: number, v: number] => {
  const { cloth, hem } = CELLS;
  const there = (n: number): number => Math.abs((((n + 2) % 4) - 2) / 2);
  const u = 0.5 + (cloth.w - 1) * there(i);
  return row === DOWN - 1 ? [hem.x + u, hem.y + 0.5 + (hem.h - 1) * (j - row)] : [cloth.x + u, cloth.y + 0.5 + (cloth.h - 1) * there(j)];
};
const underTheCord = (j: number): number => (j === 0 ? 0.8 : 1);
/** Room for all of them in the air at once, from both sides, and a shadow of each. */
const MOST_TRIANGLES = 2600;

/** What the light does to a wing that it comes through, and to somebody's back. */
const THROUGH = { wing: 0.9, body: 0.42 };

export interface HowItIs {
  readonly seconds: number;
  /** Metres a second. */
  readonly wind: number;
  /** Where the light is, if there is one behind it. */
  readonly lamp: Point | null;
  /** The hand, as something to stand on: a place on the finger, the way along it to the end, and the way off the back of it. */
  readonly finger: { readonly at: Point; readonly along: Point; readonly off: Point } | null;
  /** From how far off it is being looked at, metres. */
  readonly fromM: number;
  readonly still: boolean;
}

export class MothSheetView {
  readonly geometry = new THREE.BufferGeometry();
  private readonly at: Float32Array;
  private readonly facing: Float32Array;
  private readonly uvs: Float32Array;
  private readonly tones: Float32Array;
  /** The next corner. */
  private next = 0;
  /** The cloth as it is: x, up and z, a row at a time from the cord. */
  private readonly cloth = new Float32Array(CLOTH_CORNERS * 3);
  private readonly bends = new Float32Array(CLOTH_CORNERS * 3);

  constructor() {
    const corners = MOST_TRIANGLES * 3;
    [this.at, this.facing, this.tones, this.uvs] = [new Float32Array(corners * 3), new Float32Array(corners * 3), new Float32Array(corners * 3), new Float32Array(corners * 2)];
    const attribute = (array: Float32Array, size: number): THREE.BufferAttribute => new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', attribute(this.at, 3));
    this.geometry.setAttribute('normal', attribute(this.facing, 3));
    this.geometry.setAttribute('color', attribute(this.tones, 3));
    this.geometry.setAttribute('uv', attribute(this.uvs, 2));
    // Anything of it that is far from the cloth is a moth.
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, SHEET.z), 2.4);
  }

  dispose(): void {
    this.geometry.dispose();
  }

  draw(sheet: MothSheetState, how: HowItIs): void {
    this.next = 0;
    this.hang(sheet, how);
    this.drawCloth(sheet, how);
    for (const one of sheet.visitors) if (isAbout(one)) this.drawVisitor(one, how);
    for (const name of ['position', 'normal', 'color', 'uv']) {
      const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.next * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    this.geometry.setDrawRange(0, this.next);
  }

  /** Where every corner of the cloth is. */
  private hang({ hung }: MothSheetState, { seconds, wind, still }: HowItIs): void {
    const { cloth, bends } = this;
    // Along the line first, and then down.
    const [along, down] = [smoothstep(0, 0.68, hung), smoothstep(0.3, 1, hung)];
    const wide = lerp(FOLDED.wide, SHEET.halfM * 2, along);
    const gathered = along * (1 - along) * 4;
    const falling = down * (1 - down) * 4;
    const t = still ? 0 : seconds;
    const stirs = still ? 0 : clamp01(0.16 + wind / 6);
    for (let j = 0; j <= DOWN; j++) {
      const v = j / DOWN;
      for (let i = 0; i <= ACROSS; i++) {
        const u = i / ACROSS;
        const x = -SHEET.halfM + u * wide;
        const top = cordAt(x) + 0.012;
        const long = lerp(FOLDED.long, top - SHEET.hemM, down);
        const moves =
          v * (0.007 + 0.016 * stirs) * (Math.sin(x * 3.4 + t * 1.3) + 0.6 * Math.sin(x * 5.9 - t * 2.1 + v * 3)) +
          v * v * 0.05 * stirs * Math.sin(t * 0.8) +
          0.05 * gathered * Math.sin(u * TAU * 4) +
          0.07 * falling * v * Math.sin(v * 7 - hung * 16);
        // It was folded in four for thirty years, and it remembers.
        const crease = (i % 4 === 0 && i > 0 && i < ACROSS ? 0.006 : 0) + (j === DOWN / 2 ? 0.006 : 0);
        const k = (j * (ACROSS + 1) + i) * 3;
        cloth[k] = x;
        cloth[k + 1] = top - v * long;
        cloth[k + 2] = SHEET.z + moves * down + crease * along;
      }
    }
    const from = (i: number, j: number): Point => {
      const k = (clamp(j, 0, DOWN) * (ACROSS + 1) + clamp(i, 0, ACROSS)) * 3;
      return [cloth[k]!, cloth[k + 1]!, cloth[k + 2]!];
    };
    for (let j = 0; j <= DOWN; j++) {
      for (let i = 0; i <= ACROSS; i++) {
        const normal = unit(cross(sub(from(i + 1, j), from(i - 1, j)), sub(from(i, j - 1), from(i, j + 1))));
        bends.set(normal, (j * (ACROSS + 1) + i) * 3);
      }
    }
  }

  /** How far in front of its own line the cloth is there. */
  private clothAt(x: number, up: number): number {
    const { cloth } = this;
    const u = clamp((x + SHEET.halfM) / (SHEET.halfM * 2), 0, 1) * ACROSS;
    const top = cordAt(x) + 0.012;
    const v = clamp((top - up) / (top - SHEET.hemM), 0, 1) * DOWN;
    const [i, j] = [Math.min(ACROSS - 1, Math.floor(u)), Math.min(DOWN - 1, Math.floor(v))];
    const z = (a: number, b: number): number => cloth[(b * (ACROSS + 1) + a) * 3 + 2]!;
    return lerp(lerp(z(i, j), z(i + 1, j), u - i), lerp(z(i, j + 1), z(i + 1, j + 1), u - i), v - j);
  }

  private corner(at: Point, facing: Point, u: number, v: number, tone: number, brown = 0): void {
    const k = this.next;
    if (k >= MOST_TRIANGLES * 3) return;
    this.at.set(at, k * 3);
    this.facing.set(facing, k * 3);
    this.tones[k * 3] = tone;
    this.tones[k * 3 + 1] = tone * (1 - brown * 0.5);
    this.tones[k * 3 + 2] = tone * (1 - brown);
    this.uvs[k * 2] = u / SIZE;
    this.uvs[k * 2 + 1] = 1 - v / SIZE;
    this.next++;
  }

  private drawCloth({ hung }: MothSheetState, { lamp, fromM }: HowItIs): void {
    const { cloth, bends } = this;
    const { peg } = CELLS;
    const lit = lamp !== null;
    const thick = lerp(FOLDED.thick, HALF_THICK_M, smoothstep(0, 0.68, hung));
    const one = (i: number, j: number, side: 1 | -1, row: number): void => {
      const k = (j * (ACROSS + 1) + i) * 3;
      const [old, brown] = STAINED[k / 3]!;
      const n: Point = [bends[k]!, bends[k + 1]!, bends[k + 2]!];
      const at: Point = [cloth[k]!, cloth[k + 1]!, cloth[k + 2]! + side * thick];
      // Lit from behind, both sides of it are the side that the light is on.
      const facing = lit ? -1 : side;
      const [u, v] = wovenAt(i, j, row);
      this.corner(at, [n[0] * facing, n[1] * facing, n[2] * facing], u, v, old * underTheCord(j) * (side < 0 && !lit ? 0.92 : 1), brown);
    };
    for (const side of [1, -1] as const) {
      for (let j = 0; j < DOWN; j++) {
        for (let i = 0; i < ACROSS; i++) {
          const [a, b, c, d] = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const;
          for (const [p, q] of side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) one(p, q, side, j);
        }
      }
    }
    this.drawCreases(lit, thick, creaseFrom(fromM));
    // What holds it up, once it is there to be held.
    const reached = -SHEET.halfM + lerp(FOLDED.wide, SHEET.halfM * 2, smoothstep(0, 0.68, hung));
    for (const x of PEGS) {
      if (hung < 1 && x > reached - 0.1) continue;
      if (hung === 0) continue;
      const top = cordAt(x) + 0.03;
      for (const side of [1, -1] as const) {
        const z = SHEET.z + side * 0.013;
        const at = (dx: number, dy: number): Point => [x + dx * side, top + dy, z];
        const corners: readonly [Point, number, number][] = [[at(-0.008, 0), 0, 0], [at(-0.008, -0.075), 0, 1], [at(0.008, -0.075), 1, 1], [at(0.008, 0), 1, 0]];
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const [place, u, v] = corners[i]!;
          this.corner(place, [0, 0, side], peg.x + 0.5 + u * (peg.w - 1), peg.y + 0.5 + v * (peg.h - 1), lit && side > 0 ? 0.5 : 1);
        }
      }
    }
  }

  /**
   * Where it was folded, which is what there is to see of a sheet once it is
   * hung: down it three times and across it once, dark into the fold on one side
   * and a little bright out of it on the other.
   */
  private drawCreases(lit: boolean, thick: number, wide: number): void {
    const { cloth, bends } = this;
    const place = (i: number, j: number): Point => {
      const k = (j * (ACROSS + 1) + i) * 3;
      return [cloth[k]!, cloth[k + 1]!, cloth[k + 2]!];
    };
    const fold = (from: readonly [i: number, j: number], to: readonly [i: number, j: number], beside: readonly [i: number, j: number]): void => {
      for (const side of [1, -1] as const) {
        const end = ([i, j]: readonly [number, number]) => {
          const [old, brown] = STAINED[j * (ACROSS + 1) + i]!;
          const [here, k] = [place(i, j), (j * (ACROSS + 1) + i) * 3];
          const over = unit(sub(place(i + beside[0], j + beside[1]), here));
          const facing = lit ? -1 : side;
          return {
            at: (off: number): Point => add([here[0], here[1], here[2] + side * (thick + 0.0014)], over, off * wide),
            facing: [bends[k]! * facing, bends[k + 1]! * facing, bends[k + 2]! * facing] as Point,
            tone: old * underTheCord(j),
            brown,
            uv: wovenAt(i, j, from[1]),
          };
        };
        const [a, b] = [end(from), end(to)];
        for (const [near, far, nearTone, farTone] of [[-1.7, 0, 0.98, 0.5], [0, 1, 1.12, 1]] as const) {
          const corners = [[a, near, nearTone], [b, near, nearTone], [b, far, farTone], [a, far, farTone]] as const;
          // Seen from in front, down it goes one way round and across it the other. From behind they are the other way about.
          const round = (beside[0] > 0) === side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
          for (const c of round) {
            const [where, off, tone] = corners[c]!;
            this.corner(where.at(off), where.facing, where.uv[0], where.uv[1], where.tone * tone, where.brown);
          }
        }
      }
    };
    for (const i of [4, 8, 12]) for (let j = 0; j < DOWN; j++) fold([i, j], [i, j + 1], [1, 0]);
    for (let i = 0; i < ACROSS; i++) fold([i, DOWN / 2], [i + 1, DOWN / 2], [0, 1]);
  }

  /** The three ways that it has: where its head is, off to its right, and off its back. */
  private laid(one: Visitor, how: HowItIs): { at: Point; ahead: Point; right: Point; off: Point } {
    const { finger } = how;
    const cloth = this.clothAt(one.x, one.up);
    if (one.doing === 'on the hand' && finger) return { at: finger.at, ahead: finger.along, off: finger.off, right: cross(finger.along, finger.off) };
    const on = one.doing === 'sitting' || one.doing === 'walking' || one.doing === 'on the hand';
    if (on) {
      const ahead: Point = [Math.sin(one.turned), Math.cos(one.turned), 0];
      return { at: [one.x, one.up, cloth + SITS_M], ahead, off: [0, 0, 1], right: cross(ahead, [0, 0, 1]) };
    }
    const to = one.way[one.way.length - 1];
    const going = to ? unit([to.x - one.x, to.up - one.up, to.z - one.z]) : ([0, 1, 0] as Point);
    // All over the place, about where it is going.
    const t = one.flownS;
    const [a, b] = [one.own * 40, one.own * 17];
    // Straight on to it for the last hand's breadth.
    const loose = one.kind === 'beetle' ? 0.3 : Math.min(1, Math.abs(one.z) * 5);
    const wander: Point = [
      0.075 * loose * (Math.sin(t * 7.3 + a) + 0.5 * Math.sin(t * 13.1 + b)),
      0.085 * loose * (Math.sin(t * 8.9 + b) + 0.5 * Math.sin(t * 15.7 + a)),
      0.05 * loose * Math.sin(t * 6.1 + a + b),
    ];
    // Not through the cloth, on whichever side of it it is.
    const z = SHEET.z + one.z + wander[2];
    const over = Math.abs(one.x) < SHEET.halfM + 0.04 && one.up < SHEET.topM + 0.06;
    const clear = over ? (one.z >= 0 ? Math.max(z, cloth + SITS_M) : Math.min(z, cloth - 0.05)) : z;
    const ahead = unit([going[0] + wander[1] * 5, going[1] + wander[0] * 5, going[2] + 0.001]);
    // Its back is up, and as it comes in to land its back is to whoever is looking.
    const back: Point = [0, 1 - 0.7 * (1 - loose), 0.35 + 1.4 * (1 - loose)];
    const off = unit(add(back, ahead, -dot(back, ahead)));
    return { at: [one.x + wander[0], one.up + wander[1], clear], ahead, off, right: cross(ahead, off) };
  }

  private drawVisitor(one: Visitor, how: HowItIs): void {
    const { kind } = one;
    const { lamp, seconds, still } = how;
    const shape = SHAPES[kind];
    const cells = cellsOf(kind);
    const size = VISITORS[kind].acrossM * largerFrom(how.fromM);
    const { at, ahead, right, off } = this.laid(one, how);
    const flies = one.doing === 'flying' || one.doing === 'leaving';
    const place = (away: number, along: number, up: number): Point => add(add(add(at, right, away * size), ahead, along * size), off, up * size);
    const casts = lamp !== null && at[2] < SHEET.z - 0.04 && at[2] > lamp[2] + 0.08;
    // The way the light gets to it, whichever side of it that is.
    const lights = lamp ? unit(sub(lamp, at)) : null;

    /** Seen from its back, going round to the left. */
    const triangle = (a: Point, b: Point, c: Point, uv: readonly [Point, Point, Point], facing: Point, tone: number, both: boolean): void => {
      this.corner(a, facing, uv[0][0], uv[0][1], tone);
      this.corner(b, facing, uv[1][0], uv[1][1], tone);
      this.corner(c, facing, uv[2][0], uv[2][1], tone);
      if (both) {
        const under: Point = lights ?? [-facing[0], -facing[1], -facing[2]];
        this.corner(a, under, uv[0][0], uv[0][1], tone);
        this.corner(c, under, uv[2][0], uv[2][1], tone);
        this.corner(b, under, uv[1][0], uv[1][1], tone);
      }
      if (casts) this.drawShadow(lamp, a, b, c);
    };

    // --- Its wings, the back ones first and under the front ones.
    const beats = kind === 'beetle' ? 46 : kind === 'lacewing' ? 11 : 15 / (0.5 + size * 9);
    const flap = !flies ? 0 : still ? 0.3 : Math.sin(seconds * TAU * beats + one.own * 30) * (kind === 'beetle' ? 0.5 : 0.95) + 0.15;
    const showsWings = kind !== 'beetle' || flies;
    for (const [part, lift] of showsWings ? ([['hind', 0.012], ['fore', 0.022]] as const) : []) {
      const outline = shape[part];
      const cell = cells[part];
      const [far, front, rear] = [Math.max(...outline.map(([x]) => x)), Math.max(...outline.map(([, y]) => y)), Math.min(...outline.map(([, y]) => y))];
      const back = (1 - one.open) * shape.shuts * (part === 'hind' ? 0.8 : 1);
      const [cb, sb] = [Math.cos(back), Math.sin(back)];
      const [cf, sf] = [Math.cos(flap), Math.sin(flap)];
      for (const side of [1, -1]) {
        const corners = outline.map(([x, y]): Point => {
          const [away, along] = [x * cb + y * sb, y * cb - x * sb];
          return place(side * (JOINED[0] + away * cf), JOINED[1] + along, lift + away * (sf + (flies ? 0 : 0.05 * (1 - one.open))));
        });
        const uv = outline.map(([x, y]): Point => [cell.x + 0.5 + (x / far) * (cell.w - 1), cell.y + 0.5 + ((front - y) / (front - rear)) * (cell.h - 1), 0]);
        const facing = lights ?? unit(add(off, right, side * 0.35 - side * sf));
        for (let i = 1; i + 1 < corners.length; i++) {
          const [b, c] = side > 0 ? [i + 1, i] : [i, i + 1];
          triangle(corners[0]!, corners[b]!, corners[c]!, [uv[0]!, uv[b]!, uv[c]!], facing, lamp ? THROUGH.wing : 1, flies);
        }
      }
    }

    // --- And the rest of it, which is higher down the middle.
    const { body, feels } = shape;
    const { body: cell } = cells;
    const widest = Math.max(...body.map(([w]) => w));
    const [head, tail] = [body[0]![1], body[body.length - 1]![1]];
    const round = kind === 'beetle' ? 0.62 : 0.9;
    const uvOf = (away: number, along: number): Point => [cell.x + 0.5 + (0.5 + (away / widest) * 0.5) * (cell.w - 1), cell.y + 0.5 + ((head - along) / (head - tail)) * (cell.h - 1), 0];
    const dim = lamp ? THROUGH.body : 1;
    for (let i = 0; i + 1 < body.length; i++) {
      const [[w0, a0], [w1, a1]] = [body[i]!, body[i + 1]!];
      const ridge = (w: number): number => 0.02 + w * round;
      for (const side of [1, -1]) {
        const [m0, m1, e1, e0] = [place(0, a0, ridge(w0)), place(0, a1, ridge(w1)), place(side * w1, a1, 0.012), place(side * w0, a0, 0.012)];
        const [u0, u1, v1, v0] = [uvOf(0, a0), uvOf(0, a1), uvOf(side * w1, a1), uvOf(side * w0, a0)];
        const facing = lights ?? unit(add(off, right, side * 0.8));
        if (side > 0) {
          triangle(m0, m1, e1, [u0, u1, v1], facing, dim, flies);
          triangle(m0, e1, e0, [u0, v1, v0], facing, dim, flies);
        } else {
          triangle(m0, e1, m1, [u0, v1, u1], facing, dim, flies);
          triangle(m0, e0, e1, [u0, v0, v1], facing, dim, flies);
        }
      }
    }

    const { antler, plain } = CELLS;
    const thin = (a: Flat, b: Flat, wide: number, tone: number, on: Cell, up: number): void => {
      const way = unit([b[0] - a[0], b[1] - a[1], 0]);
      const [nx, ny] = [-way[1] * wide * 0.5, way[0] * wide * 0.5];
      const [p, q, r, s] = [place(a[0] + nx * 0.3, a[1] + ny * 0.3, up), place(a[0] - nx * 0.3, a[1] - ny * 0.3, up), place(b[0] - nx, b[1] - ny, up), place(b[0] + nx, b[1] + ny, up)];
      const [l, t, w, h] = [on.x + 0.5, on.y + 0.5, on.w - 1, on.h - 1];
      const facing = lights ?? off;
      triangle(p, q, r, [[l, t, 0], [l, t + h, 0], [l + w, t + h, 0]], facing, tone, false);
      triangle(p, r, s, [[l, t, 0], [l + w, t + h, 0], [l + w, t, 0]], facing, tone, false);
    };
    const [along, away, wide] = feels;
    // Never quite still, whatever the rest of it is doing.
    const twitch = still ? 0 : 0.012 * Math.sin(seconds * 3.1 + one.own * 20) * Math.sin(seconds * 0.9 + one.own * 9);
    const dark = lamp ? 0.05 : 0.1;
    for (const side of [1, -1]) thin([side * 0.01, head - 0.01], [side * (away + twitch), head + along + twitch], wide, kind === 'beetle' ? dim : dark, kind === 'beetle' ? antler : plain, 0.03);
    if (kind === 'beetle' && !flies) {
      // Six of them, three at a time.
      for (const [i, [from, to, out]] of ([[0.24, 0.42, 0.44], [0.1, 0.08, 0.5], [-0.02, -0.34, 0.46]] as const).entries()) {
        for (const side of [1, -1]) {
          const step = 0.07 * Math.sin(one.walkedM * 420 + ((i + (side > 0 ? 1 : 0)) % 2) * Math.PI);
          thin([side * 0.18, from], [side * out, to + step], 0.05, dark, plain, 0.014);
        }
      }
    }
  }

  /** What there is of the light's own side of it, thrown forward on to the cloth: as much as lands on that. */
  private drawShadow(lamp: Point, ...corners: [Point, Point, Point]): void {
    let shape: Point[] = corners.map((at) => {
      const k = (SHEET.z - lamp[2]) / Math.max(0.05, at[2] - lamp[2]);
      return [lamp[0] + (at[0] - lamp[0]) * k, lamp[1] + (at[1] - lamp[1]) * k, k];
    });
    const { halfM, hemM } = SHEET;
    const top = cordAt(halfM * 0.5);
    for (const inside of [(p: Point) => p[0] + halfM, (p: Point) => halfM - p[0], (p: Point) => p[1] - hemM, (p: Point) => top - p[1]]) {
      const kept: Point[] = [];
      shape.forEach((p, i) => {
        const q = shape[(i + 1) % shape.length]!;
        const [a, b] = [inside(p), inside(q)];
        if (a >= 0) kept.push(p);
        if (a >= 0 !== b >= 0) kept.push(add(p, sub(q, p), a / (a - b)));
      });
      shape = kept;
      if (shape.length < 3) return;
    }
    const area = (shape[1]![0] - shape[0]![0]) * (shape[2]![1] - shape[0]![1]) - (shape[2]![0] - shape[0]![0]) * (shape[1]![1] - shape[0]![1]);
    if (area < 0) shape.reverse();
    const { plain } = CELLS;
    const [u, v] = [plain.x + 2, plain.y + 2];
    // Dark and sharp from near the cloth, and hardly there from right by the light.
    const tone = lerp(0.16, 0.34, clamp01((corners[0][2] - SHEET.z) / (lamp[2] - SHEET.z)));
    const put = ([x, up]: Point): void => this.corner([x, up, this.clothAt(x, up) + SHADOW_M], [0, 0, -1], u, v, tone);
    for (let i = 1; i + 1 < shape.length; i++) {
      put(shape[0]!);
      put(shape[i]!);
      put(shape[i + 1]!);
    }
  }
}
