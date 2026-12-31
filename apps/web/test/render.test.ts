import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { printedStations } from '../src/ui/RadioDial.js';
import {
  AdaptiveQuality,
  applyRenderSettings,
  bayer4x4,
  createPs1Material,
  DEFAULT_RENDER_SETTINGS,
  internalRenderSize,
  LIGHTS_THAT_REACH,
  noNearer,
  pointSize,
  probeQualityTier,
  QUALITY,
  quantiseChannel,
  releasePs1Material,
  rendererSettings,
  setWarp,
  snapNdc,
  TIER_PARAMS,
  type QualityTier,
} from '../src/render/ps1.js';

describe('PS1 material tiers', () => {
  it('gives the world full jitter and affine swim', () => {
    expect(TIER_PARAMS.ps1.jitterAmount).toBe(1);
    expect(TIER_PARAMS.ps1.affineness).toBe(1);
  });

  it('gives the SM-01 a half step of polish', () => {
    // The machine is Some More technology: crisper, but still of this world.
    expect(TIER_PARAMS.ps1Plus.jitterAmount).toBeLessThan(TIER_PARAMS.ps1.jitterAmount);
    expect(TIER_PARAMS.ps1Plus.jitterAmount).toBeGreaterThan(TIER_PARAMS.hero.jitterAmount);
  });

  it('gives only the sandwich the full fidelity bump', () => {
    // Spec §2.1: the finished sandwich is the one object permitted this.
    expect(TIER_PARAMS.hero.jitterAmount).toBe(0);
    expect(TIER_PARAMS.hero.affineness).toBe(0);
    expect(TIER_PARAMS.hero.fogFar).toBeGreaterThan(TIER_PARAMS.ps1.fogFar);
  });
});

describe('the one shader everything painted is drawn with', () => {
  /** What three.js would be given to compile. */
  const written = (material: THREE.Material) => {
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };
  const texture = new THREE.DataTexture(new Uint8Array(16), 2, 2);

  it('is the same one, whatever it is asked for', () => {
    // Every other one is a third of a second before anybody sees anything.
    const plain = createPs1Material();
    for (const options of [
      { tier: 'ps1Plus' },
      { tier: 'hero' },
      { vertexColors: true },
      { emissive: 0xff8800 },
      { emissive: 0xff8800, emissiveMap: texture },
    ] as const) {
      const other = createPs1Material(options);
      const label = JSON.stringify(Object.keys(options));
      expect(other.customProgramCacheKey(), label).toBe(plain.customProgramCacheKey());
      // The two things about a material, of all of these, that three.js writes another for.
      expect(other.vertexColors, label).toBe(plain.vertexColors);
      expect(other.emissiveMap === null, label).toBe(plain.emissiveMap === null);
      expect(written(other).vertexShader, label).toBe(written(plain).vertexShader);
      expect(written(other).fragmentShader, label).toBe(written(plain).fragmentShader);
    }
  });

  it('is told which things have colours of their own, because the rest would come out black', () => {
    // three.js multiplies by the colour at the corner, and one that is not there reads as nothing.
    expect(written(createPs1Material()).vertexShader).not.toMatch(/vColor(\.rgb)? \*= color;/);
    expect(written(createPs1Material()).vertexShader).toMatch(/mix\( vec\d\( 1\.0 \), color, uPainted \)/);
    for (const [vertexColors, is] of [[undefined, 0], [false, 0], [true, 1]] as const) {
      const material = createPs1Material({ vertexColors });
      expect(written(material).uniforms['uPainted']?.value).toBe(is);
      // And so is anything that wants to know.
      expect(material.userData['uPainted']).toBe(written(material).uniforms['uPainted']);
    }
  });

  it('is the same one for a surface whose corners are far apart, which can have less of the warp for as long as they are', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS, affine: 0.8 };
    const [far, near] = [createPs1Material(), createPs1Material()];
    applyRenderSettings(settings);
    const warp = (material: THREE.Material): number => written(material).uniforms['uAffineness']!.value as number;
    const full = warp(near);
    expect(full).toBeGreaterThan(0);
    setWarp(far, settings, 0.25);
    expect(warp(far)).toBeCloseTo(full / 4, 9);
    expect(warp(near)).toBe(full);
    expect(far.customProgramCacheKey()).toBe(near.customProgramCacheKey());
    setWarp(far, settings, 1);
    expect(warp(far)).toBe(full);
    // Somebody who has asked for none of it is given none of it.
    setWarp(far, { ...settings, affine: 0 }, 1);
    expect(warp(far)).toBe(0);
    // And one that never had any has none to give back.
    const hero = createPs1Material({ tier: 'hero' });
    setWarp(hero, settings, 1);
    expect(warp(hero)).toBe(0);
    // Nor is anything asked of what is not one of these.
    expect(() => setWarp(new THREE.MeshBasicMaterial(), settings, 1)).not.toThrow();
    for (const material of [far, near, hero]) releasePs1Material(material);
  });

  it('glows all over by what it is given, and in places only with a map that says where', () => {
    const map = createPs1Material({ emissive: 0xff8800 }).emissiveMap as THREE.DataTexture;
    expect([...(map.image.data as Uint8Array)]).toEqual([255, 255, 255, 255]);
    expect(createPs1Material({ emissiveMap: texture }).emissiveMap).toBe(texture);
  });
});

describe('vertex snapping', () => {
  it('snaps to the virtual raster', () => {
    const [x] = snapNdc(0.12345, 0, 160, 1);
    expect(x * 160).toBeCloseTo(Math.round(0.12345 * 160), 6);
  });

  it('is a no-op when disabled', () => {
    expect(snapNdc(0.12345, -0.98765, 160, 0)).toEqual([0.12345, -0.98765]);
  });

  it('blends partially', () => {
    const full = snapNdc(0.1234, 0, 160, 1)[0];
    const half = snapNdc(0.1234, 0, 160, 0.5)[0];
    expect(half).toBeGreaterThan(Math.min(0.1234, full) - 1e-9);
    expect(half).toBeLessThan(Math.max(0.1234, full) + 1e-9);
  });

  it('wobbles more at a coarser raster', () => {
    const coarse = Math.abs(snapNdc(0.1234, 0, 80, 1)[0] - 0.1234);
    const fine = Math.abs(snapNdc(0.1234, 0, 640, 1)[0] - 0.1234);
    expect(coarse).toBeGreaterThan(fine);
  });
});

describe('dithering', () => {
  it('produces every threshold in a 4x4 tile exactly once', () => {
    const values = new Set<number>();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) values.add(bayer4x4(x, y));
    expect(values.size).toBe(16);
  });

  it('tiles and handles negative coordinates', () => {
    expect(bayer4x4(5, 6)).toBe(bayer4x4(1, 2));
    expect(bayer4x4(-3, -2)).toBe(bayer4x4(1, 2));
  });

  it('stays in [0,1)', () => {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        expect(bayer4x4(x, y)).toBeGreaterThanOrEqual(0);
        expect(bayer4x4(x, y)).toBeLessThan(1);
      }
    }
  });
});

describe('colour quantisation', () => {
  it('is a no-op at full depth', () => {
    expect(quantiseChannel(0.4321, 8, 0.5)).toBe(0.4321);
  });

  it('snaps to the available levels', () => {
    const levels = 2 ** 5 - 1;
    const out = quantiseChannel(0.5, 5, 0.5, 0);
    expect(Math.round(out * levels)).toBeCloseTo(out * levels, 6);
  });

  it('never leaves [0,1]', () => {
    for (const v of [0, 0.001, 0.5, 0.999, 1]) {
      for (const t of [0, 0.5, 1]) {
        const out = quantiseChannel(v, 3, t);
        expect(out).toBeGreaterThanOrEqual(0);
        expect(out).toBeLessThanOrEqual(1);
      }
    }
  });

  it('dithering breaks up a flat band', () => {
    // The point of ordered dithering: neighbouring pixels of the same input
    // land on different levels, so a gradient does not band.
    const value = 0.517;
    const outputs = new Set<number>();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) outputs.add(quantiseChannel(value, 4, bayer4x4(x, y)));
    expect(outputs.size).toBeGreaterThan(1);
  });

  it('with dithering off, one input gives one output', () => {
    const outputs = new Set<number>();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) outputs.add(quantiseChannel(0.517, 4, bayer4x4(x, y), 0));
    expect(outputs.size).toBe(1);
  });
});

describe('internal resolution', () => {
  it('renders far below the viewport', () => {
    // This is the single largest performance lever in the build (ADR-0003).
    const { width, height } = internalRenderSize(1920, 1080, QUALITY.mid);
    expect(height).toBe(240);
    expect(width).toBeLessThan(500);
  });

  it('preserves the aspect ratio', () => {
    const { width, height } = internalRenderSize(1600, 900, QUALITY.mid);
    expect(width / height).toBeCloseTo(1600 / 900, 1);
  });

  it('scales with the resolution setting', () => {
    const low = internalRenderSize(1024, 768, QUALITY.mid, { ...DEFAULT_RENDER_SETTINGS, resolutionScale: 0.5 });
    const high = internalRenderSize(1024, 768, QUALITY.mid, { ...DEFAULT_RENDER_SETTINGS, resolutionScale: 2 });
    expect(high.height).toBeGreaterThan(low.height);
  });

  it('gives an upright phone as much to draw with as anybody else', () => {
    // It had 110 pixels across: a quarter of what the same tier drew on a desk.
    const square = internalRenderSize(1024, 768, QUALITY.mid);
    for (const [width, height] of [[390, 844], [375, 667], [412, 915], [768, 1024]] as const) {
      const drawn = internalRenderSize(width, height, QUALITY.mid);
      expect(drawn.width / drawn.height).toBeCloseTo(width / height, 1);
      expect(Math.abs(drawn.width * drawn.height - square.width * square.height)).toBeLessThan(square.height + square.width);
    }
    expect(internalRenderSize(390, 844, QUALITY.mid).width).toBeGreaterThan(180);
  });

  it('is the console’s own number of lines on anything wider than one, and gets there gradually', () => {
    for (const aspect of [4 / 3, 1.5, 16 / 9, 21 / 9]) {
      expect(internalRenderSize(1000 * aspect, 1000, QUALITY.mid).height).toBe(QUALITY.mid.internalHeight);
    }
    // Dragging the edge of a window is not a reason for the picture to jump.
    let last = internalRenderSize(1400, 1000, QUALITY.mid).height;
    for (let width = 1400; width > 600; width -= 1) {
      const { height } = internalRenderSize(width, 1000, QUALITY.mid);
      expect(Math.abs(height - last)).toBeLessThanOrEqual(1);
      last = height;
    }
  });

  it('never collapses to nothing', () => {
    const tiny = internalRenderSize(0, 0, QUALITY.low, { ...DEFAULT_RENDER_SETTINGS, resolutionScale: 0.01 });
    expect(tiny.width).toBeGreaterThanOrEqual(160);
    expect(tiny.height).toBeGreaterThanOrEqual(120);
  });

  it('the tiers are ordered', () => {
    expect(QUALITY.low.internalHeight).toBeLessThan(QUALITY.mid.internalHeight);
    expect(QUALITY.mid.internalHeight).toBeLessThan(QUALITY.high.internalHeight);
    expect(QUALITY.low.maxParticles).toBeLessThan(QUALITY.high.maxParticles);
    expect(QUALITY.low.drawDistance).toBeLessThan(QUALITY.high.drawDistance);
  });

  it('drops the marshmallow patch grid on weak devices', () => {
    expect(QUALITY.low.patchLongitude * QUALITY.low.patchLatitude).toBeLessThan(
      QUALITY.mid.patchLongitude * QUALITY.mid.patchLatitude,
    );
  });
});

describe('what the renderer is told', () => {
  it('is all of it, by the canvas, with no shadows where they are not wanted', () => {
    for (const quality of Object.values(QUALITY)) {
      const { gl, shadows } = rendererSettings(quality);
      expect(gl.toneMapping).toBe(THREE.ReinhardToneMapping);
      expect(gl.toneMappingExposure).toBeGreaterThan(1);
      expect(shadows).toEqual({ enabled: quality.enableShadows, type: THREE.BasicShadowMap });
    }
    // Set by hand, the library switched these back on for the weakest devices
    // the first time anything changed.
    expect(rendererSettings(QUALITY.low).shadows.enabled).toBe(false);
  });

  it('works a light out only where it gets to', () => {
    const asked = LIGHTS_THAT_REACH.match(/RE_Direct\( directLight,/g)!;
    const guarded = LIGHTS_THAT_REACH.match(/if \( directLight\.color != vec3\( 0\.0 \) \) RE_Direct\( directLight,/g)!;
    // Point, spot and directional. A new three.js that spells it another way
    // would quietly put a third of the frame back.
    expect(asked.length).toBeGreaterThanOrEqual(3);
    expect(guarded.length).toBe(asked.length);
  });

  it('draws a speck the size it is, through any lens', () => {
    const lines = 240;
    for (const fov of [17, 22, 46, 68]) {
      const camera = new THREE.PerspectiveCamera(fov, 1.5, 0.05, 50);
      camera.updateMatrixWorld(true);
      for (const away of [0.6, 1.4, 5]) {
        const top = new THREE.Vector3(0, 0.05, -away).project(camera);
        const bottom = new THREE.Vector3(0, -0.05, -away).project(camera);
        // What three.js makes of a size: half the lines, over how far off it is.
        const drawn = (pointSize(0.1, camera) * lines) / 2 / away;
        expect(drawn).toBeCloseTo(((top.y - bottom.y) / 2) * lines, 4);
      }
    }
  });
});

describe('a spark on the wind', () => {
  it('stays where it is in the picture and gets no larger, however near it comes', () => {
    const camera = new THREE.PerspectiveCamera(68, 1.5, 0.05, 50);
    camera.position.set(2.4, 1.5, 0.6);
    camera.lookAt(0, 0.4, 0);
    camera.updateMatrixWorld(true);
    const least = 2;
    for (const [x, y, z] of [[0, 0.4, 0], [1.2, 1, 0.3], [1.9, 1.3, 0.5], [2.3, 1.45, 0.55]] as const) {
      const was = new THREE.Vector3(x, y, z);
      const now = noNearer(was.clone(), camera.position, least);
      expect(now.distanceTo(camera.position)).toBeGreaterThan(least - 1e-6);
      const [before, after] = [was.clone().project(camera), now.clone().project(camera)];
      expect(after.x).toBeCloseTo(before.x, 5);
      expect(after.y).toBeCloseTo(before.y, 5);
      // And is left alone if it was far enough off already.
      if (was.distanceTo(camera.position) >= least) expect(now.distanceTo(was)).toBe(0);
    }
  });
});

describe('quality probe', () => {
  it('picks low for a weak device', () => {
    expect(probeQualityTier({ deviceMemoryGb: 2, hardwareConcurrency: 2 })).toBe('low');
    expect(probeQualityTier({ maxTextureSize: 2048 })).toBe('low');
  });

  it('picks high for a strong device', () => {
    expect(probeQualityTier({ deviceMemoryGb: 8, hardwareConcurrency: 8 })).toBe('high');
  });

  it('defaults to mid when nothing is known', () => {
    // Never sniff device strings; assume the middle and let measurement decide.
    expect(probeQualityTier({})).toBe('mid');
  });
});

describe('how much a device is given to draw', () => {
  /**
   * A device, by how long a whole frame of each tier takes it, and how often it
   * is willing to start one. It works out the rest the way a browser does: the
   * next frame starts on the first beat after this one is out of the way.
   */
  const device = (cost: Record<QualityTier, number>, { beat = 1000 / 60, cold = 0 } = {}) => {
    let asked = 0;
    const seen: QualityTier[] = [];
    const run = (quality: AdaptiveQuality, frames: number) => {
      for (let i = 0; i < frames; i++) {
        const ms = cost[quality.tier] * (seen.length < cold ? 8 : 1);
        seen.push(quality.sample(Math.ceil(ms / beat - 1e-9) * beat, () => ((asked += 1), ms)));
      }
      return quality.tier;
    };
    return { run, seen, asked: () => asked, changes: () => seen.filter((tier, i) => i > 0 && tier !== seen[i - 1]).length };
  };
  const SOFTWARE = { low: 60, mid: 100, high: 210 };
  const OLD_PHONE = { low: 9, mid: 24, high: 50 };
  const PHONE = { low: 5, mid: 9, high: 15 };
  const GOOD_PHONE = { low: 2, mid: 3.5, high: 7 };

  it('gives less to one that is slow because of the drawing, which it used to give more', () => {
    // No graphics card at all, and ten frames a second.
    const none = device(SOFTWARE);
    expect(none.run(new AdaptiveQuality('mid'), 200)).toBe('low');
    expect(none.seen).not.toContain('high');
    // Three seconds in, which is still the title or not far past it.
    expect(none.seen.indexOf('low')).toBeLessThanOrEqual(30);
  });

  it('gives more to one with room for it, before anybody has got past the title', () => {
    const good = device(GOOD_PHONE);
    expect(good.run(new AdaptiveQuality('mid'), 600)).toBe('high');
    expect(good.seen.indexOf('high')).toBeLessThan(30);
    expect(good.changes()).toBe(1);
  });

  it('is not put off by how slowly anything runs to begin with', () => {
    const good = device(GOOD_PHONE, { cold: 20 });
    expect(good.run(new AdaptiveQuality('mid'), 600)).toBe('high');
    const phone = device(PHONE, { cold: 20 });
    expect(phone.run(new AdaptiveQuality('mid'), 600)).toBe('mid');
    expect(phone.changes()).toBe(0);
  });

  it('leaves alone one that is managing, with nothing much to spare', () => {
    const phone = device(PHONE);
    expect(phone.run(new AdaptiveQuality('mid'), 4000)).toBe('mid');
    expect(phone.changes()).toBe(0);
  });

  it('gives less to one that cannot keep up, once it has been seen not to', () => {
    const old = device(OLD_PHONE);
    expect(old.run(new AdaptiveQuality('mid'), 400)).toBe('low');
    expect(old.changes()).toBe(1);
  });

  it('gives less to one that was managing and has stopped', () => {
    const quality = new AdaptiveQuality('high');
    device(PHONE).run(quality, 1000);
    expect(quality.tier).toBe('high');
    // Too hot to go on like that.
    device({ low: 9, mid: 15, high: 26 }).run(quality, 300);
    expect(quality.tier).toBe('mid');
  });

  it('does not blame the drawing for a phone that is saving its battery', () => {
    // Every other beat, however little there is to do.
    const saving = device(PHONE, { beat: 1000 / 30 });
    expect(saving.run(new AdaptiveQuality('mid'), 4000)).toBe('mid');
  });

  it('never goes back up, because each change builds the whole picture again', () => {
    const quality = new AdaptiveQuality('high');
    device({ low: 9, mid: 15, high: 26 }).run(quality, 400);
    expect(quality.tier).toBe('mid');
    const cooler = device(GOOD_PHONE);
    cooler.run(quality, 4000);
    expect(cooler.changes()).toBe(0);
  });

  it('stops asking, because being answered holds everything else up', () => {
    const phone = device(PHONE);
    const quality = new AdaptiveQuality('mid');
    phone.run(quality, 120);
    const early = phone.asked();
    expect(early).toBeLessThanOrEqual(90);
    phone.run(quality, 4000);
    expect(phone.asked()).toBe(early);
  });

  it('makes nothing of a clock that does not say', () => {
    for (const blurred of [0, Number.NaN, -1]) {
      const quality = new AdaptiveQuality('mid');
      let asked = 0;
      for (let i = 0; i < 1000; i++) quality.sample(blurred, () => ((asked += 1), blurred));
      expect(quality.tier).toBe('mid');
      expect(asked).toBeLessThanOrEqual(90);
    }
  });

  it('goes by the slowest tenth, not the mean', () => {
    // A smooth average hides the stutters players actually feel.
    const stutters = (every: number) => {
      const quality = new AdaptiveQuality('high');
      device(PHONE).run(quality, 200);
      for (let i = 0; i < 400; i++) quality.sample(i % every === 0 ? 90 : 16.7, () => 30);
      return quality.tier;
    };
    expect(stutters(6)).not.toBe('high');
    expect(stutters(20)).toBe('high');
  });
});

/* -------------------------------------------------------------------------- */
/* The radio's dial face                                                       */
/* -------------------------------------------------------------------------- */

describe('what a dial face has printed on it', () => {
  const station = (id: string, name: string, dial: number, reception = 0.8) => ({
    id,
    name,
    dial,
    band: 'fm' as const,
    character: 'lofi' as const,
    reception,
    note: '',
  });

  const radio = (stations: ReturnType<typeof station>[]) =>
    ({
      band: 'fm' as const,
      profile: { stations, baseReception: 0.6, receptionNote: '', betweenStations: '' },
    }) as unknown as Parameters<typeof printedStations>[0];

  it('prints the leading token, not the whole station name', () => {
    // Regression: Pine Hollow's three FM stations printed their full names
    // centred on the same few millimetres of glass and came out as
    // `NIGHDKEERVIDEF REPEATER`.
    const printed = printedStations(radio([station('a', 'Forest Service Repeater', 91.3)]), 88, 20);
    expect(printed[0]?.label).toBe('FOREST');
  });

  it('staggers two nearby stations onto separate rows', () => {
    const printed = printedStations(
      radio([station('a', 'KHOL', 88.7), station('b', 'WNGT', 89.4)]),
      88,
      20,
    );
    expect(printed).toHaveLength(2);
    expect(printed[0]?.row).toBe(0);
    expect(printed[1]?.row).toBe(1);
  });

  it('leaves a third crowded station off the glass entirely', () => {
    const printed = printedStations(
      radio([station('a', 'KHOL', 88.7), station('b', 'WNGT', 89.0), station('c', 'KRVR', 89.2)]),
      88,
      20,
    );
    expect(printed.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('does not print a station too faint to have been marked', () => {
    const printed = printedStations(radio([station('a', 'GHOST', 96.1, 0.2)]), 88, 20);
    expect(printed).toHaveLength(0);
  });

  it('prints a well-separated dial in full', () => {
    const printed = printedStations(
      radio([station('a', 'KHOL', 88.7), station('b', 'WNGT', 96.0), station('c', 'KRVR', 104.1)]),
      88,
      20,
    );
    expect(printed).toHaveLength(3);
    expect(printed.every((p) => p.row === 0)).toBe(true);
  });
});
