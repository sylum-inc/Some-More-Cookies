/**
 * Sitting on the capstone with a book out of a tin.
 *
 * Where they sit for it and what they look at, where the book is held in a
 * picture of any shape, which of its leaves is going over, and what is said.
 * What is in it is the simulation's, and what it looks like is
 * `render/register.ts`.
 */

import {
  canDrawOn,
  isOnTheRight,
  isReading,
  LOCOMOTION,
  outOfFrame,
  PAGE,
  pagesOf,
  pagesOpen,
  ROOM,
  smoothstep,
  vec3,
  type PlayerState,
  type RegisterEntry,
  type RegisterEvent,
  type RegisterState,
  type RitualState,
  type Vec3,
} from '@somemore/sim';
import { CAPSTONE } from '../render/landmarkModels.js';
import { seen, type Said } from './said.js';

/* --- Where they sit ------------------------------------------------------- */

/** What it is under, which is what there is to press. Null for a campsite with no such thing. */
export const registerId = ({ register, options }: RitualState): string | null => (register ? (options.world.register?.at ?? null) : null);

/** The stone it is under is the best seat in the place, and it is part of a wall. */
const SEAT_BY = 'shelter_wall';
/** How high somebody's eyes are, sitting on it, and how far that is in front of the middle of it. */
const EYES_M = 1.26;
const FORWARD_M = 0.1;
/** Clear of the stone, for whoever is about to sit down on it. */
const BESIDE_IT_M = 0.36 + LOCOMOTION.bodyRadius + 0.05;

export interface ReadingSeat {
  /** Where their feet go, which is on the side of it towards the fire. */
  readonly x: number;
  readonly z: number;
  /** Where their head is from there, and which way it looks. */
  readonly head: { readonly x: number; readonly z: number };
  readonly facing: number;
}

/** Looking at what there is to look at, from the seat. Null where nobody has built one. */
export function seatToRead({ landmarks }: Pick<RitualState, 'landmarks'>, towards: number): ReadingSeat | null {
  const wall = landmarks.find(({ id }) => id === SEAT_BY);
  if (!wall) return null;
  const { x, z } = outOfFrame(wall, ...CAPSTONE);
  const out = Math.hypot(x, z);
  return {
    x: x - (x / out) * BESIDE_IT_M,
    z: z - (z / out) * BESIDE_IT_M,
    head: { x: x + Math.cos(towards) * FORWARD_M, z: z + Math.sin(towards) * FORWARD_M },
    facing: towards,
  };
}

/** Where their head goes, given how high the ground is under the stone. */
export const headAtSeat = ({ head }: ReadingSeat, groundY: number, into: Vec3 = vec3()): Vec3 => Object.assign(into, { x: head.x, y: groundY + EYES_M, z: head.z });

/** Whether that is round to the left of somebody sitting there. */
export const onTheirLeft = ({ head, facing }: ReadingSeat, at: { readonly x: number; readonly z: number }): boolean =>
  // A bearing goes round to the right as it goes up.
  Math.sin(Math.atan2(at.z - head.z, at.x - head.x) - facing) < 0;

/** How far up they look, so that the top of what is there is in the picture and the book is not in front of it: upright, there is more over it. */
const LOOKS_UP = [0.03, 0.1] as const;
/** A point to look at, that way, over the top of the book. */
export function overTheBook({ head, facing }: ReadingSeat, groundY: number, aspect: number): [number, number, number] {
  const far = 20;
  const up = LOOKS_UP[aspect < 1 ? 1 : 0];
  return [head.x + Math.cos(facing) * far, groundY + EYES_M + Math.tan(up) * far, head.z + Math.sin(facing) * far];
}

const fromSeat = (seat: ReadingSeat, { position }: PlayerState): number => Math.hypot(seat.x - position.x, seat.z - position.z);
/** 0..1 how nearly they have got to it. */
export const satDown = (seat: ReadingSeat, player: PlayerState): number => 1 - smoothstep(0.25, 0.8, fromSeat(seat, player));
/** Whether they have got up and gone, and not only not got there yet. */
export const hasLeftSeat = (seat: ReadingSeat, player: PlayerState): boolean => player.moveTarget === null && fromSeat(seat, player) > 0.8;

/* --- Where the book is ---------------------------------------------------- */

/** What the buttons take off the right of the picture, and what is said takes off the left of a wide one. Pixels of the page, not of the picture. */
const BUTTONS_PX = 142;
const WORDS_PX = 415;
/** And with their names on, where they are not the whole way across: so much for what is round what is written, and so much for that. `sm-named` in `ui/styles.ts`. */
const NAMED_PX = [120, 132] as const;
/** From the bottom of an upright picture up to the foot of the book, and up to the top of the buttons, with their names on and without. */
const FOOT_PX = 100;
const OVER_BUTTONS_PX = 254;
const OVER_NAMED_PX = 214;
/** How much of a button is what is written on it, and so how much it grows by. */
const GROWS = 0.5;
/** Text this much larger than usual, and what is handwritten is put in print as well. */
const IN_PRINT = 1.25;
/** Whether what is on a page is also put where everything else is said, for whoever would not be able to read five people's writing at five dots to a letter. */
export const inPrint = (textScale: number, named: boolean): boolean => named || textScale >= IN_PRINT;
/** Past the edges of a page, for its cover. */
const EDGE = 6;
/** In from the side of the picture, for what the picture is in. */
const FRAME = 3;

export interface BookPlace {
  /** How many of its pages there is room for. */
  readonly across: 1 | 2;
  /** Where the middle of it is, dots from the left, with the right-hand page in front of them, and with the left. The same if it is both. */
  readonly middle: { readonly right: number; readonly left: number };
  /** Where its foot is, dots from the top. */
  readonly foot: number;
  /** Whether that puts it at the top of the picture, where what is said would go otherwise. */
  readonly overhead: boolean;
  /** How many dots there are to the left of the page in front of them, for what it says. None, where that goes somewhere else. */
  readonly clear: number;
}

/**
 * Where to hold it, for a picture this many dots across and down, with this
 * many pixels of the page to a dot.
 *
 * Every dot of a page is one of the picture's, so it is always the same number
 * of them and there is only where to put it: as low as it goes, because what
 * there is to draw is over the top of it, and clear of the buttons.
 *
 * `named` is with what the buttons are called written on them. That, or text
 * that is a good deal larger than usual, is somebody who has what the page says
 * in print, and it is a page at a time so that there is somewhere for that.
 */
export function placeBook(wide: number, tall: number, pxPerDot: number, textScale = 1, named = false): BookPlace {
  const dots = (px: number): number => Math.ceil((px * (1 + (Math.max(1, textScale) - 1) * GROWS)) / pxPerDot);
  const upright = wide < tall;
  const print = inPrint(textScale, named);
  const free = wide - (!named ? dots(BUTTONS_PX) : upright ? wide : Math.ceil((NAMED_PX[0] + NAMED_PX[1] * Math.max(1, textScale)) / pxPerDot));
  const both = 2 * (PAGE.wide + EDGE);
  const foot = upright ? tall - Math.round(FOOT_PX / pxPerDot) : tall - Math.round(tall * 0.075);
  if (print && !upright) {
    // Up against the buttons, and the rest of the picture is for what is on it.
    const left = Math.max(FRAME, free - PAGE.wide - EDGE);
    return { across: 1, middle: { right: left, left: left + PAGE.wide }, foot, overhead: false, clear: left };
  }
  if (free >= both && !print) {
    // Clear of what is said as well, if there is that much room, or in the middle.
    const half = PAGE.wide + EDGE;
    const middle = Math.round(Math.max(half, Math.min(free - half, Math.max(wide / 2, upright ? 0 : WORDS_PX / pxPerDot + half))));
    return { across: 2, middle: { right: middle, left: middle }, foot, overhead: false, clear: 0 };
  }
  // It is what there is to draw on that has to be clear of them, and not the whole of the page.
  const beside = !upright || free >= FRAME + ROOM.left + ROOM.wide;
  // A very small one has nowhere beside them, and it goes over the top of them.
  const left = Math.max(FRAME, Math.round(((beside ? free : wide) - PAGE.wide) / 2));
  const over = Math.max(PAGE.tall + 20, tall - dots(named ? OVER_NAMED_PX : OVER_BUTTONS_PX));
  // What is in print goes over the top of the page, and not into what is left beside the buttons.
  return { across: 1, middle: { right: left, left: left + PAGE.wide }, foot: beside ? foot : over, overhead: !beside && !print, clear: 0 };
}

/* --- Its leaves ----------------------------------------------------------- */

/** Seconds a leaf takes to go over, and one of several does. */
const LEAF_S = 0.46;
const RIFFLED_S = 0.2;
/** Not more leaves than this, however far through it they are going. */
const RIFFLES = 3;

/** What is on each of the four there can be at once, by number: the left and the right, and the front and back of one that is going over. */
export type Showing = readonly [left: number, right: number, front: number, back: number];

/**
 * The leaves of it, on their way to where it ought to be open.
 *
 * It goes by the page on the right, and the one on the left is always the one
 * before. Less than nothing is the inside of the cover.
 */
export class Leaves {
  /** The right-hand page it is lying open at, and the one it will be when what is going over has gone. */
  private at: number;
  private to: number;
  private gone = 1;
  private takes = LEAF_S;
  /** Where they are off to, and how many leaves that is to be done in from here. */
  private bound: number;
  private left = RIFFLES;

  constructor(right: number) {
    this.at = this.to = this.bound = right;
  }

  /** The right-hand page of the two that this one is one of. */
  static openAt(register: RegisterState): number {
    const page = register.page ?? pagesOf(register) - 1;
    return isOnTheRight(register, page) ? page : page + 1;
  }

  /** What there is to paint before the next of them can go. */
  next(right: number): readonly number[] {
    if (this.gone < 1 || right === this.at) return [];
    const to = this.at + this.step(right);
    return [to - 1, to];
  }

  /** On by that long, towards that page. `ready` is that everything `next` said has been painted. */
  go(right: number, dt: number, ready: boolean, atOnce: boolean): void {
    if (atOnce) {
      if (ready || this.at === right) [this.at, this.to, this.gone] = [right, right, 1];
      return;
    }
    if (this.gone < 1) {
      this.gone = Math.min(1, this.gone + dt / this.takes);
      if (this.gone === 1) this.at = this.to;
      return;
    }
    if (right === this.at || !ready) return;
    this.takes = Math.abs(right - this.at) > 2 ? RIFFLED_S : LEAF_S;
    this.to = this.at + this.step(right);
    this.left = Math.max(1, this.left - 1);
    this.gone = Math.min(1, dt / this.takes);
  }

  get showing(): Showing {
    const { at, to } = this;
    if (this.gone >= 1) return [at - 1, at, at, at - 1];
    // Over to the left is on, and what was under it on the right is what there is there now.
    return to > at ? [at - 1, to, at, to - 1] : [to - 1, at, to, at - 1];
  }

  /** How far over that one is: 0 is flat on the right and 1 on the left. Null if there is none. */
  get over(): number | null {
    if (this.gone >= 1) return null;
    const eased = this.gone * this.gone * (3 - 2 * this.gone);
    return this.to > this.at ? eased : 1 - eased;
  }

  private step(right: number): number {
    if (right !== this.bound) [this.bound, this.left] = [right, RIFFLES];
    const pairs = Math.abs(right - this.at) / 2;
    return Math.sign(right - this.at) * 2 * Math.ceil(pairs / this.left);
  }
}

/* --- A finger on it ------------------------------------------------------- */

/** Further across than this and it was a swipe, in dots. */
const SWIPED = 12;

/**
 * Which way a finger that went down there and came up here has turned it: back
 * is -1, on is 1. A swipe takes the page along with it, and a tap is on the
 * side of the book to go to.
 */
export function turnedBy(down: number, up: number, across: 1 | 2, onTheRight: boolean): -1 | 1 {
  if (Math.abs(up - down) > SWIPED) return up > down ? -1 : 1;
  // Both of them, and it is which one. One, and it is which half of it.
  const middle = across === 2 ? 0 : onTheRight ? PAGE.wide / 2 : -PAGE.wide / 2;
  return down < middle ? -1 : 1;
}

/** Where the arrows take the pencil from, in what there is to draw on: about where the left-hand end of a mountain would go. */
export const BEGINS = [10, 58] as const;

/* --- What is said --------------------------------------------------------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The day, as anybody would put it at the top of a page: and the year, if it was not this one. */
export function dayOf(at: number, now: number): string {
  const [day, today] = [new Date(at), new Date(now)];
  const year = day.getFullYear() === today.getFullYear() ? '' : ` ${day.getFullYear()}`;
  const month = MONTHS[day.getMonth()]!;
  // September and a year is more than there is room for.
  return `${day.getDate()} ${year ? month.slice(0, 3) : month}${year}`;
}

/** One page of it, for somebody who is being read to. */
function aloud(entry: RegisterEntry | undefined, now: number): string {
  if (!entry) return 'A clean page.';
  if (entry.from === 'you') return `${dayOf(entry.at, now)}. ${entry.sky} In your own hand, and what you drew under it.`;
  const { when, says, by, drew } = entry.line;
  const words = [when ?? dayOf((entry as { at: number }).at, now), says, ...(drew !== undefined ? ['A drawing of the headwall'] : []), ...(by !== undefined ? [by] : [])];
  return words.filter(Boolean).map((word) => (/[.!?]$/.test(word) ? word : `${word}.`)).join(' ');
}

/** What is open in front of them, in words, or nothing if it is in the tin. */
export function readAloud({ register, options, elapsed }: RitualState): string {
  if (!register) return '';
  const now = options.now + elapsed * 1000;
  return pagesOpen(register)
    .map((page) => (page === null ? 'The inside of the cover.' : aloud(register.entries[page], now)))
    .join(' ');
}

/** What to do with it: once, and then nothing, because they are reading. Null if they have not got it out. */
export function hintAtRegister(ritual: RitualState, keys: boolean): string | null {
  const { register, registerEvents } = ritual;
  if (!register || !isReading(ritual)) return null;
  const turned = registerEvents.some(({ kind }) => kind === 'turned');
  if (register.marked > 0) return turned ? '' : keys ? '{A D} turn the pages' : '{swipe} turn the pages';
  if (canDrawOn(register) && register.pencil) return keys ? '{hold H} draw {arrows} move it' : '';
  if (turned) return canDrawOn(register) ? (keys ? '{H} pick up the pencil' : 'The clean page is yours to draw on.') : '';
  return keys ? '{A D} turn the pages {H} pencil' : '{swipe} turn the pages';
}

export function saidOfRegister(event: RegisterEvent): Said | null {
  switch (event.kind) {
    case 'opened':
      return seen('the lid comes off with a squeak. The book is dry');
    case 'signed':
      return seen('you put down the day, and the sky');
    case 'shut':
      return seen('you put it back, with the lid on tight');
    default:
      return null;
  }
}
