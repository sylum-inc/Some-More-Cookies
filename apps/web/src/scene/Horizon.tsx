/**
 * The horizon: the painted country, and the few things in it that move.
 *
 * All of it hangs round the eye like the sky does, because all of it is further
 * off than anybody can walk. See `render/skyline.ts` for how it is painted and
 * `skylines.ts` for what there is.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { hasDiscovered, sinceBegan, sinceHeard, smoothstep, type DiscoveryState, type PlaceState, type SkyState, type WeatherState } from '@somemore/sim';
import { inTheMist } from '../render/mist.js';
import { AIR, QUANTISE_GLSL, followDither, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { aroundTheEye } from '../render/sky.js';
import {
  EYE,
  LAND,
  LAND_THERE_GLSL,
  SKYLINE_DISTANCE,
  Changing,
  awayAt,
  createSkylineGeometry,
  createSkylineMaterial,
  paintStrip,
  stripTextures,
  topOfLand,
  type PaintedStrip,
} from '../render/skyline.js';
import { WATER } from '../render/water.js';
import { EXPLORE_FOV } from './framing.js';
import { isNowhere, isOverThere } from './happenings.js';
import type { FarLight, Skyline } from './skylines.js';
import { BEAM_PARTS, IN_THE_FOG, SWEPT, beamIn, brightAt, comesThrough, glowsTo, halfAt, inTheFog, onYou, partAt, pointing } from './sweep.js';

export interface HorizonProps {
  skyline: Skyline;
  settings: RenderSettings;
  sky: SkyState;
  weather: WeatherState;
  /** 0..1: how bright the fire is, for wherever it is a light a long way off. */
  fire?: () => { readonly bright: number };
  /** What has been heard from out there, for whatever there is to see of it. */
  place?: PlaceState;
  /** And what is taking place. */
  discovery?: DiscoveryState;
}

/** In front of the painting, and only just. */
const IN_FRONT = SKYLINE_DISTANCE - 2;
/** As big as a lamp's own flame looks from here: a pixel or two, however far off it is. */
const LAMP = 0.0052;

const EYE_AT = new THREE.Vector3(0, EYE, 0);

/** Nothing as far off as that is seen to move more often than this, seconds. */
const AGAIN_S = 0.1;

/**
 * The one piece of the painting that is painted again, for as long as it is on its
 * way from what it was to what it will be. Only its own columns are sent to the card.
 */
function useChanges({ changes }: Skyline, land: PaintedStrip, strip: ReturnType<typeof stripTextures>, discovery: DiscoveryState | undefined, still: boolean): void {
  const changing = useMemo(() => changes && new Changing(land, changes), [changes, land]);
  const shown = useRef<{ of?: Changing | undefined; at: number }>({ at: -1 });
  /** Those that have been sent whole. Until then a piece of one is not enough. */
  const there = useMemo(() => {
    const sent = new Set<THREE.Texture>();
    for (const texture of [strip.what, strip.where]) texture.onUpdate = () => sent.add(texture);
    return sent;
  }, [strip]);
  useFrame(() => {
    if (!changing || !changes || !discovery) return;
    const since = sinceBegan(discovery, changes.secret) ?? (hasDiscovered(discovery, changes.secret) ? Infinity : null);
    if (since === null) return;
    const now = Math.floor(since / AGAIN_S);
    if (shown.current.of === changing && shown.current.at === now) return;
    shown.current = { of: changing, at: now };
    changing.show(now * AGAIN_S, still);
    for (const texture of [strip.what, strip.where]) {
      if (there.has(texture)) for (const { start, count } of changing.spans()) texture.addUpdateRange(start, count);
      texture.needsUpdate = true;
    }
  });
}

export function Horizon({ skyline, settings, sky, weather, fire, place, discovery }: HorizonProps): React.ReactElement {
  const geometry = useMemo(() => createSkylineGeometry(), []);
  const material = useMemo(() => createSkylineMaterial(settings), [settings]);
  useEffect(
    () => () => {
      releasePs1Material(material);
      material.dispose();
    },
    [material],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  /*
   * Painted while the campsite is being built, with everything else that is.
   * The textures go into the shared uniforms because the water reads them too.
   */
  const land = useMemo(() => paintStrip(skyline.country), [skyline]);
  const strip = useMemo(() => stripTextures(land), [land]);
  LAND.uLand.value = strip.what;
  LAND.uLandWhere.value = strip.where;
  useEffect(
    () => () => {
      strip.what.dispose();
      strip.where.dispose();
    },
    [strip],
  );
  useChanges(skyline, land, strip, discovery, settings.reducedMotion);

  return (
    <>
      <mesh
        name="skyline"
        geometry={geometry}
        material={material}
        // After everything solid, so that the trees in front have already hidden most of it.
        renderOrder={1}
        frustumCulled={false}
        onBeforeRender={aroundTheEye}
      />
      {skyline.lights.length > 0 && (
        <FarLights
          lights={skyline.lights}
          land={land}
          sky={sky}
          weather={weather}
          settings={settings}
          {...(fire ? { fire } : {})}
          {...(place ? { place } : {})}
          {...(discovery ? { discovery } : {})}
        />
      )}
    </>
  );
}

/* --- Lights --------------------------------------------------------------- */

/** Which way something at that distance and height is from the eye, as a unit vector. */
const towards = (x: number, up: number, z: number, out: THREE.Vector3): THREE.Vector3 =>
  out.set(x, up, z).sub(EYE_AT).normalize();

/** And kept, while that is somewhere else. */
const WAY_TO_IT = new THREE.Vector3();
const HERE = new THREE.Vector3();
const ALONG = new THREE.Vector3();
const ACROSS = new THREE.Vector3();
const POINTS = new THREE.Vector2();
const RIGHT = new THREE.Vector3();
const UP = new THREE.Vector3();
const POINT = new THREE.Vector3();
const TINT = new THREE.Color();

/** How much of the air there is in the way of something that high, for as far off as it is: most of it is under it, and all of the mist. */
const UP_THERE = 0.3;
/** How long one that goes on and off is on, seconds. */
const BLINK_S = 0.16;
/** One that goes by how our own fire is doing is this far behind it, seconds. */
const LATE_S = 1.4;
/** As little of one as this and there is nothing there, to somebody looking. */
const NOTHING_THERE = 0.06;
/** What is painted this much nearer than one is in front of it. Nearer to it than that is the ground it is on. */
const IN_FRONT_OF_IT = 0.8;
const WIDE = Math.tan((EXPLORE_FOV * Math.PI) / 360);

/** 0..1: how high a flame that far off is, now. It is never the same twice, and nobody can see why. */
const flame = (seconds: number): number => 0.5 + 0.22 * Math.sin(seconds * 5.3) + 0.17 * Math.sin(seconds * 8.9 + 1.3) + 0.11 * Math.sin(seconds * 17.1 + 4);

/**
 * A lamp is a pixel that is on, a glow round it, and, if it is a lighthouse,
 * the beam going round in whatever is in the air. One that goes by is that as
 * well, where it has got to.
 */
function FarLights({
  lights,
  land,
  sky,
  weather,
  settings,
  fire,
  place,
  discovery,
}: {
  lights: readonly FarLight[];
  land: PaintedStrip;
  sky: SkyState;
  weather: WeatherState;
  settings: RenderSettings;
  fire?: () => { readonly bright: number };
  place?: PlaceState;
  discovery?: DiscoveryState;
}): React.ReactElement {
  const ref = useRef<THREE.Mesh>(null);
  const still = settings.reducedMotion;
  /** The one that goes round, if there is one. */
  const turning = lights.find(({ turnsEvery }) => turnsEvery !== undefined);
  /** And the one that whatever water there is has in it. */
  const standing = lights.find(({ overWater }) => overWater !== undefined);
  /** How bright our fire was, for one that goes by that. */
  const ours = useRef(0);
  const goesRound = turning !== undefined && !still;
  const geometry = useMemo(() => {
    const out = new THREE.BufferGeometry();
    // One square each, which is the lamp with its glow. For the one that goes round, one more, which is what the fog has of it, and the beam: a strip, with two corners at each of the places along it.
    const squares = (lights.length + (goesRound ? 1 : 0)) * 4;
    const corners = squares + (goesRound ? (BEAM_PARTS + 1) * 2 : 0);
    for (const [name, size] of [['position', 3], ['aAt', 4], ['aColour', 3]] as const) {
      out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * size), size).setUsage(THREE.DynamicDrawUsage));
    }
    const index: number[] = [];
    for (let i = 0; i < squares; i += 4) index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let i = squares; i + 3 < corners; i += 2) index.push(i, i + 1, i + 3, i, i + 3, i + 2);
    out.setIndex(index);
    return out;
  }, [lights, goesRound]);
  const material = useMemo(() => {
    const made = new THREE.ShaderMaterial({
      uniforms: { uLand: LAND.uLand, uLandWhere: LAND.uLandWhere },
      vertexShader: /* glsl */ `
        attribute vec4 aAt;
        attribute vec3 aColour;
        varying vec3 vWay;
        varying vec4 vAt;
        varying vec3 vColour;
        void main() {
          vWay = position;
          vAt = aAt;
          vColour = aColour;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${QUANTISE_GLSL}
        ${LAND_THERE_GLSL}
        varying vec3 vWay;
        varying vec4 vAt;
        varying vec3 vColour;
        void main() {
          float light;
          /* A tree that is nearer than it is. */
          if (vAt.w > 0.5 && landAway(normalize(vWay)) < vAt.w) discard;
          if (vAt.z < -0.5) {
            /* A beam: how far off it is, and how far across it this is. Over a hill and going away, it goes behind the hill. */
            if (landAway(normalize(vWay)) < vAt.x) discard;
            float across = 1.0 - abs(vAt.y);
            light = across * sqrt(across);
          } else {
            /* A glow: where in it, and how big it is, if there is a lamp in the middle of it. If there is not, then as a share of that. */
            float off = length(vAt.xy);
            light = vAt.z > 0.0
              ? step(off, ${LAMP.toFixed(5)}) + 0.42 * pow(max(0.0, 1.0 - off / vAt.z), 2.4)
              : 0.42 * pow(max(0.0, 1.0 - off), 2.4);
          }
          /* In dots, like everything it is laid over. */
          gl_FragColor = vec4(ps1Quantise(vColour * light, gl_FragCoord.xy), 1.0);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: false,
      toneMapped: false,
    });
    followDither(made, settings);
    return made;
  }, [settings]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(
    () => () => {
      releasePs1Material(material);
      material.dispose();
    },
    [material],
  );
  // Nothing is lit by any of them once there is nobody here.
  useEffect(
    () => () => {
      SWEPT.level = 0;
      WATER.uLamp.value.w = 0;
      for (const { happens, outFor } of lights) for (const one of [happens, outFor]) if (one) isNowhere(one.secret);
    },
    [lights],
  );

  const always = lights.some(({ passes, happens }) => !passes && !happens);
  const { gl, scene, camera: eye } = useThree();
  useEffect(() => {
    if (always) return undefined;
    // There may never be one all evening, so it is not in the first picture to be waited for, and it is ready long before there is.
    const later = window.setTimeout(() => void (ref.current && gl.compileAsync(ref.current, eye, scene).catch(() => undefined)), 3000);
    return () => window.clearTimeout(later);
  }, [always, gl, eye, scene]);

  const top = (bearing: number): number => topOfLand(land, bearing);
  useFrame(({ clock, camera }, delta) => {
    SWEPT.level = 0;
    WATER.uLamp.value.w = 0;
    if (!ref.current) return;
    const bright = fire?.().bright ?? 0;
    ours.current += (bright - ours.current) * (1 - Math.exp(-delta / LATE_S));
    /** How far into it what each of them has to do with is, seconds. */
    const into = lights.map(({ happens, outFor }) => {
      const secret = (happens ?? outFor)?.secret;
      return secret && discovery ? sinceBegan(discovery, secret) : null;
    });
    const passing = lights.map(({ passes, happens }, i) => {
      // Where it will be when it begins, which is where nobody has to be looking, or somebody does.
      if (happens) return happens.at(into[i] ?? 0, top);
      const since = passes && place && sinceHeard(place, passes.heard);
      return since ? passes.at(since.seconds, since.bearing) : null;
    });
    const isOn = lights.map(({ passes, happens }, i) => (happens ? into[i] !== null && passing[i] !== null : passes ? passing[i] !== null : true));
    // Nobody notices a porch light at noon.
    const dark = 1 - THREE.MathUtils.smoothstep(sky.sun.altitude, -0.12, 0.05);
    ref.current.visible = dark > 0.01 && isOn.some(Boolean);
    // Through a pair of binoculars a lamp is bigger than it was, and not by as much as everything round it is.
    const small = Math.sqrt(Math.min(1, Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360) / WIDE));
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const at = geometry.getAttribute('aAt') as THREE.BufferAttribute;
    const colour = geometry.getAttribute('aColour') as THREE.BufferAttribute;
    const haze = AIR.uAirHaze.value;
    const inIt = inTheMist(weather.fog);

    /** One that faces the eye, that way off and that far: a glow, and the lamp itself in the middle of it or not. */
    const square = (first: number, size: number, far: number, bright: number, lamp: boolean, behindM = 0): void => {
      const wide = size / small;
      for (const [n, u, v] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]] as const) {
        POINT.copy(HERE).addScaledVector(RIGHT, u * size).addScaledVector(UP, v * size).multiplyScalar(far);
        position.setXYZ(first + n, POINT.x, POINT.y, POINT.z);
        if (lamp) at.setXYZW(first + n, u * wide, v * wide, wide, behindM);
        else at.setXYZW(first + n, u, v, 0, 0);
        colour.setXYZ(first + n, TINT.r * bright, TINT.g * bright, TINT.b * bright);
      }
    };

    lights.forEach((light, i) => {
      const now = passing[i];
      const there = now ?? light;
      // Where it is from the eye, for what is only so far off, and which way it is, for what is further than anybody can go.
      const [x, up, z] = light.near ? [light.x - camera.position.x, light.up - camera.position.y + EYE, light.z - camera.position.z] : [there.x, there.up, there.z];
      const away = Math.hypot(x, z);
      const out = light.near ? Math.min(IN_FRONT, Math.max(0.5, Math.hypot(away, up - EYE) - 0.4)) : IN_FRONT;
      towards(x, up, z, HERE);
      RIGHT.set(-HERE.z, 0, HERE.x).normalize();
      UP.crossVectors(RIGHT, HERE).normalize().negate();
      // Most of what the air takes from a lamp it gives back as a glow round it.
      const perMetre = light.overCloud ? haze.x * UP_THERE : haze.x + haze.y * 0.35;
      const air = away * perMetre;
      let level = dark * (light === turning ? comesThrough(air) : Math.exp(-air / 2));
      let glow = Math.max(LAMP * 1.5, light === turning ? light.spread : light.spread * (1 + weather.fog)) * small;
      if (light.fireFromM !== undefined) level *= bright * THREE.MathUtils.smoothstep(away, light.fireFromM, light.fireFromM + 25);
      if (light.asOurs) level *= ours.current;
      const secret = (light.happens ?? light.outFor)?.secret;
      if (secret !== undefined) {
        // Somebody can be looking at where it is going to be, or at where it was.
        const much = light.outFor || into[i] === null ? 1 : (now?.much ?? 0);
        const behind = light.amongTrees === true && awayAt(land, Math.atan2(z, x), Math.asin(HERE.y)) < away * IN_FRONT_OF_IT;
        isOverThere(secret, HERE, behind || (light.happens !== undefined && !now) || level * much < NOTHING_THERE, light.noticedWithin);
      }
      if (light.passes || light.happens) level *= isOn[i] ? (now?.much ?? 0) : 0;
      if (light.outFor && into[i] !== null) level *= light.outFor.left(into[i]!);
      if (light.flickers !== undefined && !still) level *= 1 - light.flickers * settings.flicker * flame(clock.elapsedTime);
      if (light.blinksEvery !== undefined) level *= still ? 0.6 : clock.elapsedTime % light.blinksEvery < BLINK_S ? 1.5 : 0.42;
      if (light.overCloud) level *= 1 - smoothstep(0.35, 0.8, weather.cloudCover);
      if (light.inTheWater) level *= 0.6 * (1 - smoothstep(0.012, 0.045, WATER.uRipple.value.x));
      TINT.setHex(now?.colour ?? light.colour);

      if (light === turning && light.turnsEvery !== undefined && !still) {
        const { x: dx, y: dz } = pointing(clock.elapsedTime, light.turnsEvery, POINTS);
        const on = onYou(-(dx * light.x + dz * light.z) / away);
        SWEPT.way.copy(HERE);
        SWEPT.level = level * on;
        const beam = beamIn(perMetre, weather.fog + weather.humidity * 0.5);
        const seen = level;
        glow = glowsTo(light.spread, on) * small;
        level *= 0.16 + 1.5 * on;
        /*
         * In the thickest of it there is no lamp to see and no edge to the beam,
         * but a great soft piece of the fog that is brighter than the rest and
         * goes round with it. And it is all on this side of what has gone in it.
         */
        level *= 1 - inIt;
        WAY_TO_IT.copy(HERE);
        ALONG.set(light.x + dx * IN_THE_FOG.swingsM, light.up - EYE, light.z + dz * IN_THE_FOG.swingsM).normalize();
        HERE.lerp(ALONG, inIt).normalize();
        square(lights.length * 4, IN_THE_FOG.spread * (1 + 0.8 * inIt), THREE.MathUtils.lerp(IN_THE_FOG.hungM, IN_THE_FOG.nearM, inIt), seen * inTheFog(air, on) * (1 + 0.7 * inIt), false);
        HERE.copy(WAY_TO_IT);
        for (let part = 0; part <= BEAM_PARTS; part++) {
          const along = partAt(beam, part);
          // That far along it, from the eye; and across it, for somebody looking from here, so that it is never seen on its edge.
          ALONG.set(light.x + dx * along, light.up - EYE, light.z + dz * along);
          const off = ALONG.length();
          const bright = seen * brightAt(beam, along, -(ALONG.x * dx + ALONG.z * dz) / off) * (1 - inIt);
          ACROSS.set(dx, 0, dz).cross(ALONG).normalize().multiplyScalar(halfAt(beam, along));
          for (const side of [-1, 1] as const) {
            const corner = (lights.length + 1) * 4 + part * 2 + (side + 1) / 2;
            POINT.copy(ALONG).addScaledVector(ACROSS, side).normalize().multiplyScalar(IN_FRONT);
            position.setXYZ(corner, POINT.x, POINT.y, POINT.z);
            at.setXYZW(corner, off, side, -1, 0);
            colour.setXYZ(corner, TINT.r * bright, TINT.g * bright, TINT.b * bright);
          }
        }
      }

      // The one that is always out there is in the water as well, if there is any.
      if (light === standing) {
        WATER.uLamp.value.set(HERE.x, HERE.y, HERE.z, level * (light.overWater ?? 1));
        WATER.uLampColour.value.copy(TINT);
      }
      square(i * 4, glow, out, level, true, light.amongTrees ? away * IN_FRONT_OF_IT : 0);
    });
    position.needsUpdate = true;
    at.needsUpdate = true;
    colour.needsUpdate = true;
  });

  // After the water, because some of it is in the air over that.
  return <mesh ref={ref} name="far-lights" geometry={geometry} material={material} renderOrder={3} frustumCulled={false} onBeforeRender={aroundTheEye} />;
}
