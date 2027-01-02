/**
 * A book in a tin, and everybody who has been here.
 *
 * "A pencil and a book under the capstone. Names, dates, weather, one drawing of
 * the headwall, and a line of handwriting you are fairly sure you recognise."
 */

import { describe, expect, it } from 'vitest';
import {
  PAGE,
  PUT_BACK,
  ROOM,
  Rng,
  arrive,
  bankRegister,
  canCallOut,
  canDrawOn,
  createPlayer,
  createRegister,
  createRitual,
  createWorld,
  drainRegisterEvents,
  holdPencil,
  isMarked,
  isOnTheRight,
  isReading,
  liftPencil,
  offered,
  openRegister,
  pagesOf,
  pagesOpen,
  pushPencil,
  putBackRegister,
  seePages,
  setPresence,
  shutRegister,
  stepRegister,
  stepRitual,
  takeOutRegister,
  turnPage,
  vec3,
  writeInRegister,
  type RegisterBook,
  type RegisterEntry,
  type RegisterMemory,
  type RegisterState,
  type RitualOptions,
  type RitualState,
  type SecretDefinition,
} from '../src/index.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-10-03T21:00:00Z');
const TONIGHT = { now: NOW, sky: 'Clear. Cold.' };

const BOOK: RegisterBook = {
  pages: [
    { when: '1957', says: 'First.', by: 'H.', hand: 'ink' },
    { when: '1964', says: '', by: 'E.V.', hand: 'pencil', drew: 0.1 },
    { when: '1973', says: '', by: 'E.V.', hand: 'pencil', drew: 0.4 },
    { when: '1979', says: 'Nearly sure I have been here before.', hand: 'yours' },
    { when: '1986', says: '', by: 'E.V.', hand: 'pencil', drew: 0.7 },
  ],
  since: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, says: `It was ${id}.`, by: id, hand: 'pen' as const })),
  answer: { says: 'You draw, then.', by: 'E.V.', hand: 'pencil', drew: 1 },
};

const register = ({ memory = [], hoursAway = null, many = 0, seed = 'one', book = BOOK }: { memory?: RegisterMemory; hoursAway?: number | null; many?: number; seed?: string; book?: RegisterBook } = {}): RegisterState =>
  createRegister(book, memory, { now: NOW, hoursAway, many }, new Rng(seed));
const says = (entry: RegisterEntry | undefined): string => (entry === undefined ? '' : entry.from === 'you' ? 'you' : entry.line.says || (entry.line.by ?? ''));
const marks = (state: RegisterState): number => {
  const entry = state.entries.at(-1);
  let count = 0;
  if (entry?.from === 'you') for (let y = 0; y < ROOM.tall; y++) for (let x = 0; x < ROOM.wide; x++) count += Number(isMarked(entry.marks, x, y));
  return count;
};
const kinds = (state: RegisterState): string[] => drainRegisterEvents(state).map(({ kind }) => kind);

describe('a book people sign', () => {
  it('comes out open at the last thing anybody wrote, with a clean page across from it', () => {
    const book = register();
    expect(pagesOpen(book)).toEqual([]);
    expect(openRegister(book)).toBe(true);
    expect(openRegister(book), 'which it already is').toBe(false);
    expect(pagesOpen(book)).toEqual([4, 5]);
    expect(says(book.entries[4])).toBe('E.V.');
    expect(canDrawOn(book)).toBe(true);
    shutRegister(book);
    shutRegister(book);
    expect(kinds(book)).toEqual(['opened', 'shut']);
  });

  it('goes back two at a time to the inside of the cover, and on again to the clean page', () => {
    const book = register();
    openRegister(book);
    expect(turnPage(book, 1), 'there is nothing after a clean one').toBe(false);
    const seen = [pagesOpen(book)];
    while (turnPage(book, -1)) seen.push(pagesOpen(book));
    expect(seen).toEqual([[4, 5], [2, 3], [0, 1]]);
    while (turnPage(book, 1)) seen.push(pagesOpen(book));
    expect(seen.at(-1)).toEqual([4, 5]);
    expect(kinds(book)).toEqual(['opened', 'turned', 'turned', 'turned', 'turned']);

    // With one more in it, the first of all is across from the cover.
    const longer = register({ hoursAway: 48, many: 1 });
    openRegister(longer);
    while (turnPage(longer, -1));
    expect(pagesOpen(longer)).toEqual([null, 0]);
  });

  it('is one page at a time on a phone, and stays open where it is when that is turned on its side', () => {
    const book = register();
    seePages(book, 1);
    openRegister(book);
    expect(pagesOpen(book), 'the last thing anybody wrote').toEqual([4]);
    expect(canDrawOn(book)).toBe(false);
    expect(turnPage(book, 1)).toBe(true);
    expect(canDrawOn(book)).toBe(true);
    turnPage(book, -3);
    expect(pagesOpen(book)).toEqual([2]);
    expect(isOnTheRight(book, 2)).toBe(false);
    drainRegisterEvents(book);
    seePages(book, 2);
    expect(pagesOpen(book)).toEqual([2, 3]);
    seePages(book, 1);
    expect(pagesOpen(book)).toEqual([3]);
    expect(kinds(book), 'nobody has turned anything').toEqual([]);
    expect(turnPage(book, -99)).toBe(true);
    expect(pagesOpen(book)).toEqual([0]);
  });

  it('knows which of somebody’s drawings they have seen', () => {
    const book = register();
    seePages(book, 1);
    openRegister(book);
    expect([...book.drawings]).toEqual([4]);
    turnPage(book, -1);
    expect([...book.drawings]).toEqual([4]);
    turnPage(book, -1);
    expect([...book.drawings]).toEqual([4, 2]);
    turnPage(book, 2);
    turnPage(book, -2);
    expect(book.drawings.size, 'and not how many times').toBe(2);
  });
});

describe('the pencil', () => {
  it('makes a mark on a clean page and on nothing else', () => {
    const book = register();
    expect(holdPencil(book, 10, 10, true, TONIGHT), 'in the tin').toBe(false);
    openRegister(book);
    turnPage(book, -1);
    expect(holdPencil(book, 10, 10, true, TONIGHT), 'on what somebody else wrote').toBe(false);
    expect(book.entries).toHaveLength(5);
    turnPage(book, 1);
    expect(holdPencil(book, 10, 10, false, TONIGHT)).toBe(true);
    expect(book.entries, 'over it, and not on it').toHaveLength(5);
    holdPencil(book, 10, 10, true, TONIGHT);
    holdPencil(book, 30, 20, true, TONIGHT);
    expect(book.entries).toHaveLength(6);
    expect(book.entries.at(-1)).toMatchObject({ from: 'you', at: NOW, sky: 'Clear. Cold.' });
    const { marks: theirs } = book.entries.at(-1) as Extract<RegisterEntry, { from: 'you' }>;
    for (const [x, y] of [[10, 10], [20, 15], [30, 20]] as const) expect(isMarked(theirs, x, y), `${x},${y}`).toBe(true);
    expect(isMarked(theirs, 40, 40)).toBe(false);
  });

  it('is put down somewhere else without a line from where it was', () => {
    const book = register();
    openRegister(book);
    holdPencil(book, 5, 5, true, TONIGHT);
    liftPencil(book);
    holdPencil(book, 90, 90, true, TONIGHT);
    expect(marks(book)).toBeLessThan(6);
  });

  it('signs it once a night, however much is drawn, and there is no other clean page', () => {
    const book = register();
    openRegister(book);
    const pages = pagesOf(book);
    drainRegisterEvents(book);
    for (let i = 0; i < 30; i++) holdPencil(book, 10 + i, 40, true, TONIGHT);
    expect(drainRegisterEvents(book)).toEqual([expect.objectContaining({ kind: 'signed', ever: true })]);
    expect(pagesOf(book)).toBe(pages);
    expect(pagesOpen(book), 'on the same side of the book as it was').toEqual([4, 5]);
    expect(turnPage(book, 1)).toBe(false);
    turnPage(book, -1);
    turnPage(book, 1);
    expect(canDrawOn(book), 'and it can be gone on with').toBe(true);
    holdPencil(book, 60, 60, true, TONIGHT);
    expect(kinds(book)).toEqual(['turned', 'turned']);
    shutRegister(book);
    openRegister(book);
    expect(pagesOpen(book)).toEqual([4, 5]);
    seePages(book, 1);
    shutRegister(book);
    openRegister(book);
    expect(pagesOpen(book), 'the last thing anybody wrote is theirs').toEqual([5]);
  });

  it('goes where the arrows take it, on the paper or over it, and no further than there is paper', () => {
    const book = register();
    openRegister(book);
    holdPencil(book, 50, 50, false, TONIGHT);
    const go = (across: number, up: number, seconds: number): void => {
      pushPencil(book, across, up);
      for (let t = 0; t < seconds; t += 1 / 60) stepRegister(book, 1 / 60, TONIGHT);
      pushPencil(book, 0, 0);
    };
    go(0, 1, 0.5);
    expect(book.pencil!.y, 'up is up').toBeLessThan(35);
    expect(book.pencil!.x).toBe(50);
    expect(book.marked).toBe(0);
    holdPencil(book, book.pencil!.x, book.pencil!.y, true, TONIGHT);
    go(1, 0, 0.5);
    expect(marks(book)).toBeGreaterThan(15);
    expect(book.drawing, 'and it can be heard').toBeGreaterThan(20);
    go(1, 0, 9);
    expect(book.pencil!.x).toBe(ROOM.wide - 1);
    liftPencil(book);
    for (let i = 0; i < 60; i++) stepRegister(book, 1 / 60, TONIGHT);
    expect(book.drawing).toBeLessThan(1);
  });

  it('can be heard under a finger as well, which goes a good way between one step and the next', () => {
    const book = register();
    openRegister(book);
    holdPencil(book, 10, 40, true, TONIGHT);
    for (let i = 1; i <= 40; i++) {
      // Two steps to every picture, and it is only told where the finger is once for each of those.
      holdPencil(book, 10 + i * 2, 40, true, TONIGHT);
      stepRegister(book, 1 / 60, TONIGHT);
      stepRegister(book, 1 / 60, TONIGHT);
    }
    expect(book.drawing).toBeGreaterThan(30);
    expect(book.drawing).toBeLessThan(140);
    // Held still on the paper it is nothing, and nor is getting there without touching it.
    for (let i = 0; i < 40; i++) stepRegister(book, 1 / 60, TONIGHT);
    expect(book.drawing).toBeLessThan(1);
    liftPencil(book);
    for (let i = 0; i < 40; i++) {
      holdPencil(book, i * 2, 60, false, TONIGHT);
      stepRegister(book, 1 / 60, TONIGHT);
    }
    expect(book.drawing).toBeLessThan(1);
  });

  it('has room under the day and the sky, on the page', () => {
    expect(ROOM.left + ROOM.wide).toBeLessThanOrEqual(PAGE.wide);
    expect(ROOM.top + ROOM.tall).toBeLessThanOrEqual(PAGE.tall);
  });
});

describe('the next time they are there', () => {
  /** A scrawl all over it. */
  const signed = (from = register()): RegisterState => {
    openRegister(from);
    const rng = new Rng('scrawl');
    for (let i = 0; i < 60; i++) holdPencil(from, rng.range(0, ROOM.wide), rng.range(0, ROOM.tall), rng.chance(0.8), TONIGHT);
    return from;
  };
  /** As it is written on the device, and read back. */
  const kept = (book: RegisterState): RegisterMemory => JSON.parse(JSON.stringify(bankRegister(book))) as RegisterMemory;

  it('has what they drew in it, to the dot', () => {
    const was = signed();
    const book = register({ memory: kept(was), hoursAway: 2 });
    expect(book.entries).toEqual(was.entries);
    expect(marks(was)).toBeGreaterThan(400);
    expect(JSON.stringify(kept(was)).length, 'and it does not take up much room').toBeLessThan(ROOM.wide * ROOM.tall * 0.4);
    // Not the page they are on tonight, which is another one.
    openRegister(book);
    expect(pagesOpen(book)).toEqual([5, 6]);
    expect(canDrawOn(book, 5)).toBe(false);
  });

  it('keeps nothing of what is printed in the campsite’s file, and nothing at all if nobody has been', () => {
    expect(bankRegister(register())).toEqual([]);
    expect(kept(signed()).map(({ from }) => from)).toEqual(['you']);
  });

  it('is not put off by a page it cannot read', () => {
    const spoilt = [
      { from: 'you', at: NOW, sky: 'Rain.', marks: '.zz' },
      { from: 'you', at: NOW, sky: 'Rain.', marks: 'A' },
      { from: 'you', at: NOW, sky: 'Rain.', marks: '.1o0o0.!!' },
      { from: 'since', id: 'somebody who has been taken out of it', at: NOW },
    ] as RegisterMemory;
    const book = register({ memory: spoilt, hoursAway: 1 });
    expect(book.entries).toHaveLength(BOOK.pages.length + 3);
  });

  it('has had nobody in it since the same evening, and has after a night', () => {
    const before = BOOK.pages.length;
    expect(register({ hoursAway: 3, many: 4 }).entries).toHaveLength(before);
    const book = register({ hoursAway: 72, many: 3 });
    expect(book.entries).toHaveLength(before + 3);
    const came = book.entries.slice(before) as Extract<RegisterEntry, { from: 'since' }>[];
    expect(new Set(came.map(({ id }) => id)).size).toBe(3);
    const days = came.map(({ at }) => at);
    expect(days, 'one after another').toEqual([...days].sort((a, b) => a - b));
    for (const at of days) {
      expect(at).toBeGreaterThan(NOW - 72 * HOUR);
      expect(at).toBeLessThan(NOW);
    }
    // And somebody who has never been here finds that others have.
    expect(register({ many: 2 }).entries).toHaveLength(before + 2);
  });

  it('never has the same person in it twice, and stops when there is nobody left who would come', () => {
    let memory: RegisterMemory = [];
    for (let night = 0; night < 9; night++) memory = kept(register({ memory, hoursAway: 30, many: 2, seed: `night ${night}` }));
    const ids = memory.map((entry) => (entry.from === 'you' ? '' : entry.id));
    expect([...ids].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('has an answer in it for somebody who draws, once, and never for somebody who does not', () => {
    const answers = (memory: RegisterMemory): number => memory.filter(({ from }) => from === 'answer').length;
    expect(answers(kept(register({ hoursAway: 100, many: 2 })))).toBe(0);
    const memory = kept(signed());
    expect(answers(kept(register({ memory, hoursAway: 2 }))), 'not the same evening').toBe(0);
    const next = register({ memory, hoursAway: 40 });
    expect(next.entries.at(-1)).toMatchObject({ from: 'answer', line: { by: 'E.V.' } });
    // Under what it is an answer to, and before whoever came after that.
    const busy = register({ memory, hoursAway: 40, many: 3 });
    expect(busy.entries.slice(BOOK.pages.length).map(({ from }) => from)).toEqual(['you', 'answer', 'since', 'since', 'since']);
    expect(answers(kept(register({ memory: kept(signed(next)), hoursAway: 400 })))).toBe(1);
  });

  it('forgets the oldest of theirs before it is too much to keep', () => {
    let memory: RegisterMemory = [];
    for (let night = 0; night < 45; night++) {
      const book = register({ memory, hoursAway: 1 });
      openRegister(book);
      holdPencil(book, night, 3, true, TONIGHT);
      memory = kept(book);
    }
    const theirs = register({ memory, hoursAway: 1 }).entries.slice(BOOK.pages.length) as Extract<RegisterEntry, { from: 'you' }>[];
    expect(theirs).toHaveLength(40);
    expect(isMarked(theirs.at(-1)!.marks, 44, 3)).toBe(true);
    expect(isMarked(theirs[0]!.marks, 5, 3)).toBe(true);
  });

  it('is the same twice', () => {
    expect(register({ hoursAway: 72, many: 3 }).entries).toEqual(register({ hoursAway: 72, many: 3 }).entries);
  });
});

describe('at a campsite with one under a stone', () => {
  const TIN = { id: 'boot_cache', label: 'The cache', kind: 'built', note: 'A tin.' } as const;
  const SECRET: SecretDefinition = {
    id: 'the_register',
    title: 'The register',
    discovery: 'Lift the stone.',
    telling: 'Somebody signs it every few years, and gets better at it.',
    channels: ['notes', 'recurring-figures'],
    oneTime: false,
    leavesEvidence: null,
    rarity: 0.55,
    optional: true,
    gatesNothing: true,
  };
  const cirque = ({ book = true, ...over }: Partial<RitualOptions> & { book?: boolean } = {}): RitualState => {
    const ritual = createRitual({
      campsiteSeed: 'hollow',
      environmentId: 'meltwater_cirque',
      startWindow: 'deep-night',
      now: NOW,
      world: { landmarks: [TIN], secrets: [SECRET], ...(book ? { register: { ...BOOK, at: TIN.id, tells: SECRET.id, kept: 'You wrote in the register.' } } : {}) },
      ...over,
    });
    arrive(ritual);
    const { x, z } = ritual.landmarks.find(({ id }) => id === TIN.id)!;
    setPresence(ritual, { position: vec3(x + 0.6, 0, z) });
    stepRitual(ritual);
    return ritual;
  };
  const run = (ritual: RitualState, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) stepRitual(ritual);
  };

  it('is in the tin, and is not another one on a board out in the rocks', () => {
    expect(cirque().curios).toEqual([]);
    expect(cirque().register).not.toBeNull();
    const without = cirque({ book: false });
    expect(without.register).toBeNull();
    expect(without.curios.map(({ secretId }) => secretId)).toEqual([SECRET.id]);
    expect(takeOutRegister(without)).toBe(false);
    expect(writeInRegister(without, 1, 1, true)).toBe(false);
  });

  it('wants them beside it with nothing in their hands', () => {
    const away = cirque();
    setPresence(away, { position: vec3(0.5, 0, 1.8) });
    expect(takeOutRegister(away)).toBe(false);
    const armful = cirque();
    armful.gathering.armful.push({} as never);
    expect(takeOutRegister(armful)).toBe(false);
    const ritual = cirque();
    expect(takeOutRegister(ritual)).toBe(true);
    expect(isReading(ritual)).toBe(true);
    run(ritual, 0.1);
    expect(ritual.registerEvents.map(({ kind }) => kind)).toEqual(['opened']);
  });

  it('leaves nothing else to do with their hands but put it back, and walking off is that', () => {
    const ritual = cirque();
    const player = createPlayer(vec3(), 0);
    const world = createWorld({ seed: 7, amplitude: 0 });
    takeOutRegister(ritual);
    expect(offered(ritual, player, world)).toBe(PUT_BACK);
    expect(canCallOut(ritual)).toBe(false);
    putBackRegister(ritual);
    expect(offered(ritual, player, world)?.id).not.toBe(PUT_BACK.id);
    takeOutRegister(ritual);
    setPresence(ritual, { position: vec3(1, 0, 1) });
    run(ritual, 0.1);
    expect(isReading(ritual)).toBe(false);
    expect(ritual.registerEvents.at(-1)).toMatchObject({ kind: 'shut' });
  });

  it('writes the day and the sky down for them, and is something to have done the first time ever', () => {
    const ritual = cirque();
    const about = (r: RitualState): string[] => r.traces.filter(({ id }) => id === `wrote-in:${TIN.id}`).map((trace) => JSON.stringify(trace));
    takeOutRegister(ritual);
    run(ritual, 0.1);
    expect(about(ritual)).toHaveLength(0);
    writeInRegister(ritual, 20, 20, true);
    writeInRegister(ritual, 40, 20, true);
    run(ritual, 0.1);
    expect(about(ritual)).toEqual([expect.stringContaining('You wrote in the register.')]);
    const { at, sky } = ritual.register!.entries.at(-1) as Extract<RegisterEntry, { from: 'you' }>;
    expect(at).toBeGreaterThanOrEqual(NOW);
    expect(at).toBeLessThan(NOW + 60_000);
    expect(sky).toMatch(/^\w.*\.$/);

    const again = cirque({ register: bankRegister(ritual.register!), hoursAway: 30 });
    takeOutRegister(again);
    writeInRegister(again, 20, 20, true);
    run(again, 0.1);
    expect(again.registerEvents.map(({ kind }) => kind)).toContain('signed');
    expect(about(again)).toHaveLength(0);
  });

  it('is found out by reading it, once they have seen that it is the same hand', () => {
    const ritual = cirque();
    const found = (): boolean => ritual.discoveryEvents.some((event) => event.kind === 'discovered' && event.secretId === SECRET.id);
    takeOutRegister(ritual);
    run(ritual, 20);
    expect(found(), 'with one of them in front of them').toBe(false);
    turnPage(ritual.register!, -1);
    expect(ritual.register!.drawings.size).toBe(2);
    run(ritual, 13);
    expect(found()).toBe(true);
  });

  it('is found out by somebody who has only just sat down with it', () => {
    const ritual = cirque();
    takeOutRegister(ritual);
    turnPage(ritual.register!, -1);
    run(ritual, 13);
    expect(ritual.wildlife.stillnessSeconds, 'and has not been still for long').toBeLessThan(25);
    expect(ritual.discoveryEvents.map(({ kind }) => kind)).toEqual(['noticing', 'discovered']);
  });

  it('is not found out by somebody who has put it back', () => {
    const ritual = cirque();
    takeOutRegister(ritual);
    turnPage(ritual.register!, -1);
    putBackRegister(ritual);
    run(ritual, 20);
    expect(ritual.discoveryEvents.filter(({ kind }) => kind === 'discovered')).toEqual([]);
  });
});
