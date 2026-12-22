/**
 * What is said on the way in, and how long there is to read it.
 *
 * Every campsite has four things written for the walk: what you hear before
 * anything is visible, what resolves out of the dark, what the ground does
 * underfoot, and the moment the place is finally there. All four used to go by
 * in one walk, two or three seconds each, thirty words at a time. Nobody reads
 * that; they see text changing over a picture they are trying to look at.
 *
 * So one is said, and it is up for the whole of the walk. The next visit says
 * the next, and a place somebody has come back to four times has told them all
 * four.
 */

import { asMuchAs, type ArrivalSequence } from '@somemore/content';

/** Words a second to ask of somebody who is also looking at where they are going. */
export const WORDS_A_SECOND = 3.6;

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
export function saidOnTheWay(arrival: ArrivalSequence, visit: number, ms: number): string {
  const beats = [arrival.firstHeard, arrival.firstSeen, arrival.underfoot, arrival.arrivalBeat];
  const words = Math.floor((ms / 1000) * WORDS_A_SECOND);
  for (let i = 0; i < beats.length; i += 1) {
    const line = asMuchAs(beats[(Math.max(1, visit) - 1 + i) % beats.length]!, words);
    if (line !== '') return line;
  }
  return '';
}
