/**
 * The book in the tin at Meltwater Cirque: whether what is written in it fits,
 * whose writing it is, what was drawn, where they sit with it, and where it is
 * in a picture of any shape.
 *
 * "Names, dates, weather, one drawing of the headwall, and a line of handwriting
 * you are fairly sure you recognise."
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment, type SignedPage } from '@somemore/content';
import {
  LOCOMOTION,
  PAGE,
  Rng,
  ROOM,
  WRITTEN_S,
  arrive,
  canDrawOn,
  createRitual,
  describeWeather,
  isOnTheRight,
  liftPencil,
  outOfFrame,
  pagesOf,
  pushPencil,
  putBackRegister,
  seePages,
  setPresence,
  stepRitual,
  takeOutRegister,
  turnPage,
  vec3,
  writeInRegister,
  type Handwriting,
  type RegisterState,
  type RitualState,
  type SkyEvent,
  type WeatherKind,
} from '@somemore/sim';
import { CAPSTONE } from '../src/render/landmarkModels.js';
import { internalRenderSize, QUALITY } from '../src/render/ps1.js';
import { linesOf, widthOf } from '../src/render/handwriting.js';
import { DRAWN, OpenBook, Pages, REGISTER_SHEET, SLOTS, draw, paintPage, pencilIn, viewOf, type View } from '../src/render/register.js';
import { paintStrip } from '../src/render/skyline.js';
import { whoHasThem, type HandRig, type Lit } from '../src/scene/HandLights.js';
import {
  BEGINS,
  Leaves,
  dayOf,
  hasLeftSeat,
  headAtSeat,
  hintAtRegister,
  inPrint,
  onTheirLeft,
  overTheBook,
  placeBook,
  readAloud,
  registerId,
  saidOfRegister,
  satDown,
  seatToRead,
  turnedBy,
} from '../src/scene/register.js';
import { skylineFor } from '../src/scene/skylines.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, inWords, models } from './camp.js';

const CIRQUE = 'meltwater_cirque';
const NOW = Date.parse('2026-12-21T22:30:00Z');
const HANDS: readonly Handwriting[] = ['pencil', 'pen', 'ink', 'capitals', 'yours'];
const WITH_BOOKS = ENVIRONMENTS.flatMap(({ id, weather, activities }) => activities.flatMap(({ book }) => (book ? [{ id, weather, book }] : [])));
const BOOK = WITH_BOOKS.find(({ id }) => id === CIRQUE)!.book;

function visit(seed = 'camp-night', over: object = {}): RitualState & { register: RegisterState } {
  const environment = getEnvironment(CIRQUE)!;
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: CIRQUE,
    now: NOW,
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
    ...over,
  });
  arrive(ritual);
  ritual.stage = 'at-fire';
  const tin = ritual.landmarks.find(({ id }) => id === registerId(ritual))!;
  setPresence(ritual, { position: vec3(tin.x, 0.9, tin.z) });
  return ritual as RitualState & { register: RegisterState };
}
const views = new Map<string, View>();
function viewAt(seed: string): View {
  const { world, landmarks } = camp(CIRQUE, seed);
  const known = views.get(seed);
  if (known) return known;
  const { what } = paintStrip(skylineFor(CIRQUE, { basin: world.basin, landmarks, seed: world.seed })!.country);
  const made = viewOf(what, world.basin!.bearing);
  views.set(seed, made);
  return made;
}
const pagesFor = (ritual: RitualState & { register: RegisterState }): Pages => new Pages(ritual.register, () => viewAt('camp-night'), (at) => dayOf(at, NOW));

describe('what is written in it', () => {
  it('is somewhere', () => {
    expect(WITH_BOOKS.map(({ id }) => id)).toEqual([CIRQUE]);
  });

  it('is all on the page', () => {
    for (const { id, book } of WITH_BOOKS) {
      const { pages, since, answer } = book;
      const all: readonly (Omit<SignedPage, 'when'> & { readonly when?: string })[] = [...pages, ...since, answer];
      for (const { hand, when, says, by, drew } of all) {
        const what = `${id}: ${when ?? ''} ${says}`;
        const lines = linesOf(hand, says, ROOM.wide);
        for (const line of [...lines, when ?? '', by ?? '']) expect(widthOf(hand, line), what).toBeLessThanOrEqual(ROOM.wide);
        expect(lines.join(' ').replace(/\s+/g, ' '), 'and nothing is left out').toBe(says);
        // Two lines down for the first of it, one for the drawing, and one before whoever it was.
        const down = drew === undefined ? 2 + lines.length + 1 : lines.length + Math.ceil((DRAWN.tall + 10) / 10);
        expect(ROOM.top + (down + 1) * 10, what).toBeLessThanOrEqual(PAGE.tall);
      }
    }
  });

  it('has room for any day there is, and for any sky there could be on it', () => {
    for (let day = 0; day < 366; day++) {
      const at = Date.UTC(2028, 0, 1 + day, 18);
      for (const now of [at, at + 400 * 86_400_000]) for (const hand of HANDS) expect(widthOf(hand, dayOf(at, now)), dayOf(at, now)).toBeLessThanOrEqual(ROOM.wide);
    }
    for (const { weather } of WITH_BOOKS) {
      for (const skyEvent of ['none', ...weather.skyEvents] as SkyEvent[]) {
        for (const kind of Object.keys(weather.weights) as WeatherKind[]) {
          const ritual = visit();
          Object.assign(ritual.weather, { kind, skyEvent, skyShow: skyEvent === 'none' ? 0 : 1, temperatureC: -4 });
          takeOutRegister(ritual);
          turnPage(ritual.register, pagesOf(ritual.register));
          expect(writeInRegister(ritual, 4, 4, true)).toBe(true);
          const theirs = ritual.register.entries.at(-1)!;
          if (theirs.from !== 'you') throw new Error('nothing of theirs in it');
          expect(theirs.sky).toContain(describeWeather(ritual.weather));
          expect(widthOf('yours', theirs.sky), theirs.sky).toBeLessThanOrEqual(ROOM.wide);
        }
      }
    }
  });

  it('has the year on it only when it was not this one', () => {
    expect(dayOf(NOW, NOW)).toBe('21 December');
    expect(dayOf(Date.parse('2025-09-03T12:00:00Z'), NOW)).toBe('3 Sep 2025');
  });

  it('is in their own hand in one place, from long before, and nobody else has it', () => {
    const { pages, since, answer } = BOOK;
    const theirs = pages.filter(({ hand }) => hand === 'yours');
    expect(theirs).toHaveLength(1);
    expect(theirs[0]!.says).toMatch(/been here before/);
    expect(theirs[0]!.by, 'and it is not signed').toBeUndefined();
    expect([...since, answer].every(({ hand }) => hand !== 'yours')).toBe(true);
  });

  it('is in the hand that puts the day down for them', () => {
    // The letters of that page, by where there is ink on it. What is under them is the paper of a different page.
    const inked = (hand: Handwriting, when: string): string => {
      const line = { hand, when, says: '' } as const;
      const page = paintPage({ entry: { from: 'before', line }, age: 0, number: 3, day: '' }, 'right', null);
      return Array.from({ length: 12 * 60 }, (_, i) => (page[((8 + Math.floor(i / 60)) * PAGE.wide + ROOM.left + (i % 60)) * 4]! < 120 ? '#' : '.')).join('');
    };
    expect(inked('yours', '7 December')).toBe(inked('yours', '7 December'));
    for (const hand of HANDS.filter((one) => one !== 'yours')) expect(inked(hand, '7 December'), hand).not.toBe(inked('yours', '7 December'));
  });
});

describe('what was drawn in it', () => {
  /** That, as somebody that good at it draws it, and where the top of it comes to in each column. */
  const drawn = (view: View, good: number): { readonly dots: number; readonly tops: (number | null)[]; readonly out: number } => {
    const marks = new Uint8Array(view.wide * view.tall);
    let out = 0;
    draw((x, y) => (x < 0 || y < 0 || x >= view.wide || y >= view.tall ? out++ : (marks[y * view.wide + x] = 1)), view, good, 0, 0, new Rng(7));
    const tops = Array.from({ length: view.wide }, (_, x) => {
      const y = Array.from({ length: view.tall }, (_, y) => y).find((y) => marks[y * view.wide + x]);
      return y === undefined || y > view.tall - 5 ? null : y;
    });
    return { dots: marks.reduce((sum, one) => sum + one, 0), tops, out };
  };
  const edgeOf = ({ wide, tall, light }: View): number[] => Array.from({ length: wide }, (_, x) => Array.from({ length: tall }, (_, y) => y).find((y) => light[y * wide + x]! >= 0) ?? tall);
  /** How alike the two of them go up and down: 1 for a tracing. */
  const alike = (tops: readonly (number | null)[], edge: readonly number[]): number => {
    const both = tops.flatMap((top, x) => (top === null ? [] : [[top, edge[x]!] as const]));
    const mean = (of: 0 | 1): number => both.reduce((sum, one) => sum + one[of], 0) / both.length;
    const [a, b] = [mean(0), mean(1)];
    const [ab, aa, bb] = both.reduce(([ab, aa, bb], [x, y]) => [ab + (x - a) * (y - b), aa + (x - a) ** 2, bb + (y - b) ** 2], [0, 0, 0]);
    return ab / Math.sqrt(aa * bb);
  };

  it.each(SEEDS)('is what is over the top of the book, at %s, and it gets slightly better each time', (seed) => {
    const view = viewAt(seed);
    const edge = edgeOf(view);
    // There is some sky over it, and there is some of it: neither a wall nor a line along the bottom.
    expect(Math.min(...edge)).toBeGreaterThan(1);
    expect(Math.max(...edge)).toBeLessThan(view.tall * 0.8);
    expect(Math.max(...edge) - Math.min(...edge), 'and it goes up and down').toBeGreaterThan(8);

    const { pages, answer } = BOOK;
    const skill = [...pages, answer].flatMap(({ drew }) => (drew === undefined ? [] : [drew]));
    expect(skill.length).toBeGreaterThanOrEqual(5);
    expect([...skill].sort((a, b) => a - b), 'each of them after the one before').toEqual(skill);
    const all = skill.map((good) => drawn(view, good));
    expect(all.every(({ out }) => out === 0), 'and all of it is inside of what there is for it').toBe(true);
    const like = all.map(({ tops }) => alike(tops, edge));
    expect(like.at(-1)!, 'the last of them is this one').toBeGreaterThan(0.9);
    expect(like.at(-1)!).toBeGreaterThan(like[0]! + 0.1);
    expect(like.at(-1)!).toBeGreaterThan(like[1]!);
    // And the first of them is a mountain, and it is the same one wherever they are.
    const somewhereElse: View = { ...view, light: new Float32Array(view.light.length).fill(-1) };
    expect(all[0]!.tops).toEqual(drawn(somewhereElse, skill[0]!).tops);
    expect(all[1]!.tops).not.toEqual(drawn({ ...view, light: view.light.map((_, i) => view.light[Math.floor(i / view.wide) * view.wide + view.wide - 1 - (i % view.wide)]!) }, skill[1]!).tops);
    // With more in it every time, until there is no more to put in.
    const dots = all.map(({ dots }) => dots);
    for (let i = 1; i < dots.length; i++) expect(dots[i]!, `the ${i + 1}th of them`).toBeGreaterThan(dots[i - 1]! * 0.98);
    expect(dots.at(-1)!).toBeGreaterThan(dots[0]! * 2);
  });

  it('has nothing running off down the sides of it', () => {
    for (const seed of SEEDS) {
      const view = viewAt(seed);
      const marks: [number, number][] = [];
      draw((x, y) => marks.push([x, y]), view, 1, 0, 0, new Rng(3));
      const edge = edgeOf(view);
      const down = (from: number, to: number): number => marks.filter(([x, y]) => x >= from && x < to && y > Math.max(edge[from]!, edge[to - 1]!) + 16 && y < view.tall - 4).length;
      expect(down(0, 2) + down(view.wide - 2, view.wide), seed).toBe(0);
    }
  });
});

describe('sitting there with it', () => {
  it.each(SEEDS)('is on the flat stone, with room to get to it, at %s', (seed) => {
    const { ritual, world, landmarks } = camp(CIRQUE, seed);
    const seat = seatToRead(ritual, world.basin!.bearing)!;
    const wall = landmarks.find(({ id }) => id === 'shelter_wall')!;
    const tin = landmarks.find(({ id }) => id === registerId(ritual))!;
    const stone = outOfFrame(wall, ...CAPSTONE);
    expect(Math.hypot(seat.head.x - stone.x, seat.head.z - stone.z), 'over the stone').toBeLessThan(0.15);
    for (const { id, x, z, radius } of world.obstacles) {
      expect(Math.hypot(seat.x - x, seat.z - z), `their feet are not in ${id}`).toBeGreaterThan(radius + LOCOMOTION.bodyRadius);
    }
    // And they are still at the tin, or it would be put away again as soon as they had it out.
    expect(Math.hypot(seat.x - tin.x, seat.z - tin.z)).toBeLessThan(1.5);
    // What they look at is over the water, and there is more of it in an upright picture.
    const [wide, tall] = [overTheBook(seat, 0, 1.6), overTheBook(seat, 0, 0.5)];
    expect(Math.atan2(wide[2] - seat.head.z, wide[0] - seat.head.x)).toBeCloseTo(Math.atan2(Math.sin(world.basin!.bearing), Math.cos(world.basin!.bearing)), 5);
    expect(tall[1]).toBeGreaterThan(wide[1]);
    const head = headAtSeat(seat, 0.2);
    expect(head.y).toBeGreaterThan(1.2);
    expect(head.y, 'lower than standing up').toBeLessThan(LOCOMOTION.eyeHeight);
    // The fire is on one side of them or on the other, and that is the side the light is on.
    const facing = [Math.cos(seat.facing), Math.sin(seat.facing)] as const;
    expect(onTheirLeft(seat, { x: 0, z: 0 })).toBe(facing[0] * -seat.head.z - facing[1] * -seat.head.x < 0);
  });

  it('is once they have got there, and not when they have gone', () => {
    const { ritual, world } = camp(CIRQUE, 'camp-night');
    const seat = seatToRead(ritual, world.basin!.bearing)!;
    const player = (x: number, z: number, going = false) => ({ position: vec3(x, 1.58, z), moveTarget: going ? vec3() : null }) as never;
    expect(satDown(seat, player(seat.x, seat.z))).toBe(1);
    expect(satDown(seat, player(seat.x + 1, seat.z))).toBe(0);
    expect(hasLeftSeat(seat, player(seat.x + 1, seat.z, true)), 'on their way').toBe(false);
    expect(hasLeftSeat(seat, player(seat.x + 1, seat.z))).toBe(true);
    expect(hasLeftSeat(seat, player(seat.x + 0.1, seat.z))).toBe(false);
  });

  it('is nowhere at all in a place with no such thing', () => {
    const { ritual } = camp('pine_hollow', 'camp-night');
    expect(ritual.register).toBeNull();
    expect(registerId(ritual)).toBeNull();
    expect(seatToRead(ritual, 0)).toBeNull();
    expect(readAloud(ritual)).toBe('');
  });

  it('is with nothing in the tin', () => {
    for (const seed of SEEDS) {
      const { made } = models(CIRQUE, seed).find(({ id }) => id === 'boot_cache')!;
      const position = made.standing().getAttribute('position');
      expect(made.left % 3).toBe(0);
      expect(position.count - made.left, 'a book and a pencil').toBeGreaterThan(30);
      // What is lent is on top of the rest of it, and there is a tin without it.
      const heights = Array.from({ length: position.count }, (_, i) => position.getY(i));
      expect(Math.min(...heights.slice(made.left))).toBeGreaterThan(0.1);
      expect(made.left).toBeGreaterThan(60);
    }
    // Nothing else there has anything that anybody could take.
    expect(models(CIRQUE, 'camp-night').filter(({ made }) => made.left < Infinity).map(({ id }) => id)).toEqual(['boot_cache']);
  });
});

describe('where it is in the picture', () => {
  const SHAPES = [[1280, 800], [1920, 1080], [852, 480], [844, 390], [667, 375], [1024, 768], [768, 1024], [820, 1180], [430, 932], [390, 844], [375, 667], [360, 640], [320, 568]] as const;
  const every = SHAPES.flatMap(([w, h]) => (['low', 'mid', 'high'] as const).flatMap((quality) => [[1, false], [1.4, false], [1.8, false], [1, true], [1.6, true]].map(([textScale, named]) => [w, h, quality, textScale as number, named ? 'with their names on the buttons' : 'with only pictures on them'] as const)));
  /**
   * How far in from the right the buttons come and how far up, in pixels of the
   * page, as they were measured in a browser at each of those sizes of text.
   */
  const buttons = (textScale: number, named: boolean): { readonly inM: number; readonly up: number } =>
    named ? { inM: textScale > 1 ? 299 : 240, up: textScale > 1 ? 269 : 210 } : { inM: 122 + 20 * ((textScale - 1) / 0.4) + 20, up: 228 + 28 * ((textScale - 1) / 0.4) };

  it.each(every)('%i by %i, %s, with its words %d times the size, %s', (w, h, quality, textScale, how) => {
    const named = how === 'with their names on the buttons';
    const { width: wide, height: tall } = internalRenderSize(w, h, QUALITY[quality]);
    const pxPerDot = w / wide;
    const { across, middle, foot, overhead, clear } = placeBook(wide, tall, pxPerDot, textScale, named);
    const taken = buttons(textScale, named);
    const print = inPrint(textScale, named);
    expect(foot).toBeLessThanOrEqual(tall);
    // On the shortest there is, the very top of a page goes off it, where there is nothing written.
    expect(foot - PAGE.tall).toBeGreaterThanOrEqual(-6);
    for (const [one, page] of [['right', 0], ['left', -PAGE.wide]] as const) {
      const left = middle[one] + page;
      expect(left + ROOM.left, `the ${one}-hand page is in it`).toBeGreaterThanOrEqual(0);
      expect(left + ROOM.left + ROOM.wide).toBeLessThanOrEqual(wide);
      // And what there is to read and to draw on is beside the buttons, or it is over the top of them.
      const beside = (left + ROOM.left + ROOM.wide) * pxPerDot <= w - taken.inM + 2;
      const over = (foot - PAGE.tall + ROOM.top + ROOM.tall) * pxPerDot <= h - taken.up + 2;
      // There is nowhere on the smallest of them that is either, with that much written on it.
      if (h >= 640) expect(beside || over, `the ${one}-hand page is clear of the buttons`).toBe(true);
    }
    if (across === 2) expect(middle.left).toBe(middle.right);
    if (print) {
      expect(across, 'a page at a time, for whoever is having it read out').toBe(1);
      expect(overhead).toBe(false);
      // Beside it, on a wide one, there is room for a word or two to a line. With the fewest dots there are to a picture, a page is half of it.
      if (wide >= tall && quality !== 'low') expect((clear * pxPerDot) / (named ? textScale : 1), 'and room for that beside it').toBeGreaterThan(w > 700 ? 140 : 60);
    } else expect(clear).toBe(0);
    if (overhead) {
      expect(wide, 'only upright').toBeLessThan(tall);
      expect(foot - PAGE.tall, 'at the top of it').toBeLessThan(tall * 0.3);
    }
  });

  it('is two pages of it where there is room for two', () => {
    const at = (w: number, h: number) => {
      const { width, height } = internalRenderSize(w, h, QUALITY.mid);
      return placeBook(width, height, w / width);
    };
    expect(at(1280, 800).across).toBe(2);
    expect(at(852, 480).across).toBe(2);
    expect(at(844, 390).across).toBe(2);
    expect(at(390, 844)).toMatchObject({ across: 1, overhead: false });
    expect(at(768, 1024).across).toBe(1);
  });
});

describe('its leaves', () => {
  const goTo = (leaves: Leaves, right: number): { readonly steps: number; readonly went: number; readonly asked: Set<number>; readonly shown: Set<number> } => {
    const [asked, shown] = [new Set<number>(), new Set<number>()];
    let [steps, went, was] = [0, 0, null as number | null];
    for (; steps < 600; steps++) {
      for (const page of leaves.next(right)) asked.add(page);
      leaves.go(right, 1 / 60, true, false);
      for (const page of leaves.showing) shown.add(page);
      if (leaves.over !== null && was === null) went++;
      if (leaves.over !== null) {
        expect(leaves.over).toBeGreaterThanOrEqual(0);
        expect(leaves.over).toBeLessThanOrEqual(1);
      }
      was = leaves.over;
      if (was === null && leaves.showing[1] === right) break;
    }
    return { steps, went, asked, shown };
  };

  it('go over one at a time, or three for however many that is', () => {
    const leaves = new Leaves(17);
    const one = goTo(leaves, 15);
    expect(one.went).toBe(1);
    expect(one.steps / 60).toBeGreaterThan(0.35);
    expect(one.steps / 60).toBeLessThan(0.6);
    expect(leaves.showing.slice(0, 2)).toEqual([14, 15]);
    const all = goTo(leaves, 1);
    expect(all.went).toBeLessThanOrEqual(3);
    expect(all.steps / 60, 'and not much longer about it').toBeLessThan(0.9);
    // Nothing is ever on one of them that has not been painted.
    for (const page of all.shown) expect([...all.asked, 14, 15], `page ${page}`).toContain(page);
    expect(goTo(leaves, 17).went).toBeLessThanOrEqual(3);
    expect(leaves.showing.slice(0, 2)).toEqual([16, 17]);
  });

  it('do not go until there is something on them, and go at once for whoever would rather', () => {
    const leaves = new Leaves(17);
    leaves.go(15, 1, false, false);
    expect(leaves.showing.slice(0, 2)).toEqual([16, 17]);
    leaves.go(15, 1 / 60, false, true);
    expect(leaves.showing.slice(0, 2)).toEqual([16, 17]);
    leaves.go(15, 1 / 60, true, true);
    expect(leaves.showing.slice(0, 2)).toEqual([14, 15]);
    expect(leaves.over).toBeNull();
  });

  it('go the way that they are swiped, and to the side that is tapped', () => {
    for (const across of [1, 2] as const) for (const right of [true, false]) {
      expect(turnedBy(40, -10, across, right)).toBe(1);
      expect(turnedBy(-40, 10, across, right)).toBe(-1);
    }
    expect(turnedBy(-60, -58, 2, true)).toBe(-1);
    expect(turnedBy(60, 61, 2, true)).toBe(1);
    // With only the one in front of them it is which half of that.
    expect(turnedBy(20, 20, 1, true)).toBe(-1);
    expect(turnedBy(PAGE.wide - 20, PAGE.wide - 20, 1, true)).toBe(1);
    expect(turnedBy(-PAGE.wide + 20, -PAGE.wide + 20, 1, false)).toBe(-1);
    expect(turnedBy(-20, -20, 1, false)).toBe(1);
  });

  it('are open at the right-hand one of whichever two it is', () => {
    const ritual = visit();
    takeOutRegister(ritual);
    const { register } = ritual;
    seePages(register, 1);
    for (let page = pagesOf(register) - 1; page > 0; page--) {
      register.page = page;
      const right = Leaves.openAt(register);
      expect(isOnTheRight(register, right)).toBe(true);
      expect([right, right - 1]).toContain(page);
    }
  });
});

describe('a page of it', () => {
  const dark = (page: Uint8Array, x: number, y: number): number => page[(y * PAGE.wide + x) * 4]!;
  const begin = () => {
    const ritual = visit();
    takeOutRegister(ritual);
    turnPage(ritual.register, pagesOf(ritual.register));
    const pages = pagesFor(ritual);
    const clean = pagesOf(ritual.register) - 1;
    return { ritual, register: ritual.register, pages, clean, page: pages.of(clean) };
  };

  it('is painted once, and is the same one to come back to', () => {
    const { pages, clean, page } = begin();
    expect(pages.has(clean)).toBe(true);
    expect(pages.has(clean - 1)).toBe(false);
    expect(pages.of(clean)).toBe(page);
    expect(page).toHaveLength(PAGE.wide * PAGE.tall * 4);
    expect(pages.step(1, false), 'and nothing happens to it by itself').toBe(false);
  });

  it('has a mark on it where the pencil is, and nowhere else', () => {
    const { ritual, pages, page } = begin();
    const before = Uint8Array.from(page);
    writeInRegister(ritual, 30, 50, true);
    writeInRegister(ritual, 70, 50, true);
    expect(pages.step(0, false)).toBe(true);
    const changed = Array.from({ length: PAGE.wide * PAGE.tall }, (_, i) => i).filter((i) => page[i * 4] !== before[i * 4]);
    const under = changed.filter((i) => Math.floor(i / PAGE.wide) >= ROOM.top);
    expect(under.length).toBeGreaterThanOrEqual(38);
    for (const i of under) {
      const [x, y] = [i % PAGE.wide, Math.floor(i / PAGE.wide)];
      expect(x).toBeGreaterThanOrEqual(ROOM.left + 30);
      expect(x).toBeLessThanOrEqual(ROOM.left + 71);
      expect(Math.abs(y - ROOM.top - 50)).toBeLessThanOrEqual(1);
      expect(dark(page, x, y)).toBeLessThan(before[i * 4]!);
    }
    // A second look at the same marks is no more pencil.
    const [once, had] = [Uint8Array.from(page), new Uint8Array(Math.ceil((ROOM.wide * ROOM.tall) / 8))];
    const theirs = ritual.register.entries.at(-1)!;
    if (theirs.from !== 'you') throw new Error('nothing of theirs in it');
    expect(pencilIn(once, theirs.marks, had)).toBe(true);
    const twice = Uint8Array.from(once);
    expect(pencilIn(twice, theirs.marks, had)).toBe(false);
    expect(twice).toEqual(once);
  });

  it('gets the day and then the sky on it, by itself, from the left', () => {
    const { ritual, pages, page } = begin();
    const before = Uint8Array.from(page);
    writeInRegister(ritual, 50, 90, true);
    liftPencil(ritual.register);
    /** How far along each of the two lines there is anything new. */
    const along = (from: number, to: number): number => {
      let far = -1;
      for (let y = from; y < to; y++) for (let x = 0; x < PAGE.wide; x++) if (dark(page, x, y) < before[(y * PAGE.wide + x) * 4]! - 20) far = Math.max(far, x);
      return far;
    };
    const seen: [number, number][] = [];
    for (let t = 0; t < WRITTEN_S + 0.1; t += 0.1) {
      pages.step(0.1, false);
      seen.push([along(4, 15), along(16, 25)]);
    }
    const [days, skies] = [seen.map(([day]) => day), seen.map(([, sky]) => sky)];
    expect([...days].sort((a, b) => a - b)).toEqual(days);
    expect([...skies].sort((a, b) => a - b)).toEqual(skies);
    expect(skies[2], 'the day first').toBe(-1);
    expect(days[2]).toBeGreaterThan(-1);
    expect(days.at(-1)).toBeGreaterThan(40);
    expect(skies.at(-1)).toBeGreaterThan(30);
    expect(pages.step(1, false), 'and that is all').toBe(false);
  });

  it('is on the book as it was painted', () => {
    const { pages, clean, page } = begin();
    const book = new OpenBook();
    for (const slot of SLOTS) book.lay(slot, pages.of(clean - slot));
    book.turn(0.5);
    const sheet = book.texture.image.data as Uint8Array;
    expect(sheet).toHaveLength(REGISTER_SHEET * REGISTER_SHEET * 4);
    // The same dots in the same order, somewhere on it.
    const row = page.subarray(0, PAGE.wide * 4);
    const found = Array.from({ length: REGISTER_SHEET }, (_, y) => y).some((y) =>
      Array.from({ length: REGISTER_SHEET - PAGE.wide }, (_, x) => x).some((x) => {
        for (let i = 0; i < row.length; i++) if (sheet[(y * REGISTER_SHEET + x) * 4 + i] !== row[i]) return false;
        return true;
      }),
    );
    expect(found).toBe(true);
    const position = book.geometry.getAttribute('position');
    const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
    // A leaf on its way over is up off it. Lying open, nothing is.
    expect(box.max.z).toBeGreaterThan(30);
    book.turn(null);
    expect(new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute).max.z).toBeLessThan(8);
    book.dispose();
  });

  it('is begun by the arrows where there is something to begin', () => {
    const { ritual, register } = begin();
    expect(BEGINS[0]).toBeGreaterThanOrEqual(0);
    expect(BEGINS[0]).toBeLessThan(ROOM.wide / 3);
    expect(BEGINS[1]).toBeGreaterThan(ROOM.tall / 3);
    expect(BEGINS[1]).toBeLessThan(ROOM.tall);
    writeInRegister(ritual, ...BEGINS, false);
    expect(register.marked, 'and that is not a mark').toBe(0);
    pushPencil(register, 1, 1);
    writeInRegister(ritual, ...BEGINS, true);
    stepRitual(ritual);
    expect(register.pencil!.x).toBeGreaterThan(BEGINS[0]);
    expect(register.pencil!.y).toBeLessThan(BEGINS[1]);
  });
});

describe('what is said about it', () => {
  it('is what is on it, to somebody who is being read to', () => {
    const ritual = visit();
    expect(readAloud(ritual), 'and nothing of a book in a tin').toBe('');
    takeOutRegister(ritual);
    const { register } = ritual;
    seePages(register, 2);
    expect(readAloud(ritual)).toMatch(/A clean page\.$/);
    turnPage(register, -pagesOf(register));
    expect(readAloud(ritual)).toMatch(/1957\. Five of us and one rope\./);
    const words: string[] = [];
    for (let i = 0; i < 40; i++) {
      words.push(readAloud(ritual));
      if (!turnPage(register, 1)) break;
    }
    expect(words.join(' ').match(/A drawing of the headwall\. E\.V\./g)?.length).toBeGreaterThanOrEqual(5);
    expect(words.every((said) => /[.!?]$/.test(said) && !/undefined|\.\./.test(said))).toBe(true);
    writeInRegister(ritual, 5, 5, true);
    expect(readAloud(ritual)).toMatch(/In your own hand, and what you drew under it\.$/);
  });

  it('is what to do next, and then nothing, because they are doing it', () => {
    const ritual = visit();
    const { register } = ritual;
    expect(hintAtRegister(ritual, true)).toBeNull();
    takeOutRegister(ritual);
    for (const keys of [true, false]) expect(hintAtRegister(ritual, keys)).toMatch(/turn/);
    expect(hintAtRegister(ritual, true)).toMatch(/\bH\b/);
    expect(hintAtRegister(ritual, false), 'nobody with a finger is told about a key').not.toMatch(/\bH\b|\bA\b/);
    turnPage(register, -1);
    stepRitual(ritual);
    expect(hintAtRegister(ritual, true)).toBe('');
    turnPage(register, 1);
    for (const keys of [true, false]) expect(hintAtRegister(ritual, keys)).not.toBe('');
    writeInRegister(ritual, 5, 5, true);
    for (const keys of [true, false]) expect(hintAtRegister(ritual, keys)).toBe('');
    putBackRegister(ritual);
    expect(hintAtRegister(ritual, true)).toBeNull();
  });

  it('is said of the lid, and of the day, and not of every page', () => {
    for (const kind of ['opened', 'signed', 'shut'] as const) expect(inWords(saidOfRegister({ kind, at: 0, ever: true } as never))).toMatch(/^[a-z][^[\]]+[^.]$/);
    expect(saidOfRegister({ kind: 'turned', at: 0, page: 3, by: 1 })).toBeNull();
  });
});

describe('the light on what is in their hands', () => {
  const lamp = (strength: number) => ({ at: [0, 0, 0], colour: 0xffffff, strength, reach: 1, decay: 1 }) as const;
  const rig: HandRig = [lamp(0.3), lamp(0.1), lamp(0)];
  const one = (up: number): Lit => ({ anchor: new THREE.Object3D(), rig, level: () => up });

  it('is on the last thing picked up that has any use for it', () => {
    const [stick, torch, book] = [one(1), one(1), one(1)];
    expect(whoHasThem([])).toBeUndefined();
    expect(whoHasThem([stick, torch])).toBe(torch);
    // A torch that is put by for a book is not what the book is to be read by the want of.
    const putBy = one(0);
    expect(whoHasThem([stick, book, putBy])).toBe(book);
    expect(whoHasThem([putBy, one(0)])?.level(0), 'and with nobody wanting it, it is out').toBe(0);
    // One of the three that is out in any case is not a use for them.
    const out: Lit = { anchor: new THREE.Object3D(), rig, level: (which) => (which === 2 ? 1 : 0) };
    expect(whoHasThem([book, out])).toBe(book);
  });
});

describe('the clean page', () => {
  it('is always on the right, whoever has been since', () => {
    for (const hoursAway of [undefined, 24, 24 * 400]) {
      const ritual = visit('camp-night', hoursAway === undefined ? {} : { hoursAway, register: [] });
      takeOutRegister(ritual);
      turnPage(ritual.register, 99);
      expect(canDrawOn(ritual.register)).toBe(true);
      expect(isOnTheRight(ritual.register, ritual.register.page!)).toBe(true);
    }
  });
});
