/**
 * The other people at a fire, on one sheet, without starting the game.
 *
 *   npm run look:people                     what they do, by one person each
 *   npm run look:people -- --who a b c      who they are: the front, the side, the back and the face
 *   npm run look:people -- --close eat mug  their hands and their faces while they do it
 *   npm run look:people -- --moving wave    one thing they do, from beginning to end
 *
 * Whoever `a` is, it is the same person every time: how somebody looks is worked
 * out from the number of their account and nothing else. How they look at a
 * campsite is what `npm run look:company` is for.
 */

import { Figure } from '../../apps/web/src/render/limbs.js';
import { PERSON_SHEET, buildPerson, looksOf, paintPerson } from '../../apps/web/src/render/person.js';
import { Bearing, type Deed } from '../../apps/web/src/scene/poses.js';
import { Plate, saveSheets, type Painted, type Shot } from './plate.js';

const STILL: Deed = {
  time: 40, own: 0.4, speed: 0, beat: 0, posture: 'standing', activity: 'idle', seat: 0, gesture: null, speaking: false,
  look: [0, -0.12], warm: false, at: null, fire: [1.7, 0.25, 0], lamp: false, pack: 0, mug: false,
};
const SEATED = { posture: 'seated', seat: 0.38, warm: true } as const;

/** Everything they do, with a name to it. */
const DEEDS: Readonly<Record<string, Partial<Deed>>> = {
  stand: {}, stand2: { time: 95 }, warm: { warm: true, time: 21 }, warm2: { warm: true, time: 58, mug: true }, warm3: { warm: true, time: 77, mug: true },
  walk: { speed: 1.45, beat: 0.05 }, walk2: { speed: 1.45, beat: 0.3 }, walk3: { speed: 1.45, beat: 0.55 }, arrive: { speed: 1.5, beat: 0.8, lamp: true, pack: 1 },
  sit: SEATED, sit2: { ...SEATED, time: 61 }, sit3: { ...SEATED, time: 99, mug: true }, ground: { posture: 'seated', seat: 0 },
  roast: { activity: 'roasting', at: [0.92, 0.42, 0.05] }, build: { activity: 'assembling', at: [0.62, 0.36, 0] }, machine: { activity: 'machine', at: [0.52, 1.02, 0.12] },
  eat: { activity: 'eating', time: 42.6 }, eat2: { activity: 'eating', time: 44.5 }, eat3: { ...SEATED, activity: 'eating', time: 42.6 },
  lie: { posture: 'lying' }, lean: { posture: 'lying', seat: 0.365 }, soak: { posture: 'soaking', seat: 0.1 }, crouch: { posture: 'crouching' }, call: { posture: 'calling' }, peer: { posture: 'peering' },
  wave: { gesture: { kind: 'wave', since: 0.7 } }, five: { gesture: { kind: 'high_five', since: 0.75 } }, bump: { gesture: { kind: 'fist_bump', since: 0.75 } }, point: { gesture: { kind: 'point', since: 1 } },
  clap: { gesture: { kind: 'applaud', since: 1 } }, toss: { gesture: { kind: 'toss_stick', since: 0.35 } }, toss2: { gesture: { kind: 'toss_stick', since: 0.75 } }, offer: { gesture: { kind: 'offer_food', since: 1 } },
  photo: { gesture: { kind: 'photograph', since: 1 } }, talk: { speaking: true, time: 40.13, warm: true },
};

const VIEWS: readonly Shot[] = [
  { turn: -0.7, tip: 0.12, window: [-0.85, 0.85, -0.12, 1.94], ground: 0.8 },
  { turn: 0, tip: 0.04, window: [-0.85, 0.85, -0.12, 1.94], ground: 0.8 },
];

/** From the front of them, from their right and from behind their left shoulder. */
const CLOSE: readonly Shot[] = [
  { turn: -1.2, tip: 0.1 },
  { turn: -0.2, tip: 0.15 },
  { turn: 0.9, tip: 0.5 },
];

const deedCalled = (name: string): Partial<Deed> => {
  const deed = DEEDS[name];
  if (!deed) throw new Error(`Nobody does ${name}. There is ${Object.keys(DEEDS).join(', ')}.`);
  return deed;
};

/** Somebody who has been doing it for long enough to have got there. */
function doing(name: string, deed: Partial<Deed>, seconds = 3): { at: Float32Array; painted: Painted; bearing: Bearing; uv: Float32Array; color: Float32Array } {
  const looks = looksOf(name);
  const bearing = new Bearing(new Figure(buildPerson(looks)));
  const whole: Deed = { ...STILL, ...deed };
  bearing.hold(whole, seconds);
  const { hide } = bearing.figure;
  const at = new Float32Array(hide.position.length);
  bearing.figure.write(at);
  return { at, bearing, uv: hide.uv, color: hide.color, painted: { texels: paintPerson(looks), w: PERSON_SHEET, h: PERSON_SHEET } };
}

function main(): void {
  const words = process.argv.slice(2);
  const names = words.filter((word) => !word.startsWith('-'));
  if (words.includes('--who')) {
    const who = names.length ? names : [...'abcdefgh'];
    const plate = new Plate(110, 190, 5, who.length);
    const sheets = who.map((name, row) => {
      const { at, uv, color, painted } = doing(name, { time: 61 });
      const whole = [-0.56, 0.56, -0.05, 1.89] as const;
      [-Math.PI / 2, -0.75, 0, 2.3].forEach((turn, column) => plate.draw(column, row, { at, uv, color }, painted, { turn, tip: 0.08, window: whole }));
      plate.draw(4, row, { at, uv, color }, painted, { turn: -1.15, tip: 0.05, window: [-0.15, 0.17, 1.37, 1.92] });
      const { looks, all, bulk, hide } = buildPerson(looksOf(name));
      console.log(`${name}: ${all / 3} triangles (${bulk / 3} of them the bulk of it, and ${hide.goesWith.length / 3} with everything they might be holding), ${looks.hat}, ${looks.cut}, ${looks.top}`);
      return painted;
    });
    console.log(plate.save('people'), saveSheets('people-sheet', sheets, 3));
    return;
  }
  const moving = words.includes('--moving') ? (names[0] ?? 'wave') : null;
  if (moving) {
    const of = deedCalled(moving);
    const across = 12;
    const plate = new Plate(110, 134, across, 2);
    const looks = looksOf('b');
    const bearing = new Bearing(new Figure(buildPerson(looks)));
    const painted: Painted = { texels: paintPerson(looks), w: PERSON_SHEET, h: PERSON_SHEET };
    const { hide } = bearing.figure;
    const at = new Float32Array(hide.position.length);
    bearing.hold(STILL, 3);
    const every = 1 / 13;
    for (let n = 0, column = 0; column < across; n++) {
      const since = n * every;
      const deed: Deed = { ...STILL, ...of, time: STILL.time + since, beat: (of.speed ?? 0) > 0 ? since * 0.95 : 0, gesture: of.gesture ? { kind: of.gesture.kind, since } : null };
      bearing.hold(deed, every);
      if (n % 2) continue;
      bearing.figure.write(at);
      VIEWS.forEach((view, row) => plate.draw(column, row, { at, uv: hide.uv, color: hide.color }, painted, view));
      column++;
    }
    console.log(plate.save('people'));
    return;
  }
  const deeds = names.length ? names : Object.keys(DEEDS);
  if (words.includes('--close')) {
    const abreast = 2;
    const plate = new Plate(200, 200, abreast * CLOSE.length, Math.ceil(deeds.length / abreast));
    deeds.forEach((name, n) => {
      const { at, uv, color, painted, bearing } = doing(String.fromCharCode(97 + (n % 26)), deedCalled(name));
      const { named, goesWith } = bearing.figure.hide;
      const near = new Set(['head', 'handR', 'handL', 'tipsR', 'tipsL'].map((joint) => named[joint]!));
      CLOSE.forEach((view, i) => plate.draw((n % abreast) * CLOSE.length + i, Math.floor(n / abreast), { at, uv, color }, painted, { ...view, near: (corner) => near.has(goesWith[corner]!) }));
    });
    console.log(`${deeds.join(' ')}\n${plate.save('people')}`);
    return;
  }
  const abreast = 6;
  const plate = new Plate(110, 134, abreast * VIEWS.length, Math.ceil(deeds.length / abreast));
  deeds.forEach((name, n) => {
    const { at, uv, color, painted } = doing(String.fromCharCode(97 + (n % 26)), deedCalled(name));
    VIEWS.forEach((view, i) => plate.draw((n % abreast) * VIEWS.length + i, Math.floor(n / abreast), { at, uv, color }, painted, view));
  });
  console.log(`${deeds.join(' ')}\n${plate.save('people')}`);
}

main();
