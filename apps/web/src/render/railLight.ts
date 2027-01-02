/**
 * The light along the top of a rail.
 *
 * "Rails keep their specular highlight at every tier: two converging lines of
 * light is the entire image of this place." The top of one is as wide as a
 * hand, and from anywhere but right beside it that is less than a dot. So what
 * is drawn is a line, which is one dot wide however far off it goes.
 *
 * It is polished one way, along itself, by every wheel that ever went over it.
 * So what it shows of a lamp is not a picture of the lamp and not a glow round
 * it but a streak, at the one place along it where the light comes off it to
 * the eye: and that goes along with whoever is walking.
 */

import * as THREE from 'three';
import { AIR, AIR_GLSL, QUANTISE_GLSL, followDither, type RenderSettings } from './ps1.js';
import { LAND } from './skyline.js';

export interface RailLightUniforms {
  /** Which way the line runs, level. */
  readonly uAlong: THREE.IUniform<THREE.Vector3>;
  /** The fire: where, and what it is giving. */
  readonly uFireAt: THREE.IUniform<THREE.Vector3>;
  readonly uFireGives: THREE.IUniform<THREE.Color>;
  /** The torch: where from, which way, how wide it is (the cosines of its edge and of its middle), and what it is giving. */
  readonly uTorchAt: THREE.IUniform<THREE.Vector3>;
  readonly uTorchWay: THREE.IUniform<THREE.Vector3>;
  readonly uTorchCone: THREE.IUniform<THREE.Vector2>;
  readonly uTorchGives: THREE.IUniform<THREE.Color>;
  /** 0..1: how wet it is. */
  readonly uWet: THREE.IUniform<number>;
  /** 1 for steel that wheels go over, and 0 for iron that nothing does. */
  readonly uPolished: THREE.IUniform<number>;
}

/** As much nearer as this, in the depth of the picture: a hand at a stone's throw, and nothing at their feet. */
const PROUD = 1e-5;

export function createRailLight(settings: RenderSettings, bearing: number, polished = 1): { readonly material: THREE.ShaderMaterial; readonly light: RailLightUniforms } {
  const light: RailLightUniforms = {
    uAlong: { value: new THREE.Vector3(Math.cos(bearing), 0, Math.sin(bearing)) },
    uFireAt: { value: new THREE.Vector3(0, 0.4, 0) },
    uFireGives: { value: new THREE.Color(0, 0, 0) },
    uTorchAt: { value: new THREE.Vector3() },
    uTorchWay: { value: new THREE.Vector3(1, 0, 0) },
    uTorchCone: { value: new THREE.Vector2(0.8, 0.95) },
    uTorchGives: { value: new THREE.Color(0, 0, 0) },
    uWet: { value: 0 },
    uPolished: { value: polished },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...AIR, ...LAND, ...light },
    vertexShader: /* glsl */ `
      varying vec3 vAt;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
        gl_Position.z -= ${PROUD} * gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${AIR_GLSL}
      ${QUANTISE_GLSL}
      uniform vec3 uAlong;
      uniform vec3 uFireAt;
      uniform vec3 uFireGives;
      uniform vec3 uTorchAt;
      uniform vec3 uTorchWay;
      uniform vec2 uTorchCone;
      uniform vec3 uTorchGives;
      uniform float uWet;
      uniform float uPolished;
      uniform vec3 uLandSunWay;
      uniform vec3 uLandSun;
      uniform vec3 uLandMoonWay;
      uniform vec3 uLandMoon;
      uniform vec3 uLandFill;
      uniform vec3 uLandAbove;
      varying vec3 vAt;

      /* How much of what comes from there goes on to the eye from here. */
      float streak(vec3 from, vec3 toEye, float tight) {
        float off = dot(normalize(from + toEye), uAlong);
        return pow(max(0.0, 1.0 - off * off), tight);
      }

      void main() {
        vec3 toEye = cameraPosition - vAt;
        float away = length(toEye);
        toEye /= max(away, 1e-3);
        /* Steel, under the whole of the sky. What it is looked along at is more of a mirror than what it is looked down on. */
        float along = abs(dot(toEye, uAlong));
        vec3 lit = vec3(0.30, 0.31, 0.32) * (uLandAbove + uLandFill) * (0.75 + 1.7 * along * along);
        float tight = mix(26.0, 60.0, uWet);
        lit += vec3(0.34, 0.35, 0.36) * (
          uLandSun * max(0.0, uLandSunWay.y) * (0.16 + 0.9 * streak(uLandSunWay, toEye, tight))
          + uLandMoon * max(0.0, uLandMoonWay.y) * (0.2 + 2.6 * streak(uLandMoonWay, toEye, tight)));
        vec3 toFire = uFireAt - vAt;
        float fire = length(toFire);
        lit += uFireGives * streak(toFire / fire, toEye, tight * 0.5) / (1.0 + 0.02 * fire * fire);
        vec3 beam = vAt - uTorchAt;
        float far = max(length(beam), 0.2);
        /* It goes further along a rail than it does along anything else. */
        lit += uTorchGives * smoothstep(uTorchCone.x, uTorchCone.y, dot(beam / far, uTorchWay)) / (1.0 + 0.06 * far);
        /* What has rusted is darker than any sky it can be seen against. */
        lit = mix(vec3(0.05, 0.043, 0.038) * (uLandAbove + uLandFill + 0.3 * uLandSun), lit, uPolished);
        #ifdef TONE_MAPPING
          lit = toneMapping(lit);
        #endif
        vec3 seen = linearToOutputTexel(vec4(lit, 1.0)).rgb;
        vec3 behind = airToward(-toEye);
        float haze = max(airBetween(away, 1.0), uMist.x * smoothstep(uMistReach.x, uMistReach.y, away));
        if (uMist.x > 0.0) behind = mix(behind, mistFire(behind, -toEye, away, haze), uMist.x);
        seen = mix(seen, behind, haze);
        if (uMistBeam.w > 0.0) seen = mistBeam(seen, -toEye, away);
        gl_FragColor = vec4(ps1Quantise(seen, gl_FragCoord.xy), 1.0);
      }
    `,
    fog: false,
  });
  followDither(material, settings);
  return { material, light };
}
