import { describe, expect, it } from 'vitest';
import {
  arrive,
  createRitual,
  curiosAmong,
  gatherFuel,
  lookCloser,
  stopLooking,
  stepRitual,
  hasDiscovered,
  isLookedAt,
  standsInTheRock,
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
 * The secrets that are found by looking at something.
 *
 * `defaultConditions` infers `{ kind: 'inspecting', targetId: secret.id }` for
 * every `notes` and `strange-objects` secret, and for a long while nothing in
 * the product ever wrote `presence.inspecting`, so a shelf of shift entries
 * that stop in the middle of a sentence was authored, validated, shipped, and
 * impossible to meet. These are about whether keeping their head down at a
 * thing finds it, and whether brushing past one still does not. Where each of
 * them is belongs to the campsites, and is held by `finds.test.ts`.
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
function campsite(before: Pick<Parameters<typeof createRitual>[0], 'visitIndex' | 'knownSecrets'> = {}, secrets = SECRETS): RitualState {
  const ritual = createRitual({
    ...before,
    campsiteSeed: 'curio-camp',
    environmentId: 'pine_hollow',
    now: 0,
    walkableRadiusM: 34,
    world: {
      secrets,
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
  it('are those of its secrets that are looked at, and none of the others', () => {
    const ritual = campsite();
    // One that is witnessed rather than looked at is not a thing that lies about.
    expect(ritual.curios.map(({ secretId }) => secretId)).toEqual(['the_tackle_cans', 'the_thirty_second_stake']);
    expect(SECRETS.filter(isLookedAt)).toHaveLength(2);
    expect(ritual.curios.every(({ looked }) => !looked)).toBe(true);
  });

  it('go by what there is to look at, where the title does not say that', () => {
    const stake: SecretDefinition = { ...SECRETS[1]!, title: 'Thirty-two of thirty-one', called: 'the last of the stakes' };
    expect(curiosAmong([SECRETS[0]!, stake]).map(({ label }) => label)).toEqual(['The tackle cans', 'the last of the stakes']);
  });

  it('has what is found only once there only until it is, and then what that left, and has all the rest', () => {
    const known = (secretId: string, visitIndex: number) => {
      const secret = SECRETS.find(({ id }) => id === secretId)!;
      return { secretId, at: 90, visitIndex, oneTime: secret.oneTime, evidence: secret.oneTime ? secret.leavesEvidence : null };
    };
    const first = campsite();
    expect(first.leftHere).toEqual([]);
    const later = campsite({ visitIndex: 5, knownSecrets: [known('the_thirty_second_stake', 3), known('the_tackle_cans', 2)] });
    expect(later.curios).toEqual(first.curios.filter(({ secretId }) => secretId !== 'the_thirty_second_stake'));
    expect(later.leftHere).toEqual([{ secretId: 'the_thirty_second_stake', ago: 2 }]);
  });

  it('has what one of them left to be read, on any evening after that one, and nothing more to find in it', () => {
    const light: SecretDefinition = { ...SECRETS[2]!, oneTime: true, leavesEvidence: 'A card on the post.', leaves: { called: 'The card on the post', reads: 'Lantern seen. Nobody with it.' } };
    const secrets = [...SECRETS.slice(0, 2), light];
    expect(campsite({}, secrets).curios.map(({ secretId }) => secretId)).not.toContain(light.id);
    const later = campsite({ visitIndex: 3, knownSecrets: [{ secretId: light.id, at: 200, visitIndex: 1, oneTime: true, evidence: light.leavesEvidence }] }, secrets);
    expect(later.curios.at(-1)).toEqual({ secretId: light.id, label: 'The card on the post', looked: false, there: true, reads: 'Lantern seen. Nobody with it.' });
    crouchFor(later, 30, light.id);
    expect(later.curios.at(-1)!.looked).toBe(true);
    expect(later.discoveryEvents).toEqual([]);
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
  /** A table with the tackle cans under it and some wood beside it, and somebody in front of all three. */
  function atTheTable(): { ritual: RitualState; offer: () => string | null } {
    const ritual = createRitual({
      campsiteSeed: 'curio-camp',
      environmentId: 'pine_hollow',
      now: 0,
      walkableRadiusM: 34,
      world: {
        secrets: SECRETS,
        trailBearing: 0.69,
        landmarks: [{ id: 'the_table', label: 'The table', kind: 'built', note: 'A table.', stands: { from: 'across', outM: 6, roomM: 1 } }],
        fuel: [{ woodId: 'pine', weight: 1, foundAs: 'Under the table.', moistureBias: 0, by: 'the_table', sorts: { log: 3 } }],
      },
    });
    arrive(ritual);
    const interactables: Interactable[] = [
      { id: 'the_table', x: 6, z: 0, reach: 1.5, label: 'The table' },
      { id: 'look:the_tackle_cans', x: 6, z: 0, reach: 1.5, label: 'The tackle cans', stand: { x: 5.2, z: 0.4, lookAtY: 0.7 } },
      { id: 'fuel-pine-log', x: 5.9, z: 0.6, reach: 1.3, arc: 1.4, label: 'pine for the fire' },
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

  it('is the wood that is kept there after that, for as long as there is any', () => {
    // It was the table over again, and the wood was only to be had by whoever pressed on it.
    const { ritual, offer } = atTheTable();
    visitLandmark(ritual, 'the_table');
    lookCloser(ritual, 'the_tackle_cans');
    stopLooking(ritual);
    for (let taken = 0; taken < 3; taken++) {
      expect(offer()).toBe('fuel-pine-log');
      expect(gatherFuel(ritual, 'fuel-pine-log')).toBeTruthy();
    }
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

describe('the sky, in the water that there is in a hole in the rock', () => {
  const SKY: SecretDefinition = { ...SECRETS[2]!, id: 'the_sky_in_it', title: 'The pothole full of sky', called: 'The sky in the pothole', mirroredIn: 'pothole', telling: 'There are stars underneath you.', channels: ['campsite-changes'], rarity: 0.4 };
  const STILL = { cloudCover: 0.05, windSpeed: 1.2, precipitation: 0, fog: 0 };
  const LOOK = `look:${SKY.id}`;

  /** Somebody beside it, late on a night without a moon, and for the first time. */
  function beside(waterLevel = 0.8) {
    const ritual = createRitual({
      campsiteSeed: 'curio-camp',
      environmentId: 'lantern_mesa',
      now: Date.parse('2026-09-13T04:30:00Z'),
      walkableRadiusM: 34,
      world: { secrets: [SECRETS[0]!, SKY], trailBearing: 0.69, landmarks: [{ id: 'pothole', label: 'The pothole', kind: 'water', note: 'A basin in the rock.', stands: { from: 'across', outM: 8, roomM: 1.5 } }] },
    });
    arrive(ritual);
    Object.assign(ritual.stargazing, { epochMs: Date.parse('2026-09-13T04:30:00Z'), elapsed: 0, secondsUntilSkyRefresh: 0 });
    Object.assign(ritual.landmarks[0]!, { waterLevel });
    visitLandmark(ritual, 'pothole');
    const interactables: Interactable[] = [{ id: 'pothole', x: 6, z: 0, reach: 1.5, label: 'The pothole' }, { id: LOOK, x: 6, z: 0, reach: 1.5, label: SKY.called! }];
    const world = createWorld({ seed: 1, radius: 34, obstacles: [], interactables });
    const player = createPlayer(vec3(5, 0, 0), 0);
    const curio = ritual.curios.find(({ secretId }) => secretId === SKY.id)!;
    return {
      ritual,
      curio,
      offer: () => offered(ritual, player, world)?.id ?? null,
      /** So long of that weather, with their head over it if they have got down to it. */
      goOn(seconds: number, weather: Partial<typeof STILL> = {}) {
        for (let step = 0; step < Math.round(seconds / SIM_DT); step++) {
          Object.assign(ritual.weather, { ...STILL, ...weather });
          setPresence(ritual, { inspecting: ritual.looking, facing: 1.1, pitch: -0.7 });
          stepRitual(ritual, SIM_DT);
        }
      },
    };
  }

  it('stands as high in it as there has been rain for: none, a dish of it, or up to the brim', () => {
    expect([0, 0.1, 0.2].map(standsInTheRock)).toEqual([null, null, null]);
    expect([0.75, 0.9, 1].map(standsInTheRock)).toEqual([1, 1, 1]);
    const dish = standsInTheRock(0.25)!;
    expect(dish).toBeGreaterThan(0);
    expect(dish).toBeLessThan(0.15);
    expect(standsInTheRock(0.5)!).toBeGreaterThan(dish);
  });

  it('is there when it is dark and clear and nothing stirs it, and there is water to have it in, and at no other time', () => {
    for (const [what, weather, level, is] of [
      ['full', {}, 0.9, true],
      ['a dish of it', {}, 0.25, true],
      ['dry', {}, 0.1, false],
      ['clouded over', { cloudCover: 0.97 }, 0.9, false],
      ['raining', { precipitation: 0.3 }, 0.9, false],
      ['blowing', { windSpeed: 9 }, 0.9, false],
    ] as const) {
      const { curio, goOn } = beside(level);
      expect(curio.there, 'before anybody has looked at the sky at all').toBe(false);
      goOn(0.5, weather);
      expect(curio.there, what).toBe(is);
    }
    const { ritual, curio, goOn } = beside();
    Object.assign(ritual.stargazing, { epochMs: Date.parse('2026-09-12T19:00:00Z') });
    goOn(0.5);
    expect(curio.there, 'in the afternoon').toBe(false);
    // What lies about is there whatever the weather.
    expect(ritual.curios.find(({ secretId }) => secretId === 'the_tackle_cans')!.there).toBe(true);
  });

  it('does not come and go with every breath of wind', () => {
    const { curio, goOn } = beside();
    goOn(0.2, { windSpeed: 6 });
    expect(curio.there).toBe(false);
    goOn(0.2, { windSpeed: 5 });
    expect(curio.there).toBe(true);
    goOn(0.2, { windSpeed: 6 });
    expect(curio.there).toBe(true);
    goOn(0.2, { windSpeed: 7 });
    expect(curio.there).toBe(false);
  });

  it('is offered while it is there, and when it is not there is only the pothole', () => {
    const { ritual, offer, goOn } = beside();
    goOn(0.2, { cloudCover: 0.97 });
    expect(offer()).toBe('pothole');
    expect(lookCloser(ritual, SKY.id)).toBeNull();
    expect(ritual.looking).toBeNull();
    goOn(0.2);
    expect(offer()).toBe(LOOK);
    expect(lookCloser(ritual, SKY.id)?.label).toBe('The sky in the pothole');
    expect(ritual.looking).toBe(SKY.id);
  });

  it('is found on the first night, by looking into it, and one meteor goes by under them before it is', () => {
    const { ritual, goOn } = beside();
    goOn(0.2);
    lookCloser(ritual, SKY.id);
    let over = 0;
    let nearest = Infinity;
    for (let s = 0; s < 30 && !hasDiscovered(ritual.discovery, SKY.id); s += 0.05) {
      goOn(0.05);
      // It is where they look, and as far over the horizon as they are looking under it: that is what is in the water there.
      const mine = ritual.stargazing.meteors.find(({ seen, brightness }) => seen && brightness === 1);
      if (!mine) continue;
      over += 0.05;
      nearest = Math.min(nearest, Math.hypot(mine.altitude - 0.7, Math.cos(0.7) * Math.sin(mine.azimuth - (1.1 - Math.PI / 2))));
    }
    expect(ritual.discoveryEvents.filter(({ kind }) => kind === 'discovered').map(({ telling }) => telling)).toEqual(['There are stars underneath you.']);
    expect(nearest).toBeLessThan(0.05);
    expect(over).toBeGreaterThan(0.5);
    expect(over, 'one of them').toBeLessThan(1.1);
  });

  it('is not found by going on looking once a cloud has covered them', () => {
    const { ritual, goOn } = beside();
    goOn(0.2);
    lookCloser(ritual, SKY.id);
    goOn(2);
    goOn(60, { cloudCover: 0.97 });
    expect(hasDiscovered(ritual.discovery, SKY.id)).toBe(false);
    // They are down there all the same, and can get up again.
    expect(ritual.looking).toBe(SKY.id);
    goOn(15);
    expect(hasDiscovered(ritual.discovery, SKY.id)).toBe(true);
  });
});
