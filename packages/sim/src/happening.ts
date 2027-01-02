/**
 * What takes place at a campsite, for whoever is there.
 *
 * A light goes by on the road above Pine Hollow. The vents at Ashfall stop, all
 * three of them at once. The light on the point misses four turns. Each of these
 * used to be told and had not happened: somebody sat still for two minutes, and
 * was given a sentence about a road with nothing on it. Now the same two minutes
 * are what has it begin, and the sentence comes when they have had it to see.
 *
 * All there is in here is how far one of them has got. What it looks like, and
 * who is looking that way, is for whoever draws it to say.
 */

import type { RadioSound } from './radio.js';
import type { WeatherKind } from './weather.js';

/** What comes of one of them further on: a storm goes by, and a gust out of it gets as far as here. */
export interface Later {
  /** How far into it, seconds. */
  readonly atS: number;
  /** A line of wind is on its way from over there: how long before it is at the fire, how strong, and how long it is dead still when it has gone by. */
  readonly wind?: { readonly inS: number; readonly strongMs: number; readonly stillS: number };
  /** Something there is to hear, by the name that its sound goes by, and which landmark that comes from if it is not from over there. */
  readonly sounds?: string;
  readonly from?: string;
  /** And the same, for somebody who cannot hear it. */
  readonly heard?: string;
}

/** How one of them goes. A campsite's file has this beside what it says of it. */
export interface HappeningSpec {
  /** It is only in weather like one of these. Left out, in any. */
  readonly inWeather?: readonly WeatherKind[];
  /** How long there is of it, seconds. Left out, it goes on for the rest of the night. */
  readonly forS?: number;
  /** How far into it there has been enough of it to say what it was, seconds. */
  readonly toldAtS: number;
  /** And for how long they have to have had it in sight by then, seconds. Left out for what goes on all round them. */
  readonly seenS?: number;
  /**
   * It waits for them before it begins: to be looking that way, for what they
   * have to see stop, or not to be, for what nobody sees arrive. `unseen` is
   * never in front of anybody, however long they look: nobody was there.
   */
  readonly begins?: 'in-sight' | 'out-of-sight' | 'unseen';
  /** It is over as soon as the weather it is in begins to go and nobody would see that. Left out, it goes by `forS`. */
  readonly ends?: 'unseen';
  /** For as long as there is any of it, one of the named things here is not where it is but so much further on, metres, for somebody who comes from the fire. */
  readonly strays?: { readonly what: string; readonly onM: number };
  /** It gets this far, seconds, and stays there until they have seen that much of it: a light that is on when they look up, and goes out while they are looking. */
  readonly staysAtS?: number;
  /** It goes no further for as long as a torch is on it. */
  readonly stopsFor?: 'torch';
  /** What else comes of it, and when, in order. */
  readonly later?: readonly Later[];
  /** What there is to hear of it as it begins, for somebody who cannot. */
  readonly heard?: string;
  /** And what there is to see of it, for somebody who cannot do that. It is read out, with which way it is, and not drawn. */
  readonly shows?: string;
}

/** Where on the dial something is that is on the radio, and what there is to hear is all there is of it. */
export interface OnAir {
  readonly station: string;
  /** It waits for the next of these on that station, and begins with it: somebody in the room gets up when the record is over. */
  readonly during?: RadioSound;
  /** And the other set here has to be on, and on this one. */
  readonly besides?: string;
}

/** What somebody has on. Nothing, where theirs is off or too far away to hear. */
export interface OnTheirRadio {
  readonly stationId: string | null;
  /** 0..1 */
  readonly clarity: number;
  /** What is on, and how long it has been, seconds. */
  readonly sounds?: RadioSound | null;
  readonly into?: number;
}

/** How clear it has to be for somebody to be able to say what it was, 0..1. */
export const MADE_OUT = 0.4;

const hears = ({ station }: OnAir, radio: OnTheirRadio | null): boolean => radio !== null && radio.stationId === station && radio.clarity >= MADE_OUT;

/** One of them, as far as it has got. */
export interface Happening {
  readonly secretId: string;
  readonly spec: HappeningSpec;
  /** For one that is on the radio: to have it in sight is to hear it. */
  readonly onAir?: OnAir;
  /** It is waiting for them to look that way, or away, and there is nothing of it yet. */
  waits: boolean;
  /** For how long it has waited, seconds. */
  waitedS: number;
  /** How far into it it is, seconds. Not how long ago it began: some of them stop for people. */
  seconds: number;
  /** How much longer it stays where it is when it has got to where it stays, seconds. Without an end, it is until they have seen enough of it. */
  staysS: number;
  /** For how long they have had it in sight, all told. While it is waiting, for how long they have been looking the way it is waiting for. */
  seenS: number;
  /** What it was has been said. */
  told: boolean;
  /** How much of what comes of it later has come. */
  came: number;
  /** For how long its weather has been on the way out, and nobody would have seen it end, seconds. Only of what ends like that. */
  unseenS: number;
}

/** What whoever draws the place has to say about somebody who is looking at it. */
export interface Onlooker {
  /** Which of what is taking place they have in sight. Null where nobody draws it, and then there is nothing to wait for. */
  readonly inSight: readonly string[] | null;
  /** And which of it would come or go in front of them, whether or not they know what they are looking at. */
  readonly watched: readonly string[];
  /** And which of it their torch is on. */
  readonly lit: readonly string[];
  /** What the weather is, and what it is on its way to, if it is on its way to anything. */
  readonly weatherKind: WeatherKind;
  readonly weatherNext: WeatherKind | null;
  readonly radio: OnTheirRadio | null;
}

/** They have been looking that way, or not, for this long before it begins, seconds: it does not go out the moment they turn round to it. */
const READY_S = 1.5;
/** Somebody who never looks away sees it begin, after this long, seconds. They are the one who is most likely to see anything. */
const PATIENCE_S = 60;
/** Where there are several of them it cannot wait for one, so it stays this long instead, seconds, and somebody will have looked. */
const STAYS_S = 240;

/** Somebody who tunes in later than this into what it begins with has missed the beginning, and it waits for the next, seconds. */
const IN_TIME_S = READY_S + 1;

/** One of them, about to begin. */
export const begin = (secretId: string, spec: HappeningSpec, onAir?: OnAir): Happening => ({
  secretId,
  spec,
  ...(onAir ? { onAir } : {}),
  waits: spec.begins !== undefined || onAir?.during !== undefined,
  waitedS: 0,
  seconds: 0,
  staysS: Infinity,
  seenS: 0,
  told: false,
  came: 0,
  unseenS: 0,
});

/**
 * One that began so many seconds ago, for several people at once, who are all
 * at different places and have to see one thing. So it waits for nobody, and
 * somebody who comes late comes in the middle of it.
 */
export function begunAgo(secretId: string, spec: HappeningSpec, since: number): Happening {
  const stayed = spec.staysAtS === undefined ? 0 : Math.min(STAYS_S, Math.max(0, since - spec.staysAtS));
  const seconds = since - stayed;
  const came = spec.later?.filter(({ atS }) => atS < seconds).length ?? 0;
  return { secretId, spec, waits: false, waitedS: 0, seconds, staysS: STAYS_S - stayed, seenS: 0, told: false, came, unseenS: 0 };
}

/** The weather that it is in is here, and is not on its way out. */
const isInItsWeather = ({ inWeather }: HappeningSpec, { weatherKind, weatherNext }: Onlooker): boolean =>
  inWeather === undefined || (inWeather.includes(weatherKind) && (weatherNext === null || inWeather.includes(weatherNext)));

/** A step later. */
export function stepHappening(one: Happening, onlooker: Onlooker, dt: number): void {
  const { secretId, spec, onAir } = one;
  const { inSight, watched, lit, radio } = onlooker;
  const sees = onAir ? hears(onAir, radio) : inSight === null || inSight.includes(secretId);
  const wouldNotice = inSight !== null && (sees || watched.includes(secretId));
  if (spec.ends === 'unseen') {
    const goesOn = isInItsWeather(spec, onlooker);
    one.unseenS = goesOn || (wouldNotice && !one.waits) ? 0 : one.unseenS + dt;
    // And it does not begin in what is left of it.
    if (one.waits && !goesOn) return;
  }
  if (one.waits) {
    const comesOn = radio !== null && radio.sounds === onAir?.during && (radio.into ?? 0) < IN_TIME_S;
    const ready = onAir ? sees && comesOn : inSight === null || (spec.begins === 'in-sight' ? sees : !wouldNotice);
    one.seenS = ready ? one.seenS + dt : 0;
    one.waitedS += dt;
    const tired = spec.begins === 'out-of-sight' && one.waitedS >= PATIENCE_S;
    if (one.seenS < READY_S && (inSight !== null || onAir) && !tired) return;
    one.waits = false;
    one.seenS = 0;
    return;
  }
  if (sees) one.seenS += dt;
  if (spec.stopsFor === 'torch' && lit.includes(secretId)) return;
  if (spec.staysAtS !== undefined && one.seconds >= spec.staysAtS) {
    if (one.staysS === Infinity && one.seenS >= (spec.seenS ?? 0)) one.staysS = 0;
    if (one.staysS > 0) {
      one.staysS -= dt;
      return;
    }
  }
  one.seconds += dt;
}

/** What comes of it now, if there is anything, and then it has come. */
export function comesOf(one: Happening): Later | null {
  const next = one.waits ? undefined : one.spec.later?.[one.came];
  if (!next || one.seconds < next.atS) return null;
  one.came += 1;
  return next;
}

/** There has been enough of it, and they have seen enough of that, to say what it was. */
export const canBeTold = ({ spec, seconds, seenS, waits }: Happening): boolean => !waits && seconds >= spec.toldAtS && seenS >= (spec.seenS ?? 0);

/** There is no more of it. */
export const isOver = ({ spec, seconds, unseenS }: Happening): boolean => (spec.forS !== undefined && seconds >= spec.forS) || (spec.ends === 'unseen' && unseenS >= READY_S);
