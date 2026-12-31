/**
 * A line of wind on its way over, for whatever the card draws that wind does
 * something to.
 *
 * "You watch the steam columns bend one after another as it comes, and then it
 * hits." There was one wind for the whole of a campsite, so they all went over
 * together and it had already hit. This is `windAt` out of the simulation, worked
 * out where each column stands and at every bit of the mirror, so that what is
 * seen to go over is what is felt when it gets here.
 */

import * as THREE from 'three';
import { LINE_LASTS, LINE_PACE_MS, type WindLine } from '@somemore/sim';

export const GUST = {
  /** The way it is coming from, as x and z, how far off the edge of it is, and how much more of it there is behind that. */
  uGust: { value: new THREE.Vector4(1, 0, 1e4, 0) } as THREE.IUniform<THREE.Vector4>,
};

/** Where it has got to. Once a frame, by whoever draws something that it blows on. */
export function setGust(line: WindLine | null): void {
  if (line) GUST.uGust.value.set(Math.cos(line.from), Math.sin(line.from), line.awayM, line.strongMs);
  else GUST.uGust.value.w = 0;
}

const seconds = (s: number): string => s.toFixed(3);

/** `gustAt(at)`: how much more wind there is there than there was, metres a second. It blows away from `uGust.xy`. */
export const GUST_GLSL = /* glsl */ `
uniform vec4 uGust;
float gustAt(vec2 at) {
  float since = (dot(at, uGust.xy) - uGust.z) / ${seconds(LINE_PACE_MS)};
  return uGust.w * smoothstep(0.0, ${seconds(LINE_LASTS.riseS)}, since) * (1.0 - smoothstep(${seconds(LINE_LASTS.holdsS)}, ${seconds(LINE_LASTS.goneS)}, since));
}
`;
