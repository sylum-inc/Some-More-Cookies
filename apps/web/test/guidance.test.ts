/**
 * The one line of help at the bottom, and what it is about.
 *
 * It says how to do whatever they have in their hands, or are right up at. The
 * fire has things to say as well, and it has them to say for most of an evening,
 * so which of the two comes first is most of what this line is worth.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { getEnvironment } from '@somemore/content';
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
  setPresence,
  stepRitual,
  standsAt,
  stepOffRail,
  stepUpOnRail,
  takeOutRegister,
  turnPage,
  vec3,
  WALL,
  type RitualState,
} from '@somemore/sim';
import { LINE } from '../src/scene/line.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { guidanceFor } from '../src/ui/Hud.js';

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
  ['ash', { flame: 0, emberMass: 0.3, ashCover: 0.9, emberTemp: 300 }, /Grey ash/],
];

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
    // Which is before being told how to sweep the beam of a torch, or that there is something here to call to.
    ritual.torch.held = true;
    expect(line()).toMatch(says);
  });

  it('does not talk over what they have in their hands', () => {
    ritual.skipping.held = { massG: 60 } as never;
    expect(line()).toMatch(/Pull back to wind it up/);
    ritual.skipping.held = null;
    ritual.fishing.phase = 'nibble';
    expect(line(), 'and least of all this').toMatch(/The float is under/);
    ritual.fishing.phase = 'playing';
    expect(line('keyboard')).toMatch(/Hold R to wind it in/);
    ritual.fishing.phase = 'stowed';
    ritual.calling.heldS = 0.5;
    expect(line()).toMatch(/slide up for the break/);
    ritual.calling.heldS = null;
    ritual.stargazing.posture = 'reclined';
    expect(line()).toMatch(/Look up/);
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
    expect(line()).toMatch(/Hold a finger to one of them/);
    // Back from it, with nothing it is waiting for, there is the fire again.
    leanIn(sheet, false);
    expect(line()).toMatch(says);
    // And there is no holding a hand up to it until it has been seen to.
    burn('lantern_mesa');
    expect(line()).toMatch(says);
    ritual.shadowPlay!.being = 'hand';
    expect(line(), 'but one that is up is what this is about').toMatch(/Tap it/);
    // Nor to a book that is open in front of them, and then it says nothing of anything while they read it.
    burn('meltwater_cirque');
    expect(line()).toMatch(says);
    const tin = ritual.landmarks.find(({ id }) => id === ritual.options.world.register!.at)!;
    setPresence(ritual, { position: vec3(tin.x, 0.9, tin.z) });
    expect(takeOutRegister(ritual)).toBe(true);
    expect(line()).toMatch(/Swipe to turn the pages/);
    expect(line('keyboard')).toMatch(/A and D turn the pages/);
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
    expect(line()).toMatch(/Pull the stones along/);
    expect(line('keyboard')).toMatch(/The arrows go along the wall/);
    // Nor to grass they might pick, until there is a blade of it between their thumbs.
    burn('sweetgrass_coulee');
    setPresence(ritual, { position: vec3(5, 0, 2) });
    expect(line()).toMatch(says);
    expect(blowOnGrass(ritual)).toBe(true);
    ritual.whistle!.blownS = 0.4;
    expect(line()).toMatch(/Slide up as you blow/);
    expect(line('keyboard')).toMatch(/The up arrow pulls it tighter/);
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
    expect(line()).toMatch(/^Hold to walk on/);
    expect(line('keyboard')).toMatch(/^W walks on/);
    // The third time there is nothing left to be told about that, and it is still what they are doing.
    burn('copperline_halt');
    const { x, z } = offLine(LINE, 380, 1);
    setPresence(ritual, { position: vec3(x, 0, z) });
    expect(line('keyboard')).toMatch(/^B walks you back/);
  });
});

describe('up on a rail', () => {
  const line = (ritual: RitualState, keys = false, stage: 'at-fire' | 'after' = 'at-fire'): string => guidanceFor(ritual, stage, keys ? 'keyboard' : 'pointer');

  it('says how that is done, and then what they were doing wrong, and then leaves them to it', () => {
    const ritual = at('copperline_halt');
    besideTheRail(ritual);
    expect(line(ritual)).toMatch(/Tap to walk/);
    stepUpOnRail(ritual);
    for (const stage of ['at-fire', 'after'] as const) {
      expect(line(ritual, false, stage)).toMatch(/^Hold to walk on, and slide to lean/);
      expect(line(ritual, true, stage)).toMatch(/^W walks on/);
    }
    // Which is before what a torch is for. That is in one hand, and out to one side.
    ritual.torch.held = true;
    expect(line(ritual)).toMatch(/^Hold to walk on/);
    ritual.torch.held = false;
    ritual.rail!.times = 2;
    expect(line(ritual)).toMatch(/not at your feet/);
    stepOffRail(ritual);
    for (let i = 0; i < 40; i++) stepRitual(ritual);
    expect(line(ritual)).toMatch(/Tap to walk/);
  });

  it('says how to get back to somebody at the far end of it, by keys, and not to somebody who is lying there', () => {
    const ritual = at('copperline_halt');
    const { x, z } = offLine(LINE, 380, 1);
    setPresence(ritual, { position: vec3(x, 0, z) });
    expect(line(ritual, true)).toBe('B walks you back to the fire.');
    expect(line(ritual, true, 'after')).toBe('B walks you back to the fire.');
    expect(line(ritual)).toMatch(/Tap to walk/);
    ritual.stargazing.posture = 'reclined';
    expect(line(ritual, true)).toMatch(/Look up/);
  });
});

it('says that there is grass to blow on where there is some, and not again once they have', () => {
  const ritual = at('sweetgrass_coulee');
  setPresence(ritual, { position: vec3(5, 0, 2) });
  const line = (keys = false): string => guidanceFor(ritual, 'at-fire', keys ? 'keyboard' : 'pointer');
  expect(line()).toMatch(/pick a blade of grass/);
  expect(line(true)).toMatch(/^H picks a blade of grass/);
  // It is all trodden down by the fire.
  setPresence(ritual, { position: vec3(1.8, 0, 1) });
  expect(line()).toMatch(/Tap to walk/);
  setPresence(ritual, { position: vec3(5, 0, 2) });
  ritual.whistleEvents.push({ kind: 'blew', at: 1, came: 'flapped', tight: 0.3 });
  expect(line()).toMatch(/Tap to walk/);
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
  expect(guidanceFor(ritual, 'at-fire')).toMatch(/Tap to walk/);
  ritual.torch.held = true;
  expect(guidanceFor(ritual, 'at-fire')).toMatch(/sweep the beam/);
});
