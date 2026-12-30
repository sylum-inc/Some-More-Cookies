import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/*
 * Which port the preview server runs on.
 *
 * Fixed at 4173 until now, which meant exactly one Playwright run could exist
 * on this machine at a time — a second one dies on "port already in use"
 * before it has built anything. That was tolerable while a person ran the
 * suite; it is not tolerable when several agents are each verifying their own
 * fix, and in practice it produced a run of confusing failures that had
 * nothing to do with the code under test.
 *
 * Overridable by environment so concurrent runs can each have their own
 * server, and defaulted so nothing that already invokes Playwright has to
 * change. `reuseExistingServer` stays false: sharing one server between runs
 * would put them back in each other's way, which is the thing this fixes.
 */
/*
 * A WARNING THIS PORT DOES NOT REMOVE.
 *
 * Two runs on two ports still share one `apps/web/dist`. The webServer command
 * builds into it and then serves it, so a second run's build overwrites the
 * tree the first run's preview is still serving — and the app under test
 * silently becomes another branch's build, or a half-written one, part way
 * through a suite.
 *
 * This was once offered as the best explanation for a keyboard-look test that
 * reported the player's heading frozen to four decimal places across 1.8
 * seconds. It was not the explanation, or not the only one: the same freeze
 * was later reproduced one run in twelve with the machine entirely to itself,
 * and counting frames during the held key showed why -- right after the
 * arrival, SwiftShader draws between none and five frames in 700 ms while it
 * compiles the materials the at-fire scene shows for the first time, and a
 * look key is a rate the frame loop integrates. The test now holds keys for
 * drawn frames rather than milliseconds (see `e2e/access.spec.ts`). The hazard
 * below is still real; it just was not that bug.
 *
 * So: separate ports make concurrent runs *possible*, not *safe*. Until the
 * build output is per-run too, treat a surprising failure during concurrent
 * runs as suspect and re-run it alone before believing it.
 */
const PREVIEW_PORT = Number(process.env['SOMEMORE_PREVIEW_PORT'] ?? 4173);
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

/*
 * A finished build to serve as it is, for suites run side by side.
 *
 * This is what makes the two ports above safe as well as possible: each run is
 * given a directory that nothing builds into (`npm run e2e:beside`). It is a
 * way of asking for a particular build by name, and never what happens by
 * itself, because what is tested is that build and not the source. With it
 * unset, which is how CI runs, the site is built first: see `webServer`.
 */
const BUILT_SITE = process.env['SOMEMORE_BUILT_SITE'];
const PREVIEW = `npm run preview --workspace @somemore/web -- --port ${PREVIEW_PORT}`;


/**
 * Finds a pre-provisioned Chromium.
 *
 * CI images here ship a browser build that may not match the version this
 * Playwright release would download, and downloading is disabled. Pointing at
 * the installed binary is the supported way out; falling back to `undefined`
 * lets a normal developer machine use Playwright's own managed browser.
 */
function findChromium(): string | undefined {
  const fromEnv = process.env['SOME_MORE_CHROMIUM'];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const root = process.env['PLAYWRIGHT_BROWSERS_PATH'];
  if (!root || !existsSync(root)) return undefined;
  const candidates = readdirSync(root)
    .filter((entry) => entry.startsWith('chromium-'))
    .sort()
    .reverse()
    // Newer builds unpack into `chrome-linux64`; both layouts are in the wild.
    .flatMap((entry) => ['chrome-linux64', 'chrome-linux'].map((dir) => join(root, entry, dir, 'chrome')));
  return candidates.find((candidate) => existsSync(candidate));
}

const chromiumPath = findChromium();

/**
 * End-to-end configuration.
 *
 * The suite drives the real ritual through the real simulation in a real
 * browser and captures a screenshot at every stage, because "does the
 * sandwich look delicious?" is not a question a unit test can answer
 * (spec §16.1).
 */
export default defineConfig({
  testDir: './e2e',
  /**
   * The ritual is not fast, and roasting is driven by real pointer input at
   * real speed. Long simulation waits (the fire burning down, the machine
   * run) are fast-forwarded through the real model rather than waited out —
   * see `advanceSeconds` — but the interactions themselves are not, so the
   * budget still has to be generous.
   */
  timeout: 600_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  /**
   * `list` for a readable terminal run; `html` because CI uploads the report
   * as an artifact and a failed visual comparison is only useful if you can
   * see the expected/actual/diff triptych.
   */
  reporter: process.env['CI']
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['github']]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  /**
   * Visual baselines live in one obvious, reviewable directory rather than
   * beside each spec, so `e2e/__screenshots__/` is the whole set a reviewer
   * has to look at when a diff is proposed. See `tools/README.md`.
   */
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  // Emptied by every run as it starts, so two side by side need two.
  ...(BUILT_SITE ? { outputDir: `./artifacts/look/results-${PREVIEW_PORT}` } : {}),
  use: {
    baseURL: PREVIEW_URL,
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 1,
    launchOptions: {
      // SwiftShader: these runs happen on machines with no GPU.
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
      ...(chromiumPath ? { executablePath: chromiumPath } : {}),
    },
  },
  /**
   * One project per kind of evidence, so a red build names the thing that
   * broke: acceptance ("the ritual stopped working"), perf ("a budget was
   * blown"), visual ("the picture changed"). CI runs them as separate jobs:
   * `acceptance`, `access`, `perf`, `visual` and the audio analysis have one
   * each, and the remaining eight share a matrix job that names the project it
   * is running. Every project here is in one of those — a suite nothing
   * enforces is a suite that is already broken and has not been told yet.
   */
  projects: [
    { name: 'acceptance', testMatch: /ritual\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The secondary activities (spec §5.2). Separate from `acceptance` because
     * they fail on a different thing: not "the ritual stopped working" but
     * "you can no longer do anything at this campsite except make a s'more".
     */
    { name: 'activities', testMatch: /activities\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * §12, driven rather than read. Its own project because it fails on its
     * own thing: not "the ritual stopped working" but "the ritual stopped
     * being reachable" — and because it is the one suite forbidden from using
     * the `__someMore.actions` bridge for the stage it is auditing, which is
     * exactly why it can see what `acceptance` cannot.
     */
    { name: 'access', testMatch: /access\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * A s'more, from the stump to somebody's mouth, by hand.
     *
     * Its own project because it fails on its own thing: not "the ritual
     * stopped working" but "nobody without a keyboard can do it". For sixteen
     * weeks nothing on the stump could be picked up with a mouse or a finger,
     * and what starts the machine was behind its shut door, and every other
     * suite here was green, because every other suite builds the s'more and
     * runs the machine by calling the model.
     */
    { name: 'hands', testMatch: /hands\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The fire, driven by a finger rather than by the bridge.
     *
     * Its own project because it fails on its own thing: not "the ritual
     * stopped working" but "the wood in the pit is scenery again". Everything
     * in it that matters is a real drag on a real canvas, because the whole
     * defect it exists to catch — a verb that is modelled, tested and
     * unperformable — is invisible to a test that calls the model directly.
     */
    { name: 'fire', testMatch: /[/\\]fire\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * Whether a campsite is the campsite the catalogue describes.
     *
     * Its own project because it fails on its own thing: not "the ritual
     * stopped working" but "every place in this world became the same place
     * again" — which is what happens the moment written content stops being
     * wired to anything, and is invisible to every other suite.
     */
    { name: 'place', testMatch: /place\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'perf', testMatch: /perf\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'visual', testMatch: /visual\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * "Can you see anything?" is its own kind of evidence: not that the
     * picture changed, but that there is a picture at all once the fire goes
     * out. It measures the frame rather than comparing it, so it survives the
     * rendering differences a visual baseline cannot.
     */
    { name: 'night', testMatch: /night\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'daylight', testMatch: /daylight\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * Not a test — a contact sheet. Produces `artifacts/gallery/` for a person
     * to grade, and asserts nothing, so it is deliberately not in the CI gate.
     */
    { name: 'gallery', testMatch: /gallery\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The net under the whole render layer.
     *
     * Ten features in one session were computed and never reached a pixel, all
     * of them a declaration whose precondition was not met. Its own project
     * because it fails on a different thing from everything else here: not
     * "the game broke" but "the game is quietly drawing something other than
     * what it was told to".
     */
    { name: 'invariants', testMatch: /invariants\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The clearing floor, measured rather than looked at.
     *
     * Its own project because it fails on a thing no other suite can see: not
     * that the ground is missing, but that everything drawn on it has
     * collapsed into one value. Three art directors reported that
     * independently and no test in the build could have.
     */
    { name: 'ground', testMatch: /ground\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The heads-up display against the fire, measured on the screen.
     *
     * Its own project because the failure is its own: not a broken control
     * but a HUD brighter than the thing the game is about, which no
     * interaction test can see. See \`ui/hudKey.ts\`.
     */
    { name: 'hud', testMatch: /hud\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * Two browser contexts at one campfire, against a real service.
     *
     * Its own project because it fails on a different thing again: not "the
     * ritual stopped working" but "the campsite is no longer shared". It
     * starts its own API on its own port from inside the spec rather than
     * adding one to `webServer`, so every other project keeps running against
     * exactly the deployment it was written for — a campsite with no signal.
     */
    { name: 'campfire', testMatch: /campfire\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * "Can a person with aeroplane mode on make a s'more?" The browser context
     * is put genuinely offline and the whole ritual is driven from a cold
     * document. It fails on a different thing again: not that the ritual
     * broke, but that the offline claim in the README was never true.
     */
    { name: 'offline', testMatch: /offline\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The service worker's update path, against a static server the spec
     * starts itself — because "a second build exists now" is not something you
     * can express to a directory that is already built. Separate because a
     * failure here means something worse than a bug: an app that cannot be
     * fixed on the devices that already have it.
     */
    { name: 'pwa-update', testMatch: /pwa-update\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * Real phone sizes, portrait and landscape, with pictures to look at.
     * Viewport, scale factor and touch come from the spec itself rather than
     * from a device preset, so the sizes in the file are the sizes tested.
     */
    { name: 'mobile', testMatch: /mobile\.spec\.ts/ },
    /*
     * Scanning a wrapper, in a real browser, against a service that really
     * mints Ed25519 codes. Its own project because it fails on its own thing:
     * not "the ritual stopped working" but "the physical bridge stopped
     * connecting" — and because the offline signature check here is the
     * browser's WebCrypto, which no node test can stand in for.
     *
     * Like `campfire`, it starts its own service on a port it asks the OS for
     * rather than adding one to `webServer`, so every other project keeps
     * running against exactly the deployment it was written for.
     */
    { name: 'redeem', testMatch: /redeem\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The live-ops console: a second build on a second origin, talking to the
     * API cross-origin the way it is deployed. It fails on "the person
     * scheduling a meteor-shower weekend is back on curl", which is a different
     * failure from every other project here. It starts its own console preview
     * and its own two services — one configured, one deliberately not.
     */
    { name: 'console', testMatch: /console\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    /*
     * The app served from a subdirectory, which is where a GitHub project page
     * puts it. Its own project because it fails on its own thing: not "the
     * ritual stopped working" but "the ritual works everywhere except where it
     * is published". It runs its own `vite build` with a base and serves it
     * under that base, because the thing under test is the build configuration
     * and a prebuilt artifact would beg the question.
     */
    { name: 'subpath', testMatch: /subpath\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ],
  /*
   * Built, then served — and never reused.
   *
   * `vite preview` serves whatever is already in `apps/web/dist` and never
   * rebuilds it, so for a long time eleven of the thirteen projects here ran
   * against whatever the last build happened to be. A source change with no
   * rebuild was tested as the *previous* version, silently, with every
   * assertion still green if it did not happen to touch what changed. That is
   * not hypothetical: it is exactly how a console banner change was tested
   * against the old wording and passed (IMPLEMENTATION_PLAN, defect #48).
   * `subpath` was the only project immune, because it builds its own artifact
   * on purpose — the comment there already says a prebuilt one would beg the
   * question, which was true of every other project too.
   *
   * `reuseExistingServer: false` matters as much as the build. With it on, a
   * preview server left over from an earlier run is adopted silently and the
   * fresh build above is never served. Off, a leftover server is a loud
   * port-in-use error, which is the correct failure: it costs a few seconds of
   * confusion instead of hiding a regression.
   *
   * The build costs a few seconds per invocation. A false green costs however
   * long it takes somebody to notice.
   */
  webServer: {
    command: BUILT_SITE
      ? `${PREVIEW} --strictPort --outDir ${JSON.stringify(BUILT_SITE)}`
      : `npm run build --workspace @somemore/web && ${PREVIEW}`,
    // A harness build: the client honours `token` and `ws` in a fire link only
    // when this is set, so a bearer token pasted into a chat is not a
    // credential on the public site. The two-browser spec depends on it.
    env: { VITE_E2E: '1' },
    url: PREVIEW_URL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
