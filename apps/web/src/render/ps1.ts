/**
 * The PS1 render pipeline (ADR-0003).
 *
 * The look is reproduced from its *causes*, not applied as a filter:
 *
 *   1. Vertex jitter — the console had no sub-pixel vertex precision, so
 *      positions snapped to a coarse raster grid before the perspective
 *      divide. Reproducing it in clip space gives the real wobble, including
 *      the way it worsens with distance.
 *   2. Affine texture mapping — no perspective-correct interpolation, so
 *      textures swim across large triangles. Reproduced by carrying UV*w and
 *      dividing by an interpolated w.
 *   3. Low internal resolution + nearest upscale.
 *   4. Ordered dithering and colour quantisation.
 *   5. Short exponential fog.
 *
 * Every effect is per-material and per-tier controllable, which is what makes
 * both the sandwich fidelity bump and the accessibility "reduce effects"
 * setting possible.
 */

import * as THREE from 'three';
import { SUNWARD } from './daylight.js';
import { MIST, MIST_GLSL } from './mist.js';

/** Material fidelity tiers (ARCHITECTURE §4.2). */
export type MaterialTier = 'ps1' | 'ps1Plus' | 'hero';

export interface Ps1Params {
  /** Virtual raster width for vertex snapping. Lower = more wobble. */
  jitterResolution: number;
  /** 0 = no jitter, 1 = full PS1 wobble. */
  jitterAmount: number;
  /** 0 = perspective correct, 1 = fully affine. */
  affineness: number;
  /** Distance where fog begins to bite. */
  fogNear: number;
  fogFar: number;
}

export const TIER_PARAMS: Record<MaterialTier, Ps1Params> = {
  ps1: { jitterResolution: 160, jitterAmount: 1, affineness: 1, fogNear: 4, fogFar: 26 },
  // The SM-01 is Some More technology: crisper decals, real specular, but
  // still clearly of this world.
  ps1Plus: { jitterResolution: 320, jitterAmount: 0.45, affineness: 0.35, fogNear: 6, fogFar: 34 },
  // The finished sandwich, and the hand that is touching it. Nothing else.
  hero: { jitterResolution: 960, jitterAmount: 0, affineness: 0, fogNear: 10, fogFar: 60 },
};

/** Quality tiers scale cost, not art direction. */
export type QualityTier = 'low' | 'mid' | 'high';

export interface QualitySettings {
  /** Internal render height in pixels; width follows the aspect ratio. */
  internalHeight: number;
  shadowMapSize: number;
  maxParticles: number;
  textureScale: number;
  drawDistance: number;
  /** Marshmallow patch grid. */
  patchLongitude: number;
  patchLatitude: number;
  enableShadows: boolean;
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  low: {
    internalHeight: 180,
    shadowMapSize: 256,
    maxParticles: 90,
    textureScale: 0.5,
    drawDistance: 22,
    patchLongitude: 6,
    patchLatitude: 3,
    enableShadows: false,
  },
  mid: {
    internalHeight: 240,
    shadowMapSize: 512,
    maxParticles: 220,
    textureScale: 1,
    drawDistance: 30,
    patchLongitude: 8,
    patchLatitude: 4,
    enableShadows: true,
  },
  high: {
    internalHeight: 360,
    shadowMapSize: 1024,
    maxParticles: 420,
    textureScale: 1,
    drawDistance: 42,
    patchLongitude: 8,
    patchLatitude: 4,
    enableShadows: true,
  },
};

/**
 * Accessibility and art-direction dials.
 *
 * These are the *same* knobs: "reduce dithering" is both an accessibility
 * setting and an art control, which is why they live in one place
 * (ARCHITECTURE §11).
 */
export interface RenderSettings {
  /** 0 disables dithering entirely. */
  dither: number;
  /** 0 disables vertex jitter — helps motion sensitivity. */
  jitter: number;
  /** 0 disables affine swim. */
  affine: number;
  /** Colour depth per channel; 8 = no quantisation. */
  colorDepth: number;
  /** Multiplier on fire brightness (accessibility: fire brightness control). */
  fireBrightness: number;
  /** Multiplier on flicker speed and depth (reduced flicker). */
  flicker: number;
  /** Global contrast lift. */
  contrast: number;
  /** Reduced motion: damps camera shake and sway. */
  reducedMotion: boolean;
  /** Scales the internal resolution further. */
  resolutionScale: number;
}

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  dither: 1,
  jitter: 1,
  affine: 1,
  colorDepth: 5,
  fireBrightness: 1,
  flicker: 1,
  contrast: 1,
  reducedMotion: false,
  resolutionScale: 1,
};

// --- Shader chunks ---------------------------------------------------------

/**
 * Injected into the vertex stage. Snapping happens in clip space *before* the
 * perspective divide, which is where the original hardware lost precision.
 */
export const PS1_VERTEX_CHUNK = /* glsl */ `
uniform float uJitterResolution;
uniform float uJitterAmount;
uniform float uAffineness;
/*
 * How near a corner may be and still pull at the picture.
 *
 * The warp divides by a sum of the corners' depths. A corner behind the eye
 * has a negative one, the sum goes through nothing, and the picture runs off
 * the edge of its own cell: standing on Copperline's platform you stood on
 * bricks. The machines this is after never drew a polygon like that; they cut
 * it up as it came close, and it stopped swimming. This does the same: nearer
 * than this, every corner counts alike, which is no warp at all.
 */
const float AFFINE_NEAR = 1.5;
varying vec2 vAffineUv;
varying float vAffineW;
varying float vViewDepth;

vec4 ps1Snap(vec4 clipPosition) {
  if (uJitterAmount <= 0.0 || clipPosition.w <= 0.0) return clipPosition;
  // Convert to NDC, snap to a virtual raster, convert back.
  vec2 ndc = clipPosition.xy / clipPosition.w;
  vec2 grid = vec2(uJitterResolution, uJitterResolution * 0.75);
  vec2 snapped = floor(ndc * grid + 0.5) / grid;
  vec2 result = mix(ndc, snapped, uJitterAmount);
  return vec4(result * clipPosition.w, clipPosition.z, clipPosition.w);
}
`;

/**
 * The air in front of a thing, which is the colour of the sky behind it.
 *
 * Fog in three.js is one colour. The sky at sunrise is two, one on each side,
 * so with one fog a tree in the west faded to the orange of the east.
 */
export const AIR_GLSL = /* glsl */ `
${MIST_GLSL}
uniform vec2 uAirSun;
uniform vec3 uAirToward;
uniform vec3 uAirAway;
uniform vec4 uAirHaze;
vec3 airToward(vec3 dir) {
  float across = dot(dir.xz, uAirSun) / max(length(dir.xz), 1e-4);
  vec3 air = mix(uAirAway, uAirToward, smoothstep(${SUNWARD.from.toFixed(3)}, ${SUNWARD.to.toFixed(3)}, across));
  return uMist.x > 0.0 ? mix(air, mistColour(dir), uMist.x) : air;
}
/* How much of it there is over this many metres, with this much of the way in the ground mist. */
float airBetween(float away, float inMist) {
  return 1.0 - exp(-away * (uAirHaze.x + uAirHaze.y * inMist));
}
`;

/**
 * Where the campsite's own fog stops thickening, metres.
 *
 * It is a wood's fog: nothing until the trees and then quickly, which is what
 * gives them depth, and it had swallowed everything by forty metres because
 * past forty metres there used to be nothing. From here out it is the
 * country's air instead (`uAirHaze`), the same that the hills are seen
 * through, so that the ground runs out to meet them.
 */
export const CLEARING = 45;

/** Five bits a channel and an ordered dither, in the screen's own pixels. */
export const QUANTISE_GLSL = /* glsl */ `
uniform float uDither;
uniform float uColorDepth;

const mat4 BAYER4 = mat4(
   0.0,  8.0,  2.0, 10.0,
  12.0,  4.0, 14.0,  6.0,
   3.0, 11.0,  1.0,  9.0,
  15.0,  7.0, 13.0,  5.0
);

float bayer4(vec2 pixel) {
  int x = int(mod(pixel.x, 4.0));
  int y = int(mod(pixel.y, 4.0));
  vec4 row = (y == 0) ? BAYER4[0] : (y == 1) ? BAYER4[1] : (y == 2) ? BAYER4[2] : BAYER4[3];
  float v = (x == 0) ? row.x : (x == 1) ? row.y : (x == 2) ? row.z : row.w;
  return v / 16.0;
}

vec3 ps1Quantise(vec3 color, vec2 fragCoord) {
  if (uColorDepth >= 8.0) return color;
  float levels = pow(2.0, uColorDepth) - 1.0;
  float threshold = (bayer4(fragCoord) - 0.5) * uDither / levels;
  return floor(clamp(color + threshold, 0.0, 1.0) * levels + 0.5) / levels;
}
`;

/**
 * Injected into the fragment stage. Recovers the affine UV by dividing the
 * interpolated UV*w by the interpolated w — the classic swim.
 */
export const PS1_FRAGMENT_CHUNK = /* glsl */ `
uniform float uAffineness;
uniform float uSheen;
uniform vec2 uGlints;
uniform float uLying;
uniform float uHoldsSnow;
uniform vec2 uFlecks;
varying vec2 vAffineUv;
varying float vAffineW;
varying float vViewDepth;
${QUANTISE_GLSL}
${AIR_GLSL}
vec3 ps1Way(vec3 viewPosition) {
  return normalize((vec4(-viewPosition, 0.0) * viewMatrix).xyz);
}
vec3 ps1Air(vec3 viewPosition, float haze) {
  vec3 dir = ps1Way(viewPosition);
  vec3 air = airToward(dir);
  return uMist.x > 0.0 ? mix(air, mistFire(air, dir, length(viewPosition), haze), uMist.x) : air;
}
/* As far off as it looks: thick fog goes by in banks, and there is more of it that way or less. */
float ps1Off(vec3 viewPosition) {
  float off = length(viewPosition);
  return uMist.x > 0.0 ? off * (1.0 + 0.3 * uMist.x * mistBanks(ps1Way(viewPosition))) : off;
}

vec2 ps1Uv(vec2 perspectiveUv) {
  if (uAffineness <= 0.0) return perspectiveUv;
  vec2 affine = vAffineUv / max(vAffineW, 0.0001);
  return mix(perspectiveUv, affine, uAffineness);
}
`;

/**
 * How much air there is in front of this fragment, 0..1.
 *
 * By how far off it is and not by how deep into the picture, so that turning
 * your head does not change it.
 */
export const PS1_HAZE = /* glsl */ `max(
    smoothstep(fogNear, fogFar, min(ps1Off(vViewPosition), ${CLEARING.toFixed(1)})),
    airBetween(length(vViewPosition), 1.0)
  )`;

/** And the torch in it, when it is thick enough for a beam. */
export const PS1_BEAM = /* glsl */ `if (uMistBeam.w > 0.0) gl_FragColor.rgb = mistBeam(gl_FragColor.rgb, ps1Way(vViewPosition), length(vViewPosition));`;

/** In place of three's own fog. Exported because what grows patches it again. */
export const PS1_FOG = /* glsl */ `#ifdef USE_FOG
  float haze = ${PS1_HAZE};
  gl_FragColor.rgb = mix(gl_FragColor.rgb, ps1Air(vViewPosition, haze), haze);
  ${PS1_BEAM}
#endif`;

/**
 * three's own lighting, for the lights that get here.
 *
 * It does the whole sum for every light at every pixel, and a campsite's lamps
 * are mostly out, or in reach of one stump. For those the sum comes to nothing
 * and costs the same: with them all mounted for good it was a third of the
 * frame. The first thing it works out about a light is how much of it arrives,
 * so if that is none this stops there.
 *
 * The sum is written out again for every light. Going round a loop instead is a
 * much shorter shader, and the first picture came sooner for it, but on a
 * machine with no graphics card every one after that took two fifths longer.
 */
export const LIGHTS_THAT_REACH = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
  'RE_Direct( directLight,',
  'if ( directLight.color != vec3( 0.0 ) ) RE_Direct( directLight,',
);

/** three's own, but the geometry need not have any. See `createPs1Material`. */
const COLOUR_IF_ANY = THREE.ShaderChunk.color_vertex
  .replace('vColor *= color;', 'vColor *= mix( vec4( 1.0 ), color, uPainted );')
  .replace('vColor.rgb *= color;', 'vColor.rgb *= mix( vec3( 1.0 ), color, uPainted );');

/**
 * How much brighter than the rest of a floor a dot of it is that stands up out of
 * it: from where it begins to shine to where all of it does. And how much of a
 * floor that is all told, which is what there is to see of it from a way off,
 * where one dot of the picture is a good many of the floor's. See `glints`.
 */
export const GLINTS = { from: 1, full: 1.35, farOff: 0.28 } as const;

/** What glows evenly glows through this. */
const EVENLY = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
EVENLY.needsUpdate = true;

export interface Ps1MaterialOptions {
  tier?: MaterialTier;
  settings?: RenderSettings;
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  vertexColors?: boolean;
  /**
   * An emissive mask, so a surface can glow in some places and not others.
   *
   * The case this exists for is a burning log: a flat emissive across a whole
   * piece of wood reads as a mustard slab with the brightness turned up, and
   * what wood actually does is split along the grain and glow through the
   * splits. With a mostly-black map, turning the intensity up lights the seams
   * instead of washing the object.
   */
  emissiveMap?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  roughness?: number;
  metalness?: number;
  flatShading?: boolean;
  /**
   * How much of three's fixed dielectric reflection survives, 0..1. Default 1.
   *
   * `MeshStandardMaterial` gives every non-metal a 4% mirror term that no
   * colour can influence. On a pale prop it is a highlight. On ground whose
   * own albedo is about one per cent it was most of the light coming back: 82
   * to 99 per cent of the floor at dusk and at night, so the forest floor was
   * a grey sheet and nothing painted on it -- snow, scorch, a worn path --
   * could be seen. Dry earth and needles do not shine; wet ones do. See
   * `setSheen`.
   */
  sheen?: number;
  /**
   * For a floor: how bright what it is painted with is on the whole, linear,
   * and how much of its sheen is on all of it alike. The rest of that is on what
   * stands up out of it, and not on what is down between.
   *
   * A lamp low over wet ground is given back by all of it at once, and the same
   * amount from every dot. That was a grey sheet with a floor somewhere under it.
   * What shines out there is the top of each leaf.
   */
  glints?: { readonly mean: number; readonly evenly: number };
  /** How much of what falls stays on the top of it, 0..1. Default none. See `LYING`. */
  holdsSnow?: number;
  /** How many flecks of it there are across the sheet, and how much of where it lies first is chance. What is looked at from close by wants them as small as its paint, and lying more evenly: on a slab to stand on, one of 64 was a tile. Default 64, and all of it. */
  flecks?: readonly [across: number, chance: number];
}

/** How much snow is lying, 0..1. One for everything that is out in it. */
export const LYING: THREE.IUniform<number> = { value: 0 };

/** Uniforms shared by every PS1 material, so settings can be updated globally. */
export interface Ps1Uniforms {
  uJitterResolution: THREE.IUniform<number>;
  uJitterAmount: THREE.IUniform<number>;
  uAffineness: THREE.IUniform<number>;
  uDither: THREE.IUniform<number>;
  uColorDepth: THREE.IUniform<number>;
  uSheen: THREE.IUniform<number>;
}

/**
 * What distance fades to, on the sun's side and on the other.
 *
 * One object for every material, because there is one sky. The colours are in
 * the space the fog is mixed in, which is the framebuffer's.
 */
export const AIR = {
  /** Which way the sun is, as a unit x and z. */
  uAirSun: { value: new THREE.Vector2(0, 1) } as THREE.IUniform<THREE.Vector2>,
  uAirToward: { value: new THREE.Vector3() } as THREE.IUniform<THREE.Vector3>,
  uAirAway: { value: new THREE.Vector3() } as THREE.IUniform<THREE.Vector3>,
  /**
   * How much of it there is: what a metre of clear distance adds, what a metre
   * of ground mist adds, how deep the mist lies, and the least there is in
   * front of anything past the clearing, which is what the trees at the edge of
   * it are already standing in.
   */
  uAirHaze: { value: new THREE.Vector4(0, 0, 10, 0) } as THREE.IUniform<THREE.Vector4>,
  ...MIST,
};

/** Sets the air for this frame. Every material reads it. */
export function setAir(sunX: number, sunZ: number, toward: THREE.Color, away: THREE.Color): void {
  const length = Math.hypot(sunX, sunZ);
  // Straight up is no direction. Any will do: at that hour there is one colour.
  if (length > 1e-4) AIR.uAirSun.value.set(sunX / length, sunZ / length);
  toward.getRGB(AIR_SCRATCH, THREE.SRGBColorSpace);
  AIR.uAirToward.value.set(AIR_SCRATCH.r, AIR_SCRATCH.g, AIR_SCRATCH.b);
  away.getRGB(AIR_SCRATCH, THREE.SRGBColorSpace);
  AIR.uAirAway.value.set(AIR_SCRATCH.r, AIR_SCRATCH.g, AIR_SCRATCH.b);
}

const AIR_SCRATCH = { r: 0, g: 0, b: 0 };

/**
 * What to give a `PointsMaterial` as its size for its points to be this many
 * metres across.
 *
 * three.js makes a point smaller the further off it is and takes no account of
 * the lens, so when one narrowed everything in the picture grew but the sparks
 * and the cold air, which were left behind as specks.
 */
export function pointSize(metres: number, camera: THREE.Camera): number {
  const fov = (camera as Partial<THREE.PerspectiveCamera>).fov ?? 90;
  return metres / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
}

/**
 * Moves something further off, if it is nearer than `leastM`, along the line
 * that it is seen on. So it is where it was in the picture and does not get any
 * larger, which is as much as there is to a spark.
 */
export function noNearer(at: THREE.Vector3, eye: THREE.Vector3, leastM: number): THREE.Vector3 {
  const away = at.distanceTo(eye);
  return away < leastM && away > 1e-4 ? at.sub(eye).multiplyScalar(leastM / away).add(eye) : at;
}

const materialRegistry = new Set<{ material: THREE.Material; uniforms: Ps1Uniforms; tier: MaterialTier }>();

/**
 * Builds a standard Three.js material patched with the PS1 stages.
 *
 * Patching `MeshStandardMaterial` via `onBeforeCompile` rather than writing a
 * bespoke `ShaderMaterial` keeps Three's lighting, shadows and fog working —
 * the selective modern rendering the spec asks for sits *inside* the PS1
 * pipeline rather than beside it.
 *
 * They all come out as the same shader, because every different one has to be
 * got ready before the first picture. three writes another for a material with
 * vertex colours, and another for one with a map of where it glows. So all of
 * them have both, and those with no colours of their own say so in a uniform.
 */
export function createPs1Material(options: Ps1MaterialOptions = {}): THREE.MeshStandardMaterial {
  const tier = options.tier ?? 'ps1';
  const settings = options.settings ?? DEFAULT_RENDER_SETTINGS;
  const params = TIER_PARAMS[tier];

  const material = new THREE.MeshStandardMaterial({
    map: options.map ?? null,
    color: options.color ?? 0xffffff,
    emissive: options.emissive ?? 0x000000,
    emissiveMap: options.emissiveMap ?? EVENLY,
    emissiveIntensity: options.emissiveIntensity ?? 1,
    vertexColors: true,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    roughness: options.roughness ?? 0.85,
    metalness: options.metalness ?? 0,
    flatShading: options.flatShading ?? true,
  });

  const uniforms: Ps1Uniforms = {
    uJitterResolution: { value: params.jitterResolution },
    uJitterAmount: { value: params.jitterAmount * settings.jitter },
    uAffineness: { value: params.affineness * settings.affine },
    uDither: { value: settings.dither },
    uColorDepth: { value: settings.colorDepth },
    uSheen: { value: options.sheen ?? 1 },
  };
  material.userData['uSheen'] = uniforms.uSheen;
  material.userData['warp'] = { uniform: uniforms.uAffineness, affineness: params.affineness };
  const painted = { uPainted: { value: options.vertexColors ? 1 : 0 } };
  const outside = { uLying: LYING, uHoldsSnow: { value: options.holdsSnow ?? 0 }, uFlecks: { value: new THREE.Vector2(...(options.flecks ?? [64, 1])) }, uGlints: { value: new THREE.Vector2(options.glints?.mean ?? 0, options.glints?.evenly ?? 0) } };
  // `vertexColors` is true of all of them. This is which of them mean it.
  material.userData['uPainted'] = painted.uPainted;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, painted, outside, AIR);

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>\nuniform float uPainted;\n${PS1_VERTEX_CHUNK}`,
    );
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', COLOUR_IF_ANY);
    // Capture UV*w and w for the affine recovery, then snap the position.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vAffineW = max(gl_Position.w, AFFINE_NEAR);
      #ifdef USE_MAP
        vAffineUv = vMapUv * vAffineW;
      #else
        vAffineUv = vec2(0.0);
      #endif
      vViewDepth = -mvPosition.z;
      gl_Position = ps1Snap(gl_Position);`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${PS1_FRAGMENT_CHUNK}`,
    );
    // Sample the diffuse map through the affine UV.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 ps1Sampled = texture2D(map, ps1Uv(vMapUv));
        diffuseColor *= ps1Sampled;
      #endif`,
    );
    // Both ends of the Fresnel ramp: scaling the head-on value alone would
    // leave a grazing floor -- which is most of the floor -- as bright as ever.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      `/* Snow, on whatever faces up: a fleck here and there, and then the lot. */
      if ( uLying * uHoldsSnow > 0.0 ) {
        float up = dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        float fleck = 0.5;
        #ifdef USE_MAP
          fleck = mix( 0.5, fract( sin( dot( floor( ps1Uv( vMapUv ) * uFlecks.x ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), uFlecks.y );
        #endif
        float lies = smoothstep( 0.0, 0.25, 1.35 * uLying * uHoldsSnow * smoothstep( 0.3, 0.72, up ) - 0.9 * fleck );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.47, 0.55 ) * ( 0.9 + 0.2 * fleck ), lies );
        roughnessFactor = mix( roughnessFactor, 1.0, lies );
        metalnessFactor *= 1.0 - lies;
      }
      #include <lights_physical_fragment>
      float shines = uSheen;
      #ifdef USE_MAP
        if ( uGlints.x > 0.0 ) {
          float stands = smoothstep( ${GLINTS.from.toFixed(2)}, ${GLINTS.full.toFixed(2)}, dot( ps1Sampled.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / uGlints.x );
          stands = mix( stands, ${GLINTS.farOff.toFixed(2)}, smoothstep( 6.0, 18.0, vViewDepth ) );
          shines = min( shines, uGlints.y ) + max( 0.0, shines - uGlints.y ) * stands;
        }
      #endif
      material.specularColorBlended *= shines;
      material.specularF90 *= shines;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS_THAT_REACH);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      PS1_FOG,
    );
    // Quantise and dither at the very end, in screen space.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      gl_FragColor.rgb = ps1Quantise(gl_FragColor.rgb, gl_FragCoord.xy);`,
    );
  };

  material.customProgramCacheKey = () => 'ps1';
  materialRegistry.add({ material, uniforms, tier });
  return material;
}

/**
 * The dither and the depth for a shader of its own, kept up with the settings
 * like everybody else's. Release it with `releasePs1Material`.
 */
export function followDither(material: THREE.ShaderMaterial, settings: RenderSettings): void {
  const uniforms: Ps1Uniforms = {
    uJitterResolution: { value: 0 },
    uJitterAmount: { value: 0 },
    uAffineness: { value: 0 },
    uSheen: { value: 0 },
    uDither: { value: settings.dither },
    uColorDepth: { value: settings.colorDepth },
  };
  Object.assign(material.uniforms, { uDither: uniforms.uDither, uColorDepth: uniforms.uColorDepth });
  materialRegistry.add({ material, uniforms, tier: 'ps1' });
}

/** Changes a PS1 material's sheen after creation, for surfaces that get wet. */
export function setSheen(material: THREE.Material, sheen: number): void {
  const uniform = material.userData['uSheen'] as THREE.IUniform<number> | undefined;
  if (uniform) uniform.value = sheen;
}

/**
 * How much of its texture's warp a surface has, 0..1, for one whose corners are
 * a long way apart. On a floor of two-metre squares it is a wobble, and on one
 * of twenty it is a smear.
 */
export function setWarp(material: THREE.Material, settings: RenderSettings, much: number): void {
  const warp = material.userData['warp'] as { readonly uniform: THREE.IUniform<number>; readonly affineness: number } | undefined;
  if (warp) warp.uniform.value = warp.affineness * settings.affine * much;
}

/** Applies updated settings to every material built by `createPs1Material`. */
export function applyRenderSettings(settings: RenderSettings): void {
  for (const entry of materialRegistry) {
    const params = TIER_PARAMS[entry.tier];
    entry.uniforms.uJitterAmount.value = params.jitterAmount * settings.jitter;
    entry.uniforms.uAffineness.value = params.affineness * settings.affine;
    entry.uniforms.uDither.value = settings.dither;
    entry.uniforms.uColorDepth.value = settings.colorDepth;
  }
}

/** Releases a material from the registry (call alongside `dispose`). */
export function releasePs1Material(material: THREE.Material): void {
  for (const entry of materialRegistry) {
    if (entry.material === material) {
      materialRegistry.delete(entry);
      return;
    }
  }
}

export function registeredMaterialCount(): number {
  return materialRegistry.size;
}

// --- Pure helpers (unit tested headlessly) ---------------------------------

/** The shape the console drew. */
const CONSOLE_ASPECT = 4 / 3;

/**
 * How many pixels the world is drawn at, for a window this shape.
 *
 * The tier says how many lines, and on anything as wide as a television that is
 * the end of it. A phone held upright is not: the same number of lines down it
 * left a hundred and ten pixels across, a quarter of what the same tier drew on
 * a desk, and nothing in the world could be read. So a narrower window gets as
 * many pixels as a four by three one, arranged to suit.
 *
 * `App` asks this and nothing else. It used to work the number out for itself,
 * so this function had a floor under the width, tests to say so, and no caller.
 */
export function internalRenderSize(
  viewportWidth: number,
  viewportHeight: number,
  quality: QualitySettings,
  settings: RenderSettings = DEFAULT_RENDER_SETTINGS,
): { width: number; height: number } {
  const aspect = viewportWidth > 0 && viewportHeight > 0 ? viewportWidth / viewportHeight : CONSOLE_ASPECT;
  const upright = Math.sqrt(Math.max(1, CONSOLE_ASPECT / aspect));
  const height = Math.max(120, Math.round(quality.internalHeight * settings.resolutionScale * upright));
  return { width: Math.round(height * aspect), height };
}

/**
 * How the renderer itself is set up, as the canvas wants to be told it.
 *
 * It has to be the canvas that is told. react-three-fiber puts its own answers
 * back every time the component round it renders, and builds its first shaders
 * with them: these were set on the renderer by hand, after the first frame, so
 * every material in the game was compiled twice before anybody saw it, and then
 * the first change of stage put the shadows back to the library's. They were
 * switched on again for the devices they are switched off for.
 *
 * Reinhard and not ACES, on purpose. Something has to bring what is next to a
 * fire back under white, or a marshmallow the model has browned to 0.68 is a
 * white ball: a golden colour times a close light clips to (1, 1, 1) and has no
 * hue left to lose. ACES takes highlights towards white by design. Reinhard
 * holds their colour. The quantise and the dither run after it, on the picture
 * it has made.
 */
export function rendererSettings(quality: QualitySettings): {
  gl: Pick<THREE.WebGLRendererParameters, 'antialias' | 'powerPreference' | 'alpha'> & {
    toneMapping: THREE.ToneMapping;
    toneMappingExposure: number;
  };
  shadows: { enabled: boolean; type: THREE.ShadowMapType };
} {
  return {
    gl: {
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      toneMapping: THREE.ReinhardToneMapping,
      toneMappingExposure: 1.35,
    },
    shadows: { enabled: quality.enableShadows, type: THREE.BasicShadowMap },
  };
}

/**
 * Picks a starting quality tier from a cheap capability probe.
 *
 * Deliberately not device-string sniffing (ARCHITECTURE §10) — this is a
 * starting guess, which `AdaptiveQuality` then corrects by asking the device.
 */
export function probeQualityTier(input: {
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
  maxTextureSize?: number;
}): QualityTier {
  const memory = input.deviceMemoryGb ?? 4;
  const cores = input.hardwareConcurrency ?? 4;
  const maxTexture = input.maxTextureSize ?? 4096;
  if (maxTexture < 4096 || memory <= 2 || cores <= 2) return 'low';
  if (memory >= 8 && cores >= 8) return 'high';
  return 'mid';
}

/** Tiers in the order of what they cost. */
const TIERS: readonly QualityTier[] = ['low', 'mid', 'high'];
/** How many whole frames it goes by, taking the middle one. */
const ASKED = 12;
/** How many frames it goes on asking for, and how many it watches between. */
const WINDOW = 90;

/**
 * How much this device is given to draw.
 *
 * It asks the device what a frame costs all the way through, the drawing as
 * well as the game's own work. The drawing is the half that has to be asked
 * about. A browser hands it to the graphics card and carries on, so a clock
 * round the game's own work reads two milliseconds on a device that is managing
 * ten frames a second, and that clock is what this went by. It took every slow
 * device for a fast one, and moved it up to the most expensive picture there is
 * a second and a half after it arrived.
 *
 * The answer can only be had by waiting for the card to finish, so it is asked
 * for while the title is up, where it can go either way, and after that only if
 * frames begin to come late. From then on it can only go down, and it stays
 * there. Every change of tier builds the whole picture again in front of
 * whoever is looking at it, so one that comes and goes is worse than one that
 * is slightly wrong.
 */
export class AdaptiveQuality {
  private arriving = true;
  private asking = true;
  private lowered = false;
  /** What the last few whole frames cost. */
  private costs: number[] = [];
  private askedFor = 0;
  /** How far apart the frames have been coming. */
  private gaps: number[] = [];
  private patience = 1;

  constructor(
    public tier: QualityTier,
    private readonly targetMs = 16.7,
  ) {}

  /**
   * One frame. Returns the tier to use.
   *
   * `gapMs` is how long it has been since the last one began. `costMs` waits
   * for this one to be finished and says how long the whole of it took, and is
   * only called when that is worth waiting for.
   */
  sample(gapMs: number, costMs: () => number): QualityTier {
    if (!this.asking) this.watch(gapMs);
    else if (this.arriving) this.weighUp(gapMs, costMs());
    else this.weighDown(costMs());
    return this.tier;
  }

  /** The middle one of the last dozen, or nothing until there are a dozen. */
  private typical(costMs: number): number | null {
    // Some browsers blur their clocks on purpose. Nought is not an answer.
    if (Number.isFinite(costMs) && costMs > 0) this.costs.push(costMs);
    if (this.costs.length > ASKED) this.costs.shift();
    if (this.costs.length < ASKED) return null;
    return [...this.costs].sort((a, b) => a - b)[ASKED / 2] ?? null;
  }

  private weighUp(gapMs: number, costMs: number): void {
    const typical = this.typical(costMs);
    // Room for it three times over, because the title is much the least there
    // is to draw. This can be seen at once.
    if (typical !== null && typical < this.targetMs / 3 && !this.lowered && this.move(1)) return;
    // The other answer waits, because the first frames on any device are slow
    // ones: a second and a half, or thirty of them if they take longer.
    this.askedFor += Math.min(3, Math.max(1, gapMs / this.targetMs || 1));
    if (this.askedFor < WINDOW) return;
    // Not even with the two halves of it done side by side.
    if (typical !== null && typical > this.targetMs * 2 && this.move(-1)) return;
    this.settle();
  }

  private weighDown(costMs: number): void {
    const typical = this.typical(costMs);
    this.askedFor += 1;
    if (typical === null && this.askedFor < WINDOW) return;
    // Late, and nothing here to blame for it: a phone that is saving its
    // battery draws every other frame, however little there is in it.
    if (typical === null || typical <= this.targetMs) this.patience *= 4;
    else this.move(-1);
    this.settle();
  }

  private watch(gapMs: number): void {
    if (this.tier === 'low' || !(gapMs > 0)) return;
    this.gaps.push(gapMs);
    if (this.gaps.length < WINDOW * this.patience) return;
    // The slowest tenth, not the mean: a smooth average hides the stutters
    // players actually feel.
    const late = this.gaps.sort((a, b) => a - b)[Math.floor(this.gaps.length * 0.9)] ?? 0;
    this.gaps = [];
    this.asking = late > this.targetMs * 1.35;
  }

  /** One tier up or down, if there is one. It then has to be asked about again. */
  private move(step: 1 | -1): boolean {
    const next = TIERS[TIERS.indexOf(this.tier) + step];
    if (next === undefined) return false;
    this.tier = next;
    this.lowered ||= step < 0;
    this.costs = [];
    this.askedFor = 0;
    return true;
  }

  private settle(): void {
    this.costs = [];
    this.askedFor = 0;
    this.asking = false;
    this.arriving = false;
  }
}

/** Ordered-dither threshold for a pixel — mirrors the shader, for tests. */
export function bayer4x4(x: number, y: number): number {
  const matrix = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  const row = matrix[((y % 4) + 4) % 4] as number[];
  return (row[((x % 4) + 4) % 4] as number) / 16;
}

/** Quantises a channel with ordered dithering — mirrors the shader, for tests. */
export function quantiseChannel(value: number, depth: number, ditherThreshold: number, ditherAmount = 1): number {
  if (depth >= 8) return value;
  const levels = 2 ** depth - 1;
  const biased = value + ((ditherThreshold - 0.5) * ditherAmount) / levels;
  const clamped = Math.min(1, Math.max(0, biased));
  return Math.floor(clamped * levels + 0.5) / levels;
}

/** Snaps an NDC position to the virtual raster — mirrors the shader, for tests. */
export function snapNdc(x: number, y: number, resolution: number, amount: number): [number, number] {
  if (amount <= 0) return [x, y];
  const gx = resolution;
  const gy = resolution * 0.75;
  const sx = Math.floor(x * gx + 0.5) / gx;
  const sy = Math.floor(y * gy + 0.5) / gy;
  return [x + (sx - x) * amount, y + (sy - y) * amount];
}
