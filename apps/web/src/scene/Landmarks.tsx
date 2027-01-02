/**
 * The named things, drawn: what they are made of, the water standing in them,
 * the steam coming off them, the wire between them, and the gate that swings.
 *
 * Where they are and what they are is `landmarks.ts` and
 * `render/landmarkModels.ts`. They are all painted from one sheet, so all of
 * them are one material, and each of them is one draw call: two for one with a
 * room in it, where nothing gets wet and no snow lies.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { sinceHeard, smoothstep, type PlaceState, type WindLine } from '@somemore/sim';
import { setGust } from '../render/gust.js';
import { landmarkTextures } from '../render/landmarkSheet.js';
import { fadesInTheMist } from '../render/mist.js';
import { createPs1Material, releasePs1Material, setWarp, type RenderSettings } from '../render/ps1.js';
import { createRailLight } from '../render/railLight.js';
import { STEAM, createSteamGeometry, createSteamMaterial, stopTheVents } from '../render/steam.js';
import { LAND } from '../render/skyline.js';
import { createWaterMaterial, showsBeside, stirBasin, type Basin, type WaterUniforms } from '../render/water.js';
import type { Pool } from '../render/landmarkMaker.js';
import type { StandingLandmark } from './landmarks.js';
import { Windmill } from './Windmill.js';

/** Something this low lies on the ground, and what lies on the ground casts nothing. */
const CASTS_FROM_M = 0.34;
/** How much of the warp there is in what is laid in lengths. With all of it the ballast beside somebody's feet was smears as long as they are. */
const WARP_IN_LENGTHS = 0.25;

export interface LandmarksProps {
  readonly standing: readonly StandingLandmark[];
  /** One of them, built at the other place where it sometimes is, and whether that is now. */
  readonly astray?: { readonly one: StandingLandmark; readonly isNow: () => boolean } | null;
  readonly settings: RenderSettings;
  /** The campsite's water by night, which is the colour of the water in a trough here too. */
  readonly water: string;
  /** If there is a lake, or a creek. If there is not, a hole in the rock with rain in it is the water here. */
  readonly lake: boolean;
  /** Metres a second, and which way it is going, and 0..1 of rain. And a line of it on its way over, and how much of the first is that. */
  readonly wind: { readonly windSpeed: number; readonly windDirection: number; readonly precipitation: number; readonly gustMs: number; readonly line: WindLine | null };
  /** What has been heard from round here, for whatever there is to see of it. */
  readonly place?: PlaceState;
  /** 0..1: how wet everything is, kept up by the campsite. */
  readonly weathered: { readonly wet: number };
  /** 0..1: how much of the fire there is, for the steam to have the light of. */
  readonly fire?: () => { readonly bright: number; readonly highM: number };
  /** How long ago nothing more came out of the vents, seconds, on the night that it stops. */
  readonly stopped?: () => number | null;
  /** Which of them has had something taken out of it, if one has. */
  readonly lending?: () => string | null;
  readonly onVisit?: ((id: string) => void) | undefined;
  /** And where in one of them, for one that can be gone into. */
  readonly onGoIn?: ((at: { readonly x: number; readonly y: number; readonly z: number }) => void) | undefined;
}

/** A sheet of water the size of what is holding it. */
function poolGeometry({ wide, deep }: Pool): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(wide * 2, deep * 2).rotateX(-Math.PI / 2);
  geometry.setAttribute('aBed', new THREE.Float32BufferAttribute(new Float32Array(4).fill(0.42), 1));
  return geometry;
}

/** Where the first of them is in the world, which is the only one there ever is with no lake. */
export function basinOf(standing: readonly Pick<StandingLandmark, 'x' | 'y' | 'z' | 'rotation' | 'made'>[]): Basin | null {
  for (const { x, y, z, rotation, made } of standing) {
    const pool = made.pools[0];
    if (!pool) continue;
    const at = new THREE.Vector3(...pool.at).applyAxisAngle(UP, Math.PI / 2 - rotation);
    return { x: x + at.x, y: y + at.y, z: z + at.z, radiusM: Math.min(pool.wide, pool.deep) };
  }
  return null;
}
const UP = new THREE.Vector3(0, 1, 0);
const AT = new THREE.Vector3();
/** How thick the thickest of the bars there are is, near enough, metres. */
const A_BAR_M = 0.066;

interface Drawn {
  readonly one: StandingLandmark;
  readonly geometry: THREE.BufferGeometry;
  /** What of it is indoors, and what of it is thinner than a dot from a little way off. */
  readonly inside: THREE.BufferGeometry | null;
  readonly bars: THREE.BufferGeometry | null;
  readonly casts: boolean;
  readonly wires: THREE.BufferGeometry | null;
  readonly pools: readonly { readonly geometry: THREE.BufferGeometry; readonly at: readonly [number, number, number] }[];
  readonly gate: THREE.BufferGeometry | null;
}

/** What comes off all of them, in one: a card is a card, whichever hole it came out of. */
function steamOf(standing: readonly StandingLandmark[]): THREE.BufferGeometry | null {
  const from = standing.flatMap(({ made, x, y, z, rotation }) => {
    const [cos, sin] = [Math.cos(Math.PI / 2 - rotation), Math.sin(Math.PI / 2 - rotation)];
    return made.steam.map(({ at: [right, up, front], ...puff }) => ({ at: [x + right * cos + front * sin, y + up, z + front * cos - right * sin] as const, ...puff }));
  });
  return from.length > 0 ? createSteamGeometry(from) : null;
}

function draw(one: StandingLandmark): Drawn {
  const { made } = one;
  const geometry = made.standing();
  const position = geometry.getAttribute('position');
  let tall = 0;
  for (let i = 0; i < position.count; i++) tall = Math.max(tall, position.getY(i) - made.spot.ground(position.getX(i), position.getZ(i)));
  return {
    one,
    geometry,
    inside: made.inside?.standing() ?? null,
    bars: made.bars?.standing() ?? null,
    // Nor does what is laid along it, nor anything past where either light gets to.
    casts: tall > CASTS_FROM_M && !one.long && !one.far,
    wires: made.wires.length > 0 ? new THREE.BufferGeometry().setFromPoints(made.wires.map((at) => new THREE.Vector3(...at))) : null,
    pools: made.pools.map((pool) => ({ geometry: poolGeometry(pool), at: pool.at })),
    gate: made.swings?.made.standing() ?? null,
  };
}

/** The other side of the gap it hangs in, and as far as it goes the other way, radians round from how it hangs. */
const GATE = { shut: 0.62, wide: -0.85 } as const;

/**
 * How far round a gate is from how it hangs, radians, so many seconds after
 * somebody heard it: "a rusted hinge, twice, and then stopping". Open, and shut
 * against the stone, and back off it. It goes with `gate_swing` in `audio/far.ts`,
 * which is where those seconds are from.
 */
export function gateSwung(seconds: number): number {
  const { shut, wide } = GATE;
  const open = wide * smoothstep(0, 1.15, seconds);
  // It falls to, so it is quickest when it gets there.
  const falls = Math.min(1, Math.max(0, (seconds - 1.75) / 1.2)) ** 2;
  const rests = 1 - smoothstep(2.95, 9, seconds);
  return (open + (shut - open) * falls) * rests;
}

export function Landmarks({ standing, astray, settings, water, lake, wind, place, weathered, fire, stopped, lending, onVisit, onGoIn }: LandmarksProps): React.ReactElement {
  const drawn = useMemo(() => standing.map(draw), [standing]);
  /** The same one again, for the ground that it is on over there. */
  const elsewhere = useMemo(() => (astray ? draw(astray.one) : null), [astray?.one]);
  useEffect(() => () => elsewhere?.geometry.dispose(), [elsewhere]);
  const strayRef = useRef<THREE.Group>(null);
  const steam = useMemo(() => steamOf(standing), [standing]);
  useEffect(() => () => steam?.dispose(), [steam]);
  useEffect(
    () => () => {
      for (const { geometry, inside, bars, wires, pools, gate } of drawn) {
        for (const each of [geometry, inside, bars, wires, gate, ...pools.map((pool) => pool.geometry)]) each?.dispose();
      }
    },
    [drawn],
  );

  const anyLong = standing.some(({ long }) => long);
  const anyInside = standing.some(({ made }) => made.inside);
  // Charcoal has no shine on it but its own, and what is this dark is all shine with any other.
  const burned = standing.some(({ made }) => made.rooms.some(({ of }) => of === 'tree'));
  const [material, inLengths, dry] = useMemo(() => {
    const { map, glow } = landmarkTextures();
    const make = (holdsSnow = 1, sheen = 1) => createPs1Material({ settings, map, emissiveMap: glow, emissive: 0xffffff, roughness: 1, vertexColors: true, holdsSnow, flecks: [160, 0.4], sheen });
    return [make(), anyLong ? make() : null, anyInside ? make(0, burned ? 0.3 : 1) : null];
  }, [settings, anyLong, anyInside, burned]);
  const poolMaterial = useMemo(() => createWaterMaterial(settings, 'tarn', 0.72, water), [settings, water]);
  // Nothing shows through it. It is drawn the way the fishing line is, and the two are got ready once.
  const wireMaterial = useMemo(() => fadesInTheMist(new THREE.LineBasicMaterial({ color: 0x8a8f90, transparent: true, fog: false, toneMapped: false })), []);
  const steamMaterial = useMemo(() => createSteamMaterial(), []);
  /** What is made of iron and looked at from a long way off goes into the air between as a thing does, and not as a wire does. */
  const ironwork = useMemo(() => (standing.some(({ far, made }) => far?.bars || made.bars) ? createRailLight(settings, 0, 0).material : null), [standing, settings]);
  useEffect(
    () => () => {
      if (!ironwork) return;
      releasePs1Material(ironwork);
      ironwork.dispose();
    },
    [ironwork],
  );
  useEffect(
    () => () => {
      for (const own of [material, inLengths, dry, poolMaterial]) if (own) releasePs1Material(own);
      for (const own of [material, inLengths, dry, poolMaterial, wireMaterial, steamMaterial]) own?.dispose();
    },
    [material, inLengths, dry, poolMaterial, wireMaterial, steamMaterial],
  );

  const basin = useMemo(() => (lake ? null : basinOf(standing)), [lake, standing]);
  const gateRef = useRef<THREE.Group>(null);
  const farRefs = useRef(new Map<string, THREE.Group>());
  const barsRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock, scene, camera, gl }) => {
    if (barsRef.current) {
      // From any further off than one of them is a dot across, they come and go a dot at a time, and the lines do not.
      const dot = ((2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2)) / gl.domElement.height) * camera.position.distanceTo(barsRef.current.getWorldPosition(AT));
      barsRef.current.visible = dot < A_BAR_M;
    }
    for (const { one } of drawn) {
      const group = one.far && farRefs.current.get(one.id);
      if (!group) continue;
      const away = Math.hypot(one.x - camera.position.x, one.z - camera.position.z);
      const k = Math.min(1, one.far!.from / away);
      group.position.set(one.x, one.y, one.z).sub(camera.position).multiplyScalar(k).add(camera.position);
      group.scale.setScalar(k);
      const { bars = Infinity, past = 0 } = one.far!;
      group.children[0]!.visible = away < bars;
      group.visible = away >= past;
    }
    if (strayRef.current && elsewhere) {
      const { one, geometry } = astray!.isNow() ? elsewhere : drawn.find((here) => here.one.id === elsewhere.one.id)!;
      strayRef.current.position.set(one.x, one.y, one.z);
      strayRef.current.rotation.y = Math.PI / 2 - one.rotation;
      (strayRef.current.children[0] as THREE.Mesh).geometry = geometry;
    }
    const { wet: damp } = weathered;
    // Darker and shinier in the rain, by as much as the rocks are, where it gets to them.
    for (const own of [material, inLengths]) {
      own?.color.setScalar(1 - 0.34 * damp);
      if (own) own.roughness = 1 - damp * 0.55;
    }
    if (inLengths) setWarp(inLengths, settings, WARP_IN_LENGTHS);
    const { uFireOn, uFlame } = poolMaterial.userData['water'] as WaterUniforms;
    uFlame.value.w = 0;
    uFireOn.value.set(0, 1);

    const empty = lending?.() ?? null;
    for (const { one, geometry } of drawn) if (one.made.left < Infinity) geometry.setDrawRange(0, one.id === empty ? one.made.left : Infinity);

    const time = settings.reducedMotion ? 0 : clock.elapsedTime;
    if (!lake) stirBasin(basin, { windSpeed: wind.windSpeed, rain: wind.precipitation, seconds: time });
    const air = scene.fog?.color;
    if (air) {
      // Neither has a light on it. Each is a little paler than the air behind it, whatever the hour.
      wireMaterial.color.copy(air).multiplyScalar(0.62).addScalar(0.02);
      STEAM.uSteamTint.value.copy(air).multiplyScalar(1.5).addScalar(0.035);
    }
    STEAM.uSteamTime.value = time;
    stopTheVents(stopped?.() ?? null, time, settings.reducedMotion);
    const flames = fire?.();
    STEAM.uSteamFire.value.set(0, 0.2 + (flames?.highM ?? 0) * 0.5, 0, (flames?.bright ?? 0) * showsBeside(LAND));
    // Not the line of it that is on its way over, which does to each of them what it does when it is there.
    setGust(wind.line);
    const always = wind.windSpeed - wind.gustMs;
    STEAM.uSteamWind.value.set(Math.cos(wind.windDirection) * always, Math.sin(wind.windDirection) * always);
    if (gateRef.current) {
      // "Still hung, still swinging": more of it in more wind, and never quite none.
      const push = 0.05 + Math.min(0.34, wind.windSpeed * 0.055);
      const heard = settings.reducedMotion || !place ? null : sinceHeard(place, 'gate_swing');
      // "Then stopping": it takes the wind a while to have it going again.
      const idle = heard ? smoothstep(6, 20, heard.seconds) : 1;
      gateRef.current.rotation.y = Math.sin(time * 0.9) * push * (0.72 + 0.28 * Math.sin(time * 0.23)) * idle + (heard ? gateSwung(heard.seconds) : 0);
    }
  });

  return (
    <>
      {steam && <mesh name="landmarks-steam" geometry={steam} material={steamMaterial} frustumCulled={false} renderOrder={3} />}
      {drawn.map(({ one, geometry, inside, bars, casts, wires, pools, gate }) => (
        <group
          key={one.id}
          ref={(group) => {
            if (one.id === elsewhere?.one.id) strayRef.current = group;
            if (!one.far) return;
            if (group) farRefs.current.set(one.id, group);
            else farRefs.current.delete(one.id);
          }}
          position={[one.x, one.y, one.z]}
          rotation={[0, Math.PI / 2 - one.rotation, 0]}
        >
          {/* The dunes are nothing but floor, and `Campsite` has that. */}
          {!one.made.empty && (
            <mesh name={one.id} geometry={geometry} material={(one.long && inLengths) || material} castShadow={casts} receiveShadow {...(onVisit ? touch(() => onVisit(one.id)) : {})} />
          )}
          {/* Inside a tree it has to keep the sun off itself, because no tree does. */}
          {inside && dry && <mesh name={`${one.id}-inside`} geometry={inside} material={dry} castShadow={one.made.empty} receiveShadow {...(onGoIn ? { onClick: (event) => void (behindAnother(event) || onGoIn(shortOf(event))) } : {})} />}
          {bars && <mesh ref={barsRef} name={`${one.id}-bars`} geometry={bars} material={material} castShadow receiveShadow />}
          {wires && <lineSegments name={`${one.id}-wire`} geometry={wires} material={((one.far?.bars || bars) && ironwork) || wireMaterial} />}
          {one.made.mill && ironwork && (
            <Windmill mill={one.made.mill} faces={one.rotation} material={material} lines={ironwork} wind={wind} place={place} still={settings.reducedMotion} near={() => barsRef.current?.visible ?? false} />
          )}
          {/* It is mostly air, and somebody who taps that means the thing that it is in. */}
          {one.made.mill && onVisit && (
            <mesh name={one.id} visible={false} position={[0, one.made.mill.at[1] / 2, one.made.mill.at[2]]} {...touch(() => onVisit(one.id))}>
              <cylinderGeometry args={[0.7, 1.3, one.made.mill.at[1], 6]} />
            </mesh>
          )}
          {pools.map((pool, i) => (
            <mesh key={i} name={`${one.id}-water`} geometry={pool.geometry} material={poolMaterial} position={[...pool.at]} renderOrder={1} />
          ))}
          {gate && one.made.swings && (
            <group position={[...one.made.swings.at]} rotation={[0, one.made.swings.yaw, 0]}>
              <group ref={gateRef}>
                <mesh name={`${one.id}-hung`} geometry={gate} material={material} castShadow receiveShadow />
              </group>
            </group>
          )}
        </group>
      ))}
    </>
  );
}

/** Whether there is something else that can be seen nearer than what this was heard by. What is not drawn is in front of nothing. */
const behindAnother = ({ intersections, object, distance }: ThreeEvent<MouseEvent>): boolean =>
  intersections.some((hit) => hit.object !== object && hit.object.visible && hit.distance < distance - 0.01);

/** Where that was pressed, and a little this side of it: what was pressed is a wall. */
const shortOf = ({ point, ray }: ThreeEvent<MouseEvent>): THREE.Vector3 => point.clone().addScaledVector(ray.direction, -0.15);

/** What a thing you can walk up to does when it is tapped, and what the pointer turns into over it. */
export function touch(visit: () => void): {
  onClick: (event: ThreeEvent<MouseEvent>) => void;
  onPointerOver: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut: () => void;
} {
  const cursor = (to: string): void => {
    if (typeof document !== 'undefined') document.body.style.cursor = to;
  };
  return {
    // Not stopped: out of reach this is a tap on a thing across the clearing,
    // which means walk me over there, and the movement layer has to get it.
    // What is behind something else hears it too, though, and it was the last of
    // them that was walked to: the hut, and not the shelf in it.
    onClick: (event) => {
      if (!behindAnother(event)) visit();
    },
    onPointerOver: (event) => {
      event.stopPropagation();
      cursor('pointer');
    },
    onPointerOut: () => cursor('auto'),
  };
}
