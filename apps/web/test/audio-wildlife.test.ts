/**
 * Wildlife audio, measured on its output.
 *
 * The claims worth checking here are the ones that the campsites make, and the
 * ones the spec does: every animal there says what its own file says it says, or
 * nothing if that is what it says; what it is heard going about on is what it is
 * on; it is where it is in the stereo field; a resident is recognisably that
 * resident; and being watched is quiet enough to miss and never a scare.
 */

import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS } from '@somemore/content';

import { NoiseBank } from '../src/audio/buffers.js';
import { MixerState } from '../src/audio/buses.js';
import { lastsFor } from '../src/audio/calls.js';
import { CREATURES, creatureOf } from '../src/audio/creatures.js';
import type { LayerDeps } from '../src/audio/layer.js';
import { createRng } from '../src/audio/rng.js';
import {
  PHASE_MOVEMENT_RATE,
  WILDLIFE_AUDIBLE_METRES,
  WildlifeKit,
  callRate,
  distanceCutoffHz,
  movementRate,
  offTheRest,
  type GoesOn,
  type WildlifeAnimalAudio,
} from '../src/audio/wildlife.js';
import {
  bandFraction,
  dominantFrequency,
  largestDiscontinuity,
  renderChannelRms,
  renderOffline,
  renderPeak,
  renderRms,
  type RenderedAudio,
} from '../src/audio/offline.js';
import { createFakeAudioContext, type FakeAudioContext } from '../src/audio/testing.js';

const RATE = 24000;

function rig(options: { reducedIntensity?: boolean } = {}): { ctx: FakeAudioContext; kit: WildlifeKit } {
  const ctx = createFakeAudioContext({ sampleRate: RATE, state: 'running' });
  const out = ctx.createGain();
  out.gain.value = 1;
  out.connect(ctx.destination);
  const mixer = new MixerState();
  if (options.reducedIntensity) mixer.setReducedAudioIntensity(true);
  const deps: LayerDeps = {
    ctx: ctx as unknown as BaseAudioContext,
    destination: out as never,
    bank: new NoiseBank(ctx as unknown as BaseAudioContext, { loopSeconds: 2, seed: 0x77 }),
    rng: createRng(0xbeef),
    mixer,
  };
  const kit = new WildlifeKit(deps, { panningModel: 'equalpower' });
  kit.start();
  return { ctx, kit };
}

/** One of those, five metres in front of whoever is listening, on the needles. */
function animal(speciesId = 'coyote', overrides: Partial<WildlifeAnimalAudio> = {}): WildlifeAnimalAudio {
  return { id: `${speciesId}:abc`, speciesId, shyness: 0.55, curiosity: 0.6, x: 0, y: 0, z: -5, distanceM: 5, phase: 'watching', alarm: 0, interest: 0.5, on: 'pineNeedles', moving: false, ...overrides };
}

const CATALOGUE = ENVIRONMENTS.flatMap(({ wildlife }) => wildlife);
/** What one of them says, as near as it ever is, and how long it is about it. */
function says(id: string, { seconds = 0, ...overrides }: Partial<WildlifeAnimalAudio> & { seconds?: number } = {}): { audio: RenderedAudio; ends: number } {
  const { ctx, kit } = rig();
  const { nearM } = creatureOf(id);
  const ends = kit.call(animal(id, { z: -nearM, distanceM: nearM, ...overrides }), 0.02);
  return { ends, audio: renderOffline(ctx as never, seconds || ends + 0.6) };
}

/* -------------------------------------------------------------------------- */

describe('wildlife: what each of them says', () => {
  it('has all of them down, and nobody else', () => {
    // A cloud of something is not one animal, and none of those is heard.
    const swarms = CATALOGUE.filter(({ haunt }) => haunt?.swarms).map(({ id }) => id);
    expect(swarms.length).toBeGreaterThan(0);
    expect(Object.keys(CREATURES).sort()).toEqual(CATALOGUE.map(({ id }) => id).filter((id) => !swarms.includes(id)).sort());
  });

  it('has nothing to say for the ones that are silent', () => {
    const silent = CATALOGUE.filter(({ note }) => /\bsilent\b|in one silent line|complete silence/i.test(note)).map(({ id }) => id);
    expect(silent).toEqual(expect.arrayContaining(['flying_squirrel', 'pelican', 'avocet', 'short_eared_owl', 'whiskeyjack']));
    // The owl at the halt is silent on the wing, and screams.
    for (const id of silent) if (id !== 'barn_owl') expect(creatureOf(id).says, id).toBeUndefined();
    const { ctx, kit } = rig();
    expect(kit.call(animal('short_eared_owl'), 0.02)).toBe(0);
    // Nor does anybody hear one of those go over.
    expect(kit.move(animal('short_eared_owl', { on: 'wings' }), 1, 0.02)).toBe(0);
    expect(renderPeak(renderOffline(ctx as never, 0.5))).toBe(0);
  });

  it('can be heard from every one of them that says anything, without breaking up, and then it is over', { timeout: 60_000 }, () => {
    const talkers = Object.keys(CREATURES).filter((id) => creatureOf(id).says);
    expect(talkers.length).toBeGreaterThan(30);
    for (const id of talkers) {
      const { audio, ends } = says(id);
      let loudest = 0;
      for (let t = 0; t + 0.25 < ends; t += 0.1) loudest = Math.max(loudest, renderRms(audio, t, t + 0.25));
      if (ends < 0.4) loudest = renderRms(audio, 0, ends);
      expect(loudest, `${id}, heard`).toBeGreaterThan(0.012);
      expect(renderPeak(audio), `${id}, at its loudest`).toBeLessThan(0.75);
      expect(renderRms(audio, ends + 0.2, ends + 0.55), `${id}, afterwards`).toBeLessThan(0.0005);
      expect(creatureOf(id).heard, `${id} is called something by whoever hears it`).toBeTruthy();
    }
  });

  it('goes the way that its own file says it goes', () => {
    /** Its note, so far in, over that long. */
    const at = (audio: RenderedAudio, t: number, long = 0.4, lo = 200, hi = 8000): number => dominantFrequency(audio, t, t + long, lo, hi);

    // "A song that falls down the scale and slows as it goes."
    const wren = says('canyon_wren').audio;
    expect(at(wren, 0.1)).toBeGreaterThan(at(wren, 2.6) * 1.6);

    // "Calls its own name, twice, then waits."
    const poorwill = says('poorwill');
    const heard = (from: number): number => renderRms(poorwill.audio, from, from + 0.45);
    expect(heard(1.25)).toBeCloseTo(heard(0.03), 1);
    expect(heard(0.03)).toBeGreaterThan(renderRms(poorwill.audio, 0.8, 1.15) * 20);
    expect(creatureOf('poorwill').often).toBeLessThan(1);

    // "A single long buzzing note on one pitch, then a long pause, then the same note a semitone away."
    const { audio: thrush, ends } = says('varied_thrush');
    expect(ends).toBeGreaterThan(7);
    const [one, other] = [at(thrush, 0.8, 1, 1500, 4000), at(thrush, 7.2, 1, 1500, 4000)];
    expect(12 * Math.log2(other / one)).toBeCloseTo(1, 0);
    expect(renderRms(thrush, 2.4, 6.2), 'the pause').toBeLessThan(0.0005);

    // "At a volume that goes through the boards": low, and more of it than of nearly anybody.
    expect(at(says('bullfrog').audio, 0.1, 0.4, 60, 4000)).toBeLessThan(260);
    // "About eight seconds long and roughly forty notes in it."
    expect(lastsFor(creatureOf('pacific_wren').says!.said)).toBeGreaterThan(7);
    expect(lastsFor(creatureOf('pacific_wren').says!.said)).toBeLessThan(9.5);
    // "Sings on the way down."
    const pipit = says('meadow_pipit').audio;
    expect(at(pipit, 2.3, 0.3)).toBeGreaterThan(at(pipit, 3.5, 0.3) * 1.15);
    // "Silent unless startled, and then absurdly loud."
    const { ctx, kit } = rig();
    kit.startle(animal('avocet', { on: 'water', z: -8, distanceM: 8 }), 0.02);
    const avocet = renderOffline(ctx as never, 2);
    expect(renderRms(avocet, 0.1, 1.6)).toBeGreaterThan(renderRms(says('coyote', { z: -8, distanceM: 8 }).audio, 1, 3));
  });

  it('is answered from the other side of whoever is listening, by itself', () => {
    // Six metres off to the right. The first eight notes take three and a half seconds, and the answer is another bird's, nearly.
    const { ctx, kit } = rig();
    const ends = kit.call(animal('barred_owl', { x: 6, z: 0, distanceM: 6 }), 0.02);
    const audio = renderOffline(ctx as never, ends + 0.2);
    const left = (from: number, to: number): number => renderChannelRms(audio, 0, from, to);
    const right = (from: number, to: number): number => renderChannelRms(audio, 1, from, to);
    expect(right(0, 3.4)).toBeGreaterThan(left(0, 3.4) * 4);
    expect(left(4.9, ends)).toBeGreaterThan(right(4.9, ends) * 4);
    expect(left(4.9, ends)).toBeLessThan(right(0, 3.4));
    // With their back to it, or having walked over to it, it is still the other side of them that answers.
    const walked = rig();
    walked.kit.setAnimals([], 0, { x: 12, y: 0, z: 0 });
    const over = walked.kit.call(animal('barred_owl', { x: 6, z: 0, distanceM: 6 }), 0.02);
    const from = renderOffline(walked.ctx as never, over + 0.2);
    expect(renderChannelRms(from, 1, 4.9, over)).toBeGreaterThan(renderChannelRms(from, 0, 4.9, over) * 4);
  });

  it('says it once a night, for the ones that say it once a night', () => {
    for (const id of ['barn_owl', 'gar', 'night_heron']) {
      const { kit } = rig();
      expect(kit.call(animal(id), 0.02), id).toBeGreaterThan(0);
      expect(kit.call(animal(id), 5), `${id}, again`).toBe(0);
      expect(kit.call(animal(id, { id: `${id}:other` }), 5), `another ${id}`).toBeGreaterThan(0);
    }
    const { kit } = rig();
    kit.call(animal('meadowlark'), 0.02);
    expect(kit.call(animal('meadowlark'), 5)).toBeGreaterThan(0);
  });

  it('breaks off in the middle of a word when something frightens it', () => {
    const howling = (frightened: boolean): RenderedAudio => {
      const { ctx, kit } = rig();
      kit.call(animal('coyote', { z: -10, distanceM: 10 }), 0.02);
      ctx.advance(1.8);
      if (frightened) kit.startle(animal('coyote', { z: -10, distanceM: 10, on: 'nothing' }));
      return renderOffline(ctx as never, 4);
    };
    expect(renderRms(howling(false), 2.2, 4)).toBeGreaterThan(0.03);
    expect(renderRms(howling(true), 1, 1.8)).toBeGreaterThan(0.03);
    expect(renderRms(howling(true), 2.2, 4)).toBeLessThan(0.0005);
  });

  it('is one of its own kind, and very nearly like the rest of them', () => {
    const [one, two] = [offTheRest('coyote:1a2b'), offTheRest('coyote:9z8y')];
    expect(one).not.toEqual(two);
    expect(offTheRest('coyote:1a2b')).toEqual(one);
    // Never far enough to be some other animal: inside a semitone.
    for (const { pitch, slow } of [one, two]) {
      expect(Math.abs(12 * Math.log2(pitch))).toBeLessThan(1);
      expect(Math.abs(slow - 1)).toBeLessThan(0.1);
    }
  });

  it('speaks at a rate that is slow, and that is nothing for whoever has nothing to say', () => {
    const rate = (speciesId: string, more: Partial<WildlifeAnimalAudio> = {}): number => callRate(animal(speciesId, more));
    // One settled animal is heard from about every quarter of a minute at the most.
    for (const id of Object.keys(CREATURES)) expect(rate(id, { curiosity: 1 }), id).toBeLessThan(1 / 4);
    expect(rate('coyote')).toBeGreaterThan(1 / 60);
    expect(rate('ringtail')).toBe(0);
    expect(rate('coyote', { phase: 'fleeing' })).toBe(0);
    expect(rate('coyote', { distanceM: 60 })).toBe(0);
  });
});

describe('wildlife: getting about', () => {
  it('rates movement by what they are doing, quieting for shy animals and silent when absent', () => {
    const rate = (phase: WildlifeAnimalAudio['phase'], shyness: number, distanceM: number, more: Partial<WildlifeAnimalAudio> = {}): number => movementRate(animal('raccoon', { phase, shyness, distanceM, moving: phase !== 'watching', ...more }));
    expect(PHASE_MOVEMENT_RATE.fleeing).toBeGreaterThan(PHASE_MOVEMENT_RATE.investigating);
    expect(PHASE_MOVEMENT_RATE.investigating).toBeGreaterThan(PHASE_MOVEMENT_RATE.watching);
    expect(rate('absent', 0, 3)).toBe(0);
    expect(rate('gone', 0, 3)).toBe(0);
    // A watching animal is nearly silent: stillness is the mechanic (spec §7).
    expect(rate('watching', 0.5, 4)).toBeLessThan(rate('approaching', 0.5, 4) * 0.2);
    expect(rate('approaching', 0.9, 4)).toBeLessThan(rate('approaching', 0.1, 4));
    // One that has got to where it was going and stood there shifts its feet, whatever it is doing it about.
    expect(rate('approaching', 0.5, 4, { moving: false })).toBeLessThan(rate('approaching', 0.5, 4) * 0.2);
    // Nothing to hear from the far side of the campsite.
    expect(rate('fleeing', 0.2, WILDLIFE_AUDIBLE_METRES + 1)).toBe(0);
    // And nothing the size of a mouse from half of the way there.
    expect(movementRate(animal('deer_mouse', { phase: 'approaching', moving: true, distanceM: 16 }))).toBe(0);
    expect(movementRate(animal('deer_mouse', { phase: 'approaching', moving: true, distanceM: 5 }))).toBeGreaterThan(0);
  });

  it('does not rustle in the leaves in the air, in the water or up a tree', () => {
    /** How much of what it makes is up where leaves are. */
    const leaves = (speciesId: string, on: GoesOn): number => {
      const { ctx, kit } = rig();
      const at = animal(speciesId, { on, z: -3, distanceM: 3 });
      for (let i = 0; i < 4; i += 1) kit.move(at, 0.5, 0.02 + i * 0.4);
      const audio = renderOffline(ctx as never, 2);
      expect(renderPeak(audio), `${speciesId} on ${on}`).toBeGreaterThan(0.008);
      return bandFraction(audio, 0, 2, 2500, 11000);
    };
    const onNeedles = leaves('raven', 'pineNeedles');
    expect(onNeedles).toBeGreaterThan(0.6);
    expect(leaves('raven', 'wings')).toBeLessThan(onNeedles * 0.4);
    expect(leaves('beaver', 'swimming')).toBeLessThan(onNeedles * 0.15);
    // Bare rock and boards are not the forest's floor either.
    expect(leaves('raccoon', 'woodDeck')).toBeLessThan(onNeedles * 0.6);
    // And what is standing in the air or the water has no feet to shift.
    for (const on of ['wings', 'swimming'] as const) expect(movementRate(animal('raven', { on }))).toBe(0);
    const { kit } = rig();
    expect(kit.move(animal('raccoon', { on: 'nothing' }))).toBe(0);
  });

  it('takes the top off a sound with distance', () => {
    expect(distanceCutoffHz(1, 5000)).toBeGreaterThan(distanceCutoffHz(20, 5000));
    expect(distanceCutoffHz(0, 5000)).toBeCloseTo(5000, -1);
    const brightness = (distanceM: number): number => {
      const { ctx, kit } = rig();
      kit.move(animal('raccoon', { z: -distanceM, distanceM }), 0.6, 0.05);
      return bandFraction(renderOffline(ctx as never, 0.6), 0, 0.6, 2500, 12000);
    };
    expect(brightness(2)).toBeGreaterThan(brightness(20) * 1.4);
  });
});

describe('wildlife: placement in the stereo field', () => {
  /**
   * The listener sits at the origin facing -Z with +Y up, which is the WebAudio
   * default and the basis `updateListener` maintains. +X is therefore the
   * player's right.
   */
  function sides(x: number, z: number): { left: number; right: number } {
    const { ctx, kit } = rig();
    kit.call(animal('meadowlark', { x, z, distanceM: Math.hypot(x, z) }), 0.05);
    const audio = renderOffline(ctx as never, 2);
    return { left: renderChannelRms(audio, 0, 0, 2), right: renderChannelRms(audio, 1, 0, 2) };
  }

  it('puts a call on the correct side for its bearing', () => {
    const right = sides(6, 0);
    expect(right.right).toBeGreaterThan(right.left * 4);
    expect(right.right).toBeGreaterThan(0);

    const left = sides(-6, 0);
    expect(left.left).toBeGreaterThan(left.right * 4);

    // Directly behind: centred, and audible — which is the entire point of the
    // wildlife system.
    const behind = sides(0, 6);
    expect(behind.left).toBeCloseTo(behind.right, 4);
    expect(behind.left).toBeGreaterThan(0);
  });

  it('places movement foley too, not just calls', () => {
    const { ctx, kit } = rig();
    kit.move(animal('raccoon', { x: -7, z: 0, distanceM: 7 }), 0.7, 0.05);
    const audio = renderOffline(ctx as never, 0.8);
    expect(renderChannelRms(audio, 0, 0, 0.8)).toBeGreaterThan(renderChannelRms(audio, 1, 0, 0.8) * 4);
  });

  it('is as loud as it ever is from as near as it ever is, and quieter from further off', () => {
    const level = (distanceM: number): number => renderRms(says('meadowlark', { z: -distanceM, distanceM, seconds: 2 }).audio, 0, 2);
    const { nearM } = creatureOf('meadowlark');
    expect(level(nearM / 2)).toBeCloseTo(level(nearM), 2);
    expect(level(nearM * 3)).toBeLessThan(level(nearM) * 0.5);
    expect(level(nearM * 3)).toBeGreaterThan(0);
  });

  it('goes with whatever is singing on the wing', () => {
    const { ctx, kit } = rig();
    const pipit = (x: number): WildlifeAnimalAudio => animal('meadow_pipit', { x, z: -4, distanceM: Math.hypot(x, 4), on: 'wings', moving: true });
    kit.setAnimals([pipit(-8)]);
    kit.call(pipit(-8), 0.02);
    for (let i = 0; i < 50; i += 1) {
      ctx.advance(0.1);
      kit.setAnimals([pipit(-8 + i * 0.32)]);
    }
    const audio = renderOffline(ctx as never, 5);
    expect(renderChannelRms(audio, 0, 0, 1)).toBeGreaterThan(renderChannelRms(audio, 1, 0, 1) * 2);
    expect(renderChannelRms(audio, 1, 4.2, 5)).toBeGreaterThan(renderChannelRms(audio, 0, 4.2, 5) * 2);
  });
});

describe('wildlife: one-shots', () => {
  it('makes a startle that is louder than that animal ever is, brief, and over', () => {
    const at = { x: 2, z: -3, distanceM: 3.6 };
    const bolted = (id: string, on: GoesOn = 'pineNeedles'): RenderedAudio => {
      const { ctx, kit } = rig();
      kit.startle(animal(id, { ...at, on }), 0.05);
      return renderOffline(ctx as never, 2);
    };
    const about = rig();
    for (let i = 0; i < 4; i += 1) about.kit.move(animal('kit_fox', at), 0.4, 0.05 + i * 0.4);
    const pottering = renderPeak(renderOffline(about.ctx as never, 2));

    // A bolt is the most arresting thing this layer makes, and it is concentrated into half a second.
    const audio = bolted('kit_fox');
    expect(renderPeak(audio)).toBeGreaterThan(pottering * 1.5);
    // Brief: nothing left a second later. A bolt, not a set piece.
    expect(renderRms(audio, 1.4, 2)).toBeLessThan(renderRms(audio, 0.05, 0.7) * 0.05);
    // "The slap when it decides you are too close." On the water, and not in the leaves.
    expect(bandFraction(bolted('beaver', 'swimming'), 0, 1, 60, 1500)).toBeGreaterThan(0.6);
  });

  it('makes taking an object a small knock and a drag, not a bang', () => {
    const { ctx, kit } = rig();
    kit.tookObject({ x: 1, y: 0, z: -2, distanceM: 2.2 }, 'salt', 0.05);
    const audio = renderOffline(ctx as never, 1.5);
    expect(renderPeak(audio)).toBeGreaterThan(0.005);
    expect(renderPeak(audio)).toBeLessThan(0.35);
  });

  it('puts something down on wood with a knock that rocks to a stop, loud enough to look round for', () => {
    const { ctx, kit } = rig();
    // As far off as the log is from the fire at Longlight Shore.
    kit.putDown({ x: 2, y: 0.6, z: -6.5, distanceM: 6.8 }, 0.1);
    const audio = renderOffline(ctx as never, 1.2);
    const about = rig();
    about.kit.move(animal('shore_fox', { x: 2, z: -6.5, distanceM: 6.8, on: 'sand' }), 0.4, 0.1);
    expect(renderPeak(audio)).toBeGreaterThan(renderPeak(renderOffline(about.ctx as never, 1.2)) * 3);
    expect(renderPeak(audio)).toBeLessThan(0.35);

    // It is let go of at the one end, comes down at the other, and each knock after that is less of one.
    const knocks = [0.1, 0.21, 0.27, 0.305].map((at) => renderRms(audio, at, at + 0.03));
    for (const [i, knock] of knocks.entries()) if (i > 0) expect(knock, `knock ${i + 1}`).toBeLessThan(knocks[i - 1]!);
    expect(renderRms(audio, 0.18, 0.21), 'quiet between the first two').toBeLessThan(knocks[1]! * 0.6);
    expect(renderRms(audio, 0.8, 1.2), 'and then it is over').toBeLessThan(knocks[0]! * 0.01);
    // A telephone has nothing much under that.
    expect(bandFraction(audio, 0.05, 0.6, 200, 6000)).toBeGreaterThan(0.6);
  });

  it('schedules movement from the tracked animals and stops when they leave', { timeout: 30_000 }, () => {
    const { ctx, kit } = rig();
    const coming = animal('kit_fox', { phase: 'approaching', distanceM: 6, x: 3, z: -4, moving: true });
    expect(movementRate(coming)).toBeCloseTo(1.05, 1);
    kit.setAnimals([coming]);
    let scheduled = 0;
    for (let step = 0; step < 600; step += 1) {
      scheduled += kit.pump(step * 0.1);
      ctx.advance(0.1);
    }
    // A minute of that should be somewhere around sixty. The bounds are wide
    // because it is a Poisson process, but they are bounds on the *rate*, not
    // merely on "something happened".
    expect(scheduled).toBeGreaterThan(30);
    expect(scheduled).toBeLessThan(110);
    // Rendering the first six seconds is enough to prove it is audible; the
    // rest is only there to give the scheduler room to run.
    const audio = renderOffline(ctx as never, 6);
    expect(renderRms(audio, 0, 6)).toBeGreaterThan(0.0005);

    const quiet = rig();
    quiet.kit.setAnimals([]);
    let none = 0;
    for (let step = 0; step < 600; step += 1) {
      none += quiet.kit.pump(step * 0.1);
      quiet.ctx.advance(0.1);
    }
    expect(none).toBe(0);
    expect(renderPeak(renderOffline(quiet.ctx as never, 6))).toBe(0);
  });
});

describe('wildlife: being watched', () => {
  /**
   * Spec §2.1 forbids generic horror and §2.2 forbids anything threatening, so
   * these are the assertions that keep the cue honest: it is quiet, it arrives
   * slowly, it has no transient, and it is placed rather than pressed into the
   * middle of the player's head.
   */
  it('is audible, very quiet, and free of any transient', () => {
    const { ctx, kit } = rig();
    kit.setWatched(true, -4, 0, -2);
    const audio = renderOffline(ctx as never, 10);

    const level = renderRms(audio, 7, 10);
    expect(level).toBeGreaterThan(0);
    // A hundredth of full scale is the ceiling. This has to be missable.
    expect(renderPeak(audio)).toBeLessThan(0.02);
    // No stinger: no step anywhere in it.
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.002);
    // It arrives over seconds, not instantly.
    expect(renderRms(audio, 0, 0.5)).toBeLessThan(level * 0.25);
    // And it is placed: something is behind and to the left, not inside the head.
    expect(renderChannelRms(audio, 0, 7, 10)).toBeGreaterThan(renderChannelRms(audio, 1, 7, 10) * 1.5);
  });

  it('is low: nothing in it is bright enough to be a scare', () => {
    const { ctx, kit } = rig();
    kit.setWatched(true, 0, 0, -3);
    const audio = renderOffline(ctx as never, 10);
    expect(bandFraction(audio, 6, 10, 0, 400)).toBeGreaterThan(0.9);
  });

  it('fades away again when nothing is watching', () => {
    const { ctx, kit } = rig();
    kit.setWatched(true, 0, 0, -3);
    ctx.advance(8);
    kit.setWatched(false);
    const audio = renderOffline(ctx as never, 16);
    const present = renderRms(audio, 6, 8);
    expect(present).toBeGreaterThan(0);
    expect(renderRms(audio, 14, 16)).toBeLessThan(present * 0.05);
    expect(largestDiscontinuity(audio).delta).toBeLessThan(0.002);
  });

  it('is far quieter than an ordinary call', () => {
    const watchedRig = rig();
    watchedRig.kit.setWatched(true, 0, 0, -4);
    const watched = renderPeak(renderOffline(watchedRig.ctx as never, 10));
    for (const id of ['grey_jay', 'poorwill', 'coyote']) expect(watched, id).toBeLessThan(renderPeak(says(id).audio) * 0.25);
  });
});

describe('wildlife: accessibility and headroom', () => {
  it('stays well inside the headroom with a busy campsite', () => {
    const { ctx, kit } = rig();
    const crowd: WildlifeAnimalAudio[] = [
      animal('raccoon', { shyness: 0.1, phase: 'fleeing', distanceM: 2.2, x: 2, z: -1, moving: true }),
      animal('barred_owl', { shyness: 0.4, phase: 'investigating', distanceM: 6, x: -4, z: -4 }),
      animal('bullfrog', { shyness: 0.9, phase: 'approaching', distanceM: 4, x: 0, z: 4, on: 'water' }),
    ];
    kit.setAnimals(crowd);
    kit.setWatched(true, 0, 0, -5);
    for (const each of crowd) kit.call(each, 0.1);
    kit.startle(crowd[0]!, 0.2);
    kit.tookObject({ x: 1, y: 0, z: -1, distanceM: 1.4 }, 'woodDeck', 0.3);
    for (let step = 0; step < 28; step += 1) {
      kit.pump(step * 0.1);
      ctx.advance(0.1);
    }
    expect(renderPeak(renderOffline(ctx as never, 3))).toBeLessThan(0.8);
  });

  it('is quieter under reduced audio intensity', () => {
    const measure = (reducedIntensity: boolean): number => {
      const { ctx, kit } = rig({ reducedIntensity });
      kit.call(animal('oystercatcher', { distanceM: 3, z: -3, alarm: 0.8 }), 0.05);
      kit.startle(animal('ringtail', { distanceM: 3, z: -3 }), 0.6);
      return renderPeak(renderOffline(ctx as never, 3));
    };
    expect(measure(true)).toBeLessThan(measure(false) * 0.8);
  });
});
