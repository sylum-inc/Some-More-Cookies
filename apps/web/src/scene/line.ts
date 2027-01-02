/**
 * The line at Copperline Halt, as somewhere to walk: which way it runs, how
 * high it lies, where it stops, and what is said about any of that.
 *
 * How it is made is `render/line.ts`, and what keeps somebody up on a rail is
 * `rail.ts` in the simulation.
 */

import type { BufferGeometry } from 'three';
import { offLine, onLine, outOfFrame, terrainHeight, type RailLine, type WayOut } from '@somemore/sim';
import { FLAME_UNDER_THE_HOOK } from '../render/bench.js';
import { cutStrip, type TerrainGrid } from '../render/geometry.js';
import { BALLAST, CHAIR_M, GANTRY_M, GLASS, LINE_M, OUT_THERE, PLATFORM, RAIL_TOP_M, bedOver, overBed } from '../render/line.js';
import { BRACKET } from '../render/measures.js';
import { LAYOUT } from './layout.js';
import { TRACK } from './undergrowth.js';

export const HALT = 'copperline_halt';

/** Nobody can tip their head back far enough to see the top of the gantry from under it. From this far short of it they can. */
const LOOKED_UP_AT_M = 10;
export const LINE: RailLine = { bearing: TRACK.bearing, offsetM: TRACK.offsetM, gaugeM: TRACK.gaugeM, halfM: LINE_M, thereM: [9, LINE_M - GANTRY_M + LOOKED_UP_AT_M] };
/** And on foot: no wider than the ballast. */
export const WAY_OUT: WayOut = { bearing: LINE.bearing, offsetM: LINE.offsetM, halfM: LINE_M, halfWideM: 1.7 };

/** Where the chair is, and where the gantry stands, and faces: back along the line. And where each of its two glasses is. */
export const CHAIR = { id: 'the-chair', ...offLine(LINE, -CHAIR_M, 0) } as const;
export const GANTRY = { id: 'the-gantry', ...offLine(LINE, GANTRY_M, 0), rotation: LINE.bearing + Math.PI, y: OUT_THERE.groundM } as const;
export const GLASSES = GLASS.map(({ id, asideM, upM }) => ({ id, ...offLine(LINE, GANTRY_M, asideM), up: GANTRY.y + upM }));

const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How high the ground is, or was. */
export type Ground = (x: number, z: number) => number;

/** Where the flame of a lantern is that hangs from the bracket of the lamp post, which goes out over the machine. */
export function onTheBracket(post: { readonly x: number; readonly z: number; readonly rotation: number }, ground: Ground): { readonly x: number; readonly up: number; readonly z: number } {
  const foot = outOfFrame(post, 0, -BRACKET.behindM);
  const over = Math.atan2(LAYOUT.machine[2] - foot.z, LAYOUT.machine[0] - foot.x);
  return {
    x: foot.x + Math.cos(over) * BRACKET.outM,
    up: ground(post.x, post.z) + BRACKET.hookM - FLAME_UNDER_THE_HOOK,
    z: foot.z + Math.sin(over) * BRACKET.outM,
  };
}

/** How high the bed of it is this far along, and the tops of the rails, given the ground as it was before there was a line. */
export const bedAt = (level: Ground, along: number): number =>
  bedOver((out) => {
    const { x, z } = offLine(LINE, out, 0);
    return level(x, z);
  }, along);
export const railTop = (level: Ground, along: number): number => RAIL_TOP_M + bedAt(level, along);

/** The bed is level and the ground was not, so this far to either side of the middle the ground was taken down to this far under it, wherever it was in the way. */
export const DUG = { wideM: 3.3, underM: 0.1 } as const;
/**
 * But not from in under the platform. That was a ditch down the length of it on
 * the side that the fire is on, three inches deep, which made it too high to
 * step up on: whoever had pressed something over the other side of the line
 * walked up to the edge, and pushed at it, and gave up.
 */
const underThePlatform = (along: number, aside: number): boolean => aside > 0 && along > PLATFORM.from && along < PLATFORM.to;
const isDug = (along: number, aside: number): boolean => Math.abs(aside) <= (underThePlatform(along, aside) ? 0.25 : DUG.wideM);
/** And under the ballast there is none of it at all: it comes up to the foot of that on either side, or down to it. */
export const cutUnder = (ground: BufferGeometry, level: Ground): BufferGeometry =>
  cutStrip(ground, (x, z) => onLine(LINE, x, z).aside, BALLAST.footM - 0.05, (x, z) => {
    const { along, aside } = onLine(LINE, x, z);
    return underThePlatform(along, aside) ? Infinity : bedAt(level, along) - DUG.underM;
  });
/** Past the grid one corner of the drawn ground is forty metres from the next. All of that is taken down as well, and laid again as strips (`Line.tsx`). */
const RELAID = { byM: 1.1, from: 24, to: 60 } as const;

/** How high it is to stand on, so far along it and to the side of the middle. Null is on the ground. */
export function walkedAt(level: Ground, along: number, aside: number): number | null {
  const onIt = Math.abs(aside) <= BALLAST.footM;
  if (!onIt && !isDug(along, aside)) return null;
  const bed = bedAt(level, along);
  if (onIt) return bed + overBed(aside);
  const { x, z } = offLine(LINE, along, aside);
  return Math.min(level(x, z), bed - DUG.underM);
}

/** Whether what is under somebody there is the line and not the ground beside it. */
export function onTheBallast(x: number, z: number): boolean {
  const { along, aside } = onLine(LINE, x, z);
  return Math.abs(aside) <= BALLAST.footM && Math.abs(along) <= LINE_M;
}

/** The campsite's own ground, as it was. */
export const levelOf =
  ({ seed, amplitude, basin }: TerrainGrid): Ground =>
  (x, z) =>
    terrainHeight(x, z, seed, amplitude, basin);

/** And as it is drawn, with the line laid in it. */
export function dugOut(grid: TerrainGrid): TerrainGrid {
  const level = levelOf(grid);
  return {
    ...grid,
    dug: (x, z, y) => {
      const { along, aside } = onLine(LINE, x, z);
      if (!inGrid(grid, x, z)) return y - RELAID.byM * (1 - ease(RELAID.from, RELAID.to, Math.abs(aside)));
      return isDug(along, aside) ? Math.min(y, bedAt(level, along) - DUG.underM) : y;
    },
  };
}

/** Whether this is where the drawn ground is fine enough to be stood on. */
export const inGrid = ({ size }: TerrainGrid, x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < size / 2 + 0.01;

/** How far out along it somebody is, either way, and nothing for somebody who is not on it. */
export function outAlong(x: number, z: number): number {
  const { along, aside } = onLine(LINE, x, z);
  return Math.abs(aside) > 12 ? 0 : Math.abs(along);
}

/** Where the dust starts to close in on them, where it is thickest, and where they come out of it. */
const DUST = { from: 74, thick: 150, thins: 250, clear: 345 } as const;

/**
 * How much of the dust they are in, 0..1.
 *
 * "Thin dust haze that pools along the formation", and "the far end is out
 * past the fog": so somewhere out there the fire goes, and for a hundred
 * metres there is a rail and nothing, and then there is something in front.
 */
export const dustAt = (out: number): number => ease(DUST.from, DUST.thick, out) * (1 - ease(DUST.thins, DUST.clear, out));
