/**
 * The stump, what is on it, and somebody building a s'more there.
 *
 * It is there for the whole visit, with a lantern going once it is dark enough
 * to want one. Where everything goes is `scene/bench.ts`; how it is made is
 * `render/bench.ts`.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { STACK_ORDER, type ComponentKind, type MarshmallowState, type RitualState } from '@somemore/sim';
import {
  BAG_TURN,
  FLAME_UP,
  PLATE_WELL,
  bagTexture,
  benchTexture,
  createBagGeometry,
  createBenchGeometry,
  createCrumbsGeometry,
  createGlobeGeometry,
  createPieceGeometry,
  globeTexture,
  glowTexture,
} from '../render/bench.js';
import { createGripGeometry, createSettingGeometry, createStickGeometry, handTexture } from '../render/hand.js';
import { createMarshmallowMesh } from '../render/marshmallow.js';
import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import {
  PIECE_SIZE,
  STICK_LIES,
  createBenchHand,
  handAway,
  layStick,
  stackOf,
  stepBenchHand,
} from './bench.js';
import { AT_THE_STUMP, LitInTheHand } from './HandLights.js';
import { Moths } from './Moths.js';
import { BAG_AT, BENCH_YAW, LANTERN_AT, LAYOUT } from './layout.js';
import { STICK_REACH } from './roast.js';

type Placed = RitualState['assembly']['components'][number];

/** What everything cut from the bench's own sheet is drawn with. */
export function useBenchMaterial(settings: RenderSettings): THREE.MeshStandardMaterial {
  const material = useMemo(
    () => createPs1Material({ settings, map: benchTexture(), roughness: 0.86, sheen: 0.35, vertexColors: true }),
    [settings],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

function useGeometry<T extends THREE.BufferGeometry>(make: () => T, deps: readonly unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(make, deps);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

/** The one that was roasted, off its stick or on it. */
function Roasted({ marshmallow, settings }: { marshmallow: MarshmallowState; settings: RenderSettings }): React.ReactElement {
  const mesh = useMemo(() => {
    const made = createMarshmallowMesh(marshmallow);
    made.update(marshmallow, 0);
    return made;
  }, [marshmallow]);
  useEffect(() => () => mesh.dispose(), [mesh]);
  const material = useMemo(
    () =>
      createPs1Material({
        settings,
        tier: 'hero',
        map: mesh.skin,
        roughness: 0.7,
        sheen: 0.5,
        flatShading: false,
        emissive: 0xffffff,
        emissiveMap: mesh.glow,
        emissiveIntensity: 0.5 * settings.fireBrightness,
      }),
    [settings, mesh],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={mesh.geometry} material={material} castShadow />;
}

function pieceGeometry(kind: ComponentKind): THREE.BufferGeometry | null {
  if (kind === 'marshmallow') return null;
  return createPieceGeometry(kind === 'chocolate' ? 'chocolate' : 'cracker', PIECE_SIZE[kind]);
}

function Piece({ kind, material }: { kind: ComponentKind; material: THREE.Material }): React.ReactElement | null {
  const geometry = useMemo(() => pieceGeometry(kind), [kind]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry && <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

export interface PlacedStackProps {
  components: readonly Placed[];
  marshmallow: MarshmallowState;
  settings: RenderSettings;
  /** How high its underside is. */
  from?: number;
}

/**
 * The s'more as it has been built, wherever it is now.
 *
 * The same pieces wherever it goes, and the marshmallow that was over the
 * fire, so what comes out of the machine is what went in.
 */
export function PlacedStack({ components, marshmallow, settings, from = 0 }: PlacedStackProps): React.ReactElement {
  const material = useBenchMaterial(settings);
  const pieces = useRef<(THREE.Group | null)[]>([]);
  const since = useRef(0);
  const placed = components.filter((piece) => piece.placed);
  const finished = placed.length === STACK_ORDER.length;
  useFrame((_, delta) => {
    if (finished) since.current += delta;
    stackOf(components, from, settings.reducedMotion, since.current).forEach(({ piece, y, height, drop }, i) => {
      const group = pieces.current[i];
      if (!group) return;
      group.position.set(piece.offset.x, y + drop, piece.offset.z);
      group.rotation.set(piece.tilt, piece.rotation, piece.tilt * 0.5);
      const [w, h, d] = PIECE_SIZE[piece.kind];
      if (piece.kind === 'marshmallow') {
        // Two and a half centimetres round until it is let go of; and what it
        // loses in height it puts out at the sides.
        const flat = height / (marshmallow.radius * 2);
        group.scale.set(flat ** -0.5, flat, flat ** -0.25);
      } else {
        const wide = 1 + piece.squish * 0.12;
        group.scale.set(wide, height / h, wide * (w / d));
      }
    });
  });
  return (
    <group name="placed-stack">
      {placed.map(({ kind }, i) => (
        <group
          key={kind}
          ref={(group) => {
            pieces.current[i] = group;
          }}
        >
          {kind === 'marshmallow' ? (
            <group rotation={[0, STICK_LIES, 0]}>
              <Roasted marshmallow={marshmallow} settings={settings} />
            </group>
          ) : (
            <Piece kind={kind} material={material} />
          )}
        </group>
      ))}
    </group>
  );
}

export interface BenchProps {
  ritual: RitualState;
  settings: RenderSettings;
  /** The bag has been touched. */
  onBag: () => void;
}

export function Bench({ ritual, settings, onBag }: BenchProps): React.ReactElement {
  const material = useBenchMaterial(settings);
  const bench = useGeometry(createBenchGeometry, []);
  const bag = useGeometry(createBagGeometry, []);
  const globe = useGeometry(createGlobeGeometry, []);
  const bagMaterial = useMemo(
    () => createPs1Material({ settings, map: bagTexture(), roughness: 0.6, sheen: 0.7, vertexColors: true }),
    [settings],
  );
  const globeMaterial = useMemo(
    () =>
      createPs1Material({
        settings,
        map: globeTexture(),
        roughness: 0.4,
        sheen: 0.8,
        emissive: 0xffffff,
        emissiveMap: glowTexture(),
        emissiveIntensity: 0,
      }),
    [settings],
  );
  useEffect(() => () => [bagMaterial, globeMaterial].forEach((made) => made.dispose()), [bagMaterial, globeMaterial]);

  const lampRef = useRef<THREE.PointLight>(null);
  const lit = useRef(0);
  const { making, whose } = ritual;
  // Until it has been put in the machine, somebody might still be at it. What nobody is at is still lying there.
  const attended = whose !== 'nobodys' && (making === 'assembling' || (making === 'machine' && !ritual.machine.loaded));
  const laidOut = attended || making === 'assembling';
  const crumbs = Math.round(ritual.assembly.components.reduce((total, piece) => total + piece.crumbs, 0) * 16);
  const crumbsGeometry = useGeometry(() => createCrumbsGeometry(crumbs), [crumbs]);

  useFrame((state, delta) => {
    /*
     * Turned up to work by, and out in the morning.
     *
     * Building a s'more is done with your back to nothing and the fire two
     * metres off, burned down to coals, so without a light of its own the
     * whole of it is black. A lantern is how a campsite does that.
     */
    const dark = 1 - ritual.stargazing.sky.sun.daylight;
    const wanted = dark * (attended ? 1 : 0.42);
    lit.current += (wanted - lit.current) * (1 - Math.exp(-2.2 * delta));
    const seconds = state.clock.elapsedTime;
    const flutter = settings.reducedMotion ? 1 : 1 + 0.035 * Math.sin(seconds * 9.1) + 0.03 * Math.sin(seconds * 23.7 + 1.3);
    if (lampRef.current) lampRef.current.intensity = lit.current * 2.4 * flutter;
    globeMaterial.emissiveIntensity = Math.min(1, lit.current * 1.6) * 1.15 * flutter;
  });

  return (
    <group position={LAYOUT.assemblyTable} rotation={[0, BENCH_YAW, 0]} name="bench">
      <mesh name="stump" geometry={bench} material={material} castShadow receiveShadow />
      <mesh geometry={globe} material={globeMaterial} position={[LANTERN_AT[0], LANTERN_AT[1], LANTERN_AT[2]]} />
      <group position={[LANTERN_AT[0], FLAME_UP, LANTERN_AT[2]]}>
        <Moths environmentId={ritual.options.environmentId} by="lantern" lit={() => lit.current} weather={ritual.weather} settings={settings} />
      </group>
      {/* Beside the glass and not inside it, where the tank under it was all
          it could light. Mounted for good: how many lights there are is in
          every material, and adding one has them all compiled again. */}
      <pointLight
        ref={lampRef}
        position={[LANTERN_AT[0] + 0.05, FLAME_UP + 0.035, LANTERN_AT[2] + 0.05]}
        distance={2.2}
        decay={1.5}
        intensity={0}
        color={0xffc27a}
      />
      <mesh
        name="marshmallow-bag"
        geometry={bag}
        material={bagMaterial}
        position={[BAG_AT[0], BAG_AT[1], BAG_AT[2]]}
        rotation={[0, BAG_TURN, 0]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onBag();
        }}
        onPointerOver={() => {
          if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
        }}
      />
      {crumbs > 0 && <mesh geometry={crumbsGeometry} material={material} />}
      {laidOut && <Building ritual={ritual} settings={settings} material={material} />}
    </group>
  );
}

/** What there is only while a s'more is being built. */
function Building({
  ritual,
  settings,
  material,
}: {
  ritual: RitualState;
  settings: RenderSettings;
  material: THREE.Material;
}): React.ReactElement {
  const { assembly, marshmallow, whose } = ritual;
  /** Whether the hand on them is this player's. Somebody else's pieces come without our arm. */
  const ours = whose === 'ours';
  const size = useThree((state) => state.size);
  const hand = useRef(createBenchHand());
  const pieceRef = useRef<THREE.Group>(null);
  const stickRef = useRef<THREE.Group>(null);
  const gripRef = useRef<THREE.Mesh>(null);
  const onStickRef = useRef<THREE.Group>(null);
  const overRef = useRef<THREE.Group>(null);
  const shapes = useRef<Partial<Record<ComponentKind, THREE.Group | null>>>({});

  const fingers = useGeometry(() => createSettingGeometry(PIECE_SIZE['graham-top'][1]), []);
  const grip = useGeometry(createGripGeometry, []);
  const wood = useGeometry(() => createStickGeometry(STICK_REACH), []);
  const handMaterial = useMemo(
    () => createPs1Material({ settings, tier: 'hero', map: handTexture(), roughness: 1, sheen: 0.35, vertexColors: true }),
    [settings],
  );
  useEffect(() => () => handMaterial.dispose(), [handMaterial]);

  useFrame((_, delta) => {
    const state = hand.current;
    // What was in the hand of somebody who has gone went with them.
    stepBenchHand(state, whose === 'nobodys' ? { ...assembly, heldKind: null } : assembly, settings.reducedMotion, delta);
    const away = handAway(state);
    const skewered = state.kind === 'marshmallow';

    overRef.current?.position.set(state.x + away[0], state.y + away[1], state.z + away[2]);
    const piece = pieceRef.current;
    if (piece) {
      piece.visible = state.out > 0 && !skewered;
      piece.position.set(state.x + away[0], state.y + away[1], state.z + away[2]);
      for (const kind of ['graham-bottom', 'chocolate', 'graham-top'] as const) {
        const shape = shapes.current[kind];
        if (!shape) continue;
        shape.visible = state.holding && state.kind === kind;
        shape.rotation.y = state.turn;
        shape.position.y = PIECE_SIZE[kind][1] / 2;
      }
    }

    // The stick is on the stump until it is wanted, and off it afterwards.
    const stick = stickRef.current;
    const done = assembly.components.some(({ kind }) => kind === 'marshmallow');
    if (stick) {
      const held = skewered && state.out > 0;
      stick.visible = !done || held;
      if (onStickRef.current) onStickRef.current.visible = !done;
      if (gripRef.current) gripRef.current.visible = held && ours;
      layStick(stick, state, held, size.width / size.height);
    }
  });

  return (
    <>
      {/* Finished, it is the player's to pick up: see `Carried`. */}
      {ritual.making === 'assembling' && (
        <PlacedStack components={assembly.components} marshmallow={marshmallow} settings={settings} from={PLATE_WELL} />
      )}
      <group ref={overRef}>
        <LitInTheHand rig={AT_THE_STUMP} level={() => (ours ? hand.current.out : 0)} />
      </group>
      <group ref={pieceRef} visible={false}>
        {(['graham-bottom', 'chocolate', 'graham-top'] as const).map((kind) => (
          <group
            key={kind}
            ref={(group) => {
              shapes.current[kind] = group;
            }}
          >
            <Piece kind={kind} material={material} />
          </group>
        ))}
        {/* The hand is modelled away from whoever it belongs to, which in here
            is the other way. Held by the edge, so it is not in what is under it. */}
        {ours && <mesh name="hand" geometry={fingers} material={handMaterial} position={[0.012, 0, 0]} rotation={[0, Math.PI, 0]} />}
      </group>
      <group ref={stickRef} name="toasted">
        <mesh ref={gripRef} name="hand" geometry={grip} material={handMaterial} position={[0, 0, -STICK_REACH]} />
        <mesh geometry={wood} material={handMaterial} position={[0, 0, -STICK_REACH]} />
        <group ref={onStickRef}>
          <Roasted marshmallow={marshmallow} settings={settings} />
        </group>
      </group>
    </>
  );
}
