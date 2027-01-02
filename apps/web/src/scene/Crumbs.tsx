/** The crumbs a bite sheds, in the air and on the ground. See crumbs.ts. */

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import { crumbsFall, MOST_CRUMBS, type Crumbs as Shed } from './crumbs.js';

const PLAIN = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
PLAIN.needsUpdate = true;

const BISCUIT = new THREE.Color(0xd09a56);
const CHOCOLATE = new THREE.Color(0x4a2614);

/** Not quite a box: a flake with one corner gone, light on top. */
function flake(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(1, 0.55, 0.8).toNonIndexed();
  const at = geometry.getAttribute('position') as THREE.BufferAttribute;
  const tone = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i += 1) {
    if (at.getX(i) > 0 && at.getZ(i) > 0) at.setX(i, 0.15);
    tone.fill(at.getY(i) > 0 ? 1.12 : 0.7, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const AT = new THREE.Vector3();
const HOW_BIG = new THREE.Vector3();
const TURN = new THREE.Euler();
const TURNED = new THREE.Quaternion();
const PUT = new THREE.Matrix4();

export function Crumbs({ crumbs, settings, floor }: {
  crumbs: Shed;
  settings: RenderSettings;
  /** How high the ground is where one has got to. */
  floor: (x: number, z: number) => number;
}): React.ReactElement {
  const geometry = useMemo(flake, []);
  const material = useMemo(() => createPs1Material({ settings, map: PLAIN, roughness: 1, vertexColors: true }), [settings]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const mesh = useRef<THREE.InstancedMesh>(null);
  useFrame((_, delta) => {
    if (!mesh.current) return;
    mesh.current.visible = crumbs.shed > 0;
    if (!crumbs.falling) return;
    const newest = (crumbs.next + MOST_CRUMBS - 1) % MOST_CRUMBS;
    crumbsFall(crumbs, floor(crumbs.at[newest * 4]!, crumbs.at[newest * 4 + 2]!), delta, settings.reducedMotion);
    for (let i = 0; i < crumbs.shed; i += 1) {
      TURN.set(crumbs.turning[i * 2]!, i, crumbs.turning[i * 2]! * 0.7);
      PUT.compose(
        AT.set(crumbs.at[i * 4]!, crumbs.at[i * 4 + 1]!, crumbs.at[i * 4 + 2]!),
        TURNED.setFromEuler(TURN),
        HOW_BIG.setScalar(crumbs.at[i * 4 + 3]!),
      );
      mesh.current.setMatrixAt(i, PUT);
      mesh.current.setColorAt(i, crumbs.dark[i] ? CHOCOLATE : BISCUIT);
    }
    mesh.current.count = crumbs.shed;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      key={material.uuid}
      ref={mesh}
      name="crumbs"
      args={[geometry, material, MOST_CRUMBS]}
      visible={false}
      frustumCulled={false}
      castShadow={false}
      receiveShadow
    />
  );
}
