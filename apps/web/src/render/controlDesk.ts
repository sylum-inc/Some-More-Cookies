/**
 * What the SM-01 is worked from: a readout, a lamp, a key for each of the three
 * programmes, and the button that says go.
 *
 * All of it is above the door, because all of it is used with the door shut.
 * The programmes and the confirm were on the front of the cabinet behind it, so
 * a machine that said "pick a program, then confirm it" had nothing on it to
 * press, and somebody without a keyboard had to find a place on a blank door.
 *
 * The desk leans back. Somebody standing over it looks straight at it, and what
 * the light above it lands on is the thing they are looking for.
 *
 * Two frames are used here. The cabinet's is the one everything else on the
 * machine is written in. The desk's own is measured from the middle of its
 * face: x to the right, y up the slope, z out of it towards whoever is there.
 */

import * as THREE from 'three';
import { Rng, type MachineProgram } from '@somemore/sim';
import type { PlacedPart } from './geometry.js';
import { fillCell, mix, paintSheet, sheetTexture, type Ink } from './sheet.js';
import { Solid, type Cell, type Point } from './tubes.js';

/** The face of the cabinet the desk is bolted to. Half of `BODY.depth`. */
const FRONT = 0.31;

/** Where it is on the cabinet, and how far its bottom edge stands out. */
export const DESK = { x: 0.195, width: 0.45, top: 0.958, bottom: 0.818, out: 0.055 } as const;

/** How far back it leans. */
export const DESK_LEAN = Math.atan2(DESK.out, DESK.top - DESK.bottom);
/** From its bottom edge to its top one, up the slope. */
export const DESK_SLOPE = Math.hypot(DESK.out, DESK.top - DESK.bottom);
/** The middle of its face, on the cabinet. */
export const DESK_AT = [DESK.x, (DESK.top + DESK.bottom) / 2, FRONT + DESK.out / 2] as const;

export const READOUT = { x: -0.035, y: 0.033, width: 0.338, height: 0.0675 } as const;
export const LAMP = { x: 0.175, y: 0.037, radius: 0.019 } as const;
export const KEY = { y: -0.037, width: 0.08, height: 0.05, out: 0.017, travel: 0.009 } as const;
export const CONFIRM = { x: 0.172, y: -0.036, radius: 0.03, out: 0.018, travel: 0.009 } as const;

/** In the order they are on the desk, which is the order of the keys 1, 2, 3. */
export const PROGRAM_KEYS: readonly { readonly program: MachineProgram; readonly x: number }[] = [
  { program: 'soft-set', x: -0.155 },
  { program: 'standard', x: -0.063 },
  { program: 'deep-freeze', x: 0.029 },
];

/**
 * How much of the desk answers for each of them.
 *
 * More than can be seen, because a key is two centimetres of screen to a mouse
 * and half a fingertip to a finger. They meet and do not overlap.
 */
export const KEY_TARGET = { width: 0.092, height: 0.082 } as const;
export const CONFIRM_TARGET = { width: 0.13, height: 0.082 } as const;

/** Somewhere on the desk, on the cabinet. */
export function onCabinet(x: number, y: number, z = 0): [number, number, number] {
  const [cos, sin] = [Math.cos(DESK_LEAN), Math.sin(DESK_LEAN)];
  return [DESK_AT[0] + x, DESK_AT[1] + y * cos + z * sin, DESK_AT[2] - y * sin + z * cos];
}

/**
 * A block with its front leaning back to nothing at the top.
 *
 * `BoxGeometry` keeps each of its faces apart, so the leaning one can be told
 * which way it looks without anything next to it hearing about it.
 */
export function createWedgeGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const slope = Math.hypot(height, depth);
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0 && position.getZ(i) > 0) position.setZ(i, -depth / 2);
    if (normal.getZ(i) > 0.5) normal.setXYZ(i, 0, depth / slope, height / slope);
  }
  return geometry;
}

/** The desk itself, which is part of the cabinet and painted with it. */
export function deskBody(): PlacedPart {
  return {
    geometry: createWedgeGeometry(DESK.width, DESK.top - DESK.bottom, DESK.out),
    position: [DESK.x, DESK_AT[1], FRONT + DESK.out / 2],
  };
}

/** What is bright metal on it: a frame round the readout, a collar for each round thing. */
export function deskTrim(): PlacedPart[] {
  const parts: PlacedPart[] = [];
  const lean = [-DESK_LEAN, 0, 0] as const;
  const bar = 0.007;
  const { x, y, width, height } = READOUT;
  for (const side of [-1, 1]) {
    parts.push({
      geometry: new THREE.BoxGeometry(width + bar * 2, bar, 0.012),
      position: onCabinet(x, y + side * (height / 2 + bar / 2), 0.004),
      rotation: lean,
    });
    parts.push({
      geometry: new THREE.BoxGeometry(bar, height, 0.012),
      position: onCabinet(x + side * (width / 2 + bar / 2), y, 0.004),
      rotation: lean,
    });
  }
  for (const [at, radius] of [[LAMP, LAMP.radius + 0.007], [CONFIRM, CONFIRM.radius + 0.007]] as const) {
    parts.push({
      geometry: new THREE.CylinderGeometry(radius * 0.94, radius, 0.012, 12),
      position: onCabinet(at.x, at.y, 0.004),
      rotation: [Math.PI / 2 - DESK_LEAN, 0, 0],
    });
  }
  return parts;
}

/* -------------------------------------------------------------------------- */
/* What is pressed                                                            */
/* -------------------------------------------------------------------------- */

export const KEY_SHEET = 64;
const FACES: readonly Cell[] = [0, 1, 2].map((i) => ({ x: 0, y: i * 18, w: 28, h: 18 }));
const GO: Cell = { x: 30, y: 0, w: 28, h: 28 };
const SIDE: Cell = { x: 30, y: 30, w: 28, h: 8 };
const GLASS: Cell = { x: 30, y: 40, w: 8, h: 8 };

/**
 * A key cap: narrower at the top than where it goes into the desk, so that each
 * of its sides catches the light differently. It stands on z = 0.
 */
export function createKeyGeometry(which: 0 | 1 | 2): THREE.BufferGeometry {
  const solid = new Solid(KEY_SHEET);
  const cell = FACES[which]!;
  const [w, h, z] = [KEY.width / 2, KEY.height / 2, KEY.out];
  const [tw, th] = [w - 0.007, h - 0.007];
  const top: readonly Point[] = [[-tw, th, z], [tw, th, z], [tw, -th, z], [-tw, -th, z]];
  const foot: readonly Point[] = [[-w, h, 0], [w, h, 0], [w, -h, 0], [-w, -h, 0]];
  const middle: Point = [0, 0, z / 2];
  const uv = (c: Cell, u: number, v: number): Point => solid.uv(c.x + 0.5 + u * (c.w - 1), c.y + 0.5 + v * (c.h - 1));
  const [a, b, c, d] = top as [Point, Point, Point, Point];
  solid.triangle(a, b, c, uv(cell, 0, 0), uv(cell, 1, 0), uv(cell, 1, 1), middle);
  solid.triangle(a, c, d, uv(cell, 0, 0), uv(cell, 1, 1), uv(cell, 0, 1), middle);
  for (let i = 0; i < 4; i++) {
    const [t0, t1, f1, f0] = [top[i]!, top[(i + 1) % 4]!, foot[(i + 1) % 4]!, foot[i]!];
    solid.triangle(t0, t1, f1, uv(SIDE, 0, 0), uv(SIDE, 1, 0), uv(SIDE, 1, 1), middle);
    solid.triangle(t0, f1, f0, uv(SIDE, 0, 0), uv(SIDE, 1, 1), uv(SIDE, 0, 1), middle);
  }
  return solid.finish();
}

/** Something made on a lathe, turned to stand out of the desk. */
function standingOut(profile: readonly (readonly [number, number])[], cell: Cell, flat: boolean): THREE.BufferGeometry {
  const solid = new Solid(KEY_SHEET);
  solid.turned({ at: [0, 0, 0], sides: 12, cell, flat, profile });
  const geometry = solid.finish();
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

export function createConfirmGeometry(): THREE.BufferGeometry {
  const { radius, out } = CONFIRM;
  return standingOut([[radius, 0], [radius, out * 0.7], [radius * 0.84, out], [0, out]], GO, true);
}

/** The lamp's glass, a shallow dome. */
export function createLensGeometry(): THREE.BufferGeometry {
  const r = LAMP.radius;
  return standingOut([[r, 0], [r, 0.008], [r * 0.72, 0.015], [r * 0.3, 0.019], [0, 0.0195]], GLASS, true);
}

const IVORY: Ink = [222, 212, 188];
const WORN: Ink = [238, 231, 212];
const GRUBBY: Ink = [176, 163, 136];
const LEGEND: Ink = [34, 32, 30];

function paint(): Uint8Array {
  const rng = new Rng('what everybody presses');
  const mottle = (): number => rng.range(0.95, 1.04);
  return paintSheet(KEY_SHEET, (put) => {
    /** Pale where fingers land, dirty where they do not. */
    const cap = (cell: Cell, x: number, y: number): Ink => {
      const [u, v] = [(x + 0.5) / cell.w - 0.5, (y + 0.5) / cell.h - 0.5];
      return mix(mix(WORN, IVORY, Math.min(1, Math.hypot(u, v) * 2.6)), GRUBBY, Math.max(0, Math.hypot(u, v) * 2.4 - 0.85));
    };
    FACES.forEach((cell, marks) => {
      fillCell(put, cell, (x, y) => cap(cell, x, y), mottle);
      // One, two or three strokes: how hard it is going to freeze it, and
      // which of the keys on a keyboard does the same.
      for (let i = 0; i <= marks; i++) {
        const from = Math.round(cell.w / 2 - 2 + (i - marks / 2) * 8);
        for (let y = 4; y < cell.h - 4; y++) for (let x = 0; x < 4; x++) put(cell.x + from + x, cell.y + y, LEGEND, mottle());
      }
    });
    fillCell(
      put,
      GO,
      (x, y) => {
        const out = Math.hypot(x + 0.5 - GO.w / 2, y + 0.5 - GO.h / 2);
        return out > 5.2 && out < 8.6 ? LEGEND : cap(GO, x, y);
      },
      mottle,
    );
    fillCell(put, SIDE, (_, y) => mix(IVORY, GRUBBY, 0.35 + (y / SIDE.h) * 0.65), mottle);
    // Brightest over the bulb, and thick at the rim. The colour is the lamp's.
    fillCell(put, GLASS, (x, y) => {
      const out = Math.hypot(x + 0.5 - GLASS.w / 2, y + 0.5 - GLASS.h / 2);
      const through = (x === 2 && y === 2) || out < 1.6 ? 255 : out < 3 ? 212 : 146;
      return [through, through, through];
    });
  });
}

let keys: THREE.DataTexture | null = null;

export function keyTexture(): THREE.DataTexture {
  keys ??= sheetTexture(paint(), KEY_SHEET);
  return keys;
}
