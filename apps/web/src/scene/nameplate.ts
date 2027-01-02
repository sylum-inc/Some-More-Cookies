/**
 * The name over somebody's head.
 *
 * In the game's own letters, one dot of a letter to one dot of the picture, and
 * on whole dots, so that it is as sharp across the fire as it is from beside
 * them. It used to be the system's typewriter letters on a board that was as
 * wide as a picnic table, which cut off both ends of nearly everybody.
 *
 * Quiet, because this is a campsite and not a lobby: in small letters, and gone
 * by the time somebody is as far off as the trees.
 */

import * as THREE from 'three';
import { CELL_HEIGHT, blitText, integerTextScale, measureText } from '../render/bitmapFont.js';
import { seenThroughIt } from '../render/mist.js';

/** Painted a texel to a dot, with a dark edge all the way round every letter so that it can be read against the flames and against snow. */
export function paintName(name: string): { texels: Uint8Array; w: number; h: number } {
  const text = name.toLowerCase();
  const style = { proportional: true } as const;
  const [w, h] = [measureText(text, style).width + 2, CELL_HEIGHT + 2];
  const ink = new Uint8Array(w * h);
  blitText((x, y) => (ink[y * w + x] = 1), 1, 1, text, style);
  const texels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let edge = false;
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) edge ||= ink[j * w + i] === 1;
      // The first row of a texture is its bottom one.
      const at = ((h - 1 - y) * w + x) * 4;
      if (ink[y * w + x]) texels.set([236, 226, 204, 255], at);
      else if (edge) texels.set([10, 9, 12, 214], at);
    }
  }
  return { texels, w, h };
}

/** What part of the picture something covers, in dots from the bottom left of it. */
export interface Patch {
  readonly left: number;
  readonly bottom: number;
  readonly w: number;
  readonly h: number;
}

/** A dot of nothing between one name and the next. */
const over = (a: Patch, b: Patch): boolean => a.left < b.left + b.w + 1 && b.left < a.left + a.w + 1 && a.bottom < b.bottom + b.h && b.bottom < a.bottom + a.h;

/** Moves one up until it is over none of the others. */
export function clearOf(patch: Patch, others: readonly Patch[]): Patch {
  let { bottom } = patch;
  for (const other of [...others].sort((a, b) => a.bottom - b.bottom)) if (over({ ...patch, bottom }, other)) bottom = other.bottom + other.h;
  return { ...patch, bottom };
}

/** How far along a picture this long something this long starts, with the middle of it here: all of it in the picture, for as long as this place is. */
export function keptIn(middle: number, long: number, across: number): number {
  const [least, most] = [Math.min(1, 1 + middle), across - 1 - long + Math.max(0, middle - across)];
  return Math.round(Math.max(least, Math.min(most, middle - long / 2)));
}

const EYE = new THREE.Vector3();

export class Nameplate {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly w: number;
  private readonly h: number;

  constructor(name: string) {
    const { texels, w, h } = paintName(name);
    [this.w, this.h] = [w, h];
    const map = new THREE.DataTexture(texels, w, h, THREE.RGBAFormat);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    // A label and not a thing in the world, so there is no fog on it and it is not graded.
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0 }));
    // The end-to-end suite asks whether there is one, and whether it could be read.
    this.mesh.name = 'nameplate';
    this.mesh.renderOrder = 4;
  }

  /**
   * Puts it over a place in the world, on whole dots of a picture this many
   * across and down, and says what part of the picture that is. Nothing, if
   * nobody could see it.
   */
  put(at: Readonly<THREE.Vector3>, camera: THREE.PerspectiveCamera, [across, down]: readonly [number, number], much: number, textScale: number, others: readonly Patch[]): Patch | null {
    const { mesh } = this;
    EYE.copy(at).applyMatrix4(camera.matrixWorldInverse);
    const depth = -EYE.z;
    // Nobody is called anything whom the fog has in it.
    const opacity = much * seenThroughIt(EYE.length());
    mesh.material.opacity = opacity;
    mesh.visible = opacity > 0.03 && depth > 0.3;
    if (!mesh.visible) return null;
    /** How many metres a dot is, that far away: high, and wide, which is not quite the same where the picture is not a whole number of them. */
    const high = (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / down;
    const wide = (high * down * camera.aspect) / across;
    const scale = integerTextScale(textScale, down >= 480 ? 2 : 1);
    const [w, h] = [this.w * scale, this.h * scale];
    const patch = clearOf({ left: keptIn(EYE.x / wide + across / 2, w, across), bottom: keptIn(EYE.y / high + down / 2 + h / 2, h, down), w, h }, others);
    mesh.position.set((patch.left + w / 2 - across / 2) * wide, (patch.bottom + h / 2 - down / 2) * high, -depth).applyMatrix4(camera.matrixWorld);
    mesh.quaternion.setFromRotationMatrix(camera.matrixWorld);
    mesh.scale.set(w * wide, h * high, 1);
    return patch;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
