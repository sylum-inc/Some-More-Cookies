import { expect, test } from '@playwright/test';

import { QUALITY, internalRenderSize } from '../apps/web/src/render/ps1.js';
import { act, waitForWorld } from './helpers.js';
import { driveRitual, openWorld } from './stages.js';

/**
 * The class of bug this codebase keeps writing, caught at the seam.
 *
 * Ten times in a single session a render feature was computed correctly and
 * never reached a pixel. Every one compiled, every one had tests, and every
 * one was found by a person looking at a picture — usually several rounds of
 * art work after it stopped working:
 *
 *   - `PointsMaterial.fog` and `LineBasicMaterial.fog` default to **true**,
 *     and three.js's `fog_fragment` *replaces* the fragment colour at fog
 *     factor 1 rather than tinting it. Every star in the game painted the fog
 *     colour.
 *   - Tone bands computed as sRGB byte ratios and multiplied into albedo in
 *     the renderer's **linear** working space.
 *   - `vertexColors: true` on a material whose geometry supplied no colour
 *     attribute, under a comment stating that it did.
 *   - A sky dome outside the far plane.
 *   - A shadow camera whose far plane sat on the campsite.
 *   - A point light whose `distance` drew a hard-edged ellipse on the ground.
 *   - A ground mat wound clockwise seen from above, entirely back-face culled,
 *     pixel-identical to no mat at all.
 *   - A quantiser working in linear light where the real signal rounded to
 *     zero.
 *   - A quantised value written per *vertex* and interpolated straight back
 *     out into the smooth gradient it existed to prevent.
 *   - A click handler on the sandwich with nothing wired to its output, so the
 *     object the whole ritual produces could not be touched.
 *   - The cold air pouring out of the machine at the reveal, announced in the
 *     captions and in no picture: whether to draw it was decided by where every
 *     point of it had been before it moved.
 *   - The soft shade under every rock, multiplied into the ground and tone
 *     mapped first, which takes white down to three quarters: a dark square
 *     with a hard edge.
 *
 * They are not a dozen unrelated mistakes. They are one mistake — a declaration
 * whose precondition is not met, in a renderer that fails silently rather than
 * loudly — and the place to catch it is the live scene graph, because that is
 * the only place where the declaration and its precondition are both present.
 *
 * This is a **net, not a style guide.** Every rule here fires on something that
 * has actually shipped broken. Anything deliberate goes in `EXEMPT` with a
 * reason, so the exemption is a decision somebody made rather than a hole.
 */

/**
 * Objects allowed to break a rule, by name, with why.
 *
 * Keyed on the rule so an exemption cannot quietly cover a second failure in
 * the same object.
 */
/**
 * What was already broken when the net went up, and is allowed to stay broken
 * until somebody gets to it.
 *
 * A guard that starts red is a guard people delete, and a guard with no
 * baseline can never be added to a codebase that already has the bug. So this
 * is a ratchet: everything here is reported on every run and does not fail the
 * build, anything NOT here fails immediately, and an entry that stops
 * appearing must be deleted from this list — which is asserted below, so the
 * baseline cannot rot into a list of things that were fixed years ago.
 *
 * It began with ten in it. There are none left, and it stays for the next one.
 */
const KNOWN: readonly string[] = [];

interface Finding {
  readonly rule: string;
  readonly object: string;
  readonly detail: string;
}

async function audit(page: import('@playwright/test').Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const three = window.__someMore!.three!;
    const scene = three.scene as unknown as {
      traverse(fn: (o: Record<string, unknown>) => void): void;
    };
    const camera = three.camera as unknown as { far: number; position: { x: number; y: number; z: number } };
    const findings: { rule: string; object: string; detail: string }[] = [];
    /** Enough of a material to tell two unnamed meshes apart in a report. */
    const fingerprint = (m: Record<string, unknown>): string => {
      const colour = (m['color'] as { getHexString(): string } | undefined)?.getHexString();
      return `${String(m['type'] ?? '?')}#${colour ?? '??????'}`;
    };
    const name = (o: Record<string, unknown>): string => {
      const own = String(o['name'] ?? '');
      if (own !== '') return own;
      const parent = o['parent'] as Record<string, unknown> | null;
      const under = parent === null ? '' : String(parent['name'] ?? '');
      const kind = o['isPoints'] === true ? 'points' : o['isLine'] === true ? 'line' : 'mesh';
      return under === '' ? `(unnamed ${kind})` : `(unnamed ${kind} under ${under})`;
    };

    /*
     * Everything painted is one shader, so every one of those materials says
     * it has vertex colours and a map of where it glows. What it was really
     * given is a uniform, and a map with more than one texel in it.
     */
    const painted = (m: Record<string, unknown>): boolean => {
      const says = (m['userData'] as { uPainted?: { value: number } } | undefined)?.uPainted;
      return says === undefined ? m['vertexColors'] === true : says.value > 0;
    };
    const glowsInPlaces = (m: Record<string, unknown>): boolean => {
      const map = m['emissiveMap'] as { image?: { width?: number } } | null | undefined;
      return map != null && (map.image?.width ?? 0) > 1;
    };

    let anyLightCasts = false;
    let anyMeshCasts = false;

    scene.traverse((o) => {
      // Declared, not currently visible: the sun is hidden at night by
      // design, and a rule that reads the night as a broken shadow map
      // fires on every frame the game is mostly played in.
      if (o['isLight'] === true && o['castShadow'] === true) anyLightCasts = true;
      if (o['isMesh'] === true && o['castShadow'] === true) anyMeshCasts = true;

      const isDrawable = o['isMesh'] === true || o['isPoints'] === true || o['isLine'] === true;
      if (!isDrawable || o['visible'] !== true) return;

      const geometry = o['geometry'] as
        | { attributes?: Record<string, unknown>; boundingSphere?: { radius: number } | null; computeBoundingSphere?: () => void }
        | undefined;
      const materials = Array.isArray(o['material'])
        ? (o['material'] as Record<string, unknown>[])
        : [o['material'] as Record<string, unknown> | undefined].filter(Boolean) as Record<string, unknown>[];

      for (const material of materials) {
        if (material === undefined) continue;

        /*
         * Rule 1 — a material that reads a vertex colour must be given one.
         *
         * Without the attribute the shader reads the generic vertex attribute,
         * and every band, tint and tone the geometry meant to carry is thrown
         * away. This shipped on the terrain under a comment saying the tint
         * was baked in.
         */
        const corners = geometry?.attributes?.['color'] as { array: ArrayLike<number> } | undefined;
        if (painted(material) && corners === undefined) {
          findings.push({
            rule: 'vertex-colours-declared-but-not-supplied',
            object: `${name(o)} ${fingerprint(material)}`,
            detail: 'the material reads a colour at each corner and the geometry has none',
          });
        }
        // And the other way about: painted corner by corner, and drawn plain.
        // White at every corner is a shape nobody has painted.
        if (corners !== undefined && !painted(material) && Array.from(corners.array).some((tone) => tone < 0.99)) {
          findings.push({
            rule: 'vertex-colours-supplied-but-not-read',
            object: `${name(o)} ${fingerprint(material)}`,
            detail: 'the geometry has a colour at each corner and the material never looks at it',
          });
        }

        /*
         * Rule 2 — anything additive, and every point cloud and line, must say
         * what it wants from the fog.
         *
         * `fog` defaults to true, and at fog factor 1 the fragment colour is
         * *replaced* rather than tinted, so an additive effect at distance
         * becomes a solid rectangle of fog colour. Declaring it either way is
         * the whole ask; the default is what is dangerous.
         */
        const additive = material['blending'] === 2; // THREE.AdditiveBlending
        if ((additive || o['isPoints'] === true || o['isLine'] === true) && material['fog'] !== false) {
          findings.push({
            rule: 'fog',
            object: `${name(o)} ${fingerprint(material)}`,
            detail: `${additive ? 'additive' : o['isPoints'] === true ? 'points' : 'line'} material leaves fog on; fog_fragment replaces rather than tints`,
          });
        }

        /*
         * Rule 7 — what is multiplied into the picture is a factor and not a
         * light, so nothing may be done to it on the way to the screen.
         *
         * White is what changes nothing. Whatever brings a shader of its own
         * says in there what happens to it.
         */
        const multiplied =
          material['blending'] === 4 || // THREE.MultiplyBlending
          (material['blending'] === 5 && material['blendSrc'] === 200 && material['blendDst'] === 202); // ZeroFactor, SrcColorFactor
        if (multiplied && material['isShaderMaterial'] !== true && material['toneMapped'] !== false) {
          findings.push({
            rule: 'a-factor-and-not-a-light',
            object: `${name(o)} ${fingerprint(material)}`,
            detail: 'it is multiplied into what is behind it and tone mapped first, so the white of it is not white',
          });
        }

        /*
         * Rule 3 — a surface with neither a texture nor vertex colours is a
         * flat plastic slab, and every one found so far was an oversight
         * rather than a choice.
         */
        /*
         * Lit materials only. `MeshBasicMaterial` is unlit by definition and
         * is what this build uses for glows, markers and screen-lit panels,
         * where one flat colour is the entire intent; `ShaderMaterial` brings
         * its own colour. Flagging those made the rule fire eleven times on
         * things that were right, which is how a net becomes something people
         * switch off.
         */
        const lit = material['type'] === 'MeshStandardMaterial' || material['type'] === 'MeshPhysicalMaterial';
        const untextured =
          o['isMesh'] === true &&
          lit &&
          material['map'] == null &&
          !painted(material) &&
          !glowsInPlaces(material) &&
          material['transparent'] !== true;
        if (untextured) {
          findings.push({
            rule: 'untextured',
            object: `${name(o)} ${fingerprint(material)}`,
            detail: 'mesh has no map, no vertex colours and no emissive map',
          });
        }
      }

      /*
       * Rule 4 — nothing may sit outside the far plane.
       *
       * The sky dome did, and the sky it was drawing was simply not there.
       */
      if (geometry !== undefined) {
        if (geometry.boundingSphere == null && typeof geometry.computeBoundingSphere === 'function') {
          geometry.computeBoundingSphere();
        }
        const mw = (o['matrixWorld'] as { elements: number[] } | undefined)?.elements;
        const radius = geometry.boundingSphere?.radius ?? 0;
        if (mw !== undefined && radius > 0) {
          const dx = mw[12]! - camera.position.x;
          const dy = mw[13]! - camera.position.y;
          const dz = mw[14]! - camera.position.z;
          const nearestEdge = Math.hypot(dx, dy, dz) - radius;
          if (nearestEdge > camera.far) {
            findings.push({
              rule: 'beyond-the-far-plane',
              object: name(o),
              detail: `nearest edge is ${nearestEdge.toFixed(1)} m away, far plane is ${camera.far}`,
            });
          }
        }
      }
    });

    /*
     * Rule 6 — a thing made of moving parts may not be left out by where they
     * started.
     *
     * three.js works out one sphere round a cloud of points, or round every
     * instance of a mesh, the first time it draws it, and never again. When
     * that sphere is behind you none of it is drawn, wherever the parts have
     * got to since. The sparks went out if you looked up from the pit, and the
     * cold air was never seen at all.
     */
    scene.traverse((o) => {
      if (o['frustumCulled'] !== true) return;
      const parts =
        o['isPoints'] === true
          ? (o['geometry'] as { attributes: Record<string, { array: ArrayLike<number>; count: number }> }).attributes['position']
          : undefined;
      const instances = o['isInstancedMesh'] === true ? (o['instanceMatrix'] as { array: ArrayLike<number> }) : undefined;
      if (!parts && !instances) return;
      const sphere = (o['isPoints'] === true
        ? (o['geometry'] as Record<string, unknown>)['boundingSphere']
        : o['boundingSphere']) as { center: { x: number; y: number; z: number }; radius: number } | null | undefined;
      if (!sphere || sphere.radius < 0) return;
      let out = 0;
      const check = (x: number, y: number, z: number): void => {
        const past = Math.hypot(x - sphere.center.x, y - sphere.center.y, z - sphere.center.z) - sphere.radius;
        out = Math.max(out, past);
      };
      if (parts) for (let i = 0; i < parts.count; i++) check(parts.array[i * 3]!, parts.array[i * 3 + 1]!, parts.array[i * 3 + 2]!);
      if (instances) {
        const { array } = instances;
        for (let i = 0; i < (o['count'] as number); i++) {
          // An instance that is put away is a point at its own origin.
          const size = Math.hypot(array[i * 16]!, array[i * 16 + 1]!, array[i * 16 + 2]!);
          if (size > 1e-6) check(array[i * 16 + 12]!, array[i * 16 + 13]!, array[i * 16 + 14]!);
        }
      }
      if (out > 0.05) {
        findings.push({
          rule: 'left-out-by-where-it-began',
          object: name(o),
          detail: `parts of it are ${out.toFixed(2)} m outside the sphere it is culled by`,
        });
      }
    });

    /*
     * Rule 5 — if anything declares that it casts, something must be able to
     * receive that declaration.
     *
     * Props all over this campsite carried `castShadow` for months while no
     * light in the scene had `castShadow` set, so the shadow map had no caster
     * and the whole system was inert. That is expensive prose doing nothing.
     */
    if (anyMeshCasts && !anyLightCasts) {
      findings.push({
        rule: 'casters-with-no-casting-light',
        object: '(scene)',
        detail: 'meshes declare castShadow and no visible light does',
      });
    }
    return findings;
  });
}

/** Everything about the renderer that every material on the screen is compiled with. */
function rendererIsTold(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() => {
    const { gl, scene } = window.__someMore!.three!;
    const lights = new Map<string, number>();
    scene.traverse((object) => {
      const { isLight, castShadow, type } = object as unknown as { isLight?: boolean; castShadow: boolean; type: string };
      if (!isLight) return;
      // Not whether it is lit: whether three.js will count it.
      for (let node: typeof object | null = object; node; node = node.parent) if (!node.visible) return;
      const kind = `${type}${castShadow ? ' with a shadow' : ''}`;
      lights.set(kind, (lights.get(kind) ?? 0) + 1);
    });
    return [
      ...[...lights].sort(([a], [b]) => (a < b ? -1 : 1)).map(([kind, count]) => `${count} ${kind}`),
      `tone mapping ${gl.toneMapping}`,
      gl.shadowMap.enabled ? `shadows of type ${gl.shadowMap.type}` : 'no shadows',
    ].join(', ');
  });
}

test.describe('what the renderer is actually being told', () => {
  /*
   * The low tier has its shadows switched off, and on the first change of
   * stage the library switched them on again. And a torch is a light.
   */
  test('a weak device is not given shadows, nor anybody another light by picking up the torch', async ({ page }) => {
    await openWorld(page, 'invariants', 'pine_hollow', 'low');
    const before = await rendererIsTold(page);
    expect(before).toContain('no shadows');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    await act(page, 'beginRoasting');
    await page.waitForTimeout(800);
    expect(await rendererIsTold(page), 'roasting').toBe(before);
    await act(page, 'finishRoasting');
    await page.waitForTimeout(800);
    expect(await rendererIsTold(page), 'at the stump').toBe(before);
    await page.evaluate(() => {
      const { torch } = window.__someMore!.store.state.ritual;
      torch.held = true;
      torch.on = true;
      window.__someMore!.store.touch();
    });
    await page.waitForTimeout(800);
    expect(await rendererIsTold(page), 'with the torch on').toBe(before);
  });

  /*
   * The sun and the moon are lights too. Each was taken out of the scene while
   * it was down, so the picture stopped for as long as it takes to build every
   * shader in the game, just as the sun came up.
   */
  test('the sun comes up without everything being built again', async ({ page }) => {
    const sunlight = (): Promise<number> =>
      page.evaluate(() => {
        let most = 0;
        window.__someMore!.three!.scene.traverse((object) => {
          const light = object as unknown as { isDirectionalLight?: boolean; castShadow: boolean; intensity: number };
          if (light.isDirectionalLight && light.castShadow) most = Math.max(most, light.intensity);
        });
        return most;
      });
    await openWorld(page, 'invariants', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    const night = await rendererIsTold(page);
    expect(await sunlight(), 'it is not night').toBe(0);
    for (let turns = 0; turns < 14 && (await sunlight()) < 1; turns += 1) {
      await act(page, 'advanceSeconds', 600);
      await page.waitForTimeout(1200);
    }
    expect(await sunlight(), 'the sun never came up').toBeGreaterThan(1);
    expect(await rendererIsTold(page)).toBe(night);
  });

  /*
   * It had no wood in it, because what decides which trees are in view was not
   * asked until after it, and it was taken from the ground, where the canvas
   * puts its camera. A fast machine shows it for a sixtieth of a second. One
   * with no graphics card showed it for the best part of a whole one.
   *
   * Nothing is seen at all until every different kind of material has been got
   * ready, so how many of those there are is how long people wait.
   */
  test('the first picture is the one that stays, and is not long coming', async ({ page }) => {
    await page.addInitScript(() => {
      const first: { triangles?: number; eye?: number; materials?: number } = ((window as unknown as { __first: object }).__first = {});
      const look = (): void => {
        const three = window.__someMore?.three;
        if (three && three.gl.info.render.frame > 0) {
          const { info } = three.gl;
          Object.assign(first, { triangles: info.render.triangles, eye: three.camera.position.y, materials: info.programs?.length });
        } else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await openWorld(page, 'invariants', 'cedar_switchback', 'mid');
    await page.waitForFunction(() => window.__someMore!.three!.gl.info.render.frame > 5);
    const { first, settled } = await page.evaluate(() => {
      const { gl, camera } = window.__someMore!.three!;
      return {
        first: (window as unknown as { __first: { triangles: number; eye: number; materials: number } }).__first,
        settled: { triangles: gl.info.render.triangles, eye: camera.position.y },
      };
    });
    console.log(`[invariants] the first picture: ${first.triangles} triangles of ${settled.triangles}, ${first.materials} kinds of material`);
    expect(first.triangles, 'something was put in after it').toBeGreaterThan(settled.triangles * 0.9);
    expect(first.eye, 'not taken from where they are standing').toBeCloseTo(settled.eye, 1);
    expect(first.materials).toBeLessThanOrEqual(18);
  });

  /*
   * An upright phone drew the world a hundred and ten pixels across, with a
   * function beside it that said not to and that nothing called.
   */
  test('the picture is as many pixels as it is said to be, whichever way up the window is', async ({ page }) => {
    for (const [width, height] of [[390, 844], [1280, 720]] as const) {
      await page.setViewportSize({ width, height });
      await openWorld(page, 'invariants', 'pine_hollow', 'mid');
      const drawn = await page.evaluate(() => {
        const { drawingBufferWidth, drawingBufferHeight } = window.__someMore!.three!.gl.getContext();
        return { width: drawingBufferWidth, height: drawingBufferHeight };
      });
      const wanted = internalRenderSize(width, height, QUALITY.mid);
      expect(Math.abs(drawn.height - wanted.height), `${width} by ${height}`).toBeLessThanOrEqual(2);
      expect(Math.abs(drawn.width - wanted.width), `${width} by ${height}`).toBeLessThanOrEqual(2);
      expect(drawn.width * drawn.height).toBeGreaterThan(70_000);
    }
  });

  test('every declaration in the scene has its precondition met', async ({ page }) => {
    await openWorld(page, 'invariants', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    await page.waitForTimeout(1500);

    const seen = new Map<string, Finding>();
    const told: string[] = [];
    const collect = async (at?: string): Promise<void> => {
      for (const finding of await audit(page)) {
        seen.set(`${finding.rule}::${finding.object}`, finding);
      }
      told.push(`${await rendererIsTold(page)} at ${at ?? 'the fire'}`);
    };

    // The whole ritual, because most of these objects are only mounted for one
    // stage of it and a scene audited at the fire audits about a third of the
    // build.
    await collect();
    await driveRitual(page, collect);

    /*
     * And the renderer was told the same thing all the way through.
     *
     * How many lights there are, how colour is brought into range and which
     * kind of shadow it is are all built into every material. Change one of
     * them and every material on the screen is compiled again, which on a
     * device without a graphics card is two or three seconds of nothing. It
     * happened at both ends of the roast and at the machine, because a lamp
     * was added to the scene where one was needed and taken away afterwards.
     */
    const differently = told.filter((line) => line.split(' at ')[0] !== told[0]!.split(' at ')[0]);
    expect(differently, `it began as: ${told[0]}`).toEqual([]);

    const line = (f: Finding): string => `  ${f.rule}: ${f.object} — ${f.detail}`;
    const keys = [...seen.keys()].sort();
    const fresh = keys.filter((key) => !KNOWN.includes(key));
    const carried = keys.filter((key) => KNOWN.includes(key));

    // eslint-disable-next-line no-console
    console.log(
      `\n  ${carried.length} of ${KNOWN.length} known declarations still unmet, ${fresh.length} new\n` +
        keys.map((key) => line(seen.get(key)!)).join('\n') +
        '\n',
    );

    /*
     * The ratchet, in both directions.
     *
     * New findings fail, which is the point. And a baseline entry that has
     * stopped appearing must be removed from `KNOWN` in the same change that
     * fixed it — otherwise the list slowly becomes a record of things that
     * used to be wrong, and the next person reads it as permission.
     */
    const stale = KNOWN.filter((key) => !seen.has(key));
    expect(
      stale,
      `these are fixed and should be deleted from KNOWN in e2e/invariants.spec.ts:\n${stale.join('\n')}`,
    ).toEqual([]);
    expect(
      fresh.map((key) => line(seen.get(key)!)),
      'a declaration whose precondition is not met, and which is not in the recorded baseline',
    ).toEqual([]);
  });

  /*
   * The mirror of every other rule in this file.
   *
   * Ten bugs above are a feature computed and never drawn. This is the one
   * that was drawn and should not have been: thin pale diagonals crossing the
   * stars and the crowns on a still, clear night, which sat in the gallery
   * sheet through several rounds of art direction before anybody named them.
   *
   * They were the windblown-litter emitter. `Campsite` asked "is it a gale"
   * of `shear`, and `shear` is deliberately the greater of the kind's lean and
   * the live wind so that a lull in a storm still lays the rain over — so a
   * clear night whose authored lean is 0.08 was answering yes every time the
   * gust term peaked. Measured: `clear` reaches 0.425 at 3 m/s and 0.85 at 6,
   * against a 0.45 threshold. The emitter also borrowed the rain's twelve
   * metre column, so the litter crossed the sky instead of blowing through the
   * clearing.
   *
   * Both halves are checked here rather than in a unit test because both are
   * properties of what is *on screen*, and the unit test for the first half
   * (`never lets a gust turn a calm kind into a gale`) cannot see the mesh.
   */
  test('nothing is in the air on a clear night, however hard it gusts', async ({ page }) => {
    await openWorld(page, 'invariants', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    /*
     * Set the character, not just the kind.
     *
     * The sim eases precipitation, fog and cloud toward the kind's targets
     * over seconds, so writing `kind` alone changes the HUD glyph and almost
     * nothing else for the next second and a half. `gallery.spec.ts` learned
     * this by capturing nine weather states that were the same clear night
     * with different icons in the corner.
     */
    const setWeather = async (kind: string, character: Record<string, number>): Promise<void> => {
      await page.evaluate(
        ([k, c]) => {
          const weather = window.__someMore!.store.state.ritual.weather as unknown as Record<
            string,
            unknown
          >;
          weather['kind'] = k;
          weather['nextKind'] = k;
          weather['transition'] = 1;
          weather['precipitation'] = c['precipitation'];
          weather['fog'] = c['fog'];
          weather['cloudCover'] = c['cloud'];
          weather['windSpeed'] = c['wind'];
          // Far enough out that nothing rolls a new sky mid-assertion.
          weather['secondsUntilTransition'] = 100_000;
        },
        [kind, character] as const,
      );
    };

    const emitter = async (): Promise<{ visible: boolean; topY: number }> =>
      page.evaluate(() => {
        let visible = false;
        let topY = 0;
        window.__someMore!.three!.scene.traverse((object) => {
          if (object.name !== 'blown-leaves') return;
          visible = object.visible;
          if (!object.visible) return;
          const { array, count } = (object as unknown as { instanceMatrix: { array: Float32Array; count: number } }).instanceMatrix;
          for (let i = 0; i < count; i++) topY = Math.max(topY, array[i * 16 + 13]!);
        });
        return { visible, topY };
      });

    /*
     * The gale first, and deliberately so.
     *
     * `surfaces` is computed at React render time and closed over by the frame
     * loop, so a direct write to the store reaches the renderer only on the
     * next re-render. Asserting the clear case first would therefore pass on a
     * scene that had never seen the write at all — which is exactly what the
     * first version of this test did, and is the same "passed for the wrong
     * reason" that the finger-gap test managed after the hand was posed.
     * Proving the gale draws first proves the pathway, and only then does the
     * clear case mean anything.
     */
    await setWeather('wind', { precipitation: 0, fog: 0.03, cloud: 0.3, wind: 4.2 });
    await expect
      .poll(async () => (await emitter()).visible, {
        message: 'a gale with nothing in the air is the signature `wind` was given',
        timeout: 15_000,
      })
      .toBe(true);

    /*
     * And it blows through the clearing rather than across the sky. It used to
     * be the rain's own streaks, in the rain's twelve metre column, and put
     * warm diagonals over the stars.
     */
    expect((await emitter()).topY, 'blowing litter is above the clearing').toBeLessThan(3);

    /*
     * Now the bug. `clear` is authored at a lean of 0.08, and the gust term
     * reaches roughly one and a half of the base at all times — measured, it
     * put `shear` at 0.425 by 3 m/s and 0.85 by 6 against a 0.45 threshold, so
     * litter blew on a still night several times a minute. Keyed on the kind's
     * own lean instead, no wind speed can do it.
     */
    await setWeather('clear', { precipitation: 0, fog: 0.04, cloud: 0.05, wind: 9 });
    await expect
      .poll(async () => (await emitter()).visible, {
        message: 'litter blowing through a clear night at 9 m/s',
        timeout: 15_000,
      })
      .toBe(false);

    // And it stays empty, rather than being empty on the one frame sampled.
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(250);
      expect((await emitter()).visible, `still clear after ${(i + 1) * 250} ms`).toBe(false);
    }
  });

  /*
   * Nothing is piled up in the middle of the fire.
   *
   * An instanced mesh whose matrices were never written draws every instance
   * at the origin, and here the origin is the campfire. See `scene/meshKey.ts`.
   * Checked in ordinary play and again after a display setting changes, because
   * different meshes were broken by each.
   */
  test('no scatter is stacked at the origin', async ({ page }) => {
    await openWorld(page, 'invariants', 'pine_hollow', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);

    const stacked = (): Promise<string[]> =>
      page.evaluate(() => {
        const found: string[] = [];
        window.__someMore!.three!.scene.traverse((object) => {
          const mesh = object as unknown as {
            isInstancedMesh?: boolean;
            name: string;
            visible: boolean;
            count: number;
            instanceMatrix: { array: ArrayLike<number> };
          };
          // Pools park their spares underground and hidden, which is fine.
          if (!mesh.isInstancedMesh || !mesh.visible || mesh.count < 2) return;
          const at = mesh.instanceMatrix.array;
          for (let i = 0; i < mesh.count; i++) {
            if (at[i * 16 + 12] !== 0 || at[i * 16 + 14] !== 0) return;
          }
          found.push(`${mesh.name || '(unnamed)'}: all ${mesh.count} instances`);
        });
        return found;
      });

    await page.waitForTimeout(3000);
    expect(await stacked(), 'in ordinary play').toEqual([]);
    await page.evaluate(() => window.__someMore!.store.updateRender({ dither: 0.5 }));
    await page.waitForTimeout(3000);
    expect(await stacked(), 'after changing a display setting').toEqual([]);
  });
});
