import { expect, test } from '@playwright/test';
import { openHeld } from './heldClock.js';
import { MOONLESS, act, capture } from './helpers.js';

/**
 * The sun coming up, on screen.
 *
 * The unit tests hold the colour ramp. This is the half only a browser
 * answers: whether the scene the ramp drives actually looks like the hour it
 * claims to be, and whether the campsite survives being lit by something other
 * than its own fire. Every frame is captured for a person to look at, because
 * "does daylight ruin the look" is not a question a number settles.
 */
test.describe('the sun comes up', () => {
  /*
   * The hour is worked out every twenty seconds, and what it does to the light was
   * only handed on when something else had the page drawn again. Where nothing is
   * said for a while that is the save every half a minute, so the morning stood
   * still and then caught up, and a picture taken at noon could be of the night.
   *
   * With the clock held, and within the middle of one day. A place has a line for
   * every part of it, and the line had the page drawn again and the light with it.
   */
  test('and does not wait for anybody to do something', async ({ page }) => {
    const time = await openHeld(page, { camp: 'daylight', env: 'ashfall_barrens', quality: 'mid', at: MOONLESS });
    await act(page, 'arrive');
    const hourIs = (iso: string): Promise<void> =>
      page.evaluate((epochMs) => {
        Object.assign(window.__someMore!.store.state.ritual.stargazing, { epochMs, elapsed: 0, secondsUntilSkyRefresh: 0 });
      }, Date.parse(iso));
    /** How high the sun is, and how high it is drawn, degrees. */
    const sun = (): Promise<{ is: number; drawn: number }> =>
      page.evaluate(() => {
        const { store, three } = window.__someMore!;
        const DEGREES = 180 / Math.PI;
        let up = Number.NaN;
        (three!.scene as unknown as { traverse: (visit: (thing: unknown) => void) => void }).traverse((thing) => {
          const way = (thing as { material?: { uniforms?: { uSunWay?: { value: { y: number } } } } }).material?.uniforms?.uSunWay;
          if (way) up = way.value.y;
        });
        return { is: store.state.ritual.stargazing.sky.sun.altitude * DEGREES, drawn: Math.asin(up) * DEGREES };
      });
    await hourIs('2026-12-21T16:52:30Z');
    await time.pass(8000);
    const noon = await sun();
    expect(noon.drawn).toBeCloseTo(noon.is, 1);
    await hourIs('2026-12-21T17:40:00Z');
    await time.pass(1000);
    const later = await sun();
    expect(noon.is - later.is, 'it has gone down a little').toBeGreaterThan(0.5);
    expect(later.drawn, 'it was drawn where it had been fifty minutes before').toBeCloseTo(later.is, 1);
  });

  test('walks a whole cycle and stays legible at every hour', async ({ page }) => {
    await page.goto('/?camp=daylight&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await page.waitForTimeout(600);

    const readings: { minute: number; alt: number; mean: number; sky: string }[] = [];
    // Six hours of sky per fifty-six minutes of session, so four hours of
    // stepping covers a full turn and then some.
    for (let minute = 0; minute <= 240; minute += 20) {
      await page.waitForTimeout(500);
      const shot = await page.evaluate(() => {
        const three = window.__someMore!.three!;
        const sky = window.__someMore!.store.state.ritual.stargazing.sky;
        three.gl.render(three.scene, three.camera);
        const canvas = three.gl.domElement;
        const scratch = document.createElement('canvas');
        scratch.width = 160;
        scratch.height = 90;
        const ctx = scratch.getContext('2d')!;
        ctx.drawImage(canvas, 0, 0, scratch.width, scratch.height);
        const data = ctx.getImageData(0, 0, scratch.width, scratch.height).data;
        let total = 0;
        for (let i = 0; i < data.length; i += 4) {
          total += (data[i]! * 0.2126 + data[i + 1]! * 0.7152 + data[i + 2]! * 0.0722) / 255;
        }
        const background = three.scene.background as { getHexString?: () => string } | null;
        return {
          alt: (sky.sun.altitude * 180) / Math.PI,
          mean: total / (data.length / 4),
          sky: background?.getHexString?.() ?? '??????',
        };
      });
      readings.push({ minute, ...shot });
      await capture(page, `daylight-${String(minute).padStart(3, '0')}`);
      await act(page, 'advanceSeconds', 20 * 60);
    }

    // eslint-disable-next-line no-console
    for (const r of readings) {
      // eslint-disable-next-line no-console
      console.log(
        `  min ${String(r.minute).padStart(3)} | sun ${r.alt.toFixed(1).padStart(6)}° |` +
          ` frame ${r.mean.toFixed(3)} | sky #${r.sky}`,
      );
    }

    const night = readings.filter((r) => r.alt < -12);
    const day = readings.filter((r) => r.alt > 15);
    expect(night.length, 'the probe never saw a night').toBeGreaterThan(0);
    expect(day.length, 'the sun never came up').toBeGreaterThan(0);

    // The claim: a player who waits sees a different world, not a tweaked one.
    const darkest = Math.min(...night.map((r) => r.mean));
    const brightest = Math.max(...day.map((r) => r.mean));
    expect(brightest, 'daylight was not brighter than night').toBeGreaterThan(darkest * 3);

    // And it is still a picture, not a white or black rectangle. The floor is
    // the same one `night.spec.ts` holds: a dark wood, never a void.
    for (const r of readings) {
      expect(r.mean, `the frame went black at minute ${r.minute}`).toBeGreaterThan(0.01);
      expect(r.mean, `the frame blew out at minute ${r.minute}`).toBeLessThan(0.92);
    }
  });
});
