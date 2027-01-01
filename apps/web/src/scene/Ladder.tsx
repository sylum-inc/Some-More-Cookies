/**
 * Their hands, on the rungs of a ladder.
 *
 * They go up two at a time, one and then the other, and each is where it is going
 * before the foot is. Where that is, is in `ladder.ts`. Whoever has the torch has it
 * in the left one, and climbs with the other.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LOCOMOTION, clamp, moveToward, smoothstep, type Vec3 } from '@somemore/sim';
import { createRungGripGeometry } from '../render/hand.js';
import type { Rungs } from '../render/landmarkMaker.js';
import { MILL } from '../render/measures.js';
import type { RenderSettings } from '../render/ps1.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { facingIt, handOn, rungAt, type OnLadder } from './ladder.js';

/** How far out to the side from the middle of it each of them is, and how far off it on the way to another, metres. */
const ASIDE_M = 0.085;
const CLEAR_M = 0.055;
/** Where an elbow is from between their eyes, metres: that far under, and that far in front. A hand turns on a rung to have its arm come from there. */
const ELBOW = { below: 0.36, ahead: 0.19 } as const;
/** How many rungs a second they let themselves down by, to begin with. */
const LETS_DOWN_S = 3.4;
/** How far under the level of it an arm comes to a hand as it is made, radians. */
const COMES_UP = Math.atan2(0.166, 0.171);

/** Over the two of them. +Z is away and +X to their left. */
const OVER_THE_RUNGS: HandRig = [
  { at: [-0.26, 0.34, 0.16], colour: 0xb4c4e0, strength: 0.15, reach: 1, decay: 1.4 },
  { at: [0.22, 0.2, -0.16], colour: 0xffd9b0, strength: 0.12, reach: 1, decay: 1.4 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

export interface OnTheRungsProps {
  ladderRef: React.RefObject<OnLadder | null>;
  settings: RenderSettings;
  handMaterial: THREE.Material;
  /** Whether the left one has something else in it. */
  oneHanded: () => boolean;
  /** Whether they have got to what is at the top, which has a light of its own on it. */
  isThere: () => boolean;
}

const SIDES = ['right', 'left'] as const;

export function OnTheRungs({ ladderRef, settings, handMaterial, oneHanded, isThere }: OnTheRungsProps): React.ReactElement {
  const both = useRef<THREE.Group>(null);
  const lit = useRef<THREE.Group>(null);
  const hands = useRef<(THREE.Mesh | null)[]>([]);
  const geometries = useMemo(() => SIDES.map((side) => createRungGripGeometry(MILL.ladder.thick, side)), []);
  useEffect(
    () => () => {
      for (const geometry of geometries) geometry.dispose();
    },
    [geometries],
  );
  /**
   * How far up to it they have got, 0 to 1, and the last ladder they were on, which
   * they let go of after they are off it. And how many rungs lower they have hold of
   * it than they would going up: nobody comes down one with their arms over their head.
   */
  const at = useRef<{ out: number; rungs: Rungs<Vec3> | null; up: number; lower: number; down: boolean }>({ out: 0, rungs: null, up: 0, lower: 0, down: false });

  useFrame((_, delta) => {
    const group = both.current;
    if (!group || !lit.current) return;
    const [now, on] = [at.current, ladderRef.current];
    if (on) {
      if (now.out < 0.02) now.lower = 0;
      if (on.up !== now.up) now.down = on.up < now.up;
      now.rungs = on.rungs;
      now.up = on.up;
      now.lower = moveToward(now.lower, now.down ? 1 : 0, LETS_DOWN_S * Math.min(0.1, delta));
    }
    const wanted = on ? 1 : 0;
    now.out = settings.reducedMotion ? wanted : wanted + (now.out - wanted) * Math.exp(-(wanted ? 12 : 8) * Math.min(0.1, delta));
    group.visible = now.rungs !== null && now.out > 0.02;
    if (!group.visible || !now.rungs) return;

    const { rungs, up, out, lower } = now;
    const way = facingIt(rungs);
    const eyes = rungAt(rungs, up - 1).y + LOCOMOTION.eyeHeight;
    SIDES.forEach((side, i) => {
      const hand = hands.current[i];
      if (!hand) return;
      hand.visible = side === 'right' || !oneHanded();
      const { rung, off } = handOn(up, side);
      const { x, y, z } = rungAt(rungs, rung - smoothstep(0, 1, lower));
      const back = CLEAR_M * Math.max(off, Math.sin(lower * Math.PI)) + (1 - out) * 0.1;
      const aside = side === 'right' ? ASIDE_M : -ASIDE_M;
      hand.position.set(x - Math.cos(way) * back - Math.sin(way) * aside, y + 0.02 * off - (1 - out) * 0.45, z - Math.sin(way) * back + Math.cos(way) * aside);
      const comes = Math.atan2(y - eyes + ELBOW.below, rungs.off + 0.14 - ELBOW.ahead);
      hand.rotation.set(clamp(COMES_UP - comes, -0.75, 0.3), Math.PI / 2 - way, 0, 'YXZ');
    });
    lit.current.position.copy(hands.current[0]!.position).lerp(hands.current[1]!.position, 0.5);
    lit.current.rotation.set(0, Math.PI / 2 - way, 0);
  });

  return (
    <group ref={both} name="on-the-rungs" visible={false}>
      {geometries.map((geometry, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            hands.current[i] = mesh;
          }}
          geometry={geometry}
          material={handMaterial}
          castShadow={false}
          frustumCulled={false}
        />
      ))}
      <group ref={lit}>
        <LitInTheHand rig={OVER_THE_RUNGS} level={() => (isThere() ? 0 : at.current.out)} />
      </group>
    </group>
  );
}
