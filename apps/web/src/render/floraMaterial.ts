/**
 * What the trees are drawn with.
 *
 * One material per species, all of them sharing one set of uniforms for the
 * things that happen to a whole wood at once: the wind, the snow, the wet, and
 * the colour of the air a tall tree stands in.
 *
 * It is the same PS1 material as everything else (ADR-0003), patched further.
 * Four things a tree needs that a rock does not:
 *
 *   - Two colours in one draw call. The tile's bark half carries its own
 *     colour; the foliage half is grey and takes the campsite's.
 *   - Holes. Boughs are quads with the outline cut out of them.
 *   - Its own idea of which way it faces. A bough quad is lit as the part of
 *     the crown it stands for, from both sides, or half of every tree is lit
 *     from behind.
 *   - Fog that knows how high it is looking. See `floraAloft`.
 */

import * as THREE from 'three';
import { DOME_ALOFT, mix } from './daylight.js';
import {
  ATLAS_SIZE,
  floraMips,
  paintFloraAtlas,
  type BarkKind,
  type LeafKind,
} from './floraAtlas.js';
import { createPs1Material, type RenderSettings } from './ps1.js';

/** The things that happen to every tree at once. One object, shared by reference. */
export interface FloraUniforms {
  /** Which way the wind is going, as a unit x and z, and how hard, 0..1. */
  uWind: THREE.IUniform<THREE.Vector3>;
  uFloraTime: THREE.IUniform<number>;
  /** How much snow has settled, 0..1. */
  uFloraSnow: THREE.IUniform<number>;
  /** What the air is the colour of above the treeline, already in output space. */
  uFloraAloft: THREE.IUniform<THREE.Vector3>;
}

export function createFloraUniforms(): FloraUniforms {
  return {
    uWind: { value: new THREE.Vector3(1, 0, 0) },
    uFloraTime: { value: 0 },
    uFloraSnow: { value: 0 },
    uFloraAloft: { value: new THREE.Vector3(0.05, 0.07, 0.1) },
  };
}

/**
 * The colour of the air in front of something standing well above the horizon.
 *
 * Distance fog here is one colour, and it is the sky's colour at eighteen
 * degrees, because that is as high as a tree ever reached. A cedar goes to
 * fifty. Above eighteen degrees the sky darkens toward its zenith and the fog
 * did not follow, so the top of anything tall was mixed toward a paler sky
 * than the one behind it and came out as a ghost. So the fog follows.
 *
 * Kept in the same proportion to the zenith as the fog has to the haze, which
 * is what makes a fogged crown a shade darker than its own background at every
 * height instead of only at the height somebody checked.
 */
export function floraAloft(look: { sky: number; haze: number; fog: number }, cloud: number, cover: number): number {
  // How much of the sky up there is cloud: the deck's own opening curve at the
  // middle of its noise.
  const edge = 0.86 + (0.12 - 0.86) * Math.min(1, Math.max(0, cover));
  const t = Math.min(1, Math.max(0, (0.5 - edge) / 0.34));
  const overhead = mix(look.sky, cloud, t * t * (3 - 2 * t));
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const haze = Math.max(1, (look.haze >> shift) & 0xff);
    const ratio = Math.min(1, ((look.fog >> shift) & 0xff) / haze);
    out |= Math.min(255, Math.round(((overhead >> shift) & 0xff) * ratio)) << shift;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Textures                                                                   */
/* -------------------------------------------------------------------------- */

interface FloraTile {
  readonly texture: THREE.DataTexture;
  readonly leafMean: number;
}

const tiles = new Map<string, FloraTile>();

/** The painted tile for a kind of tree. Painted once and kept. */
export function getFloraTile(bark: BarkKind, leaf: LeafKind, seed: number): FloraTile {
  const key = `${bark}/${leaf}/${seed}`;
  const known = tiles.get(key);
  if (known) return known;
  const atlas = paintFloraAtlas(bark, leaf, seed);
  const texture = new THREE.DataTexture(atlas.data, ATLAS_SIZE, ATLAS_SIZE, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  // Bark repeats up a trunk. Nothing repeats sideways: the foliage half is there.
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.mipmaps = floraMips(atlas.data) as unknown as THREE.DataTexture['mipmaps'];
  texture.needsUpdate = true;
  const tile = { texture, leafMean: atlas.leafMean };
  tiles.set(key, tile);
  return tile;
}

/* -------------------------------------------------------------------------- */
/* The material                                                               */
/* -------------------------------------------------------------------------- */

const FLORA_VERTEX = /* glsl */ `
attribute vec3 aFlora;
uniform vec3 uWind;
uniform float uFloraTime;
varying vec3 vFlora;
varying vec3 vAirRay;
varying float vSkyward;
varying float vRootPhase;

/*
 * A tree in wind, in world space so a whole wood leans one way.
 *
 * Three motions, because one reads as a hinge. The trunk bends more the higher
 * you go and hardly at all at a man's height; a gust crosses the wood, so the
 * near trees bow before the far ones; and the boughs whip on their own.
 */
vec3 floraWind(vec3 world, vec3 root) {
  float h = max(world.y - root.y, 0.0);
  float phase = dot(root.xz, vec2(0.37, 0.53));
  float gust = sin(uFloraTime * 0.9 + phase * 0.6 - dot(root.xz, uWind.xy) * 0.14);
  float bend = 0.55 * h * h / (h * h + 150.0);
  float whip = sin(uFloraTime * 2.7 + phase * 1.7 + h * 1.1 + world.x * 0.8 + world.z * 1.1);
  world.xz += uWind.xy * uWind.z * (bend * (0.6 + 0.5 * gust) + aFlora.y * (0.5 + 0.8 * whip));
  world.y -= uWind.z * aFlora.y * 0.4 * whip;
  return world;
}
`;

const FLORA_PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
vec4 floraRoot = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  floraRoot = instanceMatrix * floraRoot;
#endif
mvPosition = modelMatrix * mvPosition;
floraRoot = modelMatrix * floraRoot;
mvPosition.xyz = floraWind( mvPosition.xyz, floraRoot.xyz );
vFlora = aFlora;
vAirRay = mvPosition.xyz - cameraPosition;
vRootPhase = fract( dot( floraRoot.xz, vec2( 0.173, 0.291 ) ) );
vec3 floraUp = objectNormal;
#ifdef USE_INSTANCING
  floraUp = mat3( instanceMatrix ) * floraUp;
#endif
vSkyward = normalize( mat3( modelMatrix ) * floraUp ).y;
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

const FLORA_FRAGMENT = /* glsl */ `
uniform float uFloraTime;
uniform float uFloraSnow;
uniform float uLeafGain;
uniform float uBarkGain;
uniform vec3 uFloraAloft;
varying vec3 vFlora;
varying vec3 vAirRay;
varying float vSkyward;
varying float vRootPhase;
`;

const FLORA_MAP = /* glsl */ `
/* Bark arrives in its own colours. Foliage is grey and takes the campsite's. */
diffuseColor.rgb = mix( vec3( uBarkGain ), diffuseColor.rgb * uLeafGain, vFlora.x );
diffuseColor *= ps1Sampled;
/*
 * Leaves that turn over. An aspen's leaf is pale underneath and hangs on a
 * flat stalk, so the tree glitters in air too still to feel. Done to the
 * texel rather than to the quad: moving the quad moves a clump, and it is the
 * leaves that move.
 */
if ( vFlora.z > 0.0 ) {
  vec2 leaf = floor( vMapUv * ${ATLAS_SIZE.toFixed(1)} / 2.0 );
  float own = fract( sin( dot( leaf, vec2( 12.9898, 78.233 ) ) + vRootPhase * 40.0 ) * 43758.5453 );
  diffuseColor.rgb *= 1.0 + vFlora.z * 0.55 * sin( uFloraTime * ( 2.2 + own * 2.6 ) + own * 40.0 );
}
`;

const FLORA_SNOW = /* glsl */ `
/* Snow lies on what faces up, and on the lit tips of a bough before the rest. */
if ( uFloraSnow > 0.0 ) {
  float lying = smoothstep( -0.1, 0.65, vSkyward );
  float tip = smoothstep( 0.12, 0.5, ps1Sampled.g );
  float load = uFloraSnow * lying * mix( 0.8, 0.35 + 0.65 * tip, vFlora.x );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.47, 0.55 ), load );
}
`;

const FLORA_FOG = /* glsl */ `
#ifdef USE_FOG
  float floraRise = clamp( normalize( vAirRay ).y, 0.0, 1.0 );
  vec3 floraAir = mix( fogColor, uFloraAloft, smoothstep( ${DOME_ALOFT.from.toFixed(3)}, ${DOME_ALOFT.to.toFixed(3)}, floraRise ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, floraAir, smoothstep( fogNear, fogFar, vFogDepth ) );
#endif
`;

export interface FloraMaterialOptions {
  bark: BarkKind;
  leaf: LeafKind;
  seed: number;
  settings: RenderSettings;
  shared: FloraUniforms;
  /** Brightness on the bark tile, which is painted at its real albedo. */
  barkGain?: number;
}

/** Builds one species' material. `material.color` is the foliage's colour. */
export function createFloraMaterial(options: FloraMaterialOptions): THREE.MeshStandardMaterial {
  const tile = getFloraTile(options.bark, options.leaf, options.seed);
  const material = createPs1Material({
    settings: options.settings,
    map: tile.texture,
    side: THREE.DoubleSide,
    flatShading: false,
    vertexColors: true,
    roughness: 1,
    // Needles are matt. With the fixed reflection left in, foliage this dark
    // is mostly grey shine, which is what the last trees were.
    sheen: 0.22,
  });
  material.alphaTest = 0.5;

  const own = {
    uLeafGain: { value: 1 / tile.leafMean },
    uBarkGain: { value: options.barkGain ?? 1 },
  };
  material.userData['uBarkGain'] = own.uBarkGain;

  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, options.shared, own);
    shader.vertexShader = replaceOnce(shader.vertexShader, 'void main() {', `${FLORA_VERTEX}\nvoid main() {`);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <project_vertex>', FLORA_PROJECT);
    let fragment = shader.fragmentShader;
    fragment = replaceOnce(fragment, 'void main() {', `${FLORA_FRAGMENT}\nvoid main() {`);
    fragment = replaceOnce(fragment, 'diffuseColor *= ps1Sampled;', FLORA_MAP);
    fragment = replaceOnce(fragment, '#include <color_fragment>', `#include <color_fragment>\n${FLORA_SNOW}`);
    fragment = replaceOnce(
      fragment,
      '#include <normal_fragment_begin>',
      // Three turns a double-sided normal round to face the eye. These are the
      // crown's normals and are right from either side, so it is turned back.
      '#include <normal_fragment_begin>\nnormal *= faceDirection;\nnonPerturbedNormal = normal;',
    );
    fragment = replaceOnce(fragment, '#include <fog_fragment>', FLORA_FOG);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => 'ps1-flora';
  return material;
}

/**
 * Replaces a piece of a shader, and says so if it was not there.
 *
 * `String.replace` with no match returns the string unchanged, so a patch that
 * stops matching after an upgrade turns itself off without a word.
 */
function replaceOnce(source: string, find: string, put: string): string {
  if (!source.includes(find)) throw new Error(`flora material: nothing to patch at "${find}"`);
  return source.replace(find, () => put);
}
