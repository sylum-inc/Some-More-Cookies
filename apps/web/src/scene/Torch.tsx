/**
 * The torch.
 *
 * A real cone of light the player aims, out of the front of a torch they are
 * holding. For a long time it came from nowhere much: the torch was a white
 * tube that went along beside them, and a torch that had been picked up and
 * not lit stayed on the log, because the only thing that moved it was the
 * light being on.
 *
 * In clear air there is deliberately no beam to be seen. One was drawn once, as
 * a thing of its own, and because it always points where the camera is looking
 * it was always seen end-on: a bright disc in the middle of the frame with a
 * stalk under it. In thick fog there is one, and then it is no thing at all but
 * what the fog looks like along it (`mist.ts`). §12's "no information through a
 * single channel" is met by what is said of the torch to somebody who cannot
 * see it (`describeTorch`).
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
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { eyePosition, vec3, type PlayerState, type StoodTorch, type TorchState } from '@somemore/sim';
import { createTorchGripGeometry } from '../render/hand.js';
import { TORCH_HEAD_M, TORCH_LENS_M, TORCH_RADIUS, createLensGeometry, createTorchGeometry } from '../render/kit.js';
import { beamInTheMist } from '../render/mist.js';
import type { RenderSettings } from '../render/ps1.js';
import type { HeldSwing } from './cameraMotion.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { underAFinger } from './heldFinger.js';
import { holdPointFor } from './hold.js';
import { useKitMaterial } from './Rod.js';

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
  /** How high the ground is, for wherever else they stand it. */
  ground: (x: number, z: number) => number;
  swing: React.RefObject<HeldSwing>;
  /** How far the head has gone out over something, and the hand with this in it: metres, and `w` how much of the way. */
  leanRef: React.RefObject<THREE.Vector4>;
  /** If what it has gone to is something small: how far off that is, and how much of it there is, metres. */
  closeTo?: () => { readonly away: number; readonly across: number; readonly foot: number } | null;
  handMaterial: THREE.Material;
  /** Whether both hands are wanted for something else just now. */
  busy: () => boolean;
  /** Tapped where it lies. Gated by reach in the world, not here. */
  onTouch?: (id: 'torch') => void;
}

/**
 * On the back of the hand. +Z is away and +X to their left.
 *
 * What comes back off whatever is lit, when it is on; and a little of the night
 * when it is not, or the hand is a black shape with a shiny thing in it.
 */
const BEHIND_THE_BEAM: HandRig = [
  { at: [-0.05, 0.1, 0.2], colour: 0xffc27a, strength: 0.24, reach: 0.7, decay: 1.5 },
  { at: [-0.16, 0.16, -0.1], colour: 0xb8c8e0, strength: 0.13, reach: 0.7, decay: 1.6 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

/** The bulb, and the one behind the last setting on some of them. */
const LAMP = { light: 0xffd9a2, glass: 0xffe6b4 };
const ULTRAVIOLET = { light: 0x5a2cff, glass: 0x8a5cff };

/**
 * Stood behind something, to light it from the back.
 *
 * It is four feet away from what it is lighting and not across a clearing, so
 * there is a small part of the light in it that there is in the hand, spread as
 * wide as the glass will let it out. Most of it lands on the sheet; what goes
 * past the edges of that is on the ground this side of it.
 */
const STOOD = { strength: 11, angle: 0.86, penumbra: 1, reachM: 3.6 };

/** Where the arm carries it, and how far out along the view the hand is aiming. */
const HELD = { reach: 0.4, below: 0.215, aside: -0.2 };
const AIMS_AT_M = 7;
const LEANING_AIMS_AT_M = 0.9;
/** How bright it is on something small that somebody is holding it up to, however near that is. */
const UP_CLOSE = 1.5;
/** What a beam of it gives to fog, where there is any (`render/mist.ts`). */
const BEAM = 0.7;
const UP = { x: 0, y: 1, z: 0 } as const;
const TINT = new THREE.Color(LAMP.light);
const eyeScratch = vec3();

export function Torch({
  torch,
  player,
  settings,
  restPosition,
  ground,
  swing,
  leanRef,
  closeTo,
  handMaterial,
  busy,
  onTouch,
}: TorchProps): React.ReactElement {
  const lightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const material = useKitMaterial(settings);
  const body = useMemo(() => createTorchGeometry(), []);
  useEffect(() => () => body.dispose(), [body]);

  // A spot light aims at a target object, which has to be wired up once the
  // refs exist rather than passed as a prop on the first render.
  useEffect(() => {
    if (lightRef.current && targetRef.current) lightRef.current.target = targetRef.current;
  }, []);

  useFrame(() => {
    if ((torch.held || torch.stood) && torch.on) return;
    if (lightRef.current) lightRef.current.intensity = 0;
    beamInTheMist(null, UP, 0, TINT, 0);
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
        color={LAMP.light}
        // Steeper, so the pool has a middle and an edge rather than being a
        // flat fill out to its own boundary.
        decay={1.75}
        castShadow={false}
        intensity={0}
      />
      <object3D ref={targetRef} />
      {torch.held ? (
        <TorchInTheHand
          torch={torch}
          player={player}
          settings={settings}
          swing={swing}
          leanRef={leanRef}
          closeTo={closeTo}
          body={body}
          material={material}
          handMaterial={handMaterial}
          busy={busy}
          lightRef={lightRef}
          targetRef={targetRef}
        />
      ) : torch.stood ? (
        <TorchStanding stood={torch.stood} settings={settings} ground={ground} body={body} material={material} lightRef={lightRef} targetRef={targetRef} onTouch={onTouch} />
      ) : (
        // On the log where somebody left it, along the grain, slide upwards.
        <mesh
          name="torch-on-the-log"
          geometry={body}
          material={material}
          position={[restPosition[0], restPosition[1] + TORCH_RADIUS, restPosition[2]]}
          rotation={[0, 0.5, 0.35]}
          castShadow
          onClick={(event) => {
            event.stopPropagation();
            onTouch?.('torch');
          }}
        />
      )}
    </group>
  );
}

interface TorchStandingProps {
  stood: StoodTorch;
  settings: RenderSettings;
  ground: (x: number, z: number) => number;
  body: THREE.BufferGeometry;
  material: THREE.Material;
  lightRef: React.RefObject<THREE.SpotLight | null>;
  targetRef: React.RefObject<THREE.Object3D | null>;
  onTouch?: ((id: 'torch') => void) | undefined;
}

/** Where somebody stood it, lit. */
function TorchStanding({ stood, settings, ground, body, material, lightRef, targetRef, onTouch }: TorchStandingProps): React.ReactElement {
  const { x, z, up, yaw, pitch } = stood;
  const y = ground(x, z) + up;
  const glass = useMemo(() => createLensGeometry(), []);
  useEffect(() => () => glass.dispose(), [glass]);
  useFrame(() => {
    const [light, target] = [lightRef.current, targetRef.current];
    if (!light || !target) return;
    const way = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)] as const;
    light.position.set(x + way[0] * TORCH_LENS_M, y + way[1] * TORCH_LENS_M, z + way[2] * TORCH_LENS_M);
    target.position.set(light.position.x + way[0], light.position.y + way[1], light.position.z + way[2]);
    target.updateMatrixWorld();
    light.color.set(LAMP.light);
    light.angle = STOOD.angle;
    light.penumbra = STOOD.penumbra;
    light.distance = STOOD.reachM;
    light.intensity = STOOD.strength * settings.fireBrightness;
    beamInTheMist(light.position, { x: way[0], y: way[1], z: way[2] }, light.angle, light.color, BEAM * 0.5 * settings.fireBrightness);
  });
  return (
    <group name="torch-standing" position={[x, y, z]} rotation={new THREE.Euler(-pitch, Math.PI / 2 - yaw, 0, 'YXZ')}>
      <mesh name="torch-body" geometry={body} material={material} castShadow={false} />
      <mesh name="torch-glass" geometry={glass}>
        <meshBasicMaterial color={LAMP.glass} toneMapped={false} fog={false} />
      </mesh>
      {/* It is as thick as a wrist, and a fingertip is thicker. */}
      <mesh
        name="torch-to-take"
        visible={false}
        {...underAFinger}
        onClick={(event) => {
          event.stopPropagation();
          onTouch?.('torch');
        }}
      >
        <boxGeometry args={[0.16, 0.16, 0.32]} />
      </mesh>
    </group>
  );
}

interface TorchInTheHandProps extends Pick<TorchProps, 'torch' | 'player' | 'settings' | 'swing' | 'leanRef' | 'handMaterial' | 'busy'> {
  closeTo: TorchProps['closeTo'] | undefined;
  body: THREE.BufferGeometry;
  material: THREE.Material;
  lightRef: React.RefObject<THREE.SpotLight | null>;
  targetRef: React.RefObject<THREE.Object3D | null>;
}

/** Mounted when it is picked up, so that this runs after the head has moved and not before. */
function TorchInTheHand({
  torch,
  player,
  settings,
  swing,
  leanRef,
  closeTo,
  body,
  material,
  handMaterial,
  busy,
  lightRef,
  targetRef,
}: TorchInTheHandProps): React.ReactElement {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const heldRef = useRef<THREE.Group>(null);
  const glassRef = useRef<THREE.Mesh>(null);
  /** 1 as it comes up into the picture, 0 once it is there. */
  const raised = useRef(1);
  const hand = useMemo(() => createTorchGripGeometry(TORCH_RADIUS), []);
  const glass = useMemo(() => createLensGeometry(), []);
  useEffect(() => () => [hand, glass].forEach((geometry) => geometry.dispose()), [hand, glass]);

  useFrame((_, delta) => {
    raised.current = settings.reducedMotion ? 0 : raised.current * Math.exp(-6 * Math.min(0.1, delta));
    const held = heldRef.current;
    if (!held) return;
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const lag = swing.current;
    const lean = leanRef.current;
    const close = closeTo?.() ?? null;
    const aims = close?.away ?? LEANING_AIMS_AT_M;
    // Held back from something small, or it would be through the other side of it.
    const reach = THREE.MathUtils.lerp(HELD.reach, Math.min(HELD.reach, aims * 0.34), lean.w);
    // And low enough for the head of it not to be over the foot of that, which may be the last line of what it says.
    const under = close ? (close.foot * (reach + TORCH_LENS_M) + TORCH_HEAD_M) / (1 - TORCH_LENS_M / Math.max(0.2, aims - reach)) : 0;
    const below = HELD.below * (reach / HELD.reach);
    const point = holdPointFor(
      player,
      lag,
      { reach, aside: Math.max(HELD.aside, -reach * wide * 0.72), below: below + Math.max(0, under - below) * lean.w + raised.current * 0.22 },
      player.pitch,
    );
    const [x, y, z] = [point[0] + lean.x, point[1] + lean.y, point[2] + lean.z];
    // At something out in front of the eye, from beside it.
    const eye = { x: player.position.x + lean.x, z: player.position.z + lean.z };
    const yaw = torch.yaw + lag.yaw;
    const out = THREE.MathUtils.lerp(AIMS_AT_M, aims * Math.cos(torch.pitch), lean.w);
    const aimX = eye.x + Math.cos(yaw) * out;
    const aimZ = eye.z + Math.sin(yaw) * out;
    const bearing = Math.atan2(aimZ - z, aimX - x);
    // Level with the view, until what is looked at is nearer than an arm is long and that would light the near side of it.
    const up = eyePosition(player, eyeScratch).y + lean.y + Math.sin(torch.pitch) * aims - y;
    const steep = THREE.MathUtils.lerp(torch.pitch, Math.atan2(up, Math.hypot(aimX - x, aimZ - z)), lean.w);
    const pitch = steep + 0.03 + raised.current * 0.5;
    held.position.set(x, y, z);
    held.rotation.set(-pitch, Math.PI / 2 - bearing, Math.max(-0.2, Math.min(0.2, lag.yaw * 0.7)), 'YXZ');
    held.visible = !busy();

    const light = lightRef.current;
    const target = targetRef.current;
    const lamp = torch.ultraviolet ? ULTRAVIOLET : LAMP;
    if (glassRef.current) {
      glassRef.current.visible = torch.on;
      (glassRef.current.material as THREE.MeshBasicMaterial).color.set(lamp.glass);
    }
    if (!torch.on || !light || !target) return;
    light.color.set(lamp.light);
    const dirX = Math.cos(bearing) * Math.cos(steep);
    const dirY = Math.sin(steep);
    const dirZ = Math.sin(bearing) * Math.cos(steep);
    // Out of the glass, so that it does not light the hand it is in.
    light.position.set(x + dirX * TORCH_LENS_M, y + dirY * TORCH_LENS_M, z + dirZ * TORCH_LENS_M);
    target.position.copy(light.position);
    target.position.x += dirX * torch.rangeM;
    target.position.y += dirY * torch.rangeM;
    target.position.z += dirZ * torch.rangeM;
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
    light.intensity = (torch.ultraviolet ? 46 : 72 + torch.focus * 96) * settings.fireBrightness * (1 - 0.75 * lean.w);
    if (close) {
      // Opened out to take all of it in, and as bright as eyes that near to it would have it.
      const off = Math.max(0.1, close.away - reach - TORCH_LENS_M);
      light.angle = THREE.MathUtils.lerp(light.angle, Math.max(light.angle, Math.atan(close.across / off)), lean.w);
      light.intensity = THREE.MathUtils.lerp(light.intensity, UP_CLOSE * off ** light.decay * settings.fireBrightness, lean.w);
    }
    /*
     * A soft-edged cone. Half a penumbra still left a readable ring on the
     * ground, and a beam with a traceable outline reads as a projected
     * texture rather than as light — which is exactly what it was called.
     * Focusing the beam tightens the edge as well as narrowing it, because
     * that is what focusing a torch does.
     */
    light.penumbra = THREE.MathUtils.lerp(0.92 - torch.focus * 0.24, 1, close ? lean.w : 0);
    beamInTheMist(light.position, { x: dirX, y: dirY, z: dirZ }, light.angle, light.color, torch.ultraviolet ? 0 : BEAM * (1 + torch.focus) * settings.fireBrightness * (1 - 0.75 * lean.w));
  });

  return (
    <group ref={heldRef} name="torch-held">
      <mesh name="hand" geometry={hand} material={handMaterial} castShadow={false} />
      <mesh name="torch-body" geometry={body} material={material} castShadow={false} />
      <mesh ref={glassRef} name="torch-glass" geometry={glass}>
        <meshBasicMaterial color={LAMP.glass} toneMapped={false} fog={false} />
      </mesh>
      <LitInTheHand rig={BEHIND_THE_BEAM} level={(lamp) => (busy() || (lamp === 0 && (!torch.on || torch.ultraviolet)) ? 0 : 1)} />
    </group>
  );
}
