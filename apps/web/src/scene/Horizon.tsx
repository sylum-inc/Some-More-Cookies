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
import { AIR, AIR_GLSL, QUANTISE_GLSL, followDither, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { aroundTheEye } from '../render/sky.js';
import {
  EYE,
  LAND,
  LAND_THERE_GLSL,
  SKYLINE_DISTANCE,
  createSkylineGeometry,
  createSkylineMaterial,
  paintStrip,
  stripTextures,
} from '../render/skyline.js';
import { WATER } from '../render/water.js';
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
}

/** In front of the painting, and only just. */
const IN_FRONT = SKYLINE_DISTANCE - 2;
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
        <FarLights lights={skyline.lights} sky={sky} weather={weather} settings={settings} {...(fire ? { fire } : {})} {...(place ? { place } : {})} />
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

/**
 * A lamp is a pixel that is on, a glow round it, and, if it is a lighthouse,
 * the beam going round in whatever is in the air. One that goes by is that as
 * well, where it has got to.
 */
function FarLights({
  lights,
  sky,
  weather,
  settings,
  fire,
  place,
}: {
  lights: readonly FarLight[];
  sky: SkyState;
  weather: WeatherState;
  settings: RenderSettings;
  fire?: () => { readonly bright: number };
  place?: PlaceState;
}): React.ReactElement {
  const ref = useRef<THREE.Mesh>(null);
  const still = settings.reducedMotion;
  /** The one that goes round, if there is one. */
  const turning = lights.find(({ turnsEvery }) => turnsEvery !== undefined);
  /** And the one that is there all night, across whatever water there is. */
  const standing = lights.find(({ near, passes }) => !near && !passes);
  const goesRound = turning !== undefined && !still;
  const geometry = useMemo(() => {
    const out = new THREE.BufferGeometry();
    // One square each, which is the lamp with its glow. For the one that goes round, one more, which is what the fog has of it, and the beam: a strip, with two corners at each of the places along it.
    const squares = (lights.length + (goesRound ? 1 : 0)) * 4;
    const corners = squares + (goesRound ? (BEAM_PARTS + 1) * 2 : 0);
    for (const [name, size] of [['position', 3], ['aAt', 3], ['aColour', 3]] as const) {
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
        attribute vec3 aAt;
        attribute vec3 aColour;
        varying vec3 vWay;
        varying vec3 vAt;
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
        varying vec3 vAt;
        varying vec3 vColour;
        void main() {
          float light;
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
    },
    [],
  );

  const always = lights.some(({ passes }) => !passes);
  const { gl, scene, camera: eye } = useThree();
  useEffect(() => {
    if (always) return undefined;
    // There may never be one all evening, so it is not in the first picture to be waited for, and it is ready long before there is.
    const later = window.setTimeout(() => void (ref.current && gl.compileAsync(ref.current, eye, scene).catch(() => undefined)), 3000);
    return () => window.clearTimeout(later);
  }, [always, gl, eye, scene]);

  useFrame(({ clock, camera }) => {
    SWEPT.level = 0;
    WATER.uLamp.value.w = 0;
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

    /** One that faces the eye, that way off and that far: a glow, and the lamp itself in the middle of it or not. */
    const square = (first: number, size: number, far: number, bright: number, lamp: boolean): void => {
      for (const [n, u, v] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]] as const) {
        POINT.copy(HERE).addScaledVector(RIGHT, u * size).addScaledVector(UP, v * size).multiplyScalar(far);
        position.setXYZ(first + n, POINT.x, POINT.y, POINT.z);
        if (lamp) at.setXYZ(first + n, u * size, v * size, size);
        else at.setXYZ(first + n, u, v, 0);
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
      let glow = Math.max(LAMP * 1.5, light === turning ? light.spread : light.spread * (1 + weather.fog));
      if (light.fireFromM !== undefined) level *= (fire?.().bright ?? 0) * THREE.MathUtils.smoothstep(away, light.fireFromM, light.fireFromM + 25);
      if (light.passes) level *= now?.much ?? 0;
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
        glow = glowsTo(light.spread, on);
        level *= 0.16 + 1.5 * on;
        square(lights.length * 4, IN_THE_FOG.spread, IN_THE_FOG.hungM, seen * inTheFog(air, on), false);
        for (let part = 0; part <= BEAM_PARTS; part++) {
          const along = partAt(beam, part);
          // That far along it, from the eye; and across it, for somebody looking from here, so that it is never seen on its edge.
          ALONG.set(light.x + dx * along, light.up - EYE, light.z + dz * along);
          const off = ALONG.length();
          const bright = seen * brightAt(beam, along, -(ALONG.x * dx + ALONG.z * dz) / off);
          ACROSS.set(dx, 0, dz).cross(ALONG).normalize().multiplyScalar(halfAt(beam, along));
          for (const side of [-1, 1] as const) {
            const corner = (lights.length + 1) * 4 + part * 2 + (side + 1) / 2;
            POINT.copy(ALONG).addScaledVector(ACROSS, side).normalize().multiplyScalar(IN_FRONT);
            position.setXYZ(corner, POINT.x, POINT.y, POINT.z);
            at.setXYZ(corner, off, side, -1);
            colour.setXYZ(corner, TINT.r * bright, TINT.g * bright, TINT.b * bright);
          }
        }
      }

      // The one that is always out there is in the water as well, if there is any.
      if (light === standing) {
        WATER.uLamp.value.set(HERE.x, HERE.y, HERE.z, level);
        WATER.uLampColour.value.copy(TINT);
      }
      square(i * 4, glow, out, level, true);
    });
    position.needsUpdate = true;
    at.needsUpdate = true;
    colour.needsUpdate = true;
  });

  // After the water, because some of it is in the air over that.
  return <mesh ref={ref} name="far-lights" geometry={geometry} material={material} renderOrder={3} frustumCulled={false} onBeforeRender={aroundTheEye} />;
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
