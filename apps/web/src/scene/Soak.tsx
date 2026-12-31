/**
 * The box of hot water at Ashfall, as something to get into.
 *
 * How full it is, how hot, whether the plug is in and who is in it are
 * `soak.ts` in the simulation; what moves is `render/soak.ts`; the wood of it is
 * a landmark like any other. This is all of that where it is, and what a press
 * on any of it does: the water is a hand in the water for as long as it is held,
 * the chain is the plug, and the box is getting in.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { TUB, clamp01, inTheTub, putHandIn, steamOff, waterAt, type PlayerState, type RitualState } from '@somemore/sim';
import { ARM_FROM_THE_PALM, createOpenHandGeometry } from '../render/hand.js';
import { landmarkTextures } from '../render/landmarkSheet.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { SmallRings } from '../render/rings.js';
import { LAND } from '../render/skyline.js';
import { OFF_THE_WATER, Plumbing, createKnees, createTubWater, fillTub, slopAt } from '../render/soak.js';
import { createSteamGeometry, createSteamMaterial } from '../render/steam.js';
import { createWaterMaterial, showsBeside, type WaterUniforms } from '../render/water.js';
import { HandInWater, type Dip, type FromTheEye } from './HandInWater.js';
import type { HandRig } from './HandLights.js';
import { canReachTub, roomInTub, seenInTub, sitsIn, toTheSide } from './soak.js';

/** The plug takes this long to come up and over the side, and to go back. */
const PLUG_S = 0.6;
/** A tap is long enough to find out how hot it is. */
const FEELS_FOR_S = 0.95;
/** Over the top of it, the middle of a hand with its fingers in: put in from over the side, and trailed through it. */
const DIPPED_M = 0.004;
const TRAILED_M = 0.016;
/** What there is of a hand below the middle of it. */
const FINGERS_M = 0.05;
/** What comes out of the pipe makes another ring this often. */
const LANDS_EVERY_S = 0.34;
/** Up out of the water as they sit down in it. */
const KNEES_UP_S = 0.7;

const ELBOWS: { readonly within: FromTheEye; readonly beside: FromTheEye } = {
  within: { aside: 0.4, below: 0.2, ahead: 0.16 },
  beside: { aside: 0.4, below: 0.36, ahead: 0.12 },
};

/** +Z is out along the arm and +X to their left. There is a fire three steps off, and the whole sky. */
const BY_THE_FIRE: HandRig = [
  { at: [0.1, 0.22, 0.32], colour: 0xff9a50, strength: 0.26, reach: 1, decay: 1.4 },
  { at: [-0.2, 0.3, -0.2], colour: 0xc4d4ec, strength: 0.12, reach: 0.9, decay: 1.5 },
  { at: [0.3, 0.42, -0.3], colour: 0xffc27a, strength: 0.42, reach: 1.3, decay: 1.4 },
];

export interface SoakProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  /** The campsite's water by night. */
  water: string;
  /** The ground at the front of it. */
  groundY: number;
  handMaterial: THREE.Material;
  /** It has been pressed by somebody who is not near enough to do anything to it. */
  onTouch: (id: string) => void;
  onPlug?: (() => void) | undefined;
  /** Whether there is a hand to put in. */
  canTouch: () => boolean;
  /** What is holding a hand in that is not a finger on the glass. It goes where they are looking. */
  dippingRef?: React.RefObject<number | 'key' | null>;
  /** Written here, so that a hand moved about in the water does not turn their head. */
  grabbedRef?: React.RefObject<string | null>;
  /** Written here: whether that hand is in the picture. */
  upRef: React.RefObject<boolean>;
}

export function Soak({ ritual, player, settings, water, groundY, handMaterial, onTouch, onPlug, canTouch, dippingRef, grabbedRef, upRef }: SoakProps): React.ReactElement | null {
  const soak = ritual.soak!;
  const id = ritual.options.world.soak!.at;

  const made = useMemo(
    () => ({
      top: createTubWater(),
      plumbing: new Plumbing(),
      knees: createKnees(),
      steam: createSteamGeometry(OFF_THE_WATER),
      // With a sleeve pushed up it, and with nothing on it at all.
      hands: [createOpenHandGeometry(0.24), createOpenHandGeometry(0.62)],
      rings: new SmallRings('tub-rings', 9),
    }),
    [],
  );
  useEffect(() => () => [made.top, made.plumbing, made.knees, made.steam, made.rings, ...made.hands].forEach((each) => each.dispose()), [made]);

  /** How much of it there is, and its own ripples: whatever the lake is doing, this is a box. */
  const much = useMemo(() => ({ value: 1 }), []);
  const ripple = useMemo(() => ({ value: new THREE.Vector4(0.02, 0, 0, 0) }), []);
  const materials = useMemo(() => {
    const top = createWaterMaterial(settings, 'hot-spring', 0.8, water, ripple, 4);
    (top.userData['water'] as WaterUniforms).uGlaze.value = 0.5;
    const { map, glow } = landmarkTextures();
    return {
      top,
      metal: createPs1Material({ settings, map, emissiveMap: glow, emissive: 0xffffff, roughness: 0.5, sheen: 0.4, vertexColors: true }),
      steam: createSteamMaterial(much),
    };
  }, [settings, water, ripple, much]);
  useEffect(
    () => () => {
      for (const own of [materials.top, materials.metal]) releasePs1Material(own);
      for (const own of [materials.top, materials.metal, materials.steam]) own.dispose();
    },
    [materials],
  );

  const steam = useRef<THREE.Mesh>(null);
  const knees = useRef<THREE.Mesh>(null);
  const now = useRef({ out: soak.plugged ? 0 : 1, up: 0, sinceLanded: 0 });

  // --- A hand in it ------------------------------------------------------
  const finger = useRef<number | null>(null);
  const byKey = useRef(false);
  /** Let go of, and staying in until it has found out what it went in for. */
  const letGo = useRef(false);
  const ahead = useMemo(() => new THREE.Vector3(), []);
  const reachIn = (from: THREE.Vector3, along: THREE.Vector3, aimed = true): boolean => {
    if (!canTouch() || !canReachTub(soak, player)) return false;
    const at = seenInTub(soak, player, groundY, from, along, aimed);
    letGo.current = false;
    return at !== null && putHandIn(soak, at);
  };
  const takeOut = (): void => {
    finger.current = null;
    if (grabbedRef?.current === id) grabbedRef.current = null;
    letGo.current = true;
  };
  useEffect(
    () => () => {
      if (grabbedRef?.current === id) grabbedRef.current = null;
      putHandIn(soak, null);
    },
    [soak, id, grabbedRef],
  );
  const cursor = {
    onPointerOver: () => {
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      document.body.style.cursor = 'auto';
    },
  };
  const onTheWater: Partial<Record<`on${string}`, (event: ThreeEvent<PointerEvent>) => void>> = {
    ...cursor,
    onPointerDown: (event) => {
      if (finger.current !== null) return;
      if (!reachIn(event.ray.origin, event.ray.direction)) return;
      event.stopPropagation();
      finger.current = event.pointerId;
      if (grabbedRef) grabbedRef.current = id;
      try {
        (event.target as Element | null)?.setPointerCapture(event.pointerId);
      } catch {
        /* Older Safari. It still follows while it is over the water. */
      }
    },
    onPointerMove: (event) => {
      if (finger.current !== event.pointerId) return;
      event.stopPropagation();
      // Let go of somewhere this never heard about.
      if (event.buttons === 0 && event.pointerType === 'mouse') takeOut();
      else reachIn(event.ray.origin, event.ray.direction);
    },
    onPointerUp: (event) => {
      if (finger.current !== event.pointerId) return;
      event.stopPropagation();
      takeOut();
    },
    onLostPointerCapture: () => {
      if (finger.current !== null) takeOut();
    },
    onClick: (event) => {
      event.stopPropagation();
      if (!canReachTub(soak, player)) onTouch(id);
    },
  };
  const onTheChain = {
    ...cursor,
    onClick: (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();
      if (canReachTub(soak, player) && canTouch()) onPlug?.();
      else onTouch(id);
    },
  };

  const dip = useMemo(
    (): Dip => ({
      wanted: (out) => {
        if (!soak.hand) return false;
        const { x, z } = inTheTub(soak, soak.hand.x, soak.hand.z);
        // Not through the boards, when there is not much in it.
        out.set(x, groundY + Math.max(TUB.floorM + FINGERS_M, waterAt(soak.level) + (soak.within ? TRAILED_M : DIPPED_M)), z);
        return true;
      },
      waterY: () => groundY + waterAt(soak.level),
      below: FINGERS_M,
      toEdge: (x, z, ax, az) => (sitsIn(ritual, player) ? null : toTheSide(soak, x, z, ax, az)),
      room: (x, z) => roomInTub(soak, x, z),
      clearY: () => groundY + TUB.highM + 0.09,
      elbow: () => (sitsIn(ritual, player) ? ELBOWS.within : ELBOWS.beside),
    }),
    [soak, ritual, player, groundY],
  );

  useFrame(({ camera, clock }, delta) => {
    const dt = Math.min(0.1, delta);
    const { weather, fire } = ritual;
    const still = settings.reducedMotion;
    if (finger.current === null) {
      if ((dippingRef?.current ?? null) !== null) {
        byKey.current = true;
        reachIn(camera.position, camera.getWorldDirection(ahead), false);
      } else if (byKey.current) {
        byKey.current = false;
        letGo.current = true;
      }
    }
    if (letGo.current && (soak.hand === null || soak.within || soak.handS > FEELS_FOR_S || !canReachTub(soak, player))) {
      letGo.current = false;
      putHandIn(soak, null);
    }

    const seconds = still ? 0 : Math.floor(clock.elapsedTime * 12) / 12;
    const stir = still ? 0 : soak.stir;
    fillTub(made.top, soak.level, stir, seconds);
    ripple.value.set(0.045 + 0.1 * stir + 0.01 * Math.max(0, weather.windSpeed - 2), 0, seconds, Math.min(1, weather.precipitation * 1.3));
    const { uFireOn, uFlame } = materials.top.userData['water'] as WaterUniforms;
    const burning = clamp01(fire.flame) * settings.fireBrightness;
    uFlame.value.set(0.08, 0.35 + fire.flameHeight, 0.34, clamp01(burning * 1.6));
    uFireOn.value.set(1.3 * burning * showsBeside(LAND), 0.9);

    const to = soak.plugged ? 0 : 1;
    now.current.out = still ? to : now.current.out + Math.sign(to - now.current.out) * Math.min(Math.abs(to - now.current.out), dt / PLUG_S);
    const k = now.current.out;
    made.plumbing.set(k * k * (3 - 2 * k), waterAt(soak.level), still ? 0 : Math.floor(clock.elapsedTime * 12) % 24);

    much.value = steamOff(soak, weather.temperatureC);
    if (steam.current) steam.current.position.y = waterAt(soak.level) - 0.02;

    const inIt = sitsIn(ritual, player) && player.seated;
    now.current.up = still ? (inIt ? 1 : 0) : clamp01(now.current.up + ((inIt ? 1 : -1) * dt) / KNEES_UP_S);
    if (knees.current) {
      knees.current.visible = now.current.up > 0;
      knees.current.position.y = -0.3 * (1 - now.current.up) ** 2;
    }

    now.current.sinceLanded += dt;
    if (now.current.sinceLanded > LANDS_EVERY_S && !still) {
      now.current.sinceLanded = 0;
      const { x, z } = inTheTub(soak, TUB.pipe.x, TUB.pipe.z);
      made.rings.drop(x, z, 0.55, roomInTub(soak, x, z));
    }
    made.rings.step(dt, groundY + waterAt(soak.level) + slopAt(stir, 0.4, seconds), ritual.stargazing.sky.sun.daylight);
  });

  return (
    <>
      <group position={[soak.x, groundY, soak.z]} rotation={[0, Math.PI / 2 - soak.rotation, 0]}>
        <group position={[0, 0, -TUB.behindM]}>
          <mesh name="tub-water" geometry={made.top} material={materials.top} position={[0, TUB.floorM, 0]} renderOrder={1} {...onTheWater} />
          <mesh name="tub-plumbing" geometry={made.plumbing.geometry} material={materials.metal} receiveShadow />
          <mesh ref={knees} name="tub-knees" geometry={made.knees} material={handMaterial} visible={false} />
          <mesh ref={steam} name="tub-steam" geometry={made.steam} material={materials.steam} frustumCulled={false} renderOrder={3} />
          {/* Something as thin as a chain is not something a finger can hit. */}
          <mesh name="tub-chain" visible={false} position={[TUB.drain.x, 0.5, TUB.deepM / 2 + 0.01]} {...onTheChain}>
            <boxGeometry args={[0.2, 0.52, 0.17]} />
          </mesh>
        </group>
      </group>
      <HandInWater
        name="tub-hand"
        dip={dip}
        hands={made.hands}
        which={() => (sitsIn(ritual, player) ? 1 : 0)}
        arm={ARM_FROM_THE_PALM}
        rig={BY_THE_FIRE}
        lit={(lamp) => (lamp === 0 ? clamp01(ritual.fire.flame) : lamp === 1 || (ritual.torch.held && ritual.torch.on) ? 1 : 0)}
        rings={made.rings}
        player={player}
        settings={settings}
        material={handMaterial}
        upRef={upRef}
      />
      <primitive object={made.rings.mesh} />
    </>
  );
}
