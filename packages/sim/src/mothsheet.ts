/**
 * A sheet over a clothesline with a light behind it, and what comes to that.
 *
 * Somebody hangs the sheet and stands their torch on a stump behind it, and for
 * a while it is a lit sheet. Then something small lands on it. Everything that
 * comes tonight has its own time to turn up, counted in how long there has been
 * a light there and not in how long anybody watched. They walk about on it, go
 * off round the light and come down somewhere else, and when the light goes they
 * go, one at a time. The beetle does not.
 *
 * A finger put to the cloth is something else to stand on. The small ones will
 * not have it. The large ones and the lacewing walk up on to it if it keeps
 * still, and are off again when it is taken away. The beetle hisses, and stays
 * where it is, and in the end gets on to that as well and has to be put back.
 *
 * Everything is in a landmark's own frame: its front at nothing and facing +Z,
 * towards the fire, +X to the right of whoever is looking at it from there, and
 * heights from the ground it stands on.
 */

import { outOfFrame } from './landmarks.js';
import { angleDelta, clamp, clamp01 } from './math.js';
import type { Rng } from './rng.js';
import type { StoodTorch } from './torch.js';

/** Where the cloth hangs, and the stump behind it with a torch stood on that. */
export const SHEET = {
  z: -0.3,
  halfM: 0.92,
  topM: 1.78,
  hemM: 0.46,
  /** The cord it goes over: how far out the poles are, how high up them it is tied, and how much it sags. */
  cord: { halfM: 1.24, upM: 1.86, sagM: 0.08 },
  /** By the middle of the torch. */
  lamp: { x: 0.12, up: 0.47, z: -1.62 },
  /** Where the light is pointed, which is the brightest of it. */
  middle: { x: 0, up: 1.16 },
} as const;

/** How high the cord is, that far along it. */
export const cordAt = (x: number): number => SHEET.cord.upM - SHEET.cord.sagM * (1 - (x / SHEET.cord.halfM) ** 2);

/** How long it takes to pull along the line and let down, seconds. */
export const HANG_S = 1.5;

export type VisitorKind = 'carpet' | 'dagger' | 'underwing' | 'pandora' | 'polyphemus' | 'lacewing' | 'beetle';

/** What each of them is like. */
interface Sort {
  /** Wing to wing, metres. */
  readonly acrossM: number;
  /** In the air and on the cloth, metres a second. */
  readonly flies: number;
  readonly walks: number;
  /** How long it is before it thinks of anything, seconds. */
  readonly rests: readonly [number, number];
  /** Of the times that it does, how many are flying off round the light. */
  readonly restless: number;
  /** A finger this near and kept still this long, and it gets on to it, seconds. Never, for the small ones. */
  readonly getsOnS: number;
}

export const VISITORS: Readonly<Record<VisitorKind, Sort>> = {
  carpet: { acrossM: 0.036, flies: 0.95, walks: 0.03, rests: [5, 26], restless: 0.55, getsOnS: Infinity },
  dagger: { acrossM: 0.042, flies: 1.1, walks: 0.03, rests: [8, 34], restless: 0.45, getsOnS: Infinity },
  underwing: { acrossM: 0.058, flies: 1.5, walks: 0.05, rests: [6, 22], restless: 0.6, getsOnS: Infinity },
  pandora: { acrossM: 0.092, flies: 1.25, walks: 0.022, rests: [20, 70], restless: 0.3, getsOnS: 1.3 },
  polyphemus: { acrossM: 0.132, flies: 1.4, walks: 0.018, rests: [35, 110], restless: 0.2, getsOnS: 1.7 },
  lacewing: { acrossM: 0.04, flies: 0.5, walks: 0.02, rests: [10, 40], restless: 0.35, getsOnS: 0.9 },
  beetle: { acrossM: 0.036, flies: 1.9, walks: 0.016, rests: [4, 15], restless: 0, getsOnS: 3.4 },
};

/** Who comes, and about when: seconds of there being a light behind it. All of them are there by ten minutes. */
const TONIGHT: readonly (readonly [VisitorKind, number])[] = [
  ['carpet', 7],
  ['dagger', 22],
  ['carpet', 48],
  ['underwing', 82],
  ['pandora', 118],
  ['carpet', 160],
  ['lacewing', 200],
  ['dagger', 246],
  ['beetle', 300],
  ['underwing', 345],
  ['pandora', 410],
  ['polyphemus', 480],
];
/** On so many nights in ten, the largest of them. */
const OF_THE_LARGEST = 0.6;

export interface OnTheSheet {
  x: number;
  up: number;
}

interface Through extends OnTheSheet {
  z: number;
}

export type Doing = 'away' | 'flying' | 'sitting' | 'walking' | 'on the hand' | 'leaving';

export interface Visitor extends Through {
  readonly kind: VisitorKind;
  /** Its own, 0..1: no two of them do anything together. */
  readonly own: number;
  readonly comesS: number;
  doing: Doing;
  /** How much longer it is content to. */
  forS: number;
  /** Where it is going, the last of them first. A place on the cloth has no `z` to it. */
  way: Through[];
  /** Which way its head is on the cloth: nothing is up, and round to the right from there. */
  turned: number;
  /** 0 is wings shut, 1 is everything showing. */
  open: number;
  /** How long there has been a finger beside it. */
  feltS: number;
  /** How far it has walked, which is where its legs are, and how long it has been in the air. */
  walkedM: number;
  flownS: number;
  /** Whether it has been here before tonight. */
  known: boolean;
}

export type MothSheetEvent =
  | { readonly kind: 'hung' | 'lit' | 'dark'; readonly at: number }
  /** Something setting off for it, or having gone. */
  | { readonly kind: 'coming' | 'left'; readonly at: number; readonly who: VisitorKind }
  /** Landing on it, there, and whether that is the first time tonight. */
  | { readonly kind: 'landed'; readonly at: number; readonly who: VisitorKind; readonly on: OnTheSheet; readonly first: boolean }
  /** What one of them did about a finger, there. */
  | { readonly kind: 'touched'; readonly at: number; readonly who: VisitorKind; readonly on: OnTheSheet; readonly did: Did };
export type Did = 'flew' | 'hissed' | 'showed its eyes' | 'got on' | 'flew off' | 'was put back';

export interface MothSheetState {
  /** The front of it in the world, and which way that faces. */
  readonly x: number;
  readonly z: number;
  readonly rotation: number;
  /** Where a torch goes behind it. */
  readonly stand: StoodTorch;
  /** Whether somebody has hung it, and how far down it is: 0 is over the end of the line, folded. */
  up: boolean;
  hung: number;
  /** Whether there is a light behind it, and how long there has been, all told. */
  lit: boolean;
  litS: number;
  readonly visitors: readonly Visitor[];
  /** Whether somebody has their nose to it. */
  close: boolean;
  /** The end of a finger, on the cloth, and for how long there has been one. */
  finger: OnTheSheet | null;
  fingerS: number;
  elapsed: number;
  events: MothSheetEvent[];
}

export function createMothSheet(front: { readonly x: number; readonly z: number; readonly rotation: number }, rng: Rng): MothSheetState {
  const { x, z, rotation } = front;
  const { lamp, middle } = SHEET;
  const stands = outOfFrame(front, lamp.x, lamp.z);
  const lights = outOfFrame(front, middle.x, SHEET.z);
  const largest = rng.chance(OF_THE_LARGEST);
  return {
    x,
    z,
    rotation,
    stand: {
      ...stands,
      up: lamp.up,
      yaw: Math.atan2(lights.z - stands.z, lights.x - stands.x),
      pitch: Math.atan2(middle.up - lamp.up, Math.hypot(lights.x - stands.x, lights.z - stands.z)),
    },
    up: false,
    hung: 0,
    lit: false,
    litS: 0,
    visitors: TONIGHT.filter(([kind]) => kind !== 'polyphemus' || largest).map(([kind, about]) => ({
      kind,
      own: rng.next(),
      comesS: about * rng.range(0.78, 1.2),
      doing: 'away',
      forS: 0,
      way: [],
      x: 0,
      up: 0,
      z: 0,
      turned: 0,
      open: 0,
      feltS: 0,
      walkedM: 0,
      flownS: 0,
      known: false,
    })),
    close: false,
    finger: null,
    fingerS: 0,
    elapsed: 0,
    events: [],
  };
}

/** Pulls it along the line and lets it down. */
export function hangSheet(state: MothSheetState): boolean {
  if (state.up) return false;
  state.up = true;
  state.events.push({ kind: 'hung', at: state.elapsed });
  return true;
}

/** Whether it is all the way down, and so whether there is anything for a light to be behind. */
export const isHung = (state: MothSheetState): boolean => state.hung >= 1;

/** Nose to it, or not. */
export function leanIn(state: MothSheetState, close: boolean): void {
  if (!close) state.finger = null;
  state.close = close && isHung(state);
}

/** A finger to the cloth there, or away from it. False if there is no cloth there. */
export function putFingerTo(state: MothSheetState, at: Readonly<OnTheSheet> | null): boolean {
  if (!at || !state.close) {
    state.finger = null;
    return at === null;
  }
  const { halfM, topM, hemM } = SHEET;
  // Slid off the edge of it, it goes along the edge. Put down beside it, it is not on it.
  const off = Math.max(Math.abs(at.x) - halfM, at.up - topM, hemM - at.up);
  if (state.finger === null && off > 0.03) return false;
  const [x, up] = [clamp(at.x, -halfM + 0.02, halfM - 0.02), clamp(at.up, hemM + 0.02, topM - 0.04)];
  if (state.finger) Object.assign(state.finger, { x, up });
  else [state.finger, state.fingerS] = [{ x, up }, 0];
  return true;
}

/** What it is like out there for something the weight of a moth. */
export interface AroundTheSheet {
  /** Whether there is a light behind it. */
  readonly lit: boolean;
  /** 0 by day and 1 at night. */
  readonly dark: number;
  /** Whether it is fit to fly in. */
  readonly still: boolean;
}

/** Nothing comes to a light until it is darker than this. */
const DARK_ENOUGH = 0.55;
/** A finger this near one of them is beside it, over and above the half of it. */
const FELT_M = 0.022;
/** And it minds after this long, seconds. */
const MINDS_S = 0.12;
const HISSES_EVERY_S = 2.3;

const onTheCloth = ({ doing }: Visitor): boolean => doing === 'sitting' || doing === 'walking';
export const isAbout = ({ doing }: Visitor): boolean => doing !== 'away';

/** Somewhere to come down that nobody is on already: nearer the bright of it, more often than not. */
function room(state: MothSheetState, one: Visitor, rng: Rng, from?: OnTheSheet): Through {
  let best: Through = { x: 0, up: 1.1, z: 0 };
  let most = -Infinity;
  const own = VISITORS[one.kind].acrossM / 2;
  const reach = { x: SHEET.halfM - own - 0.05, top: SHEET.topM - own - 0.08, hem: SHEET.hemM + own + 0.08 };
  for (let attempt = 0; attempt < 10; attempt++) {
    const [angle, out] = [rng.range(0, Math.PI * 2), from ? rng.range(0.05, 0.17) : 0.56 * Math.sqrt(rng.next())];
    const about = from ?? SHEET.middle;
    const at = {
      x: clamp(about.x + Math.sin(angle) * out * (from ? 1 : 1.05), -reach.x, reach.x),
      up: clamp(about.up + Math.cos(angle) * out * (from ? 1 : 0.7), reach.hem, reach.top),
      z: 0,
    };
    let clear = Infinity;
    for (const other of state.visitors) {
      if (other === one || !isAbout(other)) continue;
      const there = other.way[0]?.z === 0 ? other.way[0] : other;
      clear = Math.min(clear, Math.hypot(there.x - at.x, there.up - at.up) - own - VISITORS[other.kind].acrossM / 2);
    }
    if (clear > most) [best, most] = [at, clear];
    if (clear > 0.03) break;
  }
  return best;
}

/** In front of it, over the top of it, round one side of it, and in the light behind it. */
const before = (rng: Rng): Through => ({ x: rng.range(-0.8, 0.8), up: rng.range(0.7, 1.7), z: rng.range(0.14, 0.62) });
const behind = (rng: Rng): Through => {
  // Which is somewhere on the way from the light to a place on the cloth, or nobody in front would know that it was there.
  const [x, up, near] = [rng.range(-0.66, 0.66), rng.range(0.7, 1.5), rng.range(0.24, 0.8)];
  const { lamp, z } = SHEET;
  return { x: lamp.x + (x - lamp.x) * near, up: lamp.up + (up - lamp.up) * near, z: (lamp.z - z) * (1 - near) };
};
const round = (rng: Rng): Through =>
  rng.chance(0.5) ? { x: rng.range(-0.6, 0.6), up: SHEET.topM + rng.range(0.16, 0.36), z: 0.001 } : { x: (rng.chance(0.5) ? 1 : -1) * (SHEET.halfM + rng.range(0.14, 0.3)), up: rng.range(0.8, 1.6), z: 0.001 };
const outThere = (rng: Rng): Through => ({ x: rng.range(-2.6, 2.6), up: rng.range(1.3, 2.7), z: rng.range(1.3, 2.4) * (rng.chance(0.35) ? 1 : -1) });

const touched = (state: MothSheetState, { kind: who, x, up }: Visitor, did: Did): void => void state.events.push({ kind: 'touched', at: state.elapsed, who, on: { x, up }, did });

/** Off into the dark from in front of it, and past the end of it to anywhere behind: nobody goes through a sheet. */
const intoTheDark = (rng: Rng): Through[] => {
  const to = outThere(rng);
  return to.z < 0 ? [before(rng), round(rng), to] : [before(rng), to];
};

/** Takes one of them off to somewhere, by way of wherever else. */
function setOff(one: Visitor, doing: 'flying' | 'leaving', by: readonly Through[]): void {
  one.doing = doing;
  one.way = [...by].reverse();
  one.flownS = 0;
  one.feltS = 0;
}

/** Off the cloth, or off a finger, and down again somewhere else. */
function hop(state: MothSheetState, one: Visitor, rng: Rng): void {
  const lands = room(state, one, rng);
  // Every so often right round the light, which is when there is a shadow of one as big as a dog.
  setOff(one, 'flying', rng.chance(0.35) ? [before(rng), round(rng), behind(rng), behind(rng), round(rng), before(rng), lands] : [before(rng), before(rng), lands]);
}

function comeIn(state: MothSheetState, one: Visitor, rng: Rng): void {
  const from = outThere(rng);
  Object.assign(one, from);
  const lands = room(state, one, rng);
  // It does not go round the light. It has seen it, and it goes to it.
  if (one.kind === 'beetle') setOff(one, 'flying', [...(from.z < 0 ? [round(rng)] : []), before(rng), { ...lands, up: Math.min(1.3, lands.up) }]);
  else setOff(one, 'flying', from.z < 0 ? [behind(rng), behind(rng), round(rng), before(rng), lands] : [before(rng), round(rng), behind(rng), round(rng), before(rng), lands]);
  state.events.push({ kind: 'coming', at: state.elapsed, who: one.kind });
}

/** How far open its wings are when it is only sitting there. */
const atRest: Readonly<Record<VisitorKind, number>> = { carpet: 0.92, dagger: 0.42, underwing: 0.3, pandora: 0.34, polyphemus: 0.46, lacewing: 0.12, beetle: 0 };

export function stepMothSheet(state: MothSheetState, around: AroundTheSheet, dt: number, rng: Rng): void {
  state.elapsed += dt;
  state.fingerS = state.finger ? state.fingerS + dt : 0;
  state.hung = clamp01(state.hung + (state.up ? dt / HANG_S : 0));
  const lit = around.lit && isHung(state);
  if (lit !== state.lit) {
    state.lit = lit;
    state.events.push({ kind: lit ? 'lit' : 'dark', at: state.elapsed });
    // They notice one after another, going and coming.
    for (const one of state.visitors) {
      if (lit && one.doing === 'away' && one.known) one.forS = 3 + one.own * 28;
      if (!lit && one.kind !== 'beetle') one.forS = Math.min(one.forS, 2 + one.own * 24);
    }
  }
  const worthIt = lit && around.dark > DARK_ENOUGH && around.still;
  if (worthIt) state.litS += dt;

  for (const one of state.visitors) {
    const { flies, walks, rests, restless, getsOnS, acrossM } = VISITORS[one.kind];
    one.forS -= dt;
    const { finger } = state;
    const beside = finger !== null && onTheCloth(one) && Math.hypot(finger.x - one.x, finger.up - one.up) < acrossM / 2 + FELT_M;
    const before_ = one.feltS;
    one.feltS = beside ? one.feltS + dt : one.doing === 'on the hand' ? one.feltS : 0;
    const minds = before_ < MINDS_S && one.feltS >= MINDS_S;

    switch (one.doing) {
      case 'away':
        if (worthIt && state.litS >= one.comesS && one.forS <= 0) comeIn(state, one, rng);
        break;

      case 'flying':
      case 'leaving': {
        one.flownS += dt;
        const to = one.way[one.way.length - 1]!;
        const [dx, dy, dz] = [to.x - one.x, to.up - one.up, to.z - one.z];
        const far = Math.hypot(dx, dy, dz);
        const goes = flies * dt;
        if (far > goes) {
          one.x += (dx / far) * goes;
          one.up += (dy / far) * goes;
          one.z += (dz / far) * goes;
          break;
        }
        Object.assign(one, { x: to.x, up: to.up, z: to.z });
        one.way.pop();
        if (one.way.length > 0) break;
        if (one.doing === 'leaving') {
          one.doing = 'away';
          one.forS = rng.range(5, 40);
          state.events.push({ kind: 'left', at: state.elapsed, who: one.kind });
          break;
        }
        one.doing = 'sitting';
        one.forS = rng.range(rests[0], rests[1]);
        one.turned = rng.range(-1.2, 1.2);
        state.events.push({ kind: 'landed', at: state.elapsed, who: one.kind, on: { x: one.x, up: one.up }, first: !one.known });
        one.known = true;
        break;
      }

      case 'sitting':
      case 'walking': {
        if (beside && one.feltS >= MINDS_S && getsOnS === Infinity) {
          touched(state, one, 'flew');
          hop(state, one, rng);
          break;
        }
        if (beside && one.kind === 'polyphemus' && minds) touched(state, one, 'showed its eyes');
        if (beside && one.kind === 'beetle' && (minds || Math.floor(before_ / HISSES_EVERY_S) !== Math.floor(one.feltS / HISSES_EVERY_S))) {
          touched(state, one, 'hissed');
        }
        if (beside && one.feltS >= getsOnS && !state.visitors.some((other) => other.doing === 'on the hand')) {
          one.doing = 'on the hand';
          one.feltS = 0;
          touched(state, one, 'got on');
          break;
        }
        // Nobody sets off anywhere with a finger there. They are thinking about it.
        if (beside) break;
        if (!state.lit && one.kind !== 'beetle' && one.forS <= 0) {
          setOff(one, 'leaving', intoTheDark(rng));
          break;
        }
        if (one.doing === 'walking') {
          const to = one.way[0]!;
          const [dx, dy] = [to.x - one.x, to.up - one.up];
          const far = Math.hypot(dx, dy);
          const turn = angleDelta(one.turned, Math.atan2(dx, dy));
          one.turned += clamp(turn, -2.2 * dt, 2.2 * dt);
          if (far < 0.004) {
            one.doing = 'sitting';
            one.way = [];
            one.forS = rng.range(rests[0], rests[1]);
          } else if (Math.abs(turn) < 0.5) {
            const goes = Math.min(far, walks * dt);
            one.x += (dx / far) * goes;
            one.up += (dy / far) * goes;
            one.walkedM += goes;
          }
          break;
        }
        if (one.forS > 0) break;
        if (rng.next() < restless && worthIt) hop(state, one, rng);
        else {
          one.doing = 'walking';
          one.way = [room(state, one, rng, one)];
        }
        break;
      }

      case 'on the hand': {
        if (finger) {
          one.x += (finger.x - one.x) * Math.min(1, dt * 14);
          one.up += (finger.up - one.up) * Math.min(1, dt * 14);
          one.turned += angleDelta(one.turned, 0) * Math.min(1, dt * 3);
          one.feltS += dt;
          break;
        }
        one.feltS = 0;
        const stays = one.kind === 'beetle';
        touched(state, one, stays ? 'was put back' : 'flew off');
        if (stays) {
          one.doing = 'sitting';
          one.forS = rng.range(rests[0], rests[1]);
        } else if (worthIt) hop(state, one, rng);
        else setOff(one, 'leaving', intoTheDark(rng));
        break;
      }
    }

    // Everything showing, for as long as it is bothered: that is what the eyes are for.
    const shows = one.kind === 'polyphemus' && (one.doing === 'on the hand' || (beside && one.feltS >= MINDS_S));
    const pumps = one.doing === 'on the hand' && one.kind !== 'beetle' ? 0.5 + 0.4 * Math.sin(one.feltS * 1.7) : 0;
    const wanted = one.doing === 'flying' || one.doing === 'leaving' || shows ? 1 : Math.max(atRest[one.kind], pumps);
    one.open += (wanted - one.open) * Math.min(1, dt * (shows ? 11 : 4));
  }
}

export function drainMothSheetEvents(state: MothSheetState): MothSheetEvent[] {
  if (state.events.length === 0) return [];
  const { events } = state;
  state.events = [];
  return events;
}
