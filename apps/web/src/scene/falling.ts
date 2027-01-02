/**
 * Rain, snow and blown litter, falling round whoever is looking.
 *
 * All of it once lived in a box twenty-six metres across about the fire, in a
 * clearing sixty-eight across: walk to the trailhead in a downpour and the rain
 * was a curtain behind you with nothing coming down in front. Every drop is
 * still somewhere in the world, so walking through it is walking through it.
 * One that is left behind comes round again on the other side.
 *
 * `Math.random` is allowed here: ADR-0001 is about `packages/sim`, and rain
 * that was the same every time would visibly repeat.
 */

import { indoorsAt, type Indoors } from '@somemore/sim';

/** How far across the box is, and how high. */
export const BOX_M = 26;
export const COLUMN_M = 12;
/** Standing, a head is this far above the ground the drops land on. */
const HEAD_M = 1.7;

export interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The same place in the box, wherever the box has got to. */
const round = (at: number, middle: number): number => at - BOX_M * Math.round((at - middle) / BOX_M);
const anywhere = (middle: number): number => middle + (Math.random() - 0.5) * BOX_M;

export interface Rainfall {
  /** Metres a second, down and across. */
  readonly fall: number;
  readonly drift: number;
  /** How far down a streak goes, metres, and how far along for each of those. */
  readonly length: number;
  readonly lean: number;
}

/** Moves every drop. Two vertices each, where it was and where it has got to. One that comes down on a roof has landed. */
export function rainFalls(positions: Float32Array, eye: Eye, dt: number, how: Rainfall, roofs: readonly Indoors[] = []): void {
  const floor = eye.y - HEAD_M;
  const { fall, drift, length, lean } = how;
  for (let i = 0; i < positions.length; i += 6) {
    let x = positions[i]! + drift * dt;
    let y = positions[i + 1]! - fall * dt - floor;
    if (y < 0 || y > COLUMN_M) {
      /*
       * Rain comes in at the top of its column, less however far past the
       * ground it had already fallen.
       *
       * Coming in at exactly the top is right for one drop and wrong for a slow
       * frame. Half a second is most of the column, so every drop landed at
       * once and came back as one horizontal sheet, and stayed one: rain that
       * flashed on and off. The last metre and a half dissolves a sheet that
       * has already formed.
       */
      y = COLUMN_M + (Math.min(0, y) % COLUMN_M) - Math.random() * 1.5;
      // A drop that lands is a new drop somewhere else.
      x = anywhere(eye.x);
    }
    const z = round(positions[i + 2]!, eye.z);
    x = round(x, eye.x);
    if (indoorsAt(roofs, x + lean * length, z, y + floor - length)) {
      y = COLUMN_M - Math.random() * 1.5;
      x = anywhere(eye.x);
    }
    positions[i] = x;
    positions[i + 1] = y + floor;
    positions[i + 2] = z;
    // Further along at the bottom than at the top, that being the way it is
    // going. All the rain there has been here leaned into the wind.
    positions[i + 3] = x + lean * length;
    positions[i + 4] = y + floor - length;
    positions[i + 5] = z;
  }
}

/** Moves every flake: a squall drives them almost flat and a still night lets them sink. */
export function snowFalls(positions: Float32Array, eye: Eye, dt: number, shear: number, seconds: number, roofs: readonly Indoors[] = []): void {
  const floor = eye.y - HEAD_M;
  for (let i = 0; i < positions.length; i += 3) {
    // Each wanders by itself, so the field does not move as a sheet.
    let x = positions[i]! + (shear * 6.5 + Math.sin(seconds * 0.8 + i / 3) * 0.22) * dt;
    let y = positions[i + 1]! - (1.05 + shear * 1.1) * dt - floor;
    if (y < 0 || y > COLUMN_M) {
      // Carrying the overshoot, for the same reason the rain does.
      y = COLUMN_M + (Math.min(0, y) % COLUMN_M);
      x = anywhere(eye.x);
    }
    const z = round(positions[i + 2]!, eye.z);
    x = round(x, eye.x);
    if (indoorsAt(roofs, x, z, y + floor)) {
      y = COLUMN_M;
      x = anywhere(eye.x);
    }
    positions[i] = x;
    positions[i + 1] = y + floor;
    positions[i + 2] = z;
  }
}

/** What a gale is doing to everything loose. */
export interface Blow {
  /** Metres a second across, and which way that is, radians. */
  readonly speed: number;
  readonly bearing: number;
  readonly seconds: number;
  /** Where there is any. Leaves do not come off a lake. */
  readonly over: (x: number, z: number) => boolean;
}

/** Nothing blows higher than this: it comes off the duff and out of the low branches. */
export const LEAVES_TOP_M = 2.6;
/** And nothing is drawn in front of anybody's nose, where a leaf is a wall. */
const NOSE_M = 0.9;
/** How many go by together, and how far across the ground they come round again. */
export const HANDFUL = 22;
export const GALE_M = 18;

/**
 * Moves every leaf. `flurries` is two numbers each, where the middle of one is;
 * `leaves` is four, where it is and how big, which is nothing at all over water
 * or within a hand of the lens.
 *
 * Leaves do not cross a clearing evenly spaced. They go by in handfuls, each
 * turning about its own middle, and a gust hurries a handful along when it gets
 * to it and not before. Two leaves in five never leave the ground, and hop.
 */
export function leavesBlow(flurries: Float32Array, leaves: Float32Array, eye: Eye, dt: number, how: Blow): void {
  const floor = eye.y - HEAD_M;
  const [east, south] = [Math.cos(how.bearing), Math.sin(how.bearing)];
  const home = (at: number, middle: number): number => at - GALE_M * Math.round((at - middle) / GALE_M);
  for (let f = 0; f * 2 < flurries.length; f += 1) {
    const own = (f * 0.618) % 1;
    const along = flurries[f * 2]! * east + flurries[f * 2 + 1]! * south;
    const gust = 0.62 + 0.38 * Math.sin(how.seconds * 1.7 - along * 0.42);
    const went = how.speed * gust * (0.8 + own * 0.45) * dt;
    const midX = (flurries[f * 2] = home(flurries[f * 2]! + east * went, eye.x));
    const midZ = (flurries[f * 2 + 1] = home(flurries[f * 2 + 1]! + south * went, eye.z));
    for (let k = 0; k < HANDFUL; k += 1) {
      const i = (f * HANDFUL + k) * 4;
      const [lot, more] = [(i * 0.1887) % 1, (i * 0.1425) % 1];
      const turn = how.seconds * (2.6 - lot) * (f % 2 === 0 ? 1 : -1) + k * 2.4;
      // Drawn out along the wind, as everything in it is.
      const [ahead, aside] = [Math.cos(turn) * (0.3 + lot * 1.7), Math.sin(turn) * (0.2 + lot * 0.9)];
      const x = midX + east * ahead - south * aside;
      const z = midZ + south * ahead + east * aside;
      const y =
        floor +
        (more < 0.4
          ? 0.04 + 0.2 * Math.abs(Math.sin(turn * 2.3)) * gust
          : 0.3 + (more - 0.4) * 2.9 * gust + 0.3 * Math.sin(turn * 0.8 + k));
      leaves[i] = x;
      leaves[i + 1] = y;
      leaves[i + 2] = z;
      const off = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      // They are drawn two or three times life so as to be seen across the
      // clearing, and one of those at arm's length is a roof tile.
      leaves[i + 3] = off < NOSE_M || !how.over(x, z) ? 0 : (0.7 + lot * 0.7) * Math.min(1, 0.1 + off * 0.24);
    }
  }
}
