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
  /**
   * Set for litter, which blows through the clearing and does not cross the sky.
   *
   * Borrowing the rain's twelve metres put warm streaks over the stars and
   * through the crowns, which reads as a scratch on the lens. Needles and last
   * year's leaves come off the duff and out of the low branches.
   */
  readonly ceiling?: number;
  /** Where there is any. Leaves do not come off a lake. */
  readonly over?: (x: number, z: number) => boolean;
}

/** Moves every drop. Two vertices each, where it was and where it has got to. */
export function rainFalls(positions: Float32Array, eye: Eye, dt: number, how: Rainfall): void {
  const floor = eye.y - HEAD_M;
  const { ceiling = COLUMN_M, fall, drift, length, lean } = how;
  for (let i = 0; i < positions.length; i += 6) {
    let x = positions[i]! + drift * dt;
    let y = positions[i + 1]! - fall * dt - floor;
    if (y < 0 || y > ceiling) {
      /*
       * Rain comes in at the top of its column, less however far past the
       * ground it had already fallen; litter is not falling from anywhere, so
       * it comes in anywhere in the band.
       *
       * Coming in at exactly the top is right for one drop and wrong for a slow
       * frame. Half a second is most of the column, so every drop landed at
       * once and came back as one horizontal sheet, and stayed one: rain that
       * flashed on and off. The last metre and a half dissolves a sheet that
       * has already formed.
       */
      y =
        how.ceiling === undefined
          ? ceiling + (Math.min(0, y) % ceiling) - Math.random() * 1.5
          : 0.2 + Math.random() * (ceiling - 0.2);
      // A drop that lands is a new drop somewhere else.
      x = anywhere(eye.x);
    }
    const z = round(positions[i + 2]!, eye.z);
    x = round(x, eye.x);
    positions[i] = x;
    positions[i + 1] = y + floor;
    positions[i + 2] = z;
    // Further along at the bottom than at the top, that being the way it is
    // going. All the rain there has been here leaned into the wind.
    const drawn = how.over === undefined || how.over(x, z) ? length : 0;
    positions[i + 3] = x + lean * drawn;
    positions[i + 4] = y + floor - drawn;
    positions[i + 5] = z;
  }
}

/** Moves every flake: a squall drives them almost flat and a still night lets them sink. */
export function snowFalls(positions: Float32Array, eye: Eye, dt: number, shear: number, seconds: number): void {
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
    positions[i] = round(x, eye.x);
    positions[i + 1] = y + floor;
    positions[i + 2] = round(positions[i + 2]!, eye.z);
  }
}
