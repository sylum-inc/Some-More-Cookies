/**
 * A book in a tin under a flat stone, that whoever gets this far writes in.
 *
 * It has a name, a date and a line of weather on every page, and it goes back a
 * long way. Turn back through it and they are all there. On the page after the
 * last of them there is nothing, and there is a pencil: the date and the sky go
 * down by themselves, in your own hand, and what you put under that is yours.
 *
 * It stays. What was drawn here is in the book the next time, and some nights
 * somebody has been since, and has turned back a page and seen it.
 */

import { clamp } from './math.js';
import type { Rng } from './rng.js';

/** One page of it, in dots of the pencil. */
export const PAGE = { wide: 124, tall: 140 } as const;
/** And as much of a page as there is to draw on, under the date. */
export const ROOM = { left: 8, top: 26, wide: 108, tall: 104 } as const;

/** Whose writing it is. The last of them is whoever is holding the pencil. */
export type Handwriting = 'pencil' | 'pen' | 'ink' | 'capitals' | 'yours';

/** What somebody put, as a campsite's own file has it. */
export interface RegisterLine {
  /** The day, as they wrote it. Left out for somebody who has only just been: they have a day of their own. */
  readonly when?: string;
  readonly says: string;
  readonly by?: string;
  readonly hand: Handwriting;
  /** They drew what is in front of them as well. 0..1 how well. */
  readonly drew?: number;
}

export interface RegisterBook {
  /** Everybody there was before anybody here was, the oldest first. */
  readonly pages: readonly RegisterLine[];
  /** Whoever comes by between one visit and the next. */
  readonly since: readonly (RegisterLine & { readonly id: string })[];
  /** And the one who has something to say to somebody who has drawn in it. */
  readonly answer: RegisterLine;
}

export type RegisterEntry =
  | { readonly from: 'before'; readonly line: RegisterLine }
  | { readonly from: 'since' | 'answer'; readonly line: RegisterLine; readonly id: string; readonly at: number }
  /** `sky` is what it was doing, and `marks` is a dot to a bit, across and then down. */
  | { readonly from: 'you'; readonly at: number; readonly sky: string; readonly marks: Uint8Array };

/** What is kept of it from one visit to the next. Everything else is printed in the campsite's file. */
export type RegisterMemory = readonly (
  | { readonly from: 'since' | 'answer'; readonly id: string; readonly at: number }
  | { readonly from: 'you'; readonly at: number; readonly sky: string; readonly marks: string }
)[];

export type RegisterEvent =
  | { readonly kind: 'opened' | 'shut'; readonly at: number }
  | { readonly kind: 'turned'; readonly at: number; readonly page: number; readonly by: number }
  /** The first touch of the pencil on a clean page. `ever` is that there was nothing of theirs in it before. */
  | { readonly kind: 'signed'; readonly at: number; readonly ever: boolean };

export interface RegisterState {
  readonly entries: RegisterEntry[];
  /** The page in front of them, or null for a book in a tin. One past the last of them is a clean one. With two in front of them it is the right-hand one. */
  page: number | null;
  /** How many of its pages they have room to see at once. */
  across: 1 | 2;
  /** Which of the pages somebody has drawn on have been in front of them tonight. */
  readonly drawings: Set<number>;
  /** Where the point of the pencil is on that, and whether it is on the paper. Null for a pencil in a tin. */
  pencil: { x: number; y: number; down: boolean } | null;
  /** Which way a key is taking it, -1 to 1. */
  readonly push: { across: number; up: number };
  /** Dots a second it is going, on the paper. What it sounds like is this. */
  drawing: number;
  /** How far it has gone on it since the last step, whoever it was that took it there. */
  drawn: number;
  /** How many times tonight there has been a new mark. Anything that draws the page looks here. */
  marked: number;
  elapsed: number;
  events: RegisterEvent[];
}

export interface RegisterVisit {
  /** The time now, and how long ago they were last here if they ever were, for the days people came on. */
  readonly now: number;
  readonly hoursAway: number | null;
  /** How many have been since, if any could have been. */
  readonly many: number;
}

/** Nobody has walked up here and gone down again in less than this. */
const SOMEBODY_COULD_HAVE_BEEN_H = 9;
/** To somebody who has never been here, the last of them were about this long ago. */
const NEW_HERE_H = 24 * 26;
/** Dots a second, for a key. */
const BY_KEY = 46;
/** As many of their own as are kept. Nobody has got here this often. */
const KEPT_OF_YOURS = 40;
const HOUR_MS = 3_600_000;

const bytes = Math.ceil((ROOM.wide * ROOM.tall) / 8);

/** Whether that is something that was put away here. It has been on somebody's own device since, and a page that cannot be read is a page short, and not a campsite that does not open. */
const isKept = (kept: RegisterMemory[number] | null | undefined): kept is RegisterMemory[number] =>
  kept !== null && typeof kept === 'object' && Number.isFinite(kept.at) && (kept.from === 'you' ? typeof kept.sky === 'string' && typeof kept.marks === 'string' : typeof kept.id === 'string');

export function createRegister(book: RegisterBook, put: RegisterMemory, { now, hoursAway, many }: RegisterVisit, rng: Rng): RegisterState {
  const memory = put.filter(isKept);
  const entries: RegisterEntry[] = book.pages.map((line) => ({ from: 'before', line }));
  for (const kept of memory) {
    if (kept.from === 'you') entries.push({ ...kept, marks: unpacked(kept.marks) });
    else {
      const line = kept.from === 'answer' ? book.answer : book.since.find(({ id }) => id === kept.id);
      // A page that has gone from the campsite's file has gone from the book.
      if (line) entries.push({ ...kept, line });
    }
  }
  const away = hoursAway ?? NEW_HERE_H;
  if (away >= SOMEBODY_COULD_HAVE_BEEN_H) {
    const been = new Set(memory.map((kept) => (kept.from === 'since' ? kept.id : '')));
    const others = book.since.filter(({ id }) => !been.has(id));
    const came: { id: string; line: RegisterLine; from: 'since' | 'answer' }[] = [];
    // Whoever has drawn in it is answered once, and by the time they are next here.
    if (memory.some(({ from }) => from === 'you') && !memory.some(({ from }) => from === 'answer')) came.push({ from: 'answer', id: 'answer', line: book.answer });
    for (let i = Math.min(Math.round(many), others.length); i > 0; i--) {
      const [line] = others.splice(rng.int(0, others.length - 1), 1);
      if (line) came.push({ from: 'since', id: line.id, line });
    }
    // Some time while nobody here was, and one after another. The answer is to the last thing in it.
    const days = came.map(() => now - away * HOUR_MS * rng.range(0.08, 0.92)).sort((a, b) => a - b);
    came.forEach((one, i) => entries.push({ ...one, at: days[i]! }));
  }
  return { entries, page: null, across: 2, drawings: new Set(), pencil: null, push: { across: 0, up: 0 }, drawing: 0, drawn: 0, marked: 0, elapsed: 0, events: [] };
}

/** How many pages there are to turn to. Once they have begun one there is no other clean one tonight. */
export const pagesOf = (register: RegisterState): number => register.entries.length + (register.marked > 0 ? 0 : 1);

/** Whether that page is the one a pencil can be put to: the last there is, clean or begun tonight. */
export const canDrawOn = (register: RegisterState, page: number | null = register.page): boolean => page !== null && page === pagesOf(register) - 1;

/**
 * Which side of the book a page is on.
 *
 * The clean one is on the right, where the hand with the pencil in it is, and
 * the rest go back from there by turns. So the first page of all is on whichever
 * side that makes it, and what is across from it may be the inside of the cover.
 */
export const isOnTheRight = (register: RegisterState, page: number): boolean => (pagesOf(register) - 1 - page) % 2 === 0;

/** How many leaves went over for that: none, when it was only from one side of the book to the other. */
export function leavesTurned(register: RegisterState, { page, by }: { readonly page: number; readonly by: number }): number {
  const right = (one: number): number => (isOnTheRight(register, one) ? one : one + 1);
  return Math.abs(right(page) - right(page - by)) / 2;
}

/** Seconds it takes them to put down the day and the sky. */
export const WRITTEN_S = 1.3;

/** The pages in front of them, from the left. Null for the inside of the cover, and nothing at all in a tin. */
export function pagesOpen(register: RegisterState): (number | null)[] {
  const { page, across } = register;
  if (page === null) return [];
  return across === 1 ? [page] : [page > 0 ? page - 1 : null, page];
}

/** What they have had in front of them. */
function look(register: RegisterState): void {
  for (const page of pagesOpen(register)) {
    const entry = page === null ? undefined : register.entries[page];
    if (entry && entry.from !== 'you' && entry.line.drew !== undefined) register.drawings.add(page!);
  }
}

/** Out of the tin, and open at the last thing anybody wrote. */
export function openRegister(register: RegisterState): boolean {
  if (register.page !== null) return false;
  const last = pagesOf(register) - 1;
  // With both in front of them that is the left-hand one, and there is a clean one beside it.
  register.page = register.across === 2 || register.marked > 0 ? last : Math.max(0, last - 1);
  register.events.push({ kind: 'opened', at: register.elapsed });
  look(register);
  return true;
}

/** Tells it how many pages there is room for, which on a phone is one. Turned on its side with the book open, it is still open there. */
export function seePages(register: RegisterState, across: 1 | 2): void {
  if (register.across === across) return;
  register.across = across;
  if (register.page === null) return;
  if (across === 2 && !isOnTheRight(register, register.page)) register.page += 1;
  look(register);
}

export function shutRegister(register: RegisterState): void {
  if (register.page === null) return;
  Object.assign(register, { page: null, pencil: null, drawing: 0 });
  pushPencil(register, 0, 0);
  register.events.push({ kind: 'shut', at: register.elapsed });
}

/** Back through it, or on. False at either end of it. */
export function turnPage(register: RegisterState, by: number): boolean {
  if (register.page === null) return false;
  const { across } = register;
  const last = pagesOf(register) - 1;
  const page = clamp(register.page + Math.round(by) * across, across === 2 ? last % 2 : 0, last);
  if (page === register.page) return false;
  const turned = page - register.page;
  Object.assign(register, { page, pencil: null, drawing: 0 });
  pushPencil(register, 0, 0);
  register.events.push({ kind: 'turned', at: register.elapsed, page, by: turned });
  look(register);
  return true;
}

/** Holds the pencil over that dot of the room there is, or puts it to the paper there. */
export function holdPencil(register: RegisterState, x: number, y: number, down: boolean, tonight: { readonly now: number; readonly sky: string }): boolean {
  if (!canDrawOn(register)) return false;
  const to = { x: clamp(x, 0, ROOM.wide - 1), y: clamp(y, 0, ROOM.tall - 1), down };
  const from = register.pencil;
  register.pencil = to;
  if (!down) return true;
  if (register.marked === 0) {
    const ever = !register.entries.some((entry) => entry.from === 'you');
    register.entries.push({ from: 'you', at: tonight.now, sky: tonight.sky, marks: new Uint8Array(bytes) });
    register.events.push({ kind: 'signed', at: register.elapsed, ever });
  }
  // Theirs from tonight is always the last.
  const theirs = register.entries[register.entries.length - 1];
  if (theirs?.from === 'you') draw(theirs.marks, from?.down ? from : to, to);
  if (from?.down) register.drawn += Math.hypot(to.x - from.x, to.y - from.y);
  register.marked += 1;
  return true;
}

/** Up off the paper, and still in their hand. */
export function liftPencil(register: RegisterState): void {
  if (register.pencil) register.pencil.down = false;
  register.drawing = 0;
}

/** Which way a key is taking it, for as long as that is down. */
export function pushPencil(register: RegisterState, across: number, up: number): void {
  register.push.across = clamp(across, -1, 1);
  register.push.up = clamp(up, -1, 1);
}

export function stepRegister(register: RegisterState, dt: number, tonight: { readonly now: number; readonly sky: string }): void {
  register.elapsed += dt;
  const { pencil, push } = register;
  if (pencil && (push.across !== 0 || push.up !== 0)) {
    const far = (BY_KEY * dt) / Math.max(1, Math.hypot(push.across, push.up));
    holdPencil(register, pencil.x + push.across * far, pencil.y - push.up * far, pencil.down, tonight);
  }
  const went = register.pencil?.down ? register.drawn / dt : 0;
  register.drawn = 0;
  register.drawing += (Math.max(went, register.drawing * 0.5) - register.drawing) * Math.min(1, dt * 18);
}

/** A line from one dot to another, one dot thick and a second one where it goes slowly, which is what a blunt pencil does. */
function draw(marks: Uint8Array, from: { x: number; y: number }, to: { x: number; y: number }): void {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const blunt = Math.hypot(dx, dy) < 2.5;
  for (let i = 0; i <= steps; i++) {
    const [x, y] = [Math.round(from.x + (dx * i) / steps), Math.round(from.y + (dy * i) / steps)];
    mark(marks, x, y);
    if (blunt) mark(marks, x + 1, y);
  }
}

function mark(marks: Uint8Array, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= ROOM.wide || y >= ROOM.tall) return;
  const i = y * ROOM.wide + x;
  marks[i >> 3]! |= 1 << (i & 7);
}

/** Whether there is any pencil on that dot. */
export function isMarked(marks: Uint8Array, x: number, y: number): boolean {
  const i = y * ROOM.wide + x;
  return ((marks[i >> 3] ?? 0) & (1 << (i & 7))) !== 0;
}

/** What there is to remember of it, or nothing if nobody has been and nothing was written. */
export function bankRegister({ entries }: RegisterState): RegisterMemory {
  const kept: RegisterMemory[number][] = [];
  for (const entry of entries) {
    if (entry.from === 'before') continue;
    if (entry.from === 'you') kept.push({ from: 'you', at: entry.at, sky: entry.sky, marks: packed(entry.marks) });
    else kept.push({ from: entry.from, id: entry.id, at: entry.at });
  }
  let spare = kept.filter(({ from }) => from === 'you').length - KEPT_OF_YOURS;
  return kept.filter(({ from }) => from !== 'you' || spare-- <= 0);
}

/*
 * Marks as text: nothing but the paper is most of a page, so a run of empty
 * bytes is a count of them. Written out here because the simulation has no
 * browser to ask for base64.
 */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function packed(marks: Uint8Array): string {
  let out = '';
  for (let i = 0; i < marks.length; ) {
    let empty = 0;
    while (i + empty < marks.length && marks[i + empty] === 0) empty++;
    if (empty > 1) {
      out += `.${empty.toString(36)}.`;
      i += empty;
      continue;
    }
    const byte = marks[i++]!;
    out += DIGITS[byte >> 6]! + DIGITS[byte & 63]!;
  }
  return out;
}

function unpacked(text: string): Uint8Array {
  const marks = new Uint8Array(bytes);
  let at = 0;
  for (let i = 0; i < text.length && at < bytes; ) {
    if (text[i] === '.') {
      const end = text.indexOf('.', i + 1);
      const empty = parseInt(text.slice(i + 1, end), 36);
      // Whatever this is, it was not written here.
      if (end < 0 || !(empty > 0)) break;
      at += empty;
      i = end + 1;
      continue;
    }
    const [high, low] = [DIGITS.indexOf(text[i]!), DIGITS.indexOf(text[i + 1] ?? '')];
    if (high < 0 || high > 3 || low < 0) break;
    marks[at++] = (high << 6) | low;
    i += 2;
  }
  return marks;
}

export function drainRegisterEvents(register: RegisterState): RegisterEvent[] {
  const { events } = register;
  if (events.length > 0) register.events = [];
  return events;
}
