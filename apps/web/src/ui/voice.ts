/**
 * One voice at a time, and nothing said that can be seen.
 *
 * Four of them can have something to say: the campsite, a sound, what is in
 * their hands, and the hint about what to press. Each had been cut to a line or
 * two and each had a plate of its own, so there were four up at once with a
 * stone in hand, and three over the stars.
 *
 * One of them is on the screen now. The others are in the page all the same,
 * for anybody who is having it read to them (§12), and have their turn when
 * whoever is speaking has done.
 */

export type Speaker = 'notice' | 'heard' | 'hint' | 'doing';

export interface Voices {
  /** What they asked for, or what came of something they did. */
  readonly notice: string | null;
  /** A sound, for somebody who did not hear it. */
  readonly heard: string | null;
  /** What to press. Null once they know. */
  readonly hint: string | null;
  /** How it is going, for somebody who has been told how it is done. */
  readonly doing: string | null;
  /** The hint is for the next two seconds, and no good after them. */
  readonly urgent: boolean;
}

/** Whose turn it is. */
export function whoSpeaks({ notice, heard, hint, doing, urgent }: Voices): Speaker | null {
  if (hint && urgent) return 'hint';
  if (notice) return 'notice';
  if (heard) return 'heard';
  if (hint) return 'hint';
  return doing ? 'doing' : null;
}

/**
 * How long a hint is on the screen for, in all, ever.
 *
 * Long enough to have been read a few times over. After that they have had it,
 * this evening and any other, and it is among the keys in the settings.
 */
export const HINT_MS = 12_000;
/** Somebody who has been at one step of it for this long has forgotten how it goes. */
export const STUCK_MS = 15_000;
/** A step that was done while it was still being explained has been explained. */
export const READ_MS = 1000;

/** What to press, and what that does. Or only something to say. */
export interface Sign {
  readonly press: string | null;
  readonly does: string;
}

/**
 * A hint as the signs it is made of: `{H} clap {hold H} call`.
 *
 * What is in braces is drawn as the key it is, or as what a finger does. They
 * were sentences, "H claps your hands. Hold it, and it is your voice.", and a
 * screen that says three of those over an evening is a screen full of words.
 */
export function signsOf(hint: string): readonly Sign[] {
  return hint
    .split(/(?=\{)/)
    .map((part): Sign => {
      const [, press, does] = /^\{([^}]+)\}(.*)$/.exec(part) ?? [];
      return press === undefined ? { press: null, does: part.trim() } : { press, does: does!.trim() };
    })
    .filter(({ press, does }) => press !== null || does !== '');
}

/** The keys that have a picture on them, by what they are called. */
const PICTURED: Readonly<Record<string, string>> = { arrows: '←↑↓→', up: '↑', down: '↓', 'up and down': '↑↓', 'left and right': '←→' };
export const onTheKey = (press: string): string => PICTURED[press] ?? press;

/** What a finger does, as against a key, which is a thing with an edge round it. */
const BY_HAND = /^(tap|hold|drag|slide|swipe|pull|let go|sideways|stop)\b(?! [A-Z])/;
export const isByHand = (press: string): boolean => BY_HAND.test(press);

/** What is said between one of them and the next. What comes before the first is often a sentence, and that has its own full stop. */
export const between = ({ does }: Sign): string => (/[.!?]$/.test(does) ? ' ' : ', ');

/** The same as it is read out. */
export const readOut = (hint: string): string =>
  signsOf(hint)
    .map((sign, i, all) => [sign.press, sign.does].filter(Boolean).join(' ') + (i + 1 < all.length ? between(sign) : ''))
    .join('');

/** A line that goes away by itself: how long it has been up, and how long ago it came. */
export interface GoingBy {
  readonly text: string;
  readonly shownS: number;
  readonly ageS: number;
}

/** Up for this long, seconds, or for as long as it takes to read, since some of them are what a friend has typed. */
const [UP_FOR_S, A_LETTER_S] = [2.6, 0.07];
const upFor = (text: string): number => Math.max(UP_FOR_S, text.length * A_LETTER_S);
/** One that has still not had its turn this long after that is about something that is over. */
const LATE_BY_S = 7;

/** A step later. Null once it has gone by. `waits` is that somebody else is speaking, which is not time it has had. */
export function goesBy(last: GoingBy | null, text: string | null, dt: number, waits = false): GoingBy | null {
  if (text === null) return null;
  const { shownS, ageS } = last?.text === text ? last : { shownS: 0, ageS: 0 };
  const next = { text, shownS: shownS + (waits ? 0 : dt), ageS: ageS + dt };
  return next.shownS > upFor(text) || next.ageS > upFor(text) + LATE_BY_S ? null : next;
}

/** Something a campsite has to say for itself, and nobody has asked for. */
export interface Aside {
  /** Which one it is, so that it is not said again. */
  readonly what: string;
  readonly words: string;
  /** It is about what is on its way. So it does not wait as long, or for the one before it. */
  readonly soon?: boolean;
  /** It is about what they did, and goes before anything that is only about the place. */
  readonly theirs?: boolean;
}

/** Nobody has said anything for this long, and they have been still for this long, seconds. */
const [QUIET_S, STILL_S] = [4, 3];
/** And it is this long since the last of them. */
const APART_S = 45;
/** What was true when it came up may not be by now. */
const [GOOD_FOR_S, SOON_FOR_S] = [60, 30];

/**
 * What a campsite says by itself, a line at a time and not on top of anything.
 *
 * Each was said at the moment it became true. They become true together: the
 * wind, the cold and what the pit looks like were all of them in the first
 * quarter of a minute, over the hint about how to walk, and the last of them to
 * come was the only one anybody read. So they wait for a moment when nothing
 * else is being said and somebody is just standing there, and what does not get
 * one is not said. There is another evening.
 *
 * Nor is it one of those while there is something going on to look at: in the
 * middle of a whole storm is not when to be told that it gets cold by the river.
 */
export class Asides {
  private waiting: { readonly aside: Aside; waitedS: number }[] = [];
  private quietS = 0;
  private sinceS = APART_S;

  add(aside: Aside): void {
    if (aside.words !== '' && !this.waiting.some(({ aside: { what } }) => what === aside.what)) this.waiting.push({ aside, waitedS: 0 });
  }

  /** What that was about has come or gone, and it is too late to say it. */
  drop(what: string): void {
    this.waiting = this.waiting.filter(({ aside }) => aside.what !== what);
  }

  /** A step later. What there is to say, if this is the moment for it. While something takes place that is only what is about that, or about what is on its way. */
  next(dt: number, speaking: boolean, stillS: number, takesPlace = false): Aside | null {
    this.quietS = speaking ? 0 : this.quietS + dt;
    this.sinceS += dt;
    for (const one of this.waiting) one.waitedS += dt;
    this.waiting = this.waiting.filter(({ aside, waitedS }) => waitedS < (aside.soon ? SOON_FOR_S : GOOD_FOR_S));
    if (this.quietS < QUIET_S || stillS < STILL_S) return null;
    const ready = this.waiting.filter(({ aside }) => aside.soon || (!takesPlace && this.sinceS >= APART_S));
    const one = ready.find(({ aside }) => aside.soon) ?? ready.find(({ aside }) => aside.theirs) ?? ready[0];
    if (!one) return null;
    this.quietS = this.sinceS = 0;
    this.waiting = this.waiting.filter((other) => other !== one);
    return one.aside;
  }
}
