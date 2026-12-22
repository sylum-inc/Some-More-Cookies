/**
 * The inside of the SM-01.
 *
 * What the door opens on is what the evening has been for, and it was a grey
 * box. It is a freezer: a pressed steel liner with the cold plate's pipe run
 * back and forth across the back of it, rails up the sides, and a punched tray
 * with a ring in the middle the size of a s'more, which is also how somebody
 * knows where to put one.
 *
 * In the machine's own frame, open at the front.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { fillCell, mix, paintSheet, sheetTexture, type Ink } from './sheet.js';
import type { Cell } from './tubes.js';

/** How far the liner goes, inside the hole in the front of the cabinet. */
export const LINER = { x: 0.2575, bottom: 0.3525, top: 0.7675, back: -0.06, front: 0.28 } as const;
/** Its tray: how far each way, and how high the top of it is. */
export const TRAY = { x: 0.23, top: 0.371, back: -0.02, front: 0.28, lip: 0.007 } as const;
/** Where the middle of the ring is, and so where a s'more goes. */
export const ON_THE_TRAY = [0, TRAY.top + 0.001, 0.14] as const;

export const CHAMBER_SHEET = 256;
/** Four millimetres to a texel. */
const BACK: Cell = { x: 0, y: 0, w: 128, h: 104 };
const SIDE: Cell = { x: 128, y: 0, w: 84, h: 104 };
const PAN: Cell = { x: 0, y: 104, w: 116, h: 76 };
const LIP: Cell = { x: 0, y: 184, w: 116, h: 4 };
const DARK: Cell = { x: 128, y: 108, w: 8, h: 8 };

type Corner = readonly [number, number, number];

/** Flat pieces, each cut from a cell of the sheet with its top left corner first. */
function sheets(pieces: readonly { readonly corners: readonly [Corner, Corner, Corner, Corner]; readonly cell: Cell; readonly flip?: boolean }[], size = CHAMBER_SHEET): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const { corners, cell, flip = false } of pieces) {
    // Top left, top right, bottom right, bottom left, as seen by whoever is looking.
    const [tl, tr, , bl] = corners;
    a.set(tr[0] - tl[0], tr[1] - tl[1], tr[2] - tl[2]);
    b.set(bl[0] - tl[0], bl[1] - tl[1], bl[2] - tl[2]);
    n.crossVectors(b, a).normalize();
    const first = position.length / 3;
    const [left, right] = flip ? [cell.x + cell.w, cell.x] : [cell.x, cell.x + cell.w];
    const [top, bottom] = [1 - cell.y / size, 1 - (cell.y + cell.h) / size];
    corners.forEach((corner, i) => {
      position.push(...corner);
      normal.push(n.x, n.y, n.z);
      uv.push((i === 0 || i === 3 ? left : right) / size, i < 2 ? top : bottom);
    });
    index.push(first, first + 3, first + 2, first, first + 2, first + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The back and the two sides, `inset` metres inside the steel. */
function walls(inset: number): readonly { corners: [Corner, Corner, Corner, Corner]; cell: Cell; flip?: boolean }[] {
  const { x, bottom, top, back, front } = LINER;
  const [w, z] = [x - inset, back + inset];
  return [
    { corners: [[-w, top, z], [w, top, z], [w, bottom, z], [-w, bottom, z]], cell: BACK },
    // Its far edge is at the left of the cell, so one of the two is turned over.
    { corners: [[w, top, z], [w, top, front], [w, bottom, front], [w, bottom, z]], cell: SIDE },
    { corners: [[-w, top, front], [-w, top, z], [-w, bottom, z], [-w, bottom, front]], cell: SIDE, flip: true },
  ];
}

/** The liner. */
export function createLinerGeometry(): THREE.BufferGeometry {
  const { x, bottom, top, back, front } = LINER;
  return sheets([
    ...walls(0),
    { corners: [[-x, top, front], [x, top, front], [x, top, back], [-x, top, back]], cell: DARK },
    { corners: [[-x, bottom, back], [x, bottom, back], [x, bottom, front], [-x, bottom, front]], cell: DARK },
  ]);
}

/** What grows on it: the walls and the tray, a little further in, each a whole sheet of rime. */
export function createRimeGeometry(): THREE.BufferGeometry {
  const whole: Cell = { x: 0, y: 0, w: 1, h: 1 };
  const { x, top, back, front, lip } = TRAY;
  const [w, y, z0, z1] = [x - lip, top + 0.002, back + lip, front - lip];
  const pan: [Corner, Corner, Corner, Corner] = [[-w, y, z0], [w, y, z0], [w, y, z1], [-w, y, z1]];
  return sheets([...walls(0.003), { corners: pan, cell: whole }].map((piece) => ({ ...piece, cell: whole })), 1);
}
export const RIME_SHEET = { across: 128, down: 104 } as const;

/** The tray: a pan with a rolled edge. */
export function createTrayGeometry(): THREE.BufferGeometry {
  const { x, top, back, front, lip } = TRAY;
  const [w, z0, z1, up, under] = [x - lip, back + lip, front - lip, top + lip, top - 0.012];
  return sheets([
    { corners: [[-w, top, z0], [w, top, z0], [w, top, z1], [-w, top, z1]], cell: PAN },
    // The top of the edge, all the way round, and the front of it.
    { corners: [[-x, up, back], [x, up, back], [x, up, z0], [-x, up, z0]], cell: LIP },
    { corners: [[-x, up, z1], [x, up, z1], [x, up, front], [-x, up, front]], cell: LIP },
    { corners: [[-x, up, z0], [-w, up, z0], [-w, up, z1], [-x, up, z1]], cell: LIP },
    { corners: [[w, up, z0], [x, up, z0], [x, up, z1], [w, up, z1]], cell: LIP },
    { corners: [[-x, up, front], [x, up, front], [x, under, front], [-x, under, front]], cell: LIP },
    // And the inside of it, on the three sides that face somebody.
    { corners: [[-w, up, z0], [w, up, z0], [w, top, z0], [-w, top, z0]], cell: LIP },
    { corners: [[-w, up, z1], [-w, up, z0], [-w, top, z0], [-w, top, z1]], cell: LIP },
    { corners: [[w, up, z0], [w, up, z1], [w, top, z1], [w, top, z0]], cell: LIP },
  ]);
}

const STEEL: Ink = [112, 128, 136];
const STEEL_LIT: Ink = [156, 174, 182];
const STEEL_DARK: Ink = [52, 62, 70];
const SHADE: Ink = [20, 26, 32];
const PIPE: Ink = [128, 116, 98];
const PIPE_LIT: Ink = [186, 172, 146];
const PIPE_DARK: Ink = [58, 50, 44];

/** Round one, from its top: what each row of a pipe is painted with. */
const PIPE_ROWS: readonly Ink[] = [PIPE, PIPE_LIT, PIPE_LIT, PIPE, PIPE_DARK, SHADE];

export function paintChamber(): Uint8Array {
  const rng = new Rng('chamber');
  const mottle = (): number => 0.95 + rng.next() * 0.09;
  return paintSheet(CHAMBER_SHEET, (put) => {
    /** Steel, pressed into shallow ribs, and darker the further into a corner it is. */
    const steel = (cell: Cell, corner: (x: number, y: number) => number): void =>
      fillCell(put, cell, (x, y) => {
        const rib = y % 13;
        const ink = rib === 0 ? STEEL_LIT : rib === 12 ? STEEL_DARK : rib < 3 ? mix(STEEL, STEEL_LIT, 0.3) : STEEL;
        return mix(ink, SHADE, corner(x, y));
      }, mottle);
    const inTo = (far: number, reach: number): number => Math.max(0, 1 - far / reach) ** 2 * 0.72;
    steel(BACK, (x, y) => Math.max(inTo(Math.min(x, BACK.w - 1 - x), 26), inTo(y, 22), inTo(BACK.h - 1 - y, 16)));
    // The left of this one is the back of the chamber.
    steel(SIDE, (x, y) => Math.max(inTo(x, 30), inTo(y, 22), inTo(SIDE.h - 1 - y, 16)));

    // The pipe goes back and forth across the back, and comes out through it.
    const runs = [16, 30, 44, 58, 72];
    const [left, right] = [16, BACK.w - 17];
    runs.forEach((y, i) => {
      for (let x = left; x <= right; x++) PIPE_ROWS.forEach((ink, row) => put(BACK.x + x, BACK.y + y + row, ink, mottle()));
      const below = runs[i + 1];
      if (below === undefined) return;
      // Round to the next one, on alternate sides.
      const [end, out] = i % 2 === 0 ? [right, 1] : [left, -1];
      const middle = (y + below) / 2 + 2;
      const radius = (below - y) / 2;
      for (let row = -radius - 3; row <= radius + 3; row++) {
        for (let column = 0; column <= radius + 3; column++) {
          const far = Math.hypot(row, column) - radius;
          if (Math.abs(far) > 2.4) continue;
          // Lit from above, like the straight of it.
          const face = far * (row < 0 ? -1 : 1);
          put(BACK.x + end + out * column, BACK.y + Math.round(middle + row), face > 1.2 ? PIPE : face > -0.4 ? PIPE_LIT : PIPE_DARK, mottle());
        }
      }
    });
    // Where it goes in and comes out again, through a collar.
    for (const [x, y] of [[left - 6, runs[0]!], [right - 1, runs[runs.length - 1]!]] as const) {
      for (let row = -3; row < 9; row++) {
        for (let column = 0; column < 8; column++) {
          const rim = row === -3 || column === 0 ? STEEL_LIT : row === 8 || column === 7 ? SHADE : STEEL_DARK;
          put(BACK.x + x + column, BACK.y + y + row, rim, mottle());
        }
      }
    }
    // A saddle over the pipe here and there.
    for (const x of [38, 88]) {
      for (const y of runs) {
        for (let row = -1; row < 7; row++) for (let column = 0; column < 5; column++) put(BACK.x + x + column, BACK.y + y + row, row === -1 || column === 0 ? STEEL_LIT : row === 6 || column === 4 ? SHADE : STEEL_DARK, mottle());
      }
    }
    // Up each side, the rails a tray slides in on, and one for a tray they never made.
    for (const y of [52, 90]) {
      for (let x = 6; x < SIDE.w; x++) {
        [STEEL_LIT, STEEL_LIT, STEEL, SHADE].forEach((ink, row) => put(SIDE.x + x, SIDE.y + y + row, mix(ink, SHADE, inTo(x, 30)), mottle()));
      }
    }

    // The tray: holes in it in rows, but not under where the s'more goes.
    const [cx, cy] = [PAN.w / 2 - 0.5, PAN.h * 0.533 - 0.5];
    fillCell(put, PAN, (x, y) => {
      const far = Math.hypot(x - cx, y - cy);
      if (Math.abs(far - 12) < 0.9) return SHADE;
      if (Math.abs(far - 13.4) < 0.8) return STEEL_LIT;
      const edge = Math.min(x, y, PAN.w - 1 - x, PAN.h - 1 - y);
      if (far > 16 && edge > 4) {
        const row = Math.floor((y - 5) / 7);
        const [hx, hy] = [(x - 5 - (row % 2) * 4) % 8, (y - 5) % 7];
        if (hx >= 0 && hx < 3 && hy < 3) return hx === 1 || hy === 1 ? SHADE : STEEL_DARK;
        if (hx >= 0 && hx < 3 && hy === 3) return STEEL_LIT;
      }
      return mix(mix(STEEL, STEEL_LIT, 0.42), SHADE, inTo(edge, 9) * 0.8);
    }, mottle);
    fillCell(put, LIP, (_, y) => (y === 0 ? STEEL_LIT : y === LIP.h - 1 ? STEEL_DARK : mix(STEEL, STEEL_LIT, 0.6)), mottle);
    fillCell(put, DARK, () => mix(STEEL_DARK, SHADE, 0.6), mottle);
  });
}

let chamberSheet: THREE.DataTexture | null = null;
export function chamberTexture(): THREE.DataTexture {
  if (chamberSheet) return chamberSheet;
  chamberSheet = sheetTexture(paintChamber(), CHAMBER_SHEET);
  // The holes in the tray are smaller than a dot of the picture from where the
  // machine is worked, and came and went. Every cell starts and ends on a
  // multiple of four, so none of them runs into the next until it is far off.
  chamberSheet.generateMipmaps = true;
  chamberSheet.minFilter = THREE.NearestMipmapNearestFilter;
  return chamberSheet;
}

let puff: THREE.DataTexture | null = null;
/**
 * A breath of cold air: a round one with a ragged edge, in four steps.
 *
 * What came out when the door opened was forty little squares, which is
 * confetti. These are big enough to run together.
 */
export function puffTexture(): THREE.DataTexture {
  if (puff) return puff;
  const size = 16;
  const rng = new Rng('puff');
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const far = Math.hypot(x - 7.5, y - 7.5) / 8;
      const thick = Math.max(0, 1 - far * far - rng.next() * 0.28);
      data[(y * size + x) * 4 + 3] = Math.round((Math.ceil(thick * 4) / 4) * 255);
    }
  }
  puff = sheetTexture(data, size);
  return puff;
}
