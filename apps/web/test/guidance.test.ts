/**
 * The one line of help at the bottom, and what it is about.
 *
 * It says how to do whatever they have in their hands, or are right up at. The
 * fire has things to say as well, and it has them to say for most of an evening,
 * so which of the two comes first is most of what this line is worth.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import {
  arrive,
  blowOnGrass,
  createRitual,
  describeFailingFire,
  hangSheet,
  isBanked,
  isEmberBed,
  leanIn,
  listenAtWall,
  offLine,
  putRadioDown,
  setPresence,
  stepRitual,
  standsAt,
  stepOffRail,
  stepUpOnRail,
  takeOutRegister,
  takeRadio,
  turnPage,
  vec3,
  WALL,
  type RitualState,
} from '@somemore/sim';
import { LINE } from '../src/scene/line.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { changesByItself, guidanceFor, hintKind } from '../src/ui/Hud.js';

function at(id: string): RitualState {
  const environment = getEnvironment(id)!;
  const ritual = createRitual({
    campsiteSeed: 'camp-night',
    environmentId: id,
    now: Date.parse('2026-12-21T22:30:00Z'),
    weatherProfile: environment.weather,
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
  });
  arrive(ritual);
  ritual.stage = 'at-fire';
  return ritual;
}
/** Near enough to a rail to step up on it. */
function besideTheRail(ritual: RitualState): void {
  const { x, z } = offLine(LINE, 20, 1.1);
  setPresence(ritual, { position: vec3(x, 0, z) });
}
const COALS = { flame: 0.05, emberMass: 0.4, ashCover: 0, emberTemp: 500 };
const FIRES: readonly [name: string, over: object, says: RegExp][] = [
  ['a few coals', { flame: 0, emberMass: 0.08, ashCover: 0, emberTemp: 300, logs: [] }, /something finer than a log/],
  ['ash', { flame: 0, emberMass: 0.3, ashCover: 0.9, emberTemp: 300 }, /^There is heat under the ash/],
];

describe('with a hand on the radio', () => {
  const line = (ritual: RitualState, controls: 'pointer' | 'keyboard'): string =>
    guidanceFor(ritual, 'at-fire', controls, 0, null, ritual.soak, ritual.mothSheet, undefined, true);

  it('is about the dial, whatever else there is to be told', () => {
    const ritual = at('loonwater_narrows');
    Object.assign(ritual.fire, FIRES[0]![1]);
    ritual.torch.held = true;
    expect(line(ritual, 'keyboard')).toBe('{left and right} turn the dial {E} leave it');
    expect(line(ritual, 'pointer')).toBe('{drag} turn the dial');
  });

  it('says that it can be walked about with, to somebody who has it with them, and how it is put down again', () => {
    const ritual = at('cedar_switchback');
    takeRadio(ritual);
    expect(line(ritual, 'keyboard')).toBe('{left and right} turn the dial {WASD} walk {E} put it down');
    expect(line(ritual, 'pointer')).toBe('{drag} turn the dial {tap} walk');
    // And on their back they are not about to.
    ritual.stargazing.posture = 'reclined';
    expect(line(ritual, 'keyboard')).toBe('{left and right} turn the dial {E} put it down');
    expect(line(ritual, 'pointer')).toBe('{drag} turn the dial');
    ritual.stargazing.posture = 'standing';
    // With its panel away it is still on its strap, and there is a button for a finger and a key for the rest.
    const without = (controls: 'pointer' | 'keyboard'): string => guidanceFor(ritual, 'at-fire', controls, 0, null, ritual.soak, ritual.mothSheet);
    expect(without('keyboard')).toBe('{N} a hand on the radio');
    expect(without('pointer')).not.toMatch(/radio/);
    putRadioDown(ritual, ritual.radio.home);
    expect(without('keyboard')).not.toMatch(/radio/);
    expect(line(ritual, 'keyboard')).toBe('{left and right} turn the dial {E} leave it');
  });
});

describe.each(FIRES)('when the fire is %s', (_, fire, says) => {
  let ritual: RitualState;
  const burn = (id: string): RitualState => {
    ritual = at(id);
    Object.assign(ritual.fire, fire);
    return ritual;
  };
  beforeEach(() => burn('loonwater_narrows'));
  const line = (controls: 'pointer' | 'keyboard' = 'pointer'): string => guidanceFor(ritual, 'at-fire', controls, 0, null, ritual.soak, ritual.mothSheet);

  it('says so, to somebody with nothing else to do', () => {
    expect(line()).toMatch(says);
    expect(line('keyboard')).toMatch(says);
    // Which is before being told what the keys do to a torch, or that there is something here to call to.
    ritual.torch.held = true;
    expect(line()).toMatch(says);
    expect(line('keyboard')).toMatch(says);
  });

  it('does not talk over what they have in their hands', () => {
    ritual.skipping.held = { massG: 60 } as never;
    expect(line()).toBe('{pull back} wind {sideways} spin {let go} throw');
    expect(line('keyboard')).toBe('{up and down} wind {left and right} tilt {[ ]} spin {T} throw');
    ritual.skipping.held = null;
    ritual.fishing.phase = 'nibble';
    expect(line(), 'and least of all this').toBe('Strike, now.');
    expect(line('keyboard')).toBe('{R} strike, now');
    ritual.fishing.phase = 'playing';
    expect(line('keyboard')).toMatch(/^\{hold R\} wind it in/);
    ritual.fishing.phase = 'stowed';
    ritual.calling.heldS = 0.5;
    expect(line()).toBe('{slide up} break it upward');
    ritual.calling.heldS = null;
    ritual.stargazing.posture = 'reclined';
    expect(line()).toBe('Hold something in view.');
    expect(line('keyboard')).toBe('{V} binoculars {C} sit up');
  });

  it('does not talk over what they are right up at', () => {
    burn('longlight_shore').tidepools!.over = 1;
    expect(line()).toMatch(/Touch the water/);
    burn('ashfall_barrens').landmarks.forEach((landmark) => (landmark.introduced = true));
    expect(line('keyboard')).toMatch(/how hot it is/);
    burn('pine_hollow').landmarks.forEach((landmark) => (landmark.introduced = true));
    const sheet = ritual.mothSheet!;
    hangSheet(sheet);
    sheet.hung = 1;
    expect(line()).toMatch(/light behind it/);
    Object.assign(sheet, { lit: true });
    ritual.torch.stood = sheet.stand;
    Object.assign(sheet.visitors[0]!, { doing: 'sitting' });
    leanIn(sheet, true);
    expect(line()).toBe('Hold a finger to one of them.');
    // Back from it, with nothing it is waiting for, there is the fire again.
    leanIn(sheet, false);
    expect(line()).toMatch(says);
    // And there is no holding a hand up to it until it has been seen to.
    burn('lantern_mesa');
    expect(line()).toMatch(says);
    ritual.shadowPlay!.being = 'hand';
    expect(line(), 'but one that is up is what this is about').toMatch(/^\{tap\} make another/);
    // Nor to a book that is open in front of them, and then it says nothing of anything while they read it.
    burn('meltwater_cirque');
    expect(line()).toMatch(says);
    const tin = ritual.landmarks.find(({ id }) => id === ritual.options.world.register!.at)!;
    setPresence(ritual, { position: vec3(tin.x, 0.9, tin.z) });
    expect(takeOutRegister(ritual)).toBe(true);
    expect(line()).toBe('{swipe} turn the pages');
    expect(line('keyboard')).toMatch(/^\{A D\} turn the pages/);
    turnPage(ritual.register!, -1);
    stepRitual(ritual);
    expect(line()).toBe('');
    expect(line('keyboard')).toBe('');
    // Nor to a wall that they have an ear to.
    burn('foxglove_fells');
    expect(line()).toMatch(says);
    const fold = ritual.landmarks.find(({ id }) => id === ritual.options.world.listening!.at)!;
    const { x, z } = standsAt(fold, WALL.long / 2);
    setPresence(ritual, { position: vec3(x, 0, z) });
    expect(listenAtWall(ritual)).toBe(true);
    expect(line()).toMatch(/^\{drag\} along the wall/);
    expect(line('keyboard')).toMatch(/^\{arrows\} along the wall/);
    // Nor to grass they might pick, until there is a blade of it between their thumbs.
    burn('sweetgrass_coulee');
    setPresence(ritual, { position: vec3(5, 0, 2) });
    expect(line()).toMatch(says);
    expect(blowOnGrass(ritual)).toBe(true);
    ritual.whistle!.blownS = 0.4;
    expect(line()).toMatch(/^\{slide up\} tighter/);
    expect(line('keyboard')).toMatch(/^\{up\} tighter/);
    // Somebody who can do it is told nothing, by the fire or by this.
    ritual.whistle!.can = true;
    expect(line()).toBe('');
  });

  it('says so to somebody who is beside a rail, and not to somebody who is up on one, or the whole way down the line', () => {
    burn('copperline_halt');
    besideTheRail(ritual);
    expect(line()).toMatch(says);
    expect(line('keyboard')).toMatch(says);
    expect(stepUpOnRail(ritual)).toBe(true);
    expect(line()).toMatch(/^\{hold\} walk on/);
    expect(line('keyboard')).toMatch(/^\{W\} walk on/);
    // The third time there is nothing left to be told about that, and it is still what they are doing.
    burn('copperline_halt');
    const { x, z } = offLine(LINE, 380, 1);
    setPresence(ritual, { position: vec3(x, 0, z) });
    expect(line('keyboard')).toBe('{B} back to the fire');
  });
});

describe('up on a rail', () => {
  const line = (ritual: RitualState, keys = false, stage: 'at-fire' | 'after' = 'at-fire'): string => guidanceFor(ritual, stage, keys ? 'keyboard' : 'pointer');

  it('says how that is done, and then what they were doing wrong, and then leaves them to it', () => {
    const ritual = at('copperline_halt');
    besideTheRail(ritual);
    expect(line(ritual)).toBe('{tap} walk {drag} look');
    stepUpOnRail(ritual);
    for (const stage of ['at-fire', 'after'] as const) {
      expect(line(ritual, false, stage)).toMatch(/^\{hold\} walk on \{slide\} lean/);
      expect(line(ritual, true, stage)).toMatch(/^\{W\} walk on/);
    }
    // Which is before what a torch is for. That is in one hand, and out to one side.
    ritual.torch.held = true;
    expect(line(ritual)).toMatch(/^\{hold\} walk on/);
    expect(line(ritual, true)).toMatch(/^\{W\} walk on/);
    ritual.torch.held = false;
    ritual.rail!.times = 2;
    expect(line(ritual)).toMatch(/not at your feet/);
    stepOffRail(ritual);
    for (let i = 0; i < 40; i++) stepRitual(ritual);
    expect(line(ritual)).toBe('{tap} walk {drag} look');
  });

  it('says how to get back to somebody at the far end of it, by keys, and not to somebody who is lying there', () => {
    const ritual = at('copperline_halt');
    const { x, z } = offLine(LINE, 380, 1);
    setPresence(ritual, { position: vec3(x, 0, z) });
    expect(line(ritual, true)).toBe('{B} back to the fire');
    expect(line(ritual, true, 'after')).toBe('{B} back to the fire');
    expect(line(ritual)).toBe('{tap} walk {drag} look');
    ritual.stargazing.posture = 'reclined';
    expect(line(ritual, true)).toBe('{V} binoculars {C} sit up');
  });
});

it('says that there is grass to blow on where there is some, and not again once they have', () => {
  const ritual = at('sweetgrass_coulee');
  setPresence(ritual, { position: vec3(5, 0, 2) });
  const line = (keys = false): string => guidanceFor(ritual, 'at-fire', keys ? 'keyboard' : 'pointer');
  expect(line()).toMatch(/^\{tap\} pick a blade of grass/);
  expect(line(true)).toMatch(/^\{H\} pick a blade of grass/);
  // It is all trodden down by the fire.
  setPresence(ritual, { position: vec3(1.8, 0, 1) });
  expect(line()).toBe('{tap} walk {drag} look');
  setPresence(ritual, { position: vec3(5, 0, 2) });
  ritual.whistleEvents.push({ kind: 'blew', at: 1, came: 'flapped', tight: 0.3 });
  expect(line()).toBe('{tap} walk {drag} look');
});

it('leaves it to the world to say that the fire has burned down', () => {
  // Which it does as it happens, and this was under that, saying it again.
  const ritual = at('pine_hollow');
  Object.assign(ritual.fire, COALS);
  expect(isEmberBed(ritual.fire)).toBe(true);
  expect(describeFailingFire(ritual.fire)).toMatch(/bed of coals/);
  expect(guidanceFor(ritual, 'at-fire')).not.toMatch(/coals|fire/);
});

it('is a fire with nothing to say about itself while it is burning', () => {
  const ritual = at('pine_hollow');
  expect(isEmberBed(ritual.fire) || isBanked(ritual.fire)).toBe(false);
  expect(guidanceFor(ritual, 'at-fire')).toBe('{tap} walk {drag} look');
  expect(guidanceFor(ritual, 'at-fire', 'keyboard')).toBe('{WASD} walk {arrows} look');
  ritual.torch.held = true;
  expect(guidanceFor(ritual, 'at-fire', 'keyboard')).toBe('{G} twist the head {F} put it out');
  // By hand it goes where the finger does, and there is a button for the rest.
  expect(guidanceFor(ritual, 'at-fire')).toBe('{tap} walk {drag} look');
});

describe('a finished one', () => {
  it('says which key takes it out and which one bites it, and what a hand does', () => {
    const ritual = at('pine_hollow');
    ritual.machine.stage = 'revealed';
    Object.assign(ritual.machine, { loaded: true, door: 1 });
    expect(guidanceFor(ritual, 'reveal', 'keyboard')).toBe('{Enter} take it out');
    expect(guidanceFor(ritual, 'reveal')).toBe('{pull} it out');
    expect(guidanceFor(ritual, 'eating', 'keyboard')).toBe('{Enter} take a bite');
    expect(guidanceFor(ritual, 'eating')).toBe('{tap} take a bite');
    // And once they have, they know.
    ritual.bite.bites = 1;
    for (const controls of ['keyboard', 'pointer'] as const) expect(guidanceFor(ritual, 'eating', controls)).toBe('');
  });
});

describe('how long a hint is wanted for', () => {
  it('is every time, where there are two seconds to do it in', () => {
    const ritual = at('loonwater_narrows');
    ritual.fishing.phase = 'nibble';
    expect(hintKind(ritual, 'at-fire')).toBe('now');
    // With a stone in the other hand it is not the float they are looking at.
    ritual.skipping.held = {} as RitualState['skipping']['held'];
    expect(hintKind(ritual, 'at-fire')).toBe('once');
    ritual.marshmallow.burning = true;
    expect(hintKind(ritual, 'roasting')).toBe('now');
    ritual.marshmallow.burning = false;
    // And while they are pulling it back, since one that comes off without a word is a slip.
    expect([0, 0.1, 0.5].map((withdraw) => hintKind(ritual, 'roasting', withdraw))).toEqual(['once', 'once', 'now']);
  });

  it('is until it is done, where the evening is waiting for it', () => {
    const ritual = at('pine_hollow');
    for (const stage of ['assembling', 'machine', 'reveal', 'eating'] as const) expect(hintKind(ritual, stage), stage).toBe('next');
    // Turning it is one thing. That it is brown all round, and how it comes off, is another.
    expect(hintKind(ritual, 'roasting')).toBe('once');
    for (const patch of ritual.marshmallow.patches) patch.brown = 0.6;
    expect(hintKind(ritual, 'roasting')).toBe('next');
    // One that has dropped into the fire is on nobody's stick, however well it burns there. And it drops by itself.
    ritual.stage = ritual.making = 'roasting';
    const page = (): string => changesByItself(ritual, false, { power: 0, tilt: 0, spin: 0 });
    ritual.marshmallow.burning = true;
    const before = page();
    ritual.marshmallow.fallen = true;
    expect(page(), 'the page is drawn again when it does').not.toBe(before);
    expect(hintKind(ritual, 'roasting')).toBe('next');
    expect(guidanceFor(ritual, 'roasting')).toBe('It fell in. {pull right back} take another');
    expect(guidanceFor(ritual, 'roasting', 'keyboard')).toBe('It fell in. {down} take another');
    expect([guidanceFor(ritual, 'roasting', 'pointer', 0.5), hintKind(ritual, 'roasting', 0.5)]).toEqual(['Keep pulling.', 'now']);
    // Nobody can do anything about a machine that is busy.
    for (const stage of ['processing', 'transforming', 'freezing'] as const) {
      ritual.machine.stage = stage;
      expect(hintKind(ritual, 'machine'), stage).toBe('once');
    }
  });

  it('is long enough to have been read, for everything there is to try', () => {
    for (const { id } of ENVIRONMENTS) for (const stage of ['at-fire', 'after'] as const) expect(hintKind(at(id), stage), id).toBe('once');
  });
});
