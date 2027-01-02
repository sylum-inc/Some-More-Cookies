/** A fog, for tests that ask what can be seen in one: as thick as it is once it is in, and gone again afterwards. */

import * as THREE from 'three';
import { settleMist } from '../src/render/mist.js';

/** What `Campsite.tsx` makes of `fogClosesToM`. */
export function settleAt(closesToM: number, much = 1): void {
  settleMist({
    much,
    toward: new THREE.Color(0x40484f),
    away: new THREE.Color(0x30343a),
    sun: { x: 1, z: 0 },
    orb: new THREE.Vector3(0, 1, 0),
    orbColour: new THREE.Color(0xffffff),
    orbMuch: 0,
    nearM: closesToM * 0.22,
    farM: closesToM * 1.3,
    wind: 1,
    windWay: 0,
    dt: 1 / 60,
  });
}

export function inAFog(closesToM: number, then: () => void): void {
  settleAt(closesToM);
  try {
    then();
  } finally {
    settleAt(closesToM, 0);
  }
}
