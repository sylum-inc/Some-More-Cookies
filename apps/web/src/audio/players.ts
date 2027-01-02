/**
 * Everybody who plays on the radio.
 *
 * Of each of them there is one note, or two or three, worked out sample by sample
 * the first time anybody has that station on, and then it is played higher and
 * lower. That is what a sampler does, without anything having been recorded
 * (ADR-0002): what a piano string does is written down in `instruments.ts`, and so
 * is what the needle does in a groove that goes round seventy-eight times a minute.
 *
 * A note is two nodes this way and not twenty, and a trio can play all night.
 */

import type { NoiseBank } from './buffers.js';
import {
  GROOVE_S, aBass, aBeat, aBuzz, aChair, aChirp, aClick, aCongregation, aCreek, aCymbal, aDrowned, aFiddle, aFlute, aGroove, aGuitar, aHat, aHum, aKick, aLine, aPiano, aPipeOrgan, aRoom,
  aSaxophone, aSlowTick, aSnare, aSteel, aString, aSwish, aTap, aTape, aTick, aTine, aTone, aTuba, aTwang, aWhistler, aWoodenBar, anElectricPiano, anOrgan, clarinet, mute, reeds, someStrings,
  theSingers, trombones, trumpets, type Makes,
} from './instruments.js';
import { normalizeInPlace } from './noise.js';

/** One note of somebody's: what it is, how much of it there is, and how it goes. */
interface Taken {
  readonly hz: number;
  readonly seconds: number;
  readonly make: Makes;
}

export interface Player {
  readonly notes: readonly Taken[];
  /** It goes on for as long as it is held, and the piece of it that there is goes round. */
  readonly holds?: true;
  /** How long it takes to come in and, let go of, to go, seconds. */
  readonly swells: number;
  readonly dies: number;
  /** How much of it there is next to the others, 0..1. */
  readonly loud: number;
}

/** All that a small loudspeaker would make of it anyway. */
const RATE = 16000;

const piano = (hz: number, seconds: number): Taken => ({ hz, seconds, make: aPiano(seconds) });
/** So many notes of it, each so many seconds long. */
const at = (make: Makes, seconds: number, ...notes: readonly number[]): readonly Taken[] => notes.map((hz) => ({ hz, seconds, make }));
/** What has no height of its own. */
const one = (make: Makes, seconds: number): readonly Taken[] => at(make, seconds, 1);

export const PLAYERS = {
  piano: { notes: [piano(98, 4), piano(185, 3.6), piano(392, 3), piano(784, 2.4), piano(1568, 1.5)], swells: 0.001, dies: 0.11, loud: 0.5 },
  bass: { notes: [{ hz: 62, seconds: 1.9, make: aBass }], swells: 0.001, dies: 0.07, loud: 0.62 },
  guitar: { notes: at(aString, 0.9, 233, 466), swells: 0.001, dies: 0.03, loud: 0.3 },
  tine: { notes: [{ hz: 1175, seconds: 2.6, make: aTine }], swells: 0.001, dies: 0.3, loud: 0.6 },
  reeds: { notes: [{ hz: 262, seconds: 1, make: reeds }, { hz: 440, seconds: 1, make: reeds }], holds: true, swells: 0.045, dies: 0.05, loud: 0.3 },
  clarinet: { notes: [{ hz: 440, seconds: 1, make: clarinet }, { hz: 784, seconds: 1, make: clarinet }], holds: true, swells: 0.035, dies: 0.045, loud: 0.4 },
  brass: { notes: [{ hz: 330, seconds: 1, make: mute }, { hz: 523, seconds: 1, make: mute }], holds: true, swells: 0.022, dies: 0.04, loud: 0.26 },
  swish: { notes: [{ hz: 1, seconds: 0.44, make: aSwish }], swells: 0.001, dies: 0.05, loud: 0.12 },
  tap: { notes: [{ hz: 1, seconds: 0.2, make: aTap }], swells: 0.001, dies: 0.05, loud: 0.2 },
  hat: { notes: [{ hz: 1, seconds: 0.1, make: aHat }], swells: 0.001, dies: 0.05, loud: 0.13 },
  cymbal: { notes: [{ hz: 1, seconds: 1.4, make: aCymbal }], swells: 0.001, dies: 0.12, loud: 0.2 },
  groove: { notes: [{ hz: 1, seconds: GROOVE_S, make: aGroove }], holds: true, swells: 0.05, dies: 0.1, loud: 0.3 },
  hum: { notes: [{ hz: 1, seconds: 4, make: aHum }], holds: true, swells: 0.2, dies: 0.2, loud: 0.3 },
  room: { notes: [{ hz: 1, seconds: 4, make: aRoom }], holds: true, swells: 0.2, dies: 0.2, loud: 0.3 },
  creek: { notes: [{ hz: 1, seconds: 4, make: aCreek }], holds: true, swells: 0.3, dies: 0.2, loud: 0.3 },
  chair: { notes: [{ hz: 1, seconds: 0.95, make: aChair }], swells: 0.001, dies: 0.05, loud: 0.5 },

  'electric-piano': { notes: at(anElectricPiano, 3, 165, 330, 622), swells: 0.001, dies: 0.12, loud: 0.42 },
  picked: { notes: at(aGuitar, 2.4, 110, 208, 392), swells: 0.001, dies: 0.09, loud: 0.44 },
  twang: { notes: at(aTwang, 2.8, 98, 185, 349), swells: 0.001, dies: 0.12, loud: 0.5 },
  drowned: { notes: at(aDrowned, 4.2, 131, 262, 523), swells: 0.001, dies: 0.6, loud: 0.46 },
  xylophone: { notes: at(aWoodenBar, 0.6, 1047), swells: 0.001, dies: 0.1, loud: 0.6 },
  organ: { notes: at(anOrgan, 1, 220, 440), holds: true, swells: 0.02, dies: 0.05, loud: 0.3 },
  'pipe-organ': { notes: at(aPipeOrgan, 1, 131, 262, 523), holds: true, swells: 0.09, dies: 0.16, loud: 0.24 },
  congregation: { notes: at(aCongregation, 1, 110, 165, 247, 370), holds: true, swells: 0.13, dies: 0.3, loud: 0.34 },
  singers: { notes: at(theSingers, 1, 262, 440), holds: true, swells: 0.03, dies: 0.12, loud: 0.34 },
  strings: { notes: at(someStrings, 1, 196, 392, 740), holds: true, swells: 0.09, dies: 0.12, loud: 0.3 },
  fiddle: { notes: at(aFiddle, 1, 392, 698), holds: true, swells: 0.03, dies: 0.04, loud: 0.34 },
  saxophone: { notes: at(aSaxophone, 1, 196, 330, 587), holds: true, swells: 0.035, dies: 0.06, loud: 0.36 },
  flute: { notes: at(aFlute, 1, 587, 988), holds: true, swells: 0.05, dies: 0.06, loud: 0.26 },
  steel: { notes: at(aSteel, 1, 330, 622), holds: true, swells: 0.08, dies: 0.14, loud: 0.34 },
  trumpets: { notes: at(trumpets, 1, 330, 523, 784), holds: true, swells: 0.014, dies: 0.04, loud: 0.42 },
  trombones: { notes: at(trombones, 1, 147, 220, 330), holds: true, swells: 0.018, dies: 0.04, loud: 0.32 },
  tuba: { notes: at(aTuba, 1, 65, 98), holds: true, swells: 0.016, dies: 0.05, loud: 0.55 },
  kick: { notes: one(aKick, 0.3), swells: 0.001, dies: 0.05, loud: 0.55 },
  snare: { notes: one(aSnare, 0.34), swells: 0.001, dies: 0.05, loud: 0.3 },

  tone: { notes: at(aTone, 1, 1000), holds: true, swells: 0.006, dies: 0.008, loud: 0.3 },
  buzz: { notes: one(aBuzz, 1), holds: true, swells: 0.008, dies: 0.02, loud: 0.5 },
  tick: { notes: one(aTick, 0.012), swells: 0.001, dies: 0.004, loud: 0.85 },
  'slow-tick': { notes: one(aSlowTick, 0.09), swells: 0.001, dies: 0.01, loud: 0.5 },
  beat: { notes: one(aBeat, 0.34), swells: 0.001, dies: 0.05, loud: 1.25 },
  whistler: { notes: one(aWhistler, 2.6), swells: 0.001, dies: 0.1, loud: 0.4 },
  chirp: { notes: one(aChirp, 0.16), swells: 0.001, dies: 0.02, loud: 0.3 },
  tape: { notes: one(aTape, 4), holds: true, swells: 0.1, dies: 0.1, loud: 0.1 },
  line: { notes: one(aLine, 2), holds: true, swells: 0.004, dies: 0.008, loud: 0.3 },
  click: { notes: one(aClick, 0.03), swells: 0.001, dies: 0.01, loud: 0.4 },
} as const satisfies Record<string, Player>;

export type PlayerId = keyof typeof PLAYERS;

/** Which of their notes that one is nearest to. */
export function nearestNote(by: PlayerId, hz: number): number {
  const notes: readonly Taken[] = PLAYERS[by].notes;
  let best = 0;
  notes.forEach((note, i) => {
    if (Math.abs(Math.log(hz / note.hz)) < Math.abs(Math.log(hz / notes[best]!.hz))) best = i;
  });
  return best;
}

const called = (by: PlayerId, which: number): string => `plays:${by}:${which}`;
export const isMade = (bank: NoiseBank, by: PlayerId, which: number): boolean => bank.isMade(called(by, which));

/** That note of theirs, made the first time it is asked for. */
export function noteOf(bank: NoiseBank, by: PlayerId, which: number): AudioBuffer {
  const { hz, seconds, make }: Taken = PLAYERS[by].notes[which]!;
  return bank.made(called(by, which), seconds, (out, rng, rate) => {
    make(out, rate, rng, hz);
    normalizeInPlace(out, 1);
  }, RATE);
}
