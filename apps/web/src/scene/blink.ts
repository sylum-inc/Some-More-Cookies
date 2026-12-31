/**
 * A blink, for somebody who has asked not to be swung about.
 *
 * Nearly everything that moves the camera by itself is the game taking somebody
 * to the next thing: in along the trail, down to the coals, over to the stump,
 * half way round from the machine with what came out of it. For most people that
 * is their own body going there. Some are made ill by it, and those have said so.
 *
 * Only cutting from one place to the next is no kindness either. They are
 * somewhere else, and nothing says that they went. So they blink: their eyes
 * close on where they are, and open on where they were going. Whatever is small
 * enough to be a glance still goes by itself, and so does any walk of their own.
 */

/** Seconds for their eyes to close, and to open again. */
const CLOSES_S = 0.14;
const OPENS_S = 0.26;
/** The most of either that one picture may take up, however long it was in coming. */
const LONGEST_S = 0.1;

export interface Blink {
  /** How far shut: 0 open, 1 nothing to be seen. */
  shut: number;
  doing: 'open' | 'closing' | 'shut' | 'opening';
}

export const createBlink = (): Blink => ({ shut: 0, doing: 'open' });

/** They have been sent somewhere. From however far open their eyes are just now. */
export function closeEyes(blink: Blink): void {
  if (blink.doing === 'open' || blink.doing === 'opening') blink.doing = 'closing';
}

/** Nothing about where they are may change yet: it would be seen. */
export const holdsStill = ({ doing }: Blink): boolean => doing === 'closing' || doing === 'shut';

/**
 * One picture of it. True for the one in which they are to be put where they
 * are going, which is never the first black one: that has to have been seen.
 */
export function stepBlink(blink: Blink, dt: number): boolean {
  const step = Math.min(LONGEST_S, Math.max(0, dt));
  switch (blink.doing) {
    case 'open':
      return false;
    case 'closing':
      blink.shut = Math.min(1, blink.shut + step / CLOSES_S);
      if (blink.shut === 1) blink.doing = 'shut';
      return false;
    case 'shut':
      blink.doing = 'opening';
      return true;
    case 'opening':
      blink.shut = Math.max(0, blink.shut - step / OPENS_S);
      if (blink.shut === 0) blink.doing = 'open';
      return false;
  }
}

/**
 * Where along the trail they are, of the way in: 0 at the far end, 1 by the fire.
 *
 * Three places they stand in and look, and not a walk. The one they set off
 * from, with the fire a light between the trees; and two on the way.
 */
export function standsOnTheWay(walked: number): number {
  if (walked <= 0) return 0;
  return walked < 0.5 ? 0.42 : 0.76;
}
