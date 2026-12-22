/**
 * The rocks lying about, which are not lying about at random.
 *
 * There were fourteen of them, the same pale fourteen at every campsite, each
 * on its own and each sitting on the ground like something put down. Stones
 * come in company: one came down, or came up, and what broke off it is still
 * round its foot. And they are in the ground, not on it. So: knots, a big one
 * with one or two leaning on it and some chips, sunk to about a third, of the
 * rock there is at that campsite. Where there is no rock there are none.
 */

import * as THREE from 'three';
import { Rng, hashString, mixSeeds, type Obstacle } from '@somemore/sim';
import { LAND_EXPOSURE } from '../render/skyline.js';
import { A_STEP_M } from './fallen.js';

export interface Rock {
  /** By daylight. */
  readonly colour: number;
  readonly knots: number;
  /** How big the big ones are, against a boulder you could sit on. */
  readonly size: number;
}

const ROCK: Readonly<Record<string, Rock>> = {
  pine_hollow: { colour: 0x6f6a60, knots: 6, size: 0.85 },
  // Under the moss somewhere.
  cedar_switchback: { colour: 0x55603f, knots: 6, size: 1.2 },
  // Ballast that got away.
  copperline_halt: { colour: 0x6b6258, knots: 4, size: 0.55 },
  // "Gritstone."
  foxglove_fells: { colour: 0x6d6454, knots: 7, size: 1.25 },
  lantern_mesa: { colour: 0x99593a, knots: 8, size: 1.15 },
  longlight_shore: { colour: 0x5a5b5e, knots: 5, size: 0.95 },
  loonwater_narrows: { colour: 0x85766d, knots: 7, size: 1.25 },
  meltwater_cirque: { colour: 0x85878c, knots: 9, size: 1.25 },
  sweetgrass_coulee: { colour: 0x94815f, knots: 3, size: 0.75 },
  ashfall_barrens: { colour: 0x34302d, knots: 9, size: 1.1 },
  // Silt and leaves for a mile down, and salt.
  cicada_bottoms: { colour: 0x4c463a, knots: 0, size: 0 },
  mirror_flats: { colour: 0xb0a9a4, knots: 0, size: 0 },
};

const ANYWHERE: Rock = { colour: 0x6f6a60, knots: 5, size: 0.9 };

export const rockOf = (environmentId: string | undefined): Rock => ROCK[environmentId ?? ''] ?? ANYWHERE;

export interface Stone {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which of the four shapes. */
  readonly shape: number;
  readonly rotationY: number;
  /** Leaning over, radians. */
  readonly tilt: number;
  readonly scale: number;
  /** Lighter or darker than its neighbours, about 1. */
  readonly tone: number;
}

/** The shapes are this far across the middle, and seven tenths of it high. */
export const STONE_RADIUS_M = 0.36;

export interface StonesOptions {
  readonly seed: number;
  readonly rock: Rock;
  readonly ground: (x: number, z: number) => number;
  /** Whether something this wide could lie there: not in the water, not on the path, not in the machine. */
  readonly free: (x: number, z: number, radius: number) => boolean;
}

export function layStones({ seed, rock, ground, free }: StonesOptions): Stone[] {
  const rng = new Rng(mixSeeds(seed, hashString('stones')));
  const out: Stone[] = [];
  const hearts: { x: number; z: number }[] = [];
  const lay = (x: number, z: number, scale: number, sunk: number): void => {
    out.push({
      x,
      y: ground(x, z) + STONE_RADIUS_M * 0.7 * scale * (1 - 2 * sunk),
      z,
      shape: Math.floor(rng.range(0, 4)) % 4,
      rotationY: rng.range(0, Math.PI * 2),
      tilt: rng.range(-0.3, 0.3),
      scale,
      tone: rng.range(0.74, 1.2),
    });
  };

  for (let attempt = 0; attempt < rock.knots * 14 && hearts.length < rock.knots; attempt++) {
    const bearing = rng.range(0, Math.PI * 2);
    // Clear of where people sit, and out as far as anybody would notice one.
    const distance = 4.4 + 9.6 * rng.range(0, 1) ** 0.8;
    const x = Math.cos(bearing) * distance;
    const z = Math.sin(bearing) * distance;
    const big = rock.size * rng.range(0.7, 1.35);
    if (!free(x, z, big * STONE_RADIUS_M + 0.35)) continue;
    if (hearts.some((other) => Math.hypot(other.x - x, other.z - z) < 3.2)) continue;
    hearts.push({ x, z });
    lay(x, z, big, rng.range(0.26, 0.42));

    // What leans on it, all on about the one side, which is the side it came down.
    const downhill = rng.range(0, Math.PI * 2);
    const company = rng.range(0, 1) < 0.45 ? 2 : 1;
    for (let i = 0; i < company; i++) {
      const scale = big * rng.range(0.34, 0.62);
      const way = downhill + rng.range(-0.9, 0.9);
      const off = (big + scale) * STONE_RADIUS_M * rng.range(0.8, 1.05);
      lay(x + Math.cos(way) * off, z + Math.sin(way) * off, scale, rng.range(0.2, 0.4));
    }
    const chips = 2 + Math.floor(rng.range(0, 3));
    for (let i = 0; i < chips; i++) {
      const way = downhill + rng.range(-1.5, 1.5);
      const off = big * STONE_RADIUS_M * rng.range(1.3, 2.9);
      lay(x + Math.cos(way) * off, z + Math.sin(way) * off, big * rng.range(0.1, 0.24), rng.range(0.1, 0.3));
    }
  }
  return out;
}

/** The ones too big to step over, which are the ones you walk into. */
export function stonesInTheWay(stones: readonly Stone[], ground: (x: number, z: number) => number): Obstacle[] {
  return stones.flatMap(({ x, y, z, scale }, i) => {
    const top = y + STONE_RADIUS_M * 0.7 * scale - ground(x, z);
    return top < A_STEP_M ? [] : [{ id: `stone-${i}`, x, z, radius: STONE_RADIUS_M * scale * 0.9 }];
  });
}

/**
 * What to multiply the stone tile by, for rock of this colour.
 *
 * `dark` is how dark a night it is. By day it is an honest colour under an
 * honest light, like the ground's. By the fire everything else in the clearing
 * is painted three times darker than it is, to leave the fire something to be
 * brighter than, and stones that were not were the palest things in the frame.
 */
export function stoneColour(colour: number, dark: number, wet: number, out: THREE.Color): THREE.Color {
  return out.setHex(colour).multiplyScalar((LAND_EXPOSURE / STONE_MEAN) * (1 - 0.66 * dark) * (1 - 0.42 * wet));
}

/** How bright the stone tile is, linear, on average. Measured off the tile. */
export const STONE_MEAN = 0.116;
