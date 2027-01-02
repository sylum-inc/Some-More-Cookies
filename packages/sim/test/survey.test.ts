import { describe, expect, it } from 'vitest';

import { createPlayer, createWorld } from '../src/locomotion.js';
import { vec3 } from '../src/types.js';
import { createRitual, stepRitual, type ActivityHint } from '../src/ritual.js';
import { offLine } from '../src/rail.js';
import { relativeBearing, surveySurroundings, waysFrom } from '../src/survey.js';

/**
 * The survey exists because the product narrates *change* and nobody had a way
 * to ask what is *here* (audit A5). These read it rather than hear it, which is
 * the only way to check it in this environment — but the thing being checked is
 * the sentences themselves, and those are the product.
 */

function world() {
  return createWorld({
    radius: 14,
    seed: 7,
    interactables: [
      { id: 'fire', x: 0, z: 0, reach: 1.45 },
      { id: 'woodpile', x: 1.7, z: -0.9, reach: 1.15 },
      { id: 'log-seat', x: -1.5, z: 0.9, reach: 1.0 },
      { id: 'machine', x: -3.2, z: -2.4, reach: 1.5 },
      // Far enough out that the survey should not mention it at all.
      { id: 'water-edge', x: 11, z: 4, reach: 1.9 },
    ],
  });
}

function ritualAt() {
  return createRitual({ campsiteSeed: 'survey', environmentId: 'pine_hollow' });
}

/** Something with a name, stood where a test wants it. */
type Place = ReturnType<typeof ritualAt>['landmarks'][number];
const place = (id: string, x: number, z: number, over: Partial<Place> = {}): Place => ({ id, label: `The ${id}`, note: '', kind: 'built', x, z, rotation: 0, introduced: false, afar: false, ...over }) as Place;

describe('surveying the campsite', () => {
  it('leads with what is in reach, because that is what you can act on', () => {
    const player = createPlayer(vec3(0.9, 0, 0));
    const lines = surveySurroundings(ritualAt(), player, world());
    expect(lines[0]).toMatch(/the fire/i);
  });

  it('says where things are relative to the body, not to the compass', () => {
    const player = createPlayer(vec3(0, 0, 0));
    player.facing = 0; // looking toward +x
    expect(relativeBearing(player, 5, 0)).toBe('straight ahead');
    expect(relativeBearing(player, -5, 0)).toBe('behind you');
    expect(relativeBearing(player, 0, 5)).toBe('to your right');
    expect(relativeBearing(player, 0, -5)).toBe('to your left');
  });

  it('does not read out the whole campsite', () => {
    // Standing away from the water: at eleven metres it is part of the
    // campsite and not part of what is around you.
    const player = createPlayer(vec3(-4, 0, -4));
    const lines = surveySurroundings(ritualAt(), player, world());
    // Nothing beyond the walking radius, and never a wall of text.
    expect(lines.join(' ')).not.toMatch(/water/i);
    expect(lines.length).toBeLessThanOrEqual(9);
  });

  it('knows one thing from several', () => {
    const thing = (id: string, label?: string) => ({ id, x: 3, z: 0, reach: 1, ...(label ? { label } : {}) });
    const said = (...things: ReturnType<typeof thing>[]): string => surveySurroundings(ritualAt(), createPlayer(vec3(0, 0, 0)), createWorld({ radius: 14, seed: 7, interactables: things })).join(' ');
    for (const many of ['The tide pools', 'The initials on the table', 'Creek stepping stones', 'The two cedars']) expect(said(thing('one', many))).toContain(`${many.charAt(0)}${many.slice(1).toLowerCase()} are `);
    for (const one of ['The line of stakes', 'The boot in the planks', 'The canoe rest', 'Red moss', 'The gauge board reads high']) expect(said(thing('one', one))).toContain(`${one.charAt(0)}${one.slice(1).toLowerCase()} is `);
    expect(said(thing('stones'), thing('marshmallows'))).toMatch(/A scatter of flat stones is .*The bag of marshmallows is /);
  });

  it('describes the fire it actually finds, not the fire in general', () => {
    // A campsite arrives with a fire already going, so the interesting
    // comparison is not lit against unlit — it is flames against the coals
    // they become, which is the distinction the whole roast depends on.
    const ritual = ritualAt();
    const player = createPlayer(vec3(4, 0, 0));

    const flames = surveySurroundings(ritual, player, world()).join(' ');
    expect(flames).toMatch(/burning/i);

    for (let i = 0; i < 60 * 900 && ritual.fire.flame >= 0.2; i += 1) {
      stepRitual(ritual, 1 / 60);
    }
    const coals = surveySurroundings(ritual, player, world()).join(' ');

    expect(coals, 'the survey said the same thing about two different fires').not.toBe(flames);
    expect(coals).toMatch(/coals|out\. The pit is cold/i);
  });

  it('gives distances in paces, because a campsite is not a map', () => {
    const player = createPlayer(vec3(0, 0, 0));
    const lines = surveySurroundings(ritualAt(), player, world()).join(' ');
    expect(lines).toMatch(/paces? away|right here/);
    expect(lines, 'a survey should not read out metres').not.toMatch(/\d+(\.\d+)? ?m\b/);
  });

  it('speaks the named places rather than reading out their ids', () => {
    // The first version said "You are in water-edge." A survey is prose or it
    // is nothing, and an id with no phrasing is left out rather than mangled.
    const player = createPlayer(vec3(0, 0, 0));
    const spoken = surveySurroundings(ritualAt(), player, world(), {
      places: ['fireside', 'water-edge', 'some-place-nobody-named'],
    }).join(' ');
    expect(spoken).toContain("by the fire and at the water's edge");
    expect(spoken).not.toMatch(/water-edge|some-place-nobody-named/);
  });

  it('says what is coming down and what is overhead, as it is now', () => {
    const ritual = ritualAt();
    const asked = (kind: (typeof ritual.weather)['kind'], over: Partial<typeof ritual.weather> = {}, dark = 1): string => {
      Object.assign(ritual.weather, { kind, precipitation: 0, fog: 0.04, cloudCover: 0.05, windSpeed: 0.6, ...over });
      Object.assign(ritual.stargazing.sky, { dark });
      return surveySurroundings(ritual, createPlayer(vec3(4, 0, 0)), world()).join(' ');
    };
    expect(asked('rain', { precipitation: 0.7, cloudCover: 1 })).toContain('raining hard');
    // Snow was rain, to anybody who could not see it.
    for (const precipitation of [0.2, 0.5]) expect(asked('snow', { precipitation, cloudCover: 0.95, fog: 0.45 })).toMatch(/snow(?!.*rain)/);
    // And a night that nobody could see six metres in was "still".
    expect(asked('fog', { precipitation: 0.02, fog: 0.9, cloudCover: 0.7, windSpeed: 0.35 })).toMatch(/thick fog(?!.*stars)/);
    expect(asked('clear')).toContain('the stars are out');
    expect(asked('clear', {}, 0), 'while the sun is going down').not.toContain('the stars are out');
  });

  it('always says something, even standing in an empty part of the campsite', () => {
    const player = createPlayer(vec3(12, 0, 12));
    const lines = surveySurroundings(ritualAt(), player, createWorld({ radius: 14, seed: 7 }));
    // The fire and the night, at minimum. Silence would be the one useless
    // answer to "what is around me".
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) expect(line.trim().length).toBeGreaterThan(0);
  });
});

/** Somewhere with a line of rails by it that goes a long way further than the campsite does. */
describe('beside a railway', () => {
  const LINE = { bearing: 0.7, offsetM: -7.4, gaugeM: 1.44, halfM: 400 };
  const ritual = createRitual({
    campsiteSeed: 'survey',
    environmentId: 'copperline_halt',
    world: { rail: { line: LINE, kept: 'a', ends: { out: { found: 'b', kept: 'c' }, back: { found: 'd', kept: 'e' } } } },
  });
  const halt = createWorld({ radius: 34, seed: 7, line: { ...LINE, halfWideM: 1.7 } });
  const from = (along: number, aside: number, facing: number): string[] => {
    const { x, z } = offLine(LINE, along, aside);
    return surveySurroundings(ritual, createPlayer(vec3(x, 0, z), facing), halt);
  };
  const ofRails = (lines: readonly string[]): string[] => lines.filter((line) => /rails/.test(line));

  it('says where it goes by, and which way it goes to somebody who is on it', () => {
    expect(ofRails(from(2, 5, LINE.bearing))).toEqual(['The rails go by to your left, about 7 paces away.']);
    expect(ofRails(from(2, -5, LINE.bearing))).toEqual(['The rails go by to your right, about 7 paces away.']);
    expect(ofRails(from(2, 30, LINE.bearing))).toEqual([]);
    expect(ofRails(from(100, 0, LINE.bearing))).toEqual(['The rails run on straight ahead, and behind you, for as far as there is anything.']);
    // The other way about, and side on to it.
    expect(ofRails(from(100, 0, LINE.bearing + Math.PI))).toEqual(['The rails run on straight ahead, and behind you, for as far as there is anything.']);
    expect(ofRails(from(100, 0, LINE.bearing + Math.PI / 2 - 0.1))).toEqual(['The rails run on to your left, and to your right, for as far as there is anything.']);
  });

  it('does not say that it goes on where it stops', () => {
    expect(ofRails(from(398, 0, LINE.bearing))).toEqual(['The rails stop here. They go back behind you, for as far as there is anything.']);
    expect(ofRails(from(-396, 0.5, LINE.bearing))).toEqual(['The rails stop here. They go back straight ahead, for as far as there is anything.']);
  });

  it('has the fire a long way off, from a long way off, and nothing about how it is burning', () => {
    const [near, far] = [from(2, 5, LINE.bearing), from(200, 0, LINE.bearing + Math.PI)];
    expect(near.some((line) => /long way off/.test(line))).toBe(false);
    expect(far.filter((line) => /fire/.test(line))).toEqual(['The fire is straight ahead, a long way off.']);
    for (const lines of [near, far]) for (const line of lines) expect(line).not.toMatch(/\d+ ?m\b|metres/);
  });

  it('calls what somebody has stood at the end of it what it is', () => {
    const { x, z } = offLine(LINE, -401, 0);
    const world = createWorld({ radius: 34, seed: 7, line: { ...LINE, halfWideM: 1.7 }, interactables: [{ id: 'the-chair', x, z, reach: 2.7 }] });
    const at = offLine(LINE, -399.4, 0);
    const lines = surveySurroundings(ritual, createPlayer(vec3(at.x, 0, at.z), LINE.bearing + Math.PI), world);
    expect(lines[0]).toBe('You are standing at a kitchen chair.');
  });
});

/**
 * The one thing this campsite is for.
 *
 * `ActivityEntry.prominence` marks exactly one activity per environment as
 * `signature` — the tide pools, the slot that answers you back, the box you
 * can sit in — and until the survey read it, the field decided nothing at all.
 * A player who can see the screen finds those by walking into them. The survey
 * is for the player who cannot, and a list of furniture is not an answer to
 * "what is here".
 */
describe('what this campsite is for', () => {
  const withActivities = (tip?: string) => {
    const ritual = createRitual({
      campsiteSeed: 'survey',
      environmentId: 'loonwater_narrows',
      world: {
        activities: [
          { id: 'fire-tending', label: 'Tend the fire', prominence: 'notable' },
          { id: 'loon-answering', label: 'Answer the loon', prominence: 'signature', at: 'the_point', ...(tip ? { tip } : {}) },
          { id: 'fishing', label: 'Fish the seam', prominence: 'available' },
        ],
      },
    });
    ritual.landmarks.push(place('the_point', 0.9, -12, { label: 'The point' }));
    return ritual;
  };

  it('names the signature activity and where that is, and nothing else from the list', () => {
    const lines = surveySurroundings(withActivities(), createPlayer(vec3(0.9, 0, 0)), world());
    const text = lines.join(' ');
    expect(text).toContain('Answer the loon. That is the thing this campsite is for.');
    // Facing east, with the point to the north of them.
    expect(text).toContain('The point is to your left, about 16 paces away.');
    expect(text).not.toContain('Tend the fire');
    expect(text).not.toContain('Fish the seam');
  });

  it('and how, where the campsite has something to say about that', () => {
    const lines = surveySurroundings(withActivities('Cup your hands and try the wail.'), createPlayer(vec3(0.9, 0, 0)), world());
    const what = lines.findIndex((line) => line.includes('is for.'));
    expect(lines.slice(what, what + 3)).toEqual(['Answer the loon. That is the thing this campsite is for.', 'Cup your hands and try the wail.', 'The point is to your left, about 16 paces away.']);
  });

  it('says nothing at all where the caller passes no activities', () => {
    const lines = surveySurroundings(ritualAt(), createPlayer(vec3(0.9, 0, 0)), world());
    expect(lines.join(' ')).not.toContain('is for');
  });

  it('names the activity even when it is not at anything', () => {
    const ritual = createRitual({
      campsiteSeed: 'survey',
      environmentId: 'mirror_flats',
      world: {
        activities: [{ id: 'stargazing', label: 'Stargaze', prominence: 'signature' }],
      },
    });
    const text = surveySurroundings(ritual, createPlayer(vec3(0.9, 0, 0)), world()).join(' ');
    expect(text).toContain('Stargaze. That is the thing this campsite is for.');
  });

  it('comes after what is in reach, because that is what you can act on now', () => {
    const lines = surveySurroundings(withActivities(), createPlayer(vec3(0.9, 0, 0)), world());
    const reach = lines.findIndex((line) => /the fire/i.test(line));
    const forWhat = lines.findIndex((line) => /is for/.test(line));
    expect(reach).toBeGreaterThanOrEqual(0);
    expect(forWhat).toBeGreaterThan(reach);
  });
});

/**
 * The same question, from somebody who can see.
 *
 * They had the survey as well, as a page: two hundred words over a quarter of
 * the picture. What they are after is which way, and how far.
 */
describe('the ways there are from here', () => {
  const camp = (places: readonly Place[], activities: readonly ActivityHint[] = []): ReturnType<typeof ritualAt> => {
    const ritual = createRitual({ campsiteSeed: 'ways', environmentId: 'pine_hollow', world: { activities } });
    ritual.landmarks.splice(0, ritual.landmarks.length, ...places);
    return ritual;
  };
  const dry = createWorld({ radius: 14, seed: 7 });
  const by = (x: number, z: number, id = 'water-edge') => createWorld({ radius: 14, seed: 7, interactables: [{ id, x, z, reach: 1.9 }] });

  it('is the fire, then what this campsite is for, and then the rest of it, the nearest first', () => {
    const ritual = camp([place('gate', 9, 0), place('post', 4, 0), place('line', 12, 0), place('stile', 7, 0)], [
      { id: 'moth-sheet', label: 'Hang the moth sheet', prominence: 'signature', at: 'line' },
      { id: 'wind-listening', label: 'Listen to the wall', prominence: 'notable', at: 'stile' },
      { id: 'fishing', label: 'Fish', prominence: 'notable' },
    ]);
    const ways = waysFrom(ritual, createPlayer(vec3(-3, 0, 0)), dry);
    // What there is to do somewhere is what it goes by.
    expect(ways.map(({ name }) => name)).toEqual(['The fire', 'Hang the moth sheet', 'The post', 'Listen to the wall', 'The gate']);
    expect(ways.map(({ paces }) => paces)).toEqual([4, 20, 9, 13, 16]);
  });

  it('points at each of them, and goes on pointing as they turn and as they walk', () => {
    const ritual = camp([place('post', 6, 0)]);
    const player = createPlayer(vec3(0, 0, 0));
    const to = (): { eighth: number; paces: number | null } => {
      const { eighth, paces } = waysFrom(ritual, player, dry).find(({ id }) => id === 'post')!;
      return { eighth, paces };
    };
    // Round to the left an eighth of a turn at a time, and it goes round to the right of them.
    const turned = Array.from({ length: 8 }, (_, i) => {
      player.facing = (-i * Math.PI) / 4;
      return to().eighth;
    });
    expect(turned).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    player.facing = 0;
    const walked = [0, 2, 4, 5.5].map((x) => {
      player.position.x = x;
      return to();
    });
    expect(walked).toEqual([{ eighth: 0, paces: 8 }, { eighth: 0, paces: 5 }, { eighth: 0, paces: 3 }, { eighth: 0, paces: 1 }]);
    player.position.x = 9;
    expect(to()).toEqual({ eighth: 4, paces: 4 });
    // Which is what it says to somebody who is having it read to them.
    expect(relativeBearing(player, 6, 0)).toBe('behind you');
  });

  it('has the way to where a thing always is, until they have got there and it is further on', () => {
    const ritual = camp([place('cairn', 9, 0)]);
    const to = (x: number, now: number): [number, number | null] => {
      const { eighth, paces } = waysFrom(ritual, createPlayer(vec3(x, 0, 0)), by(now, 0, 'cairn')).find(({ id }) => id === 'cairn')!;
      return [eighth, paces];
    };
    expect(to(0, 9)).toEqual(to(0, 19));
    expect(to(7, 9)).toEqual([0, 3]);
    expect(to(7, 19)).toEqual([0, 16]);
    // And once it is behind them that is where it is.
    expect(to(16, 19)).toEqual([0, 4]);
    expect(to(16, 9)).toEqual([4, 9]);
  });

  it('has no number on what nobody walks to, and has that last', () => {
    const ritual = camp([place('island', 5, 0, { afar: true }), place('post', 9, 0)]);
    expect(waysFrom(ritual, createPlayer(vec3(0, 0, 0)), dry).map(({ id, paces }) => [id, paces])).toEqual([['post', 12], ['island', null]]);
  });

  it('does not send anybody to where they are, or give them more than a list', () => {
    const places = Array.from({ length: 12 }, (_, i) => place(`post ${String(i)}`, 3 + i, 0));
    const ways = waysFrom(camp(places), createPlayer(vec3(0.5, 0, 0)), dry);
    expect(ways.some(({ id }) => id === 'fire')).toBe(false);
    expect(ways).toHaveLength(6);
    expect(waysFrom(camp(places), createPlayer(vec3(2, 0, 0)), dry)).toHaveLength(7);
  });

  it('has the water, unless one of the others is that already', () => {
    const here = createPlayer(vec3(0, 0, 0));
    const water = (ritual: ReturnType<typeof ritualAt>, world = by(8, 0)): string[] => waysFrom(ritual, here, world).map(({ name }) => name);
    expect(water(camp([]))).toEqual(['The water']);
    expect(water(camp([], [{ id: 'stone-skipping', label: 'Skip a stone', prominence: 'signature', at: 'water-edge' }]))).toEqual(['Skip a stone']);
    expect(water(camp([place('beck', 9, 1, { kind: 'water' })]))).toEqual(['The beck']);
    expect(water(camp([place('weir', -9, 1, { kind: 'water' })])), 'and another one, on the other side').toEqual(['The water', 'The weir']);
    expect(water(camp([]), by(8, 0, 'log-seat'))).toEqual([]);
  });

  it('does not say that a wall is where the shadows are, which are thrown from the fire', () => {
    const ritual = camp([place('wall', 6, 0)], [{ id: 'shadow-puppets', label: 'Make shadows', prominence: 'signature', at: 'wall' }]);
    expect(waysFrom(ritual, createPlayer(vec3(0, 0, 0)), dry).map(({ name }) => name)).toEqual(['The wall']);
  });
});
