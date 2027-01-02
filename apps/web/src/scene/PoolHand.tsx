/** A finger in one of the rock pools at Longlight, down on whatever is there. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { SHELF, outOfFrame, type PlayerState, type RitualState } from '@somemore/sim';
import { ARM_FROM_THE_FINGER, createPointingGeometry } from '../render/hand.js';
import type { RenderSettings } from '../render/ps1.js';
import { SmallRings } from '../render/rings.js';
import { restsAt } from '../render/tidepools.js';
import { HandInWater, type Dip, type FromTheEye } from './HandInWater.js';
import type { HandRig } from './HandLights.js';

const ELBOW: FromTheEye = { aside: 0.42, below: 0.5, ahead: 0.24 };
/** An arm is this thick, and there is a rim to get it over. */
const CLEAR_M = SHELF.topM + 0.05;

/** +Z is out along the arm and +X to their left. The night, mostly: whatever fire there is is twenty paces off. */
const OVER_THE_WATER: HandRig = [
  { at: [0.16, 0.3, -0.12], colour: 0xc4d4ec, strength: 0.2, reach: 0.9, decay: 1.5 },
  { at: [-0.2, 0.2, -0.2], colour: 0xffdcb8, strength: 0.08, reach: 0.8, decay: 1.5 },
  // The torch, from the other hand.
  { at: [0.3, 0.42, -0.3], colour: 0xffc27a, strength: 0.42, reach: 1.3, decay: 1.4 },
];

export interface PoolHandProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  handMaterial: THREE.Material;
  /** Written here: whether it is in the picture, and so whether anything else in that hand is not. */
  upRef: React.RefObject<boolean>;
}

export function PoolHand({ ritual, player, settings, handMaterial, upRef }: PoolHandProps): React.ReactElement {
  const hands = useMemo(() => [createPointingGeometry()], []);
  const rings = useMemo(() => new SmallRings('pool-rings', 6), []);
  useEffect(() => () => hands.forEach((made) => made.dispose()), [hands]);
  useEffect(() => () => rings.dispose(), [rings]);
  useFrame((_, delta) => rings.step(Math.min(0.1, delta), SHELF.waterM, ritual.stargazing.sky.sun.daylight));

  const dip = useMemo((): Dip => {
    const over = () => {
      const { tidepools } = ritual;
      return tidepools && tidepools.over !== null ? { tidepools, pool: tidepools.pools[tidepools.over]! } : null;
    };
    return {
      wanted: (out) => {
        const down = over();
        const finger = down?.tidepools.finger;
        if (!down || !finger) return false;
        const { x, z } = outOfFrame({ ...down.pool, rotation: down.tidepools.rotation }, finger.x, finger.z);
        out.set(x, restsAt(down.pool, finger.x, finger.z), z);
        return true;
      },
      waterY: () => SHELF.waterM,
      deepM: SHELF.waterM - SHELF.bedM,
      toEdge: (x, z, ax, az) => {
        const pool = over()?.pool;
        if (!pool) return null;
        const [ox, oz] = [x - pool.x, z - pool.z];
        const along = ox * ax + oz * az;
        return -along + Math.sqrt(Math.max(0, along * along + pool.radiusM ** 2 - ox * ox - oz * oz));
      },
      clearY: () => CLEAR_M,
      elbow: () => ELBOW,
    };
  }, [ritual]);

  return (
    <>
      <HandInWater
        name="pool-hand"
        dip={dip}
        hands={hands}
        arm={ARM_FROM_THE_FINGER}
        rig={OVER_THE_WATER}
        lit={(lamp) => (lamp < 2 || (ritual.torch.held && ritual.torch.on) ? 1 : 0)}
        rings={rings}
        player={player}
        settings={settings}
        material={handMaterial}
        upRef={upRef}
      />
      <primitive object={rings.mesh} />
    </>
  );
}
