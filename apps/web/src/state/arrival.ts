/**
 * What is said on the way in, and how long there is to read it.
 *
 * Every campsite says five things on the walk: what you hear before anything
 * is visible, what comes out of the dark, what is underfoot, the moment the
 * place is finally there, and the trail itself. All of them used to go by in one
 * walk, two or three seconds each, thirty words at a time. Nobody reads that;
 * they see text changing over a picture they are trying to look at.
 *
 * So one is said, and it is up for the whole of the walk. The next visit says
 * the next, and a place somebody has come back to five times has told them all
 * of it.
 */

import type { ArrivalSequence, SaidHere } from '@somemore/content';

/**
 * How long the walk in is on the screen, in milliseconds.
 *
 * A real walk in is half a minute. This is the part of it worth watching.
 */
export function walkMs(arrival: ArrivalSequence | null, reducedMotion: boolean): number {
  if (reducedMotion) return 4200;
  const length = arrival ? Math.min(1, Math.max(0, (arrival.walkSeconds.min - 12) / 30)) : 0;
  return 6800 + length * 6000;
}

/** The one thing said on the way in this time. `visit` counts from 1. */
export function saidOnTheWay({ heard, seen, underfoot, there, trail }: SaidHere['way'], visit: number): string {
  const beats = [heard, seen, underfoot, there, trail];
  return beats[(Math.max(1, visit) - 1) % beats.length]!;
}
