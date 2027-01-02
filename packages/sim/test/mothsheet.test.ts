/**
 * A sheet on a line with a light behind it, and what comes to that.
 *
 * "Within ten minutes it has moths, a lacewing, and one beetle that will not
 * leave."
 */

import { describe, expect, it } from 'vitest';
import {
  HANG_S,
  LOCOMOTION,
  Rng,
  SHEET,
  VISITORS,
  arrive,
  cordAt,
  createMothSheet,
  createPlayer,
  createRitual,
  drainMothSheetEvents,
  hangSheet,
  intoFrame,
  isAbout,
  isHung,
  leanIn,
  offered,
  outOfFrame,
  putFingerTo,
  standTorchBehindSheet,
  stepMothSheet,
  stepRitual,
  takeTorchFromLog,
  toggleTorch,
  vec3,
  type AroundTheSheet,
  type MothSheetEvent,
  type MothSheetState,
  type RitualState,
  type Visitor,
  type VisitorKind,
} from '../src/index.js';

const FRONT = { x: 3.1, z: -2.6, rotation: 2.4 };
const NIGHT: AroundTheSheet = { lit: true, dark: 1, still: true };
const DARK: AroundTheSheet = { ...NIGHT, lit: false };
const STEP = 1 / 20;

interface Evening {
  readonly sheet: MothSheetState;
  readonly told: MothSheetEvent[];
  /** This many seconds of it, or until something. Says how long that was. */
  readonly run: (seconds: number, around?: Partial<AroundTheSheet>, until?: () => boolean) => number;
}
function evening(seed = 'one', hung = true): Evening {
  const rng = new Rng(seed);
  const sheet = createMothSheet(FRONT, rng);
  const told: MothSheetEvent[] = [];
  const run: Evening['run'] = (seconds, around = {}, until = () => false) => {
    let t = 0;
    for (; t < seconds && !until(); t += STEP) {
      stepMothSheet(sheet, { ...NIGHT, ...around }, STEP, rng);
      told.push(...drainMothSheetEvents(sheet));
    }
    return t;
  };
  if (hung) {
    hangSheet(sheet);
    run(HANG_S + 0.2, DARK);
  }
  return { sheet, told, run };
}
const NIGHTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const here = ({ visitors }: MothSheetState): Visitor[] => visitors.filter(isAbout);
const sitting = ({ doing }: Visitor): boolean => doing === 'sitting' || doing === 'walking';
const kindsOf = (visitors: readonly Visitor[]): VisitorKind[] => visitors.map(({ kind }) => kind);

/** Somebody with their nose to it and a finger beside one of these, once there is one there to put a finger to. */
function besideOne(kind: VisitorKind, seeds = NIGHTS): Evening & { readonly one: Visitor } {
  for (const seed of seeds) {
    const night = evening(seed);
    const one = night.sheet.visitors.find((each) => each.kind === kind);
    if (!one) continue;
    night.run(900, {}, () => sitting(one));
    if (!sitting(one)) continue;
    leanIn(night.sheet, true);
    expect(putFingerTo(night.sheet, { x: one.x, up: one.up })).toBe(true);
    night.told.length = 0;
    return { ...night, one };
  }
  throw new Error(`no ${kind} on any of those nights`);
}
const did = (told: readonly MothSheetEvent[]): string[] => told.flatMap((event) => (event.kind === 'touched' ? [event.did] : []));

describe('hanging it', () => {
  it('is over the end of the line until somebody hangs it, and then it is all the way down', () => {
    const { sheet, told, run } = evening('one', false);
    run(5);
    expect(sheet.hung).toBe(0);
    expect(hangSheet(sheet)).toBe(true);
    run(HANG_S / 2);
    expect(sheet.hung).toBeGreaterThan(0.4);
    expect(isHung(sheet)).toBe(false);
    run(HANG_S / 2 + 0.1);
    expect(isHung(sheet)).toBe(true);
    expect(hangSheet(sheet), 'and not twice').toBe(false);
    expect(told.filter(({ kind }) => kind === 'hung')).toHaveLength(1);
  });

  it('hangs from a cord between two poles, which sags under it', () => {
    expect(cordAt(SHEET.cord.halfM)).toBeCloseTo(SHEET.cord.upM, 9);
    expect(cordAt(0)).toBeCloseTo(SHEET.cord.upM - SHEET.cord.sagM, 9);
    for (const x of [-SHEET.halfM, 0, SHEET.halfM]) expect(cordAt(x), 'the top of it is on the cord').toBeCloseTo(SHEET.topM, 1);
    expect(SHEET.halfM).toBeLessThan(SHEET.cord.halfM);
  });

  it('is only lit with a light behind it and all of it down', () => {
    const { sheet, told, run } = evening('one', false);
    run(3);
    expect(sheet.lit).toBe(false);
    hangSheet(sheet);
    run(HANG_S * 0.6);
    expect(sheet.lit, 'half way down').toBe(false);
    run(HANG_S);
    expect(sheet.lit).toBe(true);
    run(1, DARK);
    expect(sheet.lit).toBe(false);
    expect(told.map(({ kind }) => kind)).toEqual(['hung', 'lit', 'dark']);
  });

  it('has the light pointed at the middle of it', () => {
    const { sheet } = evening();
    const { stand } = sheet;
    const from = intoFrame(sheet.rotation, stand.x - sheet.x, stand.z - sheet.z);
    expect(from.x).toBeCloseTo(SHEET.lamp.x, 6);
    expect(from.z).toBeCloseTo(SHEET.lamp.z, 6);
    const along = intoFrame(sheet.rotation, Math.cos(stand.yaw), Math.sin(stand.yaw));
    const far = (SHEET.z - from.z) / along.z;
    expect(from.x + along.x * far).toBeCloseTo(SHEET.middle.x, 6);
    expect(stand.up + Math.tan(stand.pitch) * far).toBeCloseTo(SHEET.middle.up, 6);
  });
});

describe('what comes to it', () => {
  it.each(NIGHTS)('is moths, a lacewing and one beetle, all within ten minutes: %s', (seed) => {
    const { sheet, told, run } = evening(seed);
    run(600);
    const first = told.flatMap((event) => (event.kind === 'landed' && event.first ? [event] : []));
    const who = first.map((event) => event.who);
    expect(who.length).toBe(sheet.visitors.length);
    expect(who.filter((kind) => kind === 'beetle')).toHaveLength(1);
    expect(who.filter((kind) => kind === 'lacewing')).toHaveLength(1);
    expect(who.filter((kind) => kind !== 'beetle' && kind !== 'lacewing').length).toBeGreaterThanOrEqual(9);
    // Somebody who has hung a sheet is not kept waiting to know that it works.
    expect(first[0]!.at).toBeLessThan(25);
    // The small ones first, and what there is to wait for last.
    expect(who.indexOf('carpet')).toBeLessThan(who.indexOf('pandora'));
    expect(who.indexOf('pandora')).toBeLessThan(who.indexOf('beetle'));
    // And it is an evening of them, and not all of them at once.
    expect(first.at(-1)!.at - first[0]!.at).toBeGreaterThan(300);
  });

  it('is the largest of them on some nights, and not on others', () => {
    const with_ = Array.from({ length: 60 }, (_, i) => createMothSheet(FRONT, new Rng(`night ${i}`))).filter(({ visitors }) => kindsOf(visitors).includes('polyphemus')).length;
    expect(with_).toBeGreaterThan(24);
    expect(with_).toBeLessThan(50);
  });

  it('is nothing at all without a light, by day, in the rain, or to a sheet that is still folded', () => {
    for (const [why, around, hung] of [
      ['no light', { lit: false }, true],
      ['by day', { dark: 0.2 }, true],
      ['in the rain', { still: false }, true],
      ['folded', {}, false],
    ] as const) {
      const { sheet, told, run } = evening('one', hung);
      run(400, around);
      expect(here(sheet), why).toEqual([]);
      expect(told.filter(({ kind }) => kind === 'coming'), why).toEqual([]);
      expect(sheet.litS, why).toBe(0);
    }
  });

  it('is counted in how long there has been a light, however often that has gone out', () => {
    const { sheet, run } = evening();
    run(50);
    run(200, DARK);
    expect(sheet.litS).toBeCloseTo(50, 0);
    run(50);
    expect(sheet.litS).toBeCloseTo(100, 0);
  });

  it.each(NIGHTS.slice(0, 4))('stays on the cloth, and no two of them on the same bit of it: %s', (seed) => {
    const { sheet, run } = evening(seed);
    let overlaps = 0;
    let looked = 0;
    for (let t = 0; t < 900; t += 3) {
      run(3);
      const on = here(sheet).filter(sitting);
      for (const { x, up, z } of on) {
        expect(Math.abs(x)).toBeLessThan(SHEET.halfM);
        expect(up).toBeGreaterThan(SHEET.hemM);
        expect(up).toBeLessThan(SHEET.topM);
        expect(z).toBe(0);
      }
      for (const [i, one] of on.entries()) {
        for (const other of on.slice(i + 1)) {
          looked += 1;
          if (Math.hypot(one.x - other.x, one.up - other.up) < (VISITORS[one.kind].acrossM + VISITORS[other.kind].acrossM) / 2) overlaps += 1;
        }
      }
    }
    expect(looked).toBeGreaterThan(1000);
    expect(overlaps / looked).toBeLessThan(0.02);
  });

  it('gathers where the bright of it is', () => {
    const at: number[] = [];
    for (const seed of NIGHTS) {
      const { sheet, run } = evening(seed);
      run(600);
      for (const { x, up } of here(sheet).filter(sitting)) at.push(Math.hypot(x - SHEET.middle.x, up - SHEET.middle.up));
    }
    expect(at.length).toBeGreaterThan(60);
    expect(at.reduce((sum, far) => sum + far, 0) / at.length).toBeLessThan(0.5);
  });

  it('does not go through the cloth on the way round the light', () => {
    for (const seed of NIGHTS.slice(0, 4)) {
      const { sheet, run } = evening(seed);
      const was = new Map<Visitor, number>();
      let round = 0;
      for (let t = 0; t < 500; t += STEP) {
        run(STEP);
        for (const one of here(sheet)) {
          const before = was.get(one) ?? 0;
          if (before * one.z < 0) {
            round += 1;
            const past = Math.abs(one.x) > SHEET.halfM - 0.03 || one.up > SHEET.topM - 0.05 || one.up < SHEET.hemM;
            expect(past, `${one.kind} at ${one.x.toFixed(2)}, ${one.up.toFixed(2)}`).toBe(true);
          }
          was.set(one, one.z);
        }
      }
      expect(round, 'and some of them do go round it').toBeGreaterThan(4);
    }
  });

  it('is on its way in front of the light, where there is a shadow of it on the cloth', () => {
    const { sheet, run } = evening();
    let [behind, thrown] = [0, 0];
    for (let t = 0; t < 700; t += STEP) {
      run(STEP);
      for (const one of here(sheet).filter(({ doing, z }) => doing === 'flying' && z < -0.2 && z > SHEET.lamp.z - SHEET.z + 0.1)) {
        behind += 1;
        const { lamp, z: cloth, halfM, topM, hemM } = SHEET;
        const k = (cloth - lamp.z) / (one.z + cloth - lamp.z);
        const [x, up] = [lamp.x + (one.x - lamp.x) * k, lamp.up + (one.up - lamp.up) * k];
        if (Math.abs(x) < halfM && up < topM && up > hemM) thrown += 1;
      }
    }
    expect(behind).toBeGreaterThan(60);
    expect(thrown / behind).toBeGreaterThan(0.5);
  });

  it('goes when the light does, one after another, and the beetle does not', () => {
    for (const seed of NIGHTS) {
      const { sheet, told, run } = evening(seed);
      run(620);
      told.length = 0;
      const were = here(sheet).length;
      run(3, DARK);
      expect(here(sheet).length, 'not all at once').toBeGreaterThan(were - 4);
      run(60, DARK);
      expect(kindsOf(here(sheet)), seed).toEqual(['beetle']);
      expect(told.filter(({ kind }) => kind === 'left').length).toBe(were - 1);
      run(3000, DARK);
      expect(kindsOf(here(sheet)), 'in the morning').toEqual(['beetle']);
      // And a light brings them back, sooner than it did the first time.
      told.length = 0;
      run(75);
      expect(here(sheet).length, `back again: ${seed}`).toBeGreaterThan(were * 0.7);
      expect(told.some((event) => event.kind === 'landed' && event.first), 'and they have been here before').toBe(false);
    }
  });

  it('is the same evening twice', () => {
    const once = (): unknown => {
      const { sheet, told, run } = evening('again');
      run(400);
      return [told, sheet.visitors.map(({ x, up, z, turned, doing }) => [x, up, z, turned, doing])];
    };
    expect(once()).toEqual(once());
  });
});

describe('a finger', () => {
  it('is only on the cloth with a nose to it, and slides along the edge rather than off it', () => {
    const { sheet } = evening();
    expect(putFingerTo(sheet, { x: 0, up: 1.2 }), 'from over there').toBe(false);
    leanIn(sheet, true);
    expect(putFingerTo(sheet, { x: SHEET.halfM + 0.3, up: 1.2 }), 'beside it').toBe(false);
    expect(sheet.finger).toBeNull();
    expect(putFingerTo(sheet, { x: 0.5, up: 1.2 })).toBe(true);
    expect(putFingerTo(sheet, { x: SHEET.halfM + 0.3, up: 9 })).toBe(true);
    expect(sheet.finger!.x).toBeLessThan(SHEET.halfM);
    expect(sheet.finger!.up).toBeLessThan(SHEET.topM);
    leanIn(sheet, false);
    expect(sheet.finger).toBeNull();
  });

  it('says how long it has been there', () => {
    const { sheet, run } = evening();
    leanIn(sheet, true);
    putFingerTo(sheet, { x: 0.8, up: 0.6 });
    run(1.5);
    expect(Math.abs(sheet.fingerS - 1.5)).toBeLessThan(0.1);
    putFingerTo(sheet, { x: 0.7, up: 0.6 });
    run(0.5);
    expect(sheet.fingerS, 'moved, and not a different one').toBeGreaterThan(1.9);
    putFingerTo(sheet, null);
    run(STEP);
    expect(sheet.fingerS).toBe(0);
  });

  it('cannot be put to a sheet that is not down', () => {
    const { sheet } = evening('one', false);
    leanIn(sheet, true);
    expect(sheet.close).toBe(false);
    expect(putFingerTo(sheet, { x: 0, up: 1.2 })).toBe(false);
  });

  it.each(['carpet', 'dagger', 'underwing'] as const)('is not something that a %s will have', (kind) => {
    const { told, run, one } = besideOne(kind);
    run(0.6);
    expect(did(told)).toEqual(['flew']);
    expect(one.doing).toBe('flying');
    // Down again somewhere else, as if nothing had happened.
    run(12, {}, () => sitting(one));
    expect(sitting(one)).toBe(true);
  });

  it.each(['pandora', 'polyphemus', 'lacewing'] as const)('is something that a %s gets on to, if it is kept still', (kind) => {
    const { sheet, told, run, one } = besideOne(kind);
    const took = run(6, {}, () => one.doing === 'on the hand');
    expect(took).toBeGreaterThan(VISITORS[kind].getsOnS - 0.1);
    expect(took).toBeLessThan(VISITORS[kind].getsOnS + 0.3);
    expect(did(told)).toEqual(kind === 'polyphemus' ? ['showed its eyes', 'got on'] : ['got on']);
    // It goes where the finger goes.
    putFingerTo(sheet, { x: sheet.finger!.x + 0.15, up: sheet.finger!.up });
    run(0.8);
    expect(one.x).toBeCloseTo(sheet.finger!.x, 2);
    expect(one.open, 'and has its wings going').toBeGreaterThan(0.05);
    // And off it when it is taken away.
    putFingerTo(sheet, null);
    run(0.1);
    expect(did(told).at(-1)).toBe('flew off');
    expect(one.doing).toBe('flying');
  });

  it('is hissed at by the beetle, which has to be put back', () => {
    const { sheet, told, run, one } = besideOne('beetle');
    const at = { x: one.x, up: one.up };
    run(0.4);
    expect(did(told)).toEqual(['hissed']);
    expect({ x: one.x, up: one.up }, 'it stays where it is').toEqual(at);
    run(6, {}, () => one.doing === 'on the hand');
    expect(did(told)).toEqual(['hissed', 'hissed', 'got on']);
    putFingerTo(sheet, null);
    run(0.1);
    expect(did(told).at(-1)).toBe('was put back');
    expect(one.doing).toBe('sitting');
    // It is not going anywhere.
    run(300, DARK);
    expect(isAbout(one)).toBe(true);
  });

  it('has one of them on it at a time', () => {
    const { sheet, run, one } = besideOne('pandora');
    const other = sheet.visitors.find(({ kind }) => kind === 'lacewing')!;
    Object.assign(other, { doing: 'sitting', x: one.x + 0.02, up: one.up, z: 0, forS: 99, way: [] });
    run(5);
    expect(sheet.visitors.filter(({ doing }) => doing === 'on the hand')).toHaveLength(1);
  });

  it('is told of with where it was', () => {
    const { told, run, one } = besideOne('pandora');
    run(2);
    const got = told.find((event) => event.kind === 'touched')!;
    expect(got).toMatchObject({ who: 'pandora', did: 'got on' });
    expect((got as Extract<MothSheetEvent, { kind: 'touched' }>).on.x).toBeCloseTo(one.x, 1);
  });
});

describe('a torch stood behind it', () => {
  const CLOTHESLINE = 'clothesline';
  const pine = (): RitualState => {
    const ritual = createRitual({
      campsiteSeed: 'hollow',
      environmentId: 'pine_hollow',
      // The longest night of the year, at half past ten.
      now: Date.parse('2026-12-21T22:30:00Z'),
      world: {
        landmarks: [{ id: CLOTHESLINE, label: 'The clothesline', kind: 'built', note: 'A line.', stands: { from: 'trail', outM: 1, asideM: -5.5, roomM: 1.5, behindM: 0.8 } }],
        mothSheet: { at: CLOTHESLINE, kept: 'the sheet, and the beetle on it' },
      },
    });
    arrive(ritual);
    return ritual;
  };

  it('is not in anybody’s hand, and does not come out of it by itself', () => {
    const ritual = pine();
    const { mothSheet: sheet, torch } = ritual;
    expect(sheet, 'there is one at a campsite that says so').not.toBeNull();
    expect(standTorchBehindSheet(ritual), 'with nothing to stand it behind').toBe(false);
    hangSheet(sheet!);
    expect(standTorchBehindSheet(ritual), 'or in their hand').toBe(false);
    takeTorchFromLog(ritual);
    expect(standTorchBehindSheet(ritual)).toBe(true);
    expect(torch).toMatchObject({ held: false, on: true });
    expect(torch.stood).toBe(sheet!.stand);
    for (let t = 0; t < 3; t += 1 / 60) stepRitual(ritual);
    expect(sheet!.lit).toBe(true);
    // Back in the hand, there is no light behind it.
    takeTorchFromLog(ritual);
    expect(torch).toMatchObject({ held: true, on: true, stood: null });
    for (let t = 0; t < 0.2; t += 1 / 60) stepRitual(ritual);
    expect(sheet!.lit).toBe(false);
    toggleTorch(ritual);
    expect(torch.on).toBe(false);
  });

  it('is there to be taken back by hand, and never what is offered in place of the sheet', () => {
    const ritual = pine();
    const sheet = ritual.mothSheet!;
    hangSheet(sheet);
    takeTorchFromLog(ritual);
    standTorchBehindSheet(ritual);
    const at = outOfFrame(sheet, 0, SHEET.z + 0.7);
    const player = createPlayer(vec3(at.x, 0, at.z), sheet.rotation + Math.PI);
    const torchThere = { id: 'torch', x: at.x, z: at.z, reach: LOCOMOTION.eyeHeight, arc: Math.PI * 2, label: 'the torch' };
    const world = { radius: 20, obstacles: [], interactables: [torchThere, { id: CLOTHESLINE, x: sheet.x, z: sheet.z, reach: 1.5, arc: Math.PI * 2, label: 'the line' }], seed: 1, amplitude: 0 } as never;
    expect(offered(ritual, player, world)?.id).toBe(CLOTHESLINE);
    takeTorchFromLog(ritual);
  });

  it('is remembered for the beetle, once', () => {
    const ritual = pine();
    const sheet = ritual.mothSheet!;
    hangSheet(sheet);
    takeTorchFromLog(ritual);
    standTorchBehindSheet(ritual);
    ritual.weather.precipitation = 0;
    for (let t = 0; t < 3; t += 1 / 60) stepRitual(ritual);
    const beetle = sheet.visitors.find(({ kind }) => kind === 'beetle')!;
    sheet.litS = beetle.comesS;
    for (let t = 0; t < 25 && !beetle.known; t += 1 / 60) stepRitual(ritual);
    expect(beetle.known).toBe(true);
    const kept = ritual.traces.filter(({ id }) => id === `came-to:${CLOTHESLINE}`);
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept[0])).toContain('the beetle on it');
  });
});
