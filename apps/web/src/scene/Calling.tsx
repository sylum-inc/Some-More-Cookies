/**
 * Both hands, up at the mouth.
 *
 * They come up when the button goes down, because that is the only thing that
 * says a shout is about to happen and not a menu. Let go at once and they meet,
 * which is the clap; held, they stay where they are and open a little as the
 * note goes up. Nothing here decides anything: `calling.ts` has the rest.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { isCalling, type PlayerState, type RitualState } from '@somemore/sim';
import { createCallingGeometry } from '../render/hand.js';
import type { RenderSettings } from '../render/ps1.js';
import type { HeldSwing } from './cameraMotion.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { holdPointFor } from './hold.js';

/** Where the mouth is from the eye, near enough, and how far apart hands are on the way to it. */
const MOUTH = { reach: 0.1, below: 0.105 };
const APART_M = 0.05;
/** The tips of them are touching this much further in. */
const MEET_M = -0.019;
/** Seconds: to come together, and to come apart and be looked at. */
const CLAP = { shut: 0.05, stays: 0.09, opens: 0.3 };

/**
 * +Z is away and +X to their left. A little of the fire, which is mostly behind
 * them, and as much again of the night. More than that and the brightest and
 * most orange thing over a black lake is somebody's thumbs.
 */
const AT_THE_MOUTH: HandRig = [
  { at: [-0.2, 0.19, -0.1], colour: 0xffdcb8, strength: 0.13, reach: 0.8, decay: 1.5 },
  { at: [0.1, 0.24, 0.16], colour: 0xa9c0e4, strength: 0.19, reach: 0.8, decay: 1.5 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

/** How far apart the two of them are, this long after they were let go of. */
export function clapGap(seconds: number): number {
  const { shut, stays, opens } = CLAP;
  if (seconds < shut) return THREE.MathUtils.lerp(APART_M, MEET_M, seconds / shut);
  if (seconds < stays) return MEET_M;
  return THREE.MathUtils.lerp(MEET_M, APART_M, Math.min(1, (seconds - stays) / (opens - stays)));
}

/** How far off to hold them so that a frame this narrow has both of them in it. */
export const mouthReach = (fov: number, aspect: number): number =>
  THREE.MathUtils.clamp(0.085 / (Math.tan((fov * Math.PI) / 360) * aspect) - 0.08, MOUTH.reach, 0.26);

export interface CallingHandsProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  swing: React.RefObject<HeldSwing>;
  handMaterial: THREE.Material;
  /** Written here: whether these are in the picture, and so whether anything else in a hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function CallingHands(props: CallingHandsProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Hands {...props} /> : null;
}

function Hands({ ritual, player, settings, swing, handMaterial, upRef }: CallingHandsProps): React.ReactElement {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const both = useRef<THREE.Group>(null);
  const hands = useRef<(THREE.Mesh | null)[]>([]);
  const geometries = useMemo(() => (['right', 'left'] as const).map(createCallingGeometry), []);
  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries]);
  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );
  /** 0 down out of the picture, 1 at the mouth. How far apart, and how far tipped. */
  const at = useRef({ up: 0, gap: APART_M, bend: 0 });

  useFrame((_, delta) => {
    const group = both.current;
    if (!group) return;
    const { calling, callingEvents } = ritual;
    const last = callingEvents.at(-1);
    const sinceClap = last?.kind === 'clap' ? calling.elapsed - last.at : Infinity;
    const clapping = sinceClap < CLAP.opens;
    const wanted = calling.heldS !== null || clapping;
    const dt = Math.min(0.1, delta);
    const now = at.current;
    const { reducedMotion } = settings;
    const to = (from: number, target: number, rate: number): number => (reducedMotion ? target : target + (from - target) * Math.exp(-rate * dt));
    now.up = to(now.up, wanted ? 1 : 0, wanted ? 22 : 7);
    now.gap = clapping ? clapGap(sinceClap) : to(now.gap, isCalling(ritual) ? 0.006 * calling.bend : calling.heldS === null ? APART_M : 0.012, 20);
    now.bend = to(now.bend, isCalling(ritual) ? calling.bend : 0, 14);

    group.visible = now.up > 0.02;
    upRef.current = group.visible;
    if (!group.visible) return;
    const reach = mouthReach(camera.fov, camera.aspect);
    const lag = swing.current;
    const [x, y, z] = holdPointFor(
      player,
      lag,
      { reach, below: (MOUTH.below * (reach + 0.09)) / (MOUTH.reach + 0.09) + (1 - now.up) * 0.2, aside: 0 },
      player.pitch,
    );
    group.position.set(x, y, z);
    group.rotation.set(-(player.pitch + now.bend * 0.14) + (1 - now.up) * 0.5, Math.PI / 2 - (player.facing + lag.yaw), 0, 'YXZ');
    hands.current.forEach((hand, i) => {
      if (!hand) return;
      const out = i === 0 ? -1 : 1;
      hand.position.x = out * now.gap;
      // Both of them lifted as it goes up, and opened.
      hand.rotation.z = out * 0.16 * now.bend;
    });
  });

  return (
    <group ref={both} name="calling-hands" visible={false}>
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
      <LitInTheHand rig={AT_THE_MOUTH} level={() => at.current.up} />
    </group>
  );
}
