/**
 * What a campsite sounds like, as far as that is the air in it.
 *
 * Every environment in the catalogue has had a written soundscape since the
 * content was authored — a wind character and what that wind moves through, who
 * sings, how much of it is water, a reverb space, and the level of its quiet
 * floor. The audio bridge used one hardcoded preset for all twelve of them, so a
 * snowfield with no insects and a canyon with a river in it came out as the same
 * bed of pine wind. Then it read them, and still every one was the same wind, the
 * same brook and the same cricket at twelve volumes.
 *
 * What the words come to is here. What comes out of it is in `audio-night.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';
import { ambienceFromCampsite, frontLevel, inTheWind, windLevel, type CampsiteAmbienceSpec } from '../src/audio/ambience.js';
import { WHO_SINGS } from '../src/audio/insects.js';

const PINE: CampsiteAmbienceSpec = {
  wind: { character: 'breathing', baseLevel: 0.22, gustiness: 0.3, material: 'pine needles, thirty feet up' },
  waterPresence: 0.55,
  reverb: 'openForest',
  nightFloorDb: -52,
};

const SNOWFIELD: CampsiteAmbienceSpec = {
  wind: { character: 'katabatic', baseLevel: 0.5, gustiness: 0.16, material: 'bare rock and old snow, nothing to catch it' },
  waterPresence: 0,
  reverb: 'snowfield',
  nightFloorDb: -68,
};

/** As the game hands them over. */
const spec = ({ ambience, weather, scene }: (typeof ENVIRONMENTS)[number]): CampsiteAmbienceSpec => ({
  ...ambience,
  wind: { ...ambience.wind, usualMs: weather.baseWind },
  ground: scene.ground,
});
const THERE = ENVIRONMENTS.map((environment) => [environment.id, environment] as const);
/** How much of anything there is for the wind to be in. */
const moved = (material: string): number => inTheWind(material).moves.reduce((sum, { much }) => sum + much, 0);

describe('a campsite’s own soundscape', () => {
  it('sounds like two different places', () => {
    const pine = ambienceFromCampsite('pine', PINE);
    const snow = ambienceFromCampsite('snow', SNOWFIELD);

    // Wind through needles is a different sound from wind over bare rock, which is only wind.
    expect(pine.wind.moves.length).toBeGreaterThan(0);
    expect(snow.wind.moves).toEqual([]);
    // It is lower, coming down off the ice, and there is more of it.
    expect(snow.wind.cutoffHz).toBeLessThan(pine.wind.cutoffHz);
    expect(snow.wind.level).toBeGreaterThan(pine.wind.level);
    // And snow eats sound where a forest merely absorbs it.
    expect(snow.reverb.space).toBe('snowfield');
    expect(snow.reverb.wet).toBeLessThan(pine.reverb.wet);
    // A quieter stated floor is a quieter floor.
    expect(snow.roomTone.level).toBeLessThan(pine.roomTone.level);
  });

  it('reads the wind’s material out of the prose it was written in', () => {
    expect(moved('pine needles, thirty feet up')).toBeGreaterThan(moved('the tarp'));
    expect(moved('dry grass and the tarp')).toBeGreaterThan(moved('moss, and nothing to speak of'));
    expect(moved('bare rock, nothing to catch it')).toBe(0);
    // Something nobody anticipated still lands somewhere reasonable.
    expect(moved('the ironwork of the bridge')).toBeGreaterThan(0);
    expect(moved('the ironwork of the bridge')).toBeLessThan(1);
    // Each of them is a sound of its own: needles sigh, grass hisses, and heather is all top.
    const hz = ['needles', 'grass', 'heather'].map((material) => inTheWind(material).moves[0]!.hz);
    expect(hz).toEqual([...hz].sort((a, b) => a - b));
    expect(new Set(hz).size).toBe(3);
  });

  it('is mostly in whatever is said first, and a little in whatever is said after it', () => {
    const [grass, leaves] = inTheWind('dry grass, and then a few leaves').moves;
    const [leavesFirst, grassAfter] = inTheWind('leaves, and under them a bit of grass').moves;
    expect(grass!.hz).toBe(grassAfter!.hz);
    expect(leaves!.hz).toBe(leavesFirst!.hz);
    expect(grass!.much).toBeGreaterThan(grassAfter!.much * 2);
    expect(leavesFirst!.much).toBeGreaterThan(leaves!.much * 2);
  });

  it('has a note where there is something with a note in it, and nowhere else', () => {
    const notes = Object.fromEntries(THERE.map(([id, environment]) => [id, inTheWind(environment.ambience.wind.material).finds.map((found) => found.hz)]));
    // "A specific hollow whistle through a steel lattice": a tube open at one end, and every other one of what a string has.
    const [low, high] = notes['copperline_halt']!;
    expect(high! / low!).toBeCloseTo(3, 2);
    expect(notes['pine_hollow']).toEqual([]);
    expect(notes['sweetgrass_coulee']).toEqual([]);
    // It blows before it whistles.
    for (const [, environment] of THERE) for (const { between } of inTheWind(environment.ambience.wind.material).finds) expect(between[0]).toBeLessThan(between[1]);
  });

  it.each(THERE)('%s: is inside a safe mix, whatever the weather', (id, environment) => {
    const profile = ambienceFromCampsite(id, spec(environment));
    for (const level of [profile.wind.level, profile.wind.gustiness, profile.roomTone.level, profile.reverb.wet, ...profile.wind.moves.map(({ much }) => much), ...profile.wind.finds.map(({ much }) => much)]) {
      expect(level).toBeGreaterThanOrEqual(0);
      expect(level).toBeLessThanOrEqual(1);
    }
    // A campsite that is never audible is not a soundscape.
    expect(profile.roomTone.level).toBeGreaterThan(0);
    expect(profile.wind.cutoffHz).toBeGreaterThan(20);
    expect(profile.wind.usualMs).toBe(environment.weather.baseWind);
    // As much as is said of it on the night that is said of it, and not five times that in the worst there is.
    expect(windLevel(profile, environment.weather.baseWind)).toBeCloseTo(environment.ambience.wind.baseLevel, 6);
    expect(windLevel(profile, 40)).toBeLessThan(environment.ambience.wind.baseLevel * 5);
  });

  it('the twelve of them are genuinely not one campsite', () => {
    const fingerprints = THERE.map(([id, environment]) => {
      const { wind, reverb, roomTone } = ambienceFromCampsite(id, spec(environment));
      const { water } = environment.scene;
      return {
        air: [wind.moves.map(({ hz }) => hz).join('+'), wind.finds.map(({ hz }) => hz).join('+'), wind.cutoffHz, wind.level].join('/'),
        all: [wind.level.toFixed(2), roomTone.level.toFixed(3), reverb.space, water?.flow, (WHO_SINGS[id] ?? []).map(({ song }) => song).join('+')].join('/'),
      };
    });
    // Not a single one of them collapses onto another, and not even in what the wind by itself is like.
    expect(new Set(fingerprints.map(({ all }) => all)).size).toBe(ENVIRONMENTS.length);
    expect(new Set(fingerprints.map(({ air }) => air)).size).toBe(ENVIRONMENTS.length);
  });

  it('hears the edge of a line of wind for as long as it says, and not before', () => {
    // "Audible for five seconds before you feel it", at nine metres a second.
    expect(frontLevel(60)).toBe(0);
    expect(frontLevel(45)).toBe(0);
    expect(frontLevel(40)).toBeGreaterThan(0);
    let was = 0;
    for (let away = 44; away >= 0; away -= 2) {
      expect(frontLevel(away)).toBeGreaterThanOrEqual(was);
      was = frontLevel(away);
    }
    expect(was).toBe(1);
    // It goes off over the other side of them, and then there is only wind.
    expect(frontLevel(-10)).toBeLessThan(1);
    expect(frontLevel(-40)).toBe(0);
  });
});
