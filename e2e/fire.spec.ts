/**
 * The fire, as a thing you do with your hands.
 *
 * Everything here goes through real pointer input on the canvas. The point of
 * these tests is precisely the part the action bridge cannot see: whether the
 * wood in the pit can actually be picked up and put somewhere else by a person
 * with one finger, and whether doing that changes the fire.
 */
import { expect, test } from '@playwright/test';
import { act, capture, waitForWorld } from './helpers.js';
import { waitForCameraStill } from './stages.js';

/**
 * One campsite, pinned.
 *
 * These tests used to open `/`, which is not a campsite: with no `camp=` in
 * the URL and an empty `localStorage` — which is every Playwright context —
 * the client invents a seed with `Math.random()` and then *selects the
 * environment from it*. So the fire suite ran at a different one of the twelve
 * campsites on every run, with different wood, different weather and a
 * different established fire, and a failure could not be reproduced by running
 * it again. The pit is the same everywhere; the fire in it is not.
 */
const PIT = '/?camp=camp-fire&env=pine_hollow';

interface FireReadout {
  logs: { id: string; grade: string; x: number; z: number; lean: number; moisture: number; steam: number; airflow: number }[];
  ashCover: number;
  draught: number;
  oxygen: number;
  flame: number;
  flameHeight: number;
  emberMass: number;
  emberTemp: number;
  arrangement: string;
}

async function readFire(page: import('@playwright/test').Page): Promise<FireReadout> {
  return page.evaluate(() => {
    const fire = (window.__someMore!.store.state.ritual as unknown as { fire: Record<string, never> })
      .fire as unknown as {
      logs: { id: string; grade: string; spot: { x: number; z: number; lean: number }; moisture: number; steam: number; airflow: number }[];
      ashCover: number;
      draught: number;
      oxygen: number;
      flame: number;
      flameHeight: number;
      emberMass: number;
      emberTemp: number;
    };
    const arrangement = (window.__someMore!.actions['arrangement'] as () => string)();
    return {
      logs: fire.logs.map((l) => ({
        id: l.id,
        grade: l.grade,
        x: l.spot.x,
        z: l.spot.z,
        lean: l.spot.lean,
        moisture: l.moisture,
        steam: l.steam,
        airflow: l.airflow,
      })),
      ashCover: fire.ashCover,
      draught: fire.draught,
      oxygen: fire.oxygen,
      flame: fire.flame,
      flameHeight: fire.flameHeight,
      emberMass: fire.emberMass,
      emberTemp: fire.emberTemp,
      arrangement,
    };
  });
}

/** Where a point in the pit lands on screen, so a test can aim at it. */
async function screenPoint(
  page: import('@playwright/test').Page,
  x: number,
  y: number,
  z: number,
): Promise<{ x: number; y: number; behind: boolean }> {
  return page.evaluate(
    ([px, py, pz]) => {
      const three = window.__someMore!.three as unknown as {
        camera: { projectionMatrix: unknown; matrixWorldInverse: unknown };
      };
      const camera = three.camera as unknown as {
        updateMatrixWorld: () => void;
        projectionMatrix: { elements: number[] };
        matrixWorldInverse: { elements: number[] };
      };
      camera.updateMatrixWorld();
      // Multiply by hand rather than importing three into the page.
      const apply = (m: number[], v: number[]): number[] => [
        m[0]! * v[0]! + m[4]! * v[1]! + m[8]! * v[2]! + m[12]! * v[3]!,
        m[1]! * v[0]! + m[5]! * v[1]! + m[9]! * v[2]! + m[13]! * v[3]!,
        m[2]! * v[0]! + m[6]! * v[1]! + m[10]! * v[2]! + m[14]! * v[3]!,
        m[3]! * v[0]! + m[7]! * v[1]! + m[11]! * v[2]! + m[15]! * v[3]!,
      ];
      const view = apply(camera.matrixWorldInverse.elements, [px as number, py as number, pz as number, 1]);
      const clip = apply(camera.projectionMatrix.elements, view);
      // A point behind the camera has a negative w, and dividing by it mirrors
      // it back onto the screen as a perfectly plausible-looking coordinate.
      // Saying so is the difference between "aim here" and "aim at the sky".
      const w = clip[3]!;
      const ndcX = clip[0]! / w;
      const ndcY = clip[1]! / w;
      const canvas = document.querySelector('canvas')!;
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + ((ndcX + 1) / 2) * rect.width,
        y: rect.top + ((1 - ndcY) / 2) * rect.height,
        behind: w <= 0,
      };
    },
    [x, y, z] as const,
  );
}

/**
 * Walks the player in to the pit the way tapping the ground does, and waits
 * until they are down at it. Everything about the fire that a player is now
 * meant to read — how the wood is stacked, what is steaming, whether the coals
 * are buried — is unreadable from the landing spot two and a half metres back.
 */
/**
 * Walks the player to a point by turning toward it and tapping it, which is
 * what walking somewhere is here.
 *
 * Turning first is not a shortcut. From anywhere but the spot you land on,
 * most of the campsite is behind you, and a point behind the camera projects
 * back onto the screen as a coordinate that looks entirely reasonable and is
 * aimed at nothing. Facing what you are walking to is what a person does.
 *
 * The tap is retried, because it can land in the frame where the arrival dolly
 * is still easing the camera and the point it was aimed at has moved.
 */
async function walkTo(
  page: import('@playwright/test').Page,
  x: number,
  z: number,
  within: number,
): Promise<void> {
  const close = async () =>
    page.evaluate(
      (t) => {
        const p = window.__someMore!.player!;
        const target = t as { x: number; z: number; within: number };
        return Math.hypot(p.position.x - target.x, p.position.z - target.z) < target.within;
      },
      { x, z, within },
    );

  /*
   * A short drag first, which is a look and not a tap.
   *
   * The world eases the player's head toward whatever it last pointed them at,
   * and any look input at all abandons that. Without this, a heading set from
   * the outside is quietly unwound over the next half second and the tap that
   * follows is aimed at wherever the game would rather you were looking.
   */
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.move(660, 360, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(150);

  for (let attempt = 0; attempt < 6; attempt++) {
    if (await close()) break;
    await page.evaluate(
      (t) => {
        const p = window.__someMore!.player!;
        const target = t as { x: number; z: number };
        p.facing = Math.atan2(target.z - p.position.z, target.x - p.position.x);
        p.pitch = -0.32;
      },
      { x, z },
    );
    await page.waitForTimeout(450);
    /*
     * Aim a little higher the closer you already are.
     *
     * The nearer a point on the ground is, the lower it is on screen, so from a
     * couple of metres away the base of the thing you are walking to is off the
     * bottom of the frame. Aiming up the object instead — its flames, its
     * standing sticks — puts the tap back in shot without changing where the
     * ray meets the ground.
     */
    let spot: { x: number; y: number; behind: boolean } | null = null;
    for (const height of [0.12, 0.45, 0.9, 1.4]) {
      const candidate = await screenPoint(page, x, height, z);
      if (candidate.behind) continue;
      if (candidate.y < 700 && candidate.y > 10) {
        spot = candidate;
        break;
      }
    }
    // Nothing in shot this time round: turn again and look afresh. The head
    // eases toward whatever the world last pointed it at, so a heading set the
    // instant after arriving can be half unwound again before the tap lands.
    if (!spot) continue;
    await page.mouse.click(spot.x, spot.y);
    await page
      .waitForFunction(
        (t) => {
          const p = window.__someMore!.player!;
          const target = t as { x: number; z: number; within: number };
          return Math.hypot(p.position.x - target.x, p.position.z - target.z) < target.within;
        },
        { x, z, within },
        { timeout: 8_000 },
      )
      .catch(() => undefined);
  }
  expect(await close(), `expected to have walked to ${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(true);
}

/**
 * Comes to the fire and waits until the player is settled at it.
 *
 * Everything about the pit a player is now meant to read — how the wood is
 * stacked, what is steaming, whether the coals are buried — is unreadable from
 * the landing spot two and a half metres back.
 */
async function comeToTheFire(page: import('@playwright/test').Page): Promise<void> {
  await walkTo(page, 0, 0, 1.35);
  // Let the stance settle: getting down to a fire is eased, not snapped, and
  // the head turns toward what you walked to. A screen position sampled while
  // either is still moving is a position the wood is no longer at by the time
  // the finger gets there. Counted in pictures: looked at every fifth of a
  // second, a slow machine had not drawn a new one, and was called settled
  // with somebody still on their feet.
  await waitForCameraStill(page);
}

test.describe('arranging the fire', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PIT);
    await page.waitForFunction(() => Boolean(window.__someMore));
    // Walk in the way a person does — tap the title card and wait out the
    // dolly. The bridge's `arrive` skips the walk and leaves the camera and
    // the title where they were, which is fine for a state machine and no use
    // at all to anybody trying to look at the fire.
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
  });

  test('a log can be picked up with one finger and put somewhere else', async ({ page }) => {
    await comeToTheFire(page);
    // Two pieces of wood, laid apart so neither is resting on the other.
    await act(page, 'layFuel', 'oak', 'log', 0.3, 0.4);
    await act(page, 'layFuel', 'oak', 'log', 0.3, 3.6);
    await page.waitForTimeout(300);

    // The pit already has a fire in it, so work with the two just laid.
    const before = await readFire(page);
    const laid = before.logs.slice(-2);
    expect(laid).toHaveLength(2);
    const target = laid[0]!;
    expect(target.lean).toBeLessThan(0.2);

    const from = await screenPoint(page, target.x, 0.06, target.z);
    // Drag it in over the coals, next to the other one.
    const other = laid[1]!;
    const to = await screenPoint(page, other.x * 0.55, 0.06, other.z * 0.55);

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Several small steps: one jump is not a drag and would not tell us
    // whether the pointer stays captured once it leaves the wood.
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    await page.waitForTimeout(300);

    const after = await readFire(page);
    const moved = after.logs.find((l) => l.id === target.id)!;
    const travelled = Math.hypot(moved.x - target.x, moved.z - target.z);
    expect(travelled).toBeGreaterThan(0.08);
    // And it ended up where it was put, not merely somewhere else.
    expect(Math.hypot(moved.x - other.x * 0.55, moved.z - other.z * 0.55)).toBeLessThan(0.09);
    await capture(page, '40-fire-arranged');
  });

  test('dragging a log does not also turn the player’s head', async ({ page }) => {
    await comeToTheFire(page);
    await act(page, 'layFuel', 'oak', 'log', 0.3, 0.4);
    await page.waitForTimeout(300);
    const before = await readFire(page);
    const facingBefore = await page.evaluate(() => window.__someMore!.player!.facing);

    const target = before.logs[before.logs.length - 1]!;
    const from = await screenPoint(page, target.x, 0.06, target.z);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(from.x - i * 14, from.y - i * 6);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    await page.waitForTimeout(200);

    const facingAfter = await page.evaluate(() => window.__someMore!.player!.facing);
    expect(Math.abs(facingAfter - facingBefore)).toBeLessThan(0.02);
    // The wood moved, though — otherwise this proves nothing.
    const after = await readFire(page);
    const moved = after.logs.find((l) => l.id === target.id)!;
    expect(Math.hypot(moved.x - target.x, moved.z - target.z)).toBeGreaterThan(0.05);
  });

  test('wood laid across the pile leans on it, and the fire draws harder', async ({ page }) => {
    await comeToTheFire(page);
    // Three logs laid in on top of each other: a tepee, built the only way the
    // game offers, which is by putting wood next to wood.
    await act(page, 'layFuel', 'oak', 'log', 0.14, 0.4);
    await act(page, 'layFuel', 'oak', 'log', 0.11, 1.1);
    await act(page, 'layFuel', 'oak', 'log', 0.08, 1.8);
    await page.waitForTimeout(300);
    const stacked = await readFire(page);
    expect(stacked.arrangement).not.toBe('empty');
    const leaned = stacked.logs.slice(-3).filter((l) => l.lean > 0.4).length;
    expect(leaned).toBeGreaterThan(0);

    // Rake it, and the same wood is lying flat and spread.
    await act(page, 'rake');
    await page.waitForTimeout(200);
    const raked = await readFire(page);
    expect(raked.draught).toBeLessThan(stacked.draught + 0.001);
    for (const log of raked.logs) expect(log.lean).toBeLessThan(1);
  });
});

test.describe('what the pit looks like when you get down to it', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PIT);
    await page.waitForFunction(() => Boolean(window.__someMore));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
  });

  test('coming to the fire gets you down to it, and the fire is legible there', async ({ page }) => {
    const standing = await page.evaluate(() => window.__someMore!.player!.stance);
    expect(standing).toBeGreaterThan(0.9);

    await comeToTheFire(page);
    const crouched = await page.evaluate(() => window.__someMore!.player!.stance);
    expect(crouched).toBeLessThan(0.75);

    // A tepee: three pieces laid in on each other.
    await act(page, 'layFuel', 'oak', 'log', 0.14, 0.4);
    await act(page, 'layFuel', 'birch', 'log', 0.11, 1.1);
    await act(page, 'layFuel', 'oak', 'log', 0.08, 1.8);
    await act(page, 'advanceSeconds', 12);
    await page.waitForTimeout(400);
    const tepee = await readFire(page);
    await capture(page, '42-fire-tepee');

    // Raked down: the same wood, flat, and a fire you could cook on.
    await act(page, 'rake');
    await act(page, 'advanceSeconds', 25);
    await page.waitForTimeout(400);
    const flat = await readFire(page);
    await capture(page, '43-fire-raked');
    expect(flat.draught).toBeLessThan(tepee.draught);

    // Wet wood parked out on the stones, steaming while it dries.
    await act(page, 'layFuel', 'oak', 'log', 0.38, 0.15);
    await page.evaluate(() => {
      const fire = (window.__someMore!.store.state.ritual as unknown as {
        fire: { logs: { moisture: number }[] };
      }).fire;
      fire.logs[fire.logs.length - 1]!.moisture = 0.92;
    });
    await act(page, 'advanceSeconds', 20);
    await page.waitForTimeout(400);
    const drying = await readFire(page);
    const onTheStones = drying.logs[drying.logs.length - 1]!;
    expect(onTheStones.steam).toBeGreaterThan(0.4);
    await capture(page, '44-fire-drying');

    // And put away for the night.
    const burning = drying.flame;
    await act(page, 'bank');
    await act(page, 'bank');
    await act(page, 'advanceSeconds', 150);
    await page.waitForTimeout(400);
    const banked = await readFire(page);
    /*
     * Not out — put away.
     *
     * A pit with five pieces of wood alight in it does not go dark because
     * somebody raked ash over it, and it should not: what is left is a
     * smoulder somewhere under there, no column, nothing to see. The bed is
     * the part that matters, and the bed is hotter for being covered.
     */
    expect(banked.flame).toBeLessThan(burning);
    expect(banked.flame).toBeLessThan(0.12);
    /*
     * Nothing standing up out of the pit worth the name.
     *
     * Measured against `flat` — the fire you could cook on — and not against
     * `drying`, which is a fire this test has itself damped by parking a log
     * at 0.92 moisture on the stones.
     *
     * `flameHeight` is `(0.16 + flame * 0.72)` lifted by draught and by an
     * fbm flicker term sampled at whatever `elapsed` has reached (fire.ts).
     * The 0.16 is a floor a pit with no flame in it still reports. Against a
     * baseline already down at 0.42, that floor alone is most of the 60%, so
     * the comparison was really an assertion about the flicker's phase — and
     * the phase depends on how many frames fitted into the preceding waits,
     * which is a property of the machine. It failed here three runs out of
     * three, at 0.253 against 0.251.
     */
    console.log(
      `  banked flame height ${banked.flameHeight.toFixed(3)} against ${flat.flameHeight.toFixed(3)} burning`,
    );
    expect(banked.flameHeight).toBeLessThan(flat.flameHeight * 0.6);
    expect(banked.ashCover).toBeGreaterThan(0.8);
    expect(banked.emberTemp).toBeGreaterThan(300);
    await capture(page, '45-fire-banked-close');
  });
});

test.describe('ash', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PIT);
    await page.waitForFunction(() => Boolean(window.__someMore));
    // Walk in the way a person does — tap the title card and wait out the
    // dolly. The bridge's `arrive` skips the walk and leaves the camera and
    // the title where they were, which is fine for a state machine and no use
    // at all to anybody trying to look at the fire.
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
  });

  test('you bank the fire by sweeping the ash over it with your hand', async ({ page }) => {
    await comeToTheFire(page);
    const before = await readFire(page);
    expect(before.ashCover).toBeLessThan(0.3);

    // The two motions are the same hand and the same tool, told apart by which
    // way it moved. In, over the coals: that is banking.
    const outer = await screenPoint(page, 0.34, 0.02, 0.12);
    const middle = await screenPoint(page, 0.02, 0.02, 0.01);
    expect(outer.behind).toBe(false);
    expect(middle.behind).toBe(false);
    for (let sweeps = 0; sweeps < 2; sweeps++) {
      await page.mouse.move(outer.x, outer.y);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) {
        await page.mouse.move(
          outer.x + ((middle.x - outer.x) * i) / 6,
          outer.y + ((middle.y - outer.y) * i) / 6,
        );
        await page.waitForTimeout(25);
      }
      await page.mouse.up();
      await page.waitForTimeout(150);
    }

    const swept = await readFire(page);
    expect(swept.ashCover).toBeGreaterThan(before.ashCover + 0.5);
    await expect(page.getByTestId('notice')).toContainText('keep');
    await act(page, 'advanceSeconds', 90);
    await page.waitForTimeout(300);
    const settled = await readFire(page);
    expect(settled.flame).toBeLessThan(0.2);
    await capture(page, '48-fire-swept-over');

    // And a tap in the middle opens it back up, the same as it always did.
    await page.mouse.click(middle.x, middle.y);
    await page.waitForTimeout(250);
    const raked = await readFire(page);
    expect(raked.ashCover).toBeLessThan(settled.ashCover - 0.3);
  });

  test('banking puts the fire away and raking brings it back', async ({ page }) => {
    await comeToTheFire(page);
    const before = await readFire(page);
    expect(before.ashCover).toBeLessThan(0.3);

    await act(page, 'bank');
    await act(page, 'bank');
    await act(page, 'advanceSeconds', 120);
    await page.waitForTimeout(400);
    const banked = await readFire(page);
    expect(banked.ashCover).toBeGreaterThan(0.7);
    expect(banked.flame).toBeLessThan(0.1);
    // Put away, not put out.
    expect(banked.emberTemp).toBeGreaterThan(300);
    await capture(page, '41-fire-banked');

    await act(page, 'rake');
    await act(page, 'rake');
    await act(page, 'advanceSeconds', 20);
    await page.waitForTimeout(400);
    const raked = await readFire(page);
    expect(raked.ashCover).toBeLessThan(0.2);
    expect(raked.oxygen).toBeGreaterThan(banked.oxygen);
  });
});

test.describe('going and getting firewood', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PIT);
    await page.waitForFunction(() => Boolean(window.__someMore));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
  });

  test('the campsite’s own firewood is out there, and it is not all the same', async ({ page }) => {
    const patches = (await act(page, 'fuelPatches')) as {
      id: string;
      woodId: string;
      grade: string;
      x: number;
      z: number;
      moisture: number;
      foundAs: string;
    }[];

    // The catalogue describes this site's firewood. Every source is somewhere.
    expect(patches.length).toBeGreaterThan(2);
    expect(new Set(patches.map((p) => p.woodId)).size).toBeGreaterThan(1);
    expect(new Set(patches.map((p) => p.grade)).size).toBeGreaterThan(1);
    for (const patch of patches) {
      // Out of the clearing: fetching wood has to be a walk.
      expect(Math.hypot(patch.x, patch.z)).toBeGreaterThan(2);
      expect(patch.foundAs.length).toBeGreaterThan(20);
    }
    // And they are not uniformly dry, which is the whole point of having
    // twelve environments describe their own firewood.
    const moistures = patches.map((p) => p.moisture);
    expect(Math.max(...moistures) - Math.min(...moistures)).toBeGreaterThan(0.1);
  });

  test('you can walk out to a fallen limb, pick wood up, and lay it on the fire', async ({ page }) => {
    const patches = (await act(page, 'fuelPatches')) as { id: string; x: number; z: number; grade: string }[];
    // The nearest one, because this test is about the trip, not the search.
    const patch = [...patches].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]!;

    await walkTo(page, patch.x, patch.z, 1.5);

    // Reaching for it is the same reach as everything else: the world offers.
    await expect(page.getByTestId('reach')).toBeVisible();
    await page.getByTestId('reach').click();
    const armful = (await act(page, 'armful')) as { pieces: unknown[]; described: string };
    expect(armful.pieces).toHaveLength(1);
    expect(armful.described).toMatch(/Carrying/);
    await capture(page, '46-fire-gathering');

    // Back to the pit. Hands full of wood, so the fire offers to take it.
    await comeToTheFire(page);
    const before = await readFire(page);
    /*
     * Read off the accessible name, because the prompt is a picture now.
     *
     * The reach prompt used to be the sentence itself, in the largest type on
     * screen; it is a drawn icon with the phrase on `aria-label`. The offer is
     * the same offer and the string is the same string — `reachLabel` is
     * unchanged — but the element's text is empty, so a text assertion here
     * was reporting "the fire will not take the wood" when what had happened
     * was that the words moved channel. `place.spec.ts` reads the landmark
     * prompt the same way and for the same reason: §12 wants the verb named
     * somewhere that is not the picture, and this is that channel.
     */
    await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Lay it on');
    await page.getByTestId('reach').click();

    /*
     * A *new* log, by id, rather than one more log than there was.
     *
     * `stepFire` drops a log the moment its mass falls under four grams, and
     * the walk out to the wood is now as long as the campsite is wide — up to
     * 34 m each way since the walkable radius stopped being clamped at 16.
     * The fire burns for all of it, so by the time the armful comes back a
     * log can burn through between the two readings and the count comes back
     * level: CI saw two logs before and two after, having taken the wood and
     * lost an old one in the same breath. Ids come off a counter that only
     * goes up, so a new one cannot be an old one, and this says what the test
     * is actually about — the fire took the wood.
     */
    const known = new Set(before.logs.map((log) => log.id));
    await expect
      .poll(async () => (await readFire(page)).logs.some((log) => !known.has(log.id)), { timeout: 5_000 })
      .toBe(true);
    const empty = (await act(page, 'armful')) as { pieces: unknown[] };
    expect(empty.pieces).toHaveLength(0);
  });

  test('the torch is what you take when you go out for wood', async ({ page }) => {
    // The torch has always been on the log and has never had a job. Walking
    // out past the firelight for kindling is the job.
    await act(page, 'takeTorch');
    await act(page, 'toggleTorch', true);
    await page.waitForTimeout(300);

    const patches = (await act(page, 'fuelPatches')) as { id: string; x: number; z: number }[];
    const patch = [...patches].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]!;
    await walkTo(page, patch.x, patch.z, 1.5);
    await page.waitForTimeout(500);
    await capture(page, '47-fire-gathering-by-torch');

    const lit = await page.evaluate(() => {
      const r = window.__someMore!.store.state.ritual as unknown as {
        torch: { held: boolean; on: boolean };
      };
      return { held: r.torch.held, on: r.torch.on };
    });
    expect(lit.held).toBe(true);
    // Still on at the far side of the clearing: the torch has no battery, on
    // purpose, and one that ran flat halfway to the woodpile would be a
    // different and worse game.
    expect(lit.on).toBe(true);
  });
});

/**
 * The fire you left is the fire you come back to.
 *
 * `createRitual` knew a first night from a return and nothing else: bank the
 * coals under a careful cover of ash, or walk away from open flame, and the
 * next visit opened on the identical banked pit either way. Everything the
 * fire model simulates stopped mattering the moment the tab closed.
 *
 * The unit tests cover the physics. This covers the part only a browser can
 * answer — whether a night actually survives being closed and reopened, which
 * runs through the store, localStorage, the Passport's campsite memory and
 * back into `createRitual`.
 */
test.describe('a fire that outlives the tab', () => {
  /** Arrives at a campsite and waits until the walk in is over. */
  async function arrive(page: import('@playwright/test').Page, camp: string): Promise<void> {
    await page.goto(`/?camp=${camp}&env=pine_hollow`);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(600);
  }

  /**
   * Makes every arrival in this test land a night after the one before it.
   *
   * A fire has to survive a night for banking it to mean anything, and a
   * Playwright test cannot wait for dusk. Winding `lastVisitAt` back by hand
   * between loads does not work: the app saves on the way out as well as on a
   * timer, so the page being left overwrites the value — the first version of
   * this wound the clock back twelve hours and the fire arrived having aged
   * six minutes. An init script runs before any page script on every
   * navigation, which is after the last save of the previous page and before
   * the read of the next one.
   */
  async function nightsApart(page: import('@playwright/test').Page, hours = 12): Promise<void> {
    await page.addInitScript((ago) => {
      const raw = localStorage.getItem('some-more/passport/v1');
      if (!raw) return;
      try {
        const passport = JSON.parse(raw) as { campsites?: Record<string, { lastVisitAt: number }> };
        for (const camp of Object.values(passport.campsites ?? {})) {
          camp.lastVisitAt = Date.now() - ago * 3_600_000;
        }
        localStorage.setItem('some-more/passport/v1', JSON.stringify(passport));
      } catch {
        // A corrupt Passport is the app's problem to survive, not this one's.
      }
    }, hours);
  }

  /** Saves the night the way the product does, then comes back to it. */
  async function comeBackTomorrow(page: import('@playwright/test').Page, camp: string): Promise<void> {
    await page.evaluate(() => window.__someMore!.store.rememberCampsite());
    await arrive(page, camp);
  }

  /** What is in the pit right now. */
  async function pit(
    page: import('@playwright/test').Page,
  ): Promise<{ emberMass: number; emberTemp: number; ashCover: number }> {
    return page.evaluate(() => {
      const fire = (window.__someMore!.store.state.ritual as unknown as {
        fire: { emberMass: number; emberTemp: number; ashCover: number };
      }).fire;
      return { emberMass: fire.emberMass, emberTemp: fire.emberTemp, ashCover: fire.ashCover };
    });
  }

  test('banking the coals keeps them, and walking away from them does not', async ({ page }) => {
    await nightsApart(page);
    await arrive(page, 'hearth-kept');
    // Ash over the coals: the technique the whole model is built around.
    await act(page, 'bank');
    await page.waitForTimeout(600);
    const banked = await pit(page);
    expect(banked.ashCover, 'banking put no ash over anything').toBeGreaterThan(0.5);

    await comeBackTomorrow(page, 'hearth-kept');
    const kept = await pit(page);
    // eslint-disable-next-line no-console
    console.log(`  banked, a night later: ${kept.emberMass.toFixed(3)} kg at ${Math.round(kept.emberTemp)}°C`);
    expect(kept.emberMass, 'a banked fire went out overnight').toBeGreaterThan(0.03);
    expect(kept.emberTemp).toBeGreaterThan(140);

    /*
     * And the other half, at a campsite of its own so the two nights cannot
     * borrow each other's memory. Same night, same length of absence, no ash
     * raked over the bed before leaving.
     */
    await arrive(page, 'hearth-lost');
    await comeBackTomorrow(page, 'hearth-lost');
    const lost = await pit(page);
    // eslint-disable-next-line no-console
    console.log(`  unbanked, a night later: ${lost.emberMass.toFixed(3)} kg at ${Math.round(lost.emberTemp)}°C`);
    expect(lost.emberMass, 'an unbanked fire survived the night').toBeLessThan(0.03);
    expect(lost.emberMass).toBeLessThan(kept.emberMass);
  });

  test('what became of it is told at the fireside, and not over the name of the place', async ({ page }) => {
    await nightsApart(page);
    // Every notice there is, from the first picture on: one is up for a few seconds and gone again.
    await page.addInitScript(() => {
      const said: string[] = [];
      Object.assign(window, { __noticed: said });
      const look = (): void => {
        const words = document.querySelector('[data-testid="notice"]')?.textContent;
        if (words && said.at(-1) !== words) said.push(words);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const noticed = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __noticed: string[] }).__noticed);
    await arrive(page, 'hearth-told');
    await act(page, 'bank');
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__someMore!.store.rememberCampsite());

    // Back again, and not in yet. It has been down since the night before, and nobody saw it go.
    await page.goto('/?camp=hearth-told&env=pine_hollow');
    await waitForWorld(page, "r.stage === 'arriving' && r.fireLow", 'a fire that was down before they came', 20_000);
    await page.waitForTimeout(1_500);
    await expect(page.getByTestId('arrival-beat')).toBeVisible();
    expect(await noticed()).toEqual([]);

    await act(page, 'arrive');
    // Once how to walk has had its turn, and nobody has said anything for a moment.
    await expect.poll(noticed, { timeout: 40_000 }).toEqual([expect.stringMatching(/warmth left in the bed|heat is coming up through it|still going underneath/)]);
  });

  test('a pit that went out can be brought back', async ({ page }) => {
    /*
     * The dead end this nearly shipped with.
     *
     * `stepFire` has exactly one route to ignition — heat already in the pit —
     * and until a night could be lost there was always some. Once a hearth
     * could genuinely go out, a player could arrive at a cold pit, gather
     * every stick in the wood, lay all of it on, and watch nothing happen.
     * Found by opening a screenshot of a cold pit and reading the button under
     * it, which said "Poke the coals".
     */
    await nightsApart(page);
    await arrive(page, 'hearth-relight');
    await comeBackTomorrow(page, 'hearth-relight');

    const cold = await pit(page);
    expect(cold.emberMass, 'this pit did not go out, so it proves nothing').toBeLessThan(0.03);

    // What a cold pit offers is not poking it.
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.position.x = 1;
      player.position.z = 0;
    });
    // On `aria-label` rather than in the text, for the reason given above: the
    // prompt is an icon and the phrase is its accessible name.
    await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Lay a new fire', {
      timeout: 10_000,
    });

    // Go and get something fine and dry, and lay it on.
    const patch = await page.evaluate(() => {
      const patches = (window.__someMore!.actions['fuelPatches'] as () => {
        id: string;
        grade: string;
        x: number;
        z: number;
      }[])();
      return patches.find((p) => p.grade === 'tinder') ?? patches[0]!;
    });
    await page.evaluate((p) => {
      const player = window.__someMore!.player!;
      player.position.x = p.x;
      player.position.z = p.z;
      (window.__someMore!.actions['gather'] as (id: string) => unknown)(p.id);
    }, patch);
    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.position.x = 1;
      player.position.z = 0;
    });
    await page.getByTestId('reach').click();

    // Now there is something in it to light, and the prompt says so.
    await expect(page.getByTestId('reach')).toHaveAttribute('aria-label', 'Put a light to it', {
      timeout: 10_000,
    });
    await page.getByTestId('reach').click();

    /*
     * Struck — and read the answer the world gives, not the pit's temperature.
     *
     * Whether it catches is a real roll against how damp the tinder is, so
     * this tries again rather than asserting the first match takes: that is
     * the mechanic, not a flake. And what it waits for is the line the product
     * says, because an armful of tinder with nothing above it burns out in
     * twenty seconds — the first version of this polled `emberTemp > 200`,
     * passed alone, and failed in the suite by sampling after the tinder was
     * gone. It was asserting a moment rather than an event.
     */
    let caught = false;
    for (let attempt = 0; attempt < 8 && !caught; attempt++) {
      const said = (await page.getByTestId('notice').textContent()) ?? '';
      if (said.startsWith('Feed it')) {
        caught = true;
        break;
      }
      await page.getByTestId('reach').click();
      await page.waitForTimeout(500);
      caught = ((await page.getByTestId('notice').textContent()) ?? '').startsWith('Feed it');
    }
    expect(caught, 'eight matches and a cold pit never took a light').toBe(true);
  });

  test('says what it finds, and never counts anything', async ({ page }) => {
    await nightsApart(page);
    await arrive(page, 'hearth-said');
    await act(page, 'bank');
    await page.waitForTimeout(400);
    await comeBackTomorrow(page, 'hearth-said');

    /*
     * Walk to the pit: that is when it is remarked on, and the notice channel
     * carries several other things on the way in.
     *
     * Asserting "a notice is visible" is what the first version of this did,
     * and it passed on the campsite's description of its own ground while the
     * hearth line was being written and overwritten in the same frame. So this
     * waits for the line the simulation actually composes for this pit.
     */
    const expected = await page.evaluate(() => {
      const w = window.__someMore!;
      return w.describeHearth!(w.store.state.ritual.hearth);
    });
    expect(expected, 'the simulation had nothing to say about a kept pit').not.toBeNull();

    await page.evaluate(() => {
      const player = window.__someMore!.player!;
      player.position.x = 1.2;
      player.position.z = 0;
    });

    const notice = page.getByTestId('notice');
    await expect(notice).toHaveText(expected!, { timeout: 10_000 });
    const said = expected!;
    // eslint-disable-next-line no-console
    console.log(`  the pit said: ${said}`);
    expect(said.length).toBeGreaterThan(15);
    /*
     * §5.3: no score, no streak, no total. A line reading "4 nights kept"
     * would be the whole design lost in one string, and it is exactly the
     * shape of thing that gets added later by somebody being helpful.
     */
    expect(said, 'the pit reported a number at the player').not.toMatch(/\d/);
  });
});
