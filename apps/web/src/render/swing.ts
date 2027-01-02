/**
 * What the picture does when it is swung.
 *
 * Turning moved the body: the view trails the head, the hand trails the view,
 * the horizon leans. The picture itself was drawn as though each frame were the
 * only one. So it has a short memory. Whatever is bright leaves a streak along
 * the way it has just come: the fire as you look away from it, the light
 * between the trunks and, looking up, every star, in arcs about whatever it is
 * you are turning round.
 *
 * And it is seen through glass. Look near the sun and it flares, by as much of
 * it as the leaves are letting through, and a few pale shapes slide across the
 * other way.
 *
 * All of it is read out of the frame that has just been drawn, so nothing is
 * drawn twice, and what is in front of the sun needs no working out. If there is
 * a leaf there, there is a leaf in the picture.
 *
 * What is in their hand goes round with them, and has not come from anywhere.
 * So before the streaks are read, whatever is within reach is blacked out of the
 * picture, by its depth, and it is put back over the top of them afterwards.
 */

import * as THREE from 'three';

import { followDither, QUANTISE_GLSL, type RenderSettings } from './ps1.js';

/** How long it remembers, seconds: a steady turn leaves streaks this much of a second long. */
export const MEMORY_S = 0.1;
/** The longest one, radians, however hard it is thrown round. */
export const LONGEST = 0.5;
/** More than this between one frame and the next is a cut and not a turn. */
export const A_CUT = 0.6;
/** Breathing and walking are under this, and leave nothing. */
const STARTS = 0.025;
const FULL = 0.09;

const TAPS = 12;

/** As far as anything they are holding, metres. */
export const REACH_M = 0.95;

export interface Swing {
  readonly last: THREE.Quaternion;
  /** Which way the picture has come from and how far: an axis, as long as the angle, in the camera's own terms. */
  readonly behind: THREE.Vector3;
  running: boolean;
}

export const createSwing = (): Swing => ({ last: new THREE.Quaternion(), behind: new THREE.Vector3(), running: false });

const turn = new THREE.Quaternion();
const by = new THREE.Vector3();

/**
 * Moves it on to where the camera is now, and says how much of a streak there
 * is, 0 to 1.
 *
 * As if it had turned evenly since the last frame, which it nearly has, so that
 * a slow machine gets the same streaks as a fast one and not shorter ones.
 */
export function swingOn(swing: Swing, now: THREE.Quaternion, dt: number): number {
  turn.copy(swing.last).invert().multiply(now);
  if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  const half = Math.hypot(turn.x, turn.y, turn.z);
  const angle = 2 * Math.atan2(half, turn.w);
  swing.last.copy(now);
  if (!swing.running || dt <= 0 || angle > A_CUT) {
    swing.running = true;
    swing.behind.set(0, 0, 0);
    return 0;
  }
  by.set(turn.x, turn.y, turn.z).multiplyScalar(half > 1e-9 ? (angle / half) * (MEMORY_S / dt) : 0);
  swing.behind.sub(by).multiplyScalar(Math.exp(-dt / MEMORY_S)).add(by).clampLength(0, LONGEST);
  return THREE.MathUtils.smoothstep(swing.behind.length(), STARTS, FULL);
}

const spin = new THREE.Matrix4();

/** From a direction in the view now to where that part of the picture was looking. */
export function lookedFrom(swing: Swing, out: THREE.Matrix3): THREE.Matrix3 {
  const angle = swing.behind.length();
  if (angle < 1e-9) return out.identity();
  return out.setFromMatrix4(spin.makeRotationAxis(by.copy(swing.behind).divideScalar(angle), -angle));
}

/** Along the line through the middle of the picture (1 is the sun itself), how big, how strong, which kind, what colour. */
type Ghost = readonly [along: number, size: number, strength: number, kind: 1 | 2 | 3, red: number, green: number, blue: number];
const GHOSTS: readonly Ghost[] = [
  [1, 0.62, 0.34, 2, 1, 1, 1],
  [0.58, 0.05, 0.13, 1, 1, 0.72, 0.42],
  [0.27, 0.095, 0.07, 1, 0.5, 0.85, 0.75],
  [-0.22, 0.038, 0.16, 1, 1, 0.55, 0.36],
  [-0.46, 0.135, 0.065, 1, 0.72, 0.6, 1],
  [-0.78, 0.24, 0.09, 3, 1, 0.78, 0.5],
  [-1.16, 0.075, 0.09, 1, 0.5, 0.8, 1],
];

/** One square for the whole picture, then one for each shape. */
export function swingGeometry(): THREE.BufferGeometry {
  const corner: number[] = [];
  const ghost: number[] = [];
  const tone: number[] = [];
  const index: number[] = [];
  for (const [along, size, strength, kind, red, green, blue] of [[0, 0, 0, 0, 0, 0, 0], ...GHOSTS]) {
    const first = corner.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      corner.push(x, y, 0);
      ghost.push(along!, size!, strength!, kind!);
      tone.push(red!, green!, blue!);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3));
  geometry.setAttribute('ghost', new THREE.Float32BufferAttribute(ghost, 4));
  geometry.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3));
  geometry.setIndex(index);
  return geometry;
}

/** One square, for what is within reach. */
export function reachGeometry(): THREE.BufferGeometry {
  const geometry = swingGeometry();
  const ghost = geometry.getAttribute('ghost') as THREE.BufferAttribute;
  for (let i = 0; i < 4; i += 1) ghost.setW(i, 4);
  geometry.setDrawRange(0, 6);
  return geometry;
}

/** Which of it there is to draw this frame. */
export function drawOnly(geometry: THREE.BufferGeometry, streaks: boolean, flare: boolean): void {
  geometry.setDrawRange(streaks ? 0 : 6, (streaks ? 6 : 0) + (flare ? GHOSTS.length * 6 : 0));
}

export interface SwingUniforms {
  uFrame: THREE.IUniform<THREE.Texture | null>;
  /** The same, with what is within reach blacked out. */
  uBeyond: THREE.IUniform<THREE.Texture | null>;
  /** How deep into the picture that is, -1 to 1. */
  uReach: THREE.IUniform<number>;
  /** The tangent of half the view, across and up. */
  uHalf: THREE.IUniform<THREE.Vector2>;
  uBefore: THREE.IUniform<THREE.Matrix3>;
  uStreak: THREE.IUniform<number>;
  /** How bright a thing has to be to leave one. */
  uFloor: THREE.IUniform<number>;
  /** Where on the picture the sun or the moon is, and how strong. */
  uSource: THREE.IUniform<THREE.Vector3>;
  uTint: THREE.IUniform<THREE.Color>;
  /** How bright the picture is where nothing is in front of it. */
  uBare: THREE.IUniform<number>;
}

export type SwingMaterial = THREE.ShaderMaterial & { uniforms: SwingUniforms };

export function createSwingMaterial(settings: RenderSettings): SwingMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uFrame: { value: null },
      uBeyond: { value: null },
      uReach: { value: 0 },
      uHalf: { value: new THREE.Vector2(1, 1) },
      uBefore: { value: new THREE.Matrix3() },
      uStreak: { value: 0 },
      uFloor: { value: 0.4 },
      uSource: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uBare: { value: 0.8 },
    } satisfies SwingUniforms,
    vertexShader: /* glsl */ `
      attribute vec4 ghost;
      attribute vec3 tone;
      uniform sampler2D uFrame;
      uniform vec2 uHalf;
      uniform mat3 uBefore;
      uniform vec3 uSource;
      uniform vec3 uTint;
      uniform float uBare;
      uniform float uReach;
      varying vec3 vNow;
      varying vec3 vWas;
      varying vec2 vCorner;
      varying float vKind;
      varying vec3 vLight;

      void main() {
        vCorner = position.xy;
        vKind = ghost.w;
        vNow = vec3(position.xy * uHalf, -1.0);
        vWas = uBefore * vNow;
        vLight = vec3(0.0);
        gl_Position = vec4(position.xy, ghost.w > 3.5 ? uReach : 0.0, 1.0);
        if (ghost.w < 0.5 || ghost.w > 3.5) return;

        // How much of it is showing, from nine places on its face.
        vec2 square = vec2(uHalf.y / uHalf.x, 1.0);
        float showing = 0.0;
        for (int i = 0; i < 9; i++) {
          float r = 0.034 * sqrt(float(i) / 8.0);
          float a = float(i) * 2.39996;
          vec2 at = uSource.xy + vec2(cos(a), sin(a)) * r * square;
          vec3 there = textureLod(uFrame, at * 0.5 + 0.5, 0.0).rgb;
          showing += smoothstep(uBare - 0.12, uBare - 0.03, dot(there, vec3(0.3, 0.59, 0.11)));
        }
        vLight = mix(uTint, tone, ghost.w > 1.5 && ghost.w < 2.5 ? 0.0 : 0.6) * ghost.z * uSource.z * showing / 9.0;
        gl_Position.xy = uSource.xy * ghost.x + position.xy * ghost.y * square;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uFrame;
      uniform sampler2D uBeyond;
      uniform vec2 uHalf;
      uniform float uStreak;
      uniform float uFloor;
      varying vec3 vNow;
      varying vec3 vWas;
      varying vec2 vCorner;
      varying float vKind;
      varying vec3 vLight;
      ${QUANTISE_GLSL}

      void main() {
        if (vKind > 3.5) {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }
        vec3 light = vec3(0.0);
        vec3 here = texelFetch(uFrame, ivec2(gl_FragCoord.xy), 0).rgb;
        if (vKind < 0.5) {
          vec3 beyond = texelFetch(uBeyond, ivec2(gl_FragCoord.xy), 0).rgb;
          if (beyond == vec3(0.0) && here != vec3(0.0)) {
            gl_FragColor = vec4(here, 1.0);
            return;
          }
          // Back along the way it came. Each dot starts from a different place, so
          // that what falls between two looks is a dither and not a row of copies.
          float first = bayer4(gl_FragCoord.xy);
          for (int i = 0; i < ${TAPS}; i++) {
            float back = (float(i) + first) / ${TAPS.toFixed(1)};
            vec3 ray = mix(vNow, vWas, back);
            vec2 at = ray.xy / (uHalf * max(-ray.z, 0.05));
            if (abs(at.x) > 1.0 || abs(at.y) > 1.0) break;
            vec3 was = textureLod(uBeyond, at * 0.5 + 0.5, 0.0).rgb;
            float bright = max(was.r, max(was.g, was.b));
            float left = 1.0 - back;
            // A flame's goes out the way a coal does, yellow to red. Only dimmed, it went green.
            vec3 cooling = mix(vec3(1.0), vec3(1.0, left, left * left), clamp((was.r - was.b) * 1.6, 0.0, 1.0));
            light = max(light, was * cooling * smoothstep(uFloor, uFloor + 0.35, bright) * left);
          }
          light *= uStreak;
        } else {
          float out_ = length(vCorner);
          float six = max(abs(vCorner.x) * 0.866 + abs(vCorner.y) * 0.5, abs(vCorner.y));
          float much;
          if (vKind < 1.5) much = six > 1.0 ? 0.0 : 0.62 + 0.38 * smoothstep(0.7, 0.98, six);
          else if (vKind < 2.5) {
            // The glare: round, with six arms, from the blades of whatever this is a lens of.
            float arm = pow(abs(cos(atan(vCorner.y, vCorner.x) * 3.0)), 24.0);
            float fall = max(0.0, 1.0 - out_);
            much = fall * fall * fall * (1.0 + 0.9 * arm);
          } else much = smoothstep(0.78, 0.9, out_) * (1.0 - smoothstep(0.93, 1.0, out_));
          light = vLight * much;
          if (max(light.r, max(light.g, light.b)) < 0.004) discard;
          light += here;
        }
        gl_FragColor = vec4(ps1Quantise(light, gl_FragCoord.xy), 1.0);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    // Whichever is brighter, this or what is there. So a streak never darkens
    // anything, and a shape is what is there and a little more.
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });
  followDither(material, settings);
  return material as unknown as SwingMaterial;
}

/** The same thing over again, drawing nothing but what is nearer than arm's length. */
export function createReachMaterial(swing: SwingMaterial): SwingMaterial {
  const material = swing.clone() as SwingMaterial;
  material.uniforms = swing.uniforms;
  material.blending = THREE.NoBlending;
  material.depthTest = true;
  material.depthFunc = THREE.GreaterDepth;
  return material;
}

/** Somewhere to put the frame. The canvas has no alpha, and a copy of it may not have any either. */
export function createFrameCopy(width: number, height: number): THREE.FramebufferTexture {
  const texture = new THREE.FramebufferTexture(width, height);
  texture.format = THREE.RGBFormat;
  texture.internalFormat = 'RGB8';
  return texture;
}
