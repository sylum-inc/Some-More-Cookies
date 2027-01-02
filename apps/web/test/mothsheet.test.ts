/**
 * The sheet on the clothesline at Pine Hollow: getting to it, looking closely at
 * it, and what it and everything on it looks like.
 *
 * "A pale sheet over the clothesline and a light behind it."
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
import {
  LOCOMOTION,
  Rng,
  SHEET,
  SIM_DT,
  VISITORS,
  cordAt,
  createMothSheet,
  createPlayer,
  createRitual,
  drainMothSheetEvents,
  hangSheet,
  intoFrame,
  isAbout,
  leanIn,
  offered,
  outOfFrame,
  overTo,
  putFingerTo,
  standTorchBehindSheet,
  stepMothSheet,
  stepPlayer,
  takeTorchFromLog,
  vec3,
  type Did,
  type MothSheetEvent,
  type MothSheetState,
  type PlayerState,
  type RitualState,
  type Visitor,
  type VisitorKind,
  type WalkableWorld,
} from '@somemore/sim';
import { MothSheetView, type HowItIs } from '../src/render/mothsheet.js';
import { buildCampground } from '../src/scene/campground.js';
import { EXPLORE_FOV, POOL_FOV, SHEET_FOV, lensFor } from '../src/scene/framing.js';
import {
  BY_THE_SHEET_M,
  FOLDED_AT,
  backFromSheet,
  canReachSheet,
  hasAnswered,
  hasLeftSheet,
  headAtSheet,
  hintAtSheet,
  isAtSheet,
  isTooLight,
  nextAtSheet,
  onSheet,
  saidOfSheet,
  seenOnSheet,
  sheetId,
  upAtSheet,
  upToSheet,
  worthSeeing,
} from '../src/scene/mothsheet.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SPRITES } from '../src/ui/sprites/atlas.js';
import { reachSprite } from '../src/ui/iconography.js';
import { SEEDS, camp, groundOf, inWords, models } from './camp.js';

const PINE = 'pine_hollow';
const LINE = 'clothesline';

/** One of its own, because what these do to it the next one would find done. */
function pine(seed: string): { ritual: RitualState; world: WalkableWorld; sheet: MothSheetState } {
  const environment = getEnvironment(PINE)!;
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: PINE,
    now: Date.parse('2026-12-21T22:30:00Z'),
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  return { ritual, world: buildCampground(PINE, seed, ritual).world, sheet: ritual.mothSheet! };
}

const frameOf = (sheet: MothSheetState, { x, z }: { x: number; z: number }): { x: number; z: number } => intoFrame(sheet.rotation, x - sheet.x, z - sheet.z);
const playerAt = (sheet: MothSheetState, x: number, z: number, facing = sheet.rotation + Math.PI): PlayerState => {
  const at = outOfFrame(sheet, x, z);
  return createPlayer(vec3(at.x, 0, at.z), facing);
};
/** Walks them there, and says whether they went through the cloth on the way. */
function walk(player: PlayerState, world: WalkableWorld, sheet: MothSheetState, to: { x: number; z: number }, seconds = 14): boolean {
  player.moveTarget = vec3(to.x, 0, to.z);
  let through = false;
  let was = frameOf(sheet, player.position);
  for (let t = 0; t < seconds && player.moveTarget; t += SIM_DT) {
    stepPlayer(player, world, {}, SIM_DT);
    const is = frameOf(sheet, player.position);
    if ((was.z - SHEET.z) * (is.z - SHEET.z) < 0 && Math.abs(is.x) < SHEET.halfM) through = true;
    was = is;
  }
  return through;
}

describe('where it is', () => {
  it.each(SEEDS)('is over the line, between the poles, with a stump behind it for a torch: %s', (seed) => {
    const { mothSheet: sheet, landmarks } = camp(PINE, seed).ritual;
    const line = landmarks.find(({ id }) => id === LINE)!;
    expect(sheet).toMatchObject({ x: line.x, z: line.z, rotation: line.rotation });
    // The front of it is to the fire.
    expect(Math.cos(Math.atan2(-line.z, -line.x) - line.rotation)).toBeGreaterThan(0.8);

    const position = models(PINE, seed).find(({ id }) => id === LINE)!.made.finish().getAttribute('position');
    const built = Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) }));
    const poles = built.filter(({ x, y }) => Math.abs(Math.abs(x) - SHEET.cord.halfM) < 0.22 && y > SHEET.topM);
    expect(new Set(poles.map(({ x }) => Math.sign(x))).size, 'a pole at each end').toBe(2);
    // Nothing that was built is where the cloth hangs.
    expect(built.filter(({ x, y, z }) => Math.abs(x) < SHEET.halfM && y > SHEET.hemM && y < SHEET.topM - 0.04 && Math.abs(z - SHEET.z) < 0.03)).toEqual([]);
    // And the torch lies in the groove along the top of the stump, however the ground goes back there.
    const ground = groundOf(PINE, seed);
    const slope = ground(sheet!.stand.x, sheet!.stand.z) - ground(line.x, line.z);
    const stump = built.filter(({ x, z }) => Math.hypot(x - SHEET.lamp.x, z - SHEET.lamp.z) < 0.2);
    const top = Math.max(...stump.map(({ y }) => y)) - slope;
    expect(Math.abs(top - SHEET.lamp.up)).toBeLessThan(0.02);
  });

  it('is at one campsite, and nowhere else has one', () => {
    for (const id of ['ashfall_barrens', 'longlight_shore', 'mirror_flats']) expect(sheetId(camp(id, SEEDS[0]!).ritual), id).toBeNull();
    const { ritual } = camp(PINE, SEEDS[0]!);
    expect(sheetId(ritual)).toBe(LINE);
    expect(isAtSheet(ritual, LINE)).toBe(true);
    expect(isAtSheet(ritual, null)).toBe(false);
    expect(isAtSheet(camp('mirror_flats', SEEDS[0]!).ritual, null)).toBe(false);
  });
});

describe('getting to it', () => {
  it.each(SEEDS)('is a walk to where it can be hung from, lit, and leant in to: %s', (seed) => {
    const { ritual, world, sheet } = pine(seed);
    // From where they land.
    const player = createPlayer(vec3(2.19, 0, 0.98), 3.56);
    const line = world.interactables.find(({ id }) => id === LINE)!;
    walk(player, world, sheet, outOfFrame(sheet, 0, 0.9));
    expect(player.moveTarget).toBeNull();
    expect(offered(ritual, Object.assign(player, { facing: Math.atan2(line.z - player.position.z, line.x - player.position.x) }), world)?.id).toBe(LINE);
    expect(canReachSheet(sheet, player)).toBe(true);
    expect(nextAtSheet(ritual, false)).toBe('hang it');

    hangSheet(sheet);
    expect(nextAtSheet(ritual, false), 'with nothing in their hand').toBe('look closer');
    takeTorchFromLog(ritual);
    expect(nextAtSheet(ritual, false)).toBe('stand the torch');
    standTorchBehindSheet(ritual);
    expect(nextAtSheet(ritual, false)).toBe('look closer');
    expect(nextAtSheet(ritual, true)).toBe('step back');

    // Up to it, with the cloth across the path now, and back again to see all of it.
    walk(player, world, sheet, upToSheet(sheet, 0.4));
    expect(upAtSheet(sheet, player)).toBe(1);
    expect(hasLeftSheet(sheet, player)).toBe(false);
    walk(player, world, sheet, backFromSheet(sheet, player)!);
    expect(upAtSheet(sheet, player), 'not leaning in to it from there').toBeLessThan(0.2);
    expect(canReachSheet(sheet, player), 'and still beside it').toBe(true);
    expect(hasLeftSheet(sheet, player)).toBe(false);
  });

  it.each(SEEDS)('is over to the end that it is folded over, and then to the middle of it: %s', (seed) => {
    const { world, sheet } = pine(seed);
    const seenFrom = (): { off: number; far: number } => {
      const player = createPlayer(vec3(2.19, 0, 0.98), 3.56);
      const line = world.interactables.find(({ id }) => id === LINE)!;
      stepPlayer(player, world, { target: overTo(line, player, world) }, SIM_DT);
      for (let t = 0; t < 14 && player.moveTarget; t += SIM_DT) stepPlayer(player, world, {}, SIM_DT);
      const cloth = outOfFrame(sheet, sheet.up ? 0 : FOLDED_AT.x, SHEET.z);
      const [dx, dz] = [cloth.x - player.position.x, cloth.z - player.position.z];
      return { off: Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - player.facing), Math.cos(Math.atan2(dz, dx) - player.facing))), far: Math.hypot(dx, dz) };
    };
    // A telephone held upright is seventeen degrees to either side of the middle.
    expect(seenFrom().off).toBeLessThan(0.15);
    expect(seenFrom().far).toBeLessThan(1.6);
    hangSheet(sheet);
    expect(seenFrom().off).toBeLessThan(0.15);
    expect(seenFrom().far).toBeLessThan(1.6);
  });

  it('is somewhere to walk through until it is hung, and round once it is', () => {
    for (const seed of SEEDS) {
      const { world, sheet } = pine(seed);
      const far = outOfFrame(sheet, -0.3, SHEET.z - 0.7);
      const folded = playerAt(sheet, -0.3, 1.2);
      expect(walk(folded, world, sheet, far), `${seed}: between the poles`).toBe(true);
      hangSheet(sheet);
      const hung = playerAt(sheet, -0.3, 1.2);
      expect(walk(hung, world, sheet, far), `${seed}: through the sheet`).toBe(false);
      expect(Math.hypot(hung.position.x - far.x, hung.position.z - far.z), `${seed}: and they get there`).toBeLessThan(0.5);
    }
  });

  it('puts whoever was standing under it on one side of it or the other', () => {
    for (const x of [-0.8, -0.35, 0, 0.5, 0.9]) {
      const { world, sheet } = pine(SEEDS[0]!);
      const player = playerAt(sheet, x, SHEET.z);
      hangSheet(sheet);
      for (let t = 0; t < 1; t += SIM_DT) stepPlayer(player, world, {}, SIM_DT);
      const at = frameOf(sheet, player.position);
      const clear = Math.hypot(Math.max(0, Math.abs(at.x) - SHEET.halfM), at.z - SHEET.z);
      expect(clear, `from ${x}`).toBeGreaterThan(LOCOMOTION.bodyRadius * 0.8);
      expect(clear, `from ${x}`).toBeLessThan(0.8);
    }
  });

  it('is behind them when they are behind it', () => {
    const { sheet } = pine(SEEDS[0]!);
    const behind = playerAt(sheet, 0.3, SHEET.z - 0.9);
    expect(canReachSheet(sheet, behind), 'to take the torch back').toBe(true);
    expect(backFromSheet(sheet, behind), 'there is a stump there, with a light on it').toBeNull();
    expect(upAtSheet(sheet, behind)).toBe(0);
    expect(hasLeftSheet(sheet, behind)).toBe(true);
    expect(canReachSheet(sheet, playerAt(sheet, 0, SHEET.z + BY_THE_SHEET_M + 0.1))).toBe(false);
  });

  it('goes by where they are on their way to', () => {
    const { sheet } = pine(SEEDS[0]!);
    const player = playerAt(sheet, 0, SHEET.z + 0.6);
    player.moveTarget = vec3(0, 0, 0);
    expect(hasLeftSheet(sheet, player), 'to the fire').toBe(true);
    const from = playerAt(sheet, 0, 6);
    const to = upToSheet(sheet, 0);
    from.moveTarget = vec3(to.x, 0, to.z);
    expect(hasLeftSheet(sheet, from), 'to the sheet').toBe(false);
  });
});

describe('looking closely at it', () => {
  const some = (sheet: MothSheetState, kind: VisitorKind, x: number, up: number): Visitor =>
    Object.assign(sheet.visitors.find((one) => one.kind === kind && !isAbout(one))!, { doing: 'sitting', x, up, z: 0 });

  it('is at whoever there is the most of to look at', () => {
    const { sheet } = pine('camp-night');
    const player = playerAt(sheet, 0.2, 0.9);
    // With nobody on it, it is a sheet, and they look at it from where they are.
    expect(worthSeeing(sheet, player)).toEqual({ x: expect.closeTo(0.2, 6), up: SHEET.middle.up });
    some(sheet, 'carpet', 0.1, 1.3);
    some(sheet, 'pandora', -0.4, 1);
    expect(worthSeeing(sheet, player)).toEqual({ x: -0.4, up: 1 });
    // Two of a size: the one that has company.
    some(sheet, 'pandora', 0.5, 1.2);
    some(sheet, 'underwing', 0.6, 1.25);
    expect(worthSeeing(sheet, player)).toEqual({ x: 0.5, up: 1.2 });
  });

  it.each(SEEDS)('has their eyes a hand’s breadth from the cloth, and never in it: %s', (seed) => {
    const { sheet } = pine(seed);
    const groundY = groundOf(PINE, seed)(sheet.x, sheet.z);
    for (const x of [-0.7, 0, 0.7]) {
      for (const turned of [-0.9, 0, 0.9]) {
        for (const pitch of [LOCOMOTION.minPitch, 0, LOCOMOTION.maxPitch]) {
          const player = Object.assign(playerAt(sheet, x, SHEET.z + 0.62, sheet.rotation + Math.PI + turned), { pitch });
          const head = headAtSheet(sheet, player, groundY);
          const at = frameOf(sheet, head);
          expect(at.z - SHEET.z).toBeGreaterThan(0.3);
          expect(Math.abs(at.x)).toBeLessThanOrEqual(SHEET.halfM + 1e-9);
          expect(head.y - groundY).toBeGreaterThan(SHEET.hemM);
          expect(head.y - groundY).toBeLessThan(SHEET.topM);
        }
      }
    }
  });

  it('has a lens for it, and the ordinary one everywhere else', () => {
    expect(lensFor('at-fire', 1.6, false, SHEET_FOV)).toBe(SHEET_FOV[0]);
    expect(lensFor('at-fire', 0.46, false, SHEET_FOV)).toBe(SHEET_FOV[1]);
    expect(lensFor('at-fire', 1.6, false, POOL_FOV)).toBe(POOL_FOV[0]);
    expect(lensFor('at-fire', 1.6, false)).toBe(EXPLORE_FOV);
    // Kneeling at the coals is the coals, whatever else is about.
    expect(lensFor('roasting', 1.6, false, SHEET_FOV)).toBe(lensFor('roasting', 1.6, false));
  });

  it.each(SEEDS)('puts a finger where they are looking: %s', (seed) => {
    const { sheet } = pine(seed);
    const groundY = groundOf(PINE, seed)(sheet.x, sheet.z);
    const player = playerAt(sheet, 0.1, SHEET.z + 0.62);
    const head = headAtSheet(sheet, player, groundY);
    for (const on of [{ x: 0.2, up: 1.3 }, { x: -0.3, up: 0.9 }, { x: 0, up: 1.6 }]) {
      const to = onSheet(sheet, on, groundY);
      const [dx, dy, dz] = [to[0] - head.x, to[1] - head.y, to[2] - head.z];
      const far = Math.hypot(dx, dy, dz);
      const seen = seenOnSheet(sheet, groundY, head, vec3(dx / far, dy / far, dz / far))!;
      expect(seen.x).toBeCloseTo(on.x, 6);
      expect(seen.up).toBeCloseTo(on.up, 6);
    }
    // At the night behind them there is no sheet, unless it is a key that wants some, which nobody aims.
    const away = vec3(Math.cos(sheet.rotation), 0.2, Math.sin(sheet.rotation));
    expect(seenOnSheet(sheet, groundY, head, away)).toBeNull();
    const asked = seenOnSheet(sheet, groundY, head, away, false)!;
    expect(Math.abs(asked.x)).toBeLessThanOrEqual(SHEET.halfM);
    expect(asked.up).toBeGreaterThanOrEqual(SHEET.hemM);
    expect(asked.up).toBeLessThanOrEqual(SHEET.topM);
  });

  it('lets a tap last until whoever it was put to has done something about it', () => {
    const { sheet } = pine('camp-night');
    const rng = new Rng('tap');
    hangSheet(sheet);
    const step = (seconds: number, until: () => boolean = () => false): number => {
      let t = 0;
      for (; t < seconds && !until(); t += SIM_DT) stepMothSheet(sheet, { lit: true, dark: 1, still: true }, SIM_DT, rng);
      return t;
    };
    step(2);
    leanIn(sheet, true);
    expect(hasAnswered(sheet), 'nothing to wait for').toBe(true);
    // On to bare cloth it is a moment.
    putFingerTo(sheet, { x: 0.8, up: 0.6 });
    expect(step(5, () => hasAnswered(sheet))).toBeCloseTo(0.6, 1);
    putFingerTo(sheet, null);
    // On to a big one, it is as long as it takes to get on, and to be seen there.
    const moth = some(sheet, 'pandora', -0.4, 1.2);
    moth.forS = 99;
    putFingerTo(sheet, { x: -0.4, up: 1.2 });
    const took = step(9, () => hasAnswered(sheet));
    expect(moth.doing).toBe('on the hand');
    expect(took).toBeGreaterThan(VISITORS.pandora.getsOnS + 1);
    expect(took).toBeLessThan(VISITORS.pandora.getsOnS + 2);
    putFingerTo(sheet, null);
    step(0.1);
    // The beetle has said no straight away, and nobody waits for it to say yes.
    const beetle = some(sheet, 'beetle', 0.3, 0.9);
    beetle.forS = 99;
    putFingerTo(sheet, { x: 0.3, up: 0.9 });
    expect(step(9, () => hasAnswered(sheet))).toBeCloseTo(0.6, 1);
    expect(beetle.doing).toBe('sitting');
  });
});

describe('what it looks like', () => {
  const FROM: HowItIs = { seconds: 3, wind: 1, lamp: null, finger: null, fromM: 1.5, still: false };
  const LAMP: HowItIs['lamp'] = [SHEET.lamp.x, SHEET.lamp.up, SHEET.lamp.z + 0.14];
  const view = new MothSheetView();
  const MOST = view.geometry.getAttribute('position').count;
  let evening: MothSheetState;
  beforeAll(() => {
    const rng = new Rng('drawn');
    evening = createMothSheet({ x: 0, z: 0, rotation: 0 }, rng);
    hangSheet(evening);
    for (let t = 0; t < 640; t += 0.05) stepMothSheet(evening, { lit: true, dark: 1, still: true }, 0.05, rng);
    drainMothSheetEvents(evening);
  });
  interface Corner { x: number; y: number; z: number; nz: number; tone: number; u: number; v: number }
  function drawn(sheet: MothSheetState, how: Partial<HowItIs> = {}): Corner[] {
    view.draw(sheet, { ...FROM, ...how });
    const [position, normal, color, uv] = ['position', 'normal', 'color', 'uv'].map((name) => view.geometry.getAttribute(name)!) as [never, never, never, never] as unknown as { getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number }[];
    return Array.from({ length: view.geometry.drawRange.count }, (_, i) => ({ x: position!.getX(i), y: position!.getY(i), z: position!.getZ(i), nz: normal!.getZ(i), tone: color!.getX(i), u: uv!.getX(i), v: uv!.getY(i) }));
  }
  const bare = (hung: number): MothSheetState => ({ ...createMothSheet({ x: 0, z: 0, rotation: 0 }, new Rng('bare')), up: hung > 0, hung, visitors: [] });

  it('is folded over the end of the line until it is hung, and then it is from peg to peg and down to the hem', () => {
    const [folded, half, down] = [drawn(bare(0)), drawn(bare(0.5)), drawn(bare(1))];
    const wide = (all: readonly Corner[]): number => Math.max(...all.map(({ x }) => x)) - Math.min(...all.map(({ x }) => x));
    expect(wide(folded)).toBeLessThan(0.6);
    const middle = (of: 'x' | 'y'): number => (Math.max(...folded.map((corner) => corner[of])) + Math.min(...folded.map((corner) => corner[of]))) / 2;
    expect(middle('x'), 'where they walk up to').toBeCloseTo(FOLDED_AT.x, 1);
    expect(middle('y')).toBeCloseTo(FOLDED_AT.up, 0);
    expect(wide(half)).toBeGreaterThan(wide(folded) + 0.4);
    expect(wide(down)).toBeCloseTo(SHEET.halfM * 2, 1);
    expect(Math.min(...down.map(({ y }) => y))).toBeCloseTo(SHEET.hemM, 1);
    expect(Math.min(...folded.map(({ y }) => y)), 'and clear of the ground').toBeGreaterThan(SHEET.hemM + 0.3);
    for (const { x, y } of down) expect(y).toBeLessThan(cordAt(x) + 0.06);
  });

  it('is lit through: with a light behind it, the front of it is as bright as the back', () => {
    const faces = (lamp: HowItIs['lamp']): { front: number; back: number } => {
      const all = drawn(bare(1), { lamp });
      const mean = (some: readonly Corner[]): number => some.reduce((sum, { nz }) => sum + nz, 0) / some.length;
      return { front: mean(all.filter(({ z }) => z > SHEET.z + 0.001)), back: mean(all.filter(({ z }) => z < SHEET.z - 0.02)) };
    };
    const unlit = drawn(bare(1));
    expect(unlit.some(({ nz }) => nz > 0.8) && unlit.some(({ nz }) => nz < -0.8), 'two sides to it').toBe(true);
    // What is lit is what faces the light, and the light is behind it.
    const lit = drawn(bare(1), { lamp: LAMP });
    expect(lit.filter(({ nz }) => nz < -0.7).length / lit.length).toBeGreaterThan(0.95);
    expect(faces(LAMP).front).toBeLessThan(-0.8);
  });

  it('has it dark where it was folded, and moves in the wind', () => {
    const creases = drawn(bare(1)).filter(({ tone }) => tone < 0.6);
    // Down it three times and across it once, on both sides.
    expect(creases.length).toBeGreaterThan(150);
    for (const { x, y } of creases) {
      const down = Math.min(...[-0.5, 0, 0.5].map((k) => Math.abs(x - k * SHEET.halfM * 1)));
      const across = Math.abs(y - (cordAt(x) + 0.012 + SHEET.hemM) / 2);
      expect(Math.min(down, across), `at ${x.toFixed(2)}, ${y.toFixed(2)}`).toBeLessThan(0.03);
    }
    const moved = (wind: number, still = false): number => {
      const [a, b] = [drawn(bare(1), { wind, still, seconds: 1 }), drawn(bare(1), { wind, still, seconds: 2.2 })];
      return Math.max(...a.map(({ z }, i) => Math.abs(z - b[i]!.z)));
    };
    expect(moved(5)).toBeGreaterThan(moved(0.2) * 1.4);
    expect(moved(5, true), 'and not at all for somebody who has asked for that').toBe(0);
  });

  it('is no more than it has room for with all of them on it, and with all of them in the air', () => {
    const { visitors } = evening;
    expect(visitors.filter(isAbout).length).toBeGreaterThan(10);
    expect(drawn(evening, { lamp: LAMP }).length).toBeLessThan(MOST);
    const flying: MothSheetState = {
      ...evening,
      visitors: visitors.map((one, i) => ({ ...one, doing: 'flying', x: -0.5 + i * 0.09, up: 0.9 + (i % 4) * 0.12, z: -0.3 - (i % 3) * 0.12, way: [{ x: 0, up: 1.2, z: -0.4 }], open: 1 })),
    };
    const all = drawn(flying, { lamp: LAMP });
    expect(all.length, 'with every one of them throwing a shadow').toBeLessThan(MOST);
    for (const corner of all) for (const value of Object.values(corner)) expect(Number.isFinite(value)).toBe(true);
  });

  it('has everybody on the front of it, the way up that they are, and as large as they are', () => {
    for (const kind of Object.keys(VISITORS) as VisitorKind[]) {
      const [one] = createMothSheet({ x: 0, z: 0, rotation: 0 }, new Rng('all')).visitors;
      const alone = (over: Partial<Visitor>): Corner[] => {
        const cloth = drawn(bare(1), { still: true }).length;
        return drawn({ ...bare(1), visitors: [{ ...one!, kind, doing: 'sitting', x: 0.1, up: 1.1, z: 0, open: 1, ...over }] }, { still: true }).slice(cloth);
      };
      const on = alone({ turned: 0 });
      expect(on.length, kind).toBeGreaterThan(40);
      const [x, y] = [on.map((corner) => corner.x), on.map((corner) => corner.y)];
      const wide = Math.max(...x) - Math.min(...x);
      expect(wide, kind).toBeGreaterThan(VISITORS[kind].acrossM * 0.5);
      expect(wide, kind).toBeLessThan(VISITORS[kind].acrossM * 1.7);
      expect((Math.max(...x) + Math.min(...x)) / 2, kind).toBeCloseTo(0.1, 2);
      expect(Math.max(...y), kind).toBeGreaterThan(1.1);
      expect(Math.min(...y), kind).toBeLessThan(1.1);
      for (const { z } of on) expect(z, kind).toBeGreaterThan(SHEET.z);
      // From across the clearing they are larger than that, or they would not be there.
      const cloth = drawn(bare(1), { still: true, fromM: 5 }).length;
      const far = drawn({ ...bare(1), visitors: [{ ...one!, kind, doing: 'sitting', x: 0.1, up: 1.1, z: 0, open: 1, turned: 0 }] }, { still: true, fromM: 5 }).slice(cloth).map((corner) => corner.x);
      expect(Math.max(...far) - Math.min(...far), kind).toBeGreaterThan(wide * 1.3);
    }
  });

  it('throws a shadow of whoever is between it and the light, larger the nearer the light they are', () => {
    const shadow = (z: number, lamp: HowItIs['lamp'] = LAMP): Corner[] => {
      const [one] = evening.visitors.filter(({ kind }) => kind === 'pandora');
      const at = { x: lamp ? lamp[0] : 0, up: 0.8 };
      const flying: Visitor = { ...one!, doing: 'flying', ...at, z, way: [{ ...at, z: z - 0.1 }], open: 1 };
      return drawn({ ...bare(1), visitors: [flying] }, { lamp, still: true }).filter((corner) => corner.tone < 0.36 && corner.tone > 0.1 && corner.z > SHEET.z);
    };
    const wide = (all: readonly Corner[]): number => Math.max(...all.map(({ x }) => x)) - Math.min(...all.map(({ x }) => x));
    const [near, far] = [shadow(-0.15), shadow(-0.7)];
    expect(near.length).toBeGreaterThan(20);
    expect(wide(far)).toBeGreaterThan(wide(near) * 1.6);
    // Only as much of it as there is cloth.
    for (const { x, y } of far) {
      expect(Math.abs(x)).toBeLessThanOrEqual(SHEET.halfM + 1e-6);
      expect(y).toBeGreaterThanOrEqual(SHEET.hemM - 1e-6);
    }
    expect(shadow(0.4), 'and none at all from in front of it').toEqual([]);
    expect(shadow(-0.3, null), 'or without a light').toEqual([]);
  });

  it('stands whoever is on a finger on the finger', () => {
    const one = evening.visitors.find(({ kind }) => kind === 'pandora')!;
    const cloth = drawn(bare(1), { still: true }).length;
    const held = drawn({ ...bare(1), visitors: [{ ...one, doing: 'on the hand', x: 0, up: 1.2 }] }, { still: true, finger: { at: [0.3, 1.4, 0.2], along: [0, 0, -1], off: [0, 1, 0] } }).slice(cloth);
    for (const { x, y, z } of held) expect(Math.hypot(x - 0.3, y - 1.4, z - 0.2)).toBeLessThan(VISITORS.pandora.acrossM);
  });

  it('is not on the cloth when it is in the air, whatever way it is going', () => {
    for (let seconds = 0; seconds < 3; seconds += 0.11) {
      for (const z of [0.02, 0.2, -0.05, -0.4]) {
        const one: Visitor = { ...evening.visitors[0]!, doing: 'flying', x: 0.2, up: 1.1, z, flownS: seconds, way: [{ x: 0, up: 1, z: z / 2 }], open: 1 };
        const cloth = drawn(bare(1), { still: true }).length;
        const middle = drawn({ ...bare(1), visitors: [one] }, { still: true }).slice(cloth);
        const mean = middle.reduce((sum, corner) => sum + corner.z, 0) / middle.length;
        expect(Math.sign(mean - SHEET.z), `${z} after ${seconds.toFixed(2)}`).toBe(Math.sign(z));
      }
    }
  });
});

describe('what is said', () => {
  const night = (over: Partial<{ daylight: number; precipitation: number; torch: object }> = {}): Parameters<typeof hintAtSheet>[0] => {
    const { ritual, sheet } = pine('camp-night');
    hangSheet(sheet);
    sheet.hung = 1;
    return {
      mothSheet: sheet,
      torch: { ...ritual.torch, held: false, stood: sheet.stand, on: true, ...over.torch },
      stargazing: { ...ritual.stargazing, sky: { ...ritual.stargazing.sky, sun: { ...ritual.stargazing.sky.sun, daylight: over.daylight ?? 0 } } },
      weather: { ...ritual.weather, precipitation: over.precipitation ?? 0, windSpeed: 1 },
    };
  };
  const event = (over: object): MothSheetEvent => ({ at: 0, on: { x: 0, up: 1 }, first: true, ...over }) as MothSheetEvent;

  it('is said once of each of them turning up, and it is not the same thing', () => {
    const said = new Map<string, number>();
    const lines = (Object.keys(VISITORS) as VisitorKind[]).map((who) => saidOfSheet(event({ kind: 'landed', who }), night(), said));
    expect(new Set(lines).size).toBe(Object.keys(VISITORS).length);
    // What it is called, which nobody can see, and nothing of what it looks like.
    for (const line of lines) expect(line).toMatch(/^[a-z][A-Za-z -]{2,32}$/);
    expect(saidOfSheet(event({ kind: 'landed', who: 'carpet' }), night(), said), 'another of them').toBeNull();
    expect(saidOfSheet(event({ kind: 'landed', who: 'carpet', first: false }), night(), new Map())).toBeNull();
    expect(saidOfSheet(event({ kind: 'coming', who: 'carpet' }), night(), said)).toBeNull();
  });

  it('has something for whatever any of them does about a finger, and does not go on about it', () => {
    const does: Readonly<Record<Did, readonly VisitorKind[]>> = {
      flew: ['carpet', 'dagger', 'underwing'],
      hissed: ['beetle'],
      'showed its eyes': ['polyphemus'],
      'got on': ['pandora', 'polyphemus', 'lacewing', 'beetle'],
      'flew off': ['pandora', 'polyphemus', 'lacewing'],
      'was put back': ['beetle'],
    };
    for (const [did, whom] of Object.entries(does)) {
      for (const who of whom) {
        const said = new Map<string, number>();
        const at = (seconds: number): string | null => inWords(saidOfSheet(event({ kind: 'touched', who, did, at: seconds }), night(), said));
        expect(at(10), `${who} ${did}`).toMatch(/\w/);
        expect(at(12), `${who} ${did} again already`).toBeNull();
        expect(at(40), `${who} ${did} later`).toMatch(/\w/);
      }
    }
  });

  it('says that there is hardly any of it to see by day, and that the beetle has not gone, if it has not', () => {
    expect(saidOfSheet(event({ kind: 'lit' }), night(), new Map())).toEqual({ seen: expect.stringMatching(/lights up/) });
    expect(saidOfSheet(event({ kind: 'lit' }), night({ daylight: 1 }), new Map())).toEqual({ seen: expect.stringMatching(/sun/) });
    expect(isTooLight(night({ daylight: 1 }))).toBe(true);
    const dark = night();
    expect(saidOfSheet(event({ kind: 'dark' }), dark, new Map())).toBeNull();
    Object.assign(dark.mothSheet!.visitors.find(({ kind }) => kind === 'beetle')!, { doing: 'sitting' });
    expect(saidOfSheet(event({ kind: 'dark' }), dark, new Map())).toEqual({ seen: expect.stringMatching(/beetle/) });
  });

  it('says what it is waiting for, until somebody comes', () => {
    expect(hintAtSheet(night({ torch: { stood: null } }))).toMatch(/light behind it/);
    expect(hintAtSheet(night({ torch: { stood: null, held: true } })), 'the button says it').toBeNull();
    expect(hintAtSheet(night({ daylight: 1 }))).toMatch(/until it is dark/);
    expect(hintAtSheet(night({ precipitation: 0.7 }))).toMatch(/out in this/);
    const waiting = night();
    expect(hintAtSheet(waiting)).toMatch(/few minutes/);
    Object.assign(waiting.mothSheet!.visitors[0]!, { doing: 'flying' });
    expect(hintAtSheet(waiting)).toBeNull();
  });
});

describe('what the button is', () => {
  it('is a picture of the next thing there is to do', () => {
    const pictures = ['verb-hang', 'verb-light-behind', 'verb-touch', 'obj-torch'] as const;
    for (const name of pictures) expect(SPRITES[name], name).toBeDefined();
    expect(reachSprite(LINE, { next: 'verb-hang' })).toBe('verb-hang');
    expect(reachSprite(LINE, { looksAt: true })).toBe('verb-look');
  });
});
