import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import {
  KNOWN_DEVIATIONS,
  MEASURABLE_HERE,
  HIGH_TIER_BUDGETS,
  STATIC_BUDGETS,
  UNMEASURABLE_HERE,
  WARN_AT_FRACTION,
  ceilingFor,
} from '../tools/budgets.mjs';
import { ENVIRONMENTS } from '@somemore/content';
import { offLine } from '@somemore/sim';
import { QUALITY } from '../apps/web/src/render/ps1.js';
import { LINE } from '../apps/web/src/scene/line.js';
import { sampleRenderer, type RenderSample } from './instrument.js';
import { driveRitual, openWorld, waitForCameraStill, type StageId } from './stages.js';
import { act, waitForWorld } from './helpers.js';

/**
 * In-browser performance instrumentation — ARCHITECTURE §10 static budgets.
 *
 * Drives the full ritual and reads the live `THREE.WebGLRenderer` counters at
 * every stage: draw calls, triangles, texture footprint, light count. These
 * are scene-composition facts, so they hold on real hardware; the report says
 * so explicitly, and says just as explicitly what this environment cannot
 * answer (frame rate, GPU pass timings, thermal behaviour).
 *
 * The companion `tools/perf/sim-bench.mjs` covers the simulation half of §10.
 * `tools/perf/report.mjs` merges the two.
 */

const REPORT = resolve(process.cwd(), 'artifacts/perf/render-budget.json');

const MB = 1024 * 1024;

test.describe('performance budgets', () => {
  test('the scene stays inside the static budgets at every ritual stage', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    const samples: RenderSample[] = [];
    /*
     * On `mid`, because §10's budget is a mid-tier budget.
     *
     * The `high` tier is not left unmeasured — see "what the high tier costs"
     * below, which prices it deliberately.
     */
    await openWorld(page, 'camp-perf', 'pine_hollow', 'mid');

    await driveRitual(page, async (stage: StageId) => {
      samples.push(await sampleRenderer(page, stage));
    });

    expect(samples.length, 'every stage should have been sampled').toBeGreaterThanOrEqual(16);

    /*
     * Deliberate worst case, on a second page.
     *
     * Draw calls at the campfire stages swing by 30+ between runs, because the
     * fire's particle count is a function of how much fuel is burning and how
     * hard, and that depends on when the run happened to sample. Waiting for a
     * bad frame to appear by chance is how a budget check becomes flaky. So
     * this drives the fire to its loudest — four logs, fanned, at full flame —
     * and samples that on purpose. The number it produces is the one the
     * budget actually has to survive.
     */
    const probe = await page.context().newPage();
    try {
      await openWorld(probe, 'camp-perf-peak', 'pine_hollow', 'mid');
      await probe.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['arrive']!();
        for (let i = 0; i < 4; i += 1) actions['addLog']!('oak' as never);
        actions['rake']!();
      });
      // Sweep the whole life of a heavily-fuelled fire and keep the worst
      // frame seen anywhere in it. Draw calls track the fire's particle
      // population, which rises as the logs catch and falls as they burn down,
      // so the peak is somewhere in the middle and a single sample would miss
      // it by tens of calls.
      let worst: RenderSample | null = null;
      for (let sweep = 0; sweep < 14; sweep += 1) {
        const sample = await sampleRenderer(probe, 'worst-case-fire', 12);
        if (!worst || sample.drawCalls > worst.drawCalls) worst = sample;
        await probe.evaluate(() => window.__someMore!.actions['advanceSeconds']!(6 as never));
      }
      samples.push(worst!);
      console.log(`  worst-case fire sweep: peak ${worst!.drawCalls} draw calls, ${worst!.triangles} triangles`);
    } finally {
      await probe.close();
    }

    const worstBy = <K extends keyof RenderSample>(key: K) =>
      samples.reduce((a, b) => ((b[key] as number) > (a[key] as number) ? b : a));

    const worstDraws = worstBy('drawCalls');
    const worstTris = worstBy('triangles');
    const worstTextures = worstBy('textureBytes');
    const worstLights = worstBy('dynamicLights');

    /*
     * What this campsite's own manifest says it costs.
     *
     * Every environment declares `midTierDrawCalls`, `midTierTriangles` and
     * `dynamicLights` for itself, and nothing had ever checked them: the
     * numbers were authored intent that no measurement could contradict. Pine
     * Hollow claims 74 draw calls and the renderer produces around 107, which
     * is the kind of drift that only gets worse in silence.
     *
     * Asserted generously rather than exactly, because these are authored
     * estimates and not contracts, and failing the suite on every one of them
     * today would make the check something to be switched off. What it catches
     * is an environment that has become *wildly* heavier than it was written
     * to be — and the claim is printed beside the measurement either way, so
     * the drift is visible to whoever next reads the report.
     */
    const claimed = await page.evaluate(() => {
      const env = (window.__someMore!.store.state as unknown as { environmentId: string }).environmentId;
      const found = window.__someMore!.environments.find((e) => e.id === env);
      return { id: found?.id ?? env };
    });
    const manifest = ENVIRONMENTS.find((environment) => environment.id === claimed.id);
    if (manifest) {
      // eslint-disable-next-line no-console
      console.log(
        `  ${manifest.id} claims ${manifest.performance.midTierDrawCalls} draw calls / ` +
          `${manifest.performance.midTierTriangles} triangles / ${manifest.performance.dynamicLights} lights ` +
          `(cost: ${manifest.performance.cost}); measured ${worstDraws.drawCalls} / ${worstTris.triangles} / ` +
          `${worstLights.dynamicLights}`,
      );
      expect(
        worstDraws.drawCalls,
        `${manifest.id} is far heavier than its manifest says it is`,
      ).toBeLessThan(manifest.performance.midTierDrawCalls * 1.8);
      expect(
        worstTris.triangles,
        `${manifest.id} draws far more than its manifest says it does`,
      ).toBeLessThan(manifest.performance.midTierTriangles * 1.8);
    }

    const report = {
      tool: 'e2e/perf.spec.ts',
      what: 'Live THREE.WebGLRenderer counters, read at every ritual stage.',
      capturedAt: new Date().toISOString(),
      claimedByEnvironment: manifest
        ? {
            id: manifest.id,
            cost: manifest.performance.cost,
            drawCalls: manifest.performance.midTierDrawCalls,
            triangles: manifest.performance.midTierTriangles,
            dynamicLights: manifest.performance.dynamicLights,
            lowTierCuts: manifest.performance.lowTierCuts,
          }
        : null,
      budgets: {
        drawCalls: STATIC_BUDGETS.drawCalls,
        triangles: STATIC_BUDGETS.triangles,
        textureMegabytes: STATIC_BUDGETS.textureMegabytes,
        dynamicLights: STATIC_BUDGETS.dynamicLights,
      },
      internalResolution: {
        width: samples[0]!.drawingBufferWidth,
        height: samples[0]!.drawingBufferHeight,
        pixelRatio: samples[0]!.pixelRatio,
        note:
          'The PS1 pipeline renders at a low internal resolution and lets the browser upscale (ADR-0003). ' +
          'This is the single largest performance lever in the build and is the same on any device.',
      },
      peaks: {
        drawCalls: { stage: worstDraws.stage, value: worstDraws.drawCalls, budget: STATIC_BUDGETS.drawCalls },
        triangles: { stage: worstTris.stage, value: worstTris.triangles, budget: STATIC_BUDGETS.triangles },
        textureMegabytes: {
          stage: worstTextures.stage,
          value: Math.round((worstTextures.textureBytes / MB) * 1000) / 1000,
          budget: STATIC_BUDGETS.textureMegabytes,
          largest: worstTextures.largestTexture,
        },
        dynamicLights: {
          stage: worstLights.stage,
          value: worstLights.dynamicLights,
          budget: STATIC_BUDGETS.dynamicLights,
        },
      },
      stages: samples.map((sample) => ({
        ...sample,
        textureMegabytes: Math.round((sample.textureBytes / MB) * 1000) / 1000,
      })),
      textureMeasurementNote:
        'Texture bytes are computed from every texture reachable from the scene graph at width × height × 4 ' +
        '(every texture in this project is an RGBA8 canvas — ADR-0002), plus a third for any texture with ' +
        'mipmapping actually enabled. It excludes render targets and driver-side padding, so treat it as a ' +
        'close lower bound on GPU texture memory rather than an exact figure.',
      knownDeviations: KNOWN_DEVIATIONS,
      warnings: [] as string[],
      measurableHere: MEASURABLE_HERE,
      unmeasurableHere: UNMEASURABLE_HERE,
    };

    // Anything already using most of its budget is called out before it is a
    // failure — the point of a budget is to see the wall before hitting it.
    const near = (value: number, budget: number) => value >= budget * WARN_AT_FRACTION;
    const draws = report.peaks.drawCalls.value;
    /*
     * There is no accepted deviation for draw calls, and there was never a
     * `drawCalls` entry in the table — but this message read one, and would
     * have thrown the first time the number went over budget, which is the one
     * moment it exists for. Found by typechecking the suite (S15).
     */
    const knownDrawCalls = (KNOWN_DEVIATIONS as Partial<Record<string, { status: string; why: string }>>)['drawCalls'];
    if (near(draws, STATIC_BUDGETS.drawCalls)) {
      const over = draws - STATIC_BUDGETS.drawCalls;
      report.warnings.push(
        `Draw calls reach ${draws} of ${STATIC_BUDGETS.drawCalls} during "${report.peaks.drawCalls.stage}" — ` +
          `${Math.round((draws / STATIC_BUDGETS.drawCalls) * 100)}% of budget, ` +
          (over > 0 ? `${over} OVER.` : `${-over} calls of headroom.`) +
          ' The arrival shot frames the whole campsite from the trail with nothing yet culled, so it is the ' +
          'worst case by construction and the frame least able to afford a stall.' +
          (over > 0 && knownDrawCalls ? ` ${knownDrawCalls.status} ${knownDrawCalls.why}` : ''),
      );
    }
    /*
     * And the same warning for triangles, which did not have one.
     *
     * `near()` was written for exactly this and was wired only to draw calls,
     * so the metric that actually went to the wall crossed 85% and then 92% of
     * its budget in silence across a single session's art work. The report
     * printed the number the whole time; nothing said it was nearly spent.
     * A budget with no warning is a budget you find out about by failing.
     */
    const tris = report.peaks.triangles.value;
    if (near(tris, STATIC_BUDGETS.triangles)) {
      const over = tris - STATIC_BUDGETS.triangles;
      report.warnings.push(
        `Triangles reach ${tris.toLocaleString('en-GB')} of ` +
          `${STATIC_BUDGETS.triangles.toLocaleString('en-GB')} during "${report.peaks.triangles.stage}" — ` +
          `${Math.round((tris / STATIC_BUDGETS.triangles) * 100)}% of budget, ` +
          (over > 0
            ? `${over.toLocaleString('en-GB')} OVER.`
            : `${(-over).toLocaleString('en-GB')} triangles of headroom.`) +
          ' Geometry is the cheap half of this budget and has been spent like it: ground cover, a denser ' +
          'flame cluster, the water surface and the canopy silhouette all bought draw calls back with ' +
          'triangles. That trade was right and it is close to done being available.',
      );
    }
    const textureMb = report.peaks.textureMegabytes.value;
    if (near(textureMb, STATIC_BUDGETS.textureMegabytes)) {
      report.warnings.push(
        `Texture memory reaches ${textureMb.toFixed(2)} MB of ${STATIC_BUDGETS.textureMegabytes} MB during ` +
          `"${report.peaks.textureMegabytes.stage}".`,
      );
    }
    if (report.peaks.dynamicLights.value > STATIC_BUDGETS.dynamicLights) {
      report.warnings.push(
        `Dynamic lights reach ${report.peaks.dynamicLights.value} against a §10 budget of ${STATIC_BUDGETS.dynamicLights} ` +
          `during "${report.peaks.dynamicLights.stage}". This is a KNOWN DEVIATION pinned at ` +
          `${KNOWN_DEVIATIONS.dynamicLights.ceiling}: ${KNOWN_DEVIATIONS.dynamicLights.why}`,
      );
    }

    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    // Numbers, printed, so a CI log is evidence and not just a green tick.
    const rows = report.stages.map(
      (s) =>
        `  ${s.stage.padEnd(14)} draws ${String(s.drawCalls).padStart(4)} (mean ${String(s.drawCallsMean).padStart(5)})   tris ${String(s.triangles).padStart(6)}   ` +
        `tex ${s.textureMegabytes.toFixed(2).padStart(6)} MB   lights ${String(s.dynamicLights).padStart(2)}   ` +
        `meshes ${String(s.visibleMeshes).padStart(3)}/${s.meshes}`,
    );
    console.log(
      [
        '',
        `Renderer budgets (internal ${report.internalResolution.width}x${report.internalResolution.height}):`,
        ...rows,
        '',
        `  peak draw calls  ${report.peaks.drawCalls.value} / ${STATIC_BUDGETS.drawCalls}   (${report.peaks.drawCalls.stage})`,
        `  peak triangles   ${report.peaks.triangles.value} / ${STATIC_BUDGETS.triangles}   (${report.peaks.triangles.stage})`,
        `  peak textures    ${report.peaks.textureMegabytes.value} MB / ${STATIC_BUDGETS.textureMegabytes} MB   (${report.peaks.textureMegabytes.stage})`,
        `  peak lights      ${report.peaks.dynamicLights.value} / ${STATIC_BUDGETS.dynamicLights}   (${report.peaks.dynamicLights.stage})`,
        '',
        ...report.warnings.flatMap((warning) => ['  WARNING: ' + warning, '']),
      ].join('\n'),
    );

    // --- the budgets themselves -------------------------------------------
    // Pinned rather than budget-enforced: the arrival frame is currently one
    // call over §10 and the fix belongs to the scene workstream. The pin stops
    // it drifting further while the warning above keeps it unmissable. See
    // KNOWN_DEVIATIONS in tools/budgets.mjs.
    expect(
      report.peaks.drawCalls.value,
      `draw calls peaked at ${report.peaks.drawCalls.value} during "${report.peaks.drawCalls.stage}" ` +
        `(§10 budget ${STATIC_BUDGETS.drawCalls}, pinned ceiling ${ceilingFor('drawCalls')})`,
    ).toBeLessThanOrEqual(ceilingFor('drawCalls'));

    expect(
      report.peaks.triangles.value,
      `triangles peaked at ${report.peaks.triangles.value} during "${report.peaks.triangles.stage}"`,
    ).toBeLessThanOrEqual(ceilingFor('triangles'));

    expect(
      report.peaks.textureMegabytes.value,
      `texture memory peaked at ${report.peaks.textureMegabytes.value} MB during "${report.peaks.textureMegabytes.stage}"`,
    ).toBeLessThanOrEqual(ceilingFor('textureMegabytes'));

    // Dynamic lights already exceed §10 in the reveal stages. The check pins
    // the deviation rather than pretending it is not there — see
    // `KNOWN_DEVIATIONS` in tools/budgets.mjs, and the warning printed above.
    expect(
      report.peaks.dynamicLights.value,
      `dynamic lights peaked at ${report.peaks.dynamicLights.value} during "${report.peaks.dynamicLights.stage}" ` +
        `(§10 budget ${STATIC_BUDGETS.dynamicLights}, known-deviation ceiling ${ceilingFor('dynamicLights')})`,
    ).toBeLessThanOrEqual(ceilingFor('dynamicLights'));

    // A stage that renders nothing would pass every budget above.
    for (const sample of samples) {
      expect(sample.drawCalls, `"${sample.stage}" drew nothing`).toBeGreaterThan(0);
      expect(sample.triangles, `"${sample.stage}" drew no geometry`).toBeGreaterThan(0);
    }

    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('what the high tier costs', () => {
  /*
   * The tier the budget is *not* written for, measured on purpose.
   *
   * Everything above checks §10's "≤ 120 draw calls on the mid tier". `high`
   * carries the most expensive thing in the build, the campfire's cube shadow.
   *
   * This is a recorded price rather than a raised budget. If the gap between
   * the tiers grows, that is a decision somebody should make on purpose, and
   * this is what makes them make it.
   */
  test('the campfire shadow is paid for on high and nowhere else', async ({ page }) => {
    const measured: Record<string, RenderSample> = {};
    for (const tier of ['mid', 'high'] as const) {
      await openWorld(page, 'perf-tiers', 'pine_hollow', tier);
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
      // The shadow map is built on the first frames that need it; sampling
      // before then measures a scene that has not paid for it yet.
      await page.waitForTimeout(2500);
      measured[tier] = await sampleRenderer(page, `at-fire-${tier}`);
    }

    const mid = measured['mid']!;
    const high = measured['high']!;
    // eslint-disable-next-line no-console
    console.log(
      `  at the fire — mid ${mid.drawCalls} draws / ${mid.triangles} tris · ` +
        `high ${high.drawCalls} draws / ${high.triangles} tris ` +
        `(+${high.drawCalls - mid.drawCalls} for the fire's shadow)`,
    );

    // Mid is what §10 budgets, and it must stay inside it.
    expect(mid.drawCalls, 'the mid tier is what ARCHITECTURE §10 budgets').toBeLessThan(
      STATIC_BUDGETS.drawCalls,
    );
    // High is allowed to cost more, but not without anybody noticing.
    expect(
      high.drawCalls,
      `the high tier's recorded price is ${HIGH_TIER_BUDGETS.drawCalls} draw calls`,
    ).toBeLessThan(HIGH_TIER_BUDGETS.drawCalls);
    expect(high.triangles).toBeLessThan(HIGH_TIER_BUDGETS.triangles);
    // And the thing being paid for has to actually be there: if high stops
    // costing more than mid, the shadow has silently switched itself off.
    expect(
      high.drawCalls,
      'high costs no more than mid — the fire has stopped casting',
    ).toBeGreaterThan(mid.drawCalls);
  });

  /*
   * And at the campsites with the most in them, whichever way somebody faces.
   *
   * One campsite was measured, from one place, with the fire in front of it.
   * Cedar Switchback went over what is allowed and nothing said so: seventy
   * stones on the creek bank were drawn again for each side of the fire, for
   * shadows smaller than a pixel.
   */
  for (const [campsite, x, z] of [['cedar_switchback', -7, -7], ['loonwater_narrows', 6, -8]] as const) {
    test(`is kept to at ${campsite}, facing any way`, async ({ page }) => {
      await openWorld(page, 'perf-tiers', campsite, 'high');
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
      await waitForCameraStill(page);
      const most = await mostFrom(page, x, z);
      // eslint-disable-next-line no-console
      console.log(`  ${campsite} — at most ${most.drawCalls} draws / ${most.triangles} tris on high`);
      expect(most.drawCalls).toBeLessThanOrEqual(HIGH_TIER_BUDGETS.drawCalls);
      expect(most.triangles).toBeLessThanOrEqual(HIGH_TIER_BUDGETS.triangles);
    });
  }

  /*
   * And all along the one thing that goes further than a clearing does.
   *
   * By day, when the sun has everything there drawn again for its shadow. From
   * two hundred metres that was still being done, for shadows that nobody
   * could see, and so was the line's own, which lies on the ground.
   */
  test('is kept to along the line at Copperline, by day, facing any way', async ({ page }) => {
    await openWorld(page, 'perf-tiers', 'copperline_halt', 'mid');
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 40_000);
    await page.evaluate((noon) => Object.assign(window.__someMore!.store.state.ritual.stargazing, { epochMs: Date.parse(noon), elapsed: 0, secondsUntilSkyRefresh: 0 }), '2026-12-21T16:52:30Z');
    await waitForWorld(page, 'r.stargazing.sky.sun.daylight > 0.9', 'noon', 20_000);
    await waitForCameraStill(page);
    const costs: { along: number; drawCalls: number; triangles: number }[] = [];
    for (const along of [27, 38, 70, 200, -60]) {
      const { x, z } = offLine(LINE, along, 0.2);
      costs.push({ along, ...(await mostFrom(page, x, z)) });
    }
    // eslint-disable-next-line no-console
    console.log(`  copperline_halt — ${costs.map(({ along, drawCalls, triangles }) => `${along} m: ${drawCalls} / ${triangles}`).join(', ')} on mid`);
    for (const { along, drawCalls, triangles } of costs) {
      expect(drawCalls, `${along} m along it`).toBeLessThanOrEqual(STATIC_BUDGETS.drawCalls);
      expect(triangles, `${along} m along it`).toBeLessThanOrEqual(STATIC_BUDGETS.triangles);
      // Out of sight of the shadows, nobody is paying for them.
      if (Math.abs(along) > 50) expect(drawCalls, `${along} m along it, with nothing round them`).toBeLessThan(STATIC_BUDGETS.drawCalls * 0.85);
    }
  });
});

/** The most there is to draw from there, whichever way somebody faces. */
async function mostFrom(page: Page, x: number, z: number): Promise<{ drawCalls: number; triangles: number }> {
  const most = { drawCalls: 0, triangles: 0 };
  for (let way = 0; way < 8; way++) {
    const { calls, triangles } = await page.evaluate(
      ({ x, z, facing }) =>
        new Promise<{ calls: number; triangles: number }>((drawn) => {
          const { player, three } = window.__someMore!;
          Object.assign(player!.position, { x, z });
          Object.assign(player!, { facing, pitch: -0.08, moveTarget: null });
          let pictures = 0;
          const look = (): void => {
            if (++pictures < 4) requestAnimationFrame(look);
            else drawn({ calls: three!.gl.info.render.calls, triangles: three!.gl.info.render.triangles });
          };
          requestAnimationFrame(look);
        }),
      { x, z, facing: (way * Math.PI) / 4 },
    );
    most.drawCalls = Math.max(most.drawCalls, calls);
    most.triangles = Math.max(most.triangles, triangles);
  }
  return most;
}

test.describe('what a slow device is given', () => {
  /*
   * As a visitor gets it, with nothing held still.
   *
   * Every other check in here says which picture it wants, or is given one,
   * and that is how this went unseen: a runner with no graphics card, managing
   * ten frames a second, was being moved up to the most expensive picture in
   * the game. Twice it was taken for noise in a measurement and the tier was
   * pinned so that it would stop. Then the most expensive picture came to have
   * a shadow in it that the others do not, and moving up to it rebuilt every
   * lit thing in the camp in front of whoever was walking in. Five seconds of
   * the walk were one still picture and the end of it was never said.
   */
  test('is less to draw and never more, and the walk in carries on', async ({ page }) => {
    interface Seen {
      lines: string[];
      heights: number[];
      longestGapMs: number;
    }
    await page.addInitScript(() => {
      const seen: Seen = { lines: [], heights: [], longestGapMs: 0 };
      (window as unknown as { __seen: Seen }).__seen = seen;
      let last = 0;
      const look = (now: number): void => {
        const canvas = window.__someMore?.three?.gl.domElement;
        if (canvas && seen.heights[seen.heights.length - 1] !== canvas.height) seen.heights.push(canvas.height);
        const line = document.querySelector('[data-testid="arrival-beat"]')?.textContent ?? '';
        if (line && seen.lines[seen.lines.length - 1] !== line) seen.lines.push(line);
        if (last > 0) seen.longestGapMs = Math.max(seen.longestGapMs, now - last);
        last = now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const seen = (): Promise<Seen> => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);

    await openWorld(page, 'perf-slow', 'pine_hollow', 'auto');
    // Down to the least there is, or there from the start on a slower one still.
    await expect
      .poll(async () => (await seen()).heights.at(-1), { timeout: 30_000, message: 'it was never given less' })
      .toBe(QUALITY.low.internalHeight);

    await page.evaluate(() => {
      const now = (window as unknown as { __seen: Seen }).__seen;
      now.lines = [];
      now.longestGapMs = 0;
    });
    await page.locator('canvas').first().click({ position: { x: 640, y: 400 } });
    await waitForWorld(page, "r.stage === 'at-fire'", 'at fire', 60_000);

    const { lines, heights, longestGapMs } = await seen();
    // eslint-disable-next-line no-console
    console.log(
      `  a slow device — ${heights.join(' then ')} lines; walking in, ${lines.length} things said, ` +
        `longest still picture ${Math.round(longestGapMs)} ms`,
    );
    expect(Math.max(...heights), 'a slow device was given more to draw').toBe(heights[0]);
    expect(lines, 'the path in, and the one thing said along it').toHaveLength(2);
    expect(longestGapMs, 'the walk in stopped dead').toBeLessThan(2000);
  });

  /*
   * Two pictures a second, which is about what the slowest things that can run
   * this manage. A picture used to count for a quarter of a second of the walk
   * at most, so on those it took twice as long as it was meant to.
   */
  test('is the walk in at the speed everybody else gets', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const waiting: FrameRequestCallback[] = [];
      window.requestAnimationFrame = (callback) => waiting.push(callback);
      setInterval(() => {
        for (const callback of waiting.splice(0)) callback(performance.now());
      }, 500);
    });
    await openWorld(page, 'perf-slower', 'pine_hollow', 'low');
    const took = await page.evaluate(async () => {
      const { store } = window.__someMore!;
      document.querySelector('canvas')!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientX: 640, clientY: 400, button: 0 }),
      );
      const began = performance.now();
      while (store.state.ritual.stage === 'arriving' && performance.now() - began < 30_000) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return performance.now() - began;
    });
    // eslint-disable-next-line no-console
    console.log(`  two pictures a second — walked in, in ${(took / 1000).toFixed(1)} s`);
    // It is 4.2 seconds with reduced motion, and a picture or two to notice.
    expect(took).toBeGreaterThan(3500);
    expect(took).toBeLessThan(6500);
  });
});
