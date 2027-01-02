/**
 * Where each one of a swarm is, and how much of it can be seen.
 *
 * The simulation says how many are out and how nearly they are in step
 * (`swarm.ts` there). This is the rest of it: a few hundred points going about
 * their own affairs round the middles it has given them. Fireflies are lights,
 * and are in the water as well. The other two are flies, and are lit by what
 * everything else is.
 */

import * as THREE from 'three';
import { TAU, WATER_Y, animalFooting, clamp01, dryBy, glow, lerp, offShore, showing, smoothstep, terrainHeight, type Rng, type Swarm, type Vec3, type WildlifeCountry } from '@somemore/sim';
import { VENTS_STOP_S } from '../render/measures.js';
import { seenThroughIt } from '../render/mist.js';
import { waterMirror } from '../render/water.js';
import { WATERLINE } from './layout.js';

/** What there is to know about the picture they are in. */
export interface Lookout {
  readonly eye: Vec3;
  readonly seconds: number;
  readonly dt: number;
  /** 0..1, how dark it is. */
  readonly dark: number;
  /** How steep the water is. */
  readonly ripple: number;
  /** 0..1, how much of the day is behind them. */
  readonly daylight: number;
  /** How much there is on something here of the fire and of a torch. */
  readonly lightAt: (at: Vec3) => number;
  readonly still: boolean;
  /** 0..1, how much anything may flash. None, and it swells instead. */
  readonly flicker: number;
  /** 0..1, how far what dances over a vent has gone from it, with nothing coming out. */
  readonly scattered: number;
}

/**
 * "The steam columns collapse, the midges scatter." Not all at once: it stays
 * warm over the hole for a little. And when the vents have come back they find
 * that out one at a time.
 */
export function midgesScattered(since: number | null): number {
  if (since === null) return 0;
  return smoothstep(1.5, 9, since) * (1 - smoothstep(VENTS_STOP_S + 2, VENTS_STOP_S + 18, since));
}

/** The lamp of one of them, and what is left of it as it goes out. */
const LAMP: readonly [number, number, number] = [0.8, 1, 0.2];
const GOING: readonly [number, number, number] = [0.4, 0.62, 0.04];
/** What it lights up round itself, and how far. */
const ROUND_IT = 0x8cd030;
export const ROUND_IT_M = 0.62;
/** How big each sort is, metres. A light is as big as the glare of it. */
const ACROSS_M = { lights: 0.042, column: 0.012, carpet: 0.026 } as const;
/** A fly with the sky behind it, and one with a light on it and the night behind it. */
const AGAINST_THE_SKY = [0.022, 0.018, 0.02] as const;
const IN_A_LIGHT = [0.62, 0.56, 0.44] as const;
/** How much of the water's edge has flies on it at once, which is as much as anybody can see. */
const ALONG_M = 10;
/** How finely the edge of the water is felt for, metres. */
const EDGE_M = 0.4;
/** How near a foot can come to one of these before it goes somewhere else. */
const UNDERFOOT_M = 0.95;
/** They keep out of the clearing. */
const CLEARING_M = 4.2;

/** Brightest in the middle, and nothing by the edge. */
function softRound(): THREE.DataTexture {
  const across = 16;
  const data = new Uint8Array(across * across * 4).fill(255);
  for (let i = 0; i < across * across; i++) {
    const [x, y] = [(i % across) + 0.5 - across / 2, Math.floor(i / across) + 0.5 - across / 2];
    data[i * 4 + 3] = Math.round(255 * Math.max(0, 1 - Math.hypot(x, y) / (across / 2)) ** 2.1);
  }
  const texture = new THREE.DataTexture(data, across, across);
  texture.needsUpdate = true;
  return texture;
}

export class Cloud {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** The same points again, each as what it lights up. Only what has a light has one. */
  readonly halo: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null;
  readonly acrossM: number;
  private readonly homes: Float32Array;
  /** Where they are being looked at from. */
  private eye: Vec3 = { x: 0, y: 0, z: 0 };
  /** How far each has got out of somebody's way. */
  private readonly aside: Float32Array;
  private readonly count: number;
  private readonly edges = new Map<number, number>();

  constructor(
    readonly swarm: Swarm,
    private readonly country: WildlifeCountry,
    most: number,
    rng: Rng,
  ) {
    const { haunt, about } = swarm;
    const kind = haunt.swarms!;
    // Over a vent there are that many over each of them.
    this.count = about.length === 0 ? 0 : Math.min((haunt.many ?? 1) * (kind === 'column' ? about.length : 1), most);
    this.acrossM = ACROSS_M[kind];
    this.homes = new Float32Array(this.count * 3);
    this.aside = new Float32Array(this.count * 2);
    const { world } = country;
    for (let i = 0; i < this.count; i++) {
      const lot = about[i % about.length]!;
      const [round, out] = [rng.range(0, TAU), Math.sqrt(rng.next())];
      let [x, y, z] = [lot.x, lot.y, lot.z];
      if (kind === 'column') {
        // Thickest in the middle, and most of the way up to your chest.
        x += Math.cos(round) * out * out * 0.36;
        z += Math.sin(round) * out * out * 0.36;
        y += rng.range(-0.55, 0.95);
      } else if (kind === 'carpet') {
        // How far along the edge, and how far over it: thickest on it, and a few standing on the water.
        [x, y, z] = [rng.range(0, ALONG_M), 0, (rng.next() + rng.next() + rng.next() - 1.6) * 0.34];
      } else {
        x += Math.cos(round) * out * 2.7;
        z += Math.sin(round) * out * 2.7;
        const far = Math.hypot(x, z) || 1;
        if (far < CLEARING_M) [x, z] = [(x / far) * CLEARING_M, (z / far) * CLEARING_M];
        // Knee high, or as high as whatever is growing there, and a few of them higher.
        const over = Math.max(0.2, (country.cover?.(x, z) ?? 0) * 0.85);
        y = Math.max(WATER_Y, animalFooting(world, haunt, { x, z }).y) + over + rng.next() * rng.next() * 1.1;
      }
      this.homes.set([x, y, z], i * 3);
    }

    const geometry = new THREE.BufferGeometry();
    const drawn = kind === 'lights' ? this.count * 2 : this.count;
    for (const [name, size] of [['position', 3], ['color', 4]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(drawn * size), size).setUsage(THREE.DynamicDrawUsage));
    // The same as an eye at the treeline is, so it is nothing new to get ready.
    const ink = { vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, fog: false } as const;
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial(ink));
    this.halo = kind === 'lights' ? new THREE.Points(geometry, new THREE.PointsMaterial({ ...ink, map: softRound(), color: ROUND_IT, opacity: 0.5, blending: THREE.AdditiveBlending })) : null;
    for (const each of [this.points, this.halo]) if (each) Object.assign(each, { name: swarm.speciesId, frustumCulled: false, renderOrder: 4 });
    if (this.halo) this.halo.name = `${swarm.speciesId}-glow`;
  }

  dispose(): void {
    for (const each of [this.points, this.halo]) {
      each?.removeFromParent();
      each?.material.map?.dispose();
      each?.material.dispose();
    }
    this.points.geometry.dispose();
  }

  follow(look: Lookout): void {
    this.eye = look.eye;
    const some = this.count > 0 && showing(this.swarm) > 0.004;
    const drawn = some ? { lights: this.shine, column: this.dance, carpet: this.crawl }[this.swarm.haunt.swarms!].call(this, look) : 0;
    for (const each of [this.points, this.halo]) if (each) each.visible = drawn > 0;
    this.points.geometry.setDrawRange(0, drawn);
    if (drawn === 0) return;
    for (const name of ['position', 'color'] as const) this.points.geometry.getAttribute(name).needsUpdate = true;
  }

  private put(k: number, x: number, y: number, z: number, [r, g, b]: readonly [number, number, number], much: number): void {
    const { position, color } = this.points.geometry.attributes as Record<'position' | 'color', THREE.BufferAttribute>;
    position.setXYZ(k, x, y, z);
    const { eye } = this;
    color.setXYZW(k, r, g, b, much * seenThroughIt(Math.hypot(x - eye.x, y - eye.y, z - eye.z)));
  }

  /** Whether this one of them is among those that are out: 0..1, because it comes on and does not appear. */
  private isOut(i: number): number {
    return clamp01((showing(this.swarm) * 1.05 - (i + 0.5) / this.count) * 14);
  }

  private shine({ eye, seconds, dark, ripple, still, flicker }: Lookout): number {
    const { homes, swarm, country } = this;
    const night = clamp01(dark * 1.6 - 0.25);
    let k = 0;
    for (let i = 0; i < this.count && night > 0; i++) {
      const out = this.isOut(i);
      if (out <= 0) break;
      const [hx, hy, hz] = [homes[i * 3]!, homes[i * 3 + 1]!, homes[i * 3 + 2]!];
      const { bright: flash, since } = glow(swarm, i, hx, hz);
      const bright = lerp(0.3 - 0.3 * Math.cos(since * TAU), flash, flicker);
      if (bright < 0.03) continue;
      const own = i * 2.399;
      const x = hx + Math.sin(seconds * 0.33 + own) * 0.5 + Math.sin(seconds * 0.71 + own * 3) * 0.16;
      const z = hz + Math.cos(seconds * 0.29 + own * 1.7) * 0.5 + Math.cos(seconds * 0.63 + own) * 0.16;
      // Up a little on the way, which is how one signs its name.
      const y = hy + Math.sin(seconds * 0.4 + own * 5) * 0.1 + (still ? 0 : since * 0.6);
      const far = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      const much = bright * out * night * clamp01(1.25 - far / 42);
      const ink = bright > 0.55 ? LAMP : GOING;
      this.put(k++, x, y, z, ink, much);

      // And in the water, where the line it is seen on crosses the top of it.
      const above = eye.y - WATER_Y;
      if (!country.world.basin || above < 0.1) continue;
      const wobble = Math.sin(i * 7 + seconds * 3.1) * ripple * 0.5;
      const under = y - WATER_Y;
      const on = (above / (above + under)) * 0.985;
      const [px, pz] = [eye.x + (x + wobble - eye.x) * on, eye.z + (z - eye.z) * on];
      if (dryBy(country.world, px, pz) > -0.05) continue;
      const straight = above / Math.max(0.1, Math.hypot(x - eye.x, z - eye.z, above + under));
      // A tenth of a light in the dark is a good deal more than a tenth of one to look at.
      this.put(k++, px, WATER_Y + above * 0.015, pz, ink, much * waterMirror(Math.max(straight, ripple * 0.3)) ** 0.55 * (1 - Math.min(0.5, ripple * 2)));
    }
    return k;
  }

  /** What a fly is just now to look at: a dark thing against what light there is, or a pale one in a light of its own. */
  private inkOf(i: number, daylight: number, light: number): [number, number, number] {
    const pale = clamp01(1 - daylight * 3.2) * (0.16 + light) * (0.5 + ((i * 0.618) % 1));
    return AGAINST_THE_SKY.map((v, channel) => v + IN_A_LIGHT[channel]! * pale) as [number, number, number];
  }

  /** Up and down on the spot over the warm, each to its own time, and the whole of it swaying. */
  private dance({ seconds, daylight, lightAt, still, scattered }: Lookout): number {
    const { homes, swarm } = this;
    const { about } = swarm;
    const lit = about.map(lightAt);
    const t = seconds * (still ? 0.25 : 1);
    let k = 0;
    for (let i = 0; i < this.count; i++) {
      const out = this.isOut(i);
      if (out <= 0) break;
      const [hx, hy, hz] = [homes[i * 3]!, homes[i * 3 + 1]!, homes[i * 3 + 2]!];
      const [own, lot] = [i * 2.399, i % about.length];
      const lean = Math.sin(t * 0.5 + lot * 2) * 0.1 * (hy - about[lot]!.y + 0.6);
      const [x, y, z] = [hx + lean + Math.sin(t * (2.1 + (i % 5) * 0.3) + own) * 0.09, hy + Math.sin(t * (3.4 + (i % 7) * 0.4) + own * 3) * 0.13, hz + Math.cos(t * (1.9 + (i % 3) * 0.4) + own * 2) * 0.09];
      // With nothing to dance over they are anywhere about there, each on its own and going nowhere, and most of them are down in the ash.
      const [far, down] = [(0.5 + 3.6 * ((i * 0.618) % 1)) * scattered, (i * 0.382) % 1];
      this.put(
        k++,
        x + (Math.cos(own * 1.7) + 0.3 * Math.sin(t * 0.31 + own)) * far,
        lerp(y, Math.max(about[lot]!.y - 0.85 + 0.15, y - 0.9 * down), scattered),
        z + (Math.sin(own * 1.7) + 0.3 * Math.cos(t * 0.27 + own * 2)) * far,
        this.inkOf(i, daylight, lit[lot]!),
        out * (1 - scattered * (down < 0.3 ? 0.35 : 1)),
      );
    }
    return k;
  }

  /** How far past where the bank begins the water does, this far along it. The ground slopes, and it is where it meets. */
  private edgeAt(along: number): number {
    const at = (step: number): number => {
      const known = this.edges.get(step);
      if (known !== undefined) return known;
      const { world } = this.country;
      let past = -0.8;
      for (; past < 3; past += 0.05) {
        const { x, z } = offShore(world, past, step * EDGE_M);
        if (terrainHeight(x, z, world.seed, world.amplitude, world.basin) < WATERLINE) break;
      }
      this.edges.set(step, past);
      return past;
    };
    const step = Math.floor(along / EDGE_M);
    return lerp(at(step), at(step + 1), along / EDGE_M - step);
  }

  /** All along the edge of the water, for as far as whoever is looking can see. */
  private crawl({ eye, seconds, dt, daylight, lightAt, still }: Lookout): number {
    const { homes, aside, swarm, country } = this;
    const { basin } = country.world;
    if (!basin) return 0;
    const [cos, sin] = [Math.cos(basin.bearing), Math.sin(basin.bearing)];
    const abreast = eye.z * cos - eye.x * sin;
    const light = lightAt(offShore(country.world, 0, abreast));
    let k = 0;
    for (let i = 0; i < this.count; i++) {
      const out = this.isOut(i);
      if (out <= 0) break;
      const past = homes[i * 3 + 2]!;
      const along = abreast + (((homes[i * 3]! - abreast) % ALONG_M) + ALONG_M) % ALONG_M - ALONG_M / 2;
      const { x: hx, z: hz } = offShore(country.world, this.edgeAt(along) + past, along);
      if (Math.hypot(hx, hz) < (swarm.haunt.offM ?? 0) - 0.5) continue;
      const hy = Math.max(WATER_Y, terrainHeight(hx, hz, country.world.seed, country.world.amplitude, basin)) + 0.015;
      const own = i * 2.399;
      // Standing on the water they have the sky under them.
      const ink = this.inkOf(i, past > 0.03 ? 1 : daylight, light);
      // It opens round your feet and closes behind you.
      const [dx, dz] = [hx - eye.x, hz - eye.z];
      const far = Math.hypot(dx, dz) || 0.01;
      const push = Math.max(0, UNDERFOOT_M - far);
      const quick = Math.min(1, dt * (push > 0 ? 9 : 1.1));
      aside[i * 2]! += ((dx / far) * push - aside[i * 2]!) * quick;
      aside[i * 2 + 1]! += ((dz / far) * push - aside[i * 2 + 1]!) * quick;
      const moved = Math.hypot(aside[i * 2]!, aside[i * 2 + 1]!);
      // One in a dozen is in the air whatever you do.
      const hop = still ? 0 : Math.max(0, Math.sin(seconds * 1.7 + own * 9) - 0.86) * 0.7;
      const up = moved * 0.35 + hop;
      this.put(k++, hx + aside[i * 2]! + hop * Math.sin(own), hy + up, hz + aside[i * 2 + 1]! + hop * Math.cos(own), ink, out);
    }
    return k;
  }
}
