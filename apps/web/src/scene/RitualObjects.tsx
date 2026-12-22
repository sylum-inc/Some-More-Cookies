/**
 * The objects the player handles: the marshmallow on its stick, and the
 * finished sandwich. What it is built on is `Bench.tsx`.
 *
 * The sandwich is the only object rendered at `hero` tier (ARCHITECTURE §4.2):
 * no jitter, no affine swim, larger textures, sheen and frost. The post-pass
 * dither and low-resolution target still apply, which is what keeps it part of
 * the world rather than pasted on top of it.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BiteState, FireState, MarshmallowState, SandwichRecord } from '@somemore/sim';
import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import { createIceCreamTexture, getTexture } from '../render/textures.js';
import { buildSandwichGeometry, sandwichShell } from '../render/geometry.js';
import { overWood } from '../render/firewood.js';
import { createGripGeometry, createStickGeometry, handTexture } from '../render/hand.js';
import { createMarshmallowMesh, turnOverFire } from '../render/marshmallow.js';
import { createTongueGeometry } from './Fire.js';
import { LitInTheHand, ON_THE_SMORE, OVER_THE_FIRE } from './HandLights.js';
import { STICK_REACH } from './roast.js';

// --- Marshmallow on a stick ------------------------------------------------

export interface RoastingStickProps {
  marshmallow: MarshmallowState;
  settings: RenderSettings;
  /** Placed by the world each frame, once the eye is where it is going to be. */
  stickRef: React.RefObject<THREE.Group | null>;
  /** What is in the pit, for something that falls into it to land on. */
  logs: FireState['logs'];
  /** Whose stick it is. Somebody else's comes without our hand on it. */
  ours: boolean;
}

const TONGUES = 9;
/** What holds a stick that is not ours is over there, so it is a longer one. */
const THEIR_STICK = 2.6;
/** Past the far side of the marshmallow, from `createStickGeometry`. */
const POINT = 0.036;

export function RoastingStick({
  marshmallow,
  settings,
  stickRef,
  logs,
  ours,
}: RoastingStickProps): React.ReactElement {
  const onStickRef = useRef<THREE.Group>(null);
  const woodRef = useRef<THREE.Mesh>(null);
  const handRef = useRef<THREE.Mesh>(null);
  const tonguesRef = useRef<THREE.InstancedMesh>(null);
  /** How much of the marshmallow is alight. */
  const alight = useRef(0);
  /** Seconds since it came off the stick. */
  const falling = useRef(0);

  const mesh = useMemo(() => createMarshmallowMesh(marshmallow), [marshmallow]);
  useEffect(() => () => mesh.dispose(), [mesh]);
  const hand = useMemo(() => createGripGeometry(), []);
  const wood = useMemo(() => createStickGeometry(STICK_REACH), []);
  const tongue = useMemo(() => createTongueGeometry(), []);
  useEffect(() => () => [hand, wood, tongue].forEach((geometry) => geometry.dispose()), [hand, wood, tongue]);

  /*
   * What it is coloured with, and what it gives back.
   *
   * The glow is the fire's bounce off the sugar, which a single point light in
   * the pit cannot produce and which is genuinely most of what lights the side
   * of anything held over a campfire that is turned away from it. Without it
   * the night's own blue won, and a marshmallow the model called golden was
   * navy. It is scaled by the fire setting, so a player who has turned the fire
   * down does not get a glowing sweet.
   */
  const marshmallowMaterial = useMemo(
    () =>
      createPs1Material({
        settings,
        tier: 'hero',
        map: mesh.skin,
        roughness: 0.7,
        sheen: 0.6,
        flatShading: false,
        emissive: 0xffffff,
        emissiveMap: mesh.glow,
        emissiveIntensity: 1.05 * settings.fireBrightness,
      }),
    [settings, mesh],
  );
  useEffect(() => () => marshmallowMaterial.dispose(), [marshmallowMaterial]);

  // The fire is on the far side of the hand, so the side of it the player sees
  // gets only what comes back off everything else.
  const handMaterial = useMemo(
    () =>
      createPs1Material({
        settings,
        tier: 'hero',
        map: handTexture(),
        roughness: 1,
        sheen: 0.35,
        vertexColors: true,
        emissive: 0xffb27a,
        emissiveMap: handTexture(),
        emissiveIntensity: 0.3 * settings.fireBrightness,
      }),
    [settings],
  );
  useEffect(() => () => handMaterial.dispose(), [handMaterial]);

  const flameMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        // As the fire's own are, and for the same reason (`Fire.tsx`).
        fog: false,
      }),
    [],
  );
  useEffect(() => () => flameMaterial.dispose(), [flameMaterial]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const seconds = state.clock.elapsedTime;
    const still = settings.reducedMotion;
    mesh.update(marshmallow, still ? 0 : seconds);

    const turn = turnOverFire(marshmallow);
    if (woodRef.current) woodRef.current.rotation.z = turn;
    // Rolling a stick between a thumb and two fingers takes the wrist with it.
    if (handRef.current) handRef.current.rotation.z = Math.sin(turn) * 0.07;

    /*
     * One that has got too soft to stay on. The model leaves it where it was
     * when it let go, because after that it is the fire's: so it is dropped
     * from there onto the coals, while the stick goes on being held.
     */
    const onStick = onStickRef.current;
    const stick = stickRef.current;
    if (onStick && stick) {
      if (marshmallow.fallen) {
        falling.current += delta;
        const { x, y, z } = marshmallow.position;
        const landed = Math.max(0.032, overWood(logs, x, z, marshmallow.radius * 0.55));
        const height = still ? landed : Math.max(landed, y - 4.9 * falling.current ** 2);
        const flat = height <= landed ? 1 : 0;
        stick.updateMatrixWorld();
        onStick.position.copy(stick.worldToLocal(dummy.position.set(x, height, z)));
        onStick.scale.set(1 + flat * 0.24, 1 - flat * 0.4, 1 + flat * 0.1);
      } else {
        falling.current = 0;
        onStick.position.set(0, 0, 0);
        onStick.scale.setScalar(1);
      }
    }

    // Alight, it is a small fire of its own, which is what makes igniting one
    // an event rather than a word in the corner.
    const burning = marshmallow.patches.reduce((total, p) => total + p.aflame, 0) / marshmallow.patches.length;
    const tongues = tonguesRef.current;
    if (tongues) {
      tongues.visible = burning > 0.005;
      if (tongues.visible) {
        for (let i = 0; i < TONGUES; i++) {
          const life = still ? 0.35 : (seconds * (1.1 + (i % 3) * 0.17) + i * 0.377) % 1;
          // Off the top half of it, from one end to the other.
          const round = ((i * 0.618) % 1) * Math.PI;
          const along = (((i * 0.414) % 1) - 0.5) * marshmallow.halfLength * 1.7;
          const from = marshmallow.radius * 0.72;
          const tall = (0.045 + 0.075 * Math.min(1, burning * 2.4)) * (1 - life * 0.55) * (0.8 + ((i * 0.27) % 1) * 0.5);
          dummy.position.set(
            Math.cos(round) * from * (1 - life * 0.6),
            Math.sin(round) * from * 0.7 + life * 0.05 - 0.008,
            along * (1 - life * 0.4),
          );
          dummy.rotation.set(0, i * 1.7, Math.cos(round) * -0.35);
          dummy.scale.set(tall * 0.42, tall, tall * 0.42);
          dummy.updateMatrix();
          tongues.setMatrixAt(i, dummy.matrix);
          tongues.setColorAt(i, tint.setScalar(Math.min(1, burning * 4) * (1 - life) ** 1.1 * 0.85 * settings.fireBrightness));
        }
        tongues.instanceMatrix.needsUpdate = true;
        if (tongues.instanceColor) tongues.instanceColor.needsUpdate = true;
      }
    }
    alight.current = burning * settings.fireBrightness;
  });

  const long = ours ? 1 : THEIR_STICK;
  return (
    <group ref={stickRef} name="roasting-stick">
      {ours && <mesh ref={handRef} name="hand" geometry={hand} material={handMaterial} position={[0, 0, -STICK_REACH]} />}
      <mesh
        ref={woodRef}
        geometry={wood}
        material={handMaterial}
        position={[0, 0, POINT - (STICK_REACH + POINT) * long]}
        scale={[1, 1, long]}
      />
      <group ref={onStickRef}>
        <mesh geometry={mesh.geometry} material={marshmallowMaterial} castShadow />
        <instancedMesh ref={tonguesRef} args={[tongue, flameMaterial, TONGUES]} frustumCulled={false} visible={false} />
        {/* It is small, it is the thing you are looking at, and what it has to
            say is a colour. */}
        <LitInTheHand rig={OVER_THE_FIRE} level={(lamp) => (lamp === 2 ? alight.current : 1)} />
      </group>
    </group>
  );
}

// --- The finished sandwich -------------------------------------------------

export interface SandwichProps {
  sandwich: SandwichRecord;
  bite: BiteState | null;
  settings: RenderSettings;
  position?: [number, number, number];
  /** How many of its bites to show, when that is not all of them yet. */
  bites?: number;
  /** The stack on its own, for a hand that turns it. The lights stay put. */
  turnedRef?: React.RefObject<THREE.Group | null>;
  /** Whether it is the one being looked at, or one that was left somewhere. */
  lit?: boolean;
  onBite?: (position: number) => void;
}

export function Sandwich({
  sandwich,
  bite,
  settings,
  position = [0, 0, 0],
  bites,
  turnedRef,
  lit = true,
  onBite,
}: SandwichProps): React.ReactElement {
  const own = useRef<THREE.Group>(null);
  const stackRef = turnedRef ?? own;
  const frostRef = useRef<THREE.Mesh>(null);

  // Rebuilt whenever a bite changes the geometry — the object really does get
  // smaller (spec deviation D3).
  const bitten = bites ?? bite?.bites;
  const layers = useMemo(
    () => buildSandwichGeometry(sandwich, bite),
    // The count changes on every bite; depths mutate in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sandwich, bitten],
  );
  // What settles on it, over whatever is left of it. These were two boxes a
  // little bigger than the whole s'more, so a pale square of nothing hung
  // round it and stayed there after the corner inside it had been eaten.
  const frosted = useMemo(() => sandwichShell(layers, 0.0007), [layers]);
  const beaded = useMemo(() => sandwichShell(layers, 0.0011), [layers]);

  useEffect(
    () => () => {
      for (const layer of layers) layer.geometry.dispose();
      frosted.dispose();
      beaded.dispose();
    },
    [layers, frosted, beaded],
  );

  const creamTexture = useMemo(
    () =>
      createIceCreamTexture({
        creamColor: sandwich.appearance.creamColor,
        swirlColor: sandwich.appearance.swirlColor,
        swirlStrength: sandwich.appearance.swirlStrength,
        fleckDensity: sandwich.appearance.fleckDensity,
        seed: sandwich.seed,
      }),
    [sandwich],
  );

  const materials = useMemo(() => {
    const a = sandwich.appearance;
    return {
      graham: createPs1Material({
        tier: 'hero',
        settings,
        map: getTexture('graham', { size: 256, seed: sandwich.seed }),
        // Darker than the ice cream on purpose: a baked cookie, not a wafer.
        // The contrast against the pale ice cream is what makes the object
        // read as an ice cream sandwich rather than a bread roll.
        color: 0x8a5a2c,
        roughness: 0.92,
        // Baked, so there is next to no shine in it. With any more the moon
        // turned a cracker pink.
        sheen: 0.1,
      }),
      chocolate: createPs1Material({
        tier: 'hero',
        settings,
        map: getTexture('chocolate', { size: 256, seed: sandwich.seed }),
        // The darkest thing in the stack, and brown. Multiplied by a second
        // brown it was as good as black, and black shows only what falls on it.
        color: 0xb8a090,
        // Chocolate sheen is the fidelity bump's signature: a soft bright edge.
        // Soft, because any glossier and the moon in it was all there was to
        // see: measured on the near side it was (139, 147, 162) with the moon
        // and (50, 30, 23) without, and it went from brown to chrome and back
        // as the wrist moved.
        roughness: 0.68 - a.sheen * 0.1,
        metalness: 0,
        sheen: 0.02 + a.sheen * 0.03,
      }),
      cream: createPs1Material({
        tier: 'hero',
        settings,
        map: creamTexture,
        // Left bright: the ice cream is the lightest element and the one the
        // eye should land on first. High roughness because a specular hotspot
        // on ice cream reads as plastic and blows the colour out to grey.
        roughness: 0.86,
        metalness: 0,
      }),
    };
  }, [sandwich, settings, creamTexture]);

  const frostMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: getTexture('frost', { size: 128, seed: sandwich.seed }),
        transparent: true,
        opacity: sandwich.appearance.frost * 0.6,
        roughness: 0.2,
        depthWrite: false,
      }),
    [sandwich],
  );

  useFrame((state, delta) => {
    if (frostRef.current) {
      // Frost sublimates slowly once it is out in the warm air.
      const material = frostRef.current.material as THREE.MeshStandardMaterial;
      material.opacity = Math.max(0, material.opacity - delta * 0.006);
    }
    void state;
  });

  const handleBite = (event: { stopPropagation: () => void; point: THREE.Vector3 }) => {
    if (!onBite || !stackRef.current) return;
    event.stopPropagation();
    // Which side was clicked becomes which side is bitten.
    const local = stackRef.current.worldToLocal(event.point.clone());
    const angle = Math.atan2(local.z, local.x);
    const normalised = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    onBite(Math.round((normalised / (Math.PI * 2)) * 8) % 8);
  };

  return (
    <group position={position} rotation={[0, 0, sandwich.appearance.lean]} name="sandwich">
      <group ref={stackRef}>
        {layers.map((layer, i) => (
          <mesh
            key={i}
            geometry={layer.geometry}
            material={materials[layer.kind]}
            position={[layer.offsetX, layer.y, layer.offsetZ]}
            castShadow
            receiveShadow
            onClick={onBite ? handleBite : undefined}
          />
        ))}
        {sandwich.appearance.frost > 0.05 && <mesh ref={frostRef} geometry={frosted} material={frostMaterial} />}
        {/* Condensation beads catch the light — small, but it is what makes a
            cold object read as cold rather than merely pale. */}
        {sandwich.appearance.condensation > 0.2 && (
          <mesh geometry={beaded}>
            <meshStandardMaterial
              map={getTexture('beads', { size: 64, seed: sandwich.seed })}
              transparent
              opacity={sandwich.appearance.condensation}
              roughness={0.05}
              metalness={0.3}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>

      {/* Local lighting is part of the fidelity bump (spec §2.1). Without it
          the sandwich reads as a dark silhouette against the fire, which is
          the one thing this object may never be. */}
      {lit && <LitInTheHand rig={ON_THE_SMORE} />}
    </group>
  );
}
