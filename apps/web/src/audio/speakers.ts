/**
 * Who it is on the radio, each with a voice of their own.
 *
 * The names are in `RADIO_VOICES` (`@somemore/sim`), because a campsite's file
 * says which of them is saying what. What makes one of them sound like nobody
 * else is how high their voice is and how far it goes up and down, how far it is
 * from there to their lips, how much of it is breath, and how long they take
 * over it.
 */

import type { RadioVoice } from '@somemore/sim';
import type { Speaker } from './saying.js';

const somebody: Speaker = { hz: 112, lifts: 4.2, falls: 3.6, long: 1, slow: 1, breath: 0.12, dark: 0.12, shakes: 12 };

export const SPEAKERS: Readonly<Record<RadioVoice, Speaker>> = {
  /* who reads what there is to read */
  announcer: { ...somebody, hz: 104, lifts: 3.8, long: 1.03, slow: 1.1, dark: 0.16 },
  level: { ...somebody, hz: 108, lifts: 2.4, falls: 2.6, long: 1.02, slow: 1.12, dark: 0.1, shakes: 7, isBritish: true },
  machine: { ...somebody, hz: 98, lifts: 1.6, falls: 1.2, slow: 1.08, breath: 0, dark: 0, shakes: 0 },
  clerk: { ...somebody, hz: 196, lifts: 3.4, falls: 3, long: 0.86, slow: 1, breath: 0.2 },
  clipped: { ...somebody, hz: 122, lifts: 2.6, falls: 2.4, slow: 0.84, breath: 0.08, dark: 0.05 },
  reader: { ...somebody, hz: 188, lifts: 1.8, falls: 1.6, long: 0.87, slow: 1.16, breath: 0.16, shakes: 6 },

  /* who is there for company */
  host: { ...somebody, hz: 100, lifts: 5, falls: 4.2, long: 1.05, slow: 1.12, breath: 0.22, dark: 0.22 },
  low: { ...somebody, hz: 82, lifts: 3, falls: 3.4, long: 1.08, slow: 1.24, breath: 0.34, dark: 0.3 },
  dj: { ...somebody, hz: 178, lifts: 4.6, falls: 3.6, long: 0.9, slow: 1.1, breath: 0.24, dark: 0.16 },
  volunteer: { ...somebody, hz: 205, lifts: 4.4, falls: 3, long: 0.87, slow: 1.08, breath: 0.4, dark: 0.2 },
  drowsy: { ...somebody, hz: 172, lifts: 2.6, falls: 4.4, long: 0.9, slow: 1.34, breath: 0.46, dark: 0.3 },
  pleased: { ...somebody, hz: 118, lifts: 6, falls: 4.4, slow: 1.1 },
  seller: { ...somebody, hz: 134, lifts: 6.4, falls: 4, long: 0.98, slow: 0.92, breath: 0.06, dark: 0 },
  recorded: { ...somebody, hz: 96, lifts: 5, falls: 5, long: 1.08, slow: 1.12, breath: 0.1, dark: 0.34 },

  /* who is out there */
  'old-hand': { ...somebody, hz: 94, lifts: 3.4, falls: 4, long: 1.04, slow: 1.22, breath: 0.3, dark: 0.24, shakes: 30 },
  ranger: { ...somebody, hz: 192, lifts: 3, falls: 2.6, long: 0.88, slow: 0.98, through: 'set' },
  skipper: { ...somebody, hz: 110, lifts: 3.6, falls: 3, slow: 1.04, through: 'set' },
  north: { ...somebody, hz: 102, lifts: 4, falls: 3, slow: 1.1, through: 'set', isBritish: true },
  south: { ...somebody, hz: 186, lifts: 4, falls: 3, long: 0.88, slow: 1.06, through: 'set', isBritish: true },
  day: { ...somebody, hz: 184, lifts: 3.6, falls: 3, long: 0.88, slow: 1.1, breath: 0.24 },
  night: { ...somebody, hz: 98, lifts: 2.8, falls: 3.6, long: 1.02, slow: 1.2, breath: 0.26, dark: 0.16 },
  caller: { ...somebody, hz: 176, lifts: 5, falls: 3.4, long: 0.9, slow: 1.08, breath: 0.2, through: 'telephone' },
  'another-caller': { ...somebody, hz: 120, lifts: 4.4, falls: 3.4, slow: 1.14, breath: 0.2, through: 'telephone' },
  trucker: { ...somebody, hz: 92, lifts: 4, falls: 3.4, long: 1.06, slow: 1, through: 'set' },
  'another-trucker': { ...somebody, hz: 126, lifts: 4.2, falls: 3.4, long: 0.98, slow: 0.98, through: 'set' },
  preacher: { ...somebody, hz: 128, lifts: 8, falls: 5, long: 1.02, slow: 1.26, breath: 0.14, dark: 0.1, shakes: 26 },
  ballpark: { ...somebody, hz: 130, lifts: 6.6, falls: 3.4, slow: 0.94, breath: 0.1, dark: 0.06 },
  warm: { ...somebody, hz: 98, lifts: 5.4, falls: 4.4, long: 1.05, slow: 0.98, breath: 0.24, dark: 0.24 },
};
