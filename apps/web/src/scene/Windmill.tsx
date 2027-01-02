/**
 * What goes round on top of the windmill: the head, which turns to the wind,
 * the wheel, which the wind turns, and the rod, which goes up and down with that
 * and is connected to nothing.
 *
 * What it is made of is `render/windmill.ts`. The rest of it keeps still, and is
 * one of the landmarks.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { angleDelta, approach, clamp, clamp01, sinceHeard, smoothstep, type PlaceState } from '@somemore/sim';
import { WHEEL_TURNS_S } from '../audio/far.js';
import type { Mill } from '../render/landmarkMaker.js';
import { MILL } from '../render/measures.js';

/** Not enough wind to turn it, enough that it has got going, and as hard as it ever blows, metres a second. */
const WHEEL_WIND = { stands: 1.9, goes: 2.5, most: 11 } as const;
/** How fast it goes round when it has only just got going, and at its most, turns a second. That is its own plate: "0 to 22 per minute". */
const WHEEL_TURNS = { slow: 0.05, fast: 22 / 60 } as const;

/** How fast that much wind turns it, turns a second. "At zero it just stands there, which is worse." */
export function wheelTurns(windMs: number): number {
  const { stands, goes, most } = WHEEL_WIND;
  const { slow, fast } = WHEEL_TURNS;
  return slow * smoothstep(stands, goes, windMs) + (fast - slow) * clamp01((windMs - stands) / (most - stands));
}

/** "One revolution, then it stops again": how much of that one there has been so many seconds after it was heard. */
export const turnedOver = (seconds: number): number => smoothstep(0, WHEEL_TURNS_S, seconds);

/** As far round from square to the fire as it ever turns, radians. Edge on, it is a stick, and nobody over there could see it turn. */
const SEEN = 0.75;

/**
 * Which way its head is turned, from straight at the fire, radians: into the wind,
 * or away from the fire altogether if that is nearer, and never edge on to it.
 */
export function headTurns(windDirection: number, faces: number): number {
  const into = angleDelta(windDirection + Math.PI, faces);
  const from = Math.abs(into) <= Math.PI / 2 ? 0 : Math.PI;
  return from + clamp(angleDelta(from, into), -SEEN, SEEN);
}

/** How fast it comes round to a wind that has changed, a second: it is heavy, and nobody has oiled it. */
const COMES_ROUND = 0.12;

export interface WindmillProps {
  readonly mill: Mill;
  /** Which way the front of it faces, radians. */
  readonly faces: number;
  readonly material: THREE.Material;
  readonly lines: THREE.Material;
  readonly wind: { readonly windSpeed: number; readonly windDirection: number };
  /** What has been heard from round here: it squeals, and goes round once. */
  readonly place?: PlaceState | undefined;
  readonly still: boolean;
  /** Whether what is thinner than a dot is near enough to be anything. */
  readonly near: () => boolean;
}

export function Windmill({ mill, faces, material, lines, wind, place, still, near }: WindmillProps): React.ReactElement {
  const made = useMemo(() => {
    const wires = (points: Mill['head']['wires']): THREE.BufferGeometry => new THREE.BufferGeometry().setFromPoints(points.map((at) => new THREE.Vector3(...at)));
    const { head, wheel, rod } = mill;
    return { head: head.standing(), wheel: wheel.standing(), hoops: wires(wheel.wires), rod: rod.standing(), bar: rod.bars!.standing(), line: wires(rod.wires) };
  }, [mill]);
  useEffect(() => () => Object.values(made).forEach((each) => each.dispose()), [made]);

  const [headRef, wheelRef, rodRef, barRef] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Mesh>(null)];
  /** How fast the wind has it going round, how far it has gone round in all, turns, and which way its head is. */
  const going = useRef({ rate: 0, round: 0, head: NaN });
  useFrame((_state, delta) => {
    const now = going.current;
    const to = headTurns(wind.windDirection, faces);
    if (Number.isNaN(now.head)) now.head = to;
    if (!still) {
      const dt = Math.min(delta, 0.1);
      // It is a big heavy thing on a dry bearing: slow to start, and slow to stop.
      now.rate = approach(now.rate, wheelTurns(wind.windSpeed), 0.5, dt);
      now.round = (now.round + now.rate * dt) % 1;
      now.head += angleDelta(now.head, to) * (1 - Math.exp(-COMES_ROUND * dt));
    }
    const since = still || !place ? null : sinceHeard(place, 'windmill_squeal');
    const round = (now.round + (since ? turnedOver(since.seconds) : 0)) * Math.PI * 2;
    headRef.current!.rotation.y = now.head;
    wheelRef.current!.rotation.z = -round;
    rodRef.current!.position.y = Math.sin(round) * MILL.stroke;
    barRef.current!.visible = near();
  });

  return (
    <group position={[...mill.at]}>
      <group ref={headRef} name="windmill-head">
        <mesh geometry={made.head} material={material} castShadow receiveShadow />
        <group ref={wheelRef} name="windmill-wheel" position={[0, 0, MILL.front]}>
          <mesh geometry={made.wheel} material={material} castShadow receiveShadow />
          <lineSegments geometry={made.hoops} material={lines} />
        </group>
      </group>
      <group ref={rodRef} name="windmill-rod">
        <mesh geometry={made.rod} material={material} receiveShadow />
        <mesh ref={barRef} geometry={made.bar} material={material} receiveShadow />
        <lineSegments geometry={made.line} material={lines} />
      </group>
    </group>
  );
}
