/**
 * What comes to a light.
 *
 * Each goes round it on a path of its own, nearer more often than it means to,
 * and every so often one stops on the glass for a while. It is worked out from
 * the time and nothing else, so there is nothing to keep.
 */

import { TAU, clamp01, lerp, smoothstep, type Vec3 } from '@somemore/sim';

export type Drawn = 'moth' | 'cranefly' | 'fly';

/** The light there is: how close to the middle of it anything can get, how far out it goes, and how high. */
export interface Lamp {
  readonly nearM: number;
  readonly farM: number;
  readonly upM: number;
  /** Where one of them could stop, over the middle of it. */
  readonly restM: number | null;
}

export const LANTERN: Lamp = { nearM: 0.062, farM: 0.46, upM: 0.3, restM: 0.128 };
/** Nothing lands on this one. */
export const FIRE: Lamp = { nearM: 0.62, farM: 1.7, upM: 1.5, restM: null };

/** How far across one is, wings out, and how fast they go. */
export const SORTS: Readonly<Record<Drawn, { readonly acrossM: number; readonly beats: number; readonly root: readonly number[]; readonly edge: readonly number[]; readonly slim: number }>> = {
  moth: { acrossM: 0.044, beats: 9, root: [0.95, 0.82, 0.6], edge: [0.5, 0.36, 0.24], slim: 1 },
  cranefly: { acrossM: 0.06, beats: 14, root: [0.62, 0.5, 0.34], edge: [0.56, 0.5, 0.42], slim: 0.4 },
  fly: { acrossM: 0.014, beats: 24, root: [0.3, 0.26, 0.22], edge: [0.5, 0.48, 0.46], slim: 0.8 },
};

const wave = (t: number): number => Math.sin(t);

/** Where the `i`th is, from the middle of the light, and how much of it is flying: 0 is sitting still. */
export function roundIt(i: number, seconds: number, { nearM, farM, upM, restM }: Lamp): Vec3 & { flying: number } {
  const own = i * 2.399 + 1.3;
  const t = seconds + own * 40;
  const turn = own + (i % 2 ? -1 : 1) * (2.1 * t + 1.3 * wave(0.73 * t + own) + 0.7 * wave(1.9 * t + own * 2));
  // Hugging it, and then thrown out wide, and back.
  const wide = clamp01(0.5 + 0.5 * wave(0.61 * t + own * 3)) ** 1.8;
  const out = Math.max(nearM, lerp(nearM * 1.3, farM, wide) * (0.8 + 0.2 * wave(3.3 * t + own)) + farM * 0.05 * wave(11.3 * t + own * 5));
  const flight = {
    x: Math.cos(turn) * out,
    y: upM * (0.3 + 0.36 * wave(0.87 * t + own * 2) + 0.2 * wave(2.3 * t + own) + 0.07 * wave(12.7 * t + own)),
    z: Math.sin(turn) * out,
  };
  if (restM === null) return { ...flight, flying: 1 };
  // Stops for the last few seconds of every half minute or so, no two together.
  const every = 34 + i * 9;
  const into = ((seconds + own * 17) % every) - (every - 7);
  const sits = smoothstep(0, 0.7, into) * (1 - smoothstep(6.6, 7, into));
  const round = own * 5;
  return {
    x: lerp(flight.x, Math.cos(round) * nearM * 0.5, sits),
    y: lerp(flight.y, restM, sits),
    z: lerp(flight.z, Math.sin(round) * nearM * 0.5, sits),
    flying: 1 - sits,
  };
}

/** Half of one from above, its nose along +X, in its own widths: out along the front of the wing and home along the back. */
const WING: readonly (readonly [number, number])[] = [
  [0.12, 0.03],
  [0.2, 0.47],
  [-0.06, 0.5],
  [-0.3, 0.22],
  [-0.1, 0.03],
];
const BODY: readonly (readonly [number, number])[] = [[0.2, 0], [0.02, 0.06], [-0.26, 0], [0.02, -0.06]];
const FAN = [[0, 1, 2], [0, 2, 3], [0, 3, 4]] as const;
/** Corners to one of them: two wings and a body, from above and from underneath. */
export const CORNERS = (FAN.length * 2 + 2) * 2 * 3;

/**
 * Writes one into `at`, `facing` and `tone`, from its first corner.
 *
 * Every corner faces the light. They are thin enough to glow with it from
 * behind, and one that did not was a black flake going round a lamp.
 */
export function drawMoth(
  out: { at: Float32Array; facing: Float32Array; tone: Float32Array },
  first: number,
  sort: Drawn,
  i: number,
  seconds: number,
  lamp: Lamp,
  { much, slow }: { much: number; slow: boolean },
): void {
  const { acrossM, beats, root, edge, slim } = SORTS[sort];
  const time = seconds * (slow ? 0.35 : 1);
  const now = roundIt(i, time, lamp);
  const next = roundIt(i, time + 0.04, lamp);
  const [dx, dy, dz] = [next.x - now.x, next.y - now.y, next.z - now.z];
  const level = Math.hypot(dx, dz);
  const yaw = level < 1e-5 ? i : Math.atan2(dz, dx);
  const pitch = Math.atan2(dy, level + 0.004) * 0.5 * now.flying;
  // Flat and slowly opening while it sits, and all over the place while it does not.
  const flap = lerp(0.1 + 0.08 * Math.sin(time * 1.4), Math.sin(time * beats * TAU + i) * 1.05 + 0.2, now.flying);
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const far = Math.hypot(now.x, now.y, now.z) || 1;
  const size = acrossM * much;
  // Blazing against the glass, and brown again by the time it is out at the end of the light.
  const blaze = 0.8 + 2.4 * clamp01(1 - (far - lamp.nearM) / (lamp.farM * 0.8));
  let corner = first;
  const put = (along: number, up: number, side: number, ink: readonly number[]): void => {
    const [ax, ay] = [along * cp - up * sp, along * sp + up * cp];
    out.at.set([now.x + (ax * cy - side * sy) * size, now.y + ay * size, now.z + (ax * sy + side * cy) * size], corner * 3);
    out.facing.set([-now.x / far, -now.y / far, -now.z / far], corner * 3);
    out.tone.set(ink.map((v) => v * blaze), corner * 3);
    corner++;
  };
  const both = (three: readonly (() => void)[]): void => {
    for (const each of three) each();
    for (const each of [...three].reverse()) each();
  };
  for (const side of [-1, 1]) {
    for (const fan of FAN) {
      both(fan.map((k) => () => {
        const [along, away] = WING[k]!;
        put(along * slim, away * Math.sin(flap), side * away * Math.cos(flap), k === 0 || k === 4 ? root : edge);
      }));
    }
  }
  for (const fan of [[0, 1, 2], [0, 2, 3]]) both(fan.map((k) => () => put(BODY[k]![0], 0.02, BODY[k]![1], root)));
}
