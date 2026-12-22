/**
 * The water's edge.
 *
 * Everything to do with the water lives here, because at a campsite everything
 * to do with the water lives in one place: the surface, the rings a thing
 * makes when it touches it, the stones lying about to throw, the one in the
 * air, and the rod somebody left leaning on a log.
 *
 * Rendered only where the environment manifest actually has water — several
 * campsites are a salt flat, a mesa or a rail siding, and at those this
 * component returns nothing at all rather than an empty pond.
 *
 * Draw calls are the constraint here (ARCHITECTURE §10 budgets 120 and the
 * arrival frame is already at the ceiling), so the loose stones and the
 * ripples are each one `InstancedMesh` rather than one object apiece, and the
 * rod, the line and the float only exist while the rod is in somebody's hands.
 *
 * The surface is the size and the shape of the water the catalogue declares,
 * turned to lie along its bank, and what it looks like is `render/water.ts`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { meshKey } from './meshKey.js';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  clamp01,
  creekWander,
  ripplePresence,
  terrainHeight,
  waveHeight,
  type RitualState,
  type WalkableWorld,
  type WaterState,
} from '@somemore/sim';
import { createPs1Material, releasePs1Material, type QualityTier, type RenderSettings } from '../render/ps1.js';
import { creekLines } from '../render/geometry.js';
import { BED } from '../render/outskirts.js';
import { LAND } from '../render/skyline.js';
import { getTexture } from '../render/textures.js';
import { WATER, createWaterMaterial, showsBeside, stirWater, type WaterUniforms } from '../render/water.js';
import { rockOf, stoneColour } from './stones.js';

/**
 * How much of the surface is drawn, and how finely.
 *
 * A creek is as wide as its file says and goes off along its bank into the
 * trees, in half-metre squares, which are also the squares the fire's light
 * lies on it in.
 *
 * Open water goes on to the horizon. It used to stop fifty-six metres out,
 * where the fog had it, and when the fog was let go of there was the bottom of
 * the lake, dry and speckled, from there to the far shore. The painted far
 * shore (`skylines.ts`) takes over at `OPEN_WATER_M`. The squares are small at
 * the edge, where the bed comes up through it, and large where there is
 * nothing to see in one but sky.
 */
export const OPEN_WATER_M = 172;
/**
 * Water narrower than this is a channel with two banks rather than open water.
 * Same threshold `basinFor` uses to decide whether to cut a far bank into the
 * terrain, and it has to stay the same threshold: a surface that thinks it is
 * a lake sitting in a bed that thinks it is a creek is the old defect again.
 */
const CHANNEL_WIDTH_M = 8;
/** Ripple rings drawn at once. Matches the model's own bound. */
const RIPPLE_POOL = 12;
/** Loose stones drawn on the shingle. */
const STONE_POOL = 5;
/**
 * How fine the surface is on each tier.
 *
 * What it looks like is worked out for every pixel. The grid only carries the
 * wavelets a skipped stone comes off, which is the right thing to lose first.
 */
const SURFACE_DETAIL: Record<QualityTier, number> = { low: 0.55, mid: 1, high: 1 };

/** Where the lines of the grid go: `step` apart to begin with, and further apart as they go out to `to`. */
function spreading(from: number, to: number, step: number, grow: number, widest: number, thenGrow: number, thenFrom: number): number[] {
  const lines = [from];
  let at = from;
  let next = step;
  while (at < to) {
    at = Math.min(to, at + next);
    lines.push(at);
    next = at > thenFrom ? next * thenGrow : Math.min(widest, next * grow);
  }
  return lines;
}

export interface WaterPlan {
  /** Where the lines are along the bank, and out from the middle of the surface. */
  readonly alongs: readonly number[];
  readonly acrosses: readonly number[];
  readonly alongSegments: number;
  readonly acrossSegments: number;
  /** Metres from the fire to the middle of it: a creek's middle, or a lake's edge. */
  readonly centreM: number;
}

/** The size and the shape of the water a campsite says it has. */
export function planWater(widthM: number, distanceM: number, quality: QualityTier): WaterPlan {
  const detail = SURFACE_DETAIL[quality];
  const alongs: number[] = [];
  const acrosses: number[] = [];
  let centreM = distanceM;
  if (widthM < CHANNEL_WIDTH_M) {
    // Bank to bank and a little under each, so that the edge of it is the ground's.
    const half = Math.max(0.8, widthM / 2);
    const wide = half * 2.4;
    const rows = Math.max(4, Math.round(Math.max(6, wide * 2.5) * detail));
    alongs.push(...creekLines(0.57 / detail));
    for (let i = 0; i <= rows; i++) acrosses.push((i / rows - 0.5) * wide);
    centreM += half;
  } else {
    acrosses.push(...spreading(-1.5, OPEN_WATER_M - distanceM, 0.5 / detail, 1.12, 1.9 / detail, 1.5, 32));
    const side = spreading(0, OPEN_WATER_M, 1.9 / detail, 1, 1.9 / detail, 1.6, 24);
    for (let i = side.length - 1; i > 0; i--) alongs.push(-side[i]!);
    alongs.push(...side);
  }
  return { alongs, acrosses, alongSegments: alongs.length - 1, acrossSegments: acrosses.length - 1, centreM };
}

/** The surface itself, lying flat: +X along the bank, +Z out from it. `bed` is how deep it is there. */
export function layWater(plan: WaterPlan, bed: (along: number, out: number) => number, wander: (along: number) => number = () => 0): THREE.BufferGeometry {
  const positions: number[] = [];
  const depths: number[] = [];
  const index: number[] = [];
  for (const line of plan.acrosses) {
    for (const along of plan.alongs) {
      const out = line + wander(along);
      positions.push(along, 0, out);
      depths.push(bed(along, out));
    }
  }
  const across = plan.alongs.length;
  for (let row = 0; row < plan.acrossSegments; row++) {
    for (let column = 0; column < plan.alongSegments; column++) {
      const a = row * across + column;
      index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('aBed', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(index);
  return geometry;
}

/** Wet stones along the bank. One `InstancedMesh`, so one draw call. */
const BANK_POOL: Record<QualityTier, number> = { low: 14, mid: 46, high: 70 };

export interface ShoreProps {
  ritual: RitualState;
  settings: RenderSettings;
  walkable: WalkableWorld;
  /** Water tint from the environment's night palette, if it has one. */
  waterColour?: string | null;
  /** Which campsite this is, for what its stones are made of. */
  environmentId?: string | undefined;
  /** Scales the bank's stone count. Absent means the middle tier. */
  quality?: QualityTier;
  /** The stones or the rod, tapped. Gated by reach in the world, not here. */
  onTouch?: (id: 'stones' | 'rod') => void;
}

export function Shore({
  ritual,
  settings,
  walkable,
  waterColour,
  environmentId,
  quality = 'mid',
  onTouch,
}: ShoreProps): React.ReactElement | null {
  const water = ritual.water;

  const surfaceRef = useRef<THREE.Mesh>(null);
  const rippleRef = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  const bankRef = useRef<THREE.InstancedMesh>(null);
  const flyingRef = useRef<THREE.Mesh>(null);
  const floatRef = useRef<THREE.Mesh>(null);
  const lineRef = useRef<THREE.LineSegments>(null);
  const rodRef = useRef<THREE.Group>(null);

  /**
   * The surface: a mirror along itself and a window from above. See `render/water.ts`.
   *
   * It has no brightness of its own to set. It was once lit by a number that
   * followed the moon, because nothing out at the shore lights it, and that is
   * true: what is bright about water is what it is reflecting.
   */
  const spec = water?.spec;
  const surfaceMaterial = useMemo(
    () => createWaterMaterial(settings, spec?.kind ?? 'none', spec?.clarity ?? 1, waterColour ?? '#16242c'),
    [settings, spec, waterColour],
  );
  useEffect(
    () => () => {
      releasePs1Material(surfaceMaterial);
      surfaceMaterial.dispose();
    },
    [surfaceMaterial],
  );

  /** What the campsite's rock is, and what is left of it when water has had it. */
  const rock = rockOf(environmentId);
  const shingleMaterial = useMemo(
    () => createPs1Material({ settings, map: getTexture('stone', { size: 64 }), roughness: 1 }),
    [settings],
  );
  /** The same, darker and shinier, because it is wet: what reads as a waterline from eight metres off. */
  const wetMaterial = useMemo(
    () => createPs1Material({ settings, map: getTexture('stone', { size: 64 }), roughness: 0.42 }),
    [settings],
  );

  /**
   * How big the water is, where it is, and how deep.
   *
   * `basinFor` cuts the bed: open water is everything past `distanceM`, and a
   * channel runs from `distanceM` to `distanceM + widthM` with a far bank. The
   * surface has to be the same shape as the bed it sits in. It was once a slab
   * seventy metres across whatever the catalogue said, and at a two-metre creek
   * sixty-eight of those were water laid over the hillside behind it.
   */
  const plan = useMemo(
    () => (water ? planWater(water.spec.widthM, water.shore.distanceM, quality) : null),
    [water, quality],
  );

  /**
   * The surface mesh, displaced per frame from the simulation's own
   * `waveHeight`, so the wavelet a stone comes off is one that is there.
   */
  const surfaceGeometry = useMemo(() => {
    if (!plan || !water) return new THREE.BufferGeometry();
    const { bearing, surfaceY } = water.shore;
    const cos = Math.cos(bearing);
    const sin = Math.sin(bearing);
    return layWater(plan, (along, out) => {
      const x = cos * (plan.centreM + out) + sin * along;
      const z = sin * (plan.centreM + out) - cos * along;
      return surfaceY - terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin);
      // Its own +X runs along the bank the other way.
    }, walkable.basin?.halfWidthM === undefined ? undefined : (along) => creekWander(-along));
  }, [plan, water, walkable]);
  useEffect(() => () => surfaceGeometry.dispose(), [surfaceGeometry]);

  const rippleGeometry = useMemo(() => new THREE.RingGeometry(0.85, 1, 14), []);
  useEffect(() => () => rippleGeometry.dispose(), [rippleGeometry]);
  const rippleMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    [],
  );

  const stoneGeometry = useMemo(() => new THREE.DodecahedronGeometry(0.05, 0), []);
  /** Rounded, and wider than it is high. Twenty faces, each with a little of its own to it. */
  const cobbleGeometry = useMemo(() => new THREE.IcosahedronGeometry(1, 0).scale(1, 0.62, 0.84), []);
  useEffect(() => () => cobbleGeometry.dispose(), [cobbleGeometry]);
  useEffect(() => () => stoneGeometry.dispose(), [stoneGeometry]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const rippleColour = useMemo(() => new THREE.Color(), []);

  /** Where the shore is, in world space. */
  const shore = useMemo(() => {
    if (!water) return null;
    const cos = Math.cos(water.shore.bearing);
    const sin = Math.sin(water.shore.bearing);
    return {
      cos,
      sin,
      x: cos * water.shore.distanceM,
      z: sin * water.shore.distanceM,
      surfaceY: water.shore.surfaceY,
    };
  }, [water]);

  // The loose stones are laid out once: the same handful on every visit, in
  // the same places, because that is what a shore is.
  const stoneKey = meshKey(stoneGeometry, shingleMaterial, STONE_POOL);
  useLayoutEffect(() => {
    const mesh = stoneRef.current;
    if (!mesh || !water || !shore) return;
    for (let i = 0; i < STONE_POOL; i++) {
      const spread = (i - (STONE_POOL - 1) / 2) * 0.34;
      const x = shore.x - shore.sin * spread - shore.cos * 0.55;
      const z = shore.z + shore.cos * spread - shore.sin * 0.55;
      dummy.position.set(x, terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin) + 0.03, z);
      dummy.rotation.set(i * 0.7, i * 1.3, i * 0.4);
      dummy.scale.setScalar(0.8 + (i % 3) * 0.22);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [water, shore, walkable, dummy, stoneKey]);

  /**
   * The bank.
   *
   * Cobbles along the waterline, both waterlines where there are two, so that
   * it is an irregular line and not a ruled one. Most are the size of a fist
   * and a few of a loaf, they lie thickest at the edge, and about a third are
   * in the water. The same ones on every visit.
   */
  const bankKey = meshKey(cobbleGeometry, wetMaterial, BANK_POOL.high);
  useLayoutEffect(() => {
    const mesh = bankRef.current;
    if (!mesh || !water || !shore || !plan) return;
    const count = BANK_POOL[quality];
    const channel = water.spec.widthM < CHANNEL_WIDTH_M;
    const width = channel ? Math.max(1.6, water.spec.widthM) : 0;
    for (let i = 0; i < count; i++) {
      const lot = (n: number): number => hash01(water.seed, i * 7 + n);
      const far = channel && i % 5 > 2;
      // Down the bank, thickest near the point the player comes to.
      const spread = Math.sign(lot(1) - 0.5) * Math.abs(lot(1) * 2 - 1) ** 1.4 * (channel ? 15 : 22);
      // Either side of the line itself, and where that is on a beach is where the ground gets down to it.
      const line = channel ? (far ? width : 0) + creekWander(spread) : 1.5;
      const out = water.shore.distanceM + line + (lot(2) - 0.5) * (channel ? 0.7 : 2.6);
      const x = shore.cos * out - shore.sin * spread;
      const z = shore.sin * out + shore.cos * spread;
      const size = 0.035 + 0.15 * lot(3) ** 3;
      dummy.position.set(x, terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin) + size * 0.62 * (0.1 + 0.5 * lot(4)), z);
      dummy.rotation.set((lot(5) - 0.5) * 0.7, lot(6) * 6.28, (lot(7) - 0.5) * 0.7);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, rippleColour.setScalar(0.6 + 0.85 * lot(5)));
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [water, shore, plan, walkable, dummy, rippleColour, quality, bankKey]);

  useFrame(() => {
    if (!water || !shore || !plan) return;

    // --- What it is doing ---------------------------------------------------
    stirWater(water, clamp01(ritual.weather.precipitation), settings.reducedMotion);
    const { uDepths, uFlame, uFireOn } = surfaceMaterial.userData['water'] as WaterUniforms;
    // White where it goes over stones, which is anywhere quick enough to hear.
    uDepths.value.w = clamp01((water.chop - 0.26) * 2.2) * clamp01(Math.abs(water.currentMs) - 0.3);
    const burning = clamp01(ritual.fire.flame) * settings.fireBrightness;
    uFlame.value.set(0.08, 0.35 + ritual.fire.flameHeight, 0.34, clamp01(burning * 1.6));
    const dark = showsBeside(LAND);
    uFireOn.value.set(burning * dark, 0.2 + water.spec.clarity * 1.35);
    BED.value.set(WATER.uRipple.value.z, Math.min(1, LAND.uLandSun.value.g * Math.max(0, LAND.uLandSunWay.value.y) * 0.45) * water.spec.clarity);
    stoneColour(rock.colour, dark, 0, shingleMaterial.color);
    stoneColour(rock.colour, dark, 0.9, wetMaterial.color);

    // --- Surface ----------------------------------------------------------
    const surface = surfaceRef.current;
    if (surface) {
      surface.position.set(shore.cos * plan.centreM, shore.surfaceY, shore.sin * plan.centreM);
      // Local +Z onto the shore bearing, so the water lies along its own bank.
      surface.rotation.y = Math.PI / 2 - water.shore.bearing;
      const position = surfaceGeometry.getAttribute('position') as THREE.BufferAttribute;
      const worldX = surface.position.x;
      const worldZ = surface.position.z;
      const cos = Math.cos(surface.rotation.y);
      const sin = Math.sin(surface.rotation.y);
      for (let i = 0; i < position.count; i++) {
        // Local to world, by hand: the wave is a function of where the vertex
        // actually is, and the mesh's own rotation is now not the identity.
        const lx = position.getX(i);
        const lz = position.getZ(i);
        position.setY(i, waveAt(water, worldX + lx * cos + lz * sin, worldZ + lz * cos - lx * sin));
      }
      position.needsUpdate = true;

    }

    // --- Rings ------------------------------------------------------------
    const ripples = rippleRef.current;
    if (ripples) {
      let used = 0;
      for (const ripple of water.ripples) {
        if (used >= RIPPLE_POOL) break;
        const presence = ripplePresence(ripple);
        if (presence <= 0.01) continue;
        // A ring spreads and fades. Both follow the age, so one number does.
        const radius = 0.25 + ripple.age * 1.35;
        // Riding the surface, not sunk into it: at any real chop the wavelets
        // are taller than a fixed offset and cut the rings into arcs.
        dummy.position.set(
          ripple.x,
          shore.surfaceY + waveAt(water, ripple.x, ripple.z) + 0.035,
          ripple.z,
        );
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.setScalar(radius);
        dummy.updateMatrix();
        ripples.setMatrixAt(used, dummy.matrix);
        // Instanced meshes cannot vary opacity per instance, so the fade is
        // done in colour: the ring dims toward the water it is sitting on.
        rippleColour.setRGB(presence * 0.75, presence * 0.84, presence * 0.9);
        ripples.setColorAt(used, rippleColour);
        used++;
      }
      // Anything unused is scaled to nothing rather than left where it was.
      for (let i = used; i < RIPPLE_POOL; i++) {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        ripples.setMatrixAt(i, dummy.matrix);
      }
      ripples.instanceMatrix.needsUpdate = true;
      if (ripples.instanceColor) ripples.instanceColor.needsUpdate = true;
      ripples.count = RIPPLE_POOL;
      ripples.visible = used > 0;
    }

    // --- The stone in the air --------------------------------------------
    const flying = flyingRef.current;
    if (flying) {
      const skipping = ritual.skipping;
      flying.visible = skipping.phase === 'flying';
      if (flying.visible) {
        flying.position.set(skipping.position.x, skipping.position.y, skipping.position.z);
        // Spin is visible, and it is the thing a player is trying to produce.
        flying.rotation.y += skipping.spin * 0.016;
        flying.rotation.z = skipping.tilt;
      }
    }

    // --- The rod, the line and the float ----------------------------------
    const fishing = ritual.fishing;
    const out = fishing.phase !== 'stowed' && fishing.phase !== 'ready';
    const rod = rodRef.current;
    if (rod) {
      // Always there, whether or not anybody has picked it up: a rod leaning
      // on the bank is how you know there is fishing here at all.
      rod.visible = water.spec.fishable;
      if (rod.visible) {
        const x = shore.x - shore.cos * 0.35;
        const z = shore.z - shore.sin * 0.35;
        rod.position.set(x, terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin), z);
        rod.rotation.y = -water.shore.bearing;
      }
    }
    const bobber = floatRef.current;
    if (bobber) {
      bobber.visible = out;
      if (bobber.visible) {
        // The float rides the surface, and dips when something is interested.
        const dip = fishing.bob * 0.09;
        bobber.position.set(
          fishing.floatX,
          shore.surfaceY + waveAt(water, fishing.floatX, fishing.floatZ) + 0.05 - dip,
          fishing.floatZ,
        );
      }
    }
    const line = lineRef.current;
    if (line && bobber) {
      line.visible = out;
      if (line.visible && rod) {
        const geometry = line.geometry as THREE.BufferGeometry;
        const position = geometry.getAttribute('position') as THREE.BufferAttribute;
        position.setXYZ(0, rod.position.x, rod.position.y + 1.35, rod.position.z);
        position.setXYZ(1, bobber.position.x, bobber.position.y, bobber.position.z);
        position.needsUpdate = true;
        geometry.computeBoundingSphere();
      }
    }
  });

  if (!water || !shore || !plan) return null;

  return (
    <group name="shore">
      <mesh ref={surfaceRef} geometry={surfaceGeometry} material={surfaceMaterial} receiveShadow />

      {/* The bank. Wet stones along the waterline, so the water ends
          somewhere. */}
      <instancedMesh
        key={bankKey}
        ref={bankRef}
        args={[cobbleGeometry, wetMaterial, BANK_POOL.high]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />

      <instancedMesh
        ref={rippleRef}
        args={[rippleGeometry, rippleMaterial, RIPPLE_POOL]}
        frustumCulled={false}
      />

      {/* The stones on the shingle. Picking one up is a matter of reaching
          down at the water's edge, not of choosing from a list. */}
      <instancedMesh
        onClick={(event) => {
          event.stopPropagation();
          onTouch?.('stones');
        }}
        key={stoneKey}
        ref={stoneRef}
        args={[stoneGeometry, shingleMaterial, STONE_POOL]}
        castShadow
      />

      {/* The one in the air */}
      <mesh ref={flyingRef} geometry={stoneGeometry} material={shingleMaterial} visible={false} />

      {/* The rod, leaning where somebody left it */}
      <group ref={rodRef}>
        <mesh
          position={[0, 0.78, 0]}
          rotation={[0.36, 0, 0]}
          material={shingleMaterial}
          onClick={(event) => {
            event.stopPropagation();
            onTouch?.('rod');
          }}
        >
          <cylinderGeometry args={[0.006, 0.013, 1.7, 5]} />
        </mesh>
      </group>

      <mesh ref={floatRef} visible={false}>
        <sphereGeometry args={[0.045, 6, 5]} />
        <meshBasicMaterial color={0xd8452c} toneMapped={false} />
      </mesh>

      {/* The line. One segment, rod tip to float, rewritten each frame. */}
      <lineSegments ref={lineRef} visible={false} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(6), 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={0xdfe6ea} transparent opacity={0.5} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

/**
 * Surface height at a world point.
 *
 * The simulation's own function, not a decorative one, so the wavelet a stone
 * bounces off is the wavelet the player can see — the same discipline that
 * makes the terrain analytic.
 */
function waveAt(water: WaterState, x: number, z: number): number {
  return waveHeight(water, x, z);
}

/**
 * A stable 0..1 from a seed and an index. No `Math.random`, no allocation.
 *
 * The same trick `skipping.ts` uses to lay out the stones on the shingle: a
 * shore that is a different shore on every visit is not a place.
 */
function hash01(seed: number, index: number): number {
  let h = (seed ^ (index * 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}
