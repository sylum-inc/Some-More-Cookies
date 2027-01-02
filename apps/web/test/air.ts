/**
 * What is on the air.
 *
 * Every station in the campsites' files with everything that it plays, drawn up
 * as it is when its turn comes, and written out for whoever plays it. So what is
 * asked of one of them is asked of all of them, and of the next that somebody
 * thinks of.
 */

import { ENVIRONMENTS } from '@somemore/content';
import { programmeSegment, type ProgrammeSegment, type RadioBlock, type RadioStationSpec } from '@somemore/sim';
import { hashSeed } from '../src/audio/rng.js';
import { particularsOf, type Score } from '../src/audio/score.js';
import { SCORES } from '../src/audio/stations.js';

export interface Airing {
  /** Which it is, for somebody who is told that there is something wrong with it. */
  readonly name: string;
  readonly station: RadioStationSpec;
  readonly block: RadioBlock;
  readonly segment: ProgrammeSegment;
}

export const STATIONS: readonly RadioStationSpec[] = ENVIRONMENTS.flatMap(({ radio }) => radio.stations);

/** Each of their blocks, the first so many times that it comes round of an evening. */
export const airings = (rounds = 1, night = 77): readonly Airing[] =>
  STATIONS.flatMap((station, n) => {
    const plays = station.plays ?? [];
    return Array.from({ length: plays.length * rounds }, (_, index): Airing => ({
      name: `${station.id}, block ${index % plays.length}, time ${Math.floor(index / plays.length) + 1}`,
      station,
      block: plays[index % plays.length]!,
      segment: programmeSegment(station, 1000 + n, index, [], night),
    }));
  });

/** What there is of it for the players, as the game has it. */
export const writtenFor = ({ station, segment }: Airing): Score =>
  SCORES[segment.sounds!](segment.seed >>> 0, segment.durationSeconds, { ...particularsOf(segment), station: hashSeed(`station:${station.id}`) });
