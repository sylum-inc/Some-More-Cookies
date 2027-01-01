import { describe, expect, it } from 'vitest';
import {
  arrive,
  createRitual,
  lookCloser,
  stopLooking,
  stepRitual,
  hasDiscovered,
  isLookedAt,
  createPlayer,
  createWorld,
  offered,
  overTo,
  setPresence,
  vec3,
  visitLandmark,
  SIM_DT,
  type Interactable,
  type RitualState,
  type SecretDefinition,
} from '../src/index.js';

/**
 * The twenty-eight secrets that could not be found.
 *
 * `defaultConditions` infers `{ kind: 'inspecting', targetId: secret.id }` for
 * every `notes` and `strange-objects` secret, and nothing in the product ever
 * wrote `presence.inspecting` — so a shelf of shift entries stopping
 * mid-sentence, with the pencil still in the fold, was authored, validated,
 * shipped, and impossible to meet. These are about whether crouching over a
 * thing now finds it, and whether brushing past one still does not.
 */

const SECRETS: readonly SecretDefinition[] = [
  {
    id: 'the_tackle_cans',
    title: 'The tackle cans',
    discovery: 'Three coffee cans on the plank shelf, lids rusted on.',
    telling: 'Split shot, a spool of line gone brittle, and a hook somebody sharpened by hand.',
    channels: ['notes', 'strange-objects'],
    oneTime: false,
    leavesEvidence: null,
    rarity: 0.5,
    optional: true,
    gatesNothing: true,
  },
  {
    id: 'the_thirty_second_stake',
    title: 'The thirty-second stake',
    discovery: 'A survey stake out past the last of them, with a number that does not follow.',
    telling: 'Thirty-one of them run in a line. This one is thirty-two, and it is facing the wrong way.',
    channels: ['strange-objects'],
    oneTime: true,
    leavesEvidence: 'The stake stays leaning where you left it.',
    rarity: 0.2,
    optional: true,
    gatesNothing: true,
  },
  {
    id: 'the_light_on_the_road',
    title: 'The light on the road',
    discovery: 'Something crosses the far side of the bowl, a long way off.',
    telling: 'A lantern, at walking pace, going the other way.',
    channels: ['distant-sounds'],
    oneTime: false,
    leavesEvidence: null,
    rarity: 0.5,
    optional: true,
    gatesNothing: true,
  },
];

/** Somebody who is there: nothing is found by anybody who is still on the way in. */
function campsite(before: Pick<Parameters<typeof createRitual>[0], 'visitIndex' | 'knownSecrets'> = {}): RitualState {
  const ritual = createRitual({
    ...before,
    campsiteSeed: 'curio-camp',
    environmentId: 'pine_hollow',
    now: 0,
    walkableRadiusM: 34,
    world: {
      secrets: SECRETS,
      landmarks: [],
      trailBearing: 0.69,
      occupied: [{ x: 0, z: 0, radius: 0.62 }],
    },
  });
  arrive(ritual);
  return ritual;
}

/** Runs the world forward, with their head down at it all the while, or not. */
function crouchFor(ritual: RitualState, seconds: number, secretId: string | null): void {
  if (secretId !== null) lookCloser(ritual, secretId);
  for (let step = 0; step < Math.round(seconds / SIM_DT); step++) {
    setPresence(ritual, { inspecting: secretId });
    stepRitual(ritual, SIM_DT);
  }
}

describe('the things you find by looking', () => {
  it('gives every looked-at secret somewhere to be, and leaves the others alone', () => {
    const ritual = campsite();
    const ids = ritual.curios.map((curio) => curio.secretId);
    expect(ids).toContain('the_tackle_cans');
    expect(ids).toContain('the_thirty_second_stake');
    // A secret you witness rather than examine is not a thing standing in the
    // clearing, and giving it one would be a prop nobody wrote.
    expect(ids).not.toContain('the_light_on_the_road');
    expect(SECRETS.filter(isLookedAt)).toHaveLength(2);
  });

  it('puts them somewhere you can walk to, out of the fire', () => {
    const ritual = campsite();
    for (const curio of ritual.curios) {
      const distance = Math.hypot(curio.x, curio.z);
      expect(distance, `${curio.secretId} is in the fire`).toBeGreaterThan(2.2);
      expect(distance, `${curio.secretId} is outside the campsite`).toBeLessThan(34 - 1.3);
    }
  });

  it('puts them in the same place on every device, and a different one at each campsite', () => {
    const here = campsite().curios.map((c) => `${c.secretId}:${c.x.toFixed(3)}:${c.z.toFixed(3)}`);
    const again = campsite().curios.map((c) => `${c.secretId}:${c.x.toFixed(3)}:${c.z.toFixed(3)}`);
    expect(again).toEqual(here);

    const elsewhere = createRitual({
      campsiteSeed: 'a-different-camp',
      environmentId: 'pine_hollow',
      now: 0,
      walkableRadiusM: 34,
      world: { secrets: SECRETS, landmarks: [], trailBearing: 0.69 },
    }).curios.map((c) => `${c.secretId}:${c.x.toFixed(3)}:${c.z.toFixed(3)}`);
    expect(elsewhere).not.toEqual(here);
  });

  it('carries the title the catalogue already wrote, so nothing new is authored', () => {
    const ritual = campsite();
    expect(ritual.curios.map((c) => c.label)).toContain('The tackle cans');
  });

  it('looks like the thing its title says it is', () => {
    /*
     * A label reading "the tin in the creek" over a plank shelf tells the
     * player the world is arbitrary. The titles were written with the nouns
     * in them; the shape reads those rather than guessing from the channel,
     * which is what put a shelf under the tin in the first place.
     */
    const ritual = campsite();
    const shapeOf = (id: string): string | undefined => ritual.curios.find((c) => c.secretId === id)?.shape;
    expect(shapeOf('the_tackle_cans')).toBe('tin');
    expect(shapeOf('the_thirty_second_stake')).toBe('stake');
  });

  it('does not move one curio because another was renamed', () => {
    /*
     * The shape is drawn from the campsite's stream whether or not the title
     * names one, so a title edit cannot desynchronise the placements that
     * follow it. Without that, renaming the first secret would silently
     * relocate every other curio at the campsite.
     */
    const renamed = SECRETS.map((secret) =>
      secret.id === 'the_tackle_cans' ? { ...secret, title: 'The thing on the shelf' } : secret,
    );
    const before = campsite().curios.find((c) => c.secretId === 'the_thirty_second_stake');
    const after = createRitual({
      campsiteSeed: 'curio-camp',
      environmentId: 'pine_hollow',
      now: 0,
      walkableRadiusM: 34,
      world: { secrets: renamed, landmarks: [], trailBearing: 0.69, occupied: [{ x: 0, z: 0, radius: 0.62 }] },
    }).curios.find((c) => c.secretId === 'the_thirty_second_stake');
    expect(after?.x).toBe(before?.x);
    expect(after?.z).toBe(before?.z);
  });

  it('has what is found only once there only until it is, and then what that left, and all the rest where it was', () => {
    const known = (secretId: string, visitIndex: number) => {
      const secret = SECRETS.find(({ id }) => id === secretId)!;
      return { secretId, at: 90, visitIndex, oneTime: secret.oneTime, evidence: secret.oneTime ? secret.leavesEvidence : null };
    };
    const where = (ritual: RitualState) => ritual.curios.map(({ secretId, x, z }) => ({ secretId, x, z }));
    const first = campsite();
    expect(first.leftHere).toEqual([]);
    const later = campsite({ visitIndex: 5, knownSecrets: [known('the_thirty_second_stake', 3), known('the_tackle_cans', 2)] });
    expect(where(later)).toEqual(where(first).filter(({ secretId }) => secretId !== 'the_thirty_second_stake'));
    expect(later.leftHere).toEqual([{ secretId: 'the_thirty_second_stake', ago: 2 }]);
  });

  it('finds it when you crouch over it and keep looking', () => {
    const ritual = campsite();
    expect(hasDiscovered(ritual.discovery, 'the_tackle_cans')).toBe(false);
    // A common secret asks about eight and a half seconds of a held look.
    crouchFor(ritual, 20, 'the_tackle_cans');
    expect(hasDiscovered(ritual.discovery, 'the_tackle_cans')).toBe(true);
  });

  it('asks longer for a rarer one', () => {
    /*
     * `lerp(12, 5, rarity)`: the common one (rarity 0.5) asks 8.5 seconds and
     * the rare one (0.2) asks 10.6. Nine seconds is past the first and short
     * of the second, which is the whole claim.
     */
    const common = campsite();
    crouchFor(common, 9, 'the_tackle_cans');
    const rare = campsite();
    crouchFor(rare, 9, 'the_thirty_second_stake');
    expect(hasDiscovered(common.discovery, 'the_tackle_cans')).toBe(true);
    expect(hasDiscovered(rare.discovery, 'the_thirty_second_stake')).toBe(false);
    crouchFor(rare, 3, 'the_thirty_second_stake');
    expect(hasDiscovered(rare.discovery, 'the_thirty_second_stake')).toBe(true);
  });

  it('does not count the getting down to it as looking at it', () => {
    const ritual = campsite();
    lookCloser(ritual, 'the_tackle_cans');
    for (let step = 0; step < 20 / SIM_DT; step++) stepRitual(ritual, SIM_DT);
    expect(ritual.looking).toBe('the_tackle_cans');
    expect(hasDiscovered(ritual.discovery, 'the_tackle_cans')).toBe(false);
  });

  it('finds nothing at all if you only ever brush past it', () => {
    /*
     * The invariant the hold exists for: attention drains at one and a half
     * times the rate it accumulates, so glancing at a thing on your way to
     * the fire, over and over, never adds up to having looked at it.
     */
    const ritual = campsite();
    for (let cycle = 0; cycle < 200; cycle++) {
      crouchFor(ritual, 2, 'the_tackle_cans');
      stopLooking(ritual);
      crouchFor(ritual, 4, null);
    }
    expect(hasDiscovered(ritual.discovery, 'the_tackle_cans')).toBe(false);
  });

  it('stops looking when you straighten up, and does not quietly keep going', () => {
    const ritual = campsite();
    crouchFor(ritual, 5, 'the_tackle_cans');
    stopLooking(ritual);
    expect(ritual.presence.inspecting).toBeNull();
    expect(ritual.looking).toBeNull();
    crouchFor(ritual, 60, null);
    expect(hasDiscovered(ritual.discovery, 'the_tackle_cans')).toBe(false);
  });

  it('says what it is, so the find can be told rather than logged', () => {
    const ritual = campsite();
    crouchFor(ritual, 20, 'the_tackle_cans');
    const found = ritual.discoveryEvents.filter((event) => event.kind === 'discovered');
    expect(found.map((event) => event.secretId)).toContain('the_tackle_cans');
    const telling = found.find((event) => event.secretId === 'the_tackle_cans')?.telling ?? '';
    expect(telling).toContain('Split shot');
  });

  it('leans in before it tells you, so the wait has a shape', () => {
    const ritual = campsite();
    crouchFor(ritual, 6, 'the_tackle_cans');
    const noticing = ritual.discoveryEvents.filter((event) => event.kind === 'noticing');
    expect(noticing.map((event) => event.secretId)).toContain('the_tackle_cans');
  });
});

describe('what is offered where there is something to find', () => {
  /** A table with the tackle cans under it, and somebody in front of both. */
  function atTheTable(): { ritual: RitualState; offer: () => string | null } {
    const ritual = createRitual({
      campsiteSeed: 'curio-camp',
      environmentId: 'pine_hollow',
      now: 0,
      walkableRadiusM: 34,
      world: { secrets: SECRETS, trailBearing: 0.69, landmarks: [{ id: 'the_table', label: 'The table', kind: 'built', note: 'A table.', stands: { from: 'across', outM: 6, roomM: 1 } }] },
    });
    arrive(ritual);
    const interactables: Interactable[] = [
      { id: 'the_table', x: 6, z: 0, reach: 1.5, label: 'The table' },
      { id: 'look:the_tackle_cans', x: 6, z: 0, reach: 1.5, label: 'The tackle cans', stand: { x: 5.2, z: 0.4, lookAtY: 0.7 } },
    ];
    const world = createWorld({ seed: 1, radius: 34, obstacles: [], interactables });
    const player = createPlayer(vec3(5, 0, 0), 0);
    return { ritual, offer: () => offered(ritual, player, world)?.id ?? null };
  }

  it('is what it is on, until that has been looked at, and then it is that', () => {
    const { ritual, offer } = atTheTable();
    expect(offer()).toBe('the_table');
    visitLandmark(ritual, 'the_table');
    expect(offer()).toBe('look:the_tackle_cans');
  });

  it('is getting up again, for as long as they are down at it', () => {
    const { ritual, offer } = atTheTable();
    visitLandmark(ritual, 'the_table');
    lookCloser(ritual, 'the_tackle_cans');
    expect(offer()).toBe('look:the_tackle_cans');
    stopLooking(ritual);
    expect(ritual.curios.find(({ secretId }) => secretId === 'the_tackle_cans')?.looked).toBe(true);
  });

  it('walks to where it is looked at from, and ends up facing it', () => {
    const world = createWorld({ seed: 1, radius: 34, obstacles: [], interactables: [] });
    const goal = overTo({ id: 'look:x', x: 6, z: 0, reach: 1.5, stand: { x: 5.2, z: 0.4, lookAtY: 0.7 } }, createPlayer(vec3(0, 0, 0), 0), world);
    expect([goal.x, goal.z]).toEqual([5.2, 0.4]);
    expect(goal.at).toMatchObject({ x: 6, y: 0.7, z: 0 });
  });
});
