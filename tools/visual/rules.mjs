/**
 * Thresholds for the visual-regression suite, and the baseline-free frame
 * health rules.
 *
 * Kept out of the spec so they can be reviewed as policy — "how different is
 * too different" is a judgement call, and it should be written down somewhere a
 * reviewer will actually look, with the reasoning attached.
 */

/**
 * How far a picture may be from its baseline and still be the same picture.
 *
 * The clock is held while the pictures are taken (`e2e/heldClock.ts`), so here
 * the same game gives the same pictures to the dot, however busy the machine is.
 * What is let through is only for a machine that is not this one.
 *
 * `threshold` is Playwright's, a distance between two colours from 0 to 1. The
 * game has thirty-two steps each of red, green and blue, and one step of blue,
 * which is the least of them to look at, is 0.0103. So any dot that is a step
 * away from what it was counts, and the rounding of what is laid over the game
 * does not.
 *
 * `ratio` is how many of them there may be. The same build in the browser that
 * GitHub uses, eight versions older than the one here, came out at 0.02 to
 * 0.23 % (and no dot by more than two steps). Trodden ground that is six
 * hundredths darker, which nobody would see without the two side by side, comes
 * out at 4 to 9 % of an evening and 20 to 27 % of a noon. One in a hundred is
 * well clear of both.
 *
 * It used to be 0.25 and 6 to 12 %, because the game went by the clock on the
 * wall while it was being photographed. A new floor went through that.
 *
 * Raising either of these is a decision and not a fix.
 */
export const SAME = Object.freeze({ threshold: 0.01, ratio: 0.01 });

export const HEALTH = Object.freeze({
  /**
   * A floor, not the main black-frame detector.
   *
   * Measured: the darkest real stage is the arrival at 0.016 and the brightest
   * the reveal at 0.391. Note that the clear colour alone (0x070a0f) measures
   * 0.038, *above* several legitimate night stages — which is precisely why
   * mean luminance cannot be the black-frame test here. `minLuminanceStdDev`
   * and `minColourVariety` are; this is only a floor against a frame that is
   * darker than anything the world contains.
   */
  minMeanLuminance: 0.006,

  /** Almost every pixel at the floor means nothing is lit. */
  maxBlackFraction: 0.97,

  /**
   * A blown-out frame. The reveal whiteout (fixed in commit "Fix the reveal
   * whiteout") is the case this exists for.
   */
  maxWhiteFraction: 0.25,

  /**
   * Structure — the real black-frame and whiteout detector.
   *
   * A frame consisting of nothing but the clear colour has a standard
   * deviation of essentially zero, whatever its brightness. That is what the
   * "entire assembly stage rendered black" defect (IMPLEMENTATION_PLAN #6) and
   * the sealed-in-geometry reveal (#10) both looked like. Measured across the
   * sixteen stages: 0.033 (arrival, the flattest) to 0.305 (freezing).
   */
  minLuminanceStdDev: 0.015,

  /**
   * Distinct quantised colours as a fraction of sampled pixels. A single
   * untextured material covering the frame collapses this. Measured range:
   * 0.0015 (machine-armed) to 0.0155 (assembling).
   */
  minColourVariety: 0.0006,
});

/**
 * Baseline-free checks on one frame's measurements.
 *
 * Returns a list of human-readable problems; an empty list is a healthy frame.
 * Deliberately separate from the pixel comparison: this half keeps working
 * when the baselines are stale, which is exactly when a reviewer is most
 * likely to wave a diff through.
 */
export function checkFrameHealth(frame) {
  const problems = [];
  const at = `"${frame.stage}"`;

  if (frame.meanLuminance < HEALTH.minMeanLuminance) {
    problems.push(
      `${at} is effectively black: mean luminance ${frame.meanLuminance} < ${HEALTH.minMeanLuminance}. ` +
        'A ritual stage that renders no light is the defect this check exists for.',
    );
  }
  if (frame.blackFraction > HEALTH.maxBlackFraction) {
    problems.push(`${at} is ${(frame.blackFraction * 100).toFixed(1)}% pure black (limit ${HEALTH.maxBlackFraction * 100}%).`);
  }
  if (frame.whiteFraction > HEALTH.maxWhiteFraction) {
    problems.push(
      `${at} is ${(frame.whiteFraction * 100).toFixed(1)}% blown to white (limit ${HEALTH.maxWhiteFraction * 100}%) — a whiteout.`,
    );
  }
  if (frame.luminanceStdDev < HEALTH.minLuminanceStdDev) {
    problems.push(
      `${at} is a flat fill: luminance standard deviation ${frame.luminanceStdDev} < ${HEALTH.minLuminanceStdDev}. ` +
        'Nothing appears to be drawn over the clear colour.',
    );
  }
  if (frame.colourVariety < HEALTH.minColourVariety) {
    problems.push(
      `${at} has almost no distinct colours (${frame.colourVariety} of sampled pixels). ` +
        'Textures or materials are probably missing.',
    );
  }
  return problems;
}
