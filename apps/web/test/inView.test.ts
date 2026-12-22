/**
 * Drawing only what the camera can see.
 *
 * The saving is a third of the triangles, and the way it goes wrong is a fern
 * missing from the corner of a photograph, which nobody would ever report as
 * a bug in a frustum test. So it is asked against three's own frustum, from
 * two hundred places, including all the little moves it is allowed to ignore.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import { InView, buildField, type Field } from '../src/render/inView.js';

const SWAY = 0.4;
const geometry = new THREE.BoxGeometry(0.6, 1, 0.6).translate(0, 0.5, 0);
const material = new THREE.MeshBasicMaterial();

interface Thing {
  x: number;
  z: number;
  scale: number;
}

function things(count: number): Thing[] {
  const rng = new Rng(41);
  return Array.from({ length: count }, () => {
    const a = rng.range(0, Math.PI * 2);
    const r = 36 * Math.sqrt(rng.next());
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, scale: rng.range(0.4, 1.6) };
  });
}

function planted(count = 900): { field: Field; mesh: THREE.InstancedMesh } {
  // Its own number goes into the red of its colour, so it can be told again.
  let next = 0;
  const field = buildField(geometry, things(count), SWAY, (thing, object, colour) => {
    object.position.set(thing.x, 0, thing.z);
    object.scale.setScalar(thing.scale);
    colour.setRGB(next++, 0.5, 0.25);
  });
  return { field, mesh: new THREE.InstancedMesh(geometry, material, count) };
}

/** Which ones are being drawn, by number. */
function drawn(mesh: THREE.InstancedMesh): Set<number> {
  const colours = mesh.instanceColor!.array;
  return new Set(Array.from({ length: mesh.count }, (_, i) => colours[i * 3] as number));
}

function eye(x: number, z: number, facing: number, pitch = 0, aspect = 4 / 3): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(58, aspect, 0.05, 200);
  camera.position.set(x, 1.58, z);
  camera.rotation.set(pitch, -facing - Math.PI / 2, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  return camera;
}

/** What is really in the picture, asked of three. */
function truth(field: Field, camera: THREE.Camera, reach: number): number[] {
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const seen: number[] = [];
  const sphere = new THREE.Sphere();
  for (let i = 0; i < field.count; i++) {
    sphere.center.fromArray(field.spheres, i * 4);
    sphere.radius = field.spheres[i * 4 + 3] as number;
    if (Math.hypot(sphere.center.x - camera.position.x, sphere.center.z - camera.position.z) > reach) continue;
    if (frustum.intersectsSphere(sphere)) seen.push(i);
  }
  return seen;
}

describe('drawing only what is in view', () => {
  it('never leaves out anything that is in the picture', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    inView.add(mesh, field, 24);
    const rng = new Rng(7);
    let checked = 0;
    for (let k = 0; k < 200; k++) {
      const [x, z] = [rng.range(-16, 16), rng.range(-16, 16)];
      const facing = rng.range(0, Math.PI * 2);
      const pitch = rng.range(-0.6, 0.6);
      const aspect = k % 3 === 0 ? 390 / 844 : k % 3 === 1 ? 4 / 3 : 2.1;
      inView.update(eye(x, z, facing, pitch, aspect));
      const before = drawn(mesh);
      for (const i of truth(field, eye(x, z, facing, pitch, aspect), 24)) expect(before.has(i), `${i} is missing`).toBe(true);
      // And after a step too small to be worth doing it again for.
      const step = eye(x + rng.range(-0.25, 0.25), z + rng.range(-0.25, 0.25), facing + rng.range(-0.03, 0.03), pitch + rng.range(-0.03, 0.03), aspect);
      inView.update(step);
      const after = drawn(mesh);
      for (const i of truth(field, step, 24)) {
        checked++;
        expect(after.has(i), `${i} is missing after a small move`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('leaves out most of what is not', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    inView.add(mesh, field);
    inView.update(eye(0, 0, 1));
    expect(mesh.count).toBeGreaterThan(50);
    expect(mesh.count).toBeLessThan(field.count * 0.4);
    // Nothing that is wholly behind the player's back.
    for (const i of drawn(mesh)) {
      const ahead = (field.spheres[i * 4] as number) * Math.cos(1) + (field.spheres[i * 4 + 2] as number) * Math.sin(1);
      expect(ahead).toBeGreaterThan(-2);
    }
  });

  it('keeps each one’s place, shape and shade together', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    inView.add(mesh, field);
    inView.update(eye(3, -4, 2.2));
    const matrix = new THREE.Matrix4();
    for (let k = 0; k < mesh.count; k++) {
      const i = mesh.instanceColor!.array[k * 3] as number;
      mesh.getMatrixAt(k, matrix);
      expect(matrix.elements).toEqual(Array.from(field.matrices.slice(i * 16, i * 16 + 16)));
    }
  });

  it('does nothing while the camera is still, and is right when it turns round', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    inView.add(mesh, field);
    inView.update(eye(0, 0, 0));
    const version = mesh.instanceMatrix.version;
    inView.update(eye(0.05, 0, 0.01));
    expect(mesh.instanceMatrix.version, 'sent the same ferns again').toBe(version);
    const ahead = drawn(mesh);
    inView.update(eye(0, 0, Math.PI));
    expect(mesh.instanceMatrix.version).toBeGreaterThan(version);
    const behind = drawn(mesh);
    expect([...behind].filter((i) => ahead.has(i)).length).toBeLessThan(behind.size * 0.15);
  });

  it('works it out again for a photograph through another lens', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    inView.add(mesh, field);
    inView.update(eye(0, 0, 0, 0, 0.5));
    const narrow = mesh.count;
    inView.update(eye(0, 0, 0, 0, 2.2));
    expect(mesh.count).toBeGreaterThan(narrow * 1.5);
  });

  it('stops where it is told to, and stops when it is told to', () => {
    const { field, mesh } = planted();
    const inView = new InView();
    const stop = inView.add(mesh, field, 12);
    inView.update(eye(0, 0, 0));
    for (const i of drawn(mesh)) expect(Math.hypot(field.spheres[i * 4] as number, field.spheres[i * 4 + 2] as number)).toBeLessThan(12.5);
    const count = mesh.count;
    stop();
    inView.update(eye(0, 0, 2));
    expect(mesh.count).toBe(count);
  });
});
