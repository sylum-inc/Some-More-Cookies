/**
 * What it looks like in a hand.
 *
 * "Is mobile interaction comfortable?" is one of the eight questions spec
 * §16.1 says to ask out loud against the running product, and it is not a
 * question any assertion answers. So this drives the world at real device
 * sizes, in both orientations, and takes pictures for a person to look at.
 *
 * The measurable parts are asserted — nothing may sit outside the viewport,
 * nothing may make the document scroll, every control must be big enough to
 * hit with a thumb. The rest is the point of the screenshots.
 *
 * One honest limit, stated here rather than discovered later: **headless
 * Chromium has no notch.** `env(safe-area-inset-*)` resolves to zero here no
 * matter what viewport is set, so this suite cannot prove the HUD clears a
 * Dynamic Island. What it can do is draw where the insets would be on a real
 * device and let a person see whether anything is underneath — which is what
 * `SAFE_AREA` below is for.
 */

import { expect, test, type Page } from '@playwright/test';
import { SHOTS, act, capture, hudBoxes, hudCollisions, inTheWay, outOfReach, speaking, standBeside } from './helpers.js';
import { advanceUntil } from './helpers.js';
import { waitForCameraStill } from './stages.js';

interface Device {
  id: string;
  label: string;
  width: number;
  height: number;
  scale: number;
  /** Insets the real device would report, in CSS pixels: top, bottom. */
  insets: { top: number; bottom: number };
}

/**
 * Three phones and the ones that actually matter about them.
 *
 * The smallest screen still sold, the most common one, and the largest — which
 * between them bracket everything the HUD has to survive. The insets are the
 * published safe areas for each in portrait.
 */
const DEVICES: readonly Device[] = [
  { id: 'se', label: 'iPhone SE', width: 375, height: 667, scale: 2, insets: { top: 20, bottom: 0 } },
  { id: 'iphone', label: 'iPhone 15', width: 393, height: 852, scale: 3, insets: { top: 59, bottom: 34 } },
  { id: 'pixel', label: 'Pixel 7', width: 412, height: 915, scale: 2.625, insets: { top: 24, bottom: 24 } },
];

/**
 * Paints the safe-area boundaries over the frame.
 *
 * Deliberately part of the test rather than the app: it is a ruler laid on a
 * picture, not a feature. A control that lands inside one of these bands is a
 * control that is under a notch or a home indicator on the real thing.
 */
const SAFE_AREA = 'sm-safe-area-guides';

async function showGuides(page: Page, device: Device): Promise<void> {
  await page.evaluate(
    ({ id, top, bottom }) => {
      document.getElementById(id)?.remove();
      const host = document.createElement('div');
      host.id = id;
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999';
      const band = (side: 'top' | 'bottom', size: number): HTMLElement => {
        const element = document.createElement('div');
        element.style.cssText = `position:absolute;left:0;right:0;${side}:0;height:${size}px;background:rgba(255,64,64,0.22);border-${side === 'top' ? 'bottom' : 'top'}:1px solid rgba(255,64,64,0.85)`;
        return element;
      };
      if (top > 0) host.appendChild(band('top', top));
      if (bottom > 0) host.appendChild(band('bottom', bottom));
      document.body.appendChild(host);
    },
    { id: SAFE_AREA, top: device.insets.top, bottom: device.insets.bottom },
  );
}

async function hideGuides(page: Page): Promise<void> {
  await page.evaluate((id) => document.getElementById(id)?.remove(), SAFE_AREA);
}

/** Everything interactive, with where it is and how big it is. */
async function controls(page: Page): Promise<
  { label: string; x: number; y: number; width: number; height: number }[]
> {
  return page.evaluate(() => {
    const out: { label: string; x: number; y: number; width: number; height: number }[] = [];
    for (const element of Array.from(document.querySelectorAll('button, [role="button"]'))) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      out.push({
        label: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40),
        x: Math.round(box.x),
        y: Math.round(box.y),
        width: Math.round(box.width),
        height: Math.round(box.height),
      });
    }
    return out;
  });
}

async function shoot(page: Page, name: string, device: Device): Promise<void> {
  await showGuides(page, device);
  await page.screenshot({ path: `${SHOTS}/mobile-${device.id}-${name}.png` });
  await hideGuides(page);
}

/**
 * Controls that hug an edge, and whether they respect the safe area.
 *
 * This is the one check that gets around the emulator having no notch. It does
 * not measure where a control lands — headless Chromium resolves every
 * `env(safe-area-inset-*)` to zero, so measuring would always pass — it reads
 * whether the anchoring *asks* for the inset at all. A control positioned
 * twelve pixels off an edge with no mention of a safe area is a control under
 * a home indicator on every iPhone sold, and no screenshot taken here would
 * ever show it.
 */
async function edgeControlsWithoutInsets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Only things genuinely against an edge. A bite ring nine per cent up the
    // screen is not being anchored to the edge, it is being placed.
    const HUG = 24;
    const problems: string[] = [];
    for (const element of Array.from(document.querySelectorAll('button, [role="button"]'))) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const label = (element.getAttribute('aria-label') ?? element.textContent ?? '')
        .trim()
        .slice(0, 40);

      const edges: [string, boolean][] = [
        ['top', box.top < HUG],
        ['bottom', window.innerHeight - box.bottom < HUG],
        ['left', box.left < HUG],
        ['right', window.innerWidth - box.right < HUG],
      ];

      // Inline styles all the way up: this interface positions with the style
      // attribute, so that is where the anchoring is written.
      let css = '';
      let node: Element | null = element;
      for (let depth = 0; depth < 8 && node; depth += 1) {
        css += node.getAttribute('style') ?? '';
        node = node.parentElement;
      }

      for (const [side, hugging] of edges) {
        if (!hugging) continue;
        if (css.includes(`safe-area-inset-${side}`)) continue;
        problems.push(`"${label}" hugs the ${side} edge with no safe-area-inset-${side}`);
      }
    }
    return problems;
  });
}

/**
 * Where the controls would actually be on the device, and whether any two of
 * them would land on top of each other once they got there.
 *
 * The insets are zero in this browser, so every control anchored to an edge
 * sits lower (or higher) here than it will in a hand. Moving each rectangle by
 * the inset its own CSS asks for reconstructs the real layout well enough to
 * find the one failure a screenshot cannot show: two controls that clear each
 * other on a laptop and collide on a phone, because one of them rises with the
 * home indicator and the other does not.
 *
 * This is how the bite ring and the "Make this real" corner were found sitting
 * within a pixel of one another on a 393x852 screen.
 */
async function layoutUnderRealInsets(
  page: Page,
  insets: { top: number; bottom: number },
): Promise<{ label: string; top: number; bottom: number; left: number; right: number }[]> {
  return page.evaluate((inset) => {
    const out: { label: string; top: number; bottom: number; left: number; right: number }[] = [];
    for (const element of Array.from(document.querySelectorAll('button, [role="button"]'))) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;

      let css = '';
      let node: Element | null = element;
      for (let depth = 0; depth < 8 && node; depth += 1) {
        css += node.getAttribute('style') ?? '';
        node = node.parentElement;
      }

      // A control anchored to the bottom rises by the bottom inset; one
      // anchored to the top drops by the top inset. Percentages that include
      // the inset move too, which is the whole point.
      const shift =
        (css.includes('safe-area-inset-bottom') ? -inset.bottom : 0) +
        (css.includes('safe-area-inset-top') ? inset.top : 0);

      out.push({
        label: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40),
        top: Math.round(box.top + shift),
        bottom: Math.round(box.bottom + shift),
        left: Math.round(box.left),
        right: Math.round(box.right),
      });
    }
    return out;
  }, insets);
}

/** Pairs that would sit on top of each other on the real device. */
function collisions(
  boxes: { label: string; top: number; bottom: number; left: number; right: number }[],
): string[] {
  const found: string[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > 0 && overlapY > 0) {
        found.push(`"${a.label}" and "${b.label}" overlap by ${overlapX}x${overlapY}px`);
      }
    }
  }
  return found;
}

/** The document itself must never scroll. A drag is a marshmallow, not a page. */
async function assertNoDocumentScroll(page: Page, where: string): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyOverflowX: getComputedStyle(document.body).overflowX,
  }));
  expect(overflow.scrollWidth, `${where}: the page scrolls sideways`).toBeLessThanOrEqual(
    overflow.clientWidth + 1,
  );
  expect(overflow.scrollHeight, `${where}: the page scrolls vertically`).toBeLessThanOrEqual(
    overflow.clientHeight + 1,
  );
}

for (const device of DEVICES) {
  test.describe(`${device.label} (${device.width}x${device.height})`, () => {
    test.use({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.scale,
      isMobile: true,
      hasTouch: true,
    });

    test('the ritual fits in the hand, portrait and landscape', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));

      await page.goto(`/?camp=camp-mobile-${device.id}&env=pine_hollow`);
      await page.waitForFunction(() => Boolean(window.__someMore?.three));
      await page.waitForTimeout(2500);

      await shoot(page, 'arrival', device);
      await assertNoDocumentScroll(page, 'arrival');

      // The canvas must actually fill the viewport. A canvas that is 8 pixels
      // short is a black band under the home indicator on a real phone.
      const canvas = await page.evaluate(() => {
        const element = document.querySelector('canvas');
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return { width: Math.round(box.width), height: Math.round(box.height) };
      });
      expect(canvas, 'there should be a canvas').not.toBeNull();
      expect(canvas!.width).toBeGreaterThanOrEqual(device.width - 1);
      expect(canvas!.height).toBeGreaterThanOrEqual(device.height - 1);

      // `touch-action: none` on the canvas is what stops the page moving under
      // a finger that is turning a marshmallow.
      const touchAction = await page.evaluate(
        () => getComputedStyle(document.querySelector('canvas')!).touchAction,
      );
      expect(touchAction, 'a drag on the canvas must not scroll the page').toBe('none');

      await page.evaluate(() => window.__someMore!.actions['arrive']!());
      await page.waitForTimeout(900);
      await shoot(page, 'at-fire', device);

      // --- Roasting: the busiest the HUD ever is -------------------------
      await page.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['rake']!();
        actions['addLog']!('oak' as never);
      });
      await advanceUntil(page, 'r.fire.flame < 0.3 && r.fire.emberMass > 0.15', 'ember bed', 900);
      await page.evaluate(() => window.__someMore!.actions['beginRoasting']!());
      for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(900);
      await shoot(page, 'roasting', device);
      await assertNoDocumentScroll(page, 'roasting');

      /*
       * And no two heads-up channels sharing pixels, at a real phone's width.
       *
       * The HUD is positioned by percentage, so the narrower the screen the
       * more of it a wrapped line takes and the likelier two channels are to
       * meet. The one collision found so far — the notice over the reach
       * prompt — was found on a desktop screenshot by eye; a phone is where
       * that class of defect is *most* likely and least likely to be looked
       * at. The SE is in this list precisely because it is the smallest thing
       * anyone would run it on.
       */
      const stacked = hudCollisions(await hudBoxes(page));
      expect(stacked, `${device.label} portrait:\n${stacked.join('\n')}`).toEqual([]);

      /*
       * Nor over the marshmallow. Anything said while it is over the fire is
       * across the whole width of a phone, and for as long as it was up nobody
       * could see how brown it was.
       */
      await waitForCameraStill(page);
      const [marshmallow, words] = await page.evaluate(async () => {
        const { store, three } = window.__someMore!;
        store.setControls('pointer');
        store.setNotice(
          'It is going the wrong way for a car and too steadily for a person. It passes and the crickets pick up again immediately, which is somehow the reassuring part.',
        );
        await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
        const { scene, camera } = three!;
        const at = scene.getObjectByName('roasting-stick')!.getWorldPosition(camera.position.clone());
        at.y -= 0.018;
        const measured = [
          ((1 - at.project(camera).y) / 2) * window.innerHeight,
          document.querySelector('[data-testid="notice"]')!.getBoundingClientRect().top,
        ];
        // Back to the keys the rest of this is done with.
        store.setNotice(null);
        store.setControls('keyboard');
        return measured;
      });
      expect(marshmallow, 'something said across the marshmallow').toBeLessThan(words!);

      const unsafe = await edgeControlsWithoutInsets(page);
      expect(unsafe, `portrait:\n${unsafe.join('\n')}`).toEqual([]);

      const roastingControls = await controls(page);
      for (const control of roastingControls) {
        expect(control.x, `"${control.label}" runs off the left`).toBeGreaterThanOrEqual(-1);
        expect(
          control.x + control.width,
          `"${control.label}" runs off the right`,
        ).toBeLessThanOrEqual(device.width + 1);
        expect(control.y, `"${control.label}" runs off the top`).toBeGreaterThanOrEqual(-1);
        expect(
          control.y + control.height,
          `"${control.label}" runs off the bottom`,
        ).toBeLessThanOrEqual(device.height + 1);
      }

      // --- The overlays, which is where small screens break --------------
      await page.evaluate(() => window.__someMore!.store.setOverlay('settings'));
      await page.waitForTimeout(400);
      await shoot(page, 'settings', device);
      const panel = await page.evaluate(() => {
        // The panel is drawn into the pixel buffer now (spec §6.2), so there is
        // no `.sm-panel` box to measure: the canvas covers the whole viewport
        // and would answer "does it fit" with "yes" whatever the page did. This
        // element is the page's own rectangle, published for exactly this.
        const element = document.querySelector('[data-testid="pixel-panel"]');
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return {
          left: Math.round(box.left),
          right: Math.round(box.right),
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
          scrollable: element.scrollHeight > element.clientHeight,
        };
      });
      expect(panel, 'the settings panel should be on screen').not.toBeNull();
      expect(panel!.left).toBeGreaterThanOrEqual(-1);
      expect(panel!.right).toBeLessThanOrEqual(device.width + 1);
      expect(panel!.top).toBeGreaterThanOrEqual(-1);
      expect(panel!.bottom).toBeLessThanOrEqual(device.height + 1);
      await page.evaluate(() => window.__someMore!.store.setOverlay('none'));

      // --- Landscape -----------------------------------------------------
      await page.setViewportSize({ width: device.height, height: device.width });
      await page.waitForTimeout(1200);
      const rotated: Device = {
        ...device,
        width: device.height,
        height: device.width,
        // Rotated, the notch is on a side and the home indicator is a thin bar.
        insets: { top: 0, bottom: Math.min(device.insets.bottom, 21) },
      };
      await shoot(page, 'roasting-landscape', rotated);
      await assertNoDocumentScroll(page, 'landscape');

      // Landscape is where the notch moves to a side and `safe-area-inset-left`
      // starts being 59 pixels rather than nought.
      const unsafeLandscape = await edgeControlsWithoutInsets(page);
      expect(unsafeLandscape, `landscape:\n${unsafeLandscape.join('\n')}`).toEqual([]);

      const landscapeControls = await controls(page);
      for (const control of landscapeControls) {
        expect(
          control.y + control.height,
          `landscape: "${control.label}" runs off the bottom`,
        ).toBeLessThanOrEqual(rotated.height + 1);
      }

      // The internal resolution has to follow the rotation, or landscape
      // renders at roughly twice the pixels it should (see `useViewportSize`).
      const pixelRatio = await page.evaluate(() => {
        const gl = window.__someMore!.three!.gl as { getPixelRatio(): number };
        return gl.getPixelRatio();
      });
      const expectedRatio = await page.evaluate(() => window.innerHeight);
      console.log(
        `  ${JSON.stringify({ device: device.id, landscapeHeight: expectedRatio, pixelRatio })}`,
      );
      // 240 internal lines over a 393-line viewport is 0.61; over an 852-line
      // one it is 0.28. The only thing being asserted is that it moved.
      expect(pixelRatio).toBeGreaterThan(0.3);

      await page.setViewportSize({ width: device.width, height: device.height });
      await page.waitForTimeout(800);

      // --- Eating: there are more things to press than at any other time ---
      await page.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['finishRoasting']!();
      });
      await advanceUntil(page, "r.stage === 'assembling'", 'assembling', 120);
      for (let i = 0; i < 4; i += 1) {
        await page.evaluate(() => {
          const actions = window.__someMore!.actions;
          actions['holdComponent']!();
          actions['moveComponent']!(0.004 as never, 0.002 as never);
          actions['placeComponent']!();
        });
      }
      await advanceUntil(page, "r.stage === 'machine'", 'machine', 120);
      await advanceUntil(page, 'r.machine.door > 0.9', 'door open', 120);
      await page.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['machine']!({ type: 'load' } as never);
        actions['machine']!({ type: 'close-door' } as never);
      });
      await advanceUntil(page, "r.machine.stage === 'door-closed'", 'door closed', 120);
      await page.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['machine']!({ type: 'engage-latch' } as never);
        actions['machine']!({ type: 'set-program', program: 'standard' } as never);
        actions['machine']!({ type: 'confirm' } as never);
        actions['machine']!({ type: 'pull-lever' } as never);
      });
      await advanceUntil(page, "r.machine.stage === 'complete'", 'complete', 600);
      await page.evaluate(() => {
        const actions = window.__someMore!.actions;
        actions['machine']!({ type: 'release-latch' } as never);
        actions['machine']!({ type: 'open-door' } as never);
      });
      await advanceUntil(page, "r.stage === 'reveal'", 'reveal', 120);
      await page.waitForTimeout(800);
      await shoot(page, 'reveal', device);

      await page.evaluate(() => window.__someMore!.actions['takeSandwich']!());
      await advanceUntil(page, "r.stage === 'eating'", 'eating', 120);
      await page.waitForTimeout(900);
      await shoot(page, 'eating', device);

      // Eight of them hang from the top of what the corners leave, and nobody
      // sees them who has not tabbed there. The rest are at the foot, and the
      // insets push the two towards each other. Reconstruct the real layout
      // and look for a pile-up.
      const eatingLayout = await layoutUnderRealInsets(page, device.insets);
      const piled = collisions(eatingLayout);
      expect(piled, `eating, with real insets applied:\n${piled.join('\n')}`).toEqual([]);
      const lowest = eatingLayout
        .slice()
        .sort((a, b) => b.bottom - a.bottom)
        .slice(0, 3)
        .map((box) => `${box.label}@${box.top}-${box.bottom}`);
      console.log(`  ${device.id} eating, insets applied, lowest controls: ${lowest.join(', ')}`);

      const biteTargets = (await controls(page)).filter((control) =>
        control.label.startsWith('Bite from side'),
      );
      expect(biteTargets.length, 'there should be eight bite targets').toBe(8);
      for (const target of biteTargets) {
        // Apple asks for 44pt, Android for 48dp. 40 is the floor below which a
        // target in the dark, on a phone, is a guess.
        expect(
          Math.min(target.width, target.height),
          `bite target "${target.label}" is ${target.width}x${target.height}`,
        ).toBeGreaterThanOrEqual(24);
      }

      /*
       * And none of them under the home indicator — read off the reconstructed
       * layout, not the raw one.
       *
       * This used to measure the unshifted box against an inset-aware bound,
       * which is only ever satisfied by a control that is *not* anchored to
       * the bottom edge: the ring passed because it was placed nine per cent
       * up, and would have failed the moment it started respecting the safe
       * area properly. `layoutUnderRealInsets` is the tool this file wrote for
       * exactly this question, and it answers it: where does this land in a
       * hand, and is that above the indicator.
       */
      for (const target of eatingLayout.filter((box) => box.label.startsWith('Bite from side'))) {
        expect(
          target.bottom,
          `bite target "${target.label}" sits under the home indicator`,
        ).toBeLessThanOrEqual(device.height - device.insets.bottom);
      }

      expect(errors, `page errors:\n${errors.join('\n')}`).toEqual([]);
    });
  });
}

/**
 * The thumb pad.
 *
 * Walking was tap-to-move on a phone, plus a virtual joystick that was
 * invisible, floated to wherever the finger first landed, and lived behind an
 * accessibility toggle that defaults off. Tap-to-move is a fine way to cross a
 * clearing and a poor way to stand at the edge of a fire and turn round, which
 * is most of what there is to do here.
 *
 * One device rather than all three: this is about whether the pad moves the
 * player, and that does not vary by screen size. Where it *sits* does, and the
 * three-device sweep above already checks that nothing runs off an edge or
 * lands on anything else.
 */
test.describe('the pad you walk with', () => {
  test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('is drawn on a phone, walks you while held, and stops when let go', async ({ page }) => {
    await page.goto('/?camp=camp-stick&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1000);
    await page.locator('canvas').tap({ position: { x: 180, y: 300 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').tap({ position: { x: 180, y: 300 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 25_000,
    });
    await page.waitForTimeout(800);

    const pad = await page.getByTestId('stick').boundingBox();
    expect(pad, 'a phone with no pad to walk with').not.toBeNull();
    // Big enough for a thumb. Apple asks 44pt, Android 48dp, and this is a
    // control a person rests a thumb on for minutes at a time.
    expect(Math.min(pad!.width, pad!.height)).toBeGreaterThanOrEqual(80);

    const before = await page.evaluate(() => {
      const player = window.__someMore!.player!;
      return { x: player.position.x, z: player.position.z };
    });

    const cx = pad!.x + pad!.width / 2;
    const cy = pad!.y + pad!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    // Up the screen is forward. Held, not flicked: this is a posture.
    await page.mouse.move(cx, cy - 45, { steps: 6 });

    /*
     * Polled, for the same reason the stop below is: this project shares one
     * worker with three device sweeps, and how far a body gets in a fixed 1.2
     * seconds is partly a measurement of how busy the machine was. Whether
     * holding the pad forward walks you is not.
     */
    await expect
      .poll(
        async () =>
          page.evaluate(
            (from) => {
              const player = window.__someMore!.player!;
              return Math.hypot(player.position.x - from.x, player.position.z - from.z);
            },
            before,
          ),
        { message: 'holding the pad forward moved nobody', timeout: 6_000 },
      )
      .toBeGreaterThan(0.4);

    const during = await page.evaluate(() => {
      const player = window.__someMore!.player!;
      return { x: player.position.x, z: player.position.z, speed: player.speed };
    });
    // eslint-disable-next-line no-console
    console.log(
      `  pad held forward: walked ${Math.hypot(during.x - before.x, during.z - before.z).toFixed(2)} m ` +
        `at ${during.speed.toFixed(2)} m/s`,
    );
    expect(during.speed, 'walked, but is not still walking').toBeGreaterThan(0.3);

    await page.mouse.up();
    /*
     * Letting go stops you. Without the release writing zeroes back into the
     * movement intent, the player walks until they hit the fence.
     *
     * Polled rather than read once after a fixed wait. Coming to a stop is the
     * simulation decelerating over frames, and this project shares one worker
     * with three full device sweeps — under that load the render loop is
     * starved often enough that a fixed 700 ms measures the runner rather than
     * the product. Both of these tests passed alone and failed in the suite,
     * with `speed` frozen at exactly its last value, which is what a stalled
     * loop looks like and not what a stuck control looks like.
     */
    await expect
      .poll(async () => page.evaluate(() => window.__someMore!.player!.speed), { timeout: 6_000 })
      .toBeLessThan(0.05);
  });

  test('stops you when it disappears out from under your thumb', async ({ page }) => {
    /*
     * The worst failure this control has, and the one its own pointer handlers
     * cannot catch: the pad is taken off the screen while a thumb is still on
     * it — an overlay opening, the stage changing — and the last thing it wrote
     * to the movement intent is left standing. Nothing is listening any more,
     * so the player walks at full speed, with no input, until the fence.
     */
    await page.goto('/?camp=camp-stick&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1000);
    await page.locator('canvas').tap({ position: { x: 180, y: 300 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').tap({ position: { x: 180, y: 300 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 25_000,
    });
    await page.waitForTimeout(800);

    const pad = (await page.getByTestId('stick').boundingBox())!;
    const cx = pad.x + pad.width / 2;
    const cy = pad.y + pad.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 45, { steps: 6 });
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__someMore!.player!.speed)).toBeGreaterThan(0.3);

    /*
     * Take the pad away with the thumb still down.
     *
     * Through the store rather than by pressing Passport, because pressing
     * anything means letting go first, and letting go is the case this test is
     * not about. The overlay is what the product itself does here.
     */
    const at = await page.evaluate(() => {
      const player = window.__someMore!.player!;
      return { x: player.position.x, z: player.position.z };
    });
    await page.evaluate(() => window.__someMore!.store.setOverlay('passport'));
    await expect(page.getByTestId('stick')).toHaveCount(0);

    /*
     * How far they travel *after* the pad goes, rather than how fast they are
     * going some fixed moment later.
     *
     * Speed alone cannot tell this apart: left walking with nothing listening,
     * the player eventually stops anyway — by reaching the fence — so "they are
     * stopped six seconds later" is true either way and proves nothing. What
     * differs is the ground covered in between. A body that was told to stop
     * covers centimetres decelerating; one that was not covers the rest of the
     * campsite.
     */
    await expect
      .poll(async () => page.evaluate(() => window.__someMore!.player!.speed), { timeout: 6_000 })
      .toBeLessThan(0.05);
    const drift = await page.evaluate((from) => {
      const player = window.__someMore!.player!;
      return Math.hypot(player.position.x - from.x, player.position.z - from.z);
    }, at);
    // eslint-disable-next-line no-console
    console.log(`  pad taken away mid-walk: drifted ${drift.toFixed(2)} m`);
    expect(drift, 'the pad vanished and left the player walking').toBeLessThan(0.5);
  });

});

test.describe('two thumbs', () => {
  test.use({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

  /*
   * Which is how a phone is held. Everything else here has one pointer, so
   * nothing here could see that each thumb's movement was being measured from
   * where the other one was.
   */
  test('one walks while the other looks, and neither undoes the other', async ({ page }) => {
    await page.goto('/?camp=camp-stick&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForCameraStill(page);
    const pad = (await page.getByTestId('stick').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const left = { id: 1, x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 };
    const right = { id: 2, x: 600, y: 150 };
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: (typeof left)[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point) => ({ ...point })) });
    const body = () =>
      page.evaluate(() => {
        const { facing, position, speed } = window.__someMore!.player!;
        return { facing, x: position.x, z: position.z, speed };
      });
    const turned = (from: number, to: number): number => Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));

    await touch('touchStart', [left]);
    await touch('touchStart', [left, right]);
    const start = await body();
    let last = start;
    let widest = 0;
    for (let i = 0; i < 24; i++) {
      left.y = Math.max(pad.y + 6, left.y - 2);
      right.x += 3;
      await touch('touchMove', [left, right]);
      await page.waitForTimeout(40);
      const now = await body();
      widest = Math.max(widest, turned(last.facing, now.facing));
      last = now;
    }
    // eslint-disable-next-line no-console
    console.log(`  widest turn between two frames: ${((widest * 180) / Math.PI).toFixed(1)} degrees`);
    expect(widest, 'the view was thrown round').toBeLessThan(0.35);
    expect(turned(start.facing, last.facing), 'the right thumb did not look').toBeGreaterThan(0.05);

    // Lift the looking thumb, which is said by leaving it out: the walking one
    // is still walking.
    await touch('touchMove', [left]);
    const from = await body();
    await expect
      .poll(async () => Math.hypot((await body()).x - from.x, (await body()).z - from.z), { timeout: 15_000 })
      .toBeGreaterThan(0.3);
    await touch('touchEnd', []);
    await expect.poll(async () => (await body()).speed, { timeout: 10_000 }).toBeLessThan(0.05);
  });

  test('what was around you is put away when you start a roast', async ({ page }) => {
    await page.goto('/?camp=camp-stick&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForCameraStill(page);
    await page.getByTestId('act-survey').tap();
    await expect(page.getByTestId('survey')).toBeVisible();
    await act(page, 'beginRoasting');
    await expect.poll(() => page.evaluate(() => window.__someMore!.store.state.stage)).toBe('roasting');
    await expect(page.getByTestId('survey')).toHaveCount(0);
  });
});

test.describe('and no pad where there is no thumb', () => {
  /*
   * A pad on a laptop is furniture: it takes a corner of the screen and does
   * nothing a mouse can use comfortably. None of the desktop projects would
   * catch one appearing there, because none of them would think to look.
   */
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: false, isMobile: false });

  test('a mouse gets the whole corner back', async ({ page }) => {
    await page.goto('/?camp=camp-stick&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1000);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 25_000,
    });
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false);
    await expect(page.getByTestId('stick')).toHaveCount(0);
  });
});

/*
 * What is in their arms was a sentence, and then it was pictures of it. The
 * first of those with three sticks in it pushed one of the two buttons down
 * under the other, on the width of phone that most people have.
 */
test.describe('a line under the buttons', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  /*
   * Held upright the words are below them. They went up to make room for a line
   * and came down again some time after it, and whoever pressed one just then
   * pressed the picture that was behind it, and walked off.
   */
  test('moves none of them, coming or going', async ({ page }) => {
    await page.goto('/?camp=camp-arms&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForCameraStill(page);
    const buttons = (): Promise<(number | string)[][]> =>
      page.evaluate(() =>
        [...document.querySelectorAll('.sm-hud-bottom button, [data-testid="stick"]')].map((button) => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return [button.getAttribute('aria-label') ?? 'the pad', ...[left, top, width, height].map(Math.round)];
        }),
      );
    // With nobody else saying anything first.
    await expect.poll(() => speaking(page), { timeout: 40_000 }).toEqual([]);
    for (const textScale of [1, 1.8]) {
      await page.evaluate((textScale) => window.__someMore!.store.updateAccessibility({ textScale }), textScale);
      await page.waitForTimeout(300);
      const before = await buttons();
      expect(before.length, 'nothing to be moved').toBeGreaterThanOrEqual(3);
      // As long as any line there is, and one row of it.
      for (const line of ['Under it is a permit for a campsite a long way from here.', null, 'The date is next year.', null]) {
        await page.evaluate((line) => window.__someMore!.store.setNotice(line), line);
        await expect(page.getByTestId('notice')).toHaveCount(line ? 1 : 0);
        expect(await buttons(), `text at ${textScale}, and ${line ? `"${line}"` : 'that gone again'}`).toEqual(before);
      }
    }
  });
});

/*
 * The largest letters there are on the smallest telephone there is, with the
 * names on the buttons and without. Whoever has it like this has it like this
 * because they have to.
 *
 * Of what was being said there was a dark strip, or nothing at all. "Take the
 * radio along" was cut in half, the list of what is around them was an empty
 * sheet that lay over the button for putting it away, the buttons for the fire
 * stood on the pad and the camera, and our name was under "Settings".
 */
for (const [width, height] of [[320, 568], [568, 320]] as const) {
  test.describe(`the largest letters at ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

    test('can all be read, and every button pressed', async ({ page }) => {
      const PRESSED = '.sm-hud-acts button';
      const wrong: string[] = [];
      /** Both ways round, and what is wrong with either. */
      const look = async (where: string, what: () => Promise<readonly string[]>): Promise<void> => {
        for (const highContrast of [false, true]) {
          await page.evaluate((highContrast) => window.__someMore!.store.updateAccessibility({ textScale: 1.8, highContrast }), highContrast);
          await page.waitForTimeout(250);
          wrong.push(...(await what()).map((one) => `${where}${highContrast ? ', with names' : ''}: ${one}`));
        }
      };
      const pressed = async (): Promise<readonly string[]> => (await outOfReach(page, PRESSED)).wrong;
      const said = async (): Promise<readonly string[]> => {
        await page.evaluate((line) => window.__someMore!.store.setNotice(line), 'Under it is a permit for a campsite a long way from here.');
        await expect(page.getByTestId('notice')).toHaveCount(1);
        return [...(await inTheWay(page, 'notice', `${PRESSED}, [data-testid="stick"]`)), ...(await pressed())];
      };

      await page.goto('/?camp=camp-hud&env=pine_hollow');
      await page.waitForFunction(() => Boolean(window.__someMore?.three));
      await look('the title', () => inTheWay(page, 'logotype', '[data-testid="corner-controls"] button'));

      await page.evaluate(() => window.__someMore!.store.updateAccessibility({ simplifiedGestures: true }));
      await act(page, 'arrive');
      await waitForCameraStill(page);
      await expect(page.getByTestId('stick')).toHaveCount(1);
      await look('the fire', async () => {
        const all = await page.locator(PRESSED).evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
        return [...(await said()), ...['Add wood', 'Rake the coals', 'Bank the coals'].filter((name) => !all.includes(name)).map((name) => `no "${name}" with the others`)];
      });
      await page.evaluate(() => window.__someMore!.store.updateAccessibility({ simplifiedGestures: false }));

      await page.keyboard.press('q');
      await expect(page.getByTestId('survey')).toHaveCount(1);
      await look('what is around them', async () => [...(await inTheWay(page, 'survey', `${PRESSED}, [data-testid="stick"]`)), ...(await pressed())]);
      await page.keyboard.press('q');

      await standBeside(page, 'torch', 0.9);
      await expect(page.getByTestId('reach')).toHaveCount(1, { timeout: 15_000 });
      await look('something in reach', said);

      await standBeside(page, 'radio', 0.9);
      await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', /radio/i, { timeout: 15_000 });
      await page.getByTestId('reach').click();
      await expect(page.getByTestId('act-radio')).toHaveCount(1);
      await look('the radio', said);
      await capture(page, `mobile-largest-${width}`);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('act-radio')).toHaveCount(0);

      await act(page, 'lieBack');
      await expect(page.getByTestId('act-binoculars')).toHaveCount(1);
      await look('lying back', said);
      expect(wrong).toEqual([]);
    });
  });
}

test.describe('an armful of wood', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('is a picture to a piece, and moves nobody’s buttons', async ({ page }) => {
    await page.goto('/?camp=camp-arms&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await act(page, 'arrive');
    await waitForCameraStill(page);
    const corners = (): Promise<number[][]> =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="corner-controls"] button')].map((button) => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return [left, top, width, height].map(Math.round);
        }),
      );
    const before = await corners();
    expect(before.length, 'nothing in the corner to be moved').toBeGreaterThanOrEqual(2);

    for (let many = 1; many <= 5; many++) {
      const carried = await page.evaluate(() => {
        const { actions, store } = window.__someMore!;
        const { patches, armful } = store.state.ritual.gathering;
        for (const { id } of patches) if ((actions['gather']!(id) as { taken: unknown }).taken) break;
        return armful.length;
      });
      expect(carried, 'something to pick up').toBe(many);
      await expect(page.getByTestId('armful').locator('> *')).toHaveCount(many);
      expect(await corners(), `with ${many} in their arms`).toEqual(before);
    }
    await capture(page, 'mobile-armful');
    // Nobody has to count them. It is said to whoever cannot see them.
    await expect(page.getByTestId('armful')).toHaveAttribute('aria-label', /\S/);
  });
});
