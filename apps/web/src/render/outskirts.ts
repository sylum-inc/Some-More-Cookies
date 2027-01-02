/**
 * Where the campsite's ground becomes the country's.
 *
 * The floor of the clearing is a painted tile times a manifest colour times a
 * gain that changes with the hour, tuned over a good many rounds for the eight
 * metres round a fire. The hills are honest colours in honest light. They meet
 * at a hundred metres or so, and wherever they met there was a line.
 *
 * So the ground carries the country's colour with it, a vertex at a time, and
 * goes over to it with distance. Past the last tree it is the hills' own ground
 * under the hills' own light, and there is nothing left to see a join between.
 */

import * as THREE from 'three';
import { LITTER_BEARINGS, type LitterEdge } from './geometry.js';
import type { Country } from './skyline.js';
import { LAND, LAND_EXPOSURE } from './skyline.js';

/** How far out the ground is really there, as half the side of a square: the grid, then these. */
export const OUTSKIRTS: readonly number[] = [78, 150];
/**
 * Between these it goes from the clearing's colour to the country's, metres.
 *
 * It starts a good way inside the trees. Seen from a camp chair, thirty metres
 * off and eighty are two degrees apart: a change that waits for the treeline
 * is a line however gradual it is on the map.
 */
const GOES_OVER = { from: 6, to: 50 } as const;
/** Mean luminance of the tile the terrain is laid in, linear. Measured off the drawn tile. */
export const TILE_MEAN = 0.034;

/**
 * Gives each vertex the colour of the country there, and how far it has gone
 * over to it. `wet` is anywhere under open water, which keeps its own bed.
 */
export function paintOutskirts(
  geometry: THREE.BufferGeometry,
  surface: Country['surface'] | undefined,
  wet: (x: number, z: number) => boolean,
  /** The bed of a creek: 1 is gravel all over and 2 is stones on top of it. */
  bed?: { readonly colour: number; readonly much: (x: number, y: number, z: number) => number } | undefined,
): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(position.count * 4);
  const srgb: [number, number, number] = [0, 0, 0];
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const stones = bed ? bed.much(x, position.getY(i), z) : 0;
    if (stones > 0) {
      colour.setHex(bed!.colour);
      out.set([colour.r, colour.g, colour.b, stones], i * 4);
      continue;
    }
    if (!surface) continue;
    const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - GOES_OVER.from) / (GOES_OVER.to - GOES_OVER.from)));
    if (t === 0 || wet(x, z)) continue;
    surface(x, z, 0, 0, srgb);
    colour.setRGB(srgb[0], srgb[1], srgb[2], THREE.SRGBColorSpace);
    out.set([colour.r, colour.g, colour.b, t * t * (3 - 2 * t)], i * 4);
  }
  geometry.setAttribute('aCountry', new THREE.BufferAttribute(out, 4));
}

/** What moves on the bed of a creek: seconds, and how much sun gets down to it. */
export const BED: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2() };

/**
 * Teaches a PS1 material to read what `paintOutskirts` wrote.
 *
 * `walked` is somewhere that people can go out on to it. Everywhere else it is
 * only ever seen from the fence, and has no grain because none could be seen.
 */
export function goOverToCountry(material: THREE.MeshStandardMaterial, walked = false): void {
  const base = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uLandSnow: LAND.uLandSnow, uLandShare: LAND.uLandShare, uBed: BED, uWalked: { value: walked ? 1 : 0 } });
    shader.vertexShader = swap(shader.vertexShader, 'void main() {', 'attribute vec4 aCountry;\nvarying vec4 vCountry;\nvarying vec2 vGroundAt;\nvoid main() {\n\tvCountry = aCountry;\n\tvGroundAt = position.xz;');
    shader.fragmentShader = swap(
      shader.fragmentShader,
      'void main() {',
      `uniform float uLandSnow;\nuniform vec3 uLandShare;\nuniform vec2 uBed;\nuniform float uWalked;\nvarying vec4 vCountry;\nvarying vec2 vGroundAt;\n${COBBLES}\nvoid main() {`,
    );
    shader.fragmentShader = swap(
      shader.fragmentShader,
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        /* It keeps the tile's grain for as long as there is any to see, and loses the clearing's light as it goes. */
        float grain = clamp(dot(ps1Sampled.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${TILE_MEAN.toFixed(3)}, 0.45, 1.9);
        float gone = min(vCountry.a, 1.0);
        float plain = (0.4 + 0.6 * gone) * mix(1.0, smoothstep(5.0, 34.0, vViewDepth), gone * uWalked);
        vec3 country = mix(vCountry.rgb, vec3(${LYING_SNOW}), uLandSnow) * mix(grain, 1.0, plain);
        /* Past one it is the bed of a creek. */
        if (vCountry.a > 1.0) {
          float under = min(1.0, (vCountry.a - 1.0) * 1.6);
          country *= mix(1.0, cobbles(vGroundAt, uBed.x), under) * (1.0 + 1.3 * under * uBed.y * sunNet(vGroundAt, uBed.x));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, country * mix(vec3(${LAND_EXPOSURE.toFixed(3)}), uLandShare, gone), gone);
      }`,
    );
  };
  material.customProgramCacheKey = () => `${key}-country`;
}

/**
 * Litter that thins out, a scrap at a time, where it stops: over the trodden
 * ground it was swept off, and over the bare ground beyond the clearing.
 *
 * Both pieces of `createGroundCoverGeometry` ask the same question of the same
 * spot, so between them they draw it once. The smallest scrap is a texel of
 * the ground's own tile.
 */
export function thinLitter(material: THREE.MeshStandardMaterial, piece: 'litter' | 'bare', edge: LitterEdge): void {
  const base = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const uniforms = {
    uWornEdge: { value: edge.worn },
    uLitterEnds: { value: new THREE.Vector3(edge.inM, edge.outer, edge.outM) },
    // Told, and not written in, so that the two of them are one thing to wait for.
    uIsLitter: { value: piece === 'litter' },
  };
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uLandSnow: LAND.uLandSnow });
    shader.vertexShader = swap(shader.vertexShader, 'void main() {', 'varying vec2 vLitterAt;\nvoid main() {\n\tvLitterAt = position.xz;');
    shader.fragmentShader = swap(
      shader.fragmentShader,
      'void main() {',
      `varying vec2 vLitterAt;\nuniform bool uIsLitter;\nuniform float uLandSnow;\n${SCRAPS}\nvoid main() {\n\tif (litterLies(vLitterAt) != uIsLitter) discard;`,
    );
    // It fills the hollows and leaves the tops of things sticking out of it, and
    // it does not last where people walk about.
    shader.fragmentShader = swap(
      shader.fragmentShader,
      '#include <color_fragment>',
      `#include <color_fragment>
      if (uLandSnow > 0.0) {
        float drifts = 0.6 * scrapDrift(vLitterAt * 0.9 + 7.0) + 0.25 * scrapDrift(vLitterAt * 3.1) + 0.15 * scrapLot(floor(vLitterAt * 32.0)).x;
        float proud = min(1.0, dot(ps1Sampled.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${(2 * TILE_MEAN).toFixed(3)});
        float lies = smoothstep(0.0, 0.3, uLandSnow * (uIsLitter ? 1.25 : 0.85) - drifts - 0.3 * proud);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.34, 0.4), lies);
      }`,
    );
  };
  material.customProgramCacheKey = () => `${key}-litter`;
}

const SCRAPS = /* glsl */ `
uniform float uWornEdge[${LITTER_BEARINGS}];
uniform vec3 uLitterEnds;

vec2 scrapLot(vec2 at) {
  return fract(sin(vec2(dot(at, vec2(127.1, 311.7)), dot(at, vec2(269.5, 183.3)))) * 43758.5453);
}

float scrapDrift(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(scrapLot(i).x, scrapLot(i + vec2(1.0, 0.0)).x, f.x), mix(scrapLot(i + vec2(0.0, 1.0)).x, scrapLot(i + 1.0).x, f.x), f.y);
}

/* Drifts of it a foot or two across, and the odd needle by itself. */
bool litterLies(vec2 at) {
  float r = length(at);
  float turn = fract(atan(at.y, at.x) / 6.2831853 + 1.0) * ${LITTER_BEARINGS}.0;
  int one = int(turn) % ${LITTER_BEARINGS};
  float from = mix(uWornEdge[one], uWornEdge[(one + 1) % ${LITTER_BEARINGS}], fract(turn));
  float thick = min((r - from) / uLitterEnds.x, (uLitterEnds.y - r) / uLitterEnds.z);
  if (thick >= 1.0) return true;
  if (thick <= 0.0) return false;
  float drift = 0.62 * scrapDrift(at * 1.9) + 0.2 * scrapDrift(at * 6.0 + 31.0) + 0.18 * scrapLot(floor(at * 32.0)).y;
  return drift < thick * 1.04 - 0.02;
}
`;

/**
 * The bed of a creek, as a multiplier: round stones of every size, each its own
 * shade and each lit from above, lying about on gravel. And, by day, the bright
 * net that sunlight makes of ripples, going over the lot of it.
 */
const COBBLES = /* glsl */ `
vec2 bedLot(vec2 at) {
  return fract(sin(vec2(dot(at, vec2(127.1, 311.7)), dot(at, vec2(269.5, 183.3)))) * 43758.5453);
}

float bedNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(bedLot(i).x, bedLot(i + vec2(1.0, 0.0)).x, f.x), mix(bedLot(i + vec2(0.0, 1.0)).x, bedLot(i + 1.0).x, f.x), f.y);
}

float cobbles(vec2 at, float t) {
  /* Seen through a surface that will not keep still. */
  vec2 p = at * 6.4 + 0.16 * vec2(sin(t * 2.3 + at.y * 7.0), sin(t * 1.9 + at.x * 6.0));
  vec2 cell = floor(p);
  float high = 0.0;
  float shade = 0.42 + 0.5 * bedLot(floor(p * 4.0)).x;
  for (int z = -1; z <= 1; z++) {
    for (int x = -1; x <= 1; x++) {
      vec2 one = cell + vec2(float(x), float(z));
      vec2 lot = bedLot(one);
      vec2 more = bedLot(one + 57.0);
      vec2 off = p - one - 0.5 - 0.8 * (lot - 0.5);
      float turn = more.x * 6.28;
      off = vec2(cos(turn) * off.x + sin(turn) * off.y, cos(turn) * off.y - sin(turn) * off.x);
      off.y *= 1.0 + 0.7 * more.y;
      float size = 0.22 + 0.5 * lot.x * lot.x;
      float dome = 1.0 - dot(off, off) / (size * size);
      if (dome > 0.0 && size * dome > high) {
        high = size * dome;
        shade = (0.55 + 0.95 * fract(lot.y * 7.7)) * (0.55 + 0.6 * sqrt(dome));
      }
    }
  }
  return shade;
}

float sunNet(vec2 at, float t) {
  float one = bedNoise(at * 3.1 + vec2(0.3, 0.7) * t);
  float two = bedNoise(at * 3.7 + 9.0 - vec2(0.6, 0.2) * t);
  return pow(1.0 - abs(one - two), 9.0);
}
`;

/** Snow on the land, linear. The same in the painting (`LAND_GLSL`). */
const LYING_SNOW = '0.72, 0.77, 0.86';

/** Replaces one piece of a shader, or says that it was not there to replace. */
function swap(source: string, find: string, put: string): string {
  if (!source.includes(find)) throw new Error(`outskirts: nothing to patch at "${find}"`);
  return source.replace(find, () => put);
}
