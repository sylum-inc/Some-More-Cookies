/**
 * What is printed on the glass of the camp radio.
 *
 * Numbers, the lines under them, and a mark where somebody would have put one
 * for a station that comes in well. No names: the page this was had the first
 * word of each, which was AUTOMATED and THE as often as it was anybody, and a
 * line under it that said how a dial is turned.
 *
 * It is gone by twice, by the set on the log and by the face of it that comes up
 * when there is a hand on it, so that they are the same set.
 */

import { isAlwaysThere, placeOnDial, type BandPlan, type RadioBand, type RadioProfileSpec, type RadioState } from '@somemore/sim';
import { measureText } from './bitmapFont.js';

/** In dots from the left end of the glass, like all of this. */
export interface DialNumber {
  readonly text: string;
  readonly x: number;
  readonly wide: number;
}

export interface DialLine {
  readonly x: number;
  /** One that has a number to it. */
  readonly long: boolean;
}

export interface DialMarks {
  readonly numbers: readonly DialNumber[];
  readonly lines: readonly DialLine[];
  /** Where one stretch of the scale stops and the next one begins. */
  readonly seams: readonly number[];
  readonly stations: readonly number[];
}

/**
 * How far apart numbers and lines may be, closest first, in what a band is
 * counted in.
 *
 * Every four on FM, 88 92 96 and so on, because that is what it says on
 * everybody's.
 */
const NUMBERS: Record<RadioBand, readonly number[]> = { fm: [1, 2, 4, 8], am: [10, 20, 50, 100, 200, 300, 500], shortwave: [100, 200, 500] };
const LINES: Record<RadioBand, readonly number[]> = { fm: [0.2, 0.5, 1, 2, 4], am: [2, 5, 10, 20, 50, 100], shortwave: [5, 10, 20, 50, 100] };
/** Dots between two numbers, and between two lines, or it is not two of them any more. */
const BETWEEN = { numbers: 5, lines: 4 } as const;
/** How well one has to come in for anybody to have marked where it is. */
export const IS_MARKED = 0.45;

/** Shortwave is counted in kilohertz and printed in megahertz, as it always was. */
const printed = (band: RadioBand, dial: number): string => (band === 'shortwave' ? (dial / 1000).toFixed(1) : String(Math.round(dial)));

/** The round ones there are from here to there. */
function roundOnes(from: number, to: number, step: number): number[] {
  const found: number[] = [];
  for (let n = Math.ceil(from / step - 1e-6); n * step <= to + 1e-6; n++) found.push(n * step);
  return found;
}

export function marksOn(plan: BandPlan, dots: number, stations: RadioProfileSpec['stations'] = []): DialMarks {
  const { band, parts } = plan;
  const at = (dial: number): number => placeOnDial(plan, dial) * dots;
  const numbers: DialNumber[] = [];
  const lines: DialLine[] = [];
  for (const { from, to, left, right } of parts) {
    const [start, end] = [left * dots, right * dots];
    const set = (dials: readonly number[]): DialNumber[] =>
      dials.map((dial) => {
        const text = printed(band, dial);
        const { width } = measureText(text, { proportional: true });
        // Over its line, or as near to it as the end of the glass lets it be.
        return { text, wide: width, x: Math.round(Math.min(end - width - 1, Math.max(start + (start > 0 ? 2 : 1), at(dial) - width / 2))) };
      });
    const fits = (row: readonly DialNumber[]): boolean => row.every(({ x, wide }, i) => x >= Math.floor(start) && x + wide <= end && (i === 0 || x - (row[i - 1]!.x + row[i - 1]!.wide) >= BETWEEN.numbers));
    let dials: number[] = [];
    for (const step of NUMBERS[band]) {
      const these = roundOnes(from, to, step);
      if (these.length === 0) break;
      // All of them, or all but the one that is right up against the end.
      dials = [these, these.slice(0, -1)].find((some) => some.length > 0 && fits(set(some))) ?? [];
      if (dials.length > 0) break;
    }
    if (dials.length === 0) {
      // There is only room for one. The one nearest the middle of it.
      const middle = (from + to) / 2;
      const [one] = roundOnes(from, to, NUMBERS[band][0]!).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
      if (one !== undefined && fits(set([one]))) dials = [one];
    }
    numbers.push(...set(dials));
    const fine = LINES[band].find((step) => (step / (to - from)) * (end - start) >= BETWEEN.lines) ?? to - from;
    const isLong = (dial: number): boolean => dials.some((each) => Math.abs(each - dial) < fine * 0.1);
    lines.push(...roundOnes(from, to, fine).map((dial) => ({ x: Math.min(dots - 1, Math.floor(at(dial))), long: isLong(dial) })));
  }
  return {
    numbers,
    lines,
    seams: parts.slice(1).map(({ left }) => Math.round(left * dots)),
    // And not one that is only there sometimes, or somewhere else: that would be a mark with nobody at it.
    stations: stations.filter((station) => station.band === band && station.reception >= IS_MARKED && isAlwaysThere(station)).map(({ dial }) => Math.floor(at(dial))),
  };
}

/* What there is to be seen on the front of it -------------------------------- */

export interface SetNow {
  readonly on: boolean;
  readonly band: RadioBand;
  /** Where the needle is, and whoever is out there, by the scale of that band. */
  readonly plan: BandPlan;
  readonly stations: RadioProfileSpec['stations'];
  readonly dial: number;
  /** 0..1 how clearly there is somebody there. */
  readonly clarity: number;
  readonly volume: number;
}

export const nowOf = (radio: RadioState): SetNow => ({
  on: radio.on,
  band: radio.band,
  plan: radio.bands[radio.band],
  stations: radio.profile.stations,
  dial: radio.dial + radio.drift,
  clarity: radio.on ? radio.reception.clarity : 0,
  volume: radio.volume,
});

/** How often the big knob goes round from one end of a band to the other, and where the small one begins and ends, in half turns from straight up. */
export const TURNS = 3.2;
export const LOUDEST = 0.75;
