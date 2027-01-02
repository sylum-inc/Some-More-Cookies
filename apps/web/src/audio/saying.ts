/**
 * Somebody saying something, on the radio.
 *
 * What makes a voice is two flaps of skin that open and shut so many times a
 * second, and the shape of what that has to come out through. Of the shape only
 * three hollows matter, and how high each of them is: that is the whole
 * difference between one vowel and another. Everything else is what gets in the
 * way: lips that shut and are let go of, a tongue against the teeth with air
 * going past it, a nose.
 *
 * So what somebody says is written down as the sounds of it (`words.ts`), each
 * with how long it is and where the hollows are in it, and the mouth is on its
 * way from one to the next nearly all the time. It is that, more than the sounds
 * themselves, that says which they are.
 *
 * It is worked out a few words at a time. It is meant to be understood, and it
 * is meant to be heard on a radio.
 */

import { clamp, clamp01, lerp } from './math.js';
import type { Rng } from './rng.js';

type Three = readonly [number, number, number];

/** Where it is made, for whatever shuts the mouth or nearly does: where the hollows set out from when that lets go. */
type Place = 'lips' | 'teeth' | 'ridge' | 'roof' | 'back';

/** Air going through a gap: how high it is, how wide and how loud, in so many parts. */
type Air = readonly (readonly [hz: number, wide: number, loud: number])[];

interface Sound {
  readonly of: 'vowel' | 'glide' | 'nose' | 'air' | 'stop' | 'breath';
  /** Where the three hollows are, hertz, and where they have got to by the end of it. */
  readonly at: Three;
  readonly to?: Three;
  /** How long it is where it counts, and how short it can get, seconds. */
  readonly lasts: readonly [number, number];
  /** How much of it is voice, 0..1. */
  readonly voice: number;
  readonly place?: Place;
  readonly air?: Air;
  /** How long air comes out of it once it is let go of and before there is any voice, seconds: where it counts, and where not. */
  readonly puff?: readonly [number, number];
}

const vowel = (at: Three, ms: number, to?: Three): Sound => ({ of: 'vowel', at, ...(to ? { to } : {}), lasts: [ms / 1000, Math.max(0.045, (ms * 0.42) / 1000)], voice: 1 });
const glide = (at: Three, ms: number, voice: number): Sound => ({ of: 'glide', at, lasts: [ms / 1000, (ms * 0.6) / 1000], voice });
const nose = (at: Three, ms: number, place: Place): Sound => ({ of: 'nose', at, lasts: [ms / 1000, (ms * 0.65) / 1000], voice: 0.5, place });
const air = (at: Three, ms: number, place: Place, voice: number, parts: Air): Sound => ({ of: 'air', at, lasts: [ms / 1000, (ms * 0.6) / 1000], voice, place, air: parts });
const stop = (at: Three, ms: number, place: Place, voice: number, puff: readonly [number, number], parts: Air): Sound => ({
  of: 'stop', at, lasts: [ms / 1000, (ms * 0.62) / 1000], voice, place, puff, air: parts,
});

const HISSES: Air = [[5200, 1100, 1], [6900, 1400, 0.8], [4000, 600, 0.22]];
const HUSHES: Air = [[2650, 420, 1], [3500, 700, 0.75], [5200, 1600, 0.35]];

/** By the letters that a dictionary has for them. */
export const SOUNDS = {
  iy: vowel([300, 2080, 2960], 145, [280, 2180, 3020]),
  ih: vowel([385, 1930, 2580], 120, [420, 1790, 2590]),
  ey: vowel([490, 1760, 2520], 175, [330, 2090, 2680]),
  eh: vowel([550, 1730, 2500], 140, [610, 1600, 2530]),
  ae: vowel([650, 1710, 2430], 185, [690, 1550, 2450]),
  aa: vowel([730, 1160, 2500], 190, [720, 1200, 2520]),
  ao: vowel([600, 900, 2500], 185, [610, 980, 2540]),
  ah: vowel([630, 1210, 2520], 125, [600, 1260, 2540]),
  ow: vowel([540, 1060, 2340], 180, [400, 830, 2300]),
  uh: vowel([450, 1080, 2330], 125, [480, 1170, 2380]),
  uw: vowel([340, 1160, 2240], 165, [305, 930, 2200]),
  er: vowel([480, 1290, 1640], 170, [450, 1320, 1600]),
  ay: vowel([720, 1190, 2540], 210, [380, 2000, 2620]),
  aw: vowel([700, 1290, 2520], 215, [430, 900, 2340]),
  oy: vowel([530, 880, 2400], 225, [360, 1950, 2520]),
  /** Two that are only said across the sea: the one in bird, and the one in home. */
  eu: vowel([530, 1420, 2480], 190),
  oa: vowel([510, 1290, 2420], 180, [400, 960, 2320]),
  ax: vowel([520, 1340, 2500], 105),
  ix: vowel([420, 1720, 2580], 100),

  w: glide([300, 640, 2180], 72, 0.72),
  y: glide([270, 2150, 3000], 65, 0.68),
  r: glide([330, 1080, 1480], 75, 0.74),
  l: glide([345, 1180, 2780], 72, 0.66),

  m: nose([470, 1180, 2140], 72, 'lips'),
  n: nose([470, 1420, 2480], 66, 'ridge'),
  ng: nose([470, 1950, 2650], 85, 'back'),

  f: air([340, 1100, 2150], 98, 'lips', 0, [[7200, 3200, 0.27], [1500, 1200, 0.08], [4200, 2200, 0.11]]),
  v: air([230, 1100, 2150], 62, 'lips', 0.42, [[7000, 3200, 0.05], [3500, 2200, 0.025]]),
  th: air([330, 1330, 2560], 92, 'teeth', 0, [[6400, 2800, 0.28], [3200, 1800, 0.1]]),
  dh: air([270, 1330, 2560], 48, 'teeth', 0.45, [[6000, 2800, 0.035], [3000, 1800, 0.02]]),
  s: air([330, 1480, 2560], 108, 'ridge', 0, HISSES),
  z: air([250, 1480, 2560], 82, 'ridge', 0.3, HISSES.map(([hz, wide, loud]) => [hz, wide, loud * 0.55] as const)),
  sh: air([320, 1830, 2650], 110, 'roof', 0, HUSHES),
  zh: air([260, 1830, 2650], 74, 'roof', 0.32, HUSHES.map(([hz, wide, loud]) => [hz, wide, loud * 0.5] as const)),
  hh: { of: 'breath', at: [500, 1400, 2500], lasts: [0.078, 0.055], voice: 0 },

  p: stop([350, 1050, 2150], 118, 'lips', 0, [0.046, 0.012], [[900, 700, 0.8], [2600, 2200, 0.3]]),
  b: stop([220, 1050, 2150], 82, 'lips', 0.16, [0.006, 0.003], [[700, 600, 0.6], [2400, 2200, 0.2]]),
  t: stop([350, 1650, 2620], 116, 'ridge', 0, [0.052, 0.018], [[4100, 1300, 1.5], [6300, 2000, 1.2]]),
  d: stop([220, 1650, 2620], 72, 'ridge', 0.16, [0.01, 0.005], [[3600, 1200, 0.9], [5600, 2000, 0.6]]),
  k: stop([330, 1900, 2500], 120, 'back', 0, [0.052, 0.022], [[1900, 420, 1.6], [3900, 1500, 0.36]]),
  g: stop([220, 1900, 2500], 80, 'back', 0.16, [0.014, 0.008], [[1900, 420, 1.3], [3600, 1500, 0.25]]),
  ch: stop([330, 1800, 2650], 142, 'roof', 0, [0.082, 0.07], HUSHES.map(([hz, wide, loud]) => [hz, wide, loud * 1.3] as const)),
  jh: stop([230, 1800, 2650], 100, 'roof', 0.13, [0.05, 0.042], HUSHES.map(([hz, wide, loud]) => [hz, wide, loud * 0.6] as const)),
  /** One tap of the tongue: what an American makes of a t between two vowels. */
  dx: { of: 'stop', at: [300, 1650, 2620], lasts: [0.028, 0.024], voice: 0.34, place: 'ridge', puff: [0.002, 0.002], air: [[3600, 1500, 0.05]] },
} as const satisfies Record<string, Sound>;

export type SoundId = keyof typeof SOUNDS;

/** One sound of what is said, and how much weight there is on it: 1 on what a word leans on, 2 on what it leans on next, 0 elsewhere. */
export interface Said {
  readonly sound: SoundId;
  readonly weight: 0 | 1 | 2;
  /** It is the last of its word. */
  readonly ends?: boolean;
}

/** How it goes at the end: it is over, there is more, or it wants an answer. */
export type Ending = '.' | ',' | '?';

export interface Phrase {
  readonly says: readonly Said[];
  readonly ends: Ending;
}

/** Who it is that is saying it. */
export interface Speaker {
  /** How high their voice is, hertz; how much further up it goes for what counts, and how far down it has come by the end, semitones. */
  readonly hz: number;
  readonly lifts: number;
  readonly falls: number;
  /** How far it is from their voice to their lips, next to a man of the usual size. */
  readonly long: number;
  /** How long they take over it. At 1 they are not in a hurry. */
  readonly slow: number;
  /** How much of it is breath, and how much is missing from the top of it, 0..1. */
  readonly breath: number;
  readonly dark: number;
  /** How far they are from holding it still, cents. A machine does. */
  readonly shakes: number;
  /** They leave an r alone that has no vowel after it, and do not tap a t. */
  readonly isBritish?: true;
  /** It has been down a wire, or through a set in somebody's hand: there is hardly more of it than what makes it out. */
  readonly through?: 'telephone' | 'set';
}

const TAU = Math.PI * 2;

/* ------------------------------------------------------------- how it goes */

/** Something that moves, as the places it goes through and when, with a straight line between each two. */
class Course {
  private readonly when: number[] = [];
  private readonly where: number[] = [];
  private i = 0;

  to(when: number, where: number): void {
    // Never back in time: what would be is there at the same moment, and comes after.
    this.when.push(Math.max(when, this.when[this.when.length - 1] ?? 0));
    this.where.push(where);
  }

  /** Only ever asked forwards. */
  at(t: number): number {
    const { when, where } = this;
    while (this.i < when.length - 1 && when[this.i + 1]! <= t) this.i += 1;
    const [a, b] = [this.i, Math.min(this.i + 1, when.length - 1)];
    if (when[b]! <= when[a]! || t <= when[a]!) return where[a] ?? 0;
    return lerp(where[a]!, where[b]!, clamp01((t - when[a]!) / (when[b]! - when[a]!)));
  }
}

/** Where the second and the third hollow are as the mouth opens on a vowel, or shuts after one, by where that is. */
function setsOut(place: Place, [, two, three]: Three): readonly [number, number] {
  if (place === 'lips') return [0.8 * two + 130, three - 150];
  if (place === 'teeth') return [0.55 * two + 640, 0.5 * three + 1280];
  if (place === 'ridge') return [0.45 * two + 960, 0.4 * three + 1640];
  if (place === 'roof') return [0.36 * two + 1230, 0.4 * three + 1560];
  // As far back as the vowel is, and at the front of the mouth the two come together.
  return two > 1500 ? [0.55 * two + 1080, 2560] : [0.9 * two + 400, 2250];
}

/** How long the mouth is about it, seconds. */
const TAKES: Readonly<Record<Place, number>> = { lips: 0.042, teeth: 0.05, ridge: 0.055, roof: 0.062, back: 0.065 };

const isVowel = ({ of }: Sound): boolean => of === 'vowel';
/** It keeps the voice in until it is over. */
const isShort = ({ of, voice }: Sound): boolean => (of === 'stop' || of === 'air') && voice === 0;

/** When each sound of it begins. The last is when it is all over. */
export function timesOf({ says, ends }: Phrase, slow: number): number[] {
  const many = says.length;
  // The last syllable of anything is the longest.
  let last = many - 1;
  while (last > 0 && !isVowel(SOUNDS[says[last]!.sound])) last -= 1;
  const times = [0.02];
  says.forEach(({ sound, weight, ends: isLast }, i) => {
    const { lasts: [full, least], of }: Sound = SOUNDS[sound];
    const before: Sound | undefined = says[i - 1] && SOUNDS[says[i - 1]!.sound];
    const after: Sound | undefined = says[i + 1] && SOUNDS[says[i + 1]!.sound];
    let much = 1;
    if (of === 'vowel') {
      much = weight === 1 ? 1 : weight === 2 ? 0.8 : 0.42;
      if (after && !isLast && isShort(after)) much *= 0.82;
      if (!isLast && i < last) much *= 0.94;
    } else {
      // Two of them together are not as long as two of them.
      if ((before && !isVowel(before) && !says[i - 1]!.ends) || (after && !isVowel(after) && !isLast)) much *= 0.72;
      if (of === 'stop' && weight === 0) much *= 0.8;
      if (i === 0) much = of === 'stop' ? 1 : 1.25;
    }
    let seconds = least + (full - least) * much;
    if (i >= last) seconds *= i === last ? (ends === '.' ? 1.5 : 1.4) : 1.18;
    times.push(times[i]! + seconds * slow);
  });
  return times;
}

/** What comes out, all the way along. */
interface Way {
  readonly seconds: number;
  readonly hollows: readonly [Course, Course, Course];
  readonly voice: Course;
  readonly breath: Course;
  readonly nose: Course;
  readonly hiss: Course;
  /** Which air it is, from when on. */
  readonly airs: readonly { readonly from: number; readonly air: Air }[];
  readonly semitones: Course;
}

function wayThrough(phrase: Phrase, { lifts, falls, slow }: Pick<Speaker, 'lifts' | 'falls' | 'slow'>): Way {
  const { says, ends } = phrase;
  const times = timesOf(phrase, slow);
  const over = times[says.length]!;
  const [one, two, three, voice, breath, nose, hiss, semitones] = Array.from({ length: 8 }, () => new Course()) as [Course, Course, Course, Course, Course, Course, Course, Course];
  const airs: { from: number; air: Air }[] = [];
  const all: readonly Sound[] = says.map(({ sound }) => SOUNDS[sound]);

  /** The nearest vowel to either side, for whatever has to go by one. */
  const near = (i: number, step: -1 | 1): Sound | undefined => {
    for (let n = i + step; n >= 0 && n < all.length && Math.abs(n - i) < 3; n += step) if (isVowel(all[n]!) || all[n]!.of === 'glide') return all[n];
    return undefined;
  };
  /** Where the hollows are between that one and the next. */
  const between = (i: number): Three => {
    const [a, b] = [all[i], all[i + 1]];
    const [ending, beginning] = [a?.to ?? a?.at, b?.at];
    if (!a || !b) return ending ?? beginning ?? [500, 1500, 2500];
    const own = (one: Sound, its: Three, other: Three): Three => {
      if (one.of === 'breath') return other;
      if (one.of === 'glide') return [lerp(other[0], its[0], 0.6), lerp(other[1], its[1], 0.62), lerp(other[2], its[2], 0.62)];
      const [second, third] = setsOut(one.place!, other);
      return [one.of === 'nose' ? 0.55 * other[0] + 160 : one.voice || one.of === 'stop' ? 0.25 * other[0] + 200 : 0.3 * other[0] + 250, second, third];
    };
    const loose = (one: Sound): boolean => isVowel(one);
    if (loose(a) && loose(b)) return [0, 1, 2].map((n) => (ending![n]! + beginning![n]!) / 2) as unknown as Three;
    if (loose(a)) return own(b, beginning!, ending!);
    if (loose(b)) return own(a, ending!, beginning!);
    if (a.of === 'glide' && b.of !== 'glide') return own(b, beginning!, ending!);
    if (b.of === 'glide' && a.of !== 'glide') return own(a, ending!, beginning!);
    return [0, 1, 2].map((n) => (ending![n]! + beginning![n]!) / 2) as unknown as Three;
  };
  const shape = (t: number, [f1, f2, f3]: Three): void => {
    one.to(t, f1);
    two.to(t, f2);
    three.to(t, f3);
  };

  voice.to(0, 0);
  breath.to(0, 0);
  nose.to(0, 0);
  hiss.to(0, 0);

  all.forEach((sound, i) => {
    const [from, to] = [times[i]!, times[i + 1]!];
    const lasts = to - from;
    const { weight } = says[i]!;
    const before = all[i - 1];
    const after = all[i + 1];
    const [a, b] = [between(i - 1), between(i)];
    // Into something that is not voice the voice is gone a little before, and out of it it is there a little after.
    const soft = Math.min(0.012, lasts * 0.3);

    if (sound.of === 'vowel') {
      const loud = weight === 1 ? 1 : weight === 2 ? 0.86 : 0.66;
      const comes = Math.min(lasts * 0.42, before?.place ? TAKES[before.place] : before?.of === 'glide' ? 0.075 : 0.03);
      const goes = Math.min(lasts * 0.4, after?.place ? TAKES[after.place] : after?.of === 'glide' ? 0.075 : 0.03);
      // A short one is not long enough to get all the way.
      const short = clamp01(1 - lasts / 0.085) * 0.35;
      const gets = (aim: Three): Three => [0, 1, 2].map((n) => lerp(aim[n]!, (a[n]! + b[n]!) / 2, short)) as unknown as Three;
      shape(from, a);
      shape(from + comes, gets(sound.at));
      const turns = sound.to ?? sound.at;
      const isLong = Math.abs(turns[0] - sound.at[0]) + Math.abs(turns[1] - sound.at[1]) > 400;
      if (isLong) shape(from + Math.max(comes, lasts * 0.34), gets(sound.at));
      shape(Math.max(from + comes, to - goes), gets(turns));
      shape(to, b);
      voice.to(from + soft, loud);
      voice.to(to - soft, loud * (after ? 0.9 : 0.55));
      if (!after) {
        voice.to(to, 0);
        breath.to(to - 0.05, 0);
        breath.to(to - 0.01, 0.1);
        breath.to(to + 0.05, 0);
      }
    } else if (sound.of === 'glide') {
      shape(from, a);
      shape(from + lasts * 0.35, sound.at);
      shape(to - lasts * 0.3, sound.at);
      shape(to, b);
      // After a p, a t or a k there is only breath in the first of it.
      const out = before?.of === 'stop' && before.voice === 0 && !says[i - 1]!.ends ? lasts * 0.35 : soft;
      voice.to(from + out, sound.voice);
      voice.to(to - soft, sound.voice);
      if (!after) voice.to(to, 0);
    } else if (sound.of === 'nose') {
      shape(from, a);
      shape(from + 0.008, sound.at);
      shape(to - 0.008, sound.at);
      shape(to, b);
      nose.to(from - 0.03, 0.12);
      nose.to(from + 0.006, 1);
      nose.to(to - 0.006, 1);
      nose.to(to + 0.03, 0.1);
      nose.to(to + 0.06, 0);
      voice.to(from + soft, sound.voice);
      voice.to(to - soft, sound.voice * (after ? 1 : 0.6));
      if (!after) voice.to(to, 0);
    } else if (sound.of === 'breath') {
      const open = near(i, 1)?.at ?? sound.at;
      shape(from, open);
      shape(to, open);
      voice.to(from, before && before.voice > 0 ? 0.25 : 0);
      voice.to(to - 0.008, 0.06);
      breath.to(from, 0);
      breath.to(from + lasts * 0.4, 1.25);
      breath.to(to, 1);
      breath.to(to + 0.03, 0);
    } else if (sound.of === 'air') {
      shape(from, a);
      shape(from + lasts * 0.4, sound.at);
      shape(to - lasts * 0.4, sound.at);
      shape(to, b);
      voice.to(from + soft * 0.6, sound.voice);
      voice.to(to - soft * 0.4, sound.voice * (after ? 1 : 0.4));
      if (!after) voice.to(to, 0);
      airs.push({ from: from - 0.01, air: sound.air! });
      hiss.to(from - 0.006, 0);
      hiss.to(from + Math.min(0.028, lasts * 0.35), 1);
      hiss.to(to - Math.min(0.022, lasts * 0.3), 1);
      hiss.to(to + 0.006, 0);
    } else {
      // Shut, and then let go.
      const counts = weight === 1 || (weight === 0 && i === 0);
      const isHushed = sound === SOUNDS.ch || sound === SOUNDS.jh;
      const afterS = before?.of === 'air' && before.voice === 0 && !says[i - 1]!.ends;
      const puff = (counts && !afterS ? sound.puff![0] : sound.puff![1]) * (isHushed ? 1 : after && after.of !== 'vowel' && after.of !== 'glide' ? 0.5 : 1);
      const burst = isHushed ? 0 : Math.min(0.012, lasts * 0.2);
      const opens = Math.max(from + lasts * 0.35, to - puff - burst);
      // Where it is let go of is where the mouth sets out from.
      shape(from, a);
      shape(opens, b);
      if (after?.of !== 'vowel') shape(to, b);
      voice.to(from + soft, sound.voice);
      voice.to(opens - 0.004, sound.voice * 0.7);
      voice.to(opens, 0);
      voice.to(to - 0.002, 0);
      if (!sound.air) return;
      // At the back of the mouth it is as high as the hollow in front of it.
      const lets = sound.place === 'back' ? sound.air.map(([hz, wide, loud], n) => [n === 0 ? clamp(b[1] * 1.04, 900, 2900) : hz, wide, loud] as const) : sound.air;
      airs.push({ from: opens - 0.006, air: lets });
      hiss.to(opens - 0.002, 0);
      const hard = after ? 1 : 0.45;
      if (isHushed) {
        hiss.to(opens + 0.01, hard);
        hiss.to(to - 0.02, hard * 0.85);
        hiss.to(to + 0.004, 0);
      } else {
        hiss.to(opens + 0.0015, hard);
        hiss.to(opens + burst, hard * 0.6);
        hiss.to(opens + burst + 0.008 + puff * 0.25, 0);
        if (sound.voice === 0 && puff > 0.008) {
          breath.to(opens + burst * 0.5, 0);
          breath.to(opens + burst + 0.006, 0.55 * hard);
          breath.to(to - 0.004, 0.34 * hard);
          breath.to(to + 0.014, 0);
        }
      }
    }
  });
  shape(over + 0.2, between(says.length - 1));

  /*
   * How high. It comes down all the way along, goes up for each word that
   * counts, most of all for the first, and at the end it says whether that is
   * all.
   */
  const leans = says.flatMap(({ weight }, i) => (weight === 1 && isVowel(all[i]!) ? [i] : []));
  const down = (t: number): number => falls * (0.5 - t / over);
  semitones.to(0, down(0));
  leans.forEach((i, n) => {
    const [from, to] = [times[i]!, times[i + 1]!];
    const isLast = n === leans.length - 1;
    const high = lifts * (n === 0 ? 1.1 : isLast ? 1 : 0.72);
    const begins = Math.max(from - 0.06, n > 0 ? (times[leans[n - 1]!]! + from) / 2 : 0);
    semitones.to(begins, down(begins) + (n > 0 ? lifts * 0.12 : 0));
    const top = from + (to - from) * 0.38;
    semitones.to(top, down(top) + high);
    if (isLast) {
      const end = Math.max(to, over - 0.02);
      if (ends === '.') {
        semitones.to(Math.min(end, to + 0.05), down(to) - falls * 0.3);
        semitones.to(end, -falls * 0.5 - falls * 0.55 - 1);
      } else if (ends === ',') {
        semitones.to(to - (to - from) * 0.05, down(to) + high * 0.1);
        semitones.to(end, down(end) + lifts * 0.55);
      } else {
        semitones.to(to, down(to) + high * 0.5);
        semitones.to(end, down(end) + high + lifts + 3);
      }
    } else semitones.to(Math.min(to + 0.09, (to + times[leans[n + 1]!]!) / 2), down(to) + lifts * 0.1);
  });
  return { seconds: over + 0.08, hollows: [one, two, three], voice, breath, nose, hiss, airs, semitones };
}

/** How long they are about it, seconds. */
export const lastsToSay = (phrase: Phrase, { slow }: Pick<Speaker, 'slow'>): number => timesOf(phrase, slow)[phrase.says.length]! + 0.08;

/* ------------------------------------------------------------ how it sounds */

/** How often where everything has got to is looked at again, seconds. */
const EVERY_S = 0.004;
/** The fourth hollow and the fifth hardly move, whoever it is. */
const FOURTH = [3500, 260] as const;
const FIFTH = [4500, 330] as const;

/** One hollow: what goes in comes out with that height of it ringing. */
class Hollow {
  private a = 1;
  private b = 0;
  private c = 0;
  private was = 0;
  private before = 0;

  tune(hz: number, wide: number, rate: number): void {
    this.c = -Math.exp((-TAU * wide) / rate);
    this.b = 2 * Math.exp((-Math.PI * wide) / rate) * Math.cos((TAU * hz) / rate);
    this.a = 1 - this.b - this.c;
  }

  through(value: number): number {
    const out = this.a * value + this.b * this.was + this.c * this.before;
    this.before = this.was;
    this.was = out;
    return out;
  }
}

/** And one that takes that height out: the nose, which goes round the mouth. */
class Gap {
  private a = 1;
  private b = 0;
  private c = 0;
  private was = 0;
  private before = 0;

  tune(hz: number, wide: number, rate: number): void {
    const c = -Math.exp((-TAU * wide) / rate);
    const b = 2 * Math.exp((-Math.PI * wide) / rate) * Math.cos((TAU * hz) / rate);
    this.a = 1 / (1 - b - c);
    this.b = -b * this.a;
    this.c = -c * this.a;
  }

  through(value: number): number {
    const out = this.a * value + this.b * this.was + this.c * this.before;
    this.before = this.was;
    this.was = value;
    return out;
  }
}

/** Noise with one height to it, as loud as it is asked for whatever that is. */
class Band {
  private c0 = 0;
  private b1 = 0;
  private b2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  tune(hz: number, wide: number, loud: number, rate: number): void {
    const w = (TAU * Math.min(hz, rate * 0.46)) / rate;
    const q = Math.max(0.4, hz / wide);
    const alpha = Math.sin(w) / (2 * q);
    // A narrow one has less of the noise in it, and is not to be any softer for that.
    this.c0 = ((loud * alpha) / (1 + alpha)) * Math.sqrt(rate / (wide * 3.2));
    this.b1 = (-2 * Math.cos(w)) / (1 + alpha);
    this.b2 = (1 - alpha) / (1 + alpha);
  }

  through(x: number): number {
    const y = this.c0 * (x - this.x2) - this.b1 * this.y1 - this.b2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** For how much of each go the two flaps are open. */
const OPEN = 0.6;
/** How much has come through them by then: it opens slowly and is shut fast, and shut it stays. */
const flow = (along: number, open: number): number => {
  const x = along / open;
  return x < 1 ? 6.75 * x * x * (1 - x) : 0;
};

/** How much more there is of the top of a voice than what comes through them would have: whoever speaks for a living has that. */
const EDGE = 0.82;
/** How loud breath is, next to a voice, and how loud what goes past the teeth. */
const BREATH = 0.4;
const HISS = 0.085;

/** How loud anybody is who is on the air, as far as a small loudspeaker plays them. */
const AS_LOUD = 0.17;
/** What gets down a wire, and what out of a set that is held in a hand, hertz, and how hard it is driven. */
const THROUGH = { telephone: [320, 3300, 1.6], set: [430, 2700, 3] } as const;

/**
 * Somebody in the middle of saying it. It is worked out a piece at a time,
 * because all of a sentence at once takes as long as a picture does.
 */
export class Speaking {
  readonly samples: Float32Array;
  private readonly way: Way;
  private readonly five = Array.from({ length: 5 }, () => new Hollow());
  private readonly hums = new Hollow();
  private readonly hollowOut = new Gap();
  private readonly bands = Array.from({ length: 3 }, () => new Band());
  /** How much of it there is. */
  private done = 0;
  private along = 0;
  private was = 0;
  private dull = 0;
  private last = 0;
  private blew = 0;
  private air = -1;
  private voice = 0;
  private breath = 0;
  private hiss = 0;
  private hz: number;
  private wanders = 0;

  constructor(
    private readonly rate: number,
    private readonly rng: Rng,
    phrase: Phrase,
    private readonly who: Speaker,
  ) {
    this.way = wayThrough(phrase, who);
    this.samples = new Float32Array(Math.ceil(this.way.seconds * rate));
    this.hz = who.hz;
  }

  /** So many seconds more of it. Whether that was the last. */
  goOn(seconds: number): boolean {
    const { samples } = this;
    if (this.done >= samples.length) return true;
    const block = Math.max(8, Math.round(EVERY_S * this.rate));
    const until = Math.min(samples.length, this.done + seconds * this.rate);
    while (this.done < until) this.piece(Math.min(samples.length, this.done + block), (this.done + block) / this.rate);
    if (this.done < samples.length) return false;
    asOnTheAir(samples, this.rate, this.who.through);
    return true;
  }

  private piece(end: number, t: number): void {
    const { way, who, rate, rng, samples, five, hums, hollowOut, bands } = this;
    const size = 1 / who.long;
    const [f1, f2, f3] = [way.hollows[0].at(t) * size, way.hollows[1].at(t) * size, way.hollows[2].at(t) * size];
    const [toVoice, toBreath, toHiss, nose] = [way.voice.at(t), way.breath.at(t), way.hiss.at(t), clamp01(way.nose.at(t))];
    // Nobody holds it still.
    this.wanders += 0.02 * ((rng.next() * 2 - 1) * 9 - this.wanders);
    const sways = who.shakes * (this.wanders + 0.35 * Math.sin(TAU * 4.7 * t) + 0.25 * Math.sin(TAU * 7.3 * t + 1));
    const toHz = who.hz * 2 ** (way.semitones.at(t) / 12 + sways / 1200);
    const open = clamp01(toBreath * 1.6);
    const shut = toVoice > 0 && toVoice < 0.2;
    five[0]!.tune(shut ? 210 : f1, shut ? 120 : 62 + 190 * open + 50 * nose, rate);
    five[1]!.tune(f2, (shut ? 700 : 88) + 60 * open + 170 * nose, rate);
    five[2]!.tune(f3, (shut ? 900 : 135) + 60 * open + 160 * nose, rate);
    five[3]!.tune(FOURTH[0] * size, FOURTH[1], rate);
    five[4]!.tune(FIFTH[0] * size, FIFTH[1], rate);
    hums.tune(270, 100, rate);
    hollowOut.tune(lerp(270, 460, nose), 100, rate);
    while (this.air + 1 < way.airs.length && way.airs[this.air + 1]!.from <= t) {
      this.air += 1;
      bands.forEach((band, n) => {
        const part = way.airs[this.air]!.air[n];
        band.tune((part?.[0] ?? 3000) * (1 + (size - 1) * 0.5), part?.[1] ?? 1000, part?.[2] ?? 0, rate);
      });
    }

    let { along, was, dull, last, blew, voice, breath, hiss, hz } = this;
    const step = 1 / (end - this.done);
    const [dv, db, dh, df] = [(toVoice - voice) * step, (toBreath - breath) * step, (toHiss - hiss) * step, (toHz - hz) * step];
    const top = 1 - Math.exp((-TAU * (5200 - 3900 * who.dark)) / rate);
    const isOpen = OPEN + 0.25 * who.breath;
    for (let i = this.done; i < end; i += 1) {
      voice += dv;
      breath += db;
      hiss += dh;
      hz += df;
      along += hz / rate;
      if (along >= 1) along -= Math.floor(along);
      const now = flow(along, isOpen);
      const noise = rng.next() * 2 - 1;
      // What is between them while they are open rushes a little too.
      dull += top * (((now - was) * rate) / (hz * 14) - dull);
      was = now;
      const edge = dull - EDGE * last;
      last = dull;
      // Breath has hardly any bottom to it.
      const rushes = noise - 0.85 * blew;
      blew = noise;
      let sound = edge * voice + rushes * (BREATH * breath + 0.06 * who.breath * voice * (0.25 + now));
      sound = hollowOut.through(hums.through(sound));
      sound = five[4]!.through(five[3]!.through(five[2]!.through(five[1]!.through(five[0]!.through(sound)))));
      if (hiss > 0.0005) {
        const blows = noise * hiss * (voice > 0.1 ? 0.5 + now : 1);
        sound += HISS * (bands[0]!.through(blows) + bands[1]!.through(blows) + bands[2]!.through(blows));
      }
      samples[i] = sound;
    }
    Object.assign(this, { along, was, dull, last, blew, voice, breath, hiss, hz, done: end });
  }
}

/** Everybody as loud as everybody else, which is what is done to them before it goes out. */
function asOnTheAir(samples: Float32Array, rate: number, through: Speaker['through']): void {
  const [lowHz, highHz, hard] = through ? THROUGH[through] : [300, 0, 1];
  const [down, up] = [1 - Math.exp((-TAU * lowHz) / rate), 1 - Math.exp((-TAU * highHz) / rate)];
  let [a, b, c, d, sum] = [0, 0, 0, 0, 0];
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]!;
    a += down * (x - a);
    let high = x - a;
    if (through) {
      b += down * (high - b);
      c += up * (high - b - c);
      d += up * (c - d);
      high = d;
      samples[i] = d;
    }
    sum += high * high;
  }
  const gain = (AS_LOUD * hard) / Math.sqrt(sum / samples.length + 1e-12);
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]! * gain;
    samples[i] = x / (hard * Math.sqrt(1 + (x / (hard > 1 ? 0.8 : 1.1)) ** 2));
  }
}

/** All of it at once. */
export function speak(rate: number, rng: Rng, phrase: Phrase, who: Speaker): Float32Array {
  const speaking = new Speaking(rate, rng, phrase, who);
  speaking.goOn(Infinity);
  return speaking.samples;
}
