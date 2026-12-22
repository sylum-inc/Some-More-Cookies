/**
 * Frost, as it grows: in ferns, from the edges in.
 *
 * It was a sheet of white specks that was turned up, which on dark glass is a
 * starry night. Frost starts where the cold gets in, at a corner or along a
 * seam, and sends out a spine with a barb on each side of it, and the barbs
 * have barbs.
 *
 * So what is painted is not frost but when each place gets some. That goes in
 * the alpha, 1 for the first of it, and whoever draws it moves `alphaTest`
 * down as it gets colder: see `rimeAt`. The edge of it is always a hard one,
 * and nothing has to be drawn over anything else to blend.
 */

import type * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { DOOR, WINDOW } from './machineShell.js';
import { mix, sheetTexture, type Ink } from './sheet.js';

const DEEP: Ink = [128, 170, 200];
const RIME: Ink = [190, 218, 234];
const CRYSTAL: Ink = [236, 246, 252];

/** How far a barb stands off what it grows from. */
const BARB = Math.PI / 3;

/** One surface with an edge all round, counted from the sheet's top left. */
export interface Pane {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** When its first frost comes, 1 with the very first. */
  readonly first?: number;
}

/** A sheet of it, a pane at a time. One that is laid over another has that place to itself. */
export function paintRime(
  across: number,
  down: number,
  seed: string,
  panes: readonly Pane[] = [{ x: 0, y: 0, w: across, h: down }],
): Uint8Array {
  const data = new Uint8Array(across * down * 4);
  panes.forEach((pane, i) => freeze(data, across, down, pane, new Rng(`${seed}-rime-${i}`)));
  return data;
}

function freeze(data: Uint8Array, wide: number, high: number, pane: Pane, rng: Rng): void {
  const { w: across, h: down, first: earliest = 1 } = pane;
  const when = new Float32Array(across * down);
  const lit = new Float32Array(across * down);
  const small = Math.min(across, down);
  // On a small pane barbs on the barbs only fill it in.
  const finest = small < 48 ? 1 : 2;
  const grown = (x: number, y: number, first: number, bright: number): void => {
    const [column, row] = [Math.round(x), Math.round(y)];
    if (column < 0 || row < 0 || column >= across || row >= down) return;
    const at = row * across + column;
    if (first > when[at]!) {
      when[at] = first;
      lit[at] = bright;
    }
  };

  /** One spine, `from` when it starts until nothing is left of `span`. */
  const frond = (x: number, y: number, way: number, long: number, from: number, to: number, order: number): void => {
    let side = rng.chance(0.5) ? 1 : -1;
    let heading = way;
    let next = 2 + rng.int(0, 2);
    for (let step = 0; step < long; step++) {
      const along = step / long;
      const first = from + (to - from) * along;
      grown(x, y, first, order === 0 ? 1 : 0.55);
      x += Math.cos(heading);
      y += Math.sin(heading);
      heading += rng.range(-0.07, 0.07);
      if (order < finest && step === next) {
        const reach = (long - step) * rng.range(0.36, 0.62);
        if (reach > 2) frond(x, y, heading + side * BARB, reach, first, to, order + 1);
        side = -side;
        next += order === 0 ? 2 + rng.int(0, 2) : 3;
      }
    }
  };

  // Out of the corners first and furthest, because that is where it is coldest.
  for (const [x, y, way] of [
    [0, 0, 0.25],
    [across - 1, 0, 0.75],
    [across - 1, down - 1, -0.75],
    [0, down - 1, -0.25],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      frond(x, y, Math.PI * way + rng.range(-0.62, 0.62), small * rng.range(0.5, 0.95), 0.98, rng.range(0.05, 0.2), 0);
    }
  }
  const round = (across + down) * 2;
  for (let i = 0; i < round / 7; i++) {
    const along = rng.next() * round;
    const [x, y, way] =
      along < across ? [along, 0, 0.5]
      : along < across * 2 ? [along - across, down - 1, -0.5]
      : along < across * 2 + down ? [0, along - across * 2, 0]
      : [across - 1, along - across * 2 - down, 1];
    frond(x, y, Math.PI * way + rng.range(-0.5, 0.5), small * rng.range(0.12, 0.42), rng.range(0.6, 0.9), rng.range(0.04, 0.16), 0);
  }

  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const at = y * across + x;
      const edge = Math.min(x, y, across - 1 - x, down - 1 - y);
      // A crust along the seam, and between the ferns, last of all, a bloom.
      const crust = 0.99 - edge * 0.16 - rng.next() * 0.22;
      const bloom = rng.next() * 0.2;
      const first = Math.max(when[at]!, edge < 5 ? crust : 0, bloom);
      const ink =
        first === when[at] ? mix(RIME, CRYSTAL, lit[at]!) : first === bloom ? DEEP : mix(DEEP, RIME, rng.next());
      const texel = ((high - 1 - pane.y - y) * wide + pane.x + x) * 4;
      const k = 0.94 + rng.next() * 0.1;
      for (let i = 0; i < 3; i++) data[texel + i] = Math.min(255, Math.round(ink[i]! * k));
      data[texel + 3] = Math.max(1, Math.round(first * earliest * 255));
    }
  }
}

export function createRimeTexture(across: number, down: number, seed: string, panes?: readonly Pane[]): THREE.DataTexture {
  return sheetTexture(paintRime(across, down, seed, panes), across, down);
}

/**
 * The door's, at six and a half millimetres to a texel: about what one is from
 * where somebody stands to watch it.
 *
 * On the glass first. The enamel round it goes over later, and only on a
 * programme that gets cold enough.
 */
export const DOOR_RIME = { across: 90, down: 74 } as const;

export function doorPanes(): readonly Pane[] {
  const { across, down } = DOOR_RIME;
  const [x, y] = [across / DOOR.width, down / DOOR.height];
  const [w, h] = [Math.round(WINDOW.width * x), Math.round(WINDOW.height * y)];
  return [
    { x: 0, y: 0, w: across, h: down, first: 0.66 },
    {
      x: Math.round((WINDOW.x - DOOR.x + DOOR.width / 2) * x - w / 2),
      y: Math.round((DOOR.height / 2 - WINDOW.y + DOOR.y) * y - h / 2),
      w,
      h,
    },
  ];
}

/**
 * What `alphaTest` is with this much frost on it, 0 none to 1 as much as it gets.
 *
 * Never nothing: at nothing three.js builds a different shader, in which there
 * is no such test and all of it is drawn.
 */
export function rimeAt(frost: number): number {
  const grown = Math.max(0, Math.min(1, frost));
  return 1.01 - grown * 0.93;
}
