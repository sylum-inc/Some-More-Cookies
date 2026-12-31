/**
 * Standing at the sheet at Pine Hollow: what there is to do to it next, where a
 * body and a head go to look closely at it, what on it is behind a place on the
 * glass, and what is said about whoever turns up.
 */

import {
  SHEET,
  VISITORS,
  clamp,
  clamp01,
  flyingWeather,
  intoFrame,
  isAbout,
  isHung,
  outOfFrame,
  vec3,
  type Did,
  type MothSheetEvent,
  type MothSheetState,
  type OnTheSheet,
  type PlayerState,
  type RitualState,
  type Vec3,
  type VisitorKind,
} from '@somemore/sim';

/** What the line is called among the things there are to reach for, at the one campsite that has one. */
export const sheetId = (ritual: Pick<RitualState, 'mothSheet' | 'options'>): string | null => (ritual.mothSheet ? ritual.options.world.mothSheet!.at : null);

/** Whether that is what they have their nose to. `inspecting` is whatever they have bent down over. */
export const isAtSheet = (ritual: Pick<RitualState, 'mothSheet' | 'options'>, inspecting: string | null): boolean => inspecting !== null && inspecting === sheetId(ritual);

/** What there is to do to it, one thing after another. */
export type Next = 'hang it' | 'stand the torch' | 'look closer' | 'step back';

export function nextAtSheet({ mothSheet, torch }: Pick<RitualState, 'mothSheet' | 'torch'>, isClose: boolean): Next {
  if (isClose) return 'step back';
  if (!mothSheet!.up) return 'hang it';
  return torch.held ? 'stand the torch' : 'look closer';
}

/** Where it is folded over the end of the line, before anybody has hung it: along from the middle, and up from the ground. */
export const FOLDED_AT: OnTheSheet = { x: -0.7, up: 1.5 };

/** Where they are, in its own frame. */
const inFront = (sheet: MothSheetState, { position }: Pick<PlayerState, 'position'>): { x: number; z: number } => intoFrame(sheet.rotation, position.x - sheet.x, position.z - sheet.z);

/** From there to the torch is as far as an arm goes round the end of it. */
export const BY_THE_SHEET_M = 2.4;
export function canReachSheet(sheet: MothSheetState, player: PlayerState): boolean {
  const { x, z } = inFront(sheet, player);
  return Math.hypot(Math.max(0, Math.abs(x) - SHEET.halfM), z - SHEET.z) < BY_THE_SHEET_M;
}

/** This near to the cloth, and no further along it than there is any of it to look at. */
const [STANDS_OFF_M, ALONG_M] = [0.62, 0.56];
/** And back from there, near enough to the middle of it that there is some of the night at both ends. */
const [BACK_M, OFF_THE_MIDDLE_M] = [1.5, 0.2];
/** The eyes go nearer than the feet do. How far off it they are, and how high; and how far along it and up it they go after whatever is being looked at. */
const EYES = { offM: 0.46, up: 1.16, followM: 0.62, risesM: 0.5 };

/** Where they stand to look closely at that much of it, and a step back from there, which is all of it at once. From behind it there is a stump there, with a light on it. */
export const upToSheet = (sheet: MothSheetState, x: number): { x: number; z: number } => outOfFrame(sheet, clamp(x, -ALONG_M, ALONG_M), SHEET.z + STANDS_OFF_M);
export function backFromSheet(sheet: MothSheetState, player: PlayerState): { x: number; z: number } | null {
  const { x, z } = inFront(sheet, player);
  return z < SHEET.z ? null : outOfFrame(sheet, clamp(x, -OFF_THE_MIDDLE_M, OFF_THE_MIDDLE_M), SHEET.z + BACK_M);
}

/** This near to each other, there is room in the picture for both. */
const TOGETHER_M = 0.19;
/**
 * Whoever there is the most of to look at, with whoever is beside them.
 *
 * One of them and not the middle of a few, which is a bare piece of cloth. And
 * nobody goes to the far end of it past somebody who is here.
 */
export function worthSeeing(sheet: MothSheetState, player: PlayerState): OnTheSheet {
  const { x } = inFront(sheet, player);
  const here = sheet.visitors.filter(({ doing }) => doing === 'sitting' || doing === 'walking');
  let [best, most]: [OnTheSheet, number] = [{ x: clamp(x, -ALONG_M, ALONG_M), up: SHEET.middle.up }, 0];
  for (const one of here) {
    const beside = here.filter((other) => other !== one && Math.hypot(other.x - one.x, other.up - one.up) < TOGETHER_M);
    const score = 2 * VISITORS[one.kind].acrossM + beside.reduce((sum, { kind }) => sum + VISITORS[kind].acrossM, 0) - 0.05 * Math.abs(one.x - x);
    if (score > most) [best, most] = [{ x: one.x, up: one.up }, score];
  }
  return best;
}

/** And where their head is then: along to whichever end of it they turn to. */
export function headAtSheet(sheet: MothSheetState, player: PlayerState, groundY: number): Vec3 {
  const { x } = inFront(sheet, player);
  const facing = intoFrame(sheet.rotation, Math.cos(player.facing), Math.sin(player.facing));
  const { offM, up, followM, risesM } = EYES;
  const at = outOfFrame(sheet, clamp(x + facing.x * followM, -SHEET.halfM, SHEET.halfM), SHEET.z + offM);
  return vec3(at.x, groundY + up + risesM * clamp(player.pitch, -0.6, 0.6), at.z);
}

/** How much of the way there they are, 0 to 1. */
export const upAtSheet = (sheet: MothSheetState, player: PlayerState): number => {
  const { x, z } = inFront(sheet, player);
  return z < SHEET.z ? 0 : clamp01((1.35 - Math.hypot(Math.max(0, Math.abs(x) - ALONG_M), z - SHEET.z)) / 0.5);
};

/** Gone off somewhere else, or round behind it, or on the way there. */
export function hasLeftSheet(sheet: MothSheetState, { position, moveTarget }: PlayerState): boolean {
  const { x, z } = inFront(sheet, { position: moveTarget ?? position });
  return z < SHEET.z || z - SHEET.z > 1.9 || Math.abs(x) > SHEET.halfM + 0.7;
}

/** Somewhere on it, to look at. */
export function onSheet(sheet: MothSheetState, { x, up }: Readonly<OnTheSheet>, groundY: number): [number, number, number] {
  const at = outOfFrame(sheet, x, SHEET.z);
  return [at.x, groundY + up, at.z];
}

/** Where on the cloth somebody is looking along this line, or null for past the edge of it. For a key, which nobody aims, the nearest of it to that. */
export function seenOnSheet(sheet: MothSheetState, groundY: number, from: Vec3, along: Vec3, aimed = true): OnTheSheet | null {
  const eye = intoFrame(sheet.rotation, from.x - sheet.x, from.z - sheet.z);
  const way = intoFrame(sheet.rotation, along.x, along.z);
  const far = way.z < -0.05 ? (SHEET.z - eye.z) / way.z : aimed ? -1 : 0.5;
  if (far < 0) return null;
  const { halfM, topM, hemM } = SHEET;
  const [x, up] = [eye.x + way.x * far, from.y - groundY + along.y * far];
  return aimed ? { x, up } : { x: clamp(x, -halfM, halfM), up: clamp(up, hemM, topM) };
}

const ARRIVES: Readonly<Record<VisitorKind, { readonly first: string; readonly again?: string }>> = {
  carpet: { first: 'something small and brown has landed on it' },
  dagger: { first: 'and a grey one, with a dagger on each wing' },
  underwing: { first: 'one the colour of bark, until it opens, and then it is red' },
  pandora: { first: 'one as big as your palm, and as furry as a cat' },
  lacewing: { first: 'a lacewing, all green, with gold eyes' },
  beetle: { first: 'a beetle in a striped coat hits the sheet like a thrown acorn, and holds on' },
  polyphemus: { first: 'and one as wide as your hand, with an eye on every wing' },
};

const TOUCHED: Readonly<Record<Did, Partial<Record<VisitorKind | 'any', readonly [first: string, again?: string]>>>> = {
  flew: { any: ['it is off, and down again somewhere else', 'off it goes'], underwing: ['a flash of red, and it has gone', 'off it goes'] },
  hissed: { any: ['it hisses at you', 'it hisses'] },
  'showed its eyes': { any: ['it opens, and looks at you with all of them', 'it opens its eyes at you'] },
  'got on': {
    any: ['it walks up on to your finger, and stands there shivering', 'it walks up on to your finger'],
    lacewing: ['it steps on to your finger. It weighs nothing at all', 'it steps on to your finger'],
    beetle: ['it lets go of the sheet, and takes hold of you', 'it takes hold of you again'],
  },
  'flew off': { any: ['and it goes back to the light', 'and it is off'] },
  'was put back': { any: ['it will not get off. You have to put it back on the sheet', 'you put it back on the sheet'] },
};
/** Nobody is told the same thing about a finger twice in this long, seconds. */
const SAY_AGAIN_S = 6;

/** A finger that has been let go of is there this long, and this long again under whoever has got on to it, seconds. */
const [TOUCHES_FOR_S, STANDS_FOR_S] = [0.6, 1.3];
/** Whether whoever a finger is beside has done what they are going to about it. Nobody waits for the beetle, which has said so already. */
export function hasAnswered({ finger, fingerS, visitors }: MothSheetState): boolean {
  if (!finger) return true;
  const minds = visitors.find(({ doing, feltS }) => doing === 'on the hand' || feltS > 0);
  if (minds?.doing === 'on the hand') return minds.feltS > STANDS_FOR_S;
  return fingerS > TOUCHES_FOR_S && !(minds && minds.kind !== 'beetle');
}

type AtTheSheet = Pick<RitualState, 'mothSheet' | 'torch' | 'stargazing' | 'weather'>;
/** Any lighter than this, and a torch behind a sheet is a torch behind a sheet. */
const TOO_LIGHT = 0.45;
export const isTooLight = ({ stargazing }: Pick<RitualState, 'stargazing'>): boolean => stargazing.sky.sun.daylight >= TOO_LIGHT;

/** What is said about something that has happened at it, if anything is. `said` is when each thing last was. */
export function saidOfSheet(event: MothSheetEvent, ritual: AtTheSheet, said: Map<string, number>): string | null {
  switch (event.kind) {
    case 'hung':
      return 'it runs out along the line, smelling of cedar';
    case 'lit':
      return isTooLight(ritual) ? 'there is hardly any of it to see, with the sun up' : 'the whole of it lights up, and every crease in it';
    case 'dark': {
      const beetle = ritual.mothSheet!.visitors.find(({ kind }) => kind === 'beetle');
      return beetle && beetle.doing !== 'away' ? 'they go when the light does. The beetle stays where it is' : null;
    }
    case 'landed':
      return event.first ? once(`landed:${event.who}`, event.at, said, Infinity, [ARRIVES[event.who].first]) : null;
    case 'touched': {
      const words = TOUCHED[event.did][event.who] ?? TOUCHED[event.did].any;
      return words ? once(`${event.did}:${event.who}`, event.at, said, SAY_AGAIN_S, words) : null;
    }
    default:
      return null;
  }
}

function once(what: string, at: number, said: Map<string, number>, gapS: number, [first, again = first]: readonly [first: string, again?: string]): string | null {
  const last = said.get(what);
  if (last !== undefined && at - last < gapS) return null;
  said.set(what, at);
  return last === undefined ? first : again;
}

/** What it is waiting for, to somebody standing at it. Null for nothing: there is somebody on it. */
export function hintAtSheet(ritual: AtTheSheet): string | null {
  const { mothSheet, torch } = ritual;
  if (!isHung(mothSheet!) || mothSheet!.visitors.some(isAbout)) return null;
  // With the torch in their hand, the button says it.
  if (!torch.stood) return torch.held ? null : 'It wants a light behind it.';
  if (isTooLight(ritual)) return 'Nothing comes to a light until it is dark.';
  return flyingWeather(ritual.weather) ? 'Give it a few minutes. They come to the light.' : 'Nothing that small is out in this.';
}
