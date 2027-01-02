import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createPs1Material, LIGHTS_THAT_REACH, setSheen } from '../src/render/ps1.js';

/** Runs a material's compile hook over three's real standard shader. */
function compile(material: THREE.MeshStandardMaterial): { fragmentShader: string; uniforms: Record<string, THREE.IUniform> } {
  const source = THREE.ShaderLib.standard;
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: source.vertexShader,
    fragmentShader: source.fragmentShader,
  };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader;
}

describe('sheen', () => {
  /*
   * It is a patch on three's own shader source, and a patch whose anchor has
   * been renamed does nothing and says nothing. These two fail on the upgrade
   * that does it, instead of the ground quietly going grey again.
   */
  it('lands in the shader, after the values it scales are computed', () => {
    const { fragmentShader } = compile(createPs1Material({ sheen: 0.08 }));
    const computed = fragmentShader.indexOf('#include <lights_physical_fragment>');
    const scaled = fragmentShader.indexOf('material.specularColorBlended *= shines');
    const used = fragmentShader.indexOf(LIGHTS_THAT_REACH);
    expect(computed).toBeGreaterThan(-1);
    expect(scaled).toBeGreaterThan(computed);
    expect(used).toBeGreaterThan(scaled);
    expect(fragmentShader).toContain('uniform float uSheen;');
    expect(fragmentShader).toContain('float shines = uSheen;');
  });

  it('scales the terms three actually shades with', () => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
    expect(chunk).toContain('material.specularColorBlended');
    expect(chunk).toContain('material.specularF90');
  });

  it('defaults to three’s own reflection, and can be changed after creation', () => {
    const material = createPs1Material();
    const { uniforms } = compile(material);
    expect(uniforms['uSheen']?.value).toBe(1);
    setSheen(material, 0.3);
    expect(uniforms['uSheen']?.value).toBe(0.3);
  });

  it('is on all of a thing alike, but for what is a floor', () => {
    expect(compile(createPs1Material()).uniforms['uGlints']?.value).toEqual(new THREE.Vector2(0, 0));
    expect(compile(createPs1Material({ glints: { mean: 0.03, evenly: 0.08 } })).uniforms['uGlints']?.value).toEqual(new THREE.Vector2(0.03, 0.08));
  });
});
