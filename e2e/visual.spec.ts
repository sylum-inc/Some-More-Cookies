import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

import { ENVIRONMENTS } from '@somemore/content';

import { changedByALine, openHeld } from './heldClock.js';
import { MOONLESS, act } from './helpers.js';
import { sampleFrame, type FrameMetrics } from './instrument.js';
import { driveRitual, type RoastOutcome, type StageId } from './stages.js';
import { HEALTH, SAME, checkFrameHealth } from '../tools/visual/rules.mjs';

/**
 * Visual regression: the ritual from one end to the other on one night, and
 * every campsite as it is at noon.
 *
 * Two independent checks run at every stage, because they fail on different
 * things:
 *
 *  1. **Pixel comparison against a committed baseline.** Catches "the picture
 *     changed" — a floor painted otherwise, a landmark that has moved, a
 *     material that stopped drawing. The clock is held while it is taken
 *     (`heldClock.ts`), so the same game gives the same picture to the dot,
 *     and it can be told from one that has hardly changed at all. How much is
 *     let through, and why any is, is in `tools/visual/rules.mjs`.
 *
 *  2. **Frame health, from the luminance distribution.** Catches "the picture
 *     is broken" without needing any baseline at all: an all-black stage, a
 *     whiteout, a flat frame, a stage that lost its colour. Three of the ten
 *     defects the previous session found by looking at the running product
 *     were exactly this shape, and all three were invisible to a green suite.
 *     This check would have caught all three.
 *
 * And at every one of them a line of writing comes up, which must change nothing
 * at all of the picture behind it. The baselines at noon had been taken half way
 * through the light getting over one.
 *
 * Baselines live in `e2e/__screenshots__/` and are updated deliberately with
 * `npm run visual:update`. Never update them to make a red build green without
 * looking at the diff — that is the one way this suite becomes worthless.
 */

const REPORT = resolve(process.cwd(), 'artifacts/visual/frame-metrics.json');

/** The middle of a short day, at every one of them. */
const NOON = '2026-12-21T16:52:30Z';

/**
 * `VISUAL_MEASURE=1` says how far each picture is from its baseline, and fails
 * nothing.
 *
 * On the machine the baselines were taken on the answer is no dots at all. So
 * what it is for is any other machine: `SAME` in `tools/visual/rules.mjs` has
 * to be wider than what comes out there, and not much wider.
 *
 * `npm run visual:measure` runs it.
 */
const MEASURING = process.env['VISUAL_MEASURE'] === '1';

/** By how much of the picture each one was out. Only when measuring. */
const noise: { picture: string; ratio: number }[] = [];

/**
 * Compares, or when measuring finds out how far off it is. `dots` is how many there are in it.
 *
 * One that is different does not stop the rest from being looked at: which of
 * them have changed says more about what has happened than any one of them.
 */
async function compare(
  picture: string,
  dots: number,
  look: (as: typeof expect | typeof expect.soft, limits: { maxDiffPixelRatio: number; threshold: number }) => Promise<void> | void,
): Promise<void> {
  if (!MEASURING) {
    await look(expect.soft, { maxDiffPixelRatio: SAME.ratio, threshold: SAME.threshold });
    return;
  }
  try {
    await look(expect, { maxDiffPixelRatio: 0, threshold: SAME.threshold });
    noise.push({ picture, ratio: 0 });
  } catch (error) {
    // "123 pixels (ratio 0.01 of all image pixels) are different." The ratio is rounded up to the next hundredth.
    const count = /([0-9]+) pixels \(ratio/.exec(String((error as Error).message));
    noise.push({ picture, ratio: count ? Number(count[1]) / dots : Number.NaN });
  }
}

test.afterAll(() => {
  if (!MEASURING) return;
  console.log(
    [
      '',
      `How far each picture is from its baseline. ${(SAME.ratio * 100).toFixed(1)}% is let through.`,
      ...noise.map(({ picture, ratio }) => `  ${picture.padEnd(24)} ${(ratio * 100).toFixed(3)}%`),
      '',
    ].join('\n'),
  );
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(
    resolve(dirname(REPORT), 'pixel-noise.json'),
    `${JSON.stringify({ measuredAt: new Date().toISOString(), limits: SAME, noise }, null, 2)}\n`,
    'utf8',
  );
});

test.describe('visual regression', () => {
  test('every ritual stage matches its baseline and is a well-formed picture', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    const metrics: FrameMetrics[] = [];
    const failures: string[] = [];
    /** What each stage actually told the player to do. See (3) below. */
    const guidanceByStage: Record<string, string> = {};
    let roast: RoastOutcome | null = null;
    let turns = 0;
    const warnings: string[] = [];

    // The moon is tonight's real moon, and a baseline cannot be of every night.
    const time = await openHeld(page, { camp: 'camp-visual', env: 'pine_hollow', quality: 'high', at: MOONLESS });

    await driveRitual(
      page,
      async (stage: StageId) => {
        const frame = await sampleFrame(page, stage);
        metrics.push(frame);

        // --- (2) frame health, first: it explains a pixel diff -------------
        for (const problem of checkFrameHealth(frame)) failures.push(problem);

        /*
         * --- (3) the words on the screen ---------------------------------
         *
         * Read as text, because the pixel comparison lets them through: another
         * sentence altogether is a fifth of one per cent of the picture. The
         * whole guidance line was replaced once and every baseline kept passing.
         *
         * Recorded rather than asserted against a fixed table: the wording is
         * meant to be edited, and a suite that goes red because somebody
         * improved a sentence teaches people to update baselines without
         * reading them. An empty line at a stage that should have one *is* a
         * failure — that is the guidance not rendering at all. There is the
         * name on the title, and nobody needs telling how to go on eating.
         */
        const guidance = (await page.getByTestId('guidance').textContent())?.trim() ?? '';
        guidanceByStage[stage] = guidance;
        if (guidance === '' && stage !== 'arrival' && stage !== 'bitten') {
          failures.push(`${stage}: the guidance line is empty`);
        }

        // --- (1) pixel comparison against the committed baseline -----------
        const { width, height } = page.viewportSize()!;
        await compare(stage, width * height, (as, limits) =>
          // Nothing moves by itself while it waits, so there is no use in its waiting for long.
          as(page).toHaveScreenshot(`${stage}.png`, { ...limits, animations: 'disabled', caret: 'hide', timeout: 5_000 }),
        );

        // --- (4) and what is behind the words leaves them be --------------
        const changed = stage === 'arrival' ? 0 : await changedByALine(page);
        if (changed > 0) failures.push(`${stage}: a line of writing changed ${(changed * 100).toFixed(1)}% of the picture behind it`);
      },
      // Twenty pictures, for what eases in to have done so.
      1000,
      (outcome, presses) => {
        roast = outcome;
        turns = presses;
      },
      time,
    );

    /*
     * Did the roasting stages actually roast?
     *
     * This is not a pixel question and it is not a performance question, but it
     * decides whether the `roasting`, `roasted` and every downstream baseline is
     * a picture of the thing it is named after — the finished sandwich's
     * appearance is derived from this roast. A driver whose input silently stops
     * reaching the simulation still produces sixteen plausible screenshots.
     *
     * Reported rather than failed, because the roasting *interaction* is the
     * acceptance suite's job (`ritual.spec.ts` asserts it directly and is the
     * right place for it to go red). What would be wrong is for this suite to
     * keep quietly blessing baselines of an unroasted marshmallow.
     */
    if (roast) {
      const r = roast as RoastOutcome;
      // A quarter-radian a press, for as many as it took to brown. Anything
      // much short of that means presses are being dropped somewhere between
      // the key and the simulation — which is what defect #25 was, and which
      // produced sixteen entirely plausible screenshots of a marshmallow
      // browned on one face.
      if (r.rotation < turns * 0.22 * 0.9) {
        warnings.push(
          `The marshmallow barely turned: roastInput.rotation is ${r.rotation} after ${turns} ArrowRight ` +
            `presses, which should give ${(turns * 0.22).toFixed(2)}. Presses are being dropped between the ` +
            'key and the simulation, so these roast stages are one-sided and every baseline downstream of ' +
            'them shows a marshmallow browned on one face only. The keyboard-only roasting path is the ' +
            'accessibility alternative to the drag (spec §12); ritual.spec.ts asserts it directly and is ' +
            'the test that should be red for it.',
        );
      }
      if (r.brown < 0.02) {
        warnings.push(
          `The marshmallow barely browned (mean ${r.brown}). These baselines are of a raw marshmallow, ` +
            'which makes the roasting, assembly and reveal stages far weaker evidence than they look.',
        );
      }
    }

    // --- amber gives way to blue ------------------------------------------
    // Not a pixel comparison: a colour-temperature relationship between two
    // stages, which survives any amount of dither noise and is the single most
    // load-bearing visual claim in the product (spec §5, PRODUCT_SPEC).
    const at = (stage: StageId) => metrics.find((m) => m.stage === stage)!;
    const processing = at('processing');
    const freezing = at('freezing');
    expect(
      processing.warmth,
      `the processing stage should read amber (warmth ${processing.warmth}, freezing ${freezing.warmth})`,
    ).toBeGreaterThan(freezing.warmth);

    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(
      REPORT,
      `${JSON.stringify(
        {
          tool: 'e2e/visual.spec.ts',
          what: 'Per-stage frame health measured from the actual pixels of the WebGL canvas.',
          capturedAt: new Date().toISOString(),
          thresholds: HEALTH,
          same: SAME,
          amberToBlue: { processingWarmth: processing.warmth, freezingWarmth: freezing.warmth },
          roast,
          warnings,
          stages: metrics,
          proves:
            'That every ritual stage renders a lit, non-uniform, coloured picture that matches a reviewed ' +
            'baseline. It does not prove the picture is good-looking, appetising, or correctly framed — those ' +
            'are human judgements, and the baseline is only ever as good as the person who approved it.',
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    console.log(
      [
        '',
        'Frame health by stage (luminance 0..1):',
        ...metrics.map(
          (m) =>
            `  ${m.stage.padEnd(14)} mean ${m.meanLuminance.toFixed(3)}  sd ${m.luminanceStdDev.toFixed(3)}  ` +
            `black ${(m.blackFraction * 100).toFixed(1)}%  white ${(m.whiteFraction * 100).toFixed(1)}%  ` +
            `warmth ${m.warmth >= 0 ? '+' : ''}${m.warmth.toFixed(3)}  colours ${(m.colourVariety * 100).toFixed(2)}%`,
        ),
        '',
        'What each stage told the player to do:',
        ...Object.entries(guidanceByStage).map(
          ([stage, line]) => `  ${stage.padEnd(14)} ${line === '' ? '(nothing)' : line}`,
        ),
        '',
        `  amber→blue: processing warmth ${processing.warmth.toFixed(3)} > freezing warmth ${freezing.warmth.toFixed(3)}`,
        roast
          ? `  roast reached: brown ${(roast as RoastOutcome).brown}, char ${(roast as RoastOutcome).char}, ` +
            `rotation ${(roast as RoastOutcome).rotation}, one-sidedness ${(roast as RoastOutcome).spread}`
          : '  roast: not measured',
        '',
        ...warnings.flatMap((warning) => ['  WARNING: ' + warning, '']),
      ].join('\n'),
    );

    expect(failures, `frame health problems:\n${failures.join('\n')}`).toEqual([]);
    expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  });

  /*
   * And the other eleven, by day, when there is most to see.
   *
   * On the setting everybody gets, from where the walk in leaves you: over the fire at
   * whatever stands behind it. The game's own dots and nothing on top of them, so a
   * change to a button is not a change to a campsite.
   */
  for (const { id, name } of ENVIRONMENTS) {
    test(`${name} at noon is as it was`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const time = await openHeld(page, { camp: 'camp-visual', env: id, quality: 'mid', at: MOONLESS, sky: NOON });
      await act(page, 'arrive');
      await time.pass(1000);
      await time.untilStill();
      const drawn = await page.evaluate(() => {
        const { gl, scene, camera } = window.__someMore!.three!;
        gl.render(scene, camera);
        return { url: gl.domElement.toDataURL(), dots: gl.domElement.width * gl.domElement.height };
      });
      await compare(`noon-${id}`, drawn.dots, (as, limits) =>
        as(Buffer.from(drawn.url.split(',')[1]!, 'base64')).toMatchSnapshot(`noon-${id}.png`, limits),
      );
      expect(await changedByALine(page), 'how much of the picture a line of writing changes').toBe(0);
      expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
    });
  }
});
