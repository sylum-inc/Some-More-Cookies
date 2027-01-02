/**
 * The sheet on the clothesline at Pine Hollow, and what comes to it.
 *
 * Who is on it, what they are doing and what they make of a finger are
 * `mothsheet.ts` in the simulation; what all of that looks like is
 * `render/mothsheet.ts`; the poles and the stump are a landmark like any other,
 * and the light behind it is their own torch (`Torch.tsx`). This is the cloth
 * where it hangs, and what a press on it does: from across the clearing it is
 * the way over there, from beside it whatever there is to do next, and from
 * right up at it the end of a finger, for as long as it is held.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SHEET, intoFrame, outOfFrame, putFingerTo, type PlayerState, type RitualState } from '@somemore/sim';
import { ARM_FROM_THE_FINGER, createPointingGeometry } from '../render/hand.js';
import { TORCH_LENS_M } from '../render/kit.js';
import { MothSheetView, mothSheetTexture } from '../render/mothsheet.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { Point } from '../render/tubes.js';
import { HandInWater, type Dip, type FromTheEye } from './HandInWater.js';
import type { HandRig } from './HandLights.js';
import { useHeldFinger } from './heldFinger.js';
import { hasAnswered, isTooLight, seenOnSheet, sheetId } from './mothsheet.js';

const ELBOW: FromTheEye = { aside: 0.36, below: 0.46, ahead: -0.02 };
/** The end of a finger is this far off the middle of the cloth. */
const TOUCHES_M = 0.012;

/**
 * A lit sheet is a lamp as big as a door, and it is on the ground in front of
 * it, the poles, and the nearest of the trees. A little way out from the cloth,
 * which is lit from the back and wants none of this. It is there from the start
 * at nothing: see the note about that in `Torch.tsx`.
 */
const GIVES = { strength: 4.4, reachM: 7.5, decay: 1.5, up: 1.18, offM: 0.34 };

/**
 * Where something stands on that finger, in the hand's own terms: past the
 * middle joint of it, facing the end. See `pointing` in `render/hand.ts`, whose
 * right is the scene's left.
 */
const ON_THE_FINGER = { at: new THREE.Vector3(-0.002, 0.044, -0.046), along: new THREE.Vector3(0, -0.26, 0.966), off: new THREE.Vector3(0, 0.966, 0.26) };

/**
 * +Z is out along the arm and +X to their left. A yard of lit cloth, straight
 * ahead, and the night behind them.
 *
 * The first is that cloth, and it is over the hand and not past the end of it:
 * an arm comes up to this from the elbow, and past the end of one is through the
 * sheet, where a lamp is a white patch on it a hand's breadth across.
 */
const BY_THE_SHEET: HandRig = [
  { at: [0.06, 0.3, 0.02], colour: 0xffe2b0, strength: 0.6, reach: 0.9, decay: 1.4 },
  // By their eye. Any nearer to the cloth than that, and it is a spot on it.
  { at: [-0.1, 0.16, -0.5], colour: 0xc4d4ec, strength: 0.2, reach: 1.3, decay: 1.5 },
  { at: [0.3, 0.42, -0.3], colour: 0xffc27a, strength: 0.42, reach: 1.3, decay: 1.4 },
];

export interface MothSheetProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  /** How high the ground is. */
  ground: (x: number, z: number) => number;
  handMaterial: THREE.Material;
  /** It has been pressed by somebody who is not right up at it. */
  onTouch: (id: string) => void;
  /** Whether there is a hand to touch it with. */
  canTouch: () => boolean;
  dippingRef?: React.RefObject<number | 'key' | null> | undefined;
  grabbedRef?: React.RefObject<string | null> | undefined;
  /** Written here: whether that hand is in the picture. */
  upRef: React.RefObject<boolean>;
}

export function MothSheet({ ritual, player, settings, ground, handMaterial, onTouch, canTouch, dippingRef, grabbedRef, upRef }: MothSheetProps): React.ReactElement {
  const sheet = ritual.mothSheet!;
  const id = sheetId(ritual)!;
  const groundY = useMemo(() => ground(sheet.x, sheet.z), [ground, sheet]);

  const view = useMemo(() => new MothSheetView(), []);
  const hands = useMemo(() => [createPointingGeometry()], []);
  useEffect(() => () => [view, ...hands].forEach((each) => each.dispose()), [view, hands]);
  /*
   * Neither the cloth nor a wing is as flat as its triangles are, and both are
   * lit from whichever side the light is, which is a kind of material of its own.
   * Every kind in the first picture is another to wait for, so while it is folded
   * over the end of the line it is made of what the poles are.
   */
  const made = useMemo(() => {
    const cloth = { settings, map: mothSheetTexture(), roughness: 1, sheen: 0.2, vertexColors: true };
    return { folded: createPs1Material(cloth), hung: createPs1Material({ ...cloth, flatShading: false }) };
  }, [settings]);
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    // Before anybody could have walked over there and hung it, so that it does not stick on the way down.
    const later = window.setTimeout(() => void gl.compileAsync(new THREE.Mesh(view.geometry, made.hung), camera, scene).catch(() => undefined), 3000);
    return () => {
      window.clearTimeout(later);
      for (const material of Object.values(made)) {
        releasePs1Material(material);
        material.dispose();
      }
    };
  }, [made, view, gl, camera, scene]);

  /** Where the glass of the torch is when it is on the stump, in the sheet's own frame. */
  const lamp = useMemo((): Point => {
    const { x, z, up, yaw, pitch } = sheet.stand;
    const along = intoFrame(sheet.rotation, Math.cos(yaw), Math.sin(yaw));
    const level = Math.cos(pitch) * TORCH_LENS_M;
    return [SHEET.lamp.x + along.x * level, ground(x, z) - groundY + up + Math.sin(pitch) * TORCH_LENS_M, SHEET.lamp.z + along.z * level];
  }, [sheet, ground, groundY]);

  const frame = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const cloth = useRef<THREE.Mesh>(null);
  const hand = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  /** Let go of, and staying where it is until whoever is there has made up their mind about it. A tap is not as long as that. */
  const letGo = useRef(false);
  const finger = useHeldFinger({
    id: () => id,
    reach: (from, along, aimed) => {
      if (!canTouch() || !sheet.close) return false;
      letGo.current = false;
      return putFingerTo(sheet, seenOnSheet(sheet, groundY, from, along, aimed));
    },
    letGo: () => {
      letGo.current = true;
    },
    press: () => {
      if (!sheet.close) onTouch(id);
    },
    dippingRef,
    grabbedRef,
  });

  const dip = useMemo(
    (): Dip => ({
      wanted: (out) => {
        if (!sheet.finger) return false;
        const { x, z } = outOfFrame(sheet, sheet.finger.x, SHEET.z + TOUCHES_M);
        out.set(x, groundY + sheet.finger.up, z);
        return true;
      },
      elbow: () => ELBOW,
    }),
    [sheet, groundY],
  );

  const scratch = useMemo(() => ({ at: new THREE.Vector3(), along: new THREE.Vector3(), off: new THREE.Vector3() }), []);
  const folded = useRef(false);
  useFrame(({ camera, clock }) => {
    finger.step(camera);
    if (letGo.current && hasAnswered(sheet)) {
      letGo.current = false;
      putFingerTo(sheet, null);
    }
    const { hung } = sheet;
    const glows = sheet.lit && !isTooLight(ritual);
    if (light.current) light.current.intensity = glows ? GIVES.strength * settings.fireBrightness : 0;
    // Over the end of the line it does nothing, and does not need working out twice.
    if (hung === 0 && folded.current) return;
    folded.current = hung === 0;
    if (mesh.current) mesh.current.material = hung === 0 ? made.folded : made.hung;
    if (cloth.current) {
      const { halfM, topM, hemM } = SHEET;
      const [wide, long] = hung < 1 ? [0.5, 0.66] : [halfM * 2, topM - hemM];
      cloth.current.scale.set(wide, long, 1);
      cloth.current.position.set(hung < 1 ? -halfM + wide / 2 : 0, topM + 0.04 - long / 2, SHEET.z);
    }
    let stands: { at: Point; along: Point; off: Point } | null = null;
    if (hand.current?.visible && frame.current) {
      const { at, along, off } = scratch;
      frame.current.worldToLocal(hand.current.localToWorld(at.copy(ON_THE_FINGER.at)));
      const turn = frame.current.quaternion.clone().invert().multiply(hand.current.quaternion);
      along.copy(ON_THE_FINGER.along).applyQuaternion(turn);
      off.copy(ON_THE_FINGER.off).applyQuaternion(turn);
      stands = { at: at.toArray(), along: along.toArray(), off: off.toArray() };
    }
    view.draw(sheet, {
      seconds: Math.floor(clock.elapsedTime * 24) / 24,
      wind: ritual.weather.windSpeed,
      lamp: glows ? lamp : null,
      finger: stands,
      fromM: Math.hypot(camera.position.x - sheet.x, camera.position.z - sheet.z),
      still: settings.reducedMotion,
    });
  });

  return (
    <>
      <group ref={frame} position={[sheet.x, groundY, sheet.z]} rotation={[0, Math.PI / 2 - sheet.rotation, 0]}>
        <mesh ref={mesh} name="moth-sheet" geometry={view.geometry} material={made.folded} castShadow />
        {/* Something to press that does not change shape every time it is drawn. */}
        <mesh ref={cloth} name="moth-sheet-cloth" visible={false} {...finger.onIt}>
          <boxGeometry args={[1, 1, 0.05]} />
        </mesh>
        <pointLight ref={light} position={[0, GIVES.up, SHEET.z + GIVES.offM]} color={0xffe4ba} intensity={0} distance={GIVES.reachM} decay={GIVES.decay} />
      </group>
      <HandInWater
        name="sheet-hand"
        dip={dip}
        hands={hands}
        arm={ARM_FROM_THE_FINGER}
        rig={BY_THE_SHEET}
        lit={(which) => (which === 0 ? Number(sheet.lit) : which === 1 || (ritual.torch.held && ritual.torch.on) ? 1 : 0)}
        frameRef={hand}
        player={player}
        settings={settings}
        material={handMaterial}
        upRef={upRef}
      />
    </>
  );
}
