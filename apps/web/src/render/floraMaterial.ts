/**
 * What everything that grows is drawn with.
 *
 * One material per kind of tree and one for all the undergrowth, sharing one
 * set of uniforms for the things that happen to a whole campsite at once: the
 * wind, the snow, the wet, and the colour of the air a tall tree stands in.
 *
 * It is the same PS1 material as everything else (ADR-0003), patched further.
 * Five things a plant needs that a rock does not:
 *
 *   - Two colours in one draw call. The tile's bark half carries its own
 *     colour; the foliage half is grey and takes the campsite's.
 *   - Holes. Boughs are quads with the outline cut out of them.
 *   - Its own idea of which way it faces. A bough quad is lit as the part of
 *     the crown it stands for, from both sides, or half of every tree is lit
 *     from behind.
 *   - Light through it. A frond between you and the fire is the brightest
 *     green in the picture, and with ordinary lighting it is black.
 *   - Fog that knows how high it is looking. See `floraAloft`.
 */

import * as THREE from 'three';
import { DOME_ALOFT, mix } from './daylight.js';
import { paintBrushAtlas, type BrushKind } from './brushAtlas.js';
import {
  ATLAS_SIZE,
  floraMips,
  paintFloraAtlas,
  type BarkKind,
  type LeafKind,
} from './floraAtlas.js';
import { GUST, GUST_GLSL } from './gust.js';
import { PS1_FOG, PS1_BEAM, PS1_HAZE, createPs1Material, type RenderSettings } from './ps1.js';

/** As hard as it blows, metres a second. What is over that does nothing more to a tree. */
export const FULL_WIND_MS = 9;

/** The things that happen to every tree at once. One object, shared by reference. */
export interface FloraUniforms {
  /** Which way the wind is going, as a unit x and z, and how hard, 0..1. What a line of it on its way over has more than that is `GUST`'s. */
  uWind: THREE.IUniform<THREE.Vector3>;
  uFloraTime: THREE.IUniform<number>;
  /** How much snow has settled, 0..1. */
  uFloraSnow: THREE.IUniform<number>;
  /** What the air is the colour of above the treeline, already in output space. */
  uFloraAloft: THREE.IUniform<THREE.Vector3>;
  /** Where somebody is wading through it, as x and z. */
  uWalker: THREE.IUniform<THREE.Vector2>;
  /** How high the water here once came, up the world, or nowhere near. */
  uHighWater: THREE.IUniform<number>;
}

/** Where it never did. */
export const NO_FLOOD = -1e4;

export function createFloraUniforms(): FloraUniforms {
  return {
    uWind: { value: new THREE.Vector3(1, 0, 0) },
    uFloraTime: { value: 0 },
    uFloraSnow: { value: 0 },
    uFloraAloft: { value: new THREE.Vector3(0.05, 0.07, 0.1) },
    uWalker: { value: new THREE.Vector2(1e4, 1e4) },
    uHighWater: { value: NO_FLOOD },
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

export interface FloraTile {
  readonly texture: THREE.DataTexture;
  readonly leafMean: number;
}

const tiles = new Map<string, FloraTile>();

function keep(key: string, paint: () => { data: Uint8Array; leafMean: number }): FloraTile {
  const known = tiles.get(key);
  if (known) return known;
  const atlas = paint();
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

/** The painted tile for a kind of tree. Painted once and kept. */
export function getFloraTile(bark: BarkKind, leaf: LeafKind, seed: number): FloraTile {
  return keep(`${bark}/${leaf}/${seed}`, () => paintFloraAtlas(bark, leaf, seed));
}

/** One tile for everything low that grows at a campsite. */
export function getBrushTile(kinds: readonly BrushKind[], seed: number): FloraTile {
  return keep(`brush/${kinds.join('/')}/${seed}`, () => paintBrushAtlas(kinds, seed));
}

/* -------------------------------------------------------------------------- */
/* The material                                                               */
/* -------------------------------------------------------------------------- */

const FLORA_VERTEX = /* glsl */ `
attribute vec3 aFlora;
uniform vec3 uWind;
${GUST_GLSL}
uniform vec2 uWalker;
uniform float uFloraTime;
uniform float uField;
uniform float uReach;
varying vec3 vFlora;
varying vec3 vAirRay;
varying float vSkyward;
varying float vRootPhase;
varying float vBow;

/* How hard it is blowing there, 0..1. */
float windThere(float gusts) {
  return min(uWind.z + gusts / ${FULL_WIND_MS.toFixed(1)}, 1.0);
}

/*
 * A tree in wind, in world space so a whole wood leans one way.
 *
 * Three motions, because one reads as a hinge. The trunk bends more the higher
 * you go and hardly at all at a man's height; a gust crosses the wood, so the
 * near trees bow before the far ones; and the boughs whip on their own.
 */
vec3 floraWind(vec3 world, vec3 root) {
  float h = max(world.y - root.y, 0.0);
  float hard = windThere(gustAt(root.xz));
  float phase = dot(root.xz, vec2(0.37, 0.53));
  float gust = sin(uFloraTime * 0.9 + phase * 0.6 - dot(root.xz, uWind.xy) * 0.14);
  float bend = 0.55 * h * h / (h * h + 150.0);
  float whip = sin(uFloraTime * 2.7 + phase * 1.7 + h * 1.1 + world.x * 0.8 + world.z * 1.1);
  world.xz += uWind.xy * hard * (bend * (0.6 + 0.5 * gust) + aFlora.y * (0.5 + 0.8 * whip));
  world.y -= hard * aFlora.y * 0.4 * whip;
  return world;
}

/*
 * Low growth in wind, and under somebody's boots.
 *
 * "It has to move as one surface or the whole place dies." So the gust is a
 * front that runs downwind across the whole field at about walking pace, its
 * line bent so that it is not a ripple tank, and every plant bows as it goes
 * by and stands up behind it. How far over it is goes to the fragment stage:
 * a field in wind is seen as bands of light more than as movement.
 *
 * And when a line of wind comes over it that is as hard as that, "the grass goes
 * flat": it lies down and it stays down, until that has gone by.
 */
vec3 fieldWind(vec3 world, vec3 root) {
  float h = max(world.y - root.y, 0.0);
  float downwind = dot(root.xz, uWind.xy);
  float abeam = dot(root.xz, vec2(-uWind.y, uWind.x));
  float front = sin(downwind * 0.8 - uFloraTime * 2.3 + 1.4 * sin(abeam * 0.33 + downwind * 0.1));
  float rush = pow(0.5 + 0.5 * front, 1.7);
  float shiver = sin(uFloraTime * 6.1 + dot(root.xz, vec2(3.1, 4.7)) + h * 3.0);
  float gusts = gustAt(root.xz);
  float hard = windThere(gusts);
  float lies = smoothstep(2.5, 6.0, gusts);
  vBow = mix(hard * rush, 0.8 + 0.3 * rush, lies);
  float over = mix(hard * (0.3 + 1.5 * rush + 0.16 * shiver), 2.15 + 0.12 * rush + 0.06 * shiver, lies);
  world.xz += uWind.xy * aFlora.y * over;
  world.y -= aFlora.y * 0.45 * over * over;
  // Parted by whoever is walking through it, and closed again behind them.
  vec2 off = root.xz - uWalker;
  float near = 1.0 - smoothstep(0.2, 1.15, length(off));
  world.xz += normalize(off + vec2(1e-3)) * near * h * 0.6;
  world.y -= near * h * 0.4;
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
vBow = 0.0;
mvPosition.xyz = uField > 0.5 ? fieldWind( mvPosition.xyz, floraRoot.xyz ) : floraWind( mvPosition.xyz, floraRoot.xyz );
/* Sinks into the ground at the edge of what is drawn, instead of winking out. */
mvPosition.xyz = mix( floraRoot.xyz, mvPosition.xyz, 1.0 - smoothstep( uReach - 5.0, uReach, distance( floraRoot.xz, cameraPosition.xz ) ) );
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
uniform float uSnowHold;
uniform float uLeafGain;
uniform float uBarkGain;
uniform vec2 uThin;
uniform vec3 uFloraAloft;
uniform float uHighWater;
varying vec3 vFlora;
varying vec3 vAirRay;
varying float vSkyward;
varying float vRootPhase;
varying float vBow;
`;

/**
 * Light that comes through instead of bouncing off.
 *
 * Strongest looking straight into it, which is where the fire is when you are
 * the one in the ferns, and yellower than the leaf is, because that is the
 * part of firelight a leaf lets by.
 */
const THIN_LIGHT = /* glsl */ `
	float floraFacing = dot( geometryNormal, directLight.direction );
	float floraInto = saturate( - dot( geometryViewDir, directLight.direction ) );
	float floraThrough = mix( uThin.x, uThin.y, vFlora.x ) * saturate( 0.3 - 0.7 * floraFacing ) * ( 0.55 + 1.1 * floraInto * floraInto );
	reflectedLight.directDiffuse += floraThrough * vec3( 1.2, 1.08, 0.55 ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
`;

const FLORA_MAP = /* glsl */ `
/* Bark arrives in its own colours. Foliage is grey and takes the campsite's. */
diffuseColor.rgb = mix( vec3( uBarkGain ), diffuseColor.rgb * uLeafGain, vFlora.x );
diffuseColor *= ps1Sampled;
/*
 * "A dark tide line on every trunk at exactly that height." All of them at the
 * one height, whatever the tree and however it leans, because it was the water
 * that drew it; and what was under that for a while has never been as pale since.
 */
float floraUnder = uHighWater - vAirRay.y - cameraPosition.y;
if ( floraUnder > 0.0 && vFlora.x < 0.5 ) diffuseColor.rgb *= floraUnder < 0.15 ? vec3( 0.3, 0.28, 0.26 ) : vec3( 0.72, 0.7, 0.68 );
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
/* Bent over, a blade shows its pale side: the bands that cross a field. */
diffuseColor.rgb *= 1.0 + vBow * min( vFlora.y * 5.0, 1.0 ) * 0.55;
`;

const FLORA_SNOW = /* glsl */ `
/* Snow lies on what faces up, and on the lit tips of a bough before the rest. */
if ( uFloraSnow > 0.0 ) {
  float lying = smoothstep( -0.1, 0.65, vSkyward );
  float tip = smoothstep( 0.12, 0.5, ps1Sampled.g );
  float load = uFloraSnow * uSnowHold * lying * mix( 0.8, 0.35 + 0.65 * tip, vFlora.x );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.47, 0.55 ), load );
}
`;

const FLORA_FOG = /* glsl */ `
#ifdef USE_FOG
  float floraRise = clamp( normalize( vAirRay ).y, 0.0, 1.0 );
  float haze = ${PS1_HAZE};
  vec3 floraAir = mix( ps1Air( vViewPosition, haze ), uFloraAloft, smoothstep( ${DOME_ALOFT.from.toFixed(3)}, ${DOME_ALOFT.to.toFixed(3)}, floraRise ) * ( 1.0 - uMist.x ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, floraAir, haze );
  ${PS1_BEAM}
#endif
`;

export interface FloraMaterialOptions {
  tile: FloraTile;
  settings: RenderSettings;
  shared: FloraUniforms;
  /** How much light comes through it: what has its own colour, then leaves. */
  thin?: readonly [number, number];
  /** Low enough to wade through. Bends as a field and parts for a walker. */
  field?: boolean;
  /** Metres from the eye at which it has sunk into the ground. */
  reach?: number;
  /** How much of the snow stays on it, 0..1. */
  snowHold?: number;
}

/** Builds one material. `material.color` is the foliage's colour. */
export function createFloraMaterial(options: FloraMaterialOptions): THREE.MeshStandardMaterial {
  const { tile } = options;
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
    // What the tile painted in its own colours is painted at its real albedo.
    uBarkGain: { value: 1 },
    uThin: { value: new THREE.Vector2(...(options.thin ?? [0, 0.4])) },
    uField: { value: options.field ? 1 : 0 },
    uReach: { value: options.reach ?? 1e6 },
    uSnowHold: { value: options.snowHold ?? 1 },
    // All that is low has come up since.
    ...(options.field ? { uHighWater: { value: NO_FLOOD } } : {}),
  };
  material.userData['uBarkGain'] = own.uBarkGain;

  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, options.shared, GUST, own);
    shader.vertexShader = replaceOnce(shader.vertexShader, 'void main() {', `${FLORA_VERTEX}\nvoid main() {`);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <project_vertex>', FLORA_PROJECT);
    let fragment = shader.fragmentShader;
    fragment = replaceOnce(fragment, '#include <common>', `#include <common>\n${FLORA_FRAGMENT}`);
    fragment = replaceOnce(
      fragment,
      '#include <lights_physical_pars_fragment>',
      replaceOnce(
        THREE.ShaderChunk.lights_physical_pars_fragment,
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        `${THIN_LIGHT}\n\tfloat dotNL = saturate( floraFacing );`,
      ),
    );
    fragment = replaceOnce(fragment, 'diffuseColor *= ps1Sampled;', FLORA_MAP);
    fragment = replaceOnce(fragment, '#include <color_fragment>', `#include <color_fragment>\n${FLORA_SNOW}`);
    fragment = replaceOnce(
      fragment,
      '#include <normal_fragment_begin>',
      // Three turns a double-sided normal round to face the eye. These are the
      // crown's normals and are right from either side, so it is turned back.
      '#include <normal_fragment_begin>\nnormal *= faceDirection;\nnonPerturbedNormal = normal;',
    );
    fragment = replaceOnce(fragment, PS1_FOG, FLORA_FOG);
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
