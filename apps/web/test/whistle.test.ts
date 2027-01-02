/**
 * A blade of grass between two thumbs, at Sweetgrass Coulee.
 *
 * What there is to see of it, what is said about it, and who comes. Whether it
 * is a note is the simulation's (`packages/sim/test/whistle.test.ts`), and what
 * that sounds like is in `audio-whistle.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import {
  Rng,
  WHISTLING,
  arrive,
  blowOnGrass,
  callIn,
  createPlayer,
  createRitual,
  createWorld,
  inSight,
  setPresence,
  vec3,
  type RitualState,
  type WalkableWorld,
  type WhistleEvent,
  type WildlifeCountry,
} from '@somemore/sim';
import { BLADE, BLADE_SHEET, Blade, bladeTexture, type BladeLies } from '../src/render/blade.js';
import { createWhistlingGeometry, HAND_SHEET } from '../src/render/hand.js';
import { countryOf } from '../src/scene/country.js';
import { lensFor } from '../src/scene/framing.js';
import { holdPointFor } from '../src/scene/hold.js';
import { whereHeld } from '../src/scene/Whistle.js';
import { hasBlade, hintAtWhistle, saidOfWhistle } from '../src/scene/whistle.js';
import { blinks } from '../src/scene/Wildlife.js';
import { campsiteRadiusM, worldContentFor } from '../src/state/worldContent.js';
import { SEEDS, camp, inWords, undergrowth } from './camp.js';
import { look, patches, type Seen } from './raster.js';

const HERE = 'sweetgrass_coulee';
/** The picture on each shape of glass, as large as it is drawn. */
const PICTURES: readonly (readonly [name: string, width: number, tall: number])[] = [
  ['a phone on its side', 426, 240],
  ['a laptop', 384, 240],
  ['a phone', 188, 408],
  ['a small phone', 208, 370],
  ['a tablet', 240, 320],
];
const STILL: BladeLies = { tight: 0.3, breath: 0, shake: 0, flap: 0 };
const RIGHT = 0;
const LEFT = 1;
const GRASS = 2;

/** The two of them and what is between them, from the eye, through the game's own lens. */
function seen(width: number, tall: number, lies: Partial<BladeLies> = {}, pitch = 0): Seen {
  const aspect = width / tall;
  const player = { ...createPlayer(vec3(0, 0, 0)), facing: 0.7, pitch };
  const camera = new THREE.PerspectiveCamera(lensFor('at-fire', aspect, false), aspect, 0.05, 10);
  const eye = holdPointFor(player, undefined, { reach: 0, below: 0, aside: 0 });
  camera.position.set(...eye);
  camera.lookAt(eye[0] + Math.cos(0.7) * Math.cos(pitch), eye[1] + Math.sin(pitch), eye[2] + Math.sin(0.7) * Math.cos(pitch));
  const blade = new Blade();
  const how = { ...STILL, ...lies };
  blade.lie(how);
  const hold = whereHeld(aspect, how.breath);
  const both = new THREE.Group();
  both.position.set(...holdPointFor(player, undefined, hold, pitch));
  both.rotation.set(-pitch, Math.PI / 2 - 0.7 - Math.atan2(hold.aside, hold.reach), 0, 'YXZ');
  both.updateMatrixWorld(true);
  const on = (geometry: THREE.BufferGeometry, across: number) => ({ geometry, world: both.matrixWorld, sheet: [across, across] as const });
  return look(camera, width, tall, [on(createWhistlingGeometry('right'), HAND_SHEET), on(createWhistlingGeometry('left'), HAND_SHEET), on(blade.geometry, BLADE_SHEET)]);
}

/** Where all of it is that shows this, in dots from the left and from the top. */
function extent({ what }: Seen, width: number, which: (thing: number) => boolean): { left: number; right: number; top: number; bottom: number; count: number } {
  const at = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, count: 0 };
  what.forEach((thing, i) => {
    if (!which(thing)) return;
    const [x, y] = [i % width, Math.floor(i / width)];
    Object.assign(at, { left: Math.min(at.left, x), right: Math.max(at.right, x), top: Math.min(at.top, y), bottom: Math.max(at.bottom, y), count: at.count + 1 });
  });
  return at;
}
const isHand = (thing: number): boolean => thing === RIGHT || thing === LEFT;

describe('two thumbs, and a blade of grass', () => {
  it.each(PICTURES)('are both in the picture on %s, with an arm to each of them', (_, width, tall) => {
    for (const breath of [0, 1]) {
      const picture = seen(width, tall, { breath });
      for (const hand of [RIGHT, LEFT]) {
        expect(extent(picture, width, (thing) => thing === hand).count, `${hand}`).toBeGreaterThan(width * tall * 0.012);
      }
      // One thing, and it goes off the bottom of the picture rather than stopping in it.
      const [all, ...loose] = patches([width, tall], (i) => picture.what[i] !== -1);
      expect(all!.edge).toBe(true);
      expect(extent(picture, width, isHand).bottom).toBe(tall - 1);
      // All that ever comes adrift is the very point of the blade, which is one dot wide and going like anything.
      expect(loose.reduce((n, { count }) => n + count, 0)).toBeLessThan(breath * 12 + 3);
      const [, , ...bits] = patches([width, tall], (i) => isHand(picture.what[i]!)).filter(({ count }) => count > 1);
      expect(bits.reduce((n, { count }) => n + count, 0)).toBeLessThan(width * tall * 0.0006);
      // And nothing to be seen through it but the slot.
      const holes = patches([width, tall], (i) => picture.what[i] === -1).filter(({ edge }) => !edge);
      expect(holes.reduce((n, { count }) => n + count, 0)).toBeLessThan(width * tall * 0.0006);
    }
  });

  it.each(PICTURES)('leave all of the blade that is over the top of them in the picture, on %s', (_, width, tall) => {
    for (const tight of [0, 0.5, 1]) {
      for (const [breath, shake, flap] of [[0, 0, 0], [1, 1, 1], [1, -1, -1]] as const) {
        const picture = seen(width, tall, { tight, breath, shake, flap });
        const [grass, hands] = [extent(picture, width, (thing) => thing === GRASS), extent(picture, width, isHand)];
        expect(grass.top).toBeGreaterThan(2);
        expect(grass.left).toBeGreaterThan(2);
        expect(grass.right).toBeLessThan(width - 3);
        // Most of the way up from the thumbs, which is as good as it is long.
        expect(hands.top - grass.top, `${tight}`).toBeGreaterThan(tall * 0.05);
        // Some of it is where there are two thumbs to blow between.
        let between = 0;
        picture.what.forEach((thing, i) => void (between += thing === GRASS && Math.floor(i / width) > hands.top + 2 ? 1 : 0));
        expect(between, `${tight}`).toBeGreaterThan(10);
      }
    }
  });

  it('is where there are no words, in a picture that is wide enough to have those beside it', () => {
    for (const [name, width, tall] of PICTURES.filter(([, w, t]) => w / t > 1.2)) {
      // They come to 412 of 852, on the shortest of these. No further than a wrist is under them.
      expect(extent(seen(width, tall), width, isHand).left, name).toBeGreaterThan(width * 0.44);
    }
    // On a phone they are the other way from the buttons, and in between it is all the same.
    expect(whereHeld(0.46, 0).aside).toBeLessThan(0);
    expect(whereHeld(1, 0).aside).toBe(0);
  });

  it('is held there whichever way they are looking', () => {
    const level = extent(seen(426, 240), 426, isHand);
    for (const pitch of [-0.6, 0.5]) {
      const now = extent(seen(426, 240, {}, pitch), 426, isHand);
      expect(Math.abs(now.top - level.top)).toBeLessThan(6);
      expect(Math.abs(now.left - level.left)).toBeLessThan(6);
    }
  });

  it('is two of the same hand, one of them the other way round', () => {
    const [right, left] = (['right', 'left'] as const).map((side) => createWhistlingGeometry(side));
    for (const geometry of [right!, left!]) geometry.computeBoundingBox();
    const [r, l] = [right!.boundingBox!, left!.boundingBox!];
    expect(r.min.x).toBeCloseTo(-l.max.x, 5);
    expect(r.max.x).toBeCloseTo(-l.min.x, 5);
    expect(r.max.y).toBeCloseTo(l.max.y, 5);
    expect(r.min.z).toBeCloseTo(l.min.z, 5);
    // There is a slot between them, about as wide as the edge of a coin.
    expect(right!.getAttribute('position').count / 3 + left!.getAttribute('position').count / 3).toBeLessThan(2600);
  });
});

describe('the blade', () => {
  const lies = (how: Partial<BladeLies>): { top: THREE.Vector3; all: THREE.Vector3[] } => {
    const blade = new Blade();
    blade.lie({ ...STILL, ...how });
    const position = blade.geometry.getAttribute('position');
    const all = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
    const last = all.slice(-12);
    return { all, top: last.reduce((sum, at) => sum.add(at), new THREE.Vector3()).divideScalar(last.length) };
  };

  it('hangs over when it is slack, and stands up when it is not', () => {
    const [slack, tight] = [lies({ tight: 0 }).top, lies({ tight: 1 }).top];
    // Out to the right of them, which is not the scene's own x.
    expect(-slack.x).toBeGreaterThan(-tight.x + 0.012);
    expect(tight.y).toBeGreaterThan(slack.y + 0.006);
  });

  it('is blown away from them, and is all of a flutter while it is', () => {
    expect(lies({ breath: 1 }).top.z).toBeGreaterThan(lies({ breath: 0 }).top.z + 0.01);
    expect(lies({ flap: 1 }).top.distanceTo(lies({ flap: -1 }).top)).toBeGreaterThan(0.012);
    // Whatever it does up there, they have hold of it down here.
    const [one, other] = [lies({ flap: 1, breath: 1 }).all, lies({ flap: -1, breath: 1 }).all];
    one.forEach((at, i) => {
      if (at.y < 0.04) expect(at.distanceTo(other[i]!)).toBeLessThan(0.001);
    });
  });

  it('is one length of grass, whatever is done to it', () => {
    for (const tight of [0, 0.4, 1]) {
      for (const how of [{}, { breath: 1, shake: 1, flap: 1 }, { breath: 1, shake: -1, flap: -1 }]) {
        const { all } = lies({ tight, ...how });
        for (const { x, y, z } of all) expect(Number.isFinite(x + y + z)).toBe(true);
        let long = 0;
        for (let i = 12; i < all.length; i += 12) long += all[i]!.distanceTo(all[i - 12]!);
        expect(long).toBeGreaterThan((BLADE.to - BLADE.from) * 0.9);
        expect(long).toBeLessThan((BLADE.to - BLADE.from) * 1.06);
      }
    }
  });

  it('is green where it was down among the others and dry at the end', () => {
    const { data, width } = bladeTexture().image as { data: Uint8Array; width: number };
    const row = (y: number): number[] => [0, 1, 2].map((c) => Array.from({ length: width }, (_, x) => data[(y * width + x) * 4 + c]!).reduce((a, b) => a + b, 0) / width);
    const [root, end] = [row(2), row(width - 2)];
    expect(root[1]).toBeGreaterThan(root[0]! * 1.15);
    expect(end[0]).toBeGreaterThan(end[1]! * 1.05);
    expect([...data].filter((_, i) => i % 4 === 3).every((alpha) => alpha === 255)).toBe(true);
  });
});

/** A night of it, with somebody standing in the grass. */
function evening(seed = SEEDS[0]!, knacks: readonly string[] = []): RitualState {
  const environment = getEnvironment(HERE)!;
  const { landmarks, ...rest } = camp(HERE, seed);
  const ritual = createRitual({
    campsiteSeed: seed,
    environmentId: HERE,
    startWindow: 'deep-night',
    weatherProfile: { ...environment.weather, weights: { clear: 1 }, skyEventChance: 0 },
    world: worldContentFor(environment),
    walkableRadiusM: campsiteRadiusM(environment),
    knacks,
  });
  ritual.wildlife.country = countryOf(rest, landmarks, undergrowth(HERE, seed));
  arrive(ritual);
  ritual.stage = 'at-fire';
  setPresence(ritual, { position: vec3(5, 0, 2), facing: 0.4 });
  return ritual;
}

describe('what is said of it', () => {
  const said = (event: Partial<WhistleEvent>, facing = 0): string | null => inWords(saidOfWhistle({ at: 1, ...event } as WhistleEvent, [], facing));

  it('is which way it was wrong, every time that it was', () => {
    expect(said({ kind: 'blew', came: 'flapped', tight: 0.1 })).toMatch(/slack/);
    expect(said({ kind: 'blew', came: 'hissed', tight: 0.9 })).toMatch(/tight/);
    expect(said({ kind: 'blew', came: 'shook', tight: 0.6 })).toMatch(/nearly/i);
    expect(said({ kind: 'blew', came: 'squawked', tight: 0.6 })).toMatch(/gone/);
  });

  it('is how high it was, once it is a note', () => {
    const at = (tight: number): string | null => said({ kind: 'blew', came: 'sounded', tight });
    expect(new Set([at(0), at(0.5), at(1)]).size).toBe(3);
    expect(at(0)).toMatch(/low/);
    expect(at(1)).toMatch(/high/);
    // But not of the one that they learned it with. Something has been said of that.
    const log = [{ kind: 'learned', at: 3 }, { kind: 'blew', at: 4, came: 'sounded', tight: 0.6 }] as const;
    expect(saidOfWhistle(log[0], log, 0)).toBe('there it is');
    expect(saidOfWhistle(log[1], log, 0)).toBeNull();
  });

  it('is which way to look, when somebody has come', () => {
    expect(said({ kind: 'came', bearing: 0.3 })).toBe('out past the firelight, two eyes');
    // A bearing goes round to the right as it goes up.
    expect(said({ kind: 'came', bearing: 1.5 })).toMatch(/your right/);
    expect(said({ kind: 'came', bearing: -1.5 })).toMatch(/your left/);
    expect(said({ kind: 'came', bearing: 3 })).toMatch(/behind you/);
    expect(said({ kind: 'came', bearing: 3 }, 2.8)).toBe('out past the firelight, two eyes');
    expect(said({ kind: 'came', bearing: -3.1 }, 3.1)).toBe('out past the firelight, two eyes');
  });

  it('is short enough to read at a glance, and has no full stop at the end of it', () => {
    const events: Partial<WhistleEvent>[] = [
      { kind: 'picked' },
      { kind: 'learned' },
      { kind: 'answered', bearing: 1 },
      { kind: 'came', bearing: 1.5 },
      ...(['flapped', 'hissed', 'shook', 'squawked', 'sounded'] as const).map((came) => ({ kind: 'blew' as const, came, tight: 0.5 })),
    ];
    for (const event of events) {
      const line = said(event)!;
      expect(line.length, line).toBeLessThan(52);
      expect(line).not.toMatch(/\.$/);
      expect(line[0]).toBe(line[0]!.toLowerCase());
    }
    for (const kind of ['spoke', 'dropped'] as const) expect(said({ kind })).toBeNull();
  });

  it('is how to do it until they have, and how to do it better until they can', () => {
    const ritual = evening();
    const [whistle, both] = [ritual.whistle!, [true, false] as const];
    expect(hintAtWhistle(ritual, true)).toBe('{H} pick a blade of grass {hold H} blow on it');
    expect(hintAtWhistle(ritual, false)).toBe('{tap} pick a blade of grass {hold} blow on it');
    expect(hasBlade(ritual)).toBe(false);
    blowOnGrass(ritual);
    expect(hasBlade(ritual)).toBe(true);
    // While they are at it, and not once they know about it.
    whistle.blownS = 0.4;
    expect(hintAtWhistle(ritual, true)).toBe('{up} tighter {down} slacker');
    expect(hintAtWhistle(ritual, false)).toBe('{slide up} tighter {slide down} slacker');
    whistle.blownS = null;
    ritual.whistleEvents.push({ kind: 'blew', at: 1, came: 'flapped', tight: 0.3 });
    for (const keys of both) expect(hintAtWhistle(ritual, keys)).toMatch(/tighter/);
    whistle.can = true;
    for (const keys of both) expect(hintAtWhistle(ritual, keys)).toBe('');
    // And nothing of it when there is nothing in their hands, or no grass.
    whistle.idleS = null;
    for (const keys of both) expect(hintAtWhistle(ritual, keys)).toBeNull();
    setPresence(ritual, { position: vec3(1.5, 0, 1) });
    for (const keys of both) expect(hintAtWhistle(ritual, keys)).toBeNull();
  });
});

describe('who comes', () => {
  it('is what the campsite says, and there is nowhere else that it is said', () => {
    for (const environment of ENVIRONMENTS) {
      const { whistle } = worldContentFor(environment);
      if (environment.id !== HERE) expect(whistle, environment.id).toBeUndefined();
      else {
        expect(whistle!.brings).toBe('coyote');
        expect(environment.wildlife.some(({ id }) => id === whistle!.brings)).toBe(true);
        for (const line of [whistle!.kept, whistle!.seen]) expect(typeof line).toBe('string');
      }
    }
    expect(evening().whistle!.can).toBe(false);
    expect(evening(SEEDS[0], [WHISTLING]).whistle!.can).toBe(true);
  });

  it.each(SEEDS)('is to be seen from wherever they blow from, at %s, and most often without turning round', (seed) => {
    const ritual = evening(seed);
    const { wildlife } = ritual;
    const country = wildlife.country!;
    const rounds: number[] = [];
    let [seen, tried, near] = [0, 0, Infinity];
    for (let b = 0; b < 12; b++) {
      for (const out of [3.6, 6, 9, 13]) {
        for (let f = 0; f < 4; f++) {
          const [bearing, facing] = [(b / 12) * Math.PI * 2, (f / 4) * Math.PI * 2];
          const at = vec3(Math.cos(bearing) * out, 0, Math.sin(bearing) * out);
          wildlife.animals.length = 0;
          const coyote = callIn(wildlife, 'coyote', at, new Rng(b * 100 + out * 10 + f), facing)!;
          const { post } = coyote.way!;
          tried += 1;
          near = Math.min(near, Math.hypot(post.x - at.x, post.z - at.z), Math.hypot(coyote.position.x - at.x, coyote.position.z - at.z));
          if (!inSight(country, at, post)) continue;
          seen += 1;
          const round = Math.atan2(post.z - at.z, post.x - at.x) - facing;
          rounds.push(Math.abs(Math.atan2(Math.sin(round), Math.cos(round))));
        }
      }
    }
    rounds.sort((a, b) => a - b);
    expect(seen / tried).toBeGreaterThan(0.95);
    // "Never approaches."
    expect(near).toBeGreaterThan(26);
    expect(rounds[Math.floor(rounds.length / 2)]).toBeLessThan(0.6);
    expect(rounds[Math.floor(rounds.length * 0.7)]).toBeLessThan(1.2);
  });

  it('is not in sight over a rise, or through anything', () => {
    const [from, to] = [vec3(5, 0, 2), vec3(40, 0, 16)];
    const flat = createWorld({ seed: 4, amplitude: 0 });
    const past = (over: Partial<WildlifeCountry>, world: Partial<WalkableWorld> = {}): boolean => inSight({ world: { ...flat, ...world }, places: [], ...over }, from, to);
    expect(past({})).toBe(true);
    expect(past({}, { obstacles: [{ id: 'a post', x: 22.5, z: 9, radius: 0.4 }] })).toBe(false);
    // Grass that is higher than its eyes are, where it is standing. The same by somebody's feet is looked over.
    expect(past({ cover: (x) => (x > 37 ? 0.8 : 0) })).toBe(false);
    expect(past({ cover: (x) => (x < 12 ? 0.8 : 0) })).toBe(true);
    // Two metres of ground, half way. The lie of it anywhere else is what it is.
    expect(past({}, { decks: [{ x: 22.5, z: 9, bearing: 0, halfLong: 2, halfWide: 2, y: 2 }] })).toBe(false);
    // What is behind them does not matter, and nor does what they are leaning on.
    expect(past({}, { obstacles: [{ id: 'leant on', x: 4.6, z: 1.9, radius: 0.3 }, { id: 'behind', x: 1, z: 0.4, radius: 0.6 }] })).toBe(true);
  });
});

describe('two eyes', () => {
  it('are shut for a moment every few seconds, and no two pairs of them at once', () => {
    for (const of of [0, 0.31, 0.77, 1]) {
      let [shut, times] = [0, 0];
      for (let i = 0; i < 6000; i++) {
        if (!blinks(i * 0.01, of)) continue;
        shut += 1;
        if (!blinks((i - 1) * 0.01, of)) times += 1;
      }
      // Ten to twenty times in a minute, and never for as much as it takes to miss them.
      expect(times, `${of}`).toBeGreaterThanOrEqual(10);
      expect(times, `${of}`).toBeLessThanOrEqual(22);
      expect(shut / 6000).toBeLessThan(0.06);
    }
    const both = Array.from({ length: 6000 }, (_, i) => blinks(i * 0.01, 0.2) && blinks(i * 0.01, 0.57)).filter(Boolean).length;
    expect(both).toBeLessThan(60);
  });
});
