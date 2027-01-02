/**
 * The frost on the outside of the machine, and what becomes of it.
 *
 * A run is most of a minute with nothing to do but watch it, at every s'more,
 * and it was the same minute at all twelve campsites: white specks that had all
 * come after nine seconds of fifty. What the air is like where a machine
 * stands is what its frost is like. In the desert it is there at once and gone
 * again before the s'more is done; in the rain forest it runs off as water; at
 * the foot of a glacier there is always some.
 *
 * This is the outside, and what there is to look at. How cold it got in there
 * is `MachineState.frost`, and what comes out of the machine goes by that:
 * where somebody has put it has nothing to do with how their s'more turns out.
 */

import { clamp, clamp01 } from './math.js';

/** How far into the freeze, and how much of the frost has come by then. */
export type FrostMark = readonly [into: number, come: number];

/** How frost comes and goes on one campsite's machine, out of its file. */
export interface FrostWays {
  /**
   * How it covers the window: in ferns, from the edges in; evenly all over, the
   * way a breath does; or from the middle out, and never to the corners.
   */
  readonly spreads: 'ferns' | 'evenly' | 'middle';
  /** What colour it is. */
  readonly ink: 'white' | 'blue' | 'gold';
  /** How big its ferns grow, against most machines'. */
  readonly size?: number;
  /** How much of it there is, against most machines'. */
  readonly heavy?: number;
  /**
   * When it comes, in order. The freeze begins at 0 and is over at 1, and what
   * is before that is amber still. Not on every machine does it only ever grow.
   */
  readonly comes: readonly FrostMark[];
  /** When it comes on a night that is colder out than this. */
  readonly cold?: { readonly belowC: number; readonly comes: readonly FrostMark[] };
  /** Seconds it stays as it is once there is no more to come, or for as long as the door is shut. */
  readonly stays: number | 'shut';
  /** Seconds it then takes to go. */
  readonly goes: number;
  /** How much of it never does, 0 to 1, and is there before anybody has run it. */
  readonly keeps?: number;
  /** What becomes of it: nothing, drops, water that runs down, or sheets that slide off. */
  readonly to: 'air' | 'drops' | 'runs' | 'sheets';
  /** What else of the machine it gets to as soon as it does to the door. */
  readonly panels?: readonly ('front' | 'left' | 'right')[];
  /** What is on the machine where the frost comes, whether there is any or not. */
  readonly on?: 'bloom' | 'salt' | 'chalk';
}

/**
 * What a machine does that nobody has said anything about.
 *
 * A fern has one tip to begin with and a hundred later on, so frost that comes
 * at one speed is nothing for ten seconds and then everything. It comes sooner
 * and then slower, and there is about as much new to see every few seconds.
 */
export const USUAL_FROST: FrostWays = { spreads: 'ferns', ink: 'white', comes: [[0, 0], [0.12, 0.24], [0.4, 0.44], [0.8, 0.64], [1.5, 1]], stays: 'shut', goes: 60, to: 'air' };

/** How much of it there is on a machine at the moment. */
export interface Frosted {
  readonly ways: FrostWays;
  /** How much of it has come, 0 to 1 with as much as there ever is. */
  come: number;
  /** How much of what came has gone again, 0 to 1. */
  gone: number;
  /** Seconds since there was no more of it to come. */
  stood: number;
  /** How much of what was on the machine before has gone with the water off it, 0 to 1. For the evening. */
  washed: number;
  /** How wet it is on the ground in front of it from what slid off, 0 to 1. */
  wet: number;
}

/** What is going on in the machine, as far as the frost on it is concerned. */
export interface Freezing {
  /** How far into the freeze it is: below 0 before, past 1 after, and null with nothing going on in there. */
  readonly into: number | null;
  /** How long this programme's freeze is. */
  readonly freezeSeconds: number;
  /** How much frost the programme makes, 0 to 1. */
  readonly most: number;
  /** Whether the door is still shut on what was frozen. */
  readonly shut: boolean;
  /** How cold it is out. */
  readonly outsideC: number;
}

/** The machine as it is found: with nothing on it, or with what is left from whoever was here last. */
export function createFrost(ways: FrostWays = USUAL_FROST): Frosted {
  const { keeps } = ways;
  return keeps === undefined ? { ways, come: 0, gone: 0, stood: 0, washed: 0, wet: 0 } : { ways, come: 1, gone: 1 - keeps, stood: 1, washed: 0, wet: 0 };
}

/** How long the freeze is on the programme most people press, which is the one the times in the files are for. */
const USUAL_FREEZE_S = 22;
/** How long the ground in front of it is wet. */
const DRIES_S = 30;

/** How much of it has come by then. */
export function frostBy(comes: readonly FrostMark[], into: number): number {
  let was = comes[0];
  if (!was || into <= was[0]) return was?.[1] ?? 0;
  for (const mark of comes) {
    if (into < mark[0]) return was[1] + ((mark[1] - was[1]) * (into - was[0])) / (mark[0] - was[0]);
    was = mark;
  }
  return was[1];
}

/**
 * One step of it.
 *
 * It goes by how much comes from one step to the next and not by how much there
 * should be by now, because there may be some on it from the last one.
 */
export function stepFrost(frost: Frosted, { into, freezeSeconds, most, shut, outsideC }: Freezing, dt: number): void {
  const { ways } = frost;
  const comes = ways.cold && outsideC < ways.cold.belowC ? ways.cold.comes : ways.comes;
  const last = comes[comes.length - 1]?.[0] ?? 0;
  frost.wet = Math.max(0, frost.wet - dt / DRIES_S);
  if (into !== null && into > (comes[0]?.[0] ?? 0) && into - dt / freezeSeconds < last) {
    const all = clamp01(most * (ways.heavy ?? 1));
    const before = frostBy(comes, into - dt / freezeSeconds);
    const more = frostBy(comes, into) - before;
    frost.come = clamp(frost.come + more * all, 0, Math.max(frost.come, all));
    // And where it had gone it comes back, and is all there again when the last of it has come.
    if (more > 0) frost.gone *= 1 - clamp01(more / Math.max(more, 1 - before));
    frost.stood = 0;
    return;
  }
  if (frost.come <= 0) return;
  // With the door shut it goes by the programme's own time: a deep freeze takes half as long
  // again as the usual one, and what is on the door when it opens is what its file says.
  const passes = shut ? (dt * USUAL_FREEZE_S) / freezeSeconds : dt;
  frost.stood += passes;
  if (ways.stays === 'shut' ? shut : frost.stood < ways.stays) return;
  frost.gone = Math.max(frost.gone, Math.min(1 - (ways.keeps ?? 0), frost.gone + passes / ways.goes));
  if (ways.to !== 'air') frost.washed = Math.max(frost.washed, frost.gone);
  if (ways.to === 'sheets') frost.wet = Math.max(frost.wet, Math.min(1, frost.gone * 2));
  if (frost.gone < 1) return;
  frost.come = 0;
  frost.gone = 0;
  frost.stood = 0;
}

/** What it is doing, for somebody who has what is to be seen read to them. Nothing while it only stands there. */
export function describeFrost({ ways, come, gone, stood }: Frosted): string | null {
  // Not with the first of it, which is when they are being told that the light has turned blue.
  if (come < 0.12) return null;
  if (stood === 0) {
    const { spreads, ink, panels = [] } = ways;
    const how =
      spreads === 'evenly' ? 'frost comes over the window like breath'
      : spreads === 'middle' ? 'frost comes over the middle of the window, in an oval'
      : 'frost grows over the window in ferns';
    const colour = { white: '', blue: ', grey-blue', gold: ', faintly gold' }[ink];
    return `${how}${colour}${panels.includes('front') ? ', and out over the front of it' : ''}`;
  }
  if (gone < 0.06 || gone >= 1 - (ways.keeps ?? 0)) return null;
  const { to, on } = ways;
  if (to === 'sheets') return 'the frost slides off the door in sheets, and the deck steams';
  if (to === 'runs') return `the frost runs down the door${on === 'salt' ? ', and leaves tracks in the salt' : ''}`;
  if (to === 'drops') return `the frost turns to drops${on === 'chalk' ? ', and takes the chalk mark with it' : ''}`;
  return 'the frost is going again';
}
