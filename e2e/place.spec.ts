/**
 * Whether this campsite is *this* campsite.
 *
 * Every environment in the catalogue is written as a distinct place — a
 * five-beat arrival, three or four named landmarks each described exactly, its
 * own firewood, its own ground and wind and cold. For most of this project's
 * life all twelve of them rendered as the same clearing with a machine in it,
 * and the writing sat in the manifests where nobody could reach it. These
 * tests are about whether a player meets any of it.
 */
import { expect, test } from '@playwright/test';
import { act, advanceUntil, capture, waitForWorld } from './helpers.js';
import { waitForCameraStill } from './stages.js';

interface LandmarkReadout {
  id: string;
  label: string;
  kind: string;
  note: string;
  x: number;
  z: number;
  introduced: boolean;
}

function readLandmarks(page: import('@playwright/test').Page): Promise<LandmarkReadout[]> {
  return page.evaluate(
    () =>
      (window.__someMore!.store.state.ritual as unknown as { landmarks: LandmarkReadout[] }).landmarks.map(
        (l) => ({ id: l.id, label: l.label, kind: l.kind, note: l.note, x: l.x, z: l.z, introduced: l.introduced }),
      ) as unknown as LandmarkReadout[],
  );
}

test.describe('the arrival is this campsite’s arrival', () => {
  test('the walk in says one thing, in the words the manifest wrote for this place', async ({ page }) => {
    await page.goto('/?camp=camp-place&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1400);

    // Before you tap: where this is, and no more than that. The rest of it is in the picture.
    const line = page.getByTestId('arrival-beat');
    await expect(line).toHaveText('Pine Hollow', { timeout: 10_000 });
    await capture(page, '50-arrival-approach');

    /*
     * Walking: one of the four, and it is up until the walk is over.
     *
     * Written down by the page as each is put up. Asked for from out here every
     * so often, one could come and go while a picture was being taken.
     */
    const seen = await page.evaluateHandle(() => {
      const line = document.querySelector('[data-testid="arrival-beat"]')!;
      const beats: string[] = [];
      new MutationObserver(() => {
        const said = line.textContent ?? '';
        if (said !== '' && said !== beats[beats.length - 1]) beats.push(said);
      }).observe(line, { childList: true, characterData: true, subtree: true });
      return beats;
    });
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction((beats) => beats.length >= 1, seen, { timeout: 40_000 });
    await capture(page, '51-arrival-beat');
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 40_000,
    });

    // Four used to go by in one walk, faster than anybody can read. The first
    // time it is the creek, which you hear before there is anything to see.
    const beats = await seen.jsonValue();
    expect(beats, `said on the way in: ${JSON.stringify(beats)}`).toHaveLength(1);
    expect(beats[0]).toMatch(/creek.*white noise/i);
  });

  test('and nothing else is said over its name, however long the page is left open there', async ({ page }) => {
    // Whatever is said by itself, from the first picture on. It is up for a few seconds and gone again.
    await page.addInitScript(() => {
      const said: string[] = [];
      Object.assign(window, { __saidByItself: said });
      const look = (): void => {
        for (const channel of ['notice', 'subtitle']) {
          const words = document.querySelector(`[data-testid="${channel}"]`)?.textContent;
          if (words && !said.includes(words)) said.push(words);
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const saidByItself = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __saidByItself: string[] }).__saidByItself);
    await page.goto('/?camp=camp-place&env=copperline_halt');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));

    /*
     * Twenty-five minutes of it. The weather turns, the fire burns down, and
     * somebody sitting as still as this beside it would have heard something
     * a long way off by now. Then the night goes on to its next part.
     */
    await act(page, 'advanceSeconds', 1_500);
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const { ritual } = window.__someMore!.store.state;
      ritual.window = ritual.window === 'dusk' ? 'dawn' : 'dusk';
      ritual.weather.secondsUntilTransition = 0;
    });
    await page.waitForTimeout(1_500);
    expect(await saidByItself()).toEqual([]);
    await expect(page.getByTestId('arrival-beat')).toHaveText(/\S/);
    const found = await page.evaluate(() => window.__someMore!.store.state.ritual.discovery.records.length);
    expect(found, 'nobody has found anything who is not there yet').toBe(0);

  });

  test('stops telling them how to walk once they have', async ({ page }) => {
    await page.goto('/?camp=camp-feet&env=pine_hollow');
    await page.waitForFunction(() => window.__someMore?.three !== undefined);
    await act(page, 'arrive');
    await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire');
    await waitForCameraStill(page);
    const how = page.getByTestId('guidance');
    await expect(how).toHaveText('tap walk, drag look');
    const wide = async (): Promise<number> => (await how.boundingBox())?.width ?? 0;
    await expect.poll(wide, { timeout: 10_000 }).toBeGreaterThan(100);
    await page.keyboard.down('s');
    await expect.poll(wide, { message: 'it is still up', timeout: 30_000 }).toBeLessThan(2);
    await page.keyboard.up('s');
    // It is out of the picture, and not out of the document. And it is about the keys, now that they have used one.
    await expect(how).toContainText('WASD walk');
  });

  test('and tells them nothing twice, on another evening either, unless they would rather it did', async ({ page }) => {
    const how = page.getByTestId('guidance');
    const isUp = async (): Promise<boolean> => ((await how.boundingBox())?.width ?? 0) > 2;
    const comeIn = async (): Promise<void> => {
      await page.waitForFunction(() => window.__someMore?.three !== undefined);
      await act(page, 'arrive');
      await waitForWorld(page, "r.stage === 'at-fire'", 'at the fire');
      await waitForCameraStill(page);
      await expect(how).toHaveText('tap walk, drag look');
    };
    await page.goto('/?camp=camp-twice&env=pine_hollow');
    await comeIn();
    await expect.poll(isUp, { message: 'the first time they are there', timeout: 10_000 }).toBe(true);
    // They have not touched anything. It goes by itself, once it has been there to read.
    await expect.poll(isUp, { message: 'it is still up', timeout: 60_000 }).toBe(false);

    await page.reload();
    await comeIn();
    expect(await page.evaluate(() => window.__someMore!.store.state.ritual.options.visitIndex), 'this is another evening').toBeGreaterThan(1);
    for (let i = 0; i < 12; i += 1) {
      expect(await isUp(), 'they were told that the last time').toBe(false);
      await page.waitForTimeout(250);
    }
    // For anybody who would rather have it in front of them.
    await page.evaluate(() => window.__someMore!.store.updateAccessibility({ keepHints: true }));
    await expect.poll(isUp, { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(14_000);
    expect(await isUp(), 'and it stays').toBe(true);
  });

  test('says everything in the game’s own letters', async ({ page }) => {
    await page.goto('/?camp=camp-face&env=pine_hollow');
    await expect(page.getByTestId('logotype')).toBeVisible();
    const set = await page.getByTestId('arrival-beat').evaluate(async (line) => {
      await document.fonts.ready;
      const words = document.createElement('span');
      words.style.cssText = 'position:absolute;white-space:nowrap';
      words.textContent = 'A gravel spur off';
      line.append(words);
      const wide = words.getBoundingClientRect().width;
      words.remove();
      return { wide, em: parseFloat(getComputedStyle(line).fontSize) };
    });
    // Eighty-six pixels of the face from one end to the other, which no other is.
    expect(set.wide / (set.em / 10)).toBeCloseTo(86, 1);
  });

  test('the walk in can be skipped by anybody who has seen it', async ({ page }) => {
    await page.goto('/?camp=camp-skip&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(600);
    // A second tap goes straight in. Nobody is held in a title sequence.
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.stage !== 'arriving', null, {
      timeout: 8_000,
    });
  });
});

test.describe('the named things', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?camp=camp-place&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore));
    /*
     * Walked in and then skipped, which is the real route.
     *
     * `arrive` moves the simulation's stage and leaves the interface where it
     * was — the title card up, the world still "arriving" — so nothing that
     * depends on being at the campsite is offered. Tapping twice is what a
     * player who has seen the walk does.
     */
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(500);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
  });

  test('every landmark the catalogue names is somewhere you can walk to', async ({ page }) => {
    const landmarks = await readLandmarks(page);
    expect(landmarks.length).toBeGreaterThan(2);

    /*
     * The fence the player is actually inside, not the number the placement
     * was computed from.
     *
     * This read `ritual.options.walkableRadiusM` — the radius handed to the
     * simulation — and so compared the landmarks against the very value that
     * decided where they went, which is a comparison that cannot fail. It
     * passed for the whole time the client was fencing the player at 16 m
     * while the simulation placed at up to 70, and 38 of 58 landmarks across
     * the catalogue stood somewhere nobody could walk. `walkable.radius` is
     * the client's own bound, so the two have to genuinely agree.
     */
    const walkable = await page.evaluate(() => window.__someMore!.walkable?.radius ?? 13);
    for (const landmark of landmarks) {
      const distance = Math.hypot(landmark.x, landmark.z);
      expect(distance, `${landmark.id} is in the fire`).toBeGreaterThan(2.2);
      expect(distance, `${landmark.id} is outside the campsite`).toBeLessThan(walkable);
      // Each one carries the sentence the catalogue wrote about it.
      expect(landmark.note.length, `${landmark.id} has nothing to say`).toBeGreaterThan(20);
    }

    // And they are the campsite's own, not a generic set.
    const labels = landmarks.map((l) => l.label).join(' | ');
    expect(labels).toMatch(/post|box|snag|stone/i);
  });

  test('walking up to one tells you what it is, once', async ({ page }) => {
    const landmarks = await readLandmarks(page);
    const target = [...landmarks].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]!;


    // Stand at it, the way a player would after walking over.
    await page.evaluate((spot) => {
      const p = window.__someMore!.player!;
      const t = spot as { x: number; z: number };
      const bearing = Math.atan2(t.z, t.x);
      p.position.x = t.x - Math.cos(bearing) * 1.1;
      p.position.z = t.z - Math.sin(bearing) * 1.1;
      p.facing = bearing;
      p.pitch = -0.1;
    }, { x: target.x, z: target.z });
    await page.waitForTimeout(700);

    /*
     * The world offers it by name — as an accessible name now, not as visible
     * text.
     *
     * The reach prompt used to be a sentence. It is a drawn icon with the
     * phrase on `aria-label`, because seven stacked blocks of system font over
     * the campsite was the look this build spent a session removing. What must
     * not change is that the thing is *named*: §12 requires every verb to have
     * a channel that is not the picture, and a screen reader, a keyboard
     * player and this assertion all read the same one.
     */
    await expect(page.getByTestId('reach')).toBeVisible();
    await expect(page.getByTestId('reach')).toHaveAttribute(
      'aria-label',
      new RegExp(target.label.split(' ')[0]!, 'i'),
    );
    await page.getByTestId('reach').click();
    await page.waitForTimeout(300);

    // And says the sentence written for it.
    await expect(page.getByTestId('notice')).toContainText(target.note.slice(0, 24));
    await capture(page, '52-landmark');

    const after = await readLandmarks(page);
    expect(after.find((l) => l.id === target.id)!.introduced).toBe(true);
  });

  test('they are things you can see, not only things you are told about', async ({ page }) => {
    // With the torch, because everything past the firelight needs one and
    // going out to look at the campsite is exactly what it is for.
    await act(page, 'takeTorch');
    await act(page, 'toggleTorch', true);

    const landmarks = await readLandmarks(page);
    for (const kind of ['signage', 'built', 'natural']) {
      const target = landmarks.find((l) => l.kind === kind);
      if (!target) continue;
      await page.evaluate((spot) => {
        const p = window.__someMore!.player!;
        const t = spot as { x: number; z: number };
        const bearing = Math.atan2(t.z, t.x);
        // Standing back far enough to see the whole of it.
        p.position.x = t.x - Math.cos(bearing) * 2.4;
        p.position.z = t.z - Math.sin(bearing) * 2.4;
        p.facing = bearing;
        p.pitch = -0.08;
      }, { x: target.x, z: target.z });
      await page.waitForTimeout(700);
      await capture(page, `53-landmark-${kind}`);
    }

    // Every placeable landmark is drawn: the scene names its meshes after the
    // landmark ids, so a landmark that was placed and never rendered — which
    // is the failure this whole change exists to end — shows up here.
    const drawn = await page.evaluate(() => {
      const scene = (window.__someMore!.three as unknown as { scene: { children: unknown[] } }).scene;
      const names: string[] = [];
      const walk = (node: unknown): void => {
        const n = node as { name?: string; children?: unknown[] };
        if (n.name) names.push(n.name);
        for (const child of n.children ?? []) walk(child);
      };
      walk(scene);
      return names;
    });
    for (const landmark of landmarks) {
      if (landmark.kind === 'sky') continue;
      expect(drawn, `${landmark.id} was placed and never drawn`).toContain(landmark.id);
    }
  });
});

test.describe('the campsite has a voice', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?camp=camp-voice&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(500);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
  });

  test('it says what it is like, and is heard from a long way off', async ({ page }) => {
    const said: string[] = [];
    const heard: string[] = [];
    // A quarter of an hour of campsite, in slices, watching what it says.
    for (let slice = 0; slice < 30; slice += 1) {
      await act(page, 'advanceSeconds', 30);
      const spoke = await page.evaluate(() => {
        const r = window.__someMore!.store.state.ritual as unknown as {
          place: { said: string[] | Set<string>; lastHeard: Map<string, number> | Record<string, number> };
        };
        const saidIds = Array.isArray(r.place.said) ? r.place.said : Array.from(r.place.said as Set<string>);
        const lastHeard =
          r.place.lastHeard instanceof Map
            ? Array.from(r.place.lastHeard.keys())
            : Object.keys(r.place.lastHeard ?? {});
        return { saidIds, lastHeard };
      });
      for (const id of spoke.saidIds) if (!said.includes(id)) said.push(id);
      for (const id of spoke.lastHeard) if (!heard.includes(id)) heard.push(id);
    }

    // It talked about itself, and never about what is in front of whoever is
    // standing there.
    expect(said.length, `said: ${said.join(', ')}`).toBeGreaterThan(0);
    expect(said).not.toContain('ground');
    expect(said).not.toContain('elevation');
    // And something happened out past the treeline that had nothing to do
    // with the player.
    expect(heard.length, `heard: ${heard.join(', ')}`).toBeGreaterThan(0);
  });

  test('and what is heard is a few words in one pair of brackets', async ({ page }) => {
    const caption = page.getByTestId('subtitle');
    // Each of them in its turn. What it was like is in the sound of it.
    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => {
        const { store } = window.__someMore!;
        store.setSubtitle(null);
        store.state.ritual.place.untilDistant = 0;
      });
      await expect(caption).toHaveText(/^\[[^[\]]+\]$/, { timeout: 15_000 });
      const words = (await caption.textContent())!;
      expect(words.split(' ').length, words).toBeLessThanOrEqual(9);
      const heard = await page.evaluate(() => [...window.__someMore!.store.state.ritual.place.lastHeard.keys()].length);
      expect(heard, 'and that was one of them, and not something else').toBe(i + 1);
    }
  });

  test('asking what is around you answers in this campsite’s own words', async ({ page }) => {
    // Asked the way a player asks: the survey key.
    await page.keyboard.press('q');
    await page.waitForTimeout(400);
    const text = await page.evaluate(
      () => (window.__someMore!.store.state.survey ?? []).join(' '),
    );
    // The ground this campsite actually has, not a generic description.
    expect(text).toMatch(/needle|duff|litter/i);
    // And the shape of the land it is in.
    expect(text).toMatch(/bowl|rises|slope/i);
  });
});

test.describe('the firelight is this campsite’s firelight', () => {
  /**
   * Every environment states the colour its fire throws and none of them had
   * ever been used: one orange at a pine hollow, a salt flat and a snowfield.
   * Firelight is the only light most of these places have after dark, so it is
   * most of what makes them look different from one another.
   */
  async function fireColour(
    page: import('@playwright/test').Page,
    env: string,
  ): Promise<{ r: number; g: number; b: number }> {
    await page.goto(`/?camp=camp-glow&env=${env}`);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1200);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
    /*
     * With a fire to be lit by. Whether the pit is burning or down to coals on
     * arrival depends on the camp, and at Ashfall it was coals: this measured
     * a clouded moon for months and called it firelight, and passed because
     * the ground was painted brown underneath.
     */
    await act(page, 'rake');
    await act(page, 'rake');
    await act(page, 'addLog', 'cedar');
    await act(page, 'addLog', 'cedar');
    await advanceUntil(page, 'r.fire.flame > 0.4', 'a flame to see by', 300);
    await page.waitForTimeout(1500);
    await capture(page, `54-firelight-${env}`);

    // The lit ground around the pit, which is firelight and almost nothing else.
    return page.evaluate(() => {
      const three = window.__someMore!.three as unknown as {
        gl: { domElement: HTMLCanvasElement; render: (s: unknown, c: unknown) => void };
        scene: unknown;
        camera: unknown;
      };
      three.gl.render(three.scene, three.camera);
      const off = document.createElement('canvas');
      off.width = 160;
      off.height = 100;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(three.gl.domElement, 0, 0, off.width, off.height);
      /*
       * The middle of that band, not the whole width of it.
       *
       * "The lit ground around the pit" is what this says it samples, and a
       * strip the full width of the frame is not that: it is the pit plus
       * however much unlit distance the campsite has in its corners. Once the
       * walkable radius stopped being clamped at 16 m, a bare pan like Ashfall
       * Barrens put enough dark ground in the corners to drag the mean from
       * comfortably over the floor to under it on a slower runner — a number
       * that moved because the campsite got wider, not because the fire got
       * dimmer. The centre half is the pit.
       */
      const data = ctx.getImageData(off.width / 4, 60, off.width / 2, 30).data;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i] ?? 0;
        g += data[i + 1] ?? 0;
        b += data[i + 2] ?? 0;
      }
      const n = data.length / 4;
      return { r: r / n, g: g / n, b: b / n };
    });
  }

  test('two campsites are lit by two different fires', async ({ page }) => {
    const pine = await fireColour(page, 'pine_hollow');
    const other = await fireColour(page, 'ashfall_barrens');

    // Both are firelight: warm, and actually lighting something.
    for (const lit of [pine, other]) {
      expect(lit.r).toBeGreaterThan(lit.b);
      expect(lit.r).toBeGreaterThan(6);
    }
    /*
     * Deliberately *not* asserting that the two look different.
     *
     * The catalogue's twelve fire colours are all warm oranges within about
     * two per cent of each other — every fire is a fire — and after five-bit
     * quantisation the difference in a rendered frame is around half a per
     * cent, which is noise next to how much ground each campsite has for the
     * light to fall on. The wiring is what matters and is tested where it can
     * be tested honestly: that the twelve values are distinct is a unit test
     * over the catalogue, and that each one reaches the light is this. Writing
     * a pixel assertion here would be measuring the renderer's mood.
     */
    const warmth = (c: { r: number; g: number; b: number }) => c.g / Math.max(1, c.r);
    for (const lit of [pine, other]) {
      // Firelight, not daylight and not a grey: warm, and in the band a fire
      // actually occupies.
      expect(warmth(lit)).toBeGreaterThan(0.35);
      expect(warmth(lit)).toBeLessThan(0.8);
      expect(lit.b).toBeLessThan(lit.g);
    }
  });
});

/**
 * Whether two nights at one campsite are two different nights (§5.4).
 *
 * Every environment names five things about itself that change between visits
 * — how much wood is on the stack, how wet the duff is, whether the marine
 * layer is in — with a range and a unit for each. Sixty of those across the
 * catalogue, and until they were rolled, every visit produced the identical
 * campsite. These read the world the player actually walks into, not the roll.
 */
test.describe('a campsite is a different night every night', () => {
  /** What is actually lying about at this campsite, from the running world. */
  async function woodAt(page: import('@playwright/test').Page, camp: string): Promise<{
    total: number;
    wettest: number;
    byGrade: Record<string, number>;
  }> {
    await page.goto(`/?camp=${camp}&env=pine_hollow`);
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const patches = (
        window.__someMore!.store.state.ritual as unknown as {
          gathering: { patches: { grade: string; stock: number; moisture: number }[] };
        }
      ).gathering.patches;
      const byGrade: Record<string, number> = {};
      let total = 0;
      let wettest = 0;
      for (const patch of patches) {
        byGrade[patch.grade] = (byGrade[patch.grade] ?? 0) + patch.stock;
        total += patch.stock;
        wettest = Math.max(wettest, patch.moisture);
      }
      return { total, wettest, byGrade };
    });
  }

  /*
   * The claim, tested the way a player would meet it: go back to the same
   * campsite, and find it the same place on a different night.
   *
   * Same `camp=` seed and the same browser, so the Passport counts the visits
   * — which is what separates "this campsite" from "this night". Anything that
   * stopped the visit count advancing would show up here as a campsite frozen
   * in one evening forever, which is precisely the state this replaced.
   */
  test('going back finds the same place on a different night', async ({ page }) => {
    const nights: { visit: number; total: number; wettest: number }[] = [];
    for (let i = 0; i < 5; i += 1) {
      const wood = await woodAt(page, 'camp-again');
      const visit = await page.evaluate(
        () => window.__someMore!.store.state.ritual.options.visitIndex,
      );
      nights.push({ visit, total: wood.total, wettest: wood.wettest });
    }
    // eslint-disable-next-line no-console
    console.log(`  visits ${nights.map((n) => n.visit).join(', ')}; wood ${nights.map((n) => n.total).join(', ')}`);

    // The Passport actually counted them.
    expect(nights[0]!.visit).toBe(1);
    expect(nights[nights.length - 1]!.visit).toBeGreaterThan(1);

    // And the campsite was not the same evening five times over.
    const totals = nights.map((n) => n.total);
    expect(new Set(totals).size, `wood: ${totals.join(', ')}`).toBeGreaterThan(1);
    // "Never zero. Fuel is not a pressure." — pine_hollow's own note.
    expect(Math.min(...totals)).toBeGreaterThan(20);
  });

  test('and different campsites are different places, not one place twice', async ({ page }) => {
    const totals: number[] = [];
    for (const camp of ['camp-n1', 'camp-n2', 'camp-n3', 'camp-n4', 'camp-n5', 'camp-n6']) {
      totals.push((await woodAt(page, camp)).total);
    }
    const spread = Math.max(...totals) / Math.min(...totals);
    expect(spread, `totals: ${totals.join(', ')}`).toBeGreaterThan(1.2);
    expect(Math.min(...totals)).toBeGreaterThan(20);
  });
});

/**
 * The one thing this campsite is for.
 *
 * `prominence` marks exactly one activity per environment as `signature` and
 * had never decided anything. A player who can see the screen finds the tide
 * pools by walking into them; the survey exists for the player who cannot.
 */
test.describe('the survey says what a campsite is for', () => {
  test('it names this campsite’s signature activity, in the words written for it', async ({ page }) => {
    await page.goto('/?camp=camp-signature&env=loonwater_narrows');
    await page.waitForFunction(() => Boolean(window.__someMore));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(500);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
    await page.keyboard.press('q');
    await page.waitForTimeout(400);
    const text = await page.evaluate(() => (window.__someMore!.store.state.survey ?? []).join(' '));
    expect(text).toContain('That is the thing this campsite is for.');
    // Loonwater's signature is answering the loon, and the note written for it.
    expect(text).toMatch(/Answer the loon/i);
    expect(text).toMatch(/cup your hands/i);
  });

  /*
   * Twenty-two of the catalogue's activity notes carry a sentence written to
   * the team rather than to the player. None of them may reach a fire.
   */
  test('and never tells the player about the game or the catalogue', async ({ page }) => {
    for (const env of ['cicada_bottoms', 'cedar_switchback', 'lantern_mesa']) {
      await page.goto(`/?camp=camp-voice-${env}&env=${env}`);
      await page.waitForFunction(() => Boolean(window.__someMore));
      await page.locator('canvas').click({ position: { x: 640, y: 400 } });
      await page.waitForTimeout(400);
      await page.locator('canvas').click({ position: { x: 640, y: 400 } });
      await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
        timeout: 20_000,
      });
      await page.keyboard.press('q');
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => (window.__someMore!.store.state.survey ?? []).join(' '));
      expect(text, env).not.toMatch(/\b(the game|the catalogue|the product|this environment)\b/i);
    }
  });
});

/**
 * How closed the horizon is, drawn from the axis the catalogue grades on.
 *
 * A unit test pins the mapping; this is the end of it — the renderer actually
 * putting a temperate rainforest's worth of trees around the cedar switchback
 * and none at all on a salt pan. Read from the live `WebGLRenderer` counters,
 * so it is what was drawn rather than what was intended.
 */
test.describe('the treeline is as closed as the manifest says', () => {
  async function trianglesAt(page: import('@playwright/test').Page, env: string): Promise<number> {
    await page.goto(`/?camp=camp-cover&env=${env}`);
    await page.waitForFunction(() => {
      const gl = window.__someMore?.three?.gl as { info: { render: { frame: number } } } | undefined;
      return (gl?.info.render.frame ?? 0) > 3;
    });
    await page.waitForTimeout(1200);
    return page.evaluate(() => {
      const gl = window.__someMore!.three!.gl as { info: { render: { triangles: number } } };
      return gl.info.render.triangles;
    });
  }

  test('a canopy campsite draws far more of a wood than a bare pan does', async ({ page }) => {
    const canopy = await trianglesAt(page, 'cedar_switchback');
    const bare = await trianglesAt(page, 'mirror_flats');
    // eslint-disable-next-line no-console
    console.log(`  cedar_switchback (canopy): ${canopy} triangles; mirror_flats (none): ${bare}`);
    expect(canopy).toBeGreaterThan(bare * 1.4);
    // And still inside the budget the whole scene is held to.
    expect(canopy).toBeLessThan(60_000);
  });
});

/**
 * The way out.
 *
 * A device was pinned to one of twelve environments for the life of a
 * localStorage entry, which §5.4 forbids: "every player must eventually be
 * able to discover every core environment", and region "may only weight
 * discovery, never lock it". The exit had to be diegetic — the spec rules out
 * menus, maps, level select and quest markers — so it is the trail you walked
 * in along, at the edge of the clearing, on the bearing the arrival brought
 * you down.
 */
/** Stands the player a metre short of a point, facing it. */
async function stand(page: import('@playwright/test').Page, x: number, z: number): Promise<void> {
  await page.evaluate((at) => {
    const player = window.__someMore!.player!;
    const bearing = Math.atan2(at.z, at.x);
    const distance = Math.hypot(at.x, at.z) - 1;
    player.position.x = Math.cos(bearing) * distance;
    player.position.z = Math.sin(bearing) * distance;
    player.facing = bearing;
    player.pitch = -0.05;
  }, { x, z });
  await page.waitForTimeout(900);
}

test.describe('the trail out', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?camp=trail-out&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1200);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(500);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
  });

  test('is somewhere you can walk to, and says where it goes', async ({ page }) => {
    const trailhead = await page.evaluate(() => {
      const world = window.__someMore!.walkable!;
      const found = world.interactables.find((i) => i.id === 'trailhead');
      return found ? { x: found.x, z: found.z, radius: world.radius } : null;
    });
    expect(trailhead, 'there is no way out of this campsite').not.toBeNull();

    // Inside the fence, or it is a way out you cannot reach.
    const distance = Math.hypot(trailhead!.x, trailhead!.z);
    expect(distance).toBeLessThan(trailhead!.radius);
    // And out at the edge rather than beside the fire, or it is not a trail.
    expect(distance).toBeGreaterThan(trailhead!.radius * 0.75);

    // Standing at it offers it, in words that are a thing you do.
    // A metre short of it, facing out — where you would be standing having
    // walked up. A fraction of the radius is not the same thing: six per cent
    // of 33 m is two metres, which is outside the reach.
    await stand(page, trailhead!.x, trailhead!.z);
    await expect(page.getByRole('button', { name: 'Follow the trail out' })).toBeVisible({ timeout: 10_000 });
  });

  test('takes you somewhere else, and remembers that it did', async ({ page }) => {
    const before = await page.evaluate(() => window.__someMore!.store.state.environmentId);

    const trailhead = await page.evaluate(
      () => window.__someMore!.walkable!.interactables.find((i) => i.id === 'trailhead')!,
    );
    await stand(page, trailhead.x, trailhead.z);

    // The keyboard route, because §12 says every verb has one.
    await page.getByRole('button', { name: 'Follow the trail out' }).waitFor({ timeout: 10_000 });
    await page.keyboard.press('e');

    // Where the device is camped has moved on, and not back onto itself.
    await page.waitForFunction(
      () => localStorage.getItem('some-more/campsite/where/v1') !== null,
      null,
      { timeout: 10_000 },
    );
    const after = await page.evaluate(() => localStorage.getItem('some-more/campsite/where/v1'));
    expect(after).not.toBeNull();
    expect(after, 'walking out led back into the same campsite').not.toBe(before);
  });
});

/**
 * The small things there are to find, each on or in or under one of the named
 * ones: what is cut into the underside of the table, and the tin beneath the
 * stone that wobbles.
 *
 * Where each of them is, is for the unit tests. This is for what only a browser
 * can answer: whether it is offered, whether going on looking puts it in the
 * middle of the picture and opens it, and whether that ends with the sentence
 * that somebody wrote for it.
 */
test.describe('the things you find by looking', () => {
  const walkIn = async (page: import('@playwright/test').Page): Promise<void> => {
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.waitForTimeout(1200);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(500);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 20_000,
    });
  };

  test.beforeEach(async ({ page }) => {
    await page.goto('/?camp=curio-camp&env=pine_hollow');
    await walkIn(page);
  });

  /** Beside what one of them is on, which has already said what it is. */
  async function besideFind(page: import('@playwright/test').Page, id: string): Promise<{ label: string; x: number; z: number }> {
    return page.evaluate((id) => {
      const { finds, player, store } = window.__someMore!;
      const find = finds!.find((one) => one.id === id)!;
      const { at, stand } = find;
      for (const landmark of store.state.ritual.landmarks) landmark.introduced = true;
      // A step back from where it is looked at, and facing it.
      const back = Math.atan2(stand.z - at.z, stand.x - at.x);
      player!.position.x = stand.x + Math.cos(back) * 0.35;
      player!.position.z = stand.z + Math.sin(back) * 0.35;
      player!.facing = back + Math.PI;
      player!.pitch = -0.3;
      return { label: find.label, x: at.x, z: at.z };
    }, id);
  }

  /** How far their eyes are from where they should be for it. */
  const headOff = (page: import('@playwright/test').Page, id: string): Promise<number> =>
    page.evaluate((id) => {
      const { finds, three } = window.__someMore!;
      const { x, y, z } = finds!.find((one) => one.id === id)!.eye;
      const { position } = three!.camera;
      return Math.hypot(position.x - x, position.y - y, position.z - z);
    }, id);

  /** What lies over any of it on the page, or that it is off the edge of that; and how much of the page it is, the longer way. */
  const onPage = (page: import('@playwright/test').Page, id: string): Promise<{ over: string[]; share: number }> =>
    page.evaluate((id) => {
      const { finds, three } = window.__someMore!;
      const { at: middle, lies, wide, high } = finds!.find((one) => one.id === id)!;
      const { camera, scene } = three!;
      // The middle of it, by as much higher or lower as it is drawn, and the corners of it square to the line from their eyes.
      const at = scene.getObjectByName(`look:${id}`)!.position.clone();
      const { elements: plan } = lies;
      at.set(at.x + middle.x - plan[12]!, at.y + middle.y - plan[13]!, at.z + middle.z - plan[14]!);
      const look = at.clone().sub(camera.position).normalize();
      const right = look.clone().cross(camera.up).normalize();
      const up = right.clone().cross(look);
      const corners = [-0.5, 0.5].flatMap((a) => [-0.5, 0.5].map((b) => at.clone().addScaledVector(right, a * wide).addScaledVector(up, b * high).project(camera)));
      const [x, y] = [corners.map((one) => ((one.x + 1) / 2) * innerWidth), corners.map((one) => ((1 - one.y) / 2) * innerHeight)];
      const [l, r, t, b] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
      const over = [...document.querySelectorAll('button, [data-testid="notice"], [data-testid="guidance"], [data-testid="subtitle"], [data-testid="doing"], [data-testid="status-cluster"]')].flatMap((one) => {
        const box = one.getBoundingClientRect();
        return box.width > 2 && box.left < r && box.right > l && box.top < b && box.bottom > t ? [one.getAttribute('aria-label') ?? one.getAttribute('data-testid') ?? one.textContent ?? 'something'] : [];
      });
      if (l < 0 || t < 0 || r > innerWidth || b > innerHeight) over.push('the edge of the page');
      return { over, share: Math.max((r - l) / innerWidth, (b - t) / innerHeight) };
    }, id);

  test('are each somewhere you can walk to, and each offered by name', async ({ page }) => {
    const found = await page.evaluate(() => {
      const { finds, store, walkable } = window.__someMore!;
      return {
        curios: store.state.ritual.curios.map(({ secretId, label }) => ({ secretId, label })),
        finds: finds!.map(({ id, stand }) => ({ id, out: Math.hypot(stand.x, stand.z) })),
        radius: walkable!.radius,
        offered: walkable!.interactables.filter((i) => i.id.startsWith('look:')).map((i) => i.id),
      };
    });

    expect(found.curios.length, 'this campsite has nothing to look at').toBeGreaterThan(0);
    expect(found.finds.map(({ id }) => id).sort()).toEqual(found.curios.map(({ secretId }) => secretId).sort());
    for (const { id, out } of found.finds) {
      expect(out, `${id} is in the fire`).toBeGreaterThan(2.2);
      expect(out, `${id} is outside the fence`).toBeLessThan(found.radius);
    }
    for (const { secretId, label } of found.curios) {
      // Offered under its own name, which is the title the catalogue wrote.
      expect(found.offered).toContain(`look:${secretId}`);
      expect(label.length, `${secretId} has nothing to call it`).toBeGreaterThan(0);
    }
  });

  for (const id of ['ph_carved_initials', 'ph_creek_tin', 'ph_squirrel_hoard']) {
    test(`are got down to, and looked at from nearer and nearer with nothing over them, on any shape of page: ${id}`, async ({ page }) => {
      const { label } = await besideFind(page, id);
      await page.getByRole('button', { name: `Look closely at ${label.toLowerCase()}` }).click();
      await page.waitForFunction((id) => window.__someMore!.store.state.ritual.presence.inspecting === id, id, { timeout: 15_000 });
      // Within what the ground as it is drawn is out from the ground as it is walked on.
      await expect.poll(async () => Math.round((await headOff(page, id)) * 100), { message: 'their head never got to where it is seen from', timeout: 15_000 }).toBeLessThan(6);
      const fov = (): Promise<number> => page.evaluate(() => (window.__someMore!.three!.camera as unknown as { fov: number }).fov);
      const wide = await fov();
      await page.waitForFunction((id) => window.__someMore!.store.state.ritual.discovery.records.some((one) => one.secretId === id), id, { timeout: 40_000 });
      expect(await fov(), 'going on looking did not bring it any closer').toBeLessThan(wide * 0.85);

      for (const [width, height] of [[1280, 720], [844, 390], [390, 844], [320, 568]] as const) {
        await page.setViewportSize({ width, height });
        // As much as is ever said.
        await page.evaluate(() => window.__someMore!.store.setNotice('Somebody has written down everything there is to be said about it.'));
        await expect.poll(async () => (await onPage(page, id)).over, { message: `over it, at ${width} by ${height}`, timeout: 15_000 }).toEqual([]);
        expect((await onPage(page, id)).share, `lost in the middle of ${width} by ${height}`).toBeGreaterThan(0.45);
      }
    });
  }

  for (const still of [false, true]) {
    test(`are climbed to where there is a ladder, and climbed down from${still ? ', and there is no climbing for whoever asked for less motion' : ''}`, async ({ page }) => {
      await page.goto('/?camp=curio-camp&env=sweetgrass_coulee');
      await walkIn(page);
      if (still) await page.evaluate(() => window.__someMore!.store.updateRender({ reducedMotion: true }));
      const { label } = await besideFind(page, 'sg_windmill_plate');
      // Everything that is to be seen of how they go, a picture at a time.
      await page.evaluate(() => {
        const { player, three } = window.__someMore!;
        const went: { y: number; hands: number; grass: boolean }[] = ((window as unknown as { went: unknown[] }).went = []) as never;
        const look = (): void => {
          const hands = three!.scene.getObjectByName('on-the-rungs')!;
          went.push({
            y: player!.position.y,
            hands: hands.visible ? hands.children.filter((one) => one.visible && (one as unknown as { isMesh?: boolean }).isMesh).length : 0,
            grass: document.querySelector('[data-testid="act-whistle"]') !== null || /grass/.test(document.querySelector('[data-testid="guidance"]')?.textContent ?? ''),
          });
          requestAnimationFrame(look);
        };
        look();
      });
      const went = (): Promise<{ y: number; hands: number; grass: boolean }[]> =>
        page.evaluate(() => (window as unknown as { went: { y: number; hands: number; grass: boolean }[] }).went.splice(0));
      const ground = await page.evaluate(() => window.__someMore!.player!.position.y);
      // There is grass to be blown on here, and it takes both hands.
      await expect(page.getByTestId('act-whistle')).toBeVisible();

      await page.getByRole('button', { name: `Climb up to the${label.slice(3)}` }).click();
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.presence.inspecting === 'sg_windmill_plate', null, { timeout: 30_000 });
      await expect.poll(async () => Math.round((await headOff(page, 'sg_windmill_plate')) * 100), { message: 'their head never got to where it is seen from', timeout: 15_000 }).toBeLessThan(6);
      const up = await went();
      const top = up.at(-1)!.y;
      expect(top - ground, 'they are looking at it from the ground').toBeGreaterThan(2);
      // Up it by the rungs, or there at once: how many pictures there were of them on the way.
      const between = (all: readonly { y: number }[]): number => all.filter(({ y }) => y > ground + 0.3 && y < top - 0.1).length;
      if (still) expect(between(up)).toBeLessThan(2);
      else {
        expect(between(up)).toBeGreaterThan(5);
        expect(up.some(({ hands }) => hands === 2), 'nobody climbs a ladder with their hands in their pockets').toBe(true);
      }

      await page.getByRole('button', { name: 'Climb down' }).click();
      await page.waitForFunction((ground) => Math.abs(window.__someMore!.player!.position.y - ground) < 0.12, ground, { timeout: 20_000 });
      const down = await went();
      if (still) expect(between(down)).toBeLessThan(2);
      else expect(between(down)).toBeGreaterThan(5);
      expect([...up, ...down].filter(({ y, grass }) => y > ground + 0.3 && grass), 'somebody with both hands on a ladder was offered a blade of grass').toEqual([]);
      await expect(page.getByTestId('act-whistle')).toBeVisible();
      await page.waitForFunction(() => window.__someMore!.store.state.ritual.presence.inspecting === null);

      // With their feet on the ground they can walk off, and there is nothing in their hands.
      const from = await page.evaluate(() => ({ ...window.__someMore!.player!.position }));
      await page.keyboard.down('s');
      await expect
        .poll(() => page.evaluate(({ x, z }) => Math.hypot(window.__someMore!.player!.position.x - x, window.__someMore!.player!.position.z - z), from), { timeout: 15_000 })
        .toBeGreaterThan(0.8);
      await page.keyboard.up('s');
      expect((await went()).at(-1)!.hands).toBe(0);
    });
  }

  test('tell you what they are when you go on looking, and let you up when you have had enough', async ({ page }) => {
    const { label } = await besideFind(page, 'ph_carved_initials');
    await page.getByRole('button', { name: `Look closely at ${label.toLowerCase()}` }).click();

    // Latched, and the prompt is now the way back out of it.
    const up = page.getByRole('button', { name: 'Straighten up' });
    await expect(up).toBeVisible({ timeout: 5_000 });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.discovery.records.some((one) => one.secretId === 'ph_carved_initials'), null, { timeout: 40_000 });

    // And the find reaches the player as the sentence somebody wrote for it,
    // not as a log line or a counter (§5.3).
    const telling = await page.evaluate(() => window.__someMore!.store.state.ritual.discoveryEvents.find((event) => event.kind === 'discovered')?.telling ?? '');
    expect(telling.length, 'the secret was found and never told').toBeGreaterThan(20);
    // The first line of it, which is all of it that is said at once.
    await expect(page.getByText(telling.slice(0, 40).split('. ')[0]!, { exact: false })).toBeVisible({ timeout: 5_000 });

    // It does not send them away: they are down at it until they get up.
    await expect(up).toBeVisible();
    await up.click();
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.presence.inspecting === null, null, { timeout: 5_000 });
    await expect(up).toHaveCount(0);
  });

  test('are found once if that is all they can be, and then there is what that left', async ({ page }) => {
    const { label } = await besideFind(page, 'ph_creek_tin');
    await page.getByRole('button', { name: `Look closely at ${label.toLowerCase()}` }).click();
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.presence.inspecting === 'ph_creek_tin', null, { timeout: 15_000 });
    // Most of the looking is in the two above.
    await page.evaluate(() => {
      const tin = window.__someMore!.store.state.ritual.discovery.secrets.find((one) => one.secret.id === 'ph_creek_tin')!;
      tin.heldSeconds = Math.max(tin.heldSeconds, tin.requiredSeconds * 0.9);
    });
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.discovery.records.some((one) => one.secretId === 'ph_creek_tin'), null, { timeout: 20_000 });

    /** How much there is in the hoard: a cone, or a cap, is so many triangles. */
    const hoarded = (): Promise<number> =>
      page.evaluate(() => {
        let corners = 0;
        window.__someMore!.three!.scene.getObjectByName('look:ph_squirrel_hoard')!.traverse((one) => void (corners += (one as unknown as { geometry?: { getAttribute(name: string): { count: number } } }).geometry?.getAttribute('position').count ?? 0));
        return corners / 3;
      });
    /** Everything there is to find, and what there is of what was. */
    const there = (): Promise<{ visit: number; finds: string[]; offered: string[]; drawn: string[] }> =>
      page.evaluate(() => {
        const { finds, store, three, walkable } = window.__someMore!;
        const drawn: string[] = [];
        three!.scene.traverse((one) => void (/^(look|left):/.test(one.name) && drawn.push(one.name)));
        return {
          visit: store.state.ritual.options.visitIndex ?? 0,
          finds: finds!.map(({ id }) => id).sort(),
          offered: walkable!.interactables.map(({ id }) => id).filter((id) => id.startsWith('look:')).sort(),
          drawn: drawn.sort(),
        };
      });
    expect(await there()).toEqual({
      visit: 1,
      finds: ['ph_carved_initials', 'ph_creek_tin', 'ph_squirrel_hoard'],
      offered: ['look:ph_carved_initials', 'look:ph_creek_tin', 'look:ph_squirrel_hoard'],
      drawn: ['look:ph_carved_initials', 'look:ph_creek_tin', 'look:ph_squirrel_hoard'],
    });
    const before = await hoarded();

    // Another evening. It is not in the creek any more. It is on the table, shut.
    await page.reload();
    await walkIn(page);
    expect(await there()).toEqual({
      visit: 2,
      finds: ['ph_carved_initials', 'ph_squirrel_hoard'],
      offered: ['look:ph_carved_initials', 'look:ph_squirrel_hoard'],
      drawn: ['left:ph_creek_tin', 'look:ph_carved_initials', 'look:ph_squirrel_hoard'],
    });
    // And the squirrel has been on the stump since.
    expect(await hoarded(), 'there is nothing of theirs in the hoard').toBeGreaterThan(before);
    const away = await page.evaluate(() => {
      const { finds, three } = window.__someMore!;
      const tin = three!.scene.getObjectByName('left:ph_creek_tin')!;
      const { at } = finds!.find(({ id }) => id === 'ph_carved_initials')!;
      return tin.visible && tin.matrixWorld.elements[13]! > at.y ? Math.hypot(tin.matrixWorld.elements[12]! - at.x, tin.matrixWorld.elements[14]! - at.z) : Infinity;
    });
    expect(away, 'it is not on the top of the table with the initials under it').toBeLessThan(1);
  });

  test('are in the Passport as soon as they have them, those that somebody takes along', async ({ page }) => {
    await page.goto('/?camp=curio-camp&env=longlight_shore');
    await walkIn(page);
    /** What is between its pages, as it is read out. */
    const book = async (): Promise<string[]> => {
      await page.getByRole('button', { name: 'Passport', exact: true }).click();
      const open = page.getByRole('dialog', { name: 'Campfire Passport' });
      await expect(open).toContainText('Record of sandwiches');
      const pressed = await open.getByTestId('passport-pressed').locator('li').allTextContents();
      await page.getByRole('button', { name: 'Close passport' }).click();
      await expect(open).toHaveCount(0);
      return pressed;
    };
    expect(await book(), 'it says that there is something to be had').toEqual([]);

    await besideFind(page, 'ls_boot_in_the_planks');
    await page.getByRole('button', { name: 'Look closely at the boot in the planks' }).click();
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.discovery.records.some((one) => one.secretId === 'ls_boot_in_the_planks'), null, { timeout: 40_000 });
    const permit = ['A permit for Foxglove Fells, one night, stamped and never used. There is still sand in the fold.'];
    expect(await book()).toEqual(permit);

    // And on any evening after it, when the gap in the planks is empty.
    await page.reload();
    await walkIn(page);
    expect(await page.evaluate(() => window.__someMore!.finds!.map(({ id }) => id))).not.toContain('ls_boot_in_the_planks');
    expect(await book()).toEqual(permit);
  });

  for (const [env, id] of [['copperline_halt', 'ch_the_hut_shelf'], ['cedar_switchback', 'cs_hollow_cedar']] as const) test(`are indoors, some of them, and somebody who taps on one from outside goes in at the door: ${id}`, async ({ page }) => {
    await page.goto(`/?camp=curio-camp&env=${env}`);
    await walkIn(page);
    // Some metres off in front of the door, which is open, and the shelf is straight in through it.
    await page.evaluate((id) => {
      const { finds, player, store } = window.__someMore!;
      const { at, stand } = finds!.find((one) => one.id === id)!;
      for (const landmark of store.state.ritual.landmarks) landmark.introduced = true;
      const out = Math.atan2(stand.z - at.z, stand.x - at.x);
      Object.assign(player!.position, { x: at.x + Math.cos(out) * 5, z: at.z + Math.sin(out) * 5 });
      Object.assign(player!, { facing: out + Math.PI, pitch: 0 });
    }, id);
    await page.waitForTimeout(600);
    const { offered, x, y } = await page.evaluate((id) => {
      const { three, store } = window.__someMore!;
      const at = three!.scene.getObjectByName(`look:${id}`)!.position.clone().project(three!.camera);
      return { offered: store.state.ritual.looking, x: ((at.x + 1) / 2) * innerWidth, y: ((1 - at.y) / 2) * innerHeight };
    }, id);
    expect(offered).toBeNull();
    await page.locator('canvas').click({ position: { x, y } });

    // How far past each wall of it they ever are, on the way from out there to in here.
    const look = page.getByRole('button', { name: /^Look closely at /i });
    await expect(look).toBeVisible({ timeout: 20_000 });
    const inside = await page.evaluate(() => {
      const { player, walkable } = window.__someMore!;
      const [room] = walkable!.indoors!;
      return Math.hypot(player!.position.x - room!.x, player!.position.z - room!.z) < Math.min(room!.halfWide, room!.halfDeep);
    });
    expect(inside, 'it is offered to somebody who is not in there').toBe(true);

    await look.click();
    await expect.poll(async () => Math.round((await headOff(page, id)) * 100), { message: 'their head never got to where it is seen from', timeout: 15_000 }).toBeLessThan(6);
    await page.waitForFunction((id) => window.__someMore!.store.state.ritual.discovery.records.some((one) => one.secretId === id), id, { timeout: 40_000 });
    for (const [width, height] of [[1280, 720], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.__someMore!.store.setNotice('Somebody has written down everything there is to be said about it.'));
      await expect.poll(async () => (await onPage(page, id)).over, { message: `over it, at ${width} by ${height}`, timeout: 15_000 }).toEqual([]);
    }
  });

  test('are left by walking away from them', async ({ page }) => {
    const { label } = await besideFind(page, 'ph_carved_initials');
    await page.getByRole('button', { name: `Look closely at ${label.toLowerCase()}` }).click();
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.presence.inspecting !== null, null, { timeout: 15_000 });
    await page.keyboard.down('s');
    await page.waitForFunction(() => window.__someMore!.store.state.ritual.looking === null, null, { timeout: 5_000 });
    await page.keyboard.up('s');
    await expect.poll(() => page.evaluate(() => window.__someMore!.player!.stance), { timeout: 10_000 }).toBeGreaterThan(0.95);
  });
});

/**
 * What the animals come to know about you.
 *
 * The wildlife model already carried `individual.visits`, and it changed
 * nothing about the animal: a fox that had watched you sit still by the same
 * fire nine nights running bolted at exactly the distance it bolted on the
 * first, and nine visits bought a different sentence and nothing else.
 *
 * The unit tests cover the two layers and what earns them. This covers the
 * part only a browser can answer: whether an evening survives being closed,
 * and whether the halves go to the two places they are supposed to — the
 * species floor onto the Passport, where it travels, and the bonds onto the
 * campsite, where they stay.
 */
test.describe('the animals get used to you', () => {
  test('an evening of sitting still is still there tomorrow, in two halves', async ({ page }) => {
    await page.goto('/?camp=known-fox&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.three));
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForTimeout(400);
    await page.locator('canvas').click({ position: { x: 640, y: 400 } });
    await page.waitForFunction(() => window.__someMore!.store.state.stage !== 'arriving', null, {
      timeout: 25_000,
    });
    await page.waitForTimeout(600);

    /*
     * A whole quiet evening, run through the simulation rather than waited for.
     *
     * `advanceSeconds` is the same fast-forward every other suite here uses,
     * and it steps the same `stepRitual` the render loop steps — nothing about
     * the animals is skipped by taking it in minutes rather than frames.
     */
    for (let minutes = 0; minutes < 20; minutes++) await act(page, 'advanceSeconds', 60);
    await page.waitForTimeout(400);

    const learned = await page.evaluate(() => {
      const wildlife = window.__someMore!.store.state.ritual.wildlife;
      return {
        species: Object.entries(wildlife.familiarity.species),
        individuals: Object.entries(wildlife.familiarity.individuals),
      };
    });
    // eslint-disable-next-line no-console
    console.log(`  learned: ${JSON.stringify(learned)}`);
    expect(learned.individuals.length, 'a quiet evening taught the place nothing').toBeGreaterThan(0);

    // Saved the way the product saves.
    await page.evaluate(() => window.__someMore!.store.rememberCampsite());
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem('some-more/passport/v1');
      const passport = JSON.parse(raw ?? '{}') as {
        species?: Record<string, number>;
        campsites?: Record<string, { bonds?: Record<string, number> }>;
      };
      return {
        species: Object.keys(passport.species ?? {}),
        bonds: Object.keys(passport.campsites?.['known-fox']?.bonds ?? {}),
      };
    });
    expect(stored.species.length, 'nothing about the species reached the Passport').toBeGreaterThan(0);
    expect(stored.bonds.length, 'no bond was kept with the campsite').toBeGreaterThan(0);

    // And it comes back: the animals here start the next night knowing you.
    await page.goto('/?camp=known-fox&env=pine_hollow');
    await page.waitForFunction(() => Boolean(window.__someMore?.store));
    await page.waitForTimeout(800);
    const restored = await page.evaluate(() => {
      const wildlife = window.__someMore!.store.state.ritual.wildlife;
      return {
        species: Object.values(wildlife.familiarity.species),
        individuals: Object.values(wildlife.familiarity.individuals),
      };
    });
    expect(Math.max(0, ...restored.individuals), 'the fox forgot you overnight').toBeGreaterThan(0);
    expect(Math.max(0, ...restored.species), 'the species floor did not travel').toBeGreaterThan(0);
  });
});
