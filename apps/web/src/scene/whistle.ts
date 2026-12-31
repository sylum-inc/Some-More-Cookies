/**
 * What is said about a blade of grass: how it went, and what to do about it.
 *
 * It is a thing that is done by ear, so everything there is to hear in it is
 * written down here as well, and so is which way it was wrong. `Whistle.tsx`
 * is the picture and `packages/sim/src/whistle.ts` is what happens.
 */

import { angleDelta, canWhistle, type Blown, type RitualState, type WhistleEvent } from '@somemore/sim';

/** What came of a breath that was not a note, and which way it was wrong. */
const CAME: Readonly<Record<Exclude<Blown, 'sounded'>, string>> = {
  flapped: 'it flaps. Too slack',
  hissed: 'a hiss. Too tight',
  shook: 'it shakes. Nearly',
  squawked: 'a squawk, and it is gone',
};

/** What a note is like that is pulled as tight as that, up to so tight. */
const LIKE: readonly (readonly [tight: number, like: string])[] = [
  [0.34, 'low, and rude'],
  [0.7, 'loud, and like nothing else'],
  [Infinity, 'high enough to hurt'],
];

/** Which way it is to something, to somebody who is facing that way. Further round than this and it is not in the picture. */
const IN_FRONT = 0.7;
const BEHIND = 2.3;
function whereabouts(bearing: number, facing: number): string {
  const round = angleDelta(facing, bearing);
  if (Math.abs(round) < IN_FRONT) return 'out past the firelight';
  if (Math.abs(round) > BEHIND) return 'behind you, past the firelight';
  return `off to your ${round > 0 ? 'right' : 'left'}, past the firelight`;
}

/** What is said of one of these, to somebody facing that way. */
export function saidOfWhistle(event: WhistleEvent, log: readonly WhistleEvent[], facing: number): string | null {
  switch (event.kind) {
    case 'picked':
      return 'you pick a broad one';
    case 'blew':
      if (event.came !== 'sounded') return CAME[event.came];
      // The one it was learned with has been said something about already.
      return log[log.indexOf(event) - 1]?.kind === 'learned' ? null : LIKE.find(([most]) => event.tight < most)![1];
    case 'learned':
      return 'there it is';
    case 'answered':
      return 'a long way off, a cow answers';
    case 'came':
      return `${whereabouts(event.bearing, facing)}, two eyes`;
    case 'spoke':
    case 'dropped':
      return null;
  }
}

/**
 * What there is to do about it from here, or null for nothing.
 *
 * That there is any grass, until they have blown on some tonight. Then, with a
 * blade of it in their hands, how to do that better, for as long as they cannot.
 */
export function hintAtWhistle(ritual: RitualState, keys: boolean): string | null {
  const { whistle, whistleEvents } = ritual;
  if (!whistle || !canWhistle(ritual)) return null;
  const picked = whistle.idleS !== null;
  if (whistle.blownS === null && !whistleEvents.some(({ kind }) => kind === 'blew')) {
    return keys ? 'H picks a blade of grass. Hold it, and you are blowing on it.' : 'Tap to pick a blade of grass. Hold, and you are blowing on it.';
  }
  if (!picked) return null;
  if (whistle.can) return '';
  return keys ? 'The up arrow pulls it tighter as you blow. Down slackens it.' : 'Slide up as you blow to pull it tighter, and down to slacken it.';
}

/** Whether there is one between their thumbs, which is before anything else there might be to do. */
export const hasBlade = ({ whistle }: RitualState): boolean => (whistle?.idleS ?? null) !== null;
