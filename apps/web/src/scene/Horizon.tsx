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
import { approach, clamp01, sinceHeard, smoothstep, type PlaceState, type SkyState, type WeatherState } from '@somemore/sim';
import { WHEEL_TURNS_S } from '../audio/far.js';
import { AIR, AIR_GLSL, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { aroundTheEye } from '../render/sky.js';
import {
  EYE,
  LAND,
  SKYLINE_DISTANCE,
  createSkylineGeometry,
  createSkylineMaterial,
  paintStrip,
  stripTextures,
} from '../render/skyline.js';
import { WATER } from '../render/water.js';
import type { FarLight, Skyline } from './skylines.js';

export interface HorizonProps {
  skyline: Skyline;
  settings: RenderSettings;
  sky: SkyState;
  weather: WeatherState;
  /** 0..1: how bright the fire is, for wherever it is a light a long way off. */
  fire?: () => { readonly bright: number };
  /** What has been heard from out there, for whatever there is to see of it. */
  place?: PlaceState;
}

/** In front of the painting, and only just. */
const IN_FRONT = SKYLINE_DISTANCE - 2;
/** How much of the air a lighthouse's beam can be seen crossing, metres. */
const BEAM_LENGTH = 560;
/** As big as a lamp's own flame looks from here: a pixel or two, however far off it is. */
const LAMP = 0.0052;

const EYE_AT = new THREE.Vector3(0, EYE, 0);

export function Horizon({ skyline, settings, sky, weather, fire, place }: HorizonProps): React.ReactElement {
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
  const strip = useMemo(() => stripTextures(paintStrip(skyline.country)), [skyline]);
  LAND.uLand.value = strip.what;
  LAND.uLandWhere.value = strip.where;
  useEffect(
    () => () => {
      strip.what.dispose();
      strip.where.dispose();
    },
    [strip],
  );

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
        <FarLights lights={skyline.lights} sky={sky} weather={weather} still={settings.reducedMotion} {...(fire ? { fire } : {})} {...(place ? { place } : {})} />
      )}
      {skyline.wheel && <Wheel wheel={skyline.wheel} weather={weather} still={settings.reducedMotion} {...(place ? { place } : {})} />}
    </>
  );
}

/* --- Lights --------------------------------------------------------------- */

/** Which way something at that distance and height is from the eye, as a unit vector. */
const towards = (x: number, up: number, z: number, out: THREE.Vector3): THREE.Vector3 =>
  out.set(x, up, z).sub(EYE_AT).normalize();

const HERE = new THREE.Vector3();
const ALONG = new THREE.Vector3();
const RIGHT = new THREE.Vector3();
const UP = new THREE.Vector3();
const POINT = new THREE.Vector3();
const TINT = new THREE.Color();

/** How much of the air there is in the way of something that high, for as far off as it is: most of it is under it, and all of the mist. */
const UP_THERE = 0.3;
/** How long one that goes on and off is on, seconds. */
const BLINK_S = 0.16;

/**
 * A lamp is a pixel that is on, a glow round it, and, if it is a lighthouse,
 * the beam going round in whatever is in the air. One that goes by is that as
 * well, where it has got to.
 */
function FarLights({
  lights,
  sky,
  weather,
  still,
  fire,
  place,
}: {
  lights: readonly FarLight[];
  sky: SkyState;
  weather: WeatherState;
  still: boolean;
  fire?: () => { readonly bright: number };
  place?: PlaceState;
}): React.ReactElement {
  const ref = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    const out = new THREE.BufferGeometry();
    // Two quads each: the lamp with its glow, and the beam.
    const corners = lights.length * 8;
    for (const [name, size] of [['position', 3], ['aAt', 3], ['aColour', 3]] as const) {
      out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * size), size).setUsage(THREE.DynamicDrawUsage));
    }
    const index: number[] = [];
    for (let i = 0; i < corners; i += 4) index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    out.setIndex(index);
    return out;
  }, [lights]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          attribute vec3 aAt;
          attribute vec3 aColour;
          varying vec3 vAt;
          varying vec3 vColour;
          void main() {
            vAt = aAt;
            vColour = aColour;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vAt;
          varying vec3 vColour;
          void main() {
            /* aAt.z is the glow's radius, or less than nothing for a beam. */
            float light;
            if (vAt.z < 0.0) {
              float across = 1.0 - abs(vAt.y);
              light = across * across * (1.0 - vAt.x) * (1.0 - vAt.x);
            } else {
              float off = length(vAt.xy);
              light = step(off, ${LAMP.toFixed(5)}) + 0.42 * pow(max(0.0, 1.0 - off / vAt.z), 2.4);
            }
            gl_FragColor = vec4(vColour * light, 1.0);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        fog: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const always = lights.some(({ passes }) => !passes);
  const { gl, scene, camera: eye } = useThree();
  useEffect(() => {
    if (always) return undefined;
    // There may never be one all evening, so it is not in the first picture to be waited for, and it is ready long before there is.
    const later = window.setTimeout(() => void (ref.current && gl.compileAsync(ref.current, eye, scene).catch(() => undefined)), 3000);
    return () => window.clearTimeout(later);
  }, [always, gl, eye, scene]);

  useFrame(({ clock, camera }) => {
    if (!ref.current) return;
    const passing = lights.map(({ passes }) => {
      const since = passes && place && sinceHeard(place, passes.heard);
      return since ? passes.at(since.seconds, since.bearing) : null;
    });
    // Nobody notices a porch light at noon.
    const dark = 1 - THREE.MathUtils.smoothstep(sky.sun.altitude, -0.12, 0.05);
    ref.current.visible = dark > 0.01 && (always || passing.some(Boolean));
    if (!ref.current.visible) return;
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const at = geometry.getAttribute('aAt') as THREE.BufferAttribute;
    const colour = geometry.getAttribute('aColour') as THREE.BufferAttribute;
    const haze = AIR.uAirHaze.value;

    lights.forEach((light, i) => {
      const first = i * 8;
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
      const comes = Math.exp(-away * (light.overCloud ? haze.x * UP_THERE : haze.x + haze.y * 0.35));
      let level = dark * Math.sqrt(comes);
      if (light.fireFromM !== undefined) level *= (fire?.().bright ?? 0) * THREE.MathUtils.smoothstep(away, light.fireFromM, light.fireFromM + 25);
      if (light.passes) level *= now?.much ?? 0;
      if (light.blinksEvery !== undefined) level *= still ? 0.6 : clock.elapsedTime % light.blinksEvery < BLINK_S ? 1.5 : 0.42;
      if (light.overCloud) level *= 1 - smoothstep(0.35, 0.8, weather.cloudCover);
      if (light.inTheWater) level *= 0.6 * (1 - smoothstep(0.012, 0.045, WATER.uRipple.value.x));
      let beam = 0;

      if (light.turnsEvery !== undefined && !still) {
        const heading = (clock.elapsedTime / light.turnsEvery) * Math.PI * 2;
        const dx = Math.cos(heading);
        const dz = Math.sin(heading);
        // How nearly it is pointing at you: once round, for about a third of a second.
        const facing = -(dx * light.x + dz * light.z) / away;
        const flash = clamp01((facing - 0.965) / 0.035) ** 2;
        level *= 0.16 + 1.5 * flash;
        // Fine clean air shows no beam. It takes something in it to light up.
        beam = dark * comes * (0.1 + 0.3 * clamp01(weather.fog + weather.humidity * 0.5)) * (0.45 + 0.9 * clamp01(facing) ** 4);
        for (const [n, reach, side] of [[0, 0, -1], [1, 0, 1], [2, 1, 1], [3, 1, -1]] as const) {
          towards(
            light.x + dx * BEAM_LENGTH * reach,
            light.up + side * (0.9 + 13 * reach),
            light.z + dz * BEAM_LENGTH * reach,
            ALONG,
          ).multiplyScalar(IN_FRONT);
          position.setXYZ(first + 4 + n, ALONG.x, ALONG.y, ALONG.z);
          at.setXYZ(first + 4 + n, reach, side, -1);
        }
      }

      TINT.setHex(now?.colour ?? light.colour);
      const glow = Math.max(LAMP * 1.5, light.spread * (1 + weather.fog));
      for (const [n, u, v] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]] as const) {
        POINT.copy(HERE).addScaledVector(RIGHT, u * glow).addScaledVector(UP, v * glow).multiplyScalar(out);
        position.setXYZ(first + n, POINT.x, POINT.y, POINT.z);
        at.setXYZ(first + n, u * glow, v * glow, glow);
        colour.setXYZ(first + n, TINT.r * level, TINT.g * level, TINT.b * level);
        colour.setXYZ(first + 4 + n, TINT.r * beam, TINT.g * beam, TINT.b * beam);
      }
    });
    position.needsUpdate = true;
    at.needsUpdate = true;
    colour.needsUpdate = true;
  });

  return <mesh ref={ref} name="far-lights" geometry={geometry} material={material} frustumCulled={false} onBeforeRender={aroundTheEye} />;
}

/* --- The windmill --------------------------------------------------------- */

/** Not enough wind to turn it, enough that it has got going, and as hard as it ever blows, metres a second. */
const WHEEL_WIND = { stands: 1.9, goes: 2.5, most: 11 } as const;
/** How fast it goes round when it has only just got going, and at its most, turns a second. That is its own plate: "0 to 22 per minute". */
const WHEEL_TURNS = { slow: 0.05, fast: 22 / 60 } as const;

/** How fast that much wind turns it, turns a second. "At zero it just stands there, which is worse." */
export function wheelTurns(windMs: number): number {
  const { stands, goes, most } = WHEEL_WIND;
  const { slow, fast } = WHEEL_TURNS;
  return slow * smoothstep(stands, goes, windMs) + (fast - slow) * clamp01((windMs - stands) / (most - stands));
}

/** "One revolution, then it stops again": how much of that one there has been so many seconds after it was heard. */
export const turnedOver = (seconds: number): number => smoothstep(0, WHEEL_TURNS_S, seconds);

/** "Blades bent, still turning." */
function Wheel({
  wheel,
  weather,
  still,
  place,
}: {
  wheel: NonNullable<Skyline['wheel']>;
  weather: WeatherState;
  still: boolean;
  place?: PlaceState;
}): React.ReactElement {
  const geometry = useMemo(() => {
    const away = Math.hypot(wheel.x, wheel.z);
    towards(wheel.x, wheel.up, wheel.z, HERE);
    // Turned to the wind, so it is seen a little from the side.
    const seen = Math.max(0.35, Math.abs(Math.cos(wheel.facing - Math.atan2(wheel.z, wheel.x))));
    const size = wheel.radius / away;
    RIGHT.set(-HERE.z, 0, HERE.x).normalize();
    const out = new THREE.BufferGeometry();
    const position: number[] = [];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      POINT.copy(HERE).addScaledVector(RIGHT, u * size * seen);
      POINT.y += v * size;
      POINT.multiplyScalar(IN_FRONT);
      position.push(POINT.x, POINT.y, POINT.z);
    }
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    out.setIndex([0, 1, 2, 0, 2, 3]);
    return out;
  }, [wheel]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...AIR,
          uLandSun: LAND.uLandSun,
          uLandFill: LAND.uLandFill,
          uLandAbove: LAND.uLandAbove,
          uTurned: { value: 0 },
          uAway: { value: Math.hypot(wheel.x, wheel.z) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vAt;
          varying vec3 vDirection;
          void main() {
            vAt = uv;
            vDirection = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          ${AIR_GLSL}
          uniform vec3 uLandSun;
          uniform vec3 uLandFill;
          uniform vec3 uLandAbove;
          uniform float uTurned;
          uniform float uAway;
          varying vec2 vAt;
          varying vec3 vDirection;
          void main() {
            float hubM = length(vAt);
            float turn = atan(vAt.y, vAt.x) / 6.283185 + uTurned;
            float blade = fract(turn * 11.0);
            /* One of them is missing, and that is how you can see it turn. */
            bool gone = floor(fract(turn) * 11.0) < 1.0;
            bool hub = hubM < 0.16;
            bool vane = hubM > 0.3 && hubM < 1.0 && blade < 0.62 && !gone;
            if (!hub && !vane) discard;
            vec3 lit = vec3(0.16, 0.18, 0.20) * 0.318310 * (uLandSun * 0.45 + uLandFill + uLandAbove * 0.7) * (0.8 + 0.4 * blade);
            #ifdef TONE_MAPPING
              lit = toneMapping(lit);
            #endif
            vec3 seen = linearToOutputTexel(vec4(lit, 1.0)).rgb;
            gl_FragColor = vec4(mix(seen, airToward(vDirection), max(uAirHaze.w, airBetween(uAway, 0.4))), 1.0);
          }
        `,
        side: THREE.DoubleSide,
        fog: false,
      }),
    [wheel],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  /** How fast the wind has it going round, and how far it has gone round in all, turns. */
  const going = useRef({ rate: 0, round: 0 });
  useFrame((_state, delta) => {
    if (still) return;
    const dt = Math.min(delta, 0.1);
    const wound = going.current;
    // It is a big heavy thing on a dry bearing: slow to start, and slow to stop.
    wound.rate = approach(wound.rate, wheelTurns(weather.windSpeed), 0.5, dt);
    wound.round = (wound.round + wound.rate * dt) % 1;
    const since = place && sinceHeard(place, 'windmill_squeal');
    material.uniforms['uTurned']!.value = wound.round + (since ? turnedOver(since.seconds) : 0);
  });

  return <mesh name="windmill-wheel" geometry={geometry} material={material} renderOrder={1} frustumCulled={false} onBeforeRender={aroundTheEye} />;
}
