/**
 * The torch.
 *
 * A real cone of light the player aims.
 *
 * There is deliberately no volumetric beam. One was written and screenshotted,
 * and because the beam is always aimed where the camera is looking it was
 * always seen end-on: a bright disc in the middle of the frame with a stalk
 * under it, which read as a floating object rather than as light. §12's "no
 * information through a single channel" is met by the HUD line and the
 * subtitle (`describeTorch`), which say what the torch is doing in words.
 *
 * The beam is one `SpotLight`, and it is there for the whole visit, at nothing
 * until the torch is lit. It used to be hidden instead, which reads as the
 * cheaper of the two and is the dear one: how many lights there are is written
 * into every shader in the game, so switching the torch on had all of them
 * built again, and so did switching it off (ARCHITECTURE §10).
 *
 * Nothing here decides anything. Where the beam points, how wide it is, how
 * far it reaches and how much the wildlife mind it are all `torch.ts`; this
 * draws what that model says is true.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { eyePosition, type PlayerState, type TorchState } from '@somemore/sim';
import type { RenderSettings } from '../render/ps1.js';

export interface TorchProps {
  torch: TorchState;
  player: PlayerState;
  settings: RenderSettings;
  /**
   * Where it lies when nobody has picked it up.
   *
   * It has to be *there* — on the log, next to the radio — or "pick the torch
   * up off the log" is reaching for an invisible object, which is the same
   * class of defect as an unlit sandwich: the model is right and the player
   * cannot tell.
   */
  restPosition: readonly [number, number, number];
  /** Tapped where it lies. Gated by reach in the world, not here. */
  onTouch?: (id: 'torch') => void;
}

export function Torch({ torch, player, settings, restPosition, onTouch }: TorchProps): React.ReactElement {
  const lightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const bodyRef = useRef<THREE.Mesh>(null);

  const eye = useMemo(() => ({ x: 0, y: 0, z: 0 }), []);

  /** The barrel, lying along +Z so `lookAt` aims it. */
  const bodyGeometry = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.021, 0.026, 0.15, 8);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);
  useEffect(() => () => bodyGeometry.dispose(), [bodyGeometry]);

  // A spot light aims at a target object, which has to be wired up once the
  // refs exist rather than passed as a prop on the first render.
  useEffect(() => {
    if (lightRef.current && targetRef.current) lightRef.current.target = targetRef.current;
  }, []);

  useFrame(() => {
    const lit = torch.held && torch.on;

    const light = lightRef.current;
    const target = targetRef.current;
    const body = bodyRef.current;

    if (body) {
      body.visible = true;
      if (!torch.held) {
        // Lying on the log where somebody left it, pointing along it.
        body.position.set(restPosition[0], restPosition[1], restPosition[2]);
        body.rotation.set(0, 0.5, Math.PI / 2);
      }
    }
    if (!lit) {
      if (light) light.intensity = 0;
      return;
    }

    eyePosition(player, eye);
    // Held at the hip and slightly out to the side, the way a torch is.
    const handX = eye.x + Math.cos(player.facing - 0.4) * 0.22;
    const handZ = eye.z + Math.sin(player.facing - 0.4) * 0.22;
    const handY = eye.y - 0.34;

    const cosPitch = Math.cos(torch.pitch);
    const dirX = Math.cos(torch.yaw) * cosPitch;
    const dirY = Math.sin(torch.pitch);
    const dirZ = Math.sin(torch.yaw) * cosPitch;

    if (light && target) {
      light.position.set(handX, handY, handZ);
      target.position.set(handX + dirX * torch.rangeM, handY + dirY * torch.rangeM, handZ + dirZ * torch.rangeM);
      target.updateMatrixWorld();
      light.angle = torch.beamAngle;
      /*
       * The reach, well past where the beam is still worth seeing.
       *
       * `distance` is not a soft horizon: three.js multiplies the falloff by a
       * window that hits exactly zero at that radius with a discontinuous
       * slope, so setting it to the torch's game-rule range drew a crisp
       * circular arc across the ground and across whatever tree the beam
       * happened to land on. The same bug was fixed on the campfire this
       * session; this is the other light that had it, and an art review found
       * it in the same words — a hard-edged decal rather than light.
       *
       * The reach is still `rangeM`; what decides it is now the falloff, which
       * is what decides it in life. The cut-off is pushed out to where the
       * beam is already below the quantisation floor and cannot be seen to
       * end.
       */
      light.distance = torch.rangeM * 2.4;
      /*
       * Calibrated against the fire, which is the only other light in the
       * camp: it runs at about 11 with a decay of 1.35 and only just clears
       * the quantisation floor at the treeline (ARCHITECTURE §4.1 — below
       * about 8/255 a surface renders as nothing, not as very dark). A torch
       * has to beat that comfortably or it is a light that lights nothing,
       * which is what the first version of this was: measured at roughly two
       * fifths of the fire's brightness at the same distance, and invisible.
       *
       * Focused beams are brighter as well as narrower: the same lamp, less
       * sky. Fire brightness is an accessibility control and the torch honours
       * it too, because the torch is the second brightest thing out here.
       */
      light.intensity = (30 + torch.focus * 44) * settings.fireBrightness;
      /*
       * A soft-edged cone. Half a penumbra still left a readable ring on the
       * ground, and a beam with a traceable outline reads as a projected
       * texture rather than as light — which is exactly what it was called.
       * Focusing the beam tightens the edge as well as narrowing it, because
       * that is what focusing a torch does.
       */
      light.penumbra = 0.92 - torch.focus * 0.24;
    }

    if (body && torch.held) {
      body.position.set(handX, handY, handZ);
      body.lookAt(handX + dirX, handY + dirY, handZ + dirZ);
    }
  });

  return (
    <group name="torch">
      <spotLight
        ref={lightRef}
        /*
         * Warmer than it was. A torch at this period is an incandescent bulb
         * behind a slightly yellowed lens, not a white LED — and the old
         * `0xffeccc` was near-white enough that landing on green foliage it
         * came back olive, which is what a reviewer saw and called sickly.
         */
        color={0xffc27a}
        // Steeper, so the pool has a middle and an edge rather than being a
        // flat fill out to its own boundary.
        decay={1.75}
        castShadow={false}
        intensity={0}
      />
      <object3D ref={targetRef} />
      {/* The torch itself, in the hand. Small, and mostly out of frame. */}
      {/* Aluminium rather than black plastic, with a floor under it.
          A dark-grey torch on a dark log in a dark camp is an invisible
          object, and the whole affordance is "pick the torch up off the log" —
          the same quantisation floor that makes an unlit surface render as
          nothing rather than as very dark (ARCHITECTURE §4.1). */}
      <mesh
        ref={bodyRef}
        geometry={bodyGeometry}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onTouch?.('torch');
        }}
      >
        <meshStandardMaterial
          color={0x9aa5ae}
          emissive={0x1c2228}
          roughness={0.42}
          metalness={0.6}
        />
      </mesh>
    </group>
  );
}
