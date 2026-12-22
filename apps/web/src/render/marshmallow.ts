/**
 * The marshmallow on the end of the stick.
 *
 * The model knows thirty-two patches of it: how hot each is, how dry, how
 * brown, how burnt. This is what those look like, and it is most of what a
 * player has to go on for the longest thing they do here, so two promises are
 * kept that were not:
 *
 *   - It is drawn the way round it is being cooked. The model stands it on end
 *     and heats it from the side the fire is on; it is drawn lying along a
 *     stick that is held out over the fire, so that side is the one underneath.
 *     It used to be drawn at whatever angle the numbers gave, and turning the
 *     other way, so the brown came out somewhere different from where the heat
 *     was and moved when the player turned it.
 *   - It toasts in blotches. Colouring eight wedges by eight numbers made a
 *     beach ball. The patches are blended and then roughened, a texel at a
 *     time, on a small sheet of its own.
 *
 * Its own space: +Z along the stick away from the player, +Y up, +X to their
 * left. See `placeStick` in `scene/roast.ts`.
 */

import * as THREE from 'three';
import { clamp01, patchColor, Rng, smoothstep, type MarshmallowState } from '@somemore/sim';

/** Texels round it, and from the far end to the near one. About three millimetres each. */
export const SKIN_AROUND = 48;
export const SKIN_ALONG = 32;
const AROUND = 16;

/**
 * Its outline from the middle of the far end to the middle of the near one: how
 * far along, in half lengths, and how wide, in radii. Flat ends, soft shoulders.
 */
const OUTLINE: readonly (readonly [along: number, wide: number])[] = [
  [-1.05, 0], [-1.05, 0.36], [-1.03, 0.68], [-0.96, 0.88], [-0.82, 0.98], [-0.45, 1.02],
  [0, 1.03],
  [0.45, 1.02], [0.82, 0.98], [0.96, 0.88], [1.03, 0.68], [1.05, 0.36], [1.05, 0],
];

/**
 * How far round it is, from the side that is over the fire.
 *
 * `rotation` is the model's, about its own upright axis; which way the fire
 * lies from there depends on which side of the pit it is being held from.
 */
export function turnOverFire(marshmallow: Pick<MarshmallowState, 'rotation' | 'position'>): number {
  return marshmallow.rotation - Math.atan2(-marshmallow.position.z, -marshmallow.position.x);
}

export interface MarshmallowMesh {
  readonly geometry: THREE.BufferGeometry;
  /** What colour it is, and where it glows. */
  readonly skin: THREE.DataTexture;
  readonly glow: THREE.DataTexture;
  /** Brings all three up to date. `seconds` only makes the embers in it move. */
  update(marshmallow: MarshmallowState, seconds?: number): void;
  dispose(): void;
}

/** Where a texel gets its numbers from: four patches, and how much of each. */
interface Sample {
  readonly from: readonly [number, number, number, number];
  readonly share: readonly [number, number, number, number];
  /** Towards the middle of an end every side of it is the same distance away. */
  readonly spread: number;
  readonly row: number;
  readonly along: number;
  readonly wide: number;
}

function sheet(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array(SKIN_AROUND * SKIN_ALONG * 4), SKIN_AROUND, SKIN_ALONG, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Blobs a few texels across that meet up at the seam, 0..1. */
function blotches(seed: string, across: number, down: number): Float32Array {
  const rng = new Rng(seed);
  const grid = Array.from({ length: across * (down + 1) }, () => rng.next());
  const out = new Float32Array(SKIN_AROUND * SKIN_ALONG);
  const ease = (t: number): number => t * t * (3 - 2 * t);
  for (let y = 0; y < SKIN_ALONG; y++) {
    for (let x = 0; x < SKIN_AROUND; x++) {
      const gx = (x / SKIN_AROUND) * across;
      const gy = (y / SKIN_ALONG) * down;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const tx = ease(gx - x0);
      const ty = ease(gy - y0);
      const at = (i: number, j: number): number => grid[(j % (down + 1)) * across + (i % across)]!;
      out[y * SKIN_AROUND + x] =
        (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) +
        (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
    }
  }
  return out;
}

export function createMarshmallowMesh(marshmallow: MarshmallowState): MarshmallowMesh {
  const { radius, halfLength, patches } = marshmallow;
  const columns = patches.reduce((most, patch) => Math.max(most, patch.column), 0) + 1;
  const rows = patches.reduce((most, patch) => Math.max(most, patch.row), 0) + 1;

  // How far down the sheet each corner of the outline is, by the distance over
  // the surface, so that a texel is the same size on an end as on the side.
  const over = [0];
  for (let i = 1; i < OUTLINE.length; i++) {
    const [a, w] = OUTLINE[i]!;
    const [pa, pw] = OUTLINE[i - 1]!;
    over.push(over[i - 1]! + Math.hypot((a - pa) * halfLength, (w - pw) * radius));
  }
  const whole = over[over.length - 1]!;

  const samples: Sample[] = [];
  for (let y = 0; y < SKIN_ALONG; y++) {
    const at = ((y + 0.5) / SKIN_ALONG) * whole;
    let i = 1;
    while (i < over.length - 1 && over[i]! < at) i++;
    const t = (at - over[i - 1]!) / (over[i]! - over[i - 1]! || 1);
    const along = OUTLINE[i - 1]![0] + (OUTLINE[i]![0] - OUTLINE[i - 1]![0]) * t;
    const wide = OUTLINE[i - 1]![1] + (OUTLINE[i]![1] - OUTLINE[i - 1]![1]) * t;
    const row = clamp01((along + 1) / 2) * (rows - 1);
    const r0 = Math.floor(row);
    const r1 = Math.min(rows - 1, r0 + 1);
    for (let x = 0; x < SKIN_AROUND; x++) {
      const column = ((x + 0.5) / SKIN_AROUND) * columns;
      const c0 = Math.floor(column) % columns;
      const c1 = (c0 + 1) % columns;
      const tr = row - r0;
      const tc = column - Math.floor(column);
      samples.push({
        from: [r0 * columns + c0, r0 * columns + c1, r1 * columns + c0, r1 * columns + c1],
        share: [(1 - tr) * (1 - tc), (1 - tr) * tc, tr * (1 - tc), tr * tc],
        spread: 1 - smoothstep(0.05, 0.8, wide),
        row: Math.round(row),
        along,
        wide,
      });
    }
  }

  // Two sizes of blotch for where it browns, one for where it burns, and dots.
  const large = blotches('marshmallow-brown', 9, 6);
  const small = blotches('marshmallow-brown-small', 24, 16);
  const burnt = blotches('marshmallow-char', 14, 9);
  const dots = new Rng('marshmallow-dots');
  const dot = Float32Array.from({ length: SKIN_AROUND * SKIN_ALONG }, () => dots.next());
  // Nobody ever cut a round one: each corner is a little in or out.
  const lump = new Rng('marshmallow-lumps');
  const lumps = Float32Array.from({ length: OUTLINE.length * AROUND }, () => lump.range(-1, 1));

  const across = AROUND + 1;
  const count = OUTLINE.length * across;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  const index: number[] = [];
  for (let i = 0; i < OUTLINE.length; i++) {
    for (let k = 0; k < across; k++) {
      const v = i * across + k;
      uv.setXY(v, k / AROUND, over[i]! / whole);
      if (i + 1 < OUTLINE.length && k < AROUND) {
        index.push(v, v + across, v + 1, v + 1, v + across, v + across + 1);
      }
    }
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(index);
  // It swells and it hangs; this holds all of it whichever way round it is.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), (radius + halfLength) * 1.6);

  // Which way the surface faces at each corner of the outline: (out, along).
  const slope = OUTLINE.map((_, i): readonly [number, number] => {
    const [a0, w0] = OUTLINE[Math.max(0, i - 1)]!;
    const [a1, w1] = OUTLINE[Math.min(OUTLINE.length - 1, i + 1)]!;
    const da = (a1 - a0) * halfLength;
    const dw = (w1 - w0) * radius;
    const size = Math.hypot(da, dw) || 1;
    return [da / size, dw / size];
  });

  const shape = (state: MarshmallowState): void => {
    const turn = turnOverFire(state);
    // They puff up before they give way.
    const puff = 1 + 0.12 * smoothstep(0.02, 0.4, state.melt);
    const soft = 0.012 + 0.035 * clamp01(state.melt);
    const sag = state.sag;
    for (let i = 0; i < OUTLINE.length; i++) {
      const [along, wide] = OUTLINE[i]!;
      const [out, end] = slope[i]!;
      for (let k = 0; k < across; k++) {
        const v = i * across + k;
        const angle = (k / AROUND) * Math.PI * 2 + turn;
        // The model's fire side is straight down, and turning it to the right
        // takes the top of it to the player's right, which is -X.
        const x = Math.sin(angle);
        const y = -Math.cos(angle);
        const r = radius * wide * puff * (1 + lumps[i * AROUND + (k % AROUND)]! * soft);
        // What has gone soft hangs off the stick, and more of it underneath.
        const hung = y * r * (y < 0 ? 1 + sag * 0.5 : 1 - sag * 0.12) - sag * radius * 0.24;
        position.setXYZ(v, x * r * (1 - sag * 0.07), hung, -along * halfLength * (1 + (puff - 1) * 0.4));
        normal.setXYZ(v, x * out, y * out, end);
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  };

  const skin = sheet();
  const glow = sheet();
  const colour: [number, number, number] = [0, 0, 0];
  const texel = { brown: 0, char: 0, aflame: 0 };
  const ring = Array.from({ length: rows }, () => ({ brown: 0, char: 0, blister: 0, hot: 0, aflame: 0 }));

  const paint = (state: MarshmallowState, seconds: number): void => {
    const now = state.patches;
    for (const mean of ring) mean.brown = mean.char = mean.blister = mean.hot = mean.aflame = 0;
    for (const patch of now) {
      const mean = ring[patch.row]!;
      mean.brown += patch.brown / columns;
      mean.char += patch.char / columns;
      mean.blister += patch.blister / columns;
      mean.hot += patch.temperatureC / columns;
      mean.aflame += patch.aflame / columns;
    }
    const paintSkin = skin.image.data as Uint8Array;
    const paintGlow = glow.image.data as Uint8Array;
    for (let i = 0; i < samples.length; i++) {
      const { from, share, spread, row, along, wide } = samples[i]!;
      let brown = 0;
      let char = 0;
      let blister = 0;
      let hot = 0;
      let aflame = 0;
      for (let k = 0; k < 4; k++) {
        const patch = now[from[k]!]!;
        const part = share[k]!;
        brown += patch.brown * part;
        char += patch.char * part;
        blister += patch.blister * part;
        hot += patch.temperatureC * part;
        aflame += patch.aflame * part;
      }
      const mean = ring[row]!;
      brown += (mean.brown - brown) * spread;
      char += (mean.char - char) * spread;
      blister += (mean.blister - blister) * spread;
      hot += (mean.hot - hot) * spread;
      aflame += (mean.aflame - aflame) * spread;

      // Rough where it is part way there, and even where it is all one thing.
      const rough = (large[i]! - 0.5) * 0.7 + (small[i]! - 0.5) * 0.5;
      texel.brown = clamp01(brown + rough * 1.5 * brown * (1 - brown));
      texel.char = clamp01(char + (burnt[i]! - 0.5 + rough * 0.4) * 2.4 * char * (1 - char));
      patchColor(texel, colour);

      let light = 0.965 + dot[i]! * 0.05;
      // Bubbles: a bright one, and its own shade on the texel below it.
      if (dot[i]! > 1 - blister * 0.3) light *= 1.2;
      else if (dot[(i + SKIN_AROUND) % dot.length]! > 1 - blister * 0.3) light *= 0.72;
      // Where the ends turn over, and where the stick goes in.
      if (Math.abs(along) > 0.9 && wide > 0.7) light *= 0.95;
      if (wide < 0.24) light *= 0.66;

      const red = colour[0] * light;
      const green = colour[1] * light;
      const blue = colour[2] * light;
      const at = i * 4;
      paintSkin[at] = Math.min(255, red * 255);
      paintSkin[at + 1] = Math.min(255, green * 255);
      paintSkin[at + 2] = Math.min(255, blue * 255);
      paintSkin[at + 3] = 255;

      /*
       * What the fire gives back off sugar held over it, which a point of light
       * in the pit cannot, and which is most of what lights the side of it the
       * player sees. Then the cracks in what has burnt, while they are hot.
       */
      const crack = 1 - Math.min(1, Math.abs(burnt[i]! - 0.5) * 9);
      const ember = crack * smoothstep(170, 300, hot) * smoothstep(0.2, 0.6, char);
      const alight = aflame * (0.35 + 0.3 * Math.sin(seconds * 11 + small[i]! * 40 + along * 5));
      paintGlow[at] = Math.min(255, 107 * red + 255 * ember + 255 * alight);
      paintGlow[at + 1] = Math.min(255, 58 * green + 74 * ember + 118 * alight);
      paintGlow[at + 2] = Math.min(255, 24 * blue + 10 * ember + 22 * alight);
      paintGlow[at + 3] = 255;
    }
    skin.needsUpdate = true;
    glow.needsUpdate = true;
  };

  let shaped = Number.NaN;
  let painted = Number.NaN;
  return {
    geometry,
    skin,
    glow,
    update(state, seconds = 0) {
      const shapeOf = turnOverFire(state) * 1000 + state.melt * 7919;
      if (shapeOf !== shaped) {
        shaped = shapeOf;
        shape(state);
      }
      // Repainted when there is a texel's worth of difference, or while it burns.
      let sum = 0;
      for (const patch of state.patches) sum += patch.brown + patch.char * 2 + patch.blister + (patch.char > 0.2 ? patch.temperatureC * 0.004 : 0);
      const paintOf = Math.round(sum * 40) + (state.burning ? Math.floor(seconds * 12) : 0) * 1e6;
      if (paintOf !== painted) {
        painted = paintOf;
        paint(state, seconds);
      }
    },
    dispose() {
      geometry.dispose();
      skin.dispose();
      glow.dispose();
    },
  };
}
