/**
 * Their own hands, and what the fire throws of them.
 *
 * The ground on that side of the fire is dark from four or five metres out for
 * as long as they are looking at the fire. With their back to it, it is not:
 * its own light goes further, over everything that stands there. The shadow is
 * a second sheet of the ground that takes that light away again wherever there
 * was a hand between it and the fire.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlayerState, Puppet, ShadowPlayState } from '@somemore/sim';
import type { TerrainGrid } from '../render/geometry.js';
import { handTexture } from '../render/hand.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { createShadowGround, createThrownShadow, fromTheLight, LIGHT_M, PuppetHands, Shade } from '../render/puppets.js';
import type { HeldSwing } from './cameraMotion.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { holdPointFor } from './hold.js';
import { heldBefore, risen, settledAt } from './shadowplay.js';

/** How fast their eyes get used to having their back to it, and to not, a second. */
const EYES_PER_S = [2.2, 1.6] as const;
/** Where their arms cross, the left one is behind. */
const BEHIND_IT_M = 0.03;
/** A hand on its way up is this much too low, metres a metre from the light. */
const NOT_UP_YET = 0.34;

/** +Z is away and +X to their left. All of it is the fire, over their shoulder, and there is a night on the other side of the hand. */
const BEFORE_THE_FIRE: HandRig = [
  { at: [0.12, 0.05, -0.42], colour: 0xffb070, strength: 0.62, reach: 1.1, decay: 1.2 },
  { at: [-0.1, 0.24, 0.2], colour: 0x9dc4e8, strength: 0.07, reach: 0.7, decay: 1.8 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

export interface ShadowPlayProps {
  play: ShadowPlayState;
  player: PlayerState;
  settings: RenderSettings;
  swing: React.RefObject<HeldSwing>;
  /** How far the head is from where a body standing there would have it. */
  leanRef: React.RefObject<THREE.Vector4>;
  grid: TerrainGrid;
  /** Written here: 0..1 how far they have got used to having their back to the fire. */
  outwardRef: React.RefObject<number>;
  /** Written here: whether these are in the picture, and so whether anything else in a hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function ShadowPlay(props: ShadowPlayProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Hands {...props} /> : null;
}

function Hands({ play, player, settings, swing, leanRef, grid, outwardRef, upRef }: ShadowPlayProps): React.ReactElement {
  const { gl, scene } = useThree();
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const both = useRef<THREE.Group>(null);
  const left = useRef<THREE.Mesh>(null);
  const hands = useMemo(() => new PuppetHands(), []);
  const shade = useMemo(() => new Shade(), []);
  useEffect(() => () => [hands, shade].forEach((made) => made.dispose()), [hands, shade]);
  /** The same as everybody's hands are made of, and darker: the fire is right behind it, and lighting a good deal more than it. */
  const skin = useMemo(
    () => createPs1Material({ tier: 'hero', settings, map: handTexture(), color: 0xc6c6c6, roughness: 1, sheen: 0.35, vertexColors: true }),
    [settings],
  );
  useEffect(
    () => () => {
      releasePs1Material(skin);
      skin.dispose();
    },
    [skin],
  );
  const shadow = useMemo(() => {
    const mesh = new THREE.Mesh(createShadowGround(play.toward, grid), createThrownShadow(shade.texture));
    mesh.material.uniforms.uToward.value.set(Math.cos(play.toward), Math.sin(play.toward));
    return Object.assign(mesh, { name: 'thrown-shadow', visible: false, renderOrder: 2 });
  }, [shade, grid, play]);
  useEffect(() => {
    // Not in the first picture, where it would be one more thing to wait for, and before anybody could have sat down.
    const later = window.setTimeout(() => void gl.compileAsync(shadow, camera, scene).catch(() => undefined), 3000);
    return () => {
      window.clearTimeout(later);
      shadow.material.dispose();
      shadow.geometry.dispose();
    };
  }, [shadow, gl, camera, scene]);
  useEffect(
    () => () => {
      upRef.current = false;
      outwardRef.current = 0;
    },
    [upRef, outwardRef],
  );

  /** 0..1 how far up they are and how far their eyes have got used to it, and what they were last. */
  const now = useRef({ up: 0, seen: 0, being: 'hand' as Puppet });

  useFrame(({ clock }, delta) => {
    const group = both.current;
    if (!group) return;
    const dt = Math.min(0.1, delta);
    const { reducedMotion, flicker } = settings;
    const at = now.current;
    const there = settledAt(play, player);
    const ease = (from: number, to: number, rate: number): number => (Math.abs(to - from) < 0.002 ? to : to + (from - to) * Math.exp(-rate * dt));
    at.up = reducedMotion ? Number(there > 0.6) : ease(at.up, there > 0.6 ? 1 : 0, 6);
    outwardRef.current = at.seen = ease(at.seen, there, EYES_PER_S[there > at.seen ? 0 : 1]);
    if (play.being !== null) at.being = play.being;

    upRef.current = group.visible = at.up > 0.01;
    shadow.visible = group.visible && at.seen > 0.01;
    if (!group.visible) {
      hands.forget();
      return;
    }

    hands.step(at.being, play.worked, dt, { atOnce: reducedMotion, upright: camera.aspect < 1 });
    const lag = swing.current;
    const lack = 1 - risen(at.up);
    const held = heldBefore({ ...play, being: at.being }, camera.fov, camera.aspect);
    const [x, y, z] = holdPointFor(player, lag, { ...held, below: held.below + lack * 0.3 }, player.pitch);
    group.position.set(x + leanRef.current.x, y + leanRef.current.y, z + leanRef.current.z);
    group.rotation.set(-player.pitch, Math.PI / 2 - (player.facing + lag.yaw), 0, 'YXZ');
    if (left.current) {
      left.current.visible = hands.other > 0;
      left.current.position.set(0, -hands.downM, BEHIND_IT_M);
    }

    shade.clear();
    const pushed = { across: play.across, up: play.up - lack * NOT_UP_YET };
    shade.cast(hands.right.getAttribute('position').array, (cx, cy, cz, into) => fromTheLight([cx, cy, cz], hands.thrown, pushed, into));
    if (hands.other > 0) shade.cast(hands.left.getAttribute('position').array, (cx, cy, cz, into) => fromTheLight([cx, cy - hands.downM, cz], hands.thrown, pushed, into));

    const { uMuch, uFrom } = shadow.material.uniforms;
    uMuch.value = at.seen;
    // It is a flame that throws it, and does not keep still.
    const t = clock.elapsedTime;
    const much = flicker * (reducedMotion ? 0 : 1);
    uFrom.value.set(Math.sin(t * 5.3) * 0.012 * much, LIGHT_M + Math.sin(t * 8.1) * 0.009 * much + Math.sin(t * 13.7) * 0.005 * much, Math.cos(t * 4.7) * 0.012 * much);
  });

  return (
    <>
      <primitive object={shadow} />
      <group ref={both} name="puppet-hands" visible={false}>
        <mesh geometry={hands.right} material={skin} castShadow={false} frustumCulled={false} />
        <mesh ref={left} geometry={hands.left} material={skin} castShadow={false} frustumCulled={false} visible={false} />
        <LitInTheHand rig={BEFORE_THE_FIRE} level={() => now.current.up} />
      </group>
    </>
  );
}
