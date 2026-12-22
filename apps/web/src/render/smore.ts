/**
 * The finished s'more, and what is left of it.
 *
 * Five layers, each of them a square with its corners rounded off, and one set
 * of bites through all five. This is the object the whole evening is for, and
 * for as long as it has existed it was drawn inside out: every face of it was
 * wound against its own normal, so what anybody saw was the far side of it and
 * the undersides of the crackers, lit from the wrong way round. The holes in
 * the crackers were painted from the beginning and had never been seen.
 */

import * as THREE from 'three';
import { BITE_POSITIONS, Rng, sandwichLayers, type BiteState, type SandwichRecord } from '@somemore/sim';
import { fillCell, mix, paintSheet, sheetTexture, type Ink } from './sheet.js';
import type { Cell } from './tubes.js';

/** From the middle of it to the middle of a side, before anything squashes it. */
export const SMORE_HALF = 0.032;

/** Which of its eight sides a place on it is on. */
export function sideAt(x: number, z: number): number {
  const eighths = Math.round((Math.atan2(z, x) / (Math.PI * 2)) * BITE_POSITIONS);
  return (eighths + BITE_POSITIONS) % BITE_POSITIONS;
}

/** Something on the plane of a cracker, in metres. */
interface Spot {
  readonly x: number;
  readonly z: number;
}

/** A straight piece of an edge, going round with what is left on its left. */
interface Wall {
  readonly from: Spot;
  readonly to: Spot;
  /** How far round each end of it is, for whatever is painted along it. */
  readonly along: readonly [number, number];
  /** Whether it was bitten, or is how it was made. */
  readonly cut: boolean;
}

export interface SandwichLayerMesh {
  geometry: THREE.BufferGeometry;
  kind: 'graham' | 'chocolate' | 'cream';
  offsetX: number;
  offsetZ: number;
  y: number;
  thickness: number;
}

/* The edge of it ------------------------------------------------------------ */

const SEGMENTS = BITE_POSITIONS * 4;
/** What the way round it is called, so that a picture goes round four times. */
const ROUND = SMORE_HALF * 8;

/** How far out it goes: a graham cracker is square, and a round one is a cake. */
function squareRadius(angle: number, half: number, cornerRadius = 0.28): number {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const square = half / Math.max(c, s);
  const circle = half * Math.SQRT2 * 0.72;
  return square * (1 - cornerRadius) + circle * cornerRadius;
}

/** The walls between places, back to the first of them. */
function around(places: readonly Spot[], along: (i: number) => number, cut: boolean): Wall[] {
  return places.map((from, i) => ({ from, to: places[(i + 1) % places.length]!, along: [along(i), along(i + 1)], cut }));
}

function crust(half: number): Wall[] {
  const places = Array.from({ length: SEGMENTS }, (_, i) => {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    const r = squareRadius(angle, half);
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
  });
  return around(places, (i) => (i / SEGMENTS) * ROUND, false);
}

/** From one tooth to the next, and how far in each of them went. */
const TOOTH_WIDE = 0.0066;
const TOOTH_DEEP = 0.0017;
/** How much of each is left behind: a cracker snaps short, and the middle drags. */
const LEFT: Readonly<Record<SandwichLayerMesh['kind'], number>> = { graham: -0.0004, chocolate: 0, cream: 0.0012 };

/**
 * What has been bitten out of it, as round holes in the edge.
 *
 * A depth at each of the eight places, blended from one into the next, brought
 * the whole of that side in by the same amount: what was left was a narrower
 * s'more, and nothing about it said that anybody had eaten any.
 */
function holes(bite: BiteState | null, { x: atX, z: atZ }: Spot, left: number): Wall[][] {
  if (!bite) return [];
  return bite.depths.flatMap((depth, i): Wall[][] => {
    if (depth <= 0) return [];
    const angle = (i / BITE_POSITIONS) * Math.PI * 2;
    // Wider as it goes deeper, up to 82% of the way to the middle.
    const radius = SMORE_HALF * (0.05 + depth - 0.35 * depth * depth);
    const out = squareRadius(angle, SMORE_HALF) * (1 - depth * 0.82) + radius + left;
    const teeth = Math.max(8, Math.round((Math.PI * 2 * radius) / TOOTH_WIDE));
    const deep = TOOTH_DEEP * Math.min(1, depth * 3);
    const steps = teeth * 3;
    const places = Array.from({ length: steps }, (_, k) => {
      // Counted from the innermost point of it, where the two front teeth meet,
      // and the other way round from the crust, because it is a hole.
      const turn = Math.PI * (1 - (2 * k) / steps);
      const r = radius + deep * Math.abs(Math.sin((turn * teeth) / 2));
      return {
        x: Math.cos(angle) * out - atX - Math.cos(angle + turn) * r,
        z: Math.sin(angle) * out - atZ - Math.sin(angle + turn) * r,
      };
    });
    // A different part of what is in it, for each of them.
    return [around(places, (k) => i * 0.053 + Math.PI * 2 * radius * (1 - k / steps), true)];
  });
}

/** Whether these go round a place, rather than past it. */
function goesRound(line: readonly Wall[], { x, z }: Spot): boolean {
  let inside = false;
  for (const { from, to } of line) {
    if (from.z > z !== to.z > z && x < ((to.x - from.x) * (z - from.z)) / (to.z - from.z) + from.x) inside = !inside;
  }
  return inside;
}

/** Where along each of two walls they cross, if they do. */
function crossing(a: Wall, b: Wall): readonly [number, number] | null {
  const ax = a.to.x - a.from.x;
  const az = a.to.z - a.from.z;
  const bx = b.to.x - b.from.x;
  const bz = b.to.z - b.from.z;
  const dx = b.from.x - a.from.x;
  const dz = b.from.z - a.from.z;
  // Most of them are nowhere near each other.
  if (Math.abs(dx) > Math.abs(ax) + Math.abs(bx) || Math.abs(dz) > Math.abs(az) + Math.abs(bz)) return null;
  const turned = ax * bz - az * bx;
  if (turned === 0) return null;
  const onA = (dx * bz - dz * bx) / turned;
  const onB = (dx * az - dz * ax) / turned;
  return onA >= 0 && onA < 1 && onB >= 0 && onB < 1 ? [onA, onB] : null;
}

/**
 * What is left of a layer: the walls of it in order, back to where they began.
 *
 * Every wall is cut wherever another crosses it, both at the one place, so the
 * two sides of a corner cannot stop short of each other. Then what is not an
 * edge of anything any more is thrown away, and what remains is followed round.
 *
 * Two bites that meet cut a corner off, and a corner with nothing holding it is
 * not left hanging in the air: only the piece in their hand is.
 */
function whatIsLeft(whole: Wall[], eaten: readonly Wall[][], held: Spot): Wall[] {
  if (eaten.length === 0) return whole;
  const lines = [whole, ...eaten];
  const cuts = new Map<Wall, [number, Spot][]>(lines.flat().map((wall) => [wall, []]));
  lines.forEach((line, i) => {
    for (const other of lines.slice(i + 1)) {
      for (const a of line) {
        for (const b of other) {
          const at = crossing(a, b);
          if (!at) continue;
          const spot = { x: a.from.x + (a.to.x - a.from.x) * at[0], z: a.from.z + (a.to.z - a.from.z) * at[0] };
          cuts.get(a)!.push([at[0], spot]);
          cuts.get(b)!.push([at[1], spot]);
        }
      }
    }
  });

  const next = new Map<Spot, Wall>();
  lines.forEach((line, i) => {
    for (const wall of line) {
      const { from, to, along, cut } = wall;
      const ends: [number, Spot][] = [[0, from], ...cuts.get(wall)!.sort(([a], [b]) => a - b), [1, to]];
      for (let k = 0; k + 1 < ends.length; k++) {
        const [[t0, a], [t1, b]] = [ends[k]!, ends[k + 1]!];
        const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        if (i > 0 && !goesRound(whole, middle)) continue;
        if (eaten.some((hole, n) => n !== i - 1 && goesRound(hole, middle))) continue;
        next.set(a, { from: a, to: b, along: [along[0] + (along[1] - along[0]) * t0, along[0] + (along[1] - along[0]) * t1], cut });
      }
    }
  });
  while (next.size > 0) {
    const piece: Wall[] = [];
    for (let wall = next.values().next().value; wall; wall = next.get(wall.to)) {
      next.delete(wall.from);
      piece.push(wall);
    }
    if (goesRound(piece, held)) return piece;
  }
  return [];
}

/* The faces of it ----------------------------------------------------------- */

const SHEET_WIDE = 128;
const SHEET_DOWN = 96;
/** A texel to a millimetre, which is as near as anybody gets to it. */
const PER_METRE = 1000;
const CRACKER: Cell = { x: 0, y: 0, w: 64, h: 64 };
const SQUARES: Cell = { x: 64, y: 0, w: 64, h: 64 };
const BAKED_SIDE: Cell = { x: 0, y: 64, w: 128, h: 8 };
const MOULDED_SIDE: Cell = { x: 0, y: 72, w: 128, h: 8 };
const CRUMB: Cell = { x: 0, y: 80, w: 128, h: 8 };
const SNAPPED: Cell = { x: 0, y: 88, w: 128, h: 8 };

type Uv = readonly [u: number, v: number];

/** Where on its picture each part of a layer is: seen from above, and along its side. */
interface Look {
  readonly face: (spot: Spot) => Uv;
  readonly side: (along: number, up: number, cut: boolean, from: number) => Uv;
}

/** Cut from the painted sheet: `up` is 0 at the bottom of the layer and 1 at the top. */
function fromSheet(face: Cell, side: Cell, cut: Cell): Look {
  const uv = (x: number, y: number): Uv => [x / SHEET_WIDE, 1 - y / SHEET_DOWN];
  return {
    face: ({ x, z }) => uv(
      face.x + face.w / 2 + Math.max(-0.499, Math.min(0.499, (x * PER_METRE) / face.w)) * face.w,
      face.y + face.h / 2 + Math.max(-0.499, Math.min(0.499, (z * PER_METRE) / face.h)) * face.h,
    ),
    side: (along, up, bitten, from) => {
      const cell = bitten ? cut : side;
      const lap = Math.floor((from * PER_METRE) / cell.w) * cell.w;
      return uv(cell.x + Math.max(0.01, Math.min(cell.w - 0.01, along * PER_METRE - lap)), cell.y + cell.h * (0.99 - up * 0.98));
    },
  };
}

/** A picture of its own, once to a side and joined at the corners, and a different part of it on each. */
const SPREAD = 1 / (SMORE_HALF * 2);
const spread = (thickness: number): Look => ({
  face: ({ x, z }) => [0.5 + x * SPREAD, 0.5 + z * SPREAD],
  side: (along, up, _, from) => [along * SPREAD + 0.5, up * thickness * SPREAD + Math.floor(from * SPREAD + 0.5) * 0.31],
});

const LOOKS: Readonly<Record<SandwichLayerMesh['kind'], (thickness: number) => Look>> = {
  graham: () => fromSheet(CRACKER, BAKED_SIDE, CRUMB),
  chocolate: () => fromSheet(SQUARES, MOULDED_SIDE, SNAPPED),
  cream: spread,
};

/** The faces of one layer, the right way out. */
function solid(walls: readonly Wall[], thickness: number, { face, side }: Look): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  /** The same place on something that goes all over it, for what settles there. */
  const over: number[] = [];
  const all = spread(thickness);
  const corner = ({ x, z }: Spot, up: number, normal: readonly [number, number, number], uv: Uv, on: Uv): void => {
    positions.push(x, (up - 0.5) * thickness, z);
    normals.push(...normal);
    uvs.push(...uv);
    over.push(...on);
  };

  const line = walls.map(({ from }) => from);
  const flat = line.map(({ x, z }) => new THREE.Vector2(x, z));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, []) as [number, number, number][]) {
    for (const [up, order] of [[1, [a, c, b]], [0, [a, b, c]]] as const) {
      for (const i of order) corner(line[i]!, up, [0, up ? 1 : -1, 0], face(line[i]!), all.face(line[i]!));
    }
  }
  for (const { from, to, along: [here, there], cut } of walls) {
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const long = Math.hypot(dx, dz);
    if (long < 1e-7) continue;
    // What is left is on the left of the way round it, so out is the right.
    const out = [dz / long, 0, -dx / long] as const;
    const start = Math.min(here, there);
    for (const [spot, along, up] of [[from, here, 0], [to, there, 1], [to, there, 0], [from, here, 0], [from, here, 1], [to, there, 1]] as const) {
      corner(spot, up, out, side(along, up, cut, start + 1e-6), all.side(along, up, cut, start));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('over', new THREE.Float32BufferAttribute(over, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/** The five layers of it, from the bottom up, with what has been eaten gone. */
export function buildSandwichGeometry(sandwich: SandwichRecord, bite: BiteState | null): SandwichLayerMesh[] {
  let y = 0;
  return sandwichLayers(sandwich).map(({ kind, thickness, offsetX, offsetZ }) => {
    // Squashed, the middle comes out at the sides.
    const bulge = kind === 'cream' ? 1 + sandwich.appearance.edgeBulge * 0.09 : 1;
    const at = { x: offsetX, z: offsetZ };
    const walls = whatIsLeft(crust(SMORE_HALF * bulge), holes(bite, at, LEFT[kind]), { x: -offsetX, z: -offsetZ });
    const layer = { geometry: solid(walls, thickness, LOOKS[kind](thickness)), kind, offsetX, offsetZ, y: y + thickness / 2, thickness };
    y += thickness;
    return layer;
  });
}

/**
 * A skin over the whole stack, a little proud of it, for what settles on it.
 *
 * Made of the same faces, so it has every bite in it that the s'more has.
 */
export function sandwichShell(layers: readonly SandwichLayerMesh[], proud: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (const layer of layers) {
    const position = layer.geometry.getAttribute('position');
    const normal = layer.geometry.getAttribute('normal');
    const over = layer.geometry.getAttribute('over');
    for (let i = 0; i < position.count; i++) {
      const nx = normal.getX(i);
      const ny = normal.getY(i);
      const nz = normal.getZ(i);
      positions.push(
        position.getX(i) + layer.offsetX + nx * proud,
        position.getY(i) + layer.y + ny * proud,
        position.getZ(i) + layer.offsetZ + nz * proud,
      );
      normals.push(nx, ny, nz);
      uvs.push(over.getX(i), over.getY(i));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/* What is painted on it ----------------------------------------------------- */

const TOASTED: Ink = [174, 108, 54];
const DARK: Ink = [112, 62, 30];
const HOLE: Ink = [74, 40, 22];
const INSIDE: Ink = [222, 172, 104];
const COCOA: Ink = [70, 40, 26];
const COCOA_EDGE: Ink = [98, 62, 42];
const COCOA_GROOVE: Ink = [44, 24, 16];

export function paintSmore(): Uint8Array {
  return paintSheet(SHEET_WIDE, (put) => {
    const rng = new Rng('smore sheet');
    const mottle = (by: number) => (): number => 1 - by / 2 + rng.next() * by;

    // The same cracker that went in: a line to snap it down, and the holes it
    // is docked with so that it bakes flat. Darker, because it has been in.
    fillCell(put, CRACKER, (x, y) => {
      const rim = Math.min(x, y, 63 - x, 63 - y);
      if (rim < 1) return DARK;
      if (x === 31 || x === 32) return y % 5 === 0 ? TOASTED : DARK;
      const hole = (x % 32 === 8 || x % 32 === 9 || x % 32 === 22 || x % 32 === 23) && (y % 13 === 6 || y % 13 === 7);
      if (hole) return HOLE;
      // Browner toward its edges, where it caught.
      const caught = Math.max(0, 1 - rim / 9) * 0.55;
      return mix(TOASTED, DARK, Math.min(1, caught + (rng.chance(0.2) ? rng.range(0.15, 0.5) : 0)));
    }, mottle(0.14));
    fillCell(put, BAKED_SIDE, (_, y) => (y === 0 || y === 7 ? DARK : mix(TOASTED, DARK, rng.range(0.25, 0.6))), mottle(0.18));
    // Broken open: paler, and full of holes.
    fillCell(put, CRUMB, (_, y) => {
      if (y === 0 || y === 7) return TOASTED;
      return rng.chance(0.22) ? mix(INSIDE, DARK, rng.range(0.35, 0.8)) : INSIDE;
    }, mottle(0.2));

    // Sixteen squares, with a light edge up two sides of each.
    fillCell(put, SQUARES, (x, y) => {
      const [u, v] = [x % 16, y % 16];
      return u === 0 || v === 0 ? COCOA_GROOVE : u === 1 || v === 1 ? COCOA_EDGE : COCOA;
    }, mottle(0.08));
    fillCell(put, MOULDED_SIDE, (x, y) => (x % 16 === 0 ? COCOA_GROOVE : y === 0 ? COCOA_EDGE : COCOA), mottle(0.1));
    fillCell(put, SNAPPED, () => (rng.chance(0.25) ? COCOA_EDGE : mix(COCOA, COCOA_EDGE, 0.35)), mottle(0.24));
  }, SHEET_DOWN);
}

let painted: THREE.DataTexture | null = null;

/** Every s'more's crackers and chocolate. */
export function smoreTexture(): THREE.DataTexture {
  painted ??= sheetTexture(paintSmore(), SHEET_WIDE, SHEET_DOWN);
  return painted;
}
