/**
 * Streaks when you turn, and glass between you and the sun. See render/swing.ts.
 *
 * Drawn last, over everything, and only on the frames that have any of either. It goes after the world in the tree, so that it is
 * asked once the world has put the camera where it is going to be.
 */

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import { releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { SKY } from '../render/sky.js';
import {
  createFrameCopy,
  createReachMaterial,
  createSwing,
  createSwingMaterial,
  drawOnly,
  lookedFrom,
  REACH_M,
  reachGeometry,
  swingGeometry,
  swingOn,
  type SwingUniforms,
} from '../render/swing.js';

const MOONLIT = new THREE.Color(0.55, 0.72, 1);
const LUMA = new THREE.Vector3(0.3, 0.59, 0.11);

/** After everything, the stars that are lying in the water included. */
const LAST = 100;

const drawn = new THREE.Vector2();
const toward = new THREE.Vector3();
const lit = new THREE.Color();

const lumaOf = (colour: THREE.Color): number => colour.r * LUMA.x + colour.g * LUMA.y + colour.b * LUMA.z;

/** What a colour in the light comes out as on the screen, 0 to 1. */
const shown = (light: number, exposure: number): number => {
  const mapped = (light * exposure) / (1 + light * exposure);
  return mapped <= 0.0031308 ? mapped * 12.92 : 1.055 * mapped ** (1 / 2.4) - 0.055;
};

/** The frame as it stands, in a texture the size it is being drawn. */
function copyFrame(renderer: THREE.WebGLRenderer, into: THREE.IUniform<THREE.Texture | null>): void {
  renderer.getDrawingBufferSize(drawn);
  const image = into.value?.image as { width: number; height: number } | undefined;
  if (image?.width !== drawn.x || image.height !== drawn.y) {
    into.value?.dispose();
    into.value = createFrameCopy(drawn.x, drawn.y);
  }
  renderer.copyFramebufferToTexture(into.value as THREE.FramebufferTexture);
}

/** Where the sun or the moon is on the picture, and how strongly it flares there. */
export function flareAt(camera: THREE.PerspectiveCamera, exposure: number, uniforms: SwingUniforms): boolean {
  const sun = lumaOf(SKY.uSunDisc.value);
  const day = sun > 0.02 && SKY.uSunWay.value.y > -0.03;
  const way = day ? SKY.uSunWay.value : SKY.uMoonWay.value;
  const strength = day ? Math.min(1, sun) : SKY.uMoonLight.value * 0.5;
  if (strength < 0.03 || way.y < -0.03) return false;
  toward.copy(way).transformDirection(camera.matrixWorldInverse);
  if (toward.z > -0.2) return false;
  const half = uniforms.uHalf.value;
  const x = toward.x / -toward.z / half.x;
  const y = toward.y / -toward.z / half.y;
  // Off the edge there is no picture of it to tell whether anything is in the way.
  const edge = Math.max(Math.abs(x), Math.abs(y));
  if (edge > 0.99) return false;
  uniforms.uSource.value.set(x, y, strength * (1 - THREE.MathUtils.smoothstep(edge, 0.86, 0.99)));
  if (day) lit.copy(SKY.uSunDisc.value).multiplyScalar(1 / Math.max(lit.r, lit.g, lit.b, 1e-3));
  uniforms.uTint.value.copy(day ? lit : MOONLIT);
  uniforms.uBare.value = shown(lumaOf(SKY.uHorizon.value) * 0.5 + (day ? sun : strength), exposure);
  return true;
}

export function Swing({ settings, onFoot }: {
  settings: RenderSettings;
  /** Looking about, and not at something in their hands. */
  onFoot: boolean;
}): React.ReactElement {
  const { gl, camera, scene } = useThree();
  const all = useRef<THREE.Group>(null);
  const near = useRef<THREE.Mesh>(null);
  const swing = useRef(createSwing());
  const made = useMemo(() => {
    const material = createSwingMaterial(settings);
    return { material, geometry: swingGeometry(), reach: createReachMaterial(material), arm: reachGeometry() };
    // The settings reach it by themselves after this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => {
      releasePs1Material(made.material);
      made.material.uniforms.uFrame.value?.dispose();
      made.material.uniforms.uBeyond.value?.dispose();
      for (const part of Object.values(made)) part.dispose();
    },
    [made],
  );
  /*
   * Got ready once there is something to look at, and before it is wanted. In
   * the first picture it would be one more thing to wait for, and left until
   * somebody turns round it would be a hitch in the turn.
   */
  useEffect(() => {
    const later = window.setTimeout(() => {
      if (all.current) void gl.compileAsync(all.current, camera, scene).catch(() => undefined);
    }, 2500);
    return () => window.clearTimeout(later);
  }, [gl, camera, scene]);

  useFrame((_, delta) => {
    if (!all.current || !near.current || !(camera instanceof THREE.PerspectiveCamera)) return;
    const { uniforms } = made.material;
    camera.updateMatrixWorld();
    const projection = camera.projectionMatrix.elements;
    uniforms.uHalf.value.set(1 / projection[0]!, 1 / projection[5]!);
    const much = swingOn(swing.current, camera.quaternion, delta);
    const streaks = onFoot && !settings.reducedMotion && much > 0;
    const flare = onFoot && !settings.reducedMotion && flareAt(camera, gl.toneMappingExposure, uniforms);
    all.current.visible = streaks || flare;
    if (!all.current.visible) return;
    drawOnly(made.geometry, streaks, flare);
    near.current.visible = streaks;
    uniforms.uReach.value = projection[14]! / REACH_M - projection[10]!;
    // By day most of the picture is as bright as a fire is at night, and it is
    // the sky that streaks, across whatever is standing in front of it.
    const day = Math.min(1, lumaOf(SKY.uHorizon.value) * 2.2);
    uniforms.uStreak.value = much * (0.92 - 0.1 * day);
    uniforms.uFloor.value = 0.34 + 0.18 * day;
    lookedFrom(swing.current, uniforms.uBefore.value);
  });

  return (
    <group ref={all} name="swing" visible={false} renderOrder={LAST}>
      <mesh
        ref={near}
        geometry={made.arm}
        material={made.reach}
        frustumCulled={false}
        renderOrder={0}
        onBeforeRender={(renderer) => copyFrame(renderer, made.material.uniforms.uFrame)}
      />
      <mesh
        geometry={made.geometry}
        material={made.material}
        frustumCulled={false}
        renderOrder={1}
        onBeforeRender={(renderer) => copyFrame(renderer, near.current?.visible ? made.material.uniforms.uBeyond : made.material.uniforms.uFrame)}
      />
    </group>
  );
}
