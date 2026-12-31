/**
 * A broad blade of grass, held between two thumbs.
 *
 * It is a strip with a rib down the middle of it, green where it was down among
 * the others and dry at the end that was not. It is held along the slot between
 * the thumbs, nearly edge on, and what there is of it over the top of them is
 * let go. All that ever moves is where each cross-section of it is.
 *
 * Laid out as a hand is: (right, up, away) in metres from the middle of the slot,
 * and drawn with +Z away and +X to their left.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { fillCell, mix, paintSheet, sheetTexture, type Ink } from './sheet.js';

/** Dots across it and along it. */
export const BLADE_SHEET = 64;
const ACROSS = 7;

/** From under the thumbs to the end of it, and how wide that is at the widest, metres. */
export const BLADE = { from: -0.05, to: 0.118, wide: 0.0125 } as const;
/** Where the tops of the thumbs are, which is as far as anybody has hold of it. */
const HELD_TO = 0.044;
const CUTS = 14;

const GREEN: Ink = [96, 122, 44];
const PALE: Ink = [150, 166, 84];
const DEEP: Ink = [62, 88, 34];
const DRY: Ink = [166, 146, 82];

let sheet: THREE.DataTexture | null = null;

/** One strip of it, the length of the sheet, and the rest is more of the same. */
export function bladeTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const rng = new Rng('blade');
  const veins = Array.from({ length: BLADE_SHEET }, () => rng.range(0.9, 1.08));
  const data = paintSheet(BLADE_SHEET, (put) => {
    fillCell(put, { x: 0, y: 0, w: BLADE_SHEET, h: BLADE_SHEET }, (x, y) => {
      const off = Math.abs((x % ACROSS) - 3);
      // The end of it is the top of the sheet, and has been in the sun.
      const ink = mix(off === 0 ? PALE : off === 3 ? DEEP : GREEN, DRY, Math.max(0, 1 - y / 22));
      const k = veins[x]! * (0.95 + ((x * 5 + y * 3) % 7) * 0.014);
      return [ink[0] * k, ink[1] * k, ink[2] * k];
    });
  });
  sheet = sheetTexture(data, BLADE_SHEET);
  return sheet;
}

/** How it lies at one moment: how far over the end of it has gone, and what it is doing. */
export interface BladeLies {
  /** 0..1 how tight it is held. */
  readonly tight: number;
  /** 0..1 how hard it is being blown on, which takes the end of it away from them. */
  readonly breath: number;
  /** How far to one side the slot of it is at this moment, and the end, -1..1. */
  readonly shake: number;
  readonly flap: number;
}

export class Blade {
  readonly geometry = new THREE.BufferGeometry();
  private readonly position: THREE.BufferAttribute;

  constructor() {
    // Both faces of every length of it, and nothing shared: it is lit flat.
    const corners = CUTS * 12;
    this.position = new THREE.BufferAttribute(new Float32Array(corners * 3), 3);
    const [uv, color] = [new Float32Array(corners * 2), new Float32Array(corners * 3)];
    for (let i = 0; i < CUTS; i++) {
      // Four corners of it, twice.
      for (let k = 0; k < 12; k++) {
        const [far, right] = CORNERS[k % 6]!;
        const at = i * 12 + k;
        uv.set([(right ? ACROSS - 0.2 : 0.2) / BLADE_SHEET, 0.01 + ((i + far) / CUTS) * 0.98], at * 2);
        // Down between the thumbs there is not much light on it.
        const up = this.up(i + far);
        const lit = 0.5 + 0.5 * THREE.MathUtils.smoothstep(up, -0.03, 0.03);
        color.set([lit, lit, lit], at * 3);
      }
    }
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.lie({ tight: 0.3, breath: 0, shake: 0, flap: 0 });
  }

  private readonly up = (cut: number): number => BLADE.from + ((BLADE.to - BLADE.from) * cut) / CUTS;

  /** Has it lie like that. */
  lie({ tight, breath, shake, flap }: BladeLies): void {
    const slack = 1 - tight;
    const spine: [number, number, number][] = [];
    const turn: number[] = [];
    // Along it from the bottom, bending as it goes.
    let [x, y, z] = [0, BLADE.from, 0.004];
    let [over, back] = [0, 0];
    for (let i = 0; i <= CUTS; i++) {
      const up = this.up(i);
      const held = up <= HELD_TO;
      const along = Math.max(0, up - HELD_TO) / (BLADE.to - HELD_TO);
      // Slack between the thumbs, it is a bow with nothing in it to string it.
      const bow = held ? Math.sin(Math.PI * THREE.MathUtils.clamp((up + 0.024) / 0.042, 0, 1)) : 0;
      spine.push([x + bow * (slack * 0.0016 + shake * 0.0019), y, z + bow * slack * -0.002]);
      // Edge on where it is pinched, and as much of the flat of it as there is room for where it is not.
      turn.push(held ? 0.16 + bow * (0.22 + shake * 0.3) : 0.16 + Math.min(1, along * 2.6) * (0.85 + flap * 0.5));
      if (i === CUTS) break;
      const step = (BLADE.to - BLADE.from) / CUTS;
      if (!held) {
        // It goes over under its own weight, or it is blown over the other way.
        over += (0.05 + slack * 0.13 + flap * 0.24) * (0.5 + along);
        back += (0.04 + breath * 0.2) * (0.4 + along);
      }
      x += Math.sin(over) * step;
      z += Math.sin(back) * step;
      y += Math.cos(over) * Math.cos(back) * step;
    }
    const out = this.position.array as Float32Array;
    for (let i = 0; i < CUTS; i++) {
      for (let k = 0; k < 12; k++) {
        const [far, right] = CORNERS[k < 6 ? k : 11 - k]!;
        const cut = i + far;
        const [sx, sy, sz] = spine[cut]!;
        // As wide as it gets for most of the way up, and to as much of a point as there is a dot for.
        const wide = (BLADE.wide / 2) * (0.13 + 0.87 * Math.min(1, (CUTS - cut) / 6)) * (right ? 1 : -1);
        // To the right of them is not the scene's own x.
        out.set([-(sx + Math.sin(turn[cut]!) * wide), sy, sz + Math.cos(turn[cut]!) * wide], (i * 12 + k) * 3);
      }
    }
    this.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Two triangles: how far along, and which edge. */
const CORNERS: readonly (readonly [0 | 1, 0 | 1])[] = [
  [0, 0],
  [0, 1],
  [1, 1],
  [0, 0],
  [1, 1],
  [1, 0],
];
