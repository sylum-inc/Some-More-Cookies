import type * as THREE from 'three';

/**
 * Changes whenever an instanced mesh would have to be a different object.
 *
 * Used as its React `key`, so that a change of shape, material or count mounts
 * a new mesh rather than having the renderer swap one in behind the ref. The
 * swap lands after the effect that places the instances has run, so the
 * matrices were written to the mesh being thrown away, and the new one kept
 * the identity matrices it was born with. Every instance then sits at the
 * origin, which here is the middle of the campfire: 437 pieces of litter a few
 * seconds into ordinary play, and the shore's stones after any change to the
 * display settings.
 *
 * Only for meshes placed once by an effect. One that rewrites its matrices
 * every frame, like the flames, puts itself right.
 */
export function meshKey(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): string {
  return `${geometry.uuid}:${material.uuid}:${count}`;
}
